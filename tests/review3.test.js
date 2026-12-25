"use strict";
/* Third Arena review fixes: input quality gate for glare, tilt proxy
   and exposure, SHA-256 image custody with pipeline version, the
   reference spec page, and the physical strip protocol. The protocol
   runs on the roadmap for field accuracy validation. */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const GOOD_REGIONS = {
  white: { rgb: [245, 245, 245], std: 4, clippedWhite: 0.4, clippedBlack: 0, quadrants: [242, 244, 241, 243] },
  black: { rgb: [35, 35, 35], std: 3, clippedWhite: 0, clippedBlack: 0.1, quadrants: [34, 36, 35, 35] },
  ph: { rgb: [128, 186, 92], std: 5, clippedWhite: 0, clippedBlack: 0, quadrants: [150, 152, 149, 151] },
  chlorine: { rgb: [234, 222, 172], std: 5, clippedWhite: 0, clippedBlack: 0, quadrants: [220, 222, 219, 221] }
};
function goodSamples(extra = {}) {
  return {
    white: [245, 245, 245], black: [35, 35, 35],
    ph: core.colourForValue(core.PH_SCALE, 7.2),
    chlorine: core.colourForValue(core.CHLORINE_SCALE, 0.5),
    variance: 5,
    regions: JSON.parse(JSON.stringify(GOOD_REGIONS)),
    ...extra
  };
}
function checkById(gate, id) {
  return gate.checks.find((c) => c.id === id);
}

test("input quality gate passes a clean photo and names every check", () => {
  const gate = core.inputQualityGate(goodSamples());
  assert.equal(gate.version, "clearwell-input-quality/1.1");
  assert.equal(gate.status, "pass");
  assert.deepEqual(gate.checks.map((c) => c.id), [
    "exposure", "glare", "tilt-or-shadow-gradient", "blur-or-uneven-pads"
  ]);
  assert.deepEqual(gate.notMeasured, []);
  assert.match(gate.tiltNote, /tilt angle measurement on the roadmap/i);
  const reading = core.readStrip(goodSamples());
  assert.equal(reading.qualityGate.status, "pass");
  assert.equal(reading.pipelineVersion, "clearwell-pipeline/3.2");
  assert.notEqual(reading.verdict.severity, "unclear");
});

test("gate fails glare, tilt gradient, exposure and blur, and refuses", () => {
  const glare = goodSamples();
  glare.black = [150, 150, 150];
  glare.regions.black.clippedWhite = 0.2;
  let gate = core.inputQualityGate(glare);
  assert.equal(checkById(gate, "glare").status, "fail");
  assert.equal(gate.status, "fail");
  assert.equal(core.readStrip(glare).verdict.severity, "unclear");
  assert.match(core.readStrip(glare).verdict.reason, /Input quality gate failed/);

  const tilt = goodSamples();
  tilt.regions.white.quadrants = [245, 245, 170, 168];
  gate = core.inputQualityGate(tilt);
  assert.equal(checkById(gate, "tilt-or-shadow-gradient").status, "fail");
  assert.match(checkById(gate, "tilt-or-shadow-gradient").detail, /Tilt angle measurement is on the roadmap/);
  assert.equal(core.readStrip(tilt).verdict.severity, "unclear");

  const dark = goodSamples({ white: [50, 50, 50] });
  gate = core.inputQualityGate(dark);
  assert.equal(checkById(gate, "exposure").status, "fail");
  assert.match(checkById(gate, "exposure").detail, /Underexposed/);

  const blown = goodSamples();
  blown.regions.ph.clippedWhite = 0.35;
  gate = core.inputQualityGate(blown);
  assert.equal(checkById(gate, "exposure").status, "fail");
  assert.match(checkById(gate, "exposure").detail, /Overexposed/);
  assert.equal(core.readStrip(blown).verdict.severity, "unclear");

  const blur = goodSamples();
  blur.regions.ph.std = 60;
  gate = core.inputQualityGate(blur);
  assert.equal(checkById(gate, "blur-or-uneven-pads").status, "fail");

  const warn = goodSamples();
  warn.regions.white.quadrants = [245, 245, 210, 208];
  gate = core.inputQualityGate(warn);
  assert.equal(gate.status, "warn");
  assert.ok(core.readStrip(warn).confidence <= 0.82);
  assert.notEqual(core.readStrip(warn).verdict.severity, "unclear");
});

