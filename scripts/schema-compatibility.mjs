/** Read-only additive preflight. Never executes createIndex, collMod, migration or Mongo I/O. */
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MONGO_COLLECTIONS,INDEX_MANIFEST,COLLECTION_SCHEMAS} from '../src/infrastructure/mongodb/manifest.ts';
import {assertAdditiveSchema,parseSchemaSnapshot} from '../src/domain/operations/schema-compatibility.ts';
export function generateSchemaSnapshot(collections=MONGO_COLLECTIONS,indexes=INDEX_MANIFEST,schemas=COLLECTION_SCHEMAS){
 const c={};for(const name of [...collections].sort()){
  const value=schemas[name]??{};
  c[name]={required:Array.isArray(value.required)?[...value.required].sort():[],
    properties:Object.fromEntries(Object.entries(value.properties??{}).sort(([a],[b])=>a.localeCompare(b)))};
 }
 const ix={};for(const value of [...indexes].sort((a,b)=>a.name.localeCompare(b.name))){
  const name=`${value.collection}:${value.name}`;
  ix[name]={collection:value.collection,keys:value.keys,unique:value.unique===true,ttl:value.expireAfterSeconds===0,
    partial:value.partialFilterExpression??null};
 }
 return {schemaVersion:1,collections:c,indexes:ix};
}
const serialize=v=>JSON.stringify(v,null,2)+'\n';
const current=generateSchemaSnapshot();
const hash=createHash('sha256').update(serialize(current)).digest('hex');
const snapshotFile=new URL('../engineering/deployment/schema-snapshot.json',import.meta.url);
if(process.argv.includes('--write-local-snapshot')){
  if(process.env.APP_ENV==='production'||process.env.VERCEL==='1')throw Error('writing reviewed schema snapshot is forbidden in a provider runtime');
  writeFileSync(snapshotFile,serialize(current));
  console.log('Wrote offline current schema inventory, sha256='+hash);
}else{
 try{
  const checked=JSON.parse(readFileSync(snapshotFile,'utf8'));
  if(serialize(checked)!==serialize(current))throw Error('source-schema-snapshot-differs-from-reviewed-inventory');
  if(process.argv.includes('--production')){
    const baseline=process.env.GILDEDIN_PREVIOUS_SCHEMA_JSON;
    if(baseline){
      if(baseline.length>200000)throw Error('oversized-prior-schema');
      const issues=assertAdditiveSchema(parseSchemaSnapshot(JSON.parse(baseline)),current);
      if(issues.length)throw Error(`manual-versioned-migration-required:${issues.slice(0,5).join(',')}`);
    }else if(process.env.GILDEDIN_FIRST_DEPLOYMENT_APPROVED!=='true'||
      !/^EV-[A-Z0-9-]{6,72}$/.test(process.env.GILDEDIN_FIRST_DEPLOYMENT_EVIDENCE_ID??'')){
      throw Error('no-prior-schema-or-reviewed-first-deployment-proof');
    }
  }
  console.log('PASS: source schema equals reviewed static inventory; sha256='+hash+'. No database modified.');
 }catch(e){console.error('BLOCKED: schema compatibility or deployment provenance failed: '+(e?.message??'unknown'));process.exitCode=2;}
}
