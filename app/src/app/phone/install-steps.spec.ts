import { describe, expect, it } from 'vitest';
import { shareMenu } from './install-steps';

describe('Der Weg auf den Startbildschirm', () => {
  it('richtet sich danach, wo dieses iPhone das Teilen versteckt', () => {
    const safari = (version: string) =>
      `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`;
    expect(['18.6', '26.4', '27.2'].map((v) => shareMenu(safari(v)))).toEqual([
      'share',
      'dots',
      'lines',
    ]);
    expect(shareMenu('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/27.0 Safari')).toBe(
      'share',
    );
  });
});
