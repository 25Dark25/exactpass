import { generatePassword, generatePassphrase, generateKey, decodeWordlist, parseWordlist } from "../src/generate.js";
import { estimate } from "../src/entropy.js";
import { ExactpassError, t } from "../src/i18n.js";

const $ = (id) => document.getElementById(id);
const SCALE = 288; // full scale of the ruler (bits)
let lang = new URLSearchParams(location.search).get("lang") === "es" ? "es" : "en";
let mode = "password", wordlist = null, listHash = "", listToken = 0, secret = "", masked = false, clipTimer;
let view = null;      // what the result area shows: { r, minBits, listHash } or { error }
let wlMsg = { key: "ui.wl.searching", params: {} };
const T = (key, params) => t(lang, key, params);
const msg = (e) => (e instanceof ExactpassError ? T(e.code, e.params) : e.message);

// Static hosting such as GitHub Pages cannot send "frame-ancestors 'none'" (serve.js does): refuse to run inside
// another site's frame, where a disguised overlay could make the user generate or copy a secret (clickjacking).
if (window.top !== window.self) {
  const p = document.createElement("p");
  p.textContent = T("ui.framed");
  document.body.replaceChildren(p);
  throw new Error("exactpass does not run inside a frame.");
}

const int = (id, errKey) => {
  // A number field holding text it cannot parse ("e", "12abc" in Firefox) reports value "": that is not "automatic".
  if ($(id).validity.badInput) throw new ExactpassError(errKey);
  const v = $(id).value.trim();
  if (v === "") return undefined;
  if (!/^\d+$/.test(v)) throw new ExactpassError(errKey);
  return Number(v);
};
const pos = (id, errKey) => {
  const v = $(id).value.trim();
  if (v === "") return undefined;
  const x = Number(v);
  if (!Number.isFinite(x) || x <= 0) throw new ExactpassError(errKey);
  return x;
};

function showSecret() {
  $("value").textContent = masked ? "•".repeat(Math.min(secret.length, 64)) : secret;
  $("toggle").textContent = T(masked ? "ui.show" : "ui.hide");
}

function render(r, minBits, hash) {
  secret = r.value; showSecret();
  const est = estimate(r.bits, { rate: pos("rate", "ui.err.rate"), qrate: pos("qrate", "ui.err.qrate"), lang });
  $("bits").textContent = r.bits.toFixed(2);
  $("fill").style.width = `${Math.min(r.bits / SCALE, 1) * 100}%`;
  $("minmark").style.left = `${Math.min(minBits / SCALE, 1) * 100}%`;
  $("ruler").setAttribute("aria-label", T("ui.ruler", { bits: r.bits.toFixed(1), min: minBits }));
  const detail = r.kind === "password" ? T("ui.d.password", { len: r.length, size: r.alphabetSize })
    : r.kind === "passphrase" ? T("ui.d.passphrase", { words: r.words, size: r.listSize, hash: hash.slice(0, 16) })
    : T("ui.d.key", { bytes: r.bytes });
  const rows = [
    [T("ui.s.composition"), detail],
    [T("ui.s.reference"), est.reference],
    [T("ui.s.classical"), T("ui.classical", { log: est.classicalLog2Guesses.toFixed(1), time: est.classicalTime, rate: est.classicalRate.toExponential(0) })],
    [T("ui.s.grover"), T("ui.grover", { log: est.groverLog2Iterations.toFixed(1) }) + (est.groverTime ? T("ui.grover_t", { time: est.groverTime }) : T("ui.grover_hint"))],
    ...r.warnings.map((c) => [T("ui.s.warning"), T(c)]),
  ];
  $("stats").replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dd.textContent = v;
    return [dt, dd];
  }));
  $("result").hidden = false; $("error").hidden = true;
}

function refreshView() {
  if (!view) return;
  if (view.error) {
    // render() may have written the secret before failing (e.g. on an invalid rate): remove it, not only hide it
    $("result").hidden = true; secret = ""; $("value").textContent = "";
    $("error").textContent = msg(view.error); $("error").hidden = false;
  } else {
    try { render(view.r, view.minBits, view.listHash); } catch (e) { view = { error: e }; refreshView(); }
  }
}

function clearResult() { view = null; secret = ""; $("value").textContent = ""; $("result").hidden = true; $("error").hidden = true; $("note").textContent = ""; }

