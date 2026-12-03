// lock in, hands-free — code sketch for the ML Arts final proposal.
// A Teachable Machine image model (week 2, transfer learning) watches the desk;
// handsfree-logic.js turns its guesses into start / pause / dim.
// Based on the class example "Image Classification with Teachable Machine and ml5.js".

let video, classifier, bodyPose, hf, personal;
// Presence check: a pretrained bodyPose (MoveNet) decides "is anyone here?",
// which works in any room. The desk model only decides working vs phone.
// Without it, an empty room the desk model never saw can read as "phone 100%".
let presenceCheck = true;
let tmGuess = null;            // last desk-model result
let person = { here: false, score: 0, seen: false };
const PERSON_MIN = 0.3;        // mean confidence of nose, eyes, shoulders
const PERSON_WINDOW = 1.5;     // seconds of misses before bodyPose says nobody
const poseHist = [];
let mode = 'demo';            // 'demo' (keys) or 'model'
let guess = { label: 'away', confidence: 1, raw: 'away' };
let snap;

const COLORS = {
  waiting: [201, 184, 255], starting: [201, 184, 255], focus: [159, 211, 255],
  paused: [140, 146, 190], done: [255, 217, 138],
};
const PHONE_YELLOW = [255, 214, 90];
// The lock in menu bar app listens here (PhoneBridge.swift); nothing leaves the Mac.
const BRIDGE = 'http://127.0.0.1:8779';
const MENUBAR = BRIDGE + '/phone';
// Your own camera model (trained in the lock in app, "teach me you"; it never leaves this Mac).
// When the app says it's ready, a small frame goes to the app once a second and its answer
// replaces the desk model's guess, but only when the app says it's sure (>= 80%, see
// PersonalBridge.swift). The app closed, an error, or "not sure": the desk model stands.
const personalCanvas = document.createElement('canvas');
personalCanvas.width = personalCanvas.height = 224;
// Watch mode (?watch=1): the lock in menu bar app opens this page when a focus
// round starts. The app owns the timer; this page only watches for your phone,
// and the camera is on only while the app is in focus.
const WATCH = new URLSearchParams(location.search).has('watch');
// focus: watch the camera now (off when the app's watch setting is off); focusRound: the raw round
let app = { reachable: false, running: false, focus: false, focusRound: false, remaining: 0 };
let cameraOn = true, lastPoll = -10;
// ?trace=1: a test log, one line every 0.5 s, sent to the lock in app
// (127.0.0.1:8779/trace → ~/Library/Application Support/StudyTimerBar/sketch-trace.jsonl)
const TRACE = new URLSearchParams(location.search).has('trace');
let lastTrace = 0, traceBuf = [], lastEventCount = 0;
// ?collect=working (or phone / away): while you study, save a mirrored 224×224
// webcam photo every 3 s via the lock in app to ~/Pictures/lock in training/<label>/,
// ready to upload into that Teachable Machine class.
// ?collect=auto: label from the lock in app instead: focus round → working,
// break → phone. The camera stays on through breaks, frames with nobody in
// them are skipped, and this tab never sends "phone down?".
const COLLECT = new URLSearchParams(location.search).get('collect');
const AUTO = COLLECT === 'auto';
let lastShot = 0;
const shots = {};
const shotCanvas = document.createElement('canvas');
shotCanvas.width = shotCanvas.height = 224;
let phoneWas = false, lastBeat = 0, secsSent = -1, awayWas = null;
let busyTM = false, busyPose = false, poseReady = false, lastUpdate = 0;

function setup() {
  createCanvas(windowWidth, windowHeight).parent(document.querySelector('main'));
  video = createCapture(VIDEO, { flipped: true });
  video.size(320, 240);
  video.hide();
  reset();
  personal = HandsFree.createPersonal();

  // Lucy's desk model ships in sketch/model/, so the page starts watching with no paste.
  select('#modelUrl').value(readSaved() || 'model/');
  select('#load').mousePressed(loadDeskModel);
  select('#demo').mousePressed(() => { mode = 'demo'; status('Demo mode: keys 1 working, 2 phone, 3 away.'); });
  select('#len').changed(reset);
  select('#cancel').mousePressed(() => { snap = hf.cancelStart(now()); });
  select('#undo').mousePressed(() => { snap = hf.undoPause(now()); });
  select('#presence').changed(() => { presenceCheck = select('#presence').elt.checked; combine(); });
  bodyPose = ml5.bodyPose('MoveNet', { flipped: true }, () => { poseReady = true; });
  loadDeskModel();
  startTicker();
  if (WATCH) document.body.classList.add('watch');
  // ask for notification permission on the first click (browsers need a click)
  document.addEventListener('click', () => {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }, { once: true });
}

