import { useLayoutEffect, useRef } from 'react';
import { Modal } from '../../../components/common/Modal';
import {
  Plus,
  Save,
  X
} from 'lucide-react';
import type { ReportEditorState } from '../useReportEditor';
import { ReportConstructionFields } from './ReportConstructionFields';
import { ReportDetailsFields } from './ReportDetailsFields';
import { ReportImageField } from './ReportImageField';
import { ReportQuantityFields } from './ReportQuantityFields';
import { ReportRollFields } from './ReportRollFields';

export function ReportEditor({ editor }: { editor: ReportEditorState }) {
  const {
    editDraft,
    setEditDraft,
    isSavingEdit,
    isNewDraftRoll,
    isNewDraftDefect,
    addDraftRoll,
    removeDraftRoll,
    addDraftDefect,
    removeDraftDefect,
    isProcessingImage,
    imageError,
    saveError,
    closeReportEditor,
    hasDraft,
    draftStatus,
    restoring,
    downloadDraft,
    staleDraft,
    discardChanges,
    updateDraftField,
    updateDraftRoll,
    updateDraftDefect,
    replaceDraftDefectPhoto,
    replaceRepresentativeFabricImage,
    updateDraftQuantity,
    saveReportEdits
  } = editor;
  const viewport = useRef<HTMLDivElement>(null);
  const { scrollPosition } = editor;
  useLayoutEffect(() => {
    const container = viewport.current;
    container.scrollTop = scrollPosition.current;
    return () => { scrollPosition.current = container.scrollTop; };
  }, [scrollPosition]);

  return (
    <Modal label="Edit Report" onDismiss={closeReportEditor} className="overflow-clip p-0 sm:p-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void saveReportEdits();
        }}
        className="relative grid h-[94vh] max-h-full w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-clip supports-[height:100dvh]:h-[94dvh] rounded-t-3xl bg-[#F8F9FA] shadow-2xl sm:rounded-3xl"
      >
        <header className="flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
          <div>
            <h2 className="text-lg font-black text-gray-900">
              Edit Report
            </h2>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">
              {draftStatus === 'memory' ? 'Keep this tab open. Draft in memory only.'
                : draftStatus === 'writing' ? 'Keeping draft on this device…'
                : draftStatus === 'restoring' ? 'Restoring draft…'
                : hasDraft ? 'Unsaved changes in this tab' : 'Changes update the saved inspection'}
            </p>
          </div>

          <button
            type="button"
            onClick={closeReportEditor}
            disabled={isSavingEdit}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-500"
            aria-label="Close report editor"
          >
            <X size={18} />
          </button>
        </header>

        {/* Only the fields should scroll when focus returns from the photo picker. */}
        <div ref={viewport} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 [overflow-anchor:none] sm:p-5">
          <fieldset disabled={isSavingEdit || isProcessingImage || restoring} className="min-w-0 space-y-5">
            <ReportDetailsFields editDraft={editDraft} setEditDraft={setEditDraft} updateDraftField={updateDraftField} />

            {editDraft.fabricType && (
              <ReportConstructionFields editDraft={editDraft} setEditDraft={setEditDraft} />
            )}

            <ReportImageField
              editDraft={editDraft}
              replaceRepresentativeFabricImage={replaceRepresentativeFabricImage}
              isProcessingImage={isProcessingImage}
              isSavingEdit={isSavingEdit}
              imageError={imageError}
            />

            <ReportQuantityFields editDraft={editDraft} setEditDraft={setEditDraft} updateDraftQuantity={updateDraftQuantity} />

            {editDraft.rolls.map((roll, rollIndex) => (
              <ReportRollFields
                key={roll.id}
                roll={roll}
                rollIndex={rollIndex}
                editDraft={editDraft}
                isNewDraftRoll={isNewDraftRoll}
                isNewDraftDefect={isNewDraftDefect}
                removeDraftRoll={removeDraftRoll}
                addDraftDefect={addDraftDefect}
                removeDraftDefect={removeDraftDefect}
                updateDraftRoll={updateDraftRoll}
                updateDraftDefect={updateDraftDefect}
                replaceDraftDefectPhoto={replaceDraftDefectPhoto}
              />
            ))}
            <button
              type="button"
              onClick={addDraftRoll}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50 px-4 py-3 text-xs font-black uppercase text-blue-700 hover:bg-blue-100"
            >
              <Plus size={17} />
              Add Roll
            </button>
            {editDraft.rolls.some((roll) => isNewDraftRoll(roll.id)) && (
              <p className="text-xs text-gray-500">
                Update the Quantity Summary if the inspected or accepted totals have changed.
              </p>
            )}
          </fieldset>
        </div>

        <div>
          {draftStatus === 'unavailable' && <p role="alert" className="bg-amber-50 px-4 py-3 text-sm text-amber-950">Could not read this device’s draft. Return to Reports and reopen this report to retry.</p>}
          {staleDraft && !isSavingEdit && !saveError && <p role="status" className="bg-amber-50 px-4 py-3 text-sm text-amber-950">The saved report changed. Save Changes will combine separate edits and stop if the same field changed.</p>}
          {saveError && <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">{saveError}</p>}
          {hasDraft && (saveError || staleDraft || draftStatus === 'memory') && !isSavingEdit && (
            <button type="button" className="w-full py-2 text-xs font-bold text-blue-700 underline" onClick={downloadDraft}>Download draft with photos</button>
          )}
          <footer className="flex gap-3 border-t border-gray-200 bg-white p-4">
            <button
              type="button"
              onClick={discardChanges}
              disabled={isSavingEdit || restoring}
              className="flex-1 rounded-2xl border border-gray-200 py-3 text-xs font-black uppercase text-gray-500"
            >
              {hasDraft ? 'Discard' : 'Cancel'}
            </button>

            <button
              type="submit"
              disabled={isSavingEdit || isProcessingImage || restoring}
              className="flex-[2] rounded-2xl bg-blue-600 py-3 text-xs font-black uppercase text-white shadow-lg shadow-blue-200 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Save size={17} />
              {isSavingEdit ? 'Saving...' : isProcessingImage ? 'Preparing Image...' : 'Save Changes'}
            </button>
          </footer>
        </div>
      </form>
    </Modal>
  );
}
