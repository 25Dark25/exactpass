# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.0] - 2026-12-03

### Changed

- Web: the page no longer clears the clipboard 30 seconds after Copy. It cleared it whatever it held by then, so it could erase something copied afterwards. Copy now shows the Clear clipboard button, which clears it when you choose.
- Web: Hide stays on until you press Show, also for newly generated secrets.
- Web: the logo appears next to the name, with the same colours in light and dark mode and the same as the favicon, whose dark square is now the same dark grey as the dark mode background (`#1f1f1f`). The link preview image (`docs/social.png`, 1280 × 640, dark, replacing `docs/og.png`) shows the logo, a one-line description and the entropy ruler; it can also be used as the repository's social preview. The README screenshot shows the current page in dark mode, cropped below the entropy ruler.
- Web: dark mode uses the dark grey of VS Code's default dark theme (`#1f1f1f`) in place of near-black, with the other dark colours taken from the same theme where they keep enough contrast. The logo gets a thin outline there so its square stays visible.

## [0.2.0] - 2026-12-03

### Added

- npm package: `npx exactpass` or `npm install -g exactpass`. It contains the command-line tool, its core and the EFF word list; the web page and the tests stay in the repository.
- CLI: `passphrase` without `--wordlist` uses the included EFF list.
- Web: a description and a link preview (title, description and image) for search engines and for sites where the page's link is shared. The preview image is published on GitHub Pages as `docs/og.png`.

### Changed

- Web: new design. A single switch for the secret type, one row per option, the exact entropy as a large figure above the ruler with the minimum labelled on it, and the same look in light and dark mode. The file button uses the page language instead of the browser language, and the name of a loaded word list is shown. In Windows high contrast mode, the ruler, the selected type and the dropdown arrows stay visible, and form controls have borders with at least 3:1 contrast. Screen readers no longer read the secret aloud when it is generated or hidden. The generator itself is unchanged.

### Removed

- CI: macOS is no longer in the test matrix; the tests run on Linux and Windows with Node 22 and 24. GitHub's macOS runners often went unassigned for 15 minutes and then cancelled, failing the run without testing anything.

### Fixed

- Web: after loading another word list, switching the language showed the new list's SHA-256 next to a passphrase generated from the previous list.
- Web: the default word list, if it finished loading after a list picked with the file picker, replaced the picked list.
- Web: after a word list failed to load, Generate said to put `eff_large_wordlist.txt` in `wordlists/`, which is not possible on the published page. It now says that no list is loaded.
- Web: when reading a file picked with the file picker failed, the previous word list stayed in use.
- Passphrase `--capitalize` (and the web option): words starting with a letter outside the Basic Multilingual Plane, such as Deseret, Osage or Adlam, were left lowercase. Lists whose capitalized words now collide with other entries are rejected, as for any other list.
- Passphrase `--capitalize`: when a capitalized word is rejected, the error names the word. It used to give its position in the list as a line number, which was wrong for files with blank lines.
- Time estimates: a value that rounds up to the next unit is shown in that unit, for example "1.0 minutes" instead of "60.0 seconds", and "~1.0e+6 years" instead of "1000000.0 years".

## [0.1.6] - 2026-10-14

