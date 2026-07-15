'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];
const TSPIN_SCORES = [0, 800, 1200, 1600]; // mini/full t-spin by lines cleared
const COMBO_BASE = 50;
const LINE_CLEAR_ANIM_MS = 220;

const DEFAULT_KEYMAP = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  softDrop: 'ArrowDown',
  rotate: 'ArrowUp',
  hardDrop: 'Space',
  hold: 'KeyC',
  pause: 'KeyP',
};
const KEY_LABELS = {
  left: 'Izquierda',
  right: 'Derecha',
  softDrop: 'Bajar',
  rotate: 'Rotar',
  hardDrop: 'Caída dura',
  hold: 'Hold',
  pause: 'Pausa',
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('hold-canvas');
const holdCtx = holdCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const highscoreEl = document.getElementById('highscore');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const newGameBtn = document.getElementById('new-game-btn');
const themeToggle = document.getElementById('theme-toggle');
const soundToggle = document.getElementById('sound-toggle');
const settingsToggle = document.getElementById('settings-toggle');
const settingsPanel = document.getElementById('settings-panel');
const settingsCloseBtn = document.getElementById('settings-close-btn');
const dasRange = document.getElementById('das-range');
const arrRange = document.getElementById('arr-range');
const dasValueEl = document.getElementById('das-value');
const arrValueEl = document.getElementById('arr-value');
const keybindGrid = document.getElementById('keybind-grid');
const keybindResetBtn = document.getElementById('keybind-reset-btn');
const comboToast = document.getElementById('combo-toast');
const touchControls = document.getElementById('touch-controls');
const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const startRecordsTable = document.getElementById('start-records-table');
const startRecordsStats = document.getElementById('start-records-stats');
const startResetRecordsBtn = document.getElementById('start-reset-records-btn');
const overlayRecordsTable = document.getElementById('overlay-records-table');
const overlayRecordsStats = document.getElementById('overlay-records-stats');
const overlayResetRecordsBtn = document.getElementById('overlay-reset-records-btn');
const recordsForm = document.getElementById('records-form');
const recordNameInput = document.getElementById('record-name-input');
const recordSaveBtn = document.getElementById('record-save-btn');

const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;

let board, current, next, hold, canHold, score, highScore, lines, level, paused, gameOver;
let lastTime, dropAccum, dropInterval, animId;
let lastMoveWasRotate = false;
let combo = -1;
let maxCombo = 0;
let clearingRows = null; // { rows: [...], startTs }
let keyMap = loadKeyMap();
let das = Number(localStorage.getItem('tetris-das')) || 170;
let arr = Number(localStorage.getItem('tetris-arr')) || 50;
let soundOn = localStorage.getItem('tetris-sound') !== 'off';
let heldDir = null; // 'left' | 'right' | null
let dasTimer = 0;
let arrTimer = 0;
let listeningFor = null;

// ---------------- Sound (WebAudio synth, no assets) ----------------
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function beep(freq, duration, type, gainVal) {
  if (!soundOn) return;
  try {
    const ac = getAudioCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq;
    gain.gain.value = gainVal ?? 0.06;
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.stop(ac.currentTime + duration);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  move: () => beep(220, 0.05, 'square', 0.03),
  rotate: () => beep(330, 0.06, 'square', 0.04),
  drop: () => beep(110, 0.08, 'square', 0.06),
  lock: () => beep(150, 0.07, 'triangle', 0.05),
  line: (n) => beep(440 + n * 120, 0.18, 'square', 0.07),
  tspin: () => beep(660, 0.2, 'sawtooth', 0.06),
  hold: () => beep(500, 0.05, 'sine', 0.04),
  levelup: () => beep(880, 0.25, 'square', 0.06),
  gameover: () => beep(80, 0.5, 'sawtooth', 0.08),
};

function setSound(on) {
  soundOn = on;
  localStorage.setItem('tetris-sound', on ? 'on' : 'off');
  soundToggle.textContent = on ? '🔊' : '🔇';
}

// ---------------- Keymap / settings persistence ----------------
function loadKeyMap() {
  try {
    const saved = JSON.parse(localStorage.getItem('tetris-keymap') || '{}');
    return { ...DEFAULT_KEYMAP, ...saved };
  } catch (e) {
    return { ...DEFAULT_KEYMAP };
  }
}
function saveKeyMap() {
  localStorage.setItem('tetris-keymap', JSON.stringify(keyMap));
}
function codeToLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Arrow')) return code.replace('Arrow', '');
  if (code === 'Space') return 'Space';
  return code;
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      lastMoveWasRotate = true;
      sfx.rotate();
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

// Standard 3-corner T-spin detection: current piece is T, last action was rotate,
// and at least 3 of the 4 cells diagonal to the piece center are occupied/out of bounds.
function detectTSpin() {
  if (current.type !== 3 || !lastMoveWasRotate) return false;
  const cx = current.x + 1;
  const cy = current.y + 1;
  const corners = [
    [cx - 1, cy - 1], [cx + 1, cy - 1],
    [cx - 1, cy + 1], [cx + 1, cy + 1],
  ];
  let filled = 0;
  for (const [x, y] of corners) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS || board[y][x]) filled++;
  }
  return filled >= 3;
}

