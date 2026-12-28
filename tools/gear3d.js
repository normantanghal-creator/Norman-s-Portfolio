// The 3D half of the Gear page. `npm run gear:build` bundles this into gear/gear3d.js.
import {
  AdditiveBlending, BackSide, BoxGeometry, Color, DirectionalLight, DoubleSide, Group, Mesh, MeshBasicMaterial,
  NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShaderMaterial,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { floor } from "./gear-floor.js";
import { dress, occlusion, useGrain } from "./gear-looks.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const FOV = 13;
const MAX_ZOOM = 6;
const turn = (axis, degrees) => new Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180);

// Cameras face the viewer. Lenses are modeled standing on their mount, so they are laid down first.
const POSES = {
  camera: turn(RIGHT, 14).multiply(turn(UP, -28)),
  lens: turn(RIGHT, 16).multiply(turn(UP, -48)),
};

// A photo studio: a dark room with softboxes that fade toward their edges, so black bodies get clean
// bright edges and curved barrels get long soft streaks.
function studio() {
  const scene = new Scene();
  const room = new Mesh(new BoxGeometry(14, 10, 14), new MeshBasicMaterial({ color: new Color(0.13, 0.13, 0.13), side: BackSide }));
  scene.add(room);
  const panel = new PlaneGeometry(1, 1);
  const add = (color, power, position, width, height) => {
    const mesh = new Mesh(panel, new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: { uColor: { value: new Color(color).multiplyScalar(power) } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 uColor; varying vec2 vUv;
        void main() {
          vec2 e = smoothstep(0.0, 0.16, vUv) * smoothstep(0.0, 0.16, 1.0 - vUv);
          float glow = e.x * e.y * (0.72 + 0.28 * (1.0 - 2.0 * distance(vUv, vec2(0.5))));
          gl_FragColor = vec4(uColor * glow, 1.0);
        }`,
    }));
    mesh.position.set(...position);
    mesh.scale.set(width, height, 1);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  add("#ffffff", 7.5, [0, 4.6, 1.2], 6.5, 3.6);
  add("#fffaf4", 6, [-5.6, 1.4, 3], 2.6, 5.5);
  add("#f8faff", 4, [5.8, 0.8, 1.6], 1.8, 6);
  // A broad, dim sheet behind the camera gives flat metal and glass something to mirror head-on.
  add("#ffffff", 1.5, [-1.6, 2.2, 6.2], 5, 3);
  add("#ffffff", 9, [-4.2, 2, -5], 1.1, 6);
  add("#ffffff", 9, [4.2, 2, -5], 1.1, 6);
  add("#ffffff", 1.5, [1.2, -4.4, 2.4], 5.5, 3);
  return scene;
}

// 2 is full quality. 1 has a coarser shadow and draws fewer pixels, for weak phones.
function firstTier() {
  const forced = window.gearTier;
  if (forced) return forced;
  return (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency || 8) <= 4 ? 1 : 2;
}

function supported() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: false }));
  } catch {
    return false;
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Hands heavy sums to gear-work.js and answers with a promise.
const BESIDE = new URL("gear-work.js", document.currentScript ? document.currentScript.src : location.href).href;
let worker = null;
let jobs = 0;
const waiting = new Map();
function away(job, input) {
  if (!worker) {
    worker = new Worker(BESIDE);
    worker.onmessage = ({ data }) => {
      const { resolve, reject } = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = () => {
      waiting.forEach(({ reject }) => reject(new Error("The worker did not start")));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    jobs += 1;
    waiting.set(jobs, { resolve, reject });
    worker.postMessage({ id: jobs, job, input }, input ? [input.buffer] : []);
  });
}

let grain = null;
function grained() {
  if (!grain) grain = away("grain").then(useGrain).catch((error) => { grain = null; throw error; });
  return grain;
}

async function unpack(bytes) {
  // Some hosts unpack .gz files on the way, so look at the bytes instead of trusting the name.
  let file = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (!window.DecompressionStream) return (await away("unzip", bytes)).buffer;
    file = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }
  return (await away("restore", file)).buffer;
}

function create(canvas, options) {
  const { onLost, still } = options;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: Boolean(still) });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const view = new PerspectiveCamera(FOV, 1, 2, 40);
  const holder = new Group();
  scene.add(holder);
  const key = new DirectionalLight(0xffffff, 2.6);
  key.position.set(-1.7, 3.2, 2.6);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -1.15, right: 1.15, top: 1.15, bottom: -1.15, near: 1, far: 8 });
  key.shadow.normalBias = 0.012;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 3.5;
  scene.add(key);
  let tier = firstTier();
  key.shadow.mapSize.setScalar(tier === 2 ? 2048 : 1024);
  const ground = floor(scene);

  const maker = new PMREMGenerator(renderer);
  scene.environment = maker.fromScene(studio(), 0.012, 0.1, 30).texture;
  scene.environmentIntensity = 1.75;
  maker.dispose();

  const loader = new GLTFLoader();
  const still3d = window.matchMedia("(prefers-reduced-motion: reduce)");
  const spin = { x: 0, y: 0 };
  const home = new Quaternion();
  const step = new Quaternion();
  const step3 = new Vector3();
  let zoom = 1;
  let zoomGoal = 1;
  // How far the picture is pushed off the middle while zoomed in, in half stage widths and heights.
  const pan = { x: 0, y: 0 };
  const panGoal = { x: 0, y: 0 };
  // The share of the stage's height that the buttons cover along the bottom. The piece stands above it.
  let covered = 0;
  // The outline of the piece at normal size, in the same units.
  const reachOf = { left: -1, right: 1, low: -1, high: 1 };
  let homing = false;
  let held = false;
  let restAt = 0;
  let running = false;
  let awake = true;
  let lost = false;
  let raf = 0;
  let last = 0;
  let dirty = true;
  let request = 0;
  let feet = [];
  // Every piece that is ready or on its way, by address. A ready one goes on stage at once.
  const pieces = new Map();
  let onStage = null;
  let wanted = null;
  let ahead = [];
  let working = false;
  // A piece takes about 4 MB, so even a phone can hold them all. Weak devices keep three.
  const most = () => (tier === 2 ? 8 : 3);
  let slow = 0;
  let timed = 0;
  let quietAt = 0;

  function drop(url) {
    const piece = pieces.get(url);
    pieces.delete(url);
    if (!piece) return;
    piece.gone = true;
    if (piece.shade) piece.shade.texture.dispose();
    piece.meshes.forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
  }

  // Nothing is prepared in the background while a finger is down, the piece is moving, or another one is awaited.
  const calm = () => awake && !held && !homing && !wanted && Math.abs(spin.x) + Math.abs(spin.y) < 0.02 && !moving() && performance.now() > quietAt;

  // Between two short steps of work. The piece someone is waiting for only lets the page breathe.
  async function breathe(piece) {
    await pause(piece === wanted ? 0 : 24);
    while (piece !== wanted && !calm() && !lost && !piece.gone) await pause(50);
    if (lost || piece.gone) throw new Error("No longer needed");
  }

  async function make(piece) {
    const grainy = grained();
    grainy.catch(() => {});
    const reply = await fetch(piece.url);
    if (!reply.ok) throw new Error(`${piece.url} answered ${reply.status}`);
    const file = await unpack(new Uint8Array(await reply.arrayBuffer()));
    await breathe(piece);
    const model = await loader.parseAsync(file, "");
    const root = model.scene;
    const { ao, shape } = model.asset.extras;
    if (ao) piece.shade = occlusion(await model.parser.getDependency("bufferView", ao.view), ao);
    await breathe(piece);
    root.updateMatrixWorld(true);
    root.traverse((node) => { if (node.isMesh) piece.meshes.push(node); });
    piece.meshes.forEach((node) => {
      const source = node.material;
      if (source.name === "enamel") piece.pale = true;
      node.material = dress(source, node.matrixWorld.getMaxScaleOnAxis(), piece.shade);
      node.castShadow = source.name !== "lens" && source.name !== "glass";
      node.receiveShadow = true;
      // Once the graphics chip has its copy, this one can go.
      const { index, attributes } = node.geometry;
      [index, ...Object.values(attributes).map((attribute) => attribute.data || attribute)].forEach((part) => {
        part.onUploadCallback = function release() { this.array = null; };
      });
    });
    // Every item gets about the same share of the stage in its first view, whatever its shape, and still
    // fits from any other side.
    const point = new Vector3();
    let wide = 0;
    let tall = 0;
    for (let i = 0; i < shape.feet.length; i += 3) {
      const spot = new Vector3().fromArray(shape.feet, i);
      piece.feet.push(spot);
      point.copy(spot).applyQuaternion(piece.pose);
      wide = Math.max(wide, Math.abs(point.x) / shape.radius);
      tall = Math.max(tall, Math.abs(point.y) / shape.radius);
    }
    const fit = Math.min(0.96, 0.8 / wide, 0.62 / tall) / shape.radius;
    piece.feet.forEach((spot) => spot.multiplyScalar(fit));
    piece.inner.scale.setScalar(fit);
    root.position.sub(point.fromArray(shape.centre));
    piece.inner.add(root);
    // Shaders are built by the browser in the background, a few at a time.
    const built = [];
    for (let i = 0; i < piece.meshes.length; i += 6) {
      await breathe(piece);
      piece.meshes.slice(i, i + 6).forEach((mesh) => built.push(renderer.compileAsync(mesh, view, scene)));
    }
    await Promise.all([grainy, ...built]);
    for (let i = 0; i < piece.meshes.length; i += 8) {
      await breathe(piece);
      send(piece, piece.meshes.slice(i, i + 8));
    }
    piece.ready = true;
  }

  // Draws a few parts into one pixel, which sends them to the graphics chip, and puts the picture right again
  // before anyone can see it.
  function send(piece, meshes) {
    const before = holder.children.slice();
    before.forEach((child) => { child.visible = false; });
    piece.meshes.forEach((mesh) => { mesh.visible = meshes.includes(mesh); });
    holder.add(piece.inner);
    view.updateProjectionMatrix();
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.render(scene, view);
    renderer.setScissorTest(false);
    holder.remove(piece.inner);
    piece.meshes.forEach((mesh) => { mesh.visible = true; });
    before.forEach((child) => { child.visible = true; });
    slow = timed = 0;
    if (onStage) draw();
  }

  function piece(url, kind) {
    let found = pieces.get(url);
    if (!found) {
      found = { url, pose: POSES[kind] || POSES.camera, inner: new Group(), meshes: [], feet: [], shade: null, pale: false, ready: false, gone: false, used: 0 };
      pieces.set(url, found);
      found.done = make(found).catch((error) => {
        if (pieces.get(url) === found) drop(url);
        throw error;
      });
      found.done.catch(() => {});
    }
    return found;
  }

  async function workAhead() {
    if (working) return;
    working = true;
    while (ahead.length && !lost) {
      const { url, kind } = ahead[0];
      if (calm()) {
        await piece(url, kind).done.catch(() => {});
        ahead = ahead.filter((next) => next.url !== url);
      } else await pause(100);
    }
    working = false;
  }

  function size() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, tier === 2 ? 2 : 1.35);
    // Very large screens stay under about four million pixels (two on weak devices) so weak graphics chips keep up.
    const cap = Math.min(1, Math.sqrt((tier === 2 ? 4e6 : 2.2e6) / (box.width * box.height * ratio * ratio)));
    const width = Math.max(1, Math.round(box.width * ratio * cap));
    const height = Math.max(1, Math.round(box.height * ratio * cap));
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    view.aspect = width / height;
    covered = Math.min(0.4, (parseFloat(getComputedStyle(canvas).getPropertyValue("--foot")) || 0) / box.height);
    dirty = true;
    wake();
  }

  function draw() {
    // The model sits inside a ball of radius 1, so no angle is ever cut off at normal size.
    const half = Math.tan((FOV * Math.PI) / 360);
    const reach = 1.03 / Math.sin(Math.atan(half * Math.min(1, view.aspect / (1 - covered))));
    view.position.set(0, reach * 0.09, reach);
    view.lookAt(0, 0, 0);
    view.zoom = zoom * (1 - covered);
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    let low = 0;
    Object.assign(reachOf, { left: 0, right: 0, low: 0, high: 0 });
    feet.forEach((foot) => {
      low = Math.min(low, step3.copy(foot).applyQuaternion(holder.quaternion).y);
      step3.project(view).divideScalar(zoom);
      reachOf.left = Math.min(reachOf.left, step3.x);
      reachOf.right = Math.max(reachOf.right, step3.x);
      reachOf.low = Math.min(reachOf.low, step3.y);
      reachOf.high = Math.max(reachOf.high, step3.y);
    });
    view.projectionMatrix.elements[8] = -pan.x;
    view.projectionMatrix.elements[9] = -pan.y - covered;
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    ground.update(renderer, low - 0.012);
    renderer.render(scene, view);
    dirty = false;
  }

  // The middle of the stage always stays on the piece, and at normal size the piece is centered again.
  function keepOn() {
    const room = zoomGoal - 1;
    const inside = (value, least, most) => Math.max(-room, Math.min(room, Math.max(-most * 0.85 * zoomGoal, Math.min(-least * 0.85 * zoomGoal, value))));
    panGoal.x = inside(panGoal.x, reachOf.left, reachOf.right);
    panGoal.y = inside(panGoal.y, reachOf.low, reachOf.high);
  }

  const moving = () => Math.abs(zoomGoal - zoom) > 0.001 || Math.abs(panGoal.x - pan.x) + Math.abs(panGoal.y - pan.y) > 0.001;

  function rotate(x, y) {
    holder.quaternion.premultiply(step.setFromAxisAngle(UP, x)).premultiply(step.setFromAxisAngle(RIGHT, y)).normalize();
    dirty = true;
  }

  function frame(now) {
    raf = 0;
    if (!running || !awake || lost) return;
    const gap = now - last;
    const seconds = Math.min(0.05, gap / 1000 || 0.016);
    last = now;
    if (tier === 2 && !still && !window.gearTier && gap < 400) {
      slow += gap;
      timed += 1;
      if (timed === 50) {
        if (slow / timed > 34) lighter();
        slow = timed = 0;
      }
    }
    if (homing) {
      holder.quaternion.slerp(home, still3d.matches ? 1 : 1 - Math.exp(-9 * seconds));
      dirty = true;
      if (holder.quaternion.angleTo(home) < 0.002) homing = false;
    } else if (!held) {
      if (Math.abs(spin.x) + Math.abs(spin.y) > 0.02) {
        rotate(spin.x * seconds, spin.y * seconds);
        const drag = Math.exp(-3.6 * seconds);
        spin.x *= drag;
        spin.y *= drag;
        restAt = now + 2500;
      } else if (!still3d.matches && now > restAt && zoomGoal === 1) {
        rotate(Math.min(1, (now - restAt) / 1200) * 0.28 * seconds, 0);
      }
    }
    if (dirty) keepOn();
    if (moving()) {
      // Both move by the same share, so the spot under the pointer stays under it.
      const share = still3d.matches ? 1 : 1 - Math.exp(-12 * seconds);
      zoom += (zoomGoal - zoom) * share;
      pan.x += (panGoal.x - pan.x) * share;
      pan.y += (panGoal.y - pan.y) * share;
      if (!moving()) {
        zoom = zoomGoal;
        Object.assign(pan, panGoal);
      }
      dirty = true;
    }
    if (dirty) draw();
    // With reduced motion there is no idle turn, so the loop sleeps until something is touched.
    const busy = homing || held || Math.abs(spin.x) + Math.abs(spin.y) > 0.02 || moving();
    if (busy || (!still3d.matches && zoomGoal === 1)) wake();
  }

  // Called when a device keeps missing frames. The model stays in 3D, just cheaper to draw.
  function lighter() {
    tier = 1;
    key.shadow.mapSize.setScalar(1024);
    if (key.shadow.map) key.shadow.map.dispose();
    key.shadow.map = null;
    size();
  }

  function wake() {
    if (!raf && running && awake && !lost) raf = requestAnimationFrame(frame);
  }

  function touched() {
    quietAt = performance.now() + 500;
    homing = false;
    restAt = performance.now() + 4000;
    wake();
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    // The page swaps in a fresh canvas and starts over, which is steadier than reviving this one.
    lost = true;
    request += 1;
    ahead = [];
    [...pieces.keys()].forEach(drop);
    still3d.removeEventListener("change", wake);
    cancelAnimationFrame(raf);
    raf = 0;
    onLost();
  });
  still3d.addEventListener("change", wake);

  return {
    async load(url, kind) {
      const ticket = ++request;
      const next = piece(url, kind);
      wanted = null;
      if (!next.ready) {
        running = false;
        wanted = next;
        try {
          await next.done;
        } finally {
          if (wanted === next) wanted = null;
        }
        if (ticket !== request) return null;
      }
      if (lost) throw new Error("The graphics context is gone");
      if (onStage) holder.remove(onStage.inner);
      onStage = next;
      next.used = performance.now();
      holder.add(next.inner);
      feet = next.feet;
      // A photographer closes down for a white lens. Black gear needs all the light.
      renderer.toneMappingExposure = next.pale ? 0.52 : 1.08;
      home.copy(next.pose);
      holder.quaternion.copy(home);
      spin.x = 0;
      spin.y = 0;
      zoom = 1;
      zoomGoal = 1;
      pan.x = pan.y = panGoal.x = panGoal.y = 0;
      homing = false;
      restAt = performance.now() + 1200;
      size();
      draw();
      running = true;
      last = performance.now();
      slow = timed = 0;
      wake();
      const spare = [...pieces.values()].filter((other) => other !== next && other.ready).sort((a, b) => a.used - b.used);
      while (pieces.size > most() && spare.length) drop(spare.shift().url);
      return true;
    },
    // Gets these pieces ready while nothing else is going on, first come first.
    prepare(list) {
      ahead = list.slice(0, most() - 1).filter(({ url }) => !(pieces.get(url) && pieces.get(url).ready));
      quietAt = performance.now() + 400;
      workAhead();
    },
    cancel() {
      request += 1;
    },
    size,
    hold(on) {
      held = on;
      if (on) spin.x = spin.y = 0;
      touched();
    },
    drag(x, y) {
      // Zoomed in, the same drag turns the piece less, so what is under the finger keeps pace with it.
      rotate(x / zoom, y / zoom);
      touched();
    },
    fling(x, y) {
      if (still3d.matches) return;
      const limit = (value) => Math.max(-2.4, Math.min(2.4, value * 0.5)) / zoom;
      spin.x = limit(x);
      spin.y = limit(y);
      wake();
    },
    // `at` is the spot to zoom toward: -1 to 1 across the stage and up it. A pinch also says where that spot
    // came `from`, so two fingers can move the picture.
    zoomBy(factor, at = { x: 0, y: 0 }, from = at) {
      const before = zoomGoal;
      zoomGoal = Math.max(1, Math.min(MAX_ZOOM, zoomGoal * factor));
      if (zoomGoal < 1.01) zoomGoal = 1;
      panGoal.x = at.x - ((from.x - panGoal.x) * zoomGoal) / before;
      panGoal.y = at.y - ((from.y - panGoal.y) * zoomGoal) / before;
      keepOn();
      touched();
      return { least: zoomGoal === 1, most: zoomGoal === MAX_ZOOM };
    },
    reset() {
      spin.x = spin.y = 0;
      zoomGoal = 1;
      panGoal.x = panGoal.y = 0;
      touched();
      homing = true;
    },
    // Shows one exact side, in degrees. Used for the stills and for checking the models.
    face(across, up) {
      holder.quaternion.copy(turn(RIGHT, up)).multiply(turn(UP, across));
      draw();
    },
    awake(on) {
      awake = on;
      last = performance.now();
      wake();
    },
    state: () => ({ rotation: holder.quaternion.toArray(), zoom, pan: [pan.x, pan.y], drawing: Boolean(raf), lost, tier, kept: [...pieces.values()].filter((one) => one.ready).length, calls: renderer.info.render.calls }),
  };
}

// The grain takes the longest, so it starts before the rest of the page is even there.
if (window.WebGL2RenderingContext && window.Worker) grained().catch(() => {});

window.Gear3D = { create, supported };
