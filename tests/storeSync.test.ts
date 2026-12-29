import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { inspectionFixture } from './inspectionFixture';
import type { Inspection } from '../src/types';

async function isolatedStore() {
  const memory = new Map<string, unknown>();
  const network = { onLine: false };
  const auth = { currentUser: { uid: 'inspector-1' } };
  const writes: Inspection[] = [];
  let fail = false;
  let full = false;
  const service = { saveInspection: async (record: Inspection) => {
    writes.push(structuredClone(record));
    if (fail) throw new Error('mock failure');
    return record;
  }, deleteInspection: async () => {} };
  const mock = { get: async (k: string) => memory.get(k), set: async (k: string,v: unknown) => { if (full) throw new Error("storage full"); memory.set(k, structuredClone(v)); }, del: async (k: string) => { memory.delete(k); }, auth, inspectionService: service };
  const result = await build({ entryPoints: ['src/store.ts'], bundle: true, write: false, platform:'node', format:'cjs', plugins:[{ name:'store-fixture', setup(builder){
    builder.onResolve({filter:/^idb-keyval$|^\.\/services\/firebase\/(client|inspectionService)$/}, () => ({path:'mock',namespace:'fixture'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`const x=globalThis.__fixture; ${Object.keys(mock).map(k=>`export const ${k}=x.${k};`).join('\n')}`}));
  }}] });
  const module = {exports: {} as any};
  new Function('module','exports','globalThis','navigator', result.outputFiles[0].text)(module,module.exports,{__fixture:mock},network);
  const store = module.exports.useStore;
  const user = { id:'inspector-1', name:'Inspector', role:'INSPECTOR', factoryId:'factory-1' };
  await store.getState().beginSession(user);
  return { store, memory, network, auth, user, writes, service, fillDevice: () => { full = true; }, failWrites: (value: boolean) => { fail = value; } };
}

test('outbox persists offline, survives account switch, and retries failed writes', async () => {
  const { store, memory, network, auth, user, writes, failWrites } = await isolatedStore();
  const report = inspectionFixture({ syncStatus:'LOCAL_ONLY' });
  await store.getState().addInspection(report);
  await store.getState().updateInspection(report.id,{ customerName:'Offline edit' });
  store.getState().setInspections([report]);
  assert.equal(store.getState().inspections[0].customerName,'Offline edit');
  assert.equal(writes.length,0);
  assert.ok(memory.has('tex-inspect-pending-v2:inspector-1'));
  await store.getState().beginSession(null);
  auth.currentUser.uid='different';
  await store.getState().beginSession({...user,id:'different'});
  assert.deepEqual(store.getState().inspections,[]);
  auth.currentUser.uid='inspector-1';
  await store.getState().beginSession(user);
  assert.equal(store.getState().inspections[0].customerName,'Offline edit');
  network.onLine=true; failWrites(true);
  await store.getState().syncPending();
  assert.equal(store.getState().inspections[0].syncStatus,'PENDING_SYNC');
  failWrites(false);
  await store.getState().syncPending();
  assert.equal(store.getState().inspections[0].syncStatus,'SYNCED');
  assert.deepEqual(memory.get('tex-inspect-pending-v2:inspector-1'),{});
  assert.equal(writes.length,2); // one failed attempt, one successful retry
});

test('only the owning inspector may override a verdict and queued changes block a final save', async () => {
  const { store, user, network, writes } = await isolatedStore();
  const report = inspectionFixture({ factoryId: user.factoryId });
  const verdict = { isPass: false, verdictOverride: true };
  await store.getState().beginSession({ ...user, role: 'ADMIN' });
  store.getState().setInspections([report]);
  await assert.rejects(store.getState().updateInspection(report.id, verdict), /ownership/);
  await store.getState().beginSession(user);
  store.getState().setInspections([{ ...report, inspectorId: 'other' }]);
  await assert.rejects(store.getState().updateInspection(report.id, verdict), /ownership/);
  store.getState().setInspections([report]);
  await store.getState().updateInspection(report.id, verdict);
  network.onLine = true;
  await assert.rejects(store.getState().updateInspection(report.id, {}, { requireRemote: true }), /Sync the pending/);
  await store.getState().syncPending();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].isPass, false);
  assert.equal(writes[0].verdictOverride, true);
});

test('failed device persistence does not acknowledge an unsaved verdict', async () => {
  const { store, fillDevice, writes } = await isolatedStore();
  const report = inspectionFixture();
  store.getState().setInspections([report]);
  fillDevice();
  await assert.rejects(store.getState().updateInspection(report.id, { isPass: false }), /storage full/);
  assert.equal(store.getState().inspections[0].isPass, true);
  assert.equal(store.getState().inspections[0].syncStatus, 'SYNCED');
  assert.equal(writes.length, 0);
});

test('a late sync acknowledgement cannot clear a newer offline revision', async () => {
  const { store, network, service } = await isolatedStore();
  const report = inspectionFixture({ factoryId: 'factory-1' });
  store.getState().setInspections([report]);
  await store.getState().updateInspection(report.id, { customerName: 'First' });
  let release!: () => void;
  let started!: () => void;
  const upload = new Promise<void>(resolve => { release = resolve; });
  const inFlight = new Promise<void>(resolve => { started = resolve; });
  const history: string[] = [];
  service.saveInspection = async (item: Inspection, expected?: Partial<Inspection>) => {
    history.push(item.customerName);
    if (history.length === 1) {
      started();
      await upload;
      return { ...item, updatedAt: 'acknowledged' };
    }
    assert.equal(expected?.updatedAt, 'acknowledged');
    return item;
  };
  network.onLine = true;
  const completion = store.getState().syncPending();
  await inFlight;
  await store.getState().updateInspection(report.id, { customerName: 'Second' });
  release();
  await completion;
  assert.deepEqual(history, ['First', 'Second']);
  assert.equal(store.getState().inspections[0].customerName, 'Second');
  assert.equal(store.getState().inspections[0].syncStatus, 'SYNCED');
});
