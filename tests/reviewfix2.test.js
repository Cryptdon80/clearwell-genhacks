"use strict";
/* NoMask DeepSeek review fixes, 25 Dec 2026: screening reference
   ranges with units, calibration and lighting checklist before the
   scan frame, photo claim qualified as a screening estimate with a
   lab confirmation roadmap, disclaimer above the result. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("reviewfix2: screening ranges carry units and drive the verdict", () => {
  assert.equal(core.SCREENING_RANGES.ph.label, "6.5 to 8.5 pH units");
  assert.equal(core.SCREENING_RANGES.chlorine.label, "0.2 to 1.5 mg/L");
  assert.match(core.SCREENING_RANGES.note, /not a safety guarantee/);
  assert.match(core.SCREENING_RANGES.note, /screening estimate/);

  assert.equal(core.screeningRangePosition("ph", 6.4).position, "below");
  assert.equal(core.screeningRangePosition("ph", 6.5).position, "within");
  assert.equal(core.screeningRangePosition("ph", 8.5).position, "within");
  assert.equal(core.screeningRangePosition("ph", 8.6).position, "above");
  assert.equal(core.screeningRangePosition("chlorine", 0.1).position, "below");
  assert.equal(core.screeningRangePosition("chlorine", 0.2).position, "within");
  assert.equal(core.screeningRangePosition("chlorine", 1.5).position, "within");
  assert.equal(core.screeningRangePosition("chlorine", 1.6).position, "above");
  assert.equal(core.screeningRangePosition("ph", "x").ok, false);
  assert.match(core.screeningRangePosition("chlorine", 0).label, /0\.2 to 1\.5 mg\/L/);

  const good = core.evaluate({ ph: 7.2, chlorine: 0.5, confidence: 1 });
  assert.match(good.reason, /6\.5 to 8\.5 pH units/);
  assert.match(good.reason, /0\.2 to 1\.5 mg\/L/);
  const low = core.evaluate({ ph: 6.1, chlorine: 0.1, confidence: 1 });
  assert.match(low.reason, /below the screening reference range of 6\.5 to 8\.5 pH units/);
  assert.match(low.reason, /below the screening reference range of 0\.2 to 1\.5 mg\/L/);
  const high = core.evaluate({ ph: 8.8, chlorine: 2.0, confidence: 1 });
  assert.match(high.reason, /above the screening reference range of 6\.5 to 8\.5 pH units/);
  assert.match(high.reason, /above the screening reference range of 0\.2 to 1\.5 mg\/L/);
});

test("reviewfix2: ranges panel and lab roadmap sit on Home", () => {
  const html = read("index.html");
  assert.match(html, /id="screening-ranges"/);
  assert.match(html, /6\.5 to 8\.5 <small>pH units<\/small>/);
  assert.match(html, /0\.2 to 1\.5 <small>mg\/L<\/small>/);
  assert.match(html, /screening estimate/i);
  assert.match(html, /not a safety guarantee/);
  assert.match(html, /Lab confirmation roadmap/);
  assert.match(html, /Confirm with a certified lab/);
  assert.ok(html.indexOf('id="screening-ranges"') <
    html.indexOf('class="showcase"'), "ranges panel before showcase");
  assert.match(html, /within 6\.5 to 8\.5 pH units/);
  assert.match(html, /Screening reference range 6\.5 to 8\.5 pH units\. Enter 0 to 14 pH units\./);
  assert.match(html, /Screening reference range 0\.2 to 1\.5 mg\/L\. Enter 0 to 10 mg\/L\./);
});

test("reviewfix2: calibration and lighting checklist before the scan frame", () => {
  const html = read("index.html");
  assert.match(html, /id="capture-checklist"/);
  assert.match(html, /Calibration and lighting checklist, before you photograph/);
  assert.match(html, /Print the card at 100 percent/);
  assert.match(html, /measure the scale bar with a ruler\. It must read 50 mm/);
  assert.match(html, /bright, even, diffuse light/i);
  assert.match(html, /no direct flash/);
  assert.match(html, /Kill the glare/);
  assert.match(html, /Align inside the boxes/);
  assert.match(html, /Read at the bottle wait time/);
  assert.match(html, /corrects the photo for the light/);
  assert.ok(html.indexOf('id="capture-checklist"') <
    html.indexOf('class="scan-layout"'), "checklist before scan layout");
});

test("reviewfix2: disclaimer above result, result cards show ranges", () => {
  const html = read("index.html");
  const app = read("app.js");
  const resultSection = html.slice(html.indexOf('id="screen-result"'));
  assert.ok(resultSection.indexOf('id="result-disclaimer"') > -1);
  assert.ok(resultSection.indexOf('id="result-disclaimer"') <
    resultSection.indexOf('id="result-root"'),
    "disclaimer is above the result in the document");
  assert.match(resultSection, /Read this first\. Screening estimate only/);
  assert.match(resultSection, /6\.5 to 8\.5 pH units and 0\.2 to 1\.5 mg\/L/);
  assert.match(resultSection, /Lab confirmation roadmap/);
  assert.doesNotMatch(app, /result-root-disclaimer/,
    "render does not duplicate the static disclaimer");
  assert.match(app, /Screening estimate from strip photo/);
  assert.match(app, /Screening estimate from manual entry/);
  assert.match(app, /rangeLine\("ph", reading\.ph, unclear\)/);
  assert.match(app, /rangeLine\("chlorine", reading\.chlorine, unclear\)/);
  assert.match(app, /Screening reference range: <strong>/);
  assert.match(app, /reference 6\.5 to 8\.5 pH units/);
  assert.match(app, /reference 0\.2 to 1\.5 mg\/L/);
  assert.match(app, /pH units<\/small>/);
});

test("reviewfix2: no em dash, firebase wiring untouched", () => {
  for (const name of ["index.html", "app.js", "core.js", "reviewfix.css"]) {
    assert.doesNotMatch(read(name), /—/, name + " must not contain an em dash");
  }
  const html = read("index.html");
  assert.match(html, /<script src="firebase-config\.js"><\/script>/);
  assert.equal(fs.existsSync(path.join(root, "firebase-config.js")), false,
    "firebase-config.js stays outside the review copy and zip");
});
