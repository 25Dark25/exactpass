import { randomBelow, systemSource } from "./rng.js";
import { countPasswords, log2Big } from "./entropy.js";
import { ExactpassError as E } from "./i18n.js";

export const GROUPS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};
const LOOKALIKES = new Set(Array.from("0O1lI|"));
const MAX_LEN = 512;
const MAX_WORDS = 64;
const MAX_ATTEMPTS = 100_000; // planPassword guarantees acceptance >= 0.1%: P(exhausting this) <= e^-100
const dedupe = (s) => [...new Set(Array.from(s))];
// Control/format characters and default-ignorable ones (variation selectors, Hangul fillers...): they render as nothing.
const INVISIBLE = /[\p{C}\p{Default_Ignorable_Code_Point}]/u;

// Characters that NFC can merge with the text before them: combining marks (composed or reordered) and the other
// second halves of canonical compositions (Hangul vowel and final jamo, Kirat Rai vowel signs...). At the start of a
// word or separator they would join the previous word, so different sequences could become the same text.
// Built once from this engine's own Unicode data, and only when a non-ASCII character needs it.
let composingSeconds;
function combinesWithPrevious(text) {
  const c = String.fromCodePoint(text.codePointAt(0));
  if (c < "\u0080") return false;
  if (/\p{M}/u.test(c)) return true;
  if (!composingSeconds) {
    composingSeconds = new Set();
    for (let cp = 0x80; cp <= 0x10ffff; cp++) {
      if (cp === 0xd800) cp = 0xe000; // skip surrogates
      const s = String.fromCodePoint(cp), d = s.normalize("NFD");
      if (d !== s) for (const x of Array.from(d).slice(1)) composingSeconds.add(x);
    }
  }
  return composingSeconds.has(c);
}

/** The threshold must be a finite number > 0: NaN/0/negative values would silently disable the main guarantee. */
export function assertMinBits(minBits) {
  if (typeof minBits !== "number" || !Number.isFinite(minBits) || minBits <= 0) throw new E("err.minbits");
  return minBits;
}

/** Disjoint character groups. The REAL alphabet size (after filters) is what counts for the entropy. */
export function buildGroups({ useLower = true, useUpper = true, useDigits = true, useSymbols = true, symbols = GROUPS.symbols, excludeLookalikes = false, alphabet } = {}) {
  const text = (x) => typeof x === "string" || Array.isArray(x);
  if (alphabet !== undefined && !text(alphabet)) throw new E("err.alphabet_entry");
  if (alphabet === undefined && useSymbols && !text(symbols)) throw new E("err.alphabet_entry");
  // Filter on the switches, not on the contents: an empty custom group must reach the err.group_empty check.
  const raw = alphabet !== undefined
    ? [dedupe(alphabet)]
    : [[useLower, GROUPS.lower], [useUpper, GROUPS.upper], [useDigits, GROUPS.digits], [useSymbols, symbols]].filter(([on]) => on).map(([, g]) => dedupe(g));
  const seen = new Set();
  const groups = raw.map((g) => g.filter((c) => {
    // An array can hold "ab" next to "a" and "b": different sequences would then join into the same string.
    if (typeof c !== "string" || Array.from(c).length !== 1) throw new E("err.alphabet_entry");
    if (/[\s\p{C}\p{M}]/u.test(c) || combinesWithPrevious(c)) throw new E("err.alphabet_chars");
    if (c.normalize("NFC") !== c) throw new E("err.alphabet_nfc"); // e.g. U+212B would look like U+00C5
    if (seen.has(c) || (excludeLookalikes && LOOKALIKES.has(c))) return false;
    seen.add(c);
    return true;
  }));
  if (groups.some((g) => g.length === 0)) throw new E("err.group_empty");
  if (groups.flat().length < 2) throw new E("err.alphabet_size");
  return groups;
}