// Chrome stops drawing (and ml5's own loops) when this tab isn't on screen.
// A worker's timer keeps going, so the models and the timer keep running
// while you're in another tab or app: that's when "phone down?" matters most.
function startTicker() {
  const src = 'setInterval(() => postMessage(0), 200);';
  const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = tick;
}

function tick() {
  if (WATCH || AUTO) {
    const t0 = now();
    if (t0 - lastPoll >= 2) { lastPoll = t0; pollApp(); }
    if (!cameraOn) { if (!AUTO && liveWhileOff()) releaseCamera(); phoneSignals(t0); return; }
  }
  if (video && video.elt && video.elt.paused) video.elt.play().catch(() => {});
  if (mode === 'model' && classifier && !busyTM) {
    busyTM = true;
    classifier.classify(video, (r) => { busyTM = false; gotResult(r); });
  }
  if (presenceCheck && poseReady && !busyPose) {
    busyPose = true;
    bodyPose.detect(video, (r) => { busyPose = false; gotPoses(r); });
  }
  personalTick(now());
  const t = now();
  if (t - lastUpdate >= 0.1 && guess.label) { lastUpdate = t; snap = hf.update(guess.label, guess.confidence, t); }
  phoneSignals(t);
  if (TRACE) traceTick(t);
  if (COLLECT) collectTick(t);
}

// The model only knows phone vs working, not whether anyone is there: if bodyPose is
// sure nobody is in frame, leave the call to the desk model + bodyPose as before.
function personalAllowed() { return !(presenceCheck && person.seen && !person.here); }

// A 224 px centre-crop JPEG of the current frame, NOT mirrored: the app trained on
// unmirrored photos (the desk model's frames are mirrored; this one isn't). Never stored.
function personalFrame() {
  const v = video && video.elt;
  if (!v || !v.videoWidth || v.paused) return null;
  const side = Math.min(v.videoWidth, v.videoHeight);
  const g = personalCanvas.getContext('2d');
  g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, 224, 224);
  return personalCanvas.toDataURL('image/jpeg', 0.8);
}

function personalTick(t) {
  if (!personal) return;
  if (personal.checkDue(t)) {
    fetch(BRIDGE + '/model', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(j => personal.gotModel(j))
      .catch(() => personal.gotModel(null));   // app not running: desk model only
  }
  if (mode !== 'model' || !tmGuess || !personal.classifyDue(t, personalAllowed())) return;
  const frame = personalFrame();
  if (!frame) return;
  personal.started(t);
  fetch(BRIDGE + '/classify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: frame, base: { label: tmGuess.label || tmGuess.raw, confidence: tmGuess.confidence } }),
  })
    .then(r => (r.ok ? r.json() : Promise.reject()))
    .then(j => { personal.gotAnswer(j, now()); combine(); })
    .catch(() => { personal.failed(); combine(); });
}

function collectTick(t) {
  if (t - lastShot < 3 || !video || !video.elt.videoWidth) return;
  lastShot = t;
  const v = video.elt, side = Math.min(v.videoWidth, v.videoHeight);
  const g = shotCanvas.getContext('2d');
  g.save(); g.translate(224, 0); g.scale(-1, 1);   // mirrored, like the model sees it
  g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, 224, 224);
  g.restore();
  // Skip black frames (camera asleep or lid shut): 12,700 of the first 14,252 were black.
  const px = g.getImageData(0, 0, 224, 224).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 64) sum += px[i] + px[i + 1] + px[i + 2];
  if (sum / (px.length / 64) / 3 < 12) { status(`Collecting (${COLLECT}): camera looks dark, skipping`); return; }
  const pick = HandsFree.collectLabel(COLLECT, app, presenceCheck ? person : null);
  if (pick.skip) { status(`Collecting (${COLLECT}): ${pick.skip}, skipping`); return; }
  const label = pick.label;
  fetch(`http://127.0.0.1:8779/frame?label=${encodeURIComponent(label)}`, { method: 'POST', body: shotCanvas.toDataURL('image/jpeg', 0.9) })
    .then(() => {
      shots[label] = (shots[label] || 0) + 1;
      const counts = Object.entries(shots).map(([k, n]) => `${n} ${k}`).join(', ');
      status(`Collecting (${COLLECT}): ${counts} saved to Pictures/lock in training/`);
    })
    .catch(() => status('Collect mode needs the lock in app open.'));
}

