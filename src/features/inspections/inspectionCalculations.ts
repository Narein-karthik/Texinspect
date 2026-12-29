import type { Inspection, Roll } from '../../types';
import { calculateFourPointStats, getPassFailStatus } from '../../utils/inspectionCalculations';

// Lengths are stored in metres despite the legacy field name. Weighting each
// width by length makes the denominator the full inspected area.
export function calculateInspectionRollStats(rolls: Roll[]) {
  let totalPoints = 0;
  let length = 0;
  let lengthTimesWidth = 0;
  for (const roll of rolls) {
    length += roll.lengthYards;
    lengthTimesWidth += roll.lengthYards * roll.widthInches;
    for (const defect of roll.defects) totalPoints += defect.severity;
  }
  const width = length > 0 ? lengthTimesWidth / length : 0;
  return { totalPoints, pointsPer100: calculateFourPointStats(totalPoints, length, width) };
}

export function scoreRolls(rolls: Roll[], verdict?: Pick<Inspection, 'verdictOverride' | 'isPass'>) {
  const { totalPoints, pointsPer100 } = calculateInspectionRollStats(rolls);
  return {
    totalPoints,
    pointsPer100Yds: pointsPer100,
    isPass: verdict?.verdictOverride ? verdict.isPass : getPassFailStatus(pointsPer100) === 'PASS',
  };
}

export function chooseVerdict(inspection: Inspection, choice: 'Auto' | 'Pass' | 'Fail') {
  if (choice === 'Auto') {
    return { ...scoreRolls(inspection.rolls), verdictOverride: false };
  }
  return { ...scoreRolls(inspection.rolls), isPass: choice === 'Pass', verdictOverride: true };
}
