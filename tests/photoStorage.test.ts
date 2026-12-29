import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectionFixture } from './inspectionFixture';
import { storeNewPhotos } from '../src/services/firebase/photoStorage';

test('only new evidence is uploaded and the source draft stays intact', async () => {
  const base = inspectionFixture({ factoryId: 'factory-1' });
  base.rolls[0].defects[0].photoUrl = 'data:image/jpeg;base64,legacy';
  base.rolls[0].defects[1].photoUrl = 'evidence/old/report/photo.jpg';
  const draft = structuredClone(base);
  draft.rolls[1].defects[0].photoUrl = 'data:image/jpeg;base64,defect';
  draft.representativeFabricImageUrl = 'data:image/jpeg;base64,cover';
  const calls: string[] = [];
  const saved = await storeNewPhotos(draft, base, async (prefix, url) => {
    assert.equal(prefix, 'evidence/factory-1/inspector-1/inspection-1/');
    calls.push(url);
    return prefix + calls.length + '.jpg';
  });
  assert.deepEqual(calls, [draft.representativeFabricImageUrl, draft.rolls[1].defects[0].photoUrl]);
  assert.equal(saved.rolls[1].defects[0].photoUrl, 'evidence/factory-1/inspector-1/inspection-1/2.jpg');
  assert.equal(saved.representativeFabricImageUrl, 'evidence/factory-1/inspector-1/inspection-1/1.jpg');
  assert.deepEqual(saved.rolls[0], base.rolls[0]);
  assert.deepEqual(await storeNewPhotos(saved, saved, async () => assert.fail('duplicate upload')), saved);
});

test('failed uploads leave the complete draft available to retry', async () => {
  const base = inspectionFixture({ factoryId: 'factory-1' });
  const draft = structuredClone(base);
  draft.representativeFabricImageUrl = 'data:image/jpeg;base64,first';
  draft.rolls[0].defects[0].photoUrl = 'data:image/jpeg;base64,second';
  const before = structuredClone(draft);
  await assert.rejects(storeNewPhotos(draft, base, async (_, url) => {
    if (url.endsWith('second')) throw new Error('unavailable');
    return 'evidence/first';
  }), /unavailable/);
  assert.deepEqual(draft, before);
});