export function planPassword(opts = {}) {
  const { length, requireEach = true } = opts;
  const minBits = assertMinBits(opts.minBits ?? 128);
  const groups = buildGroups(opts);
  const sizes = groups.map((g) => g.length);
  const need = requireEach ? groups.length : 1;
  const bitsFor = (L) => log2Big(countPasswords(sizes, L, requireEach));

  let L = length;
  if (L === undefined) { // shortest length that reaches minBits with the exact entropy
    L = need;
    while (bitsFor(L) < minBits) if (++L > MAX_LEN) throw new E("err.unreachable", { minBits, max: MAX_LEN });
  }
  if (!Number.isInteger(L) || L < need || L > MAX_LEN) throw new E("err.length", { min: need, max: MAX_LEN });

  const count = countPasswords(sizes, L, requireEach);
  const bits = log2Big(count);
  if (bits < minBits) throw new E("err.below_min", { bits: bits.toFixed(1), minBits });
  const total = BigInt(sizes.reduce((a, b) => a + b, 0)) ** BigInt(L);
  if (count * 1000n < total) throw new E("err.sparse");
  return { groups, length: L, bits, requireEach };
}

/** Uniform over the valid set: sample over the WHOLE alphabet and reject the entire string if it breaks the rule. */
export function sampleConstrained(groups, length, requireEach, source = systemSource) {
  const all = groups.flat();
  const sets = groups.map((g) => new Set(g));
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const chars = Array.from({ length }, () => all[randomBelow(all.length, source)]);
    if (!requireEach || sets.every((s) => chars.some((c) => s.has(c)))) return chars.join("");
  }
  throw new E("err.sampling");
}

export function generatePassword(opts = {}, source = systemSource) {
  const plan = planPassword(opts);
  return {
    kind: "password",
    value: sampleConstrained(plan.groups, plan.length, plan.requireEach, source),
    bits: plan.bits, length: plan.length, alphabetSize: plan.groups.flat().length, warnings: [],
  };
}

/** One entry of a word list (`line` is its 1-based position): the rules that keep n*log2(W) honest. */
function checkWord(word, line) {
  if (typeof word !== "string" || word === "") throw new E("err.wordlist_entry", { line }); // {} and "[object Object]"...
  if (/\s/u.test(word)) throw new E("err.wordlist_line", { line });
  if (INVISIBLE.test(word)) throw new E("err.wordlist_chars", { line });
  if (word.normalize("NFC") !== word) throw new E("err.wordlist_nfc", { line });
  if (combinesWithPrevious(word)) throw new E("err.wordlist_start", { line });
}

/**
 * Bytes of a word list file -> text. Only UTF-8 is accepted: a loose decoder turns every invalid byte into U+FFFD,
 * so a Latin-1 list would silently become words nobody can type. UTF-16 (PowerShell 5.1 writes it by default) gets
 * its own message.
 */
export function decodeWordlist(bytes) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff) || bytes.includes(0)) throw new E("err.wordlist_utf16");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new E("err.wordlist_encoding");
  }
}

/**
 * Accepts one word per line or the Diceware format "11111<TAB>word".
 * Rejects lines with several words, invisible or control characters and non-NFC text: entries that look the same
 * but are different strings would make the stated entropy higher than what a person can actually type.
 * Rejects duplicates (they lower the real entropy).
 */
export function parseWordlist(text) {
  const words = [];
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/\s+/);
    if (parts.length > 2 || (parts.length === 2 && !/^\d+$/.test(parts[0]))) throw new E("err.wordlist_line", { line: i + 1 });
    const word = parts.at(-1);
    checkWord(word, i + 1);
    words.push(word);
  });
  const dup = words.length - new Set(words).size;
  if (dup > 0) throw new E("err.duplicates", { n: dup });
  return words;
}

/**
 * Sardinas-Patterson: does every text built by concatenating elements of `code` split in exactly ONE way?
 * With code = words + separator, this means different word sequences give different strings
 * (the condition for n*log2(W) to be the exact entropy of the STRING and not just of the sequence).
 */
export function isUniquelyDecodable(code) {
  const C = new Set(code);
  if (C.size !== code.length || C.has("")) return false;
  const sorted = [...C].sort();
  const withPrefix = (p) => { // elements of C that start with p
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < p) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo; i < sorted.length && sorted[i].startsWith(p); i++) out.push(sorted[i]);
    return out;
  };
  // S(i+1) is the union of the successors of each element of S(i), so the code is uniquely decodable iff no dangling
  // suffix reachable from S1 is a code word. Visiting each suffix once is polynomial; iterating whole sets S1, S2, ...
  // until one repeats can take exponentially many steps (cycles of coprime lengths).
  const seen = new Set();
  const queue = [];
  const visit = (x) => { if (!seen.has(x)) { seen.add(x); queue.push(x); } };
  for (const v of C) for (let k = 1; k < v.length; k++) if (C.has(v.slice(0, k))) visit(v.slice(k)); // S1: u a proper prefix of v
  while (queue.length > 0) {
    const x = queue.pop();
    if (C.has(x)) return false;
    for (let k = 1; k < x.length; k++) if (C.has(x.slice(0, k))) visit(x.slice(k)); // c·w = x
    for (const c of withPrefix(x)) if (c.length > x.length) visit(c.slice(x.length)); // x·w = c
  }
  return true;
}

