import { ReportConflict, sameRevision, getRevision } from './features/reports/reportSave';
import { del, get, set } from 'idb-keyval';
import { create } from 'zustand';
import { inspectionService } from './services/firebase/inspectionService';
import { auth } from './services/firebase/client';
import { Inspection, InspectionStore, User } from './types';
import { validateInspection } from './utils/validateInspection';
import { reportError } from './utils/errorMonitoring';
import { hasSameRevision, mergePendingInspections, type PendingRecords } from './utils/pendingInspections';

const pendingKey = (uid: string) => `tex-inspect-pending-v2:${uid}`;
let session = 0;
let pending: PendingRecords = {};
let remote: Inspection[] = [];
let persistence: Promise<unknown> = Promise.resolve();
let flushing: Promise<void> | null = null;
let flushSession = -1;

class FactoryMismatch extends Error {}

function persistPending(uid: string, records: PendingRecords) {
  const snapshot = structuredClone(records);
  const operation = persistence.catch(() => undefined).then(() => set(pendingKey(uid), snapshot));
  persistence = operation;
  return operation;
}

export const useStore = create<InspectionStore>()((setState, state) => {
  const refresh = () => setState({ inspections: mergePendingInspections(remote, pending) });
  const active = (uid: string, generation: number) => session === generation && state().currentUser?.id === uid && auth.currentUser?.uid === uid;
  function verifyOwner(inspection: Inspection) {
    const user = state().currentUser;
    if (!user || user.role !== 'INSPECTOR' || auth.currentUser?.uid !== user.id ||
        inspection.inspectorId !== user.id || !user.factoryId ||
        (inspection.factoryId && inspection.factoryId !== user.factoryId)) {
      throw new Error('Inspection ownership or factory could not be verified.');
    }
    validateInspection(inspection);
    return user;
  }

  async function enqueue(inspection: Inspection, previous?: Inspection) {
    const { id: uid, factoryId } = verifyOwner(inspection);
    const generation = session;
    const before = pending[inspection.id];
    const record = {
      inspection: { ...inspection, factoryId, syncStatus: 'PENDING_SYNC' as const },
      revision: crypto.randomUUID(),
      base: before ? before.base : previous ? getRevision(previous) : undefined,
    };
    pending = { ...pending, [inspection.id]: record };
    refresh();
    try {
      await persistPending(uid, pending);
    } catch (error) {
      reportError('inspection.local_save', error);
      if (active(uid, generation) && hasSameRevision(pending, inspection.id, record.revision)) {
        if (before) pending[inspection.id] = before;
        else delete pending[inspection.id];
        refresh();
        setState({ syncError: 'Unable to save locally. Keep this page open and retry.' });
      }
      throw error;
    }
    if (active(uid, generation) && navigator.onLine) void state().syncPending();
  }
  return {
    inspections: [], syncQueue: [], currentUser: null, photoEvidenceEnabled: false, authReady: false, syncError: '',
    setCurrentUser: (user: User | null) => {
      if (user && user.id === state().currentUser?.id && auth.currentUser?.uid === user.id) {
        setState({ currentUser: { ...state().currentUser!, name: user.name } });
      }
    },
    beginSession: async (user: User | null) => {
      const generation = ++session;
      pending = {}; remote = [];
      setState({ currentUser: null, inspections: [], syncQueue: [], authReady: false, syncError: '', photoEvidenceEnabled: false });
      if (!user || user.role !== 'INSPECTOR') {
        setState({ currentUser: user, authReady: true });
        return;
      }
      try {
        await persistence.catch(() => undefined);
        const saved = await get<PendingRecords>(pendingKey(user.id)) || {};
        // Recover older explicitly pending drafts; never restore cached roles or other users' reports.
        const legacy = await get<string>('tex-inspect-storage');
        if (generation !== session || auth.currentUser?.uid !== user.id) return;
        const recovered = Object.fromEntries(Object.entries(saved).filter(([id, value]) =>
          id === value.inspection.id && value.inspection.inspectorId === user.id));
        if (Object.values(recovered).some(({ inspection }) => inspection.factoryId && inspection.factoryId !== user.factoryId)) {
          throw new FactoryMismatch();
        }
        if (legacy) {
          const old = JSON.parse(legacy)?.state;
          if (old?.currentUser?.id === user.id) {
            for (const item of (old.inspections || []) as Inspection[]) {
              if (item.inspectorId === user.id && (!item.factoryId || item.factoryId === user.factoryId) && ['LOCAL_ONLY', 'PENDING_SYNC', 'ERROR'].includes(item.syncStatus) && !recovered[item.id]) {
                recovered[item.id] = { inspection: item, revision: crypto.randomUUID() };
              }
            }
            await set(`tex-inspect-legacy-recovery:${user.id}`, (old.inspections || []).filter((item: Inspection) => item.inspectorId === user.id));
            await persistPending(user.id, recovered);
            await del('tex-inspect-storage');
          }
        }
        if (generation !== session || auth.currentUser?.uid !== user.id) return;
        pending = recovered;
        setState({ currentUser: user, authReady: true }); refresh();
      } catch (error) {
        reportError('inspection.cache_load', error);
        if (generation === session && auth.currentUser?.uid === user.id) {
          setState({ authReady: true, syncError: error instanceof FactoryMismatch
            ? 'Local drafts belong to a previous factory. Contact an administrator before continuing.'
            : 'Unable to recover local drafts. Reload and retry.' });
        }
      }
    },
    setInspections: (items) => { remote = items; refresh(); },
    setPhotoEvidenceEnabled: (enabled) => setState({ photoEvidenceEnabled: enabled }),
    addInspection: enqueue,
    updateInspection: async (id, updates, options) => {
      const item = state().inspections.find(i => i.id === id);
      if (!item) throw new Error('Inspection not found.');
      if (options?.expected && !sameRevision(item, options.expected)) throw new ReportConflict();
      const { id: uid, factoryId } = verifyOwner(item);
      const edited = {
        ...item, ...updates, id, inspectorId: uid, factoryId,
        version: (item.version ?? 0) + 1,
      };
      if (!options?.requireRemote) return enqueue(edited, item);
      // A final report save is acknowledged by the server. Never let the
      // offline queue overwrite it or dismiss the editor on a failed save.
      if (!navigator.onLine) throw new Error('Internet connection required to save this report.');
      if (pending[id]) throw new ReportConflict('Sync the pending inspection first. Your draft is still here.');
      const generation = session;
      validateInspection(edited);
      const saved = await inspectionService.saveInspection({ ...edited, syncStatus: 'SYNCED' }, item);
      if (!active(uid, generation)) return;
      remote = remote.map(current => sameRevision(current, item) ? saved : current);
      refresh();
    },
    syncPending: async () => {
      const uid = state().currentUser?.id;
      const generation = session;
      if (!uid || !active(uid, generation) || !navigator.onLine) return;
      if (flushing && flushSession === generation) return flushing;
      flushSession = generation;
      const job = (async () => {
        try {
          while (active(uid, generation) && navigator.onLine) {
            const next = Object.values(pending)[0];
            if (!next) break;
            await persistPending(uid, pending);
            if (!active(uid, generation)) break;
            if (!hasSameRevision(pending, next.inspection.id, next.revision)) continue;
            const { factoryId } = verifyOwner(next.inspection);
            const saved = await inspectionService.saveInspection({
              ...next.inspection, factoryId, syncStatus: 'SYNCED',
            }, next.base);
            if (!active(uid, generation)) break;
            remote = [...remote.filter(i => i.id !== saved.id), saved];
            if (hasSameRevision(pending, saved.id, next.revision)) {
              delete pending[saved.id];
            } else if (pending[saved.id]) {
              // Another edit arrived during the upload. Its next transaction
              // must compare with the revision we have just committed.
              pending[saved.id].base = getRevision(saved);
            }
            refresh();
            await persistPending(uid, pending);
          }
          if (active(uid, generation)) setState({ syncError: '' });
        } catch (error) {
          reportError('inspection.sync', error);
          if (active(uid, generation)) setState({ syncError: error instanceof ReportConflict
            ? 'The server copy changed. Your draft is retained. Review it before syncing.'
            : 'Sync failed. Your pending drafts are retained. Retry when connected.' });
        }
      })();
      flushing = job;
      try { await job; } finally { if (flushing === job) flushing = null; }
    },
    deleteInspection: async (id) => {
      if (state().currentUser?.role !== 'ADMIN' || !navigator.onLine) throw new Error('An online administrator is required.');
      if (pending[id]) throw new Error('Sync pending edits before deleting.');
      const generation = session;
      await inspectionService.deleteInspection(id);
      if (generation !== session) return;
      remote = remote.filter(i => i.id !== id); refresh();
    },
    addToSyncQueue: (item) => setState(s => ({ syncQueue: [...s.syncQueue, item] })),
    removeFromSyncQueue: (id) => setState(s => ({ syncQueue: s.syncQueue.filter(q => q.id !== id) })),
  };
});
