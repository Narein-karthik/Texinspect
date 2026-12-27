import { decode } from 'tiff';
import { ImagePreparationError } from './evidenceImage';

export async function decodeTiff(file: File) {
  const buffer = await file.arrayBuffer();
  const [header] = decode(buffer, { pages: [0], ignoreImageData: true });
  if (!header || header.width * header.height > 32_000_000 || ![1, 2, 3, 4].includes(header.samplesPerPixel)) {
    throw new ImagePreparationError('Unable to prepare this TIFF. Try a smaller copy.');
  }
  const [{ width, height, data, samplesPerPixel: channels }] = decode(buffer, { pages: [0] });
  const factor = data instanceof Uint8Array ? 1 : data instanceof Uint16Array ? 1 / 257 : 255;
  const pixels = new ImageData(width, height);
  for (let i = 0, j = 0; i < pixels.data.length; i += 4, j += channels) {
    for (let c = 0; c < 3; c++) pixels.data[i + c] = data[j + (channels < 3 ? 0 : c)] * factor;
    pixels.data[i + 3] = channels % 2 ? 255 : data[j + channels - 1] * factor;
  }
  const source = await createImageBitmap(pixels);
  return { source, width, height, release: () => source.close() };
}
