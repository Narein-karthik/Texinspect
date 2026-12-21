import assert from 'node:assert/strict';
import test from 'node:test';
import { getProfileInitials, getProfileStats } from '../src/features/profile/profileStats';
import { inspectionFixture } from './inspectionFixture';

test('profile counts use only the inspector’s records and completed reports for rolls', () => {
  const inspections = [
    inspectionFixture(),
    inspectionFixture({ id: 'draft', status: 'DRAFT' }),
    inspectionFixture({ id: 'synced', status: 'SYNCED' }),
    inspectionFixture({ id: 'other', inspectorId: 'inspector-2' }),
  ];

  assert.deepEqual(getProfileStats(inspections, 'inspector-1'), { defectsLogged: 9, rollsCompleted: 4 });
  assert.deepEqual(getProfileStats(inspections, 'unknown'), { defectsLogged: 0, rollsCompleted: 0 });
});

test('profile initials come from the display name', () => {
  assert.equal(getProfileInitials('  Narein Karthik  '), 'NK');
  assert.equal(getProfileInitials('Alex'), 'A');
  assert.equal(getProfileInitials('  '), '');
});
