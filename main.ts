// Rubik's Cube solver — Kociemba two-phase algorithm, implemented from scratch.
// Node 22, plain JavaScript in a .ts file (no type syntax, runs as-is).
// Reads /input/<id>/cube.txt (54-letter facelet string, Kociemba order U,R,F,D,L,B),
// writes /output/<id>/solution.txt (moves separated by spaces, half-turn metric).
// Fully deterministic: fixed node budgets, no clock, no randomness, no network.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const MOVE_NAMES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

// The six face turns as cubie permutations and orientation changes (Kociemba's
// standard tables). cp[i]: the corner now at position i came from position cp[i];
// co[i]: twist added to it. Same convention for ep/eo. A move is face*3+power:
// power 0 quarter turn, 1 half turn, 2 counter-quarter.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Compose two cubie moves, a then b: (a*b).cp[i] = a.cp[b.cp[i]], and so on.
function composeMove(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = a.cp[b.cp[i]]; co[i] = (a.co[b.cp[i]] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = a.ep[b.ep[i]]; eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2; }
  return { cp, co, ep, eo };
}

// The 18 moves: MV[m], m = face*3 + power.
const MV = [];
for (let f = 0; f < 6; f++) {
  let acc = BASIC[f];
  for (let p = 0; p < 3; p++) { MV.push(acc); acc = composeMove(acc, BASIC[f]); }
}
// Inverse position maps: the cubie at old position p moves to new position INVEP[p].
const INVEP = MV.map((mv) => { const inv = new Array(12); for (let i = 0; i < 12; i++) inv[mv.ep[i]] = i; return inv; });

