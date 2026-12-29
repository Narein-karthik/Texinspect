import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectionFixture } from './inspectionFixture';
import { fitReportPhotos, reportByteBudget, ReportSizeError } from '../src/utils/reportPhotos';
import { reconcileReport, ReportConflict, saveFailure } from '../src/features/reports/reportSave';

const photo = (length: number) => 'data:image/jpeg;base64,' + 'A'.repeat(length - 23);

test('the combined size of all photos is bounded, without changing the draft or removing evidence', async () => {
  const draft = inspectionFixture({ representativeFabricImageUrl: photo(10000) });
  const defects = draft.rolls.flatMap(r => r.defects);
  for (const defect of defects) defect.photoUrl = photo(500000);
  const original = JSON.stringify(draft);
  const compact = await fitReportPhotos(draft, async (_url, limit) => photo(limit));
  assert.ok(Buffer.byteLength(JSON.stringify(compact)) <= reportByteBudget);
  assert.equal(compact.representativeFabricImageUrl, draft.representativeFabricImageUrl);
  assert.equal(JSON.stringify(draft), original);
  assert.equal(compact.rolls.flatMap(r => r.defects).filter(d => d.photoUrl).length, defects.length);
  assert.equal(await fitReportPhotos(compact), compact);
});

test('an oversized text report is rejected without dropping fields', async () => {
  const draft = inspectionFixture({ composition: '界'.repeat(400000) });
  await assert.rejects(fitReportPhotos(draft), ReportSizeError);
  assert.equal(draft.composition.length, 400000);
});

test('separate changes survive a concurrent save, including inserted rolls and photo edits', () => {
  const base = inspectionFixture();
  const edited = structuredClone(base);
  edited.rolls[0].defects[0].photoUrl = photo(1000);
  const fresh = structuredClone(base);
  fresh.version++;
  fresh.rolls[0].defects[0].comment = 'Supplier note';
  fresh.rolls.unshift({ ...fresh.rolls[1], id: 'new' });
  const merged = reconcileReport(base, edited, fresh);
  assert.equal(merged.rolls[0].id, 'new');
  assert.equal(merged.rolls[1].defects[0].comment, 'Supplier note');
  assert.equal(merged.rolls[1].defects[0].photoUrl, photo(1000));
  assert.equal(fresh.rolls[1].defects[0].photoUrl, undefined);
});

test('conflicting edits, deleted rows and stale legacy drafts never silently overwrite a report', () => {
  const base = inspectionFixture();
  const edited = structuredClone(base);
  edited.rolls[0].defects[0].comment = 'local';
  const fresh = structuredClone(base);
  fresh.updatedAt = 'new';
  fresh.rolls[0].defects[0].comment = 'remote';
  assert.throws(() => reconcileReport(base, edited, fresh), ReportConflict);
  fresh.rolls.shift();
  assert.throws(() => reconcileReport(base, edited, fresh), ReportConflict);
  assert.throws(() => reconcileReport(null, edited, fresh), ReportConflict);
  assert.match(saveFailure({ code: 'permission-denied' }), /denied/);
  assert.match(saveFailure(new ReportSizeError()), /too large/);
});

test('new draft rows and independent remote changes are both preserved', () => {
  const base = inspectionFixture();
  const edit = structuredClone(base);
  const latest = structuredClone(base);
  edit.rolls.push({ ...edit.rolls[1], id: 'new-roll', defects: [] });
  edit.rolls[0].defects.push({ ...edit.rolls[0].defects[0], id: 'new-defect' });
  latest.version++;
  latest.rolls[0].defects[0].comment = 'remote note';
  const saved = reconcileReport(base, edit, latest);
  assert.equal(saved.rolls[0].defects[0].comment, 'remote note');
  assert.equal(saved.rolls[0].defects.at(-1)?.id, 'new-defect');
  assert.equal(saved.rolls.at(-1)?.id, 'new-roll');
  latest.rolls.push({ ...edit.rolls.at(-1)!, rollNumber: 'different' });
  assert.throws(() => reconcileReport(base, edit, latest), ReportConflict);
});
