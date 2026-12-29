import type { Inspection } from '../../types';
import { ImagePreparationError } from '../../utils/evidenceImage';
import { ReportSizeError } from '../../utils/reportPhotos';

export type ReportRevision = Pick<Inspection, 'id' | 'inspectorId' | 'version' | 'updatedAt'>;

export function getRevision({ id, inspectorId, version, updatedAt }: Inspection): ReportRevision {
  return { id, inspectorId, version, updatedAt };
}

export function sameRevision(a: ReportRevision, b: ReportRevision) {
  return a.id === b.id && a.inspectorId === b.inspectorId &&
    a.version === b.version && a.updatedAt === b.updatedAt;
}

export class ReportConflict extends Error {
  constructor(message = 'A newer report is available. Your draft is still here. Retry to check for conflicting edits.') {
    super(message);
  }
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(key => equal(a[key], b[key]));
}

function mergeValue(base: any, edit: any, current: any, field: string): any {
  if (equal(base, edit) || equal(current, edit)) return current;
  if (equal(base, current)) return edit;
  if (Array.isArray(base) && Array.isArray(edit) && Array.isArray(current)
      && (field === 'rolls' || field === 'defects')) {
    // Merge new draft rows by stable ID. Only unsaved rows are removable in the editor.
    // Keep new rows and their ordering, and never resurrect deleted evidence.
    const result = [...current];
    for (const row of edit) {
      const original = base.find(item => item.id === row.id);
      if (equal(original, row)) continue;
      const index = current.findIndex(item => item.id === row.id);
      if (!original && index < 0) {
        result.push(row);
        continue;
      }
      if (!original && equal(row, current[index])) continue;
      if (!original || index < 0) throw new ReportConflict('A roll or defect changed or was removed. Your draft is preserved. Download a backup before reviewing the latest report.');
      result[index] = mergeValue(original, row, current[index], field);
    }
    return result;
  }
  if ([base, edit, current].every(value => value && typeof value === 'object' && !Array.isArray(value))) {
    const result = { ...current };
    for (const key of new Set([...Object.keys(base), ...Object.keys(edit)])) {
      if (!equal(base[key], edit[key])) result[key] = mergeValue(base[key], edit[key], current[key], key);
    }
    return result;
  }
  throw new ReportConflict('The same field changed in both copies. Your draft is preserved. Download a backup before reviewing the latest report.');
}

export function reconcileReport(base: Inspection | null, edited: Inspection, current: Inspection): Inspection {
  if (sameRevision(edited, current)) return edited;
  if (!base || !sameRevision(base, edited) || base.id !== current.id || base.inspectorId !== current.inspectorId) {
    throw new ReportConflict('This older draft cannot be combined safely. Download a backup before reviewing the latest report.');
  }
  return mergeValue(base, edited, current, 'report');
}

export function saveFailure(error: unknown) {
  if (error instanceof ReportConflict || error instanceof ImagePreparationError || error instanceof ReportSizeError) {
    return error.message;
  }
  const code = (error as { code?: string })?.code;
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') return 'Photo access denied. Keep this form open and contact your administrator.';
  if (code?.startsWith('storage/')) return 'Photo upload failed. Your changes are still here. Check the connection and retry.';
  if (code === 'permission-denied' || code === 'unauthenticated') {
    return 'Save denied for this account. Keep the draft open and contact your administrator.';
  }
  if (code === 'resource-exhausted') return 'The service has reached its quota. Keep your draft and retry later.';
  if (code === 'unavailable' || code === 'deadline-exceeded' || globalThis.navigator?.onLine === false) {
    return 'Could not reach the server. Keep this draft and retry when connected.';
  }
  if (code === 'invalid-argument' && /size|too large|bytes/i.test(String(error))) return new ReportSizeError().message;
  return 'Save failed. Your draft is still open. Retry or download a backup before leaving.';
}
