/** Ob eine Datei XML ist, etwa eine XRechnung. */
export const isXml = (file: Uint8Array) => /^\s*</.test(xmlText(file.subarray(0, 200)));

/** XML nennt seine Kodierung selbst; ohne Angabe gilt UTF-8. */
export function xmlText(file: Uint8Array): string {
  const utf16 = file[0] === 0xff && file[1] === 0xfe ? 'utf-16le' : file[0] === 0xfe && file[1] === 0xff ? 'utf-16be' : undefined;
  const latin = /^[^>]*encoding=["'](?:iso-8859-1|iso-8859-15|windows-1252)["']/i.exec(Buffer.from(file.subarray(0, 200)).toString('latin1'));
  return new TextDecoder(utf16 ?? (latin ? 'windows-1252' : 'utf-8')).decode(file);
}
