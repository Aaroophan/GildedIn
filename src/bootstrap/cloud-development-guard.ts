/** Read-only preflight for a local Next.js process connected to Atlas.
 * Refuse unknown or uninitialized databases before any domain mutation can occur.
 * Never auto-create schema or media quotas from a public HTTP request.
 */
import type {MongoDatabase} from '../infrastructure/mongodb/driver.ts';
import {MONGO_COLLECTIONS} from '../infrastructure/mongodb/manifest.ts';
import {ConfigurationDenied} from '../server/config/preflight.ts';

export async function assertCloudDevelopmentDatabaseReady(db:MongoDatabase,capacity:number):Promise<void>{
  if(!db.listCollections||!Number.isSafeInteger(capacity)||capacity<1024||capacity>15*1048576)
    throw new ConfigurationDenied('cloud-development-schema-not-verifiable');
  const records=await db.listCollections({}).toArray();
  const observed=new Set(records.map(x=>x.name));
  const approved=new Set<string>(MONGO_COLLECTIONS);
  if(observed.size!==MONGO_COLLECTIONS.length||[...observed].some(x=>!approved.has(x)))
    throw new ConfigurationDenied('cloud-development-schema-not-initialized-or-foreign');
  const quota=await db.collection<{bucketId:string;schemaVersion:number;capacityBytes:number}>('quotaBuckets')
    .findOne({bucketId:'global:media'});
  if(!quota||quota.schemaVersion!==1||quota.capacityBytes!==capacity)
    throw new ConfigurationDenied('cloud-development-media-quota-not-initialized');
}
