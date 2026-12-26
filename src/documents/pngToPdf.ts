import { deflateSync, inflateSync } from 'node:zlib';
import { imagePdf } from './imagePdf.ts';
import { maxPixels } from './limits.ts';

const broken = 'Das ist kein lesbares PNG-Bild.';

/**
 * Verpackt ein PNG-Bild als einseitiges PDF, damit derselbe abgeschottete Weg es liest wie Fotos und Scans.
 * PDFs kennen die gepackten Bilddaten von PNG, sie gehen deshalb unverändert hinein. Nur durchsichtige Bilder, etwa Bildschirmfotos, werden vorher auf weißes Papier gelegt.
 */
export function pngToPdf(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let header: { width: number; height: number; bits: number; type: number; interlaced: boolean } | undefined;
  let palette: Uint8Array | undefined;
  const packed: Uint8Array[] = [];
  for (let at = 8; at + 12 <= png.length;) {
    const size = view.getUint32(at);
    const name = Buffer.from(png.subarray(at + 4, at + 8)).toString('latin1');
    const data = png.subarray(at + 8, at + 8 + size);
    if (data.length < size) throw new Error(broken);
    if (name === 'IHDR' && size >= 13) header = { width: view.getUint32(at + 8), height: view.getUint32(at + 12), bits: data[8]!, type: data[9]!, interlaced: data[12] !== 0 };
    if (name === 'PLTE') palette = data;
    if (name === 'IDAT') packed.push(data);
    at += 12 + size;
  }
  if (!header || packed.length === 0 || header.width === 0 || header.height === 0) throw new Error(broken);
  const { width, height, bits, type, interlaced } = header;
  if (width * height > maxPixels) throw new Error('Dieses Bild ist zu groß.');
  if (interlaced) throw new Error('Dieses PNG-Bild ist für schrittweises Laden gespeichert, das liest der Belegritter nicht. Bitte als JPEG speichern.');
  const data = Buffer.concat(packed);

  const opaque = type === 0 ? { space: '/DeviceGray', colors: 1 } : type === 2 ? { space: '/DeviceRGB', colors: 3 }
    : type === 3 && palette ? { space: `[/Indexed /DeviceRGB ${palette.length / 3 - 1} <${Buffer.from(palette).toString('hex')}>]`, colors: 1 } : undefined;
  if (opaque) {
    return imagePdf({ width, height, data, entries: `/ColorSpace ${opaque.space} /BitsPerComponent ${bits} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${opaque.colors} /BitsPerComponent ${bits} /Columns ${width} >>` });
  }
  if ((type !== 4 && type !== 6) || (bits !== 8 && bits !== 16)) throw new Error(broken);
  const colors = type === 4 ? 1 : 3;
  const flat = onWhite(unpack(data, width, height, (colors + 1) * (bits / 8)), colors, bits / 8);
  return imagePdf({ width, height, data: deflateSync(flat), entries: `/ColorSpace /${colors === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /FlateDecode` });
}

/** Entpackt die Zeilen und macht die fünf Zeilenfilter von PNG rückgängig (PNG-Spezifikation, Abschnitt 9). */
function unpack(packed: Uint8Array, width: number, height: number, pixelBytes: number): Uint8Array {
  const rowBytes = width * pixelBytes;
  let rows: Uint8Array;
  // Die Obergrenze schützt vor kleinen Dateien, die sich riesig entpacken.
  try { rows = inflateSync(packed, { maxOutputLength: (rowBytes + 1) * height + 1 }); } catch { throw new Error(broken); }
  if (rows.length < (rowBytes + 1) * height) throw new Error(broken);
  const out = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (rowBytes + 1)]!;
    if (filter > 4) throw new Error(broken);
    const row = y * (rowBytes + 1) + 1;
    for (let x = 0; x < rowBytes; x++) {
      const at = y * rowBytes + x;
      const left = x >= pixelBytes ? out[at - pixelBytes]! : 0;
      const up = y > 0 ? out[at - rowBytes]! : 0;
      const corner = x >= pixelBytes && y > 0 ? out[at - rowBytes - pixelBytes]! : 0;
      // Läuft für jeden Punkt des Bildes. Eine Liste an dieser Stelle hielte das Programm bei großen Bildern sekundenlang an.
      out[at] = rows[row + x]! + (filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner));
    }
  }
  return out;
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const a = Math.abs(estimate - left), b = Math.abs(estimate - up), c = Math.abs(estimate - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

function onWhite(pixels: Uint8Array, colors: number, sampleBytes: number): Uint8Array {
  const pixelBytes = (colors + 1) * sampleBytes;
  const out = new Uint8Array((pixels.length / pixelBytes) * colors);
  for (let i = 0, o = 0; i < pixels.length; i += pixelBytes) {
    const alpha = pixels[i + colors * sampleBytes]!;
    for (let c = 0; c < colors; c++) out[o++] = Math.round((pixels[i + c * sampleBytes]! * alpha + 255 * (255 - alpha)) / 255);
  }
  return out;
}