export function generatePassphrase({ words, minBits, separator = "-", capitalize = false, wordlist } = {}, source = systemSource) {
  const min = assertMinBits(minBits ?? 128);
  if (typeof separator !== "string") throw new E("err.separator_type");
  // It ends up inside the secret: a line break would split it on stdout, an invisible character could not be typed.
  if (INVISIBLE.test(separator) || /[\p{Zl}\p{Zp}]/u.test(separator)) throw new E("err.separator_chars");
  if (separator.normalize("NFC") !== separator) throw new E("err.separator_nfc");
  if (separator !== "" && combinesWithPrevious(separator)) throw new E("err.separator_start");
  if (!Array.isArray(wordlist) || wordlist.length < 2) throw new E("err.wordlist");
  wordlist.forEach((w, i) => checkWord(w, i + 1)); // API callers do not necessarily go through parseWordlist
  if (new Set(wordlist).size !== wordlist.length) throw new E("err.wordlist");
  // Deterministic, so it adds no entropy. The first code point, not the first UTF-16 unit: charAt(0) would split a
  // letter outside the BMP (Deseret, Osage, Adlam...) and leave it lowercase.
  const upperFirst = (w) => { const first = String.fromCodePoint(w.codePointAt(0)); return first.toUpperCase() + w.slice(first.length); };
  const forms = wordlist.map((w) => (capitalize ? upperFirst(w) : w));
  // Upper-casing can leave a non-NFC sequence (U+0390 -> U+0399 U+0308 U+0301) that looks like another word of the list.
  // These errors name the word: this function gets the parsed list, whose positions are not the lines of the file.
  const notNfc = forms.findIndex((f) => f.normalize("NFC") !== f);
  if (notNfc >= 0) throw new E("err.capitalize_nfc", { word: wordlist[notNfc] });
  const merging = forms.findIndex((f) => combinesWithPrevious(f));
  if (merging >= 0) throw new E("err.capitalize_start", { word: wordlist[merging] });
  if (new Set(forms).size !== forms.length) throw new E("err.capitalize_merge");
  const perWord = Math.log2(forms.length);
  const n = words ?? Math.ceil(min / perWord - 1e-9);
  if (words === undefined && n > MAX_WORDS) throw new E("err.words_unreachable", { minBits: min, max: MAX_WORDS, size: forms.length });
  if (!Number.isInteger(n) || n < 1 || n > MAX_WORDS) throw new E("err.words");
  const bits = n * perWord;
  if (bits < min - 1e-9) throw new E("err.words_below_min", { n, size: forms.length, bits: bits.toFixed(1), minBits: min });
  const exact = isUniquelyDecodable(forms.map((w) => w + separator));
  const value = Array.from({ length: n }, () => forms[randomBelow(forms.length, source)]).join(separator);
  return { kind: "passphrase", value, bits, words: n, listSize: forms.length, warnings: exact ? [] : ["warn.separator_ambiguous"] };
}

export function generateKey({ bytes = 32, format = "hex", minBits } = {}, source = systemSource) {
  const min = assertMinBits(minBits ?? 128);
  if (!Number.isInteger(bytes) || bytes < 1 || bytes > 1024) throw new E("err.bytes");
  if (bytes * 8 < min) throw new E("err.bytes_below_min", { bytes, bits: bytes * 8, minBits: min });
  const raw = source.randomBytes(bytes);
  if (raw.length !== bytes) throw new Error("The random source returned an unexpected length.");
  const b64 = () => { let bin = ""; for (const b of raw) bin += String.fromCharCode(b); return btoa(bin); };
  const encoders = {
    hex: () => Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join(""),
    base64: b64,
    base64url: () => b64().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  };
  // Own keys only: "constructor" or "toString" would otherwise return a constant value reported as `bytes * 8` bits.
  if (typeof format !== "string" || !Object.hasOwn(encoders, format)) throw new E("err.format");
  const enc = encoders[format];
  return { kind: "key", value: enc(), bits: bytes * 8, bytes, warnings: [] };
}
