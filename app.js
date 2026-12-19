/* Worker app - plain ES5 + XMLHttpRequest so it runs on old Android browsers */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var QKEY = "et_queue_v1";

  // single project for now
  var project = CONFIG.PROJECTS[0];

  // anonymous id per phone, so admin can tell phones apart without names
  var device = "";
  try {
    device = localStorage.getItem("et_device") || "";
    if (!device) { device = "phone-" + Math.random().toString(36).slice(2, 7); localStorage.setItem("et_device", device); }
  } catch (e) {}

  var pending = null;  // bill waiting for "Are you sure?"
  var photos = [];     // photos of the bill being entered now
  var category = "";

  // ---------- screens ----------
  var SCREENS = ["s1", "s2", "s3", "s4", "s5", "done"];
  // header: title + back arrow per screen
  var TOP = { s1: ["New expense", null], s2: ["New expense", "s1"], s3: ["New expense", "s2"], s4: ["Sending", null], s5: ["History", "s1"], done: ["Done", null] };
  var current = "s1";
  function show(id) {
    for (var i = 0; i < SCREENS.length; i++) $(SCREENS[i]).className = $(SCREENS[i]).className.replace(/\s*hidden/g, "") + (SCREENS[i] === id ? "" : " hidden");
    current = id;
    $("topTitle").innerHTML = TOP[id][0];
    $("topBack").className = TOP[id][1] ? "icon-btn" : "icon-btn hidden";
    window.scrollTo(0, 0);
  }
  function showStart() { show("s1"); }
  $("topBack").onclick = function () {
    var to = TOP[current][1]; if (!to) return;
    if (current === "s2") clearCurrent();
    if (current === "s3") pending = null;
    show(to);
  };
  $("openHistory").onclick = function () { drawHistory(); show("s5"); };
  $("closeHistory").onclick = showStart;

  // ---------- history of what this phone sent (kept on the phone) ----------
  var HKEY = "et_history_v1";
  function money(n) {
    var p = Number(n).toFixed(2).split(".");
    return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + p[1];
  }
  function getH() { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch (e) { return []; } }
  function addH(bill, status) {
    var h = getH();
    h.unshift({ id: bill.id, at: bill.at, category: bill.category, amount: bill.amount, status: status });
    if (h.length > 50) h.length = 50;
    try { localStorage.setItem(HKEY, JSON.stringify(h)); } catch (e) {}
  }
  function markSent(id) {
    var h = getH();
    for (var i = 0; i < h.length; i++) if (h[i].id === id) h[i].status = "sent";
    try { localStorage.setItem(HKEY, JSON.stringify(h)); } catch (e) {}
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function drawHistory() {
    var h = getH();
    if (!h.length) { $("history").innerHTML = '<p class="empty">Nothing submitted yet</p>'; return; }
    var html = '<div class="list">';
    for (var i = 0; i < h.length; i++) {
      var d = new Date(h[i].at), ok = h[i].status === "sent";
      html += '<div class="li"><div class="li-ico ' + (ok ? "ok" : "wait") + '">' + (ok ? "&#10003;" : "&#8987;") + '</div>' +
        '<div class="li-main"><div class="li-t">' + h[i].category + '</div><div class="li-s">' + pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + (ok ? "" : " - waiting for signal") + '</div></div>' +
        '<div class="li-amt">' + money(h[i].amount) + ' <span>AED</span></div></div>';
    }
    $("history").innerHTML = html + "</div>";
  }

  // ---------- categories ----------
  var cats = $("cats");
  for (var j = 0; j < CONFIG.CATEGORIES.length; j++) {
    (function (c) {
      var b = document.createElement("button");
      b.type = "button"; b.innerHTML = c;
      b.onclick = function () {
        category = c;
        var all = cats.getElementsByTagName("button");
        for (var k = 0; k < all.length; k++) all[k].className = "";
        b.className = "on"; msg("");
      };
      cats.appendChild(b);
    })(CONFIG.CATEGORIES[j]);
  }

  // ---------- photos: shrink before upload (old phones, slow data) ----------
  $("photos").onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    clearCurrent();
    shrink(f, function () { show("s2"); });
  };
  $("morePhotos").onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (f) shrink(f);
    $("morePhotos").value = "";
  };

  // thumbnails: tap to see full size, red X to delete
  function drawThumbs() {
    var box = $("thumbs"); box.innerHTML = "";
    for (var i = 0; i < photos.length; i++) {
      (function (idx) {
        var wrap = document.createElement("div"); wrap.className = "thumb";
        var img = document.createElement("img"); img.src = photos[idx];
        img.onclick = function () { $("viewerImg").src = photos[idx]; $("viewer").className = "viewer"; };
        var del = document.createElement("button"); del.type = "button"; del.className = "del"; del.innerHTML = "&#10005;";
        del.onclick = function () {
          photos.splice(idx, 1);
          if (!photos.length) { clearCurrent(); showStart(); } else drawThumbs();
        };
        wrap.appendChild(img); wrap.appendChild(del); box.appendChild(wrap);
      })(i);
    }
  }
  $("closeViewer").onclick = function () { $("viewer").className = "viewer hidden"; $("viewerImg").src = ""; };

  function shrink(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1400, w = img.width, h = img.height;
        if (w > max || h > max) { var r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
        var c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        var dataUrl = c.toDataURL("image/jpeg", 0.72);
        photos.push(dataUrl);
        drawThumbs();
        if (done) done();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function dataUrlToBlob(d) {
    var parts = d.split(","), bin = atob(parts[1]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: "image/jpeg" });
  }

  // ---------- network ----------
  function req(method, path, body, headers, cb) {
    var x = new XMLHttpRequest();
    x.open(method, CONFIG.SUPABASE_URL + path, true);
    x.setRequestHeader("apikey", CONFIG.SUPABASE_ANON_KEY);
    x.setRequestHeader("Authorization", "Bearer " + CONFIG.SUPABASE_ANON_KEY);
    for (var k in headers) x.setRequestHeader(k, headers[k]);
    x.onload = function () { cb(x.status >= 200 && x.status < 300 ? null : (x.status + " " + x.responseText), x); };
    x.onerror = function () { cb("network"); };
    x.timeout = 60000; x.ontimeout = function () { cb("timeout"); };
    x.send(body);
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // upload one entry: photos first, then the expense row
  function send(entry, cb) {
    var paths = [], i = 0;
    function next() {
      if (i >= entry.photos.length) return insert();
      var p = entry.project.replace(/[^a-z0-9]+/gi, "-") + "/" + entry.id + "-" + i + "-" + uid() + ".jpg";
      req("POST", "/storage/v1/object/" + CONFIG.BUCKET + "/" + p, dataUrlToBlob(entry.photos[i]),
        { "Content-Type": "image/jpeg" }, function (err) {
          if (err) return cb(err);
          paths.push(p); i++; next();
        });
    }
    function insert() {
      var row = {
        client_id: entry.id, worker: entry.worker, project: entry.project,
        amount: entry.amount, category: entry.category,
        photo_paths: paths, submitted_at: entry.at
      };
      req("POST", "/rest/v1/expenses", JSON.stringify(row),
        { "Content-Type": "application/json", "Prefer": "return=minimal" }, function (err, x) {
          // 409 = this bill was already saved on an earlier try - count it as sent
          if (err && x && x.status === 409) err = null;
          cb(err);
        });
    }
    next();
  }

  // ---------- offline queue ----------
  function getQ() { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch (e) { return []; } }
  function setQ(q) { try { localStorage.setItem(QKEY, JSON.stringify(q)); return true; } catch (e) { return false; } }
  function showQ() { var n = getQ().length; $("queue").innerHTML = n ? (n + " bill(s) waiting to upload - will retry automatically") : ""; }

  var flushing = false;
  function flush() {
    if (flushing) return;
    var q = getQ(); if (!q.length) return showQ();
    flushing = true;
    send(q[0], function (err) {
      flushing = false;
      if (!err) { markSent(q[0].id); q.shift(); setQ(q); showQ(); drawHistory(); flush(); } else showQ();
    });
  }

  // ---------- submit ----------
  function msgNoop() {}
  function msg(t) { var m = $("msg"); m.className = t ? "msg err" : "msg"; m.innerHTML = t || ""; }

  function clearCurrent() {
    photos = []; category = "";
    $("thumbs").innerHTML = ""; $("amount").value = ""; $("photos").value = ""; msg("");
    var all = cats.getElementsByTagName("button");
    for (var k = 0; k < all.length; k++) all[k].className = "";
  }

  // check screen 2 and build the bill, or show what is missing
  function readCurrent() {
    var amount = parseFloat($("amount").value);
    if (!(amount > 0)) { msg("Please enter the amount"); return null; }
    if (!category) { msg("Please choose a category"); return null; }
    return { id: uid(), worker: device, project: project, amount: amount, category: category,
      photos: photos.slice(0), at: new Date().toISOString() };
  }

  $("submitBtn").onclick = function () {
    pending = readCurrent();
    if (!pending) return;
    var mp = money(pending.amount).split(".");
    $("heroCat").innerHTML = pending.category;
    $("heroAmt").innerHTML = mp[0] + '<span class="dec">.' + mp[1] + ' AED</span>';
    var nd = new Date();
    $("heroDate").innerHTML = pad(nd.getDate()) + "/" + pad(nd.getMonth() + 1) + "/" + nd.getFullYear() + " - " + photos.length + (photos.length === 1 ? " photo" : " photos");
    $("confirmQ").innerHTML = "Are you sure you want to submit " + pending.category + " " + money(pending.amount) + " dirhams?";
    show("s3");
  };
  // "No" goes back to the same bill, nothing lost
  $("noBtn").onclick = function () { pending = null; show("s2"); };

  $("yesBtn").onclick = function () {
    var bill = pending; if (!bill) return;
    pending = null;
    show("s4");
    send(bill, function (err) {
      var queued = false;
      if (err) { var q = getQ(); q.push(bill); queued = setQ(q); showQ(); }
      if (err && !queued) { show("s2"); msg("Could not send. Please try again"); return; }
      addH(bill, err ? "waiting" : "sent");
      clearCurrent();
      $("doneMsg").innerHTML = queued ? "Saved on phone - will send when there is signal" : "Thank you, submitted";
      show("done");
    });
  };

  $("again").onclick = showStart;

  window.addEventListener("online", flush);
  setInterval(flush, 60000);
  flush();
  showStart();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
