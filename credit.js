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

  function fitTileCredit(host, credit) {
    credit.hidden = false;
    credit.classList.remove("is-fit");
    if (!host.closest(".cover")) return;
    if (credit.scrollWidth + 16 <= host.clientWidth) return;
    credit.classList.add("is-fit");
    credit.hidden = credit.offsetHeight + 8 > host.clientHeight;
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
      document
        .querySelectorAll(".card .frame, .take-photo, .about-shot, .cover .demo, #viewer .viewer-photo")
        .forEach((host) => {
          const credit = hostCredit(host);
          fitTileCredit(host, credit);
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
