// lock in, hands-free: turns a stream of webcam guesses into timer actions.
// Pure logic (no p5, no ml5) so it can be tested in node.
//
// Labels: "working" | "phone" | "away". Anything below minConf is ignored,
// so one shaky frame never starts, pauses or dims anything.
(function (root) {
  const DEFAULTS = {
    minConf: 0.7,      // ignore guesses below this confidence
    startHold: 5,      // seconds of "working" before the start countdown
    startCountdown: 5, // cancelable "starting…" before focus begins
    awayHold: 10,      // seconds of "away" before pausing
    backHold: 2,       // seconds of "working" before resuming / un-dimming
    phoneHold: 20,     // seconds of "phone" in a row before "phone down?"
    phoneGrace: 4,     // the model reading "working" for less than this mid-phone doesn't break the run
    phoneClear: 6,     // "phone down?" clears only after this long with no phone seen at all
    cancelQuiet: 60,   // after you cancel a start, don't auto-start for this long
    focusLength: 25 * 60,
  };

  function createHandsFree(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const s = {
      state: 'waiting', // waiting | starting | focus | paused | done
      dimmed: false,
      elapsed: 0,       // true focus seconds
      runLabel: null,   // label currently held
      runSince: 0,      // when that label started being held
      lastT: null,
      startAt: 0,
      pausedAt: 0,
      quietUntil: 0,
      phoneSince: null, // start of the current phone run
      lastPhone: -Infinity,
      corrections: 0,   // wrong pauses you undid (future training photos)
      events: [],
    };

    function log(t, msg) { s.events.push({ t, msg }); }
    function held(label, secs, t) { return s.runLabel === label && t - s.runSince >= secs; }

    function update(label, conf, t) {
      // focus time only grows while in focus
      if (s.lastT !== null && s.state === 'focus') s.elapsed += t - s.lastT;
      s.lastT = t;

      if (conf >= o.minConf && label !== s.runLabel) { s.runLabel = label; s.runSince = t; }
      // the phone run: 20 s in a row, forgiving a blip of under 2 s
      if (conf >= o.minConf) {
        if (label === 'phone') { if (s.phoneSince === null) s.phoneSince = t; s.lastPhone = t; }
        else if (s.phoneSince !== null && t - s.lastPhone > o.phoneGrace) s.phoneSince = null;
      }
      const phoneHeld = s.phoneSince !== null && t - s.phoneSince >= o.phoneHold;

      switch (s.state) {
        case 'waiting':
          if (t >= s.quietUntil && held('working', o.startHold, t)) {
            s.state = 'starting'; s.startAt = t + o.startCountdown; log(t, 'starting…');
          }
          break;
        case 'starting':
          if (s.runLabel === 'away') { s.state = 'waiting'; log(t, 'left before start'); }
          else if (t >= s.startAt) { s.state = 'focus'; log(t, 'focus started'); }
          break;
        case 'focus':
          if (held('away', o.awayHold, t)) {
            // take back the seconds you were already gone
            s.elapsed = Math.max(0, s.elapsed - o.awayHold);
            s.state = 'paused'; s.pausedAt = t; s.dimmed = false; log(t, 'paused (away)');
          } else if (!s.dimmed && phoneHeld) {
            s.dimmed = true; log(t, 'phone 20 s · phone down?');
          } else if (s.dimmed && t - s.lastPhone >= o.phoneClear) {
            s.dimmed = false; log(t, 'back');
          }
          if (s.elapsed >= o.focusLength) { s.elapsed = o.focusLength; s.state = 'done'; log(t, 'focus done'); }
          break;
        case 'paused':
          if (held('working', o.backHold, t)) { s.state = 'focus'; log(t, 'resumed'); }
          break;
      }
      return snapshot();
    }

    // You tapped "cancel" during the countdown.
    function cancelStart(t) {
      if (s.state !== 'starting') return snapshot();
      s.state = 'waiting'; s.quietUntil = t + o.cancelQuiet; log(t, 'start canceled');
      return snapshot();
    }

    // It paused but you were there: resume and give every second back.
    function undoPause(t) {
      if (s.state !== 'paused') return snapshot();
      s.elapsed = Math.min(o.focusLength, s.elapsed + o.awayHold + (t - s.pausedAt));
      s.state = 'focus'; s.lastT = t; s.corrections += 1; log(t, 'wrong pause, time given back');
      return snapshot();
    }

    function snapshot() {
      return {
        state: s.state, dimmed: s.dimmed, phoneAlert: s.dimmed, elapsed: s.elapsed,
        remaining: Math.max(0, o.focusLength - s.elapsed),
        countdown: s.state === 'starting' ? Math.max(0, s.startAt - (s.lastT || 0)) : 0,
        label: s.runLabel, corrections: s.corrections, events: s.events.slice(-6),
        // seconds of the current phone run (0 = not on the phone), for the orb's countdown
        phoneFor: s.phoneSince !== null && s.lastT !== null ? Math.max(0, s.lastT - s.phoneSince) : 0,
        away: s.state === 'paused',
      };
    }

    return { update, cancelStart, undoPause, snapshot, options: o };
  }

  // Map whatever you named your Teachable Machine classes to the 3 states.
  function normalizeLabel(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('phone')) return 'phone';
    if (n.includes('away') || n.includes('empty') || n.includes('nobody') || n.includes('gone')) return 'away';
    if (n.includes('work') || n.includes('study') || n.includes('desk') || n.includes('focus')) return 'working';
    return null;
  }

  // ?collect: which training folder this photo goes in, or why it's skipped.
  // "auto" follows the lock in app: focus round = working, break = phone.
  // person is bodyPose's presence check (null when the check is off).
  function collectLabel(collect, app, person) {
    let label = collect;
    if (collect === 'auto') {
      if (!app || !app.reachable) return { skip: 'open the lock in app' };
      if (app.focusRound) label = 'working';
      else if (app.running) label = 'phone';
      else return { skip: 'no focus round or break running' };
    }
    if (label !== 'away' && person) {
      if (!person.seen) return { skip: 'bodyPose still loading' };
      // an empty chair is neither "working" nor "phone"
      if (!person.here) return { skip: 'nobody in frame' };
    }
    return { label };
  }

  // ── Pose cue: a second opinion on "phone" from bodyPose (MoveNet) keypoints ──
  // The desk model looks at the whole picture, so it can learn the wrong thing
  // (a hoodie, a lamp). The pose cue only looks at where your head and hands are.
  // Every distance is divided by shoulder width, so sitting closer to or further
  // from the camera doesn't change the answer. Image y grows downward.
  const POSE = {
    minConf: 0.3,     // keypoints below this confidence count as "not seen"
    minShoulder: 20,  // px; shoulders closer than this = too far / side-on, abstain
    earDrop: [0.14, 0.30],  // nose below the ear line (÷ shoulder width): level → fully down
    noseHeight: [0.50, 0.25], // nose above the shoulder line: level → fully down
    together: 0.35,   // wrists closer than this (÷ shoulder width) = both hands on one thing
    chest: 0.55,      // wrists above shoulders + this = raised (chest to face)
    aboveHead: 0.4,   // wrists higher than nose − this = stretching, not a phone
    chin: { dx: 0.15, dy: [0.1, 0.4] }, // a wrist right under the nose = chin on hand?
  };

  function ramp(v, from, to) { return Math.max(0, Math.min(1, (v - from) / (to - from))); }

  // keypoints: MoveNet's [{ name, x, y, confidence }] (ml5 1.x; `score` also works).
  // Returns { phone: 0..1, why, known, head, hands }.
  //   phone 0.5 = no opinion. Above = looks like a phone, below = looks like work.
  //   known false = the hands aren't seen well enough to say anything (never "phone").
  function poseCue(keypoints, options) {
    const o = Object.assign({}, POSE, options || {});
    const k = {};
    for (const p of keypoints || []) {
      const c = p.confidence != null ? p.confidence : (p.score != null ? p.score : 0);
      if (p && p.name && c >= o.minConf) k[p.name] = p;
    }
    const abstain = (why) => ({ phone: 0.5, why, known: false, head: null, hands: 'unknown' });

    const ls = k.left_shoulder, rs = k.right_shoulder;
    if (!ls || !rs) return abstain('shoulders not in view');
    const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (sw < o.minShoulder) return abstain('too far or side-on');
    const shoulderY = (ls.y + rs.y) / 2;

    // (a) head pitched down: the nose drops below the ear (or eye) line and sinks toward the shoulders
    let head = null;
    const nose = k.nose;
    if (nose) {
      const parts = [];
      const ears = [k.left_ear, k.right_ear].filter(Boolean);
      const eyes = [k.left_eye, k.right_eye].filter(Boolean);
      if (ears.length) parts.push(ramp((nose.y - ears.reduce((a, e) => a + e.y, 0) / ears.length) / sw, o.earDrop[0], o.earDrop[1]));
      // eyes sit ~0.04 shoulder widths below the ears on a level head
      else if (eyes.length) parts.push(ramp((nose.y - eyes.reduce((a, e) => a + e.y, 0) / eyes.length) / sw + 0.04, o.earDrop[0], o.earDrop[1]));
      parts.push(ramp((shoulderY - nose.y) / sw, o.noseHeight[0], o.noseHeight[1]));
      head = parts.reduce((a, b) => a + b, 0) / parts.length;
    }
    const h = head || 0; // unknown head never pushes toward phone
    const headWord = head === null ? 'head not seen' : head >= 0.6 ? 'head down' : head >= 0.25 ? 'head a bit down' : 'head up';

    // (b) where the wrists are. (c) a wrist we can't see is "unknown", never "phone".
    const wrists = [k.left_wrist, k.right_wrist].filter(Boolean);
    if (!wrists.length) return Object.assign(abstain('hands not in view'), { head });
    const zone = (w) => {
      if (nose && w.y < nose.y - o.aboveHead * sw) return 'high';
      if (nose && Math.abs(w.x - nose.x) < o.chin.dx * sw &&
          w.y > nose.y + o.chin.dy[0] * sw && w.y < nose.y + o.chin.dy[1] * sw) return 'chin';
      return w.y <= shoulderY + o.chest * sw ? 'raised' : 'low';
    };
    const zones = wrists.map(zone);
    const count = (z) => zones.filter((x) => x === z).length;

    let phone, hands;
    if (wrists.length === 2 && Math.abs(wrists[0].x - wrists[1].x) < o.together * sw &&
        Math.abs(wrists[0].y - wrists[1].y) < o.together * sw && !count('high')) {
      // two-thumb scrolling: both hands meet in front of you
      if (count('low') === 2) { phone = 0.6 + 0.35 * h; hands = 'hands together, low'; }
      else { phone = 0.85 + 0.15 * h; hands = 'hands together at chest'; }
    } else if (count('raised')) {
      const n = count('raised');
      phone = (n === 2 ? 0.85 : 0.72) + 0.15 * h;
      hands = n === 2 ? 'both hands raised' : 'a hand raised';
    } else if (count('chin')) {
      // chin on hand looks just like a phone held at the face: let the desk model decide
      phone = 0.5; hands = 'hand at chin (or phone at face?)';
    } else if (count('low') === wrists.length) {
      // hands down on the desk or keyboard. Head down here = reading or writing, not a phone.
      phone = wrists.length === 2 ? 0.1 + 0.15 * h : 0.3 + 0.2 * h;
      hands = wrists.length === 2 ? 'hands on desk' : 'a hand on desk, other not seen';
    } else {
      phone = 0.3; hands = 'hands up high (stretching?)';
    }
    phone = Math.max(0, Math.min(1, phone));
    return { phone, why: `${headWord}, ${hands}`, known: true, head, hands };
  }

  // The vote: desk model (Teachable Machine) + pose cue → one guess.
  // probs: the desk model's { working, phone, away } (from all its classes).
  // pose: poseCue(...) or null. The pose cue gets up to POSE_WEIGHT of the
  // "phone" vote, and less the closer it is to 0.5 (no opinion).
  const POSE_WEIGHT = 0.5;
  function votePhone(probs, pose, weight) {
    const W = weight == null ? POSE_WEIGHT : weight;
    const pr = probs || {};
    const tmPhone = pr.phone || 0, working = pr.working || 0, away = pr.away || 0;
    if (tmPhone + working + away <= 0) return { label: null, confidence: 0, phone: 0, poseWeight: 0 };
    const sure = pose && pose.known ? Math.min(1, Math.abs(pose.phone - 0.5) * 2.5) : 0;
    const w = W * sure;
    const phone = (1 - w) * tmPhone + w * (pose ? pose.phone : 0);
    // the rest of the vote goes to the desk model's best non-phone class, in proportion
    const rest = working + away;
    const other = away > working ? 'away' : 'working';
    const otherConf = rest > 0 ? (1 - phone) * Math.max(working, away) / rest : 1 - phone;
    return phone >= otherConf
      ? { label: 'phone', confidence: phone, phone, poseWeight: w }
      : { label: other, confidence: otherConf, phone, poseWeight: w };
  }

  const api = { createHandsFree, normalizeLabel, collectLabel, poseCue, votePhone, DEFAULTS, POSE, POSE_WEIGHT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HandsFree = api;
})(this);
