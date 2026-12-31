const kinds: [string, number[]][] = [['application/pdf', [0x25, 0x50, 0x44, 0x46]], ['image/jpeg', [0xff, 0xd8, 0xff]], ['image/png', [0x89, 0x50, 0x4e, 0x47]]];
/** Welche Art von Datei es ist. Das bestimmt ihr Inhalt, denn was von außen kommt, darf sich nicht als etwas anderes ausgeben. */
export const paperType = (bytes: Uint8Array): string | undefined => kinds.find(([, start]) => start.every((b, i) => bytes[i] === b))?.[0];
