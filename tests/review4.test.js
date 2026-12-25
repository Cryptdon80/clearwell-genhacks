"use strict";
/* Fourth Arena review fixes: actionable quality gate feedback with
   specific retake steps per failure, a reagent kinetics timer lock
   that waits the bottle time before reading, and a ground truth
   protocol matrix page. The matrix runs on the roadmap, so field
   accuracy may be claimed anywhere. Screening pH and free chlorine
   only, confirm important results with laboratory testing. */
const test = require("node:test");
const assert = require("node:assert/strict");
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

test("quality gate gives different ordered fix steps per failure", () => {
  const dark = core.inputQualityGate(goodSamples({ white: [50, 50, 50] }));
  const darkCheck = checkById(dark, "exposure");
  assert.equal(darkCheck.metric.failure, "underexposed");
  assert.equal(darkCheck.fixTitle, "Fix the light first");
  assert.match(darkCheck.fixSteps.join(" "), /bright open shade/);
  assert.match(darkCheck.avoid, /flash/);
  assert.equal(dark.primaryFailure.id, "exposure");
  assert.deepEqual(dark.actionPlan, darkCheck.fixSteps);
  assert.match(dark.retake, /Fix the light first/);

  const blownSamples = goodSamples();
  blownSamples.regions.chlorine.clippedWhite = 0.35;
  const blown = core.inputQualityGate(blownSamples);
  const blownCheck = checkById(blown, "exposure");
  assert.equal(blownCheck.metric.failure, "overexposed");
  assert.equal(blownCheck.metric.pad, "free chlorine pad");
  assert.match(blownCheck.detail, /free chlorine pad/);
  assert.match(blownCheck.fixSteps.join(" "), /out of the direct sun spot/);
  assert.match(blownCheck.avoid, /editor/);
  assert.notDeepEqual(blownCheck.fixSteps, darkCheck.fixSteps);

  const glareSamples = goodSamples({ black: [150, 150, 150] });
  glareSamples.regions.black.clippedWhite = 0.2;
  const glare = core.inputQualityGate(glareSamples);
  const glareCheck = checkById(glare, "glare");
  assert.equal(glareCheck.metric.failure, "glare");
  assert.match(glareCheck.fixSteps.join(" "), /Rotate the strip and card together/);
  assert.match(glareCheck.fixSteps.join(" "), /matte printed card/);
  assert.match(glareCheck.avoid, /Do not tilt only the phone/);

  const tiltSamples = goodSamples();
  tiltSamples.regions.white.quadrants = [245, 243, 168, 170];
  const tilt = core.inputQualityGate(tiltSamples);
  const tiltCheck = checkById(tilt, "tilt-or-shadow-gradient");
  assert.equal(tiltCheck.metric.failure, "gradient");
  assert.equal(tiltCheck.metric.darkestQuadrant, "bottom left");
  assert.match(tiltCheck.detail, /bottom left of the white anchor/);
  assert.match(tiltCheck.fixTitle, /bottom left/);
  assert.match(tiltCheck.fixSteps.join(" "), /shadows the bottom left/);
  assert.match(tiltCheck.detail, /Tilt angle measurement is on the roadmap/);

  const blurSamples = goodSamples();
  blurSamples.regions.chlorine.std = 60;
  const blur = core.inputQualityGate(blurSamples);
  const blurCheck = checkById(blur, "blur-or-uneven-pads");
  assert.equal(blurCheck.metric.pad, "free chlorine pad");
  assert.match(blurCheck.fixTitle, /free chlorine pad/);
  assert.match(blurCheck.fixSteps.join(" "), /Wipe the camera lens/);
  assert.match(blurCheck.fixSteps.join(" "), /fresh strip/);

  for (const gate of [dark, blown, glare, tilt, blur]) {
    assert.equal(gate.status, "fail");
    assert.ok(gate.primaryFailure.fixSteps.length >= 3);
    assert.ok(gate.primaryFailure.cause.length > 20);
    assert.ok(gate.actionPlan.length >= 3);
    assert.equal(new Set(gate.actionPlan).size, gate.actionPlan.length);
  }
});

