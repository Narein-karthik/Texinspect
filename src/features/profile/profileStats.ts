import type { Inspection } from '../../types';

export function getProfileStats(inspections: Inspection[], userId: string) {
  const ownInspections = inspections.filter((inspection) => inspection.inspectorId === userId);

  return {
    defectsLogged: ownInspections.reduce(
      (total, inspection) => total + inspection.rolls.reduce((count, roll) => count + roll.defects.length, 0),
      0
    ),
    rollsCompleted: ownInspections.reduce(
      (total, inspection) => total + (inspection.status === 'COMPLETED' || inspection.status === 'SYNCED' ? inspection.rolls.length : 0),
      0
    ),
  };
}

export function getProfileInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0].toUpperCase()).join('');
}
