// The fine grain of every surface, made by calculation instead of downloaded. It takes a moment, so gear-work.js
// runs it away from the page.
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Height map in, tiling normal map out, with the height kept in alpha.
function relief(size, height, depth) {
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * depth;
      const dy = (at(x, y - 1) - at(x, y + 1)) * depth;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((dx / l) * 127.5 + 127.5);
      data[i + 1] = Math.round((dy / l) * 127.5 + 127.5);
      data[i + 2] = Math.round((1 / l) * 127.5 + 127.5);
      data[i + 3] = Math.round(at(x, y) * 255);
    }
  }
  return { size, data };
}

// Irregular soft pebbles with folds between them, like molded grip leather. The cells are bent by broad waves so
// no two look alike, and small wrinkles run across them.
function pebbles(size, cells) {
  const bend = [grain(size, 14, 5), grain(size, 14, 61)];
  const rough = grain(size, 3, 41);
  const layer = (count, seed) => {
    const next = random(seed);
    const points = [];
    for (let i = 0; i < count * count; i += 1) points.push([next(), next(), 0.7 + next() * 0.3]);
    return (x, y) => {
      const at = y * size + x;
      const px = (x / size) * count + (bend[0][at] - 0.5) * 1.7;
      const py = (y / size) * count + (bend[1][at] - 0.5) * 1.7;
      let first = 9;
      let second = 9;
      let tall = 1;
      for (let j = -1; j <= 1; j += 1) {
        for (let i = -1; i <= 1; i += 1) {
          const cx = Math.floor(px) + i;
          const cy = Math.floor(py) + j;
          const p = points[(((cy % count) + count) % count) * count + (((cx % count) + count) % count)];
          const d = Math.hypot(cx + 0.05 + p[0] * 0.9 - px, cy + 0.05 + p[1] * 0.9 - py);
          if (d < first) { second = first; first = d; tall = p[2]; } else if (d < second) second = d;
        }
      }
      const edge = Math.min(1, (second - first) * 1.9);
      return Math.sqrt(1 - (1 - edge) ** 2) * tall;
    };
  };
  const [large, small] = [layer(cells, 7), layer(cells * 2, 19)];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) height[y * size + x] = Math.min(1, large(x, y) * 0.8 + small(x, y) * 0.14 + rough[y * size + x] * 0.08);
  }
  return height;
}

function grain(size, blur, seed = 23) {
  const next = random(seed);
  let height = Float32Array.from({ length: size * size }, next);
  for (let pass = 0; pass < blur; pass += 1) {
    const soft = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        let sum = 0;
        for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) sum += height[((y + j + size) % size) * size + ((x + i + size) % size)];
        soft[y * size + x] = sum / 9;
      }
    }
    height = soft;
  }
  const low = height.reduce((a, b) => Math.min(a, b));
  const high = height.reduce((a, b) => Math.max(a, b));
  return height.map((v) => (v - low) / (high - low));
}

// Baked matte paint: a crowd of tiny round grains, some of them standing a little higher.
function speckle(size) {
  const fine = grain(size, 2);
  const wide = grain(size, 9);
  return fine.map((v, i) => Math.max(0, Math.min(1, (v - 0.5) * 1.7 + (wide[i] - 0.5) * 0.35 + 0.5)));
}

export const patterns = () => ({
  pebble: relief(512, pebbles(512, 14), 9),
  speckle: relief(256, speckle(256), 2.1),
  grain: relief(256, grain(256, 2), 1.6),
});