test("quality gate warn and pass guidance stays honest", () => {
  const warnSamples = goodSamples();
  warnSamples.regions.white.quadrants = [245, 245, 210, 208];
  const warn = core.inputQualityGate(warnSamples);
  assert.equal(warn.status, "warn");
  assert.equal(warn.primaryFailure.status, "warn");
  assert.match(warn.retake, /No retake required/);
  assert.match(warn.primaryFailure.fixSteps.join(" "), /Flatten/);

  const pass = core.inputQualityGate(goodSamples());
  assert.equal(pass.status, "pass");
  assert.equal(pass.primaryFailure, null);
  assert.deepEqual(pass.actionPlan, []);
  assert.match(pass.retake, /No retake needed/);
  for (const check of pass.checks) {
    assert.ok(check.icon, check.id + " has a modern icon name");
    assert.ok(check.fixSteps.length >= 1);
  }
  const spec = core.inputQualitySpec();
  assert.equal(spec.version, "clearwell-input-quality/1.1");
  assert.match(spec.guidance, /ordered fix steps for that exact failure/);
});

test("kinetics timer locks before the bottle wait and after the window", () => {
  const early = core.kineticsGate({ mode: "timed", requiredSeconds: 30, elapsedSeconds: 12 });
  assert.equal(early.status, "locked");
  assert.equal(early.canRead, false);
  assert.equal(early.remainingSeconds, 18);
  assert.match(early.instruction, /still developing/);

  assert.equal(core.kineticsGate(
    { mode: "timed", requiredSeconds: 30, elapsedSeconds: 29.9 }).canRead, false);
  const ready = core.kineticsGate({ mode: "timed", requiredSeconds: 30, elapsedSeconds: 30 });
  assert.equal(ready.status, "ready");
  assert.equal(ready.canRead, true);
  assert.equal(core.kineticsGate(
    { mode: "timed", requiredSeconds: 30, elapsedSeconds: 90 }).status, "ready");
  const expired = core.kineticsGate(
    { mode: "timed", requiredSeconds: 30, elapsedSeconds: 90.1 });
  assert.equal(expired.status, "expired");
  assert.equal(expired.canRead, false);
  assert.match(expired.instruction, /fresh strip/i);

  const notStarted = core.kineticsGate({ mode: "timed", requiredSeconds: 60 });
  assert.equal(notStarted.status, "locked");
  assert.equal(notStarted.remainingSeconds, 60);
});

test("kinetics attested and sample modes are labelled, never verified", () => {
  const undeclared = core.kineticsGate({ mode: "attested", requiredSeconds: 45, attested: false });
  assert.equal(undeclared.canRead, false);
  const attested = core.kineticsGate({ mode: "attested", requiredSeconds: 45, attested: true });
  assert.equal(attested.status, "attested-unverified");
  assert.equal(attested.canRead, true);
  assert.match(attested.label, /not verified/);
  assert.match(attested.instruction, /cannot verify/);

  const sample = core.kineticsGate({ mode: "reference-sample", requiredSeconds: 30 });
  assert.equal(sample.status, "not-applicable");
  assert.equal(sample.canRead, true);
  assert.match(sample.instruction, /No reagent timing claim/);

  const missing = core.kineticsGate({ mode: "not-recorded" });
  assert.equal(missing.status, "not-recorded");
  assert.match(missing.label, /No timing claim/);
  assert.equal(core.kineticsGate({ mode: "made-up" }).canRead, false);

  const spec = core.kineticsSpec();
  assert.equal(spec.version, "clearwell-reagent-kinetics/1.0");
  assert.equal(spec.defaultWaitSeconds, 30);
  assert.deepEqual(spec.waitOptionsSeconds, [15, 30, 45, 60, 90, 120]);
  assert.match(spec.rule, /not a universal strip wait/);
  assert.match(spec.rule, /bottle time always wins/);
  assert.match(spec.clarity, /cannot verify the dip moment/);
  assert.match(spec.clarity, /[Cc]onfirm important results with laboratory testing/);
});

