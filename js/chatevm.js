/**
 * ChatEVM Ethereum Mainnet Engine + Exact BPE Tokenizer (CC0-1.0 pipeline parity).
 * Interacts directly with Ethereum Mainnet ChatEVM contracts via JSON-RPC eth_call:
 *   Model (IChatModel):  0x3165ad535cfde975687fcb1999a7b6f8e9b1c6d0
 *   Token (ERC-721):     0x84cfFF976D10ab1AEB73af9Bc41f0F6d0FE2264a
 *   Reprompter:          0x5932187da4b437b504a152695117fad151614702
 *   Open Minter:         0x618659c11e334c5c178c3f6d2053daadbc7e1f34
 */

import {
  addrAt,
  bytesToHex,
  decBytesAtOffset,
  decStringAtOffset,
  encDynBytes,
  padAddr,
  padBytes32,
  padUint,
  uintAt,
} from './keccak.js';

export const CHATEVM_CONFIG = {
  chainId: 1,
  rpcs: [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.drpc.org',
    'https://rpc.mevblocker.io',
  ],
  model: '0x3165ad535cfde975687fcb1999a7b6f8e9b1c6d0',
  token: '0x84cfFF976D10ab1AEB73af9Bc41f0F6d0FE2264a',
  reprompter: '0x5932187da4b437b504a152695117fad151614702',
  minter: '0x618659c11e334c5c178c3f6d2053daadbc7e1f34',
  callGas: '0x1000000', // 16,777,216 gas
  tokenUriGas: '0x2faf080', // 50,000,000 gas
};

export const SEL = {
  chat: '0x5277e753',
  replay: '0xdc39e370',
  card: '0x9ec8f8aa',
  tokenURI: '0xc87b56dd',
  ownerOf: '0x6352211e',
  exchange: '0x53556559',
  eligible: '0x776898c8',
  isReprompted: '0x6a246ed8',
  reprompt: '0xde4a9e7c',
};

// Exact CC0-1.0 ChatEVM BPE Tokenizer (mirrors chatevm.abxfs.app/js/tok.js + merges.js)
export const READ_BYTES = 160;
export const PROMPT_CAP = 12;
export const MAX_PRE = 24;

const CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).concat(['\n']);
const C2I = new Map(CHARS.map((c, i) => [c, i + 1]));
const ALLOWED = new Set("abcdefghijklmnopqrstuvwxyz0123456789 .,?!'+*=:/-".split('').map((c) => c.charCodeAt(0)));
const PRE = / ?[A-Za-z]+|[0-9]| ?[^A-Za-z0-9\s]+|\s+/g;

