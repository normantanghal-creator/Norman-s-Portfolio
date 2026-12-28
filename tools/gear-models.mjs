// Turns the CAD exports into the small models the Gear page loads. `npm run gear:update` also makes the stills.
//   node tools/gear-models.mjs <export folder> [item ...]
// Reads <item>/<item>.glb (meters, Y up, front toward +Z) with the color and surface of every named part in
// <item>/colors.json, or <item>.3mf / <item>.stl in mm with Z up and the front toward -Y.
// The result is gzipped here and unpacked in the page, so its size does not depend on the host.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { arrange } from "./gear-pack.js";
import { shape } from "./gear-shape.js";
import { Matrix4, Quaternion, Vector3 } from "three";
import { unzipSync } from "three/addons/libs/fflate.module.js";
import { ITEMS as LIST } from "./gear-items.mjs";

const ITEMS = LIST.map((item) => item.id);
const out = join(dirname(dirname(fileURLToPath(import.meta.url))), "gear");
// Rounded edges come in steps of up to 30 degrees and stay smooth. Real seams start at 32, so the line is between.
const CREASE = Math.cos((30.8 * Math.PI) / 180);

// The first rule that matches "part name / surface" picks the look from gear-looks.js. The color is always kept.
// finishes.json in the export folder can override it: {"a7v": {"part name": "grip"}}.
const FINISHES = [
  [/^sensor \//, "sensor"],
  [/^mount_text /, "engraved"],
  [/^af_lamp /, "frosted"],
  [/^(monitor_glass|screen_glass|monitor_screen|screen_display) /, "screen"],
  [/^(contact_block|shoe_insert) /, "plastic"],
  [/lens glass|_glass /, "lens"],
  [/^(mount|mount_ring|mount_plate) \//, "mount"],
  [/shutter_cap|^dial_cap|^wheel_button .*anodized/, "spun"],
  [/^screw_slot /, "engraved"],
  [/^shoe_cover /, "satin"],
  [/shutter_ring/, "polished"],
  [/^thumb \/ leather/, "leather"],
  [/leather/, "grip"],
  [/gold/, "brass"],
  [/rubber/, "rubber"],
  [/black coated steel/, "satin"],
  [/steel|chrome/, "metal"],
  [/orange.*anodized/, "metal"],
  [/anodized/, "satin"],
  [/white painted/, "enamel"],
  [/magnesium/, "paint"],
  [/plastic/, "plastic"],
  [/\/ paint/, "label"],
  [/./, "paint"],
];

const DEEP = { shoe_pin: "6f7072", coating_ring: "150a10", g_badge: "bd2a14", rec_ring: "b81c0c", movie_ring: "b81c0c", auto_tile: "0f7d79", mode_auto: "0f7d79" };

// Loose bodies inside one part, as lists of triangle offsets with the box around each.
function bodies(points) {
  const parent = [];
  const known = new Map();
  const top = (v) => { while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; } return v; };
  const id = (i) => {
    const key = [0, 1, 2].map((j) => Math.round(points[i + j] * 1000)).join();
    if (!known.has(key)) { known.set(key, parent.length); parent.push(parent.length); }
    return known.get(key);
  };
  for (let i = 0; i < points.length; i += 9) { const a = top(id(i)); parent[top(id(i + 3))] = a; parent[top(id(i + 6))] = a; }
  const found = new Map();
  for (let i = 0; i < points.length; i += 9) {
    const key = top(id(i));
    if (!found.has(key)) found.set(key, { faces: [], low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] });
    const body = found.get(key);
    body.faces.push(i);
    for (let k = 0; k < 9; k += 1) { body.low[k % 3] = Math.min(body.low[k % 3], points[i + k]); body.high[k % 3] = Math.max(body.high[k % 3], points[i + k]); }
  }
  return [...found.values()];
}

// Moves the picked triangles of a part into a new part.
function split(groups, group, faces, name, extra) {
  if (!faces.length) return;
  const gone = new Set(faces);
  const [out, rest] = [[], []];
  for (let i = 0; i < group.points.length; i += 9) (gone.has(i) ? out : rest).push(...group.points.subarray(i, i + 9));
  group.points = Float64Array.from(rest);
  groups.push({ ...group, name, points: Float64Array.from(out), ...extra });
}

