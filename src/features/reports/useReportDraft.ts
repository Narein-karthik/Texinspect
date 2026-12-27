import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { del, get, set } from 'idb-keyval';
import { tabKey } from '../../hooks/tabStorage';
import { useStore } from '../../store';
import type { Inspection } from '../../types';
import { sameRevision } from './reportSave';

export interface ReportDraft {
  base: Inspection | null;
  edited: Inspection;
}

type Status = 'restoring' | 'ready' | 'writing' | 'memory' | 'unavailable';
const unsaved = new Map<string, ReportDraft>();
const owners = new Map<string, symbol>();

// sessionStorage holds only a reference. Photo-heavy drafts live in IndexedDB.
// A different tab or account must not overwrite this tab's unfinished work.
function openDraft(key: string, report: Inspection) {
  let value = unsaved.get(key);
  let storageKey: string | undefined;
  let restore = false;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw?.startsWith('draft:' + key + ':')) {
      storageKey = raw;
      restore = !value;
    } else if (raw && !value) {
      // Migrate drafts from the previous release on the next edit.
      const old = JSON.parse(raw) as Inspection;
      if (old.id === report.id && old.inspectorId === report.inspectorId) {
        value = { base: sameRevision(old, report) ? report : null, edited: old };
      }
    }
  } catch { /* The in-memory copy remains available. */ }
  return { key, storageKey, restore, value, owner: Symbol(), sequence: 0 };
}

export function useReportDraft(report: Inspection) {
  const user = useStore(state => state.currentUser);
  const key = tabKey(user, 'report:' + report.id);
  // Layout remounts report pages on account, role or path changes.
  const [entry] = useState(() => openDraft(key, report));
  const [draft, setDraft] = useState(entry.value);
  const [status, setStatus] = useState<Status>(entry.restore ? 'restoring' : unsaved.has(key) ? 'memory' : 'ready');
  const latest = useRef(draft);

  useLayoutEffect(() => {
    owners.set(key, entry.owner);
    let active = true;
    if (entry.restore) {
      get<ReportDraft>(entry.storageKey).then(saved => {
        if (!active) return;
        if (!saved || saved.edited.id !== report.id || saved.edited.inspectorId !== user.id) {
          setStatus('unavailable');
          return;
        }
        latest.current = saved;
        setDraft(saved);
        setStatus('ready');
      }).catch(() => { if (active) setStatus('unavailable'); });
    }
    return () => { active = false; };
  }, [entry, key, report.id, user.id]);

  const write = useCallback((action: ((previous?: ReportDraft) => ReportDraft) | null) => {
    if (entry.key !== key || owners.get(key) !== entry.owner) return;
    const next = action?.(latest.current);
    latest.current = next;
    setDraft(next);
    const seq = ++entry.sequence;
    const current = () => entry.sequence === seq && owners.get(key) === entry.owner;
    if (!next) {
      unsaved.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
      if (entry.storageKey) void del(entry.storageKey).catch(() => {});
      entry.storageKey = undefined;
      setStatus('ready');
      return;
    }

    unsaved.set(key, next);
    const fallback = () => {
      if (!current()) return;
      try {
        // Keep small edits recoverable even on devices without IndexedDB.
        sessionStorage.setItem(key, JSON.stringify(next.edited));
        if (entry.storageKey) void del(entry.storageKey).catch(() => {});
        entry.storageKey = undefined;
        unsaved.delete(key);
        setStatus('ready');
      } catch {
        setStatus('memory');
      }
    };
    try {
      const pointer = entry.storageKey ?? ('draft:' + key + ':' + crypto.randomUUID());
      entry.storageKey = pointer;
      setStatus('writing');
      set(pointer, next).then(() => {
        if (!current()) return;
        // Do not replace a previous working draft with an unreadable pointer.
        sessionStorage.setItem(key, pointer);
        unsaved.delete(key);
        setStatus('ready');
      }).catch(fallback);
    } catch {
      fallback();
    }
  }, [entry, key]);

  useLayoutEffect(() => {
    if (status !== 'memory' && status !== 'writing') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);

  return { draft, write, status };
}
