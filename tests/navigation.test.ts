import assert from 'node:assert/strict';
import test from 'node:test';
import { canPullToRefresh, getPullDistance } from '../src/hooks/usePullToRefresh';
import { openTabEntry, tabKey } from '../src/hooks/tabStorage';

test('only dashboard and report list allow refresh without open dialogs or pending work', () => {
  for (const path of ['/', '/reports']) {
    assert.equal(canPullToRefresh(path, undefined, false), true);
    assert.equal(canPullToRefresh(path, 'delete:1', false), false);
    assert.equal(canPullToRefresh(path, undefined, true), false);
  }
  for (const path of ['/reports/1', '/inspection/1', '/new', '/profile', '/login']) {
    assert.equal(canPullToRefresh(path, undefined, false), false);
  }
});

test('up and sideways gestures cancel a pull, while a deliberate downward pull reaches the threshold', () => {
  assert.equal(getPullDistance(0, -12), null);
  assert.equal(getPullDistance(120, 30), null);
  assert.ok(getPullDistance(0, 30) < 64);
  assert.ok(getPullDistance(0, 190) >= 64);
});

test('drafts stay scoped to the current account, role, report and roll', () => {
  const user = { id: 'user-1', role: 'INSPECTOR' } as const;
  const key = tabKey(user, 'defect:r1:roll1');
  assert.notEqual(key, tabKey({ ...user, role: 'ADMIN' }, 'defect:r1:roll1'));
  assert.notEqual(key, tabKey({ ...user, id: 'user-2' }, 'defect:r1:roll1'));
  assert.notEqual(key, tabKey(user, 'defect:r2:roll1'));
  assert.notEqual(key, tabKey(user, 'defect:r1:roll2'));
});

test('a late save cannot clear edits made after returning to the report', () => {
  const key = 'report:late-save';
  const first = openTabEntry<string | null>(key, null);
  first.write('first');
  const second = openTabEntry<string | null>(key, null);
  assert.equal(second.value, 'first');
  second.write('updated');
  first.write(null);
  assert.equal(openTabEntry(key, null).value, 'updated');
  second.write(null);
  assert.equal(openTabEntry(key, null).value, null);
});