// The cross in a screw head is a shallow cut that turns the same grey as the head from a distance. Real ones
// are dark inside, so the walls and floor of the cut become their own dark part.
function darkenSlots(groups) {
  for (const group of groups.filter((g) => /^(mount_|base_|side_)?screws$/.test(g.name))) {
    const p = group.points;
    const cut = [];
    const floors = [];
    for (const { faces, low, high } of bodies(p)) {
      const size = high.map((v, j) => v - low[j]);
      const along = size.indexOf(Math.min(...size));
      const [a, b] = [0, 1, 2].filter((j) => j !== along);
      const middle = low.map((v, j) => (v + high[j]) / 2);
      const radius = size[a] / 2;
      if (radius < 1.3) continue;
      const inside = faces.filter((i) => {
        const corners = [0, 3, 6];
        if (!corners.every((c) => Math.hypot(p[i + c + a] - middle[a], p[i + c + b] - middle[b]) < radius * 0.85)) return false;
        const deep = corners.map((c) => p[i + c + along]);
        return !(deep.every((v) => v < low[along] + 0.01) || deep.every((v) => v > high[along] - 0.01));
      });
      cut.push(...inside);
      // Where the cross is cut right through, a dark plate goes behind it.
      if (along === 1 && size[1] < 0.2) floors.push([middle, radius * 0.8]);
    }
    split(groups, group, cut, "screw_slot", { color: "0a0a0b" });
    // Black heads need a little sheen, or the dark cross would not show.
    if (/^(base|side)_/.test(group.name)) group.color = "303134";
    for (const [[x, y, z], radius] of floors) {
      const points = [];
      for (let k = 0; k < 24; k += 1) {
        const [c, d] = [k, k + 1].map((v) => (v / 12) * Math.PI);
        points.push(x, y, z, x + Math.cos(d) * radius, y, z + Math.sin(d) * radius, x + Math.cos(c) * radius, y, z + Math.sin(c) * radius);
      }
      groups.push({ name: "screw_slot", kind: "", color: "0a0a0b", points: Float64Array.from(points) });
    }
  }
}

