import { useEffect, useRef, useState } from 'react';
import { saveFailure } from '../../reports/reportSave';
import { Modal } from '../../../components/common/Modal';
import {
  Camera, ImagePlus,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import { SpeechToTextButton } from '../../../components/common/SpeechToTextButton';
import { DEFECT_TYPES } from '../../../constants/inspection';
import { cn } from '../../../utils/classNames';
import { compressEvidenceImage, photoErrorMessage } from '../../../utils/evidenceImage';
import type { InspectionWorkflow } from '../useInspectionWorkflow';

export function AddDefectDialog({
  inspection,
  defect,
  setDefect,
  defectMemoryOnly,
  showAddDefect,
  setShowAddDefect,
  addDefect,
  photoEvidenceEnabled,
  handlePhotoEvidenceToggle,
  defectPhoto,
  setDefectPhoto,
  defectComment,
  setDefectComment
}: Pick<InspectionWorkflow, 'inspection' | 'defect' | 'setDefect' | 'defectMemoryOnly' | 'showAddDefect' | 'setShowAddDefect' | 'addDefect' | 'photoEvidenceEnabled' | 'handlePhotoEvidenceToggle' | 'defectPhoto' | 'setDefectPhoto' | 'defectComment' | 'setDefectComment'>) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef(false);

  useEffect(() => {
    if (!retry) return;
    const resume = () => form.current?.requestSubmit();
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [retry]);

  const choosePhoto = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file || pending.current) return;
    pending.current = true;
    setBusy('Preparing photo…');
    setError('');
    try {
      setDefectPhoto(await compressEvidenceImage(file));
    } catch (reason) {
      setError(photoErrorMessage(reason));
    } finally {
      input.value = '';
      pending.current = false;
      setBusy('');
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current || (photoEvidenceEnabled && !defectPhoto)) return;
    pending.current = true;
    setBusy('Saving defect…');
    setError('');
    setRetry(false);
    try {
      await addDefect(event);
    } catch (reason) {
      setRetry(!navigator.onLine);
      setError(navigator.onLine ? saveFailure(reason)
        : 'Offline. Keep this form open to retry when connected.');
    } finally {
      pending.current = false;
      setBusy('');
    }
  };

  return (
    <Modal label="Record Defect" onDismiss={() => !busy && setShowAddDefect(null)} className="p-4">
      <motion.div
        layoutId="defect-modal"
        initial={{ y: 200, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 200, opacity: 0 }}
        className="
                relative
                w-full
                max-w-lg
                max-h-[90vh]
                overflow-y-auto overscroll-contain
                bg-white
                rounded-[2rem]
                p-6
                shadow-2xl
              "
      >
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-lg font-bold">Record Defect</h3>

            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Adding to Roll{' '}
              {
                inspection.rolls.find(
                  (r) => r.id === showAddDefect.rollId
                )?.rollNumber
              }
            </p>
          </div>

          <button
            aria-label="Close defect form" disabled={!!busy}
            onClick={() => setShowAddDefect(null)}
            className="p-2 bg-gray-50 rounded-full"
          >
            <X size={18} />
          </button>
        </div>

        {defectMemoryOnly && <p role="alert">Keep this tab open until you save the defect.</p>}
        <form ref={form} onSubmit={submit} onChange={() => setRetry(false)}>
          <fieldset disabled={!!busy} className="min-w-0 space-y-5">
            {/* severity */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-gray-400 uppercase">
                Severity Point
              </label>

              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((pt) => (
                  <label key={pt} className="relative cursor-pointer">
                    <input
                      type="radio"
                      name="severity"
                      value={pt}
                      className="peer hidden"
                      required
                      checked={pt === defect.severity}
                      onChange={() => setDefect({ ...defect, severity: pt })}
                    />

                    <div className="h-12 border-2 border-gray-100 rounded-xl flex items-center justify-center font-black text-gray-400 peer-checked:border-blue-600 peer-checked:bg-blue-50 peer-checked:text-blue-600 transition-all uppercase text-xs">
                      {pt} PTS
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* inputs */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 uppercase">
                  Length (M)
                </label>

                <input
                  type="number"
                  name="meterLocation"
                  step="any" min="0"
                  value={defect.meterLocation}
                  onChange={event => setDefect({ ...defect, meterLocation: event.target.value })}
                  required
                  placeholder="0.0"
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 uppercase">
                  Defect Type
                </label>

                <select
                  name="type"
                  value={defect.type}
                  onChange={event => setDefect({ ...defect, type: event.target.value })}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
                >
                  {DEFECT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* photo preference */}
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-gray-50 px-4 py-3 border border-gray-100">
              <div>
                <div className="text-xs font-black uppercase tracking-widest text-gray-700">
                  Photo Evidence
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  {photoEvidenceEnabled ? 'Required for this defect' : 'No image needed'}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={photoEvidenceEnabled}
                aria-label="Photo Evidence"
                onClick={() => { setRetry(false); setError(''); handlePhotoEvidenceToggle(!photoEvidenceEnabled); }}
                className={cn(
                  "relative h-7 w-12 rounded-full p-1 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2",
                  photoEvidenceEnabled ? "bg-blue-600" : "bg-gray-300"
                )}
              >
                <span
                  className={cn(
                    "block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
                    photoEvidenceEnabled ? "translate-x-5" : "translate-x-0"
                  )}
                />
              </button>
            </div>

            {photoEvidenceEnabled && (
              <div className="space-y-2">
                {defectPhoto && (
                  <div className="relative overflow-hidden rounded-2xl">
                    <img src={defectPhoto} alt="Selected defect evidence" className="w-full max-h-48 object-contain bg-gray-100" />
                    <button type="button" onClick={() => { setDefectPhoto(null); setRetry(false); setError(''); }}
                      className="absolute top-2 right-2 rounded-xl bg-black/70 px-3 py-2 text-xs text-white">Remove</button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {(['camera', 'device'] as const).map(source => (
                    <label key={source} className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 px-1 py-5 text-xs font-bold text-gray-700 focus-within:ring-2 focus-within:ring-blue-500">
                      <input type="file" accept="image/*" capture={source === 'camera' ? 'environment' : undefined}
                        className="sr-only" onChange={event => choosePhoto(event.currentTarget)} />
                      {source === 'camera' ? <Camera size={24} /> : <ImagePlus size={24} />}
                      {source === 'camera' ? (defectPhoto ? 'Retake' : 'Take Photo') : (defectPhoto ? 'Replace Image' : 'Upload Image')}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* comment */}
            <div className="flex gap-2">
              <input
                name="comment"
                value={defectComment}
                onChange={(e) => setDefectComment(e.target.value)}
                placeholder="Optional notes..."
                className="min-w-0 flex-1 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
              />

              <SpeechToTextButton
                onTranscript={(text) =>
                  setDefectComment((prev) =>
                    prev ? `${prev} ${text}` : text
                  )
                }
              />
            </div>

          </fieldset>
          {error && <p role="alert" className="py-2 text-sm text-red-700">{error}</p>}
          <div className="sticky bottom-0 bg-white pt-4">
            <button
              type="submit" disabled={!!busy || (photoEvidenceEnabled && !defectPhoto)}
              className="w-full disabled:opacity-50 py-4 bg-rose-600 text-white font-bold rounded-2xl hover:bg-rose-700 transition-all shadow-lg shadow-rose-200 active:scale-95"
            >
              {busy || 'Log Defect'}
            </button>
          </div>
        </form>
      </motion.div>
    </Modal>
  );
}
