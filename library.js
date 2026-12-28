const LIBRARY_KEY = "norman-library";

const seedLibrary = {
  categories: ["Coast", "Rooms", "Street", "Night"],
  photos: [
    { id: "north-shore", title: "North Shore", caption: "A demo sentence about pale water.", category: "Coast", date: "2024-06-12", image: "" },
    { id: "high-road", title: "High Road", caption: "A demo sentence about a long empty road.", category: "Coast", date: "2024-08-03", image: "" },
    { id: "hotel-rooms", title: "Hotel Rooms", caption: "A demo sentence about the hour before checkout.", category: "Rooms", date: "2023-11-19", image: "" },
    { id: "green-room", title: "Green Room", caption: "A demo sentence about trees holding the afternoon.", category: "Rooms", date: "2025-01-22", image: "" },
    { id: "sunday-market", title: "Sunday Market", caption: "A demo sentence about fruit and early hands.", category: "Street", date: "2024-02-04", image: "" },
    { id: "after-dark", title: "After Dark", caption: "A demo sentence about lamps and wet pavement.", category: "Night", date: "2023-09-30", image: "" },
  ],
  heroTitle: "Norman photographs weather, rooms, and quiet streets",
  heroText:
    "Demo sentences about light, coastlines, and the hour before a room is packed up. Swap this for the real introduction when you have it.",
  heroImage: "",
  heroStyle: "overlay",
  about:
    "Norman photographs weather, rooms, and the quiet stretch after the shops close. These are demo sentences about light, waiting, and people who stay still for a moment. Swap this block for the real introduction when it is ready. The note to keep is simple: leave the pictures honest, and leave room for the person in front of the lens.",
  services: [
    { title: "Demo", text: "A demo sentence about a service. Swap this when the real list is ready." },
    { title: "Demo", text: "A demo sentence about a service. Swap this when the real list is ready." },
    { title: "Demo", text: "A demo sentence about a service. Swap this when the real list is ready." },
  ],
  gear: {},
};

const GEAR_NOTE_MAX = 1000;

// Why Norman chose each piece on the Gear page, by the piece's id.
function cleanGear(notes) {
  const clean = {};
  if (!notes || typeof notes !== "object") return clean;
  Object.keys(notes).slice(0, 60).forEach((id) => {
    const note = safeText(String(notes[id] || "").replace(/\s+/g, " "), GEAR_NOTE_MAX);
    if (/^[a-z0-9]{1,40}$/.test(id) && note) clean[id] = note;
  });
  return clean;
}

const SERVICES_MIN = 0;
const SERVICES_MAX = 6;

function cleanServices(list) {
  if (!Array.isArray(list)) return structuredClone(seedLibrary.services);
  return list
    .slice(0, SERVICES_MAX)
    .map((item) => ({ title: safeText(item && item.title, 60), text: safeText(item && item.text, 280) }))
    .filter((item) => item.title);
}

function safeText(value, max) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function safeImage(value) {
  const image = String(value || "");
  if (!image || image.length > 7500000) return "";
  if (/^https:\/\/[^\s"'<>\\]+$/i.test(image)) return image.length <= 2048 ? image : "";
  if (!/^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(image)) return "";
  return image;
}

// 1080 covers the full width of a 3x phone screen.
const gridWidth = window.matchMedia("(max-width: 640px)").matches ? 1080 : 1400;

function gridImage(value, width = gridWidth) {
  const image = safeImage(value);
  if (!image || image.startsWith("data:")) return image;
  const size = width >= 2000 ? 2200 : width === 1080 || width === 480 ? width : 1400;
  return `/api/preview?src=${encodeURIComponent(image)}&w=${size}`;
}

function cleanPhoto(photo, index) {
  if (!photo || typeof photo !== "object") return null;
  const seeded = seedLibrary.photos.find((item) => item.id === photo.id);
  const date = String(photo.date || (seeded ? seeded.date : ""));
  return {
    id: safeText(photo.id, 80).replace(/[^a-zA-Z0-9_-]/g, "") || `photo-${index}`,
    title: safeText(photo.title, 140),
    caption: safeText(photo.caption, 600),
    category: safeText(photo.category, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    image: safeImage(photo.image),
    later: photo.later === true,
    starred: photo.starred === true,
    starredAt: photo.starred === true && Number.isFinite(Number(photo.starredAt)) ? Number(photo.starredAt) : 0,
    scroll: photo.scroll === true,
    scrollAt: photo.scroll === true && Number.isFinite(Number(photo.scrollAt)) ? Number(photo.scrollAt) : 0,
    about: photo.about === true,
    aboutAt: photo.about === true && Number.isFinite(Number(photo.aboutAt)) ? Number(photo.aboutAt) : 0,
    hidden: photo.hidden === true,
  };
}

const warmedPhotos = [];

function homePhotoSources(library) {
  if (!library || !Array.isArray(library.photos)) return [];
  const sources = [];
  const add = (src) => {
    const clean = String(src || "").startsWith("/api/preview?") ? String(src) : safeImage(src);
    if (clean && !sources.includes(clean)) sources.push(clean);
  };
  add(gridImage(library.heroImage, 1400));
  library.photos
    .filter((photo) => photo.starred)
    .sort((a, b) => (a.starredAt || 0) - (b.starredAt || 0))
    .slice(0, 4)
    .forEach((photo) => add(gridImage(photo.image)));
  library.photos
    .filter((photo) => photo.scroll)
    .sort((a, b) => (a.scrollAt || 0) - (b.scrollAt || 0))
    .slice(0, 6)
    .forEach((photo) => add(gridImage(photo.image)));
  return sources;
}

function warmPhotos(list) {
  const sources = [];
  (Array.isArray(list) ? list : []).forEach((item) => {
    const raw = typeof item === "string" ? item : item && item.image;
    const src = String(raw || "").startsWith("/api/preview?") ? String(raw) : safeImage(raw);
    if (src && !sources.includes(src)) sources.push(src);
  });
  return Promise.all(sources.map((src) => {
    let img = warmedPhotos.find((item) => item.dataset.warm === src);
    if (!img) {
      img = new Image();
      img.dataset.warm = src;
      img.decoding = "async";
      img.src = src;
      warmedPhotos.push(img);
    }
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      img.addEventListener("load", () => resolve(), { once: true });
      img.addEventListener("error", () => resolve(), { once: true });
    });
  }));
}

function loadLibrary() {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (!raw) return structuredClone(seedLibrary);
    return cleanLibrary(JSON.parse(raw));
  } catch {
    return structuredClone(seedLibrary);
  }
}

