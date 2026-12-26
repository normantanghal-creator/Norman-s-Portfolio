function surfaceIsDark(element) {
  let node = element.parentElement;
  while (node) {
    const color = getComputedStyle(node).backgroundColor;
    const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (match) {
      const alpha = match[4] === undefined ? 1 : Number(match[4]);
      if (alpha > 0.05) {
        const luminance =
          (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255;
        return luminance < 0.5;
      }
    }
    node = node.parentElement;
  }
  return false;
}

const themeButton = document.querySelector(".theme");

function paintDemos() {
  document.querySelectorAll(".demo").forEach((demo) => {
    demo.classList.toggle("is-dark", !surfaceIsDark(demo));
  });
}

const themeOrder = ["light", "dark", "oled"];

function currentTheme() {
  const theme = document.documentElement.dataset.theme;
  return theme === "dark" || theme === "oled" ? theme : "light";
}

function applyTheme(theme) {
  if (theme === "light") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("norman-theme", theme);
  } catch {
    // The switch still works on this page.
  }
  syncThemeButton();
}

function syncThemeButton() {
  if (!themeButton) return;
  const theme = currentTheme();
  const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
  themeButton.setAttribute("aria-pressed", theme === "light" ? "true" : "false");
  themeButton.setAttribute("aria-label", `Use ${next} mode`);
}

try {
  const saved = localStorage.getItem("norman-theme");
  if (saved === "dark" || saved === "oled") applyTheme(saved);
} catch {
  // Storage can be blocked. The page stays on the white background.
}

function starredPhotos(library, limit) {
  return library.photos
    .filter((photo) => photo.starred && safeImage(photo.image))
    .sort((a, b) => (a.starredAt || 0) - (b.starredAt || 0))
    .slice(0, limit);
}

function paintFeatured(library) {
  const grid = document.querySelector("#featured");
  if (!grid) return;
  const photos = starredPhotos(library, 4);
  if (!photos.length) return;
  grid.replaceChildren();
  photos.forEach((photo) => {
    const article = document.createElement("article");
    article.className = "card";
    const frame = document.createElement("div");
    frame.className = "frame";
    const demo = document.createElement("div");
    demo.className = "demo";
    demo.setAttribute("role", "img");
    demo.setAttribute("aria-label", photo.title || "Photograph");
    const img = document.createElement("img");
    img.alt = "";
    img.loading = "eager";
    img.decoding = "async";
    img.src = gridImage(photo.image);
    markPhoto(img);
    demo.appendChild(img);
    frame.appendChild(demo);
    const copy = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = photo.title || "Untitled";
    const caption = document.createElement("p");
    caption.textContent = photo.caption;
    copy.append(title, caption);
    article.append(frame, copy);
    if (photo.category) {
      const tags = document.createElement("div");
      tags.className = "tags";
      const tag = document.createElement("span");
      tag.textContent = photo.category;
      tags.appendChild(tag);
      article.appendChild(tags);
    }
    grid.appendChild(article);
  });
}

function scrollPhotos(library) {
  return library.photos
    .filter((photo) => photo.scroll && safeImage(photo.image))
    .sort((a, b) => (a.scrollAt || 0) - (b.scrollAt || 0))
    .slice(0, 6);
}

function paintTakeoverPhotos(library) {
  const windowEl = document.querySelector(".takeover-window");
  if (!windowEl) return;
  const photos = scrollPhotos(library);
  if (!photos.length) return;
  const section = document.querySelector(".takeover");
  if (section) section.style.setProperty("--take-steps", String(Math.max(1, photos.length - 1)));
  windowEl.replaceChildren();
  photos.forEach((photo) => {
    const article = document.createElement("article");
    article.className = "take-card";
    const copy = document.createElement("div");
    copy.className = "take-copy";
    const title = document.createElement("h3");
    title.textContent = photo.title || "Untitled";
    const caption = document.createElement("p");
    caption.textContent = photo.caption;
    copy.append(title, caption);
    const frame = document.createElement("div");
    frame.className = "take-photo";
    const img = document.createElement("img");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.src = gridImage(photo.image);
    markPhoto(img);
    frame.appendChild(img);
    article.append(copy, frame);
    windowEl.appendChild(article);
  });
  forgetScrollMeasures();
}

function profileSrc(library) {
  if (!library || library.profileImage === "none") return "";
  const saved = safeImage(library.profileImage);
  if (!saved) return "";
  return saved.startsWith("data:") ? saved : gridImage(saved);
}

function paintAboutPhotos(library) {
  const box = document.querySelector("#about-photos");
  const about = document.querySelector(".about");
  if (!box || !about) return;
  const src = profileSrc(library);
  box.replaceChildren();
  if (!src) {
    aboutShots = [];
    box.hidden = true;
    about.classList.remove("has-shots");
    forgetScrollMeasures();
    return;
  }
  const photo = { image: src, title: "Norman", caption: "", profile: true };
  aboutShots = [photo];
  box.hidden = false;
  about.classList.add("has-shots");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "about-shot";
  button.setAttribute("aria-label", "Norman");
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  img.src = src;
  img.addEventListener("load", () => {
    aboutFit = "";
    fitAbout();
  }, { once: true });
  button.appendChild(img);
  button.addEventListener("click", () => openAboutViewer(0, button));
  box.appendChild(button);
  forgetScrollMeasures();
}

function markPhoto(img) {
  const ready = () => img.classList.add("is-ready");
  if (img.complete) ready();
  else {
    img.addEventListener("load", ready, { once: true });
    img.addEventListener("error", ready, { once: true });
  }
}

