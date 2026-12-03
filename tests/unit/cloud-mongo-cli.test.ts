import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCloudMongoOperation,classifyCloudDatabaseInventory,confirmCloudDatabase}
  from '../../scripts/cloud-mongo-cli.mjs';

const expected=['accounts','quotaBuckets','drafts'];
const quota={bucketId:'global:media',schemaVersion:1,capacityBytes:15728640};
test('cloud initializer accepts exact explicit confirmation or interactive mode, never ambient npm settings',()=>{
  assert.deepEqual(parseCloudMongoOperation(['--check']),{mode:'check'});
  assert.deepEqual(parseCloudMongoOperation(['--initialize']),{mode:'initialize',confirmation:null});
  assert.deepEqual(parseCloudMongoOperation(['--initialize','--confirm-db=gildedin_dev']),
    {mode:'initialize',confirmation:'gildedin_dev'});
  for(const args of [[],['--initialize','--confirm-db'],['--initialize','--confirm-db=User','extra'],
    ['--initialize','--confirm-db=Other/DB'],['--check','--initialize']])
    assert.throws(()=>parseCloudMongoOperation(args));
});
test('cloud init refuses absent, wrong and unconfirmed non-TTY responses',async()=>{
  await assert.rejects(()=>confirmCloudDatabase('gildedin_dev','User'));
  await assert.rejects(()=>confirmCloudDatabase('gildedin_dev',null));
  await assert.rejects(()=>confirmCloudDatabase('gildedin_dev',null,{isTTY:true,ask:async()=> 'wrong'}));
  await assert.doesNotReject(()=>confirmCloudDatabase('gildedin_dev',null,
    {isTTY:true,ask:async(q:string)=>{assert.match(q,/gildedin_dev/);return 'gildedin_dev';}}));
  await assert.doesNotReject(()=>confirmCloudDatabase('gildedin_dev','gildedin_dev'));
});
test('cloud inventory classifies existing unknown collections as blocked even after ping',()=>{
  const x=classifyCloudDatabaseInventory(['customers','orders','quotaBuckets'],expected,quota,15728640);
  assert.equal(x.readiness,'foreign-collections');
  assert.equal(x.safeToInitialize,false);
  assert.equal(x.schemaInitialized,false);
  assert.equal(x.unmanagedCount,2);
});
test('cloud inventory permits only empty dedicated DB or fully validated owned schema',()=>{
  const empty=classifyCloudDatabaseInventory([],expected,null,15728640);
  assert.equal(empty.readiness,'empty-awaiting-init');assert.equal(empty.safeToInitialize,true);
  const full=classifyCloudDatabaseInventory(expected,expected,quota,15728640);
  assert.equal(full.readiness,'initialized');assert.equal(full.schemaInitialized,true);
  for(const x of [classifyCloudDatabaseInventory(['accounts'],expected,null,15728640),
    classifyCloudDatabaseInventory(expected,expected,null,15728640),
    classifyCloudDatabaseInventory(expected,expected,quota,15728641)]){
    assert.equal(x.readiness,'partial-schema');assert.equal(x.safeToInitialize,false);
  }
});
