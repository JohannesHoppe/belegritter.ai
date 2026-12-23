import { chmod, mkdir } from 'node:fs/promises';
import { chromium, type BrowserContext } from 'playwright-core';
import type { Settings } from './settings.ts';

/**
 * Öffnet das installierte Chrome mit dem eigenen Profil des Belegritters, getrennt vom Alltagsprofil des Nutzers.
 * Playwright startet Chrome ohne den Schlüsselbund des Betriebssystems. Die Sitzungs-Cookies schützt deshalb nur das
 * Verzeichnis, das allein der Nutzer lesen darf. Mit Schlüsselbund gingen sie in Hintergrund-Sitzungen ohne Bildschirm verloren.
 */
export async function openBrowser(settings: Settings): Promise<BrowserContext> {
  await mkdir(settings.profileDir, { recursive: true, mode: 0o700 });
  await chmod(settings.profileDir, 0o700);
  return chromium.launchPersistentContext(settings.profileDir, {
    channel: 'chrome',
    headless: !settings.visible,
    viewport: settings.visible ? null : { width: 1440, height: 1000 },
  });
}
