/** Deterministic UX fallbacks; does not substitute for a real browser or accessibility assessment. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {effectiveMotion,deriveSceneQuality,validMotionLevel} from '../../src/domain/design/motion.ts';
import {parseLocalTarget,localSmokeReady} from '../../scripts/assurance-browser-local.mjs';

test('20.4 reduced motion always overrides owner cinematic settings and visitor overrides',()=>{
 assert.equal(effectiveMotion('cinematic','cinematic',true),'off');
 assert.equal(effectiveMotion('standard','subtle',true),'off');
 assert.equal(effectiveMotion('subtle','off',false),'off');
});
test('20.4 only exact supported visitor settings are accepted',()=>{
 for(const x of ['off','subtle','standard','cinematic'])assert.equal(validMotionLevel(x),true);
 for(const x of ['javascript:',{},null,'CINEMATIC','extreme',10])assert.equal(validMotionLevel(x),false);
 assert.equal(effectiveMotion('standard','extreme',false),'standard');
});
test('20.6 WebGL is nonessential and paused when disabled or tab hidden',()=>{
 for(const motion of ['off','subtle','standard','cinematic'] as const){
  const quality=deriveSceneQuality({motion,density:'medium',visible:false});
  assert.deepEqual(quality,{quality:'off',pixelRatio:1,maxParticles:0,targetFps:0,run:false});
 }
 assert.equal(deriveSceneQuality({motion:'off',density:'medium',visible:true}).run,false);
});
test('20.6 sluggish hardware, high frame times, saveData and tiny core counts reduce effects',()=>{
 const fast=deriveSceneQuality({motion:'cinematic',density:'medium',frameMs:16,devicePixelRatio:4,hardwareConcurrency:8});
 const slow=deriveSceneQuality({motion:'cinematic',density:'medium',frameMs:58,devicePixelRatio:4,hardwareConcurrency:2,saveData:true});
 assert.equal(fast.quality,'high');assert.equal(slow.quality,'low');
 assert.ok(fast.maxParticles>slow.maxParticles);assert.ok(slow.pixelRatio<=fast.pixelRatio);
 assert.ok(fast.pixelRatio<=1.75);assert.ok(slow.targetFps<=15);
});
test('20.6 particle and resolution ceilings cannot be bypassed with pathological viewport values',()=>{
 for(const dpr of [Infinity,NaN,-1,0,1,3,1000]){
  const x=deriveSceneQuality({motion:'cinematic',density:'high',devicePixelRatio:dpr});
  assert.ok(x.maxParticles<=60&&x.maxParticles>=0);
  assert.ok(x.pixelRatio>=1&&x.pixelRatio<=1.75);
 }
});
test('20.4 read-only browser smoke rejects public hosts, HTTPS, subdomains, credentials and URL suffixes',()=>{
 for(const input of [
  'https://127.0.0.1:3000/','http://example.com:3000/','http://127.0.0.2:3000/',
  'http://localhost.evil.com:3000/','http://user:pass@localhost:3000/',
  'http://localhost:3000/dashboard','http://localhost:3000/?next=evil',
  'http://localhost:3000/#test','http://localhost:22/','http://[::1]:3000/',
  'http://localhost:3000@attacker.test/','file:///etc/passwd','http://localhost:3000//'
 ])assert.throws(()=>parseLocalTarget(input),/BROWSER_TARGET_/);
});
test('20.4 browser smoke needs explicit test environment and opt-in',()=>{
 assert.throws(()=>localSmokeReady({APP_ENV:'production',GILDEDIN_LOCAL_BROWSER_PROBE:'YES',GILDEDIN_LOCAL_BASE_URL:'http://localhost:3000/'}));
 assert.throws(()=>localSmokeReady({APP_ENV:'test',GILDEDIN_LOCAL_BASE_URL:'http://localhost:3000/'}));
 assert.equal(localSmokeReady({APP_ENV:'test',GILDEDIN_LOCAL_BROWSER_PROBE:'YES',GILDEDIN_LOCAL_BASE_URL:'http://127.0.0.1:3000/'}),'http://127.0.0.1:3000');
});
