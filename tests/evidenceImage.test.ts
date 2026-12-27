import assert from 'node:assert/strict';
import test from 'node:test';
import { photoErrorMessage, prepareRepresentativeImage } from '../src/utils/evidenceImage';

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

    const result = await prepareRepresentativeImage(file, false);
    assert.ok(result.startsWith('data:image/jpeg;base64,'));
    assert.ok(result.length <= 240_000);
    assert.deepEqual(draws, [
      { width: 750, height: 1000, filter: 'none' },
      { width: 525, height: 700, filter: 'none' },
    ]);

    decodeFailure = true;
    await assert.rejects(prepareRepresentativeImage(file, false), /decode/);
    decodeFailure = false;
    canvasFailure = true;
    await assert.rejects(prepareRepresentativeImage(file, false), /prepare/);
    canvasFailure = false;
    encodingFailure = true;
    await assert.rejects(prepareRepresentativeImage(file, false), /encode/);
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

test('a phone screenshot can be read directly and encoded without object URLs or toDataURL', async () => {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    createImageBitmap: globalThis.createImageBitmap,
    FileReader: globalThis.FileReader,
  };
  const source = new File(['screenshot'], 'screen.jpg', { type: 'image/jpeg' });
  let released = false;
  const bitmap = { width: 1080, height: 2400, close() { released = true; } };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      fillRect() {},
      drawImage(image: unknown) { assert.equal(image, bitmap); },
    }),
    toDataURL: () => 'data:,',
    toBlob: (callback: BlobCallback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' })),
  };
  try {
    Object.assign(globalThis, {
      window: { setTimeout, clearTimeout },
      document: { createElement: () => canvas },
      createImageBitmap: async (file: File) => {
        assert.equal(file, source);
        return bitmap;
      },
      FileReader: class {
        result = 'data:image/jpeg;base64,anBlZw==';
        onloadend: () => void;
        readAsDataURL() { queueMicrotask(() => this.onloadend()); }
      },
    });
    assert.equal(await prepareRepresentativeImage(source, false), 'data:image/jpeg;base64,anBlZw==');
    assert.deepEqual([canvas.width, canvas.height], [450, 1000]);
    assert.ok(released);
  } finally {
    Object.assign(globalThis, previous);
  }
});

test('file reader fallback recovers JPG bytes with a generic type and distinguishes unavailable files', async () => {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    createImageBitmap: globalThis.createImageBitmap,
    FileReader: globalThis.FileReader,
    Image: globalThis.Image,
  };
  let readable = true;
  let imageSource = '';
  const file = new File(['test'], 'shot.jpg', { type: 'application/octet-stream' });
  try {
    Object.assign(globalThis, {
      window: { setTimeout, clearTimeout },
      createImageBitmap: async () => { throw new Error('provider failure'); },
      FileReader: class {
        result = readable ? 'data:application/octet-stream;base64,/9j/AA==' : null;
        onloadend: () => void;
        readAsDataURL() { queueMicrotask(() => this.onloadend()); }
      },
      Image: class {
        naturalWidth = 720;
        naturalHeight = 1440;
        onload: () => void;
        set src(value: string) {
          imageSource = value;
          queueMicrotask(() => this.onload());
        }
      },
      document: { createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toDataURL: () => 'data:image/jpeg;base64,/9j/AA==',
      }) },
    });
    await prepareRepresentativeImage(file, false);
    assert.equal(imageSource, 'data:image/jpeg;base64,/9j/AA==');
    readable = false;
    await assert.rejects(prepareRepresentativeImage(file, false), /Could not read the file/);
    assert.doesNotMatch(photoErrorMessage(new Error('private_filename.jpg')), /private_filename/);
  } finally {
    Object.assign(globalThis, previous);
  }
});
