// The heavy sums of the Gear page, done in a worker so the page never freezes. Becomes gear/gear-work.js.
import { gunzipSync } from "three/addons/libs/fflate.module.js";
import { patterns } from "./gear-grain.js";
import { restore } from "./gear-pack.js";

const JOBS = { unzip: (file) => restore(gunzipSync(file)), restore, grain: () => patterns() };

self.onmessage = ({ data: { id, job, input } }) => {
  try {
    const result = JOBS[job](input);
    const parts = result.buffer ? [result.buffer] : Object.keys(result).map((name) => result[name].data.buffer);
    self.postMessage({ id, result }, parts);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
