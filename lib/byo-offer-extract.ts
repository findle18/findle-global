// lib/byo-offer-extract.ts — SERVER-ONLY extraction for BYO offer sheets.
//
// Reads a stored file from the private help-me-choose-sheets bucket
// (never through the Vercel request body) and returns per-page text with
// a readability status. PDF text layer first (pdfjs-dist); image OCR
// second (Emscripten Tesseract core, driven IN-PROCESS — see below) for
// scanned/photo sheets.
//
// Never invents: a page with no readable text is reported unreadable
// WITH its page number and reason, so the UI can ask for a retake of
// that page. No price, deposit, or unit number is ever guessed here.

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ByoPage } from './byo-offer';

// --- In-process OCR: why NOT tesseract.js -------------------------------
// tesseract.js v7 runs OCR in a worker thread (new Worker by path string,
// which Vercel's file tracer never sees) and its Emscripten core resolves
// its .wasm via __dirname — which Next's build bakes as the BUILD-TIME
// path (/ROOT/node_modules/...) so the lambda factory aborts with ENOENT
// and the worker dies silently; the pending job promise never settles and
// the function hangs to the 60s limit (proven across five preview
// probes, dpl_D78E7v3B86rTvV7w8nfXsLQeoUsu … dpl_4RY9QLvUT7eQvaig6MhjYttebPRv).
// Driving the Emscripten core directly, in-process, with an explicit
// locateFile removes every fragile layer: no worker thread, no
// getCore variant guessing (it loads the FULL core because the load
// handler passes boolean lstmOnly where getCore expects an OEM number),
// no CDN traineddata fetch. The recognise calls below mirror
// tesseract.js's own worker-script (FS.writeFile, TessBaseAPI.Init,
// SetImageFile, Recognize, GetUTF8Text, MeanTextConf).
// tesseract.js-core ships no types; the three LSTM-only core variants
// (tried in order — SIMD support varies by host) share the shape
// declared in ./tesseract-core.d.ts.
import relaxedsimdLstmFactory from 'tesseract.js-core/tesseract-core-relaxedsimd-lstm';
import simdLstmFactory from 'tesseract.js-core/tesseract-core-simd-lstm';
import lstmFactory from 'tesseract.js-core/tesseract-core-lstm';

type TessModule = Awaited<ReturnType<typeof relaxedsimdLstmFactory>>;

export const BYO_MAX_PAGES = 10;
export const BYO_MAX_BYTES = 10 * 1024 * 1024;

export type ByoExtractedPage = Omit<ByoPage, 'documentId' | 'fileName'> & {
  documentId: string;
  fileName: string;
};

function linesFromPdfText(items: { str: string; hasEOL?: boolean; transform?: number[] }[]): string[] {
  const lines: string[] = [];
  let current = '';
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current.trim()) {
      lines.push(current.trim());
      current = '';
    }
    current += item.str;
    if (item.hasEOL) {
      lines.push(current.trim());
      current = '';
    }
    if (y !== null) lastY = y;
  }
  if (current.trim()) lines.push(current.trim());
  return lines.filter(Boolean);
}

async function extractPdf(buf: Buffer, documentId: string, fileName: string): Promise<ByoPage[]> {
  let doc;
  try {
    doc = await pdfjs
      // pdfjs-dist v6 dropped `disableWorker` from the types; the legacy
      // Node build runs on the main thread without a workerSrc, and the
      // runtime option is kept via this cast (verified by extraction tests).
      .getDocument({ data: new Uint8Array(buf), disableWorker: true } as Parameters<typeof pdfjs.getDocument>[0])
      .promise;
  } catch (e) {
    // Staged error (stage: pdf-open) so the route can report WHERE
    // extraction failed without leaking internals to the buyer.
    throw new Error(`byo-extract:pdf-open:${e instanceof Error ? e.message : 'unknown'}`);
  }
  const total = Math.min(doc.numPages, BYO_MAX_PAGES);
  const pages: ByoPage[] = [];
  for (let n = 1; n <= total; n++) {
    try {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines = linesFromPdfText(
        content.items as { str: string; hasEOL?: boolean; transform?: number[] }[],
      );
      const text = lines.join('\n');
      if (text.replace(/\s+/g, '').length < 8) {
        pages.push({
          documentId,
          fileName,
          page: n,
          status: 'unreadable',
          unreadableReason: 'no-text-layer',
          text: '',
        });
      } else {
        pages.push({ documentId, fileName, page: n, status: 'readable', text });
      }
    } catch {
      pages.push({
        documentId,
        fileName,
        page: n,
        status: 'unreadable',
        unreadableReason: 'could-not-read',
        text: '',
      });
    }
  }
  if (doc.numPages > BYO_MAX_PAGES) {
    pages.push({
      documentId,
      fileName,
      page: BYO_MAX_PAGES + 1,
      status: 'unreadable',
      unreadableReason: `only-first-${BYO_MAX_PAGES}-pages-read`,
      text: '',
    });
  }
  return pages;
}

