/**
 * Snakes & Ladders — Main Application
 * Modular ES6 architecture: game logic separated from UI.
 */

/* ============================================
   CONFIGURATION
   ============================================ */
const GameConfig = {
  BOARD_SIZE: 10,
  WINNING_SQUARE: 100,
  START_SQUARE: 1,
  STORAGE_KEY: 'snakesLaddersSave',
  STATS_KEY: 'snakesLaddersStats',
  SETTINGS_KEY: 'snakesLaddersSettings',

  LADDERS: {
    1: 38, 4: 14, 9: 31, 21: 42, 28: 84,
    36: 44, 51: 67, 71: 91, 80: 100
  },

  SNAKES: {
    16: 6, 47: 26, 49: 11, 56: 53, 62: 19,
    64: 60, 87: 24, 93: 73, 95: 75, 98: 78
  },

  PLAYER_COLORS: ['p1', 'p2'],
  AI_DELAY: 1200,
  DICE_ROLL_DURATION: 800,
  MOVE_STEP_DELAY: 280
};

/* ============================================
   BOARD UTILITIES
   ============================================ */
class BoardUtils {
  /** Convert square number (1–100) to grid row/col (0-indexed, row 0 = top). */
  static squareToGrid(square) {
    const size = GameConfig.BOARD_SIZE;
    const rowFromBottom = Math.floor((square - 1) / size);
    const colInRow = (square - 1) % size;
    const row = size - 1 - rowFromBottom;
    const col = rowFromBottom % 2 === 0 ? colInRow : size - 1 - colInRow;
    return { row, col };
  }

  /** Build ordered cell list for DOM (top row first, zigzag preserved). */
  static getCellOrder() {
    const size = GameConfig.BOARD_SIZE;
    const cells = [];
    for (let row = 0; row < size; row++) {
      const rowFromBottom = size - 1 - row;
      for (let col = 0; col < size; col++) {
        const colInRow = rowFromBottom % 2 === 0 ? col : size - 1 - col;
        const square = rowFromBottom * size + colInRow + 1;
        cells.push({ square, row, col });
      }
    }
    return cells;
  }

  static getPath(from, to) {
    const path = [];
    const step = from < to ? 1 : -1;
    for (let s = from + step; step > 0 ? s <= to : s >= to; s += step) {
      path.push(s);
    }
    return path;
  }
}

/* ============================================
   GAME ENGINE — Pure game logic
   ============================================ */
class GameEngine {
  constructor() {
    this.reset();
  }

  reset(mode = 'pvp', playerNames = ['Player 1', 'Player 2']) {
    this.mode = mode;
    this.players = playerNames.map((name, i) => ({
      id: i,
      name,
      position: GameConfig.START_SQUARE,
      rolls: 0,
      isAI: mode === 'pve' && i === 1
    }));
    this.currentPlayerIndex = 0;
    this.totalRolls = 0;
    this.status = 'playing'; // playing | paused | won
    this.winner = null;
    this.lastDice = null;
    this.history = [];
    this.undoStack = [];
    this.pendingExactRoll = false;
  }

  get currentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  /** Check if a dice roll is valid (exact roll rule for square 100). */
  canMove(dice) {
    const player = this.currentPlayer;
    const target = player.position + dice;
    if (target > GameConfig.WINNING_SQUARE) return false;
    return true;
  }

  /** Roll dice (1–6). Returns value; does not apply move. */
  rollDice() {
    return Math.floor(Math.random() * 6) + 1;
  }

