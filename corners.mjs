// Exact corner-only distances. Cube symmetries act on both positions and
// piece names, with a twist offset determined by the corner permutation.
const TWISTS = 2187;
const PERMUTATIONS = 40320;
const FACES = 'URFDLB';
const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

function symmetries() {
  const result = [];
  for (const axes of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const inversions = (axes[0] > axes[1]) + (axes[0] > axes[2]) + (axes[1] > axes[2]);
    for (let signs = 0; signs < 8; signs++) {
      const face = Array.from({ length: 6 }, (_, f) =>
        axes[f % 3] + 3 * ((f >= 3 ? 1 : 0) ^ ((signs >> (f % 3)) & 1)));
      const mirror = (inversions + (signs & 1) + ((signs >> 1) & 1) + ((signs >> 2) & 1)) & 1;
      const position = [];
      const offset = [];
      for (const corner of CORNERS) {
        const colors = Array.from(corner, (f) => FACES[face[FACES.indexOf(f)]]);
        const i = CORNERS.findIndex((c) => colors.every((f) => c.includes(f)));
        position.push(i);
        offset.push(CORNERS[i].indexOf(colors[0]));
      }
      result.push({ face, position, offset, sign: mirror ? -1 : 1 });
    }
  }
  return result;
}

function addTable(size) {
  const table = new Uint8Array(size * size);
  for (let a = 0; a < size; a++) {
    for (let b = 0; b < size; b++) {
      let x = a, y = b;
      for (let power = 1; power < size; power *= 3) {
        table[a * size + b] += power * ((x % 3 + y % 3) % 3);
        x = (x / 3) | 0;
        y = (y / 3) | 0;
      }
    }
  }
  return table;
}

export function cornerTable(Cube, coord, permMoves, twistMoves) {
  const maps = symmetries();
  const inverse = maps.map(({ face }) => maps.findIndex((s) => s.face.every((f, i) => face[f] === i)));
  const lowAdd = addTable(27), highAdd = addTable(81);
  const twists = new Uint16Array(maps.length * TWISTS);
  const tmp = new Uint8Array(8);
  for (let sym = 0; sym < maps.length; sym++) {
    const { position, sign } = maps[sym];
    for (let twist = 0; twist < TWISTS; twist++) {
      let left = twist, sum = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = left % 3;
        tmp[position[i]] = (3 + sign * ori) % 3;
        sum += ori;
        left = (left / 3) | 0;
      }
      tmp[position[7]] = (3 - sign * (sum % 3)) % 3;
      let index = 0;
      for (let i = 0; i < 7; i++) index = index * 3 + tmp[i];
      twists[sym * TWISTS + twist] = index;
    }
  }

  const rows = new Uint16Array(PERMUTATIONS).fill(65535);
  const transform = new Uint8Array(PERMUTATIONS);
  const offsets = new Uint16Array(PERMUTATIONS);
  const representatives = [];
  const stabilizers = [];
  const source = new Cube(), target = new Cube();
  function shift(cp, s) {
    const { position, offset } = maps[s];
    for (let i = 0; i < 8; i++) tmp[position[i]] = (3 + offset[i] - offset[cp[i]]) % 3;
    let value = 0;
    for (let i = 0; i < 7; i++) value = value * 3 + tmp[i];
    return value;
  }
  for (let cp = 0; cp < PERMUTATIONS; cp++) {
    if (rows[cp] !== 65535) continue;
    coord.set(source, cp);
    const row = representatives.length;
    representatives.push(cp);
    const fixed = [];
    for (let s = 0; s < maps.length; s++) {
      const { position } = maps[s];
      for (let i = 0; i < 8; i++) target.cp[position[i]] = position[source.cp[i]];
      const other = coord.get(target);
      if (other === cp && s) fixed.push([s, shift(source.cp, s)]);
      if (rows[other] !== 65535) continue;
      rows[other] = row;
      transform[other] = inverse[s];
      offsets[other] = shift(target.cp, inverse[s]);
    }
    stabilizers.push(fixed);
  }

  function conjugate(t, sym, offset) {
    const permuted = twists[sym * TWISTS + t];
    return highAdd[((permuted / 27) | 0) * 81 + ((offset / 27) | 0)] * 27 +
      lowAdd[(permuted % 27) * 27 + offset % 27];
  }

  const distance = new Uint8Array(representatives.length * TWISTS).fill(255);
  // Factor each transition's affine twist map into separate lookup tables.
  const nextRow = new Uint16Array(representatives.length * 18);
  const high = new Uint16Array(nextRow.length * 81), low = new Uint8Array(nextRow.length * 27);
  const twistBase = new Uint32Array(nextRow.length);
  for (let row = 0; row < representatives.length; row++) {
    for (let m = 0; m < 18; m++) {
      const to = permMoves[representatives[row] * 18 + m];
      const i = row * 18 + m;
      nextRow[i] = rows[to];
      twistBase[i] = transform[to] * TWISTS;
      const add = offsets[to];
      for (let h = 0; h < 81; h++) high[i * 81 + h] = 27 * highAdd[h * 81 + ((add / 27) | 0)];
      for (let l = 0; l < 27; l++) low[i * 27 + l] = lowAdd[l * 27 + add % 27];
    }
  }

  distance[0] = 0;
  let remaining = distance.length - 1;
  for (let depth = 0; remaining; depth++) {
    let found = 0;
    for (let row = 0; row < representatives.length; row++) {
      for (let t = 0; t < TWISTS; t++) {
        if (distance[row * TWISTS + t] !== depth) continue;
        for (let m = 0; m < 18; m++) {
          const i = row * 18 + m;
          const target = nextRow[i];
          const permuted = twists[twistBase[i] + twistMoves[t * 18 + m]];
          const nt = high[i * 81 + ((permuted / 27) | 0)] + low[i * 27 + permuted % 27];
          const base = target * TWISTS;
          if (distance[base + nt] !== 255) continue;
          distance[base + nt] = depth + 1;
          found++;
          for (const [s, shift] of stabilizers[target]) {
            const n = base + conjugate(nt, s, shift);
            if (distance[n] !== 255) continue;
            distance[n] = depth + 1;
            found++;
          }
        }
      }
    }
    if (!found) throw new Error('Disconnected corner coordinate table');
    remaining -= found;
  }

  return (cp, co) => distance[rows[cp] * TWISTS + conjugate(co, transform[cp], offsets[cp])];
}
