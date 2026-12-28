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
  const turnStatus = document.getElementById('turnStatus');
  const capturesText = document.getElementById('capturesText');
  const myMoveCoord = document.getElementById('myMoveCoord');
  const myMoveWr = document.getElementById('myMoveWr');
  const candRankLabel = document.getElementById('candRankLabel');
  const candList = document.getElementById('candList');
  const replaceLowestBtn = document.getElementById('replaceLowestBtn');

  const setupOverlay = document.getElementById('setupOverlay');
  const rankGrid = document.getElementById('rankGrid');
  const handicapGrid = document.getElementById('handicapGrid');
  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');

  let state = null;
  let draftRank = 'rank_3d';
  let draftHandicap = 4;
  let lowestCandidate = null;

  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  let activePointerId = null;
  let previewPos = null;
  let pollTimer = null;

  function xyToGtp(x, y) {
    return `${GTP_COLS[x]}${SIZE - y}`;
  }

  function formatHandicap(h) {
    return Number(h) === 0 ? '호선' : `${h}점`;
  }

  function formatPct(wr) {
    if (typeof wr !== 'number') return '—%';
    return `${(wr * 100).toFixed(1)}%`;
  }

  function triggerShake() {
    boardFrame.classList.remove('shake');
    void boardFrame.offsetWidth;
    boardFrame.classList.add('shake');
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
      : Math.min(window.innerWidth - 24, window.innerHeight * 0.55);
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

      // Draw candidate markers (1~5안) from last review on empty intersections
      if (state.review && Array.isArray(state.review.candidates)) {
        state.review.candidates.slice(0, 5).forEach((c, i) => {
          if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return;
          if (state.board[c.y * SIZE + c.x] !== EMPTY) return;
          const { px, py } = gridToPixel(c.x, c.y);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.78, 0, Math.PI * 2);
          ctx.fillStyle = RANK_COLORS[i] || '#c5b49f';
          ctx.globalAlpha = 0.85;
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#1e1610';
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#19120c';
          ctx.font = `800 ${Math.max(9, stoneRadius * 0.82)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), px, py + 0.5);
          ctx.restore();
        });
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
    }

    if (previewPos && state && state.status === 'playing' && state.turn === state.humanColor) {
      if (state.board[previewPos.y * SIZE + previewPos.x] === EMPTY) {
        const { px, py } = gridToPixel(previewPos.x, previewPos.y);
        drawStone(px, py, BLACK, 0.5);
      }
    }

    ctx.restore();
  }

  function renderPanel() {
    if (!state) return;
    const rankLabel = RANK_LABELS[state.aiRank] || '3단';
    matchSub.textContent = state.status === 'playing'
      ? `vs ${rankLabel} AI · ${formatHandicap(state.handicap)} · ${state.movesCount}수`
      : '새 학습을 시작하세요';
    candRankLabel.textContent = rankLabel;
    undoBtn.disabled = !state.canUndo;

    const caps = state.captures || { byBlack: 0, byWhite: 0 };
    capturesText.textContent = `흑 ${caps.byBlack} · 백 ${caps.byWhite}`;

    if (state.status !== 'playing') {
      turnStatus.textContent = '대기 중';
    } else if (state.turn === state.humanColor) {
      turnStatus.textContent = '내 차례 (흑)';
    } else {
      turnStatus.textContent = 'AI 생각 중… (백)';
    }

    // My last move review
    if (state.lastHumanMove) {
      myMoveCoord.textContent = xyToGtp(state.lastHumanMove.x, state.lastHumanMove.y);
      if (state.needsReview) {
        myMoveWr.textContent = '승률 & 1~5안 계산 중…';
      } else if (state.review && typeof state.review.humanMoveWinrate === 'number') {
        myMoveWr.textContent = `내 수 승률: 흑 ${formatPct(state.review.humanMoveWinrate)}`;
      } else {
        myMoveWr.textContent = 'Colab 노트북 실행 시 승률 표시';
      }
    } else {
      myMoveCoord.textContent = '—';
      myMoveWr.textContent = '착수하면 승률(%)과 1~5안이 표시됩니다.';
    }

    // Candidate list (1~5안)
    candList.innerHTML = '';
    lowestCandidate = null;
    const cands = state.review && Array.isArray(state.review.candidates) ? state.review.candidates : [];

    if (cands.length === 0) {
      candList.innerHTML = `<li class="cand-empty">${state.needsReview ? 'Colab KataGo가 1~5안을 계산하는 중입니다…' : '착수하면 AI의 1~5안 후보수와 각 승률(%)이 표시됩니다.'}</li>`;
      replaceLowestBtn.disabled = true;
      return;
    }

    // Find lowest winrateBlack candidate (excluding exact same move if others exist)
    const withWr = cands.filter((c) => typeof c.winrateBlack === 'number' && Number.isInteger(c.x) && Number.isInteger(c.y));
    if (withWr.length > 0) {
      lowestCandidate = withWr.reduce((min, cur) => (cur.winrateBlack < min.winrateBlack ? cur : min), withWr[0]);
    } else {
      const valid = cands.filter((c) => Number.isInteger(c.x) && Number.isInteger(c.y));
      lowestCandidate = valid.length > 0 ? valid[valid.length - 1] : null;
    }

    cands.slice(0, 5).forEach((c, i) => {
      const isLowest = lowestCandidate && c.x === lowestCandidate.x && c.y === lowestCandidate.y;
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cand-item${isLowest ? ' lowest' : ''}`;

      const rank = document.createElement('span');
      rank.className = `cand-rank r${i + 1}`;
      rank.textContent = String(i + 1);

      const mid = document.createElement('div');
      const coord = document.createElement('div');
      coord.className = 'cand-coord';
      coord.textContent = `${i + 1}안 · ${c.move || '—'}`;
      const sub = document.createElement('div');
      sub.className = 'cand-sub';
      sub.textContent = isLowest ? '가장 낮은 % · 클릭해 교체' : '클릭하면 내 수를 이 수로 교체';
      mid.append(coord, sub);

      const wr = document.createElement('div');
      wr.className = 'cand-wr';
      wr.textContent = typeof c.winrateBlack === 'number'
        ? formatPct(c.winrateBlack)
        : (typeof c.humanPrior === 'number' ? `${(c.humanPrior * 100).toFixed(0)}%` : '—');

      btn.append(rank, mid, wr);
      btn.addEventListener('click', () => {
        if (Number.isInteger(c.x) && Number.isInteger(c.y)) {
          replaceLastMove(c.x, c.y);
        }
      });

      li.appendChild(btn);
      candList.appendChild(li);
    });

    replaceLowestBtn.disabled = !lowestCandidate || !state.lastHumanMove;
    if (lowestCandidate) {
      replaceLowestBtn.textContent = `가장 % 낮은 수로 교체 (${lowestCandidate.move})`;
    } else {
      replaceLowestBtn.textContent = '가장 % 낮은 수로 교체';
    }
  }

  async function fetchState() {
    try {
      const res = await fetch('/api/learn/state', { cache: 'no-store' });
      if (!res.ok) return;
      state = await res.json();
      if (state.status === 'idle' && setupOverlay.classList.contains('hidden')) {
        showSetup(false);
      }
      renderPanel();
      render();
    } catch {}
  }

  async function startNewGame() {
    const res = await fetch('/api/learn/new', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handicap: draftHandicap, aiRank: draftRank }),
    });
    if (res.ok) {
      state = await res.json();
      setupOverlay.classList.add('hidden');
      renderPanel();
      render();
    }
  }

  async function placeMove(x, y) {
    if (!state || state.status !== 'playing' || state.turn !== state.humanColor) {
      triggerShake();
      return;
    }
    const res = await fetch('/api/learn/move', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x, y }),
    });
    if (!res.ok) {
      triggerShake();
      return;
    }
    state = await res.json();
    renderPanel();
    render();
  }

  async function replaceLastMove(x, y) {
    const res = await fetch('/api/learn/replace', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x, y }),
    });
    if (!res.ok) {
      triggerShake();
      return;
    }
    state = await res.json();
    renderPanel();
    render();
  }

  async function undoMove() {
    const res = await fetch('/api/learn/undo', { method: 'POST' });
    if (res.ok) {
      state = await res.json();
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

  // Events
  canvas.addEventListener('pointerdown', (e) => {
    if (!setupOverlay.classList.contains('hidden')) return;
    if (!state || state.status !== 'playing' || state.turn !== state.humanColor) {
      triggerShake();
      return;
    }
    activePointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    previewPos = pixelToGrid(e.clientX, e.clientY);
    render();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointerId !== e.pointerId) return;
    previewPos = pixelToGrid(e.clientX, e.clientY);
    render();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (activePointerId !== e.pointerId) return;
    const pos = pixelToGrid(e.clientX, e.clientY);
    activePointerId = null;
    previewPos = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (pos) placeMove(pos.x, pos.y);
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
  replaceLowestBtn.addEventListener('click', () => {
    if (lowestCandidate && Number.isInteger(lowestCandidate.x) && Number.isInteger(lowestCandidate.y)) {
      replaceLastMove(lowestCandidate.x, lowestCandidate.y);
    }
  });

  window.addEventListener('resize', resize);
  resize();
  fetchState().then(() => {
    if (!state || state.status === 'idle') showSetup(false);
  });
  pollTimer = setInterval(fetchState, 1500);
})();
