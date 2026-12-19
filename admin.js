// Admin app - Project A only. Categories down the left, dates across the top.
const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const PROJECT = CONFIG.PROJECTS[0];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
let rows = [];
let ocrWorker = null;
let view = "daily";                       // daily | monthly
let cursor = new Date(); cursor.setDate(1); // selected month (daily) or year (monthly)

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => Math.round(Number(n || 0)).toLocaleString("en-US");
const finalAmt = (r) => Number(r.final_amount ?? r.amount);
const finalCat = (r) => r.final_category || r.category;
const counts = (r) => r.status !== "rejected";
const pad = (n) => String(n).padStart(2, "0");


// ---------- auth: username + password (hidden email behind the scenes) ----------
const toEmail = (u) => u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") + "@admin.expensetracker.app";
const loginErr = (t) => { $("loginMsg").className = "msg err"; $("loginMsg").textContent = t; };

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
  $("login").classList.add("hidden"); $("app").classList.remove("hidden"); $("logout").classList.remove("hidden");
  await load();
  readNewBills();
}

// ---------- data ----------
async function load() {
  $("status").textContent = "loading...";
  const { data, error } = await sb.from("expenses").select("*").eq("project", PROJECT).order("submitted_at", { ascending: false }).limit(5000);
  if (error) { $("status").textContent = "Error: " + error.message; return; }
  rows = data;
  await signPhotos();
  $("status").textContent = "";
  render();
}

async function signPhotos() {
  const paths = [...new Set(rows.flatMap((r) => r.photo_paths || []))];
  if (!paths.length) return;
  const { data } = await sb.storage.from(CONFIG.BUCKET).createSignedUrls(paths, 3600);
  const map = {}; (data || []).forEach((d) => (map[d.path] = d.signedUrl));
  rows.forEach((r) => (r._urls = (r.photo_paths || []).map((p) => map[p]).filter(Boolean)));
}

// ---------- period ----------
function inPeriod(r) {
  const d = new Date(r.submitted_at);
  return view === "daily"
    ? d.getFullYear() === cursor.getFullYear() && d.getMonth() === cursor.getMonth()
    : d.getFullYear() === cursor.getFullYear();
}
$("prev").onclick = () => { view === "daily" ? cursor.setMonth(cursor.getMonth() - 1) : cursor.setFullYear(cursor.getFullYear() - 1); render(); };
$("next").onclick = () => { view === "daily" ? cursor.setMonth(cursor.getMonth() + 1) : cursor.setFullYear(cursor.getFullYear() + 1); render(); };
$("vDaily").onclick = () => { view = "daily"; $("vDaily").className = "on"; $("vMonthly").className = ""; render(); };
$("vMonthly").onclick = () => { view = "monthly"; $("vMonthly").className = "on"; $("vDaily").className = ""; render(); };