test("gate names not measured checks instead of silently passing them", () => {
  const gate = core.inputQualityGate({
    white: [245, 245, 245], black: [35, 35, 35], variance: 5
  });
  assert.equal(checkById(gate, "tilt-or-shadow-gradient").status, "not-measured");
  assert.deepEqual(gate.notMeasured, ["tilt-or-shadow-gradient"]);
  const spec = core.inputQualitySpec();
  assert.equal(spec.thresholds.underexposedWhiteMeanBelow, 80);
  assert.equal(spec.thresholds.glareBlackMeanAbove, 120);
  assert.match(spec.result, /never silently passed/);
});

test("SHA-256 matches Node crypto for text, bytes and large input", () => {
  for (const value of ["", "abc", "ClearWell screening only, confirm important results with laboratory testing."]) {
    assert.equal(
      core.sha256Hex(value),
      crypto.createHash("sha256").update(value).digest("hex")
    );
  }
  const bytes = Buffer.alloc(2048000, 7);
  assert.equal(
    core.sha256Hex(bytes),
    crypto.createHash("sha256").update(bytes).digest("hex")
  );
  assert.equal(core.sha256Hex([0, 1, 2, 255]),
    crypto.createHash("sha256").update(Buffer.from([0, 1, 2, 255])).digest("hex"));
  assert.equal(core.verifyImageCustody("abc", core.sha256Hex("abc")), true);
  assert.equal(core.verifyImageCustody("abd", core.sha256Hex("abc")), false);
  assert.equal(core.verifyImageCustody("abc", "not-a-hash"), false);
});

test("image custody record is honest and never invents a hash", () => {
  const sha = core.sha256Hex("original file bytes stand in");
  const record = core.imageCustodyRecord({
    sha256: sha, byteLength: 12345, sourceKind: "uploaded-photo"
  });
  assert.equal(record.status, "recorded");
  assert.equal(record.algorithm, "SHA-256");
  assert.equal(record.sha256, sha);
  assert.equal(record.hashedRepresentation, "original uploaded file bytes");
  assert.equal(record.pipelineVersion, "clearwell-pipeline/3.2");
  assert.equal(record.imageUploaded, false);
  assert.match(record.note, /does not prove when or where/);

  for (const bad of [{}, { sha256: "xyz" }, { sha256: sha.slice(0, 63) }, null]) {
    const missing = core.imageCustodyRecord(bad);
    assert.equal(missing.status, "not-recorded");
    assert.equal(missing.sha256, null);
    assert.match(missing.note, /none is invented/);
  }
  const sample = core.imageCustodyRecord({
    sha256: sha, byteLength: 2048000, sourceKind: "reference-sample"
  });
  assert.match(sample.hashedRepresentation, /reference sample canvas/);
});

test("pipeline version is published with stage versions", () => {
  const pipeline = core.pipelineSpec();
  assert.equal(pipeline.version, "clearwell-pipeline/3.2");
  const stages = Object.fromEntries(pipeline.stages.map((s) => [s.id, s.version]));
  assert.equal(stages["input-quality-gate"], "clearwell-input-quality/1.1");
  assert.equal(stages["calibration-anchor"], "clearwell-calibration/1.1");
  assert.equal(stages["image-custody"], "clearwell-image-custody/1.0");
  assert.match(pipeline.note, /not an accuracy claim/);
});

test("reference spec reproduces the benchmark and claims no field accuracy", () => {
  const spec = core.referenceSpec();
  const bench = core.referenceBenchmark();
  assert.equal(spec.version, "clearwell-reference-benchmark/1.0");
  assert.equal(spec.reference, true);
  assert.equal(spec.fieldAccuracy, false);
  assert.deepEqual(spec.generation.grid, bench.grid);
  assert.deepEqual(
    spec.generation.illuminants.map((i) => i.id),
    bench.illuminants.map((i) => i.id)
  );
  assert.equal(spec.generation.totalCases, bench.overall.cases);
  assert.deepEqual(spec.resultsSnapshot.overall, bench.overall);
  assert.match(spec.generation.noise, /Deterministic/);
  assert.match(spec.generation.variance, /tilt check is not exercised/);
  assert.match(spec.reading.refusals, /counted separately/);
  assert.ok(spec.doesNotTest.length >= 5);
  assert.match(spec.doesNotTest.join(" "), /certified lab/);
  assert.match(spec.claimGate, /field accuracy/);
  assert.doesNotMatch(JSON.stringify(spec), /field accuracy of|accurate in the field|safe to drink/i);
});