// Set when a phone arrives from another page on a link like /#about.
let landAgain = null;

function revealHome(library) {
  paintFeatured(library);
  paintTakeoverPhotos(library);
  paintHero(library);
  paintServices(library.services);
  paintAboutText(library.about);
  paintAboutPhotos(library);
  document.querySelectorAll(".is-loading").forEach((element) => element.classList.remove("is-loading"));
  paintDemos();
  lockPhoneFrames();
  fitAbout();
  if (landAgain) landAgain();
}

syncThemeButton();
if (typeof loadLibrary === "function" && document.querySelector("#featured")) {
  const cached = loadLibrary();
  let shown = "";
  // Text shows as soon as the library is here. Photos fill their boxes as they arrive:
  // the hero and featured ones first, then the Selected ones further down.
  const reveal = (library) => {
    const key = JSON.stringify(library);
    if (key === shown) return;
    shown = key;
    revealHome(library);
    const sources = homePhotoSources(library);
    warmPhotos(sources.slice(0, 5)).then(() => warmPhotos(sources.slice(5)));
  };
  if (homePhotoSources(cached).length) queueMicrotask(() => reveal(cached));
  fetchLibrary().then((remote) => reveal(remote || cached));
} else if (typeof fetchLibrary === "function" && typeof loadLibrary === "function") {
  const cached = loadLibrary();
  warmPhotos(homePhotoSources(cached));
  fetchLibrary().then((remote) => warmPhotos(homePhotoSources(remote || cached)));
}
paintDemos();

if (themeButton) {
  themeButton.addEventListener("click", () => {
    const theme = currentTheme();
    const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
    applyTheme(next);
    paintDemos();
    themeButton.classList.remove("is-flipping");
    void themeButton.offsetWidth;
    themeButton.classList.add("is-flipping");
  });
}

const aboutCopy = document.querySelector(".about-copy");
const aboutWords = [];
let aboutText = "";

function lockBox(element) {
  if (!onPhone() || !element || element.dataset.locked === "1" || element.hidden) return;
  const height = Math.round(element.getBoundingClientRect().height);
  if (height < 80) return;
  element.style.height = `${height}px`;
  element.style.minHeight = `${height}px`;
  element.dataset.locked = "1";
}

function unlockPhoneFrames() {
  document.querySelectorAll("[data-locked]").forEach((element) => {
    element.style.height = "";
    element.style.minHeight = "";
    delete element.dataset.locked;
  });
}

function lockPhoneFrames() {
  if (!onPhone()) return;
  const hero = document.querySelector(".hero");
  if (hero && (hero.classList.contains("is-overlay") || hero.classList.contains("is-solid"))) lockBox(hero);
  const heroPhoto = document.querySelector(".hero-photo");
  if (heroPhoto && !heroPhoto.hidden) lockBox(heroPhoto);
  if (takeover && !takeover.classList.contains("is-still")) lockBox(takeover);
}

function paintHero(library) {
  const hero = document.querySelector(".hero");
  const title = document.querySelector(".hero h1");
  const lede = document.querySelector(".hero .lede");
  if (!hero || !title || !library) return;
  title.textContent = library.heroTitle || title.textContent;
  if (lede) {
    lede.textContent = library.heroText || "";
    lede.hidden = !library.heroText;
  }
  const photo = document.querySelector(".hero-photo");
  const heroSrc = gridImage(library.heroImage, 1400);
  const image = heroSrc ? `url("${heroSrc.replace(/["\\]/g, "")}")` : "";
  const solid = library.heroStyle === "solid" && image;
  hero.classList.toggle("is-overlay", Boolean(image) && !solid);
  hero.classList.toggle("is-solid", Boolean(solid));
  hero.style.backgroundImage = "";
  if (image) hero.style.setProperty("--hero-image", image);
  else hero.style.removeProperty("--hero-image");
  if (photo) photo.hidden = !solid;
  lockPhoneFrames();
}

function paintAboutText(text) {
  if (!aboutCopy) return;
  aboutText = text.trim();
  aboutWords.length = 0;
  aboutCopy.textContent = "";
  for (const word of aboutText.split(/\s+/)) {
    if (!word) continue;
    const span = document.createElement("span");
    span.className = "about-word";
    span.textContent = word;
    aboutCopy.appendChild(span);
    aboutCopy.appendChild(document.createTextNode(" "));
    aboutWords.push(span);
  }
}

function paintServices(services) {
  const serviceRows = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] };
  const section = document.querySelector("#services");
  const row = document.querySelector(".service-row");
  const list = Array.isArray(services) ? services : [];
  if (!section || !row) return;
  if (!serviceRows[list.length]) {
    section.hidden = true;
    row.replaceChildren();
    return;
  }
  section.hidden = false;
  const spans = serviceRows[list.length].flatMap((count) => Array(count).fill(12 / count));
  row.replaceChildren();
  list.forEach((service, index) => {
    const article = document.createElement("article");
    article.style.setProperty("--span", String(spans[index]));
    const title = document.createElement("h3");
    title.textContent = service.title;
    const text = document.createElement("p");
    text.textContent = service.text;
    article.append(title, text);
    row.appendChild(article);
  });
}

if (aboutCopy) paintAboutText(aboutCopy.textContent);

const root = document.querySelector("#smooth");

