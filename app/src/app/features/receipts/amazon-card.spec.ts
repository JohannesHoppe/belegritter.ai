import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, mount } from '../../testing';
import { AmazonCard } from './amazon-card';

async function render(stage: 'work' | 'read' | 'practice') {
  connect(stage);
  await mount(AmazonCard);
}

describe('Rechnungen von Amazon', () => {
  afterEach(() => document.body.replaceChildren());

  it.each(['work', 'read'] as const)('gibt es bei „%s“, denn gesucht wird nur', async (stage) => {
    await render(stage);
    expect(find('job-searchAmazon')).not.toBeNull();
  });

  it('gibt es im Übungsbetrieb nicht', async () => {
    await render('practice');
    expect(find('amazon')).toBeNull();
  });
});
