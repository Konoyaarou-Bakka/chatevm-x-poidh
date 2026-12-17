import test from 'node:test';
import assert from 'node:assert/strict';

import { encDynBytes, padAddr, padBytes32, padUint, selector } from '../js/keccak.js';
import {
  PROMPT_CAP,
  SEL,
  decodeAnswer,
  decodeTokenMetadata,
  distillBountyPrompt,
  encodeChatCalldata,
  encodeReplayCalldata,
  encodeRepromptCalldata,
  sanitize,
  tok,
} from '../js/chatevm.js';
import {
  POIDH_SEL,
  chainFromId,
  decodeOnChainBounty,
  encodeCreateClaim,
  encodeCreateSoloBounty,
  fetchBountyCombined,
  fetchLiveOpenBounties,
  parseBountyRef,
  toOnChainId,
} from '../js/poidh.js';

test('Keccak selectors match ChatEVM and poidh v3 ABI', () => {
  assert.equal(selector('chat(bytes)'), SEL.chat);
  assert.equal(selector('replay(bytes,bytes32)'), SEL.replay);
  assert.equal(selector('reprompt(uint256,bytes)'), SEL.reprompt);
  assert.equal(selector('tokenURI(uint256)'), SEL.tokenURI);
  assert.equal(selector('bounties(uint256)'), POIDH_SEL.bounties);
  assert.equal(selector('createSoloBounty(string,string)'), POIDH_SEL.createSoloBounty);
  assert.equal(selector('createClaim(uint256,string,string,string)'), POIDH_SEL.createClaim);
});

test('ChatEVM BPE sanitizer and fit() enforce 12-token and 24-char pre-token limits', () => {
  assert.equal(sanitize('  Hello, WORLD!! #1601  '), 'hello, world!! ?1601');
  assert.equal(tok.fit('who wins onchain?').ok, true);
  assert.equal(tok.fit('a'.repeat(25)).why, 'word');
  assert.equal(tok.fit('one two three four five six seven eight nine ten eleven twelve thirteen fourteen').why, 'tokens');
  assert.equal(tok.fit('a '.repeat(85)).why, 'bytes');
});

test('distillBountyPrompt always stays within ChatEVM 12 BPE token budget', () => {
  const longTitles = [
    'Build the coolest thing using ChatEVM x poidh',
    'Post and fund a real task on Verdikta Bounties, get it judged, publish a 300-word write-up',
    'Supercalifragilisticexpialidocious longestwordeverseenonethereummainnet',
    'Help get Zaal to the World Zoroastrian Congress in Singapore',
  ];
  for (const t of longTitles) {
    for (const mode of ['prophecy', 'verdict', 'dare', 'remix']) {
      const prompt = distillBountyPrompt(t, mode);
      const fit = tok.fit(prompt);
      assert.equal(fit.ok, true, `Failed on "${prompt}" (${fit.why})`);
      assert.ok(fit.tokens <= PROMPT_CAP);
    }
  }
});

test('encodeChatCalldata, encodeReplayCalldata, and decodeAnswer round-trip ABI', () => {
  const chatData = encodeChatCalldata('hi');
  assert.ok(chatData.startsWith('0x5277e753'));

  const seed = '0x' + 'ab'.repeat(32);
  const replayData = encodeReplayCalldata('hi', seed);
  assert.ok(replayData.startsWith('0xdc39e370'));

  const repromptData = encodeRepromptCalldata(9999, 'poidh');
  assert.ok(repromptData.startsWith('0xde4a9e7c'));

  // Synthesize ABI-encoded Answer { bytes read="hi", bytes reply="yes", bytes32 seed }
  const readEnc = encDynBytes('hi');
  const replyEnc = encDynBytes('yes');
  // struct outer offset = 0x20; inside struct: offRead=0x60, offReply=0x60 + readEnc/2, seed
  const offRead = 96;
  const offReply = 96 + readEnc.length / 2;
  const encodedStruct =
    '0x' +
    padUint(32) +
    padUint(offRead) +
    padUint(offReply) +
    padBytes32(seed) +
    readEnc +
    replyEnc;

  const decoded = decodeAnswer(encodedStruct);
  assert.equal(decoded.read, 'hi');
  assert.equal(decoded.reply, 'yes');
  assert.equal(decoded.seed, seed);
});