// The a7v's dials are one part each, but only their flat tops are spun metal.
function spinDials(groups) {
  for (const group of groups.filter((g) => g.name === "dials" || g.name === "mode_dial")) {
    const p = group.points;
    const tops = bodies(p).filter(({ low, high }) => high[0] - low[0] > 12 && high[1] - low[1] > 12).map(({ faces, high }) => faces.filter((i) => {
      const u = [0, 1, 2].map((j) => p[i + 3 + j] - p[i + j]);
      const v = [0, 1, 2].map((j) => p[i + 6 + j] - p[i + j]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      return n[2] > 0.995 * Math.hypot(...n) && p[i + 2] > high[2] - 2;
    })).filter((faces) => faces.length);
    const old = tops.map((faces) => Float64Array.from(faces.flatMap((i) => [...p.subarray(i, i + 9)])));
    const gone = new Set(tops.flat());
    const rest = [];
    for (let i = 0; i < p.length; i += 9) if (!gone.has(i)) rest.push(...p.subarray(i, i + 9));
    group.points = Float64Array.from(rest);
    old.forEach((points, i) => groups.push({ ...group, name: `dial_cap_${group.name}_${i + 1}`, points }));
  }
}

// Small export quirks that would show up close. Each one only acts while the quirk is still in the file.
function repair(item, groups) {
  // The a7cii's lit area is a sheet on top of the screen glass. Switched off, both are the same black, and its
  // thin edge would only show as a broken outline.
  const kept = groups.filter((group) => group.name !== "sensor_glass" && group.name !== "monitor_screen");
  const display = kept.find((group) => group.name === "screen_display");
  if (display) {
    // On the a7v it sits in a pocket with a hairline gap around it. Grow it a little to cover the gap.
    const p = display.points;
    const ends = [0, 1, 2].map((j) => p.reduce(([a, b], v, i) => (i % 3 === j ? [Math.min(a, v), Math.max(b, v)] : [a, b]), [Infinity, -Infinity]));
    for (let i = 0; i < p.length; i += 1) {
      const [low, high] = ends[i % 3];
      if (i % 3 === 1) { if (p[i] > high - 0.01) p[i] = high + 0.03; } else p[i] += p[i] > (low + high) / 2 ? 0.25 : -0.25;
    }
  }
  if (item === "a7cii") {
    // Its shutter is the button itself, nearly flat, so the spun sheen does the work. (The a7v's is the collar.)
    for (const group of kept) if (/^(shutter|mode_dial_cap|rear_dial_cap)$/.test(group.name)) group.finish = "spun";
    // The raised step around the mode dial is part of the painted top plate.
    const top = kept.find((group) => group.name === "top");
    const frame = kept.find((group) => group.name === "dial_frame");
    if (top && frame) Object.assign(frame, { finish: "paint", color: top.color });
    // "7C" lies in a shallow boxed pocket whose walls are thinner than a pixel. Lift the floor and the letters to
    // the surface and give the floor the darker shade it has on the real one, so the box stays clear.
    const body = kept.find((group) => group.name === "body");
    const letters = kept.find((group) => group.name === "mark_front");
    if (body && letters) {
      const p = body.points;
      const floor = [];
      for (let i = 0; i < p.length; i += 9) {
        const low = [0, 3, 6].map((c) => p[i + c] > 42 && p[i + c] < 53 && p[i + c + 2] > 17.4 && p[i + c + 2] < 22 && Math.abs(p[i + c + 1] + 10.97) < 0.02);
        low.forEach((deep, c) => { if (deep) p[i + c * 3 + 1] = -11.32; });
        if (low.every(Boolean)) floor.push(i);
      }
      if (floor.length) {
        split(kept, body, floor, "badge_panel", { kind: "plastic", color: "0c0d0e" });
        for (let i = 1; i < letters.points.length; i += 3) letters.points[i] -= 0.24;
      }
    }
  }
  if (item === "a7v") spinDials(kept);
  darkenSlots(kept);
  // Lit from above, these colors wash out to pink and mint. Real ones stay deep.
  for (const group of kept) if (DEEP[group.name]) group.color = DEEP[group.name];
  for (const group of kept) {
    // A 0.3 mm wide groove on the mount face is thinner than a pixel and breaks into dashes. Fill it.
    if (item !== "a7cii" || group.name !== "mount_ring") continue;
    let front = Infinity;
    for (let i = 1; i < group.points.length; i += 3) front = Math.min(front, group.points[i]);
    for (let i = 1; i < group.points.length; i += 3) if (Math.abs(group.points[i] - front - 0.2) < 0.01) group.points[i] = front;
  }
  return kept;
}

// Grooves between ribs are far narrower than the light grid below, so ribbed parts get their own fine shading:
// how much of the sky each corner sees within a couple of millimeters.
const RIBBED = /ring|_grip$|dial|wheel|knob|ridges|ribs|side_panel/;
function grooves(points) {
  const reach = 1.8e-3;
  const cells = new Map();
  const at = (v) => Math.floor(v / reach);
  for (let i = 0; i < points.length; i += 9) {
    const [a, b] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((j) => at(pick(points[i + j], points[i + 3 + j], points[i + 6 + j]))));
    for (let x = a[0]; x <= b[0]; x += 1) for (let y = a[1]; y <= b[1]; y += 1) for (let z = a[2]; z <= b[2]; z += 1) {
      const key = `${x},${y},${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
  }
  const rays = Array.from({ length: 28 }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / 28);
    return [Math.cos(i * 2.399963) * r, Math.sin(i * 2.399963) * r, Math.sqrt(1 - r * r)];
  });
  return (px, py, pz, n) => {
    const side = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    let u = [n[1] * side[2] - n[2] * side[1], n[2] * side[0] - n[0] * side[2], n[0] * side[1] - n[1] * side[0]];
    const l = Math.hypot(...u);
    u = u.map((v) => v / l);
    const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const o = [px + n[0] * 2e-5, py + n[1] * 2e-5, pz + n[2] * 2e-5];
    const near = new Set();
    for (let x = -1; x <= 1; x += 1) for (let y = -1; y <= 1; y += 1) for (let z = -1; z <= 1; z += 1) {
      for (const i of cells.get(`${at(px) + x},${at(py) + y},${at(pz) + z}`) || []) near.add(i);
    }
    let open = 0;
    for (const [rx, ry, rz] of rays) {
      const d = [0, 1, 2].map((j) => u[j] * rx + w[j] * ry + n[j] * rz);
      let hit = reach;
      for (const i of near) {
        const e1 = [points[i + 3] - points[i], points[i + 4] - points[i + 1], points[i + 5] - points[i + 2]];
        const e2 = [points[i + 6] - points[i], points[i + 7] - points[i + 1], points[i + 8] - points[i + 2]];
        const h0 = d[1] * e2[2] - d[2] * e2[1];
        const h1 = d[2] * e2[0] - d[0] * e2[2];
        const h2 = d[0] * e2[1] - d[1] * e2[0];
        const det = e1[0] * h0 + e1[1] * h1 + e1[2] * h2;
        if (Math.abs(det) < 1e-16) continue;
        const s0 = o[0] - points[i];
        const s1 = o[1] - points[i + 1];
        const s2 = o[2] - points[i + 2];
        const a = (s0 * h0 + s1 * h1 + s2 * h2) / det;
        if (a < 0 || a > 1) continue;
        const q0 = s1 * e1[2] - s2 * e1[1];
        const q1 = s2 * e1[0] - s0 * e1[2];
        const q2 = s0 * e1[1] - s1 * e1[0];
        const b = (d[0] * q0 + d[1] * q1 + d[2] * q2) / det;
        if (b < 0 || a + b > 1) continue;
        const t = (e2[0] * q0 + e2[1] * q1 + e2[2] * q2) / det;
        if (t > 0 && t < hit) hit = t;
      }
      open += hit / reach;
    }
    return open / rays.length;
  };
}

// How open each spot around the model is to the light, so mounts, seams and barrels get dark inside.
function openness(meshes, middle, extent) {
  const cell = Math.max(...extent) / 72;
  const fine = cell / 2;
  const cells = extent.map((v) => Math.ceil(v / cell) + 4);
  const [fx, fy, fz] = cells.map((n) => n * 2);
  const solid = new Uint8Array(fx * fy * fz);
  const start = cells.map((n, j) => middle[j] - (n * cell) / 2);
  for (const { finish, points } of meshes) {
    if (finish === "lens" || finish === "glass") continue;
    for (let i = 0; i < points.length; i += 9) {
      const a = points.subarray(i, i + 3);
      const u = [0, 1, 2].map((j) => points[i + 3 + j] - a[j]);
      const v = [0, 1, 2].map((j) => points[i + 6 + j] - a[j]);
      const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])) / (fine * 0.6)));
      for (let m = 0; m <= steps; m += 1) {
        for (let n = 0; n <= steps - m; n += 1) {
          const [x, y, z] = [0, 1, 2].map((j) => Math.floor((a[j] + (u[j] * m + v[j] * n) / steps - start[j]) / fine));
          solid[(z * fy + y) * fx + x] = 1;
        }
      }
    }
  }
  const rays = Array.from({ length: 72 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 72;
    const s = Math.sqrt(1 - y * y);
    return [Math.cos(i * 2.399963) * s, y, Math.sin(i * 2.399963) * s];
  });
  const [cx, cy, cz] = cells;
  const seen = new Float32Array(cx * cy * cz).fill(-1);
  for (let z = 0; z < cz; z += 1) {
    for (let y = 0; y < cy; y += 1) {
      for (let x = 0; x < cx; x += 1) {
        const from = [x * 2 + 1, y * 2 + 1, z * 2 + 1];
        if (solid[((from[2] | 0) * fy + from[1]) * fx + from[0]]) continue;
        let open = 0;
        for (const [dx, dy, dz] of rays) {
          let [px, py, pz] = from.map((n) => n + 0.01);
          for (;;) {
            px += dx; py += dy; pz += dz;
            if (px < 0 || py < 0 || pz < 0 || px >= fx || py >= fy || pz >= fz) { open += 1; break; }
            if (solid[((pz | 0) * fy + (py | 0)) * fx + (px | 0)]) break;
          }
        }
        seen[(z * cy + y) * cx + x] = open / rays.length;
      }
    }
  }
  // Cells inside the skin borrow from their neighbors, so smooth sampling never pulls in black.
  for (let pass = 0; pass < 3; pass += 1) {
    const before = seen.slice();
    for (let z = 0; z < cz; z += 1) {
      for (let y = 0; y < cy; y += 1) {
        for (let x = 0; x < cx; x += 1) {
          const at = (z * cy + y) * cx + x;
          if (before[at] >= 0) continue;
          let sum = 0;
          let count = 0;
          for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const [a, b, c] = [x + i, y + j, z + k];
            if (a < 0 || b < 0 || c < 0 || a >= cx || b >= cy || c >= cz) continue;
            const value = before[(c * cy + b) * cx + a];
            if (value >= 0) { sum += value; count += 1; }
          }
          if (count) seen[at] = sum / count;
        }
      }
    }
  }
  return { cells, cell: cell * 1000, data: Uint8Array.from(seen, (v) => Math.round(Math.max(0, v) * 255)) };
}

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));

function readStl(file) {
  const data = readFileSync(file);
  const count = data.length >= 84 ? data.readUInt32LE(80) : -1;
  if (data.length === 84 + count * 50) {
    const points = new Float32Array(count * 9);
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j < 9; j += 1) points[i * 9 + j] = data.readFloatLE(84 + i * 50 + 12 + j * 4);
    }
    return points;
  }
  return Float32Array.from([...data.toString("utf8").matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [+m[1], +m[2], +m[3]]));
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const matrix = (text) => (text ? text.trim().split(/\s+/).map(Number) : IDENTITY);
// 3MF matrices act on row vectors: p' = p * M. This is "a first, then b".
function chain(a, b) {
  const r = [];
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0));
    }
  }
  return r;
}

function read3mf(file) {
  const zip = unzipSync(new Uint8Array(readFileSync(file)));
  const text = new TextDecoder();
  const palettes = new Map();
  const objects = new Map();
  let build = [];
  let unit = 1;
  for (const [name, bytes] of Object.entries(zip)) {
    if (!name.endsWith(".model")) continue;
    const xml = text.decode(bytes);
    const path = `/${name}`;
    unit = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[attributes(xml.match(/<model[^>]*>/)[0]).unit] || unit;
    for (const m of xml.matchAll(/<(?:\w+:)?(basematerials|colorgroup)\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?\1>/g)) {
      const entries = [...m[3].matchAll(/<(?:\w+:)?(?:base|color)\b[^>]*>/g)].map((n) => attributes(n[0]));
      palettes.set(`${path}#${attributes(m[2]).id}`, entries.map((e) => ({ name: e.name || "", color: e.displaycolor || e.color })));
    }
    for (const m of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const info = attributes(m[1]);
      const vertices = [...m[2].matchAll(/<vertex\b[^>]*>/g)].map((n) => { const a = attributes(n[0]); return [+a.x, +a.y, +a.z]; });
      const triangles = [...m[2].matchAll(/<triangle\b[^>]*>/g)].map((n) => attributes(n[0]));
      const parts = [...m[2].matchAll(/<component\b[^>]*>/g)].map((n) => attributes(n[0]));
      objects.set(`${path}#${info.id}`, { info, path, vertices, triangles, parts });
    }
    const body = xml.match(/<build\b[\s\S]*?<\/build>/);
    if (body && /<item\b/.test(body[0])) build = [...body[0].matchAll(/<item\b[^>]*>/g)].map((n) => ({ path, ...attributes(n[0]) }));
  }
  const groups = [];
  const walk = (key, place, trail) => {
    const object = objects.get(key);
    if (!object) throw new Error(`${file}: object ${key} is missing`);
    const name = `${trail} ${object.info.name || ""}`.trim();
    for (const part of object.parts) walk(`${part["p:path"] || object.path}#${part.objectid}`, chain(matrix(part.transform), place), name);
    const byMaterial = new Map();
    for (const t of object.triangles) {
      const palette = palettes.get(`${object.path}#${t.pid || object.info.pid}`);
      const slot = palette && palette[+(t.p1 ?? object.info.pindex ?? 0)];
      const id = slot ? `${slot.name}|${slot.color}` : "|";
      if (!byMaterial.has(id)) byMaterial.set(id, { name: `${name} ${slot?.name || ""}`.trim(), color: slot?.color, points: [] });
      for (const corner of [t.v1, t.v2, t.v3]) {
        const [x, y, z] = object.vertices[+corner];
        for (let j = 0; j < 3; j += 1) byMaterial.get(id).points.push((x * place[j] + y * place[3 + j] + z * place[6 + j] + place[9 + j]) * unit);
      }
    }
    groups.push(...byMaterial.values());
  };
  for (const item of build) walk(`${item["p:path"] || item.path}#${item.objectid}`, matrix(item.transform), "");
  return groups;
}