function layoutTop(element) {
  let y = 0;
  let node = element;
  while (node && node !== document.body) {
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return y;
}

const phoneScroll = window.matchMedia("(max-width: 980px)");

function onPhone() {
  return phoneScroll.matches;
}

function usesNativeScroll() {
  return true;
}

function viewScale() {
  const zoom = Number(document.documentElement.style.zoom);
  return zoom > 0 ? zoom : 1;
}

function layoutBox(rect) {
  const scale = viewScale();
  return {
    left: rect.left / scale,
    top: rect.top / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  };
}

function pinStick() {
  if (window.matchMedia("(max-width: 700px)").matches) return 0;
  return onPhone() ? navHeight() : 64;
}

function navHeight() {
  const nav = document.querySelector(".nav");
  return nav ? nav.offsetHeight : 0;
}

function syncNavSpace() {
  if (!onPhone()) return;
  const space = `${navHeight()}px`;
  if (document.documentElement.style.getPropertyValue("--nav-space") !== space) {
    document.documentElement.style.setProperty("--nav-space", space);
  }
}

function hashId(href) {
  const hash = String(href || "").split("#")[1];
  return hash || "";
}

let navMark = "";
let navSnap = null;

function navSections() {
  if (navSnap) return navSnap;
  const lead = onPhone() ? navHeight() + 16 : 120;
  navSnap = {
    lead,
    items: [...document.querySelectorAll(".nav-links a[href*='#']")].flatMap((link) => {
      const id = hashId(link.getAttribute("href"));
      const element = id ? document.getElementById(id) : null;
      return element ? [{ id, link, top: layoutTop(element) }] : [];
    }).sort((a, b) => a.top - b.top),
  };
  return navSnap;
}

function paintNav(scrollY) {
  const snap = navSections();
  if (!snap.items.length) return;
  let currentId = "";
  snap.items.forEach((section) => {
    if (section.top - snap.lead <= scrollY) currentId = section.id;
  });
  if (currentId === navMark) return;
  navMark = currentId;
  snap.items.forEach((section) => {
    if (section.id === currentId) section.link.setAttribute("aria-current", "page");
    else section.link.removeAttribute("aria-current");
  });
}

function maxScroll() {
  if (!root) return 0;
  const frame = document.querySelector(".stage-scroll");
  const height = frame ? frame.clientHeight : window.innerHeight;
  return Math.max(0, root.scrollHeight - height);
}

const takeover = document.querySelector(".takeover");
const takeoverPin = document.querySelector(".takeover-pin");

function holdMotion(progress, hold = 0.46) {
  if (progress <= hold) return 0;
  const t = (progress - hold) / (1 - hold);
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

let takeSnap = null;

function takeSnapshot() {
  if (!takeover || !takeoverPin) return null;
  const count = takeover.querySelectorAll(".take-card").length;
  if (count < 2) return null;
  if (takeSnap && takeSnap.count === count) return takeSnap;
  const frame = takeover.querySelector(".takeover-window");
  takeSnap = {
    count,
    stick: pinStick(),
    top: layoutTop(takeover),
    travel: Math.max(1, takeover.offsetHeight - takeoverPin.offsetHeight),
    cover: frame ? frame.offsetHeight : takeoverPin.offsetHeight,
  };
  return takeSnap;
}

let aboutSnap = null;

function stackRange() {
  const snap = takeSnapshot();
  if (!snap || snap.travel < 40) return null;
  return { start: snap.top - snap.stick, end: snap.top - snap.stick + snap.travel };
}

function forgetScrollMeasures() {
  takeSnap = null;
  aboutSnap = null;
  navSnap = null;
  aboutMark = -1;
  navMark = "";
}

function paintTakeover(scrollY) {
  const takeCards = takeover ? [...takeover.querySelectorAll(".take-card")] : [];
  if (!takeover || !takeoverPin || takeCards.length === 0) return;
  if (takeCards.length < 2) {
    if (takeover.style.height) takeover.style.height = "";
    delete takeover.dataset.locked;
    takeover.classList.add("is-still");
    const takeIndex = takeover.querySelector(".take-index");
    if (takeIndex) takeIndex.hidden = true;
    takeoverPin.style.transform = "";
    takeCards.forEach((card) => {
      card.style.transform = "";
      card.querySelectorAll("h3, p").forEach((line) => {
        line.style.opacity = "";
      });
    });
    return;
  }
  takeover.classList.remove("is-still");
  const snap = takeSnapshot();
  if (!snap) return;
  const local = scrollY - (snap.top - snap.stick);
  if (local < -window.innerHeight / viewScale() || local > snap.travel) return;
  const phone = onPhone();
  let takeIndex = takeover.querySelector(".take-index");
  if (!takeIndex) {
    takeIndex = document.createElement("div");
    takeIndex.className = "take-index";
    takeoverPin.appendChild(takeIndex);
  } else if (takeIndex.parentElement !== takeoverPin) {
    takeoverPin.appendChild(takeIndex);
  }
  takeIndex.setAttribute("aria-hidden", "true");
  if (takeIndex.children.length !== takeCards.length) {
    takeIndex.replaceChildren();
    takeCards.forEach(() => takeIndex.appendChild(document.createElement("i")));
  }
  takeIndex.hidden = false;
  let cover = 0;
  const last = takeCards.length - 1;
  const paintCards = (progressFor) => {
    takeCards.forEach((card, index) => {
      card.style.zIndex = String(index + 1);
      const progress = progressFor(index);
      const motion = index === 0 ? 1 : holdMotion(progress, 0);
      const offset = index === 0 ? 0 : (1 - motion) * cover;
      const transform = `translate3d(0, ${offset}px, 0)`;
      if (card._shift !== transform) {
        card._shift = transform;
        card.style.transform = transform;
      }
      const parked = offset > cover - 1;
      if (card._parked !== parked) {
        card._parked = parked;
        card.style.visibility = parked ? "hidden" : "";
      }
      const next = index < last ? progressFor(index + 1) : 0;
      const nextMotion = index < last ? holdMotion(next, 0) : 0;
      let textOpacity = index === 0 ? 1 : motion < 0.4 ? 0 : Math.min(1, (motion - 0.4) / 0.45);
      if (phone) textOpacity = motion >= 0.98 && nextMotion < 0.08 ? 1 : 0;
      else if (index < last) {
        const fadeOut = nextMotion === 0 ? 1 : Math.max(0, 1 - nextMotion / 0.35);
        textOpacity *= fadeOut;
      }
      card.querySelectorAll("h3, p").forEach((line) => {
        if (line._fade === textOpacity) return;
        line._fade = textOpacity;
        line.style.opacity = String(textOpacity);
      });
      const presence = index === 0 ? 1 - nextMotion : motion * (index === last ? 1 : 1 - nextMotion);
      const tick = takeIndex.children[index];
      if (tick) {
        tick.style.width = `${10 + presence * 18}px`;
        tick.style.opacity = String(0.4 + presence * 0.6);
      }
    });
  };
  const travel = snap.travel;
  const pinned = Math.min(travel, Math.max(0, local));
  const pinShift = usesNativeScroll() ? "" : `translate3d(0, ${pinned}px, 0)`;
  if (takeoverPin._shift !== pinShift) {
    takeoverPin._shift = pinShift;
    takeoverPin.style.transform = pinShift;
  }
  if (local > travel) return;

  const steps = Math.max(1, takeCards.length - 1);
  const dwell = phone ? travel / (steps + 1) : Math.min((window.innerHeight / viewScale()) * 0.6, travel * 0.45);
  const motionTravel = Math.max(1, travel - dwell);
  const segment = motionTravel / steps;
  cover = snap.cover;
  paintCards((index) => (
    index === 0 ? 1 : Math.min(1, Math.max(0, (local - (index - 1) * segment) / segment))
  ));
}

let aboutMark = -1;
let aboutShots = [];
let aboutFit = "";
let aboutLift = 0;
let aboutFree = false;
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function aboutStick() {
  return pinStick() - aboutLift;
}

// Balance line breaks so every justified line has straight edges without wide word gaps,
// and the last line stays centered with no stray single-word orphan.
function balanceAboutLines() {
  if (!aboutCopy || aboutWords.length === 0) return;
  const colW = aboutCopy.clientWidth;
  if (colW < 40) return;

  // Measure natural word widths and single-space width in the active font and size.
  const style = getComputedStyle(aboutCopy);
  const px = parseFloat(style.fontSize) || 16;
  const baseLS = parseFloat(style.letterSpacing) || 0;
  aboutCopy.textContent = "";
  const frag = document.createDocumentFragment();
  aboutWords.forEach((word, index) => {
    frag.appendChild(word);
    if (index < aboutWords.length - 1) frag.appendChild(document.createTextNode(" "));
  });
  aboutCopy.appendChild(frag);
  aboutCopy.style.textAlign = "left";
  const scale = viewScale();
  const widths = aboutWords.map((word) => word.getBoundingClientRect().width / scale);
  let nat = px * 0.21;
  for (let i = 1; i < aboutWords.length; i++) {
    const prev = aboutWords[i - 1].getBoundingClientRect();
    const curr = aboutWords[i].getBoundingClientRect();
    if (Math.abs(curr.top - prev.top) < px * 0.5) {
      const gap = (curr.left - prev.right) / scale;
      if (gap > 0.5) {
        nat = gap;
        break;
      }
    }
  }
  aboutCopy.style.textAlign = "";

  const n = aboutWords.length;
  const charsOf = aboutWords.map((word) => word.textContent.length);
  const dp = Array(n + 1).fill(Infinity);
  const next = Array(n + 1).fill(n);
  dp[n] = 0;

  for (let i = n - 1; i >= 0; i--) {
    let sumW = 0;
    let sumC = 0;
    for (let j = i; j < n; j++) {
      sumW += widths[j];
      sumC += charsOf[j];
      const gaps = j - i;
      const natural = sumW + gaps * nat;
      const chars = sumC + gaps;
      const isLast = j === n - 1;
      const minW = natural - gaps * nat * 0.1 - chars * px * 0.015;
      if (j > i && minW > colW) break;
      let cost;
      if (isLast) {
        if (j > i && natural > colW) break;
        cost = j - i < 2 && natural < colW * 0.42 ? 12 : 0;
      } else if (gaps === 0) {
        cost = 1e6;
      } else {
        const slack = colW - natural;
        const wsCap = slack >= 0 ? gaps * nat * 0.58 : -gaps * nat * 0.1;
        const rem = slack >= 0 ? Math.max(0, slack - wsCap) : Math.min(0, slack - wsCap);
        const lsEm = Math.abs(rem) / Math.max(1, (sumC - 1) * px);
        const wsRatio = Math.abs(slack - rem) / (gaps * nat);
        cost = wsRatio * wsRatio + (lsEm / 0.014) ** 3;
      }
      const total = cost + dp[j + 1];
      if (total < dp[i]) {
        dp[i] = total;
        next[i] = j + 1;
      }
    }
  }

  aboutCopy.textContent = "";
  const linesFrag = document.createDocumentFragment();
  const lines = [];
  for (let i = 0; i < n; i = next[i]) {
    const j = next[i] - 1;
    const isLast = j === n - 1;
    const line = document.createElement("span");
    line.className = isLast ? "about-line is-last" : "about-line";
    let sumW = 0;
    let sumC = 0;
    for (let k = i; k <= j; k++) {
      sumW += widths[k];
      sumC += charsOf[k];
      line.appendChild(aboutWords[k]);
      if (k < j) line.appendChild(document.createTextNode(" "));
    }
    if (!isLast && j > i) {
      const gaps = j - i;
      const natural = sumW + gaps * nat;
      const slack = colW - natural;
      const letterSteps = Math.max(1, sumC - 1);
      let extraLS = 0;
      if (slack > gaps * nat * 0.56) {
        extraLS = (slack - gaps * nat * 0.56) / letterSteps;
      } else if (slack < -0.25) {
        extraLS = (slack - 0.5) / letterSteps;
      }
      if (extraLS) line.style.letterSpacing = `${(baseLS + extraLS).toFixed(3)}px`;
    } else if (j === i && widths[i] > colW) {
      line.classList.add("is-wrap");
    }
    linesFrag.appendChild(line);
    if (!isLast) linesFrag.appendChild(document.createTextNode(" "));
    lines.push({ line, gaps: j - i, chars: sumC + (j - i), isLast, baseLS });
  }
  aboutCopy.appendChild(linesFrag);

  // Guard against subpixel font rounding pushing a tight line past the right edge.
  for (const item of lines) {
    if (item.isLast || item.gaps === 0) continue;
    const overflow = item.line.scrollWidth - colW;
    if (overflow > 0.5) {
      const currentLS = parseFloat(item.line.style.letterSpacing) || item.baseLS;
      item.line.style.letterSpacing = `${(currentLS - (overflow + 0.5) / Math.max(1, item.chars)).toFixed(3)}px`;
    }
  }
}

function aboutFits(title, pinStyle, screen) {
  const room = screen - parseFloat(pinStyle.paddingTop) - parseFloat(pinStyle.paddingBottom);
  const top = Math.min(title.offsetTop, aboutCopy.offsetTop);
  return aboutCopy.offsetTop + aboutCopy.offsetHeight - top <= room;
}

function aboutSlack(title, pinStyle, screen) {
  const room = screen - parseFloat(pinStyle.paddingTop) - parseFloat(pinStyle.paddingBottom);
  const top = Math.min(title.offsetTop, aboutCopy.offsetTop);
  return (room - (aboutCopy.offsetTop + aboutCopy.offsetHeight - top)) / 2;
}

function aboutWordGap() {
  const lines = [...aboutCopy.querySelectorAll(".about-line")];
  if (lines.length < 2) return 1;
  const style = getComputedStyle(aboutCopy);
  const probe = document.createElement("span");
  probe.style.cssText = `position:fixed;left:-9999px;white-space:pre;font:${style.font};letter-spacing:${style.letterSpacing};`;
  probe.textContent = "a b";
  document.body.appendChild(probe);
  const spaced = probe.getBoundingClientRect().width;
  probe.textContent = "ab";
  const normal = Math.max(1, spaced - probe.getBoundingClientRect().width);
  probe.remove();
  let maxGap = 0;
  lines.slice(0, -1).forEach((line) => {
    const words = [...line.querySelectorAll(".about-word")];
    for (let i = 1; i < words.length; i++) {
      maxGap = Math.max(maxGap, words[i].getBoundingClientRect().left - words[i - 1].getBoundingClientRect().right);
    }
  });
  return maxGap / normal;
}

// Tall phones leave a large empty band around a short 16px passage. Narrow the column
// so the same type wraps to more lines and the top and bottom gaps shrink evenly.
function tightenAboutWidth(title, pinStyle, screen) {
  aboutCopy.style.maxWidth = "";
  if (!window.matchMedia("(max-width: 640px) and (min-height: 501px)").matches) return;
  balanceAboutLines();
  const font = parseFloat(getComputedStyle(aboutCopy).fontSize) || 16;
  const minW = Math.round(font * 11.25);
  let width = aboutCopy.clientWidth;
  while (aboutSlack(title, pinStyle, screen) > 40 && width - 10 >= minW) {
    const next = width - 10;
    aboutCopy.style.maxWidth = `${next}px`;
    balanceAboutLines();
    if (!aboutFits(title, pinStyle, screen) || aboutWordGap() > 2.05) {
      aboutCopy.style.maxWidth = `${width}px`;
      balanceAboutLines();
      break;
    }
    width = next;
  }
}

// Keep the heading and every line of About visible while the section is pinned on every screen.
// Spacing tightens first, then text shrinks down to 12px displayed. Longer text scrolls normally.
function fitAbout() {
  const track = document.querySelector(".about-track");
  const pin = document.querySelector(".about-pin");
  const title = document.querySelector(".about h2");
  if (!track || !pin || !title || !aboutCopy) return;
  if (onPhone()) syncNavSpace();
  const width = track.clientWidth;
  track.classList.remove("is-free");
  const pinStyle = getComputedStyle(pin);
  const screen = onPhone() ? parseFloat(pinStyle.minHeight) : pin.offsetHeight;
  const key = [width, screen, viewScale(), lessMotion.matches, aboutShots.length, aboutText].join("|");
  if (key !== aboutFit) {
    aboutFit = key;
    track.style.removeProperty("--about-size");
    track.style.removeProperty("--about-hscale");
    track.classList.remove("is-tight");
    aboutCopy.style.maxWidth = "";
    balanceAboutLines();
    const minCssPx = 12 / viewScale();
    const base = parseFloat(getComputedStyle(aboutCopy).fontSize);
    let size = base;
    if (!aboutFits(title, pinStyle, screen)) {
      track.classList.add("is-tight");
      balanceAboutLines();
    }
    while (size >= minCssPx && !aboutFits(title, pinStyle, screen)) {
      size -= 0.5;
      track.style.setProperty("--about-size", `${size}px`);
      track.style.setProperty("--about-hscale", String(Math.min(1, size / Math.max(base, 1))));
      balanceAboutLines();
    }
    aboutFree = size < minCssPx;
    if (size < minCssPx) {
      track.style.removeProperty("--about-size");
      track.style.removeProperty("--about-hscale");
      track.classList.remove("is-tight");
      aboutCopy.style.maxWidth = "";
      balanceAboutLines();
    } else {
      tightenAboutWidth(title, pinStyle, screen);
    }
    // On phones a portrait makes the section taller than the screen. It scrolls past before the text pins.
    aboutLift = aboutFree || !onPhone() ? 0 : Math.max(0, pin.offsetHeight - screen);
    track.style.setProperty("--about-lift", `${aboutLift}px`);
  }
  track.classList.toggle("is-free", aboutFree);
  forgetScrollMeasures();
  paintAbout(window.scrollY / viewScale());
}

function paintAbout(scrollY) {
  if (!aboutSnap) {
    const aboutTrack = document.querySelector(".about-track");
    const aboutPin = document.querySelector(".about-pin");
    if (!aboutTrack || !aboutPin) return;
    aboutSnap = {
      aboutPin,
      stick: aboutStick(),
      top: layoutTop(aboutTrack),
      travel: Math.max(1, aboutTrack.offsetHeight - aboutPin.offsetHeight),
      copyTop: layoutTop(aboutCopy),
      copyHeight: aboutCopy.offsetHeight,
    };
  }
  if (aboutWords.length === 0) return;
  const { aboutPin, stick, top, travel, copyTop, copyHeight } = aboutSnap;
  let effect;
  if (aboutFree) {
    // Each line lights up as it passes a point 70% down the screen.
    const read = (scrollY + (window.innerHeight / viewScale()) * 0.7 - copyTop) / Math.max(1, copyHeight);
    effect = lessMotion.matches ? 1 : Math.min(1, Math.max(0, read));
  } else {
    const local = scrollY - (top - stick);
    const pinned = Math.min(travel, Math.max(0, local));
    const shift = usesNativeScroll() ? "" : `translate3d(0, ${pinned}px, 0)`;
    if (aboutPin._shift !== shift) {
      aboutPin._shift = shift;
      aboutPin.style.transform = shift;
    }
    const span = Math.min(1, Math.max(0, pinned / travel));
    effect = Math.min(1, Math.max(0, (span - 0.14) / 0.72));
  }
  const stepped = lessMotion.matches
    ? aboutWords.length
    : Math.min(aboutWords.length, Math.ceil((effect * aboutWords.length) / 5) * 5);
  if (stepped === aboutMark) return;
  aboutMark = stepped;
  aboutWords.forEach((word, index) => {
    word.classList.toggle("is-on", index < stepped);
  });
}

const aboutViewer = document.querySelector("#about-viewer");
let aboutOpen = 0;
let aboutFrom = null;
let aboutEnd = null;

function paintAboutFrame() {
  const photo = aboutShots[aboutOpen];
  const frame = document.querySelector("#about-viewer-photo");
  if (!aboutViewer || !photo || !frame) return;
  frame.replaceChildren();
  const img = document.createElement("img");
  img.alt = "";
  img.src = photo.profile ? photo.image : gridImage(photo.image, 2200);
  frame.appendChild(img);
  document.querySelector("#about-viewer-title").textContent = photo.title || "";
  document.querySelector("#about-viewer-caption").textContent = photo.caption || "";
  return img;
}

function aboutFrame(img) {
  const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0.8;
  const viewW = window.innerWidth / viewScale();
  const viewH = window.innerHeight / viewScale();
  const maxW = Math.min(viewW - 120, 1040);
  const maxH = viewH - 160;
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  return {
    left: (viewW - width) / 2,
    top: (viewH - height) / 2 - 24,
    width,
    height,
  };
}

function placeAbout(img, rect) {
  img.style.position = "fixed";
  img.style.zIndex = "5";
  img.style.margin = "0";
  img.style.maxWidth = "none";
  img.style.maxHeight = "none";
  img.style.objectFit = "cover";
  img.style.left = `${rect.left}px`;
  img.style.top = `${rect.top}px`;
  img.style.width = `${rect.width}px`;
  img.style.height = `${rect.height}px`;
}

function flyAbout(img, from, to) {
  return img.animate(
    [
      { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: "18px" },
      { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: "16px" },
    ],
    { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" },
  );
}

function openAboutViewer(index, thumb) {
  if (!aboutViewer) return;
  aboutOpen = index;
  aboutFrom = layoutBox(thumb.getBoundingClientRect());
  const img = paintAboutFrame();
  aboutViewer.hidden = false;
  placeAbout(img, aboutFrom);
  const shade = aboutViewer.querySelector(".viewer-shade");
  shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out", fill: "both" });
  const go = () => {
    aboutEnd = aboutFrame(img);
    flyAbout(img, aboutFrom, aboutEnd);
  };
  if (img.complete && img.naturalWidth) go();
  else img.addEventListener("load", go, { once: true });
}

function closeAboutViewer() {
  if (!aboutViewer || aboutViewer.hidden) return;
  const img = aboutViewer.querySelector("img");
  const shade = aboutViewer.querySelector(".viewer-shade");
  const fade = shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-in", fill: "both" });
  const done = () => {
    aboutViewer.hidden = true;
  };
  if (img && aboutFrom && aboutEnd) flyAbout(img, aboutEnd, aboutFrom).onfinish = done;
  else fade.onfinish = done;
}

if (aboutViewer) {
  aboutViewer.querySelector(".viewer-close").addEventListener("click", (event) => {
    event.stopPropagation();
    closeAboutViewer();
  });
  aboutViewer.addEventListener("click", (event) => {
    if (event.target.closest(".viewer-photo, figcaption, .viewer-close")) return;
    closeAboutViewer();
  });
  document.addEventListener("keydown", (event) => {
    if (aboutViewer.hidden) return;
    if (event.key === "Escape") closeAboutViewer();
  });
}

if (root) {
  const syncNativeClass = () => document.documentElement.classList.toggle("is-native-scroll", !onPhone());
  syncNativeClass();
  fitAbout();
  if (document.fonts) {
    document.fonts.addEventListener("loadingdone", () => {
      // If someone is already reading About, keep its size steady unless the loaded font overflowed.
      const pin = document.querySelector(".about-pin");
      const title = document.querySelector(".about h2");
      if (!pin || !title || aboutFree) return;
      const box = pin.getBoundingClientRect();
      const reading = box.top < window.innerHeight && box.bottom > 0;
      const pinStyle = getComputedStyle(pin);
      const screen = onPhone() ? parseFloat(pinStyle.minHeight) : pin.offsetHeight;
      if (reading && aboutFits(title, pinStyle, screen)) {
        balanceAboutLines();
        return;
      }
      aboutFit = "";
      fitAbout();
    });
  }
  let target = 0;
  let current = 0;
  let heading = null;
  let glide = null;

  function clamp(value) {
    return Math.min(maxScroll(), Math.max(0, value));
  }

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }

  function aboutRange() {
    const aboutTrack = document.querySelector(".about-track");
    const aboutPin = document.querySelector(".about-pin");
    if (!aboutTrack || !aboutPin) return null;
    const stick = aboutStick();
    const top = layoutTop(aboutTrack);
    const travel = Math.max(0, aboutTrack.offsetHeight - aboutPin.offsetHeight);
    if (travel < 40) return null;
    return { start: top - stick, end: top - stick + travel };
  }

  function glideY(from, to, t) {
    const jumps = [aboutRange(), stackRange()]
      .filter((range) => range && from < range.end && to > range.end)
      .map((range) => ({ cut: Math.max(from, range.start), end: range.end }))
      .sort((a, b) => a.cut - b.cut);
    const skip = jumps.reduce((sum, jump) => sum + (jump.end - jump.cut), 0);
    let y = from + Math.max(0, to - from - skip) * easeInOut(t);
    jumps.forEach((jump) => {
      if (y > jump.cut) y += jump.end - jump.cut;
    });
    return y;
  }

  function cancelGlide() {
    if (!glide) return;
    if (!usesNativeScroll()) target = current;
    glide = null;
  }

  function goTo(element, offset) {
    const native = usesNativeScroll();
    if (onPhone()) {
      const navEl = document.querySelector(".nav");
      if (navEl) navEl.classList.remove("is-open");
    }
    const pinned = element.id === "about" && !aboutFree;
    const gap = pinned ? pinStick() : onPhone() ? navHeight() + 12 : offset;
    if (onPhone()) syncNavSpace();
    const lift = pinned ? aboutLift : 0;
    const top = native ? Math.max(0, layoutTop(element) - gap + lift) : clamp(layoutTop(element) - gap + lift);
    if (element.id === "book") {
      heading = null;
      glide = { element, offset: gap, from: native ? window.scrollY / viewScale() : current, to: top, start: performance.now(), duration: 2000 };
      return;
    }
    cancelGlide();
    if (native) {
      heading = null;
      window.scrollTo(0, top * viewScale());
      return;
    }
    heading = { element, offset };
    target = top;
  }

  window.addEventListener(
    "wheel",
    () => {
      heading = null;
      cancelGlide();
    },
    { passive: true },
  );

  let lastTouch = null;
  window.addEventListener(
    "touchstart",
    (event) => {
      if (usesNativeScroll()) {
        heading = null;
        cancelGlide();
      }
      lastTouch = event.touches[0].clientY;
    },
    { passive: true },
  );
  window.addEventListener(
    "touchmove",
    () => {
      heading = null;
      cancelGlide();
    },
    { passive: true },
  );
  window.addEventListener("touchend", () => {
    lastTouch = null;
  });

  window.addEventListener("keydown", (event) => {
    if (usesNativeScroll()) {
      heading = null;
      cancelGlide();
      return;
    }
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const viewer = document.querySelector("#viewer");
    if (viewer && !viewer.hidden) return;
    const step = event.key === "PageDown" || event.key === "PageUp" ? window.innerHeight * 0.85 : 80;
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(event.key)) {
      heading = null;
      cancelGlide();
    }
    if (event.key === "ArrowDown" || event.key === "PageDown" || event.key === " ") {
      event.preventDefault();
      target = clamp(target + step);
    } else if (event.key === "ArrowUp" || event.key === "PageUp") {
      event.preventDefault();
      target = clamp(target - step);
    } else if (event.key === "Home") {
      event.preventDefault();
      target = 0;
    } else if (event.key === "End") {
      event.preventDefault();
      target = maxScroll();
    }
  });

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const id = link.getAttribute("href").slice(1);
      const element = document.getElementById(id);
      if (!element) return;
      event.preventDefault();
      goTo(element, 24);
    });
  });

  let lockedWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    syncNativeClass();
    // The width only changes on a rotation or a fold, not when the address bar hides.
    if (window.innerWidth !== lockedWidth) {
      lockedWidth = window.innerWidth;
      unlockPhoneFrames();
      lockPhoneFrames();
      paintedY = null;
    }
    forgetScrollMeasures();
    fitAbout();
    target = clamp(target);
  });

  if (location.hash.length > 1) {
    const element = document.getElementById(location.hash.slice(1));
    if (element) {
      goTo(element, 24);
      if (element.id !== "book") current = target;
      if (onPhone()) {
        // The library changes the page height, so land again once it is in, unless the visitor has moved.
        landAgain = () => goTo(element, 24);
        ["touchstart", "wheel", "keydown"].forEach((type) => {
          window.addEventListener(type, () => { landAgain = null; }, { once: true, passive: true });
        });
      }
    }
    history.replaceState(null, "", location.pathname + location.search);
  }

  let paintedY = null;

  function frame() {
    if (usesNativeScroll()) {
      if (onPhone()) syncNavSpace();
      if (glide) {
        if (!onPhone()) glide.to = Math.max(0, layoutTop(glide.element) - glide.offset);
        const t = Math.min(1, (performance.now() - glide.start) / glide.duration);
        window.scrollTo(0, glideY(glide.from, glide.to, t) * viewScale());
        if (t === 1) glide = null;
      } else if (heading && !onPhone()) {
        const top = Math.max(0, layoutTop(heading.element) - heading.offset);
        if (Math.abs(window.scrollY / viewScale() - top) > 1) window.scrollTo(0, top * viewScale());
      }
      if (root.style.transform) root.style.transform = "none";
      const y = window.scrollY / viewScale();
      if (y !== paintedY || glide || heading) {
        paintedY = y;
        paintAbout(y);
        paintTakeover(y);
        paintNav(y);
      }
      requestAnimationFrame(frame);
      return;
    }
    if (glide) {
      glide.to = clamp(layoutTop(glide.element) - glide.offset);
      const t = Math.min(1, (performance.now() - glide.start) / glide.duration);
      current = glideY(glide.from, glide.to, t);
      target = t === 1 ? glide.to : current;
      if (t === 1) glide = null;
    } else {
      if (heading) target = clamp(layoutTop(heading.element) - heading.offset);
      current += (target - current) * 0.045;
      if (Math.abs(target - current) < 0.4) current = target;
    }
    const moved = Math.abs(current - paintedY) > 0.4 || glide || heading;
    if (moved) {
      paintedY = current;
      root.style.transform = `translate3d(0, ${-current}px, 0)`;
      paintAbout(current);
      paintTakeover(current);
      paintNav(current);
    }
    requestAnimationFrame(frame);
  }

  if (usesNativeScroll()) {
    if (onPhone()) syncNavSpace();
    root.style.transform = "none";
  } else root.style.transform = `translate3d(0, ${-current}px, 0)`;
  paintAbout(current);
  paintTakeover(current);
  paintNav(current);
  requestAnimationFrame(frame);
}

