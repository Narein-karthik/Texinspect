import { createReportDefect, createReportRoll, isValidReportRoll } from './reportDraftRolls';
import { portableDraft } from '../../services/firebase/photoStorage';
import React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { usePanel } from '../../hooks/usePanel';
import { useReportDraft } from './useReportDraft';
import { reconcileReport, sameRevision, saveFailure } from './reportSave';
import { useStore } from '../../store';
import { Inspection } from '../../types';
import { compressEvidenceImage, photoErrorMessage, prepareRepresentativeImage } from '../../utils/evidenceImage';
import { calculateRollLengthMeters, calculateRollWeightKg } from '../../utils/inspectionCalculations';
import { buildReportEdits } from './reportEdits';

export function useReportEditor(inspection: Inspection, canEditReport: boolean) {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { panel, openPanel, closePanel } = usePanel();
  const isEditorOpen = panel === 'edit' && canEditReport;
  const updateInspection = useStore(state => state.updateInspection);
  const { draft, write: writeDraft, status: draftStatus } = useReportDraft(inspection);
  const hasDraft = !!draft && canEditReport;
  const editDraft = hasDraft ? draft.edited : inspection;
  const staleDraft = hasDraft && !sameRevision(editDraft, inspection);
  const restoring = draftStatus === 'restoring' || draftStatus === 'unavailable';
  const setEditDraft = (update: React.SetStateAction<Inspection>) => {
    if (restoring) return;
    writeDraft(previous => ({
      base: previous ? previous.base : inspection,
      edited: typeof update === 'function' ? update(previous?.edited ?? inspection) : update,
    }));
  };

  const downloadDraft = async () => {
    if (!hasDraft) return;
    let backup = editDraft;
    try {
      backup = await portableDraft(editDraft);
    } catch {
      setSaveError('Backup includes your local changes. Some saved photos could only be included as references.');
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `TexInspect-${id}-draft.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);
  const [isProcessingImage, setIsProcessingImage] = React.useState(false);
  const [imageError, setImageError] = React.useState('');
  const [saveError, setSaveError] = React.useState('');
  const imageRequest = React.useRef(0);
  const imagePending = React.useRef(false);
  const scrollPosition = React.useRef(0);
  const autoOpened = React.useRef(false);
  React.useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (query.get('edit') !== 'final' || !canEditReport || autoOpened.current) return;
    autoOpened.current = true;
    query.delete('edit');
    const report = { pathname: location.pathname, search: query.toString(), hash: location.hash };
    // Finish Report must leave the preview immediately below the editor in history.
    navigate(report, { replace: true, state: location.state });
    navigate(report, { state: { ...location.state, panel: 'edit' } });
  }, [canEditReport, location, navigate]);

  const openReportEditor = () => {
    if (!hasDraft) scrollPosition.current = 0;
    if (canEditReport && !isSavingEdit) openPanel('edit');
  };

  const closeReportEditor = () => {
    if (isSavingEdit) return;
    closePanel();
  };

  const discardChanges = () => {
    if (isSavingEdit) return;
    if (hasDraft && !window.confirm('Discard your unsaved changes to this report?')) return;
    imageRequest.current++;
    imagePending.current = false;
    setIsProcessingImage(false);
    setImageError('');
    setSaveError('');
    writeDraft(null);
    closePanel();
  };

  const updateDraftField = <K extends keyof Inspection>(
    field: K,
    value: Inspection[K]
  ) => {
    setEditDraft((draft) => draft ? { ...draft, [field]: value } : draft);
  };

  const isNewDraftRoll = (rollId: string) =>
    !(draft?.base ?? inspection).rolls.some((roll) => roll.id === rollId);

  const isNewDraftDefect = (rollId: string, defectId: string) =>
    !(draft?.base ?? inspection).rolls.find((roll) => roll.id === rollId)?.defects.some((defect) => defect.id === defectId);

  const addDraftRoll = () => {
    const rollId = crypto.randomUUID();
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: [...draft.rolls, createReportRoll(draft.rolls, rollId)],
    } : draft);
  };

  const removeDraftRoll = (rollId: string) => {
    if (!isNewDraftRoll(rollId)) return;
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: draft.rolls.filter((roll) => roll.id !== rollId),
    } : draft);
  };

  const addDraftDefect = (rollId: string) => {
    const defect = createReportDefect(crypto.randomUUID(), new Date().toISOString());
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: draft.rolls.map((roll) => roll.id === rollId
        ? { ...roll, defects: [...roll.defects, defect] }
        : roll),
    } : draft);
  };

  const removeDraftDefect = (rollId: string, defectId: string) => {
    if (!isNewDraftDefect(rollId, defectId)) return;
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: draft.rolls.map((roll) => roll.id === rollId
        ? { ...roll, defects: roll.defects.filter((defect) => defect.id !== defectId) }
        : roll),
    } : draft);
  };

  const updateDraftRoll = (
    rollId: string,
    updates: Partial<Inspection['rolls'][number]>
  ) => {
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: draft.rolls.map((roll) =>
        roll.id === rollId
          ? (() => {
            const nextRoll = { ...roll, ...updates };
            const gsm = Number(draft.gsm || 0);
            const width = Number(nextRoll.widthInches || 0);
            const uom = draft.quantitySummary?.uom;

            if (uom === 'Kgs') {
              if ('weightKg' in updates || 'widthInches' in updates) {
                const calculatedLength = calculateRollLengthMeters(
                  gsm,
                  width,
                  Number(nextRoll.weightKg || 0)
                );
                nextRoll.lengthYards = calculatedLength ?? 0;
              }
              return nextRoll;
            }

            if (uom === 'Meters') {
              if ('lengthYards' in updates || 'widthInches' in updates) {
                const calculatedWeight = calculateRollWeightKg(
                  gsm,
                  width,
                  Number(nextRoll.lengthYards || 0)
                );
                nextRoll.weightKg = calculatedWeight;
              }
              return nextRoll;
            }

            if ('weightKg' in updates && updates.weightKg !== undefined) {
              const calculatedLength = calculateRollLengthMeters(
                gsm,
                width,
                Number(updates.weightKg)
              );
              if (calculatedLength !== undefined) {
                nextRoll.lengthYards = calculatedLength;
              }
            } else if ('lengthYards' in updates || 'widthInches' in updates) {
              const calculatedWeight = calculateRollWeightKg(
                gsm,
                width,
                Number(nextRoll.lengthYards || 0)
              );
              if (calculatedWeight !== undefined) {
                nextRoll.weightKg = calculatedWeight;
              }
            }

            return nextRoll;
          })()
          : roll
      ),
    } : draft);
  };

  const updateDraftDefect = (
    rollId: string,
    defectId: string,
    updates: Partial<Inspection['rolls'][number]['defects'][number]>
  ) => {
    setEditDraft((draft) => draft ? {
      ...draft,
      rolls: draft.rolls.map((roll) =>
        roll.id === rollId
          ? {
            ...roll,
            defects: roll.defects.map((defect) =>
              defect.id === defectId ? { ...defect, ...updates } : defect
            ),
          }
          : roll
      ),
    } : draft);
  };

  const processPhoto = async (
    file: File | undefined,
    prepare: (source: File) => Promise<string>,
    apply: (photoUrl: string) => void
  ) => {
    if (!file || imagePending.current || isSavingEdit) return;
    const request = ++imageRequest.current;
    imagePending.current = true;
    setIsProcessingImage(true);
    setImageError('');
    setSaveError('');

    try {
      const photoUrl = await prepare(file);
      if (request === imageRequest.current) apply(photoUrl);
    } catch (error) {
      if (request === imageRequest.current) {
        if (prepare === compressEvidenceImage) setSaveError(photoErrorMessage(error));
        else setImageError(photoErrorMessage(error));
      }
    } finally {
      if (request === imageRequest.current) {
        imagePending.current = false;
        setIsProcessingImage(false);
      }
    }
  };

  const replaceDraftDefectPhoto = (rollId: string, defectId: string, file?: File) =>
    processPhoto(file, compressEvidenceImage, photoUrl => updateDraftDefect(rollId, defectId, { photoUrl }));

  const replaceRepresentativeFabricImage = (file?: File) =>
    processPhoto(file, prepareRepresentativeImage, photoUrl => updateDraftField('representativeFabricImageUrl', photoUrl));

  const updateDraftQuantity = (
    field: keyof NonNullable<Inspection['quantitySummary']>,
    value: string
  ) => {
    setEditDraft((draft) => draft ? {
      ...draft,
      quantitySummary: {
        ...draft.quantitySummary,
        [field]: value ? Number(value) : undefined,
      },
    } : draft);
  };

  const saveReportEdits = async () => {
    if (!id || !editDraft || !isEditorOpen || isSavingEdit || imagePending.current || restoring) return;

    if (editDraft.rolls.some((roll) => isNewDraftRoll(roll.id) && !isValidReportRoll(roll, editDraft.quantitySummary?.uom))) {
      setSaveError('Enter a roll number, width and quantity for each new roll. Check the fabric GSM if a measurement cannot be calculated.');
      return;
    }

    setIsSavingEdit(true);
    setSaveError('');

    try {
      const merged = reconcileReport(draft?.base, editDraft, inspection);
      await updateInspection(id, buildReportEdits(merged, inspection), { requireRemote: true, expected: inspection });
      imageRequest.current++;
      writeDraft(null);
      setImageError('');
      closePanel();
    } catch (error) {
      setSaveError(saveFailure(error));
    } finally {
      setIsSavingEdit(false);
    }
  };

  return {
    editDraft,
    scrollPosition,
    setEditDraft,
    isEditorOpen,
    hasDraft,
    draftStatus,
    restoring,
    downloadDraft,
    staleDraft,
    discardChanges,
    isSavingEdit,
    isProcessingImage,
    imageError,
    saveError,
    openReportEditor,
    closeReportEditor,
    isNewDraftRoll,
    isNewDraftDefect,
    addDraftRoll,
    removeDraftRoll,
    addDraftDefect,
    removeDraftDefect,
    updateDraftField,
    updateDraftRoll,
    updateDraftDefect,
    replaceDraftDefectPhoto,
    replaceRepresentativeFabricImage,
    updateDraftQuantity,
    saveReportEdits
  };
}

export type ReportEditorState = ReturnType<typeof useReportEditor>;