function clearLines() {
  const fullRows = [];
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) fullRows.push(r);
  }

  const isTSpin = detectTSpin();

  if (fullRows.length === 0) {
    combo = -1;
    if (isTSpin) {
      score += 100 * level;
      sfx.tspin();
      showToast('T-SPIN');
      updateHUD();
    }
    afterLock();
    return;
  }

  sfx.line(fullRows.length);
  clearingRows = { rows: fullRows, startTs: performance.now(), isTSpin };
}

function finishClearLines() {
  const { rows, isTSpin } = clearingRows;
  const cleared = rows.length;
  for (const r of rows) {
    board.splice(r, 1);
    board.unshift(new Array(COLS).fill(0));
  }

  lines += cleared;
  const prevLevel = level;

  if (isTSpin) {
    score += (TSPIN_SCORES[cleared] || 0) * level;
    showToast(cleared === 1 ? 'T-SPIN SINGLE' : cleared === 2 ? 'T-SPIN DOUBLE' : 'T-SPIN TRIPLE');
    sfx.tspin();
  } else {
    score += (LINE_SCORES[cleared] || 0) * level;
    if (cleared === 4) showToast('TETRIS!');
  }

  combo++;
  maxCombo = Math.max(maxCombo, combo);
  if (combo > 0) {
    score += COMBO_BASE * combo * level;
    showToast(`COMBO x${combo}`);
  }

  level = Math.floor(lines / 10) + 1;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  if (level > prevLevel) sfx.levelup();

  updateHUD();
  clearingRows = null;
  afterLock();
}

function showToast(text) {
  comboToast.textContent = text;
  comboToast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => comboToast.classList.add('hidden'), 900);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  if (clearingRows || paused || gameOver) return;
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  sfx.drop();
  lockPiece();
}

function softDrop() {
  if (clearingRows || paused || gameOver) return;
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    lastMoveWasRotate = false;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  sfx.lock();
  clearLines(); // may set clearingRows and defer afterLock()/spawn()
}

function afterLock() {
  canHold = false;
  spawn();
}

function holdPiece() {
  if (!canHold || clearingRows || paused || gameOver) return;
  sfx.hold();
  const type = current.type;
  if (hold == null) {
    hold = type;
    current = next;
    next = randomPiece();
    drawNext();
  } else {
    const heldType = hold;
    hold = type;
    current = { type: heldType, shape: PIECES[heldType].map(row => [...row]),
      x: Math.floor(COLS / 2) - Math.floor(PIECES[heldType][0].length / 2), y: 0 };
  }
  canHold = false;
  lastMoveWasRotate = false;
  drawHold();
  if (collide(current.shape, current.x, current.y)) endGame();
}