function traceTick(t) {
  if (t - lastTrace < 0.5) return;
  lastTrace = t;
  const ev = snap.events.length ? snap.events[snap.events.length - 1] : null;
  traceBuf.push(JSON.stringify({
    t: Math.round(t * 10) / 10, clock: new Date().toLocaleTimeString(),
    tm: tmGuess ? `${tmGuess.raw} ${Math.round(tmGuess.confidence * 100)}` : null,
    pose: Math.round(person.score * 100), here: person.here,
    sees: `${guess.label} ${Math.round(guess.confidence * 100)} ${guess.by || ''}`.trim(),
    state: snap.state, phone: !!snap.phoneAlert, last: ev ? `${fmt(ev.t)} ${ev.msg}` : null,
  }));
  if (traceBuf.length >= 2) {
    fetch('http://127.0.0.1:8779/trace', { method: 'POST', body: traceBuf.join('\n') }).catch(() => {});
    traceBuf = [];
  }
}

function pollApp() {
  fetch('http://127.0.0.1:8779/session', { cache: 'no-store' })
    .then(r => r.json())
    .then(j => { app = { reachable: true, running: !!j.running, focus: !!j.focus, focusRound: !!j.focus, remaining: j.remaining || 0 };
                 if (j.watch === false) app.focus = false; syncCamera(); })
    .catch(() => { app = { reachable: false, running: false, focus: false, focusRound: false, remaining: 0 }; syncCamera(); });
}

// camera on only while the app is in a focus round (always on while auto-collecting).
// One request at a time: polls come every 2 s and the camera can take longer than
// that to start, and a second stream that never got stopped kept the light on
// after the session. A stream that arrives after focus ended is stopped at once.
let camOpening = false;
function syncCamera() {
  if (AUTO) return;
  if (app.focus && !cameraOn && !camOpening) {
    camOpening = true;
    navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } }).then(stream => {
      camOpening = false;
      if (!app.focus) { stopStream(stream); return; }
      stopStream(video.elt.srcObject);
      video.elt.srcObject = stream; video.elt.play().catch(() => {});
      cameraOn = true; reset();
    }).catch(() => { camOpening = false; });
  } else if (!app.focus && cameraOn) {
    releaseCamera();
    cameraOn = false; reset(); snap = hf.snapshot();
  }
}

function stopStream(st) { if (st && st.getTracks) st.getTracks().forEach(tr => tr.stop()); }
function releaseCamera() {
  if (!video || !video.elt) return;
  stopStream(video.elt.srcObject);
  video.elt.srcObject = null;
}
// a stream that turned up while the camera should be off (p5's own first capture
// finishing late, say): stop it
function liveWhileOff() {
  const st = video && video.elt && video.elt.srcObject;
  return !!(st && st.getTracks && st.getTracks().some(tr => tr.readyState === 'live'));
}
window.addEventListener('pagehide', releaseCamera);

// 20 s of phone in a row: tell the menu bar app (yellow pulsing ring + one
// notification); if the app isn't running, the browser notifies instead.
function phoneSignals(t) {
  // auto-collect: being on your phone during a break is the point, not an alert
  const on = !!snap.phoneAlert && !AUTO;
  document.title = on ? '📵 phone down?'
    : WATCH ? (cameraOn ? 'lock in · watching' : 'lock in · camera off')
    : (snap.state === 'focus' ? `${fmt(snap.remaining)} · locked in` : 'lock in, hands-free');
  if (on !== phoneWas || (on && t - lastBeat > 5)) {
    const first = on && !phoneWas;
    phoneWas = on; lastBeat = t;
    fetch(MENUBAR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: on }) })
      .catch(() => { if (first) browserNotify(); });
  }
  // The orb counts down: send whole seconds on the phone (0 when it's down), once a second.
  // Old app versions ignore "seconds" and keep using the 20 s alert above.
  const secs = Math.floor(snap.phoneFor || 0);
  if (secs !== secsSent) {
    if (secs > 0 || secsSent > 0) {
      fetch(MENUBAR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: secs > 0, seconds: secs }) }).catch(() => {});
    }
    secsSent = secs;
  }
  // Away (the timer paused because you stepped out): the orb freezes.
  const away = !!snap.away;
  if (away !== awayWas) {
    awayWas = away;
    fetch(MENUBAR.replace('/phone', '/away'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ away }) }).catch(() => {});
  }
}

