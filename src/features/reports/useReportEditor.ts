import React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { usePanel } from '../../hooks/usePanel';
import { useTabState } from '../../hooks/useTabState';
import { useStore } from '../../store';
import { Inspection } from '../../types';
import { compressEvidenceImage, prepareRepresentativeImage } from '../../utils/evidenceImage';
import { calculateRollLengthMeters, calculateRollWeightKg } from '../../utils/inspectionCalculations';
import { buildReportEdits } from './reportEdits';

export function useReportEditor(inspection: Inspection | undefined, canEditReport: boolean) {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { panel, openPanel, closePanel } = usePanel();
  const isEditorOpen = panel === 'edit' && canEditReport;
  const updateInspection = useStore(state => state.updateInspection);
  const [draft, writeDraft, memoryOnly] = useTabState<Inspection | null>(`report:${id}`, null);
  const hasDraft = !!draft && canEditReport;
  const editDraft = hasDraft ? draft : inspection;
  const staleDraft = hasDraft && (draft.version !== inspection.version || draft.updatedAt !== inspection.updatedAt);
  const setEditDraft = (update: React.SetStateAction<Inspection>) => {
    writeDraft(previous => typeof update === 'function' ? update(previous ?? inspection) : update);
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
                if (calculatedLength !== undefined) {
                  nextRoll.lengthYards = calculatedLength;
                }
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
                if (calculatedWeight !== undefined) {
                  nextRoll.weightKg = calculatedWeight;
                }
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
    } catch {
      if (request === imageRequest.current) {
        if (prepare === compressEvidenceImage) {
          setSaveError('Unable to load the defect photo. Please try again.');
        } else {
          setImageError('Unable to load this photo. Please retry with a JPG, PNG or WebP image.');
        }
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
    if (!id || !editDraft || !isEditorOpen || isSavingEdit || imagePending.current || staleDraft) return;

    setIsSavingEdit(true);
    setSaveError('');

    try {
      await updateInspection(id, buildReportEdits(editDraft, inspection), { requireRemote: true });
      imageRequest.current++;
      writeDraft(null);
      setImageError('');
      closePanel();
    } catch {
      setSaveError('Unable to save the report. Your changes are still open. Check your internet connection and try again.');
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
    memoryOnly,
    staleDraft,
    discardChanges,
    isSavingEdit,
    isProcessingImage,
    imageError,
    saveError,
    openReportEditor,
    closeReportEditor,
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
