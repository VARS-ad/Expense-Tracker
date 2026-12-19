/* Worker app - plain ES5 + XMLHttpRequest so it runs on old Android browsers */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var QKEY = "et_queue_v1";
  var category = "";
  var photos = []; // array of {blob, dataUrl}

  // ---------- setup ----------
  // Project is set by the admin through the link (?p=Project%20A) and remembered on the phone
  var project = CONFIG.PROJECTS[0];
  try {
    var m = location.search.match(/[?&]p=([^&]+)/);
    if (m) { project = decodeURIComponent(m[1].replace(/\+/g, " ")); localStorage.setItem("et_project", project); }
    else if (localStorage.getItem("et_project")) project = localStorage.getItem("et_project");
  } catch (e) {}
  $("projLabel").textContent = project;

  // anonymous id per phone, so admin can tell phones apart without names
  var device = "";
  try {
    device = localStorage.getItem("et_device") || "";
    if (!device) { device = "phone-" + Math.random().toString(36).slice(2, 7); localStorage.setItem("et_device", device); }
  } catch (e) {}
  var cats = $("cats");
  for (var j = 0; j < CONFIG.CATEGORIES.length; j++) {
    (function (c) {
      var b = document.createElement("button");
      b.type = "button"; b.innerHTML = c;
      b.onclick = function () {
        category = c;
        var all = cats.getElementsByTagName("button");
        for (var k = 0; k < all.length; k++) all[k].className = "";
        b.className = "on";
      };
      cats.appendChild(b);
    })(CONFIG.CATEGORIES[j]);
  }

  // ---------- photos: shrink before upload (old phones, slow data) ----------
  $("photos").onchange = function (ev) {
    var files = ev.target.files || [];
    for (var i = 0; i < files.length; i++) shrink(files[i]);
  };

  function shrink(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1400, w = img.width, h = img.height;
        if (w > max || h > max) { var r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
        var c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        var dataUrl = c.toDataURL("image/jpeg", 0.72);
        photos.push({ dataUrl: dataUrl });
        var t = document.createElement("img"); t.src = dataUrl; $("thumbs").appendChild(t);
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
      if (!err) { q.shift(); setQ(q); showQ(); flush(); } else showQ();
    });
  }

  // ---------- submit ----------
  function msg(t, ok) { var m = $("msg"); m.className = "msg " + (ok ? "ok" : "err"); m.innerHTML = t; }

  $("f").onsubmit = function (e) {
    e.preventDefault();
    if (!photos.length) return msg("Please take a photo of the bill", false);
    if (!category) return msg("Please choose a category", false);
    var amount = parseFloat($("amount").value);
    if (!(amount > 0)) return msg("Please enter the amount", false);

    var entry = {
      id: uid(), worker: device, project: project,
      amount: amount, category: category,
      photos: photos.map(function (p) { return p.dataUrl; }), at: new Date().toISOString()
    };

    $("submit").disabled = true; msg("Sending...", true);
    send(entry, function (err) {
      $("submit").disabled = false;
      if (err) {
        var q = getQ(); q.push(entry);
        if (setQ(q)) { reset(); showQ(); showDone("Saved on phone - will send when there is signal"); }
        else msg("Could not send. Please try again", false);
      } else {
        reset(); showDone("Thank you, submitted");
      }
    });
  };

  function showDone(text) {
    $("msg").className = "msg"; $("msg").innerHTML = "";
    $("doneMsg").innerHTML = text;
    $("f").className = "hidden"; $("done").className = "done";
    window.scrollTo(0, 0);
  }
  $("again").onclick = function () {
    $("done").className = "done hidden"; $("f").className = "";
    window.scrollTo(0, 0);
  };

  function reset() {
    photos = []; category = "";
    $("thumbs").innerHTML = ""; $("amount").value = ""; $("photos").value = "";
    var all = cats.getElementsByTagName("button");
    for (var k = 0; k < all.length; k++) all[k].className = "";
  }

  window.addEventListener("online", flush);
  setInterval(flush, 60000);
  flush();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
