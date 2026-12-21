

export async function compressEvidenceImage(
  file: File,
  {
    maxWidth = 1200,
    maxHeight = maxWidth,
    quality = 0.82,
    enhance = true,
    maxDataUrlLength,
  }: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    enhance?: boolean;
    maxDataUrlLength?: number;
  } = {}
): Promise<string> {
  if (!file.size) throw new Error('The selected image is empty.');

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const picture = new Image();
      const timeout = window.setTimeout(() => {
        picture.onload = null;
        picture.onerror = null;
        reject(new Error('Image loading timed out.'));
      }, 20000);
      picture.onload = () => {
        window.clearTimeout(timeout);
        resolve(picture);
      };
      picture.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unable to decode the selected image.'));
      };
      picture.src = url;
    });

    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error('The selected image has invalid dimensions.');

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare the image.');

    let scale = Math.min(1, maxWidth / width, maxHeight / height);
    // Reduce the dimensions if the JPEG would take up too much space in a report.
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      if (enhance) context.filter = 'brightness(1.12) contrast(1.06)';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (!dataUrl.startsWith('data:image/jpeg;base64,')) {
        throw new Error('Unable to encode the image.');
      }
      if (!maxDataUrlLength || dataUrl.length <= maxDataUrlLength) return dataUrl;
      scale *= 0.7;
    }

    throw new Error('The selected image is too large for the report.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function prepareRepresentativeImage(file: File): Promise<string> {
  return compressEvidenceImage(file, {
    maxWidth: 1000,
    quality: 0.7,
    enhance: false,
    maxDataUrlLength: 240_000,
  });
}
