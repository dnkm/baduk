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
  const GTP_COLS = 'ABCDEFGHJKLMNOPQRST'; // standard Go coordinates (no I)
  const RANK_COLORS = ['#5cd17e', '#6cb4ff', '#e8b04b', '#c5b49f', '#c5b49f'];

  const boardFrame = document.getElementById('boardFrame');
  const canvas = document.getElementById('coachCanvas');
  const ctx = canvas.getContext('2d');

  const hudDad = document.getElementById('hudDad');
  const hudDadStone = document.getElementById('hudDadStone');
  const hudDadTime = document.getElementById('hudDadTime');
  const hudDadCap = document.getElementById('hudDadCap');
  const hudMe = document.getElementById('hudMe');
  const hudMeStone = document.getElementById('hudMeStone');
  const hudMeTime = document.getElementById('hudMeTime');
  const hudMeCap = document.getElementById('hudMeCap');
  const connDot = document.getElementById('connDot');
  const hudWinLabel = document.getElementById('hudWinLabel');
  const hudWinBlack = document.getElementById('hudWinBlack');

  let state = {
    status: 'idle',
    board: new Uint8Array(SIZE * SIZE),
    turn: BLACK,
    handicap: 0,
    whitePlayer: 'dad',
    lastMove: null,
    movesCount: 0,
    captures: { byBlack: 0, byWhite: 0 },
    timeMs: { dad: 0, me: 0 },
    turnStartedAt: null,
  };

  let analysis = null;
  let serverClockOffsetMs = 0;
  let ws = null;
  let wsConnected = false;
  let onlinePlayers = [];
  let reconnectTimer = null;
  let pingTimer = null;

  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  function getBlackPlayer(wp = state.whitePlayer) {
    return wp === 'dad' ? 'me' : 'dad';
  }

  function getTurnPlayer() {
    return state.turn === WHITE ? state.whitePlayer : getBlackPlayer();
  }

  function formatDuration(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function getCurrentElapsedMs(player) {
    let total = Number(state.timeMs?.[player]) || 0;
    if (state.status === 'playing' && state.turnStartedAt && getTurnPlayer() === player) {
      const now = Date.now() + serverClockOffsetMs;
      total += Math.max(0, now - state.turnStartedAt);
    }
    return total;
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

  function updateClockDisplay() {
    const dadSecs = Math.floor(getCurrentElapsedMs('dad') / 1000);
    const meSecs = Math.floor(getCurrentElapsedMs('me') / 1000);
    hudDadTime.textContent = formatDuration(dadSecs);
    hudMeTime.textContent = formatDuration(meSecs);
  }

  function updateHud() {
    const dadIsWhite = state.whitePlayer === 'dad';
    hudDadStone.classList.toggle('white', dadIsWhite);
    hudDadStone.classList.toggle('black', !dadIsWhite);
    hudMeStone.classList.toggle('white', !dadIsWhite);
    hudMeStone.classList.toggle('black', dadIsWhite);

    const tp = getTurnPlayer();
    const active = state.status === 'playing';
    hudDad.classList.toggle('active', active && tp === 'dad');
    hudMe.classList.toggle('active', active && tp === 'me');

    const caps = state.captures || { byBlack: 0, byWhite: 0 };
    hudDadCap.textContent = `사석 ${dadIsWhite ? caps.byWhite : caps.byBlack}`;
    hudMeCap.textContent = `사석 ${dadIsWhite ? caps.byBlack : caps.byWhite}`;

    if (analysis && typeof analysis.winrateBlack === 'number') {
      const bPct = Math.max(0, Math.min(100, analysis.winrateBlack * 100));
      const wPct = 100 - bPct;
      hudWinBlack.style.width = `${bPct.toFixed(1)}%`;
      const blackShort = state.whitePlayer === 'dad' ? '철호' : '연성';
      const whiteShort = state.whitePlayer === 'dad' ? '연성' : '철호';
      if (Math.abs(bPct - 50) < 0.5) {
        hudWinLabel.textContent = '50% 호각';
      } else if (bPct > 50) {
        hudWinLabel.textContent = `${blackShort} ${bPct.toFixed(0)}%`;
      } else {
        hudWinLabel.textContent = `${whiteShort} ${wPct.toFixed(0)}%`;
      }
    } else {
      hudWinLabel.textContent = '승률 —';
      hudWinBlack.style.width = '50%';
    }

    connDot.classList.remove('connected', 'waiting');
    if (wsConnected) {
      const both = onlinePlayers.includes('dad') && onlinePlayers.includes('me');
      connDot.classList.add(both ? 'connected' : 'waiting');
    }

    updateClockDisplay();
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

    wctx.save();
    for (let y = 0; y < pixelSize; y += 2) {
      const n1 = Math.sin(y * 0.032) * 0.5 + Math.cos(y * 0.011) * 0.5;
      const n2 = Math.sin(y * 0.17) * 0.5;
      const alpha = 0.025 + Math.abs(n1) * 0.045 + Math.max(0, n2) * 0.02;
      wctx.fillStyle =
        n1 > 0
          ? `rgba(116, 74, 30, ${alpha.toFixed(3)})`
          : `rgba(255, 232, 188, ${(alpha * 0.55).toFixed(3)})`;
      wctx.fillRect(0, y, pixelSize, 2);
    }

    wctx.lineWidth = Math.max(1, pixelSize * 0.0022);
    const bandCount = 26;
    for (let i = 0; i < bandCount; i++) {
      const baseY = (i / bandCount) * pixelSize;
      wctx.beginPath();
      wctx.strokeStyle =
        i % 2 === 0 ? 'rgba(112, 68, 24, 0.055)' : 'rgba(255, 235, 195, 0.045)';
      for (let x = 0; x <= pixelSize; x += pixelSize / 24) {
        const offset =
          Math.sin(x * 0.006 + i * 0.9) * (pixelSize * 0.012) +
          Math.cos(x * 0.014 - i * 0.5) * (pixelSize * 0.004);
        if (x === 0) wctx.moveTo(x, baseY + offset);
        else wctx.lineTo(x, baseY + offset);
      }
      wctx.stroke();
    }

    const vig = wctx.createRadialGradient(
      pixelSize * 0.48,
      pixelSize * 0.44,
      pixelSize * 0.25,
      pixelSize * 0.5,
      pixelSize * 0.5,
      pixelSize * 0.72
    );
    vig.addColorStop(0, 'rgba(255, 246, 224, 0.08)');
    vig.addColorStop(1, 'rgba(72, 42, 14, 0.14)');
    wctx.fillStyle = vig;
    wctx.fillRect(0, 0, pixelSize, pixelSize);
    wctx.restore();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isLandscape = vw >= vh;

    const maxByHeight = vh - 18;
    const maxByWidth = vw - 18;
    boardCssSize = Math.max(
      260,
      Math.floor(
        isLandscape
          ? Math.min(maxByHeight, vw - 144)
          : Math.min(maxByWidth, vh - 144)
      )
    );

    boardFrame.style.width = `${boardCssSize}px`;
    boardFrame.style.height = `${boardCssSize}px`;

    canvas.width = Math.round(boardCssSize * dpr);
    canvas.height = Math.round(boardCssSize * dpr);

    padding = boardCssSize * 0.056;
    cellSize = (boardCssSize - padding * 2) / (SIZE - 1);
    stoneRadius = cellSize * 0.47;

    buildWoodTexture(canvas.width);
    render();
  }

  function gridToPixel(x, y) {
    return {
      px: padding + x * cellSize,
      py: padding + y * cellSize,
    };
  }

  function drawStone(px, py, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.beginPath();
    ctx.arc(px + stoneRadius * 0.11, py + stoneRadius * 0.16, stoneRadius * 1.01, 0, Math.PI * 2);
    ctx.fillStyle = color === BLACK ? 'rgba(20, 12, 5, 0.42)' : 'rgba(32, 20, 10, 0.34)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, stoneRadius, 0, Math.PI * 2);

    if (color === BLACK) {
      const g = ctx.createRadialGradient(
        px - stoneRadius * 0.32,
        py - stoneRadius * 0.34,
        stoneRadius * 0.08,
        px,
        py,
        stoneRadius
      );
      g.addColorStop(0, '#5a5f66');
      g.addColorStop(0.28, '#26292c');
      g.addColorStop(0.75, '#111214');
      g.addColorStop(1, '#070809');
      ctx.fillStyle = g;
    } else {
      const g = ctx.createRadialGradient(
        px - stoneRadius * 0.32,
        py - stoneRadius * 0.34,
        stoneRadius * 0.06,
        px,
        py,
        stoneRadius
      );
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#f2efe8');
      g.addColorStop(0.86, '#dfd9cc');
      g.addColorStop(1, '#c3bbaa');
      ctx.fillStyle = g;
    }
    ctx.fill();

    if (color === WHITE) {
      ctx.lineWidth = Math.max(0.6, stoneRadius * 0.045);
      ctx.strokeStyle = 'rgba(90, 72, 50, 0.24)';
      ctx.stroke();
    }

    ctx.restore();
  }

  function render() {
    if (!boardCssSize) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.drawImage(woodCanvas, 0, 0, boardCssSize, boardCssSize);

    const lineStart = padding;
    const lineEnd = padding + (SIZE - 1) * cellSize;
    ctx.strokeStyle = 'rgba(34, 21, 10, 0.84)';

    for (let i = 0; i < SIZE; i++) {
      const pos = padding + i * cellSize;
      const isEdge = i === 0 || i === SIZE - 1;
      ctx.lineWidth = isEdge ? Math.max(1.4, cellSize * 0.046) : Math.max(0.9, cellSize * 0.028);

      ctx.beginPath();
      ctx.moveTo(lineStart, pos);
      ctx.lineTo(lineEnd, pos);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pos, lineStart);
      ctx.lineTo(pos, lineEnd);
      ctx.stroke();
    }

    // Coordinates (A-T excluding I, 1-19) on all four sides
    ctx.save();
    ctx.fillStyle = 'rgba(54, 34, 16, 0.72)';
    const coordFontSize = Math.max(9, Math.min(13, cellSize * 0.28));
    ctx.font = `600 ${coordFontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const edgeOffset = Math.max(coordFontSize * 0.72, (padding - stoneRadius) * 0.56);
    for (let i = 0; i < SIZE; i++) {
      const pos = padding + i * cellSize;
      const col = GTP_COLS[i];
      const row = String(SIZE - i);
      ctx.fillText(col, pos, edgeOffset);
      ctx.fillText(col, pos, boardCssSize - edgeOffset);
      ctx.fillText(row, edgeOffset, pos);
      ctx.fillText(row, boardCssSize - edgeOffset, pos);
    }
    ctx.restore();

    const starR = Math.max(2.6, cellSize * 0.095);
    ctx.fillStyle = 'rgba(28, 17, 8, 0.9)';
    for (const [sx, sy] of STAR_POINTS) {
      const { px, py } = gridToPixel(sx, sy);
      ctx.beginPath();
      ctx.arc(px, py, starR, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const val = state.board[y * SIZE + x];
        if (val === EMPTY) continue;
        const { px, py } = gridToPixel(x, y);
        drawStone(px, py, val, 1);
      }
    }

    if (state.lastMove) {
      const val = state.board[state.lastMove.y * SIZE + state.lastMove.x];
      if (val !== EMPTY) {
        const { px, py } = gridToPixel(state.lastMove.x, state.lastMove.y);
        ctx.beginPath();
        ctx.arc(px, py, stoneRadius * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = val === BLACK ? '#ff8a4c' : '#d9482b';
        ctx.fill();
      }
    }

    // KataGo human-like rank candidate markers (3단 / 1단 / 2급)
    if (isAnalysisFresh() && Array.isArray(analysis.topMoves)) {
      const grouped = new Map();
      analysis.topMoves.slice(0, 5).forEach((m, i) => {
        const pt = Number.isInteger(m.x) && Number.isInteger(m.y) ? { x: m.x, y: m.y } : parseGtpMove(m.move);
        if (!pt) return;
        const key = `${pt.x},${pt.y}`;
        if (!grouped.has(key)) {
          grouped.set(key, { x: pt.x, y: pt.y, items: [], firstIndex: i });
        }
        grouped.get(key).items.push(m);
      });

      for (const g of grouped.values()) {
        const { px, py } = gridToPixel(g.x, g.y);
        const color = RANK_COLORS[g.firstIndex] || '#c5b49f';
        const labels = g.items
          .map((m, idx) => m.label || m.shortLabel || String(g.firstIndex + idx + 1))
          .filter(Boolean);
        const text = labels.length === 1
          ? labels[0]
          : labels.map((l) => l.replace(/단|급/g, '')).join('·');

        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, stoneRadius * 0.92, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.9;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1e1610';
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = '#19120c';
        const fontSize = text.length >= 3
          ? Math.max(8, stoneRadius * 0.62)
          : text.length === 2
            ? Math.max(9, stoneRadius * 0.72)
            : Math.max(10, stoneRadius * 0.9);
        ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, px, py + 0.5);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function connect() {
    clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    if (ws) {
      try { ws.close(); } catch {}
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/api/room`);

    ws.addEventListener('open', () => {
      wsConnected = true;
      updateHud();
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    });

    ws.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      if (typeof msg.serverNow === 'number') {
        serverClockOffsetMs = msg.serverNow - Date.now();
      }
      if (Array.isArray(msg.onlinePlayers)) {
        onlinePlayers = msg.onlinePlayers;
      }
      if (msg.coachAnalysis !== undefined) {
        analysis = msg.coachAnalysis;
      }

      if (msg.state) {
        const s = msg.state;
        state = {
          status: s.status || 'idle',
          board: Uint8Array.from(s.board),
          turn: s.turn === WHITE ? WHITE : BLACK,
          handicap: Number(s.handicap) || 0,
          whitePlayer: s.whitePlayer === 'me' ? 'me' : 'dad',
          lastMove: s.lastMove || null,
          movesCount: Number(s.movesCount) || 0,
          captures: s.captures && typeof s.captures === 'object'
            ? { byBlack: Number(s.captures.byBlack) || 0, byWhite: Number(s.captures.byWhite) || 0 }
            : { byBlack: 0, byWhite: 0 },
          timeMs: s.timeMs || { dad: 0, me: 0 },
          turnStartedAt: s.turnStartedAt || null,
        };
      }

      updateHud();
      render();
    });

    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      wsConnected = false;
      updateHud();
      reconnectTimer = setTimeout(connect, 3000);
    });
  }

  setInterval(updateClockDisplay, 1000);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  resize();
  updateHud();
  connect();
})();
