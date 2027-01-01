(() => {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const PROFILE_KEY = 'baduk_profile_v5';
  const COACH_FLAG_KEY = 'coach';

  const STAR_POINTS = [
    [3, 3], [9, 3], [15, 3],
    [3, 9], [9, 9], [15, 9],
    [3, 15], [9, 15], [15, 15],
  ];
  const GTP_COLS = 'ABCDEFGHJKLMNOPQRST'; // standard Go coordinates (no I)
  const RANK_COLORS = ['#5cd17e', '#6cb4ff', '#e8b04b', '#c5b49f', '#c5b49f'];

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
  const lobbyView = document.getElementById('lobbyView');
  const lobbyConnDot = document.getElementById('lobbyConnDot');
  const lobbyRecordsBtn = document.getElementById('lobbyRecordsBtn');
  const lobbyProfileBtn = document.getElementById('lobbyProfileBtn');
  const lobbyProfileName = document.getElementById('lobbyProfileName');
  const openCreateRoomBtn = document.getElementById('openCreateRoomBtn');
  const roomsCountBadge = document.getElementById('roomsCountBadge');
  const roomsList = document.getElementById('roomsList');
  const emptyRoomsMsg = document.getElementById('emptyRoomsMsg');
  const lobbyLearnFooter = document.getElementById('lobbyLearnFooter');

  const gameView = document.getElementById('gameView');
  const boardFrame = document.getElementById('boardFrame');
  const canvas = document.getElementById('boardCanvas');
  const ctx = canvas.getContext('2d');

  const hud = document.getElementById('hud');
  const hudRoomNumber = document.getElementById('hudRoomNumber');
  const hudModePill = document.getElementById('hudModePill');
  const hudWhite = document.getElementById('hudWhite');
  const hudWhiteName = document.getElementById('hudWhiteName');
  const hudWhiteDot = document.getElementById('hudWhiteDot');
  const hudWhiteTime = document.getElementById('hudWhiteTime');
  const hudWhiteCap = document.getElementById('hudWhiteCap');
  const hudBlack = document.getElementById('hudBlack');
  const hudBlackName = document.getElementById('hudBlackName');
  const hudBlackDot = document.getElementById('hudBlackDot');
  const hudBlackTime = document.getElementById('hudBlackTime');
  const hudBlackCap = document.getElementById('hudBlackCap');
  const hudCoachScore = document.getElementById('hudCoachScore');
  const hudCoachScoreText = document.getElementById('hudCoachScoreText');

  const backLobbyBtn = document.getElementById('backLobbyBtn');
  const undoBtn = document.getElementById('undoBtn');
  const coachToggleBtn = document.getElementById('coachToggleBtn');
  const menuBtn = document.getElementById('menuBtn');

  const countingBar = document.getElementById('countingBar');
  const countingTip = document.getElementById('countingTip');
  const countBlackLabel = document.getElementById('countBlackLabel');
  const countBlackTotal = document.getElementById('countBlackTotal');
  const countBlackDetail = document.getElementById('countBlackDetail');
  const countWhiteLabel = document.getElementById('countWhiteLabel');
  const countWhiteTotal = document.getElementById('countWhiteTotal');
  const countWhiteDetail = document.getElementById('countWhiteDetail');
  const countVerdict = document.getElementById('countVerdict');
  const agreeBlackPill = document.getElementById('agreeBlackPill');
  const agreeWhitePill = document.getElementById('agreeWhitePill');
  const countingActions = document.getElementById('countingActions');
  const cancelCountingBtn = document.getElementById('cancelCountingBtn');
  const confirmCountingBtn = document.getElementById('confirmCountingBtn');

  const replayBar = document.getElementById('replayBar');
  const replayTitle = document.getElementById('replayTitle');
  const replayMeta = document.getElementById('replayMeta');
  const replayCaps = document.getElementById('replayCaps');
  const closeReplayBtn = document.getElementById('closeReplayBtn');
  const replaySlider = document.getElementById('replaySlider');
  const replayCounter = document.getElementById('replayCounter');
  const repFirstBtn = document.getElementById('repFirstBtn');
  const repBack10Btn = document.getElementById('repBack10Btn');
  const repPrevBtn = document.getElementById('repPrevBtn');
  const repNextBtn = document.getElementById('repNextBtn');
  const repFwd10Btn = document.getElementById('repFwd10Btn');
  const repLastBtn = document.getElementById('repLastBtn');
  const replayNumbersBtn = document.getElementById('replayNumbersBtn');

  // Overlays
  const profileOverlay = document.getElementById('profileOverlay');
  const closeProfileBtn = document.getElementById('closeProfileBtn');
  const profileList = document.getElementById('profileList');
  const addPlayerForm = document.getElementById('addPlayerForm');
  const newPlayerInput = document.getElementById('newPlayerInput');

  const createRoomOverlay = document.getElementById('createRoomOverlay');
  const closeCreateRoomBtn = document.getElementById('closeCreateRoomBtn');
  const opponentGrid = document.getElementById('opponentGrid');
  const noOpponentHint = document.getElementById('noOpponentHint');
  const handicapGrid = document.getElementById('handicapGrid');
  const whitePicker = document.getElementById('whitePicker');
  const whiteOpponentBtn = document.getElementById('whiteOpponentBtn');
  const whiteMeBtn = document.getElementById('whiteMeBtn');
  const playModePicker = document.getElementById('playModePicker');
  const createRoomSubmitBtn = document.getElementById('createRoomSubmitBtn');

  const roomMenuOverlay = document.getElementById('roomMenuOverlay');
  const roomMenuTitle = document.getElementById('roomMenuTitle');
  const closeRoomMenuBtn = document.getElementById('closeRoomMenuBtn');
  const roomMenuMeta = document.getElementById('roomMenuMeta');
  const spectatorsInfo = document.getElementById('spectatorsInfo');
  const copyRoomLinkBtn = document.getElementById('copyRoomLinkBtn');
  const requestCountingBtn = document.getElementById('requestCountingBtn');
  const countingOfflineHint = document.getElementById('countingOfflineHint');
  const resignBtn = document.getElementById('resignBtn');
  const deleteRoomBtn = document.getElementById('deleteRoomBtn');
  const menuBackLobbyBtn = document.getElementById('menuBackLobbyBtn');
  const menuRecordsBtn = document.getElementById('menuRecordsBtn');
  const menuSwitchProfileBtn = document.getElementById('menuSwitchProfileBtn');
  const menuResumeBtn = document.getElementById('menuResumeBtn');

  const countingRequestOverlay = document.getElementById('countingRequestOverlay');
  const countingReqTitle = document.getElementById('countingReqTitle');
  const countingReqMsg = document.getElementById('countingReqMsg');
  const countingReqActions = document.getElementById('countingReqActions');

  const resignWinAlertOverlay = document.getElementById('resignWinAlertOverlay');
  const resignAlertTitle = document.getElementById('resignAlertTitle');
  const resignAlertMeta = document.getElementById('resignAlertMeta');
  const resignAlertOkBtn = document.getElementById('resignAlertOkBtn');

  const finishedOverlay = document.getElementById('finishedOverlay');
  const finishedTitle = document.getElementById('finishedTitle');
  const finishedMeta = document.getElementById('finishedMeta');
  const finishedBlackName = document.getElementById('finishedBlackName');
  const finishedBlackTime = document.getElementById('finishedBlackTime');
  const finishedWhiteName = document.getElementById('finishedWhiteName');
  const finishedWhiteTime = document.getElementById('finishedWhiteTime');
  const finishedScoreBreakdown = document.getElementById('finishedScoreBreakdown');
  const finishedReplayBtn = document.getElementById('finishedReplayBtn');
  const finishedLobbyBtn = document.getElementById('finishedLobbyBtn');
  const finishedRecordsBtn = document.getElementById('finishedRecordsBtn');

  const recordsOverlay = document.getElementById('recordsOverlay');
  const closeRecordsBtn = document.getElementById('closeRecordsBtn');
  const filterAllBtn = document.getElementById('filterAllBtn');
  const filterMineBtn = document.getElementById('filterMineBtn');
  const recordsPlayerFilter = document.getElementById('recordsPlayerFilter');
  const sumLabel1 = document.getElementById('sumLabel1');
  const sumVal1 = document.getElementById('sumVal1');
  const sumLabel2 = document.getElementById('sumLabel2');
  const sumVal2 = document.getElementById('sumVal2');
  const sumLabel3 = document.getElementById('sumLabel3');
  const sumVal3 = document.getElementById('sumVal3');
  const recordsList = document.getElementById('recordsList');
  const emptyRecordsMsg = document.getElementById('emptyRecordsMsg');

  const confirmOverlay = document.getElementById('confirmOverlay');
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmMsg = document.getElementById('confirmMsg');
  const confirmCancelBtn = document.getElementById('confirmCancelBtn');
  const confirmOkBtn = document.getElementById('confirmOkBtn');

  const toastEl = document.getElementById('toast');

  // App state
  let players = [];
  let currentPlayer = loadSavedProfile(); // { id, name } | null
  let activeRooms = [];
  let viewMode = 'lobby'; // 'lobby' | 'room' | 'replay'
  let pendingRoomNumber = parseRoomQueryParam();

  // Lobby WS
  let lobbyWs = null;
  let lobbyReconnectTimer = null;
  let lobbyPingTimer = null;

  // Room WS & state
  let roomNumber = null;
  let roomWs = null;
  let roomReconnectTimer = null;
  let roomPingTimer = null;
  let roomState = null;
  let onlinePlayerIds = [];
  let spectators = [];
  let coachAnalysis = null;
  let serverClockOffsetMs = 0;
  let coachToggleOn = false;
  let coachWatchSent = false;

  // Create-room draft state
  let draftOpponentId = null;
  let draftHandicap = 0;
  let draftWhiteSide = 'opponent'; // 'opponent' | 'me'
  let draftPlayMode = 'remote';

  // Alerts queue
  let alertQueue = [];
  let activeAlert = null;

  // Records state
  let recordsFilterMode = 'all'; // 'all' | 'mine' | 'player'
  let recordsFilterPlayerId = null;

  // Replay state
  let replayGame = null;
  let replayStep = 0;
  let replayShowNumbers = false;
  let replayReturnTo = 'lobby'; // 'lobby' | 'room'
  let replaySnapshot = null;

  // Confirm dialog callback
  let confirmCallback = null;

  // Toast timer
  let toastTimer = null;

  // Board layout
  let boardCssSize = 0;
  let padding = 0;
  let cellSize = 0;
  let stoneRadius = 0;
  let dpr = 1;
  let woodCanvas = document.createElement('canvas');

  // Pointer preview
  let activePointerId = null;
  let previewPos = null;

  // Audio
  let audioCtx = null;

  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && Number.isInteger(Number(obj.id)) && typeof obj.name === 'string' && obj.name.trim()) {
        return { id: Number(obj.id), name: obj.name.trim() };
      }
    } catch {}
    return null;
  }

  function saveProfile(player) {
    currentPlayer = player ? { id: Number(player.id), name: String(player.name) } : null;
    if (currentPlayer) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(currentPlayer));
    } else {
      localStorage.removeItem(PROFILE_KEY);
    }
    updateProfileUI();
  }

  function isCoachUnlocked() {
    try {
      return localStorage.getItem(COACH_FLAG_KEY) === 'true';
    } catch {
      return false;
    }
  }

  function parseRoomQueryParam() {
    const raw = new URLSearchParams(location.search).get('room');
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  function idx(x, y) {
    return y * SIZE + x;
  }

  function inBounds(x, y) {
    return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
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

  function formatDateTimeShort(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}.${day} ${hh}:${mm}`;
  }

  function showToast(msg, ms = 2400) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, ms);
  }

  function openConfirm({ title, message, okText = '확인', isDanger = true, onConfirm }) {
    confirmTitle.textContent = title;
    confirmMsg.textContent = message;
    confirmOkBtn.textContent = okText;
    confirmOkBtn.className = `count-btn ${isDanger ? 'danger-fill' : 'primary'}`;
    confirmCallback = onConfirm;
    confirmOverlay.classList.remove('hidden');
  }

  function closeConfirm() {
    confirmCallback = null;
    confirmOverlay.classList.add('hidden');
  }

  function triggerShake() {
    boardFrame.classList.remove('shake');
    void boardFrame.offsetWidth;
    boardFrame.classList.add('shake');
  }

  function playStoneSound(colorForSound = BLACK, capturedCount = 0) {
    try {
      if (!audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      const baseFreq = colorForSound === BLACK ? 185 : 225;
      osc.frequency.setValueAtTime(baseFreq * 2.1, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.045);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.3, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.085);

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

  function computeTerritoryAndScore(boardArr, handicap, baseCaptures, deadStonesArr, blackPlayer, whitePlayer) {
    const clean = new Uint8Array(boardArr);
    const deadSet = new Set(Array.isArray(deadStonesArr) ? deadStonesArr : []);
    let deadWhiteOnBoard = 0;
    let deadBlackOnBoard = 0;

    for (const i of deadSet) {
      if (clean[i] === WHITE) {
        deadWhiteOnBoard++;
        clean[i] = EMPTY;
      } else if (clean[i] === BLACK) {
        deadBlackOnBoard++;
        clean[i] = EMPTY;
      }
    }

    const territory = new Uint8Array(SIZE * SIZE);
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

    const komi = Number(handicap) >= 2 ? 0.5 : 6.5;
    const byBlack = Number(baseCaptures?.byBlack) || 0;
    const byWhite = Number(baseCaptures?.byWhite) || 0;
    const blackTotal = blackTerritory + byBlack + deadWhiteOnBoard;
    const whiteTotal = whiteTerritory + byWhite + deadBlackOnBoard + komi;
    const diff = whiteTotal - blackTotal;
    const winnerColor = diff > 0 ? WHITE : BLACK;
    const winnerName = winnerColor === WHITE ? (whitePlayer?.name || '백') : (blackPlayer?.name || '흑');
    const diffText = `${Math.abs(diff).toFixed(1).replace(/\.0$/, '')}집`;

    return {
      territory,
      blackTerritory,
      whiteTerritory,
      deadWhiteOnBoard,
      deadBlackOnBoard,
      byBlack,
      byWhite,
      komi,
      blackTotal,
      whiteTotal,
      winnerColor,
      winnerName,
      diffText,
    };
  }

  function buildReplaySnapshot(game, step) {
    const board = new Uint8Array(SIZE * SIZE);
    const moveNumAt = new Int16Array(SIZE * SIZE);
    const h = Number(game.handicap) || 0;
    for (const [x, y] of HANDICAP_POINTS[h] || []) {
      board[idx(x, y)] = BLACK;
    }

    let byBlack = 0;
    let byWhite = 0;
    let lastMove = null;
    const moves = Array.isArray(game.moves) ? game.moves : [];
    const limit = Math.max(0, Math.min(moves.length, step));

    for (let mIdx = 0; mIdx < limit; mIdx++) {
      const m = moves[mIdx];
      if (!inBounds(m.x, m.y)) continue;
      const color = m.c === WHITE ? WHITE : BLACK;
      const opp = color === BLACK ? WHITE : BLACK;
      const ci = idx(m.x, m.y);
      board[ci] = color;
      moveNumAt[ci] = mIdx + 1;
      lastMove = { x: m.x, y: m.y };

      for (const [dx, dy] of DIRS) {
        const nx = m.x + dx;
        const ny = m.y + dy;
        if (!inBounds(nx, ny) || board[idx(nx, ny)] !== opp) continue;
        const grp = getGroupAndLiberties(board, nx, ny);
        if (grp.liberties === 0) {
          for (const [sx, sy] of grp.stones) {
            const si = idx(sx, sy);
            board[si] = EMPTY;
            moveNumAt[si] = 0;
            if (color === BLACK) byBlack++;
            else byWhite++;
          }
        }
      }
    }

    return { board, moveNumAt, byBlack, byWhite, lastMove, step: limit, total: moves.length };
  }

  function myRoleInRoom() {
    if (!currentPlayer || !roomState) return 'spectator';
    if (currentPlayer.id === roomState.blackPlayer?.id) return 'black';
    if (currentPlayer.id === roomState.whitePlayer?.id) return 'white';
    return 'spectator';
  }

  function isParticipantInRoom() {
    const r = myRoleInRoom();
    return r === 'black' || r === 'white';
  }

  function isBothPlayersOnline() {
    if (!roomState) return false;
    return (
      onlinePlayerIds.includes(roomState.blackPlayer?.id) &&
      onlinePlayerIds.includes(roomState.whitePlayer?.id)
    );
  }

  function canLocalPlayerMove() {
    if (viewMode !== 'room' || !roomState) return false;
    if (roomState.status !== 'playing' || roomState.counting) return false;
    if (!isParticipantInRoom()) return false;
    if (roomState.playMode === 'local') return true;
    return currentPlayer?.id === roomState.turnPlayerId;
  }

  function canLocalPlayerUndo() {
    if (viewMode !== 'room' || !roomState) return false;
    if (roomState.status !== 'playing' || roomState.counting || !roomState.canUndo) return false;
    if (!isParticipantInRoom()) return false;
    if (roomState.playMode === 'local') return true;
    const moves = roomState.moves || [];
    if (moves.length === 0) return false;
    const lastColor = moves[moves.length - 1].c;
    const lastMoverId = lastColor === WHITE ? roomState.whitePlayer.id : roomState.blackPlayer.id;
    return currentPlayer?.id === lastMoverId;
  }

  function getElapsedMsForColor(colorKey) {
    if (!roomState) return 0;
    let total = Number(roomState.timeMs?.[colorKey]) || 0;
    const turnKey = roomState.turn === WHITE ? 'white' : 'black';
    if (roomState.status === 'playing' && !roomState.counting && roomState.turnStartedAt && turnKey === colorKey) {
      const now = Date.now() + serverClockOffsetMs;
      total += Math.max(0, now - roomState.turnStartedAt);
    }
    return total;
  }

  function updateClockDisplay() {
    if (viewMode !== 'room' || !roomState) return;
    hudBlackTime.textContent = formatDuration(Math.floor(getElapsedMsForColor('black') / 1000));
    hudWhiteTime.textContent = formatDuration(Math.floor(getElapsedMsForColor('white') / 1000));
  }

  function updateProfileUI() {
    lobbyProfileName.textContent = currentPlayer ? currentPlayer.name : '이름 선택';
    renderProfileList();
    renderRecordsPlayerFilter();
    renderRoomsList();
    if (viewMode === 'room') {
      updateRoomHud();
      updateRoomMenuUI();
      updateCountingUI();
    }
  }

  // ==================== API HELPERS ====================
  async function fetchPlayers() {
    const res = await fetch('/api/players', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    players = Array.isArray(data.players) ? data.players : [];
    renderProfileList();
    renderRecordsPlayerFilter();
  }

  async function fetchRooms() {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    activeRooms = Array.isArray(data.rooms) ? data.rooms : [];
    renderRoomsList();
  }

  async function checkAlerts() {
    if (!currentPlayer) return;
    try {
      const res = await fetch(`/api/alerts?playerId=${currentPlayer.id}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const incoming = Array.isArray(data.alerts) ? data.alerts : [];
      const seenIds = new Set([
        ...(activeAlert ? [activeAlert.id] : []),
        ...alertQueue.map((a) => a.id),
      ]);
      for (const a of incoming) {
        if (!seenIds.has(a.id)) alertQueue.push(a);
      }
      showNextAlert();
    } catch {}
  }

  function showNextAlert() {
    if (activeAlert || alertQueue.length === 0) return;
    activeAlert = alertQueue.shift();
    resignAlertTitle.textContent = `${activeAlert.resigned_by_name || '상대방'}님이 불계패했습니다`;
    const parts = [];
    if (activeAlert.room_number) parts.push(`#${activeAlert.room_number}번 방`);
    parts.push(formatHandicap(activeAlert.handicap));
    if (activeAlert.moves_count > 0) parts.push(`${activeAlert.moves_count}수`);
    resignAlertMeta.textContent = parts.join(' · ');
    resignWinAlertOverlay.classList.remove('hidden');
  }

  async function ackCurrentAlert() {
    if (!activeAlert || !currentPlayer) {
      resignWinAlertOverlay.classList.add('hidden');
      activeAlert = null;
      return;
    }
    const alert = activeAlert;
    activeAlert = null;
    resignWinAlertOverlay.classList.add('hidden');
    try {
      await fetch(`/api/games/${alert.id}/ack`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playerId: currentPlayer.id }),
      });
    } catch {}

    if (alertQueue.length > 0) {
      showNextAlert();
    } else if (viewMode === 'room' && roomState?.status === 'finished' && roomState?.lastResult?.gameId === alert.id) {
      showFinishedOverlay();
    }
  }

  // ==================== LOBBY WEBSOCKET ====================
  function connectLobbyWs() {
    clearTimeout(lobbyReconnectTimer);
    clearInterval(lobbyPingTimer);
    if (lobbyWs) {
      try { lobbyWs.close(); } catch {}
      lobbyWs = null;
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      lobbyWs = new WebSocket(`${proto}//${location.host}/api/lobby/ws`);
    } catch {
      lobbyConnDot.classList.remove('connected');
      return;
    }

    lobbyWs.addEventListener('open', () => {
      lobbyConnDot.classList.add('connected');
      lobbyPingTimer = setInterval(() => {
        if (lobbyWs && lobbyWs.readyState === WebSocket.OPEN) {
          lobbyWs.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    });

    lobbyWs.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (typeof msg.serverNow === 'number') {
        serverClockOffsetMs = msg.serverNow - Date.now();
      }
      if (msg.type === 'lobby_update') {
        if (msg.event === 'player_created') {
          fetchPlayers();
        } else {
          fetchRooms();
        }
        if (msg.event === 'room_resigned' && currentPlayer && Number(msg.winnerId) === currentPlayer.id) {
          checkAlerts();
        }
      }
    });

    lobbyWs.addEventListener('close', () => {
      clearInterval(lobbyPingTimer);
      lobbyConnDot.classList.remove('connected');
      lobbyReconnectTimer = setTimeout(connectLobbyWs, 3000);
    });
  }

  // ==================== ROOM WEBSOCKET ====================
  function disconnectRoomWs() {
    clearTimeout(roomReconnectTimer);
    clearInterval(roomPingTimer);
    coachWatchSent = false;
    if (roomWs) {
      try { roomWs.close(); } catch {}
      roomWs = null;
    }
  }

  function sendRoomMsg(payload) {
    if (roomWs && roomWs.readyState === WebSocket.OPEN) {
      roomWs.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  function enterRoom(targetRoomNum) {
    const num = Number(targetRoomNum);
    if (!Number.isInteger(num) || num <= 0) return;
    disconnectRoomWs();
    roomNumber = num;
    roomState = null;
    onlinePlayerIds = [];
    spectators = [];
    coachAnalysis = null;
    coachToggleOn = false;
    previewPos = null;
    viewMode = 'room';

    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    replayBar.classList.add('hidden');
    countingBar.classList.add('hidden');
    hud.classList.remove('hidden');
    finishedOverlay.classList.add('hidden');
    roomMenuOverlay.classList.add('hidden');
    countingRequestOverlay.classList.add('hidden');

    history.replaceState(null, '', `/?room=${num}`);
    hudRoomNumber.textContent = `#${num}`;
    resize();
    connectRoomWs(num);
  }

  function exitToLobby() {
    disconnectRoomWs();
    roomNumber = null;
    roomState = null;
    replayGame = null;
    replaySnapshot = null;
    onlinePlayerIds = [];
    spectators = [];
    coachAnalysis = null;
    coachToggleOn = false;
    viewMode = 'lobby';

    gameView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    countingBar.classList.add('hidden');
    replayBar.classList.add('hidden');
    roomMenuOverlay.classList.add('hidden');
    countingRequestOverlay.classList.add('hidden');
    finishedOverlay.classList.add('hidden');

    history.replaceState(null, '', '/');
    fetchRooms();
    checkAlerts();
  }

  function connectRoomWs(num) {
    clearTimeout(roomReconnectTimer);
    clearInterval(roomPingTimer);
    if (roomNumber !== num) return;

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      roomWs = new WebSocket(`${proto}//${location.host}/api/rooms/${num}/ws`);
    } catch {
      return;
    }

    roomWs.addEventListener('open', () => {
      if (currentPlayer) {
        coachWatchSent = isCoachUnlocked();
        sendRoomMsg({
          type: 'join',
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          coachWatch: coachWatchSent,
        });
      }
      roomPingTimer = setInterval(() => {
        sendRoomMsg({ type: 'ping' });
      }, 25000);
    });

    roomWs.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      if (typeof msg.serverNow === 'number') {
        serverClockOffsetMs = msg.serverNow - Date.now();
      }

      if (msg.type === 'room_deleted') {
        showToast(msg.roomNumber ? `#${msg.roomNumber}번 방이 삭제되었습니다.` : '존재하지 않거나 삭제된 방입니다.');
        exitToLobby();
        return;
      }

      if (msg.type === 'rejected') {
        triggerShake();
        if (msg.message) showToast(msg.message);
        return;
      }

      if (msg.type === 'pong') {
        if (Array.isArray(msg.onlinePlayerIds)) onlinePlayerIds = msg.onlinePlayerIds;
        if (Array.isArray(msg.spectators)) spectators = msg.spectators;
        if (viewMode === 'room') {
          updateRoomHud();
          updateRoomMenuUI();
        }
        return;
      }

      if (msg.coachAnalysis !== undefined) {
        coachAnalysis = msg.coachAnalysis;
      }
      if (Array.isArray(msg.onlinePlayerIds)) onlinePlayerIds = msg.onlinePlayerIds;
      if (Array.isArray(msg.spectators)) spectators = msg.spectators;

      if (msg.state) {
        const prevCountingPhase = roomState?.counting?.phase || null;
        roomState = msg.state;
        const nextCountingPhase = roomState?.counting?.phase || null;

        if (msg.event === 'move') {
          playStoneSound(msg.color || roomState.turn, Number(msg.capturedCount) || 0);
        } else if (msg.event === 'counting_rejected') {
          showToast(`${msg.byName || '상대방'}님이 계가 요청을 거절했습니다.`);
        } else if (msg.event === 'counting_cancelled') {
          showToast(`${msg.byName || '상대방'}님이 계가를 취소했습니다.`);
        } else if (msg.event === 'counting_confirmed_one') {
          showToast(`${msg.byName || '상대방'}님이 계가 결과에 동의했습니다.`);
        }

        if (roomState.status === 'finished' && viewMode === 'room') {
          countingBar.classList.add('hidden');
          countingRequestOverlay.classList.add('hidden');
          roomMenuOverlay.classList.add('hidden');
          const res = roomState.lastResult;
          if (res && res.finishType === 'resign' && currentPlayer && res.winnerId === currentPlayer.id && !res.winnerAck) {
            checkAlerts();
          } else if (res) {
            showFinishedOverlay();
          }
        }

        if (prevCountingPhase !== nextCountingPhase) {
          resize();
        }
      }

      if (viewMode === 'room') {
        updateRoomHud();
        updateRoomMenuUI();
        updateCountingUI();
        render();
      }
    });

    roomWs.addEventListener('close', () => {
      clearInterval(roomPingTimer);
      if (viewMode === 'room' && roomNumber === num) {
        roomReconnectTimer = setTimeout(() => connectRoomWs(num), 3000);
      }
    });
  }

  // ==================== UI RENDERERS ====================
  function renderProfileList() {
    profileList.innerHTML = '';
    for (const p of players) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `profile-btn${currentPlayer && currentPlayer.id === p.id ? ' active' : ''}`;
      btn.textContent = p.name;
      btn.addEventListener('click', () => {
        saveProfile(p);
        profileOverlay.classList.add('hidden');
        closeProfileBtn.classList.remove('hidden');
        if (viewMode === 'room' && roomNumber) {
          sendRoomMsg({
            type: 'join',
            playerId: p.id,
            playerName: p.name,
            coachWatch: isCoachUnlocked(),
          });
        }
        checkAlerts();
        if (pendingRoomNumber) {
          const rn = pendingRoomNumber;
          pendingRoomNumber = null;
          enterRoom(rn);
        }
      });
      profileList.appendChild(btn);
    }
  }

  function openProfileModal(canClose = true) {
    closeProfileBtn.classList.toggle('hidden', !canClose || !currentPlayer);
    renderProfileList();
    profileOverlay.classList.remove('hidden');
  }

  function renderRoomsList() {
    roomsCountBadge.textContent = String(activeRooms.length);
    roomsList.innerHTML = '';
    emptyRoomsMsg.classList.toggle('hidden', activeRooms.length > 0);

    for (const r of activeRooms) {
      const isBlack = currentPlayer && currentPlayer.id === r.black_player_id;
      const isWhite = currentPlayer && currentPlayer.id === r.white_player_id;
      const isParticipant = isBlack || isWhite;
      const turnColor = Number(r.turn) === WHITE ? WHITE : BLACK;
      const isMyTurn = isParticipant && (r.play_mode === 'local' || (turnColor === BLACK ? isBlack : isWhite));

      const card = document.createElement('div');
      card.className = `room-card${isMyTurn ? ' my-turn' : ''}`;
      card.addEventListener('click', () => enterRoom(r.room_number));

      const numBox = document.createElement('div');
      numBox.className = 'room-num-box';
      numBox.innerHTML = `<strong>#${r.room_number}</strong><small>${r.moves_count}수</small>`;

      const body = document.createElement('div');
      body.className = 'room-card-body';

      const matchup = document.createElement('div');
      matchup.className = 'room-matchup';

      const bChip = document.createElement('span');
      bChip.className = `room-player-chip${turnColor === BLACK ? ' turn' : ''}`;
      bChip.innerHTML = `<span class="mini-stone black"></span>${escapeHtml(r.black_player_name)}`;

      const vs = document.createElement('span');
      vs.className = 'vs-dot';
      vs.textContent = 'vs';

      const wChip = document.createElement('span');
      wChip.className = `room-player-chip${turnColor === WHITE ? ' turn' : ''}`;
      wChip.innerHTML = `<span class="mini-stone white"></span>${escapeHtml(r.white_player_name)}`;

      matchup.append(bChip, vs, wChip);

      const meta = document.createElement('div');
      meta.className = 'room-meta-row';

      const rolePill = document.createElement('span');
      if (isMyTurn) {
        rolePill.className = 'role-pill my-turn';
        rolePill.textContent = '내 차례';
      } else if (isParticipant) {
        rolePill.className = 'role-pill playing';
        rolePill.textContent = '대국 중';
      } else {
        rolePill.className = 'role-pill spectate';
        rolePill.textContent = '관전';
      }

      const modeText = r.play_mode === 'local' ? '마주보기' : '원격';
      const infoText = document.createElement('span');
      infoText.textContent = `${formatHandicap(r.handicap)} · ${modeText} · ${formatDate(r.created_at)}`;
      meta.append(rolePill, infoText);

      body.append(matchup, meta);

      const actions = document.createElement('div');
      actions.className = 'room-card-actions';

      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'card-action-btn';
      linkBtn.textContent = '링크';
      linkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyRoomLink(r.room_number);
      });
      actions.appendChild(linkBtn);

      if (isParticipant) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'card-action-btn del';
        delBtn.textContent = '지우기';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          confirmDeleteRoom(r.room_number);
        });
        actions.appendChild(delBtn);
      }

      card.append(numBox, body, actions);
      roomsList.appendChild(card);
    }
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function copyRoomLink(num) {
    const url = `${location.origin}/?room=${num}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showToast(`#${num}번 방 링크가 복사되었습니다.`))
        .catch(() => showToast(url, 4000));
    } else {
      showToast(url, 4000);
    }
  }

  function confirmDeleteRoom(num) {
    if (!currentPlayer) return;
    openConfirm({
      title: `#${num}번 방 삭제`,
      message: `진행 중인 #${num}번 대국 방을 완전히 삭제할까요? (복구할 수 없습니다.)`,
      okText: '지우기',
      isDanger: true,
      onConfirm: async () => {
        const res = await fetch(`/api/rooms/${num}?playerId=${currentPlayer.id}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || '방을 지우지 못했습니다.');
          return;
        }
        showToast(`#${num}번 방을 삭제했습니다.`);
        if (viewMode === 'room' && roomNumber === num) {
          exitToLobby();
        } else {
          fetchRooms();
        }
      },
    });
  }

  function openCreateRoomModal() {
    if (!currentPlayer) {
      openProfileModal(false);
      return;
    }
    const others = players.filter((p) => p.id !== currentPlayer.id);
    if (!others.some((p) => p.id === draftOpponentId)) {
      draftOpponentId = others[0]?.id ?? null;
    }
    renderCreateRoomControls(others);
    createRoomOverlay.classList.remove('hidden');
  }

  function renderCreateRoomControls(others = players.filter((p) => p.id !== currentPlayer?.id)) {
    opponentGrid.innerHTML = '';
    noOpponentHint.classList.toggle('hidden', others.length > 0);
    createRoomSubmitBtn.disabled = others.length === 0 || !draftOpponentId;

    for (const p of others) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opp-btn${draftOpponentId === p.id ? ' active' : ''}`;
      btn.textContent = p.name;
      btn.addEventListener('click', () => {
        draftOpponentId = p.id;
        renderCreateRoomControls(others);
      });
      opponentGrid.appendChild(btn);
    }

    const oppObj = others.find((p) => p.id === draftOpponentId);
    whiteOpponentBtn.textContent = oppObj ? `${oppObj.name} (백)` : '상대';
    whiteMeBtn.textContent = currentPlayer ? `${currentPlayer.name} (백)` : '나';
    whiteOpponentBtn.classList.toggle('active', draftWhiteSide === 'opponent');
    whiteMeBtn.classList.toggle('active', draftWhiteSide === 'me');

    for (const btn of handicapGrid.querySelectorAll('.handicap-btn')) {
      btn.classList.toggle('active', Number(btn.dataset.handicap) === draftHandicap);
    }
    for (const btn of playModePicker.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.mode === draftPlayMode);
    }
  }

  async function submitCreateRoom() {
    if (!currentPlayer || !draftOpponentId) return;
    const blackPlayerId = draftWhiteSide === 'me' ? draftOpponentId : currentPlayer.id;
    const whitePlayerId = draftWhiteSide === 'me' ? currentPlayer.id : draftOpponentId;

    createRoomSubmitBtn.disabled = true;
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          blackPlayerId,
          whitePlayerId,
          handicap: draftHandicap,
          playMode: draftPlayMode,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || '방을 만들지 못했습니다.');
        return;
      }
      const data = await res.json();
      createRoomOverlay.classList.add('hidden');
      if (data.room?.room_number) {
        enterRoom(data.room.room_number);
      }
    } finally {
      createRoomSubmitBtn.disabled = false;
    }
  }

  function isCoachAnalysisFresh() {
    if (!coachAnalysis || !roomState) return false;
    return (
      coachAnalysis.movesCount === roomState.movesCount &&
      coachAnalysis.handicap === roomState.handicap
    );
  }

  function updateCoachHud() {
    const unlocked = isCoachUnlocked() && viewMode === 'room' && roomState?.status === 'playing';
    coachToggleBtn.classList.toggle('hidden', !unlocked);
    coachToggleBtn.classList.toggle('active', unlocked && coachToggleOn);

    if (unlocked && !coachWatchSent) {
      coachWatchSent = true;
      sendRoomMsg({ type: 'coach_watch', enabled: true });
    }

    const showScore = unlocked && coachToggleOn;
    hudCoachScore.classList.toggle('hidden', !showScore);
    if (!showScore) return;

    if (isCoachAnalysisFresh() && typeof coachAnalysis.scoreLeadBlack === 'number') {
      const sl = coachAnalysis.scoreLeadBlack;
      hudCoachScore.classList.toggle('white-lead', sl < -0.05);
      if (Math.abs(sl) < 0.05) {
        hudCoachScoreText.textContent = '0.0집 호각';
      } else if (sl > 0) {
        hudCoachScoreText.textContent = `흑 +${sl.toFixed(1)}집`;
      } else {
        hudCoachScoreText.textContent = `백 +${Math.abs(sl).toFixed(1)}집`;
      }
    } else {
      hudCoachScore.classList.remove('white-lead');
      hudCoachScoreText.textContent = '분석 중…';
    }
  }

  function toggleCoach() {
    if (!isCoachUnlocked() || viewMode !== 'room' || roomState?.status !== 'playing') return;
    coachToggleOn = !coachToggleOn;
    if (!coachWatchSent) {
      coachWatchSent = true;
      sendRoomMsg({ type: 'coach_watch', enabled: true });
    }
    updateCoachHud();
    resize();
    render();
  }

  function updateRoomHud() {
    if (viewMode === 'replay' && replayGame && replaySnapshot) {
      hudRoomNumber.textContent = replayGame.room_number ? `#${replayGame.room_number}` : '기보';
      hudModePill.textContent = '기보';
      hudModePill.classList.remove('hidden');

      hudBlackName.textContent = replayGame.black_player_name;
      hudWhiteName.textContent = replayGame.white_player_name;
      hudBlack.classList.remove('active');
      hudWhite.classList.remove('active');
      hudBlackDot.classList.remove('online');
      hudWhiteDot.classList.remove('online');
      hudBlackTime.textContent = formatDuration(replayGame.black_seconds || 0);
      hudWhiteTime.textContent = formatDuration(replayGame.white_seconds || 0);
      hudBlackCap.textContent = `사석 ${replaySnapshot.byBlack}`;
      hudWhiteCap.textContent = `사석 ${replaySnapshot.byWhite}`;
      undoBtn.classList.add('hidden');
      menuBtn.classList.add('hidden');
      coachToggleBtn.classList.add('hidden');
      hudCoachScore.classList.add('hidden');
      return;
    }

    if (!roomState) return;
    hudRoomNumber.textContent = `#${roomState.roomNumber}`;
    const role = myRoleInRoom();
    if (role === 'spectator') {
      hudModePill.textContent = '관전';
      hudModePill.classList.remove('hidden');
    } else if (roomState.playMode === 'local') {
      hudModePill.textContent = '마주보기';
      hudModePill.classList.remove('hidden');
    } else {
      hudModePill.classList.add('hidden');
    }

    hudBlackName.textContent = roomState.blackPlayer.name;
    hudWhiteName.textContent = roomState.whitePlayer.name;
    hudBlackDot.classList.toggle('online', onlinePlayerIds.includes(roomState.blackPlayer.id));
    hudWhiteDot.classList.toggle('online', onlinePlayerIds.includes(roomState.whitePlayer.id));

    const active = roomState.status === 'playing' && !roomState.counting;
    hudBlack.classList.toggle('active', active && roomState.turn === BLACK);
    hudWhite.classList.toggle('active', active && roomState.turn === WHITE);

    const caps = roomState.captures || { byBlack: 0, byWhite: 0 };
    hudBlackCap.textContent = `사석 ${caps.byBlack}`;
    hudWhiteCap.textContent = `사석 ${caps.byWhite}`;

    undoBtn.classList.toggle('hidden', role === 'spectator' || roomState.status !== 'playing');
    undoBtn.disabled = !canLocalPlayerUndo();
    menuBtn.classList.remove('hidden');

    updateClockDisplay();
    updateCoachHud();
  }

  function updateRoomMenuUI() {
    if (!roomState) return;
    const role = myRoleInRoom();
    const isPlayer = role === 'black' || role === 'white';
    const isPlaying = roomState.status === 'playing';
    const modeLabel = roomState.playMode === 'local' ? '마주보기' : '원격';

    roomMenuTitle.textContent = `#${roomState.roomNumber}번 방`;
    roomMenuMeta.textContent = `${formatHandicap(roomState.handicap)} · ${modeLabel} · ● ${roomState.blackPlayer.name} vs ○ ${roomState.whitePlayer.name}`;

    if (spectators.length > 0) {
      spectatorsInfo.textContent = `관전 중: ${spectators.map((s) => s.name).join(', ')}`;
      spectatorsInfo.classList.remove('hidden');
    } else {
      spectatorsInfo.classList.add('hidden');
    }

    requestCountingBtn.classList.toggle('hidden', !(isPlayer && isPlaying));
    const canRequestCount = roomState.playMode === 'local' || isBothPlayersOnline();
    requestCountingBtn.disabled = !canRequestCount || Boolean(roomState.counting);
    countingOfflineHint.classList.toggle('hidden', !(isPlayer && isPlaying && !canRequestCount));

    resignBtn.classList.toggle('hidden', !(isPlayer && isPlaying));
    deleteRoomBtn.classList.toggle('hidden', !isPlayer);
  }

  function updateCountingUI() {
    if (viewMode !== 'room' || !roomState || !roomState.counting) {
      countingRequestOverlay.classList.add('hidden');
      countingBar.classList.add('hidden');
      hud.classList.remove('hidden');
      return;
    }

    const c = roomState.counting;
    const role = myRoleInRoom();
    const isPlayer = role === 'black' || role === 'white';

    if (c.phase === 'requested') {
      countingBar.classList.add('hidden');
      hud.classList.remove('hidden');
      countingRequestOverlay.classList.remove('hidden');
      countingReqActions.innerHTML = '';

      if (currentPlayer && c.requestedBy === currentPlayer.id) {
        countingReqTitle.textContent = '계가 요청 전송됨';
        countingReqMsg.textContent = '상대방이 계가 요청을 수락할 때까지 기다리고 있습니다.';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'count-btn secondary dark-text';
        cancelBtn.style.gridColumn = '1 / -1';
        cancelBtn.textContent = '요청 취소';
        cancelBtn.addEventListener('click', () => sendRoomMsg({ type: 'cancel_counting' }));
        countingReqActions.appendChild(cancelBtn);
      } else if (isPlayer) {
        countingReqTitle.textContent = '계가 요청이 도착했습니다';
        countingReqMsg.textContent = `${c.requestedByName || '상대방'}님이 계가를 요청했습니다. 함께 사석을 표시하고 집을 계산할까요?`;
        const rejectBtn = document.createElement('button');
        rejectBtn.type = 'button';
        rejectBtn.className = 'count-btn secondary dark-text';
        rejectBtn.textContent = '거절 (계속 두기)';
        rejectBtn.addEventListener('click', () => sendRoomMsg({ type: 'respond_counting', accept: false }));
        const acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.className = 'count-btn primary';
        acceptBtn.textContent = '수락 (계가 시작)';
        acceptBtn.addEventListener('click', () => sendRoomMsg({ type: 'respond_counting', accept: true }));
        countingReqActions.append(rejectBtn, acceptBtn);
      } else {
        countingReqTitle.textContent = '계가 요청 대기 중';
        countingReqMsg.textContent = `${c.requestedByName || '대국자'}님이 계가를 요청했습니다.`;
      }
      return;
    }

    // phase === 'marking'
    countingRequestOverlay.classList.add('hidden');
    hud.classList.add('hidden');
    countingBar.classList.remove('hidden');

    if (roomState.playMode === 'local') {
      countingTip.textContent = '죽은 돌을 눌러 표시하면 공백은 자동 계산됩니다';
    } else if (role === 'black') {
      countingTip.textContent = '내가 딴 상대(백)의 죽은 돌을 눌러 표시하세요';
    } else if (role === 'white') {
      countingTip.textContent = '내가 딴 상대(흑)의 죽은 돌을 눌러 표시하세요';
    } else {
      countingTip.textContent = '대국자들이 사석을 표시 중입니다 (관전)';
    }

    const res = computeTerritoryAndScore(
      roomState.board,
      roomState.handicap,
      roomState.captures,
      c.deadStones || [],
      roomState.blackPlayer,
      roomState.whitePlayer
    );

    countBlackLabel.textContent = `흑 (${roomState.blackPlayer.name})`;
    countWhiteLabel.textContent = `백 (${roomState.whitePlayer.name})`;
    countBlackTotal.textContent = String(res.blackTotal);
    countWhiteTotal.textContent = String(res.whiteTotal);
    countBlackDetail.textContent = `집 ${res.blackTerritory} + 포로 ${res.byBlack + res.deadWhiteOnBoard}`;
    countWhiteDetail.textContent = `집 ${res.whiteTerritory} + 포로 ${res.byWhite + res.deadBlackOnBoard} + 덤 ${res.komi}`;
    countVerdict.textContent = `${res.winnerName} ${res.diffText} 승`;

    const confirmed = Array.isArray(c.confirmedBy) ? c.confirmedBy : [];
    const bOk = confirmed.includes(roomState.blackPlayer.id);
    const wOk = confirmed.includes(roomState.whitePlayer.id);
    agreeBlackPill.textContent = `흑 ${bOk ? '동의 ✓' : '대기'}`;
    agreeBlackPill.classList.toggle('ok', bOk);
    agreeWhitePill.textContent = `백 ${wOk ? '동의 ✓' : '대기'}`;
    agreeWhitePill.classList.toggle('ok', wOk);

    countingActions.classList.toggle('hidden', !isPlayer);
    if (isPlayer) {
      const iConfirmed = currentPlayer && confirmed.includes(currentPlayer.id);
      confirmCountingBtn.textContent = roomState.playMode === 'local'
        ? '결과 저장'
        : iConfirmed
          ? '상대 동의 대기 중…'
          : '계가 완료 (동의)';
      confirmCountingBtn.disabled = roomState.playMode !== 'local' && iConfirmed;
    }
  }

  function showFinishedOverlay() {
    const res = roomState?.lastResult;
    if (!res) return;
    finishedTitle.textContent = `${res.winnerName} 승 · ${res.resultText}`;
    const parts = [formatHandicap(res.handicap), `● ${res.blackPlayer?.name || '흑'} vs ○ ${res.whitePlayer?.name || '백'}`];
    if (res.movesCount > 0) parts.push(`${res.movesCount}수`);
    finishedMeta.textContent = parts.join(' · ');

    finishedBlackName.textContent = `흑 ${res.blackPlayer?.name || ''}`;
    finishedBlackTime.textContent = formatDuration(res.blackSeconds || 0);
    finishedWhiteName.textContent = `백 ${res.whitePlayer?.name || ''}`;
    finishedWhiteTime.textContent = formatDuration(res.whiteSeconds || 0);

    if (res.scoreSummary) {
      const s = res.scoreSummary;
      finishedScoreBreakdown.textContent = `흑 ${s.blackTotal}집 (집 ${s.blackTerritory} + 포로 ${s.byBlack + s.deadWhiteOnBoard}) · 백 ${s.whiteTotal}집 (집 ${s.whiteTerritory} + 포로 ${s.byWhite + s.deadBlackOnBoard} + 덤 ${s.komi})`;
      finishedScoreBreakdown.classList.remove('hidden');
    } else {
      finishedScoreBreakdown.classList.add('hidden');
    }

    finishedReplayBtn.classList.toggle('hidden', !res.gameId);
    finishedOverlay.classList.remove('hidden');
  }

  // ==================== RECORDS & REPLAY ====================
  function renderRecordsPlayerFilter() {
    const prev = recordsPlayerFilter.value;
    recordsPlayerFilter.innerHTML = '<option value="">회원 선택…</option>';
    for (const p of players) {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = p.name;
      recordsPlayerFilter.appendChild(opt);
    }
    if (prev && players.some((p) => String(p.id) === prev)) {
      recordsPlayerFilter.value = prev;
    }
  }

  async function openRecordsModal() {
    recordsOverlay.classList.remove('hidden');
    await fetchAndRenderRecords();
  }

  async function fetchAndRenderRecords() {
    let url = '/api/games';
    let filterPid = null;
    if (recordsFilterMode === 'mine' && currentPlayer) {
      filterPid = currentPlayer.id;
      url += `?playerId=${filterPid}`;
    } else if (recordsFilterMode === 'player' && recordsFilterPlayerId) {
      filterPid = recordsFilterPlayerId;
      url += `?playerId=${filterPid}`;
    }

    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const games = Array.isArray(data.games) ? data.games : [];

    if (filterPid) {
      sumLabel1.textContent = '총 대국';
      sumVal1.textContent = String(data.summary?.total || 0);
      sumLabel2.textContent = '승';
      sumVal2.textContent = String(data.summary?.wins || 0);
      sumLabel3.textContent = '패';
      sumVal3.textContent = String(data.summary?.losses || 0);
    } else {
      const countEnds = games.filter((g) => g.finish_type === 'count').length;
      const resignEnds = games.filter((g) => g.finish_type === 'resign').length;
      sumLabel1.textContent = '총 대국';
      sumVal1.textContent = String(games.length);
      sumLabel2.textContent = '계가 종료';
      sumVal2.textContent = String(countEnds);
      sumLabel3.textContent = '불계 종료';
      sumVal3.textContent = String(resignEnds);
    }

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
      badge.className = 'winner-badge';
      badge.textContent = `${g.winner_name} 승`;

      const resText = document.createElement('span');
      resText.className = 'record-result';
      resText.textContent = g.result_text || '불계';

      top.append(badge, resText);

      const matchup = document.createElement('div');
      matchup.className = 'record-matchup';
      matchup.textContent = `● ${g.black_player_name} vs ○ ${g.white_player_name}`;

      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const parts = [formatDateTimeShort(g.played_at), formatHandicap(g.handicap)];
      if (g.room_number) parts.unshift(`#${g.room_number}`);
      if (g.moves_count > 0) parts.push(`${g.moves_count}수`);
      if (g.duration_sec > 0) parts.push(formatDuration(g.duration_sec));
      meta.textContent = parts.join(' · ');

      main.append(top, matchup, meta);

      const actions = document.createElement('div');
      actions.className = 'record-actions';

      if (g.has_replay) {
        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.className = 'replay-open-btn';
        repBtn.textContent = '기보';
        repBtn.addEventListener('click', () => enterReplay(g.id, viewMode === 'room' ? 'room' : 'lobby'));
        actions.appendChild(repBtn);
      }

      const canDelete = currentPlayer && (currentPlayer.id === g.black_player_id || currentPlayer.id === g.white_player_id);
      if (canDelete) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'record-del-btn';
        delBtn.setAttribute('aria-label', '기록 삭제');
        delBtn.textContent = '×';
        delBtn.addEventListener('click', () => {
          openConfirm({
            title: '기록 삭제',
            message: `${formatDate(g.played_at)} ${g.black_player_name} vs ${g.white_player_name} 기록을 완전히 지울까요?`,
            okText: '지우기',
            isDanger: true,
            onConfirm: async () => {
              const delRes = await fetch(`/api/games/${g.id}?playerId=${currentPlayer.id}`, { method: 'DELETE' });
              if (!delRes.ok) {
                const err = await delRes.json().catch(() => ({}));
                showToast(err.error || '삭제할 수 없습니다.');
                return;
              }
              fetchAndRenderRecords();
            },
          });
        });
        actions.appendChild(delBtn);
      }

      li.append(main, actions);
      recordsList.appendChild(li);
    }
  }

  async function enterReplay(gameId, returnTo = 'lobby') {
    const res = await fetch(`/api/games/${gameId}`, { cache: 'no-store' });
    if (!res.ok) {
      showToast('기보를 불러오지 못했습니다.');
      return;
    }
    const data = await res.json();
    if (!data.game) return;

    replayGame = data.game;
    replayReturnTo = returnTo;
    replayStep = Array.isArray(replayGame.moves) ? replayGame.moves.length : 0;
    replayShowNumbers = false;
    replayNumbersBtn.classList.remove('active');
    viewMode = 'replay';

    recordsOverlay.classList.add('hidden');
    finishedOverlay.classList.add('hidden');
    roomMenuOverlay.classList.add('hidden');
    countingBar.classList.add('hidden');
    countingRequestOverlay.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    hud.classList.add('hidden');
    replayBar.classList.remove('hidden');

    replayTitle.textContent = `${replayGame.winner_name} 승 · ${replayGame.result_text}`;
    replayMeta.textContent = `${formatHandicap(replayGame.handicap)} · ● ${replayGame.black_player_name} vs ○ ${replayGame.white_player_name}`;
    replaySlider.max = String(replayGame.moves.length);
    setReplayStep(replayStep);
    resize();
  }

  function setReplayStep(step) {
    if (!replayGame) return;
    const total = replayGame.moves.length;
    replayStep = Math.max(0, Math.min(total, step));
    replaySnapshot = buildReplaySnapshot(replayGame, replayStep);
    replaySlider.value = String(replayStep);
    replayCounter.textContent = `${replayStep} / ${total}수`;
    if (replayCaps) {
      replayCaps.textContent = `● ${replayGame.black_player_name} 사석 ${replaySnapshot.byBlack} · ○ ${replayGame.white_player_name} 사석 ${replaySnapshot.byWhite}`;
    }
    updateRoomHud();
    render();
  }

  function closeReplay() {
    replayGame = null;
    replaySnapshot = null;
    replayBar.classList.add('hidden');
    if (replayReturnTo === 'room' && roomState) {
      viewMode = 'room';
      hud.classList.remove('hidden');
      updateRoomHud();
      if (roomState.status === 'finished') showFinishedOverlay();
      resize();
      render();
    } else {
      exitToLobby();
    }
  }

  // ==================== BOARD RENDERING ====================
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

    const vig = wctx.createRadialGradient(
      pixelSize * 0.48, pixelSize * 0.44, pixelSize * 0.25,
      pixelSize * 0.5, pixelSize * 0.5, pixelSize * 0.72
    );
    vig.addColorStop(0, 'rgba(255,246,224,0.08)');
    vig.addColorStop(1, 'rgba(72,42,14,0.14)');
    wctx.fillStyle = vig;
    wctx.fillRect(0, 0, pixelSize, pixelSize);
  }

  function resize() {
    if (viewMode === 'lobby') return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isLandscape = vw >= vh;

    const isMarking = viewMode === 'room' && roomState?.counting?.phase === 'marking';
    const isReplay = viewMode === 'replay';

    const sideReserve = (isMarking || isReplay) ? 292 : 152;
    const bottomReserve = isMarking ? 256 : isReplay ? 210 : 162;

    boardCssSize = Math.max(
      250,
      Math.floor(
        isLandscape
          ? Math.min(vh - 18, vw - sideReserve)
          : Math.min(vw - 18, vh - bottomReserve)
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
    return { px: padding + x * cellSize, py: padding + y * cellSize };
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
    ctx.arc(px + stoneRadius * 0.1, py + stoneRadius * 0.15, stoneRadius * 1.01, 0, Math.PI * 2);
    ctx.fillStyle = color === BLACK ? 'rgba(20,12,5,0.42)' : 'rgba(32,20,10,0.34)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, stoneRadius, 0, Math.PI * 2);
    if (color === BLACK) {
      const g = ctx.createRadialGradient(px - stoneRadius * 0.32, py - stoneRadius * 0.34, stoneRadius * 0.08, px, py, stoneRadius);
      g.addColorStop(0, '#5a5f66');
      g.addColorStop(0.28, '#26292c');
      g.addColorStop(0.75, '#111214');
      g.addColorStop(1, '#070809');
      ctx.fillStyle = g;
    } else {
      const g = ctx.createRadialGradient(px - stoneRadius * 0.32, py - stoneRadius * 0.34, stoneRadius * 0.06, px, py, stoneRadius);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#f2efe8');
      g.addColorStop(0.86, '#dfd9cc');
      g.addColorStop(1, '#c3bbaa');
      ctx.fillStyle = g;
    }
    ctx.fill();
    if (color === WHITE) {
      ctx.lineWidth = Math.max(0.6, stoneRadius * 0.045);
      ctx.strokeStyle = 'rgba(90,72,50,0.24)';
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    if (!boardCssSize || viewMode === 'lobby') return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.drawImage(woodCanvas, 0, 0, boardCssSize, boardCssSize);

    const lineStart = padding;
    const lineEnd = padding + (SIZE - 1) * cellSize;
    ctx.strokeStyle = 'rgba(34,21,10,0.84)';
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

    // Coordinates (A-T excluding I, 1-19)
    ctx.fillStyle = 'rgba(54,34,16,0.72)';
    const coordFontSize = Math.max(9, Math.min(13, cellSize * 0.28));
    ctx.font = `600 ${coordFontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const edgeOffset = Math.max(coordFontSize * 0.72, (padding - stoneRadius) * 0.56);
    for (let i = 0; i < SIZE; i++) {
      const pos = padding + i * cellSize;
      ctx.fillText(GTP_COLS[i], pos, edgeOffset);
      ctx.fillText(GTP_COLS[i], pos, boardCssSize - edgeOffset);
      ctx.fillText(String(SIZE - i), edgeOffset, pos);
      ctx.fillText(String(SIZE - i), boardCssSize - edgeOffset, pos);
    }

    ctx.fillStyle = 'rgba(28,17,8,0.9)';
    const starR = Math.max(2.6, cellSize * 0.095);
    for (const [sx, sy] of STAR_POINTS) {
      const { px, py } = gridToPixel(sx, sy);
      ctx.beginPath();
      ctx.arc(px, py, starR, 0, Math.PI * 2);
      ctx.fill();
    }

    const activeBoard = viewMode === 'replay' ? replaySnapshot?.board : roomState?.board;
    const activeLastMove = viewMode === 'replay' ? replaySnapshot?.lastMove : roomState?.lastMove;
    const isMarking = viewMode === 'room' && roomState?.counting?.phase === 'marking';
    const deadSet = new Set(isMarking ? (roomState.counting.deadStones || []) : []);

    if (activeBoard) {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const i = idx(x, y);
          const val = activeBoard[i];
          if (val === EMPTY) continue;
          const { px, py } = gridToPixel(x, y);
          const alpha = isMarking && deadSet.has(i) ? 0.35 : 1;
          drawStone(px, py, val, alpha);

          if (viewMode === 'replay' && replayShowNumbers && replaySnapshot.moveNumAt[i] > 0) {
            const num = replaySnapshot.moveNumAt[i];
            const isLast = activeLastMove && activeLastMove.x === x && activeLastMove.y === y;
            ctx.save();
            ctx.fillStyle = isLast
              ? (val === BLACK ? '#ffbe7d' : '#d9482b')
              : (val === BLACK ? '#f6ecd9' : '#1b140d');
            const fSize = num >= 100 ? stoneRadius * 0.68 : stoneRadius * 0.84;
            ctx.font = `700 ${Math.max(8, fSize)}px -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(num), px, py + 0.5);
            ctx.restore();
          }
        }
      }

      if (isMarking) {
        const res = computeTerritoryAndScore(
          roomState.board,
          roomState.handicap,
          roomState.captures,
          roomState.counting.deadStones || [],
          roomState.blackPlayer,
          roomState.whitePlayer
        );
        const sq = Math.max(5, cellSize * 0.34);
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const i = idx(x, y);
            const { px, py } = gridToPixel(x, y);
            if (deadSet.has(i) && activeBoard[i] !== EMPTY) {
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
            } else if (res.territory[i] === BLACK) {
              ctx.fillStyle = '#141517';
              ctx.fillRect(px - sq / 2, py - sq / 2, sq, sq);
            } else if (res.territory[i] === WHITE) {
              ctx.save();
              ctx.fillStyle = '#fbfaf6';
              ctx.strokeStyle = 'rgba(30,20,10,0.55)';
              ctx.lineWidth = 1;
              ctx.fillRect(px - sq / 2, py - sq / 2, sq, sq);
              ctx.strokeRect(px - sq / 2, py - sq / 2, sq, sq);
              ctx.restore();
            }
          }
        }
      } else if (activeLastMove && !(viewMode === 'replay' && replayShowNumbers)) {
        const val = activeBoard[idx(activeLastMove.x, activeLastMove.y)];
        if (val !== EMPTY) {
          const { px, py } = gridToPixel(activeLastMove.x, activeLastMove.y);
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.25, 0, Math.PI * 2);
          ctx.fillStyle = val === BLACK ? '#ff8a4c' : '#d9482b';
          ctx.fill();
        }
      }

      // Opt-in Coach AI 1~5안 overlay (only when localStorage.coach==='true' && toggled ON)
      if (
        viewMode === 'room' &&
        isCoachUnlocked() &&
        coachToggleOn &&
        roomState?.status === 'playing' &&
        !isMarking &&
        isCoachAnalysisFresh() &&
        Array.isArray(coachAnalysis.topMoves)
      ) {
        const seen = new Set();
        let rank = 0;
        for (let i = 0; i < coachAnalysis.topMoves.length && rank < 5; i++) {
          const m = coachAnalysis.topMoves[i];
          if (!Number.isInteger(m.x) || !Number.isInteger(m.y)) continue;
          if (activeBoard[idx(m.x, m.y)] !== EMPTY) continue;
          const key = `${m.x},${m.y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rank++;
          const { px, py } = gridToPixel(m.x, m.y);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, stoneRadius * 0.88, 0, Math.PI * 2);
          ctx.fillStyle = RANK_COLORS[rank - 1] || '#c5b49f';
          ctx.globalAlpha = rank === 1 ? 0.94 : 0.84;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#1e1610';
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = '#19120c';
          ctx.font = `800 ${Math.max(10, stoneRadius * 0.9)}px -apple-system, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(rank), px, py + 0.5);
          ctx.restore();
        }
      }

      // Drag preview stone
      if (previewPos && inBounds(previewPos.x, previewPos.y) && canLocalPlayerMove()) {
        if (activeBoard[idx(previewPos.x, previewPos.y)] === EMPTY) {
          const { px, py } = gridToPixel(previewPos.x, previewPos.y);
          ctx.save();
          ctx.strokeStyle = 'rgba(217,72,43,0.52)';
          ctx.lineWidth = Math.max(1.2, cellSize * 0.04);
          ctx.beginPath();
          ctx.moveTo(lineStart, py);
          ctx.lineTo(lineEnd, py);
          ctx.moveTo(px, lineStart);
          ctx.lineTo(px, lineEnd);
          ctx.stroke();
          ctx.restore();
          drawStone(px, py, roomState.turn, 0.52);
        }
      }
    }

    ctx.restore();
  }

  // ==================== POINTER & KEYBOARD EVENTS ====================
  function anyModalOpen() {
    return (
      !profileOverlay.classList.contains('hidden') ||
      !createRoomOverlay.classList.contains('hidden') ||
      !roomMenuOverlay.classList.contains('hidden') ||
      !countingRequestOverlay.classList.contains('hidden') ||
      !resignWinAlertOverlay.classList.contains('hidden') ||
      !finishedOverlay.classList.contains('hidden') ||
      !recordsOverlay.classList.contains('hidden') ||
      !confirmOverlay.classList.contains('hidden')
    );
  }

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (viewMode !== 'room' || !roomState || anyModalOpen()) return;
    e.preventDefault();

    if (roomState.counting?.phase === 'marking') {
      const pos = pixelToGrid(e.clientX, e.clientY);
      if (!pos) return;
      const role = myRoleInRoom();
      if (role !== 'black' && role !== 'white') return;
      const stoneColor = roomState.board[idx(pos.x, pos.y)];
      if (stoneColor === EMPTY) return;
      if (roomState.playMode !== 'local') {
        if ((role === 'black' && stoneColor !== WHITE) || (role === 'white' && stoneColor !== BLACK)) {
          triggerShake();
          showToast(role === 'black'
            ? '내가 딴 상대(백)의 죽은 돌만 표시할 수 있습니다.'
            : '내가 딴 상대(흑)의 죽은 돌만 표시할 수 있습니다.');
          return;
        }
      }
      sendRoomMsg({ type: 'toggle_dead_group', x: pos.x, y: pos.y });
      return;
    }

    if (!canLocalPlayerMove()) {
      triggerShake();
      return;
    }
    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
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
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    if (pos && roomState && roomState.board[idx(pos.x, pos.y)] === EMPTY) {
      sendRoomMsg({ type: 'place_stone', x: pos.x, y: pos.y });
    }
    render();
  });

  canvas.addEventListener('pointercancel', (e) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    previewPos = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    render();
  });

  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (viewMode === 'replay') {
      if (e.key === 'ArrowLeft') setReplayStep(replayStep - 1);
      else if (e.key === 'ArrowRight') setReplayStep(replayStep + 1);
      return;
    }

    if (viewMode === 'room' && !anyModalOpen() && (e.code === 'KeyT' || e.key.toLowerCase() === 't')) {
      if (isCoachUnlocked()) toggleCoach();
    }
  });

  // ==================== BUTTON / FORM LISTENERS ====================
  lobbyProfileBtn.addEventListener('click', () => openProfileModal(true));
  closeProfileBtn.addEventListener('click', () => profileOverlay.classList.add('hidden'));
  lobbyRecordsBtn.addEventListener('click', openRecordsModal);
  openCreateRoomBtn.addEventListener('click', openCreateRoomModal);
  closeCreateRoomBtn.addEventListener('click', () => createRoomOverlay.classList.add('hidden'));

  addPlayerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = newPlayerInput.value.trim();
    if (!name) return;
    const res = await fetch('/api/players', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data.player) {
      showToast('이미 등록된 이름이어서 해당 프로필로 선택합니다.');
      saveProfile(data.player);
      newPlayerInput.value = '';
      profileOverlay.classList.add('hidden');
      closeProfileBtn.classList.remove('hidden');
      await fetchPlayers();
      checkAlerts();
      return;
    }
    if (!res.ok || !data.player) {
      showToast(data.error || '회원 추가에 실패했습니다.');
      return;
    }
    newPlayerInput.value = '';
    await fetchPlayers();
    saveProfile(data.player);
    profileOverlay.classList.add('hidden');
    closeProfileBtn.classList.remove('hidden');
    if (viewMode === 'room' && roomNumber) {
      sendRoomMsg({
        type: 'join',
        playerId: data.player.id,
        playerName: data.player.name,
        coachWatch: isCoachUnlocked(),
      });
    }
    if (pendingRoomNumber) {
      const rn = pendingRoomNumber;
      pendingRoomNumber = null;
      enterRoom(rn);
    }
  });

  handicapGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.handicap-btn');
    if (!btn) return;
    draftHandicap = Number(btn.dataset.handicap) || 0;
    renderCreateRoomControls();
  });

  whitePicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    draftWhiteSide = btn.dataset.side === 'me' ? 'me' : 'opponent';
    renderCreateRoomControls();
  });

  playModePicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    draftPlayMode = btn.dataset.mode === 'local' ? 'local' : 'remote';
    renderCreateRoomControls();
  });

  createRoomSubmitBtn.addEventListener('click', submitCreateRoom);

  backLobbyBtn.addEventListener('click', () => {
    if (viewMode === 'replay') closeReplay();
    else exitToLobby();
  });

  undoBtn.addEventListener('click', () => {
    if (!canLocalPlayerUndo()) {
      triggerShake();
      return;
    }
    sendRoomMsg({ type: 'undo' });
  });

  coachToggleBtn.addEventListener('click', toggleCoach);

  menuBtn.addEventListener('click', () => {
    if (roomState?.status === 'finished') {
      showFinishedOverlay();
      return;
    }
    updateRoomMenuUI();
    roomMenuOverlay.classList.remove('hidden');
  });

  closeRoomMenuBtn.addEventListener('click', () => roomMenuOverlay.classList.add('hidden'));
  menuResumeBtn.addEventListener('click', () => roomMenuOverlay.classList.add('hidden'));
  menuBackLobbyBtn.addEventListener('click', exitToLobby);
  menuRecordsBtn.addEventListener('click', () => {
    roomMenuOverlay.classList.add('hidden');
    openRecordsModal();
  });
  menuSwitchProfileBtn.addEventListener('click', () => {
    roomMenuOverlay.classList.add('hidden');
    openProfileModal(true);
  });
  copyRoomLinkBtn.addEventListener('click', () => {
    if (roomNumber) copyRoomLink(roomNumber);
  });

  requestCountingBtn.addEventListener('click', () => {
    roomMenuOverlay.classList.add('hidden');
    sendRoomMsg({ type: 'request_counting' });
  });

  resignBtn.addEventListener('click', () => {
    if (!roomState || !currentPlayer) return;
    roomMenuOverlay.classList.add('hidden');
    openConfirm({
      title: '불계패 선언',
      message: '정말 불계패(기권)하시겠습니까? 상대방 동의 없이 바로 대국이 종료되고 기록실에 저장됩니다.',
      okText: '불계패 선언',
      isDanger: true,
      onConfirm: () => sendRoomMsg({ type: 'resign' }),
    });
  });

  deleteRoomBtn.addEventListener('click', () => {
    roomMenuOverlay.classList.add('hidden');
    if (roomNumber) confirmDeleteRoom(roomNumber);
  });

  cancelCountingBtn.addEventListener('click', () => sendRoomMsg({ type: 'cancel_counting' }));
  confirmCountingBtn.addEventListener('click', () => sendRoomMsg({ type: 'confirm_counting' }));

  resignAlertOkBtn.addEventListener('click', ackCurrentAlert);

  finishedReplayBtn.addEventListener('click', () => {
    const gid = roomState?.lastResult?.gameId;
    if (gid) enterReplay(gid, 'room');
  });
  finishedLobbyBtn.addEventListener('click', exitToLobby);
  finishedRecordsBtn.addEventListener('click', () => {
    finishedOverlay.classList.add('hidden');
    openRecordsModal();
  });

  closeRecordsBtn.addEventListener('click', () => recordsOverlay.classList.add('hidden'));
  filterAllBtn.addEventListener('click', () => {
    recordsFilterMode = 'all';
    recordsFilterPlayerId = null;
    recordsPlayerFilter.value = '';
    filterAllBtn.classList.add('active');
    filterMineBtn.classList.remove('active');
    fetchAndRenderRecords();
  });
  filterMineBtn.addEventListener('click', () => {
    recordsFilterMode = 'mine';
    recordsFilterPlayerId = null;
    recordsPlayerFilter.value = '';
    filterMineBtn.classList.add('active');
    filterAllBtn.classList.remove('active');
    fetchAndRenderRecords();
  });
  recordsPlayerFilter.addEventListener('change', () => {
    const val = Number(recordsPlayerFilter.value);
    if (Number.isInteger(val) && val > 0) {
      recordsFilterMode = 'player';
      recordsFilterPlayerId = val;
      filterAllBtn.classList.remove('active');
      filterMineBtn.classList.remove('active');
    } else {
      recordsFilterMode = 'all';
      recordsFilterPlayerId = null;
      filterAllBtn.classList.add('active');
    }
    fetchAndRenderRecords();
  });

  // Replay controls
  closeReplayBtn.addEventListener('click', closeReplay);
  replaySlider.addEventListener('input', () => setReplayStep(Number(replaySlider.value)));
  repFirstBtn.addEventListener('click', () => setReplayStep(0));
  repBack10Btn.addEventListener('click', () => setReplayStep(replayStep - 10));
  repPrevBtn.addEventListener('click', () => setReplayStep(replayStep - 1));
  repNextBtn.addEventListener('click', () => setReplayStep(replayStep + 1));
  repFwd10Btn.addEventListener('click', () => setReplayStep(replayStep + 10));
  repLastBtn.addEventListener('click', () => setReplayStep(replayGame ? replayGame.moves.length : 0));
  replayNumbersBtn.addEventListener('click', () => {
    replayShowNumbers = !replayShowNumbers;
    replayNumbersBtn.classList.toggle('active', replayShowNumbers);
    render();
  });

  confirmCancelBtn.addEventListener('click', closeConfirm);
  confirmOkBtn.addEventListener('click', async () => {
    const fn = confirmCallback;
    closeConfirm();
    if (typeof fn === 'function') await fn();
  });

  setInterval(updateClockDisplay, 1000);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // ==================== BOOT ====================
  async function boot() {
    if (lobbyLearnFooter) {
      lobbyLearnFooter.classList.toggle('hidden', !isCoachUnlocked());
    }
    await Promise.all([fetchPlayers(), fetchRooms()]);
    connectLobbyWs();

    if (currentPlayer) {
      const matched =
        players.find((p) => p.id === currentPlayer.id) ||
        players.find((p) => p.name === currentPlayer.name);
      if (matched) {
        saveProfile(matched);
        closeProfileBtn.classList.remove('hidden');
      } else {
        saveProfile(null);
      }
    }

    if (!currentPlayer) {
      openProfileModal(false);
      return;
    }

    await checkAlerts();
    if (pendingRoomNumber) {
      const rn = pendingRoomNumber;
      pendingRoomNumber = null;
      enterRoom(rn);
    }
  }

  boot();
})();
