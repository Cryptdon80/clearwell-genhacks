const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../core.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("glare median rejects blown frame, refuses fewer than 3", () => {
  const r = core.multiFrameMedian([[214,176,72],[218,180,76],[255,255,255],[212,174,70],[216,178,74]]);
  assert.equal(r.ok, true); assert.deepEqual(r.medianRgb, [216,178,74]); assert.equal(r.glareFramesRejected, 1);
  assert.match(r.method, /Roadmap: live video capture/);
  assert.equal(core.multiFrameMedian([[1,2,3],[4,5,6]]).ok, false);
});
test("duplicate consensus keeps worse severity, never averages warning", () => {
  const c = core.duplicateConsensus({ph:7.1,chlorine:0.4,severity:"good"},{ph:6.2,chlorine:0.1,severity:"caution"});
  assert.equal(c.ok, false); assert.equal(c.worstSeverityKept, "caution"); assert.match(c.action, /third fresh strip/);
  const a = core.duplicateConsensus({ph:7.1,chlorine:0.4,severity:"good"},{ph:7.2,chlorine:0.5,severity:"good"});
  assert.equal(a.ok, true); assert.match(a.action, /not into a safety claim/);
});
test("expiry guard refuses expired and stained, passes fresh", () => {
  assert.equal(core.stripExpiryGuard({expiryDate:"2026-01-01",today:"2026-12-23"}).ok, false);
  assert.equal(core.stripExpiryGuard({expiryDate:"2027-06-01",today:"2026-12-23",wetOrStained:true}).ok, false);
  const ok = core.stripExpiryGuard({expiryDate:"2027-06-01",today:"2026-12-23",openedDaysAgo:10});
  assert.equal(ok.ok, true); assert.match(ok.note, /bottle instruction always wins/);
});
test("trend only counts beyond uncertainty", () => {
  assert.match(core.trendVsUncertainty({ph:7.2,chlorine:0.5},{ph:7.1,chlorine:0.5},0.2).label, /inside/);
  assert.match(core.trendVsUncertainty({ph:7.2,chlorine:0.5},{ph:6.6,chlorine:0.1},0.2).label, /larger/);
});
test("super surfaces wired, real image, menu arrows, no em dash, screening limit", () => {
  const html = read("index.html"), app = read("app.js"), css = read("styles.css");
  assert.match(html, /id="super-checks"/); assert.match(html, /images\/test-strip-glass\.jpg/);
  assert.match(html, /menu-arrow/); assert.match(html, /[Cc]onfirm important results with laboratory testing/);
  assert.match(app, /multiFrameMedian/); assert.match(css, /\.super-card/);
  assert.doesNotMatch(html + app + read("core.js"), /\u2014/);
  assert.ok(fs.statSync(path.join(__dirname, "..", "images/test-strip-glass.jpg")).size > 10000);
});
