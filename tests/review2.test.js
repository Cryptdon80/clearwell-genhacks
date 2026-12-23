"use strict";
/* Second Arena review fixes: synthetic illuminant benchmark with
   deltaE and TP/FP, calibration specification, structured JSON lab
   handoff with chain of custody, and print integrity. The benchmark
   is synthetic by design and must never read as field accuracy. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

function poorInput(extra = {}) {
  const tint = [0.88, 0.9, 0.94];
  const apply = (rgb) => rgb.map((c, i) => Math.min(255, Math.round(c * tint[i])));
  return {
    reading: core.readStrip({
      white: apply([245, 245, 245]),
      black: apply([35, 35, 35]),
      ph: apply(core.colourForValue(core.PH_SCALE, 5.3)),
      chlorine: apply(core.colourForValue(core.CHLORINE_SCALE, 0)),
      variance: 6
    }),
    sourceLabel: "Sample strip: Old compound well",
    sourceType: "Well",
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z",
    location: { lat: 6.5243793, lng: 3.3792057 },
    ...extra
  };
}

test("deltaE is CIEDE2000 against a published test pair", () => {
  const value = core.deltaE2000Lab(
    [50, 2.6772, -79.7751],
    [50, 0, -82.7485]
  );
  assert.ok(Math.abs(value - 2.0425) < 0.001, "deltaE was " + value);
  assert.equal(core.deltaE([245, 245, 245], [245, 245, 245]), 0);
  assert.ok(core.deltaE([0, 0, 0], [255, 255, 255]) > 50);
});

test("synthetic illuminant benchmark reports deltaE, TP, FP and refusals honestly", () => {
  const bench = core.syntheticBenchmark();
  assert.equal(bench.synthetic, true);
  assert.equal(bench.fieldAccuracy, false);
  assert.match(bench.label, /Synthetic illuminant benchmark/);
  assert.match(bench.label, /not field accuracy/);
  assert.match(bench.label, /never proof that water is safe/);
  assert.deepEqual(bench.screenedParameters, ["pH", "free chlorine"]);
  assert.ok(bench.illuminants.length >= 6);
  assert.equal(bench.overall.cases, 336);
  assert.equal(bench.overall.accepted + bench.overall.refused, bench.overall.cases);

  const c = bench.overall.confusion;
  assert.equal(c.tp + c.fp + c.tn + c.fn, bench.overall.accepted);
  assert.ok(c.tp > 0 && c.tn > 0);
  assert.ok("fp" in c && "fn" in c);
  assert.ok(bench.overall.deltaEAfter.mean < bench.overall.deltaEBefore.mean);
  assert.ok(bench.overall.deltaEAfter.p95 >= bench.overall.deltaEAfter.median);
  assert.ok(bench.overall.phMae >= 0 && bench.overall.chlorineMaeMgL >= 0);
  assert.ok(bench.overall.precision >= 0 && bench.overall.precision <= 1);
  assert.ok(bench.overall.recall >= 0 && bench.overall.recall <= 1);
  assert.ok(bench.overall.falsePositiveRate >= 0 && bench.overall.falsePositiveRate <= 1);

  const veryDim = bench.illuminants.find((i) => i.id === "very-dim");
  assert.equal(veryDim.accepted, 0);
  assert.equal(veryDim.refused, veryDim.cases);
  assert.equal(veryDim.deltaEAfter.mean, null);
  const warm = bench.illuminants.find((i) => i.id === "warm-tungsten");
  assert.ok(warm.deltaEAfter.mean < warm.deltaEBefore.mean);

  assert.deepEqual(core.syntheticBenchmark().overall, bench.overall);
  assert.doesNotMatch(bench.method + bench.disclaimer, /field accuracy of|accurate in the field|safe to drink/i);
});

test("calibration specification matches the anchor gate and print scale", () => {
  const spec = core.calibrationSpec();
  assert.equal(spec.version, "clearwell-calibration/1.0");
  assert.deepEqual(spec.anchors.white.rgb, core.ANCHOR_TARGETS.white);
  assert.deepEqual(spec.anchors.black.rgb, core.ANCHOR_TARGETS.black);
  assert.deepEqual(spec.geometry.frameRegions, core.REGIONS);
  assert.equal(spec.geometry.patchMm, 24);
  assert.equal(spec.geometry.scaleCheckMm, 50);
  assert.match(spec.print.scale, /100 percent actual size/);
  assert.match(spec.print.scaleCheck, /50 mm/);
  assert.match(spec.print.paper, /Matte/);
  assert.match(spec.print.colour, /not certified/);
  assert.equal(spec.acceptance.fail.whiteMeanBelow, 80);
  assert.equal(spec.acceptance.fail.contrastBelow, 50);
  assert.equal(spec.acceptance.fail.blackMeanAbove, 120);
  assert.equal(spec.acceptance.fail.colourCastAbove, 115);
  assert.deepEqual(spec.acceptance.gainClamp, [0.62, 1.7]);
  assert.equal(spec.acceptance.uncertainty.pass.ph, 0.2);
  assert.equal(spec.acceptance.uncertainty.warn.ph, 0.4);
  assert.equal(spec.acceptance.uncertainty.fail, null);
  assert.match(spec.limits.join(" "), /does not calibrate the strip chemistry/);
  assert.match(spec.limits.join(" "), /before any accuracy claim/);

  spec.anchors.white.rgb[0] = 1;
  assert.equal(core.calibrationSpec().anchors.white.rgb[0], 245);

  const print = core.printSpec();
  assert.equal(print.page, "A4");
  assert.equal(print.scalePercent, 100);
  assert.equal(print.scaleCheckMm, 50);
  assert.match(print.checks.join(" "), /integrity checksum on paper must match/);
});

test("structured JSON lab handoff carries custody chain and verifies", () => {
  const sheet = core.labHandoff(poorInput({
    collectorRole: "School caretaker",
    custodyEvents: [{
      type: "handed-to-caretaker",
      status: "complete",
      at: "2026-12-23T09:00:00.000Z",
      actorRole: "Parent",
      location: "School gate area 6.5243793, 3.3792057",
      note: "Sealed sample bottle handed over. Contact parent@example.com"
    }]
  }));
  const json = sheet.json;
  assert.equal(json.schemaVersion, "clearwell.lab-handoff/1.0");
  assert.equal(json.screeningOnly, true);
  assert.equal(json.notLabResult, true);
  assert.equal(json.neverProofSafe, true);
  assert.deepEqual(json.screening.screenedParameters, ["pH", "free chlorine"]);
  assert.ok(json.screening.parameters.ph.value < 6.5);
  assert.equal(json.screening.parameters.freeChlorine.unit, "mg/L");
  assert.equal(json.calibration.specVersion, "clearwell-calibration/1.0");
  assert.deepEqual(json.sample.roundedLocation, {
    lat: 6.52, lng: 3.38, precision: "area only, about 1 km"
  });
  assert.doesNotMatch(sheet.jsonText, /6\.5243793|3\.3792057|parent@example\.com/);
  assert.equal(JSON.parse(sheet.jsonText).proof.receiptCode, sheet.receiptCode);
  assert.match(sheet.jsonFileName, /^clearwell-lab-handoff-cw-[a-z0-9-]+\.json$/);
  assert.equal(core.labHandoffJson(poorInput()).schemaVersion, json.schemaVersion);
  assert.equal(JSON.parse(core.labHandoffJsonText(poorInput())).screeningOnly, true);

  const custody = json.chainOfCustody;
  assert.deepEqual(custody.map((e) => e.type), [
    "screened", "handoff-prepared", "handed-to-caretaker",
    "lab-received", "lab-result-linked"
  ]);
  assert.equal(custody[0].actorRole, "School caretaker");
  assert.equal(custody[3].status, "pending");
  assert.equal(custody[3].at, null);
  assert.deepEqual(custody[3].fieldsToComplete, [
    "receivedAt", "labName", "sampleId", "conditionOnArrival"
  ]);
  assert.equal(custody[4].status, "pending");
  assert.equal(custody[0].previousHash, "GENESIS");
  for (let i = 1; i < custody.length; i++) {
    assert.equal(custody[i].previousHash, custody[i - 1].eventHash);
    assert.equal(custody[i].sequence, i + 1);
  }
  assert.equal(core.verifyLabHandoffJson(json), true);

  const tamperedValue = JSON.parse(sheet.jsonText);
  tamperedValue.screening.parameters.ph.value = 7.2;
  assert.equal(core.verifyLabHandoffJson(tamperedValue), false);
  const tamperedCustody = JSON.parse(sheet.jsonText);
  tamperedCustody.chainOfCustody[3].status = "complete";
  assert.equal(core.verifyLabHandoffJson(tamperedCustody), false);
  assert.equal(core.verifyLabHandoffJson(null), false);
  assert.match(json.integrity.algorithm, /not a cryptographic signature/);
});

test("lab sheet text carries custody, checksum and print check", () => {
  const sheet = core.labHandoff(poorInput());
  assert.match(sheet.text, /Chain of custody:/);
  assert.match(sheet.text, /1\. screened \[complete\]/);
  assert.match(sheet.text, /lab-received \[pending\]/);
  assert.match(sheet.text, /Structured JSON: clearwell\.lab-handoff\/1\.0/);
  assert.match(sheet.text, new RegExp("Integrity checksum: " + sheet.integrityChecksum));
  assert.match(sheet.text, /Print check: print at 100 percent actual size on A4/);
  assert.match(sheet.text, /must match the JSON/);
  assert.match(sheet.text, /never proof that water is safe/);
});

test("review surfaces are wired in the app with print integrity CSS", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("styles.css");

  assert.match(html, /id="benchmark"/);
  assert.match(html, /Synthetic illuminant benchmark/);
  assert.match(html, /Synthetic benchmark, not field accuracy/);
  assert.match(html, /id="calibration-spec"/);
  assert.match(html, /clearwell-calibration\/1\.0/);
  assert.match(html, /id="print-calibration-card"/);
  assert.match(html, /Scale check: this bar must measure 50 mm/);
  assert.match(html, /RGB 245, 245, 245/);
  assert.match(html, /RGB 35, 35, 35/);

  assert.match(app, /core\.syntheticBenchmark\(\)/);
  assert.match(app, /TP /);
  assert.match(app, /Download lab JSON/);
  assert.match(app, /Copy lab JSON/);
  assert.match(app, /Chain of custody/);
  assert.match(app, /application\/json/);
  assert.match(app, /afterprint/);
  assert.match(app, /printing-calibration/);
  assert.match(app, /fresh landing always opens Home/);

  assert.match(css, /@page\{size:A4;margin:14mm\}/);
  assert.match(css, /print-color-adjust:exact/);
  assert.match(css, /body\.printing-calibration \.scale-bar\{width:50mm;height:3mm\}/);
  assert.match(css, /body\.printing-calibration \.calibration-patch i\{width:24mm;height:24mm/);
  assert.match(css, /body\.printing-lab \.lab-text\{font-size:10\.5pt/);
  assert.match(css, /body\.printing-lab \.print-only\{display:block!important\}/);

  const emDash = String.fromCharCode(8212);
  for (const name of ["core.js", "app.js", "index.html", "styles.css", "tests/review2.test.js"]) {
    assert.equal(read(name).includes(emDash), false, name + " contains an em dash");
  }
});
