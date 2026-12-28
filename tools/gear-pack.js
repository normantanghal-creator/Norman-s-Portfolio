// Rearranges a finished model so gzip squeezes it far better, and puts every byte back again.
// Neighbouring points are alike, so each number is written as its step from the one before, in four columns
// (x, y, z and the spare one), and the high and low halves of the numbers are kept apart.
// The triangles count back from the newest point used. All of it is exact: nothing is rounded.
const MARK = 0x4b43504e; // "NPCK"
const POINTS = 0;
const CORNERS = 1;
const REST = 2;

// The parts of the file, in order: what they hold, where they start and how many bytes they have.
function parts(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const head = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + head)));
  const start = 28 + head;
  const found = [];
  json.bufferViews.forEach((one, i) => {
    if (one.byteStride === 8) found.push([POINTS, start + (one.byteOffset || 0), one.byteLength - (one.byteLength % 8)]);
    json.accessors.forEach((list) => {
      if (list.bufferView !== i || list.type !== "SCALAR" || list.componentType !== 5123 || one.byteStride) return;
      found.push([CORNERS, start + (one.byteOffset || 0) + (list.byteOffset || 0), list.count * 2]);
    });
  });
  found.sort((a, b) => a[1] - b[1]);
  const all = [];
  let at = 0;
  found.forEach((one) => {
    if (one[1] < at) return;
    if (one[1] > at) all.push([REST, at, one[1] - at]);
    all.push(one);
    at = one[1] + one[2];
  });
  if (at < file.length) all.push([REST, at, file.length - at]);
  return all;
}

export function arrange(file) {
  const plan = parts(file);
  const top = 12 + plan.length * 8;
  const out = new Uint8Array(top + file.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, MARK, true);
  view.setUint32(4, file.length, true);
  view.setUint32(8, plan.length, true);
  let to = top;
  plan.forEach(([kind, at, size], i) => {
    view.setUint32(12 + i * 8, kind, true);
    view.setUint32(16 + i * 8, size, true);
    if (kind === REST) out.set(file.subarray(at, at + size), to);
    else {
      const half = size / 2;
      const put = (n, value) => { out[to + n] = value >> 8; out[to + half + n] = value & 255; };
      const read = (n) => file[at + n * 2] | (file[at + n * 2 + 1] << 8);
      if (kind === POINTS) {
        const count = size / 8;
        for (let column = 0; column < 4; column += 1) {
          let last = 0;
          for (let n = 0; n < count; n += 1) {
            const value = read(n * 4 + column);
            const step = ((value - last) << 16) >> 16;
            put(column * count + n, ((step << 1) ^ (step >> 15)) & 65535);
            last = value;
          }
        }
      } else {
        let next = 0;
        for (let n = 0; n < half; n += 1) {
          const value = read(n);
          put(n, (next - value) & 65535);
          if (value === next) next += 1;
        }
      }
    }
    to += size;
  });
  return out;
}

// Gives back the file as it was. A file that was never rearranged comes back untouched.
export function restore(packed) {
  if (packed.length < 12) return packed;
  const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
  if (view.getUint32(0, true) !== MARK) return packed;
  const file = new Uint8Array(view.getUint32(4, true));
  const total = view.getUint32(8, true);
  let from = 12 + total * 8;
  let at = 0;
  for (let i = 0; i < total; i += 1) {
    const kind = view.getUint32(12 + i * 8, true);
    const size = view.getUint32(16 + i * 8, true);
    const half = size / 2;
    if (kind === REST) file.set(packed.subarray(from, from + size), at);
    else if (kind === POINTS) {
      const count = size / 8;
      for (let column = 0; column < 4; column += 1) {
        let last = 0;
        let n = from + column * count;
        for (let to = at + column * 2; to < at + size; to += 8, n += 1) {
          const step = (packed[n] << 8) | packed[n + half];
          last = (last + ((step >> 1) ^ -(step & 1))) & 65535;
          file[to] = last & 255;
          file[to + 1] = last >> 8;
        }
      }
    } else {
      let next = 0;
      for (let n = 0; n < half; n += 1) {
        const value = (next - ((packed[from + n] << 8) | packed[from + half + n])) & 65535;
        if (value === next) next += 1;
        file[at + n * 2] = value & 255;
        file[at + n * 2 + 1] = value >> 8;
      }
    }
    from += size;
    at += size;
  }
  return file;
}
