"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

/* Build a synthetic strip reading the way the scan screen does:
   known pad values, a lighting tint applied to everything, then the
   calibration card is expected to undo most of that tint. */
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

test("colour matching recovers exact chart stops", () => {
  for (const stop of core.PH_SCALE) {
    const m = core.matchColour(core.PH_SCALE, stop.rgb);
    assert.ok(Math.abs(m.value - stop.value) < 0.05, `pH ${stop.value} read as ${m.value}`);
    assert.ok(m.confidence > 0.6, `pH ${stop.value} confidence ${m.confidence}`);
  }
  for (const stop of core.CHLORINE_SCALE) {
    const m = core.matchColour(core.CHLORINE_SCALE, stop.rgb);
    assert.ok(Math.abs(m.value - stop.value) < 0.05, `chlorine ${stop.value} read as ${m.value}`);
  }
});

test("colour matching interpolates between chart stops", () => {
  const rgb = core.colourForValue(core.PH_SCALE, 7.25);
  const m = core.matchColour(core.PH_SCALE, rgb);
  assert.ok(Math.abs(m.value - 7.25) <= 0.15, `expected about 7.25, got ${m.value}`);
});

test("calibration corrects a warm indoor light cast", () => {
  const warm = syntheticStrip({ ph: 7.2, chlorine: 0.5, tint: [1.0, 0.86, 0.66] });
  assert.ok(Math.abs(warm.ph - 7.2) <= 0.3, `pH drifted to ${warm.ph}`);
  assert.ok(Math.abs(warm.chlorine - 0.5) <= 0.4, `chlorine drifted to ${warm.chlorine}`);
  assert.equal(warm.verdict.severity, "good");
});

test("calibration corrects dim shade without inventing a reading", () => {
  const shade = syntheticStrip({ ph: 6.1, chlorine: 0.1, tint: [0.62, 0.64, 0.7] });
  assert.ok(Math.abs(shade.ph - 6.1) <= 0.35, `pH drifted to ${shade.ph}`);
  assert.equal(shade.verdict.severity, "caution");
});

test("sample strip values land in their intended states", () => {
  assert.equal(syntheticStrip({ ph: 7.2, chlorine: 0.5 }).verdict.statusLabel,
    "Looks within strip range");
  assert.equal(syntheticStrip({ ph: 6.1, chlorine: 0.1 }).verdict.severity, "caution");
  const poor = syntheticStrip({ ph: 5.3, chlorine: 0.0 });
  assert.equal(poor.verdict.severity, "poor");
  assert.equal(poor.verdict.statusLabel, "Treat and retest");
  assert.match(poor.verdict.action, /Do not drink/);
});

test("scoring boundaries: pH 6.5 and 8.5 are inside, just outside is caution", () => {
  const at = (ph, chlorine) =>
    core.evaluate({ ph, chlorine, confidence: 0.9 }).severity;
  assert.equal(at(6.5, 0.5), "good");
  assert.equal(at(8.5, 0.5), "good");
  assert.equal(at(6.4, 0.5), "caution");
  assert.equal(at(8.6, 0.5), "caution");
  assert.equal(at(5.5, 0.5), "caution");
  assert.equal(at(5.4, 0.5), "poor");
  assert.equal(at(9.0, 0.5), "caution");
  assert.equal(at(9.1, 0.5), "poor");
});

test("scoring boundaries: chlorine residual window", () => {
  const at = (chlorine) =>
    core.evaluate({ ph: 7.2, chlorine, confidence: 0.9 }).severity;
  assert.equal(at(0.2), "good");
  assert.equal(at(1.5), "good");
  assert.equal(at(0.1), "caution");
  assert.equal(at(0), "caution");
  assert.equal(at(1.6), "caution");
  assert.equal(at(5), "caution");
  assert.equal(at(5.1), "poor");
});

