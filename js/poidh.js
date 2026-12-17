/**
 * Direct poidh v3 smart contract + /data JSON integration for Base, Arbitrum, and Ethereum Mainnet.
 * Also encodes real, ready-to-broadcast poidh v3 ABI calldata (createSoloBounty, createClaim)
 * without ever requiring wallet custody.
 */

import {
  addrAt,
  decStringAtOffset,
  encDynBytes,
  padUint,
  selector,
  uintAt,
} from './keccak.js';

export const POIDH_CHAINS = {
  base: {
    name: 'Base',
    chainId: 8453,
    v3Core: '0x5555Fa783936C260f77385b4E153B9725feF1719',
    v3Nft: '0x27e117cc9a8da363442e7bd0618939e3eeeacf6a',
    v2Offset: 986, // frontendId = onChainId + 986 for v3
    rpcs: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'],
    explorer: 'https://basescan.org',
  },
  arbitrum: {
    name: 'Arbitrum',
    chainId: 42161,
    v3Core: '0x5555Fa783936C260f77385b4E153B9725feF1719',
    v3Nft: '0x27e117cc9a8da363442e7bd0618939e3eeeacf6a',
    v2Offset: 180,
    rpcs: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
    explorer: 'https://arbiscan.io',
  },
  mainnet: {
    name: 'Ethereum',
    chainId: 1,
    v3Core: '0xE731dFadBFf20542E10D09D26Fc71445C70d4232',
    v3Nft: '0x9c5f45d5e1382e4058d334d93c6c01442012a4d9',
    v2Offset: 0,
    rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'],
    explorer: 'https://etherscan.io',
  },
};

export const POIDH_SEL = {
  bounties: selector('bounties(uint256)'),
  bountyCounter: selector('bountyCounter()'),
  bountyClaims: selector('bountyClaims(uint256,uint256)'),
  claims: selector('claims(uint256)'),
  createSoloBounty: selector('createSoloBounty(string,string)'),
  createOpenBounty: selector('createOpenBounty(string,string)'),
  createClaim: selector('createClaim(uint256,string,string,string)'),
};

export function toOnChainId(chain, frontendId) {
  const cfg = POIDH_CHAINS[chain];
  if (!cfg) throw new Error(`Unsupported chain: ${chain}`);
  const id = Number(frontendId);
  if (!Number.isInteger(id) || id <= cfg.v2Offset) {
    throw new Error(`Bounty #${frontendId} on ${chain} is a historical v2/invalid ID (v3 starts > ${cfg.v2Offset}).`);
  }
  return id - cfg.v2Offset;
}

export function parseBountyRef(input) {
  const raw = String(input || '').trim();
  const urlMatch = /poidh\.xyz\/(base|arbitrum|mainnet)\/bounty\/(\d+)/i.exec(raw);
  if (urlMatch) {
    return { chain: urlMatch[1].toLowerCase(), frontendId: Number(urlMatch[2]) };
  }
  const slugMatch = /^(base|arbitrum|mainnet)[:/](\d+)$/i.exec(raw);
  if (slugMatch) {
    return { chain: slugMatch[1].toLowerCase(), frontendId: Number(slugMatch[2]) };
  }
  if (/^\d+$/.test(raw)) {
    return { chain: 'base', frontendId: Number(raw) };
  }
  return null;
}

