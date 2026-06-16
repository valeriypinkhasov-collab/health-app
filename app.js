// Health Log PWA — feeds the existing "HEALTH LOG email" pipeline.
// v1: composes a HEALTH LOG email to yourself; desktop morning task ingests it.

// Your email is stored on THIS device only (localStorage) — never in the app's
// public source. Asked once on first send; change it via the date line up top.
function getEmail() {
  let e = localStorage.getItem("selfEmail");
  if (!e) {
    e = prompt("Where should your HEALTH LOG emails go?\n(your own email address)");
    if (e && e.includes("@")) { e = e.trim(); localStorage.setItem("selfEmail", e); }
    else { e = null; }
  }
  return e;
}

const $ = (sel) => document.querySelector(sel);
const home = $("#home");
const formSec = $("#form");
const formCard = $("#formCard");
const toast = $("#toast");

function todayShort() {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function todayLong() {
  return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}
$("#dateline").textContent = todayLong();
// Tap the date to set/change the destination email.
$("#dateline").onclick = () => {
  const cur = localStorage.getItem("selfEmail") || "";
  const e = prompt("Send HEALTH LOG emails to:", cur);
  if (e && e.includes("@")) { localStorage.setItem("selfEmail", e.trim()); showToast("Saved"); }
};
$("#dateline").style.cursor = "pointer";

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 1800);
}

// Build a mailto: link that opens the Mail composer pre-filled.
function sendLogEmail(bodyLines) {
  const to = getEmail();
  if (!to) return showToast("Set your email first");
  const subject = `HEALTH LOG ${todayShort()}`;
  const body = bodyLines.filter(Boolean).join("\n");
  // Open the GMAIL APP specifically — never the iOS default mail app
  // (which may be a work/Outlook account). This forces Gmail.
  const gmail = `googlegmail:///co?to=${encodeURIComponent(to)}`
    + `&subject=${encodeURIComponent(subject)}`
    + `&body=${encodeURIComponent(body)}`;
  showToast("Opening Gmail…");
  window.location.href = gmail;
}

// ---- Vault upload (GitHub private inbox repo) --------------------------
// Token + repo are stored on THIS device only. Token is fine-grained,
// scoped to the inbox repo alone — never touches anything else.
function getVaultCfg() {
  const token = localStorage.getItem("ghToken");
  const repo = localStorage.getItem("ghRepo"); // "owner/name"
  return token && repo ? { token, repo } : null;
}
function setupVault() {
  const repo = prompt("Inbox repo (owner/name):",
    localStorage.getItem("ghRepo") || "valeriypinkhasov-collab/health-inbox");
  if (!repo) return;
  const token = prompt("Paste your fine-grained token\n(stored only on this phone, never uploaded):", "");
  if (!token) return;
  localStorage.setItem("ghRepo", repo.trim());
  localStorage.setItem("ghToken", token.trim());
  renderVaultStatus();
  showToast("Vault upload connected ✓");
}
function renderVaultStatus() {
  const cfg = getVaultCfg();
  const dot = document.getElementById("vaultDot");
  const status = document.getElementById("vaultStatus");
  const btn = document.getElementById("vaultBtn");
  if (!dot) return;
  if (cfg) {
    dot.style.color = "var(--accent)";
    status.innerHTML = `Connected to <b>${cfg.repo}</b> — photos/PDFs upload straight to your vault inbox.`;
    btn.textContent = "Reconnect / change token";
  } else {
    dot.style.color = "var(--muted)";
    status.textContent = "Not connected — photos/PDFs use the share sheet.";
    btn.textContent = "Connect vault upload";
  }
}
function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(",")[1]); // strip data: prefix
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}
async function ghPut(cfg, path, contentB64, message) {
  const url = `https://api.github.com/repos/${cfg.repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ message, content: contentB64 }),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 140)}`);
  return res.json();
}
// Upload a file to inbox/. kind = "food" | "lab". Optional typed note saved alongside.
async function uploadToInbox(file, kind, note) {
  const cfg = getVaultCfg();
  if (!cfg) return false; // caller falls back to share sheet
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19); // 2026-06-15T14-30-00
  const safe = file.name.replace(/[^\w.\-]/g, "_");
  showToast("Uploading to vault…");
  await ghPut(cfg, `inbox/${ts}__${kind}__${safe}`, await fileToBase64(file), `capture: ${kind} ${ts}`);
  if (note && note.trim()) {
    const noteB64 = btoa(unescape(encodeURIComponent(note.trim())));
    await ghPut(cfg, `inbox/${ts}__${kind}.txt`, noteB64, `note: ${kind} ${ts}`);
  }
  showToast("Saved to vault ✓");
  return true;
}

