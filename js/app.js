/**
 * Main UI controller for ChatEVM x poidh (Bounty #1601).
 * 100% client-side, permissionless, maintenance-free Web3 app.
 */

import {
  CHATEVM_CONFIG,
  PROMPT_CAP,
  READ_BYTES,
  distillBountyPrompt,
  encodeRepromptCalldata,
  inspectChatEvmToken,
  runChatInference,
  runReplayInference,
  tok,
} from './chatevm.js';
import {
  POIDH_CHAINS,
  encodeCreateClaim,
  encodeCreateSoloBounty,
  fetchBountyCombined,
  fetchLiveOpenBounties,
  parseBountyRef,
} from './poidh.js';
import { renderProofCard } from './proof-card.js';

const $ = (id) => document.getElementById(id);

const state = {
  openBounties: [],
  activeBounty: null,
  lastInference: null,
  lastToken: null,
};

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderTokenMeter() {
  const raw = $('prompt-input').value;
  const win = tok.window(raw);
  const meter = $('token-meter');
  const pills = $('token-pills');
  const runBtn = $('run-chat-btn');

  meter.textContent = `${win.tokens}/${PROMPT_CAP} BPE tokens · ${win.bytes}/${READ_BYTES} bytes · ${win.ok ? 'Valid (No Revert)' : `Overflow: ${win.why}`}`;
  meter.className = `token-meter ${win.ok ? 'ok' : 'bad'}`;
  runBtn.disabled = !win.ok || win.tokens === 0;

  pills.innerHTML = win.pieces
    .map(
      (p, idx) =>
        `<span class="tok-pill ${idx >= PROMPT_CAP ? 'over' : ''}" title="Token ID #${p.id}">${escapeHtml(
          p.text.replaceAll(' ', '·'),
        )}</span>`,
    )
    .join('');
}

