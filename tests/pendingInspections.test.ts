import assert from 'node:assert/strict';
import test from 'node:test';
import { mergePendingInspections, hasSameRevision } from '../src/utils/pendingInspections';
import { validateInspection } from '../src/utils/validateInspection';
import { inspectionFixture } from './inspectionFixture';

test('server snapshots never replace queued local edits and offline new reports', () => {
  const remote = inspectionFixture({ customerName: 'Server' });
  const edited = inspectionFixture({ customerName: 'Local', syncStatus: 'PENDING_SYNC' });
  const created = inspectionFixture({ id: 'new', syncStatus: 'PENDING_SYNC' });
  const pending = { [edited.id]: { inspection: edited, revision: 'a' }, new: { inspection: created, revision: 'b' } };
  assert.deepEqual(mergePendingInspections([remote], pending), [edited, created]);
  assert.deepEqual(mergePendingInspections([], pending), [edited, created]);
  assert.equal(hasSameRevision(pending, edited.id, 'old'), false);
  assert.equal(hasSameRevision(pending, edited.id, 'a'), true);
});

test('malformed roll and defect values fail client validation', () => {
  assert.doesNotThrow(() => validateInspection(inspectionFixture()));
  assert.throws(() => validateInspection(inspectionFixture({ totalPoints: -1 })));
  const bad = inspectionFixture();
  bad.rolls[0].defects[0].severity = 10 as 4;
  assert.throws(() => validateInspection(bad));
});
