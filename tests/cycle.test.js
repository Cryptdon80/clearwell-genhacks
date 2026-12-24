const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const core = require("../core.js");
test("retest schedule escalates repeated poor warnings to lab", () => {
  const r = core.retestSchedule({ status: "poor", repeatedWarnings: 2, lastCheckISO: "2026-12-23" });
  assert.equal(r.retestInDays, 1); assert.equal(r.dueISO, "2026-12-24"); assert.equal(r.escalateToLab, true);
  assert.match(r.limit, /[Cc]onfirm important results with laboratory testing/);
  assert.equal(core.retestSchedule({ status: "good", lastCheckISO: "2026-12-23" }).retestInDays, 30);
  assert.equal(core.retestSchedule({ status: "unclear" }).retestInDays, 0);
});
test("strip cost planner uses entered prices only", () => {
  const r = core.stripCostPlanner({ households: 20, checksPerMonth: 2, stripCostNaira: 300, labCostNaira: 15000 });
  assert.equal(r.stripsPerMonth, 40); assert.equal(r.monthlyCostNaira, 12000);
  assert.equal(r.perHouseholdMonthlyNaira, 600); assert.equal(r.labTestsCoveredByOneMonthOfStrips, 0);
  assert.equal(core.stripCostPlanner({ households: 0 }).ok, false);
});
test("uncertainty band widens as confidence falls", () => {
  const hi = core.uncertaintyBand({ ph: 7, chlorine: 0.5, confidence: 95 });
  const lo = core.uncertaintyBand({ ph: 7, chlorine: 0.5, confidence: 50 });
  assert.ok(lo.phBand[1] - lo.phBand[0] > hi.phBand[1] - hi.phBand[0]);
  assert.match(lo.limit, /laboratory testing/);
});
test("cycle surfaces wired, menu arrow, no em dash, screening limit", () => {
  const html = fs.readFileSync(require("node:path").join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /id="cycle-tools"/); assert.match(html, /Retest schedule/);
  assert.match(html, /href="#cycle-tools"/); assert.doesNotMatch(html, /\u2014/);
  assert.match(html, /[Cc]onfirm important results with laboratory testing/);
});
