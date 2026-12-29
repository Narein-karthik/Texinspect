import type { Inspection } from '../../types';
import { ImagePreparationError, readDataURL } from '../../utils/evidenceImage';

// Only enable new writes once the bucket, rules and authenticated reads are ready.
// Reading references is always supported, including after a rollout is paused.
export { cloudPhotos } from '../../utils/photoSettings';
const maxBytes = 5 * 1024 * 1024;
const prefix = 'storage://';
export const isStoredPhoto = (url: string) => url.startsWith('evidence/') || url.startsWith(prefix + 'evidence/');

async function storageRef(path: string) {
  const sdk = await import('firebase/storage');
  const storage = sdk.getStorage();
  storage.maxOperationRetryTime = 20000;
  storage.maxUploadRetryTime = 45000;
  return { sdk, ref: sdk.ref(storage, path) };
}

export async function readPhoto(path: string) {
  if (!isStoredPhoto(path)) throw new Error('Invalid evidence path.');
  const { sdk, ref } = await storageRef(path.startsWith(prefix) ? path.slice(prefix.length) : path);
  return sdk.getBlob(ref, maxBytes);
}

async function uploadPhoto(folder: string, data: string) {
  const match = /^data:image\/(jpeg|jpg|webp|png);base64,/i.exec(data);
  if (!match) throw new ImagePreparationError('Select a JPEG, PNG or WebP photo.');
  const extension = match[1].toLowerCase().replace('jpeg', 'jpg');
  const contentType = extension === 'jpg' ? 'image/jpeg' : 'image/' + extension;
  const bytes = Uint8Array.from(atob(data.slice(match[0].length)), c => c.charCodeAt(0));
  if (!bytes.length || bytes.length > maxBytes) throw new ImagePreparationError('Select a photo of up to 5 MB.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  const path = folder + hash + '.' + extension;
  const { sdk, ref } = await storageRef(path);
  // A partial save can retry without overwriting evidence or uploading it twice.
  try {
    await sdk.getMetadata(ref);
    return prefix + path;
  } catch (error) {
    if ((error as { code?: string }).code !== 'storage/object-not-found') throw error;
  }
  await sdk.uploadBytesResumable(ref, bytes, { contentType, cacheControl: 'private,max-age=0' });
  return prefix + path;
}

async function mapPhotos(report: Inspection, map: (url: string, key: string) => Promise<string>) {
  const copy = { ...report, rolls: report.rolls.map(roll => ({
    ...roll, defects: roll.defects.map(defect => ({ ...defect })),
  })) };
  if (copy.representativeFabricImageUrl) {
    copy.representativeFabricImageUrl = await map(copy.representativeFabricImageUrl, 'cover');
  }
  for (const roll of copy.rolls) {
    for (const defect of roll.defects) {
      if (defect.photoUrl) defect.photoUrl = await map(defect.photoUrl, roll.id + '/' + defect.id);
    }
  }
  return copy;
}

export async function storeNewPhotos(report: Inspection, previous?: Inspection, upload = uploadPhoto) {
  const original = new Map([['cover', previous?.representativeFabricImageUrl]]);
  for (const roll of previous?.rolls ?? []) {
    for (const defect of roll.defects) original.set(roll.id + '/' + defect.id, defect.photoUrl);
  }
  return mapPhotos(report, async (url, key) => {
    if (url === original.get(key) || !url.startsWith('data:')) return url;
    const parts = [report.factoryId, report.inspectorId, report.id];
    if (!parts.every(value => value && /^[a-zA-Z0-9_-]{1,128}$/.test(value))) {
      throw new ImagePreparationError('Check the factory assignment before uploading evidence.');
    }
    return upload('evidence/' + parts.join('/') + '/', url);
  });
}

export function portableDraft(report: Inspection) {
  return mapPhotos(report, async url => isStoredPhoto(url) ? readDataURL(await readPhoto(url)) : url);
}