export const NONCE_MERGES = [
  [1,74],[1,66],[1,85],[74,79],[80,79],[83,70],[1,78],[73,70],[1,84],[73,66],[1,88],[80,86],
  [70,83],[1,67],[80,83],[1,79],[1,68],[1,71],[99,104],[97,84],[77,80],[70,84],[1,90],[1,72],
  [1,81],[77,77],[119,108],[100,72],[1,69],[1,101],[68,76],[77,70],[66,79],[106,85],[70,79],[112,80],
  [66,84],[1,80],[1,106],[117,127],[84,85],[66,85],[110,136],[74,85],[70,69],[97,85],[1,77],[103,70],
  [15,15],[99,80],[1,70],[73,80],[66,83],[98,79],[87,70],[97,79],[78,70],[98,102],[74,84],[68,70],
  [126,70],[83,80],[66,68],[77,90],[1,102],[66,90],[103,90],[85,74],[76,70],[85,73],[87,109],[80,102],
  [74,72],[80,69],[86,78],[99,73],[1,83],[125,80],[66,69],[66,72],[66,77],[70,71],[66,122],[77,69],
  [132,85],[1,111],[84,73],[111,85],[101,70],[112,70],[86,79],[120,133],[98,78],[70,77],[105,73],[1,117],
  [134,76],[169,73],[178,168],[105,80],[1,104],[145,15],[105,85],[103,100],[74,68],[134,71],[110,70],[191,184],
  [99,130],[123,83],[150,69],[78,74],[85,84],[164,101],[88,130],[85,104],[120,80],[103,80],[74,83],[107,130],
  [67,195],[114,111],[83,74],[84,109],[79,80],[106,100],[135,183],[143,74],[66,100],[85,109],[1,16],[118,85],
  [114,70],[99,83],[176,208],[107,231],[107,70],[121,77],[70,85],[74,122],[108,85],[135,151],[1,75],[113,80],
  [74,69],[86,85],[113,129],[1,76],[200,85],[84,70],[1,148],[1,73],[81,77],[166,124],[82,86],[98,84],
  [107,111],[194,85],[126,160],[70,81],[140,73],[113,101],[107,257],[172,155],[79,69],[147,89],[85,70],[1,86],
  [159,128],[113,222],[167,90],[105,78],[131,85],[66,78],[74,77],[86,137],[138,70],[80,76],[268,179],[107,236],
  [100,70],[101,156],[196,153],[1,128],[182,265],[1,251],[70,68],[85,83],[1,32],[66,165],[108,180],[109,84],
  [108,261],[131,69],[214,101],[81,85],[98,83],[69,80],[66,76],[98,67],[99,70],[66,153],[161,175],[106,79],
  [296,237],[121,158],[252,76],[89,85],[84,80],[159,85],[120,78],[114,66],[74,78],[1,165],[110,242],[213,170],
  [1,87],[112,278],[118,84],[81,70],[66,102],[66,81],[80,81],[249,225],[69,84],[221,88],[118,210],[147,267],
  [133,70],[99,300],[1,187],[170,70],[282,323],[100,76],[74,151],[98,85],[74,156],[224,165],[103,271],[85,88],
  [239,272],[129,84],[68,73],[144,129],[132,88],[244,322],[135,84],[83,90],[335,228],[345,185],[67,70],[114,102],
  [66,127],[74,137],[100,69],[66,140],[125,70],[258,284],[148,88],[99,74],[354,306],[150,90],[84,88],[68,80],
  [71,70],[76,84],[98,122],[234,84],[125,162],[74,101],[98,77],[163,166],[105,66],[101,72],[140,70],[150,359],
  [262,320],[128,325],[148,137],[230,338],[107,133],[86,122],[192,77],[221,85],[66,67],[120,375],[66,86],[32,32],
  [173,289],[176,70],[186,167],[81,81],[105,70],[105,162],[108,84],[105,128],[197,102],[293,85],[90,108],[186,304],
  [172,330],[132,250],[105,109],[86,77],[98,72],[279,185],[72,109],[1,237],[138,226],[100,84],[149,85],[86,84],
  [72,73],[1,158],[72,78],[310,256],[194,209],[158,88],[80,77],[229,190],[147,87],[149,160],[297,122],[99,286],
  [229,118],[340,124],[192,88],[392,256],[107,129],[86,83],[68,129],[102,295],[87,118],[107,352],[74,127],[68,222],
  [247,88],[69,162],[78,90],[372,109],[84,190],[107,287],[121,374],[186,88],[174,118],[113,104],[102,69],[104,90],
  [233,413],[159,210],[192,151],[113,328],[133,85],[99,88],[84,84],[247,180],[239,80],[103,170],[88,79],[74,128],
  [126,156],[110,90],[131,84],[172,124],[437,71],[376,446],[356,153],[243,380],[264,81],[110,80],[155,70],[77,117],
  [454,190],[244,351],[134,180],[72,77],[78,81],[263,122],[173,187],[112,254],[83,86],[105,68],[146,76],[179,90],
  [78,67],[234,91],[86,102],[146,80],[104,79],[133,84],[215,137],[1,131],[161,177],[405,79],[121,490],[417,131],
  [73,90],[90,80],[121,109],[114,487],[139,84],[101,69],[159,73],[326,362],[302,78],[206,461],[125,273],[110,195],
  [107,148],[158,78],[199,428],[171,67],[149,69],[98,74],[2,2],
];

export function sanitize(raw) {
  const bytes = new TextEncoder().encode(String(raw ?? '')).slice(0, READ_BYTES);
  let out = '';
  let run = false;
  for (let c of bytes) {
    if (c >= 65 && c <= 90) c += 32;
    else if (c < 32 || c === 127) c = 32;
    if (ALLOWED.has(c)) {
      out += String.fromCharCode(c);
      run = false;
    } else if (!run) {
      out += '?';
      run = true;
    }
  }
  return out.replace(/ +/g, ' ').replace(/^ +| +$/g, '');
}

export class Tok {
  constructor(merges = NONCE_MERGES) {
    this.merges = merges;
    this.rank = new Map(merges.map(([a, b], k) => [a * 4096 + b, k]));
    this.vocab = new Map([...C2I].map(([c, i]) => [i, c]));
    merges.forEach(([a, b], k) => {
      this.vocab.set(CHARS.length + 1 + k, this.vocab.get(a) + this.vocab.get(b));
    });
    this.V = CHARS.length + 1 + merges.length;
    this.cache = new Map();
  }

