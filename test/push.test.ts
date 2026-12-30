import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBytes, toText } from '../src/remote/channel.ts';
import { isPushService, newPushKey, pushPass, sealPush, sendPush } from '../src/remote/push.ts';
import { pushService } from './fixtures/pushService.ts';

test('verschlüsselt genau wie das Beispiel in RFC 8291', async () => {
  const shared = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', point = toBytes(shared), curve = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = { kty: 'EC', crv: 'P-256', x: toText(point.slice(1, 33)), y: toText(point.slice(33)) };
  const sender = {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, curve, false, ['deriveBits']), // prüfung-ausnahme: veröffentlichtes Beispiel aus RFC 8291
    publicKey: await crypto.subtle.importKey('jwk', jwk, curve, true, []),
  };
  const sealed = await sealPush('When I grow up, I want to be a watermelon', {
    endpoint: 'https://push.example.net/', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, { sender, salt: toBytes('DGv6ra1nlYgDCS1FRnbzlw') });
  // Der Kopf: Salz, Größe, Länge des Schlüssels und der Schlüssel. Dahinter steht das Verschlüsselte.
  assert.deepEqual([toText(sealed.slice(0, 16)), toText(sealed.slice(16, 21)), toText(sealed.slice(21, 86))], ['DGv6ra1nlYgDCS1FRnbzlw', 'AAAQAEE', shared]);
  assert.equal(toText(sealed.slice(86)), '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ');
});

test('ein strenger Push-Dienst nimmt Ausweis und Nachricht an', async () => {
  for (const origin of ['https://web.push.apple.com', 'https://fcm.googleapis.com']) {
    const service = pushService(origin);
    assert.equal(await sendPush('Grüße vom Ritter', service.address, await newPushKey(), service), 'sent', service.refused.join());
    assert.deepEqual(service.shown, ['Grüße vom Ritter']);
  }
});

test('der nachgestellte Dienst lehnt einen fremden oder abgelaufenen Ausweis ab', async () => {
  const service = pushService(), key = await newPushKey(), body = await sealPush('x', service.address);
  const send = (Authorization: string) => service.fetch(service.address.endpoint, { method: 'POST', headers: { Authorization, TTL: '60', 'Content-Encoding': 'aes128gcm' }, body });
  assert.equal((await send(await pushPass('https://fcm.googleapis.com/x', key))).status, 403);
  assert.equal((await send(await pushPass(service.address.endpoint, key, Date.now() - 86_400_000))).status, 403);
  assert.equal((await send((await pushPass(service.address.endpoint, key)).replace(/k=.*/, `k=${(await newPushKey()).shared}`))).status, 403);
  assert.deepEqual(service.refused, ['falscher Empfänger', 'falsche Frist', 'falsche Unterschrift']);
});

test('merkt, wenn der Nutzer die Erlaubnis zurückgenommen hat', async () => {
  const service = pushService(), key = await newPushKey();
  service.answer(410);
  assert.equal(await sendPush('x', service.address, key, service), 'gone');
  service.answer(500);
  assert.equal(await sendPush('x', service.address, key, service), 'failed');
  assert.equal(await sendPush('x', service.address, key, { fetch: () => Promise.reject(new TypeError('kein Netz')) }), 'failed');
});

test('schickt nur an bekannte Push-Dienste', async () => {
  for (const good of ['https://web.push.apple.com/a', 'https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://db5p.notify.windows.com/w/?token=a']) assert.ok(isPushService(good), good);
  for (const bad of ['http://web.push.apple.com/a', 'https://127.0.0.1/a', 'https://web.push.apple.com.example/a', 'https://web.push.apple.com:8443/a', 'https://a@fcm.googleapis.com/a', 'https://xnotify.windows.com/a', 'quatsch']) assert.ok(!isPushService(bad), bad); // prüfung-ausnahme: eine Adresse mit Benutzernamen, keine E-Mail
  const calls: unknown[] = [];
  await sendPush('x', { ...pushService().address, endpoint: 'https://127.0.0.1/a' }, await newPushKey(), { fetch: (url) => { calls.push(url); return Promise.reject(new Error()); } });
  assert.deepEqual(calls, []);
});
