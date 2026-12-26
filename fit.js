(function () {
  var root = document.documentElement;

  function applyFit() {
    var phone = window.matchMedia("(max-width: 980px)").matches;
    var scale = phone ? 1 : Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    if (!phone) {
      // Below this the text gets too small to read. Tablets are held closer to full size.
      var touch = window.matchMedia("(pointer: coarse)").matches;
      scale = Math.max(scale, Math.min(touch ? 0.9 : 0.75, window.innerHeight / 700));
    }
    if (Math.abs(scale - 1) < 0.015) scale = 1;
    root.style.setProperty("--fit", String(scale));
    if (scale === 1) {
      root.style.zoom = "";
      return;
    }
    root.style.zoom = String(scale);
    var applied = Number(getComputedStyle(root).zoom);
    if (!applied || Math.abs(applied - scale) > 0.02) {
      root.style.zoom = "";
      root.style.setProperty("--fit", "1");
    }
  }

  applyFit();
  window.addEventListener("resize", applyFit);
})();