function applyLang() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = T(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-ph]")) el.placeholder = T(el.dataset.i18nPh);
  for (const el of document.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", T(el.dataset.i18nLabel));
  $("lang").textContent = lang === "en" ? "ES" : "EN";
  $("lang").lang = lang === "en" ? "es" : "en";
  $("lang").setAttribute("aria-label", T("ui.lang_switch"));
  $("wlstatus").textContent = T(wlMsg.key, wlMsg.params);
  $("note").textContent = "";
  showSecret(); refreshView();
}

function setMode(m) {
  mode = m;
  for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === m));
  for (const p of ["password", "passphrase", "key"]) $(`panel-${p}`).hidden = p !== m;
  clearResult();
}

function generate() {
  clearResult();
  try {
    const minBits = Number($("minbits").value);
    let r;
    if (mode === "password") {
      r = generatePassword({
        length: int("length", "ui.err.length"), minBits,
        useLower: $("lower").checked, useUpper: $("upper").checked, useDigits: $("digits").checked, useSymbols: $("symbols").checked,
        excludeLookalikes: $("lookalikes").checked, requireEach: $("each").checked,
      });
    } else if (mode === "passphrase") {
      if (!wordlist) throw new ExactpassError("ui.wl.needed");
      r = generatePassphrase({ words: int("words", "ui.err.words"), minBits, separator: $("sep").value, capitalize: $("cap").checked, wordlist });
    } else {
      r = generateKey({ bytes: int("bytes", "ui.err.bytes"), format: $("fmt").value, minBits });
    }
    masked = false;
    view = { r, minBits, listHash }; // the hash of the list this result came from, even if another list is loaded later
  } catch (e) {
    view = { error: e };
  }
  refreshView();
}

function showWl(key, params = {}) { wlMsg = { key, params }; $("wlstatus").textContent = T(key, params); }

// Each load gets a token: a slower earlier load (the default list) cannot replace a list the user picked after it.
// A load that fails leaves no list, so nothing is generated from a list the user meant to replace.
async function loadList(getBuffer, name) {
  const token = ++listToken;
  wordlist = null;
  try {
    const buf = await getBuffer();
    const list = parseWordlist(decodeWordlist(new Uint8Array(buf))); // throws on bad encodings, duplicates and malformed entries
    if (list.length < 2) throw new ExactpassError("err.wordlist");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
    if (token !== listToken) return;
    listHash = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
    wordlist = list;
    showWl(name ? "ui.wl.loaded_file" : "ui.wl.loaded", { name, n: list.length, bits: Math.log2(list.length).toFixed(2), hash: listHash.slice(0, 16) });
  } catch (e) {
    if (token !== listToken) return;
    if (e instanceof ExactpassError) showWl(e.code, e.params); else showWl("ui.raw", { m: e.message });
  }
}

for (const b of document.querySelectorAll("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
$("gen").addEventListener("click", generate);
$("toggle").addEventListener("click", () => { masked = !masked; showSecret(); });
$("lang").addEventListener("click", () => { lang = lang === "en" ? "es" : "en"; applyLang(); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input:not([type=file]):not([type=checkbox])")) generate(); });

// Browsers may refuse a clipboard write that does not come from a click (Firefox and Safari always do; Chromium
// can refuse when the page is not focused). So the timed clear reports failure instead of claiming success,
// and the "Clear clipboard" button, which runs on a click, works everywhere.
async function clearClipboard() {
  clearTimeout(clipTimer);
  try {
    await navigator.clipboard.writeText("");
    $("note").textContent = T("ui.clip_cleared");
    $("clearclip").hidden = true;
  } catch {
    $("note").textContent = T("ui.clip_failed");
  }
}

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(secret);
    $("note").textContent = T("ui.copied");
    $("clearclip").hidden = false;
    clearTimeout(clipTimer);
    clipTimer = setTimeout(clearClipboard, 30000);
  } catch {
    $("note").textContent = T("ui.copy_blocked");
  }
});
$("clearclip").addEventListener("click", clearClipboard);

$("wl").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (f) loadList(() => f.arrayBuffer(), f.name);
});

applyLang();
loadList(() => fetch("wordlists/eff_large_wordlist.txt")
  .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new ExactpassError("ui.wl.missing")))));
