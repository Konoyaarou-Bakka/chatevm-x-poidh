/**
 * Pure-JavaScript Keccak-256 and minimal ABI encoding/decoding primitives.
 * Zero external dependencies.
 */

const KECCAK_ROUNDS = 24;
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROTC = [
  1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14,
  27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44,
];
const PILN = [
  10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4,
  15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1,
];
const MASK64 = 0xffffffffffffffffn;

function rotl64(x, n) {
  if (n === 0) return x;
  return ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK64;
}

function keccakF1600(st) {
  const bc = new Array(5);
  for (let r = 0; r < KECCAK_ROUNDS; r++) {
    for (let i = 0; i < 5; i++) bc[i] = st[i] ^ st[i + 5] ^ st[i + 10] ^ st[i + 15] ^ st[i + 20];
    for (let i = 0; i < 5; i++) {
      const t = bc[(i + 4) % 5] ^ rotl64(bc[(i + 1) % 5], 1);
      for (let j = 0; j < 25; j += 5) st[j + i] ^= t;
    }
    let t = st[1];
    for (let i = 0; i < 24; i++) {
      const j = PILN[i];
      const tmp = st[j];
      st[j] = rotl64(t, ROTC[i]);
      t = tmp;
    }
    for (let j = 0; j < 25; j += 5) {
      for (let i = 0; i < 5; i++) bc[i] = st[j + i];
      for (let i = 0; i < 5; i++) st[j + i] ^= (~bc[(i + 1) % 5] & MASK64) & bc[(i + 2) % 5];
    }
    st[0] ^= RC[r];
  }
}

export function keccak256Bytes(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : Uint8Array.from(input);
  const rate = 136;
  const blocks = Math.ceil((bytes.length + 1) / rate) || 1;
  const padded = new Uint8Array(blocks * rate);
  padded.set(bytes);
  padded[bytes.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  const st = new Array(25).fill(0n);
  for (let off = 0; off < padded.length; off += rate) {
    for (let w = 0; w < 17; w++) {
      const i = off + w * 8;
      let lane = 0n;
      for (let b = 0; b < 8; b++) lane |= BigInt(padded[i + b]) << BigInt(8 * b);
      st[w] ^= lane;
    }
    keccakF1600(st);
  }
  const out = new Uint8Array(32);
  for (let w = 0; w < 4; w++) {
    const lane = st[w];
    for (let b = 0; b < 8; b++) out[w * 8 + b] = Number((lane >> BigInt(8 * b)) & 0xffn);
  }
  return out;
}

export const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const hexToBytes = (h) =>
  Uint8Array.from((String(h).replace(/^0x/, '').match(/../g) || []).map((x) => parseInt(x, 16)));

export function selector(signature) {
  return '0x' + bytesToHex(keccak256Bytes(signature)).slice(0, 8);
}

export const padUint = (n) => BigInt(n).toString(16).padStart(64, '0');
export const padAddr = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const padBytes32 = (h) => String(h).replace(/^0x/, '').padStart(64, '0');

export function encDynBytes(input) {
  const b = typeof input === 'string' ? new TextEncoder().encode(input) : Uint8Array.from(input);
  const pad = (32 - (b.length % 32)) % 32;
  return padUint(b.length) + bytesToHex(b) + '00'.repeat(pad);
}

export function wordAt(h, idx) {
  return String(h).slice(2 + idx * 64, 2 + (idx + 1) * 64);
}

export function uintAt(h, idx = 0) {
  return BigInt('0x' + (wordAt(h, idx) || '0'));
}

export function addrAt(h, idx = 0) {
  return '0x' + wordAt(h, idx).slice(-40).toLowerCase();
}

export function decBytesAtOffset(h, byteOffset) {
  const start = 2 + byteOffset * 2;
  const len = Number(BigInt('0x' + (h.slice(start, start + 64) || '0')));
  return hexToBytes(h.slice(start + 64, start + 64 + len * 2));
}

export function decStringAtOffset(h, byteOffset) {
  return new TextDecoder('utf-8', { fatal: false }).decode(decBytesAtOffset(h, byteOffset));
}
