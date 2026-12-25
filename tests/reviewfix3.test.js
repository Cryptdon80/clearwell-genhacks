const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('reviewfix-late.css','utf8');
test('cta strip result benchmark above fold hooks',()=>{assert.match(html,/hero-strip-result/);assert.match(html,/Sample strip: pH 7.2/);assert.match(html,/href="#benchmark"/);assert.match(css,/\.typing-caret\{display:none/);assert.match(css,/\.hero-actions\{order:4/);assert.match(css,/\.screening-disclaimer\{order:6/);});
test('safe ranges disclaimer preserved',()=>{assert.match(html,/6.5 to 8.5/);assert.match(html,/Screening only, confirm important results/);});
