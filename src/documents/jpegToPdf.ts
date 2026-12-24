import { imagePdf } from './imagePdf.ts';

/**
 * Verpackt ein Foto unverändert als einseitiges PDF. So liest derselbe abgeschottete Weg Fotos und Scans, und es braucht keinen zweiten Bildleser.
 * Handys speichern Fotos oft liegend und merken sich die Drehung nur als Zahl; die wird hier zur Drehung der Seite.
 */
export function jpegToPdf(jpeg: Uint8Array): Uint8Array {
  const { width, height, components, rotation } = readHeader(jpeg);
  const colors = { 1: 'DeviceGray', 3: 'DeviceRGB', 4: 'DeviceCMYK' }[components];
  if (!colors) throw new Error('Dieses Foto hat ein unbekanntes Farbformat.');
  return imagePdf({ width, height, rotation, entries: `/ColorSpace /${colors} /BitsPerComponent 8 /Filter /DCTDecode`, data: jpeg });
}

function readHeader(jpeg: Uint8Array): { width: number; height: number; components: number; rotation: number } {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  let rotation = 0;
  for (let at = 2; at + 9 < jpeg.length;) {
    if (jpeg[at] !== 0xff) break;
    const marker = jpeg[at + 1]!;
    if (marker === 0xff) { at++; continue; }
    const size = view.getUint16(at + 2);
    if (marker === 0xe1) rotation = readRotation(jpeg.subarray(at + 4, at + 2 + size)) ?? rotation;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), components: jpeg[at + 9]!, rotation };
    }
    at += 2 + size;
  }
  throw new Error('Das ist kein lesbares Foto.');
}

/** Angabe „Orientation“ (0x0112) aus den Exif-Daten. */
function readRotation(exif: Uint8Array): number | undefined {
  if (exif.length < 14 || Buffer.from(exif.subarray(0, 4)).toString('latin1') !== 'Exif') return undefined;
  const tiff = new DataView(exif.buffer, exif.byteOffset + 6, exif.byteLength - 6);
  const little = tiff.getUint16(0) === 0x4949;
  const start = tiff.getUint32(4, little);
  if (start + 2 > tiff.byteLength) return undefined;
  for (let i = 0; i < tiff.getUint16(start, little); i++) {
    const entry = start + 2 + i * 12;
    if (entry + 10 > tiff.byteLength) return undefined;
    if (tiff.getUint16(entry, little) === 0x0112) return { 3: 180, 6: 90, 8: 270 }[tiff.getUint16(entry + 8, little)] ?? 0;
  }
  return undefined;
}