const linear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

// The CAD export: plain glTF, one mesh for each named part.
function readGlb(file, notes) {
  const data = readFileSync(file);
  const head = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + head).toString("utf8"));
  const bin = data.subarray(28 + head);
  const known = new Map();
  for (const entry of notes?.stl_by_color || []) for (const part of entry.parts) known.set(part, entry);
  const read = (id) => {
    const a = json.accessors[id];
    const v = json.bufferViews[a.bufferView];
    const [size, get] = { 5126: [4, "readFloatLE"], 5125: [4, "readUInt32LE"], 5123: [2, "readUInt16LE"], 5121: [1, "readUInt8"] }[a.componentType];
    const width = { SCALAR: 1, VEC3: 3 }[a.type];
    const stride = v.byteStride || size * width;
    const list = new Float64Array(a.count * width);
    for (let i = 0; i < a.count; i += 1) for (let j = 0; j < width; j += 1) list[i * width + j] = bin[get]((v.byteOffset || 0) + (a.byteOffset || 0) + i * stride + j * size);
    return list;
  };
  const groups = [];
  const walk = (id, place) => {
    const node = json.nodes[id];
    const own = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(
      new Vector3(...(node.translation || [0, 0, 0])), new Quaternion(...(node.rotation || [0, 0, 0, 1])), new Vector3(...(node.scale || [1, 1, 1])));
    const here = place.clone().multiply(own);
    const spot = new Vector3();
    for (const p of node.mesh === undefined ? [] : json.meshes[node.mesh].primitives) {
      const at = read(p.attributes.POSITION);
      const order = p.indices === undefined ? at.map((_, i) => i).subarray(0, at.length / 3) : read(p.indices);
      const points = new Float64Array(order.length * 3);
      // Kept in the same mm, Z up space as the other readers.
      order.forEach((v, i) => {
        spot.set(at[v * 3], at[v * 3 + 1], at[v * 3 + 2]).applyMatrix4(here).multiplyScalar(1000);
        points.set([spot.x, -spot.z, spot.y], i * 3);
      });
      const entry = known.get(node.name);
      const factor = json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor || [0.25, 0.25, 0.25];
      const hex = factor.slice(0, 3).map((v) => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, "0")).join("");
      groups.push({ name: node.name, kind: entry?.kind || "", color: entry?.color || hex, points });
    }
    for (const child of node.children || []) walk(child, here);
  };
  for (const root of json.scenes[json.scene || 0].nodes) walk(root, new Matrix4());
  return groups;
}