  /** Apply a dice roll and return move result. */
  applyRoll(dice) {
    const snapshot = this._createSnapshot();
    const player = this.currentPlayer;
    const from = player.position;

    player.rolls++;
    this.totalRolls++;
    this.lastDice = dice;

    if (!this.canMove(dice)) {
      const entry = {
        player: player.name,
        dice,
        from,
        to: from,
        type: 'skip',
        message: `${player.name} rolled ${dice} — need exact roll to reach 100!`
      };
      this.history.push(entry);
      this._nextPlayer();
      this.undoStack.push({ snapshot, entry });
      return { dice, from, to: from, path: [], type: 'skip', message: entry.message };
    }

    const to = from + dice;
    const path = BoardUtils.getPath(from, to);
    player.position = to;

    let type = 'move';
    let message = `${player.name} rolled ${dice} and moved to ${to}`;
    let finalPosition = to;

    if (GameConfig.LADDERS[to]) {
      finalPosition = GameConfig.LADDERS[to];
      type = 'ladder';
      message = `🪜 Ladder! ${player.name} climbs from ${to} to ${finalPosition}!`;
      player.position = finalPosition;
    } else if (GameConfig.SNAKES[to]) {
      finalPosition = GameConfig.SNAKES[to];
      type = 'snake';
      message = `🐍 Snake! ${player.name} slides from ${to} to ${finalPosition}!`;
      player.position = finalPosition;
    }

    if (player.position === GameConfig.WINNING_SQUARE) {
      this.status = 'won';
      this.winner = player;
      type = 'win';
      message = `🏆 ${player.name} wins the game!`;
    }

    const entry = { player: player.name, dice, from, to: player.position, type, message };
    this.history.push(entry);
    this.undoStack.push({ snapshot, entry });

    if (this.status !== 'won') {
      this._nextPlayer();
    }

    return {
      dice,
      from,
      to: player.position,
      path,
      slideFrom: type === 'ladder' || type === 'snake' ? to : null,
      type,
      message
    };
  }

  _nextPlayer() {
    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
  }

  _createSnapshot() {
    return {
      players: this.players.map(p => ({ ...p })),
      currentPlayerIndex: this.currentPlayerIndex,
      totalRolls: this.totalRolls,
      status: this.status,
      winner: this.winner ? { ...this.winner } : null,
      lastDice: this.lastDice,
      history: [...this.history]
    };
  }

  /** Restore previous state (undo last roll). */
  undo() {
    if (this.undoStack.length === 0) return false;
    const { snapshot } = this.undoStack.pop();
    this.players = snapshot.players.map(p => ({ ...p }));
    this.currentPlayerIndex = snapshot.currentPlayerIndex;
    this.totalRolls = snapshot.totalRolls;
    this.status = snapshot.status;
    this.winner = snapshot.winner;
    this.lastDice = snapshot.lastDice;
    this.history = snapshot.history;
    return true;
  }

  pause() {
    if (this.status === 'playing') this.status = 'paused';
  }

  resume() {
    if (this.status === 'paused') this.status = 'playing';
  }

  serialize() {
    return {
      mode: this.mode,
      players: this.players,
      currentPlayerIndex: this.currentPlayerIndex,
      totalRolls: this.totalRolls,
      status: this.status,
      winner: this.winner,
      lastDice: this.lastDice,
      history: this.history,
      undoStack: []
    };
  }

  deserialize(data) {
    if (!data) return false;
    Object.assign(this, {
      mode: data.mode,
      players: data.players,
      currentPlayerIndex: data.currentPlayerIndex,
      totalRolls: data.totalRolls,
      status: data.status,
      winner: data.winner,
      lastDice: data.lastDice,
      history: data.history || [],
      undoStack: []
    });
    return true;
  }
}

/* ============================================
   SOUND MANAGER — Web Audio API (no external files)
   ============================================ */
class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  _getContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setEnabled(val) {
    this.enabled = val;
  }

  _playTone(freq, duration, type = 'sine', volume = 0.15) {
    if (!this.enabled) return;
    try {
      const ctx = this._getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (_) { /* audio unavailable */ }
  }

  playDice() {
    if (!this.enabled) return;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => this._playTone(200 + Math.random() * 400, 0.05, 'square', 0.08), i * 60);
    }
  }

  playLadder() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this._playTone(f, 0.2, 'sine', 0.12), i * 100);
    });
  }

  playSnake() {
    [400, 350, 300, 200].forEach((f, i) => {
      setTimeout(() => this._playTone(f, 0.25, 'sawtooth', 0.1), i * 120);
    });
  }

  playWin() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      setTimeout(() => this._playTone(f, 0.3, 'sine', 0.15), i * 150);
    });
  }
}

/* ============================================
   STORAGE & STATISTICS
   ============================================ */
