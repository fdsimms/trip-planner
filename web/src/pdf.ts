import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

// Draws a PDF on the page. It's only loaded when there's one to draw, because it's bigger than the rest of the app. A PDF isn't handed to the browser
// instead, because an app on a phone's Home Screen has no way back from one, and may not open one that's kept.
// These are the older-phones build of pdf.js. Nothing in a PDF can run here.

pdfjs.GlobalWorkerOptions.workerSrc = worker;

/** What has to be on the phone for this to work with no signal (carried.ts). */
export const NEEDED = [import.meta.url, worker];

/** The app's security policy has no WebAssembly in it, so what pdf.js has for reading scans without any is used. */
const open = (data: ArrayBuffer) => pdfjs.getDocument({ data: new Uint8Array(data), cMapUrl: `${PDF_FILES}cmaps/`, standardFontDataUrl: `${PDF_FILES}standard_fonts/`, wasmUrl: `${PDF_FILES}wasm/`, useWasm: false });

/** Past this a phone runs out of room for them, and nobody's ticket is that long. */
export const MOST_PAGES = 12;

/** Draws each page into `box`, and answers with how many there are. `stop` is for when it's closed meanwhile. */
export async function drawPdf(data: ArrayBuffer, box: HTMLElement, label: string, stop: AbortSignal): Promise<number> {
  const task = open(data);
  stop.addEventListener("abort", () => void task.destroy());
  const pdf = await task.promise, width = box.clientWidth, sharp = Math.max(2, window.devicePixelRatio || 1);
  for (let n = 1; n <= Math.min(pdf.numPages, MOST_PAGES); n++) {
    if (stop.aborted) break;
    const page = await pdf.getPage(n), viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * sharp });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", pdf.numPages > 1 ? `${label}, page ${n} of ${pdf.numPages}` : label);
    await page.render({ canvas, viewport }).promise;
    if (!stop.aborted) box.append(canvas);
  }
  return pdf.numPages;
}

/** Reads all of one without drawing it, so that whatever it asks for is here as well. */
export async function readThrough(data: ArrayBuffer) {
  const task = open(data);
  try {
    const pdf = await task.promise;
    for (let n = 1; n <= Math.min(pdf.numPages, MOST_PAGES); n++) await (await pdf.getPage(n)).getOperatorList();
  } finally { await task.destroy(); }
}
