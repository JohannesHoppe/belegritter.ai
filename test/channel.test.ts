import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Channel, newPair, randomText, toBytes, toText, type Pair } from '../src/remote/channel.ts';

const broken = /nicht mehr sicher/;
async function meet({ phoneSecret, computerSecret, known }: { phoneSecret?: string; computerSecret?: string; /** Welchen Schlüssel der Rechner dem Handy zutraut. */ known?: Pair } = {}) {
  const [phone, computer, phoneFresh, computerFresh] = await Promise.all([newPair(), newPair(true), newPair(), newPair()]);
  const at = (secret?: string) => (secret === undefined ? {} : { secret });
  return Promise.all([
    Channel.open({ side: 'phone', own: phone, fresh: phoneFresh, peer: { own: computer.shared, fresh: computerFresh.shared }, ...at(phoneSecret) }),
    Channel.open({ side: 'computer', own: computer, fresh: computerFresh, peer: { own: (known ?? phone).shared, fresh: phoneFresh.shared }, ...at(computerSecret) }),
  ]);
}

test('beide Seiten verstehen sich in beide Richtungen, auch mit Umlauten und großen Paketen', async () => {
  const secret = randomText(), [phone, computer] = await meet({ phoneSecret: secret, computerSecret: secret });
  const large = 'Bäckerei Öhrchen, 12,40 €. '.repeat(20_000);
  assert.equal(await computer.unseal(await phone.seal('Buche den Beleg')), 'Buche den Beleg');
  assert.equal(await phone.unseal(await computer.seal(large)), large);
  assert.equal(await computer.unseal(await phone.seal('Ja')), 'Ja');
});

test('unterwegs ist nichts zu lesen, und derselbe Satz sieht jedes Mal anders aus', async () => {
  const [phone] = await meet(), first = await phone.seal('Telefonrechnung'), second = await phone.seal('Telefonrechnung');
  assert.ok(!Buffer.from(first).toString('latin1').includes('Telefon'));
  assert.notDeepEqual(first, second);
});

test('verändert, doppelt, ausgelassen oder zurückgeworfen: Der Kanal nimmt nichts mehr an', async () => {
  const changed = await meet(), packet = await changed[0].seal('Buche 40 €');
  packet[3]! ^= 1;
  await assert.rejects(changed[1].unseal(packet), broken);
  await assert.rejects(changed[1].unseal(await changed[0].seal('danach')), broken);

  const twice = await meet(), once = await twice[0].seal('Buche');
  await twice[1].unseal(once);
  await assert.rejects(twice[1].unseal(once), broken);

  const missing = await meet();
  await missing[0].seal('Erstens');
  await assert.rejects(missing[1].unseal(await missing[0].seal('Zweitens')), broken);

  const mirrored = await meet();
  await assert.rejects(mirrored[0].unseal(await mirrored[0].seal('Buche')), broken);
});

test('ein fremdes Handy und ein falsches Geheimnis öffnen nichts', async () => {
  for (const wrong of [{ known: await newPair() }, { phoneSecret: randomText(), computerSecret: randomText() }, { computerSecret: randomText() }]) {
    const [phone, computer] = await meet(wrong);
    await assert.rejects(computer.unseal(await phone.seal('Buche')), broken);
  }
});

test('gleichzeitig eintreffende Pakete öffnen sich in ihrer Reihenfolge', async () => {
  const [phone, computer] = await meet(), packets = [await phone.seal('1'), await phone.seal('2'), await phone.seal('3')];
  assert.deepEqual(await Promise.all(packets.map((p) => computer.unseal(p))), ['1', '2', '3']);
});

test('Schlüssel gehen als Text verlustfrei hin und her, anderes wird abgelehnt', async () => {
  const bytes = crypto.getRandomValues(new Uint8Array(65));
  assert.deepEqual(toBytes(toText(bytes)), bytes);
  assert.throws(() => toBytes('a/b='));
  await assert.rejects(Channel.open({ side: 'phone', own: await newPair(), fresh: await newPair(), peer: { own: toText(bytes), fresh: toText(bytes) } }));
  assert.equal((await newPair()).privateKey.extractable, false);
});
