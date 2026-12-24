"use strict";
/* Smoke tests for the judge demo path. These cover the landing,
   a sample result, Proof Thread, Neighbour Alert guardrails, the
   lab handoff export and calibration anchor refusal. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

function syntheticStrip({ ph, chlorine, tint = [1, 1, 1], variance = 6 }) {
  const apply = (rgb) => rgb.map((c, i) => Math.min(255, Math.round(c * tint[i])));
  return core.readStrip({
    white: apply([245, 245, 245]),
    black: apply([35, 35, 35]),
    ph: apply(core.colourForValue(core.PH_SCALE, ph)),
    chlorine: apply(core.colourForValue(core.CHLORINE_SCALE, chlorine)),
    variance
  });
}

const poorInput = () => ({
  reading: syntheticStrip({ ph: 5.3, chlorine: 0, tint: [0.88, 0.9, 0.94] }),
  sourceLabel: "Sample strip: Old compound well",
  sourceType: "Well",
  area: "School gate area",
  date: "2026-12-23T08:00:00.000Z",
  location: { lat: 6.5243793, lng: 3.3792057 }
});

test("smoke: fresh landing opens Home, demo open, no forced sign in", () => {
  const html = read("index.html");
  const app = read("app.js");
  assert.match(app, /fresh landing always opens Home/);
  assert.match(app, /history\.replaceState\(null, "", location\.pathname \+ location\.search \+ "#home"\)/);
  assert.match(html, /id="screen-home"/);
  assert.match(html, /No account needed\. Google sign in is optional/);
  assert.match(html, /id="anchor-panel"/);
  assert.match(html, /Calibration anchor check/);
});

test("smoke: sample result reads poor and good through the real pipeline", () => {
  const poor = syntheticStrip({ ph: 5.3, chlorine: 0, tint: [0.88, 0.9, 0.94] });
  assert.equal(poor.verdict.severity, "poor");
  assert.equal(poor.verdict.statusLabel, "Treat and retest");
  assert.ok(Math.abs(poor.ph - 5.3) <= 0.35);
  assert.equal(poor.anchor.passed, true);
  assert.match(poor.uncertainty.label, /plus or minus/);
  const good = syntheticStrip({ ph: 7.2, chlorine: 0.5, tint: [1, 0.99, 0.96] });
  assert.equal(good.verdict.statusLabel, "Looks within strip range");
  assert.doesNotMatch(good.verdict.statusLabel, /safe/i);
});

test("smoke: calibration anchor refuses dark, glare and missing card photos", () => {
  const dark = core.readStrip({
    white: [52, 50, 48], black: [30, 29, 28],
    ph: [70, 66, 58], chlorine: [76, 72, 64], variance: 38
  });
  assert.equal(dark.anchor.status, "fail");
  assert.equal(dark.verdict.severity, "unclear");
  assert.match(dark.verdict.reason, /Input quality gate failed/);
  assert.match(dark.verdict.reason, /Calibration anchor check failed/);
  assert.match(dark.verdict.action, /Fix the light first/);
  assert.match(dark.verdict.action, /bright open shade/);
  assert.equal(dark.uncertainty.ph, null);

  const glare = core.anchorCheck([248, 248, 246], [168, 166, 160], 6);
  assert.equal(glare.status, "fail");
  assert.match(glare.reasons.join(" "), /black anchor reads grey/);

  const missing = core.anchorCheck([150, 148, 145], [142, 140, 138], 6);
  assert.equal(missing.status, "fail");

  const warm = core.anchorCheck([245, 211, 162], [35, 30, 23], 6);
  assert.equal(warm.status, "warn");
  assert.equal(warm.passed, true);
  assert.equal(warm.uncertainty.ph, 0.4);

  const clean = core.anchorCheck([245, 243, 238], [35, 35, 34], 6);
  assert.equal(clean.status, "pass");
  assert.equal(clean.uncertainty.ph, 0.2);
});

test("smoke: proof thread receipt matches alert and lab sheet", () => {
  const input = poorInput();
  const proof = core.proofThread(input);
  assert.match(proof.code, /^CW-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(core.neighbourAlert(input).receiptCode, proof.code);
  assert.equal(core.labHandoff(input).receiptCode, proof.code);
  assert.match(proof.knots.find((k) => k.id === "calibration").detail, /Anchor/);
  assert.match(proof.knots.find((k) => k.id === "calibration").detail, /plus or minus/);
});

test("smoke: neighbour alert guardrails calm, confirm RED, expire, round area", () => {
  const input = poorInput();
  const alert = core.neighbourAlert(input);
  assert.equal(alert.colour.label, "RED");
  assert.match(alert.text, /Please stay calm/);
  assert.match(alert.text, /not a confirmed contamination result/);
  assert.match(alert.text, /What this colour means: RED means pH below 5\.5/);
  assert.match(alert.text, /Confirm before spreading widely: retest with a fresh strip/);
  assert.match(alert.text, /ask a neighbour or caretaker to check the same point/);
  assert.equal(alert.expiresAt, "2026-12-24T08:00:00.000Z");
  assert.match(alert.text, /Alert expires: 24 Dec 2026, 08:00 UTC\. After expiry, do not forward/);
  assert.match(alert.text, /Area: School gate area \(about 6\.52, 3\.38, area only\)/);
  assert.doesNotMatch(alert.text, /6\.5243793|3\.3792057/);
  assert.match(alert.text, /Screening guidance\. This strip checks pH and free chlorine/);
  assert.match(alert.text, /[Cc]onfirm important results with laboratory testing/);
  assert.doesNotMatch(alert.text, /poison|contaminated water|emergency|panic|dangerous water|safe to drink/i);
  assert.equal(alert.guidance[0].id, "confirm");

  for (const [ph, chlorine, colour] of [[7.2, 0.5, "GREEN"], [6.1, 0.1, "YELLOW"]]) {
    const a = core.neighbourAlert({
      ph, chlorine,
      verdict: core.evaluate({ ph, chlorine, confidence: 0.9 }),
      area: "Market row", date: "2026-12-23T08:00:00.000Z"
    });
    assert.equal(a.colour.label, colour);
    assert.match(a.text, /Please stay calm/);
    assert.match(a.text, /What this colour means:/);
    assert.match(a.text, /Alert expires:/);
    assert.match(a.text, /[Cc]onfirm important results with laboratory testing/);
    assert.ok(a.expiresAt > a.checkedAt);
  }

  const precise = core.neighbourAlert({
    ...input, area: "Home 6.5243793, 3.3792057", location: null
  });
  assert.doesNotMatch(precise.text, /6\.5243793|3\.3792057/);
});

test("smoke: lab handoff export carries result, receipt, limits and next step", () => {
  const sheet = core.labHandoff(poorInput());
  assert.match(sheet.fileName, /^clearwell-lab-handoff-cw-[a-z0-9-]+\.txt$/);
  assert.match(sheet.text, /ClearWell lab handoff sheet/);
  assert.match(sheet.text, /not a lab result and confirm important results with laboratory testing/);
  assert.match(sheet.text, /Checked: 23 Dec 2026, 08:00 UTC/);
  assert.match(sheet.text, /Area: School gate area \(about 6\.52, 3\.38, area only/);
  assert.doesNotMatch(sheet.text, /6\.5243793|3\.3792057/);
  assert.match(sheet.text, /Screening result: Treat and retest \[RED\]/);
  assert.match(sheet.text, /pH: 5\.\d \(usual strip range 6\.5 to 8\.5\)/);
  assert.match(sheet.text, /Free chlorine: 0\.\d mg\/L/);
  assert.match(sheet.text, /Uncertainty: About plus or minus/);
  assert.match(sheet.text, /Calibration anchor: Anchor passed/);
  assert.match(sheet.text, new RegExp("Proof Thread receipt code: " + sheet.receiptCode));
  assert.match(sheet.text, /did not test for bacteria, viruses, lead/);
  assert.match(sheet.text, /Next step: Book a certified lab test/);
  assert.match(sheet.text, /sample bottle, timing and storage/);
  assert.equal(core.labHandoffText(poorInput()), sheet.text);

  const app = read("app.js");
  assert.match(app, /Download lab sheet/);
  assert.match(app, /Copy lab sheet/);
  assert.match(app, /Print lab sheet/);
  assert.match(app, /downloadText\(sheet\.fileName, sheet\.text\)/);
});

test("smoke: changed surfaces carry no em dash and no safe water claim", () => {
  const emDash = String.fromCharCode(8212);
  for (const name of ["core.js", "app.js", "index.html", "styles.css"]) {
    assert.equal(read(name).includes(emDash), false, name + " contains an em dash");
  }
  const sheet = core.labHandoff(poorInput());
  const alert = core.neighbourAlert(poorInput());
  assert.doesNotMatch(sheet.text + alert.text, /water is safe to drink|certified safe|lab proof/i);
});