function renderBountyPanel(b) {
  state.activeBounty = b;
  const oc = b.onChain;
  $('bounty-details').innerHTML = `
    <div class="bounty-header-row">
      <div>
        <div class="eyebrow">${escapeHtml(b.chainName)} · Frontend #${b.frontendId}${b.onChainId ? ` · Onchain #${b.onChainId}` : ''}</div>
        <h3><a href="${escapeHtml(b.url)}" target="_blank" rel="noopener">${escapeHtml(b.title)} ↗</a></h3>
      </div>
      <div class="eth-badge">${escapeHtml(b.amountEth)} ETH</div>
    </div>
    <p class="bounty-desc">${escapeHtml((b.description || '').slice(0, 320))}${(b.description || '').length > 320 ? '…' : ''}</p>
    <div class="state-grid">
      <div class="state-cell">
        <span>poidh v3 Contract</span>
        <code>${escapeHtml(b.v3Core)}</code>
      </div>
      <div class="state-cell">
        <span>Onchain RPC Read</span>
        <strong>${oc ? (oc.isOpenOnChain ? `OPEN (${oc.amountEth} ETH)` : `CLAIMED / CLOSED`) : 'Offchain /v2 fallback'}</strong>
      </div>
      <div class="state-cell">
        <span>Issuer</span>
        <code>${escapeHtml(oc ? oc.issuer : b.offChain?.issuer || '—')}</code>
      </div>
      <div class="state-cell">
        <span>Claims</span>
        <strong>${b.claimsCount ?? '—'}</strong>
      </div>
    </div>
  `;
}

function buildVerifyPermalink(chain, bountyId, prompt, seed) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('tab', 'verify');
  url.searchParams.set('chain', chain);
  url.searchParams.set('bounty', String(bountyId));
  url.searchParams.set('prompt', prompt);
  url.searchParams.set('seed', seed);
  return url.toString();
}

function renderInferenceResult(result, verified = false) {
  state.lastInference = result;
  const b = state.activeBounty;
  const chain = b?.chain || 'base';
  const bountyId = b?.frontendId || 1601;
  const permalink = buildVerifyPermalink(chain, bountyId, result.read, result.seed);

  const claimName = `ChatEVM Prophecy (${result.seed.slice(0, 10)})`;
  const claimDesc = `Onchain ChatEVM Oracle on Ethereum L1 (${CHATEVM_CONFIG.model})\nPrompt: ${result.read}\nReply: ${result.reply}\nSeed: ${result.seed}\nVerify: ${permalink}`;
  const claimCalldata =
    b?.onChainId != null
      ? encodeCreateClaim(b.onChainId, claimName, claimDesc, 'https://chatevm.abxfs.app')
      : null;
  const soloCalldata = encodeCreateSoloBounty(
    `ChatEVM x poidh: ${result.reply.slice(0, 48)}`,
    `Verify onchain ChatEVM prophecy "${result.read}" -> "${result.reply}" (seed ${result.seed})`,
  );

  $('inference-output').classList.remove('hidden');
  $('proof-canvas-panel').classList.remove('hidden');
  $('inference-output').innerHTML = `
    <div class="oracle-card">
      <div class="oracle-head">
        <span>ETHEREUM L1 MODEL OUTPUT</span>
        <span>${result.blockNumber ? `Block #${result.blockNumber}` : 'Latest Block'} · ${verified ? 'Replay Verified ✓' : 'Live eth_call'}</span>
      </div>
      <div class="oracle-prompt">&gt; ${escapeHtml(result.read)}</div>
      <div class="oracle-reply">"${escapeHtml(result.reply || '(empty output)')}"</div>
      <div class="oracle-meta">
        <div><strong>Seed:</strong> <code>${escapeHtml(result.seed)}</code></div>
        <div><strong>Permalink:</strong> <a href="${escapeHtml(permalink)}">${escapeHtml(permalink.slice(0, 78))}…</a></div>
      </div>
      <div class="cta-row">
        <button id="verify-replay-btn" class="btn-secondary" type="button">Verify via replay() on L1</button>
        <button id="copy-permalink-btn" class="btn-secondary" type="button">Copy Verifiable Link</button>
        <button id="download-proof-png" class="btn-primary" type="button">Download Proof PNG</button>
      </div>
      <div id="replay-badge" class="status-line"></div>
    </div>

    <div class="calldata-box">
      <h4>Permissionless poidh v3 ABI Calldata (No Custody · Inspect or Broadcast)</h4>
      ${
        claimCalldata
          ? `<label>Submit as Claim on ${escapeHtml(b.chainName)} (<code>createClaim</code> on <code>${escapeHtml(b.v3Core)}</code>):</label>
             <textarea readonly rows="3">${escapeHtml(claimCalldata)}</textarea>`
          : ''
      }
      <label>Launch New Solo Bounty Inspired by Output (<code>createSoloBounty</code> on Base <code>${escapeHtml(POIDH_CHAINS.base.v3Core)}</code>):</label>
      <textarea readonly rows="3">${escapeHtml(soloCalldata)}</textarea>
      <div class="cta-row">
        <button id="broadcast-bounty-btn" class="btn-ghost" type="button">Optional: Send createSoloBounty (0.001 ETH) via Browser Wallet</button>
        <span id="wallet-tx-status" class="muted"></span>
      </div>
    </div>
  `;

  renderProofCard($('proof-canvas'), {
    bountyTitle: b?.title || `Bounty #${bountyId}`,
    chainName: b?.chainName || 'Base',
    frontendId: bountyId,
    amountEth: b?.amountEth || '0',
    prompt: $('prompt-input').value,
    read: result.read,
    reply: result.reply,
    seed: result.seed,
    blockNumber: result.blockNumber,
    verified,
  });

  $('verify-replay-btn').addEventListener('click', async () => {
    const badge = $('replay-badge');
    badge.textContent = 'Re-executing replay(bytes, bytes32) on Ethereum Mainnet…';
    try {
      const rep = await runReplayInference(result.read, result.seed);
      const match = rep.reply === result.reply && rep.seed.toLowerCase() === result.seed.toLowerCase();
      badge.textContent = match
        ? `MATCH CONFIRMED at L1 block #${rep.blockNumber}: deterministic replay("${rep.read}", ${rep.seed.slice(0, 12)}…) === "${rep.reply}"`
        : 'Output mismatch detected.';
      if (match) renderProofCard($('proof-canvas'), {
        bountyTitle: b?.title || `Bounty #${bountyId}`,
        chainName: b?.chainName || 'Base',
        frontendId: bountyId,
        amountEth: b?.amountEth || '0',
        prompt: $('prompt-input').value,
        read: result.read,
        reply: result.reply,
        seed: result.seed,
        blockNumber: rep.blockNumber,
        verified: true,
      });
    } catch (err) {
      badge.textContent = `Replay error: ${err.message}`;
    }
  });

  $('copy-permalink-btn').addEventListener('click', async () => {
    await navigator.clipboard?.writeText(permalink);
    $('replay-badge').textContent = 'Verifiable replay URL copied!';
  });

  $('download-proof-png').addEventListener('click', () => {
    const a = document.createElement('a');
    a.download = `chatevm-poidh-${chain}-${bountyId}.png`;
    a.href = $('proof-canvas').toDataURL('image/png');
    a.click();
  });

  $('broadcast-bounty-btn').addEventListener('click', async () => {
    const status = $('wallet-tx-status');
    if (!window.ethereum) {
      status.textContent = 'No browser wallet detected; copy the calldata above into any wallet/Cast.';
      return;
    }
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
      if (chainHex !== '0x2105') {
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0x2105' }],
        });
      }
      const txHash = await window.ethereum.request({
        method: 'eth_sendTransaction',
        params: [{
          from: accounts[0],
          to: POIDH_CHAINS.base.v3Core,
          value: '0x38d7ea4c68000', // 0.001 ETH
          data: soloCalldata,
        }],
      });
      status.textContent = `Broadcasted on Base: ${txHash}`;
    } catch (err) {
      status.textContent = err.message || 'Transaction canceled.';
    }
  });
}

