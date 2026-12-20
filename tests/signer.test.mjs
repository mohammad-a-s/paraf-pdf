import test from 'node:test';
import assert from 'node:assert/strict';
import { findSigner } from '../web/signer.mjs';

const line = (str, y) => ({ str, transform: [11, 0, 0, 11, 90, y], height: 11, width: 110 });
test('recipient and greeting cannot form a signature block', () => {
  for (const greeting of ['Dengan hormat,', 'Surabaya']) {
    const items = [line('Kepada Yth.', 300), line('dr. Ayodhia Example', 284), line(greeting, 210)];
    assert.equal(findSigner(items, /Ayodhia/i).length, 0);
  }
});
test('legitimate blocks still work with or without NIP', () => {
  const items = [line('Direktur,', 300), line('dr. Ayodhia Example', 220)];
  assert.equal(findSigner(items, /Ayodhia/i)[0].nip, false);
  items.push(line('NIP 123', 204));
  assert.equal(findSigner(items, /Direktur/i)[0].nip, true);
});