export function formatWei(wei) {
  const w = BigInt(wei || 0);
  if (w === 0n) return '0';
  const whole = w / 10n ** 18n;
  const frac = (w % 10n ** 18n).toString().padStart(18, '0').slice(0, 6).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function decodeOnChainBounty(hexResult) {
  // bounties(uint256) returns (uint256 id, address issuer, string name, string description, uint256 amount, address claimer, uint256 createdAt, uint256 claimId)
  const id = Number(uintAt(hexResult, 0));
  const issuer = addrAt(hexResult, 1);
  const nameOffset = Number(uintAt(hexResult, 2));
  const descOffset = Number(uintAt(hexResult, 3));
  const amountWei = uintAt(hexResult, 4);
  const claimer = addrAt(hexResult, 5);
  const createdAt = Number(uintAt(hexResult, 6));
  const claimId = Number(uintAt(hexResult, 7));

  return {
    onChainId: id,
    issuer,
    name: decStringAtOffset(hexResult, nameOffset),
    description: decStringAtOffset(hexResult, descOffset),
    amountWei: amountWei.toString(),
    amountEth: formatWei(amountWei),
    claimer,
    createdAt,
    winningClaimOnChainId: claimId,
    isOpenOnChain: claimer === '0x0000000000000000000000000000000000000000' && amountWei > 0n,
  };
}

export function encodeCreateSoloBounty(name, description) {
  const headSize = 64; // 2 string offsets
  const p1 = encDynBytes(name);
  const p2 = encDynBytes(description);
  const off1 = headSize;
  const off2 = headSize + p1.length / 2;
  return POIDH_SEL.createSoloBounty + padUint(off1) + padUint(off2) + p1 + p2;
}

export function encodeCreateClaim(onChainBountyId, name, description, uri) {
  // createClaim(uint256 bountyId, string name, string description, string uri)
  const headSize = 128; // 1 uint + 3 offsets
  const p1 = encDynBytes(name);
  const p2 = encDynBytes(description);
  const p3 = encDynBytes(uri);
  const off1 = headSize;
  const off2 = off1 + p1.length / 2;
  const off3 = off2 + p2.length / 2;
  return (
    POIDH_SEL.createClaim +
    padUint(onChainBountyId) +
    padUint(off1) +
    padUint(off2) +
    padUint(off3) +
    p1 +
    p2 +
    p3
  );
}

async function chainEthCall(chain, to, data, fetchImpl = globalThis.fetch) {
  const cfg = POIDH_CHAINS[chain];
  let lastErr = null;
  for (const rpc of cfg.rpcs) {
    try {
      const res = await fetchImpl(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || 'RPC error');
      if (typeof json.result === 'string' && json.result.startsWith('0x')) return json.result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Failed eth_call on ${chain}`);
}

const CHAIN_BY_ID = { 8453: 'base', 42161: 'arbitrum', 1: 'mainnet' };

export function chainFromId(chainId, fallback = 'base') {
  return CHAIN_BY_ID[Number(chainId)] || fallback;
}

export async function fetchLiveOpenBounties(limit = 36, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(`https://poidh.xyz/bounties/data?limit=${limit}`);
  if (!res.ok) throw new Error(`poidh /bounties/data returned HTTP ${res.status}`);
  const data = await res.json();
  const raw = Array.isArray(data)
    ? data
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.bounties)
        ? data.bounties
        : [];
  return raw.map((b) => ({
    ...b,
    chain: b.chain || chainFromId(b.chainId),
    amountEth: b.amountFormatted || (b.amount ? formatWei(b.amount) : '0'),
  }));
}

export async function fetchBountyCombined(chain, frontendId, fetchImpl = globalThis.fetch) {
  const cfg = POIDH_CHAINS[chain];
  if (!cfg) throw new Error(`Unsupported chain: ${chain}`);

  const dataPromise = fetchImpl(`https://poidh.xyz/${chain}/bounty/${frontendId}/data`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  let onChainPromise = Promise.resolve(null);
  if (frontendId > cfg.v2Offset) {
    const ocId = frontendId - cfg.v2Offset;
    onChainPromise = chainEthCall(chain, cfg.v3Core, POIDH_SEL.bounties + padUint(ocId), fetchImpl)
      .then(decodeOnChainBounty)
      .catch(() => null);
  }

  const [offChain, onChain] = await Promise.all([dataPromise, onChainPromise]);
  if (!offChain && !onChain) {
    throw new Error(`Could not load ${chain} bounty #${frontendId} from poidh or RPC.`);
  }

  return {
    chain,
    chainName: cfg.name,
    chainId: cfg.chainId,
    v3Core: cfg.v3Core,
    frontendId,
    onChainId: frontendId > cfg.v2Offset ? frontendId - cfg.v2Offset : null,
    url: `https://poidh.xyz/${chain}/bounty/${frontendId}`,
    offChain,
    onChain,
    title: offChain?.title || onChain?.name || `Bounty #${frontendId}`,
    description: offChain?.description || onChain?.description || '',
    amountEth:
      offChain?.amountFormatted ||
      (offChain?.amount ? formatWei(offChain.amount) : null) ||
      onChain?.amountEth ||
      '0',
    claimsCount: Array.isArray(offChain?.claims) ? offChain.claims.length : null,
  };
}