- Web page published on GitHub Pages (<https://25dark25.github.io/exactpass/>), the same page as `npm start`. A manual workflow publishes a release tag after running the tests on it, and writes a `release.txt` with the tag, the commit and the SHA-256 of every published file.
- Web: the page refuses to run inside another site's frame. GitHub Pages cannot send the `frame-ancestors 'none'` header that `serve.js` sends, so any site could otherwise embed the generator (clickjacking).
- The generator's output and entropy figures are unchanged.

## [0.1.5] - 2026-10-14

Fixes from a second review of 0.1.4. The generator's output and entropy figures are unchanged for every input that 0.1.4 accepted; the changes add rejections and fix the test suite.

- Tests: `npm test` failed in a terminal (one test compared a number that Node colors when `node --test` passes `FORCE_COLOR` to child processes). The test now prints plain text, CLI tests no longer inherit the terminal's color settings (Node 24 warns when `FORCE_COLOR` and `NO_COLOR` are both set), and CI runs with `FORCE_COLOR=1`.
- Tests: the 0.1.4 tests no longer need `wordlists/eff_large_wordlist.txt`; three of them failed without it. Look-alike and invisible characters in the test files are written as `\u` escapes.
- Word lists, separators and custom alphabets: an entry that starts with a character which merges with the text before it (a combining mark, a Hangul vowel or final jamo, a Kirat Rai vowel sign) is rejected. Such an entry joins the previous word, so different sequences could become the same text: from the list `e`, `é`, U+0301, 27 three-word passphrases were counted where only 26 exist.
- Web: the secret is removed from the page when showing the result fails (for example, with an invalid "guesses per second"); it used to stay in the hidden result area.
- API: `alphabet` or `symbols` that is not a string or an array is rejected with a project error instead of a `TypeError`; empty custom symbols are reported (`err.group_empty`) instead of silently dropping the symbol group.

## [0.1.4] - 2026-10-14

Fixes from a full audit of 0.1.3. The generator's output and entropy figures are unchanged for every input that 0.1.3 accepted correctly; the changes add rejections and fix messages.

- CLI/API: `--format constructor`, `toString` or `isPrototypeOf` (names inherited from `Object.prototype`) produced a constant value (`{}`, `[object Undefined]`, `false`) with exit code 0 and a report of 256 bits. Only `hex`, `base64` and `base64url` are accepted.
- API: `generatePassphrase` applies the same per-word checks as `parseWordlist` (non-empty strings, no whitespace, no invisible characters, NFC). Distinct objects, `1` next to `"1"` or NFC next to NFD forms used to pass and overstate the entropy. Alphabet and symbol arrays must contain single characters: `["ab", "a", "b"]` counted 27 strings of length 3 where only 26 exist.
- Passphrase separator: line breaks, control, invisible and non-NFC characters are rejected. A newline split the secret over several lines of stdout.
- Word lists: default-ignorable characters (variation selectors, grapheme joiner, Hangul fillers) are rejected, not only control and format characters. Files must be valid UTF-8: a Latin-1 list used to be accepted with U+FFFD in its words, and a UTF-16 list (PowerShell 5.1's default) failed with a misleading message.
- Passphrase `--capitalize`: lists whose capitalized words are not in NFC form are rejected. An entry such as `ΐx` became a sequence that looks like another entry (`Ϊ́x`) but counted as a different word. Capitalization itself is unchanged.
- Passphrase separator check (Sardinas–Patterson) runs in polynomial time. A 118-word list built for it took 86 s and 1.5 GB and then failed; it now takes milliseconds, with the same result for every list.
- CLI: without a mode, the usage goes to stderr, so `pw=$(exactpass)` no longer captures it; an unreachable passphrase minimum says so instead of blaming `--words`; `EXACTPASS_LANG` and `--lang` accept `es-ES`, `ES` or `es_ES.UTF-8`; modes such as `constructor` give the normal "Unknown mode" error.
- Server: port 80 works (browsers omit `:80` from the Host header); symbolic links are not followed, so only regular files are served.
- Web: text that a number field cannot parse is reported as an error instead of silently meaning "automatic".
- CI: actions pinned by commit SHA with Dependabot, one run per pull request commit, `persist-credentials: false`, job timeouts, and an `all-tests` job to require as a single check.

## [0.1.3] - 2026-10-12

Fixes from a full audit of 0.1.2. The generator's output and entropy figures are unchanged.

- Web: the timed clipboard clear no longer fails silently. Browsers can refuse it (Firefox and Safari always do outside a click); the page now reports it and adds a **Clear clipboard** button that works everywhere.
- Web: the secret is removed from the page when you switch mode or generate again, not only hidden.
- Web: a word list with fewer than 2 words is rejected instead of showing "-Infinity bits per word".
- Word lists: lines with several words are rejected instead of silently keeping the last one; words with invisible or control characters, or not in Unicode NFC form, are rejected (they could make the stated entropy higher than what can actually be typed).
- Custom symbols (API) must be in NFC form.
- CLI: errors from Node (missing file, unknown option) show their message instead of only an internal code; extra arguments and options that belong to another mode are rejected instead of ignored.
- Server: invalid ports are rejected with a clear message; port 0 used to start a server that answered 403 to everything. Only regular files are served from `wordlists/`.
- README (Spanish): the language button is labeled ES, not EN.

## [0.1.2] - 2026-10-01

Initial public release.

- Password, passphrase and binary key generation with exact entropy and a mandatory minimum (128 bits by default).
- Exact counting by inclusion–exclusion; uniform sampling by whole-string rejection; unbiased integer sampling by rejection.
- Web interface (strict CSP, no storage, no third-party requests) and command-line tool sharing one dependency-free core.
- English and Spanish in the web page, the CLI and all messages.
- Passphrase separator check (Sardinas–Patterson) with a warning when the entropy figure would only be an upper bound.
- Test suite, and CI on Linux, Windows and macOS with Node 22 and 24.
- Requires Node.js 22 or later.
- Releases are published as a zip with a detached OpenPGP signature and its SHA-256 in the release notes.

Versions 0.1.0 and 0.1.1 were pre-release tests in a repository that has since been replaced. They are not supported.

[Unreleased]: https://github.com/25Dark25/exactpass/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/25Dark25/exactpass/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/25Dark25/exactpass/compare/v0.1.6...v0.2.0
[0.1.6]: https://github.com/25Dark25/exactpass/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/25Dark25/exactpass/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/25Dark25/exactpass/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/25Dark25/exactpass/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/25Dark25/exactpass/releases/tag/v0.1.2