test("physical strip protocol validation roadmap gates field accuracy", () => {
  const protocol = core.physicalStripProtocol();
  assert.equal(protocol.version, "clearwell-physical-strip-protocol/1.0");
  assert.equal(protocol.status, "not-yet-run");
  assert.equal(protocol.fieldAccuracyClaimed, false);
  assert.match(protocol.label, /Roadmap/);
  assert.match(protocol.label, /field accuracy/);
  const design = protocol.design.join(" ");
  assert.match(design, /Paired samples/);
  assert.match(design, /Blind the reader/);
  assert.match(design, /SHA-256/);
  assert.match(design, /Refusals are a result/);
  assert.match(protocol.sampleSize, /Not fixed here/);
  assert.match(protocol.analysis.join(" "), /confidence intervals/);
  assert.ok(protocol.reportingFields.includes("imageSha256"));
  assert.ok(protocol.reportingFields.includes("labReportId"));
  assert.match(protocol.claimGate, /Screening guidance/);
  protocol.status = "complete";
  assert.equal(core.physicalStripProtocol().status, "not-yet-run");
});

test("lab handoff carries gate, SHA-256 custody, pipeline and validation status", () => {
  const sha = core.sha256Hex("uploaded strip photo bytes");
  const sheet = core.labHandoff({
    reading: core.readStrip(goodSamples()),
    imageCustody: {
      sha256: sha, byteLength: 98765, sourceKind: "uploaded-photo",
      hashedRepresentation: "original uploaded file bytes"
    },
    sourceLabel: "Uploaded photo: strip.jpg",
    sourceType: "Well",
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z"
  });
  const json = sheet.json;
  assert.equal(json.pipeline.version, "clearwell-pipeline/3.2");
  assert.equal(json.imageCustody.sha256, sha);
  assert.equal(json.imageCustody.imageUploaded, false);
  assert.equal(json.inputQualityGate.status, "pass");
  assert.equal(json.inputQualityGate.checks.length, 4);
  assert.equal(json.validation.referenceOnly, true);
  assert.equal(json.validation.physicalStripProtocolStatus, "not-yet-run");
  assert.equal(json.validation.fieldAccuracyClaimed, false);
  assert.equal(json.chainOfCustody[0].imageSha256, sha);
  assert.equal(json.chainOfCustody[0].pipelineVersion, "clearwell-pipeline/3.2");
  assert.equal(core.verifyLabHandoffJson(json), true);
  assert.match(sheet.text, new RegExp("Image SHA-256: " + sha));
  assert.match(sheet.text, /Pipeline version: clearwell-pipeline\/3.2/);
  assert.match(sheet.text, /Input quality gate: Input quality gate passed/);
  assert.match(sheet.text, /field accuracy validation on the roadmap/);

  const tamperedHash = JSON.parse(sheet.jsonText);
  tamperedHash.imageCustody.sha256 = core.sha256Hex("a different photo");
  assert.equal(core.verifyLabHandoffJson(tamperedHash), false);
  const tamperedGate = JSON.parse(sheet.jsonText);
  tamperedGate.inputQualityGate.status = "fail";
  assert.equal(core.verifyLabHandoffJson(tamperedGate), false);

  const noHash = core.labHandoff({
    reading: core.readStrip(goodSamples()),
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z"
  });
  assert.equal(noHash.json.imageCustody.status, "not-recorded");
  assert.equal(noHash.json.imageCustody.sha256, null);
  assert.match(noHash.text, /Image SHA-256: not recorded/);
  assert.equal(core.verifyLabHandoffJson(noHash.json), true);
});

test("review 3 surfaces are wired in the app", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("styles.css");

  assert.match(html, /id="screen-spec"/);
  assert.match(html, /spec page/);
  assert.match(html, /Roadmap/);
  assert.match(html, /href="#spec"/);
  assert.match(html, /id="quality-gate"/);
  assert.match(html, /Glare, tilt and exposure checked/);
  assert.match(html, /tilt angle measurement on the roadmap/i);
  assert.match(html, /clearwell-pipeline\/3.2/);
  assert.match(html, /SHA-256 hash of the original file bytes/);

  assert.match(app, /core\.inputQualityGate/);
  assert.match(app, /core\.sha256Hex/);
  assert.match(app, /recordUploadCustody/);
  assert.match(app, /recordSampleCustody/);
  assert.match(app, /original uploaded file bytes/);
  assert.match(app, /reference sample canvas RGBA pixels/);
  assert.match(app, /core\.referenceSpec\(\)/);
  assert.match(app, /core\.physicalStripProtocol\(\)/);
  assert.match(app, /"spec"/);
  assert.match(app, /fresh landing always opens Home/);

  assert.match(css, /\.quality-gate\[data-gate-status="fail"\]/);
  assert.match(css, /\.spec-card/);
  assert.match(css, /\.sha-code/);

  const emDash = String.fromCharCode(8212);
  for (const name of ["core.js", "app.js", "index.html", "styles.css", "tests/review3.test.js"]) {
    assert.equal(read(name).includes(emDash), false, name + " contains an em dash");
  }
});
