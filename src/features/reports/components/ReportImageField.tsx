import {
  ImagePlus
} from 'lucide-react';
import { useRef } from 'react';
import type { ReportEditorState } from '../useReportEditor';

export function ReportImageField({ editDraft, replaceRepresentativeFabricImage, isProcessingImage, imageError, isSavingEdit }: Pick<ReportEditorState, 'editDraft' | 'replaceRepresentativeFabricImage' | 'isProcessingImage' | 'imageError' | 'isSavingEdit'>) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[10px] font-black uppercase tracking-widest text-gray-400">
            Representative Fabric Image
          </h3>
          <p className="text-xs font-bold text-gray-400">
            Used on Page 1 of the PDF report.
          </p>
        </div>

        <button
          type="button"
          disabled={isProcessingImage || isSavingEdit}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gray-900 px-4 py-3 text-xs font-black uppercase text-white disabled:opacity-60"
        >
          <ImagePlus size={16} />
          {isProcessingImage ? 'Loading Image...' : 'Upload Image'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
          className="hidden"
          aria-label="Choose representative fabric image"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void replaceRepresentativeFabricImage(file);
          }}
        />
      </div>

      {isProcessingImage && <p role="status" className="text-xs font-bold text-gray-600">Preparing your photo for the report...</p>}
      {imageError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{imageError} {editDraft.representativeFabricImageUrl ? 'Your previous photo is still selected.' : 'No new photo was added.'}</p>}

      {editDraft.representativeFabricImageUrl ? (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-gray-100">
          <img
            src={editDraft.representativeFabricImageUrl}
            alt="Representative fabric preview"
            className="h-44 w-full object-cover"
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-5 text-center text-xs font-bold text-gray-400">
          No representative image selected.
        </div>
      )}
    </section>
  );
}
