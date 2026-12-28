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

  function setCreditSize(credit, size) {
    const px = Math.round(size * 10) / 10;
    credit.style.fontSize = `${px}px`;
    credit.style.lineHeight = `${Math.round(((px * 4) / 3) * 10) / 10}px`;
  }

  function fitCreditSize(host, credit) {
    credit.hidden = false;
    credit.classList.remove("is-fit");
    let size = BASE_CREDIT;
    setCreditSize(credit, size);
    const width = host.clientWidth;
    if (!width) return;
    while (size > MIN_CREDIT && credit.scrollWidth + 4 > width) {
      size -= 0.5;
      setCreditSize(credit, size);
    }
    credit.hidden = credit.offsetHeight + 8 > host.clientHeight;
  }

  function viewScale() {
    const zoom = Number(document.documentElement.style.zoom);
    return zoom > 0 ? zoom : 1;
  }

  function stampWorkViewer() {
    const viewer = document.getElementById("viewer");
    const photo = document.querySelector("#viewer .viewer-photo");
    if (!photo) return;
    if (!viewer || viewer.hidden) {
      clearCredit(photo);
      return;
    }
    fitCreditSize(photo, hostCredit(photo));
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
      document
        .querySelectorAll(".hero, .hero-photo, .card .frame, .take-photo, .about-shot, .cover .demo")
        .forEach(clearCredit);
      stampWorkViewer();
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
  ["viewer", "about-viewer"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { attributes: true, attributeFilter: ["hidden"] });
  });
  window.addEventListener("resize", stamp);
})();
