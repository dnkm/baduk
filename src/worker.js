/**
 * Cloudflare Worker + D1 (가족 회원 / 멀티 룸 / 평생 기록실 & 기보) + Durable Objects
 * DO Namespaces (reusing GameRoom class):
 * - 'learn': isolated single-player vs AI learning room (/api/learn/*)
 * - 'lobby': real-time lobby update broadcasts & active coach watch targets
 * - 'room-<N>': isolated real-time game room #N
 */

const SIZE = 19;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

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

const COACH_WATCH_TTL_MS = 180_000;

function idx(x, y) {
  return y * SIZE + x;
}

function inBounds(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

function boardKey(board) {
  return board.join('');
}

function getGroupAndLiberties(board, startX, startY) {
  const color = board[idx(startX, startY)];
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
      const val = board[ni];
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

function computeCapturesFromMoves(handicap, moves) {
  const sim = new Uint8Array(SIZE * SIZE);
  const h = Number(handicap) || 0;
  for (const [x, y] of HANDICAP_POINTS[h] || []) {
    sim[idx(x, y)] = BLACK;
  }

  let byBlack = 0;
  let byWhite = 0;

  for (const m of moves || []) {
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

function computeTerritoryAndScore(board, handicap, moves, deadStonesArr, blackPlayer, whitePlayer) {
  const clean = new Uint8Array(board);
  const deadSet = new Set(Array.isArray(deadStonesArr) ? deadStonesArr : []);
  let deadWhiteOnBoard = 0;
  let deadBlackOnBoard = 0;

  for (const i of deadSet) {
    if (!Number.isInteger(i) || i < 0 || i >= SIZE * SIZE) continue;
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

  const caps = computeCapturesFromMoves(handicap, moves);
  const komi = Number(handicap) >= 2 ? 0.5 : 6.5;
  const blackTotal = blackTerritory + caps.byBlack + deadWhiteOnBoard;
  const whiteTotal = whiteTerritory + caps.byWhite + deadBlackOnBoard + komi;
  const diff = whiteTotal - blackTotal;
  const winnerColor = diff > 0 ? WHITE : BLACK;
  const winner = winnerColor === WHITE ? whitePlayer : blackPlayer;
  const diffText = `${Math.abs(diff).toFixed(1).replace(/\.0$/, '')}집`;

  return {
    territory: Array.from(territory),
    blackTerritory,
    whiteTerritory,
    byBlack: caps.byBlack,
    byWhite: caps.byWhite,
    deadWhiteOnBoard,
    deadBlackOnBoard,
    komi,
    blackTotal,
    whiteTotal,
    winnerColor,
    winnerId: winner?.id ?? null,
    winnerName: winner?.name ?? '',
    diffText,
  };
}

function createRoomState({ roomNumber, playMode = 'remote', handicap = 0, blackPlayer, whitePlayer, createdAt } = {}) {
  const h = HANDICAP_POINTS[handicap] ? Number(handicap) : 0;
  const pm = playMode === 'local' ? 'local' : 'remote';
  const board = new Array(SIZE * SIZE).fill(EMPTY);
  const points = HANDICAP_POINTS[h] || [];
  for (const [x, y] of points) {
    board[idx(x, y)] = BLACK;
  }
  const now = Date.now();
  return {
    roomNumber: Number(roomNumber),
    status: 'playing', // 'playing' | 'finished' | 'deleted'
    playMode: pm, // 'remote' | 'local'
    handicap: h,
    blackPlayer: {
      id: Number(blackPlayer.id),
      name: String(blackPlayer.name),
    },
    whitePlayer: {
      id: Number(whitePlayer.id),
      name: String(whitePlayer.name),
    },
    board,
    turn: points.length >= 2 ? WHITE : BLACK,
    lastMove: null,
    history: [],
    moves: [],
    createdAt: createdAt || new Date(now).toISOString(),
    startedAt: now,
    turnStartedAt: now,
    timeMs: { black: 0, white: 0 },
    counting: null, // null | { phase: 'requested'|'marking', requestedBy, requestedByName, deadStones: number[], confirmedBy: number[] }
    lastResult: null,
    coachAnalysis: null,
    updatedAt: now,
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function toSgfCoord(x, y) {
  const letters = 'abcdefghijklmnopqrs';
  return letters[x] + letters[y];
}

function buildSgf(state) {
  const h = Number(state.handicap) || 0;
  const wp = state.whitePlayer?.name || '백';
  const bp = state.blackPlayer?.name || '흑';
  const komi = h >= 2 ? '0.5' : '6.5';
  const parts = [
    `(;GM[1]FF[4]CA[UTF-8]SZ[19]KM[${komi}]`,
    `PW[${wp}]PB[${bp}]`,
  ];
  if (h >= 2 && HANDICAP_POINTS[h]) {
    parts.push(`HA[${h}]`);
    parts.push('AB' + HANDICAP_POINTS[h].map(([x, y]) => `[${toSgfCoord(x, y)}]`).join(''));
  }
  for (const m of state.moves || []) {
    const color = m.c === WHITE ? 'W' : 'B';
    parts.push(`;${color}[${toSgfCoord(m.x, m.y)}]`);
  }
  parts.push(')');
  return parts.join('');
}

async function readPlayerIdParam(request, url) {
  const qVal = url.searchParams.get('playerId');
  if (qVal !== null && qVal !== '') {
    const n = Number(qVal);
    if (Number.isInteger(n) && n > 0) return n;
  }
  if (request.headers.get('content-type')?.includes('application/json')) {
    try {
      const body = await request.json();
      const n = Number(body.playerId);
      if (Number.isInteger(n) && n > 0) return n;
    } catch {}
  }
  return null;
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
    this.learnState = null;
    this.coachWatchMap = null;
    this.doKind = null;
  }

  async getDoKind() {
    if (this.doKind) return this.doKind;
    const saved = await this.ctx.storage.get('doKind');
    if (saved) this.doKind = saved;
    return this.doKind;
  }

  async setDoKind(kind) {
    if (this.doKind === kind) return;
    this.doKind = kind;
    await this.ctx.storage.put('doKind', kind);
  }

  // ===================== LOBBY NAMESPACE =====================
  async ensureCoachWatchMap() {
    if (this.coachWatchMap) return this.coachWatchMap;
    const saved = await this.ctx.storage.get('coachWatchMap');
    this.coachWatchMap = new Map();
    if (saved && typeof saved === 'object') {
      for (const [k, v] of Object.entries(saved)) {
        const rn = Number(k);
        const exp = Number(v);
        if (Number.isInteger(rn) && rn > 0 && Number.isFinite(exp)) {
          this.coachWatchMap.set(rn, exp);
        }
      }
    }
    return this.coachWatchMap;
  }

  async persistCoachWatchMap() {
    const map = await this.ensureCoachWatchMap();
    const obj = {};
    for (const [k, v] of map.entries()) {
      obj[String(k)] = v;
    }
    await this.ctx.storage.put('coachWatchMap', obj);
  }

  async pruneCoachWatchMap() {
    const map = await this.ensureCoachWatchMap();
    const now = Date.now();
    let changed = false;
    for (const [rn, exp] of map.entries()) {
      if (exp <= now) {
        map.delete(rn);
        changed = true;
      }
    }
    if (changed) await this.persistCoachWatchMap();
    return Array.from(map.keys()).sort((a, b) => a - b);
  }

  async handleLobbyRequest(request, pathname) {
    await this.setDoKind('lobby');

    if (pathname === '/api/lobby/ws') {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return json({ error: 'Expected WebSocket' }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      try {
        server.serializeAttachment({ kind: 'lobby' });
        server.send(JSON.stringify({ type: 'lobby_ready', serverNow: Date.now() }));
      } catch {}
      return new Response(null, { status: 101, webSocket: client });
    }

    if (pathname === '/internal/lobby/notify' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      const payload = JSON.stringify({
        type: 'lobby_update',
        ...body,
        serverNow: Date.now(),
      });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(payload);
        } catch {}
      }
      return json({ ok: true });
    }

    if (pathname === '/internal/lobby/coach-watch' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      const rn = Number(body.roomNumber);
      if (!Number.isInteger(rn) || rn <= 0) return json({ error: 'bad roomNumber' }, 400);
      const map = await this.ensureCoachWatchMap();
      if (body.active) {
        map.set(rn, Date.now() + COACH_WATCH_TTL_MS);
      } else {
        map.delete(rn);
      }
      await this.persistCoachWatchMap();
      return json({ ok: true, roomNumber: rn, active: Boolean(body.active) });
    }

    if (pathname === '/internal/lobby/coach-targets' && request.method === 'GET') {
      const roomNumbers = await this.pruneCoachWatchMap();
      return json({ roomNumbers });
    }

    return json({ error: 'Not found' }, 404);
  }

  // ===================== GAME ROOM NAMESPACE =====================
  async ensureRoomState() {
    if (this.state) return this.state;
    const saved = await this.ctx.storage.get('roomState');
    if (saved && Array.isArray(saved.board) && saved.board.length === SIZE * SIZE) {
      if (!saved.timeMs || typeof saved.timeMs !== 'object') {
        saved.timeMs = { black: 0, white: 0 };
      }
      saved.coachAnalysis = (await this.ctx.storage.get('coachAnalysis')) || null;
      this.state = saved;
    }
    return this.state;
  }

  async saveRoomState() {
    if (!this.state) return;
    this.state.updatedAt = Date.now();
    if (this.state.history.length > 350) {
      this.state.history = this.state.history.slice(-350);
    }
    await this.ctx.storage.put('roomState', this.state);
  }

  async notifyLobby(payload) {
    try {
      const lobby = this.env.GAME_ROOM.get(this.env.GAME_ROOM.idFromName('lobby'));
      await lobby.fetch('https://internal/internal/lobby/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {}
  }

  async refreshCoachWatch(active) {
    if (!this.state || !this.state.roomNumber) return;
    const shouldWatch = Boolean(active) && this.state.status === 'playing';
    try {
      const lobby = this.env.GAME_ROOM.get(this.env.GAME_ROOM.idFromName('lobby'));
      await lobby.fetch('https://internal/internal/lobby/coach-watch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ roomNumber: this.state.roomNumber, active: shouldWatch }),
      });
    } catch {}
  }

  getSocketMeta(ws) {
    try {
      const meta = ws.deserializeAttachment();
      if (meta && typeof meta === 'object') return meta;
    } catch {}
    return null;
  }

  getOnlinePresence(excludeWs = null) {
    const playerIds = new Set();
    const spectatorMap = new Map();
    let hasCoachWatcher = false;
    const blackId = this.state?.blackPlayer?.id;
    const whiteId = this.state?.whitePlayer?.id;

    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      const meta = this.getSocketMeta(ws);
      if (!meta || meta.kind !== 'room') continue;
      if (meta.coachWatch) hasCoachWatcher = true;
      const pid = Number(meta.playerId);
      if (Number.isInteger(pid) && pid > 0) {
        playerIds.add(pid);
        if (pid !== blackId && pid !== whiteId && !spectatorMap.has(pid)) {
          spectatorMap.set(pid, { id: pid, name: String(meta.playerName || '관전자') });
        }
      }
    }

    return {
      onlinePlayerIds: Array.from(playerIds),
      spectators: Array.from(spectatorMap.values()),
      hasCoachWatcher,
    };
  }

  getRoomSyncPayload(type = 'sync', extra = {}, excludeWs = null) {
    const presence = this.getOnlinePresence(excludeWs);
    const sockets = this.ctx.getWebSockets().filter((s) => s !== excludeWs);
    const captures = this.state ? computeCapturesFromMoves(this.state.handicap, this.state.moves) : { byBlack: 0, byWhite: 0 };

    return JSON.stringify({
      type,
      serverNow: Date.now(),
      peers: sockets.length,
      onlinePlayerIds: presence.onlinePlayerIds,
      spectators: presence.spectators,
      coachAnalysis: this.state?.coachAnalysis || null,
      state: this.state
        ? {
            roomNumber: this.state.roomNumber,
            status: this.state.status,
            playMode: this.state.playMode || 'remote',
            handicap: this.state.handicap,
            blackPlayer: this.state.blackPlayer,
            whitePlayer: this.state.whitePlayer,
            board: this.state.board,
            turn: this.state.turn,
            turnPlayerId: this.state.turn === WHITE ? this.state.whitePlayer.id : this.state.blackPlayer.id,
            lastMove: this.state.lastMove,
            canUndo: this.state.status === 'playing' && !this.state.counting && this.state.history.length > 0,
            movesCount: this.state.moves.length,
            moves: this.state.moves,
            captures,
            createdAt: this.state.createdAt,
            startedAt: this.state.startedAt,
            turnStartedAt: this.state.turnStartedAt,
            timeMs: this.state.timeMs,
            counting: this.state.counting || null,
            lastResult: this.state.lastResult || null,
            updatedAt: this.state.updatedAt,
          }
        : null,
      ...extra,
    });
  }

  broadcastRoom(type = 'sync', extra = {}, excludeWs = null) {
    const payload = this.getRoomSyncPayload(type, extra, excludeWs);
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(payload);
      } catch {}
    }
  }

  sendReject(ws, reason, message) {
    try {
      ws.send(JSON.stringify({ type: 'rejected', reason, message }));
    } catch {}
  }

  isParticipant(playerId) {
    if (!this.state) return false;
    return playerId === this.state.blackPlayer.id || playerId === this.state.whitePlayer.id;
  }

  getParticipant(playerId) {
    if (!this.state) return null;
    if (playerId === this.state.blackPlayer.id) return { ...this.state.blackPlayer, color: BLACK };
    if (playerId === this.state.whitePlayer.id) return { ...this.state.whitePlayer, color: WHITE };
    return null;
  }

  async handleRoomRequest(request, pathname) {
    await this.setDoKind('room');

    if (pathname === '/internal/init' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
      this.state = createRoomState({
        roomNumber: body.roomNumber,
        playMode: body.playMode,
        handicap: body.handicap,
        blackPlayer: body.blackPlayer,
        whitePlayer: body.whitePlayer,
        createdAt: body.createdAt,
      });
      await this.ctx.storage.delete('coachAnalysis');
      await this.saveRoomState();
      return json({ ok: true, roomNumber: this.state.roomNumber });
    }

    await this.ensureRoomState();

    if (pathname === '/internal/delete' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      const rn = this.state?.roomNumber || Number(body.roomNumber) || 0;
      const deletedByName = String(body.deletedByName || '');
      const delMsg = JSON.stringify({ type: 'room_deleted', roomNumber: rn, deletedByName });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(delMsg);
          ws.close(1000, 'room deleted');
        } catch {}
      }
      if (this.state) {
        this.state.status = 'deleted';
        await this.refreshCoachWatch(false);
      }
      this.state = null;
      await this.ctx.storage.delete('roomState');
      await this.ctx.storage.delete('coachAnalysis');
      return json({ ok: true });
    }

    // Room WebSocket endpoint: /api/rooms/:num/ws
    if (pathname.endsWith('/ws')) {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return json({ error: 'Expected WebSocket' }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      try {
        server.serializeAttachment({ kind: 'room', playerId: null, playerName: '', coachWatch: false });
        if (!this.state || this.state.status === 'deleted') {
          server.send(JSON.stringify({ type: 'room_deleted', roomNumber: null }));
          server.close(1000, 'not found');
        } else {
          server.send(this.getRoomSyncPayload('sync'));
        }
      } catch {}
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!this.state || this.state.status === 'deleted') {
      return json({ error: 'Room not found' }, 404);
    }

    if (pathname.endsWith('/state') && request.method === 'GET') {
      const h = Number(this.state.handicap) || 0;
      return json({
        roomNumber: this.state.roomNumber,
        status: this.state.status,
        playMode: this.state.playMode || 'remote',
        handicap: h,
        handicapStones: HANDICAP_POINTS[h] || [],
        blackPlayer: this.state.blackPlayer,
        whitePlayer: this.state.whitePlayer,
        turn: this.state.turn,
        turnPlayerId: this.state.turn === WHITE ? this.state.whitePlayer.id : this.state.blackPlayer.id,
        movesCount: this.state.moves.length,
        moves: this.state.moves,
        lastMove: this.state.lastMove,
        coachAnalysis: this.state.coachAnalysis || null,
        updatedAt: this.state.updatedAt,
      });
    }

    if (pathname.endsWith('/coach') && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

      const topMoves = Array.isArray(body.topMoves)
        ? body.topMoves.slice(0, 5).map((m, i) => ({
            order: Number(m.order) || i + 1,
            label: m.label ? String(m.label).slice(0, 12) : `${i + 1}안`,
            shortLabel: m.shortLabel ? String(m.shortLabel).slice(0, 8) : String(i + 1),
            move: String(m.move || ''),
            x: Number.isInteger(m.x) ? m.x : null,
            y: Number.isInteger(m.y) ? m.y : null,
            humanPrior: typeof m.humanPrior === 'number' ? m.humanPrior : null,
            winrateBlack: typeof m.winrateBlack === 'number' ? m.winrateBlack : null,
            scoreLeadBlack: typeof m.scoreLeadBlack === 'number' ? m.scoreLeadBlack : null,
            visits: Number(m.visits) || 0,
          }))
        : [];

      this.state.coachAnalysis = {
        updatedAt: Date.now(),
        movesCount: Number.isInteger(body.movesCount) ? body.movesCount : this.state.moves.length,
        handicap: Number.isInteger(body.handicap) ? body.handicap : this.state.handicap,
        turn: body.turn === WHITE || body.turn === BLACK ? body.turn : this.state.turn,
        winrateBlack: typeof body.winrateBlack === 'number' ? body.winrateBlack : null,
        scoreLeadBlack: typeof body.scoreLeadBlack === 'number' ? body.scoreLeadBlack : null,
        visits: Number(body.visits) || 0,
        model: String(body.model || 'KataGo AI (1~5안)').slice(0, 64),
        topMoves,
      };

      await this.ctx.storage.put('coachAnalysis', this.state.coachAnalysis);
      this.broadcastRoom('coach');
      return json({ ok: true, analysis: this.state.coachAnalysis });
    }

    if (pathname.endsWith('/sgf') && request.method === 'GET') {
      const sgf = buildSgf(this.state);
      return new Response(sgf, {
        status: 200,
        headers: {
          'content-type': 'application/x-go-sgf; charset=utf-8',
          'content-disposition': `attachment; filename="baduk-room-${this.state.roomNumber}.sgf"`,
          'cache-control': 'no-store',
        },
      });
    }

    return json({ error: 'Not found' }, 404);
  }

  async finalizeGame({ finishType, winner, loser, resultText, winnerAck, scoreSummary = null }) {
    const now = Date.now();
    if (this.state.status === 'playing' && this.state.turnStartedAt) {
      const elapsed = Math.max(0, now - this.state.turnStartedAt);
      const tKey = this.state.turn === WHITE ? 'white' : 'black';
      this.state.timeMs[tKey] = (Number(this.state.timeMs[tKey]) || 0) + elapsed;
    }

    const blackSeconds = Math.round((Number(this.state.timeMs.black) || 0) / 1000);
    const whiteSeconds = Math.round((Number(this.state.timeMs.white) || 0) / 1000);
    const durationSec = blackSeconds + whiteSeconds;
    const movesCount = this.state.moves.length;
    const finishedAt = new Date(now).toISOString();
    const winnerColor = winner.id === this.state.whitePlayer.id ? WHITE : BLACK;
    const resignedByName = finishType === 'resign' ? (loser?.name || null) : null;

    let gameId = null;
    if (this.env.DB) {
      const ins = await this.env.DB.prepare(
        `INSERT INTO games (
           room_number, played_at, handicap, play_mode,
           black_player_id, black_player_name,
           white_player_id, white_player_name,
           winner_id, winner_name, winner_color,
           finish_type, result_text, moves_count,
           black_seconds, white_seconds, duration_sec,
           moves_json, winner_ack, resigned_by_name
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          this.state.roomNumber,
          finishedAt,
          this.state.handicap,
          this.state.playMode || 'remote',
          this.state.blackPlayer.id,
          this.state.blackPlayer.name,
          this.state.whitePlayer.id,
          this.state.whitePlayer.name,
          winner.id,
          winner.name,
          winnerColor,
          finishType,
          resultText,
          movesCount,
          blackSeconds,
          whiteSeconds,
          durationSec,
          JSON.stringify(this.state.moves),
          winnerAck ? 1 : 0,
          resignedByName
        )
        .run();
      gameId = ins.meta?.last_row_id ?? null;

      await this.env.DB.prepare(
        `UPDATE rooms SET status = 'archived', moves_count = ?, updated_at = ? WHERE room_number = ?`
      )
        .bind(movesCount, finishedAt, this.state.roomNumber)
        .run();
    }

    this.state.status = 'finished';
    this.state.counting = null;
    this.state.turnStartedAt = null;
    this.state.lastResult = {
      gameId,
      roomNumber: this.state.roomNumber,
      finishType,
      resignedById: finishType === 'resign' ? (loser?.id ?? null) : null,
      resignedByName,
      winnerId: winner.id,
      winnerName: winner.name,
      winnerColor,
      resultText,
      handicap: this.state.handicap,
      playMode: this.state.playMode || 'remote',
      blackPlayer: this.state.blackPlayer,
      whitePlayer: this.state.whitePlayer,
      movesCount,
      blackSeconds,
      whiteSeconds,
      durationSec,
      scoreSummary,
      winnerAck: Boolean(winnerAck),
      finishedAt,
    };

    await this.saveRoomState();
    await this.refreshCoachWatch(false);
    await this.notifyLobby({
      event: finishType === 'resign' ? 'room_resigned' : 'room_finished',
      roomNumber: this.state.roomNumber,
      gameId,
      winnerId: winner.id,
      winnerName: winner.name,
      resignedByName,
      handicap: this.state.handicap,
      movesCount,
      resultText,
    });
    this.broadcastRoom('sync', { event: 'game_finished' });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith('/api/learn/')) {
      return this.handleLearnRequest(request, pathname);
    }

    if (pathname.startsWith('/api/lobby/') || pathname.startsWith('/internal/lobby/')) {
      return this.handleLobbyRequest(request, pathname);
    }

    return this.handleRoomRequest(request, pathname);
  }

  async webSocketMessage(ws, rawMessage) {
    let msg;
    try {
      msg = JSON.parse(typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    const kind = await this.getDoKind();
    const meta = this.getSocketMeta(ws);

    if (kind === 'lobby' || meta?.kind === 'lobby') {
      if (msg.type === 'ping') {
        try {
          ws.send(JSON.stringify({ type: 'pong', serverNow: Date.now() }));
        } catch {}
      }
      return;
    }

    await this.ensureRoomState();
    if (!this.state || this.state.status === 'deleted') {
      try {
        ws.send(JSON.stringify({ type: 'room_deleted', roomNumber: null }));
      } catch {}
      return;
    }

    if (msg.type === 'ping') {
      const presence = this.getOnlinePresence();
      if (meta?.coachWatch && this.state.status === 'playing') {
        await this.refreshCoachWatch(true);
      }
      try {
        ws.send(JSON.stringify({
          type: 'pong',
          serverNow: Date.now(),
          peers: this.ctx.getWebSockets().length,
          onlinePlayerIds: presence.onlinePlayerIds,
          spectators: presence.spectators,
        }));
      } catch {}
      return;
    }

    if (msg.type === 'request_sync') {
      try {
        ws.send(this.getRoomSyncPayload('sync'));
      } catch {}
      return;
    }

    if (msg.type === 'join') {
      const pid = Number(msg.playerId);
      const nextMeta = {
        kind: 'room',
        playerId: Number.isInteger(pid) && pid > 0 ? pid : null,
        playerName: String(msg.playerName || '').slice(0, 30),
        coachWatch: Boolean(msg.coachWatch),
      };
      try { ws.serializeAttachment(nextMeta); } catch {}
      const presence = this.getOnlinePresence();
      await this.refreshCoachWatch(presence.hasCoachWatcher);
      this.broadcastRoom('sync', { event: 'peer_change' });
      return;
    }

    if (msg.type === 'coach_watch') {
      const nextMeta = {
        kind: 'room',
        playerId: meta?.playerId ?? null,
        playerName: meta?.playerName ?? '',
        coachWatch: Boolean(msg.enabled),
      };
      try { ws.serializeAttachment(nextMeta); } catch {}
      const presence = this.getOnlinePresence();
      await this.refreshCoachWatch(presence.hasCoachWatcher);
      return;
    }

    const playerId = Number(meta?.playerId);
    const participant = this.getParticipant(playerId);

    if (msg.type === 'place_stone') {
      if (this.state.status !== 'playing') return;
      if (this.state.counting) {
        this.sendReject(ws, 'counting_active', '계가 진행 중에는 돌을 놓을 수 없습니다.');
        return;
      }
      if (!participant) {
        this.sendReject(ws, 'spectator', '관전 모드에서는 돌을 놓을 수 없습니다.');
        return;
      }

      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!inBounds(x, y) || this.state.board[idx(x, y)] !== EMPTY) return;

      const isLocal = (this.state.playMode || 'remote') === 'local';
      const turnOwnerId = this.state.turn === WHITE ? this.state.whitePlayer.id : this.state.blackPlayer.id;
      if (!isLocal && playerId !== turnOwnerId) {
        this.sendReject(ws, 'not_your_turn', '상대방 차례입니다.');
        return;
      }

      const nextBoard = this.state.board.slice();
      const color = this.state.turn;
      const opponent = color === BLACK ? WHITE : BLACK;
      nextBoard[idx(x, y)] = color;

      let capturedCount = 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny) || nextBoard[idx(nx, ny)] !== opponent) continue;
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
        this.sendReject(ws, 'suicide', '자충수는 둘 수 없습니다.');
        return;
      }

      if (this.state.history.length > 0) {
        const prev = this.state.history[this.state.history.length - 1];
        if (prev.key === boardKey(nextBoard)) {
          this.sendReject(ws, 'ko', '패(劫) 규칙으로 바로 다시 딸 수 없습니다.');
          return;
        }
      }

      const now = Date.now();
      if (this.state.turnStartedAt) {
        const elapsed = Math.max(0, now - this.state.turnStartedAt);
        const tKey = color === WHITE ? 'white' : 'black';
        this.state.timeMs[tKey] = (Number(this.state.timeMs[tKey]) || 0) + elapsed;
      }
      this.state.turnStartedAt = now;

      this.state.history.push({
        board: this.state.board.slice(),
        turn: this.state.turn,
        lastMove: this.state.lastMove ? { ...this.state.lastMove } : null,
        key: boardKey(this.state.board),
      });

      this.state.board = nextBoard;
      this.state.lastMove = { x, y };
      this.state.moves.push({ x, y, c: color });
      this.state.turn = opponent;

      await this.saveRoomState();

      if (this.env.DB) {
        try {
          await this.env.DB.prepare(
            `UPDATE rooms SET turn = ?, moves_count = ?, updated_at = ? WHERE room_number = ?`
          )
            .bind(this.state.turn, this.state.moves.length, new Date(now).toISOString(), this.state.roomNumber)
            .run();
        } catch {}
      }

      const presence = this.getOnlinePresence();
      if (presence.hasCoachWatcher) await this.refreshCoachWatch(true);
      await this.notifyLobby({ event: 'room_move', roomNumber: this.state.roomNumber });
      this.broadcastRoom('sync', { event: 'move', capturedCount, color });
      return;
    }

    if (msg.type === 'undo') {
      if (this.state.status !== 'playing' || this.state.counting) return;
      if (this.state.history.length === 0) return;
      if (!participant) {
        this.sendReject(ws, 'spectator', '관전 모드에서는 무를 수 없습니다.');
        return;
      }

      const prev = this.state.history[this.state.history.length - 1];
      const isLocal = (this.state.playMode || 'remote') === 'local';
      const prevMoverId = prev.turn === WHITE ? this.state.whitePlayer.id : this.state.blackPlayer.id;
      if (!isLocal && playerId !== prevMoverId) {
        this.sendReject(ws, 'not_your_undo', '방금 내가 둔 수만 무를 수 있습니다.');
        return;
      }

      const now = Date.now();
      if (this.state.turnStartedAt) {
        const elapsed = Math.max(0, now - this.state.turnStartedAt);
        const tKey = this.state.turn === WHITE ? 'white' : 'black';
        this.state.timeMs[tKey] = (Number(this.state.timeMs[tKey]) || 0) + elapsed;
      }

      this.state.history.pop();
      this.state.board = prev.board;
      this.state.turn = prev.turn;
      this.state.lastMove = prev.lastMove;
      this.state.moves.pop();
      this.state.turnStartedAt = now;

      await this.saveRoomState();

      if (this.env.DB) {
        try {
          await this.env.DB.prepare(
            `UPDATE rooms SET turn = ?, moves_count = ?, updated_at = ? WHERE room_number = ?`
          )
            .bind(this.state.turn, this.state.moves.length, new Date(now).toISOString(), this.state.roomNumber)
            .run();
        } catch {}
      }

      await this.notifyLobby({ event: 'room_undo', roomNumber: this.state.roomNumber });
      this.broadcastRoom('sync', { event: 'undo' });
      return;
    }

    if (msg.type === 'request_counting') {
      if (this.state.status !== 'playing' || this.state.counting) return;
      if (!participant) {
        this.sendReject(ws, 'spectator', '대국자만 계가를 요청할 수 있습니다.');
        return;
      }

      const isLocal = (this.state.playMode || 'remote') === 'local';
      if (!isLocal) {
        const presence = this.getOnlinePresence();
        const bothOnline =
          presence.onlinePlayerIds.includes(this.state.blackPlayer.id) &&
          presence.onlinePlayerIds.includes(this.state.whitePlayer.id);
        if (!bothOnline) {
          this.sendReject(ws, 'opponent_offline', '상대방이 함께 접속 중일 때만 계가를 요청할 수 있습니다.');
          return;
        }
      }

      this.state.counting = {
        phase: isLocal ? 'marking' : 'requested',
        requestedBy: participant.id,
        requestedByName: participant.name,
        deadStones: [],
        confirmedBy: [],
      };
      await this.saveRoomState();
      this.broadcastRoom('sync', { event: isLocal ? 'counting_started' : 'counting_requested' });
      return;
    }

    if (msg.type === 'respond_counting') {
      if (this.state.status !== 'playing' || !this.state.counting || this.state.counting.phase !== 'requested') return;
      if (!participant) return;

      if (msg.accept === true) {
        if (participant.id === this.state.counting.requestedBy) return;
        this.state.counting.phase = 'marking';
        this.state.counting.deadStones = [];
        this.state.counting.confirmedBy = [];
        await this.saveRoomState();
        this.broadcastRoom('sync', { event: 'counting_started' });
      } else {
        this.state.counting = null;
        await this.saveRoomState();
        this.broadcastRoom('sync', { event: 'counting_rejected', byName: participant.name });
      }
      return;
    }

    if (msg.type === 'toggle_dead_group') {
      if (this.state.status !== 'playing' || !this.state.counting || this.state.counting.phase !== 'marking') return;
      if (!participant) return;

      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!inBounds(x, y)) return;
      const startIdx = idx(x, y);
      const stoneColor = this.state.board[startIdx];
      if (stoneColor === EMPTY) return;

      const isLocal = (this.state.playMode || 'remote') === 'local';
      if (!isLocal) {
        if (participant.color === BLACK && stoneColor !== WHITE) {
          this.sendReject(ws, 'own_stone_in_counting', '내가 딴 상대(백)의 죽은 돌만 표시할 수 있습니다.');
          return;
        }
        if (participant.color === WHITE && stoneColor !== BLACK) {
          this.sendReject(ws, 'own_stone_in_counting', '내가 딴 상대(흑)의 죽은 돌만 표시할 수 있습니다.');
          return;
        }
      }

      const grp = getGroupAndLiberties(this.state.board, x, y);
      const deadSet = new Set(Array.isArray(this.state.counting.deadStones) ? this.state.counting.deadStones : []);
      const shouldMarkDead = !deadSet.has(startIdx);
      for (const [sx, sy] of grp.stones) {
        const si = idx(sx, sy);
        if (shouldMarkDead) deadSet.add(si);
        else deadSet.delete(si);
      }
      this.state.counting.deadStones = Array.from(deadSet);
      this.state.counting.confirmedBy = [];
      await this.saveRoomState();
      this.broadcastRoom('sync', { event: 'counting_updated' });
      return;
    }

    if (msg.type === 'cancel_counting') {
      if (!this.state.counting || !participant) return;
      this.state.counting = null;
      await this.saveRoomState();
      this.broadcastRoom('sync', { event: 'counting_cancelled', byName: participant.name });
      return;
    }

    if (msg.type === 'confirm_counting') {
      if (this.state.status !== 'playing' || !this.state.counting || this.state.counting.phase !== 'marking') return;
      if (!participant) return;

      const confirmedSet = new Set(Array.isArray(this.state.counting.confirmedBy) ? this.state.counting.confirmedBy : []);
      confirmedSet.add(participant.id);
      this.state.counting.confirmedBy = Array.from(confirmedSet);

      const isLocal = (this.state.playMode || 'remote') === 'local';
      const bothConfirmed =
        isLocal ||
        (confirmedSet.has(this.state.blackPlayer.id) && confirmedSet.has(this.state.whitePlayer.id));

      if (!bothConfirmed) {
        await this.saveRoomState();
        this.broadcastRoom('sync', { event: 'counting_confirmed_one', byName: participant.name });
        return;
      }

      const score = computeTerritoryAndScore(
        this.state.board,
        this.state.handicap,
        this.state.moves,
        this.state.counting.deadStones,
        this.state.blackPlayer,
        this.state.whitePlayer
      );
      const winner = score.winnerColor === WHITE ? this.state.whitePlayer : this.state.blackPlayer;
      const loser = score.winnerColor === WHITE ? this.state.blackPlayer : this.state.whitePlayer;

      await this.finalizeGame({
        finishType: 'count',
        winner,
        loser,
        resultText: score.diffText,
        winnerAck: true,
        scoreSummary: {
          blackTotal: score.blackTotal,
          whiteTotal: score.whiteTotal,
          blackTerritory: score.blackTerritory,
          whiteTerritory: score.whiteTerritory,
          byBlack: score.byBlack,
          byWhite: score.byWhite,
          deadWhiteOnBoard: score.deadWhiteOnBoard,
          deadBlackOnBoard: score.deadBlackOnBoard,
          komi: score.komi,
        },
      });
      return;
    }

    if (msg.type === 'resign') {
      if (this.state.status !== 'playing') return;
      if (!participant) {
        this.sendReject(ws, 'spectator', '대국자만 불계패를 선언할 수 있습니다.');
        return;
      }

      const isLocal = (this.state.playMode || 'remote') === 'local';
      const loser = participant.color === WHITE ? this.state.whitePlayer : this.state.blackPlayer;
      const winner = participant.color === WHITE ? this.state.blackPlayer : this.state.whitePlayer;

      await this.finalizeGame({
        finishType: 'resign',
        winner,
        loser,
        resultText: '불계',
        winnerAck: isLocal,
      });
    }
  }

  async webSocketClose(ws) {
    const kind = await this.getDoKind();
    if (kind === 'lobby') return;
    if (!this.state || this.state.status === 'deleted') return;
    const presence = this.getOnlinePresence(ws);
    await this.refreshCoachWatch(presence.hasCoachWatcher);
    this.broadcastRoom('sync', { event: 'peer_change' }, ws);
  }

  async webSocketError(ws) {
    const kind = await this.getDoKind();
    if (kind === 'lobby') return;
    if (!this.state || this.state.status === 'deleted') return;
    const presence = this.getOnlinePresence(ws);
    await this.refreshCoachWatch(presence.hasCoachWatcher);
    this.broadcastRoom('sync', { event: 'peer_change' }, ws);
  }

  // ===================== LEARN NAMESPACE (UNCHANGED) =====================
  async ensureLearnState() {
    if (this.learnState) return this.learnState;
    const saved = await this.ctx.storage.get('learnState');
    if (saved && Array.isArray(saved.board) && saved.board.length === SIZE * SIZE) {
      if (!Array.isArray(saved.scoreHistory)) saved.scoreHistory = [];
      if (saved.status === 'playing' && !saved.ready && !saved.precomputed) {
        saved.needsPrecompute = true;
        if (saved.turn === saved.aiColor) saved.needsAiMove = true;
      }
      this.learnState = saved;
    } else {
      this.learnState = this.createLearnState(4, 'rank_3d', 'idle');
    }
    return this.learnState;
  }

  createLearnState(handicap = 4, aiRank = 'rank_3d', status = 'playing') {
    const h = HANDICAP_POINTS[handicap] ? Number(handicap) : 0;
    const allowedRanks = new Set(['rank_3d', 'rank_1d', 'rank_2k', 'rank_5k']);
    const rank = allowedRanks.has(aiRank) ? aiRank : 'rank_3d';
    const board = new Array(SIZE * SIZE).fill(EMPTY);
    const points = HANDICAP_POINTS[h] || [];
    for (const [x, y] of points) {
      board[idx(x, y)] = BLACK;
    }
    const turn = points.length >= 2 ? WHITE : BLACK;
    return {
      status, // 'idle' | 'playing'
      handicap: h,
      aiRank: rank,
      humanColor: BLACK,
      aiColor: WHITE,
      board,
      turn,
      lastMove: null,
      moves: [],
      history: [],
      scoreHistory: [], // [{ moveNum, scoreLeadBlack, winrateBlack }]
      ready: false,
      needsAiMove: status === 'playing' && turn === WHITE,
      needsPrecompute: status === 'playing',
      precomputed: null, // { movesCount, candidates: [{ order, move, x, y, winrateBlack, scoreLeadBlack, prior }] }
      pendingEval: null, // { x, y, movesCount, status: 'pending'|'done', winrateBlack, scoreLeadBlack, matchOrder }
      updatedAt: Date.now(),
    };
  }

  applyMoveToState(st, x, y, color) {
    if (!inBounds(x, y) || st.board[idx(x, y)] !== EMPTY) {
      return { ok: false, reason: 'occupied' };
    }
    const nextBoard = st.board.slice();
    const opp = color === BLACK ? WHITE : BLACK;
    nextBoard[idx(x, y)] = color;

    let captured = 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny) || nextBoard[idx(nx, ny)] !== opp) continue;
      const grp = getGroupAndLiberties(nextBoard, nx, ny);
      if (grp.liberties === 0) {
        for (const [sx, sy] of grp.stones) {
          nextBoard[idx(sx, sy)] = EMPTY;
          captured++;
        }
      }
    }

    const own = getGroupAndLiberties(nextBoard, x, y);
    if (own.liberties === 0) return { ok: false, reason: 'suicide' };

    if (st.history.length > 0) {
      const prev = st.history[st.history.length - 1];
      if (prev.key === boardKey(nextBoard)) return { ok: false, reason: 'ko' };
    }

    st.history.push({
      board: st.board.slice(),
      turn: st.turn,
      lastMove: st.lastMove ? { ...st.lastMove } : null,
      key: boardKey(st.board),
      movesCount: st.moves.length,
    });
    if (st.history.length > 320) st.history = st.history.slice(-320);

    st.board = nextBoard;
    st.lastMove = { x, y };
    st.moves.push({ x, y, c: color });
    st.turn = opp;
    st.updatedAt = Date.now();
    return { ok: true, captured };
  }

  computeLearnCaptures(st) {
    return computeCapturesFromMoves(st.handicap, st.moves);
  }

  getLearnPublicPayload(st) {
    return {
      status: st.status,
      handicap: st.handicap,
      handicapStones: HANDICAP_POINTS[st.handicap] || [],
      aiRank: st.aiRank,
      humanColor: st.humanColor,
      aiColor: st.aiColor,
      board: st.board,
      turn: st.turn,
      lastMove: st.lastMove,
      moves: st.moves,
      movesCount: st.moves.length,
      captures: this.computeLearnCaptures(st),
      canUndo: st.history.length > 0,
      ready: Boolean(st.ready),
      needsAiMove: Boolean(st.needsAiMove),
      needsPrecompute: Boolean(st.needsPrecompute),
      precomputed: st.precomputed || null,
      pendingEval: st.pendingEval || null,
      scoreHistory: Array.isArray(st.scoreHistory) ? st.scoreHistory : [],
      updatedAt: st.updatedAt,
    };
  }

  async handleLearnRequest(request, pathname) {
    const st = await this.ensureLearnState();

    if (pathname === '/api/learn/state' && request.method === 'GET') {
      return json(this.getLearnPublicPayload(st));
    }

    if (pathname === '/api/learn/new' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      const h = Number(body.handicap);
      const handicap = HANDICAP_POINTS[h] ? h : 0;
      const aiRank = String(body.aiRank || 'rank_3d');
      this.learnState = this.createLearnState(handicap, aiRank, 'playing');
      await this.ctx.storage.put('learnState', this.learnState);
      return json(this.getLearnPublicPayload(this.learnState));
    }

    if (pathname === '/api/learn/eval' && request.method === 'POST') {
      if (st.status !== 'playing') return json({ error: 'No active game' }, 400);
      if (!st.ready || st.turn !== st.humanColor) {
        return json({ error: 'Not ready yet' }, 409);
      }

      let body = {};
      try { body = await request.json(); } catch {}
      const x = Number(body.x);
      const y = Number(body.y);
      if (!inBounds(x, y) || st.board[idx(x, y)] !== EMPTY) {
        return json({ error: 'occupied' }, 400);
      }

      const cands = st.precomputed && Array.isArray(st.precomputed.candidates)
        ? st.precomputed.candidates
        : [];
      const matchIdx = cands.findIndex((c) => c.x === x && c.y === y);

      if (matchIdx >= 0) {
        st.pendingEval = {
          x,
          y,
          movesCount: st.moves.length,
          status: 'done',
          winrateBlack: typeof cands[matchIdx].winrateBlack === 'number' ? cands[matchIdx].winrateBlack : null,
          scoreLeadBlack: typeof cands[matchIdx].scoreLeadBlack === 'number' ? cands[matchIdx].scoreLeadBlack : null,
          matchOrder: matchIdx + 1,
        };
      } else {
        st.pendingEval = {
          x,
          y,
          movesCount: st.moves.length,
          status: 'pending',
          winrateBlack: null,
          scoreLeadBlack: null,
          matchOrder: null,
        };
      }
      st.updatedAt = Date.now();
      await this.ctx.storage.put('learnState', st);
      return json(this.getLearnPublicPayload(st));
    }

    if (pathname === '/api/learn/commit' && request.method === 'POST') {
      if (st.status !== 'playing') return json({ error: 'No active game' }, 400);
      if (!st.ready || st.turn !== st.humanColor) {
        return json({ error: 'Wait for AI precompute' }, 409);
      }

      let body = {};
      try { body = await request.json(); } catch {}
      const x = Number(body.x);
      const y = Number(body.y);

      const res = this.applyMoveToState(st, x, y, st.humanColor);
      if (!res.ok) return json({ error: res.reason }, 400);

      st.ready = false;
      st.needsAiMove = true;
      st.needsPrecompute = true;
      st.precomputed = null;
      st.pendingEval = null;

      await this.ctx.storage.put('learnState', st);
      return json(this.getLearnPublicPayload(st));
    }

    if (pathname === '/api/learn/undo' && request.method === 'POST') {
      if (st.history.length === 0) return json(this.getLearnPublicPayload(st));

      let popped = 0;
      while (st.history.length > 0 && popped < 2) {
        const prev = st.history.pop();
        st.board = prev.board;
        st.turn = prev.turn;
        st.lastMove = prev.lastMove;
        st.moves.pop();
        popped++;
        if (st.turn === st.humanColor) break;
      }

      st.ready = false;
      st.needsAiMove = st.turn === st.aiColor;
      st.needsPrecompute = st.status === 'playing';
      st.precomputed = null;
      st.pendingEval = null;
      st.scoreHistory = (Array.isArray(st.scoreHistory) ? st.scoreHistory : [])
        .filter((p) => Number(p.moveNum) <= st.moves.length);
      st.updatedAt = Date.now();

      await this.ctx.storage.put('learnState', st);
      return json(this.getLearnPublicPayload(st));
    }

    if (pathname === '/api/learn/sync-ai' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}

      if (body.evalResult && st.pendingEval && st.pendingEval.status === 'pending') {
        const er = body.evalResult;
        if (er.x === st.pendingEval.x && er.y === st.pendingEval.y && Number(er.movesCount) === st.moves.length) {
          st.pendingEval = {
            ...st.pendingEval,
            status: 'done',
            winrateBlack: typeof er.winrateBlack === 'number' ? er.winrateBlack : null,
            scoreLeadBlack: typeof er.scoreLeadBlack === 'number' ? er.scoreLeadBlack : null,
          };
          st.updatedAt = Date.now();
          await this.ctx.storage.put('learnState', st);
        }
        return json({ ok: true, state: this.getLearnPublicPayload(st) });
      }

      if (Number.isInteger(body.baseMovesCount) && body.baseMovesCount !== st.moves.length) {
        return json({ ok: false, stale: true, state: this.getLearnPublicPayload(st) }, 409);
      }

      if (body.aiMove && st.status === 'playing' && st.turn === st.aiColor) {
        const ax = Number(body.aiMove.x);
        const ay = Number(body.aiMove.y);
        const applied = this.applyMoveToState(st, ax, ay, st.aiColor);
        if (applied.ok) {
          st.needsAiMove = false;
        }
      }

      if (body.precomputed && Array.isArray(body.precomputed.candidates)) {
        const mappedCands = body.precomputed.candidates.slice(0, 5).map((c, i) => ({
          order: Number(c.order) || i + 1,
          move: String(c.move || ''),
          x: Number.isInteger(c.x) ? c.x : null,
          y: Number.isInteger(c.y) ? c.y : null,
          winrateBlack: typeof c.winrateBlack === 'number' ? c.winrateBlack : null,
          scoreLeadBlack: typeof c.scoreLeadBlack === 'number' ? c.scoreLeadBlack : null,
          humanPrior: typeof c.humanPrior === 'number' ? c.humanPrior : null,
        }));
        st.precomputed = {
          updatedAt: Date.now(),
          movesCount: st.moves.length,
          aiRank: String(body.precomputed.aiRank || st.aiRank),
          hintMode: String(body.precomputed.hintMode || 'ai'),
          candidates: mappedCands,
        };

        const curSl = typeof body.precomputed.currentScoreLeadBlack === 'number'
          ? body.precomputed.currentScoreLeadBlack
          : (mappedCands[0] && typeof mappedCands[0].scoreLeadBlack === 'number' ? mappedCands[0].scoreLeadBlack : null);
        const curWr = typeof body.precomputed.currentWinrateBlack === 'number'
          ? body.precomputed.currentWinrateBlack
          : (mappedCands[0] && typeof mappedCands[0].winrateBlack === 'number' ? mappedCands[0].winrateBlack : null);
        if (typeof curSl === 'number' || typeof curWr === 'number') {
          if (!Array.isArray(st.scoreHistory)) st.scoreHistory = [];
          const moveNum = st.moves.length;
          const idxExisting = st.scoreHistory.findIndex((p) => Number(p.moveNum) === moveNum);
          const pt = {
            moveNum,
            scoreLeadBlack: typeof curSl === 'number' ? Number(curSl.toFixed(2)) : null,
            winrateBlack: typeof curWr === 'number' ? Number(curWr.toFixed(4)) : null,
          };
          if (idxExisting >= 0) st.scoreHistory[idxExisting] = pt;
          else st.scoreHistory.push(pt);
          st.scoreHistory.sort((a, b) => Number(a.moveNum) - Number(b.moveNum));
          if (st.scoreHistory.length > 400) st.scoreHistory = st.scoreHistory.slice(-400);
        }

        st.needsPrecompute = false;
        if (st.turn === st.humanColor) {
          st.ready = true;
        }
      }

      st.updatedAt = Date.now();
      await this.ctx.storage.put('learnState', st);
      return json({ ok: true, state: this.getLearnPublicPayload(st) });
    }

    return json({ error: 'Not found' }, 404);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      return json({ ok: true, hasDb: Boolean(env.DB), hasRoom: Boolean(env.GAME_ROOM) });
    }

    // Remove legacy /coach URI explicitly
    if (pathname === '/coach' || pathname === '/coach/' || pathname === '/coach.html' || pathname === '/coach.js') {
      return new Response('Not Found', { status: 404 });
    }

    // Preserve /learn route & APIs untouched
    if (pathname.startsWith('/api/learn/')) {
      const learnStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('learn'));
      return learnStub.fetch(request);
    }

    if (pathname === '/learn' || pathname === '/learn/') {
      const learnUrl = new URL('/learn.html', request.url);
      return env.ASSETS.fetch(new Request(learnUrl, request));
    }

    // Lobby real-time WebSocket
    if (pathname === '/api/lobby/ws') {
      const lobbyStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('lobby'));
      return lobbyStub.fetch(request);
    }

    // Active coach watch targets for Colab worker
    if (pathname === '/api/coach/targets' && request.method === 'GET') {
      const lobbyStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('lobby'));
      const res = await lobbyStub.fetch('https://internal/internal/lobby/coach-targets');
      const { roomNumbers = [] } = await res.json();
      const targets = [];

      await Promise.all(
        roomNumbers.map(async (rn) => {
          try {
            const roomStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(`room-${rn}`));
            const sr = await roomStub.fetch(`https://internal/api/rooms/${rn}/state`);
            if (!sr.ok) return;
            const data = await sr.json();
            if (data.status === 'playing') {
              targets.push(data);
            }
          } catch {}
        })
      );

      return json({ targets });
    }

    // Players API
    if (pathname === '/api/players' && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const { results } = await env.DB.prepare(
        `SELECT id, name, created_at FROM players ORDER BY id ASC`
      ).all();
      return json({ players: results || [] });
    }

    if (pathname === '/api/players' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
      const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
      if (!name) return json({ error: '이름을 입력해 주세요.' }, 400);

      const existing = await env.DB.prepare(
        `SELECT id, name, created_at FROM players WHERE name = ? COLLATE NOCASE`
      ).bind(name).first();
      if (existing) {
        return json({ error: '이미 등록된 이름입니다.', player: existing }, 409);
      }

      const info = await env.DB.prepare(
        `INSERT INTO players (name) VALUES (?)`
      ).bind(name).run();
      const created = await env.DB.prepare(
        `SELECT id, name, created_at FROM players WHERE id = ?`
      ).bind(info.meta?.last_row_id).first();

      const lobbyStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('lobby'));
      await lobbyStub.fetch('https://internal/internal/lobby/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'player_created', player: created }),
      }).catch(() => {});

      return json({ player: created }, 201);
    }

    // Rooms list & creation
    if (pathname === '/api/rooms' && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const { results } = await env.DB.prepare(
        `SELECT room_number, status, play_mode, handicap,
                black_player_id, black_player_name,
                white_player_id, white_player_name,
                turn, moves_count, created_at, updated_at
         FROM rooms
         WHERE status = 'playing'
         ORDER BY updated_at DESC, room_number DESC
         LIMIT 200`
      ).all();
      return json({ rooms: results || [] });
    }

    if (pathname === '/api/rooms' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

      const blackPlayerId = Number(body.blackPlayerId);
      const whitePlayerId = Number(body.whitePlayerId);
      if (!Number.isInteger(blackPlayerId) || !Number.isInteger(whitePlayerId)) {
        return json({ error: '흑/백 대국자를 선택해 주세요.' }, 400);
      }
      if (blackPlayerId === whitePlayerId) {
        return json({ error: '서로 다른 두 사람을 선택해 주세요.' }, 400);
      }

      const hNum = Number(body.handicap);
      const handicap = HANDICAP_POINTS[hNum] ? hNum : 0;
      const playMode = body.playMode === 'local' ? 'local' : 'remote';

      const blackPlayer = await env.DB.prepare(`SELECT id, name FROM players WHERE id = ?`).bind(blackPlayerId).first();
      const whitePlayer = await env.DB.prepare(`SELECT id, name FROM players WHERE id = ?`).bind(whitePlayerId).first();
      if (!blackPlayer || !whitePlayer) {
        return json({ error: '존재하지 않는 회원입니다.' }, 400);
      }

      const nowIso = new Date().toISOString();
      const initialTurn = handicap >= 2 ? WHITE : BLACK;
      const ins = await env.DB.prepare(
        `INSERT INTO rooms (
           status, play_mode, handicap,
           black_player_id, black_player_name,
           white_player_id, white_player_name,
           turn, moves_count, created_at, updated_at
         )
         VALUES ('playing', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
        .bind(
          playMode,
          handicap,
          blackPlayer.id,
          blackPlayer.name,
          whitePlayer.id,
          whitePlayer.name,
          initialTurn,
          nowIso,
          nowIso
        )
        .run();

      const roomNumber = Number(ins.meta?.last_row_id);
      const roomStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(`room-${roomNumber}`));
      await roomStub.fetch('https://internal/internal/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roomNumber,
          playMode,
          handicap,
          blackPlayer,
          whitePlayer,
          createdAt: nowIso,
        }),
      });

      const lobbyStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('lobby'));
      await lobbyStub.fetch('https://internal/internal/lobby/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'room_created', roomNumber }),
      }).catch(() => {});

      const roomRow = await env.DB.prepare(
        `SELECT room_number, status, play_mode, handicap,
                black_player_id, black_player_name,
                white_player_id, white_player_name,
                turn, moves_count, created_at, updated_at
         FROM rooms WHERE room_number = ?`
      ).bind(roomNumber).first();

      return json({ room: roomRow }, 201);
    }

    // Room deletion: ONLY black or white player of that room may delete
    const roomDeleteMatch = pathname.match(/^\/api\/rooms\/(\d+)$/);
    if (roomDeleteMatch && request.method === 'DELETE') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const roomNumber = Number(roomDeleteMatch[1]);
      const playerId = await readPlayerIdParam(request, url);
      if (!playerId) return json({ error: '대국자 정보가 필요합니다.' }, 401);

      const room = await env.DB.prepare(
        `SELECT room_number, black_player_id, black_player_name, white_player_id, white_player_name
         FROM rooms WHERE room_number = ?`
      ).bind(roomNumber).first();
      if (!room) return json({ error: '방을 찾을 수 없습니다.' }, 404);

      if (playerId !== room.black_player_id && playerId !== room.white_player_id) {
        return json({ error: '대국자(흑 또는 백)만 방을 지울 수 있습니다.' }, 403);
      }

      const deletedByName = playerId === room.black_player_id ? room.black_player_name : room.white_player_name;
      await env.DB.prepare(`DELETE FROM rooms WHERE room_number = ?`).bind(roomNumber).run();

      const roomStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(`room-${roomNumber}`));
      await roomStub.fetch('https://internal/internal/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ roomNumber, deletedByName }),
      }).catch(() => {});

      const lobbyStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('lobby'));
      await lobbyStub.fetch('https://internal/internal/lobby/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'room_deleted', roomNumber }),
      }).catch(() => {});

      return json({ ok: true, roomNumber });
    }

    // Room subroutes forwarded to room-N Durable Object
    const roomSubMatch = pathname.match(/^\/api\/rooms\/(\d+)\/(ws|state|coach|sgf)$/);
    if (roomSubMatch) {
      const roomNumber = Number(roomSubMatch[1]);
      const roomStub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(`room-${roomNumber}`));
      return roomStub.fetch(request);
    }

    // Async resign-win alerts API
    if (pathname === '/api/alerts' && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const playerId = Number(url.searchParams.get('playerId'));
      if (!Number.isInteger(playerId) || playerId <= 0) return json({ alerts: [] });
      const { results } = await env.DB.prepare(
        `SELECT id, room_number, played_at, handicap, black_player_name, white_player_name,
                winner_id, winner_name, winner_color, resigned_by_name, moves_count, result_text
         FROM games
         WHERE winner_id = ? AND finish_type = 'resign' AND winner_ack = 0
         ORDER BY played_at DESC, id DESC
         LIMIT 20`
      ).bind(playerId).all();
      return json({ alerts: results || [] });
    }

    // Games archive (기록실)
    if (pathname === '/api/games' && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const filterPidRaw = url.searchParams.get('playerId');
      const filterPid = filterPidRaw ? Number(filterPidRaw) : null;

      let stmt;
      if (Number.isInteger(filterPid) && filterPid > 0) {
        stmt = env.DB.prepare(
          `SELECT id, room_number, played_at, handicap, play_mode,
                  black_player_id, black_player_name,
                  white_player_id, white_player_name,
                  winner_id, winner_name, winner_color,
                  finish_type, result_text, moves_count,
                  black_seconds, white_seconds, duration_sec,
                  resigned_by_name,
                  CASE WHEN moves_json IS NOT NULL AND length(moves_json) > 2 THEN 1 ELSE 0 END AS has_replay
           FROM games
           WHERE black_player_id = ? OR white_player_id = ?
           ORDER BY played_at DESC, id DESC
           LIMIT 500`
        ).bind(filterPid, filterPid);
      } else {
        stmt = env.DB.prepare(
          `SELECT id, room_number, played_at, handicap, play_mode,
                  black_player_id, black_player_name,
                  white_player_id, white_player_name,
                  winner_id, winner_name, winner_color,
                  finish_type, result_text, moves_count,
                  black_seconds, white_seconds, duration_sec,
                  resigned_by_name,
                  CASE WHEN moves_json IS NOT NULL AND length(moves_json) > 2 THEN 1 ELSE 0 END AS has_replay
           FROM games
           ORDER BY played_at DESC, id DESC
           LIMIT 500`
        );
      }

      const { results } = await stmt.all();
      const games = (results || []).map((g) => ({
        ...g,
        has_replay: Boolean(g.has_replay),
      }));

      let wins = 0;
      let losses = 0;
      if (Number.isInteger(filterPid) && filterPid > 0) {
        for (const g of games) {
          if (g.winner_id === filterPid) wins++;
          else losses++;
        }
      }

      return json({
        games,
        summary: {
          total: games.length,
          wins,
          losses,
        },
      });
    }

    const gameDetailMatch = pathname.match(/^\/api\/games\/(\d+)$/);
    if (gameDetailMatch && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const id = Number(gameDetailMatch[1]);
      const row = await env.DB.prepare(
        `SELECT id, room_number, played_at, handicap, play_mode,
                black_player_id, black_player_name,
                white_player_id, white_player_name,
                winner_id, winner_name, winner_color,
                finish_type, result_text, moves_count,
                black_seconds, white_seconds, duration_sec,
                moves_json, resigned_by_name
         FROM games WHERE id = ?`
      ).bind(id).first();
      if (!row) return json({ error: '기록을 찾을 수 없습니다.' }, 404);

      let moves = [];
      if (row.moves_json) {
        try {
          const parsed = JSON.parse(row.moves_json);
          if (Array.isArray(parsed)) moves = parsed;
        } catch {}
      }
      const { moves_json, ...rest } = row;
      return json({ game: { ...rest, moves } });
    }

    // Delete game record: ONLY black or white player of that game may delete
    if (gameDetailMatch && request.method === 'DELETE') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const id = Number(gameDetailMatch[1]);
      const playerId = await readPlayerIdParam(request, url);
      if (!playerId) return json({ error: '대국자 정보가 필요합니다.' }, 401);

      const row = await env.DB.prepare(
        `SELECT id, black_player_id, white_player_id FROM games WHERE id = ?`
      ).bind(id).first();
      if (!row) return json({ error: '기록을 찾을 수 없습니다.' }, 404);

      if (playerId !== row.black_player_id && playerId !== row.white_player_id) {
        return json({ error: '대국자(흑 또는 백)만 기록을 지울 수 있습니다.' }, 403);
      }

      await env.DB.prepare(`DELETE FROM games WHERE id = ?`).bind(id).run();
      return json({ ok: true, id });
    }

    const gameAckMatch = pathname.match(/^\/api\/games\/(\d+)\/ack$/);
    if (gameAckMatch && request.method === 'POST') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const id = Number(gameAckMatch[1]);
      const playerId = await readPlayerIdParam(request, url);
      if (!playerId) return json({ error: 'playerId required' }, 400);

      await env.DB.prepare(
        `UPDATE games SET winner_ack = 1 WHERE id = ? AND winner_id = ?`
      ).bind(id, playerId).run();

      return json({ ok: true, id });
    }

    return env.ASSETS.fetch(request);
  },
};
