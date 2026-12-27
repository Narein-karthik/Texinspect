import type { Inspection } from '../../types';
import { ImagePreparationError, readDataURL } from '../../utils/evidenceImage';

// Only enable new writes once the bucket, rules and authenticated reads are ready.
// Reading references is always supported, including after a rollout is paused.
export { cloudPhotos } from '../../utils/photoSettings';
export const isStoredPhoto = (url: string) => url.startsWith('evidence/');

async function storageRef(path: string) {
  const sdk = await import('firebase/storage');
  const storage = sdk.getStorage();
  storage.maxOperationRetryTime = 20000;
  storage.maxUploadRetryTime = 45000;
  return { sdk, ref: sdk.ref(storage, path) };
}

export async function readPhoto(path: string) {
  const { sdk, ref } = await storageRef(path);
  return sdk.getBlob(ref, 2 * 1024 * 1024);
}

async function uploadPhoto(folder: string, data: string) {
  if (!data.startsWith('data:image/jpeg;base64,')) {
    throw new ImagePreparationError('Select the photo again to prepare it for upload.');
  }
  const bytes = Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  const path = folder + hash + '.jpg';
  const { sdk, ref } = await storageRef(path);
  // A partial save can retry without overwriting evidence or uploading it twice.
  try {
    await sdk.getMetadata(ref);
    return path;
  } catch (error) {
    if ((error as { code?: string }).code !== 'storage/object-not-found') throw error;
  }
  await sdk.uploadBytesResumable(ref, bytes, { contentType: 'image/jpeg', cacheControl: 'private,max-age=3600' });
  return path;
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

export async function storeNewPhotos(report: Inspection, previous: Inspection, upload = uploadPhoto) {
  const folder = 'evidence/' + report.inspectorId + '/' + report.id + '/';
  const original = new Map([['cover', previous.representativeFabricImageUrl]]);
  for (const roll of previous.rolls) {
    for (const defect of roll.defects) original.set(roll.id + '/' + defect.id, defect.photoUrl);
  }
  return mapPhotos(report, async (url, key) => {
    if (url === original.get(key) || !url.startsWith('data:')) return url;
    return upload(folder, url);
  });
}

export function portableDraft(report: Inspection) {
  return mapPhotos(report, async url => isStoredPhoto(url) ? readDataURL(await readPhoto(url)) : url);
}