async function loadBountyByRef(refStr) {
  const status = $('bounty-status');
  const parsed = parseBountyRef(refStr);
  if (!parsed) {
    status.textContent = 'Invalid reference. Paste a poidh.xyz bounty URL or chain:id (e.g. base:1601).';
    return;
  }
  status.textContent = `Reading ${parsed.chain} bounty #${parsed.frontendId} from poidh v3 contract + /data…`;
  try {
    const combined = await fetchBountyCombined(parsed.chain, parsed.frontendId);
    renderBountyPanel(combined);
    const distilled = distillBountyPrompt(combined.title, $('distill-mode').value);
    $('prompt-input').value = distilled;
    renderTokenMeter();
    status.textContent = `Synced ${combined.chainName} #${combined.frontendId}. Prompt auto-distilled to <=12 BPE tokens.`;
  } catch (err) {
    status.textContent = err.message;
  }
}

async function loadOpenFeed() {
  const listEl = $('open-bounties-select');
  try {
    const items = await fetchLiveOpenBounties(30);
    state.openBounties = items;
    if (!items.length) return;
    listEl.innerHTML =
      `<option value="">— Pick a live open poidh bounty (${items.length} loaded) —</option>` +
      items
        .map(
          (b) =>
            `<option value="${escapeHtml(b.chain || 'base')}:${escapeHtml(b.id || b.bountyId)}">[${escapeHtml(
              b.chain || 'base',
            )} #${escapeHtml(b.id || b.bountyId)}] ${escapeHtml(b.title)} (${escapeHtml(b.amountEth || b.amountFormatted || '0')} ETH)</option>`,
        )
        .join('');
  } catch {
    listEl.innerHTML = `<option value="base:1601">base:1601 — ChatEVM x poidh</option>`;
  }
}

