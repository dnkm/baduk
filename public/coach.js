(() => {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const PLAYER_LABELS = { dad: '김연성', me: '김철호' };
  const STAR_POINTS = [
    [3, 3], [9, 3], [15, 3],
    [3, 9], [9, 9], [15, 9],
    [3, 15], [9, 15], [15, 15],
  ];
  const RANK_COLORS = ['#5cd17e', '#6cb4ff', '#e8b04b', '#c5b49f', '#c5b49f'];
  const GTP_COLS = 'ABCDEFGHJKLMNOPQRST'; // no I

  const boardFrame = document.getElementById('boardFrame');
  const canvas = document.getElementById('coachCanvas');
  const ctx = canvas.getContext('2d');
  const matchInfo = document.getElementById('matchInfo');
  const coachToggleBtn = document.getElementById('coachToggleBtn');
  const coachToggleLabel = document.getElementById('coachToggleLabel');
  const blackWinLabel = document.getElementById('blackWinLabel');
  const whiteWinLabel = document.getElementById('whiteWinLabel');
  const scoreLeadLabel = document.getElementById('scoreLeadLabel');
  const winrateBlackBar = document.getElementById('winrateBlackBar');
  const engineStatus = document.getElementById('engineStatus');
  const movesList = document.getElementById('movesList');
  const clearPvBtn = document.getElementById('clearPvBtn');

  let state = {
    status: 'idle',
    board: new Uint8Array(SIZE * SIZE),
    turn: BLACK,
    handicap: 0,
    whitePlayer: 'dad',
    lastMove: null,
    movesCount: 0,
  };
  let coachEnabled = true;
  let analysis = null;
  let selectedMoveIdx = null;
  let ws = null;
  let reconnectTimer = null;

  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  function formatHandicap(h) {
    return Number(h) === 0 ? '호선' : `${h}점`;
  }

  function formatScoreLead(scoreBlack) {
    if (typeof scoreBlack !== 'number') return '대기 중';
    const abs = Math.abs(scoreBlack).toFixed(1);
    if (Math.abs(scoreBlack) < 0.05) return '호가';
    return scoreBlack > 0 ? `흑 +${abs}집` : `백 +${abs}집`;
  }

  function parseGtpMove(moveStr) {
    if (!moveStr || typeof moveStr !== 'string') return null;
    const s = moveStr.trim().toUpperCase();
    if (s === 'PASS' || s.length < 2) return null;
    const colIdx = GTP_COLS.indexOf(s[0]);
    const rowNum = Number(s.slice(1));
    if (colIdx < 0 || !Number.isInteger(rowNum) || rowNum < 1 || rowNum > 19) return null;
    return { x: colIdx, y: SIZE - rowNum };
  }

  function isAnalysisFresh() {
    if (!analysis) return false;
    return analysis.movesCount === state.movesCount && analysis.handicap === state.handicap;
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
      wctx.fillStyle = n1 > 0 ? `rgba(116,74,30,${alpha.toFixed(3)})` : `rgba(255,232,188,${(alpha * 0.5).toFixed(3)})`;
      wctx.fillRect(0, y, pixelSize, 2);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const isLandscape = window.innerWidth >= window.innerHeight;
    const pane = boardFrame.parentElement.getBoundingClientRect();
    const maxSize = isLandscape
      ? Math.min(pane.width - 8, window.innerHeight - 28)
      : Math.min(window.innerWidth - 28, window.innerHeight * 0.56);
    boardCssSize = Math.max(250, Math.floor(maxSize));
    boardFrame.style.width = `${boardCssSize}px`;
    boardFrame.style.height = `${boardCssSize}px`;
    canvas.width = Math.round(boardCssSize * dpr);
    canvas.height = Math.round(boardCssSize * dpr);
    padding = boardCssSize * 0.048;
    cellSize = (boardCssSize - padding * 2) / (SIZE - 1);
    stoneRadius = cellSize * 0.46;
    buildWoodTexture(canvas.width);
    render();
  }

  function gridToPixel(x, y) {
    return { px: padding + x * cellSize, py: padding + y * cellSize };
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

    // Coordinates (subtle, useful for reading KataGo moves)
    ctx.fillStyle = 'rgba(54,34,16,0.68)';
    ctx.font = `600 ${Math.max(8, cellSize * 0.28)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < SIZE; i++) {
      const pos = padding + i * cellSize;
      ctx.fillText(GTP_COLS[i], pos, padding * 0.42);
      ctx.fillText(String(SIZE - i), padding * 0.42, pos);
    }

    // Star points
    ctx.fillStyle = 'rgba(28,17,8,0.88)';
    for (const [sx, sy] of STAR_POINTS) {
      const { px, py } = gridToPixel(sx, sy);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.4, cellSize * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }

    // Stones
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const val = state.board[y * SIZE + x];
        if (val === EMPTY) continue;
        const { px, py } = gridToPixel(x, y);
        drawStone(px, py, val, 1);
      }
    }

    // Last move dot
    if (state.lastMove) {
      const val = state.board[state.lastMove.y * SIZE + state.lastMove.x];
      if (val !== EMPTY) {
        const { px, py } = gridToPixel(state.lastMove.x, state.lastMove.y);
        ctx.beginPath();
        ctx.arc(px, py, stoneRadius * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = val === BLACK ? '#ff8a4c' : '#d9482b';
        ctx.fill();
      }
    }

    // KataGo Recommendations overlay
    if (coachEnabled && isAnalysisFresh() && Array.isArray(analysis.topMoves)) {
      if (selectedMoveIdx !== null && analysis.topMoves[selectedMoveIdx]) {
        // Draw PV sequence (expected joseki/continuation)
        const moveObj = analysis.topMoves[selectedMoveIdx];
        const pv = Array.isArray(moveObj.pv) && moveObj.pv.length > 0 ? moveObj.pv : [moveObj.move];
        let pvColor = state.turn;
        pv.slice(0, 10).forEach((mStr, idx) => {
          const pt = parseGtpMove(mStr);
          if (!pt) return;
          const { px, py } = gridToPixel(pt.x, pt.y);
          drawStone(px, py, pvColor, 0.88);
          ctx.fillStyle = pvColor === BLACK ? '#fff' : '#1a1a1a';
          ctx.font = `700 ${Math.max(10, stoneRadius * 0.9)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), px, py + 0.5);
          pvColor = pvColor === BLACK ? WHITE : BLACK;
        });
      } else {
        // Draw top candidate markers (1, 2, 3...)
        analysis.topMoves.slice(0, 5).forEach((m, i) => {
          const pt = Number.isInteger(m.x) && Number.isInteger(m.y) ? { x: m.x, y: m.y } : parseGtpMove(m.move);
          if (!pt) return;
          const { px, py } = gridToPixel(pt.x, pt.y);
          const color = RANK_COLORS[i] || '#c5b49f';
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.88, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.globalAlpha = i === 0 ? 0.92 : 0.78;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#1e1610';
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = '#19120c';
          ctx.font = `800 ${Math.max(10, stoneRadius * 0.95)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), px, py + 0.5);
          ctx.restore();
        });
      }
    }

    ctx.restore();
  }

  function renderPanel() {
    const wpLabel = PLAYER_LABELS[state.whitePlayer] || '김연성';
    const turnLabel = state.turn === WHITE ? wpLabel : PLAYER_LABELS[state.whitePlayer === 'dad' ? 'me' : 'dad'];
    const statusText = state.status === 'playing'
      ? `${formatHandicap(state.handicap)} · 백 ${wpLabel} · ${state.movesCount}수 · ${turnLabel} 차례`
      : state.status === 'finished'
        ? '대국 종료'
        : '대국 대기 중';
    matchInfo.textContent = statusText;

    coachToggleBtn.classList.toggle('on', coachEnabled);
    coachToggleBtn.setAttribute('aria-pressed', String(coachEnabled));
    coachToggleLabel.textContent = coachEnabled ? 'ON' : 'OFF';

    clearPvBtn.classList.toggle('hidden', selectedMoveIdx === null);

    if (!coachEnabled) {
      engineStatus.textContent = '코치 분석 꺼짐 (Colab 일시 정지)';
      blackWinLabel.textContent = '흑 —%';
      whiteWinLabel.textContent = '백 —%';
      scoreLeadLabel.textContent = 'OFF';
      winrateBlackBar.style.width = '50%';
      movesList.innerHTML = '<li class="moves-empty">상단 ON 스위치를 누르면 추천수가 표시됩니다.</li>';
      return;
    }

    if (!analysis) {
      scoreLeadLabel.textContent = '대기 중';
      engineStatus.textContent = 'Colab KataGo 분석 대기 중';
      movesList.innerHTML = '<li class="moves-empty">Colab 노트북을 실행하면 현재 수순의 추천수가 바로 표시됩니다.</li>';
      return;
    }

    const fresh = isAnalysisFresh();
    if (typeof analysis.winrateBlack === 'number') {
      const bPct = Math.max(0, Math.min(100, analysis.winrateBlack * 100));
      const wPct = 100 - bPct;
      blackWinLabel.textContent = `흑 ${bPct.toFixed(1)}%`;
      whiteWinLabel.textContent = `백 ${wPct.toFixed(1)}%`;
      winrateBlackBar.style.width = `${bPct.toFixed(1)}%`;
    }
    scoreLeadLabel.textContent = formatScoreLead(analysis.scoreLeadBlack);

    const timeStr = new Date(analysis.updatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    engineStatus.textContent = fresh
      ? `${analysis.model || 'KataGo'} · ${analysis.visits || 0} visits · ${timeStr}`
      : `새 수 분석 중… (이전: ${analysis.movesCount}수)`;

    movesList.innerHTML = '';
    const top = Array.isArray(analysis.topMoves) ? analysis.topMoves : [];
    if (top.length === 0) {
      movesList.innerHTML = '<li class="moves-empty">추천수 없음</li>';
      return;
    }

    top.slice(0, 5).forEach((m, i) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `move-item${selectedMoveIdx === i ? ' selected' : ''}`;

      const rank = document.createElement('span');
      rank.className = `move-rank r${i + 1}`;
      rank.textContent = String(i + 1);

      const mid = document.createElement('div');
      const coord = document.createElement('div');
      coord.className = 'move-coord';
      coord.textContent = m.move || '—';

      const meta = document.createElement('div');
      meta.className = 'move-meta';
      const wrText = typeof m.winrateBlack === 'number'
        ? `흑 ${(m.winrateBlack * 100).toFixed(1)}%`
        : '';
      meta.textContent = [wrText, m.visits ? `${m.visits}v` : ''].filter(Boolean).join(' · ');
      mid.append(coord, meta);

      const score = document.createElement('div');
      score.className = 'move-score';
      score.textContent = formatScoreLead(m.scoreLeadBlack);

      btn.append(rank, mid, score);
      btn.addEventListener('click', () => {
        selectedMoveIdx = selectedMoveIdx === i ? null : i;
        renderPanel();
        render();
      });

      li.appendChild(btn);
      movesList.appendChild(li);
    });
  }

  function connect() {
    clearTimeout(reconnectTimer);
    if (ws) {
      try { ws.close(); } catch {}
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/api/room`);

    ws.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      if (typeof msg.coachEnabled === 'boolean') coachEnabled = msg.coachEnabled;
      if (msg.coachAnalysis !== undefined) analysis = msg.coachAnalysis;

      if (msg.state) {
        const s = msg.state;
        const movesChanged = s.movesCount !== state.movesCount || s.handicap !== state.handicap;
        state = {
          status: s.status || 'idle',
          board: Uint8Array.from(s.board),
          turn: s.turn === WHITE ? WHITE : BLACK,
          handicap: Number(s.handicap) || 0,
          whitePlayer: s.whitePlayer === 'me' ? 'me' : 'dad',
          lastMove: s.lastMove || null,
          movesCount: Number(s.movesCount) || 0,
        };
        if (movesChanged) selectedMoveIdx = null;
      }

      renderPanel();
      render();
    });

    ws.addEventListener('close', () => {
      reconnectTimer = setTimeout(connect, 3000);
    });
  }

  coachToggleBtn.addEventListener('click', async () => {
    const next = !coachEnabled;
    coachEnabled = next;
    renderPanel();
    render();
    try {
      await fetch('/api/coach/toggle', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
    } catch {}
  });

  clearPvBtn.addEventListener('click', () => {
    selectedMoveIdx = null;
    renderPanel();
    render();
  });

  window.addEventListener('resize', resize);
  resize();
  renderPanel();
  connect();
})();