document.querySelectorAll(".menu").forEach((menu) => {
  const summary = menu.querySelector("summary");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  menu.addEventListener("mouseenter", () => {
    if (finePointer.matches) menu.open = true;
  });
  menu.addEventListener("mouseleave", () => {
    if (finePointer.matches) menu.open = false;
  });
  if (summary) {
    summary.addEventListener("click", (event) => {
      if (finePointer.matches) event.preventDefault();
    });
  }
});

const saipan = document.querySelector(".saipan");
if (saipan) {
  const glyphs = "0123456789ABCDEF";
  let clockText = "";
  let hoveringClock = false;
  let glitchTimer = 0;
  const tickClock = () => {
    clockText = new Intl.DateTimeFormat("en-US", {
      timeZone: "Pacific/Saipan",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(new Date());
    saipan.dateTime = clockText;
    if (!hoveringClock) saipan.textContent = clockText;
  };
  const glitch = () => {
    const chars = clockText.split("");
    const spot = Math.floor(Math.random() * chars.length);
    if (chars[spot] !== ":" && chars[spot] !== " ") {
      chars[spot] = glyphs[Math.floor(Math.random() * glyphs.length)];
    }
    saipan.textContent = chars.join("");
  };
  saipan.addEventListener("pointerenter", () => {
    hoveringClock = true;
    window.clearInterval(glitchTimer);
    glitchTimer = window.setInterval(glitch, 90);
  });
  saipan.addEventListener("pointerleave", () => {
    hoveringClock = false;
    window.clearInterval(glitchTimer);
    saipan.textContent = clockText;
  });
  tickClock();
  window.setInterval(tickClock, 1000);
}

const navToggle = document.querySelector(".nav-toggle");
const nav = document.querySelector(".nav");
if (navToggle && nav) {
  navToggle.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.querySelectorAll(".nav-links a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    });
  });
}

document.querySelectorAll(".brand").forEach((brand) => {
  let timer = 0;
  let armed = false;
  brand.addEventListener("pointerdown", () => {
    armed = false;
    timer = window.setTimeout(() => {
      armed = true;
      window.location.href = "login.html";
    }, 2000);
  });
  const cancel = () => window.clearTimeout(timer);
  brand.addEventListener("pointerup", cancel);
  brand.addEventListener("pointerleave", cancel);
  brand.addEventListener("pointercancel", cancel);
  brand.addEventListener("click", (event) => {
    if (!armed) return;
    event.preventDefault();
  });
});