class StorageManager {
  static save(gameState) {
    try {
      localStorage.setItem(GameConfig.STORAGE_KEY, JSON.stringify(gameState));
    } catch (_) { /* quota exceeded */ }
  }

  static load() {
    try {
      const raw = localStorage.getItem(GameConfig.STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  static clearSave() {
    localStorage.removeItem(GameConfig.STORAGE_KEY);
  }

  static getSettings() {
    try {
      const raw = localStorage.getItem(GameConfig.SETTINGS_KEY);
      return raw ? JSON.parse(raw) : { sound: true, darkMode: false };
    } catch (_) {
      return { sound: true, darkMode: false };
    }
  }

  static saveSettings(settings) {
    localStorage.setItem(GameConfig.SETTINGS_KEY, JSON.stringify(settings));
  }

  static getStats() {
    try {
      const raw = localStorage.getItem(GameConfig.STATS_KEY);
      return raw ? JSON.parse(raw) : { games: 0, wins: {} };
    } catch (_) {
      return { games: 0, wins: {} };
    }
  }

  static recordWin(winnerName) {
    const stats = StorageManager.getStats();
    stats.games++;
    stats.wins[winnerName] = (stats.wins[winnerName] || 0) + 1;
    localStorage.setItem(GameConfig.STATS_KEY, JSON.stringify(stats));
    return stats;
  }
}

/* ============================================
   CONFETTI EFFECT
   ============================================ */
class ConfettiEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.animating = false;
  }

  launch() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.particles = [];
    const colors = ['#ffd700', '#ff6b6b', '#4ecdc4', '#a78bfa', '#51cf66', '#ff922b'];
    for (let i = 0; i < 150; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: -20 - Math.random() * 100,
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 4,
        vy: 2 + Math.random() * 4,
        rot: Math.random() * 360,
        vr: (Math.random() - 0.5) * 10
      });
    }
    if (!this.animating) {
      this.animating = true;
      this._animate();
    }
  }

  _animate() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let alive = 0;
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.rot += p.vr;
      if (p.y < this.canvas.height + 50) alive++;
      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate((p.rot * Math.PI) / 180);
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      this.ctx.restore();
    }
    if (alive > 0) {
      requestAnimationFrame(() => this._animate());
    } else {
      this.animating = false;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}

/* ============================================
   UI CONTROLLER — DOM & visual updates
   ============================================ */
class UIController {
  constructor(app) {
    this.app = app;
    this.cellMap = new Map();
    this.boardRect = null;
    this._cacheElements();
  }

  _cacheElements() {
    const ids = [
      'setup-screen', 'game-screen', 'board', 'board-overlay', 'tokens-layer',
      'dice', 'btn-roll', 'dice-message', 'current-player-display', 'current-player-name',
      'scoreboard', 'total-rolls', 'move-history', 'game-status', 'toast',
      'pause-overlay', 'settings-modal', 'winner-modal', 'winner-title', 'winner-message',
      'winner-stats', 'stats-preview', 'btn-undo', 'player2-group', 'btn-resume'
    ];
    this.el = {};
    ids.forEach(id => { this.el[id.replace(/-/g, '_')] = document.getElementById(id); });
    // Fix naming for hyphenated ids
    this.el.setupScreen = document.getElementById('setup-screen');
    this.el.gameScreen = document.getElementById('game-screen');
    this.el.board = document.getElementById('board');
    this.el.boardOverlay = document.getElementById('board-overlay');
    this.el.tokensLayer = document.getElementById('tokens-layer');
    this.el.dice = document.getElementById('dice');
    this.el.btnRoll = document.getElementById('btn-roll');
    this.el.diceMessage = document.getElementById('dice-message');
    this.el.currentPlayerDisplay = document.getElementById('current-player-display');
    this.el.currentPlayerName = document.getElementById('current-player-name');
    this.el.scoreboard = document.getElementById('scoreboard');
    this.el.totalRolls = document.getElementById('total-rolls');
    this.el.moveHistory = document.getElementById('move-history');
    this.el.gameStatus = document.getElementById('game-status');
    this.el.toast = document.getElementById('toast');
    this.el.pauseOverlay = document.getElementById('pause-overlay');
    this.el.settingsModal = document.getElementById('settings-modal');
    this.el.winnerModal = document.getElementById('winner-modal');
    this.el.winnerTitle = document.getElementById('winner-title');
    this.el.winnerMessage = document.getElementById('winner-message');
    this.el.winnerStats = document.getElementById('winner-stats');
    this.el.statsPreview = document.getElementById('stats-preview');
    this.el.btnUndo = document.getElementById('btn-undo');
    this.el.player2Group = document.getElementById('player2-group');
    this.el.btnResume = document.getElementById('btn-resume');
  }

