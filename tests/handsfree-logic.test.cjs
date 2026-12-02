// node tests/handsfree-logic.test.cjs
const assert = require('assert');
const { createHandsFree, createPersonal, normalizeLabel, collectLabel } = require('../sketch/handsfree-logic.js');

function run(hf, label, from, to, conf = 0.9) {
  let snap;
  for (let t = from; t <= to; t += 0.5) snap = hf.update(label, conf, t);
  return snap;
}
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

test('sitting down starts focus after hold + countdown', () => {
  const hf = createHandsFree();
  let s = run(hf, 'working', 0, 4.5);
  assert.equal(s.state, 'waiting');
  s = run(hf, 'working', 5, 5);
  assert.equal(s.state, 'starting');
  s = run(hf, 'working', 5.5, 10);
  assert.equal(s.state, 'focus');
});

test('low-confidence frames are ignored', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 11);
  const s = run(hf, 'away', 11.5, 40, 0.4);
  assert.equal(s.state, 'focus');
});

test('walking away pauses and takes back the away seconds', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 70);                 // focus from t=10, ~60 s
  let s = run(hf, 'away', 70.5, 80.5);       // 10 s away
  assert.equal(s.state, 'paused');
  assert.ok(Math.abs(s.elapsed - 60.5) < 0.6, `elapsed ${s.elapsed}`);
  s = run(hf, 'away', 81, 200);
  assert.ok(Math.abs(s.elapsed - 60.5) < 0.6, 'no time counted while paused');
  s = run(hf, 'working', 200.5, 203);
  assert.equal(s.state, 'focus');
});

test('a quick stretch does not pause', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  const s = run(hf, 'away', 30.5, 36);
  assert.equal(s.state, 'focus');
});

test('phone dims after 20 s, working un-dims', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  let s = run(hf, 'phone', 30.5, 45);
  assert.equal(s.dimmed, false);
  s = run(hf, 'phone', 45.5, 51);
  assert.equal(s.dimmed, true);
  assert.equal(s.state, 'focus', 'phone never pauses');
  s = run(hf, 'working', 51.5, 54);
  assert.equal(s.dimmed, true, 'a few seconds of working is not enough');
  s = run(hf, 'working', 54.5, 58);
  assert.equal(s.dimmed, false, '6 s with no phone clears it');
});

test('"phone down?" survives the model briefly reading working (Lucy 11/20)', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  run(hf, 'phone', 30.5, 52);                // alert on
  run(hf, 'working', 52.5, 55.5);            // 3 s misread while still on the phone
  const s = run(hf, 'phone', 56, 60);
  assert.equal(s.phoneAlert, true);
});

test('a 3 s misread before the alert does not restart the 20 s', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  run(hf, 'phone', 30.5, 40);
  run(hf, 'working', 40.5, 43.5);
  const s = run(hf, 'phone', 44, 51);
  assert.equal(s.phoneAlert, true);
});

test('a glance up mid-phone does not reset the 20 s', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  run(hf, 'phone', 30.5, 40);
  run(hf, 'working', 40.5, 41.5);            // 1 s glance at the screen
  const s = run(hf, 'phone', 42, 51);
  assert.equal(s.phoneAlert, true);
});

test('putting the phone down for longer starts the count over', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 30);
  run(hf, 'phone', 30.5, 40);
  run(hf, 'working', 40.5, 46);              // 5.5 s back at work
  const s = run(hf, 'phone', 46.5, 60);      // only 13.5 s of phone since
  assert.equal(s.phoneAlert, false);
});

test('undoing a wrong pause gives every second back', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 70);
  run(hf, 'away', 70.5, 80.5);
  run(hf, 'away', 81, 90);
  const s = hf.undoPause(90);
  assert.equal(s.state, 'focus');
  assert.equal(s.corrections, 1);
  assert.ok(Math.abs(s.elapsed - 80) < 0.6, `elapsed ${s.elapsed}`);
});

test('canceling the countdown keeps it quiet for a minute', () => {
  const hf = createHandsFree();
  run(hf, 'working', 0, 6);
  let s = hf.cancelStart(6);
  assert.equal(s.state, 'waiting');
  s = run(hf, 'working', 6.5, 60);
  assert.equal(s.state, 'waiting');
  s = run(hf, 'working', 60.5, 67);
  assert.equal(s.state, 'starting');
});

test('focus ends at focus length', () => {
  const hf = createHandsFree({ focusLength: 60 });
  const s = run(hf, 'working', 0, 80);
  assert.equal(s.state, 'done');
  assert.equal(s.remaining, 0);
});

test('label names map to states', () => {
  assert.equal(normalizeLabel('On Phone'), 'phone');
  assert.equal(normalizeLabel('Away'), 'away');
  assert.equal(normalizeLabel('Working'), 'working');
  assert.equal(normalizeLabel('Class 4'), null);
});

