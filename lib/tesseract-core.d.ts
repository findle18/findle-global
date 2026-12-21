// Ambient declarations for the tesseract.js-core Emscripten builds
// (no upstream types). This file must stay a GLOBAL script — no
// top-level import/export — or the `declare module` blocks become
// augmentations and TS refuses them (TS2665). The factory shape is
// declared inline per module; lib/byo-offer-extract.ts derives its
// TessModule type from the factory's return type.
type TessCoreApi = {
  Init(datapath: string | null, lang: string, oem: number, config?: string): number;
  SetImageFile(exif: number, angle: number): number;
  Recognize(monitor: null): void;
  GetUTF8Text(): string;
  MeanTextConf(): number;
  End(): void;
};

type TessCoreModule = {
  FS: { writeFile(path: string, data: Uint8Array): void };
  TessBaseAPI: new () => TessCoreApi;
};

type TessCoreFactory = (opts: {
  locateFile: (path: string) => string;
  TesseractProgress?: () => void;
}) => Promise<TessCoreModule>;

declare module 'tesseract.js-core/tesseract-core-relaxedsimd-lstm' {
  const factory: TessCoreFactory;
  export default factory;
}

declare module 'tesseract.js-core/tesseract-core-simd-lstm' {
  const factory: TessCoreFactory;
  export default factory;
}

declare module 'tesseract.js-core/tesseract-core-lstm' {
  const factory: TessCoreFactory;
  export default factory;
}
