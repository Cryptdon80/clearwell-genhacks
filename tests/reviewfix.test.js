"use strict";
/* Arena review fixes, 24 Dec 2026: prominent screening disclaimer,
   glare/alignment/lighting normalisation guidance, manual fallback,
   confidence interval display, history, JSON/text exports, offline
   localStorage persistence and reduced motion. White original kept. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("reviewfix: manual fallback validates and labels typed values", () => {
  const ok = core.manualReading({ ph: 7.2, chlorine: 0.5 });
  assert.equal(ok.ok, true);
  assert.equal(ok.reading.manual, true);
  assert.equal(ok.reading.method, "manual-entry");
  assert.equal(ok.reading.verdict.statusLabel, "Looks within strip range");
  assert.doesNotMatch(ok.reading.verdict.statusLabel, /safe/i);
  assert.match(ok.reading.uncertainty.label, /not checked against a photo/);
  const poor = core.manualReading({ ph: 5.3, chlorine: 0 });
  assert.equal(poor.reading.verdict.severity, "poor");
  for (const bad of [{ ph: 99, chlorine: 1 }, { ph: 7, chlorine: -1 },
                     { ph: "", chlorine: 1 }, {}]) {
    const out = core.manualReading(bad);
    assert.equal(out.ok, false);
    assert.match(out.note, /bottle/);
  }
});

test("reviewfix: confidence interval is a labelled screening band", () => {
  const photo = core.confidenceInterval({ ph: 7.2, chlorine: 0.5, confidence: 0.9 });
  assert.deepEqual(photo.phInterval, [7.0, 7.4]);
  assert.deepEqual(photo.chlorineIntervalMgL, [0.3, 0.7]);
  assert.match(photo.label, /Confidence interval display/);
  assert.match(photo.label, /not a lab confidence interval from field trials/);
  assert.match(photo.limit, /pH and free chlorine only, never proof/);
  const manual = core.confidenceInterval(
    { ph: 7.2, chlorine: 0.5, confidence: 0.6, manual: true });
  assert.deepEqual(manual.phInterval, [6.7, 7.7]);
  assert.ok(manual.phHalfWidth > photo.phHalfWidth);
  const low = core.confidenceInterval({ ph: 7.2, chlorine: 0.5, confidence: 40 });
  assert.ok(low.phHalfWidth > photo.phHalfWidth);
  assert.equal(core.confidenceInterval({}).ok, false);
});

test("reviewfix: history export JSON and text keep sample labels and limit", () => {
  const out = core.historyExport([
    { date: "2026-12-24T08:00:00.000Z", kind: "sample", sample: true,
      sourceLabel: "Sample strip: Old compound well", severity: "poor",
      statusLabel: "Treat and retest", ph: 5.3, chlorine: 0,
      confidencePercent: 88, phInterval: [5.1, 5.5],
      chlorineIntervalMgL: [0, 0.2] },
    { date: "2026-12-24T09:00:00.000Z", kind: "manual", sample: false,
      sourceLabel: "Manual entry from bottle chart (photo fallback)",
      severity: "good", statusLabel: "Looks within strip range",
      ph: 7.2, chlorine: 0.5, phInterval: [6.7, 7.7],
      chlorineIntervalMgL: [0, 1.0] }
  ], "2026-12-24T10:00:00.000Z");
  assert.equal(out.count, 2);
  const parsed = JSON.parse(out.jsonText);
  assert.equal(parsed.schema, "clearwell.history/1.0");
  assert.equal(parsed.entries[0].sampleLabel, "Sample data");
  assert.equal(parsed.entries[1].sampleLabel, "Your check");
  assert.match(parsed.limit, /never proof that water is safe/);
  assert.match(out.text, /Sample data/);
  assert.match(out.text, /interval 6\.7 to 7\.7/);
  assert.doesNotMatch(out.text + out.jsonText, /—/);
  const empty = core.historyExport([], "2026-12-24T10:00:00.000Z");
  assert.equal(empty.count, 0);
  assert.match(empty.text, /No history entries/);
});

test("reviewfix: surfaces carry disclaimer, guidance, manual, history, exports", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("reviewfix.css");
  assert.match(html, /reviewfix\.css/);
  assert.ok((html.match(/screening-disclaimer/g) || []).length >= 2);
  assert.match(html, /pH and free chlorine only\. Screening only, never proof that water is safe\./);
  assert.match(html, /id="scan-guidance"/);
  assert.match(html, /Glare, alignment and lighting normalisation/);
  assert.match(html, /Kill the glare/);
  assert.match(html, /Align inside the boxes/);
  assert.match(html, /How lighting normalisation works/);
  assert.match(html, /cannot rescue glare, shadow, blur or a cropped card/);
  assert.match(html, /id="manual-form"/);
  assert.match(html, /id="manual-ph"/);
  assert.match(html, /id="manual-chlorine"/);
  assert.match(html, /Photo failed\? Enter the pads by hand/);
  assert.match(html, /id="history-list"/);
  assert.match(html, /id="export-history-json"/);
  assert.match(html, /id="export-history-text"/);
  assert.match(html, /Your history on this device/);
  assert.match(app, /clearwell\.history\.v1/);
  assert.match(app, /clearwell\.last-result\.v1/);
  assert.match(app, /localStorage\.setItem\(HISTORY_KEY/);
  assert.match(app, /restoreLastResult\(\)/);
  assert.match(app, /core\.manualReading/);
  assert.match(app, /core\.confidenceInterval\(reading\)/);
  assert.match(app, /id="confidence-interval"|confidence-interval/);
  assert.match(app, /core\.historyExport\(loadHistory\(\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /transition: none/);
});

test("reviewfix: changed surfaces have no em dash and no email pill", () => {
  for (const name of ["index.html", "app.js", "core.js", "reviewfix.css"]) {
    const text = read(name);
    assert.doesNotMatch(text, /—/, name + " must not contain an em dash");
  }
  const html = read("index.html");
  assert.doesNotMatch(html, /Send email/);
  assert.doesNotMatch(html, /@gmail\.com/);
  assert.equal(fs.existsSync(path.join(root, "firebase-config.js")), false,
    "firebase-config.js stays outside the review copy and zip");
});
