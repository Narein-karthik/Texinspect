import { del, get, set } from 'idb-keyval';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { inspectionService } from './services/firebase/inspectionService';
import { Inspection, InspectionStore, User } from './types';
import { ReportConflict, sameRevision } from './features/reports/reportSave';
import { fitReportPhotos } from './utils/reportPhotos';

// Custom storage for idb-keyval to handle persistence in IndexedDB
const storage = {
  getItem: async (name: string): Promise<string | null> => {
    return (await get(name)) || null;
  },
  setItem: async (name: string, value: string): Promise<void> => {
    await set(name, value);
  },
  removeItem: async (name: string): Promise<void> => {
    await del(name);
  },
};

// Finish loading the local cache before Firebase establishes the active account.
// A late IndexedDB read must never replace the signed-in user or their reports.
let finishHydration: () => void;
export const storeReady = new Promise<void>(resolve => { finishHydration = resolve; });

export const useStore = create<InspectionStore>()(
  persist(
    (set, getStore) => ({
      inspections: [],
      syncQueue: [],
      currentUser: null,
      photoEvidenceEnabled: false,
      setCurrentUser: (user: User | null) => set({ currentUser: user }),
      setInspections: (inspections: Inspection[]) => set({ inspections }),
      setPhotoEvidenceEnabled: (enabled: boolean) => set({ photoEvidenceEnabled: enabled }),
      addInspection: async (inspection) => {
        set((state) => ({
          inspections: [inspection, ...state.inspections]
        }));

        // Try to sync to Firebase if online
        if (navigator.onLine) {
          try {
            await inspectionService.saveInspection(inspection);
            set((state) => ({
              inspections: state.inspections.map(i => i.id === inspection.id ? { ...i, syncStatus: 'SYNCED' } : i)
            }));
          } catch (error) {
            console.error("Sync failed, item in queue", error);
          }
        }
      },
      updateInspection: async (id, updates, options) => {
        if (options?.requireRemote) {
          const current = getStore().inspections.find((inspection) => inspection.id === id);
          if (!current) throw new Error('Inspection not found.');
          if (!navigator.onLine) throw new Error('Internet connection required to save this report.');

          if (options.expected && !sameRevision(current, options.expected)) throw new ReportConflict();
          const prepared = await fitReportPhotos({ ...current, ...updates });
          const saved = await inspectionService.saveInspection(prepared, current);
          set((state) => ({
            inspections: state.inspections.map((inspection) =>
              sameRevision(inspection, current) ? saved : inspection
            ),
          }));
          return;
        }

        set((state) => ({
          inspections: state.inspections.map((i) =>
            i.id === id ? { ...i, ...updates } : i
          ),
        }));

        const updated = getStore().inspections.find(i => i.id === id);
        if (updated && navigator.onLine) {
          try {
            await inspectionService.saveInspection(updated);
          } catch (error) {
            console.error("Update sync failed", error);
          }
        }
      },
      deleteInspection: async (id) => {
        if (getStore().currentUser?.role !== 'ADMIN') {
          throw new Error('Only administrators can delete reports.');
        }

        if (!navigator.onLine) {
          throw new Error('Connect to the internet before deleting a report.');
        }

        await inspectionService.deleteInspection(id);
        set((state) => ({
          inspections: state.inspections.filter((i) => i.id !== id),
        }));
      },
      addToSyncQueue: (item) =>
        set((state) => ({
          syncQueue: [...state.syncQueue, item]
        })),
      removeFromSyncQueue: (id) =>
        set((state) => ({
          syncQueue: state.syncQueue.filter((q) => q.id !== id)
        })),
    }),
    {
      name: 'tex-inspect-storage',
      onRehydrateStorage: () => () => finishHydration(),
      storage: createJSONStorage(() => storage as any),
    }
  )
);
