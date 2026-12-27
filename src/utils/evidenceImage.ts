import { cloudPhotos } from './photoSettings';
// Only show messages we control. Browser errors can include private file details.
export class ImagePreparationError extends Error {}

export function photoErrorMessage(error: unknown) {
  return error instanceof ImagePreparationError ? error.message
    : 'Unable to prepare this photo. Save a copy to your device and select it again.';
}

const timeoutMs = 20_000;
const jpegPrefix = 'data:image/jpeg;base64,';
const readError = () => new ImagePreparationError(
  'Could not read the file. Download it to your device, then choose the saved copy.'
);

export function readDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const timer = window.setTimeout(() => reader.abort(), timeoutMs);
    reader.onloadend = () => {
      window.clearTimeout(timer);
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(readError());
    };
    try {
      reader.readAsDataURL(blob);
    } catch {
      window.clearTimeout(timer);
      reject(readError());
    }
  });
}

function loadPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    const timer = window.setTimeout(() => {
      picture.onload = picture.onerror = null;
      reject(new ImagePreparationError('Image loading timed out. Try a smaller copy saved on this device.'));
    }, timeoutMs);
    picture.onload = () => {
      window.clearTimeout(timer);
      resolve(picture);
    };
    picture.onerror = () => {
      window.clearTimeout(timer);
      reject(new ImagePreparationError('Could not decode the photo. Open it in your gallery and save a new JPG or PNG copy.'));
    };
    picture.src = url;
  });
}

function readBitmap(file: File): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const decoding = createImageBitmap(file);
    let expired = false;
    const timer = window.setTimeout(() => {
      expired = true;
      reject(readError());
    }, timeoutMs);
    decoding.then(bitmap => {
      window.clearTimeout(timer);
      if (expired) bitmap.close();
      else resolve(bitmap);
    }, error => {
      window.clearTimeout(timer);
      reject(error);
    });
  });
}

async function decodePhoto(file: File) {
  // Read the selected file directly, without relying on a temporary URL.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await readBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Some device photo providers only work through FileReader.
    }
  }

  let objectUrl: string | undefined;
  try {
    let src: string;
    if (typeof FileReader === 'function') {
      src = await readDataURL(file);
      // File pickers sometimes label screenshots as generic binary files.
      const payload = src.slice(src.indexOf(',') + 1);
      if (payload.startsWith('/9j/')) src = jpegPrefix + payload;
      else if (payload.startsWith('iVBORw0KGgo')) src = 'data:image/png;base64,' + payload;
      else if (payload.startsWith('UklGR') && payload.slice(12, 16) === 'RUJQ') {
        src = 'data:image/webp;base64,' + payload;
      }
    } else {
      objectUrl = URL.createObjectURL(file);
      src = objectUrl;
    }
    const image = await loadPicture(src);
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => {} };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function encodeJPEG(canvas: HTMLCanvasElement, quality: number) {
  try {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.startsWith(jpegPrefix) && data.length > jpegPrefix.length) return data;
  } catch {
    // Retry using the asynchronous encoder below.
  }
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob?.size && blob.type === 'image/jpeg') return readDataURL(blob);
  }
  throw new ImagePreparationError('Could not encode this photo. Try a smaller screenshot or photo.');
}

export async function compressEvidenceImage(
  file: File,
  {
    maxWidth = cloudPhotos ? 2048 : 1200,
    maxHeight = maxWidth,
    quality = cloudPhotos ? 0.9 : 0.82,
    enhance = false,
    maxDataUrlLength = cloudPhotos ? 1_600_000 : 140_000,
  }: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    enhance?: boolean;
    maxDataUrlLength?: number;
  } = {}
): Promise<string> {
  if (!file.size) throw new ImagePreparationError('This photo is empty. Download the original and select it again.');

  const image = await decodePhoto(file).catch(async error => {
    const signature = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const magic = String.fromCharCode(...signature);
    if (/^....ftyp(heic|heix|hevc|hevx|mif1|msf1)/s.test(magic)) {
      const { heicTo } = await import('heic-to');
      const bitmap = await heicTo({ blob: file, type: 'bitmap' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    }
    if (magic.startsWith('II*') || magic.startsWith('MM\x00*')) {
      const { decodeTiff } = await import('./decodeTiff');
      return decodeTiff(file);
    }
    throw error;
  });
  try {
    const { width, height } = image;
    if (!width || !height) throw new ImagePreparationError('The selected photo has invalid dimensions.');

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new ImagePreparationError('Unable to prepare the photo. Close unused tabs and try again.');

    let scale = Math.min(1, maxWidth / width, maxHeight / height);
    // Reduce the dimensions if the JPEG would take up too much space in a report.
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      if (enhance) context.filter = 'brightness(1.12) contrast(1.06)';
      context.drawImage(image.source, 0, 0, canvas.width, canvas.height);

      const dataUrl = await encodeJPEG(canvas, quality);
      if (!maxDataUrlLength || dataUrl.length <= maxDataUrlLength) return dataUrl;
      scale *= 0.7;
    }

    throw new ImagePreparationError('The selected photo is too large for this report. Try a smaller copy.');
  } finally {
    image.release();
  }
}

export function prepareRepresentativeImage(file: File, useStorage = cloudPhotos): Promise<string> {
  if (useStorage) return compressEvidenceImage(file);
  return compressEvidenceImage(file, {
    maxWidth: 1000,
    quality: 0.7,
    enhance: false,
    maxDataUrlLength: 240_000,
  });
}
