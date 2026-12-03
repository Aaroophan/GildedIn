/** Pure operator CLI parsing and read-only MongoDB inventory decisions.
 * Keep this independent of the Mongo driver and of process.env for test isolation.
 */
export function parseCloudMongoOperation(args){
  if(args.length===1&&args[0]==='--check')return {mode:'check'};
  if(args[0]==='--initialize'&&args.length===1)return {mode:'initialize',confirmation:null};
  if(args[0]==='--initialize'&&args.length===2&&/^--confirm-db=[A-Za-z0-9_-]{1,100}$/.test(args[1]))
    return {mode:'initialize',confirmation:args[1].slice('--confirm-db='.length)};
  throw new Error('invalid-cloud-mongo-command');
}

export function classifyCloudDatabaseInventory(names,expected,marker,capacity){
  const observed=new Set(names),approved=new Set(expected);
  const unmanaged=[...observed].filter(name=>!approved.has(name));
  if(unmanaged.length)return {readiness:'foreign-collections',schemaInitialized:false,
    safeToInitialize:false,unmanagedCount:unmanaged.length,recognizedCount:observed.size-unmanaged.length};
  if(observed.size===0)return {readiness:'empty-awaiting-init',schemaInitialized:false,
    safeToInitialize:true,unmanagedCount:0,recognizedCount:0};
  const complete=observed.size===approved.size&&[...approved].every(name=>observed.has(name))&&
    marker?.bucketId==='global:media'&&marker?.schemaVersion===1&&marker?.capacityBytes===capacity;
  return {readiness:complete?'initialized':'partial-schema',schemaInitialized:complete,
    safeToInitialize:complete,unmanagedCount:0,recognizedCount:observed.size};
}

/** No default approval, no npm configuration shortcuts. Interactive consent must be deliberate.
 * The exact database name is safe to echo; connection secrets never are.
 */
export async function confirmCloudDatabase(database,provided,{isTTY=false,ask}={}){
  if(typeof provided==='string'){
    if(provided!==database)throw new Error('cloud-schema-exact-db-confirmation-required');
    return;
  }
  if(!isTTY||typeof ask!=='function')throw new Error('cloud-schema-exact-db-confirmation-required');
  const answer=await ask(`Type the exact Atlas database name "${database}" to authorize schema/index/quota writes (no deletes): `);
  if(answer?.trim()!==database)throw new Error('cloud-schema-exact-db-confirmation-required');
}
