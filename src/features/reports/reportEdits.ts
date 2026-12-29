import { Inspection } from '../../types';
import { generateCertificateRef } from '../../utils/certificate';
import { getDefaultFabricConstruction } from '../../utils/fabricConstruction';
import { scoreRolls } from '../inspections/inspectionCalculations';

export function buildReportEdits(editDraft: Inspection, inspection: Inspection): Partial<Inspection> {
  return {
    certificateRef: generateCertificateRef(
      editDraft.customerName,
      editDraft.supplierName,
      editDraft.inspectionDate
    ),
    customerName: editDraft.customerName.trim(),
    supplierName: editDraft.supplierName?.trim(),
    orderNumber: editDraft.orderNumber.trim(),
    styleRef: editDraft.styleRef?.trim() ?? '',
    referenceNumber: editDraft.referenceNumber?.trim(),
    fabricType: editDraft.fabricType?.trim() ?? '',
    fabricConstruction: getDefaultFabricConstruction(
      editDraft.fabricType,
      editDraft.fabricConstruction
    ),
    representativeFabricImageUrl: editDraft.representativeFabricImageUrl,
    quantitySummary: editDraft.quantitySummary,
    detailedResults: editDraft.detailedResults,
    color: editDraft.color?.trim() ?? '',
    gsm: editDraft.gsm,
    composition: editDraft.composition?.trim() ?? '',
    season: editDraft.season?.trim(),
    dyeLot: editDraft.dyeLot?.trim(),
    rolls: editDraft.rolls,
    ...scoreRolls(editDraft.rolls, inspection),
    version: (inspection.version || 1) + 1,
  };
}