async function inspectNft(id) {
  const status = $('nft-status');
  const out = $('nft-output');
  status.textContent = `Querying ChatEVM ERC-721 #${id} on Ethereum Mainnet…`;
  try {
    const t = await inspectChatEvmToken(id);
    status.textContent = `Loaded ChatEVM #${t.tokenId} from Ethereum Mainnet.`;
    const bountyTitle = state.activeBounty?.title || 'build the coolest thing using chatevm x poidh';
    const suggestedReprompt = distillBountyPrompt(bountyTitle, 'remix');
    const repromptCalldata = encodeRepromptCalldata(t.tokenId, suggestedReprompt);

    out.classList.remove('hidden');
    out.innerHTML = `
      <div class="nft-grid">
        <div class="nft-art">
          ${t.metadata.image ? `<img src="${escapeHtml(t.metadata.image)}" alt="ChatEVM #${t.tokenId}" />` : '<div class="muted">No SVG image</div>'}
        </div>
        <div class="nft-info">
          <h3>${escapeHtml(t.metadata.name || `ChatEVM #${t.tokenId}`)}</h3>
          <div class="muted">Owner: <code>${escapeHtml(t.owner)}</code></div>
          <div class="chip-row">
            <span class="chip">${t.eligibleForReprompt ? 'Eligible for Reprompt ✓' : 'Not Bot-Prompt Eligible'}</span>
            <span class="chip">${t.alreadyReprompted ? 'Already Reprompted' : 'Un-reprompted'}</span>
          </div>
          ${
            t.exchange
              ? `<div class="oracle-card compact">
                   <div><strong>Onchain Prompt:</strong> <code>${escapeHtml(t.exchange.read)}</code></div>
                   <div><strong>Onchain Reply:</strong> "${escapeHtml(t.exchange.reply)}"</div>
                   <div><strong>Seed:</strong> <code>${escapeHtml(t.exchange.seed)}</code></div>
                 </div>`
              : ''
          }
          <div class="calldata-box">
            <label>Paired poidh Bounty Reprompt (<code>${escapeHtml(suggestedReprompt)}</code>) → <code>NonceReprompter.reprompt()</code>:</label>
            <textarea readonly rows="2">${escapeHtml(repromptCalldata)}</textarea>
            <button id="send-to-forge" class="btn-secondary" type="button">Load Prompt Into Forge →</button>
          </div>
        </div>
      </div>
    `;

    $('send-to-forge').addEventListener('click', () => {
      $('prompt-input').value = t.exchange?.read || suggestedReprompt;
      renderTokenMeter();
      switchTab('forge');
    });
  } catch (err) {
    status.textContent = err.message;
  }
}

async function runVerifyTab() {
  const chain = $('verify-chain').value;
  const bountyId = Number($('verify-bounty').value);
  const prompt = $('verify-prompt').value;
  const seed = $('verify-seed').value.trim();
  const out = $('verify-output');
  out.textContent = 'Running parallel Ethereum L1 replay() + poidh v3 contract verification…';
  try {
    const [rep, bounty] = await Promise.all([
      runReplayInference(prompt, seed),
      fetchBountyCombined(chain, bountyId).catch(() => null),
    ]);
    out.innerHTML = `
      <div class="oracle-card">
        <div class="oracle-head">
          <span>TRUSTLESS DUAL-CHAIN VERIFICATION</span>
          <span>Ethereum L1 Block #${rep.blockNumber ?? '?'}</span>
        </div>
        <div class="oracle-prompt">&gt; ${escapeHtml(rep.read)}</div>
        <div class="oracle-reply">"${escapeHtml(rep.reply)}"</div>
        <div class="oracle-meta">
          <div><strong>Verified Seed:</strong> <code>${escapeHtml(rep.seed)}</code></div>
          ${
            bounty
              ? `<div><strong>poidh Target:</strong> <a href="${escapeHtml(bounty.url)}" target="_blank" rel="noopener">${escapeHtml(
                  bounty.title,
                )} (${escapeHtml(bounty.amountEth)} ETH on ${escapeHtml(bounty.chainName)}) ↗</a></div>`
              : ''
          }
        </div>
      </div>
    `;
  } catch (err) {
    out.textContent = `Verification failed: ${err.message}`;
  }
}

function switchTab(name) {
  document.querySelectorAll('[data-panel-tab]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-panel-tab') === name);
  });
  ['forge', 'nft', 'verify'].forEach((t) => {
    $(`tab-${t}`).classList.toggle('hidden', t !== name);
  });
}

function init() {
  document.querySelectorAll('[data-panel-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-panel-tab')));
  });

  $('prompt-input').addEventListener('input', renderTokenMeter);

  $('bounty-load-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadBountyByRef($('bounty-ref-input').value);
  });

  $('open-bounties-select').addEventListener('change', (e) => {
    if (!e.target.value) return;
    $('bounty-ref-input').value = e.target.value;
    loadBountyByRef(e.target.value);
  });

  $('distill-btn').addEventListener('click', () => {
    const title = state.activeBounty?.title || 'poidh bounty onchain proof';
    $('prompt-input').value = distillBountyPrompt(title, $('distill-mode').value);
    renderTokenMeter();
  });

  $('run-chat-btn').addEventListener('click', async () => {
    const status = $('chat-status');
    status.textContent = 'Executing chat(bytes) on Ethereum Mainnet (~10M gas eth_call)…';
    try {
      const res = await runChatInference($('prompt-input').value);
      status.textContent = `Executed cleanly on Ethereum Mainnet (seed ${res.seed.slice(0, 12)}…).`;
      renderInferenceResult(res, false);
    } catch (err) {
      status.textContent = `Inference error: ${err.message}`;
    }
  });

  $('nft-form').addEventListener('submit', (e) => {
    e.preventDefault();
    inspectNft(Number($('nft-id-input').value));
  });

  document.querySelectorAll('[data-nft-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-nft-id');
      $('nft-id-input').value = id;
      inspectNft(Number(id));
    });
  });

  $('verify-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runVerifyTab();
  });

  // Load query params for direct replay verification links, or default to Bounty #1601
  const params = new URLSearchParams(window.location.search);
  if (params.get('tab') === 'verify' && params.get('prompt') && params.get('seed')) {
    switchTab('verify');
    $('verify-chain').value = params.get('chain') || 'base';
    $('verify-bounty').value = params.get('bounty') || '1601';
    $('verify-prompt').value = params.get('prompt');
    $('verify-seed').value = params.get('seed');
    runVerifyTab();
  }

  renderTokenMeter();
  loadOpenFeed();
  loadBountyByRef('base:1601');
}

init();