// Facelet layout (Kociemba order): faces U,R,F,D,L,B, nine facelets each, row by row
// as seen from outside with U up. Corner/edge positions and their facelets.
const FL = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [FL('U', 9), FL('R', 1), FL('F', 3)], [FL('U', 7), FL('F', 1), FL('L', 3)],
  [FL('U', 1), FL('L', 1), FL('B', 3)], [FL('U', 3), FL('B', 1), FL('R', 3)],
  [FL('D', 3), FL('F', 9), FL('R', 7)], [FL('D', 1), FL('L', 9), FL('F', 7)],
  [FL('D', 7), FL('B', 9), FL('L', 7)], [FL('D', 9), FL('R', 9), FL('B', 7)],
];
const EDGE_FACELET = [
  [FL('U', 6), FL('R', 2)], [FL('U', 8), FL('F', 2)], [FL('U', 4), FL('L', 2)], [FL('U', 2), FL('B', 2)],
  [FL('D', 6), FL('R', 8)], [FL('D', 2), FL('F', 8)], [FL('D', 4), FL('L', 8)], [FL('D', 8), FL('B', 8)],
  [FL('F', 6), FL('R', 4)], [FL('F', 4), FL('L', 6)], [FL('B', 6), FL('L', 4)], [FL('B', 4), FL('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The cube a facelet string names, or null when it names none a cube can be in.
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// Factorials and binomials.
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const C = [];
for (let n = 0; n <= 12; n++) {
  C.push([]);
  for (let k = 0; k <= 4; k++) C[n][k] = (k === 0) ? 1 : (k > n) ? 0 : C[n - 1][k - 1] + C[n - 1][k];
}

// --- Coordinates ---
// twist: corner orientation, base 3 over the first 7 corners (0..2186).
function twistOf(co) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; }
function coOf(t, co) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
}
// flip: edge orientation, base 2 over the first 11 edges (0..2047).
function flipOf(eo) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + eo[i]; return f; }
function eoOf(f, eo) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; s += eo[i]; f = (f / 2) | 0; }
  eo[11] = s % 2;
}
// slice: combination rank of the 4 positions holding E-slice edges (0..494),
// ranked so the solved positions {8,9,10,11} give 0.
function sliceOf(ep) {
  const p = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  let s = 0;
  for (let k = 0; k < 4; k++) s += C[11 - p[3 - k]][k + 1];
  return s;
}
function slicePositions(s, out) {
  let rem = s;
  const r = [0, 0, 0, 0];
  for (let k = 3; k >= 0; k--) {
    let v = k;
    for (let cand = 11; cand >= 0; cand--) { if (C[cand][k + 1] <= rem) { v = cand; break; } }
    r[k] = v;
    rem -= C[v][k + 1];
  }
  for (let k = 0; k < 4; k++) out[k] = 11 - r[3 - k];
  return out;
}
// Lehmer code of a permutation (0..n!-1); cp: corners (n=8), ep8: U/D edges (n=8), sp: slice edges (n=4).
function permCode(p, n) {
  let c = 0;
  for (let i = 0; i < n - 1; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    c += cnt * FACT[n - 1 - i];
  }
  return c;
}
function permFromCode(c, n, out) {
  let avail = (1 << n) - 1;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let idx = (c / f) | 0;
    c %= f;
    let v = 0;
    for (;;) { if (avail & (1 << v)) { if (idx === 0) break; idx--; } v++; }
    out[i] = v;
    avail &= ~(1 << v);
  }
  return out;
}
function cpOf(cp) { return permCode(cp, 8); }
// U/D edge permutation (only meaningful inside G1, where ep[0..7] permutes 0..7).
function ep8Of(ep) { return permCode(ep.slice(0, 8), 8); }
// Slice edge permutation (only meaningful inside G1, where ep[8..11] permutes 8..11).
function spOf(ep) { return permCode([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4); }

// --- Move tables (flat typed arrays, built once at startup) ---
// twistMove[m*2187 + t], flipMove[m*2048 + f], sliceMove[m*495 + s],
// cpMove[m*40320 + c], epMove[m*40320 + e] (G1 moves only), spMove[m*24 + s] (G1 moves only).
let TM, FM, SM, CPM, EPM, SPM;
// --- Pruning tables (BFS depths, 255 = unvisited) ---
// pruneTF[tw*2048 + fl], pruneSF[sl*2048 + fl], pruneST[sl*2187 + tw],
// pruneCP[cp*24 + sp], pruneEP[ep*24 + sp] (phase 2, G1 moves only).
let PR_TF, PR_SF, PR_ST, PR_CP, PR_EP;

const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U,U2,U',D,D2,D',R2,L2,F2,B2

function buildMoveTables() {
  TM = new Uint16Array(18 * 2187);
  FM = new Uint16Array(18 * 2048);
  SM = new Uint16Array(18 * 495);
  CPM = new Uint16Array(18 * 40320);
  EPM = new Uint16Array(18 * 40320);
  SPM = new Uint16Array(18 * 24);
  const co = new Array(8), nco = new Array(8);
  const eo = new Array(12), neo = new Array(12);
  const pos = new Array(4), npos = new Array(4);
  const p = new Array(8), np = new Array(8);
  const q = new Array(4), nq = new Array(4);
  for (let m = 0; m < 18; m++) {
    const mv = MV[m];
    for (let t = 0; t < 2187; t++) {
      coOf(t, co);
      for (let i = 0; i < 8; i++) nco[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
      TM[m * 2187 + t] = twistOf(nco);
    }
    for (let f = 0; f < 2048; f++) {
      eoOf(f, eo);
      for (let i = 0; i < 12; i++) neo[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2;
      FM[m * 2048 + f] = flipOf(neo);
    }
    for (let s = 0; s < 495; s++) {
      slicePositions(s, pos);
      for (let k = 0; k < 4; k++) npos[k] = INVEP[m][pos[k]];
      npos.sort((a, b) => a - b);
      // encode the new slice positions
      let ns = 0;
      for (let k = 0; k < 4; k++) ns += C[11 - npos[3 - k]][k + 1];
      SM[m * 495 + s] = ns;
    }
    for (let c = 0; c < 40320; c++) {
      permFromCode(c, 8, p);
      for (let i = 0; i < 8; i++) np[i] = p[mv.cp[i]];
      CPM[m * 40320 + c] = permCode(np, 8);
    }
    if (G1_MOVES.includes(m)) {
      for (let e = 0; e < 40320; e++) {
        permFromCode(e, 8, p);
        for (let i = 0; i < 8; i++) np[i] = p[mv.ep[i]];
        EPM[m * 40320 + e] = permCode(np, 8);
      }
      for (let s = 0; s < 24; s++) {
        permFromCode(s, 4, q);
        for (let i = 0; i < 4; i++) nq[i] = q[mv.ep[8 + i] - 8];
        SPM[m * 24 + s] = permCode(nq, 4);
      }
    }
  }
}

// BFS over a product of two coordinates. `size` is the table size, `start` the solved
// code, `step(code, m)` returns the neighbour code (or -1 when the move is not allowed).
function bfsPrune(size, start, step, moves) {
  const table = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  table[start] = 0;
  queue[0] = start;
  let head = 0, tail = 1;
  while (head < tail) {
    const code = queue[head++];
    const d = table[code];
    for (const m of moves) {
      const ns = step(code, m);
      if (ns >= 0 && table[ns] === 255) { table[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return table;
}

function buildPruneTables() {
  const ALL18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  PR_TF = bfsPrune(2187 * 2048, 0, (code, m) => {
    const tw = (code / 2048) | 0, fl = code % 2048;
    return TM[m * 2187 + tw] * 2048 + FM[m * 2048 + fl];
  }, ALL18);
  PR_SF = bfsPrune(495 * 2048, 0, (code, m) => {
    const sl = (code / 2048) | 0, fl = code % 2048;
    return SM[m * 495 + sl] * 2048 + FM[m * 2048 + fl];
  }, ALL18);
  PR_ST = bfsPrune(495 * 2187, 0, (code, m) => {
    const sl = (code / 2187) | 0, tw = code % 2187;
    return SM[m * 495 + sl] * 2187 + TM[m * 2187 + tw];
  }, ALL18);
  PR_CP = bfsPrune(40320 * 24, 0, (code, m) => {
    const cp = (code / 24) | 0, sp = code % 24;
    return CPM[m * 40320 + cp] * 24 + SPM[m * 24 + sp];
  }, G1_MOVES);
  PR_EP = bfsPrune(40320 * 24, 0, (code, m) => {
    const ep = (code / 24) | 0, sp = code % 24;
    return EPM[m * 40320 + ep] * 24 + SPM[m * 24 + sp];
  }, G1_MOVES);
}

function initTables() {
  buildMoveTables();
  buildPruneTables();
}

// --- Whole-cube rotations (for trying different U/D axes) ---
// 3D position of facelet (face, r, c): x=right, y=up, z=out of F; r,c as seen from outside.
function faceletPos(face, r, c) {
  switch (face) {
    case 0: return [c - 1, 1, r - 1];      // U
    case 1: return [1, 1 - r, 1 - c];      // R
    case 2: return [c - 1, 1 - r, 1];      // F
    case 3: return [c - 1, -1, 1 - r];     // D
    case 4: return [-1, 1 - r, c - 1];     // L
    default: return [1 - c, 1 - r, -1];    // B
  }
}
const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
function faceletIndex(x, y, z, nx, ny, nz) {
  let face, r, c;
  if (ny === 1) { face = 0; r = z + 1; c = x + 1; }
  else if (nx === 1) { face = 1; r = 1 - y; c = 1 - z; }
  else if (nz === 1) { face = 2; r = 1 - y; c = x + 1; }
  else if (ny === -1) { face = 3; r = 1 - z; c = x + 1; }
  else if (nx === -1) { face = 4; r = 1 - y; c = z + 1; }
  else { face = 5; r = 1 - y; c = 1 - x; }
  return face * 9 + r * 3 + c;
}
// Rotations on (x,y,z): identity, R becomes U, F becomes U.
const ROTS = [
  (x, y, z) => [x, y, z],
  (x, y, z) => [-y, x, z],
  (x, y, z) => [x, z, -y],
];
// Rotated face -> original face (the inverse rotation on face normals).
const UNROT_FACE = [
  [0, 1, 2, 3, 4, 5],
  [1, 3, 2, 4, 0, 5],
  [2, 1, 3, 5, 4, 0],
];
// The facelet string of the cube rotated by ROTS[rot]; rot 0 is the identity.
function rotateFacelets(s, rot) {
  if (rot === 0) return s;
  const R = ROTS[rot];
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const face = (i / 9) | 0, rc = i % 9, r = (rc / 3) | 0, c = rc % 3;
    const [x, y, z] = faceletPos(face, r, c);
    const [nx, ny, nz] = FACE_NORMAL[face];
    const [x2, y2, z2] = R(x, y, z);
    const [nx2, ny2, nz2] = R(nx, ny, nz);
    out[faceletIndex(x2, y2, z2, nx2, ny2, nz2)] = s[i];
  }
  return out.join('');
}
// Rename the colours of a facelet string so the centres are standard again
// (U centre 'U', R centre 'R', ...). A rotated cube's centre permutation is a
// rotation of the colour scheme, so the result is a valid cube, and colour
// renaming commutes with face turns (a turn only permutes facelet positions),
// so a solution for the renamed cube is a solution for the rotated cube.
function relabelToStandard(s) {
  const map = {};
  for (let f = 0; f < 6; f++) map[s[9 * f + 4]] = FACES[f];
  return s.split('').map((c) => map[c]).join('');
}
// A move in the rotated frame, mapped back to the original frame (power preserved).
function unrotateMove(m, rot) {
  if (rot === 0) return m;
  return UNROT_FACE[rot][(m / 3) | 0] * 3 + (m % 3);
}

// --- Search ---
// Node budgets (fixed work, never the clock — the run must be byte-identical twice).
let TOTAL_NODES = 3000000;  // per cube per axis, shared by enumeration + all attempts
let COLLECT_CAP = 2000;      // phase-1 prefixes collected for the cube per axis
let STAGE_A_ATTEMPTS = 150; // phase-2 attempts per escalating total
let PER_T_ATTEMPTS = 150;   // phase-2 attempts per target length
let PER_ATTEMPT_NODES = 80000; // node cap per single phase-2 attempt
let NODES = 0;
let NODE_LIMIT = 0;

// Replay a move list on a cubie state (used at phase-1 solutions to get phase-2 coords).
function replayPath(cube0, path) {
  const cp = cube0.cp.slice(), co = cube0.co.slice(), ep = cube0.ep.slice(), eo = cube0.eo.slice();
  const tcp = new Array(8), tco = new Array(8), tep = new Array(12), teo = new Array(12);
  for (const m of path) {
    const mv = MV[m];
    for (let i = 0; i < 8; i++) { tcp[i] = cp[mv.cp[i]]; tco[i] = (co[mv.cp[i]] + mv.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { tep[i] = ep[mv.ep[i]]; teo[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2; }
    for (let i = 0; i < 8; i++) { cp[i] = tcp[i]; co[i] = tco[i]; }
    for (let i = 0; i < 12; i++) { ep[i] = tep[i]; eo[i] = teo[i]; }
  }
  return { cp, co, ep, eo };
}

// Phase-2 IDA*: first solution within maxD2 (G1 moves only). Returns the move list or null.
// ctx.nodeCap (absolute NODES value) bounds this single attempt when set.
function dfs2First(cp, ep, sp, depth, maxD2, lastFace, path, ctx) {
  if (ctx.stop) return null;
  NODES++;
  if (NODES > NODE_LIMIT || (ctx.nodeCap !== undefined && NODES > ctx.nodeCap)) { ctx.stop = true; return null; }
  const h2 = Math.max(PR_CP[cp * 24 + sp], PR_EP[ep * 24 + sp]);
  if (depth + h2 > maxD2) return null;
  if (cp === 0 && ep === 0 && sp === 0) return path.slice();
  if (depth >= maxD2) return null;
  for (const m of G1_MOVES) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === (lastFace + 3) % 6 && f < lastFace) continue; // opposite faces: keep one order only
    path.push(m);
    const r = dfs2First(CPM[m * 40320 + cp], EPM[m * 40320 + ep], SPM[m * 24 + sp], depth + 1, maxD2, f, path, ctx);
    path.pop();
    if (r) return r;
    if (ctx.stop) return null;
  }
  return null;
}

// Phase-1 DFS limited to exactly targetDepth: records every G1 state reached at that
// depth (up to ctx.collectCap), with its phase-2 coordinates and heuristic. Short
// prefixes are enumerated first by the caller (iterative deepening on depth).
function dfs1Collect(tw, fl, sl, depth, targetDepth, lastFace, path, ctx) {
  if (ctx.stop) return;
  NODES++;
  if (NODES > NODE_LIMIT) { ctx.stop = true; return; }
  const h1 = Math.max(PR_TF[tw * 2048 + fl], PR_SF[sl * 2048 + fl], PR_ST[sl * 2187 + tw]);
  if (depth + h1 > targetDepth) return;
  if (depth === targetDepth) {
    if (tw === 0 && fl === 0 && sl === 0 && ctx.collected.length < ctx.collectCap) {
      const st = replayPath(ctx.cube0, path);
      const cp = cpOf(st.cp), ep = ep8Of(st.ep), sp = spOf(st.ep);
      const h2 = Math.max(PR_CP[cp * 24 + sp], PR_EP[ep * 24 + sp]);
      ctx.collected.push({ path: path.slice(), cp, ep, sp, h2, d1: depth });
      if (ctx.collected.length >= ctx.collectCap) ctx.stop = true;
    }
    return;
  }
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === (lastFace + 3) % 6 && f < lastFace) continue; // opposite faces: keep one order only
    path.push(m);
    dfs1Collect(TM[m * 2187 + tw], FM[m * 2048 + fl], SM[m * 495 + sl], depth + 1, targetDepth, f, path, ctx);
    path.pop();
    if (ctx.stop) return;
  }
}

// Enumerate phase-1 prefixes by increasing depth (short prefixes first), up to maxD1.
// Returns the list sorted by (d1 + h2, d1): the best prefixes to complete in phase 2.
function enumeratePrefixes(tw0, fl0, sl0, h1root, maxD1, cube0, collectCap) {
  const collected = [];
  const ctx = { stop: false, collected, collectCap, cube0 };
  for (let d1 = h1root; d1 <= maxD1; d1++) {
    if (NODES > NODE_LIMIT || collected.length >= collectCap) break;
    dfs1Collect(tw0, fl0, sl0, 0, d1, -1, [], ctx);
  }
  collected.sort((a, b) => (a.d1 + a.h2) - (b.d1 + b.h2) || a.d1 - b.d1);
  return collected;
}

// Try to complete prefixes to a total of at most `total` moves. Returns the full move
// list of the first success, or null. Prefixes must be sorted by (d1 + h2).
function tryPrefixes(prefixes, total, maxAttempts) {
  let attempts = 0;
  for (const cand of prefixes) {
    if (NODES > NODE_LIMIT || attempts >= maxAttempts) break;
    if (cand.d1 + cand.h2 > total) break;
    attempts++;
    const ctx2 = { stop: false, nodeCap: NODES + PER_ATTEMPT_NODES };
    const sol2 = dfs2First(cand.cp, cand.ep, cand.sp, 0, total - cand.d1, -1, [], ctx2);
    if (sol2) return cand.path.concat(sol2);
  }
  return null;
}

// Solve one cube in a fixed U/D axis. Returns a move list (numbers 0..17).
// DBG (when MAKEFUN_DEBUG is set) records per-cube node use for tuning.
const DBG = { stageANodes: 0, stageABest: 0, stageBNodes: 0, prefixes: 0, rot: -1 };
function solveOneAxis(cube0) {
  const tw0 = twistOf(cube0.co), fl0 = flipOf(cube0.eo), sl0 = sliceOf(cube0.ep);
  const h1root = Math.max(PR_TF[tw0 * 2048 + fl0], PR_SF[sl0 * 2048 + fl0], PR_ST[sl0 * 2187 + tw0]);
  DBG.stageANodes = 0;
  DBG.stageABest = 0;
  DBG.stageBNodes = 0;
  DBG.prefixes = 0;
  NODES = 0;
  NODE_LIMIT = TOTAL_NODES;
  // Enumerate phase-1 prefixes (short first) once; both stages reuse them.
  const prefixes = enumeratePrefixes(tw0, fl0, sl0, h1root, 12, cube0, COLLECT_CAP);
  DBG.prefixes = prefixes.length;
  // Stage A: a guaranteed solution — first completion within 22 moves, escalating if needed.
  let best = null;
  for (const total of [22, 24, 26, 28]) {
    if (NODES > NODE_LIMIT) break;
    best = tryPrefixes(prefixes, total, STAGE_A_ATTEMPTS);
    if (best) break;
  }
  if (!best) return [];
  DBG.stageABest = best.length;
  DBG.stageANodes = NODES;
  // Stage B: shorten it, one target length at a time.
  for (let T = best.length - 1; T >= 15; T--) {
    if (NODES > NODE_LIMIT || best.length <= T) continue;
    const shorter = tryPrefixes(prefixes, T, PER_T_ATTEMPTS);
    if (shorter) best = shorter;
    if (best.length <= 15) break;
  }
  DBG.stageBNodes = NODES;
  return best;
}

// Solve one cube: try each U/D axis (identity, R->U, F->U) and keep the shortest
// solution found. The per-axis solutions are mapped back to the original frame.
function solveCube(s) {
  let best = null;
  for (let rot = 0; rot < 3; rot++) {
    const cube = fromFacelets(relabelToStandard(rotateFacelets(s, rot)));
    if (!cube) continue;
    const moves = solveOneAxis(cube);
    if (moves.length === 0) continue;
    if (!best || moves.length < best.length) {
      best = moves.map(m => unrotateMove(m, rot));
      DBG.rot = rot;
    }
  }
  return best || [];
}

// --- Entry point ---
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const DEBUG = !!process.env.MAKEFUN_DEBUG;

initTables();
for (const id of readdirSync(I).sort()) {
  let moves = [];
  try {
    const s = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    moves = solveCube(s);
  } catch {
    moves = [];
  }
  if (DEBUG) console.error(`[dbg] ${id}: len=${moves.length} rot=${DBG.rot} stageA_nodes=${DBG.stageANodes} stageA_best=${DBG.stageABest} stageB_nodes=${DBG.stageBNodes} prefixes=${DBG.prefixes}`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
