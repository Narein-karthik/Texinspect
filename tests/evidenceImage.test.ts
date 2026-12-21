import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareRepresentativeImage } from '../src/utils/evidenceImage';

test('representative photo processing resizes portrait images, limits output size and reports failures', async () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousImage = globalThis.Image;
  const draws: { width: number; height: number; filter: string }[] = [];
  const revoked: string[] = [];
  let decodeFailure = false;
  let canvasFailure = false;
  let encodingFailure = false;
  const file = new File(['photo'], 'fabric.jpg', { type: 'image/jpeg' });
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  class TestImage {
    naturalWidth = 3000;
    naturalHeight = 4000;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_url: string) {
      queueMicrotask(() => decodeFailure ? this.onerror?.() : this.onload?.());
    }
  }

  try {
    globalThis.window = { setTimeout, clearTimeout } as unknown as Window & typeof globalThis;
    globalThis.Image = TestImage as unknown as typeof Image;
    URL.createObjectURL = () => 'blob:test-image';
    URL.revokeObjectURL = (url) => { revoked.push(url); };
    const context = {
      fillStyle: '',
      filter: 'none',
      fillRect() {},
      drawImage(_image: unknown, _x: number, _y: number, width: number, height: number) {
        draws.push({ width, height, filter: this.filter });
      },
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => canvasFailure ? null : context,
      toDataURL: () => encodingFailure ? 'data:,' : `data:image/jpeg;base64,${'A'.repeat(canvas.height > 700 ? 250_000 : 100_000)}`,
    };
    globalThis.document = { createElement: () => canvas } as unknown as Document;

    const result = await prepareRepresentativeImage(file);
    assert.ok(result.startsWith('data:image/jpeg;base64,'));
    assert.ok(result.length <= 240_000);
    assert.deepEqual(draws, [
      { width: 750, height: 1000, filter: 'none' },
      { width: 525, height: 700, filter: 'none' },
    ]);

    decodeFailure = true;
    await assert.rejects(prepareRepresentativeImage(file), /decode/);
    decodeFailure = false;
    canvasFailure = true;
    await assert.rejects(prepareRepresentativeImage(file), /prepare/);
    canvasFailure = false;
    encodingFailure = true;
    await assert.rejects(prepareRepresentativeImage(file), /encode/);
    await assert.rejects(prepareRepresentativeImage(new File([], 'empty.jpg')), /empty/);
    assert.deepEqual(revoked, Array(4).fill('blob:test-image'));
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
    globalThis.Image = previousImage;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});
