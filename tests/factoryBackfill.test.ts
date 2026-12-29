import assert from 'node:assert/strict';
import test from 'node:test';
import {planFactoryBackfill} from '../scripts/factoryBackfillPlan.mjs';
const users=[{id:'u1',factoryId:'factory-a',updateTime:'1:0'},{id:'u2',updateTime:'2:0'}];
const reports=[{id:'r1',ownerId:'u1',updateTime:'3:0'},{id:'r2',ownerId:'u2',updateTime:'4:0'},{id:'r3',ownerId:'u1',factoryId:'factory-a',updateTime:'5:0'}];
test('unverified default assignments are not inferred',()=>{
  const plan=planFactoryBackfill(users,reports);
  assert.equal(plan.actions.length,0);
  assert.equal(plan.counts.blockers,5);
});
test('verified assignments backfill only missing fields and preserve matching reports',()=>{
  const plan=planFactoryBackfill(users,reports,{assignments:{u1:'factory-a',u2:'factory-b'}});
  assert.equal(plan.counts.blockers,0);
  assert.deepEqual(plan.actions.map(a=>[a.kind,a.id,a.factoryId]),[['user','u2','factory-b'],['inspection','r1','factory-a'],['inspection','r2','factory-b']]);
});
test('conflicting factories and orphaned reports block migration',()=>{
  const plan=planFactoryBackfill(users,[...reports,{id:'r4',ownerId:'missing'},{id:'r5',ownerId:'u1',factoryId:'factory-b'}],{assignments:{u1:'factory-a',u2:'factory-b'}});
  assert.deepEqual(plan.blockers.map(b=>b.kind),['unverified-report-owner','report-factory-conflict']);
});
