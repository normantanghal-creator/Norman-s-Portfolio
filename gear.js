// Turns the plain gear list into a viewer. Without this file the list and its pictures still work.
(function () {
  var page = document.querySelector(".gear");
  var view = document.querySelector("#gear-view");
  if (!page || !view || !window.Promise || !document.documentElement.closest) return;

  // A phone or tablet is touched, a TV has only a remote, everything else has a mouse.
  var root = document.documentElement;
  var asks = function (query) { return Boolean(window.matchMedia && window.matchMedia(query).matches); };
  var tv = /smart-?tv|tizen.*tv|web0s|webos|hbbtv|netcast|viera|bravia|googletv|google tv|android tv|appletv|aft[a-z]|crkey|roku|vidaa|hisense|philipstv|playstation|xbox/i.test(navigator.userAgent)
    || asks("(any-hover: none) and (any-pointer: none)");
  if (tv) root.classList.add("is-tv");

  var find = function (selector) { return view.querySelector(selector); };
  var items = [].slice.call(page.querySelectorAll("[data-gear]")).map(function (row) {
    return {
      id: row.getAttribute("data-gear"),
      kind: row.getAttribute("data-kind"),
      name: row.querySelector("strong").textContent,
      picture: row.querySelector("picture"),
    };
  });
  var stage = find(".gear-stage");
  var canvas = find("canvas");
  var still = find(".gear-still");
  var strip = find(".gear-strip");
  var caption = find(".gear-caption");
  var titles = find(".gear-titles");
  var notes = find(".gear-notes");
  var kinds = [].slice.call(document.querySelectorAll(".gear-kinds button"));
  var hint = find(".gear-hint");
  var turning = false;
  var current = -1;
  var viewer = null;
  var viewerLoad = null;
  var visible = true;
  var restarts = 0;

  function gear3d() {
    if (viewerLoad) return viewerLoad;
    viewerLoad = new Promise(function (resolve, reject) {
      // Browsers without WebGL 2 never download the 3D code.
      if (!window.WebGL2RenderingContext || !window.PointerEvent || !window.fetch) {
        reject(new Error("no 3D"));
        return;
      }
      if (window.Gear3D) {
        resolve(window.Gear3D);
        return;
      }
      // The page already asked for the 3D code in its head. By the window's load event it has arrived or failed.
      var arrived = function () {
        if (window.Gear3D && window.Gear3D.supported()) resolve(window.Gear3D);
        else reject(new Error("no 3D"));
      };
      var script = document.querySelector("script[src='" + view.getAttribute("data-engine") + "']");
      if (!script || document.readyState === "complete") return arrived();
      script.addEventListener("load", arrived);
      script.addEventListener("error", arrived);
      window.addEventListener("load", arrived);
    }).then(function (engine) {
      viewer = engine.create(canvas, {
        onLost: restart,
      });
      viewer.awake(visible && !document.hidden);
      return viewer;
    });
    return viewerLoad;
  }

  // The graphics chip can be reset under the page, often on phones. Show the picture, then try again.
  function restart() {
    var fresh = canvas.cloneNode(false);
    canvas.parentNode.replaceChild(fresh, canvas);
    canvas = fresh;
    viewer = null;
    viewerLoad = null;
    fingers = {};
    showStill();
    restarts += 1;
    if (restarts > 3) {
      view.classList.add("no-3d");
      viewerLoad = Promise.reject(new Error("graphics keep failing"));
      viewerLoad.catch(function () {});
      return;
    }
    window.setTimeout(function () {
      var index = current;
      current = -1;
      show(index);
    }, 600);
  }

  function showStill() {
    view.classList.remove("is-3d");
  }

  function hints() {
    if (turning) hint.textContent = "Arrows turn it. " + (tv ? "OK" : "Enter") + " when done";
    else if (tv) hint.textContent = "Press OK here to turn it with the arrows";
    else hint.textContent = asks("(pointer: coarse)") ? "Drag to spin, pinch to zoom" : "Drag to spin, scroll to zoom";
  }

  // While turning, the arrows of a remote or keyboard move the piece instead of the selection.
  function turn(on) {
    turning = Boolean(on && live());
    stage.classList.toggle("is-turning", turning);
    if (turning) view.classList.remove("is-used");
    hints();
  }

  function model(item) {
    return { url: "gear/" + item.id + ".glb.gz", kind: item.kind };
  }

  // The other pieces are made ready in the background, the nearest first, unless visitors save data.
  function ahead(index) {
    var net = navigator.connection || {};
    if (net.saveData || /2g/.test(net.effectiveType || "")) return;
    var list = [];
    for (var i = 1; i <= items.length / 2; i += 1) {
      [index + i, index - i + items.length].forEach(function (n) {
        var item = items[n % items.length];
        if (list.indexOf(item) < 0) list.push(item);
      });
    }
    viewer.prepare(list.map(model));
  }

  function show(index) {
    index = (index + items.length) % items.length;
    if (index === current) return;
    current = index;
    var item = items[index];
    turn(false);
    showStill();
    view.classList.remove("no-3d");
    view.classList.add("gear-loading");
    if (viewer) viewer.cancel();
    still.textContent = "";
    var picture = item.picture.cloneNode(true);
    picture.querySelector("img").removeAttribute("loading");
    picture.querySelector("img").setAttribute("decoding", "sync");
    still.appendChild(picture);
    find(".gear-name").textContent = item.name + ", " + (index + 1) + " of " + items.length;
    [titles, notes].forEach(function (list) {
      [].forEach.call(list.children, function (part, i) { part.className = i === index ? "is-on" : ""; });
    });
    find(".gear-count").textContent = (index + 1) + " / " + items.length;
    canvas.setAttribute("aria-label", item.name + ", 3D view");
    [].forEach.call(strip.children, function (thumb, i) {
      if (i === index) thumb.setAttribute("aria-current", "true");
      else thumb.removeAttribute("aria-current");
    });
    kinds.forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-kind") === item.kind));
    });
    zoomed({ least: true, most: false });
    gear3d().then(function (ready) {
      if (current !== index) return null;
      return ready.load(model(item).url, item.kind);
    }).then(function (done) {
      if (!done || current !== index) return;
      view.classList.remove("gear-loading");
      view.classList.add("is-3d");
      // Whoever was already dragging the picture now turns the piece.
      if (held().length) grab();
      ahead(index);
    }).catch(function () {
      if (current !== index) return;
      view.classList.remove("gear-loading");
      view.classList.add("no-3d");
      showStill();
    });
  }

  function zoomed(limit) {
    var more = find("[data-act=in]");
    var less = find("[data-act=out]");
    var on = document.activeElement;
    more.disabled = limit.most;
    less.disabled = limit.least;
    // A button that switches off must not take the selection with it.
    if (on === more && limit.most) less.focus();
    if (on === less && limit.least) more.focus();
  }

  function live() {
    return viewer && view.classList.contains("is-3d");
  }

  // The maker's name is drawn in its own lettering, with the capitals as tall as the text beside it.
  var MARKS = {
    Sony: { box: "37 37 789 138", path: "M188 43V86H174C165 64 140 54 112 54C89 54 71 60 71 70C71 80 86 83 108 85C150 89 197 95 197 131C197 162 160 175 122 175C95 175 75 169 62 161L60 171H42V121H58C61 146 85 158 118 158C145 158 164 152 164 142C164 131 146 127 125 125C76 120 37 113 37 80C37 50 75 37 112 37C138 37 158 43 170 51L171 43ZM318 37C375 37 411 65 411 106C411 147 375 175 318 175C261 175 225 147 225 106C225 65 261 37 318 37ZM318 53C284 53 264 75 264 106C264 137 284 159 318 159C352 159 372 137 372 106C372 75 352 53 318 53ZM430 45H490L574 120V67Q574 60 567 60H549V45H622V60H606Q599 60 599 67L600 168H575L477 81V145Q477 152 484 152H502V168H431V152H446Q453 152 453 145V67Q453 60 446 60H430ZM637 45H722V60H712Q707 60 709 64L739 100L769 64Q771 60 766 60H755V45H826V60H812Q806 60 802 64L751 120V145Q751 152 758 152H774V168H689V152H705Q712 152 712 145V120L663 64Q659 60 653 60H637Z" },
    Sigma: { box: "20 518 823 174", path: "M168 533L152 563C135 554 115 549 92 549C70 549 57 556 57 568C57 580 68 584 95 588C140 594 174 602 174 640C174 675 140 692 95 692C65 692 40 687 20 677L35 648C52 656 72 661 95 661C122 661 137 653 137 640C137 628 122 624 95 621C50 616 21 606 21 571C21 535 55 518 100 518C125 518 150 523 168 533ZM205 526H241V684H205ZM438 538L424 566C405 555 385 549 363 549C330 549 309 572 309 605C309 640 332 662 365 662C392 662 410 648 411 622H355V590H448C453 655 424 692 362 692C305 692 272 658 272 606C272 552 308 519 362 519C392 519 418 526 438 538ZM470 684L494 526H540L565.5 613.7L590.5 526H636.5L662 684H627.6L610.3 571L579.5 684H551.7L519.6 571L503.8 684ZM668 684L731 526H780L842.5 684H806L793.3 652.4H715L702 684ZM727 622.7H781L754.6 555Z" },
  };
  // All titles share one spot and only one shows, so the space always fits the longest.
  items.forEach(function (item) {
    var title = document.createElement("div");
    var words = item.name.split(" ");
    var mark = MARKS[words[0]];
    if (mark) {
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svg.setAttribute("viewBox", mark.box);
      svg.setAttribute("class", "is-" + words[0].toLowerCase());
      path.setAttribute("d", mark.path);
      path.setAttribute("fill", "currentColor");
      path.setAttribute("fill-rule", "evenodd");
      svg.appendChild(path);
      title.appendChild(svg);
      words.shift();
    }
    // A long name breaks before its numbers and nowhere else: "Sony G Master" over "70–200mm f/2.8 II".
    var rest = words.join(" ").match(/^(\D*(?= \d)|)(.*)$/);
    [rest[1], rest[2].trim()].forEach(function (part) {
      if (!part) return;
      var span = document.createElement("span");
      span.textContent = part;
      if (title.firstChild) title.appendChild(document.createTextNode(" "));
      title.appendChild(span);
    });
    titles.appendChild(title);
  });

  items.forEach(function (item, index) {
    var thumb = document.createElement("button");
    thumb.type = "button";
    thumb.setAttribute("aria-label", item.name);
    var picture = item.picture.cloneNode(true);
    picture.querySelector("img").alt = "";
    picture.querySelector("img").removeAttribute("loading");
    thumb.appendChild(picture);
    thumb.addEventListener("click", function () { show(index); });
    strip.appendChild(thumb);
  });

  kinds.forEach(function (button) {
    button.addEventListener("click", function () {
      var kind = button.getAttribute("data-kind");
      if (items[current].kind === kind) return;
      for (var i = 0; i < items.length; i += 1) {
        if (items[i].kind === kind) return show(i);
      }
    });
  });

  view.addEventListener("click", function (event) {
    var button = event.target.closest("[data-act]");
    if (!button) return;
    var act = button.getAttribute("data-act");
    if (act === "prev") show(current - 1);
    else if (act === "next") show(current + 1);
    else if (!live()) return;
    else if (act === "in") zoomed(viewer.zoomBy(1.4));
    else if (act === "out") zoomed(viewer.zoomBy(1 / 1.4));
    else {
      viewer.reset();
      zoomed({ least: true, most: false });
    }
  });

  // Everything a remote can land on, in the header and on this page.
  function stops() {
    return [].filter.call(document.querySelectorAll(".nav a, .nav button, .nav summary, .gear button, .gear-stage"), function (node) {
      if (node.disabled || (node === stage && !live())) return false;
      var box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && window.getComputedStyle(node).visibility !== "hidden";
    });
  }

  // Moves the selection to the nearest stop in the direction of the arrow.
  function step(side, tall) {
    var on = document.activeElement;
    var all = stops();
    if (all.indexOf(on) < 0) {
      var start = live() ? stage : find("[data-act=next]");
      start.focus();
      return;
    }
    var flip = side < 0 || tall < 0 ? -1 : 1;
    // Along the arrow first, then across it.
    var line = function (node) {
      var b = node.getBoundingClientRect();
      return side ? [b.left, b.right, b.top, b.bottom] : [b.top, b.bottom, b.left, b.right];
    };
    var a = line(on);
    var best = null;
    var least = Infinity;
    all.forEach(function (node) {
      if (node === on) return;
      var b = line(node);
      var ahead = ((b[0] + b[1]) - (a[0] + a[1])) / 2 * flip;
      if (ahead < 2) return;
      var gap = flip > 0 ? b[0] - a[1] : a[0] - b[1];
      var across = Math.max(0, b[2] - a[3], a[2] - b[3]);
      var inside = on === stage || node === stage;
      if (!inside && gap < -Math.min(a[1] - a[0], b[1] - b[0]) / 2) return;
      // Sideways moves stay in their row.
      if (side && across > 0 && !inside) return;
      var far = Math.max(0, gap) + across * 2 + Math.abs((b[2] + b[3]) - (a[2] + a[3])) * 0.05;
      if (far < least) { least = far; best = node; }
    });
    if (best) best.focus();
    // A long note on a small TV can reach past the screen.
    else if (tall) window.scrollBy(0, tall * 80);
  }

  function byKeys(on) {
    root.classList.toggle("is-keys", on);
  }
  document.addEventListener("pointerdown", function () { byKeys(false); }, true);

  document.addEventListener("keydown", function (event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest && event.target.closest("input, textarea, select")) return;
    // Old TV browsers only send numbers. 461 and 10009 are the Back buttons of LG and Samsung remotes.
    var key = event.key && event.key !== "Unidentified" ? event.key : { 13: "Enter", 37: "ArrowLeft", 38: "ArrowUp", 39: "ArrowRight", 40: "ArrowDown", 461: "Back", 10009: "Back" }[event.keyCode];
    if (/^(Left|Right|Up|Down)$/.test(key)) key = "Arrow" + key;
    var side = { ArrowLeft: -1, ArrowRight: 1 }[key] || 0;
    var tall = { ArrowUp: -1, ArrowDown: 1 }[key] || 0;
    var keys = root.classList.contains("is-keys");
    if (key === "Tab") return byKeys(true);
    if (turning && !event.shiftKey) {
      if (side || tall) viewer.drag(side * 0.2, tall * 0.2);
      else if (key === "Enter" || key === "Escape" || /Back$/.test(key)) turn(false);
      else if (key === "+" || key === "=" || key === "-") zoomed(viewer.zoomBy(key === "-" ? 1 / 1.4 : 1.4));
      else return;
    } else if (event.shiftKey && (side || tall)) {
      if (!live()) return;
      viewer.drag(side * 0.2, tall * 0.2);
    } else if (key === "Enter" && document.activeElement === stage) turn(true);
    else if ((side && (tv || keys)) || (tall && (tv || keys || root.scrollHeight <= window.innerHeight + 2))) {
      byKeys(true);
      step(side, tall);
    } else if (side) show(current + side);
    else if ((key === "+" || key === "=") && live()) zoomed(viewer.zoomBy(1.4));
    else if (key === "-" && live()) zoomed(viewer.zoomBy(1 / 1.4));
    else return;
    event.preventDefault();
  });
  stage.addEventListener("blur", function () { if (turning) turn(false); });

  // Dragging. Shares of the stage height are used, so the page zoom from fit.js cancels out.
  var fingers = {};
  var spread = 0;
  var speed = { x: 0, y: 0, at: 0 };

  function held() {
    return Object.keys(fingers).map(function (id) { return fingers[id]; });
  }

  function gap(points) {
    return Math.sqrt(Math.pow(points[0].x - points[1].x, 2) + Math.pow(points[0].y - points[1].y, 2));
  }

  // Where a point of the page lies on the stage: -1 to 1, left to right and bottom to top.
  function place(x, y) {
    var box = canvas.getBoundingClientRect();
    // On phones the buttons cover the bottom of the stage, and the piece stands in the middle of the rest.
    var foot = parseFloat(window.getComputedStyle(canvas).getPropertyValue("--foot")) || 0;
    return { x: ((x - box.left) / Math.max(1, box.width)) * 2 - 1, y: 1 - ((y - box.top) * 2 + foot) / Math.max(1, box.height) };
  }

  function middle(points) {
    return place((points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2);
  }

  function release(event) {
    if (!fingers[event.pointerId]) return;
    delete fingers[event.pointerId];
    spread = 0;
    if (held().length) return;
    stage.classList.remove("is-held");
    if (!live()) return;
    viewer.hold(false);
    if (event.type === "pointerup" && event.timeStamp - speed.at < 80) viewer.fling(speed.x, speed.y);
  }

  function grab() {
    view.classList.add("is-used");
    viewer.hold(true);
  }

  stage.addEventListener("pointerdown", function (event) {
    if (view.classList.contains("no-3d") || (event.pointerType === "mouse" && event.button) || event.target.closest("button")) return;
    fingers[event.pointerId] = { x: event.clientX, y: event.clientY };
    if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
    speed = { x: 0, y: 0, at: event.timeStamp };
    stage.classList.add("is-held");
    if (live()) grab();
  });
  stage.addEventListener("pointermove", function (event) {
    var finger = fingers[event.pointerId];
    if (!finger) return;
    if (!live()) {
      finger.x = event.clientX;
      finger.y = event.clientY;
      return;
    }
    var before = held();
    var count = before.length;
    var from = count === 2 ? middle(before) : null;
    var box = stage.getBoundingClientRect();
    var size = Math.min(box.height, box.width);
    // A finger on a small screen covers much of it, so the piece turns about as fast as the finger moves.
    var scale = (event.pointerType === "touch" ? 3.2 / Math.max(340, size) : 4.2 / Math.max(1, size)) / count;
    var x = (event.clientX - finger.x) * scale;
    var y = (event.clientY - finger.y) * scale;
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (count === 2) {
      var wide = gap(held());
      // Two fingers zoom and move the picture. One finger turns the piece.
      if (spread > 0 && wide > 0) zoomed(viewer.zoomBy(wide / spread, middle(held()), from));
      spread = wide;
      speed = { x: 0, y: 0, at: event.timeStamp };
      return;
    }
    viewer.drag(x, y);
    var seconds = Math.max(0.004, (event.timeStamp - speed.at) / 1000);
    speed = { x: speed.x * 0.6 + (x / seconds) * 0.4, y: speed.y * 0.6 + (y / seconds) * 0.4, at: event.timeStamp };
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (name) {
    stage.addEventListener(name, release);
  });
  stage.addEventListener("dblclick", function (event) {
    if (!live() || event.target.closest("button")) return;
    viewer.reset();
    zoomed({ least: true, most: false });
  });
  // The mouse wheel zooms. Once the piece is back at normal size, scrolling down moves the page again.
  // A trackpad pinch arrives as ctrl + wheel, in much smaller steps.
  stage.addEventListener("wheel", function (event) {
    if (!live() || !event.deltaY) return;
    var amount = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
    if (!event.ctrlKey && amount > 0 && viewer.state().zoom < 1.005) return;
    event.preventDefault();
    view.classList.add("is-used");
    amount = Math.max(-240, Math.min(240, amount));
    zoomed(viewer.zoomBy(Math.exp(-amount * (event.ctrlKey ? 0.01 : 0.002)), place(event.clientX, event.clientY)));
  }, { passive: false });

  // Swiping the caption or the pictures under it moves to the next piece.
  [caption, strip].forEach(function (area) {
    var start = null;
    var swiped = false;
    area.addEventListener("pointerdown", function (event) {
      start = { x: event.clientX, y: event.clientY };
      swiped = false;
    });
    window.addEventListener("pointerup", function (event) {
      if (!start) return;
      var x = event.clientX - start.x;
      var y = event.clientY - start.y;
      start = null;
      if (Math.abs(x) < 36 || Math.abs(x) < Math.abs(y) * 1.4) return;
      swiped = true;
      show(current + (x < 0 ? 1 : -1));
    });
    window.addEventListener("pointercancel", function () { start = null; });
    area.addEventListener("dragstart", function (event) { event.preventDefault(); });
    area.addEventListener("click", function (event) {
      if (!swiped) return;
      swiped = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  });

  // Why each piece was chosen, written in the admin. Like the titles, all notes share one spot, so the page does
  // not jump from piece to piece. Without any notes the page has no room for them at all.
  function paintNotes(written) {
    var any = false;
    notes.textContent = "";
    items.forEach(function (item, index) {
      var note = document.createElement("p");
      note.textContent = (written && written[item.id]) || "";
      note.className = index === current ? "is-on" : "";
      any = any || Boolean(note.textContent);
      notes.appendChild(note);
    });
    view.classList.toggle("has-notes", any);
    fitNotes();
  }

  // Makes the lines of a note about equally long, by finding the narrowest width that needs no extra line.
  // Browsers can do this themselves, but the older ones do not and the newer ones stop after a few lines.
  function even(note, room) {
    note.style.maxWidth = "";
    var tall = note.offsetHeight;
    var least = room / 2;
    var most = room;
    while (note.textContent && most - least > 2) {
      var middle = (least + most) / 2;
      note.style.maxWidth = middle + "px";
      if (note.offsetHeight > tall || note.scrollWidth > note.clientWidth) least = middle;
      else most = middle;
    }
    note.style.maxWidth = Math.ceil(most) + "px";
  }

  // Phones give up only enough of the stage to show how a note begins. The rest is further down the page.
  function fitNotes() {
    if (view.classList.contains("has-notes")) {
      [].forEach.call(notes.children, function (note) { even(note, notes.clientWidth); });
    }
    var tallest = 0;
    [].forEach.call(notes.children, function (note) { if (note.textContent) tallest = Math.max(tallest, note.offsetHeight); });
    view.style.setProperty("--notes", Math.min(80, tallest) + "px");
  }

  // The last notes seen show at once, then the current ones arrive.
  var NOTES = "norman-gear-notes";
  var seen = null;
  try {
    seen = JSON.parse(localStorage.getItem(NOTES));
  } catch (error) {
    seen = null;
  }
  function freshNotes() {
    var fresh = window.normanLibrary.gear || {};
    if (JSON.stringify(fresh) !== JSON.stringify(seen)) paintNotes(fresh);
    try {
      localStorage.setItem(NOTES, JSON.stringify(fresh));
    } catch (error) {
      // They are fetched again next time.
    }
  }
  document.addEventListener("norman-library", freshNotes);

  function rest() {
    if (viewer) viewer.awake(visible && !document.hidden);
  }
  document.addEventListener("visibilitychange", rest);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) {
      visible = entries[entries.length - 1].isIntersecting;
      rest();
    }).observe(stage);
  }
  var resize = function () {
    fitNotes();
    if (viewer) viewer.size();
  };
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener("resize", resize);
  // The words change width when the site's own font arrives.
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", fitNotes);

  // On phones and tablets the pictures sit right under the stage, on computers beside the title.
  var small = window.matchMedia && window.matchMedia("(max-width: 980px)");
  function seat() {
    if (small && small.matches) find(".gear-show").appendChild(strip);
    else find(".gear-under").appendChild(strip);
  }
  seat();
  if (small && small.addEventListener) small.addEventListener("change", seat);
  else if (small && small.addListener) small.addListener(seat);

  hints();
  if (window.matchMedia) {
    var pointer = window.matchMedia("(pointer: coarse)");
    if (pointer.addEventListener) pointer.addEventListener("change", hints);
  }
  stage.setAttribute("tabindex", "0");
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", "3D view. Press Enter, then use the arrow keys to turn it.");
  page.classList.add("is-live");
  show(0);
  paintNotes(seen);
  if (window.normanLibrary) freshNotes();
})();