function spawn() {
  current = next;
  next = randomPiece();
  canHold = true;
  lastMoveWasRotate = false;
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
  if (score > highScore) {
    highScore = score;
    highscoreEl.textContent = highScore.toLocaleString();
    localStorage.setItem('tetris-highscore', String(highScore));
  }
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid-line').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // line clear flash animation
  if (clearingRows) {
    const t = (performance.now() - clearingRows.startTs) / LINE_CLEAR_ANIM_MS;
    const alpha = 0.5 + 0.5 * Math.sin(t * Math.PI * 6);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = '#ffffff';
    for (const r of clearingRows.rows) {
      ctx.fillRect(0, r * BLOCK, COLS * BLOCK, BLOCK);
    }
    ctx.globalAlpha = 1;
  }

  if (!current) return;

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawPiecePreview(context, canvasEl, type) {
  const NB = 22;
  context.clearRect(0, 0, canvasEl.width, canvasEl.height);
  if (type == null) return;
  const shape = PIECES[type];
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawPieceBlock(context, offX + c, offY + r, shape[r][c], NB);
}

function drawPieceBlock(context, x, y, colorIndex, size) {
  if (!colorIndex) return;
  context.fillStyle = COLORS[colorIndex];
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 3);
}

function drawNext() {
  drawPiecePreview(nextCtx, nextCanvas, next.type);
}

function drawHold() {
  drawPiecePreview(holdCtx, holdCanvas, hold);
  holdCanvas.classList.toggle('hold-locked', !canHold);
}

// ---------------- Records (local high-score table) ----------------
function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECORDS_KEY) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch (e) {
    return [];
  }
}

