/** Pure, conservative offline schema-change preflight. Does not alter the database. */
export interface SchemaSnapshot {
  schemaVersion:1;
  collections:Record<string,{required:string[];properties:Record<string,unknown>}>;
  indexes:Record<string,{collection:string;keys:Record<string,number>;unique:boolean;ttl:boolean;partial:unknown}>;
}
const plain=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function assertAdditiveSchema(previous:SchemaSnapshot,current:SchemaSnapshot):string[] {
  const issues:string[]=[];
  if(previous.schemaVersion!==1||current.schemaVersion!==1)return ['unsupported-schema-snapshot'];
  for(const [collection,old] of Object.entries(previous.collections)){
    const now=current.collections[collection];
    if(!now){issues.push(`removed-collection:${collection}`);continue;}
    const oldRequired=new Set(old.required);
    for(const field of now.required)if(!oldRequired.has(field))issues.push(`new-required-field:${collection}.${field}`);
    for(const [field,shape] of Object.entries(old.properties)){
      if(!Object.hasOwn(now.properties,field)){issues.push(`removed-field:${collection}.${field}`);continue;}
      if(JSON.stringify(now.properties[field])!==JSON.stringify(shape))issues.push(`changed-validator:${collection}.${field}`);
    }
  }
  for(const [index,old] of Object.entries(previous.indexes)){
    const now=current.indexes[index];
    if(!now){issues.push(`removed-index:${index}`);continue;}
    if(JSON.stringify(now)!==JSON.stringify(old))issues.push(`changed-index:${index}`);
  }
  for(const [name,idx] of Object.entries(current.indexes))if(!Object.hasOwn(previous.indexes,name)&&idx.unique)
    issues.push(`new-unique-index-requires-race-and-data-review:${name}`);
  return issues;
}
export function parseSchemaSnapshot(v:unknown):SchemaSnapshot{
  if(!plain(v)||v.schemaVersion!==1||!plain(v.collections)||!plain(v.indexes))throw Error('invalid-schema-snapshot');
  if(Object.keys(v.collections).length>100||Object.keys(v.indexes).length>250)throw Error('oversized-schema-snapshot');
  for(const value of Object.values(v.collections))if(!plain(value)||!Array.isArray(value.required)||!plain(value.properties))throw Error('invalid-collection-entry');
  for(const value of Object.values(v.indexes))if(!plain(value)||!plain(value.keys)||typeof value.collection!=='string')throw Error('invalid-index-entry');
  return v as unknown as SchemaSnapshot;
}
