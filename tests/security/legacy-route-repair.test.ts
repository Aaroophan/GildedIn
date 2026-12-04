import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repairLegacyRobots,LEGACY_ROBOTS_SOURCE} from '../../scripts/repair-legacy-routes.mjs';

function fixture(fn:(appRoot:string)=>void){
  const root=mkdtempSync(join(tmpdir(),'gildedin-route-repair-'));
  const appRoot=join(root,'src','app');
  mkdirSync(join(appRoot,'robots.txt'),{recursive:true});
  writeFileSync(join(appRoot,'robots.txt','route.ts'),'export const GET=crawlerRobots;\n');
  try{fn(appRoot);}finally{rmSync(root,{recursive:true,force:true});}
}

test('repair removes only the known obsolete robots metadata file left by merging ZIPs',()=>fixture(appRoot=>{
  const old=join(appRoot,'robots.ts');writeFileSync(old,LEGACY_ROBOTS_SOURCE.replaceAll('\n','\r\n'));
  const cache=join(appRoot,'..','..','.next');mkdirSync(cache);writeFileSync(join(cache,'stale-route-manifest'),'obsolete');
  assert.deepEqual(repairLegacyRobots({appRoot}),{status:'removed-known-legacy-stub'});
  assert.equal(existsSync(old),false);
  assert.equal(existsSync(cache),false);
  assert.equal(existsSync(join(appRoot,'robots.txt','route.ts')),true);
  assert.deepEqual(repairLegacyRobots({appRoot}),{status:'already-clean'});
}));

test('repair refuses to delete modified source; no silent destruction of user edits',()=>fixture(appRoot=>{
  const old=join(appRoot,'robots.ts');
  const modified=LEGACY_ROBOTS_SOURCE+'// locally edited\n';writeFileSync(old,modified);
  assert.throws(()=>repairLegacyRobots({appRoot}),/ROUTE_REPAIR_REFUSED/);
  assert.equal(readFileSync(old,'utf8'),modified);
}));

test('repair refuses to delete if canonical host-aware replacement is missing or invalid',()=>fixture(appRoot=>{
  const old=join(appRoot,'robots.ts');writeFileSync(old,LEGACY_ROBOTS_SOURCE);
  writeFileSync(join(appRoot,'robots.txt','route.ts'),'export const GET=()=>new Response();');
  assert.throws(()=>repairLegacyRobots({appRoot}),/ROUTE_REPAIR_REFUSED/);
  assert.equal(existsSync(old),true);
}));

test('route repair runs before both Next dev and Next build and checked route remains canonical',()=>{
  const json=JSON.parse(readFileSync('package.json','utf8'));
  for(const command of ['predev','prebuild']){
    assert.match(json.scripts[command],/npm run repair:routing/);
    assert.match(json.scripts[command],/npm run check:routing/);
  }
  assert.equal(existsSync('src/app/robots.ts'),false);
  assert.equal(existsSync('src/app/robots.txt/route.ts'),true);
});
