(() => {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const STAR_POINTS = [
    [3, 3], [9, 3], [15, 3],
    [3, 9], [9, 9], [15, 9],
    [3, 15], [9, 15], [15, 15],
  ];
  const GTP_COLS = 'ABCDEFGHJKLMNOPQRST'; // no I
  const RANK_COLORS = ['#5cd17e', '#6cb4ff', '#e8b04b', '#c5b49f', '#c5b49f'];
  const RANK_LABELS = {
    rank_3d: '3단',
    rank_1d: '1단',
    rank_2k: '2급',
    rank_5k: '5급',
  };

  const boardFrame = document.getElementById('boardFrame');
  const canvas = document.getElementById('learnCanvas');
  const ctx = canvas.getContext('2d');
  const matchSub = document.getElementById('matchSub');
  const undoBtn = document.getElementById('undoBtn');
  const newBtn = document.getElementById('newBtn');
  const turnStone = document.getElementById('turnStone');
  const turnStatus = document.getElementById('turnStatus');
  const capturesText = document.getElementById('capturesText');
  const compareTitle = document.getElementById('compareTitle');
  const compareHint = document.getElementById('compareHint');
  const candRankLabel = document.getElementById('candRankLabel');
  const chipGrid = document.getElementById('chipGrid');
  const commitActions = document.getElementById('commitActions');
  const cancelSelBtn = document.getElementById('cancelSelBtn');

  const setupOverlay = document.getElementById('setupOverlay');
  const rankGrid = document.getElementById('rankGrid');
  const handicapGrid = document.getElementById('handicapGrid');
  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');

  let state = null;
  let draftRank = 'rank_3d';
  let draftHandicap = 4;

  // Non-committed selection state (only shown after user taps a spot)
  let inCompareMode = false;
  let selectedMove = null; // { x, y }
  let tappedOriginal = null; // { x, y }
  let lastTopHit = null; // { rank, move } when user hits 1st or 2nd rank directly

  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  let activePointerId = null;
  let dragPos = null;

  function xyToGtp(x, y) {
    return `${GTP_COLS[x]}${SIZE - y}`;
  }

  function formatHandicap(h) {
    return Number(h) === 0 ? '호선' : `${h}점`;
  }

  function formatPct(wr) {
    if (typeof wr !== 'number') return '…';
    return `${(wr * 100).toFixed(0)}%`;
  }

  function triggerShake() {
    boardFrame.classList.remove('shake');
    void boardFrame.offsetWidth;
    boardFrame.classList.add('shake');
  }

  function isReadyForHuman() {
    return Boolean(
      state &&
      state.status === 'playing' &&
      state.turn === state.humanColor &&
      state.ready
    );
  }

  function buildWoodTexture(pixelSize) {
    woodCanvas.width = pixelSize;
    woodCanvas.height = pixelSize;
    const wctx = woodCanvas.getContext('2d');
    const grad = wctx.createLinearGradient(0, 0, pixelSize, pixelSize);
    grad.addColorStop(0, '#e3be80');
    grad.addColorStop(0.5, '#d8af6d');
    grad.addColorStop(1, '#c99c58');
    wctx.fillStyle = grad;
    wctx.fillRect(0, 0, pixelSize, pixelSize);
    for (let y = 0; y < pixelSize; y += 2) {
      const n1 = Math.sin(y * 0.032) * 0.5 + Math.cos(y * 0.011) * 0.5;
      const alpha = 0.025 + Math.abs(n1) * 0.04;
      wctx.fillStyle = n1 > 0
        ? `rgba(116,74,30,${alpha.toFixed(3)})`
        : `rgba(255,232,188,${(alpha * 0.55).toFixed(3)})`;
      wctx.fillRect(0, y, pixelSize, 2);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const isLandscape = window.innerWidth >= window.innerHeight;
    const pane = boardFrame.parentElement.getBoundingClientRect();
    const maxSize = isLandscape
      ? Math.min(pane.width - 8, window.innerHeight - 24)
      : Math.min(window.innerWidth - 24, window.innerHeight * 0.54);
    boardCssSize = Math.max(250, Math.floor(maxSize));
    boardFrame.style.width = `${boardCssSize}px`;
    boardFrame.style.height = `${boardCssSize}px`;
    canvas.width = Math.round(boardCssSize * dpr);
    canvas.height = Math.round(boardCssSize * dpr);
    padding = boardCssSize * 0.056;
    cellSize = (boardCssSize - padding * 2) / (SIZE - 1);
    stoneRadius = cellSize * 0.46;
    buildWoodTexture(canvas.width);
    render();
  }

  function gridToPixel(x, y) {
    return { px: padding + x * cellSize, py: padding + y * cellSize };
  }

  function pixelToGrid(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < -8 || y < -8 || x > rect.width + 8 || y > rect.height + 8) return null;
    const gx = Math.round((x - padding) / cellSize);
    const gy = Math.round((y - padding) / cellSize);
    if (gx < 0 || gx >= SIZE || gy < 0 || gy >= SIZE) return null;
    return { x: gx, y: gy };
  }

  function drawStone(px, py, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(px + stoneRadius * 0.1, py + stoneRadius * 0.15, stoneRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,12,5,0.38)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, stoneRadius, 0, Math.PI * 2);
    if (color === BLACK) {
      const g = ctx.createRadialGradient(px - stoneRadius * 0.3, py - stoneRadius * 0.3, stoneRadius * 0.1, px, py, stoneRadius);
      g.addColorStop(0, '#5a5f66');
      g.addColorStop(0.5, '#1d1f21');
      g.addColorStop(1, '#070809');
      ctx.fillStyle = g;
    } else {
      const g = ctx.createRadialGradient(px - stoneRadius * 0.3, py - stoneRadius * 0.3, stoneRadius * 0.06, px, py, stoneRadius);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.75, '#e8e3d8');
      g.addColorStop(1, '#c3bbaa');
      ctx.fillStyle = g;
    }
    ctx.fill();
    ctx.restore();
  }

  function render() {
    if (!boardCssSize) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.drawImage(woodCanvas, 0, 0, boardCssSize, boardCssSize);

    const lineStart = padding;
    const lineEnd = padding + (SIZE - 1) * cellSize;
    ctx.strokeStyle = 'rgba(34,21,10,0.82)';
    for (let i = 0; i < SIZE; i++) {
      const p = padding + i * cellSize;
      ctx.lineWidth = i === 0 || i === SIZE - 1 ? 1.4 : 0.9;
      ctx.beginPath();
      ctx.moveTo(lineStart, p);
      ctx.lineTo(lineEnd, p);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p, lineStart);
      ctx.lineTo(p, lineEnd);
      ctx.stroke();
    }

    // Coordinates (A-T, 1-19)
    ctx.fillStyle = 'rgba(54,34,16,0.72)';
    const cf = Math.max(9, Math.min(13, cellSize * 0.28));
    ctx.font = `600 ${cf}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const eo = Math.max(cf * 0.72, (padding - stoneRadius) * 0.56);
    for (let i = 0; i < SIZE; i++) {
      const pos = padding + i * cellSize;
      ctx.fillText(GTP_COLS[i], pos, eo);
      ctx.fillText(GTP_COLS[i], pos, boardCssSize - eo);
      ctx.fillText(String(SIZE - i), eo, pos);
      ctx.fillText(String(SIZE - i), boardCssSize - eo, pos);
    }

    ctx.fillStyle = 'rgba(28,17,8,0.88)';
    for (const [sx, sy] of STAR_POINTS) {
      const { px, py } = gridToPixel(sx, sy);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.4, cellSize * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }

    if (state && Array.isArray(state.board)) {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const v = state.board[y * SIZE + x];
          if (v === EMPTY) continue;
          const { px, py } = gridToPixel(x, y);
          drawStone(px, py, v, 1);
        }
      }

      if (state.lastMove) {
        const v = state.board[state.lastMove.y * SIZE + state.lastMove.x];
        if (v !== EMPTY) {
          const { px, py } = gridToPixel(state.lastMove.x, state.lastMove.y);
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.25, 0, Math.PI * 2);
          ctx.fillStyle = v === BLACK ? '#ff8a4c' : '#d9482b';
          ctx.fill();
        }
      }

      // Show 1~5 candidates ONLY after the user taps a move (compare mode)
      if (inCompareMode && state.precomputed && Array.isArray(state.precomputed.candidates)) {
        state.precomputed.candidates.slice(0, 5).forEach((c, i) => {
          if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return;
          if (state.board[c.y * SIZE + c.x] !== EMPTY) return;
          const isSelected = selectedMove && selectedMove.x === c.x && selectedMove.y === c.y;
          const { px, py } = gridToPixel(c.x, c.y);

          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * (isSelected ? 0.96 : 0.84), 0, Math.PI * 2);
          ctx.fillStyle = RANK_COLORS[i] || '#c5b49f';
          ctx.globalAlpha = isSelected ? 0.96 : 0.82;
          ctx.fill();
          ctx.lineWidth = isSelected ? 3 : 1.6;
          ctx.strokeStyle = isSelected ? '#ffffff' : '#1e1610';
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = '#19120c';
          ctx.font = `800 ${Math.max(9, stoneRadius * 0.85)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), px, py + 0.5);
          ctx.restore();
        });
      }

      // Draw translucent black ghost stone at currently selected move if not one of 1-5 markers
      if (inCompareMode && selectedMove && state.board[selectedMove.y * SIZE + selectedMove.x] === EMPTY) {
        const cands = state.precomputed?.candidates || [];
        const isCand = cands.some((c) => c.x === selectedMove.x && c.y === selectedMove.y);
        if (!isCand) {
          const { px, py } = gridToPixel(selectedMove.x, selectedMove.y);
          drawStone(px, py, BLACK, 0.55);
          ctx.save();
          ctx.strokeStyle = '#f6c66d';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.95, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Active drag crosshair while pressing
    if (dragPos && isReadyForHuman() && state.board[dragPos.y * SIZE + dragPos.x] === EMPTY) {
      const { px, py } = gridToPixel(dragPos.x, dragPos.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 72, 43, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lineStart, py);
      ctx.lineTo(lineEnd, py);
      ctx.moveTo(px, lineStart);
      ctx.lineTo(px, lineEnd);
      ctx.stroke();
      ctx.restore();
      drawStone(px, py, BLACK, 0.48);
    }

    ctx.restore();
  }

  function renderScoreChart() {
    if (!scoreChartSvg || !scoreBadge || !scoreChartEmpty) return;
    const raw = Array.isArray(state?.scoreHistory) ? state.scoreHistory : [];
    const pts = raw.filter((p) => typeof p.scoreLeadBlack === 'number' && Number.isFinite(p.scoreLeadBlack));

    if (pts.length === 0) {
      scoreChartSvg.innerHTML = '';
      scoreChartEmpty.classList.remove('hidden');
      scoreBadge.textContent = '대기 중';
      scoreBadge.className = 'score-badge';
      return;
    }

    scoreChartEmpty.classList.add('hidden');
    const latest = pts[pts.length - 1];
    const lv = latest.scoreLeadBlack;
    if (Math.abs(lv) < 0.05) {
      scoreBadge.textContent = '0.0집 호각';
      scoreBadge.className = 'score-badge';
    } else if (lv > 0) {
      scoreBadge.textContent = `흑 +${lv.toFixed(1)}집`;
      scoreBadge.className = 'score-badge black-lead';
    } else {
      scoreBadge.textContent = `백 +${Math.abs(lv).toFixed(1)}집`;
      scoreBadge.className = 'score-badge white-lead';
    }

    const W = 280;
    const H = 96;
    const padL = 28;
    const padR = 8;
    const padT = 10;
    const padB = 14;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const midY = padT + plotH / 2;

    const maxAbsRaw = Math.max(8, ...pts.map((p) => Math.abs(p.scoreLeadBlack)));
    const niceSteps = [10, 15, 20, 30, 40, 50, 75, 100, 150];
    const scaleMax = niceSteps.find((s) => s >= maxAbsRaw * 1.1) || Math.ceil(maxAbsRaw * 1.15);

    const xFor = (i) => (pts.length === 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW);
    const yFor = (val) => {
      const clamped = Math.max(-scaleMax, Math.min(scaleMax, val));
      return midY - (clamped / scaleMax) * (plotH / 2);
    };

    const coords = pts.map((p, i) => [xFor(i), yFor(p.scoreLeadBlack)]);
    const linePath = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${midY.toFixed(1)} L${coords[0][0].toFixed(1)},${midY.toFixed(1)} Z`;

    const lastPt = coords[coords.length - 1];
    const dotColor = lv >= 0 ? '#5cd17e' : '#6cb4ff';
    const firstMove = pts[0].moveNum;
    const lastMoveNum = latest.moveNum;

    scoreChartSvg.innerHTML = `
      <defs>
        <clipPath id="clipBlackLead">
          <rect x="0" y="0" width="${W}" height="${midY.toFixed(1)}" />
        </clipPath>
        <clipPath id="clipWhiteLead">
          <rect x="0" y="${midY.toFixed(1)}" width="${W}" height="${(H - midY).toFixed(1)}" />
        </clipPath>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="rgba(255,240,210,0.08)" stroke-width="1" />
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,240,210,0.08)" stroke-width="1" />
      <line x1="${padL}" y1="${midY.toFixed(1)}" x2="${W - padR}" y2="${midY.toFixed(1)}" stroke="rgba(246,236,217,0.28)" stroke-width="1" stroke-dasharray="3,3" />
      <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" fill="#b7a28a" font-size="8.5">+${scaleMax}</text>
      <text x="${padL - 4}" y="${(midY + 3).toFixed(1)}" text-anchor="end" fill="#f6ecd9" font-size="8.5">0</text>
      <text x="${padL - 4}" y="${H - padB + 2}" text-anchor="end" fill="#b7a28a" font-size="8.5">-${scaleMax}</text>
      <text x="${padL}" y="${H - 2}" text-anchor="start" fill="#8f7c66" font-size="8">${firstMove}수</text>
      <text x="${W - padR}" y="${H - 2}" text-anchor="end" fill="#8f7c66" font-size="8">${lastMoveNum}수</text>
      ${pts.length > 1 ? `
        <path d="${areaPath}" fill="rgba(92,209,126,0.24)" clip-path="url(#clipBlackLead)" />
        <path d="${areaPath}" fill="rgba(108,180,255,0.24)" clip-path="url(#clipWhiteLead)" />
        <path d="${linePath}" fill="none" stroke="#5cd17e" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#clipBlackLead)" />
        <path d="${linePath}" fill="none" stroke="#6cb4ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#clipWhiteLead)" />
      ` : ''}
      <circle cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="3.4" fill="${dotColor}" stroke="#1f1812" stroke-width="1.4" />
    `;
  }

  function renderPanel() {
    if (!state) return;
    const rankLabel = RANK_LABELS[state.aiRank] || '3단';
    matchSub.textContent = state.status === 'playing'
      ? `vs ${rankLabel} AI · ${formatHandicap(state.handicap)} · ${state.movesCount}수`
      : '새 학습을 시작하세요';
    candRankLabel.textContent = 'AI 정석';
    undoBtn.disabled = !state.canUndo;
    renderScoreChart();

    const caps = state.captures || { byBlack: 0, byWhite: 0 };
    capturesText.textContent = `흑 ${caps.byBlack} · 백 ${caps.byWhite}`;

    if (state.status !== 'playing') {
      turnStone.className = 'mini-stone black';
      turnStatus.textContent = '대기 중';
    } else if (!state.ready || state.turn !== state.humanColor) {
      turnStone.className = 'mini-stone white';
      turnStatus.textContent = 'AI 응수 · 1~5안 계산 중…';
    } else if (inCompareMode) {
      turnStone.className = 'mini-stone black';
      turnStatus.textContent = '돌을 눌러 바로 착수';
    } else {
      turnStone.className = 'mini-stone black';
      turnStatus.textContent = '내 차례 (준비 완료)';
    }

    if (!inCompareMode) {
      if (!isReadyForHuman() && lastTopHit) {
        compareTitle.textContent = `${lastTopHit.rank}순위 적중! (${lastTopHit.move})`;
        compareHint.classList.remove('hidden');
        compareHint.textContent = '바로 다음 수로 진행합니다. AI 응수 계산 중…';
      } else {
        compareTitle.textContent = isReadyForHuman() ? '원하는 자리를 눌러보세요' : '계산 대기 중…';
        compareHint.classList.remove('hidden');
        compareHint.textContent = isReadyForHuman()
          ? '1·2순위를 맞추면 바로 다음 수로 넘어가고, 그 외는 1~5안과 비교해 줍니다.'
          : 'AI 대응수와 다음 1~5안 계산이 끝나면 그때 백돌이 놓입니다.';
      }
      chipGrid.classList.add('hidden');
      commitActions.classList.add('hidden');
      return;
    }

    // Compare mode: (1. +4.2집 / 99%) ... (내 수 -0.3집 / -4.5집 손해)
    compareTitle.textContent = '1~5안 vs 내 수 (누르면 바로 착수)';
    compareHint.classList.add('hidden');
    chipGrid.classList.remove('hidden');
    commitActions.classList.remove('hidden');
    chipGrid.innerHTML = '';

    const cands = state.precomputed?.candidates || [];
    const pe = state.pendingEval;

    const scores = cands.map((c) => c.scoreLeadBlack).filter((v) => typeof v === 'number');
    const bestScore = scores.length > 0 ? Math.max(...scores) : null;

    function fmtScore(sl) {
      if (typeof sl !== 'number') return '…';
      return `${sl >= 0 ? '+' : ''}${sl.toFixed(1)}집`;
    }

    function fmtLoss(sl) {
      if (typeof sl !== 'number' || typeof bestScore !== 'number') return '';
      const diff = sl - bestScore;
      if (diff >= -0.05) return '';
      return `${diff.toFixed(1)}집`;
    }

    // 1~5안 chips
    cands.slice(0, 5).forEach((c, i) => {
      const btn = document.createElement('button');
      const isSelected = selectedMove && selectedMove.x === c.x && selectedMove.y === c.y;
      const isUserPick = tappedOriginal && tappedOriginal.x === c.x && tappedOriginal.y === c.y;
      const hasScore = typeof c.scoreLeadBlack === 'number';
      const loss = fmtLoss(c.scoreLeadBlack);
      const topLine = hasScore
        ? `${i + 1}. ${fmtScore(c.scoreLeadBlack)}`
        : `${i + 1}. ${formatPct(c.winrateBlack)}`;
      const subParts = [c.move];
      if (hasScore && typeof c.winrateBlack === 'number') subParts.push(formatPct(c.winrateBlack));
      if (loss) subParts.push(loss);
      if (isUserPick) subParts.push('내 수');

      btn.type = 'button';
      btn.className = `choice-chip${isUserPick ? ' user-pick' : ''}${isSelected ? ' selected' : ''}`;
      btn.innerHTML = `<strong>${topLine}</strong><small>${subParts.join(' · ')}</small>`;
      btn.addEventListener('click', () => {
        commitMove(c.x, c.y);
      });
      chipGrid.appendChild(btn);
    });

    // Separate user's tapped chip if NOT one of the 1~5 candidates
    if (tappedOriginal) {
      const matched = cands.some((c) => c.x === tappedOriginal.x && c.y === tappedOriginal.y);
      if (!matched) {
        const isSelected = selectedMove && selectedMove.x === tappedOriginal.x && selectedMove.y === tappedOriginal.y;
        const done = pe && pe.x === tappedOriginal.x && pe.y === tappedOriginal.y && pe.status === 'done';
        const hasScore = done && typeof pe.scoreLeadBlack === 'number';
        const topLine = done
          ? (hasScore ? fmtScore(pe.scoreLeadBlack) : formatPct(pe.winrateBlack))
          : '…';
        const subParts = [xyToGtp(tappedOriginal.x, tappedOriginal.y)];
        if (done && hasScore && typeof pe.winrateBlack === 'number') subParts.push(formatPct(pe.winrateBlack));
        if (done && hasScore) {
          const loss = fmtLoss(pe.scoreLeadBlack);
          if (loss) subParts.push(loss);
        }
        subParts.push('내 수');

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `choice-chip user-pick${isSelected ? ' selected' : ''}`;
        btn.innerHTML = `<strong>${topLine}</strong><small>${subParts.join(' · ')}</small>`;
        btn.addEventListener('click', () => {
          commitMove(tappedOriginal.x, tappedOriginal.y);
        });
        chipGrid.appendChild(btn);
      }
    }
  }

  async function fetchState() {
    try {
      const res = await fetch('/api/learn/state', { cache: 'no-store' });
      if (!res.ok) return;
      const next = await res.json();
      const prevMoves = state ? state.movesCount : -1;
      state = next;

      // Reset compare mode if board changed (e.g. AI replied or new game)
      if (prevMoves !== -1 && next.movesCount !== prevMoves) {
        inCompareMode = false;
        selectedMove = null;
        tappedOriginal = null;
      }

      if (state.status === 'idle' && setupOverlay.classList.contains('hidden')) {
        showSetup(false);
      }

      renderPanel();
      render();
    } catch {}
  }

  async function requestMoveEval(x, y) {
    if (!isReadyForHuman()) {
      triggerShake();
      return;
    }
    if (state.board[y * SIZE + x] !== EMPTY) {
      triggerShake();
      return;
    }

    lastTopHit = null;
    const cands = state.precomputed?.candidates || [];
    const hitIndex = cands.slice(0, 2).findIndex((c) => c.x === x && c.y === y);
    if (hitIndex !== -1) {
      lastTopHit = { rank: hitIndex + 1, move: xyToGtp(x, y) };
      commitMove(x, y);
      return;
    }

    tappedOriginal = { x, y };
    selectedMove = { x, y };
    inCompareMode = true;
    renderPanel();
    render();

    const res = await fetch('/api/learn/eval', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x, y }),
    });
    if (res.ok) {
      state = await res.json();
      renderPanel();
      render();
    }
  }

  async function commitMove(x, y) {
    if (!isReadyForHuman()) {
      triggerShake();
      return;
    }
    if (!Number.isInteger(x) || !Number.isInteger(y) || state.board[y * SIZE + x] !== EMPTY) {
      triggerShake();
      return;
    }
    const res = await fetch('/api/learn/commit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x, y }),
    });
    if (!res.ok) {
      triggerShake();
      return;
    }
    state = await res.json();
    inCompareMode = false;
    selectedMove = null;
    tappedOriginal = null;
    renderPanel();
    render();
  }

  async function startNewGame() {
    const res = await fetch('/api/learn/new', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handicap: draftHandicap, aiRank: draftRank }),
    });
    if (res.ok) {
      state = await res.json();
      inCompareMode = false;
      selectedMove = null;
      tappedOriginal = null;
      lastTopHit = null;
      setupOverlay.classList.add('hidden');
      renderPanel();
      render();
    }
  }

  async function undoMove() {
    const res = await fetch('/api/learn/undo', { method: 'POST' });
    if (res.ok) {
      state = await res.json();
      inCompareMode = false;
      selectedMove = null;
      tappedOriginal = null;
      lastTopHit = null;
      renderPanel();
      render();
    }
  }

  function showSetup(canResume) {
    if (state) {
      draftRank = state.aiRank || 'rank_3d';
      draftHandicap = Number.isInteger(state.handicap) ? state.handicap : 4;
    }
    for (const b of rankGrid.querySelectorAll('.rank-btn')) {
      b.classList.toggle('active', b.dataset.rank === draftRank);
    }
    for (const b of handicapGrid.querySelectorAll('.handicap-btn')) {
      b.classList.toggle('active', Number(b.dataset.handicap) === draftHandicap);
    }
    resumeBtn.classList.toggle('hidden', !canResume);
    setupOverlay.classList.remove('hidden');
  }

  // Prevent iOS Safari scroll/bounce on the board canvas
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
  }, { passive: false });

  // Pointer events: first tap opens compare mode; tapping any stone in compare mode commits immediately
  canvas.addEventListener('pointerdown', (e) => {
    if (!setupOverlay.classList.contains('hidden')) return;
    e.preventDefault();
    if (!isReadyForHuman()) {
      triggerShake();
      return;
    }
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    dragPos = pixelToGrid(e.clientX, e.clientY);
    render();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointerId !== e.pointerId) return;
    dragPos = pixelToGrid(e.clientX, e.clientY);
    render();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (activePointerId !== e.pointerId) return;
    const pos = pixelToGrid(e.clientX, e.clientY);
    activePointerId = null;
    dragPos = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    if (pos) {
      if (inCompareMode) {
        commitMove(pos.x, pos.y);
      } else {
        requestMoveEval(pos.x, pos.y);
      }
    }
    render();
  });

  canvas.addEventListener('pointercancel', (e) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    dragPos = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    render();
  });

  rankGrid.addEventListener('click', (e) => {
    const b = e.target.closest('.rank-btn');
    if (!b) return;
    draftRank = b.dataset.rank;
    for (const el of rankGrid.querySelectorAll('.rank-btn')) el.classList.toggle('active', el === b);
  });

  handicapGrid.addEventListener('click', (e) => {
    const b = e.target.closest('.handicap-btn');
    if (!b) return;
    draftHandicap = Number(b.dataset.handicap) || 0;
    for (const el of handicapGrid.querySelectorAll('.handicap-btn')) el.classList.toggle('active', el === b);
  });

  startBtn.addEventListener('click', startNewGame);
  resumeBtn.addEventListener('click', () => setupOverlay.classList.add('hidden'));
  newBtn.addEventListener('click', () => showSetup(state && state.status === 'playing'));
  undoBtn.addEventListener('click', undoMove);

  cancelSelBtn.addEventListener('click', () => {
    inCompareMode = false;
    selectedMove = null;
    tappedOriginal = null;
    renderPanel();
    render();
  });

  window.addEventListener('resize', resize);
  resize();
  fetchState().then(() => {
    if (!state || state.status === 'idle') showSetup(false);
  });
  setInterval(fetchState, 900);
})();