test("unclear image refuses a verdict and asks for a retake", () => {
  const dark = core.readStrip({
    white: [52, 50, 48],
    black: [30, 29, 28],
    ph: [70, 66, 58],
    chlorine: [76, 72, 64],
    variance: 38
  });
  assert.ok(dark.confidence < core.CONFIDENCE_FLOOR,
    `confidence ${dark.confidence} should be below the floor`);
  assert.equal(dark.verdict.severity, "unclear");
  assert.equal(dark.verdict.statusLabel, "Do not rely on this result");
  assert.match(dark.verdict.action, /Retake/);
});

test("low confidence overrides even extreme readings", () => {
  const v = core.evaluate({ ph: 5.0, chlorine: 9, confidence: 0.3 });
  assert.equal(v.severity, "unclear");
});

test("every verdict carries the screening limit and never says safe", () => {
  const cases = [
    { ph: 7.2, chlorine: 0.5, confidence: 0.9 },
    { ph: 6.1, chlorine: 0.1, confidence: 0.9 },
    { ph: 5.2, chlorine: 0, confidence: 0.9 },
    { ph: 7.2, chlorine: 0.5, confidence: 0.2 }
  ];
  for (const c of cases) {
    const v = core.evaluate(c);
    assert.match(v.limit, /cannot detect bacteria/);
    assert.doesNotMatch(v.statusLabel, /safe/i);
    assert.doesNotMatch(v.action, /safe to drink/i);
  }
});

test("privacy rounding keeps only an area sized location", () => {
  const r = core.roundLocation(6.5243793, 3.3792057);
  assert.equal(r.lat, 6.52);
  assert.equal(r.lng, 3.38);
  assert.equal(core.roundLocation("home", null), null);
  assert.equal(core.roundLocation(NaN, 3.3), null);
});

test("hotspot needs repeated trouble in one area, not one bad strip", () => {
  const one = [{ area: "School gate", severity: "poor" }];
  assert.equal(core.findHotspots(one).length, 0);

  const repeated = [
    { area: "School gate", severity: "poor" },
    { area: " school  gate ", severity: "caution" },
    { area: "School gate", severity: "caution" },
    { area: "Market row", severity: "good" },
    { area: "Market row", severity: "good" }
  ];
  const hot = core.findHotspots(repeated);
  assert.equal(hot.length, 1);
  assert.equal(hot[0].total, 3);

  const twoPoor = [
    { area: "Compound B", severity: "poor" },
    { area: "Compound B", severity: "poor" }
  ];
  assert.equal(core.findHotspots(twoPoor).length, 1);
});

test("colour match rate across prepared sample values", () => {
  let hits = 0, total = 0;
  for (let ph = 5.2; ph <= 8.9; ph += 0.3) {
    for (const tint of [[1, 1, 1], [1, 0.88, 0.7], [0.75, 0.78, 0.85]]) {
      const r = syntheticStrip({ ph, chlorine: 0.5, tint });
      total++;
      if (Math.abs(r.ph - ph) <= 0.35) hits++;
    }
  }
  assert.ok(hits / total >= 0.9, `only ${hits}/${total} pH reads within 0.35`);
});

test("well passport builds timeline, stamps, trend and countdown", () => {
  const checks = [
    { id: "a", area: "School gate", severity: "caution", ph: 6.1, chlorine: 0.1, date: "2026-12-20T08:00:00.000Z" },
    { id: "b", area: "School gate", severity: "poor", ph: 5.4, chlorine: 0, date: "2026-12-22T08:00:00.000Z" },
    { id: "c", area: "School gate", severity: "caution", ph: 6.2, chlorine: 0.1, date: "2026-12-23T08:00:00.000Z" },
    { id: "d", area: "Market row", severity: "good", ph: 7.2, chlorine: 0.5, date: "2026-12-23T08:00:00.000Z" }
  ];
  const pass = core.passportFor(checks, " school gate ", { c: 2 }, "2026-12-23T09:00:00.000Z");
  assert.equal(pass.total, 3);
  assert.equal(pass.warnings, 3);
  assert.equal(pass.neighbourCount, 2);
  assert.equal(pass.trend, "Improving since last check");
  assert.equal(pass.countdown, "Retest in 23 hours");
  assert.ok(pass.stamps.some((s) => s.id === "neighbour"));
  assert.ok(pass.stamps.some((s) => s.id === "watch"));
  assert.deepEqual(core.passportAreas(checks), ["School gate", "Market row"]);
});