  piece(w) {
    if (this.cache.has(w)) return this.cache.get(w);
    const t = Array.from(w, (c) => C2I.get(c));
    while (t.length > 1) {
      let best = null;
      for (let i = 0; i < t.length - 1; i++) {
        const r = this.rank.get(t[i] * 4096 + t[i + 1]);
        if (r !== undefined && (best === null || r < best[0])) best = [r, i];
      }
      if (best === null) break;
      t.splice(best[1], 2, CHARS.length + 1 + best[0]);
    }
    this.cache.set(w, t);
    return t;
  }

  encode(s) {
    const out = [];
    for (const w of s.match(PRE) || []) out.push(...this.piece(w.slice(0, MAX_PRE)));
    return out;
  }

  fit(raw) {
    const bytes = new TextEncoder().encode(String(raw ?? '')).length;
    const s = sanitize(raw);
    let tokens = 0;
    let longest = 0;
    for (const w of s.match(PRE) || []) {
      longest = Math.max(longest, w.length);
      tokens += this.piece(w.slice(0, MAX_PRE)).length;
    }
    const why = bytes > READ_BYTES ? 'bytes' : longest > MAX_PRE ? 'word' : tokens > PROMPT_CAP ? 'tokens' : null;
    return { ok: !why, why, bytes, tokens, longest };
  }

  window(raw) {
    const s = sanitize(raw);
    const ids = this.encode(s);
    const read = ids.slice(0, PROMPT_CAP);
    const f = this.fit(raw);
    let chars = 0;
    for (const i of read) chars += this.vocab.get(i).length;
    const pieces = ids.map((id) => ({ id, text: this.vocab.get(id) ?? '?' }));
    return {
      sanitized: s,
      tokens: ids.length,
      read: read.length,
      over: Math.max(0, ids.length - PROMPT_CAP),
      ok: f.ok,
      why: f.why,
      bytes: f.bytes,
      longest: f.longest,
      readText: s.slice(0, chars),
      ids: read,
      pieces,
    };
  }
}

export const tok = new Tok();

/**
 * Distills an arbitrary poidh bounty title into a strict <=12 BPE token ChatEVM prompt.
 */
export function distillBountyPrompt(title, mode = 'prophecy') {
  const cleaned = sanitize(title)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stop = new Set(['the', 'a', 'an', 'for', 'to', 'of', 'in', 'on', 'and', 'or', 'your', 'our', 'with', 'build', 'using']);
  const words = cleaned
    .split(' ')
    .filter((w) => w.length > 0 && w.length <= 16 && !stop.has(w));
  const core = (words.length ? words : cleaned.split(' ').filter(Boolean)).slice(0, 5);

  const prefixMap = {
    prophecy: 'onchain:',
    verdict: 'rate:',
    dare: 'dare:',
    remix: 'make:',
  };
  const prefix = prefixMap[mode] || 'onchain:';

  for (let take = core.length; take >= 1; take--) {
    const candidate = `${prefix} ${core.slice(0, take).join(' ')}`.trim();
    if (tok.fit(candidate).ok) return candidate;
  }
  if (core.length > 0) {
    const shortWord = core[0].slice(0, 10);
    const candidate = `${prefix} ${shortWord}`.trim();
    if (tok.fit(candidate).ok) return candidate;
  }
  return `${prefix} win?`;
}

export function encodeChatCalldata(prompt) {
  return SEL.chat + padUint(32) + encDynBytes(prompt);
}

export function encodeReplayCalldata(prompt, seed) {
  return SEL.replay + padUint(64) + padBytes32(seed) + encDynBytes(prompt);
}

export function encodeRepromptCalldata(tokenId, prompt) {
  return SEL.reprompt + padUint(tokenId) + padUint(64) + encDynBytes(prompt);
}

export function decodeAnswer(hexResult) {
  const base = Number(uintAt(hexResult, 0));
  const baseWord = base / 32;
  const offRead = Number(uintAt(hexResult, baseWord));
  const offReply = Number(uintAt(hexResult, baseWord + 1));
  const td = new TextDecoder('utf-8', { fatal: false });
  return {
    read: td.decode(decBytesAtOffset(hexResult, base + offRead)),
    reply: td.decode(decBytesAtOffset(hexResult, base + offReply)),
    seed: '0x' + hexResult.slice(2 + (base + 64) * 2, 2 + (base + 96) * 2),
  };
}

