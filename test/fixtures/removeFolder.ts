import { rm } from 'node:fs/promises';

const waiting = new Set<string>(), now = (folder: string) => rm(folder, { recursive: true, force: true, maxRetries: 10 });

/** Räumt einen Ordner mit einem Profil weg. Die Hülle hält ein geöffnetes Profil bis zu ihrem Ende fest, und Windows löscht keine offenen Dateien. Dort wartet der Ordner deshalb auf `removeWaiting`. */
export const removeFolder = async (folder: string): Promise<void> => { if (process.env['BELEGRITTER_IN_HUELLE'] === '1') waiting.add(folder); else await now(folder); };
export const removeWaiting = async (): Promise<void> => { for (const folder of waiting) { waiting.delete(folder); await now(folder); } };
