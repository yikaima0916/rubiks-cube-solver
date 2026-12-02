import { cornerTable } from './corners.mjs';
import { phase1Table } from './phase1.mjs';
// Kociemba two-phase search based on the kit's make.fun solver and cubejs
// coordinates. See NOTICE for attribution. This version adds the symmetry-
// reduced phase-one and corner tables, and a bounded three-axis search.
import { BASIC, Cube } from './cube.mjs';

// ---------------------------------------------------------------- coordinates (cubejs's Include)

const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a, l, r) => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a, l, r) => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

/** cubejs's permutationIndex: {get(cube), set(cube, index)} for the cubies start..end of the corners or the edges. */
function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  corners: permutationIndex(true, 0, 7),
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables (cubejs's moveTables and pruningTables)

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const N_PARITY = 2;

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** The moves allowed after a move of face f (no face twice running, opposite faces only in the order U D, R L, F B). */
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const T = {};

function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

/** Builds every table once. */
export function initTables() {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  T.slice = new Uint16Array(N_SLICE1 * 18);
  for (let i = 0; i < T.slice.length; i++) {
    T.slice[i] = (T.FRtoBR[((i / 18) | 0) * 24 * 18 + i % 18] / 24) | 0;
  }
  const sliceMasks = new Uint16Array(N_SLICE1);
  const sliceCube = new Cube();
  for (let i = 0; i < N_SLICE1; i++) {
    COORD.FRtoBR.set(sliceCube, i * 24);
    for (let pos = 0; pos < 12; pos++) {
      if (sliceCube.ep[pos] >= 8) sliceMasks[i] |= 1 << pos;
    }
  }
  T.phase1 = phase1Table(T.twist, T.flip, T.slice, sliceMasks, 9);
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.cornerMoves = moveTable(true, 'corners', 40320);
  T.cornerDistance = cornerTable(Cube, COORD.corners, T.cornerMoves, T.twist);
  T.ready = true;
}

// ---------------------------------------------------------------- the search

/**
 * The shortest solution of `cube` the search finds: phase 1 by iterative deepening to the subgroup <U, D, R2, F2, L2,
 * B2>, then for each phase-1 solution phase 2 inside the moves left. With `first` it stops at its first solution (as
 * cubejs's solve does); otherwise it goes on for shorter ones until `nodes` are spent. {moves, nodes}; moves null when
 * none fits maxLength.
 */
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false, minPhase1 = 0, maxPhase1 = 20 } = {}) {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const { distance, canonical, twistSym, transitions, twistTransitions, moveSym, compose, inverse } = T.phase1;
  const root = canonical[(slice0 << 11) + flip0];
  const rootSym = root & 15;
  const rootRow = root >>> 4;
  const rootCp = COORD.corners.get(cube);
  const { cornerMoves, cornerDistance } = T;
  const rootTwist = twistSym[twist0 * 16 + rootSym];
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity], T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, row, twist, symmetry, last, corners) {
    if (depth + togo >= bestLen) return;
    if (togo === 0) {
      if (depth === 0 || !IN_MOVES2[path[depth - 1]]) startPhase2(depth);
      return;
    }
    const next = NEXT1[last];
    const rem = togo - 1;
    const edgeBase = ((row / N_TWIST) | 0) * 18;
    const twistBase = twist * 288;
    const moveBase = symmetry * 18;
    const cpBase = corners * 18;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const transformed = moveSym[moveBase + m];
      const packed = transitions[edgeBase + transformed];
      const nextRow = packed >>> 4;
      const sym = packed & 15;
      if (++spent > nodes) {
        stop = true;
        return;
      }
      if (rem === 0 && (nextRow || IN_MOVES2[m])) continue;
      const t = twistTransitions[twistBase + transformed * 16 + sym];
      if (rem < 10 && distance[nextRow + t] > rem) continue;
      const cp = cornerMoves[cpBase + m];
      const nextSym = compose[sym * 16 + symmetry];
      const remaining = bestLen - depth - 2;
      if (remaining < 10 && cornerDistance(cp, twistSym[t * 16 + inverse[nextSym]]) > remaining) continue;
      path[depth] = m;
      phase1(depth + 1, rem, nextRow, t, nextSym, (m / 3) | 0, cp);
      if (stop) return;
    }
  }

  const lower = Math.max(minPhase1, distance[rootRow + rootTwist]);
  for (let d1 = lower; d1 < bestLen && d1 <= maxPhase1 && !stop; d1++) {
    phase1(0, d1, rootRow, rootTwist, rootSym, 6, rootCp);
  }
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// Simultaneous bounds for the three phase-two subgroups. If each distance
// equals the remaining depth, every final face is excluded by its own axis.
export function intersect(views, axisMoves, maxLength, budget) {
  const { distance, canonical, twistSym, transitions, twistTransitions, moveSym, compose } = T.phase1;
  const roots = views.map((cube) => {
    const raw = (((COORD.FRtoBR.get(cube) / 24) | 0) << 11) + COORD.flip.get(cube);
    const packed = canonical[raw];
    const sym = packed & 15;
    return [packed >>> 4, twistSym[COORD.twist.get(cube) * 16 + sym], sym];
  });
  const path = new Int8Array(maxLength);
  let spent = 0;
  const mapB = axisMoves[1], mapC = axisMoves[2];
  const { cornerDistance, cornerMoves, twist: rawTwistMoves } = T;
  const rootCp = COORD.corners.get(views[0]);
  const rootCo = COORD.twist.get(views[0]);

  function visit(depth, rem, rowA, tA, symA, rowB, tB, symB, rowC, tC, symC, last, cp, co) {
    if ((rowA | tA | rowB | tB | rowC | tC | cp) === 0 &&
        views[0].clone().apply(path.subarray(0, depth)).isSolved()) return depth + 1;
    if (rem === 0) return 0;
    const next = NEXT1[last];
    const rest = rem - 1;
    const edgeA = ((rowA / N_TWIST) | 0) * 18, cornerA = tA * 288, moveA = symA * 18;
    const edgeB = ((rowB / N_TWIST) | 0) * 18, cornerB = tB * 288, moveB = symB * 18;
    const edgeC = ((rowC / N_TWIST) | 0) * 18, cornerC = tC * 288, moveC = symC * 18;
    for (let k = 0; k < next.length; k++) {
      if (++spent > budget) return 0;
      const m = next[k];
      const a = moveSym[moveA + m];
      const pA = transitions[edgeA + a], rA = pA >>> 4, sA = pA & 15;
      const cA = twistTransitions[cornerA + a * 16 + sA];
      const dA = distance[rA + cA];
      if (dA > rest) continue;
      const b = moveSym[moveB + mapB[m]];
      const pB = transitions[edgeB + b], rB = pB >>> 4, sB = pB & 15;
      const cB = twistTransitions[cornerB + b * 16 + sB];
      const dB = distance[rB + cB];
      if (dB > rest) continue;
      const c = moveSym[moveC + mapC[m]];
      const pC = transitions[edgeC + c], rC = pC >>> 4, sC = pC & 15;
      const cC = twistTransitions[cornerC + c * 16 + sC];
      const dC = distance[rC + cC];
      if (dC > rest || (rest > 0 && dA === rest && dB === rest && dC === rest)) continue;
      const newCp = cornerMoves[cp * 18 + m];
      const newCo = rawTwistMoves[co * 18 + m];
      if (rest < 12 && cornerDistance(newCp, newCo) > rest) continue;
      path[depth] = m;
      const found = visit(depth + 1, rest,
        rA, cA, compose[sA * 16 + symA],
        rB, cB, compose[sB * 16 + symB],
        rC, cC, compose[sC * 16 + symC], (m / 3) | 0, newCp, newCo);
      if (found) return found;
      if (spent > budget) return 0;
    }
    return 0;
  }

  const found = visit(0, maxLength, ...roots.flat(), 6, rootCp, rootCo);
  return found ? Array.from(path.subarray(0, found - 1)) : null;
}
