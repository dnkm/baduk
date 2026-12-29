/**
 * Cloudflare Worker + D1 (평생 로그 기록실) + Durable Object (단일 룸 실시간 원격 대국)
 * Player mapping: 'dad' = 김연성(아빠), 'me' = 김철호(나)
 */

const SIZE = 19;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const SINGLE_ROOM_ID = 'main';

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

function idx(x, y) {
  return y * SIZE + x;
}

function inBounds(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

function boardKey(board) {
  return board.join('');
}

function getBlackPlayer(whitePlayer) {
  return whitePlayer === 'dad' ? 'me' : 'dad';
}

function getTurnPlayer(turn, whitePlayer) {
  return turn === WHITE ? whitePlayer : getBlackPlayer(whitePlayer);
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

function createRoomState({ handicap = 0, whitePlayer = 'dad', playMode = 'remote', status = 'idle', lastResult = null } = {}) {
  const h = HANDICAP_POINTS[handicap] ? Number(handicap) : 0;
  const wp = whitePlayer === 'me' ? 'me' : 'dad';
  const pm = playMode === 'local' ? 'local' : 'remote';
  const board = new Array(SIZE * SIZE).fill(EMPTY);
  const points = HANDICAP_POINTS[h] || [];
  for (const [x, y] of points) {
    board[idx(x, y)] = BLACK;
  }
  const now = Date.now();
  return {
    status, // 'idle' | 'playing' | 'finished'
    playMode: pm, // 'remote' | 'local'
    board,
    turn: points.length >= 2 ? WHITE : BLACK,
    handicap: h,
    whitePlayer: wp,
    lastMove: null,
    history: [],
    moves: [],
    startedAt: status === 'playing' ? now : null,
    turnStartedAt: status === 'playing' ? now : null,
    timeMs: { dad: 0, me: 0 },
    lastResult,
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
  const wp = state.whitePlayer === 'me' ? '김철호' : '김연성';
  const bp = state.whitePlayer === 'me' ? '김연성' : '김철호';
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

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
  }

  async ensureState() {
    if (this.state) return this.state;
    const saved = await this.ctx.storage.get('roomState');
    if (saved && Array.isArray(saved.board) && saved.board.length === SIZE * SIZE) {
      if (!saved.status) {
        saved.status = saved.started ? 'playing' : 'idle';
      }
      if (saved.playMode !== 'local' && saved.playMode !== 'remote') {
        saved.playMode = 'remote';
      }
      if (saved.whitePlayer !== 'dad' && saved.whitePlayer !== 'me') {
        saved.whitePlayer = 'dad';
      }
      if (!saved.timeMs || typeof saved.timeMs !== 'object') {
        saved.timeMs = { dad: 0, me: 0 };
      }
      if (typeof saved.coachEnabled !== 'boolean') {
        saved.coachEnabled = true;
      }
      saved.coachAnalysis = (await this.ctx.storage.get('coachAnalysis')) || null;
      this.state = saved;
    } else {
      this.state = createRoomState({ status: 'idle' });
      this.state.coachEnabled = true;
      this.state.coachAnalysis = null;
    }
    return this.state;
  }

  async saveState() {
    if (!this.state) return;
    this.state.updatedAt = Date.now();
    if (this.state.history.length > 320) {
      this.state.history = this.state.history.slice(-320);
    }
    await this.ctx.storage.put('roomState', this.state);
  }

  getOnlinePlayers() {
    const players = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const meta = ws.deserializeAttachment();
        if (meta && (meta.player === 'dad' || meta.player === 'me')) {
          players.add(meta.player);
        }
      } catch {}
    }
    return Array.from(players);
  }

  getSocketPlayer(ws) {
    try {
      const meta = ws.deserializeAttachment();
      if (meta && (meta.player === 'dad' || meta.player === 'me')) {
        return meta.player;
      }
    } catch {}
    return null;
  }

  computeCaptures() {
    const sim = new Uint8Array(SIZE * SIZE);
    const h = Number(this.state.handicap) || 0;
    for (const [x, y] of HANDICAP_POINTS[h] || []) {
      sim[idx(x, y)] = BLACK;
    }

    let byBlack = 0;
    let byWhite = 0;

    for (const m of this.state.moves || []) {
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

  getSyncPayload(type = 'sync', extra = {}) {
    const sockets = this.ctx.getWebSockets();
    const onlinePlayers = this.getOnlinePlayers();
    const captures = this.computeCaptures();
    return JSON.stringify({
      type,
      serverNow: Date.now(),
      peers: sockets.length,
      onlinePlayers,
      coachEnabled: this.state.coachEnabled !== false,
      coachAnalysis: this.state.coachAnalysis || null,
      state: {
        status: this.state.status,
        playMode: this.state.playMode || 'remote',
        board: this.state.board,
        turn: this.state.turn,
        handicap: this.state.handicap,
        whitePlayer: this.state.whitePlayer,
        blackPlayer: getBlackPlayer(this.state.whitePlayer),
        turnPlayer: getTurnPlayer(this.state.turn, this.state.whitePlayer),
        lastMove: this.state.lastMove,
        canUndo: this.state.status === 'playing' && this.state.history.length > 0,
        movesCount: this.state.moves.length,
        moves: this.state.moves,
        captures,
        startedAt: this.state.startedAt,
        turnStartedAt: this.state.turnStartedAt,
        timeMs: this.state.timeMs,
        lastResult: this.state.lastResult || null,
        updatedAt: this.state.updatedAt,
      },
      ...extra,
    });
  }

  broadcast(type = 'sync', extra = {}) {
    const payload = this.getSyncPayload(type, extra);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {}
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith('/api/learn/')) {
      return this.handleLearnRequest(request, pathname);
    }

    await this.ensureState();

    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      if (pathname === '/api/state' && request.method === 'GET') {
        const h = Number(this.state.handicap) || 0;
        return json({
          status: this.state.status,
          playMode: this.state.playMode || 'remote',
          handicap: h,
          handicapStones: HANDICAP_POINTS[h] || [],
          whitePlayer: this.state.whitePlayer,
          blackPlayer: getBlackPlayer(this.state.whitePlayer),
          turn: this.state.turn,
          turnPlayer: getTurnPlayer(this.state.turn, this.state.whitePlayer),
          movesCount: this.state.moves.length,
          moves: this.state.moves,
          lastMove: this.state.lastMove,
          coachEnabled: this.state.coachEnabled !== false,
          updatedAt: this.state.updatedAt,
        });
      }

      if (pathname === '/api/coach' && request.method === 'GET') {
        return json({
          enabled: this.state.coachEnabled !== false,
          analysis: this.state.coachAnalysis || null,
          movesCount: this.state.moves.length,
          status: this.state.status,
          handicap: this.state.handicap,
          turn: this.state.turn,
          updatedAt: this.state.updatedAt,
        });
      }

      if (pathname === '/api/coach' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }

        const topMoves = Array.isArray(body.topMoves)
          ? body.topMoves.slice(0, 5).map((m, i) => ({
              order: Number(m.order) || i + 1,
              label: m.label ? String(m.label).slice(0, 12) : '',
              shortLabel: m.shortLabel ? String(m.shortLabel).slice(0, 8) : '',
              move: String(m.move || ''),
              x: Number.isInteger(m.x) ? m.x : null,
              y: Number.isInteger(m.y) ? m.y : null,
              humanPrior: typeof m.humanPrior === 'number' ? m.humanPrior : null,
              winrateBlack: typeof m.winrateBlack === 'number' ? m.winrateBlack : null,
              scoreLeadBlack: typeof m.scoreLeadBlack === 'number' ? m.scoreLeadBlack : null,
              visits: Number(m.visits) || 0,
              pv: Array.isArray(m.pv) ? m.pv.slice(0, 12) : [],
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
          model: String(body.model || 'KataGo').slice(0, 64),
          topMoves,
        };

        await this.ctx.storage.put('coachAnalysis', this.state.coachAnalysis);
        this.broadcast('coach');
        return json({ ok: true, analysis: this.state.coachAnalysis });
      }

      if (pathname === '/api/coach/toggle' && request.method === 'POST') {
        let body = {};
        try {
          body = await request.json();
        } catch {}
        this.state.coachEnabled = Boolean(body.enabled);
        await this.saveState();
        this.broadcast('coach_toggle');
        return json({ ok: true, enabled: this.state.coachEnabled });
      }

      if (pathname === '/api/sgf' && request.method === 'GET') {
        const sgf = buildSgf(this.state);
        return new Response(sgf, {
          status: 200,
          headers: {
            'content-type': 'application/x-go-sgf; charset=utf-8',
            'content-disposition': 'attachment; filename="baduk.sgf"',
            'cache-control': 'no-store',
          },
        });
      }

      return json({
        ok: true,
        status: this.state.status,
        peers: this.ctx.getWebSockets().length,
        handicap: this.state.handicap,
        whitePlayer: this.state.whitePlayer,
        movesCount: this.state.moves.length,
        coachEnabled: this.state.coachEnabled !== false,
      });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    this.broadcast('sync');

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, rawMessage) {
    await this.ensureState();

    let msg;
    try {
      msg = JSON.parse(typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage));
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      try {
        ws.send(JSON.stringify({
          type: 'pong',
          serverNow: Date.now(),
          peers: this.ctx.getWebSockets().length,
          onlinePlayers: this.getOnlinePlayers(),
        }));
      } catch {}
      return;
    }

    if (msg.type === 'request_sync') {
      try {
        ws.send(this.getSyncPayload('sync'));
      } catch {}
      return;
    }

    if (msg.type === 'set_player') {
      const player = msg.player === 'dad' ? 'dad' : msg.player === 'me' ? 'me' : null;
      if (player) {
        try {
          ws.serializeAttachment({ player });
        } catch {}
        this.broadcast('sync', { event: 'peer_change' });
      }
      return;
    }

    if (msg.type === 'new_game') {
      const h = Number(msg.handicap);
      const handicap = HANDICAP_POINTS[h] ? h : 0;
      const whitePlayer = msg.whitePlayer === 'me' ? 'me' : 'dad';
      const playMode = msg.playMode === 'local' ? 'local' : 'remote';
      this.state = createRoomState({
        handicap,
        whitePlayer,
        playMode,
        status: 'playing',
        lastResult: null,
      });
      await this.saveState();
      this.broadcast('sync', { event: 'new_game' });
      return;
    }

    if (msg.type === 'game_finished') {
      const now = Date.now();
      const timeMs = {
        dad: Number(this.state.timeMs?.dad) || 0,
        me: Number(this.state.timeMs?.me) || 0,
      };
      if (this.state.status === 'playing' && this.state.turnStartedAt) {
        const elapsed = Math.max(0, now - this.state.turnStartedAt);
        const tp = getTurnPlayer(this.state.turn, this.state.whitePlayer);
        timeMs[tp] = (timeMs[tp] || 0) + elapsed;
      }

      const lastResult = {
        winner: msg.lastResult?.winner === 'me' ? 'me' : 'dad',
        result_text: String(msg.lastResult?.result_text || '불계').trim().slice(0, 40) || '불계',
        handicap: this.state.handicap,
        white_player: this.state.whitePlayer,
        play_mode: this.state.playMode || 'remote',
        moves_count: this.state.moves.length,
        dad_seconds: Math.round(timeMs.dad / 1000),
        me_seconds: Math.round(timeMs.me / 1000),
        duration_sec: Math.round((timeMs.dad + timeMs.me) / 1000),
        memo: msg.lastResult?.memo ? String(msg.lastResult.memo).trim().slice(0, 120) : null,
        finishedAt: new Date(now).toISOString(),
      };

      this.state = createRoomState({
        handicap: this.state.handicap,
        whitePlayer: this.state.whitePlayer,
        playMode: this.state.playMode || 'remote',
        status: 'finished',
        lastResult,
      });
      await this.saveState();
      this.broadcast('sync', { event: 'game_finished', lastResult });
      return;
    }

    if (msg.type === 'undo') {
      if (this.state.status !== 'playing') return;
      if (this.state.history.length === 0) return;

      const prev = this.state.history[this.state.history.length - 1];
      if ((this.state.playMode || 'remote') !== 'local') {
        const socketPlayer = this.getSocketPlayer(ws);
        const prevMover = getTurnPlayer(prev.turn, this.state.whitePlayer);
        if (!socketPlayer || socketPlayer !== prevMover) {
          try {
            ws.send(JSON.stringify({ type: 'rejected', reason: 'not_your_undo' }));
          } catch {}
          return;
        }
      }

      const now = Date.now();
      if (this.state.turnStartedAt) {
        const elapsed = Math.max(0, now - this.state.turnStartedAt);
        const tp = getTurnPlayer(this.state.turn, this.state.whitePlayer);
        this.state.timeMs[tp] = (this.state.timeMs[tp] || 0) + elapsed;
      }

      this.state.history.pop();
      this.state.board = prev.board;
      this.state.turn = prev.turn;
      this.state.lastMove = prev.lastMove;
      this.state.moves.pop();
      this.state.turnStartedAt = now;
      await this.saveState();
      this.broadcast('sync', { event: 'undo' });
      return;
    }

    if (msg.type === 'place_stone') {
      if (this.state.status !== 'playing') return;

      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!inBounds(x, y)) return;
      if (this.state.board[idx(x, y)] !== EMPTY) return;

      // Strict "own stone only" rule in remote mode (even when playing asynchronously one by one)
      const turnPlayer = getTurnPlayer(this.state.turn, this.state.whitePlayer);
      if ((this.state.playMode || 'remote') !== 'local') {
        const socketPlayer = this.getSocketPlayer(ws);
        if (!socketPlayer || socketPlayer !== turnPlayer) {
          try {
            ws.send(JSON.stringify({ type: 'rejected', reason: 'not_your_turn' }));
          } catch {}
          return;
        }
      }

      const nextBoard = this.state.board.slice();
      const color = this.state.turn;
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

      // Suicide check
      const ownGroup = getGroupAndLiberties(nextBoard, x, y);
      if (ownGroup.liberties === 0) {
        try {
          ws.send(JSON.stringify({ type: 'rejected', reason: 'suicide' }));
        } catch {}
        return;
      }

      // Ko check
      if (this.state.history.length > 0) {
        const prev = this.state.history[this.state.history.length - 1];
        if (prev.key === boardKey(nextBoard)) {
          try {
            ws.send(JSON.stringify({ type: 'rejected', reason: 'ko' }));
          } catch {}
          return;
        }
      }

      // Accumulate thinking time for the player who just moved
      const now = Date.now();
      if (this.state.turnStartedAt) {
        const elapsed = Math.max(0, now - this.state.turnStartedAt);
        this.state.timeMs[turnPlayer] = (this.state.timeMs[turnPlayer] || 0) + elapsed;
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

      await this.saveState();
      this.broadcast('sync', { event: 'move', capturedCount, color });
    }
  }

  async webSocketClose() {
    this.broadcast('sync', { event: 'peer_change' });
  }

  async webSocketError() {
    this.broadcast('sync', { event: 'peer_change' });
  }

  // Isolated single-player vs AI learning room (uses DO idFromName('learn'))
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
    const sim = new Uint8Array(SIZE * SIZE);
    for (const [x, y] of HANDICAP_POINTS[st.handicap] || []) sim[idx(x, y)] = BLACK;
    let byBlack = 0;
    let byWhite = 0;
    for (const m of st.moves || []) {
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

    // Request winrate evaluation of a tapped move WITHOUT committing it to the board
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

    // Final commit of player's chosen move -> lock board until AI reply + next 1-5 precompute complete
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

    // Colab endpoint: either deliver evalResult for pendingEval OR deliver aiMove + precomputed 1-5 candidates together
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

      // Only apply aiMove + precomputed if state matches expected movesCount (prevents stale overwrites)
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

    if (pathname.startsWith('/api/learn/')) {
      const learnId = env.GAME_ROOM.idFromName('learn');
      const learnStub = env.GAME_ROOM.get(learnId);
      return learnStub.fetch(request);
    }

    if (
      pathname === '/api/room' ||
      pathname.startsWith('/api/room/') ||
      pathname === '/api/state' ||
      pathname === '/api/coach' ||
      pathname === '/api/coach/toggle' ||
      pathname === '/api/sgf'
    ) {
      const id = env.GAME_ROOM.idFromName(SINGLE_ROOM_ID);
      const stub = env.GAME_ROOM.get(id);
      return stub.fetch(request);
    }

    if (pathname === '/coach' || pathname === '/coach/') {
      const coachUrl = new URL('/coach.html', request.url);
      return env.ASSETS.fetch(new Request(coachUrl, request));
    }

    if (pathname === '/learn' || pathname === '/learn/') {
      const learnUrl = new URL('/learn.html', request.url);
      return env.ASSETS.fetch(new Request(learnUrl, request));
    }

    if (pathname === '/api/games' && request.method === 'GET') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);

      const { results } = await env.DB.prepare(
        `SELECT id, played_at, handicap, winner, white_player, result_text, moves_count,
                dad_seconds, me_seconds, duration_sec, mode, memo
         FROM games
         ORDER BY played_at DESC, id DESC
         LIMIT 500`
      ).all();

      let dadWins = 0;
      let meWins = 0;
      for (const row of results || []) {
        if (row.winner === 'dad') dadWins++;
        else if (row.winner === 'me') meWins++;
      }

      return json({
        games: results || [],
        summary: {
          total: (results || []).length,
          dadWins,
          meWins,
        },
      });
    }

    if (pathname === '/api/games' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);

      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }

      const winner = body.winner === 'dad' ? 'dad' : body.winner === 'me' ? 'me' : null;
      if (!winner) return json({ error: 'winner must be "dad" or "me"' }, 400);

      const whitePlayer = body.white_player === 'dad' ? 'dad' : body.white_player === 'me' ? 'me' : null;
      const handicapNum = Number(body.handicap);
      const handicap = Number.isInteger(handicapNum) && handicapNum >= 0 && handicapNum <= 9 ? handicapNum : 0;
      const resultText = String(body.result_text || '불계').trim().slice(0, 40) || '불계';
      const memo = body.memo ? String(body.memo).trim().slice(0, 200) : null;
      const mode = body.mode === 'remote' ? 'remote' : 'local';
      const moves = Array.isArray(body.moves) ? body.moves : null;
      const movesCount = Number.isInteger(body.moves_count)
        ? body.moves_count
        : moves
          ? moves.length
          : 0;
      const dadSeconds = Math.max(0, Math.round(Number(body.dad_seconds) || 0));
      const meSeconds = Math.max(0, Math.round(Number(body.me_seconds) || 0));
      const durationSec = Math.max(0, Math.round(Number(body.duration_sec) || dadSeconds + meSeconds));
      const movesJson = moves ? JSON.stringify(moves) : null;
      const playedAt = body.played_at ? String(body.played_at) : new Date().toISOString();

      const info = await env.DB.prepare(
        `INSERT INTO games (
           played_at, handicap, winner, white_player, result_text,
           moves_count, dad_seconds, me_seconds, duration_sec, moves_json, mode, memo
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          playedAt,
          handicap,
          winner,
          whitePlayer,
          resultText,
          movesCount,
          dadSeconds,
          meSeconds,
          durationSec,
          movesJson,
          mode,
          memo
        )
        .run();

      return json(
        {
          id: info.meta?.last_row_id,
          played_at: playedAt,
          handicap,
          winner,
          white_player: whitePlayer,
          result_text: resultText,
          moves_count: movesCount,
          dad_seconds: dadSeconds,
          me_seconds: meSeconds,
          duration_sec: durationSec,
          mode,
          memo,
        },
        201
      );
    }

    const deleteMatch = pathname.match(/^\/api\/games\/(\d+)$/);
    if (deleteMatch && request.method === 'DELETE') {
      if (!env.DB) return json({ error: 'D1 not bound' }, 503);
      const id = Number(deleteMatch[1]);
      await env.DB.prepare('DELETE FROM games WHERE id = ?').bind(id).run();
      return json({ ok: true, id });
    }

    return env.ASSETS.fetch(request);
  },
};
