import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, FACES, moveName } from './cube.mjs';
import { initTables, solve, intersect } from './twophase.mjs';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const totalBudget = 85_000_000;
const intersectWeight = 3;

const inverseMove = (m) => m + 2 - 2 * (m % 3);
const inversePath = (moves) => moves.slice().reverse().map(inverseMove);

function inverseCube(cube) {
  const inverse = new Cube();
  for (let i = 0; i < 8; i++) {
    inverse.cp[cube.cp[i]] = i;
    inverse.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inverse.ep[cube.ep[i]] = i;
    inverse.eo[cube.ep[i]] = cube.eo[i];
  }
  return inverse;
}

// Facelet coordinates are normal, screen right, and screen down in XYZ (right, up, front).
const normals = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const right = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
const down = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function rotation(rotate) {
  const faceMap = normals.map((n) => normals.findIndex((v) => dot(v, rotate(n)) === 1));
  const stickerMap = Array.from({ length: 54 }, (_, i) => {
    const f = (i / 9) | 0;
    const row = ((i % 9) / 3) | 0;
    const col = i % 3;
    const pos = rotate(normals[f].map((n, a) => n + (row - 1) * down[f][a] + (col - 1) * right[f][a]));
    const g = faceMap[f];
    return g * 9 + (dot(pos, down[g]) + 1) * 3 + dot(pos, right[g]) + 1;
  });
  return {
    facelets(s) {
      const out = [];
      for (let i = 0; i < 54; i++) out[stickerMap[i]] = FACES[faceMap[FACES.indexOf(s[i])]];
      return out.join('');
    },
    move(m) {
      return faceMap.indexOf((m / 3) | 0) * 3 + m % 3;
    },
  };
}

const rotations = [
  rotation(([x, y, z]) => [x, y, z]),
  rotation(([x, y, z]) => [y, z, x]),
  rotation(([x, y, z]) => [z, x, y]),
];

const axisMoves = rotations.map((r) => {
  const moves = new Uint8Array(18);
  for (let m = 0; m < 18; m++) moves[r.move(m)] = m;
  return moves;
});

function shorten(moves) {
  // Within an axis block the opposite faces commute. Tally their turns and
  // remove empty blocks so later moves can combine with earlier ones.
  const blocks = [];
  for (const move of moves) {
    const face = (move / 3) | 0;
    const axis = face % 3;
    let block = blocks.at(-1);
    if (block?.axis !== axis) {
      block = { axis, powers: [0, 0] };
      blocks.push(block);
    }
    const side = face < 3 ? 0 : 1;
    block.powers[side] = (block.powers[side] + move % 3 + 1) % 4;
    if (!block.powers[0] && !block.powers[1]) blocks.pop();
  }
  return blocks.flatMap(({ axis, powers }) => powers.flatMap((p, s) => p ? [(axis + s * 3) * 3 + p - 1] : []));
}

function search(facelets, budget) {
  const original = Cube.fromFacelets(facelets);
  if (!original) throw new Error('Invalid cube facelets');

  function solveWithinBudget(cube, options) {
    const nodes = Math.min(options.nodes, budget.remaining);
    if (nodes === 0) return null;
    budget.remaining -= nodes;
    const result = solve(cube, { ...options, nodes });
    budget.remaining += nodes - result.nodes;
    return result.moves;
  }

  function intersectWithinBudget(cubes, target, limit) {
    const nodes = Math.min(limit, Math.floor(budget.remaining / intersectWeight));
    if (nodes === 0) return null;
    // Intersect returns only moves, so charge the full reservation.
    budget.remaining -= nodes * intersectWeight;
    return intersect(cubes, axisMoves, target, nodes);
  }

  let best = solveWithinBudget(original, { first: true, maxLength: 30, nodes: 500_000 });
  const views = rotations.flatMap((r) => {
    const cube = Cube.fromFacelets(r.facelets(facelets));
    return [{ cube, r, reverse: false }, { cube: inverseCube(cube), r, reverse: true }];
  });
  if (!best) {
    // A hard cube can run out of nodes in one orientation before finding a solution.
    for (const { cube, r, reverse } of views.slice(1)) {
      const moves = solveWithinBudget(cube, { first: true, maxLength: 30, nodes: 500_000 });
      if (moves) {
        best = (reverse ? inversePath(moves) : moves).map(r.move);
        break;
      }
    }
    best ??= solveWithinBudget(original, { first: true, maxLength: 30, nodes: budget.remaining });
    if (!best) throw new Error('No two-phase solution');
  }

  function attempt(view, options, pre = null) {
    if (best.length <= 15 || budget.remaining === 0) return;
    const { cube, r, reverse } = view;
    const subject = pre === null ? cube : new Cube().turn(pre).cornerMultiply(cube).edgeMultiply(cube);
    const maxLength = best.length - 1;
    const moves = solveWithinBudget(subject, { maxLength, ...options });
    if (moves) {
      const reduced = pre === null ? moves : shorten([...moves, pre]);
      if (reduced.length < best.length) {
        best = (reverse ? inversePath(reduced) : reduced).map(r.move);
      }
    }
  }

  const outerTurns = [3, 5, 6, 8, 12, 14, 15, 17];
  for (const view of views) attempt(view, { nodes: 190_000, maxPhase1: 11 });
  for (const view of views) {
    for (const m of outerTurns) attempt(view, { nodes: 45_000, maxPhase1: 12 }, m);
  }
  for (const depth of [12, 13, 14]) {
    for (const view of views) {
      if (depth === 14 && best.length <= 17) break;
      let nodes = best.length > 17 ? 400_000 : 225_000;
      if (depth === 14) {
        // Save some of the allowance for the intersect passes after depth 14.
        nodes = Math.min(nodes, budget.remaining - 500_000 * intersectWeight);
        if (nodes <= 0) break;
      }
      attempt(view, { nodes, minPhase1: depth, maxPhase1: depth });
    }
  }

  if (best.length > 14) {
    const forward = views.filter((v) => !v.reverse).map((v) => v.cube);
    if (best.length > 17) {
      const limit = Math.min(1_500_000, Math.floor(budget.remaining / (2 * intersectWeight)));
      const improved = intersectWithinBudget(forward, 17, limit);
      if (improved && improved.length < best.length) best = improved;
    }
    if (best.length > 17) {
      const backward = views.filter((v) => v.reverse).map((v) => v.cube);
      const candidate = intersectWithinBudget(backward, 17, 1_500_000);
      if (candidate && candidate.length < best.length) best = inversePath(candidate);
    }
    if (best.length > 14 && best.length <= 17) {
      const improved = intersectWithinBudget(forward, best.length - 1, 500_000);
      if (improved && improved.length < best.length) best = improved;
    }
  }

  if (!original.apply(best).isSolved()) throw new Error('Search returned an invalid solution');
  return best;
}

initTables();
const ids = readdirSync(input, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((id) => {
    try {
      return statSync(join(input, id, 'cube.txt')).isFile();
    } catch {
      return false;
    }
  })
  .sort();

let remainingBudget = totalBudget;
for (const [index, id] of ids.entries()) {
  const allowance = Math.floor(remainingBudget / (ids.length - index));
  const budget = { remaining: allowance };
  try {
    const facelets = readFileSync(join(input, id, 'cube.txt'), 'utf8').trim();
    if (!/^[URFDLB]{54}$/.test(facelets)) continue;
    const moves = search(facelets, budget);
    const dir = join(output, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  } catch {
    continue;
  } finally {
    remainingBudget -= allowance - budget.remaining;
  }
}