// The shutter cap leans forward with the camera's shoulder, so its axis is read from the faces that look up.
function upward(normals) {
  const sum = [0, 0, 0];
  for (let i = 0; i < normals.length; i += 3) {
    if (normals[i + 1] > 0.6 * Math.hypot(normals[i], normals[i + 1], normals[i + 2])) for (let j = 0; j < 3; j += 1) sum[j] += normals[i + j];
  }
  const l = Math.hypot(...sum);
  return l ? sum.map((v) => +(v / l).toFixed(4)) : [0, 1, 0];
}

function pack(groups, axis) {
  // One mesh for each finish and color, so a camera is a handful of draws.
  const merged = new Map();
  for (const group of groups) {
    const color = (/^#?([0-9a-f]{6})/i.exec(group.color || "") || [null, "8a8a8a"])[1].toLowerCase();
    const finish = group.finish || FINISHES.find(([rule]) => rule.test(`${group.name || "-"} / ${group.kind || ""}`))[1];
    // Glass is sorted back to front and turned metal and lamps have their own middle, so those stay separate.
    const alone = finish === "lens" || finish === "mount" || finish === "spun" || finish === "sensor" || finish === "frosted";
    const key = `${color} ${finish}${alone ? ` ${group.name}` : ""}`;
    group.key = key;
    if (!merged.has(key)) merged.set(key, { color, finish, part: alone ? group.name : "", lists: [], names: [] });
    merged.get(key).lists.push(group.points);
    merged.get(key).names.push(group.name);
  }
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const meshes = [...merged.values()].map(({ color, finish, part, lists, names }) => {
    const count = lists.reduce((sum, list) => sum + list.length, 0);
    const points = new Float64Array(count);
    let at = 0;
    for (const list of lists) {
      for (let i = 0; i < list.length; i += 3) {
        const p = [list[i] / 1000, list[i + 2] / 1000, -list[i + 1] / 1000];
        for (let j = 0; j < 3; j += 1) {
          points[at] = p[j];
          at += 1;
          low[j] = Math.min(low[j], p[j]);
          high[j] = Math.max(high[j], p[j]);
        }
      }
    }
    return { color, finish, part, points, names, ends: lists.map((list) => list.length / 9) };
  });
  const middle = low.map((v, i) => (v + high[i]) / 2);
  const ao = openness(meshes, middle, high.map((v, i) => v - low[i]));
  const scale = Math.max(...low.map((v, i) => high[i] - v)) / 2 || 1;

  const chunks = [];
  let length = 0;
  const json = {
    asset: { version: "2.0", generator: "norman-portfolio gear", extras: {} },
    extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation: middle, scale: [scale, scale, scale] }],
    meshes: [{ primitives: [] }], materials: [], accessors: [], bufferViews: [], buffers: [],
  };
  const put = (array, target, accessor, stride) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target, ...(stride ? { byteStride: stride } : {}) });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor });
    const pad = Buffer.alloc((4 - (bytes.length % 4)) % 4);
    chunks.push(bytes, pad);
    length += bytes.length + pad.length;
    return json.accessors.length - 1;
  };

  let total = 0;
  for (const { color, finish, part, points, names, ends } of meshes) {
    const faces = points.length / 9;
    const normals = new Float64Array(faces * 3);
    const around = new Map();
    const spot = new Array(faces * 3);
    const weight = new Float64Array(faces * 3);
    let owner = 0;
    let end = ends[0];
    for (let f = 0; f < faces; f += 1) {
      while (f >= end) { owner += 1; end += ends[owner]; }
      const p = points.subarray(f * 9, f * 9 + 9);
      const u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]];
      const v = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
      normals[f * 3] = u[1] * v[2] - u[2] * v[1];
      normals[f * 3 + 1] = u[2] * v[0] - u[0] * v[2];
      normals[f * 3 + 2] = u[0] * v[1] - u[1] * v[0];
      for (let c = 0; c < 3; c += 1) {
        // Parts that only touch each other keep a crisp seam.
        const key = `${owner}:${[0, 1, 2].map((j) => Math.round(p[c * 3 + j] * 1e6)).join()}`;
        const [a, b] = [1, 2].map((k) => [0, 1, 2].map((j) => p[((c + k) % 3) * 3 + j] - p[c * 3 + j]));
        const turn = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
        weight[f * 3 + c] = Math.acos(Math.max(-1, Math.min(1, turn)));
        spot[f * 3 + c] = key;
        if (!around.has(key)) around.set(key, []);
        around.get(key).push(f * 3 + c);
      }
    }
    const unit = (f) => Math.hypot(normals[f * 3], normals[f * 3 + 1], normals[f * 3 + 2]) || 1;
    // Triangles that lie flat together count as one surface. Otherwise the way a curve happened to be cut into
    // triangles shows up as sawtooth shading along its edge.
    const parent = Int32Array.from({ length: faces }, (_, f) => f);
    const top = (f) => { while (parent[f] !== f) { parent[f] = parent[parent[f]]; f = parent[f]; } return f; };
    const borders = new Map();
    for (let f = 0; f < faces; f += 1) {
      for (let c = 0; c < 3; c += 1) {
        const [a, b] = [spot[f * 3 + c], spot[f * 3 + ((c + 1) % 3)]];
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const g = borders.get(key);
        if (g === undefined) { borders.set(key, f); continue; }
        const dot = (normals[f * 3] * normals[g * 3] + normals[f * 3 + 1] * normals[g * 3 + 1] + normals[f * 3 + 2] * normals[g * 3 + 2]) / (unit(f) * unit(g));
        if (dot > 0.99995) parent[top(f)] = top(g);
      }
    }
    const spread = new Float64Array(faces);
    for (let f = 0; f < faces; f += 1) spread[top(f)] += unit(f);
    const fine = names.map((name, i) => (RIBBED.test(name) && !["mount", "spun", "polished", "grip", "leather", "label", "lens", "sensor"].includes(finish) ? grooves(points.subarray((ends.slice(0, i).reduce((a, b) => a + b, 0)) * 9, ends.slice(0, i + 1).reduce((a, b) => a + b, 0) * 9)) : null));
    const seen = new Map();
    const shades = new Map();
    const positions = [];
    const directions = [];
    const index = [];
    for (let f = 0; f < faces; f += 1) {
      const size = unit(f);
      const corners = [];
      const look = fine[parseInt(spot[f * 3], 10)];
      // A big face beside a rib must not smear the dark at its corner, so its own middle sets the floor.
      const least = look ? look(...[0, 1, 2].map((j) => (points[f * 9 + j] + points[f * 9 + 3 + j] + points[f * 9 + 6 + j]) / 3), [0, 1, 2].map((j) => normals[f * 3 + j] / size)) : 0;
      for (let c = 0; c < 3; c += 1) {
        const n = [0, 0, 0];
        // Average only the faces that meet softly here, so edges stay crisp and barrels stay round.
        for (const near of around.get(spot[f * 3 + c])) {
          const g = (near - (near % 3)) / 3;
          const dot = (normals[f * 3] * normals[g * 3] + normals[f * 3 + 1] * normals[g * 3 + 1] + normals[f * 3 + 2] * normals[g * 3 + 2]) / (size * unit(g));
          if (g === f || dot > CREASE) for (let j = 0; j < 3; j += 1) n[j] += (normals[g * 3 + j] / unit(g)) * spread[top(g)] * weight[near];
        }
        const l = Math.hypot(...n) || 1;
        const q = [0, 1, 2].map((j) => Math.round(((points[f * 9 + c * 3 + j] - middle[j]) / scale) * 32767));
        const d = n.map((value) => Math.round((value / l) * 1023) * 32);
        const place = `${q},${d}`;
        if (look && !shades.has(place)) shades.set(place, look(points[f * 9 + c * 3], points[f * 9 + c * 3 + 1], points[f * 9 + c * 3 + 2], n.map((v) => v / l)));
        const shade = look ? Math.round(Math.max(shades.get(place), least) * 40) * 816 : 32640;
        const key = `${place},${shade}`;
        if (!seen.has(key)) {
          seen.set(key, positions.length / 4);
          positions.push(...q, shade);
          directions.push(...d, 0);
        }
        corners.push(seen.get(key));
      }
      if (corners[0] !== corners[1] && corners[1] !== corners[2] && corners[0] !== corners[2]) index.push(...corners);
    }
    if (!index.length) continue;
    total += index.length / 3;
    const count = positions.length / 4;
    const min = [32767, 32767, 32767];
    const max = [-32767, -32767, -32767];
    for (let i = 0; i < positions.length; i += 4) {
      for (let j = 0; j < 3; j += 1) {
        min[j] = Math.min(min[j], positions[i + j]);
        max[j] = Math.max(max[j], positions[i + j]);
      }
    }
    const rgb = [0, 2, 4].map((i) => linear(parseInt(color.slice(i, i + 2), 16) / 255));
    const centre = [0, 1, 2].map((j) => +(((min[j] + max[j]) / 2 / 32767) * scale * 1000).toFixed(3));
    const material = { name: finish, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1] }, ...(part ? { extras: { part, centre, across: +(((max[0] - min[0]) / 32767) * scale * 1000).toFixed(2), axis: finish !== "spun" ? axis : part === "wheel_button" ? [0, 0, -1] : upward(normals) } } : {}) };
    json.materials.push(material);
    const POSITION = put(Int16Array.from(positions), 34962, { componentType: 5122, normalized: true, count, type: "VEC3", min, max }, 8);
    // The spare number beside each position carries the groove shading.
    json.accessors.push({ ...json.accessors[POSITION], byteOffset: 6, type: "SCALAR", min: undefined, max: undefined });
    const _OPEN = json.accessors.length - 1;
    const NORMAL = put(Int16Array.from(directions), 34962, { componentType: 5122, normalized: true, count, type: "VEC3" }, 8);
    const small = count < 65535;
    const indices = put(small ? Uint16Array.from(index) : Uint32Array.from(index), 34963, { componentType: small ? 5123 : 5125, count: index.length, type: "SCALAR" });
    json.meshes[0].primitives.push({ attributes: { POSITION, NORMAL, _OPEN }, indices, material: json.materials.length - 1 });
  }
  const every = new Float64Array(meshes.reduce((sum, mesh) => sum + mesh.points.length, 0));
  meshes.reduce((at, mesh) => { every.set(mesh.points, at); return at + mesh.points.length; }, 0);
  json.asset.extras.shape = shape(every, middle);
  if (ao) {
    const pad = Buffer.alloc((4 - (ao.data.length % 4)) % 4);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: ao.data.length });
    json.asset.extras.ao = { view: json.bufferViews.length - 1, cells: ao.cells, cell: ao.cell };
    chunks.push(Buffer.from(ao.data.buffer), pad);
    length += ao.data.length + pad.length;
  }
  json.buffers.push({ byteLength: length });
  let head = Buffer.from(JSON.stringify(json));
  head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
  const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  const body = Buffer.concat([chunk(0x4e4f534a, head), chunk(0x004e4942, Buffer.concat(chunks))]);
  const start = Buffer.alloc(12);
  start.writeUInt32LE(0x46546c67, 0);
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(12 + body.length, 8);
  return { file: Buffer.concat([start, body]), triangles: total, size: high.map((v, i) => +((v - low[i]) * 1000).toFixed(1)), materials: json.materials.length };
}

