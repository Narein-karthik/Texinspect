import type { User } from '../types';

// Keep unsaved work in this tab, outside the synced inspection collection.
const fallback = new Map<string, unknown>();
const revisions = new Map<string, number>();

export function tabKey(user: Pick<User, 'id' | 'role'>, name: string) {
  return JSON.stringify(['tex-nav-v1', user.id, user.role, name]);
}

function read<T>(key: string, initial: T): T {
  if (fallback.has(key)) return fallback.get(key) as T;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return initial;
}

export function openTabEntry<T>(key: string, initial: T) {
  let revision = revisions.get(key);
  const entry = {
    value: read(key, initial),
    memoryOnly: fallback.has(key),
    activate() {
      revision = (revisions.get(key) ?? 0) + 1;
      revisions.set(key, revision);
    },
    write(value: T) {
      // Late save and image callbacks must not erase a newer edit after returning.
      if (revision !== revisions.get(key)) return;
      revision = (revision ?? 0) + 1;
      revisions.set(key, revision);
      entry.value = value;
      try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
        fallback.delete(key);
        entry.memoryOnly = false;
      } catch {
        fallback.set(key, value);
        entry.memoryOnly = true;
      }
    },
  };
  return entry;
}
