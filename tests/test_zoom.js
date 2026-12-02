// Pinch-zoom math of zoomable() in static/index.html. Run: node tests/test_zoom.js
const assert = require('assert');
const src = require('fs').readFileSync(require('path').join(__dirname, '../static/index.html'), 'utf8');
const h = {}, el = {style: {}};
const box = {addEventListener: (t, f) => h[t] = f, getBoundingClientRect: () => ({left: 0, top: 0, width: 1000, height: 500})};
global.document = {fullscreenElement: box};
eval(src.match(/function zoomable[\s\S]*?\n}\n/)[0] + ';zoomable(box,el)');
const ev = (t, id, x, y) => h[t]({pointerId: id, clientX: x, clientY: y});

// symmetric pinch around the centre: 100px -> 300px apart is 3x with no shift
ev('pointerdown', 1, 450, 250); ev('pointerdown', 2, 550, 250); ev('pointermove', 1, 450, 250);
ev('pointermove', 1, 350, 250); ev('pointermove', 2, 650, 250);
assert.strictEqual(el.style.transform, 'translate(0px,0px) scale(3)');
ev('pointerup', 1); ev('pointerup', 2); h.fullscreenchange();
assert.strictEqual(el.style.transform, '');

// pinch near the right edge keeps the content under the fingers (ox=400): -400 + 2*400 = 400
ev('pointerdown', 1, 880, 250); ev('pointerdown', 2, 920, 250); ev('pointermove', 1, 880, 250);
ev('pointermove', 1, 860, 250); ev('pointermove', 2, 940, 250);
assert.strictEqual(el.style.transform, 'translate(-400px,0px) scale(2)');

// one finger pans while zoomed
ev('pointerup', 2); ev('pointermove', 1, 860, 250); ev('pointermove', 1, 900, 260);
assert.strictEqual(el.style.transform, 'translate(-360px,10px) scale(2)');

// pinching back below 1x resets
ev('pointerdown', 2, 940, 250); ev('pointermove', 2, 940, 250); ev('pointermove', 1, 920, 250); ev('pointermove', 2, 921, 250);
assert.strictEqual(el.style.transform, '');

// ignored outside full screen
document.fullscreenElement = null; ev('pointerdown', 3, 1, 1); ev('pointermove', 3, 500, 500);
assert.strictEqual(el.style.transform, '');
console.log('zoom ok');
