"use strict";
/* Fifth Arena review fixes: a printed reference card quality gate
   (card present, corner markers, white and grey white balance
   patches, segmented scale bar) that runs before pads are trusted,
   and a REFERENCE sensor variance benchmark across reference phone
   archetypes and generated lighting. Neither is field accuracy.
   Screening pH and free chlorine only, never proof water is safe. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

function goodCard(extra = {}) {
  return {
    sourceKind: "uploaded-photo",
    white: [245, 245, 245],
    black: [35, 35, 35],
    grey: [128, 128, 128],
    markers: [[20, 20, 20], [20, 20, 20], [20, 20, 20], [20, 20, 20]],
    scaleSegments: [[35, 35, 35], [245, 245, 245], [35, 35, 35],
      [245, 245, 245], [35, 35, 35]],
    ...extra
  };
}
function checkById(gate, id) {
  return gate.checks.find((c) => c.id === id);
}
function goodSamples(extra = {}) {
  return {
    white: [245, 245, 245], black: [35, 35, 35],
    ph: core.colourForValue(core.PH_SCALE, 7.2),
    chlorine: core.colourForValue(core.CHLORINE_SCALE, 0.5),
    variance: 5,
    card: goodCard(),
    ...extra
  };
}

test("printed card gate passes a well aligned card and labels the source", () => {
  const gate = core.cardQualityGate(goodCard());
  assert.equal(gate.version, "clearwell-card-quality/1.0");
  assert.equal(gate.status, "pass");
  assert.equal(gate.measured, true);
  assert.equal(gate.simulated, false);
  assert.match(gate.sourceLabel, /Uploaded photo/);
  assert.deepEqual(gate.checks.map((c) => c.id),
    ["card-present", "corner-markers", "white-balance-patch", "scale-bar"]);
  for (const check of gate.checks) {
    assert.equal(check.status, "pass", check.id);
    assert.ok(check.icon, check.id + " has a modern icon name");
  }
  assert.match(checkById(gate, "scale-bar").detail, /ruler on paper, not by the photo/);
  assert.match(gate.clarity, /not certified/);
  assert.match(gate.clarity, /[Cc]onfirm important results with laboratory testing/);

  const sample = core.cardQualityGate(goodCard({ sourceKind: "reference-sample" }));
  assert.equal(sample.status, "pass");
  assert.equal(sample.simulated, true);
  assert.match(sample.sourceLabel, /Example sample card/);
  assert.match(sample.sourceLabel, /Roadmap: printed card/);
});

test("card gate refuses missing card, markers, grey patch and scale pattern", () => {
  const noCard = core.cardQualityGate(goodCard({
    white: [150, 150, 148], black: [138, 138, 136]
  }));
  assert.equal(noCard.status, "fail");
  assert.equal(checkById(noCard, "card-present").metric.failure, "card-not-found");
  assert.match(noCard.primaryFailure.fixSteps.join(" "), /printed card flat/);
  assert.match(noCard.primaryFailure.fixSteps.join(" "), /50 mm scale bar with a ruler/);

  const card = goodCard();
  card.markers[1] = [238, 238, 238];
  card.markers[3] = [220, 220, 220];
  const markers = core.cardQualityGate(card);
  assert.equal(markers.status, "fail");
  const markerCheck = checkById(markers, "corner-markers");
  assert.deepEqual(markerCheck.metric.missing, ["top right", "bottom right"]);
  assert.match(markerCheck.detail, /top right, bottom right/);
  assert.match(markerCheck.fixSteps.join(" "), /top right marker/);
  assert.match(markerCheck.avoid, /editor/);

  const grey = core.cardQualityGate(goodCard({ grey: [240, 240, 240] }));
  assert.equal(grey.status, "fail");
  assert.equal(checkById(grey, "white-balance-patch").metric.failure, "grey-ordering");
  assert.match(checkById(grey, "white-balance-patch").fixSteps.join(" "), /grey square/);

  const cast = core.cardQualityGate(goodCard({
    white: [245, 190, 110], grey: [150, 120, 80]
  }));
  assert.equal(checkById(cast, "white-balance-patch").status, "fail");
  assert.equal(checkById(cast, "white-balance-patch").metric.failure, "cast-too-strong");

  const flatScale = core.cardQualityGate(goodCard({
    scaleSegments: [[120, 120, 120], [125, 125, 125], [118, 118, 118],
      [124, 124, 124], [121, 121, 121]]
  }));
  assert.equal(flatScale.status, "fail");
  assert.equal(checkById(flatScale, "scale-bar").metric.failure, "scale-pattern");
  assert.match(checkById(flatScale, "scale-bar").fixSteps.join(" "), /measure 50 mm/);
  assert.match(checkById(flatScale, "scale-bar").fixSteps.join(" "), /fit to page/);

  for (const gate of [noCard, markers, grey, flatScale]) {
    assert.ok(gate.primaryFailure.fixSteps.length >= 3);
    assert.ok(gate.actionPlan.length >= 3);
    assert.match(gate.retake, /Retake needed before any reading/);
  }
});

test("card gate warn caps confidence and not measured is named", () => {
  const warm = goodCard({
    white: [245, 215, 165], black: [40, 36, 30], grey: [140, 126, 104],
    markers: [[25, 23, 20], [25, 23, 20], [25, 23, 20], [25, 23, 20]],
    scaleSegments: [[40, 36, 30], [245, 215, 165], [40, 36, 30],
      [245, 215, 165], [40, 36, 30]]
  });
  const gate = core.cardQualityGate(warm);
  assert.equal(gate.status, "warn");
  assert.equal(checkById(gate, "white-balance-patch").metric.failure, "cast-noticeable");

  const reading = core.readStrip(goodSamples({
    white: warm.white, black: warm.black, card: warm
  }));
  assert.equal(reading.cardGate.status, "warn");
  assert.ok(reading.confidence <= 0.82);

  const missing = core.cardQualityGate({});
  assert.equal(missing.status, "not-measured");
  assert.equal(missing.measured, false);
  assert.deepEqual(missing.notMeasured,
    ["card-present", "corner-markers", "white-balance-patch", "scale-bar"]);
  assert.match(missing.retake, /not measured/);

  const noCardReading = core.readStrip({
    white: [245, 245, 245], black: [35, 35, 35],
    ph: core.colourForValue(core.PH_SCALE, 7.2),
    chlorine: core.colourForValue(core.CHLORINE_SCALE, 0.5),
    variance: 5
  });
  assert.equal(noCardReading.cardGate.status, "not-measured");
});

test("readStrip refuses the verdict when the card gate fails", () => {
  const card = goodCard();
  card.markers[0] = [245, 245, 245];
  const reading = core.readStrip(goodSamples({ card }));
  assert.equal(reading.cardGate.status, "fail");
  assert.equal(reading.verdict.severity, "unclear");
  assert.equal(reading.verdict.statusLabel, "Do not rely on this result");
  assert.ok(reading.confidence <= 0.34);
  assert.match(reading.verdict.reason, /Printed card gate failed before pads were trusted/);
  assert.match(reading.verdict.reason, /top left/);
  assert.match(reading.verdict.action, /corner markers/);
  assert.match(reading.verdict.limit, /[Cc]onfirm important results with laboratory testing/);

  const good = core.readStrip(goodSamples());
  assert.equal(good.cardGate.status, "pass");
  assert.equal(good.verdict.severity, "good");
  assert.equal(good.pipelineVersion, "clearwell-pipeline/3.2");
});

test("card spec, calibration spec and pipeline agree", () => {
  const spec = core.cardQualitySpec();
  assert.equal(spec.version, "clearwell-card-quality/1.0");
  assert.deepEqual(spec.checks,
    ["card-present", "corner-markers", "white-balance-patch", "scale-bar"]);
  assert.equal(spec.geometry.markers.length, 4);
  assert.equal(spec.geometry.scaleSegments.length, 5);
  assert.match(spec.printedCard.scaleBar, /50 mm total/);
  assert.match(spec.printedCard.scaleBar, /cannot measure millimetres in a photo/);

  const calibration = core.calibrationSpec();
  assert.equal(calibration.version, "clearwell-calibration/1.1");
  assert.deepEqual(calibration.anchors.greyWhiteBalance.rgb, [128, 128, 128]);
  assert.equal(calibration.cardQualityGate.version, "clearwell-card-quality/1.0");
  assert.equal(calibration.geometry.cardRegions.markers.length, 4);

  const pipeline = core.pipelineSpec();
  assert.equal(pipeline.version, "clearwell-pipeline/3.2");
  const stages = Object.fromEntries(pipeline.stages.map((s) => [s.id, s.version]));
  assert.equal(stages["printed-card-quality-gate"], "clearwell-card-quality/1.0");
  assert.equal(stages["calibration-anchor"], "clearwell-calibration/1.1");
  assert.match(core.inputQualitySpec().tiltNote, /tilt angle measurement on the roadmap/);
});

test("lab handoff carries the card gate and sensor validation status", () => {
  const card = goodCard({ sourceKind: "reference-sample" });
  card.scaleSegments = card.scaleSegments.map(() => [130, 130, 130]);
  const reading = core.readStrip(goodSamples({ card }));
  const sheet = core.labHandoff({
    reading, area: "School gate area", date: "2026-12-23T10:00:00.000Z",
    sourceLabel: "Sample strip: Old compound well"
  });
  assert.equal(sheet.cardGate.status, "fail");
  assert.equal(sheet.json.printedCardGate.status, "fail");
  assert.equal(sheet.json.printedCardGate.simulated, true);
  assert.match(sheet.json.printedCardGate.sourceLabel, /Example sample card/);
  assert.equal(sheet.json.validation.sensorVarianceVersion,
    "clearwell-sensor-variance/1.0");
  assert.equal(sheet.json.validation.sensorVarianceReference, true);
  assert.equal(sheet.json.validation.fieldAccuracyClaimed, false);
  assert.match(sheet.text, /Printed card gate: Printed card gate failed/);
  assert.match(sheet.text, /Example sample card/);
  assert.match(sheet.text, /reference sensor variance/);
  assert.match(sheet.text, /Roadmap: real phones/);
  assert.equal(core.verifyLabHandoffJson(sheet.json), true);
});

test("reference sensor variance benchmark is deterministic and complete", () => {
  const bench = core.sensorVarianceBenchmark();
  const again = core.sensorVarianceBenchmark();
  assert.deepEqual(again.overall, bench.overall);
  assert.equal(bench.version, "clearwell-sensor-variance/1.0");
  assert.equal(bench.reference, true);
  assert.equal(bench.fieldAccuracy, false);
  assert.match(bench.label, /^Sensor variance/);
  assert.match(bench.label, /field accuracy/);
  assert.match(bench.label, /[Cc]onfirm important results with laboratory testing/);
  assert.deepEqual(bench.screenedParameters, ["pH", "free chlorine"]);
  assert.equal(bench.devices.length, 5);
  assert.equal(bench.lighting.length, 4);
  assert.equal(bench.overall.cases, 5 * 4 * 25 * 4);
  assert.equal(bench.overall.accepted + bench.overall.refused, bench.overall.cases);
  assert.equal(
    bench.devices.reduce((sum, d) => sum + d.cases, 0), bench.overall.cases);
  assert.equal(
    bench.lighting.reduce((sum, l) => sum + l.cases, 0), bench.overall.cases);
  for (const group of [...bench.devices, ...bench.lighting, bench.overall]) {
    assert.ok(group.ph.mae >= 0 && group.ph.variance >= 0);
    assert.ok(group.chlorine.mae >= 0 && group.chlorine.variance >= 0);
    assert.ok(Math.abs(group.ph.sd - Math.sqrt(group.ph.variance)) < 0.01);
    const c = group.confusion;
    assert.equal(c.tp + c.fp + c.tn + c.fn, group.accepted);
  }
  assert.ok(bench.interDeviceSpread.groups > 0);
  assert.ok(bench.interDeviceSpread.phMeanSd > 0);
  assert.ok(bench.interDeviceSpread.chlorineMeanSdMgL > 0);
  assert.match(bench.method, /reference phone sensor archetypes/);
  assert.match(bench.method, /not named phone models/);
  assert.match(bench.statistics, /Inter device spread/);
  assert.ok(bench.doesNotTest.some((line) => /Any real phone/.test(line)));
  assert.ok(bench.doesNotTest.some((line) => /certified lab/.test(line)));
  assert.match(bench.claimGate, /field accuracy, device ranking/);
});

test("sensor benchmark snapshot stays pinned and illuminant counts unchanged", () => {
  const bench = core.sensorVarianceBenchmark();
  assert.equal(bench.overall.cases, 2000);
  assert.equal(bench.overall.accepted, 1968);
  assert.equal(bench.overall.refused, 32);
  assert.equal(bench.overall.ph.mae, 0.055);
  assert.equal(bench.overall.chlorine.mae, 0.276);
  assert.equal(bench.overall.ph.variance, 0.0076);
  assert.equal(bench.overall.chlorine.variance, 0.2606);
  assert.equal(bench.interDeviceSpread.groups, 400);
  const byId = Object.fromEntries(bench.devices.map((d) => [d.id, d]));
  assert.ok(byId["older-phone"].refused > byId["iphone-class"].refused);
  assert.ok(byId["older-phone"].chlorine.mae > byId["flagship-android"].chlorine.mae);

  const illuminant = core.referenceBenchmark();
  assert.equal(illuminant.overall.cases, 336);
  assert.equal(illuminant.overall.accepted, 278);
  assert.equal(illuminant.overall.refused, 58);
});

test("review 5 surfaces are wired in the app", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("styles.css");
  assert.match(html, /id="card-gate"/);
  assert.match(html, /Printed card quality gate/);
  assert.match(html, /clearwell-card-quality\/1\.0/);
  assert.match(html, /clearwell-pipeline\/3\.2/);
  assert.match(html, /clearwell-calibration\/1\.1/);
  assert.match(html, /corner markers/i);
  assert.match(html, /Grey white balance/);
  assert.match(html, /five segments, 10 mm each/);
  assert.match(html, /example/);
  assert.match(html, /REFERENCE sensor variance benchmark/);
  assert.match(app, /physical phone testing/);
  assert.match(app, /updateCardGatePanel/);
  assert.match(app, /currentCard/);
  assert.match(app, /reference-sample/);
  assert.match(app, /Reference card/);
  assert.match(app, /sensorVarianceBenchmark/);
  assert.match(app, /REFERENCE sensor variance benchmark/);
  assert.match(app, /sensor-chart/);
  assert.match(app, /MAE/);
  assert.match(app, /What this benchmark does not test/);
  assert.match(css, /\.card-marker/);
  assert.match(css, /\.sensor-bar-ph/);
  assert.match(css, /body\.printing-calibration \.scale-bar\{width:50mm/);
  assert.doesNotMatch(html + app, /No corner markers are detected/);
});

test("review 5 copy has no em dash and no field accuracy claim", () => {
  const surfaces = ["index.html", "app.js", "core.js", "styles.css"]
    .map(read).join("\n");
  assert.doesNotMatch(surfaces, /\u2014/);
  const bench = core.sensorVarianceBenchmark();
  const text = JSON.stringify(bench);
  assert.doesNotMatch(text, /\u2014/);
  assert.doesNotMatch(text, /field accuracy (is|of) \d/i);
  assert.match(text, /field accuracy/);
});
