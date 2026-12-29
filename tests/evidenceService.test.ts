import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';
import { inspectionFixture } from './inspectionFixture';

async function simulatedStorage() {
  const files = new Map<string, Blob>();
  let uploads = 0;
  const mock = {
    getStorage: () => ({}),
    ref: (_: unknown, path: string) => path,
    getMetadata: async (path: string) => {
      if (!files.has(path)) throw { code: 'storage/object-not-found' };
      return {};
    },
    uploadBytesResumable: async (path: string, data: Uint8Array, meta: { contentType: string }) => {
      files.set(path, new Blob([data], { type: meta.contentType }));
      uploads++;
    },
    getBlob: async (path: string) => files.get(path),
  };
  const result = await build({
    entryPoints: ['src/services/firebase/photoStorage.ts'], bundle: true, write: false, platform: 'node', format: 'cjs',
    plugins: [{ name: 'storage-fixture', setup(builder) {
      builder.onResolve({ filter: /^firebase\/storage$/ }, () => ({ path: 'mock', namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: Object.keys(mock).map(key => 'export const ' + key + '=globalThis.__fixture.' + key + ';').join('\n'),
      }));
    } }],
  });
  const module = { exports: {} as typeof import('../src/services/firebase/photoStorage') };
  new Function('module','exports','globalThis',result.outputFiles[0].text)(module,module.exports,{ __fixture: mock });
  return { ...module.exports, files, uploadCount: () => uploads };
}

test('evidence uses private factory paths and never mutates the draft or reuploads saved images', async () => {
  const { storeNewPhotos, readPhoto, isStoredPhoto, uploadCount } = await simulatedStorage();
  assert.ok(isStoredPhoto('evidence/owner/report/legacy.jpg'));
  assert.ok(isStoredPhoto('storage://evidence/factory/owner/report/photo.jpg'));
  await assert.rejects(readPhoto('https://example.test/private'), /Invalid evidence path/);
  const original = inspectionFixture({ factoryId: 'factory-1', representativeFabricImageUrl: 'data:image/jpeg;base64,AA==' });
  original.rolls[0].defects[0].photoUrl = 'data:image/png;base64,AQ==';
  const updated = await storeNewPhotos(original);
  assert.match(updated.rolls[0].defects[0].photoUrl!, /^storage:\/\/evidence\/factory-1\/inspector-1\/inspection-1\/[a-f0-9]{64}\.png$/);
  assert.match(updated.representativeFabricImageUrl!, /^storage:\/\/evidence\/factory-1\/inspector-1\/inspection-1\/[a-f0-9]{64}\.jpg$/);
  assert.equal(uploadCount(), 2);
  assert.equal(original.rolls[0].defects[0].photoUrl,'data:image/png;base64,AQ==');
  await storeNewPhotos(updated);
  await storeNewPhotos(original);
  assert.equal(uploadCount(), 2);
  await assert.rejects(storeNewPhotos({ ...original, factoryId: undefined }), /factory assignment/);
});

test('real JPEG bytes round trip through simulated Storage and legacy references still resolve', async () => {
  const bytes = await readFile('src/assets/texinspect-hero.jpg');
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  const { storeNewPhotos, readPhoto, files } = await simulatedStorage();
  const original = inspectionFixture({ factoryId: 'factory-1' });
  original.rolls[0].defects[0].photoUrl = 'data:image/jpeg;base64,' + bytes.toString('base64');
  const stored = await storeNewPhotos(original);
  const reference = stored.rolls[0].defects[0].photoUrl!;
  const blob = await readPhoto(reference);
  assert.equal(blob.type, 'image/jpeg');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), bytes);
  const legacy = 'evidence/inspector-1/inspection-1/legacy.jpg';
  files.set(legacy, blob);
  assert.deepEqual(Buffer.from(await (await readPhoto(legacy)).arrayBuffer()), bytes);
});
