// Photographs each model for the thumbnails and for browsers without 3D. Run it after the models change.
//   node tools/gear-stills.mjs [item ...]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ITEMS } from "./gear-items.mjs";

const out = join(dirname(dirname(fileURLToPath(import.meta.url))), "gear");
const asked = ITEMS.filter((item) => process.argv.includes(item.id));
// A tiny private server with just the viewer and the models.
const server = createServer((request, response) => {
  const name = basename(new URL(request.url, "http://x").pathname);
  const file = join(out, name);
  if (!name) response.setHeader("content-type", "text/html").end('<!doctype html><script src="/gear3d.js"></script>');
  else if (existsSync(file)) response.setHeader("content-type", name.endsWith(".js") ? "text/javascript" : "application/octet-stream").end(readFileSync(file));
  else response.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const site = `http://127.0.0.1:${server.address().port}`;
const program = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => path && existsSync(path));
if (!program) throw new Error("Set CHROME to the path of Chrome or Edge.");

const profile = mkdtempSync(join(tmpdir(), "gear-stills-"));
const browser = spawn(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--enable-unsafe-swiftshader", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
try {
  const address = await new Promise((resolve, reject) => {
    let text = "";
    browser.stderr.on("data", (data) => {
      text += data;
      const found = /ws:\/\/\S+/.exec(text);
      if (found) resolve(found[0]);
    });
    browser.on("exit", () => reject(new Error("The browser did not start.")));
  });
  const socket = new WebSocket(address);
  await new Promise((resolve) => socket.addEventListener("open", resolve));
  const waiting = new Map();
  let id = 0;
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(event.data);
    if (!waiting.has(reply.id)) return;
    const { resolve, reject } = waiting.get(reply.id);
    if (reply.error) reject(new Error(reply.error.message));
    else resolve(reply.result);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await send("Target.createTarget", { url: site });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
  const run = async (expression) => {
    const reply = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
    return reply.result.value;
  };
  // Asked again and again from out here, because the page may still be navigating.
  let ready = false;
  for (let i = 0; i < 150 && !ready; i += 1) {
    ready = await run("document.readyState === 'complete' && Boolean(window.Gear3D)").catch(() => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error(`The 3D viewer did not load in gear/gear3d.js`);
  for (const item of asked.length ? asked : ITEMS) {
    const url = await run(`(async () => {
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;top:0;left:0;width:900px;height:900px";
      document.body.append(canvas);
      const viewer = Gear3D.create(canvas, { still: true, onLost() {} });
      await viewer.load("/${item.id}.glb.gz", "${item.kind}");
      const picture = canvas.toDataURL("image/png");
      viewer.cancel();
      canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
      canvas.remove();
      return picture;
    })()`);
    const image = sharp(Buffer.from(url.split(",")[1], "base64")).resize(900, 900);
    const png = await image.clone().png({ palette: true, quality: 90, effort: 9 }).toFile(join(out, `${item.id}.png`));
    const webp = await image.clone().webp({ quality: 84, alphaQuality: 90 }).toFile(join(out, `${item.id}.webp`));
    console.log(`${item.id}: png ${(png.size / 1024).toFixed(0)} KB, webp ${(webp.size / 1024).toFixed(0)} KB`);
  }
  socket.close();
} finally {
  const gone = new Promise((resolve) => browser.once("exit", resolve));
  server.close();
  browser.kill();
  await gone;
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
