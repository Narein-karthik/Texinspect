import type { Defect, QuantitySummary, Roll } from '../../types';

export function createReportRoll(rolls: Roll[], id: string): Roll {
  const usedNumbers = new Set(rolls.map((roll) => roll.rollNumber.trim()));
  const numericNumbers = rolls
    .map((roll) => Number(roll.rollNumber.trim()))
    .filter((number) => Number.isSafeInteger(number) && number > 0 && number < Number.MAX_SAFE_INTEGER);
  let nextNumber = Math.max(0, ...numericNumbers) + 1;
  while (usedNumbers.has(String(nextNumber))) nextNumber += 1;

  return {
    id,
    rollNumber: String(nextNumber),
    lengthYards: 0,
    widthInches: rolls.at(-1)?.widthInches || 0,
    shade: '',
    defects: [],
    status: 'PENDING',
  };
}

export function createReportDefect(id: string, timestamp: string): Defect {
  return {
    id,
    type: 'Other',
    severity: 1,
    meterLocation: 0,
    timestamp,
  };
}

export function isValidReportRoll(roll: Roll, uom?: QuantitySummary['uom']): boolean {
  const positive = (value: number | undefined) => typeof value === 'number' && Number.isFinite(value) && value > 0;
  return Boolean(roll.rollNumber.trim()) && positive(roll.widthInches) && positive(roll.lengthYards)
    && ((uom !== 'Meters' && uom !== 'Kgs') || positive(roll.weightKg));
}
