/** Mehr nimmt Lexware nicht an. */
const maxBytes = 5_000_000;
/** So lang bleibt die längere Seite, damit auch das Kleingedruckte auf einem Bon lesbar ist. */
const maxSide = 3500;

/** Ein Foto vom Handy ist oft zu groß für Lexware. Dann kommt es etwas kleiner zurück, alles andere unverändert. */
export async function fitting(file: File): Promise<File> {
  if (file.size <= maxBytes || !/^image\/(jpeg|png)$/.test(file.type)) return file;
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const drawing = canvas.getContext('2d');
  if (!drawing) return file;
  // JPEG kennt nichts Durchsichtiges und zeigte es sonst schwarz.
  drawing.fillStyle = 'white';
  drawing.fillRect(0, 0, canvas.width, canvas.height);
  drawing.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  for (const quality of [0.88, 0.75, 0.6]) {
    const smaller = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, 'image/jpeg', quality),
    );
    if (smaller && smaller.size <= maxBytes)
      return new File([smaller], file.name.replace(/\.[^.]*$/, '') + '.jpg', {
        type: 'image/jpeg',
      });
  }
  return file;
}
