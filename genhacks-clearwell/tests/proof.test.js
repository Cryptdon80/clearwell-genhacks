const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const html = read("index.html");
const css = read("styles.css");
const start = html.indexOf('id="proof-of-functionality"');
const section = html.slice(start, html.indexOf('class="limit-band"', start));

test("proof of functionality section on home screen, three states in order", () => {
  assert.ok(start > -1, "section exists");
  assert.ok(start > html.indexOf('id="screen-home"'), "inside home screen");
  assert.ok(start < html.indexOf('id="screen-scan"'), "before hidden scan screen, so visible on landing");
  assert.match(section, /<h2 id="proof-functionality-heading">Proof of Functionality<\/h2>/);
  const real = section.indexOf("Actually implemented and tested");
  const sample = section.indexOf("Demonstration sample or mocked");
  const notYet = section.indexOf("Not yet implemented");
  assert.ok(real > -1 && sample > real && notYet > sample, "three states in order");
  assert.equal((section.match(/class="proof-state /g) || []).length, 3);
  assert.ok(!section.includes("hidden"), "section is not hidden");
  assert.match(css, /\.proof-state-grid/);
});

test("proof section states screening only, synthetic benchmark, no validation yet", () => {
  assert.match(section, /two pads only, pH and free chlorine/);
  assert.match(section, /Screening pH and free chlorine only, never proof that water is safe/);
  assert.match(section, /synthetic illuminant benchmark/);
  assert.match(section, /not field accuracy/);
  assert.match(section, /No real phone validation/);
  assert.match(section, /ground truth matrix is written and not yet run/);
  assert.match(section, /no certified lab comparison yet/);
  assert.match(section, /never declares water safe/);
  assert.ok(!section.includes("\u2014"), "no em dash in proof copy");
  assert.doesNotMatch(section, /water is safe(?!\.)|safe to drink|guarantees safety/);
});

test("mobile menu stays words with arrows, unchanged count", () => {
  const menu = html.slice(html.indexOf('id="mobile-menu"'), html.indexOf("</div>", html.indexOf('mobile-menu-note')));
  assert.equal((menu.match(/menu-arrow/g) || []).length, 5);
});

test("menu button shows X when open and hamburger when closed", () => {
  const app = read("app.js");
  assert.match(html, /id="menu-btn"[^>]*aria-expanded="false"[^>]*aria-label="Open menu"/);
  assert.equal((html.match(/class="menu-btn-line"/g) || []).length, 3);
  assert.match(css, /\.menu-btn\[aria-expanded="true"\] \.menu-btn-line:nth-child\(1\)\{transform:translateY\(7\.4px\) rotate\(45deg\)\}/);
  assert.match(css, /\.menu-btn\[aria-expanded="true"\] \.menu-btn-line:nth-child\(2\)\{opacity:0/);
  assert.match(css, /\.menu-btn\[aria-expanded="true"\] \.menu-btn-line:nth-child\(3\)\{transform:translateY\(-7\.4px\) rotate\(-45deg\)\}/);
  assert.match(app, /aria-label", open \? "Close menu" : "Open menu"/);
  assert.match(app, /e\.key === "Escape" && menuIsOpen\(\)/);
});
