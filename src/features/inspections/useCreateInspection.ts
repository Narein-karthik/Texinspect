import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTabState } from '../../hooks/useTabState';
import { useStore } from '../../store';
import { DetailedResultStatus, FabricConstruction, Inspection } from '../../types';
import { generateCertificateRef } from '../../utils/certificate';
import { getDefaultFabricConstruction } from '../../utils/fabricConstruction';

export function useCreateInspection() {
  const navigate = useNavigate();
  const addInspection = useStore((state) => state.addInspection);
  const currentUser = useStore((state) => state.currentUser);
  const { state } = useLocation();
  const [draft, writeDraft, memoryOnly] = useTabState<Partial<Inspection> | null>('new-inspection', null);
  const step: number = draft ? state?.wizardStep ?? 1 : 1;
  const pending = React.useRef<Inspection | null>(null);
  const [initial] = useState<Partial<Inspection>>(() => ({
    customerName: '',
    supplierName: '',
    orderNumber: '',
    styleRef: '',
    fabricType: '',
    color: '',
    gsm: 0,
    composition: '',
    fabricConstruction: {},
    quantitySummary: { uom: 'Meters' },
    season: '',
    inspectorName: currentUser?.name || 'Inspector',
    inspectorId: currentUser?.id || '',
    inspectionDate: new Date().toISOString(),
    rolls: [],
    status: 'DRAFT',
    totalPoints: 0,
    pointsPer100Yds: 0,
    isPass: true,
  }));
  const formData = draft ?? initial;
  const setFormData = (update: (previous: Partial<Inspection>) => Partial<Inspection>) =>
    writeDraft(previous => update(previous ?? initial));

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      if (name === 'fabricType') {
        return {
          ...prev,
          fabricType: value,
          fabricConstruction: getDefaultFabricConstruction(value, prev.fabricConstruction),
        };
      }

      return { ...prev, [name]: name === 'gsm' ? Number(value) : value };
    });
  };

  const handleConstructionChange = (
    name: keyof FabricConstruction,
    value: string
  ) => {
    setFormData((prev) => ({
      ...prev,
      fabricConstruction: {
        ...getDefaultFabricConstruction(prev.fabricType, prev.fabricConstruction),
        [name]: name === 'gsm' ? Number(value) : value,
      },
      gsm: name === 'gsm' ? Number(value) : prev.gsm,
    }));
  };

  const handleQuantityChange = (
    name: keyof NonNullable<Inspection['quantitySummary']>,
    value: string
  ) => {
    setFormData((prev) => ({
      ...prev,
      quantitySummary: {
        ...prev.quantitySummary,
        [name]: value ? Number(value) : undefined,
      },
    }));
  };

  const handleQuantityUomChange = (
    value: NonNullable<NonNullable<Inspection['quantitySummary']>['uom']>
  ) => {
    setFormData((prev) => ({
      ...prev,
      quantitySummary: {
        ...prev.quantitySummary,
        uom: value,
        customUom: value === 'Others' ? prev.quantitySummary?.customUom : undefined,
      },
    }));
  };

  const handleCustomUomChange = (value: string) => {
    setFormData((prev) => ({
      ...prev,
      quantitySummary: {
        ...prev.quantitySummary,
        uom: 'Others',
        customUom: value,
      },
    }));
  };

  const handleQualityCheckpointChange = (
    checkpoint: string,
    updates: { result?: DetailedResultStatus; remarks?: string }
  ) => {
    setFormData((prev) => ({
      ...prev,
      detailedResults: {
        ...prev.detailedResults,
        [checkpoint]: {
          result: prev.detailedResults?.[checkpoint]?.result || 'N/A',
          remarks: prev.detailedResults?.[checkpoint]?.remarks || '',
          ...updates,
        },
      },
    }));
  };

  const handleNext = () => {
    if (step >= 5 || !formData.customerName?.trim()) return;
    navigate('/new', { state: { ...state, wizardStep: step + 1 } });
  };
  const handleBack = () => {
    if (step > 1 || state?.from) navigate(-1);
    else navigate('/', { replace: true });
  };
  const discard = () => {
    if (!window.confirm('Discard this unfinished inspection setup?')) return;
    writeDraft(null);
    handleBack();
  };

  // Unwind the wizard before replacing its first entry. Back from the new
  // inspection should return to the starting page, never a completed form.
  React.useLayoutEffect(() => {
    if (step !== 1 || !pending.current) return;
    const record = pending.current;
    pending.current = null;
    writeDraft(null);
    navigate(`/inspection/${record.id}`, { replace: true, state: { from: state?.from } });
  }, [step, navigate, state, writeDraft]);

  const handleSave = async () => {
    if (pending.current || step !== 5 || !formData.customerName?.trim()) return;
    const id = crypto.randomUUID();
    const inspectionDate = formData.inspectionDate || new Date().toISOString();
    const newInspection = {
      ...formData,
      id,
      version: 1,
      logs: [],
      inspectorName: currentUser.name,
      inspectorId: currentUser.id,
      factoryId: currentUser.factoryId,
      inspectionDate,
      certificateRef: generateCertificateRef(
        formData.customerName,
        formData.supplierName,
        inspectionDate
      ),
      fabricConstruction: getDefaultFabricConstruction(
        formData.fabricType,
        formData.fabricConstruction
      ),
    } as Inspection;
    pending.current = newInspection;
    try {
      await addInspection(newInspection);
    } catch {
      pending.current = null;
      alert('Could not save on this device. Your form is still open. Please retry.');
      return;
    }
    navigate(1 - step);
  };

  const steps = [
    { id: 1, title: 'Order Info' },
    { id: 2, title: 'Fabric Details' },
    { id: 3, title: 'Initial Qty' },
    { id: 4, title: 'Summary' },
    { id: 5, title: 'Quality Checks' },
  ];

  return {
    discard,
    memoryOnly,
    hasDraft: !!draft,
    step,
    formData,
    handleInputChange,
    handleConstructionChange,
    handleQuantityChange,
    handleQuantityUomChange,
    handleCustomUomChange,
    handleQualityCheckpointChange,
    handleNext,
    handleBack,
    handleSave,
    steps
  };
}

export type CreateInspectionForm = ReturnType<typeof useCreateInspection>;
