import type { ReportRevision } from '../features/reports/reportSave';
import type { Inspection } from '../types';

export type PendingInspection = { inspection: Inspection; revision: string; base?: ReportRevision };
export type PendingRecords = Record<string, PendingInspection>;

export function mergePendingInspections(remote: Inspection[], pending: PendingRecords): Inspection[] {
  const records = new Map(remote.map(item => [item.id, { ...item, syncStatus: 'SYNCED' as const } as Inspection]));
  for (const { inspection } of Object.values(pending)) records.set(inspection.id, inspection);
  return [...records.values()];
}

export function hasSameRevision(pending: PendingRecords, id: string, revision: string) {
  return pending[id]?.revision === revision;
}