test('decodeTokenMetadata decodes base64 data URI', () => {
  const json = JSON.stringify({ name: 'ChatEVM #9999', image: 'data:image/svg+xml,<svg/>' });
  const uri = 'data:application/json;base64,' + Buffer.from(json).toString('base64');
  const hex = '0x' + padUint(32) + encDynBytes(uri);
  const meta = decodeTokenMetadata(hex);
  assert.equal(meta.name, 'ChatEVM #9999');
  assert.equal(meta.image, 'data:image/svg+xml,<svg/>');
});

test('poidh URL parsing, v2->v3 ID offset, and ABI encoding/decoding work accurately', () => {
  assert.deepEqual(parseBountyRef('https://poidh.xyz/base/bounty/1601'), { chain: 'base', frontendId: 1601 });
  assert.deepEqual(parseBountyRef('arbitrum:235'), { chain: 'arbitrum', frontendId: 235 });
  assert.equal(toOnChainId('base', 1601), 615);
  assert.equal(toOnChainId('arbitrum', 235), 55);
  assert.equal(toOnChainId('mainnet', 53), 53);
  assert.throws(() => toOnChainId('base', 900));

  const nameEnc = encDynBytes('ChatEVM');
  const descEnc = encDynBytes('Onchain');
  const headBytes = 8 * 32; // 256
  const offName = headBytes;
  const offDesc = headBytes + nameEnc.length / 2;
  const fakeHex =
    '0x' +
    padUint(615) +
    padAddr('0x07bd76c8f0a6d3c5b54780f30ebd5a612527b278') +
    padUint(offName) +
    padUint(offDesc) +
    padUint(7710000000000000n) +
    padAddr('0x0000000000000000000000000000000000000000') +
    padUint(1797306554) +
    padUint(0) +
    nameEnc +
    descEnc;

  const decoded = decodeOnChainBounty(fakeHex);
  assert.equal(decoded.onChainId, 615);
  assert.equal(decoded.name, 'ChatEVM');
  assert.equal(decoded.description, 'Onchain');
  assert.equal(decoded.amountEth, '0.00771');
  assert.equal(decoded.isOpenOnChain, true);

  assert.ok(encodeCreateSoloBounty('Title', 'Desc').startsWith(POIDH_SEL.createSoloBounty));
  assert.ok(encodeCreateClaim(615, 'Title', 'Desc', 'https://chatevm.abxfs.app').startsWith(POIDH_SEL.createClaim));
});

test('fetchLiveOpenBounties and fetchBountyCombined handle real /bounties/data items and wei amounts', async () => {
  assert.equal(chainFromId(8453), 'base');
  assert.equal(chainFromId(42161), 'arbitrum');
  assert.equal(chainFromId(1), 'mainnet');

  const mockFetch = async (url) => {
    if (url.includes('/bounties/data')) {
      return {
        ok: true,
        async json() {
          return {
            items: [{ id: 1608, chainId: 8453, title: 'Live Test', amount: '5550000000000000' }],
            nextCursor: 100,
          };
        },
      };
    }
    if (url.includes('/base/bounty/1601/data')) {
      return {
        ok: true,
        async json() {
          return {
            id: 1601,
            onChainId: 615,
            chainId: 8453,
            title: 'ChatEVM x poidh',
            description: 'Build cool thing',
            amount: '7710000000000000',
            issuer: '0x07bd76c8f0a6d3c5b54780f30ebd5a612527b278',
            claims: [{ claimId: 1 }],
          };
        },
      };
    }
    throw new Error('Unexpected URL in mock');
  };

  const open = await fetchLiveOpenBounties(10, mockFetch);
  assert.equal(open.length, 1);
  assert.equal(open[0].chain, 'base');
  assert.equal(open[0].amountEth, '0.00555');

  const combined = await fetchBountyCombined('base', 1601, mockFetch);
  assert.equal(combined.amountEth, '0.00771');
  assert.equal(combined.claimsCount, 1);
});
