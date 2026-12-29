import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { inspectionFixture } from './inspectionFixture';
import type { Inspection, InspectionStore } from '../src/types';

test('report photo updates require a successful server save before changing the local inspection', async () => {
  const original = inspectionFixture();
  const writes: Inspection[] = [];
  let failSave = true;
  const navigator = { onLine: true };
  const fixture = {
    auth: { currentUser: { uid: original.inspectorId } },
    inspectionService: {
      async saveInspection(inspection: Inspection) {
        writes.push(inspection);
        if (failSave) throw new Error('Permission denied');
        return inspection;
      },
    },
    get: async () => undefined,
    set: async () => {},
    del: async () => {},
  };
  const result = await build({
    entryPoints: ['src/store.ts'], bundle: true, write: false, platform: 'node', format: 'cjs',
    plugins: [{ name: 'store-fixture', setup(builder) {
      builder.onResolve({ filter: /^(idb-keyval|\.\/services\/firebase\/(inspectionService|client))$/ }, () => ({ path: 'mock', namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: `const mock = globalThis.__storeFixture; ${Object.keys(fixture).map(key => `export const ${key} = mock.${key};`).join('\n')}`,
      }));
    } }],
  });
  const module = { exports: {} as { useStore: { getState(): InspectionStore } } };
  new Function('module', 'exports', 'globalThis', 'navigator', result.outputFiles[0].text)(
    module, module.exports, { __storeFixture: fixture }, navigator,
  );
  const store = module.exports.useStore;
  await store.getState().beginSession({ id: original.inspectorId, factoryId: 'factory-1', role: 'INSPECTOR', name: 'Inspector' });
  store.getState().setInspections([original]);
  const changes = { representativeFabricImageUrl: 'data:image/jpeg;base64,abc' };

  await assert.rejects(store.getState().updateInspection(original.id, changes, { requireRemote: true }), /Permission denied/);
  assert.equal(store.getState().inspections[0].representativeFabricImageUrl, original.representativeFabricImageUrl);

  navigator.onLine = false;
  await assert.rejects(store.getState().updateInspection(original.id, changes, { requireRemote: true }), /Internet connection/);
  assert.equal(writes.length, 1);

  navigator.onLine = true;
  failSave = false;
  await store.getState().updateInspection(original.id, changes, { requireRemote: true });
  assert.equal(writes[1].id, original.id);
  assert.equal(writes[1].inspectorId, original.inspectorId);
  assert.deepEqual(writes[1].rolls, original.rolls);
  assert.equal(store.getState().inspections[0].representativeFabricImageUrl, changes.representativeFabricImageUrl);
});