test('collect=auto: focus round is working, break is phone, idle is skipped', () => {
  const here = { seen: true, here: true };
  assert.deepEqual(collectLabel('auto', { reachable: true, running: true, focusRound: true }, here), { label: 'working' });
  assert.deepEqual(collectLabel('auto', { reachable: true, running: true, focusRound: false }, here), { label: 'phone' });
  assert.ok(collectLabel('auto', { reachable: true, running: false, focusRound: false }, here).skip);
  assert.ok(collectLabel('auto', { reachable: false }, here).skip);
});

test('collect=auto: the watch setting being off does not turn focus into break', () => {
  // the app sends watch:false → app.focus is false, but focusRound keeps the real round
  const app = { reachable: true, running: true, focus: false, focusRound: true };
  assert.deepEqual(collectLabel('auto', app, { seen: true, here: true }), { label: 'working' });
});

test('collect skips an empty chair, except for the away class', () => {
  const nobody = { seen: true, here: false };
  assert.ok(collectLabel('working', null, nobody).skip);
  assert.ok(collectLabel('auto', { reachable: true, running: true, focusRound: false }, nobody).skip);
  assert.deepEqual(collectLabel('away', null, nobody), { label: 'away' });
  assert.ok(collectLabel('phone', null, { seen: false, here: false }).skip, 'waits for bodyPose');
  assert.deepEqual(collectLabel('working', null, null), { label: 'working' }, 'presence check off');
});

test("the app's personal-model labels are the sketch's labels", () => {
  // Pose.sketchLabel in Training.swift answers exactly "phone" or "working"
  assert.equal(normalizeLabel('phone'), 'phone');
  assert.equal(normalizeLabel('working'), 'working');
});

test('personal model: asks /model on start and every 30 s, no more', () => {
  const p = createPersonal();
  assert.equal(p.checkDue(0.2), true);
  assert.equal(p.checkDue(5), false);
  assert.equal(p.checkDue(29.9), false);
  assert.equal(p.checkDue(30.3), true);
});

test('personal model: no frames until the app says ready, then at most one a second', () => {
  const p = createPersonal();
  assert.equal(p.classifyDue(1, true), false, 'not asked yet');
  p.gotModel({ ready: false, knowsYou: 0.5, ownExamples: 12 });
  assert.equal(p.classifyDue(2, true), false, 'app says not ready');
  p.gotModel({ ready: true, knowsYou: 0.86, ownExamples: 48 });
  assert.equal(p.classifyDue(3, true), true);
  p.started(3);
  assert.equal(p.classifyDue(3.5, true), false, 'one in flight / under a second');
  p.gotAnswer({ label: 'phone', confidence: 0.9, personal: true }, 3.4);
  assert.equal(p.classifyDue(3.8, true), false, 'under a second since the last frame');
  assert.equal(p.classifyDue(4.1, true), true);
  assert.equal(p.classifyDue(4.1, false), false, 'bodyPose sees nobody: don\'t ask');
});

test('personal model: yours decides while its answer is fresh, then the desk model again', () => {
  const p = createPersonal();
  p.gotModel({ ready: true });
  const base = { raw: 'On phone', label: 'phone', confidence: 0.55 };
  assert.deepEqual(p.apply(base, 0, true), { ...base, by: 'desk model' });
  p.started(1); p.gotAnswer({ label: 'working', confidence: 0.93, personal: true }, 1.2);
  const g = p.apply(base, 2, true);
  assert.equal(g.label, 'working'); assert.equal(g.confidence, 0.93); assert.equal(g.by, 'yours'); assert.equal(g.raw, 'On phone');
  assert.equal(p.state(2), 'deciding');
  assert.equal(p.apply(base, 4, true).by, 'desk model', 'stale answer expires');
  assert.equal(p.apply(base, 2, false).by, 'desk model', 'not allowed right now');
});

test('personal model: personal:false, errors, garbage and app-closed all fall back to the desk model', () => {
  const base = { raw: 'Working', label: 'working', confidence: 0.8 };
  const answers = [
    { label: 'phone', confidence: 0.6, personal: false },     // the app's gate said no
    { label: 'phone', confidence: 'high', personal: true },   // junk
    { label: 'banana', confidence: 0.99, personal: true },
    { label: 'phone', confidence: 1.7, personal: true },
    null, undefined, {},
  ];
  for (const a of answers) {
    const p = createPersonal();
    p.gotModel({ ready: true });
    p.started(1); p.gotAnswer(a, 1.1);
    assert.equal(p.apply(base, 1.2, true).by, 'desk model', JSON.stringify(a));
    assert.equal(p.apply(base, 1.2, true).label, 'working');
  }
  const p = createPersonal();
  p.gotModel({ ready: true });
  p.started(1); p.gotAnswer({ label: 'phone', confidence: 0.9, personal: true }, 1.1);
  p.failed();                                  // fetch failed (app closed): drop yours at once
  assert.equal(p.apply(base, 1.2, true).by, 'desk model');
  p.gotAnswer({ label: 'phone', confidence: 0.9, personal: true }, 1.3);
  p.gotModel(null);                            // GET /model failed or answered not ready: off
  assert.equal(p.apply(base, 1.4, true).by, 'desk model');
  assert.equal(p.state(1.4), 'off');
  assert.equal(p.classifyDue(5, true), false);
});

console.log(`\n${passed} passed`);