function saveRecords(records) {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

function qualifiesForRecords(records, candidateScore) {
  if (records.length < MAX_RECORDS) return true;
  const lowest = Math.min(...records.map(r => r.score));
  return candidateScore > lowest;
}

function addRecord(entry) {
  const records = loadRecords();
  records.push(entry);
  records.sort((a, b) => b.score - a.score);
  const truncated = records.slice(0, MAX_RECORDS);
  saveRecords(truncated);
  return truncated;
}

function resetRecords() {
  localStorage.removeItem(RECORDS_KEY);
  renderRecordsTable(startRecordsTable, startRecordsStats);
  renderRecordsTable(overlayRecordsTable, overlayRecordsStats);
}

function renderRecordsTable(container, statsEl, highlightIndex) {
  const records = loadRecords();
  container.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'records-row records-header';
  header.innerHTML = '<span>Nombre</span><span>Score</span><span>Líneas</span><span>Combo</span>';
  container.appendChild(header);

  if (records.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'records-empty';
    empty.textContent = 'Sin récords todavía';
    container.appendChild(empty);
  } else {
    records.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'records-row' + (i === highlightIndex ? ' records-highlight' : '');
      row.innerHTML = `<span>${escapeHtml(r.name)}</span><span>${r.score.toLocaleString()}</span><span>${r.lines}</span><span>${r.combo}</span>`;
      container.appendChild(row);
    });
  }

  if (statsEl) {
    if (records.length === 0) {
      statsEl.textContent = '';
    } else {
      const bestCombo = Math.max(...records.map(r => r.combo));
      const maxLines = Math.max(...records.map(r => r.lines));
      statsEl.textContent = `Mejor combo: ${bestCombo}  |  Líneas máximas: ${maxLines}`;
    }
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  sfx.gameover();
  overlayTitle.textContent = 'GAME OVER';
  const newRecord = score >= highScore && score > 0;
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}${newRecord ? '  ★ Nuevo récord' : ''}`;

  const records = loadRecords();
  const qualifies = score > 0 && qualifiesForRecords(records, score);

  if (qualifies) {
    recordsForm.classList.remove('hidden');
    recordNameInput.value = '';
    renderRecordsTable(overlayRecordsTable, overlayRecordsStats);

    recordSaveBtn.onclick = () => {
      const name = recordNameInput.value.trim() || 'Jugador';
      const updated = addRecord({ name, score, lines, combo: maxCombo });
      const highlightIndex = updated.findIndex(rec =>
        rec.name === name && rec.score === score && rec.lines === lines && rec.combo === maxCombo);
      renderRecordsTable(overlayRecordsTable, overlayRecordsStats, highlightIndex);
      renderRecordsTable(startRecordsTable, startRecordsStats);
      recordsForm.classList.add('hidden');
    };
  } else {
    recordsForm.classList.add('hidden');
    renderRecordsTable(overlayRecordsTable, overlayRecordsStats);
  }

  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function moveLeft() {
  if (!collide(current.shape, current.x - 1, current.y)) {
    current.x--;
    lastMoveWasRotate = false;
    sfx.move();
  }
}
function moveRight() {
  if (!collide(current.shape, current.x + 1, current.y)) {
    current.x++;
    lastMoveWasRotate = false;
    sfx.move();
  }
}

function handleDAS(dt) {
  if (!heldDir) return;
  dasTimer += dt;
  if (dasTimer < das) return;
  arrTimer += dt;
  const move = heldDir === 'left' ? moveLeft : moveRight;
  if (arr <= 0) {
    // hold-to-fast-repeat: move once per frame after DAS
    move();
    return;
  }
  while (arrTimer >= arr) {
    arrTimer -= arr;
    move();
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;

  if (clearingRows) {
    if (performance.now() - clearingRows.startTs >= LINE_CLEAR_ANIM_MS) {
      finishClearLines();
    }
    draw();
    animId = requestAnimationFrame(loop);
    return;
  }

  handleDAS(dt);

  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  highScore = Number(localStorage.getItem('tetris-highscore')) || 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  hold = null;
  canHold = true;
  combo = -1;
  maxCombo = 0;
  clearingRows = null;
  lastMoveWasRotate = false;
  heldDir = null;
  dasTimer = 0;
  arrTimer = 0;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  highscoreEl.textContent = highScore.toLocaleString();
  drawHold();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

function performAction(action) {
  if (action === 'pause') { togglePause(); return; }
  if (paused || gameOver || clearingRows) return;
  switch (action) {
    case 'left': heldDir = 'left'; dasTimer = 0; arrTimer = 0; moveLeft(); break;
    case 'right': heldDir = 'right'; dasTimer = 0; arrTimer = 0; moveRight(); break;
    case 'softDrop': softDrop(); break;
    case 'rotate': tryRotate(); break;
    case 'hardDrop': hardDrop(); break;
    case 'hold': holdPiece(); break;
  }
  updateHUD();
}

function actionFromCode(code) {
  for (const key in keyMap) if (keyMap[key] === code) return key;
  return null;
}

document.addEventListener('keydown', e => {
  const action = actionFromCode(e.code);
  if (!action) return;
  if (action === 'hardDrop' || action === 'softDrop') e.preventDefault();
  if (e.repeat && (action === 'left' || action === 'right')) return; // DAS handles repeat
  performAction(action);
});

document.addEventListener('keyup', e => {
  const action = actionFromCode(e.code);
  if ((action === 'left' && heldDir === 'left') || (action === 'right' && heldDir === 'right')) {
    heldDir = null;
    dasTimer = 0;
    arrTimer = 0;
  }
});

restartBtn.addEventListener('click', init);
newGameBtn.addEventListener('click', init);

playBtn.addEventListener('click', () => {
  startScreen.classList.add('hidden');
  init();
});
startResetRecordsBtn.addEventListener('click', resetRecords);
overlayResetRecordsBtn.addEventListener('click', resetRecords);

// ---------------- Touch controls ----------------
touchControls.addEventListener('touchstart', e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  e.preventDefault();
  const action = btn.dataset.action;
  if (action === 'left' || action === 'right') { heldDir = action; dasTimer = 0; arrTimer = 0; }
  performAction(action);
}, { passive: false });

touchControls.addEventListener('touchend', e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === heldDir) { heldDir = null; dasTimer = 0; arrTimer = 0; }
}, { passive: true });

touchControls.addEventListener('click', e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  performAction(btn.dataset.action);
});

// ---------------- Theme / sound toggles ----------------
function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('tetris-theme', theme);
  themeToggle.textContent = theme === 'light' ? '☀️' : '🌙';
}

themeToggle.addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  setTheme(cur === 'light' ? 'dark' : 'light');
});

soundToggle.addEventListener('click', () => setSound(!soundOn));

setTheme(document.documentElement.getAttribute('data-theme') || 'dark');
setSound(soundOn);

// ---------------- Settings panel ----------------
function renderKeybindGrid() {
  keybindGrid.innerHTML = '';
  for (const key of Object.keys(DEFAULT_KEYMAP)) {
    const label = document.createElement('span');
    label.textContent = KEY_LABELS[key];
    const btn = document.createElement('button');
    btn.textContent = codeToLabel(keyMap[key]);
    btn.dataset.key = key;
    btn.addEventListener('click', () => startListening(key, btn));
    keybindGrid.appendChild(label);
    keybindGrid.appendChild(btn);
  }
}

function startListening(key, btn) {
  if (listeningFor) return;
  listeningFor = key;
  btn.classList.add('listening');
  btn.textContent = '...';
  const onKey = (e) => {
    e.preventDefault();
    keyMap[key] = e.code;
    saveKeyMap();
    listeningFor = null;
    document.removeEventListener('keydown', onKey, true);
    renderKeybindGrid();
  };
  document.addEventListener('keydown', onKey, true);
}

function updateDasArrLabels() {
  dasValueEl.textContent = `${das}`;
  arrValueEl.textContent = `${arr}`;
}

dasRange.addEventListener('input', () => {
  das = Number(dasRange.value);
  localStorage.setItem('tetris-das', String(das));
  updateDasArrLabels();
});
arrRange.addEventListener('input', () => {
  arr = Number(arrRange.value);
  localStorage.setItem('tetris-arr', String(arr));
  updateDasArrLabels();
});

keybindResetBtn.addEventListener('click', () => {
  keyMap = { ...DEFAULT_KEYMAP };
  saveKeyMap();
  das = 170; arr = 50;
  localStorage.setItem('tetris-das', String(das));
  localStorage.setItem('tetris-arr', String(arr));
  dasRange.value = das; arrRange.value = arr;
  updateDasArrLabels();
  renderKeybindGrid();
});

settingsToggle.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});
settingsCloseBtn.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
});

dasRange.value = das;
arrRange.value = arr;
updateDasArrLabels();
renderKeybindGrid();

// ---------------- Auto-scale cabinet to fit viewport, no scroll ----------------
const scaleWrap = document.getElementById('scale-wrap');
const cabinetEl = document.querySelector('.cabinet');
function fitCabinet() {
  cabinetEl.style.transform = 'scale(1)';
  scaleWrap.style.width = '';
  scaleWrap.style.height = '';
  const rect = cabinetEl.getBoundingClientRect();
  const margin = 16;
  const scale = Math.min(
    (window.innerWidth - margin) / rect.width,
    (window.innerHeight - margin) / rect.height,
    1
  );
  cabinetEl.style.transform = `scale(${Math.max(scale, 0.1)})`;
  scaleWrap.style.width = `${rect.width * scale}px`;
  scaleWrap.style.height = `${rect.height * scale}px`;
  scaleWrap.classList.add('ready');
}
window.addEventListener('resize', fitCabinet);
window.addEventListener('load', fitCabinet);
new ResizeObserver(fitCabinet).observe(cabinetEl);
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(fitCabinet);
}
fitCabinet();

renderRecordsTable(startRecordsTable, startRecordsStats);