async function extractImage(buf: Buffer, documentId: string, fileName: string): Promise<ByoPage[]> {
  const unreadable = (reason: string): ByoPage[] => [
    { documentId, fileName, page: 1, status: 'unreadable', unreadableReason: reason, text: '' },
  ];
  // In-process OCR (see header note): instantiate the Emscripten core
  // directly with an explicit locateFile — the wasm path never depends
  // on __dirname, so the /ROOT ENOENT that killed the tesseract.js
  // worker path cannot recur. Variants tried in order (SIMD first).
  // Traineddata is the BUNDLED .gz (lib/byo-offer-tessdata), gunzipped
  // in memory and written to the module FS — no CDN fetch, no cache
  // write to the read-only lambda filesystem.
  const OCR_TIMEOUT_MS = 45_000;
  const coreDir = join(process.cwd(), 'node_modules', 'tesseract.js-core');
  const tessdataDir = join(process.cwd(), 'lib', 'byo-offer-tessdata');
  const run = (async (): Promise<ByoPage[]> => {
    let mod: TessModule | undefined;
    let lastErr: unknown;
    for (const factory of [relaxedsimdLstmFactory, simdLstmFactory, lstmFactory]) {
      try {
        mod = await factory({
          locateFile: (p: string) => join(coreDir, p),
          TesseractProgress: () => {},
        });
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!mod) throw lastErr instanceof Error ? lastErr : new Error('OCR core failed to load');
    const traineddata = gunzipSync(readFileSync(join(tessdataDir, 'eng.traineddata.gz')));
    mod.FS.writeFile('/eng.traineddata', traineddata);
    const api = new mod.TessBaseAPI();
    try {
      // OEM 1 = LSTM_ONLY, datapath null = module FS root (mirrors
      // tesseract.js's worker-script initialize call).
      if (api.Init(null, 'eng', 1) === -1) return unreadable('ocr-unavailable');
      mod.FS.writeFile('/input', new Uint8Array(buf));
      // EXIF orientation, same parse as tesseract.js's setImage; 1 = normal.
      const exif = parseInt(buf.subarray(0, 500).join(' ').match(/1 18 0 3 0 0 0 1 0 (\d)/)?.[1] ?? '', 10) || 1;
      if (api.SetImageFile(exif, 0) === 1) return unreadable('low-resolution');
      api.Recognize(null);
      const text = (api.GetUTF8Text() || '').trim();
      const confidence = api.MeanTextConf() ?? 0;
      if (text.replace(/\s+/g, '').length < 8 || confidence < 30) {
        return unreadable('low-resolution');
      }
      return [{ documentId, fileName, page: 1, status: 'readable', text }];
    } finally {
      try {
        api.End();
      } catch {
        // Already ended — nothing to clean up.
      }
    }
  })();
  // Swallow late rejections from the loser of the race so Node never
  // sees an unhandled rejection from this path.
  run.catch(() => {});
  const timeout = new Promise<ByoPage[]>((resolve) => {
    setTimeout(() => resolve(unreadable('ocr-timeout')), OCR_TIMEOUT_MS);
  });
  try {
    return await Promise.race([run, timeout]);
  } catch {
    return unreadable('ocr-unavailable');
  }
}

/** Extract per-page text from stored bytes. mimeType decides the engine. */
export async function extractOfferDocument(
  buf: Buffer,
  mimeType: string,
  documentId: string,
  fileName: string,
): Promise<ByoPage[]> {
  if (buf.length === 0 || buf.length > BYO_MAX_BYTES) {
    return [
      {
        documentId,
        fileName,
        page: 1,
        status: 'unreadable',
        unreadableReason: buf.length === 0 ? 'empty-file' : 'file-too-large',
        text: '',
      },
    ];
  }
  if (mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')) {
    return extractPdf(buf, documentId, fileName);
  }
  if (/^image\/(jpeg|png)/.test(mimeType) || /\.(jpe?g|png)$/i.test(fileName)) {
    return extractImage(buf, documentId, fileName);
  }
  return [
    {
      documentId,
      fileName,
      page: 1,
      status: 'unreadable',
      unreadableReason: 'unsupported-type',
      text: '',
    },
  ];
}
