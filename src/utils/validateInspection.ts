import type { Inspection } from '../types';
export function validateInspection(inspection: Inspection) {
  const nonnegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!Array.isArray(inspection.rolls) || inspection.rolls.length > 100 || !nonnegative(inspection.totalPoints) || !nonnegative(inspection.pointsPer100Yds)) throw new Error('Invalid inspection totals or roll count.');
  for (const roll of inspection.rolls) {
    if (!nonnegative(roll.lengthYards) || !nonnegative(roll.widthInches) || !Array.isArray(roll.defects)) throw new Error('Invalid roll measurement.');
    for (const defect of roll.defects) {
      if (![1, 2, 3, 4].includes(defect.severity) || !nonnegative(defect.meterLocation) || (defect.comment?.length || 0) > 2000) throw new Error('Invalid defect details.');
    }
  }
}