test("readStrip refuses early and expired kinetics, labels attested", () => {
  const early = core.readStrip(goodSamples({
    kinetics: { mode: "timed", requiredSeconds: 30, elapsedSeconds: 10 }
  }));
  assert.equal(early.verdict.severity, "unclear");
  assert.equal(early.kinetics.status, "locked");
  assert.ok(early.confidence <= 0.34);
  assert.match(early.verdict.reason, /kinetics timer lock/i);
  assert.match(early.verdict.action, /Wait 20 more seconds/);

  const expired = core.readStrip(goodSamples({
    kinetics: { mode: "timed", requiredSeconds: 30, elapsedSeconds: 200 }
  }));
  assert.equal(expired.verdict.severity, "unclear");
  assert.match(expired.verdict.retest, /fresh strip/i);

  const timed = core.readStrip(goodSamples({
    kinetics: { mode: "timed", requiredSeconds: 30, elapsedSeconds: 35 }
  }));
  assert.notEqual(timed.verdict.severity, "unclear");
  assert.equal(timed.kinetics.status, "ready");

  const attested = core.readStrip(goodSamples({
    kinetics: { mode: "attested", requiredSeconds: 30, attested: true }
  }));
  assert.notEqual(attested.verdict.severity, "unclear");
  assert.equal(attested.kinetics.status, "attested-unverified");

  const reference = core.readStrip(goodSamples({
    kinetics: { mode: "reference-sample", requiredSeconds: 30 }
  }));
  assert.equal(reference.kinetics.status, "not-applicable");

  /* No kinetics record, as in the reference benchmark, makes no
     timing claim and does not change the benchmark path. */
  const unrecorded = core.readStrip(goodSamples());
  assert.equal(unrecorded.kinetics.status, "not-recorded");
  assert.notEqual(unrecorded.verdict.severity, "unclear");
  const bench = core.referenceBenchmark();
  assert.equal(bench.overall.cases, 336);
  assert.equal(bench.overall.accepted, 278);
  assert.equal(bench.overall.refused, 58);
});

test("ground truth matrix is planned in full on the validation roadmap", () => {
  const gt = core.groundTruthProtocol();
  assert.equal(gt.version, "clearwell-ground-truth-protocol/1.0");
  assert.equal(gt.status, "not-yet-run");
  assert.equal(gt.fieldAccuracyClaimed, false);
  assert.match(gt.label, /Roadmap/);
  assert.match(gt.label, /field accuracy/);
  assert.deepEqual(gt.screenedParameters, ["pH", "free chlorine"]);

  assert.equal(gt.standards.length, 5);
  assert.deepEqual(gt.standards.map((s) => s.targetPh), [6.0, 6.5, 7.2, 8.5, 8.8]);
  assert.deepEqual(gt.standards.map((s) => s.targetChlorineMgL), [0.0, 0.2, 0.5, 1.5, 3.0]);
  assert.match(gt.standardsNote, /lab measured value is the ground truth, never the target/);
  assert.match(gt.standardsNote, /Nobody mixes standards at home/);

  assert.equal(gt.phones.length, 3);
  assert.match(gt.phones.map((p) => p.label).join(" "), /low cost Android/);
  assert.match(gt.phones.map((p) => p.record).join(" "), /Not chosen yet/);
  assert.equal(gt.lighting.length, 2);
  assert.match(gt.lighting.map((l) => l.label).join(" "),
    /daylight shade.*indoor warm/i);

  assert.equal(gt.replicatesPerCell, 3);
  assert.equal(gt.matrix.plannedReads, 5 * 3 * 2 * 3);
  assert.equal(gt.matrix.plannedReadsPerStandard, 18);
  assert.match(gt.matrix.cellRule, /90 planned strip reads/);

  const analysis = gt.analysis.map((row) => row.metric + " " + row.definition).join(" ");
  assert.match(analysis, /MAE, mean absolute error/);
  assert.match(analysis, /Bland Altman/);
  assert.match(analysis, /1\.96 standard deviations/);
  assert.match(analysis, /Wilson confidence intervals/);
  assert.match(analysis, /Refusal rate/);
  for (const row of gt.analysis) assert.match(row.definition, /Planned for the validation run/);

  assert.equal(gt.acceptance.status, "thresholds-not-yet-set");
  assert.equal(gt.acceptance.phMaeMax, null);
  assert.equal(gt.acceptance.sensitivityMin, null);
  assert.match(gt.acceptance.note, /before the first read/);

  assert.equal(gt.results.status, "not-yet-run");
  assert.equal(gt.results.completedReads, null);
  assert.equal(gt.results.phMae, null);
  assert.equal(gt.results.chlorineMaeMgL, null);
  assert.equal(gt.results.blandAltman, null);
  assert.equal(gt.results.sensitivity, null);
  assert.match(gt.results.note, /Roadmap/);
  assert.match(gt.claimGate, /field accuracy/);
  assert.doesNotMatch(JSON.stringify(gt),
    /field accuracy of|accurate in the field|safe to drink|MAE was|MAE is \d/i);

  gt.status = "complete";
  assert.equal(core.groundTruthProtocol().status, "not-yet-run");
});