async function fetchLibrary() {
  try {
    // The API answers with no-store. Leaving the option off here lets the page's preload be used.
    const res = await fetch("/api/library");
    if (!res.ok) return null;
    const body = await res.json();
    return body.library ? cleanLibrary(body.library) : null;
  } catch {
    return null;
  }
}

function cleanLibrary(data) {
  if (!data || !Array.isArray(data.photos) || !Array.isArray(data.categories)) {
    return structuredClone(seedLibrary);
  }
  const seen = new Set();
  const photos = [];
  data.photos.forEach((photo, index) => {
    const clean = cleanPhoto(photo, index);
    if (!clean || seen.has(clean.id)) return;
    seen.add(clean.id);
    photos.push(clean);
  });
  const categories = [];
  data.categories.forEach((name) => {
    const clean = safeText(name, 80);
    if (clean && !categories.includes(clean)) categories.push(clean);
  });
  return {
    categories: categories.length ? categories : structuredClone(seedLibrary.categories),
    photos,
    about: safeText(data.about, 1200) || seedLibrary.about,
    heroTitle: safeText(data.heroTitle, 140) || seedLibrary.heroTitle,
    heroText: "heroText" in data ? safeText(data.heroText, 280) : seedLibrary.heroText,
    heroImage: safeImage(data.heroImage),
    heroStyle: data.heroStyle === "solid" ? "solid" : "overlay",
    profileImage: data.profileImage === "none" ? "none" : safeImage(data.profileImage),
    services: cleanServices(data.services),
    gear: cleanGear(data.gear),
  };
}

function saveLibrary(data) {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function playTone(steps, type) {
  try {
    if (localStorage.getItem("norman-mute") === "1") return;
  } catch {
    // Sound still plays if storage is blocked.
  }
  const ctx = new AudioContext();
  const now = ctx.currentTime;
  steps.forEach((step, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = step.freq;
    const start = now + step.at;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + step.len);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + step.len);
    if (index === steps.length - 1) {
      osc.onended = () => ctx.close();
    }
  });
}

function soundOk() {
  playTone(
    [
      { freq: 523, at: 0, len: 0.12 },
      { freq: 784, at: 0.1, len: 0.2 },
    ],
    "sine",
  );
}

function soundBad() {
  playTone(
    [
      { freq: 146, at: 0, len: 0.16 },
      { freq: 98, at: 0.12, len: 0.28 },
    ],
    "square",
  );
}

function soundDelete() {
  playTone(
    [
      { freq: 196, at: 0, len: 0.07 },
      { freq: 131, at: 0.08, len: 0.16 },
      { freq: 82, at: 0.2, len: 0.24 },
    ],
    "triangle",
  );
}

function soundStar() {
  playTone(
    [
      { freq: 988, at: 0, len: 0.07 },
      { freq: 1319, at: 0.06, len: 0.08 },
      { freq: 1760, at: 0.12, len: 0.16 },
    ],
    "sine",
  );
}

function soundUnstar() {
  playTone(
    [
      { freq: 1760, at: 0, len: 0.06 },
      { freq: 1319, at: 0.05, len: 0.07 },
      { freq: 988, at: 0.1, len: 0.14 },
    ],
    "sine",
  );
}