// Try the native share sheet for files (photo / PDF). Falls back gracefully.
async function shareFiles(files, text) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try {
      await navigator.share({ files, text, title: `HEALTH LOG ${todayShort()}` });
      return true;
    } catch (e) { /* user cancelled */ return false; }
  }
  return false;
}

function goHome() {
  formSec.classList.add("hidden");
  home.classList.remove("hidden");
  formCard.innerHTML = "";
}
function openForm(html) {
  home.classList.add("hidden");
  formSec.classList.remove("hidden");
  formCard.innerHTML = html;
  window.scrollTo(0, 0);
}

// ---- Forms -------------------------------------------------------------

const forms = {
  weight() {
    openForm(`
      <div class="field">
        <label>Fasted weight (lb)</label>
        <input type="number" inputmode="decimal" id="w" placeholder="184" autofocus />
      </div>
      <div class="field">
        <label>Note (optional)</label>
        <input type="text" id="wn" placeholder="after bathroom, before food" />
      </div>
      <button class="btn btn-primary" id="send">Send weigh-in →</button>
      <div class="preview" id="pv"></div>
    `);
    const upd = () => {
      const w = $("#w").value.trim();
      $("#pv").textContent = w ? `HEALTH LOG ${todayShort()}\nweigh-in: ${w}${$("#wn").value.trim() ? " (" + $("#wn").value.trim() + ")" : ""}` : "";
    };
    $("#w").oninput = upd; $("#wn").oninput = upd;
    $("#send").onclick = () => {
      const w = $("#w").value.trim();
      if (!w) return showToast("Enter a weight");
      const note = $("#wn").value.trim();
      sendLogEmail([`weigh-in: ${w}${note ? " (" + note + ")" : ""}`]);
    };
  },

  food() {
    openForm(`
      <div class="field">
        <label>What did you eat?</label>
        <textarea id="f" placeholder="chicken + rice x2, protein shake, 2 eggs, banana" autofocus></textarea>
      </div>
      <button class="btn btn-ghost" id="photo">📷 Add a food photo instead</button>
      <input type="file" id="filePhoto" accept="image/*" capture="environment" class="hidden" />
      <div class="filelist" id="fl"></div>
      <button class="btn btn-primary" id="send" style="margin-top:14px">Send food →</button>
      <div class="preview" id="pv"></div>
    `);
    const upd = () => {
      const f = $("#f").value.trim();
      $("#pv").textContent = f ? `HEALTH LOG ${todayShort()}\nfood: ${f}` : "";
    };
    $("#f").oninput = upd;
    $("#photo").onclick = () => $("#filePhoto").click();
    $("#filePhoto").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      $("#fl").textContent = `📎 ${file.name}`;
      const note = $("#f").value.trim();
      try {
        if (await uploadToInbox(file, "food", note)) { $("#fl").textContent = `✓ ${file.name} → vault`; return; }
      } catch (err) { showToast("Upload failed — using share"); }
      // Fallback when vault isn't connected (or upload failed)
      const ok = await shareFiles([file], `HEALTH LOG ${todayShort()}\nfood photo${note ? ": " + note : ""}`);
      if (!ok) showToast("Hold the photo → Share → Mail");
    };
    $("#send").onclick = () => {
      const f = $("#f").value.trim();
      if (!f) return showToast("Describe the food or add a photo");
      sendLogEmail([`food: ${f}`]);
    };
  },

  feel() {
    openForm(`
      <div class="field">
        <label>Trained today?</label>
        <div class="row" id="trainRow">
          <div class="chip" data-v="Muay Thai">Muay Thai</div>
          <div class="chip" data-v="lift">Lift</div>
          <div class="chip" data-v="lift + MT">Both</div>
          <div class="chip" data-v="rest">Rest</div>
        </div>
      </div>
      <div class="field">
        <label>Energy</label>
        <div class="row" id="enRow">
          ${[1,2,3,4,5].map(n => `<div class="chip" data-v="${n}">${n}</div>`).join("")}
        </div>
      </div>
      <div class="field">
        <label>How you feel (one-liner)</label>
        <textarea id="note" placeholder="felt flat, slept poorly, sore from MT"></textarea>
      </div>
      <button class="btn btn-primary" id="send">Send check-in →</button>
      <div class="preview" id="pv"></div>
    `);
    let trained = "", energy = "";
    const upd = () => {
      const lines = [];
      if (trained) lines.push(`trained: ${trained}`);
      if (energy) lines.push(`energy: ${energy}/5`);
      const n = $("#note").value.trim(); if (n) lines.push(n);
      $("#pv").textContent = lines.length ? `HEALTH LOG ${todayShort()}\n` + lines.join("\n") : "";
    };
    const wire = (rowSel, set) => $(rowSel).querySelectorAll(".chip").forEach(c => c.onclick = () => {
      $(rowSel).querySelectorAll(".chip").forEach(x => x.classList.remove("on"));
      c.classList.add("on"); set(c.dataset.v); upd();
    });
    wire("#trainRow", v => trained = v);
    wire("#enRow", v => energy = v);
    $("#note").oninput = upd;
    $("#send").onclick = () => {
      const lines = [];
      if (trained) lines.push(`trained: ${trained}`);
      if (energy) lines.push(`energy: ${energy}/5`);
      const n = $("#note").value.trim(); if (n) lines.push(n);
      if (!lines.length) return showToast("Add something first");
      sendLogEmail(lines);
    };
  },

  lab() {
    openForm(`
      <div class="field">
        <label>Bloodwork PDF</label>
        <div class="sub">${getVaultCfg() ? "Uploads straight to your vault inbox — no email, no attachments." : "Vault not connected yet — will use the share sheet → Mail. Connect vault upload on the home screen for one-tap."}</div>
      </div>
      <button class="btn btn-primary" id="pick">📄 Choose lab PDF</button>
      <input type="file" id="filePdf" accept="application/pdf,image/*" class="hidden" />
      <div class="filelist" id="fl"></div>
    `);
    $("#pick").onclick = () => $("#filePdf").click();
    $("#filePdf").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      $("#fl").textContent = `📎 ${file.name}`;
      try {
        if (await uploadToInbox(file, "lab", "")) { $("#fl").textContent = `✓ ${file.name} → vault`; return; }
      } catch (err) { showToast("Upload failed — using share"); }
      const ok = await shareFiles([file], `HEALTH LOG ${todayShort()}\nlab pdf attached`);
      if (!ok) showToast("Use Share → Mail to send it");
    };
  },

  full() {
    openForm(`
      <div class="field">
        <label>Weight (lb) — optional</label>
        <input type="number" inputmode="decimal" id="w" placeholder="leave blank if not weighing" />
      </div>
      <div class="field">
        <label>Food (yesterday)</label>
        <textarea id="f" placeholder="chicken + rice x2, protein shake, 2 eggs"></textarea>
      </div>
      <div class="field">
        <label>Trained?</label>
        <input type="text" id="t" placeholder="Muay Thai / lift + MT / rest" />
      </div>
      <div class="field">
        <label>Whoop (optional)</label>
        <input type="text" id="wh" placeholder="recovery 61, RHR 73, HRV 24" />
      </div>
      <div class="field">
        <label>One-liner — energy / sleep / how you feel</label>
        <textarea id="note" placeholder="slept 7h, good energy, legs sore"></textarea>
      </div>
      <button class="btn btn-primary" id="send">Send full log →</button>
      <div class="preview" id="pv"></div>
    `);
    const build = () => {
      const lines = [];
      const w = $("#w").value.trim(); if (w) lines.push(`weigh-in: ${w}`);
      const f = $("#f").value.trim(); if (f) lines.push(`food: ${f}`);
      const t = $("#t").value.trim(); if (t) lines.push(`trained: ${t}`);
      const wh = $("#wh").value.trim(); if (wh) lines.push(wh);
      const n = $("#note").value.trim(); if (n) lines.push(n);
      return lines;
    };
    const upd = () => {
      const l = build();
      $("#pv").textContent = l.length ? `HEALTH LOG ${todayShort()}\n` + l.join("\n") : "";
    };
    formCard.querySelectorAll("input,textarea").forEach(el => el.oninput = upd);
    $("#send").onclick = () => {
      const l = build();
      if (!l.length) return showToast("Fill at least one field");
      sendLogEmail(l);
    };
  },
};

document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => forms[b.dataset.go]());
$("#back").onclick = goHome;
$("#vaultBtn").onclick = setupVault;
renderVaultStatus();

// Register service worker for offline / installable PWA.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