test("lab handoff carries kinetics, gate fix and ground truth status", () => {
  const glareSamples = goodSamples({
    black: [150, 150, 150],
    kinetics: { mode: "attested", requiredSeconds: 45, attested: true }
  });
  glareSamples.regions.black.clippedWhite = 0.2;
  const sheet = core.labHandoff({
    reading: core.readStrip(glareSamples),
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z"
  });
  const json = sheet.json;
  assert.equal(json.pipeline.version, "clearwell-pipeline/3.2");
  assert.equal(json.reagentKinetics.status, "attested-unverified");
  assert.equal(json.reagentKinetics.requiredSeconds, 45);
  assert.match(json.reagentKinetics.clarity, /cannot verify/);
  assert.equal(json.inputQualityGate.primaryFailure.id, "glare");
  assert.ok(json.inputQualityGate.actionPlan.length >= 3);
  assert.equal(json.validation.groundTruthProtocolVersion,
    "clearwell-ground-truth-protocol/1.0");
  assert.equal(json.validation.groundTruthProtocolStatus, "not-yet-run");
  assert.equal(json.validation.fieldAccuracyClaimed, false);
  assert.equal(core.verifyLabHandoffJson(json), true);
  assert.match(sheet.text, /Quality gate fix, Move the reflection/);
  assert.match(sheet.text, /Reagent kinetics: Photo timing attested/);
  assert.match(sheet.text, /ground truth matrix .* not-yet-run/);
  assert.match(sheet.text, /field accuracy validation on the roadmap/);

  const tampered = JSON.parse(sheet.jsonText);
  tampered.reagentKinetics.status = "ready";
  assert.equal(core.verifyLabHandoffJson(tampered), false);
});

test("pipeline names kinetics and quality gate stages", () => {
  const pipeline = core.pipelineSpec();
  assert.equal(pipeline.version, "clearwell-pipeline/3.2");
  const stages = Object.fromEntries(pipeline.stages.map((s) => [s.id, s.version]));
  assert.equal(stages["reagent-kinetics-timer"], "clearwell-reagent-kinetics/1.0");
  assert.equal(stages["input-quality-gate"], "clearwell-input-quality/1.1");
});

test("review 4 surfaces are wired in the app", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("styles.css");

  assert.match(html, /id="kinetics"/);
  assert.match(html, /Reagent kinetics timer lock/);
  assert.match(html, /I just dipped the strip\. Start wait/);
  assert.match(html, /id="kinetics-wait"/);
  assert.match(html, /id="kinetics-attest"/);
  assert.match(html, /attested, not verified/);
  assert.match(html, /id="quality-fix"/);
  assert.match(html, /ordered fix steps for that exact failure/);
  assert.match(html, /ground truth protocol matrix/);
  assert.match(html, /3 phones, 2 lighting/);
  assert.match(html, /MAE and Bland Altman planned/);
  assert.match(html, /clearwell-pipeline\/3.2/);

  assert.match(app, /core\.kineticsGate/);
  assert.match(app, /core\.kineticsSpec\(\)/);
  assert.match(app, /core\.groundTruthProtocol\(\)/);
  assert.match(app, /Ground truth protocol matrix: validation roadmap/);
  assert.match(app, /90 planned reads/);
  assert.match(app, /Bland Altman/);
  assert.match(app, /refreshKineticsUI/);
  assert.match(app, /attested-pending/);
  assert.match(app, /reference-sample/);
  assert.match(app, /quality-fix-steps/);
  assert.match(app, /primaryFailure/);
  assert.match(app, /fresh landing always opens Home/);

  assert.match(css, /\.kinetics\[data-kinetics-status="locked"\]/);
  assert.match(css, /\.kinetics-meter/);
  assert.match(css, /\.quality-fix-steps/);
  assert.match(css, /\.ground-truth-table/);

  const emDash = String.fromCharCode(8212);
  for (const name of ["core.js", "app.js", "index.html", "styles.css",
    "tests/review4.test.js"]) {
    assert.equal(read(name).includes(emDash), false, name + " contains an em dash");
  }
});