// ---------- render ----------
function render() {
  const y = cursor.getFullYear(), m = cursor.getMonth();
  $("periodLabel").textContent = view === "daily" ? MONTHS[m] + " " + y : String(y);
  const list = rows.filter(inPeriod);
  const live = list.filter(counts);

  // columns: each day (daily) or each month (monthly) that has bills
  const keyOf = (r) => { const d = new Date(r.submitted_at); return view === "daily" ? d.getDate() : d.getMonth(); };
  const cols = view === "monthly" ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [...new Set(live.map(keyOf))].sort((a, b) => a - b);
  const colName = (k) => (view === "daily" ? pad(k) + " " + MONTHS[m] : MONTHS[k]);
  const grid = {}; CONFIG.CATEGORIES.forEach((c) => (grid[c] = {}));
  live.forEach((r) => { const c = grid[finalCat(r)] ? finalCat(r) : "Others"; const k = keyOf(r); grid[c][k] = (grid[c][k] || 0) + finalAmt(r); });

  const cell = (v, cls = "") => `<td class="${cls}${v ? "" : " zero"}">${v ? money(v) : "-"}</td>`;
  const totLabel = view === "daily" ? "Month total" : "Year total";  // pinned on the right
  let h = `<tr><th>Category</th>${cols.map((k) => `<th>${colName(k)}</th>`).join("")}<th class="tot">${totLabel}</th></tr>`;
  const colTot = {}; let grand = 0;
  CONFIG.CATEGORIES.forEach((c) => {
    let t = 0;
    h += `<tr><td>${c}</td>` + cols.map((k) => { const v = grid[c][k] || 0; t += v; colTot[k] = (colTot[k] || 0) + v; return cell(v); }).join("") + cell(t, "tot") + "</tr>";
    grand += t;
  });
  h += `<tr class="sum"><td>Total</td>${cols.map((k) => cell(colTot[k])).join("")}${cell(grand, "tot")}</tr>`;
  $("pivot").innerHTML = h;

  $("kTotal").textContent = money(grand);
  $("kBills").textContent = live.length;
  $("kReview").textContent = list.filter((r) => r.status === "new" || r.status === "analyzed").length;

  // demo data: show the clean-up button only while demo bills exist
  const demo = rows.filter((r) => r.worker === "demo").length;
  $("clearDemo").textContent = `Delete demo data (${demo} bills)`;
  $("clearDemo").classList.toggle("hidden", !demo);

  // bill cards
  if (!list.length) { $("bills").innerHTML = '<div class="card empty">No bills in this period</div>'; return; }
  $("bills").innerHTML = list.map((r) => {
    const d = new Date(r.submitted_at);
    const time = `${pad(d.getDate())} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const c = check(r);
    const badge = r.status === "approved" ? '<span class="badge b-approved">Approved</span>'
      : r.status === "rejected" ? '<span class="badge b-rejected">Rejected</span>' : "";
    const cat = `<select data-id="${r.id}" class="catSel">` + CONFIG.CATEGORIES.map((x) => `<option ${x === finalCat(r) ? "selected" : ""}>${x}</option>`).join("") + "</select>";
    const ap = `<button class="ap act" data-a="approve" data-id="${r.id}">Approve</button>`;
    const rj = `<button class="rj act" data-a="reject" data-id="${r.id}">Reject</button>`;
    const acts = r.status === "approved" ? rj : r.status === "rejected" ? ap : ap + rj;
    const ph = (r._urls || [])[0];
    return `<div class="card bill ${r.status}">
      <div class="b1">
        ${ph ? `<img class="thumb1" src="${ph}" data-all="${(r._urls || []).join("|")}" alt="bill">` : '<div class="thumb1"></div>'}
        <div class="b1m"><div class="amt">${money(r.amount)} <span>AED</span></div><div class="when">${time}${(r._urls || []).length > 1 ? " · " + r._urls.length + " photos" : ""}</div></div>
        ${badge}
      </div>
      <div class="cmt ${c.tone}">${c.note}</div>
      <div class="b3">${cat}${acts}</div>
    </div>`;
  }).join("");
}

// ---------- compare entered amount with what was read from the bill ----------
function check(r) {
  if (r.status === "new") return { note: "Reading the bill...", tone: "" };
  if (r.ocr_amount == null) return { note: "Bill total not readable", tone: "warn" };
  const diff = r.ocr_amount - r.amount;
  if (Math.round(r.ocr_amount) === Math.round(r.amount)) return { note: "&#10003; Matches the bill", tone: "good" };
  if (Math.abs(diff) / r.amount > 0.10) return { note: "Bill not clear - check the photo", tone: "warn" };
  return { note: `&#9888; Bill shows ${money(r.ocr_amount)} (${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"})`, tone: "warn" };
}

// full-size photo; tap the photo to see the next page
let viewerList = [], viewerIdx = 0;
function openViewer(list) { viewerList = list; viewerIdx = 0; $("viewerImg").src = list[0]; $("viewer").classList.remove("hidden"); }

$("clearDemo").onclick = async () => {
  if (!confirm("Delete all demo bills? Real bills are not touched.")) return;
  $("clearDemo").disabled = true; $("clearDemo").textContent = "Deleting...";
  const { error } = await sb.from("expenses").delete().eq("worker", "demo");
  $("clearDemo").disabled = false;
  if (error) { alert(error.message); return; }
  rows = rows.filter((r) => r.worker !== "demo"); render();
};

// ---------- actions ----------
document.addEventListener("click", async (e) => {
  const t = e.target;
  if (t.tagName === "IMG" && t.dataset.all) { openViewer(t.dataset.all.split("|")); return; }
  if (t.id === "closeViewer") { $("viewer").classList.add("hidden"); return; }
  if (t.id === "viewerImg" && viewerList.length > 1) { viewerIdx = (viewerIdx + 1) % viewerList.length; $("viewerImg").src = viewerList[viewerIdx]; return; }
  if (!t.classList.contains("act")) return;
  const r = rows.find((x) => String(x.id) === t.dataset.id);
  if (t.dataset.a === "approve") await save(r, { status: "approved", final_category: finalCat(r), final_amount: r.amount });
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

// ---------- automatic bill reading (runs in the background) ----------
async function analyze(r) {
  if (!r._urls || !r._urls.length) return;
  if (!ocrWorker) ocrWorker = await Tesseract.createWorker("eng");
  let text = "";
  for (const u of r._urls) { const { data } = await ocrWorker.recognize(u); text += data.text + "\n"; }
  const p = BillParser.parseBill(text);
  const patch = { ocr_text: text.slice(0, 5000), ocr_amount: p.amount, ocr_vendor: p.vendor, ocr_date: p.date, ocr_category: p.category, status: r.status === "new" ? "analyzed" : r.status };
  const { error } = await sb.from("expenses").update(patch).eq("id", r.id);
  if (!error) Object.assign(r, patch);
}
async function readNewBills() {
  const todo = rows.filter((r) => r.status === "new");
  for (let i = 0; i < todo.length; i++) {
    $("status").textContent = `reading bills ${i + 1}/${todo.length}...`;
    try { await analyze(todo[i]); } catch (e) {}
    render();
  }
  $("status").textContent = "";
}

// ---------- export ----------
if ($("csv")) $("csv").onclick = () => {
  const list = rows.filter(inPeriod);
  const head = ["date", "time", "category", "amount_aed", "amount_on_bill", "vendor", "status", "phone"];
  const lines = list.map((r) => { const d = new Date(r.submitted_at); return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`, finalCat(r), finalAmt(r), r.ocr_amount, r.ocr_vendor, r.status, r.worker]
    .map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(","); });
  const blob = new Blob([head.join(",") + "\n" + lines.join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `expenses-${$("periodLabel").textContent.replace(" ", "-")}.csv`; a.click();
};
