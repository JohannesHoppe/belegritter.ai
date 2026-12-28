/** Schwarz-weiße Scans (Fax G4, JBIG2) und JPEG 2000 entpackt pdf.js mit eigenen Dateien aus seinem Paket. `useWasm: false`: Es nimmt daraus die Fassung in JavaScript. */
export const decoders = { useWasm: false, wasmUrl: new URL('../../node_modules/pdfjs-dist/wasm/', import.meta.url).href };
