(function () {
  const photoSel = "img, .hero-photo, .demo, .take-photo, .about-shot, .viewer-photo, .frame";

  function isPhotoTarget(target) {
    if (!(target instanceof Element)) return false;
    if (target.closest(photoSel)) return true;
    const overlay = target.closest(".hero.is-overlay");
    return Boolean(overlay && !target.closest(".hero-copy"));
  }

  function lockImage(img) {
    img.draggable = false;
    img.setAttribute("draggable", "false");
  }

  function lockImages(root) {
    if (root instanceof HTMLImageElement) lockImage(root);
    if (!root.querySelectorAll) return;
    root.querySelectorAll("img").forEach(lockImage);
  }

  document.addEventListener(
    "contextmenu",
    (event) => {
      if (isPhotoTarget(event.target)) event.preventDefault();
    },
    true,
  );

  document.addEventListener(
    "dragstart",
    (event) => {
      if (event.target instanceof HTMLImageElement) lockImage(event.target);
      if (isPhotoTarget(event.target)) event.preventDefault();
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.target instanceof HTMLImageElement) lockImage(event.target);
    },
    true,
  );

  lockImages(document);
  new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node.nodeType === 1) lockImages(node);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