test("voice script and warning card stay plain and honest", () => {
  const verdict = core.evaluate({ ph: 5.3, chlorine: 0, confidence: 0.9 });
  const input = { ph: 5.3, chlorine: 0, verdict, area: "School gate", countdown: "Retest in 6 hours" };
  assert.match(core.voiceScript(input), /Do not drink this water yet/);
  assert.match(core.voiceScript(input), /cannot detect bacteria/);
  assert.match(core.warningCardText(input), /ClearWell warning card/);
  assert.doesNotMatch(core.warningCardText(input), /safe to drink/i);
});

test("reaction reel blooms to the exact sampled colours and freezes", () => {
  const reel = core.reactionReel({ ph: [64, 166, 112], chlorine: [234, 222, 172] }, { sample: true });
  assert.equal(reel.readSeconds, 60);
  assert.equal(reel.sample, true);
  assert.match(reel.disclaimer, /Visualization, not a measurement/);
  const first = reel.keyframes[0];
  const last = reel.keyframes[reel.keyframes.length - 1];
  assert.equal(first.seconds, 0);
  assert.equal(first.phase.id, "wet");
  assert.equal(last.seconds, 60);
  assert.equal(last.phase.id, "frozen");
  assert.deepEqual(last.ph, [64, 166, 112]);
  assert.deepEqual(last.chlorine, [234, 222, 172]);
  const mid = core.reelFrameAt(reel, 30);
  assert.equal(mid.frozen, false);
  assert.notDeepEqual(mid.ph, last.ph);
  const beyond = core.reelFrameAt(reel, 999);
  assert.equal(beyond.seconds, 60);
  assert.equal(beyond.frozen, true);
  assert.deepEqual(beyond.ph, [64, 166, 112]);
});

test("reaction reel handles missing colours without inventing a reading", () => {
  const reel = core.reactionReel(null);
  const frame = core.reelFrameAt(reel, 60);
  assert.deepEqual(frame.ph, frame.chlorine);
  assert.equal(frame.phase.label, "Frozen at read time");
  assert.deepEqual(core.reelColourAt([300, -5, "x"], 1), [255, 0, 232]);
});

test("x-ray reveal shows only pH and chlorine, coloured by status", () => {
  const verdict = core.evaluate({ ph: 5.3, chlorine: 0.5, confidence: 0.9 });
  const reveal = core.glassReveal({ ph: 5.3, chlorine: 0.5, verdict });
  assert.deepEqual(reveal.filaments.map((f) => f.id), ["ph", "chlorine"]);
  assert.equal(reveal.filaments[0].status, "poor");
  assert.equal(reveal.filaments[0].colour, "#d92d20");
  assert.equal(reveal.filaments[1].status, "good");
  assert.ok(reveal.filaments[0].strands > reveal.filaments[1].strands);
  assert.match(reveal.disclaimer, /does not show hardness, nitrate, bacteria/);
  assert.match(reveal.disclaimer, /Screening, not a lab test/);
  assert.doesNotMatch(JSON.stringify(reveal.filaments), /hardness|nitrate/i);
});

test("x-ray reveal refuses invented values for an unclear photo", () => {
  const verdict = core.evaluate({ ph: 7.2, chlorine: 0.5, confidence: 0.2 });
  const reveal = core.glassReveal({ ph: 7.2, chlorine: 0.5, verdict });
  assert.ok(reveal.filaments.every((f) => f.status === "unclear" && f.value === null));
  assert.equal(reveal.verdict.statusLabel, "Do not rely on this result");
});

