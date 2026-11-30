import test from 'node:test';
import assert from 'node:assert/strict';
import {assertAdditiveSchema,parseSchemaSnapshot,type SchemaSnapshot} from '../../src/domain/operations/schema-compatibility.ts';
const base=():SchemaSnapshot=>({schemaVersion:1,collections:{portfolios:{required:['portfolioId','status'],
 properties:{portfolioId:{bsonType:'string'},status:{enum:['active','suspended']}}}},
 indexes:{'portfolios:uq_portfolio':{collection:'portfolios',keys:{portfolioId:1},unique:true,ttl:false,partial:null}}});
test('19.8 unchanged/current additive schema is compatible with previous release',()=>assert.deepEqual(assertAdditiveSchema(base(),base()),[]));
test('19.8 new optional field is additive',()=>{const n=base();n.collections.portfolios.properties.newOpt={bsonType:'bool'};
 assert.deepEqual(assertAdditiveSchema(base(),n),[]);});
test('19.8 new required field triggers a migration',()=>{const n=base();n.collections.portfolios.required.push('securityVersion');
 assert.match(assertAdditiveSchema(base(),n).join(' '),/new-required-field/);});
test('19.8 dropping collection rejected',()=>{const n=base();delete n.collections.portfolios;
 assert.match(assertAdditiveSchema(base(),n).join(' '),/removed-collection/);});
test('19.8 dropping field rejected',()=>{const n=base();delete n.collections.portfolios.properties.status;
 assert.match(assertAdditiveSchema(base(),n).join(' '),/removed-field/);});
test('19.8 changed status enum rejected even if it looks additive',()=>{const n=base();n.collections.portfolios.properties.status={enum:['active','suspended','deleting']};
 assert.match(assertAdditiveSchema(base(),n).join(' '),/changed-validator/);});
test('19.8 missing old unique index rejected',()=>{const n=base();delete n.indexes['portfolios:uq_portfolio'];
 assert.match(assertAdditiveSchema(base(),n).join(' '),/removed-index/);});
test('19.8 changed index uniqueness rejected',()=>{const n=base();n.indexes['portfolios:uq_portfolio'].unique=false;
 assert.match(assertAdditiveSchema(base(),n).join(' '),/changed-index/);});
test('19.8 new unique index requires manual duplicate/race proof',()=>{const n=base();n.indexes['portfolios:uq_owner']={collection:'portfolios',keys:{ownerAccountId:1},unique:true,ttl:false,partial:null};
 assert.match(assertAdditiveSchema(base(),n).join(' '),/new-unique-index/);});
test('19.8 new nonunique index is compatible',()=>{const n=base();n.indexes['portfolios:ix_updated']={collection:'portfolios',keys:{updatedAt:-1},unique:false,ttl:false,partial:null};
 assert.deepEqual(assertAdditiveSchema(base(),n),[]);});
test('19.8 malformed snapshot rejected',()=>{
 for(const v of [null,{},[],{schemaVersion:2,collections:{},indexes:{}},
  {schemaVersion:1,collections:{c:'malformed'},indexes:{}}])assert.throws(()=>parseSchemaSnapshot(v));
});
