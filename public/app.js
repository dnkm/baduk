(() => {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const PLAYER_KEY = 'baduk_player_v3';
  const STORAGE_KEY = 'baduk_minimal_state_v3';
  const LOCAL_LOGS_KEY = 'baduk_lifetime_logs_fallback_v1';

  const PLAYER_LABELS = {
    dad: '김철호',
    me: '김연성',
  };

  const STAR_POINTS = [
    [3, 3], [9, 3], [15, 3],
    [3, 9], [9, 9], [15, 9],
    [3, 15], [9, 15], [15, 15],
  ];

  const HANDICAP_POINTS = {
    0: [],
    2: [[15, 3], [3, 15]],
    3: [[15, 3], [3, 15], [15, 15]],
    4: [[3, 3], [15, 3], [3, 15], [15, 15]],
    5: [[3, 3], [15, 3], [3, 15], [15, 15], [9, 9]],
    6: [[3, 3], [15, 3], [3, 9], [15, 9], [3, 15], [15, 15]],
    7: [[3, 3], [15, 3], [3, 9], [9, 9], [15, 9], [3, 15], [15, 15]],
    8: [[3, 3], [9, 3], [15, 3], [3, 9], [15, 9], [3, 15], [9, 15], [15, 15]],
    9: [[3, 3], [9, 3], [15, 3], [3, 9], [9, 9], [15, 9], [3, 15], [9, 15], [15, 15]],
  };

  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  // DOM
  const boardFrame = document.getElementById('boardFrame');
  const canvas = document.getElementById('boardCanvas');
  const ctx = canvas.getContext('2d');
  const turnStone = document.getElementById('turnStone');
  const connDot = document.getElementById('connDot');
  const undoBtn = document.getElementById('undoBtn');
  const menuBtn = document.getElementById('menuBtn');

  const playerOverlay = document.getElementById('playerOverlay');
  const setupOverlay = document.getElementById('setupOverlay');
  const lastResultBanner = document.getElementById('lastResultBanner');
  const handicapGrid = document.getElementById('handicapGrid');
  const openSaveResultBtn = document.getElementById('openSaveResultBtn');
  const openRecordsBtn = document.getElementById('openRecordsBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const switchPlayerBtn = document.getElementById('switchPlayerBtn');

  const recordsOverlay = document.getElementById('recordsOverlay');
  const closeRecordsBtn = document.getElementById('closeRecordsBtn');
  const totalGamesVal = document.getElementById('totalGamesVal');
  const dadWinsVal = document.getElementById('dadWinsVal');
  const meWinsVal = document.getElementById('meWinsVal');
  const addRecordBtn = document.getElementById('addRecordBtn');
  const recordsList = document.getElementById('recordsList');
  const emptyRecordsMsg = document.getElementById('emptyRecordsMsg');

  const saveResultOverlay = document.getElementById('saveResultOverlay');
  const closeSaveResultBtn = document.getElementById('closeSaveResultBtn');
  const saveResultForm = document.getElementById('saveResultForm');
  const winnerToggle = document.getElementById('winnerToggle');
  const resultHandicap = document.getElementById('resultHandicap');
  const resultText = document.getElementById('resultText');
  const resultChips = document.getElementById('resultChips');
  const resultMemo = document.getElementById('resultMemo');
  const saveResultSubmit = document.getElementById('saveResultSubmit');

  // Player identity ('dad' = 김철호, 'me' = 김연성)
  let currentPlayer = loadPlayer();

  // Game state
  let board = createEmptyBoard();
  let turn = BLACK;
  let lastMove = null;
  let history = [];
  let moves = [];
  let currentHandicap = 0;
  let gameStarted = false;
  let remoteCanUndo = false;
  let lastResultText = '';

  // Single-room WebSocket state
  let ws = null;
  let wsConnected = false;
  let wsPeers = 0;
  let onlinePlayers = [];
  let reconnectTimer = null;
  let pingTimer = null;
  let hasSyncedOnce = false;

  // Save form state
  let selectedWinner = 'dad';
  let manualFromRecords = false;

  // Layout metrics
  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  // Pointer preview state
  let activePointerId = null;
  let previewPos = null;

  // Audio
  let audioCtx = null;

  function loadPlayer() {
    const saved = localStorage.getItem(PLAYER_KEY);
    return saved === 'dad' || saved === 'me' ? saved : null;
  }

  function savePlayer(player) {
    currentPlayer = player === 'me' ? 'me' : 'dad';
    localStorage.setItem(PLAYER_KEY, currentPlayer);
    switchPlayerBtn.textContent = PLAYER_LABELS[currentPlayer];
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'set_player', player: currentPlayer }));
    }
  }

  function createEmptyBoard() {
    return new Uint8Array(SIZE * SIZE);
  }

  function idx(x, y) {
    return y * SIZE + x;
  }

  function inBounds(x, y) {
    return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  }

  function boardKey(b) {
    let out = '';
    for (let i = 0; i < b.length; i++) out += b[i];
    return out;
  }

  function formatHandicap(h) {
    return Number(h) === 0 ? '호선' : `${h}점`;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function getGroupAndLiberties(b, startX, startY) {
    const color = b[idx(startX, startY)];
    if (color === EMPTY) return { stones: [], liberties: 0 };

    const visited = new Uint8Array(SIZE * SIZE);
    const libertySeen = new Uint8Array(SIZE * SIZE);
    const stack = [[startX, startY]];
    const stones = [];
    let liberties = 0;

    visited[idx(startX, startY)] = 1;

    while (stack.length > 0) {
      const [cx, cy] = stack.pop();
      stones.push([cx, cy]);

      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idx(nx, ny);
        const val = b[ni];
        if (val === EMPTY) {
          if (!libertySeen[ni]) {
            libertySeen[ni] = 1;
            liberties++;
          }
        } else if (val === color && !visited[ni]) {
          visited[ni] = 1;
          stack.push([nx, ny]);
        }
      }
    }

    return { stones, liberties };
  }

  function triggerShake() {
    boardFrame.classList.remove('shake');
    void boardFrame.offsetWidth;
    boardFrame.classList.add('shake');
  }

  function playStoneSound(colorForSound = turn, capturedCount = 0) {
    try {
      if (!audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      const baseFreq = colorForSound === BLACK ? 185 : 225;
      osc.frequency.setValueAtTime(baseFreq * 2.1, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.045);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.085);

      const bufSize = Math.floor(audioCtx.sampleRate * 0.025);
      const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buf;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(colorForSound === BLACK ? 1500 : 1950, now);
      filter.Q.setValueAtTime(1.8, now);

      const nGain = audioCtx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(audioCtx.destination);
      noise.start(now);

      if (capturedCount > 0) {
        const capOsc = audioCtx.createOscillator();
        const capGain = audioCtx.createGain();
        capOsc.type = 'sine';
        capOsc.frequency.setValueAtTime(420, now + 0.04);
        capOsc.frequency.exponentialRampToValueAtTime(310, now + 0.14);
        capGain.gain.setValueAtTime(0.001, now + 0.04);
        capGain.gain.linearRampToValueAtTime(0.11, now + 0.048);
        capGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        capOsc.connect(capGain);
        capGain.connect(audioCtx.destination);
        capOsc.start(now + 0.04);
        capOsc.stop(now + 0.17);
      }
    } catch {}
  }

  function tryPlaceStone(x, y) {
    if (!inBounds(x, y)) return false;
    if (board[idx(x, y)] !== EMPTY) return false;

    // When connected to the single shared room, let the server be the source of truth
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'place_stone', x, y }));
      return true;
    }

    // Seamless local fallback if offline or running without Worker backend
    const nextBoard = new Uint8Array(board);
    const color = turn;
    const opponent = color === BLACK ? WHITE : BLACK;
    nextBoard[idx(x, y)] = color;

    let capturedCount = 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      if (nextBoard[idx(nx, ny)] !== opponent) continue;

      const group = getGroupAndLiberties(nextBoard, nx, ny);
      if (group.liberties === 0) {
        for (const [sx, sy] of group.stones) {
          nextBoard[idx(sx, sy)] = EMPTY;
          capturedCount++;
        }
      }
    }

    const ownGroup = getGroupAndLiberties(nextBoard, x, y);
    if (ownGroup.liberties === 0) {
      triggerShake();
      return false;
    }

    if (history.length > 0) {
      const prev = history[history.length - 1];
      if (prev.key === boardKey(nextBoard)) {
        triggerShake();
        return false;
      }
    }

    history.push({
      board: new Uint8Array(board),
      turn,
      lastMove: lastMove ? { ...lastMove } : null,
      key: boardKey(board),
    });

    board = nextBoard;
    lastMove = { x, y };
    moves.push({ x, y, c: color });
    playStoneSound(color, capturedCount);
    turn = opponent;

    updateHud();
    saveLocalState();
    render();
    return true;
  }

  function undo() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (remoteCanUndo) ws.send(JSON.stringify({ type: 'undo' }));
      return;
    }
    if (history.length === 0) return;
    const prev = history.pop();
    board = new Uint8Array(prev.board);
    turn = prev.turn;
    lastMove = prev.lastMove;
    moves.pop();
    updateHud();
    saveLocalState();
    render();
  }

  function startNewGame(handicap) {
    const h = Number(handicap) || 0;
    lastResultText = '';

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'new_game', handicap: h }));
      hideSetupOverlay();
      return;
    }

    currentHandicap = h;
    board = createEmptyBoard();
    history = [];
    moves = [];
    lastMove = null;
    previewPos = null;

    const points = HANDICAP_POINTS[h] || [];
    for (const [x, y] of points) {
      board[idx(x, y)] = BLACK;
    }

    turn = points.length >= 2 ? WHITE : BLACK;
    gameStarted = true;

    hideSetupOverlay();
    updateHud();
    saveLocalState();
    render();
  }

  function connectSharedRoom() {
    clearTimeout(reconnectTimer);
    clearInterval(pingTimer);

    if (ws) {
      try {
        ws.close();
      } catch {}
      ws = null;
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/api/room`;

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      wsConnected = false;
      updateHud();
      return;
    }

    ws.addEventListener('open', () => {
      wsConnected = true;
      if (currentPlayer) {
        ws.send(JSON.stringify({ type: 'set_player', player: currentPlayer }));
      }
      updateHud();

      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    });

    ws.addEventListener('message', (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }

      if (msg.type === 'pong') {
        wsPeers = Number(msg.peers) || 1;
        updateHud();
        return;
      }

      if (msg.type === 'rejected') {
        triggerShake();
        return;
      }

      if (msg.type === 'sync' && msg.state) {
        const s = msg.state;
        wsPeers = Number(msg.peers) || 1;
        onlinePlayers = Array.isArray(msg.onlinePlayers) ? msg.onlinePlayers : [];
        board = Uint8Array.from(s.board);
        turn = s.turn === WHITE ? WHITE : BLACK;
        currentHandicap = Number(s.handicap) || 0;
        gameStarted = Boolean(s.started);
        lastMove = s.lastMove && inBounds(s.lastMove.x, s.lastMove.y)
          ? { x: s.lastMove.x, y: s.lastMove.y }
          : null;
        remoteCanUndo = Boolean(s.canUndo);
        moves = Array.isArray(s.moves) ? s.moves : [];
        hasSyncedOnce = true;

        if (msg.event === 'move') {
          playStoneSound(msg.color || turn, Number(msg.capturedCount) || 0);
        }

        if (msg.event === 'new_game') {
          lastResultText = '';
          if (currentPlayer) {
            hideSetupOverlay();
            saveResultOverlay.classList.add('hidden');
            recordsOverlay.classList.add('hidden');
          }
        }

        if (msg.event === 'game_finished') {
          if (msg.lastResult) {
            const wLabel = PLAYER_LABELS[msg.lastResult.winner] || '';
            const resLabel = msg.lastResult.result_text || '불계';
            lastResultText = wLabel ? `${wLabel} 승 · ${resLabel} 기록됨` : '기록됨';
          }
          if (currentPlayer) {
            saveResultOverlay.classList.add('hidden');
            recordsOverlay.classList.add('hidden');
            showSetupOverlay();
          }
        }

        updateHud();
        saveLocalState();
        render();

        // On initial sync, show board if game is active, otherwise show handicap picker
        if (currentPlayer && recordsOverlay.classList.contains('hidden') && saveResultOverlay.classList.contains('hidden')) {
          if (gameStarted && msg.event !== 'game_finished') {
            if (!setupOverlay.classList.contains('hidden') && !hasUserOpenedMenu()) {
              hideSetupOverlay();
            }
          } else if (!gameStarted) {
            showSetupOverlay();
          }
        }
      }
    });

    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      wsConnected = false;
      wsPeers = 0;
      onlinePlayers = [];
      updateHud();

      reconnectTimer = setTimeout(connectSharedRoom, 3000);
    });

    ws.addEventListener('error', () => {
      wsConnected = false;
      updateHud();
    });
  }

  let userOpenedMenu = false;
  function hasUserOpenedMenu() {
    return userOpenedMenu;
  }

  function updateHud() {
    turnStone.classList.toggle('black', turn === BLACK);
    turnStone.classList.toggle('white', turn === WHITE);

    const canUndo = ws && ws.readyState === WebSocket.OPEN ? remoteCanUndo : history.length > 0;
    undoBtn.disabled = !canUndo;

    connDot.classList.remove('connected', 'waiting');
    if (wsConnected) {
      connDot.classList.add(wsPeers >= 2 ? 'connected' : 'waiting');
    }

    const otherNames = onlinePlayers
      .filter((p) => p !== currentPlayer)
      .map((p) => PLAYER_LABELS[p]);
    connDot.title = wsConnected
      ? otherNames.length > 0
        ? `${otherNames.join(', ')} 접속 중`
        : '연결됨 (상대 대기)'
      : '오프라인';
  }

  function showPlayerPicker() {
    setupOverlay.classList.add('hidden');
    recordsOverlay.classList.add('hidden');
    saveResultOverlay.classList.add('hidden');
    playerOverlay.classList.remove('hidden');
  }

  function showSetupOverlay(fromMenu = false) {
    if (fromMenu) userOpenedMenu = true;
    switchPlayerBtn.textContent = currentPlayer ? PLAYER_LABELS[currentPlayer] : '이름 선택';
    resumeBtn.classList.toggle('hidden', !gameStarted);
    openSaveResultBtn.classList.toggle('hidden', !gameStarted);

    if (lastResultText) {
      lastResultBanner.textContent = lastResultText;
      lastResultBanner.classList.remove('hidden');
    } else {
      lastResultBanner.classList.add('hidden');
    }

    playerOverlay.classList.add('hidden');
    setupOverlay.classList.remove('hidden');
  }

  function hideSetupOverlay() {
    userOpenedMenu = false;
    setupOverlay.classList.add('hidden');
  }

  // Local state persistence (offline safety)
  function saveLocalState() {
    try {
      const payload = {
        board: Array.from(board),
        turn,
        lastMove,
        handicap: currentHandicap,
        gameStarted,
        moves: moves.slice(-450),
        history: history.slice(-300).map((item) => ({
          board: Array.from(item.board),
          turn: item.turn,
          lastMove: item.lastMove,
          key: item.key,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.board) || data.board.length !== SIZE * SIZE) {
        return false;
      }
      board = Uint8Array.from(data.board);
      turn = data.turn === WHITE ? WHITE : BLACK;
      lastMove = data.lastMove && inBounds(data.lastMove.x, data.lastMove.y)
        ? { x: data.lastMove.x, y: data.lastMove.y }
        : null;
      currentHandicap = Number(data.handicap) || 0;
      gameStarted = Boolean(data.gameStarted);
      moves = Array.isArray(data.moves) ? data.moves : [];
      history = Array.isArray(data.history)
        ? data.history.map((item) => ({
            board: Uint8Array.from(item.board),
            turn: item.turn === WHITE ? WHITE : BLACK,
            lastMove: item.lastMove || null,
            key: item.key || '',
          }))
        : [];
      return gameStarted;
    } catch {
      return false;
    }
  }

  // Lifetime game logs API (D1 primary, localStorage fallback)
  function getFallbackLogs() {
    try {
      const raw = localStorage.getItem(LOCAL_LOGS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function setFallbackLogs(list) {
    try {
      localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(list));
    } catch {}
  }

  async function fetchGameLogs() {
    try {
      const res = await fetch('/api/games', { cache: 'no-store' });
      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      if (!Array.isArray(data.games)) throw new Error('Bad payload');
      return data;
    } catch {
      const games = getFallbackLogs();
      let dadWins = 0;
      let meWins = 0;
      for (const g of games) {
        if (g.winner === 'dad') dadWins++;
        else if (g.winner === 'me') meWins++;
      }
      return {
        games,
        summary: { total: games.length, dadWins, meWins },
      };
    }
  }

  async function createGameLog(entry) {
    try {
      const res = await fetch('/api/games', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(entry),
      });
      if (!res.ok) throw new Error('API unavailable');
      return await res.json();
    } catch {
      const list = getFallbackLogs();
      const saved = {
        id: Date.now(),
        played_at: new Date().toISOString(),
        ...entry,
      };
      list.unshift(saved);
      setFallbackLogs(list);
      return saved;
    }
  }

  async function deleteGameLog(id) {
    try {
      const res = await fetch(`/api/games/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('API unavailable');
    } catch {
      const list = getFallbackLogs().filter((g) => String(g.id) !== String(id));
      setFallbackLogs(list);
    }
  }

  async function openRecordsModal() {
    recordsOverlay.classList.remove('hidden');
    const data = await fetchGameLogs();
    renderRecords(data);
  }

  function renderRecords(data) {
    const games = data.games || [];
    const summary = data.summary || { total: 0, dadWins: 0, meWins: 0 };

    totalGamesVal.textContent = String(summary.total);
    dadWinsVal.textContent = String(summary.dadWins);
    meWinsVal.textContent = String(summary.meWins);

    recordsList.innerHTML = '';
    emptyRecordsMsg.classList.toggle('hidden', games.length > 0);

    for (const g of games) {
      const li = document.createElement('li');
      li.className = 'record-row';

      const main = document.createElement('div');
      main.className = 'record-main';

      const top = document.createElement('div');
      top.className = 'record-top';

      const badge = document.createElement('span');
      badge.className = `winner-badge ${g.winner === 'dad' ? 'dad' : 'me'}`;
      badge.textContent = `${PLAYER_LABELS[g.winner] || '김철호'} 승`;

      const resText = document.createElement('span');
      resText.className = 'record-result';
      resText.textContent = `${g.result_text || '불계'}`;

      top.append(badge, resText);

      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const parts = [formatDate(g.played_at), formatHandicap(g.handicap)];
      if (g.moves_count > 0) parts.push(`${g.moves_count}수`);
      if (g.memo) parts.push(g.memo);
      meta.textContent = parts.filter(Boolean).join(' · ');

      main.append(top, meta);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'record-del-btn';
      delBtn.setAttribute('aria-label', '기록 삭제');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', async () => {
        await deleteGameLog(g.id);
        const refreshed = await fetchGameLogs();
        renderRecords(refreshed);
      });

      li.append(main, delBtn);
      recordsList.appendChild(li);
    }
  }

  function openSaveResultModal(fromRecords = false) {
    manualFromRecords = fromRecords;
    resultHandicap.value = String(currentHandicap || 0);
    resultText.value = '불계';
    resultMemo.value = '';
    saveResultSubmit.textContent = fromRecords ? '저장' : '저장하고 다음 판';

    // Default winner selector to current player if known
    selectedWinner = currentPlayer === 'me' ? 'me' : 'dad';
    for (const el of winnerToggle.querySelectorAll('.seg-btn')) {
      el.classList.toggle('active', el.dataset.winner === selectedWinner);
    }

    saveResultOverlay.classList.remove('hidden');
  }

  // Board rendering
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
          ? Math.min(maxByHeight, vw - 132)
          : Math.min(maxByWidth, vh - 132)
      )
    );

    boardFrame.style.width = `${boardCssSize}px`;
    boardFrame.style.height = `${boardCssSize}px`;

    canvas.width = Math.round(boardCssSize * dpr);
    canvas.height = Math.round(boardCssSize * dpr);

    padding = boardCssSize * 0.044;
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

  function pixelToGrid(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < -8 || y < -8 || x > rect.width + 8 || y > rect.height + 8) return null;

    const gx = Math.round((x - padding) / cellSize);
    const gy = Math.round((y - padding) / cellSize);
    if (!inBounds(gx, gy)) return null;
    return { x: gx, y: gy };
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
        const val = board[idx(x, y)];
        if (val === EMPTY) continue;
        const { px, py } = gridToPixel(x, y);
        drawStone(px, py, val, 1);
      }
    }

    if (lastMove) {
      const val = board[idx(lastMove.x, lastMove.y)];
      if (val !== EMPTY) {
        const { px, py } = gridToPixel(lastMove.x, lastMove.y);
        ctx.beginPath();
        ctx.arc(px, py, stoneRadius * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = val === BLACK ? '#ff8a4c' : '#d9482b';
        ctx.fill();
      }
    }

    if (previewPos && inBounds(previewPos.x, previewPos.y)) {
      if (board[idx(previewPos.x, previewPos.y)] === EMPTY) {
        const { px, py } = gridToPixel(previewPos.x, previewPos.y);
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 72, 43, 0.52)';
        ctx.lineWidth = Math.max(1.2, cellSize * 0.04);
        ctx.beginPath();
        ctx.moveTo(lineStart, py);
        ctx.lineTo(lineEnd, py);
        ctx.moveTo(px, lineStart);
        ctx.lineTo(px, lineEnd);
        ctx.stroke();
        ctx.restore();
        drawStone(px, py, turn, 0.52);
      }
    }

    ctx.restore();
  }

  // Pointer events
  canvas.addEventListener('pointerdown', (e) => {
    if (!playerOverlay.classList.contains('hidden')) return;
    if (!setupOverlay.classList.contains('hidden')) return;
    if (!recordsOverlay.classList.contains('hidden')) return;
    if (!saveResultOverlay.classList.contains('hidden')) return;
    if (activePointerId !== null) return;

    activePointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    previewPos = pixelToGrid(e.clientX, e.clientY);
    render();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointerId !== e.pointerId) return;
    const next = pixelToGrid(e.clientX, e.clientY);
    const changed =
      (next === null) !== (previewPos === null) ||
      (next && previewPos && (next.x !== previewPos.x || next.y !== previewPos.y));
    if (changed) {
      previewPos = next;
      render();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (activePointerId !== e.pointerId) return;
    const pos = pixelToGrid(e.clientX, e.clientY);
    activePointerId = null;
    previewPos = null;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (pos) {
      tryPlaceStone(pos.x, pos.y);
    }
    render();
  });

  canvas.addEventListener('pointercancel', (e) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    previewPos = null;
    render();
  });

  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // Player picker
  playerOverlay.addEventListener('click', (e) => {
    const btn = e.target.closest('.player-btn');
    if (!btn) return;
    savePlayer(btn.dataset.player);
    playerOverlay.classList.add('hidden');
    if (gameStarted) {
      hideSetupOverlay();
    } else {
      showSetupOverlay(false);
    }
    updateHud();
  });

  switchPlayerBtn.addEventListener('click', showPlayerPicker);

  handicapGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.handicap-btn');
    if (!btn) return;
    startNewGame(btn.dataset.handicap);
  });

  resumeBtn.addEventListener('click', () => {
    if (gameStarted) hideSetupOverlay();
  });

  undoBtn.addEventListener('click', undo);
  menuBtn.addEventListener('click', () => showSetupOverlay(true));

  openRecordsBtn.addEventListener('click', openRecordsModal);
  closeRecordsBtn.addEventListener('click', () => recordsOverlay.classList.add('hidden'));
  addRecordBtn.addEventListener('click', () => openSaveResultModal(true));

  openSaveResultBtn.addEventListener('click', () => openSaveResultModal(false));
  closeSaveResultBtn.addEventListener('click', () => saveResultOverlay.classList.add('hidden'));

  winnerToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    selectedWinner = btn.dataset.winner === 'me' ? 'me' : 'dad';
    for (const el of winnerToggle.querySelectorAll('.seg-btn')) {
      el.classList.toggle('active', el === btn);
    }
  });

  resultChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    resultText.value = chip.dataset.val;
  });

  saveResultForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const entry = {
      handicap: Number(resultHandicap.value) || 0,
      winner: selectedWinner,
      result_text: resultText.value.trim() || '불계',
      moves_count: manualFromRecords ? 0 : moves.length,
      moves: !manualFromRecords && moves.length > 0 ? moves : null,
      mode: wsConnected ? 'remote' : 'local',
      memo: resultMemo.value.trim() || null,
    };

    await createGameLog(entry);
    saveResultOverlay.classList.add('hidden');

    if (manualFromRecords) {
      await openRecordsModal();
      return;
    }

    // Automatically advance to the next game!
    lastResultText = `${PLAYER_LABELS[entry.winner]} 승 · ${entry.result_text} 기록됨`;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'game_finished',
        lastResult: { winner: entry.winner, result_text: entry.result_text },
      }));
    } else {
      board = createEmptyBoard();
      history = [];
      moves = [];
      lastMove = null;
      gameStarted = false;
      saveLocalState();
      render();
      showSetupOverlay(false);
    }
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // Boot
  resize();
  loadLocalState();
  updateHud();
  connectSharedRoom();

  if (!currentPlayer) {
    showPlayerPicker();
  } else if (gameStarted) {
    hideSetupOverlay();
  } else {
    showSetupOverlay(false);
  }
})();
