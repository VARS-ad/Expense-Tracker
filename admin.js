// Admin dashboard - modern browser (laptop / recent phone)
const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let rows = [];
let ocrWorker = null;

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => (n == null || isNaN(n) ? "-" : Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const finalAmt = (r) => Number(r.final_amount ?? r.amount);
const finalCat = (r) => r.final_category || r.category;

CONFIG.PROJECTS.forEach((p) => $("fProject").add(new Option(p, p)));
const base = location.href.replace(/admin\.html.*$/, "");
$("links").innerHTML = CONFIG.PROJECTS.map((p) => { const u = base + "?p=" + encodeURIComponent(p); return `${esc(p)}: <a href="${u}">${esc(u)}</a>`; }).join("<br>");

// ---------- auth ----------
// Username + password only. Supabase needs an email, so the username is turned into a hidden one
const toEmail = (u) => u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") + "@admin.expensetracker.app";
const loginErr = (t) => { $("loginMsg").className = "msg err"; $("loginMsg").textContent = t; };

// No admin yet: first account created here becomes the admin
sb.rpc("admin_exists").then(({ data }) => {
  if (data === false) {
    $("loginTitle").textContent = "Create the admin account (one time)";
    $("loginBtn").classList.add("hidden"); $("setupBtn").classList.remove("hidden");
    $("pass").autocomplete = "new-password";
  }
});

$("setupBtn").onclick = async () => {
  const u = $("user").value, p = $("pass").value;
  if (u.trim().length < 3) return loginErr("Username: at least 3 letters");
  if (p.length < 8) return loginErr("Password: at least 8 characters");
  const { error } = await sb.auth.signUp({ email: toEmail(u), password: p });
  if (error) return loginErr(error.message);
  const { data: ok } = await sb.rpc("claim_admin");
  if (!ok) { await sb.auth.signOut(); return loginErr("An admin already exists - log in instead"); }
  start();
};

$("loginBtn").onclick = async () => {
  const { error } = await sb.auth.signInWithPassword({ email: toEmail($("user").value), password: $("pass").value });
  if (error) return loginErr(error.message === "Invalid login credentials" ? "Wrong username or password" : error.message);
  start();
};
$("pass").addEventListener("keydown", (e) => { if (e.key === "Enter") ($("setupBtn").classList.contains("hidden") ? $("loginBtn") : $("setupBtn")).click(); });
$("logout").onclick = async () => { await sb.auth.signOut(); location.reload(); };
sb.auth.getSession().then(({ data }) => { if (data.session) start(); });

let started = false;
async function start() {
  if (started) return; started = true;
  $("login").classList.add("hidden"); $("app").classList.remove("hidden");
  await load();
  // auto-read new bills when the admin opens the page
  if (rows.some((r) => r.status === "new")) $("analyzeAll").click();
}

// ---------- data ----------
async function load() {
  $("status").textContent = "Loading...";
  let q = sb.from("expenses").select("*").order("submitted_at", { ascending: false }).limit(1000);
  if ($("fProject").value) q = q.eq("project", $("fProject").value);
  if ($("fStatus").value) q = q.eq("status", $("fStatus").value);
  if ($("fFrom").value) q = q.gte("submitted_at", $("fFrom").value);
  if ($("fTo").value) q = q.lte("submitted_at", $("fTo").value + "T23:59:59");
  const { data, error } = await q;
  if (error) { $("status").textContent = "Error: " + error.message; return; }
  rows = data;
  await signPhotos();
  render();
  $("status").textContent = rows.length + " bills loaded";
}

async function signPhotos() {
  const paths = [...new Set(rows.flatMap((r) => r.photo_paths || []))];
  if (!paths.length) return;
  const { data } = await sb.storage.from(CONFIG.BUCKET).createSignedUrls(paths, 3600);
  const map = {}; (data || []).forEach((d) => (map[d.path] = d.signedUrl));
  rows.forEach((r) => (r._urls = (r.photo_paths || []).map((p) => map[p]).filter(Boolean)));
}

function render() {
  // summary pivot
  const cats = CONFIG.CATEGORIES;
  const piv = {};
  rows.filter((r) => r.status !== "rejected").forEach((r) => {
    piv[r.project] = piv[r.project] || {};
    piv[r.project][finalCat(r)] = (piv[r.project][finalCat(r)] || 0) + finalAmt(r);
  });
  const colTot = {}; let grand = 0;
  let h = "<table><tr><th>Project</th>" + cats.map((c) => `<th class="num">${c}</th>`).join("") + '<th class="num">Total</th></tr>';
  Object.keys(piv).sort().forEach((p) => {
    let t = 0;
    h += `<tr><td>${esc(p)}</td>` + cats.map((c) => { const v = piv[p][c] || 0; t += v; colTot[c] = (colTot[c] || 0) + v; return `<td class="num">${money(v)}</td>`; }).join("") + `<td class="num"><b>${money(t)}</b></td></tr>`;
    grand += t;
  });
  h += "<tr><th>Total</th>" + cats.map((c) => `<th class="num">${money(colTot[c] || 0)}</th>`).join("") + `<th class="num">${money(grand)}</th></tr></table>`;
  $("summary").innerHTML = h;

  // bills list
  $("rows").innerHTML = rows.map((r) => {
    const amtFlag = r.ocr_amount != null && Math.abs(r.ocr_amount - r.amount) > Math.max(1, r.amount * 0.01);
    const catFlag = r.ocr_category && r.ocr_category !== "Others" && r.ocr_category !== r.category;
    const catSel = `<select data-id="${r.id}" class="catSel">` + CONFIG.CATEGORIES.map((c) => `<option ${c === finalCat(r) ? "selected" : ""}>${c}</option>`).join("") + "</select>";
    return `<tr>
      <td>${new Date(r.submitted_at).toLocaleString("en-GB")}</td>
      <td>${esc(r.project)}</td>
      <td>${esc(r.worker)}${r.note ? `<div class="small">${esc(r.note)}</div>` : ""}</td>
      <td>${(r._urls || []).map((u) => `<img src="${u}" data-full="${u}" alt="bill">`).join("")}</td>
      <td class="num">${money(r.amount)}</td>
      <td class="num ${amtFlag ? "flag" : "okc"}">${r.ocr_amount != null ? money(r.ocr_amount) + (amtFlag ? " ⚠" : " ✓") : "-"}</td>
      <td>${catSel}<div class="small">worker: ${esc(r.category)}${r.ocr_category ? ` · bill: <span class="${catFlag ? "flag" : ""}">${esc(r.ocr_category)}</span>` : ""}</div></td>
      <td class="small">${esc(r.ocr_vendor || "")}<br>${esc(r.ocr_date || "")}<br><b>${esc(r.status)}</b></td>
      <td>
        <button class="btn alt act" data-a="analyze" data-id="${r.id}">Read bill</button>
        <button class="btn act" data-a="approve" data-id="${r.id}">Approve</button>
        <button class="btn alt act" data-a="reject" data-id="${r.id}">Reject</button>
      </td></tr>`;
  }).join("");
}

// ---------- actions ----------
document.addEventListener("click", async (e) => {
  const t = e.target;
  if (t.tagName === "IMG" && t.dataset.full) { $("viewerImg").src = t.dataset.full; $("viewer").classList.remove("hidden"); return; }
  if (t.id === "viewer" || t.id === "viewerImg") { $("viewer").classList.add("hidden"); return; }
  if (!t.classList.contains("act")) return;
  const r = rows.find((x) => String(x.id) === t.dataset.id);
  if (t.dataset.a === "analyze") { t.disabled = true; t.textContent = "Reading..."; await analyze(r); render(); }
  if (t.dataset.a === "approve") await save(r, { status: "approved", final_category: finalCat(r), final_amount: r.final_amount ?? r.amount });
  if (t.dataset.a === "reject") await save(r, { status: "rejected" });
});
document.addEventListener("change", async (e) => {
  if (!e.target.classList.contains("catSel")) return;
  const r = rows.find((x) => String(x.id) === e.target.dataset.id);
  await save(r, { final_category: e.target.value });
});

async function save(r, patch) {
  const { error } = await sb.from("expenses").update(patch).eq("id", r.id);
  if (error) { alert(error.message); return; }
  Object.assign(r, patch); render();
}

async function analyze(r) {
  if (!r._urls || !r._urls.length) return;
  $("status").textContent = "Reading bill #" + r.id + "...";
  if (!ocrWorker) ocrWorker = await Tesseract.createWorker("eng");
  let text = "";
  for (const u of r._urls) { const { data } = await ocrWorker.recognize(u); text += data.text + "\n"; }
  const p = BillParser.parseBill(text);
  const patch = {
    ocr_text: text.slice(0, 5000), ocr_amount: p.amount, ocr_vendor: p.vendor, ocr_date: p.date, ocr_category: p.category,
    status: r.status === "new" ? "analyzed" : r.status
  };
  const { error } = await sb.from("expenses").update(patch).eq("id", r.id);
  if (error) { $("status").textContent = "Save failed: " + error.message; return; }
  Object.assign(r, patch);
  $("status").textContent = "Bill #" + r.id + " read";
}

$("analyzeAll").onclick = async () => {
  const todo = rows.filter((r) => r.status === "new");
  for (let i = 0; i < todo.length; i++) { $("status").textContent = `Reading ${i + 1}/${todo.length}...`; await analyze(todo[i]); render(); }
  $("status").textContent = todo.length + " bills read";
};

$("refresh").onclick = load;
["fProject", "fStatus", "fFrom", "fTo"].forEach((id) => ($(id).onchange = load));

$("csv").onclick = () => {
  const head = ["id", "submitted_at", "project", "worker", "amount_typed", "amount_on_bill", "final_amount", "category_worker", "category_bill", "final_category", "vendor", "bill_date", "status", "note"];
  const lines = rows.map((r) => [r.id, r.submitted_at, r.project, r.worker, r.amount, r.ocr_amount, finalAmt(r), r.category, r.ocr_category, finalCat(r), r.ocr_vendor, r.ocr_date, r.status, r.note]
    .map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(","));
  const blob = new Blob([head.join(",") + "\n" + lines.join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "expenses.csv"; a.click();
};