export function decodeExchange(hexResult) {
  return {
    read: decStringAtOffset(hexResult, Number(uintAt(hexResult, 0))),
    reply: decStringAtOffset(hexResult, Number(uintAt(hexResult, 1))),
    seed: '0x' + hexResult.slice(2 + 128, 2 + 192),
  };
}

export function decodeTokenMetadata(hexResult) {
  const uri = decStringAtOffset(hexResult, Number(uintAt(hexResult, 0)));
  const m = /^data:application\/json(;base64)?,(.*)$/s.exec(uri);
  if (!m) return { name: 'ChatEVM Token', description: '', image: '', rawUri: uri };
  let jsonText;
  if (m[1]) {
    const bin = atob(m[2]);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    jsonText = new TextDecoder().decode(bytes);
  } else {
    jsonText = decodeURIComponent(m[2]);
  }
  return JSON.parse(jsonText);
}

export function randomFromAddress() {
  const buf = new Uint8Array(20);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < 20; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return '0x' + bytesToHex(buf);
}

export async function mainnetEthCall(to, data, opts = {}, fetchImpl = globalThis.fetch) {
  const gas = opts.gas || CHATEVM_CONFIG.callGas;
  const callObj = opts.from ? { from: opts.from, to, data, gas } : { to, data, gas };
  let lastErr = null;
  for (const rpc of CHATEVM_CONFIG.rpcs) {
    try {
      const res = await fetchImpl(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [callObj, 'latest'] }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || 'EVM reverted');
      if (typeof json.result === 'string' && json.result.startsWith('0x')) {
        return json.result;
      }
      throw new Error('Malformed eth_call response');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('All Ethereum RPC nodes failed');
}

export async function fetchMainnetBlockNumber(fetchImpl = globalThis.fetch) {
  for (const rpc of CHATEVM_CONFIG.rpcs) {
    try {
      const res = await fetchImpl(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
      });
      const j = await res.json();
      if (j.result) return parseInt(j.result, 16);
    } catch {
      // try next
    }
  }
  return null;
}

export async function runChatInference(prompt, fetchImpl = globalThis.fetch) {
  const check = tok.fit(prompt);
  if (!check.ok) {
    throw new Error(`Prompt exceeds ChatEVM limit (${check.why}). Keep <= ${PROMPT_CAP} BPE tokens and <= ${READ_BYTES} bytes.`);
  }
  const [hex, blockNumber] = await Promise.all([
    mainnetEthCall(CHATEVM_CONFIG.model, encodeChatCalldata(prompt), { from: randomFromAddress() }, fetchImpl),
    fetchMainnetBlockNumber(fetchImpl),
  ]);
  return { ...decodeAnswer(hex), blockNumber };
}

export async function runReplayInference(prompt, seed, fetchImpl = globalThis.fetch) {
  const [hex, blockNumber] = await Promise.all([
    mainnetEthCall(CHATEVM_CONFIG.model, encodeReplayCalldata(prompt, seed), {}, fetchImpl),
    fetchMainnetBlockNumber(fetchImpl),
  ]);
  return { ...decodeAnswer(hex), blockNumber };
}

export async function inspectChatEvmToken(tokenId, fetchImpl = globalThis.fetch) {
  const id = BigInt(tokenId);
  const idHex = padUint(id);
  const [uriHex, ownerHex, exHex, eligHex, reprHex] = await Promise.all([
    mainnetEthCall(CHATEVM_CONFIG.token, SEL.tokenURI + idHex, { gas: CHATEVM_CONFIG.tokenUriGas }, fetchImpl),
    mainnetEthCall(CHATEVM_CONFIG.token, SEL.ownerOf + idHex, {}, fetchImpl),
    mainnetEthCall(CHATEVM_CONFIG.reprompter, SEL.exchange + idHex, {}, fetchImpl).catch(() => null),
    mainnetEthCall(CHATEVM_CONFIG.reprompter, SEL.eligible + idHex, {}, fetchImpl).catch(() => null),
    mainnetEthCall(CHATEVM_CONFIG.reprompter, SEL.isReprompted + idHex, {}, fetchImpl).catch(() => null),
  ]);

  const metadata = decodeTokenMetadata(uriHex);
  const exchange = exHex ? decodeExchange(exHex) : null;
  return {
    tokenId: Number(id),
    owner: addrAt(ownerHex, 0),
    metadata,
    exchange,
    eligibleForReprompt: eligHex ? uintAt(eligHex, 0) === 1n : false,
    alreadyReprompted: reprHex ? uintAt(reprHex, 0) === 1n : false,
  };
}
