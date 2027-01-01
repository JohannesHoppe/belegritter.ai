import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** PP-OCRv6 von PaddlePaddle (Apache-2.0). Nur diese Dateien in genau diesem Stand; alles andere lehnt der Leseprozess ab. */
export interface ModelFile { url: string; sha256: string; file: string }

const from = (repo: string, revision: string, name: string, sha256: string, file: string): ModelFile =>
  ({ url: `https://huggingface.co/PaddlePaddle/${repo}/resolve/${revision}/${name}`, sha256, file });

export const models = {
  detection: from('PP-OCRv6_medium_det_onnx', '61323801669c338b7891481ec7bac61ce31b576a', 'inference.onnx', 'eb13b44b25bb36f89528b68720af8a61d9cf381176107f465db1757b65d086e1', 'medium_det.onnx'),
  recognition: from('PP-OCRv6_medium_rec_onnx', '50c7eacafc52fa7bcf4194e8cd08e46f8558504b', 'inference.onnx', '9c09abf0957f7968c7586464b7397b84ad2387a0497a351af40e9acc71b673ba', 'medium_rec.onnx'),
  characters: from('PP-OCRv6_medium_rec_onnx', '50c7eacafc52fa7bcf4194e8cd08e46f8558504b', 'inference.yml', '991b700facf5b50a7de193468207d5f4255b538dde0d312ae3b7c7a9b6873129', 'medium_rec.yml'),
};

/** Vor dem ersten Beleg: Ohne Modelle bliebe jeder Scan ungelesen, und aus jedem würde eine sinnlose Rückfrage. */
export function checkModels(directory: string): void {
  if (Object.values(models).some(({ file }) => !existsSync(join(directory, file)))) throw new Error('Die Texterkennung ist noch nicht geladen. Hol das bitte in der Übersicht nach, vorher kann ich deine Belege nicht lesen.');
}

export async function readChecked(directory: string, { file, sha256 }: ModelFile): Promise<Buffer> {
  const bytes = await readFile(join(directory, file));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${file} hat nicht den geprüften Stand.`);
  return bytes;
}