function browserNotify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  new Notification('phone down?', { body: "Your phone's been up for 20 seconds. Your focus timer is still going.", tag: 'phone-down' });
}

function gotPoses(poses) {
  const names = ['nose', 'left_eye', 'right_eye', 'left_shoulder', 'right_shoulder'];
  let best = 0;
  for (const p of poses || []) {
    const ks = p.keypoints.filter(k => names.includes(k.name));
    const mean = ks.reduce((a, k) => a + (k.confidence ?? k.score ?? 0), 0) / (ks.length || 1);
    best = max(best, mean);
  }
  // bodyPose sometimes misses you for a single frame (no body found at all),
  // so "nobody here" needs ~1.5 s of misses: use the best score in that window.
  const t = now();
  poseHist.push({ t, score: best });
  while (poseHist.length && t - poseHist[0].t > PERSON_WINDOW) poseHist.shift();
  const recent = Math.max(...poseHist.map(p => p.score));
  person = { here: recent >= PERSON_MIN, score: recent, seen: true };
  combine();
}

// Merge the two models into one guess for handsfree-logic.js.
function combine() {
  if (mode !== 'model' || !tmGuess) return;
  // your own model's answer (when the app is running, ready and sure) stands in for the desk model's
  const tg = personal ? personal.apply(tmGuess, now(), personalAllowed()) : { ...tmGuess, by: 'desk model' };
  if (tg.label === 'phone' && tg.confidence >= hf.options.minConf) {
    // a phone held up can hide your face from bodyPose, but a phone means you're here
    guess = { ...tg };
  } else if (presenceCheck && person.seen && !person.here) {
    guess = { raw: tmGuess.raw, label: 'away', confidence: 1 - person.score, by: 'bodyPose' };
  } else if (presenceCheck && person.seen && tg.label === 'away') {
    // someone is clearly in frame, so "away" is the desk model being unsure: call it working
    guess = { raw: tmGuess.raw, label: 'working', confidence: person.score, by: 'bodyPose' };
  } else {
    guess = { ...tg };
  }
}

function reset() {
  hf = WATCH
    ? HandsFree.createHandsFree({ startHold: 0, startCountdown: 0, focusLength: 99 * 3600 })
    : HandsFree.createHandsFree({ focusLength: Number(select('#len').value()) });
  snap = hf.snapshot();
}

function loadDeskModel() {
  let url = select('#modelUrl').value().trim();
  if (!url) { status('Paste your Teachable Machine model link first.'); return; }
  if (url.endsWith('model.json')) url = url.slice(0, -'model.json'.length);
  if (!url.endsWith('/')) url += '/';
  url = new URL(url, location.href).href;
  status('Loading model…');
  try { localStorage.setItem('handsfree-model', url); } catch (e) { /* private window */ }
  classifier = ml5.imageClassifier(url + 'model.json', { flipped: true }, () => {
    mode = 'model';
    status('Model loaded. It is watching your desk.');
  });
}

function gotResult(results) {
  if (!results || !results.length) return;
  const top = results[0];
  tmGuess = { raw: top.label, label: HandsFree.normalizeLabel(top.label), confidence: top.confidence };
  combine();
}

function keyPressed() {
  if (mode !== 'demo') return;
  const map = { '1': 'working', '2': 'phone', '3': 'away' };
  if (map[key]) guess = { label: map[key], raw: map[key], confidence: 1 };
}

function draw() {
  // the logic is fed by tick() (it keeps running in the background)
  drawSky();
  drawRing();
  drawCamera();
  select('#log').html(snap.events.map(e => `${fmt(e.t)}  ${e.msg}`).join('\n') +
    (snap.corrections ? `\n\nwrong pauses fixed: ${snap.corrections}` : ''));
}

