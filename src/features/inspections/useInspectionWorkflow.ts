import React from 'react';
import { usePanel } from '../../hooks/usePanel';
import { useTabState } from '../../hooks/useTabState';
import { DEFECT_TYPES } from '../../constants/inspection';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../../store';
import { Defect, DefectType, Roll } from '../../types';
import { calculateRollLengthMeters, calculateRollWeightKg, getPassFailStatus } from '../../utils/inspectionCalculations';
import { calculateInspectionRollStats } from './inspectionCalculations';

export function useInspectionWorkflow() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const inspections = useStore((state) => state.inspections);
  const updateInspection = useStore((state) => state.updateInspection);
  const photoEvidenceEnabled = useStore((state) => state.photoEvidenceEnabled);
  const setPhotoEvidenceEnabled = useStore((state) => state.setPhotoEvidenceEnabled);

  const inspection = inspections.find((i) => i.id === id);

  const { panel, openPanel, closePanel } = usePanel();
  const [selectedRoll, setActiveRollId] = useTabState<string | null>(`active-roll:${id}`, null);
  // Forward must reopen the same roll even if another roll was selected after Back.
  const defectRoll = panel?.startsWith('defect:') ? panel.slice('defect:'.length) : null;
  const activeRoll = inspection.rolls.find(roll => roll.id === (defectRoll ?? selectedRoll)) ?? inspection.rolls[0];
  const activeRollId = activeRoll?.id;
  const showAddRoll = panel === 'roll';
  const setShowAddRoll = (show: boolean) => show ? openPanel('roll') : closePanel();
  const showAddDefect = defectRoll && activeRollId === defectRoll ? { rollId: defectRoll } : null;
  const setShowAddDefect = (target: { rollId: string } | null) => {
    if (target) openPanel(`defect:${target.rollId}`);
    else closePanel();
  };

  const [defect, setDefect, defectMemoryOnly] = useTabState(`defect:${id}:${activeRollId}`, {
    severity: 1, type: DEFECT_TYPES[0] as string, meterLocation: '', comment: '', photo: null as string | null, pendingId: undefined as string | undefined,
  });
  const { comment: defectComment, photo: defectPhoto } = defect;
  const setDefectComment = (change: React.SetStateAction<string>) => {
    setDefect(previous => ({ ...previous, comment: typeof change === 'function' ? change(previous.comment) : change }));
  };
  const setDefectPhoto = (photo: string | null) => setDefect(previous => ({ ...previous, photo }));
  const [addRollDraft, setAddRollDraft, rollMemoryOnly] = useTabState(`roll:${id}`, {
    rollNumber: '', shade: '', lengthYards: '', widthInches: '', weightKg: '',
  });

  const updateAddRollMeasure = (
    field: 'lengthYards' | 'widthInches' | 'weightKg',
    value: string
  ) => {
    setAddRollDraft((draft) => {
      const next = { ...draft, [field]: value };
      const gsm = Number(inspection?.gsm || 0);
      const width = Number(next.widthInches);
      const length = Number(next.lengthYards);
      const weight = Number(next.weightKg);
      const uom = inspection?.quantitySummary?.uom;

      if (uom === 'Kgs') {
        if (field === 'weightKg' || (field === 'widthInches' && next.weightKg)) {
          const calculatedLength = calculateRollLengthMeters(gsm, width, weight);
          next.lengthYards = calculatedLength ? String(calculatedLength) : '';
        }
        return next;
      }

      if (uom === 'Meters') {
        if (field === 'lengthYards' || (field === 'widthInches' && next.lengthYards)) {
          const calculatedWeight = calculateRollWeightKg(gsm, width, length);
          next.weightKg = calculatedWeight ? String(calculatedWeight) : '';
        }
        return next;
      }

      if (field === 'weightKg') {
        const calculatedLength = calculateRollLengthMeters(gsm, width, weight);
        next.lengthYards = calculatedLength ? String(calculatedLength) : '';
      } else if (field === 'lengthYards' || (field === 'widthInches' && next.lengthYards)) {
        const calculatedWeight = calculateRollWeightKg(gsm, width, length);
        next.weightKg = calculatedWeight ? String(calculatedWeight) : '';
      } else if (field === 'widthInches' && next.weightKg) {
        const calculatedLength = calculateRollLengthMeters(gsm, width, weight);
        next.lengthYards = calculatedLength ? String(calculatedLength) : '';
      }

      return next;
    });
  };

  const isWeightPrimary = inspection?.quantitySummary?.uom === 'Kgs';
  const usesAutomaticRollMeasure =
    inspection?.quantitySummary?.uom === 'Meters' || isWeightPrimary;

  const handleUpdate = (updates: Partial<typeof inspection>) => {
    if (id) updateInspection(id, updates);
  };

  const handlePhotoEvidenceToggle = (enabled: boolean) => {
    setPhotoEvidenceEnabled(enabled);

    if (!enabled) {
      setDefectPhoto(null);
    }
  };

  const handleManualVerdict = (isPass: boolean) => {
    handleUpdate({ isPass, verdictOverride: true });
  };

  const completeInspection = () => {
    if (inspection.status !== 'COMPLETED') handleUpdate({ status: 'COMPLETED' });
    navigate(`/reports/${inspection.id}?edit=final`, { state: { from: `/inspection/${inspection.id}` } });
  };

  const addRoll = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);
    const lengthYards = Number(addRollDraft.lengthYards);
    const widthInches = Number(addRollDraft.widthInches);
    const weightKg = Number(addRollDraft.weightKg);
    const uom = inspection?.quantitySummary?.uom;

    if (
      (uom === 'Meters' || uom === 'Kgs') &&
      (!lengthYards || !widthInches || !weightKg)
    ) {
      alert('Enter a valid quantity and width. GSM is also required to calculate the matching value.');
      return;
    }

    const newRoll: Roll = {
      id: crypto.randomUUID(),
      rollNumber: fd.get('rollNumber') as string,
      lengthYards,
      widthInches,
      weightKg,
      shade: fd.get('shade') as string,
      defects: [],
      status: 'PENDING',
      startTime: new Date().toISOString(),
    };

    const updatedRolls = [...inspection.rolls, newRoll];
    const { totalPoints, pointsPer100 } = calculateInspectionRollStats(updatedRolls);

    handleUpdate({
      rolls: updatedRolls,
      totalPoints,
      pointsPer100Yds: pointsPer100,
      isPass: inspection.verdictOverride
        ? inspection.isPass
        : getPassFailStatus(pointsPer100) === 'PASS',
    });

    setActiveRollId(newRoll.id);
    setShowAddRoll(false);
    setAddRollDraft({ rollNumber: '', shade: '', lengthYards: '', widthInches: '', weightKg: '' });
  };

  const addDefect = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!showAddDefect) return;

    if (photoEvidenceEnabled && !defectPhoto) {
      alert('Please attach defect evidence photo');
      return;
    }

    const fd = new FormData(e.currentTarget);

    const pendingId = defect.pendingId ?? crypto.randomUUID();
    setDefect(previous => ({ ...previous, pendingId }));
    const newDefect: Defect = {
      id: pendingId,
      meterLocation: Number(fd.get('meterLocation')),
      type: fd.get('type') as DefectType,
      severity: Number(fd.get('severity')) as 1 | 2 | 3 | 4,
      comment: defectComment || '',
      photoUrl: photoEvidenceEnabled ? defectPhoto || '' : '',
      timestamp: new Date().toISOString(),
    };

    const updatedRolls = inspection.rolls.map((r) => {
      if (r.id === showAddDefect.rollId) {
        return {
          ...r,
          defects: [...r.defects, newDefect],
        };
      }

      return r;
    });

    const { totalPoints, pointsPer100 } = calculateInspectionRollStats(updatedRolls);

    // A retry after an interrupted acknowledgement must not duplicate a defect.
    if (!activeRoll.defects.some(item => item.id === pendingId)) {
      await updateInspection(inspection.id, {
        rolls: updatedRolls,
        totalPoints,
        pointsPer100Yds: pointsPer100,
        isPass: inspection.verdictOverride ? inspection.isPass : getPassFailStatus(pointsPer100) === 'PASS',
        version: (inspection.version || 1) + 1,
      }, { requireRemote: true, expected: inspection });
    }

    setActiveRollId(showAddDefect.rollId);
    setDefect({ severity: 1, type: DEFECT_TYPES[0], meterLocation: '', comment: '', photo: null, pendingId: undefined });
    setShowAddDefect(null);
  };

  return {
    inspection,
    navigate,
    activeRollId,
    setActiveRollId,
    showAddRoll,
    setShowAddRoll,
    showAddDefect,
    setShowAddDefect,
    defectComment,
    setDefectComment,
    defectPhoto,
    setDefectPhoto,
    addRollDraft,
    setAddRollDraft,
    rollMemoryOnly,
    defect,
    setDefect,
    defectMemoryOnly,
    updateAddRollMeasure,
    activeRoll,
    isWeightPrimary,
    usesAutomaticRollMeasure,
    photoEvidenceEnabled,
    handlePhotoEvidenceToggle,
    handleManualVerdict,
    completeInspection,
    addRoll,
    addDefect
  };
}

export type InspectionWorkflow = ReturnType<typeof useInspectionWorkflow>;
