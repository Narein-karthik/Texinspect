import assert from 'node:assert/strict';
import test from 'node:test';
import { createReportDefect, createReportRoll, isValidReportRoll } from '../src/features/reports/reportDraftRolls';
import { buildReportEdits } from '../src/features/reports/reportEdits';
import { calculateFourPointStats } from '../src/utils/inspectionCalculations';
import { inspectionFixture } from './inspectionFixture';

test('new report rolls use the next number and the previous width without changing existing rolls', () => {
  const inspection = inspectionFixture();
  const original = structuredClone(inspection.rolls);
  const roll = createReportRoll(inspection.rolls, 'roll-3');
  assert.equal(roll.rollNumber, '3');
  assert.equal(roll.widthInches, 60);
  assert.equal(roll.lengthYards, 0);
  assert.deepEqual(roll.defects, []);
  assert.deepEqual(inspection.rolls, original);
  assert.equal(createReportRoll([], 'first').rollNumber, '1');
  assert.equal(createReportRoll([{ ...roll, rollNumber: '10' }, { ...roll, rollNumber: 'A' }], 'next').rollNumber, '11');
});

test('new rolls require measurements appropriate to the selected unit', () => {
  const roll = createReportRoll([], 'roll-1');
  assert.equal(isValidReportRoll(roll, 'Meters'), false);
  const measured = { ...roll, widthInches: 72, lengthYards: 48.82 };
  assert.equal(isValidReportRoll(measured, 'Meters'), false);
  assert.equal(isValidReportRoll({ ...measured, weightKg: 25 }, 'Kgs'), true);
  assert.equal(isValidReportRoll(measured, 'Pcs'), true);
});

test('a newly added roll and its defect are included in saved report calculations', () => {
  const inspection = inspectionFixture();
  const defect = { ...createReportDefect('d4', '2026-12-19T00:00:00Z'), type: 'Hole' as const, severity: 4 as const, meterLocation: 12, photoUrl: 'image' };
  const roll = { ...createReportRoll(inspection.rolls, 'roll-3'), widthInches: 72, lengthYards: 48.82, weightKg: 25, defects: [defect] };
  const draft = { ...inspection, rolls: [...inspection.rolls, roll] };
  const edits = buildReportEdits(draft, inspection);
  const length = 100 + 50 + 48.82;
  const width = (100 * 40 + 50 * 60 + 48.82 * 72) / length;
  assert.deepEqual(edits.rolls?.[2], roll);
  assert.equal(edits.totalPoints, 12);
  assert.equal(edits.pointsPer100Yds, calculateFourPointStats(12, length, width));
  assert.equal(inspection.rolls.length, 2);
});
