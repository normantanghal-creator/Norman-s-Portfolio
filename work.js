const covers = document.querySelector("#covers");
const catBox = document.querySelector("#categories");
const density = document.querySelector("#density");
const count = document.querySelector("#photo-count");

if (covers && catBox && density) {
  let library = loadLibrary();
  const viewer = document.querySelector("#viewer");
  const viewerPhoto = document.querySelector("#viewer-photo");
  const viewerTitle = document.querySelector("#viewer-title");
  const viewerCaption = document.querySelector("#viewer-caption");
  let category = "All";
  let cols = 3;
  let openIndex = -1;

  function photos() {
    const listed = library.photos.filter((photo) => !photo.hidden);
    if (category === "All") return listed;
    return listed.filter((photo) => photo.category === category);
  }

  function renderCats() {
    const names = ["All", ...library.categories];
    const label = document.querySelector("#category-label");
    const menu = document.querySelector("#category-menu");
    if (label) label.textContent = category;
    catBox.replaceChildren();
    names.forEach((name) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.className = name === category ? "is-on" : "";
      button.addEventListener("click", () => {
        category = name;
        if (menu) menu.open = false;
        renderCats();
        renderCovers();
      });
      catBox.appendChild(button);
    });
  }

  // On phones the tiles are small, and 480 pixels on the short side fill them. Bigger tiles get the bigger photo.
  function tileSize() {
    if (gridWidth !== 1080) return gridWidth;
    const frame = covers.querySelector(".demo");
    const box = frame ? frame.getBoundingClientRect() : { width: covers.clientWidth / cols, height: 0 };
    return Math.max(box.width, box.height || box.width * 1.34) * (window.devicePixelRatio || 1) <= 480 ? 480 : gridWidth;
  }

  // Turning the phone makes the tiles grow.
  window.addEventListener("resize", () => {
    if (gridWidth !== 1080 || tileSize() === 480) return;
    covers.querySelectorAll("img").forEach((img) => {
      if (/&w=480$/.test(img.src)) img.src = img.src.replace(/480$/, gridWidth);
    });
  });

  function renderCovers() {
    const list = photos();
    if (count) count.textContent = String(list.length);
    covers.classList.add("is-refit");
    window.setTimeout(() => {
      covers.replaceChildren();
      covers.classList.remove("is-loading");
      if (count) count.classList.remove("is-loading");
      covers.style.setProperty("--cols", String(cols));
      covers.dataset.cols = String(cols);
      list.forEach((photo, index) => {
        const article = document.createElement("article");
        article.className = "cover";
        article.dataset.id = photo.id;
        const frame = document.createElement("div");
        frame.className = "demo";
        frame.setAttribute("role", "img");
        frame.setAttribute("aria-label", photo.title || "Photograph");
        const src = safeImage(photo.image);
        if (src) {
          const img = document.createElement("img");
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          img.dataset.photo = src;
          frame.appendChild(img);
        }
        const meta = document.createElement("div");
        meta.className = "meta";
        const title = document.createElement("strong");
        title.textContent = photo.title;
        const caption = document.createElement("span");
        caption.textContent = photo.caption;
        meta.append(title, caption);
        article.append(frame, meta);
        article.addEventListener("click", () => openViewer(list.indexOf(photo)));
        covers.appendChild(article);
      });
      const size = tileSize();
      covers.querySelectorAll("img").forEach((img) => {
        img.src = gridImage(img.dataset.photo, size);
        delete img.dataset.photo;
      });
      paintDemos();
      window.setTimeout(() => covers.classList.remove("is-refit"), 30);
    }, 160);
  }

  density.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      cols = Number(button.dataset.cols);
      const label = document.querySelector("#density-label");
      if (label) label.textContent = `${cols}s`;
      density.querySelectorAll("button").forEach((item) => {
        item.classList.toggle("is-on", item === button);
      });
      density.open = false;
      renderCovers();
    });
  });

  function paintViewer() {
    const list = photos();
    const photo = list[openIndex];
    if (!photo || !viewer) return;
    viewerPhoto.replaceChildren();
    const src = safeImage(photo.image);
    if (src) {
      const img = document.createElement("img");
      img.alt = "";
      img.addEventListener("load", () => {
        if (!img.naturalWidth || !img.naturalHeight) return;
        const fit = Number(document.documentElement.style.zoom) || 1;
        const viewW = window.innerWidth / fit;
        const viewH = window.innerHeight / fit;
        const maxW = viewW - (onPhone() ? 112 : 180);
        const maxH = viewH - (window.innerWidth < 700 ? 170 : 190);
        const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        if (!Number.isFinite(scale) || scale <= 0) return;
        img.style.width = `${Math.round(img.naturalWidth * scale)}px`;
        img.style.height = `${Math.round(img.naturalHeight * scale)}px`;
      });
      img.src = gridImage(src, 2200);
      viewerPhoto.appendChild(img);
    }
    viewerTitle.textContent = photo.title;
    viewerCaption.textContent = photo.caption;
  }

  function openViewer(index) {
    const list = photos();
    if (!list.length || !viewer) return;
    openIndex = (index + list.length) % list.length;
    viewer.hidden = false;
    if (onPhone()) document.body.style.overflow = "hidden";
    paintViewer();
  }

  function closeViewer() {
    openIndex = -1;
    document.body.style.overflow = "";
    if (viewer) viewer.hidden = true;
  }

  if (viewer) {
    viewer.querySelector(".viewer-close").addEventListener("click", (event) => {
      event.stopPropagation();
      closeViewer();
    });
    viewer.addEventListener("click", (event) => {
      if (event.target.closest(".viewer-photo, figcaption, .viewer-arrow, .viewer-close")) return;
      closeViewer();
    });
    viewer.querySelectorAll(".viewer-arrow").forEach((button) => {
      button.addEventListener("click", () => openViewer(openIndex + Number(button.dataset.dir)));
    });
    document.addEventListener("keydown", (event) => {
      if (viewer.hidden) return;
      if (event.key === "Escape") closeViewer();
      if (event.key === "ArrowRight") openViewer(openIndex + 1);
      if (event.key === "ArrowLeft") openViewer(openIndex - 1);
    });
  }

  fetchLibrary().then((remote) => {
    if (remote) library = remote;
    warmPhotos(library.photos.filter((photo) => !photo.hidden).slice(0, 6).map((photo) => gridImage(photo.image, tileSize())).filter(Boolean));
    renderCats();
    renderCovers();
  });
}
