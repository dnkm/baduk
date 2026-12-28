(() => {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const PLAYER_KEY = 'baduk_player_v4';
  const STORAGE_KEY = 'baduk_minimal_state_v4';
  const LOCAL_LOGS_KEY = 'baduk_lifetime_logs_fallback_v2';

  // 'dad' = 김연성(아빠), 'me' = 김철호(나)
  const PLAYER_LABELS = {
    dad: '김연성',
    me: '김철호',
  };
  const PLAYER_SHORT = {
    dad: '연성',
    me: '철호',
  };

  const STAR_POINTS = [
    [3, 3], [9, 3], [15, 3],
    [3, 9], [9, 9], [15, 9],
    [3, 15], [9, 15], [15, 15],
  ];

  const GTP_COLS = 'ABCDEFGHJKLMNOPQRST'; // standard Go coordinates (no I)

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
  const hudDad = document.getElementById('hudDad');
  const hudDadStone = document.getElementById('hudDadStone');
  const hudDadTime = document.getElementById('hudDadTime');
  const hudDadCap = document.getElementById('hudDadCap');
  const hudMe = document.getElementById('hudMe');
  const hudMeStone = document.getElementById('hudMeStone');
  const hudMeTime = document.getElementById('hudMeTime');
  const hudMeCap = document.getElementById('hudMeCap');
  const connDot = document.getElementById('connDot');
  const undoBtn = document.getElementById('undoBtn');
  const menuBtn = document.getElementById('menuBtn');

  const playerOverlay = document.getElementById('playerOverlay');

  const setupOverlay = document.getElementById('setupOverlay');
  const activeMatchMeta = document.getElementById('activeMatchMeta');
  const handicapGrid = document.getElementById('handicapGrid');
  const whitePicker = document.getElementById('whitePicker');
  const playModePicker = document.getElementById('playModePicker');
  const startGameBtn = document.getElementById('startGameBtn');
  const startCountingBtn = document.getElementById('startCountingBtn');
  const openSaveResultBtn = document.getElementById('openSaveResultBtn');
  const openRecordsBtn = document.getElementById('openRecordsBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const switchPlayerBtn = document.getElementById('switchPlayerBtn');

  const countingBar = document.getElementById('countingBar');
  const countBlackLabel = document.getElementById('countBlackLabel');
  const countBlackTotal = document.getElementById('countBlackTotal');
  const countBlackDetail = document.getElementById('countBlackDetail');
  const countWhiteLabel = document.getElementById('countWhiteLabel');
  const countWhiteTotal = document.getElementById('countWhiteTotal');
  const countWhiteDetail = document.getElementById('countWhiteDetail');
  const countVerdict = document.getElementById('countVerdict');
  const cancelCountingBtn = document.getElementById('cancelCountingBtn');
  const applyCountingBtn = document.getElementById('applyCountingBtn');
  const hud = document.getElementById('hud');

  const finishedOverlay = document.getElementById('finishedOverlay');
  const finishedTitle = document.getElementById('finishedTitle');
  const finishedMeta = document.getElementById('finishedMeta');
  const finishedDadTime = document.getElementById('finishedDadTime');
  const finishedMeTime = document.getElementById('finishedMeTime');
  const finishedMemo = document.getElementById('finishedMemo');
  const newFromFinishedBtn = document.getElementById('newFromFinishedBtn');
  const recordsFromFinishedBtn = document.getElementById('recordsFromFinishedBtn');
  const switchFromFinishedBtn = document.getElementById('switchFromFinishedBtn');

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

  // Persistent identity (always logged in, no password)
  let currentPlayer = loadPlayer();

  // Room / game state
  let gameStatus = 'idle'; // 'idle' | 'playing' | 'finished'
  let playMode = 'remote'; // 'remote' (strict own-stone-only) | 'local' (face-to-face)
  let board = createEmptyBoard();
  let turn = BLACK;
  let lastMove = null;
  let history = [];
  let moves = [];
  let currentHandicap = 0;
  let whitePlayer = 'dad'; // 'dad' = 김연성(아빠), 'me' = 김철호(나)
  let remoteCanUndo = false;
  let lastResult = null;

  // Counting mode state
  let isCounting = false;
  let deadStones = new Set(); // indices (y * SIZE + x)
  let baseCaptures = { byBlack: 0, byWhite: 0 };
  let liveCaptures = { byBlack: 0, byWhite: 0 };
  let lastCountingSummary = null;

  // Time tracking (no time limit, pure tracking)
  let timeMs = { dad: 0, me: 0 };
  let turnStartedAt = null;
  let serverClockOffsetMs = 0;

  // Setup draft state
  let draftHandicap = 4;
  let draftWhitePlayer = 'dad';
  let draftPlayMode = 'remote';

  // WebSocket state
  let ws = null;
  let wsConnected = false;
  let wsPeers = 0;
  let onlinePlayers = [];
  let reconnectTimer = null;
  let pingTimer = null;
  let userOpenedMenu = false;

  // Save modal state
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
    updatePlayerButtons();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'set_player', player: currentPlayer }));
    }
  }

  function updatePlayerButtons() {
    const label = currentPlayer ? PLAYER_LABELS[currentPlayer] : '이름 선택';
    switchPlayerBtn.textContent = label;
    switchFromFinishedBtn.textContent = label;
  }

  function getBlackPlayer(wp = whitePlayer) {
    return wp === 'dad' ? 'me' : 'dad';
  }

  function getTurnPlayer(t = turn, wp = whitePlayer) {
    return t === WHITE ? wp : getBlackPlayer(wp);
  }

  function isRemoteMode() {
    return playMode !== 'local';
  }

  function isRemoteTwoPlayer() {
    return onlinePlayers.includes('dad') && onlinePlayers.includes('me');
  }

  function canLocalPlayerMove() {
    if (gameStatus !== 'playing') return false;
    if (!isRemoteMode()) return true;
    if (!currentPlayer) return false;
    return currentPlayer === getTurnPlayer();
  }

  function canLocalPlayerUndo() {
    if (gameStatus !== 'playing') return false;
    const hasHistory = ws && ws.readyState === WebSocket.OPEN ? remoteCanUndo : history.length > 0;
    if (!hasHistory) return false;
    if (!isRemoteMode()) return true;
    if (!currentPlayer || moves.length === 0) return false;
    const lastColor = moves[moves.length - 1].c;
    const lastMover = getTurnPlayer(lastColor);
    return currentPlayer === lastMover;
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

  function formatDuration(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function getCurrentElapsedMs(player) {
    let total = Number(timeMs[player]) || 0;
    if (gameStatus === 'playing' && turnStartedAt && getTurnPlayer() === player) {
      const now = Date.now() + serverClockOffsetMs;
      total += Math.max(0, now - turnStartedAt);
    }
    return total;
  }

  function updateClockDisplay() {
    const dadSecs = Math.floor(getCurrentElapsedMs('dad') / 1000);
    const meSecs = Math.floor(getCurrentElapsedMs('me') / 1000);
    hudDadTime.textContent = formatDuration(dadSecs);
    hudMeTime.textContent = formatDuration(meSecs);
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
    if (!canLocalPlayerMove()) {
      triggerShake();
      return false;
    }

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'place_stone', x, y }));
      return true;
    }

    // Local fallback when offline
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

    const now = Date.now();
    if (turnStartedAt) {
      const tp = getTurnPlayer();
      timeMs[tp] = (timeMs[tp] || 0) + Math.max(0, now - turnStartedAt);
    }
    turnStartedAt = now;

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
    if (!canLocalPlayerUndo()) {
      triggerShake();
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'undo' }));
      return;
    }
    if (history.length === 0) return;

    const now = Date.now();
    if (turnStartedAt) {
      const tp = getTurnPlayer();
      timeMs[tp] = (timeMs[tp] || 0) + Math.max(0, now - turnStartedAt);
    }
    turnStartedAt = now;

    const prev = history.pop();
    board = new Uint8Array(prev.board);
    turn = prev.turn;
    lastMove = prev.lastMove;
    moves.pop();
    updateHud();
    saveLocalState();
    render();
  }

  function startNewGame() {
    const h = Number(draftHandicap) || 0;
    const wp = draftWhitePlayer === 'me' ? 'me' : 'dad';
    const pm = draftPlayMode === 'local' ? 'local' : 'remote';

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'new_game', handicap: h, whitePlayer: wp, playMode: pm }));
      hideAllModals();
      return;
    }

    currentHandicap = h;
    whitePlayer = wp;
    playMode = pm;
    board = createEmptyBoard();
    history = [];
    moves = [];
    lastMove = null;
    previewPos = null;
    lastResult = null;
    timeMs = { dad: 0, me: 0 };
    turnStartedAt = Date.now();

    const points = HANDICAP_POINTS[h] || [];
    for (const [x, y] of points) {
      board[idx(x, y)] = BLACK;
    }

    turn = points.length >= 2 ? WHITE : BLACK;
    gameStatus = 'playing';

    hideAllModals();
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

      if (typeof msg.serverNow === 'number') {
        serverClockOffsetMs = msg.serverNow - Date.now();
      }

      if (msg.type === 'pong') {
        wsPeers = Number(msg.peers) || 1;
        if (Array.isArray(msg.onlinePlayers)) onlinePlayers = msg.onlinePlayers;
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
        gameStatus = s.status || 'idle';
        playMode = s.playMode === 'local' ? 'local' : 'remote';
        board = Uint8Array.from(s.board);
        turn = s.turn === WHITE ? WHITE : BLACK;
        currentHandicap = Number(s.handicap) || 0;
        whitePlayer = s.whitePlayer === 'me' ? 'me' : 'dad';
        lastMove = s.lastMove && inBounds(s.lastMove.x, s.lastMove.y)
          ? { x: s.lastMove.x, y: s.lastMove.y }
          : null;
        remoteCanUndo = Boolean(s.canUndo);
        moves = Array.isArray(s.moves) ? s.moves : [];
        liveCaptures = s.captures && typeof s.captures === 'object'
          ? { byBlack: Number(s.captures.byBlack) || 0, byWhite: Number(s.captures.byWhite) || 0 }
          : computeCapturesFromMoves();
        timeMs = s.timeMs || { dad: 0, me: 0 };
        turnStartedAt = s.turnStartedAt || null;
        lastResult = s.lastResult || msg.lastResult || null;

        if (msg.event === 'move') {
          playStoneSound(msg.color || turn, Number(msg.capturedCount) || 0);
        }

        if (msg.event === 'new_game' && currentPlayer) {
          userOpenedMenu = false;
          hideAllModals();
        } else if (msg.event === 'game_finished' && currentPlayer) {
          userOpenedMenu = false;
          showFinishedOverlay();
        } else if (currentPlayer && recordsOverlay.classList.contains('hidden') && saveResultOverlay.classList.contains('hidden')) {
          if (gameStatus === 'playing') {
            if (!userOpenedMenu) hideAllModals();
          } else if (gameStatus === 'finished') {
            if (!userOpenedMenu) showFinishedOverlay();
          } else if (gameStatus === 'idle') {
            showSetupOverlay(false);
          }
        }

        updateHud();
        saveLocalState();
        render();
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

  function updateHud() {
    const dadIsWhite = whitePlayer === 'dad';
    hudDadStone.classList.toggle('white', dadIsWhite);
    hudDadStone.classList.toggle('black', !dadIsWhite);
    hudMeStone.classList.toggle('white', !dadIsWhite);
    hudMeStone.classList.toggle('black', dadIsWhite);

    const tp = getTurnPlayer();
    const active = gameStatus === 'playing';
    hudDad.classList.toggle('active', active && tp === 'dad');
    hudMe.classList.toggle('active', active && tp === 'me');

    const caps = (ws && ws.readyState === WebSocket.OPEN) ? liveCaptures : computeCapturesFromMoves();
    const dadCap = dadIsWhite ? caps.byWhite : caps.byBlack;
    const meCap = dadIsWhite ? caps.byBlack : caps.byWhite;
    hudDadCap.textContent = `사석 ${dadCap}`;
    hudMeCap.textContent = `사석 ${meCap}`;

    undoBtn.disabled = !canLocalPlayerUndo();

    connDot.classList.remove('connected', 'waiting');
    if (wsConnected) {
      connDot.classList.add(isRemoteTwoPlayer() ? 'connected' : 'waiting');
    }

    const otherNames = onlinePlayers
      .filter((p) => p !== currentPlayer)
      .map((p) => PLAYER_LABELS[p]);
    connDot.title = wsConnected
      ? playMode === 'local'
        ? '마주보기 모드 (한 화면)'
        : otherNames.length > 0
          ? `원격 · ${otherNames.join(', ')} 접속 중`
          : '원격 (내 돌만 착수 가능)'
      : '오프라인';

    updateClockDisplay();
  }

  function hideAllModals() {
    playerOverlay.classList.add('hidden');
    setupOverlay.classList.add('hidden');
    finishedOverlay.classList.add('hidden');
    recordsOverlay.classList.add('hidden');
    saveResultOverlay.classList.add('hidden');
  }

  function showPlayerPicker() {
    hideAllModals();
    playerOverlay.classList.remove('hidden');
  }

  function syncDraftControls() {
    for (const btn of handicapGrid.querySelectorAll('.handicap-btn')) {
      btn.classList.toggle('active', Number(btn.dataset.handicap) === draftHandicap);
    }
    for (const btn of whitePicker.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.white === draftWhitePlayer);
    }
    for (const btn of playModePicker.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.mode === draftPlayMode);
    }
  }

  function showSetupOverlay(fromMenu = false) {
    userOpenedMenu = fromMenu;
    updatePlayerButtons();

    if (fromMenu && gameStatus === 'playing') {
      draftHandicap = currentHandicap;
      draftWhitePlayer = whitePlayer;
      draftPlayMode = playMode;
      const modeLabel = playMode === 'local' ? '마주보기' : '원격';
      activeMatchMeta.textContent = `진행 중 · ${modeLabel} · ${formatHandicap(currentHandicap)} · 백 ${PLAYER_LABELS[whitePlayer]}`;
      activeMatchMeta.classList.remove('hidden');
      startCountingBtn.classList.remove('hidden');
      openSaveResultBtn.classList.remove('hidden');
      resumeBtn.classList.remove('hidden');
      startGameBtn.textContent = '새 게임 시작';
    } else {
      activeMatchMeta.classList.add('hidden');
      startCountingBtn.classList.add('hidden');
      openSaveResultBtn.classList.add('hidden');
      resumeBtn.classList.add('hidden');
      startGameBtn.textContent = '게임 시작';
    }

    syncDraftControls();
    hideAllModals();
    setupOverlay.classList.remove('hidden');
  }

  function showFinishedOverlay() {
    updatePlayerButtons();
    const res = lastResult || {};
    const winnerName = PLAYER_LABELS[res.winner] || '김연성';
    const resultLabel = res.result_text || '불계';
    finishedTitle.textContent = `${winnerName} 승 · ${resultLabel}`;

    const wpLabel = PLAYER_LABELS[res.white_player || whitePlayer] || '김연성';
    const hLabel = formatHandicap(res.handicap ?? currentHandicap);
    const metaParts = [hLabel, `백 ${wpLabel}`];
    if (res.moves_count > 0) metaParts.push(`${res.moves_count}수`);
    finishedMeta.textContent = metaParts.join(' · ');

    finishedDadTime.textContent = formatDuration(res.dad_seconds || 0);
    finishedMeTime.textContent = formatDuration(res.me_seconds || 0);

    if (res.memo) {
      finishedMemo.textContent = res.memo;
      finishedMemo.classList.remove('hidden');
    } else {
      finishedMemo.classList.add('hidden');
    }

    hideAllModals();
    finishedOverlay.classList.remove('hidden');
  }

  // Local persistence
  function saveLocalState() {
    try {
      const payload = {
        gameStatus,
        playMode,
        board: Array.from(board),
        turn,
        lastMove,
        handicap: currentHandicap,
        whitePlayer,
        timeMs,
        turnStartedAt,
        lastResult,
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
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.board) || data.board.length !== SIZE * SIZE) return;
      gameStatus = data.gameStatus || 'idle';
      playMode = data.playMode === 'local' ? 'local' : 'remote';
      board = Uint8Array.from(data.board);
      turn = data.turn === WHITE ? WHITE : BLACK;
      lastMove = data.lastMove && inBounds(data.lastMove.x, data.lastMove.y)
        ? { x: data.lastMove.x, y: data.lastMove.y }
        : null;
      currentHandicap = Number(data.handicap) || 0;
      whitePlayer = data.whitePlayer === 'me' ? 'me' : 'dad';
      timeMs = data.timeMs || { dad: 0, me: 0 };
      turnStartedAt = data.turnStartedAt || null;
      lastResult = data.lastResult || null;
      moves = Array.isArray(data.moves) ? data.moves : [];
      history = Array.isArray(data.history)
        ? data.history.map((item) => ({
            board: Uint8Array.from(item.board),
            turn: item.turn === WHITE ? WHITE : BLACK,
            lastMove: item.lastMove || null,
            key: item.key || '',
          }))
        : [];
    } catch {}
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
      badge.textContent = `${PLAYER_LABELS[g.winner] || '김연성'} 승`;

      const resText = document.createElement('span');
      resText.className = 'record-result';
      resText.textContent = `${g.result_text || '불계'}`;

      top.append(badge, resText);

      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const parts = [formatDate(g.played_at), formatHandicap(g.handicap)];
      if (g.white_player) parts.push(`백 ${PLAYER_LABELS[g.white_player]}`);
      if (g.moves_count > 0) parts.push(`${g.moves_count}수`);
      if (g.duration_sec > 0) parts.push(`${formatDuration(g.duration_sec)}`);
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

  // Territory counting (Korean rules: territory + prisoners + dead stones on board + komi)
  function computeCapturesFromMoves() {
    const sim = createEmptyBoard();
    const hPoints = HANDICAP_POINTS[currentHandicap] || [];
    for (const [x, y] of hPoints) sim[idx(x, y)] = BLACK;

    let byBlack = 0;
    let byWhite = 0;

    for (const m of moves) {
      if (!inBounds(m.x, m.y)) continue;
      const color = m.c === WHITE ? WHITE : BLACK;
      const opp = color === BLACK ? WHITE : BLACK;
      sim[idx(m.x, m.y)] = color;

      for (const [dx, dy] of DIRS) {
        const nx = m.x + dx;
        const ny = m.y + dy;
        if (!inBounds(nx, ny) || sim[idx(nx, ny)] !== opp) continue;
        const grp = getGroupAndLiberties(sim, nx, ny);
        if (grp.liberties === 0) {
          for (const [sx, sy] of grp.stones) {
            sim[idx(sx, sy)] = EMPTY;
            if (color === BLACK) byBlack++;
            else byWhite++;
          }
        }
      }
    }

    return { byBlack, byWhite };
  }

  function computeTerritoryAndScore() {
    const clean = new Uint8Array(board);
    let deadWhiteOnBoard = 0;
    let deadBlackOnBoard = 0;

    for (const i of deadStones) {
      if (clean[i] === WHITE) {
        deadWhiteOnBoard++;
        clean[i] = EMPTY;
      } else if (clean[i] === BLACK) {
        deadBlackOnBoard++;
        clean[i] = EMPTY;
      }
    }

    const territory = new Uint8Array(SIZE * SIZE); // 0=none/dame, 1=black, 2=white
    const visited = new Uint8Array(SIZE * SIZE);
    let blackTerritory = 0;
    let whiteTerritory = 0;

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const start = idx(x, y);
        if (clean[start] !== EMPTY || visited[start]) continue;

        const stack = [[x, y]];
        const region = [];
        let touchesBlack = false;
        let touchesWhite = false;
        visited[start] = 1;

        while (stack.length > 0) {
          const [cx, cy] = stack.pop();
          region.push(idx(cx, cy));
          for (const [dx, dy] of DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idx(nx, ny);
            const v = clean[ni];
            if (v === EMPTY) {
              if (!visited[ni]) {
                visited[ni] = 1;
                stack.push([nx, ny]);
              }
            } else if (v === BLACK) {
              touchesBlack = true;
            } else if (v === WHITE) {
              touchesWhite = true;
            }
          }
        }

        if (touchesBlack && !touchesWhite) {
          blackTerritory += region.length;
          for (const ri of region) territory[ri] = BLACK;
        } else if (touchesWhite && !touchesBlack) {
          whiteTerritory += region.length;
          for (const ri of region) territory[ri] = WHITE;
        }
      }
    }

    const komi = currentHandicap >= 2 ? 0.5 : 6.5;
    const blackTotal = blackTerritory + baseCaptures.byBlack + deadWhiteOnBoard;
    const whiteTotal = whiteTerritory + baseCaptures.byWhite + deadBlackOnBoard + komi;
    const diff = whiteTotal - blackTotal;
    const winner = diff > 0 ? whitePlayer : getBlackPlayer();
    const diffText = `${Math.abs(diff).toFixed(1).replace(/\.0$/, '')}집`;

    return {
      territory,
      blackTerritory,
      whiteTerritory,
      deadWhiteOnBoard,
      deadBlackOnBoard,
      byBlack: baseCaptures.byBlack,
      byWhite: baseCaptures.byWhite,
      komi,
      blackTotal,
      whiteTotal,
      winner,
      diffText,
    };
  }

  function updateCountingUI() {
    if (!isCounting) return;
    const res = computeTerritoryAndScore();
    lastCountingSummary = res;

    const bPlayer = getBlackPlayer();
    countBlackLabel.textContent = `흑 (${PLAYER_SHORT[bPlayer]})`;
    countWhiteLabel.textContent = `백 (${PLAYER_SHORT[whitePlayer]})`;
    countBlackTotal.textContent = String(res.blackTotal);
    countWhiteTotal.textContent = String(res.whiteTotal);
    countBlackDetail.textContent = `집 ${res.blackTerritory} + 포로 ${res.byBlack + res.deadWhiteOnBoard}`;
    countWhiteDetail.textContent = `집 ${res.whiteTerritory} + 포로 ${res.byWhite + res.deadBlackOnBoard} + 덤 ${res.komi}`;
    countVerdict.textContent = `${PLAYER_LABELS[res.winner]} ${res.diffText} 승`;
    render();
  }

  function enterCountingMode() {
    isCounting = true;
    deadStones = new Set();
    baseCaptures = computeCapturesFromMoves();
    userOpenedMenu = false;
    hideAllModals();
    hud.classList.add('hidden');
    countingBar.classList.remove('hidden');
    updateCountingUI();
  }

  function exitCountingMode() {
    isCounting = false;
    deadStones = new Set();
    lastCountingSummary = null;
    countingBar.classList.add('hidden');
    hud.classList.remove('hidden');
    render();
  }

  function toggleDeadGroup(x, y) {
    if (!inBounds(x, y)) return;
    const start = idx(x, y);
    if (board[start] === EMPTY) return;
    const grp = getGroupAndLiberties(board, x, y);
    const shouldMarkDead = !deadStones.has(start);
    for (const [sx, sy] of grp.stones) {
      const si = idx(sx, sy);
      if (shouldMarkDead) deadStones.add(si);
      else deadStones.delete(si);
    }
    updateCountingUI();
  }

  function openSaveResultModal(fromRecords = false, prefill = null) {
    manualFromRecords = fromRecords;
    resultHandicap.value = String(currentHandicap || 0);
    resultText.value = prefill?.resultText || '불계';
    resultMemo.value = '';
    saveResultSubmit.textContent = fromRecords ? '저장' : '저장하고 대국 종료';

    selectedWinner = prefill?.winner || (currentPlayer === 'me' ? 'me' : 'dad');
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
        const i = idx(x, y);
        const val = board[i];
        if (val === EMPTY) continue;
        const { px, py } = gridToPixel(x, y);
        const alpha = isCounting && deadStones.has(i) ? 0.35 : 1;
        drawStone(px, py, val, alpha);
      }
    }

    // Counting mode: dim dead stones with red X and mark black/white territory squares
    if (isCounting && lastCountingSummary) {
      const sq = Math.max(5, cellSize * 0.34);
      const { territory } = lastCountingSummary;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const i = idx(x, y);
          const { px, py } = gridToPixel(x, y);

          if (deadStones.has(i) && board[i] !== EMPTY) {
            ctx.save();
            ctx.strokeStyle = '#e04f3e';
            ctx.lineWidth = Math.max(2, cellSize * 0.09);
            ctx.lineCap = 'round';
            const r = stoneRadius * 0.45;
            ctx.beginPath();
            ctx.moveTo(px - r, py - r);
            ctx.lineTo(px + r, py + r);
            ctx.moveTo(px + r, py - r);
            ctx.lineTo(px - r, py + r);
            ctx.stroke();
            ctx.restore();
          } else if (territory[i] === BLACK) {
            ctx.save();
            ctx.fillStyle = '#141517';
            ctx.fillRect(px - sq / 2, py - sq / 2, sq, sq);
            ctx.restore();
          } else if (territory[i] === WHITE) {
            ctx.save();
            ctx.fillStyle = '#fbfaf6';
            ctx.strokeStyle = 'rgba(30, 20, 10, 0.55)';
            ctx.lineWidth = 1;
            ctx.fillRect(px - sq / 2, py - sq / 2, sq, sq);
            ctx.strokeRect(px - sq / 2, py - sq / 2, sq, sq);
            ctx.restore();
          }
        }
      }
    } else if (lastMove) {
      const val = board[idx(lastMove.x, lastMove.y)];
      if (val !== EMPTY) {
        const { px, py } = gridToPixel(lastMove.x, lastMove.y);
        ctx.beginPath();
        ctx.arc(px, py, stoneRadius * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = val === BLACK ? '#ff8a4c' : '#d9482b';
        ctx.fill();
      }
    }

    if (previewPos && inBounds(previewPos.x, previewPos.y) && canLocalPlayerMove()) {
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
    if (!finishedOverlay.classList.contains('hidden')) return;
    if (!recordsOverlay.classList.contains('hidden')) return;
    if (!saveResultOverlay.classList.contains('hidden')) return;
    if (activePointerId !== null) return;

    if (isCounting) {
      const pos = pixelToGrid(e.clientX, e.clientY);
      if (pos) toggleDeadGroup(pos.x, pos.y);
      return;
    }

    if (!canLocalPlayerMove()) {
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

  // Events
  playerOverlay.addEventListener('click', (e) => {
    const btn = e.target.closest('.player-btn');
    if (!btn) return;
    savePlayer(btn.dataset.player);
    playerOverlay.classList.add('hidden');
    if (gameStatus === 'playing') {
      hideAllModals();
    } else if (gameStatus === 'finished') {
      showFinishedOverlay();
    } else {
      showSetupOverlay(false);
    }
    updateHud();
  });

  handicapGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.handicap-btn');
    if (!btn) return;
    draftHandicap = Number(btn.dataset.handicap) || 0;
    syncDraftControls();
  });

  whitePicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    draftWhitePlayer = btn.dataset.white === 'me' ? 'me' : 'dad';
    syncDraftControls();
  });

  playModePicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    draftPlayMode = btn.dataset.mode === 'local' ? 'local' : 'remote';
    syncDraftControls();
  });

  startGameBtn.addEventListener('click', startNewGame);

  resumeBtn.addEventListener('click', () => {
    if (gameStatus === 'playing') {
      userOpenedMenu = false;
      hideAllModals();
    }
  });

  switchPlayerBtn.addEventListener('click', showPlayerPicker);
  switchFromFinishedBtn.addEventListener('click', showPlayerPicker);
  newFromFinishedBtn.addEventListener('click', () => showSetupOverlay(false));
  recordsFromFinishedBtn.addEventListener('click', openRecordsModal);

  undoBtn.addEventListener('click', undo);
  menuBtn.addEventListener('click', () => {
    if (gameStatus === 'finished') showFinishedOverlay();
    else showSetupOverlay(true);
  });

  openRecordsBtn.addEventListener('click', openRecordsModal);
  closeRecordsBtn.addEventListener('click', () => recordsOverlay.classList.add('hidden'));
  addRecordBtn.addEventListener('click', () => openSaveResultModal(true));

  startCountingBtn.addEventListener('click', enterCountingMode);
  cancelCountingBtn.addEventListener('click', exitCountingMode);
  applyCountingBtn.addEventListener('click', () => {
    const summary = lastCountingSummary;
    exitCountingMode();
    if (summary) {
      openSaveResultModal(false, {
        winner: summary.winner,
        resultText: summary.diffText,
      });
    } else {
      openSaveResultModal(false);
    }
  });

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

    const dadSec = Math.round(getCurrentElapsedMs('dad') / 1000);
    const meSec = Math.round(getCurrentElapsedMs('me') / 1000);

    const entry = {
      handicap: Number(resultHandicap.value) || 0,
      winner: selectedWinner,
      white_player: manualFromRecords ? null : whitePlayer,
      result_text: resultText.value.trim() || '불계',
      moves_count: manualFromRecords ? 0 : moves.length,
      dad_seconds: manualFromRecords ? 0 : dadSec,
      me_seconds: manualFromRecords ? 0 : meSec,
      duration_sec: manualFromRecords ? 0 : dadSec + meSec,
      moves: !manualFromRecords && moves.length > 0 ? moves : null,
      mode: isRemoteMode() ? 'remote' : 'local',
      memo: resultMemo.value.trim() || null,
    };

    await createGameLog(entry);
    saveResultOverlay.classList.add('hidden');

    if (manualFromRecords) {
      await openRecordsModal();
      return;
    }

    lastResult = {
      winner: entry.winner,
      result_text: entry.result_text,
      handicap: entry.handicap,
      white_player: entry.white_player,
      moves_count: entry.moves_count,
      dad_seconds: entry.dad_seconds,
      me_seconds: entry.me_seconds,
      duration_sec: entry.duration_sec,
      memo: entry.memo,
    };

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'game_finished', lastResult }));
    } else {
      gameStatus = 'finished';
      board = createEmptyBoard();
      history = [];
      moves = [];
      lastMove = null;
      saveLocalState();
      render();
      showFinishedOverlay();
    }
  });

  // Live unlimited turn clock tick
  setInterval(updateClockDisplay, 1000);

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
  updatePlayerButtons();
  updateHud();
  connectSharedRoom();

  if (!currentPlayer) {
    showPlayerPicker();
  } else if (gameStatus === 'playing') {
    hideAllModals();
  } else if (gameStatus === 'finished') {
    showFinishedOverlay();
  } else {
    showSetupOverlay(false);
  }
})();
