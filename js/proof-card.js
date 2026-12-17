/**
 * Canvas 1200x675 PNG Proof Card renderer for ChatEVM x poidh (Bounty #1601).
 */

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(ctx, text, maxW, maxLines = 3) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export function renderProofCard(canvas, data) {
  const W = 1200;
  const H = 675;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Deep terminal background
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#05080f');
  g.addColorStop(0.6, '#0b1020');
  g.addColorStop(1, '#081815');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(16, 185, 129, 0.03)';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);

  rr(ctx, 26, 26, W - 52, H - 52, 22);
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const pad = 60;
  // Header badge
  rr(ctx, pad, 54, 290, 38, 19);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CHATEVM × POIDH ORACLE', pad + 20, 79);

  // Right status badge
  const statusText = data.verified ? 'REPLAY() VERIFIED ON L1' : 'ETHEREUM L1 ETH_CALL';
  ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
  const sw = ctx.measureText(statusText).width + 36;
  rr(ctx, W - pad - sw, 54, sw, 38, 19);
  ctx.fillStyle = data.verified ? 'rgba(52, 211, 153, 0.18)' : 'rgba(129, 140, 248, 0.18)';
  ctx.fill();
  ctx.fillStyle = data.verified ? '#6ee7b7' : '#a5b4fc';
  ctx.fillText(statusText, W - pad - sw + 18, 79);

  // Target Bounty
  ctx.font = '600 16px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(
    `TARGET BOUNTY · ${data.chainName.toUpperCase()} #${data.frontendId} (${data.amountEth} ETH)`,
    pad,
    132,
  );

  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  const titleLines = wrapLines(ctx, data.bountyTitle, W - pad * 2, 2);
  titleLines.forEach((ln, idx) => ctx.fillText(ln, pad, 174 + idx * 42));

  // Prompt & Reply box
  const boxY = 252;
  rr(ctx, pad, boxY, W - pad * 2, 278, 18);
  ctx.fillStyle = 'rgba(6, 10, 19, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();

  ctx.font = '700 15px ui-monospace, monospace';
  ctx.fillStyle = '#818cf8';
  ctx.fillText('PROMPT (<= 12 BPE TOKENS ON-CHAIN)', pad + 28, boxY + 38);

  ctx.font = '700 24px ui-monospace, monospace';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`> ${data.read || data.prompt}`, pad + 28, boxY + 76);

  ctx.font = '700 15px ui-monospace, monospace';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CHATEVM ETHEREUM L1 OUTPUT (0x3165…c6d0)', pad + 28, boxY + 128);

  ctx.font = '700 30px ui-monospace, monospace';
  ctx.fillStyle = '#6ee7b7';
  const replyLines = wrapLines(ctx, `"${data.reply || '(empty)'}"`, W - pad * 2 - 56, 2);
  replyLines.forEach((ln, idx) => ctx.fillText(ln, pad + 28, boxY + 170 + idx * 38));

  ctx.font = '500 15px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`seed: ${data.seed}`, pad + 28, boxY + 252);
  if (data.blockNumber) {
    const blkText = `L1 block #${data.blockNumber}`;
    const bw = ctx.measureText(blkText).width;
    ctx.fillText(blkText, W - pad - 28 - bw, boxY + 252);
  }

  // Footer
  ctx.font = '600 16px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('chatevm.abxfs.app  ×  poidh.xyz/base/bounty/1601  ·  100% Onchain & Permissionless', pad, H - 52);
}