function drawSky() {
  background(11, 14, 34);
  noStroke();
  const c = snap.phoneAlert ? PHONE_YELLOW : COLORS[snap.state];
  // the aura breathes every 6 s, like lock in; on "phone down?" it pulses fast
  const breath = snap.phoneAlert ? pulse() : 0.5 + 0.5 * sin((millis() / 6000) * TWO_PI);
  const glow = snap.phoneAlert ? 1.6 : 1;
  for (let r = 420; r > 0; r -= 20) {
    fill(c[0], c[1], c[2], (4 + breath * 4) * glow);
    circle(width / 2 + (WATCH ? 0 : 120), height / 2 + (WATCH ? 80 : 0), r * 1.6);
  }
}

function drawRing() {
  const cx = width / 2 + (WATCH ? 0 : 120), cy = height / 2 + (WATCH ? 80 : 0), d = min(320, height * (WATCH ? 0.45 : 0.5));
  const c = snap.phoneAlert ? PHONE_YELLOW : COLORS[snap.state];
  const a = snap.phoneAlert ? 120 + 135 * pulse() : 255;
  noFill();
  strokeWeight(snap.phoneAlert ? 14 + 6 * pulse() : 14);
  stroke(255, 255, 255, 25);
  circle(cx, cy, d);
  const total = hf.options.focusLength;
  const p = snap.elapsed / total;
  stroke(c[0], c[1], c[2], a);
  strokeCap(ROUND);
  if (p > 0) arc(cx, cy, d, d, -HALF_PI, -HALF_PI + p * TWO_PI);

  noStroke();
  fill(238, 241, 255, a);
  textAlign(CENTER, CENTER);
  textFont('Silkscreen');
  textSize(d * 0.2);
  text(fmt(WATCH ? app.remaining : snap.remaining), cx, cy - 6);
  textSize(14);
  fill(c[0], c[1], c[2], a);
  const words = {
    waiting: 'sit down to start',
    starting: `starting in ${ceil(snap.countdown)}…`,
    focus: snap.dimmed ? 'phone down?' : 'locked in',
    paused: 'paused · you stepped away',
    done: 'done ✦',
  };
  let word = words[snap.state];
  if (WATCH) {
    if (!app.reachable) word = 'open the lock in app';
    else if (!cameraOn) word = app.running ? 'break · camera off' : 'no session · camera off';
    else if (snap.state === 'paused') word = 'you stepped away';
    else word = snap.phoneAlert ? 'phone down?' : 'watching for your phone';
  }
  text(word, cx, cy + d * 0.18);
}

function drawCamera() {
  const w = WATCH ? 160 : 200, h = WATCH ? 120 : 150, x = width - w - 20, y = 20;
  if (mode === 'model') image(video, x, y, w, h);
  else { fill(255, 255, 255, 15); noStroke(); rect(x, y, w, h, 10); }
  fill(238, 241, 255);
  textFont('system-ui');
  textAlign(LEFT, TOP);
  textSize(12);
  const lbl = guess.label || `? (${guess.raw})`;
  text(`sees: ${lbl}  ${(guess.confidence * 100).toFixed(0)}%${guess.by ? '  (' + guess.by + ')' : ''}`, x, y + h + 8);
  if (mode === 'model') {
    fill(238, 241, 255, 150);
    text(`desk model: ${tmGuess ? tmGuess.raw + ' ' + (tmGuess.confidence * 100).toFixed(0) + '%' : '…'}`, x, y + h + 40);
    const ps = personal ? personal.state(now()) : 'off';
    text(`your model: ${ps === 'off' ? 'off (app closed or not ready)' : ps === 'deciding' ? 'deciding' : 'ready, not sure'}`, x, y + h + 72);
    text(`bodyPose: ${person.seen ? (person.here ? 'person' : 'nobody') + ' ' + (person.score * 100).toFixed(0) + '%' : 'loading…'}`, x, y + h + 56);
  }
  fill(255, 255, 255, 30);
  rect(x, y + h + 28, w, 5, 3);
  fill(guess.confidence >= hf.options.minConf ? color(166, 240, 207) : color(255, 160, 160));
  rect(x, y + h + 28, w * guess.confidence, 5, 3);
}

function pulse() { return 0.5 + 0.5 * sin((millis() / 1100) * TWO_PI); }
function status(msg) { select('#status').html(msg); }
function now() { return millis() / 1000; }
function fmt(sec) { sec = max(0, round(sec)); return `${floor(sec / 60)}:${nf(sec % 60, 2)}`; }
function readSaved() { try { return localStorage.getItem('handsfree-model'); } catch (e) { return null; } }
function windowResized() { resizeCanvas(windowWidth, windowHeight); }
