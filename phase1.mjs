// Exact distances to the phase-two subgroup, through the chosen BFS depth.
// A symmetry class of (slice, flip) supplies the row. The symmetry that maps
// the pair to its representative must also be applied to the corner twists.
const TWISTS = 2187;
const FLIPS = 2048;
const SLICES = 495;
const FACES = 'URFDLB';
const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

function axisSymmetries() {
  const maps = [];
  for (const swap of [false, true]) {
    for (let signs = 0; signs < 8; signs++) {
      const face = Array.from({ length: 6 }, (_, f) => {
        const a = f % 3;
        const target = swap && a !== 0 ? 3 - a : a;
        return target + 3 * ((f >= 3 ? 1 : 0) ^ ((signs >> a) & 1));
      });
      maps.push({
        face,
        mirror: (Number(swap) + (signs & 1) + ((signs >> 1) & 1) + ((signs >> 2) & 1)) & 1,
        swap,
      });
    }
  }
  return maps;
}

export function phase1Table(twistMove, flipMove, sliceMove, sliceMasks, maxDepth) {
  const maps = axisSymmetries();
  const moveSym = new Uint8Array(16 * 18);
  const compose = new Uint8Array(16 * 16);
  for (let a = 0; a < 16; a++) {
    for (let m = 0; m < 18; m++) {
      const power = m % 3;
      moveSym[a * 18 + m] = maps[a].face[(m / 3) | 0] * 3 + (maps[a].mirror ? 2 - power : power);
    }
    for (let b = 0; b < 16; b++) {
      compose[a * 16 + b] = maps.findIndex(({ face }) => face.every((f, i) => maps[a].face[maps[b].face[i]] === f));
    }
  }
  const inverse = maps.map(({ face }) => maps.findIndex((s) => s.face.every((f, i) => face[f] === i)));
  const maskIndex = new Uint16Array(4096);
  for (let s = 0; s < SLICES; s++) maskIndex[sliceMasks[s]] = s;

  // For a symmetry exchanging the side axes, orientation changes at each
  // middle-layer position and for each middle-layer piece.
  const edgeTransforms = maps.map(({ face, swap }) => {
    const pos = EDGES.map((edge) => {
      const mapped = Array.from(edge, (f) => FACES[face[FACES.indexOf(f)]]).join('');
      return EDGES.findIndex((e) => e === mapped || e === mapped[1] + mapped[0]);
    });
    const masks = new Uint16Array(4096);
    for (let i = 1; i < masks.length; i++) {
      const bit = i & -i;
      masks[i] = masks[i ^ bit] | (1 << pos[31 - Math.clz32(bit)]);
    }
    return { masks, swap };
  });
  const twists = maps.map(({ face, mirror }) => {
    const pos = CORNERS.map((corner) => {
      const mapped = Array.from(corner, (f) => FACES[face[FACES.indexOf(f)]]);
      return CORNERS.findIndex((c) => mapped.every((f) => c.includes(f)));
    });
    const table = new Uint16Array(TWISTS);
    const values = new Uint8Array(8);
    for (let t = 0; t < TWISTS; t++) {
      let x = t, sum = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = x % 3;
        x = (x / 3) | 0;
        sum += ori;
        values[pos[i]] = mirror ? (3 - ori) % 3 : ori;
      }
      const last = (3 - sum % 3) % 3;
      values[pos[7]] = mirror ? (3 - last) % 3 : last;
      let rank = 0;
      for (let i = 0; i < 7; i++) rank = rank * 3 + values[i];
      table[t] = rank;
    }
    return table;
  });

  const canonical = new Uint32Array(SLICES * FLIPS).fill(0xffffffff);
  const representatives = [];
  const stabilizers = [];
  for (let raw = 0; raw < canonical.length; raw++) {
    if (canonical[raw] !== 0xffffffff) continue;
    const base = representatives.length * TWISTS;
    representatives.push(raw);
    const fixed = [];
    const sliceMask = sliceMasks[raw >> 11];
    const flip = raw & 2047;
    const flipMask = (flip << 1) | ((0x6996 >> ((flip ^ (flip >> 4) ^ (flip >> 8)) & 15)) & 1);
    // The bit order for flip coordinates runs opposite to the cubie indices.
    const permutationMask = reverse12(flipMask);
    for (let sym = 0; sym < maps.length; sym++) {
      const { masks, swap } = edgeTransforms[sym];
      const slice = masks[sliceMask];
      const eo = masks[permutationMask] ^ (swap ? slice ^ 0xf00 : 0);
      const other = (maskIndex[slice] << 11) + (reverse12(eo) >> 1);
      if (other === raw && sym) fixed.push(sym);
      if (canonical[other] === 0xffffffff) canonical[other] = (base << 4) | inverse[sym];
    }
    stabilizers.push(fixed);
  }

  const transitions = new Uint32Array(representatives.length * 18);
  for (let r = 0; r < representatives.length; r++) {
    const raw = representatives[r];
    for (let m = 0; m < 18; m++) {
      transitions[r * 18 + m] = canonical[(sliceMove[(raw >> 11) * 18 + m] << 11) + flipMove[(raw & 2047) * 18 + m]];
    }
  }
  const twistTransitions = new Uint16Array(TWISTS * 18 * 16);
  for (let t = 0; t < TWISTS; t++) {
    for (let m = 0; m < 18; m++) {
      for (let s = 0; s < 16; s++) twistTransitions[(t * 18 + m) * 16 + s] = twists[s][twistMove[t * 18 + m]];
    }
  }

  const unseen = maxDepth + 1;
  const distance = new Uint8Array(representatives.length * TWISTS).fill(unseen);
  distance[0] = 0;
  function expand(r, t, nextDepth, frontier) {
    const edgeBase = r * 18;
    const cornerBase = t * 288;
    for (let m = 0; m < 18; m++) {
      const packed = transitions[edgeBase + m];
      const row = packed >>> 4;
      const ori = twistTransitions[cornerBase + m * 16 + (packed & 15)];
      if (distance[row + ori] !== unseen) continue;
      distance[row + ori] = nextDepth;
      if (frontier) frontier.push(row + ori);
      // The representative can have several equivalent corner coordinates.
      for (const sym of stabilizers[(row / TWISTS) | 0]) {
        const equivalent = row + twists[sym][ori];
        if (distance[equivalent] !== unseen) continue;
        distance[equivalent] = nextDepth;
        if (frontier) frontier.push(equivalent);
      }
    }
  }

  // Frontier lists visit only occupied cells in shallow layers. The final
  // wide layer is cheaper to stream from the distance array.
  let frontier = [0];
  for (let depth = 0; depth < maxDepth - 1; depth++) {
    const next = depth < maxDepth - 2 ? [] : null;
    for (const cell of frontier) expand((cell / TWISTS) | 0, cell % TWISTS, depth + 1, next);
    frontier = next;
  }
  for (let r = 0, base = 0; r < representatives.length; r++, base += TWISTS) {
    for (let t = 0; t < TWISTS; t++) {
      if (distance[base + t] === maxDepth - 1) expand(r, t, maxDepth, null);
    }
  }
  const twistSym = new Uint16Array(TWISTS * 16);
  for (let t = 0; t < TWISTS; t++) {
    for (let s = 0; s < 16; s++) twistSym[t * 16 + s] = twists[s][t];
  }
  return { distance, canonical, twistSym, transitions, twistTransitions, moveSym, compose, inverse };
}

function reverse12(n) {
  n = ((n & 0x555) << 1) | ((n >> 1) & 0x555);
  n = ((n & 0x333) << 2) | ((n >> 2) & 0x333);
  return ((n & 15) << 8) | (n & 0xf0) | (n >> 8);
}
