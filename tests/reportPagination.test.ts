import assert from 'node:assert/strict';
import test from 'node:test';
import { paginateReports } from '../src/features/reports/pagination';

test('report pagination preserves every filtered item and clamps the page after deletion', () => {
  const records = Array.from({length: 61}, (_, i) => i);
  assert.deepEqual([...paginateReports(records, 1).items, ...paginateReports(records, 2).items, ...paginateReports(records, 3).items], records);
  assert.equal(paginateReports(records.slice(0, 12), 3).page, 1);
  assert.deepEqual(paginateReports([], 99), {page: 1, pageCount: 1, items: []});
});
