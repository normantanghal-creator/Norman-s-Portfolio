(function () {
  const TEXT = "© Norman Tanghal / normalphotos";

  function makeCredit() {
    const el = document.createElement("span");
    el.className = "photo-credit";
    el.textContent = TEXT;
    el.setAttribute("aria-hidden", "true");
    return el;
  }

  function creditOn(host) {
    for (const child of host.children) {
      if (child.classList.contains("photo-credit")) return child;
    }
    return null;
  }

  function hostCredit(host) {
    if (!host.classList.contains("photo-credit-host")) host.classList.add("photo-credit-host");
    let credit = creditOn(host);
    if (!credit) {
      credit = makeCredit();
      host.appendChild(credit);
    }
    return credit;
  }

  function clearCredit(host) {
    if (!host) return;
    if (host.classList.contains("photo-credit-host")) host.classList.remove("photo-credit-host");
    const credit = creditOn(host);
    if (credit) credit.remove();
  }

  const BASE_CREDIT = 12;
  const MIN_CREDIT = 6;
  const SCALE_INDEXES = { 2: true, 4: true, 5: true, 6: true };

  function clearCreditSize(credit) {
    credit.style.fontSize = "";
    credit.style.lineHeight = "";
    credit.style.padding = "";
  }

  function setCreditSize(credit, size) {
    const px = Math.round(size * 10) / 10;
    credit.style.fontSize = `${px}px`;
    credit.style.lineHeight = `${Math.round(((px * 4) / 3) * 10) / 10}px`;
    const scale = px / BASE_CREDIT;
    credit.style.padding = `${Math.max(8, Math.round(20 * scale))}px ${Math.max(6, Math.round(12 * scale))}px ${Math.max(4, Math.round(8 * scale))}px ${Math.max(4, Math.round(8 * scale))}px`;
  }

  function fitCreditSize(host, credit, target) {
    credit.hidden = false;
    credit.classList.remove("is-fit");
    let size = target;
    setCreditSize(credit, size);
    const width = host.clientWidth;
    if (!width) return size;
    while (size > MIN_CREDIT && credit.scrollWidth + 4 > width) {
      size -= 0.5;
      setCreditSize(credit, size);
    }
    credit.hidden = credit.offsetHeight + 8 > host.clientHeight;
    return size;
  }

  function galleryLists() {
    const lists = [];
    const covers = [...document.querySelectorAll(".cover .demo")];
    if (covers.length) lists.push(covers);
    const frames = [...document.querySelectorAll(".card .frame")];
    if (frames.length) lists.push(frames);
    const takes = [...document.querySelectorAll(".take-photo")];
    if (takes.length) lists.push(takes);
    return lists;
  }

  function scaleGalleryCredits() {
    const scaled = new Set();
    galleryLists().forEach((hosts) => {
      if (hosts.length < 3) return;
      const ref = hosts[2];
      const refCredit = creditOn(ref);
      if (!refCredit || !ref.clientWidth) return;
      const refSize = fitCreditSize(ref, refCredit, BASE_CREDIT);
      scaled.add(ref);
      hosts.forEach((host, index) => {
        const n = index + 1;
        const credit = creditOn(host);
        if (!credit || n === 3) return;
        if (!SCALE_INDEXES[n]) return;
        const ratio = (host.clientWidth || ref.clientWidth) / ref.clientWidth;
        fitCreditSize(host, credit, refSize * ratio);
        scaled.add(host);
      });
    });
    return scaled;
  }

  function viewScale() {
    const zoom = Number(document.documentElement.style.zoom);
    return zoom > 0 ? zoom : 1;
  }

  function stampAboutViewer() {
    const viewer = document.getElementById("about-viewer");
    if (!viewer) return;
    let credit = creditOn(viewer);
    if (viewer.hidden) {
      if (credit) credit.hidden = true;
      return;
    }
    if (!credit) {
      credit = makeCredit();
      credit.classList.add("is-follow");
      viewer.appendChild(credit);
    }
    const img = viewer.querySelector("img");
    if (!img) {
      credit.hidden = true;
      return;
    }
    const scale = viewScale();
    const rect = img.getBoundingClientRect();
    credit.hidden = rect.width < 80;
    credit.style.left = `${rect.left / scale + 8}px`;
    credit.style.top = `${rect.bottom / scale - 8 - credit.offsetHeight}px`;
  }

  let following = false;

  function followAbout() {
    const viewer = document.getElementById("about-viewer");
    if (!viewer || viewer.hidden) {
      following = false;
      stampAboutViewer();
      return;
    }
    stampAboutViewer();
    requestAnimationFrame(followAbout);
  }

  function startFollow() {
    const viewer = document.getElementById("about-viewer");
    if (!viewer || viewer.hidden || following) return;
    following = true;
    requestAnimationFrame(followAbout);
  }

  let stamping = false;

  function stamp() {
    if (stamping) return;
    stamping = true;
    try {
      const hero = document.querySelector(".hero");
      const heroPhoto = document.querySelector(".hero-photo");
      if (hero && hero.classList.contains("is-overlay")) hostCredit(hero);
      else clearCredit(hero);
      if (heroPhoto && !heroPhoto.hidden && hero && hero.classList.contains("is-solid")) {
        hostCredit(heroPhoto);
      } else {
        clearCredit(heroPhoto);
      }
      const hosts = [
        ...document.querySelectorAll(".card .frame, .take-photo, .about-shot, .cover .demo, #viewer .viewer-photo"),
      ];
      hosts.forEach((host) => {
        const credit = hostCredit(host);
        clearCreditSize(credit);
      });
      const scaled = scaleGalleryCredits();
      hosts.forEach((host) => {
        if (scaled.has(host)) return;
        const credit = creditOn(host);
        if (!credit) return;
        fitCreditSize(host, credit, BASE_CREDIT);
      });
      stampAboutViewer();
      startFollow();
    } finally {
      stamping = false;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", stamp);
  else stamp();

  const observer = new MutationObserver(() => stamp());
  observer.observe(document.body, { childList: true, subtree: true });
  const hero = document.querySelector(".hero");
  if (hero) observer.observe(hero, { attributes: true, attributeFilter: ["class"] });
  const heroPhoto = document.querySelector(".hero-photo");
  if (heroPhoto) observer.observe(heroPhoto, { attributes: true, attributeFilter: ["hidden"] });
  ["viewer", "about-viewer"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { attributes: true, attributeFilter: ["hidden"] });
  });
  window.addEventListener("resize", stamp);
})();
