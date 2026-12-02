// node tests/handsfree-logic.test.cjs
const assert = require('assert');
const { createHandsFree, normalizeLabel, collectLabel, poseCue, votePhone } = require('../sketch/handsfree-logic.js');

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

// ── pose cue ──────────────────────────────────────────────────────────────
// Synthetic MoveNet keypoints in image pixels (y grows downward).
// Shoulders 100 px apart at y=200, so 1 shoulder width = 100 px.
const SHOULDERS = { left_shoulder: [110, 200], right_shoulder: [210, 200] };
const HEAD_UP = { nose: [160, 140], left_eye: [148, 128], right_eye: [172, 128], left_ear: [132, 132], right_ear: [188, 132] };
const HEAD_BIT_DOWN = { nose: [160, 155], left_eye: [148, 143], right_eye: [172, 143], left_ear: [132, 135], right_ear: [188, 135] };
const HEAD_DOWN = { nose: [160, 172], left_eye: [148, 162], right_eye: [172, 162], left_ear: [132, 145], right_ear: [188, 145] };
function pose(...parts) {
  const all = Object.assign({}, SHOULDERS, ...parts);
  return Object.entries(all).map(([name, v]) => ({ name, x: v[0], y: v[1], confidence: v[2] ?? 0.9 }));
}
// scale every point around (0,0): the same pose seen closer to / further from the camera
function scaled(kps, f) { return kps.map((k) => ({ ...k, x: k.x * f, y: k.y * f })); }

const TYPING = pose(HEAD_UP, { left_wrist: [120, 300], right_wrist: [200, 300] });
const READING = pose(HEAD_BIT_DOWN, { left_wrist: [100, 290], right_wrist: [220, 295] });
const PHONE_CHEST = pose(HEAD_BIT_DOWN, { left_wrist: [150, 250], right_wrist: [175, 252] });
const PHONE_FACE = pose(HEAD_UP, { left_wrist: [195, 165], right_wrist: [120, 300] });
const PHONE_LAP = pose(HEAD_DOWN, { left_wrist: [150, 300], right_wrist: [178, 305] });
const CHIN_REST = pose(HEAD_UP, { left_wrist: [162, 175], right_wrist: [120, 300] });

test('pose: typing (head up, hands on keyboard) reads not-phone', () => {
  const c = poseCue(TYPING);
  assert.ok(c.known);
  assert.ok(c.phone <= 0.2, `phone ${c.phone}`);
  assert.match(c.why, /head up/);
  assert.match(c.why, /hands on desk/);
});

test('pose: reading, head slightly down, hands on desk must NOT read phone', () => {
  const c = poseCue(READING);
  assert.ok(c.known);
  assert.ok(c.head > 0 && c.head < 0.6, `head ${c.head}`);
  assert.ok(c.phone < 0.3, `phone ${c.phone}`);
});

test('pose: phone held at chest with both hands reads phone', () => {
  const c = poseCue(PHONE_CHEST);
  assert.ok(c.phone >= 0.85, `phone ${c.phone}`);
  assert.match(c.why, /hands together at chest/);
});

test('pose: phone held up near the face reads phone', () => {
  const c = poseCue(PHONE_FACE);
  assert.ok(c.phone >= 0.7, `phone ${c.phone}`);
  assert.match(c.why, /a hand raised/);
});

test('pose: phone in lap, head down, hands together low reads phone', () => {
  const c = poseCue(PHONE_LAP);
  assert.ok(c.head >= 0.6, `head ${c.head}`);
  assert.ok(c.phone >= 0.85, `phone ${c.phone}`);
});

test('pose: chin on hand gives no opinion (the desk model decides)', () => {
  const c = poseCue(CHIN_REST);
  assert.equal(c.phone, 0.5);
  assert.match(c.why, /chin/);
});

test('pose: missing or low-confidence wrists = unknown, never phone', () => {
  const noWrists = poseCue(pose(HEAD_DOWN));
  assert.equal(noWrists.known, false);
  assert.equal(noWrists.phone, 0.5);
  assert.match(noWrists.why, /hands not in view/);
  // MoveNet guesses wrists that are out of frame, with low confidence: ignore those
  const ghost = poseCue(pose(HEAD_DOWN, { left_wrist: [150, 230, 0.1], right_wrist: [170, 232, 0.12] }));
  assert.equal(ghost.known, false);
  assert.equal(ghost.phone, 0.5);
  // one hand on the desk and the other unseen is a weaker "not phone" than both
  const one = poseCue(pose(HEAD_UP, { left_wrist: [120, 300] }));
  assert.ok(one.phone > poseCue(TYPING).phone && one.phone < 0.5, `one ${one.phone}`);
});

test('pose: no shoulders or empty input abstains', () => {
  assert.equal(poseCue([]).known, false);
  assert.equal(poseCue(null).phone, 0.5);
  assert.equal(poseCue(pose(HEAD_UP).filter((k) => k.name !== 'left_shoulder')).known, false);
});

test('pose: distance from the camera does not change the answer', () => {
  for (const kps of [TYPING, READING, PHONE_CHEST, PHONE_FACE, PHONE_LAP]) {
    const near = poseCue(scaled(kps, 1.6)), far = poseCue(scaled(kps, 0.6)), base = poseCue(kps);
    assert.ok(Math.abs(near.phone - base.phone) < 1e-9 && Math.abs(far.phone - base.phone) < 1e-9);
  }
});

test('pose: accepts `score` instead of `confidence`', () => {
  const kps = TYPING.map(({ confidence, ...k }) => ({ ...k, score: confidence }));
  assert.equal(poseCue(kps).phone, poseCue(TYPING).phone);
});

// ── the vote ──────────────────────────────────────────────────────────────
test('vote: the hoodie case. Desk model says phone 70%, pose says typing → not phone', () => {
  const v = votePhone({ phone: 0.7, working: 0.25, away: 0.05 }, poseCue(TYPING));
  assert.ok(v.phone < 0.7, `phone ${v.phone}`);
  assert.notEqual(v.label, 'phone');
});

test('vote: desk model unsure, pose sees a phone in the lap → phone', () => {
  const v = votePhone({ phone: 0.55, working: 0.4, away: 0.05 }, poseCue(PHONE_LAP));
  assert.equal(v.label, 'phone');
  assert.ok(v.confidence >= 0.7, `conf ${v.confidence}`);
});

test('vote: pose alone cannot call phone over a confident desk model', () => {
  const v = votePhone({ phone: 0.02, working: 0.95, away: 0.03 }, poseCue(PHONE_CHEST));
  assert.ok(v.phone < 0.7, `phone ${v.phone}`);
});

test('vote: when pose has no opinion, the desk model decides alone', () => {
  const probs = { phone: 0.9, working: 0.08, away: 0.02 };
  for (const p of [null, poseCue(pose(HEAD_UP)), poseCue(CHIN_REST)]) {
    const v = votePhone(probs, p);
    assert.equal(v.poseWeight, 0);
    assert.equal(v.label, 'phone');
    assert.ok(Math.abs(v.confidence - 0.9) < 1e-9);
  }
});

test('vote: away stays away, and unknown class names give no label', () => {
  assert.equal(votePhone({ phone: 0.05, working: 0.05, away: 0.9 }, null).label, 'away');
  assert.equal(votePhone({}, null).label, null);
});

console.log(`\n${passed} passed`);