  showScreen(name) {
    this.el.setupScreen.classList.toggle('active', name === 'setup');
    this.el.gameScreen.classList.toggle('active', name === 'game');
  }

  renderBoard() {
    const board = this.el.board;
    board.innerHTML = '';
    this.cellMap.clear();

    BoardUtils.getCellOrder().forEach(({ square, row, col }) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.square = square;
      cell.dataset.row = row;
      cell.dataset.col = col;
      if (square === 1) cell.classList.add('start');
      if (square === 100) cell.classList.add('finish');
      cell.innerHTML = `<span class="cell-num">${square}</span>`;
      board.appendChild(cell);
      this.cellMap.set(square, cell);
    });

    requestAnimationFrame(() => {
      this._drawSnakesAndLadders();
      this.renderTokens(this.app.engine.players);
    });
  }

  _getCellCenter(square) {
    const cell = this.cellMap.get(square);
    const board = this.el.board;
    if (!cell || !board) return { x: 0, y: 0 };
    const boardRect = board.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    return {
      x: cellRect.left - boardRect.left + cellRect.width / 2,
      y: cellRect.top - boardRect.top + cellRect.height / 2
    };
  }

  _drawSnakesAndLadders() {
    const svg = this.el.boardOverlay;
    const board = this.el.board;
    const rect = board.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    svg.innerHTML = '';

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <linearGradient id="ladderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" style="stop-color:#8B6914"/>
        <stop offset="100%" style="stop-color:#D4A017"/>
      </linearGradient>
      <linearGradient id="snakeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" style="stop-color:#2d6a4f"/>
        <stop offset="100%" style="stop-color:#40916c"/>
      </linearGradient>
    `;
    svg.appendChild(defs);

    Object.entries(GameConfig.LADDERS).forEach(([from, to]) => {
      this._drawLadder(svg, +from, +to);
    });

    Object.entries(GameConfig.SNAKES).forEach(([from, to]) => {
      this._drawSnake(svg, +from, +to);
    });
  }

  _drawLadder(svg, from, to) {
    const start = this._getCellCenter(from);
    const end = this._getCellCenter(to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len * 8;
    const ny = dx / len * 8;

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('opacity', '0.85');

    // Rails
    [[nx, ny], [-nx, -ny]].forEach(([ox, oy]) => {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', start.x + ox);
      line.setAttribute('y1', start.y + oy);
      line.setAttribute('x2', end.x + ox);
      line.setAttribute('y2', end.y + oy);
      line.setAttribute('stroke', 'url(#ladderGrad)');
      line.setAttribute('stroke-width', '4');
      line.setAttribute('stroke-linecap', 'round');
      g.appendChild(line);
    });

    // Rungs
    const rungs = Math.max(3, Math.floor(len / 25));
    for (let i = 1; i < rungs; i++) {
      const t = i / rungs;
      const mx = start.x + dx * t;
      const my = start.y + dy * t;
      const rung = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      rung.setAttribute('x1', mx + nx);
      rung.setAttribute('y1', my + ny);
      rung.setAttribute('x2', mx - nx);
      rung.setAttribute('y2', my - ny);
      rung.setAttribute('stroke', '#D4A017');
      rung.setAttribute('stroke-width', '3');
      rung.setAttribute('stroke-linecap', 'round');
      g.appendChild(rung);
    }

    svg.appendChild(g);
  }

  _drawSnake(svg, from, to) {
    const start = this._getCellCenter(from);
    const end = this._getCellCenter(to);
    const curve = ((from * 7 + to * 3) % 2 === 0 ? 1 : -1) * 30;
    const midX = (start.x + end.x) / 2 + curve;
    const midY = (start.y + end.y) / 2;

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M ${start.x} ${start.y} Q ${midX} ${midY} ${end.x} ${end.y}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'url(#snakeGrad)');
    path.setAttribute('stroke-width', '10');
    path.setAttribute('stroke-linecap', 'round');
    g.appendChild(path);

    // Head
    const head = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    head.setAttribute('cx', start.x);
    head.setAttribute('cy', start.y);
    head.setAttribute('r', '7');
    head.setAttribute('fill', '#2d6a4f');
    g.appendChild(head);

    // Eyes
    [-3, 3].forEach(offset => {
      const eye = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      eye.setAttribute('cx', start.x + offset);
      eye.setAttribute('cy', start.y - 3);
      eye.setAttribute('r', '2');
      eye.setAttribute('fill', '#fff');
      g.appendChild(eye);
    });

    // Tail
    const tail = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    tail.setAttribute('cx', end.x);
    tail.setAttribute('cy', end.y);
    tail.setAttribute('r', '4');
    tail.setAttribute('fill', '#40916c');
    g.appendChild(tail);

    svg.appendChild(g);
  }

  renderTokens(players) {
    const layer = this.el.tokensLayer;
    layer.innerHTML = '';
    const board = this.el.board;
    const boardRect = board.getBoundingClientRect();
    layer.style.width = boardRect.width + 'px';
    layer.style.height = boardRect.height + 'px';

    const bySquare = {};
    players.forEach((p, i) => {
      if (!bySquare[p.position]) bySquare[p.position] = [];
      bySquare[p.position].push({ player: p, index: i });
    });

    players.forEach((player, i) => {
      const token = document.createElement('div');
      const colorClass = player.isAI ? 'ai' : GameConfig.PLAYER_COLORS[i];
      token.className = `token ${colorClass}`;
      token.dataset.playerId = player.id;
      token.textContent = player.name.charAt(0).toUpperCase();

      const sameCell = bySquare[player.position];
      const offsetIndex = sameCell.findIndex(x => x.player.id === player.id);
      if (sameCell.length > 1) token.classList.add(`offset-${offsetIndex + 1}`);

      this._positionToken(token, player.position);
      layer.appendChild(token);
    });
  }

  _positionToken(token, square) {
    const center = this._getCellCenter(square);
    const size = parseFloat(getComputedStyle(token).width) || 24;
    token.style.left = (center.x - size / 2) + 'px';
    token.style.top = (center.y - size / 2) + 'px';
  }

  async animateTokenMove(playerId, path, slideFrom, finalPosition) {
    const token = this.el.tokensLayer.querySelector(`[data-player-id="${playerId}"]`);
    if (!token) return;

    for (const square of path) {
      this._positionToken(token, square);
      await this.app.delay(GameConfig.MOVE_STEP_DELAY);
    }

    if (slideFrom !== null && slideFrom !== finalPosition) {
      const slidePath = BoardUtils.getPath(slideFrom, finalPosition);
      for (const square of slidePath) {
        this._positionToken(token, square);
        await this.app.delay(GameConfig.MOVE_STEP_DELAY * 0.7);
      }
    } else if (path.length === 0 && slideFrom === null) {
      const player = this.app.engine.players[playerId];
      this._positionToken(token, player.position);
    }
  }

  setDiceValue(value, rolling = false) {
    this.el.dice.dataset.value = value || 1;
    this.el.dice.classList.toggle('rolling', rolling);
  }

  updateScoreboard(engine) {
    this.el.scoreboard.innerHTML = engine.players.map((p, i) => {
      const colorClass = p.isAI ? 'ai' : GameConfig.PLAYER_COLORS[i];
      const isActive = engine.currentPlayerIndex === i && engine.status === 'playing';
      return `
        <div class="scoreboard-item ${isActive ? 'active' : ''}">
          <span class="player-token ${colorClass}">●</span>
          <div class="player-info">
            <div class="player-name">${this._escape(p.name)}</div>
            <div class="player-pos">Square ${p.position}</div>
          </div>
          <span class="player-rolls">${p.rolls} rolls</span>
        </div>`;
    }).join('');
    this.el.totalRolls.textContent = engine.totalRolls;
  }

  updateCurrentPlayer(engine) {
    const p = engine.currentPlayer;
    const i = engine.currentPlayerIndex;
    const colorClass = p.isAI ? 'ai' : GameConfig.PLAYER_COLORS[i];
    const turnToken = this.el.currentPlayerDisplay.querySelector('.turn-token');
    turnToken.className = `turn-token ${colorClass}`;
    this.el.currentPlayerName.textContent = p.name;
  }

  updateHistory(history) {
    this.el.moveHistory.innerHTML = history.slice().reverse().map(entry => {
      const cls = entry.type === 'snake' ? 'snake' : entry.type === 'ladder' ? 'ladder' : entry.type === 'win' ? 'win' : '';
      return `<li class="${cls}">${this._escape(entry.message)}</li>`;
    }).join('');
  }

  updateStatus(engine) {
    const badge = this.el.gameStatus;
    badge.classList.remove('paused', 'won');
    if (engine.status === 'paused') {
      badge.textContent = 'Paused';
      badge.classList.add('paused');
    } else if (engine.status === 'won') {
      badge.textContent = 'Game Over';
      badge.classList.add('won');
    } else {
      badge.textContent = 'Playing';
    }
  }

  setRollButtonEnabled(enabled) {
    this.el.btnRoll.disabled = !enabled;
  }

  setUndoEnabled(enabled) {
    this.el.btnUndo.disabled = !enabled;
  }

  showToast(message, type = 'info') {
    const toast = this.el.toast;
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3500);
  }

  showPauseOverlay(show) {
    this.el.pauseOverlay.classList.toggle('hidden', !show);
  }

  showSettings(show) {
    this.el.settingsModal.classList.toggle('hidden', !show);
  }

  showWinner(winner, stats) {
    this.el.winnerTitle.textContent = '🎉 Winner!';
    this.el.winnerMessage.textContent = `${winner.name} reached square 100 first!`;
    this.el.winnerStats.innerHTML = `
      <p>Total rolls this game: ${this.app.engine.totalRolls}</p>
      <p>${winner.name}'s rolls: ${winner.rolls}</p>
      <p>Games played: ${stats.games}</p>`;
    this.el.winnerModal.classList.remove('hidden');
  }

  hideWinner() {
    this.el.winnerModal.classList.add('hidden');
  }

  renderStatsPreview() {
    const stats = StorageManager.getStats();
    const topWinners = Object.entries(stats.wins).sort((a, b) => b[1] - a[1]).slice(0, 3);
    this.el.statsPreview.innerHTML = `
      <div class="stat-item"><div class="stat-value">${stats.games}</div><div class="stat-label">Games</div></div>
      <div class="stat-item"><div class="stat-value">${topWinners[0]?.[1] || 0}</div><div class="stat-label">Top Wins</div></div>
      <div class="stat-item"><div class="stat-value">${Object.keys(stats.wins).length}</div><div class="stat-label">Players</div></div>`;
    this.el.btnResume.classList.toggle('hidden', !StorageManager.load());
  }

  setDarkMode(enabled) {
    document.documentElement.setAttribute('data-theme', enabled ? 'dark' : 'light');
    document.getElementById('btn-dark-mode').textContent = enabled ? '☀️' : '🌙';
  }

  togglePlayer2Input(show) {
    this.el.player2Group.style.display = show ? 'block' : 'none';
  }

  _escape(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  refreshBoardLayout() {
    this._drawSnakesAndLadders();
    this.renderTokens(this.app.engine.players);
  }
}

/* ============================================
   MAIN APPLICATION
   ============================================ */
class SnakesAndLaddersApp {
  constructor() {
    this.engine = new GameEngine();
    this.sound = new SoundManager();
    this.ui = new UIController(this);
    this.confetti = new ConfettiEffect(document.getElementById('confetti-canvas'));
    this.isAnimating = false;
    this.settings = StorageManager.getSettings();

    this._applySettings();
    this._bindEvents();
    this.ui.renderStatsPreview();
  }

  _applySettings() {
    this.sound.setEnabled(this.settings.sound);
    this.ui.setDarkMode(this.settings.darkMode);
    document.getElementById('setting-sound').checked = this.settings.sound;
    document.getElementById('setting-dark').checked = this.settings.darkMode;
  }

  _saveSettings() {
    StorageManager.saveSettings(this.settings);
  }

  _bindEvents() {
    document.getElementById('btn-start').addEventListener('click', () => this.startGame());
    document.getElementById('btn-resume').addEventListener('click', () => this.resumeSavedGame());
    document.getElementById('btn-roll').addEventListener('click', () => this.handleRoll());
    document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume-game').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-undo').addEventListener('click', () => this.handleUndo());
    document.getElementById('btn-restart').addEventListener('click', () => this.restartGame());
    document.getElementById('btn-new-game').addEventListener('click', () => this.goToSetup());
    document.getElementById('btn-play-again').addEventListener('click', () => this.restartGame());
    document.getElementById('btn-winner-new').addEventListener('click', () => this.goToSetup());
    document.getElementById('btn-dark-mode').addEventListener('click', () => this.toggleDarkMode());
    document.getElementById('btn-settings').addEventListener('click', () => this.ui.showSettings(true));
    document.getElementById('btn-close-settings').addEventListener('click', () => this.ui.showSettings(false));
    document.getElementById('btn-clear-save').addEventListener('click', () => this.clearSave());

    document.getElementById('setting-sound').addEventListener('change', (e) => {
      this.settings.sound = e.target.checked;
      this.sound.setEnabled(this.settings.sound);
      this._saveSettings();
    });

    document.getElementById('setting-dark').addEventListener('change', (e) => {
      this.settings.darkMode = e.target.checked;
      this.ui.setDarkMode(this.settings.darkMode);
      this._saveSettings();
    });

    document.querySelectorAll('input[name="game-mode"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        this.ui.togglePlayer2Input(e.target.value === 'pvp');
      });
    });

    window.addEventListener('resize', () => {
      if (this.ui.el.gameScreen.classList.contains('active')) {
        this.ui.refreshBoardLayout();
      }
    });

    // Auto-save on page unload
    window.addEventListener('beforeunload', () => {
      if (this.engine.status !== 'won' && this.ui.el.gameScreen.classList.contains('active')) {
        StorageManager.save(this.engine.serialize());
      }
    });
  }

  startGame() {
    const mode = document.querySelector('input[name="game-mode"]:checked').value;
    const p1 = document.getElementById('player1-name').value.trim() || 'Player 1';
    const p2 = mode === 'pve' ? 'Computer' : (document.getElementById('player2-name').value.trim() || 'Player 2');

    this.engine.reset(mode, [p1, p2]);
    this._enterGame();
  }

  resumeSavedGame() {
    const data = StorageManager.load();
    if (!data) return;
    this.engine = new GameEngine();
    this.engine.deserialize(data);
    this._enterGame();
  }

  _enterGame() {
    this.ui.hideWinner();
    this.ui.showScreen('game');
    this.ui.renderBoard();
    this.refreshUI();
    this.ui.setRollButtonEnabled(true);
    this.autoSave();

    if (this.engine.currentPlayer.isAI && this.engine.status === 'playing') {
      setTimeout(() => this.handleRoll(), GameConfig.AI_DELAY);
    }
  }

  refreshUI() {
    this.ui.updateScoreboard(this.engine);
    this.ui.updateCurrentPlayer(this.engine);
    this.ui.updateHistory(this.engine.history);
    this.ui.updateStatus(this.engine);
    this.ui.setUndoEnabled(this.engine.undoStack.length > 0 && !this.isAnimating);
    if (this.engine.lastDice) {
      this.ui.setDiceValue(this.engine.lastDice);
    }
    document.getElementById('btn-pause').textContent =
      this.engine.status === 'paused' ? '▶ Resume' : '⏸ Pause';
  }

  async handleRoll() {
    if (this.isAnimating || this.engine.status !== 'playing') return;

    this.isAnimating = true;
    this.ui.setRollButtonEnabled(false);
    this.ui.diceMessage.textContent = '';

    const player = this.engine.currentPlayer;
    this.sound.playDice();

    // Animated dice roll
    this.ui.setDiceValue(1, true);
    const rollStart = Date.now();
    const rollInterval = setInterval(() => {
      this.ui.setDiceValue(Math.floor(Math.random() * 6) + 1, true);
    }, 80);

    await this.delay(GameConfig.DICE_ROLL_DURATION);
    clearInterval(rollInterval);

    const dice = this.engine.rollDice();
    this.ui.setDiceValue(dice, false);

    const result = this.engine.applyRoll(dice);
    this.ui.diceMessage.textContent = result.message;

    if (result.type === 'skip') {
      this.ui.showToast(result.message, 'info');
      this.refreshUI();
      this.isAnimating = false;
      this.ui.setRollButtonEnabled(this.engine.status === 'playing');
      this.autoSave();
      this._maybeAiTurn();
      return;
    }

    // Animate token movement along path, then snake/ladder slide
    const slideFrom = result.slideFrom;
    await this.ui.animateTokenMove(
      player.id,
      result.path,
      slideFrom,
      result.to
    );

    if (result.type === 'ladder') {
      this.sound.playLadder();
      this.ui.showToast(result.message, 'ladder');
    } else if (result.type === 'snake') {
      this.sound.playSnake();
      this.ui.showToast(result.message, 'snake');
    }

    this.ui.renderTokens(this.engine.players);
    this.refreshUI();
    this.autoSave();

    if (result.type === 'win') {
      this.sound.playWin();
      this.confetti.launch();
      const stats = StorageManager.recordWin(player.name);
      this.ui.showWinner(player, stats);
      StorageManager.clearSave();
    }

    this.isAnimating = false;
    this.ui.setRollButtonEnabled(this.engine.status === 'playing');

    if (this.engine.status === 'playing') {
      this._maybeAiTurn();
    }
  }

  _maybeAiTurn() {
    if (this.engine.status === 'playing' && this.engine.currentPlayer.isAI) {
      setTimeout(() => this.handleRoll(), GameConfig.AI_DELAY);
    }
  }

  handleUndo() {
    if (this.isAnimating) return;
    if (this.engine.undo()) {
      this.ui.hideWinner();
      this.ui.renderTokens(this.engine.players);
      this.refreshUI();
      this.autoSave();
      this.ui.showToast('Last move undone', 'info');
    }
  }

  togglePause() {
    if (this.engine.status === 'won') return;
    if (this.engine.status === 'paused') {
      this.engine.resume();
      this.ui.showPauseOverlay(false);
    } else if (this.engine.status === 'playing') {
      this.engine.pause();
      this.ui.showPauseOverlay(true);
    }
    this.refreshUI();
    this.autoSave();
  }

  restartGame() {
    const mode = this.engine.mode;
    const names = this.engine.players.map(p => p.name);
    this.engine.reset(mode, names);
    this.ui.hideWinner();
    this.ui.renderBoard();
    this.ui.setDiceValue(1, false);
    this.ui.diceMessage.textContent = '';
    this.refreshUI();
    this.ui.setRollButtonEnabled(true);
    this.autoSave();
    if (this.engine.currentPlayer.isAI) {
      setTimeout(() => this.handleRoll(), GameConfig.AI_DELAY);
    }
  }

  goToSetup() {
    this.ui.hideWinner();
    this.ui.showPauseOverlay(false);
    this.ui.showScreen('setup');
    this.ui.renderStatsPreview();
  }

  toggleDarkMode() {
    this.settings.darkMode = !this.settings.darkMode;
    this.ui.setDarkMode(this.settings.darkMode);
    document.getElementById('setting-dark').checked = this.settings.darkMode;
    this._saveSettings();
  }

  clearSave() {
    StorageManager.clearSave();
    this.ui.renderStatsPreview();
    this.ui.showToast('Saved game cleared', 'info');
  }

  autoSave() {
    if (this.engine.status !== 'won') {
      StorageManager.save(this.engine.serialize());
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/* Boot */
document.addEventListener('DOMContentLoaded', () => {
  new SnakesAndLaddersApp();
});