test("welltone waterprint is deterministic, bounded and honest", () => {
  const verdict = core.evaluate({ ph: 7.2, chlorine: 0.5, confidence: 0.9 });
  const tone = core.welltone({ ph: 7.2, chlorine: 0.5, verdict });
  assert.deepEqual(tone, core.welltone({ ph: 7.2, chlorine: 0.5, verdict }));
  assert.equal(tone.notes.length, 4);
  assert.ok(tone.notes.every((n) => n.frequency >= 160 && n.frequency <= 880));
  assert.ok(tone.notes.every((n) => n.bar > 0 && n.bar <= 1));
  assert.ok(tone.notes[3].frequency > tone.notes[2].frequency);
  assert.match(tone.disclaimer, /does not measure anything new/);

  const poor = core.welltone({
    ph: 5.3, chlorine: 0,
    verdict: core.evaluate({ ph: 5.3, chlorine: 0, confidence: 0.9 })
  });
  assert.ok(poor.notes[3].frequency < poor.notes[2].frequency);
});

test("proof thread shows evidence, gaps, owners and a stable receipt code", () => {
  const reading = syntheticStrip({ ph: 5.3, chlorine: 0 });
  const input = {
    reading,
    sourceLabel: "Sample strip: Old compound well",
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z",
    countdown: "Retest in 6 hours"
  };
  const proof = core.proofThread(input);
  assert.equal(proof.name, "Proof Thread");
  assert.match(proof.code, /^CW-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.deepEqual(proof.knots.map((k) => k.id),
    ["photo", "calibration", "pads", "decision", "memory", "retest"]);
  assert.ok(proof.knots.every((k) => k.detail && k.owner));
  assert.equal(proof.held, 5);
  assert.equal(proof.open, 1);
  assert.equal(core.verifyProofThread(input, proof.code), true);
  assert.equal(core.verifyProofThread({ ...input, area: "Market row" }, proof.code), false);
  assert.match(core.proofThreadText(input), /Receipt code: CW-/);
  assert.match(core.proofThreadText(input), /not a lab certificate/);
  assert.doesNotMatch(core.proofThreadText(input), /safe to drink/i);
});

test("proof thread refuses to dress up an unclear photo as evidence", () => {
  const reading = core.readStrip({
    white: [52, 50, 48], black: [30, 29, 28],
    ph: [70, 66, 58], chlorine: [76, 72, 64], variance: 38
  });
  const proof = core.proofThread({
    reading, sourceLabel: "Dark photo", date: "2026-12-23T08:00:00.000Z"
  });
  assert.equal(proof.severity, "unclear");
  assert.ok(proof.gaps >= 3);
  assert.equal(proof.knots.find((k) => k.id === "pads").state, "gap");
  assert.match(proof.knots.find((k) => k.id === "pads").detail, /not read/);
  assert.equal(proof.knots.find((k) => k.id === "memory").state, "open");
});

test("neighbour alert is copy ready plain text with colour, area, readings and receipt", () => {
  const reading = syntheticStrip({ ph: 5.3, chlorine: 0 });
  const input = {
    reading,
    sourceLabel: "Sample strip: Old compound well",
    area: "School gate area",
    date: "2026-12-23T08:00:00.000Z",
    location: { lat: 6.5243793, lng: 3.3792057 }
  };
  const alert = core.neighbourAlert(input);
  assert.equal(alert.colour.label, "RED");
  assert.equal(alert.receiptCode, core.proofThread(input).code);
  assert.equal(alert.retestAt, "2026-12-23T14:00:00.000Z");
  assert.match(alert.text, /ClearWell Neighbour Alert \[RED\]/);
  assert.match(alert.text, /Area: School gate area \(about 6\.52, 3\.38, area only\)/);
  assert.doesNotMatch(alert.text, /6\.5243793|3\.3792057/);
  assert.match(alert.text, /pH 5\.3 \| Free chlorine 0\.0 mg\/L/);
  assert.match(alert.text, /Retest by: 23 Dec 2026, 14:00 UTC/);
  assert.match(alert.text, new RegExp("Receipt: " + alert.receiptCode));
  assert.match(alert.text, /[Cc]onfirm important results with laboratory testing/);
  assert.doesNotMatch(alert.text, /safe to drink/i);
  assert.equal(alert.text.includes(String.fromCharCode(8212)), false);
  assert.equal(core.neighbourAlertText(input), alert.text);
});

test("neighbour alert colours follow severity: green, yellow, red, grey", () => {
  const at = (ph, chlorine, confidence = 0.9) => core.neighbourAlert({
    ph, chlorine,
    verdict: core.evaluate({ ph, chlorine, confidence }),
    area: "Market row",
    date: "2026-12-23T08:00:00.000Z"
  });
  assert.equal(at(7.2, 0.5).colour.label, "GREEN");
  assert.equal(at(6.1, 0.1).colour.label, "YELLOW");
  assert.equal(at(5.3, 0).colour.label, "RED");
  const unclear = at(7.2, 0.5, 0.2);
  assert.equal(unclear.colour.label, "GREY, NO VERDICT");
  assert.equal(unclear.ph, null);
  assert.match(unclear.text, /pH: not read\. Free chlorine: not read\./);
  assert.match(unclear.text, /Do not decide from this photo/);
});

test("neighbour alert treatment guidance stays general and honest", () => {
  const caution = core.neighbourAlert({
    ph: 7.0, chlorine: 0.1,
    verdict: core.evaluate({ ph: 7.0, chlorine: 0.1, confidence: 0.9 }),
    area: "Compound B", date: "2026-12-23T08:00:00.000Z"
  });
  assert.match(caution.nextStep, /Boil or use a suitable filter/);
  assert.match(caution.nextStep, /certified lab test/);
  assert.deepEqual(caution.guidance.map((g) => g.id), ["boil", "filter", "lab"]);

  const poor = core.neighbourAlert({
    ph: 5.3, chlorine: 0,
    verdict: core.evaluate({ ph: 5.3, chlorine: 0, confidence: 0.9 }),
    area: "Compound B", date: "2026-12-23T08:00:00.000Z"
  });
  assert.match(poor.nextStep, /Do not drink this water yet/);
  assert.match(poor.nextStep, /may not fix pH or chemical issues/);
  assert.doesNotMatch(poor.text, /will make (it|the water) safe|cures|treats illness/i);

  const good = core.neighbourAlert({
    ph: 7.2, chlorine: 0.5,
    verdict: core.evaluate({ ph: 7.2, chlorine: 0.5, confidence: 0.9 }),
    area: "Market row", date: "2026-12-23T08:00:00.000Z"
  });
  assert.match(good.nextStep, /normal safe storage/);
  assert.equal(good.retestAt, "2026-12-30T08:00:00.000Z");
});

test("neighbour alert without a saved area says so instead of inventing one", () => {
  const alert = core.neighbourAlert({
    ph: 6.1, chlorine: 0.1,
    verdict: core.evaluate({ ph: 6.1, chlorine: 0.1, confidence: 0.9 }),
    date: "2026-12-23T08:00:00.000Z"
  });
  assert.equal(alert.areaSaved, false);
  assert.match(alert.text, /Area: Area not saved yet \(area only, no exact home pin\)/);
  assert.ok(alert.charCount > 200 && alert.charCount < 1250);
});

test("optional Google sign in never gates the demo", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const auth = fs.readFileSync(path.join(root, "auth.js"), "utf8");
  const configPath = path.join(root, "firebase-config.js");
  const config = fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : ""; // zip preserves live config, file intentionally absent
  assert.match(html, /data-google-auth="bar"/);
  assert.match(html, /data-google-auth="menu"/);
  assert.match(html, /data-google-auth="hero"/);
  assert.match(html, /No account needed\. Google sign in is optional/);
  assert.match(auth, /signInWithPopup/);
  assert.match(auth, /signInWithRedirect/);
  assert.match(auth, /never hit a login wall/);
  assert.doesNotMatch(auth, /BEGIN PRIVATE KEY|service_account/);
  if (config) {
    assert.match(config, /CLEARWELL_FIREBASE_CONFIG/);
  } else {
    assert.match(html, /firebase-config\.js/);
  }
});

test("fresh landing opens Home, not Check water", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.match(app, /fresh landing always opens Home/);
  assert.match(app, /history\.replaceState\(null, "", location\.pathname \+ location\.search \+ "#home"\)/);
});
