import type { Inspection } from '../types';
import { compressEvidenceImage, ImagePreparationError } from './evidenceImage';

// Firestore caps a document at 1 MiB. Leave room for its path, field names,
// numeric encodings and metadata added by the persistence service.
export const reportByteBudget = 940_000;

export class ReportSizeError extends Error {
  constructor() {
    super('This report is too large to save safely. Keep the draft and download a backup before reducing the photo sizes.');
  }
}

function bytes(value: Inspection) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

async function shrink(url: string, limit: number) {
  const comma = url.indexOf(',');
  const data = atob(url.slice(comma + 1));
  const file = new File([Uint8Array.from(data, char => char.charCodeAt(0))], 'evidence', {
    type: url.slice(5, url.indexOf(';')),
  });
  return compressEvidenceImage(file, {
    maxWidth: 1200, quality: 0.74, enhance: false, maxDataUrlLength: limit,
  });
}

export async function fitReportPhotos(report: Inspection, resize = shrink): Promise<Inspection> {
  const size = bytes(report);
  if (size <= reportByteBudget) return report;

  // Work on a copy. A failed attempt must leave every original photo in the draft.
  const copy = { ...report, rolls: report.rolls.map(roll => ({
    ...roll, defects: roll.defects.map(defect => ({ ...defect })),
  })) };
  const photos: { url: string; replace: (url: string) => void }[] = [];
  function add(url: string | undefined, replace: (url: string) => void) {
    if (url && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)) photos.push({ url, replace });
  }
  add(copy.representativeFabricImageUrl, url => { copy.representativeFabricImageUrl = url; });
  for (const roll of copy.rolls) {
    for (const defect of roll.defects) add(defect.photoUrl, url => { defect.photoUrl = url; });
  }

  // Base64 is ASCII. Keep small images intact and distribute the remaining
  // space among larger ones. Decode just one at a time on mobile devices.
  photos.sort((a, b) => a.url.length - b.url.length);
  let remaining = reportByteBudget - size + photos.reduce((sum, photo) => sum + photo.url.length, 0);
  for (const [index, photo] of photos.entries()) {
    const limit = Math.floor(remaining / (photos.length - index));
    if (photo.url.length <= limit) {
      remaining -= photo.url.length;
      continue;
    }
    if (limit < 8000) throw new ReportSizeError();
    try {
      const reduced = await resize(photo.url, limit);
      if (!reduced.startsWith('data:image/jpeg;base64,') || reduced.length > limit) throw new ReportSizeError();
      photo.replace(reduced);
      remaining -= reduced.length;
    } catch (error) {
      if (error instanceof ReportSizeError) throw error;
      throw new ImagePreparationError('A photo could not be resized. Keep the draft and download a backup before replacing the photo.');
    }
  }
  if (bytes(copy) > reportByteBudget) throw new ReportSizeError();
  return copy;
}
