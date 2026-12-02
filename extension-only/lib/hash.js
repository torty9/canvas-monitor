// SHA-1 of a text, as hex. Not for anything secret: Easel uses it only to tell whether a
// text it has already summarised or read has changed since. It is written out here because
// the browser's own (crypto.subtle) answers later, and the callers need the answer at once.
// The result is the one Node's crypto gives, so what the current Easel has on file (a
// summary, a grading scheme) is still recognised if it is ever brought over.
(function (root) {
const rotate = (v, by) => (v << by) | (v >>> (32 - by));

function sha1Hex(text) {
  const bytes = new TextEncoder().encode(String(text == null ? '' : text));
  const n = bytes.length;
  // 64-byte blocks, with room after the text for one marker byte and the length in bits.
  const words = new Uint32Array((((n + 8) >>> 6) + 1) * 16);
  for (let i = 0; i < n; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  words[words.length - 2] = Math.floor(n / 0x20000000);
  words[words.length - 1] = (n << 3) >>> 0;

  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let block = 0; block < words.length; block += 16) {
    for (let i = 0; i < 16; i++) w[i] = words[block + i];
    for (let i = 16; i < 80; i++) w[i] = rotate(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const next = (rotate(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotate(b, 30); b = a; a = next;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  return [h0, h1, h2, h3, h4].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

const api = { sha1Hex };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