function save(item, groups) {
  const result = pack(groups, [0, 0, 1]);
  const file = gzipSync(arrange(result.file), { level: 9 });
  writeFileSync(join(out, `${item}.glb.gz`), file);
  const [x, y, z] = result.size;
  console.log(`${item}: ${x} wide x ${y} tall x ${z} deep mm, ${result.triangles} triangles, ${result.materials} draws, ${(file.length / 1024).toFixed(0)} KB (${(result.file.length / 1024).toFixed(0)} KB unpacked)`);
  const used = new Map();
  groups.forEach((group) => used.set(group.key, [...(used.get(group.key) || []), group.name]));
  if (process.argv.includes("--parts")) used.forEach((names, key) => console.log(`  ${key.padEnd(24)} ${names.join(", ")}`));
  if (file.length > 1.5e6) console.log(`  Over 1.5 MB. Export ${item} with a coarser mesh.`);
}

function readItem(folder, item) {
  const at = (...names) => names.map((name) => join(folder, name)).find((file) => existsSync(file));
  const glb = at(`${item}/${item}.glb`, `${item}.glb`);
  const notes = at(`${item}/colors.json`);
  if (glb) return readGlb(glb, notes && JSON.parse(readFileSync(notes, "utf8")));
  const whole = at(`${item}/${item}.3mf`, `${item}.3mf`);
  if (whole) return read3mf(whole);
  const plain = at(`${item}.stl`);
  return plain ? [{ name: item, points: readStl(plain) }] : [];
}

const target = process.argv[2];
if (target && existsSync(target)) {
  mkdirSync(out, { recursive: true });
  const asked = process.argv.slice(3).filter((word) => ITEMS.includes(word));
  const finishes = existsSync(join(target, "finishes.json")) ? JSON.parse(readFileSync(join(target, "finishes.json"), "utf8")) : {};
  const missing = [];
  for (const item of asked.length ? asked : ITEMS) {
    const groups = repair(item, readItem(target, item));
    groups.forEach((group) => { group.finish = finishes[item]?.[group.name] || group.finish; });
    if (groups.length) save(item, groups);
    else missing.push(item);
  }
  if (missing.length) {
    console.log(`Not found in ${target}: ${missing.join(", ")}`);
    process.exitCode = 1;
  }
} else {
  console.log("Usage: node tools/gear-models.mjs <export folder> [item ...] [--parts]");
  process.exitCode = 1;
}
