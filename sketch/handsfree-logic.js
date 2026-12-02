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

  // Your own camera model (the lock in app trains it on this Mac during "teach me you").
  // The app decides when it may overrule the desk model (unlocked, >= 30 of your own photos,
  // >= 80% sure of the frame); this only does the asking: GET /model every ~30 s, and while it
  // is ready one frame a second to POST /classify. Anything odd (app closed, error, an answer
  // that isn't clearly yours) means the desk model's guess stands, silently.
  // Labels line up on purpose: the app answers "phone" / "working", which normalizeLabel also gives.
  function createPersonal(options) {
    const o = Object.assign({ checkEvery: 30, classifyEvery: 1, holdFor: 2.5 }, options || {});
    let ready = false, busy = false, lastCheck = -Infinity, lastClassify = -Infinity, held = null;

    function usable(a) {
      return !!a && a.personal === true && typeof a.confidence === 'number' && isFinite(a.confidence)
        && a.confidence >= 0 && a.confidence <= 1 && (a.label === 'phone' || a.label === 'working' || a.label === 'away');
    }
    return {
      // true when it's time to ask GET /model again (and counts as asked)
      checkDue(t) { if (t - lastCheck < o.checkEvery) return false; lastCheck = t; return true; },
      gotModel(j) { ready = !!j && j.ready === true; if (!ready) held = null; },
      // true when a frame should go to POST /classify now; `allowed` is false when something else
      // says it shouldn't (e.g. bodyPose sees nobody: the model only knows phone vs working)
      classifyDue(t, allowed) { return ready && !busy && allowed !== false && t - lastClassify >= o.classifyEvery; },
      started(t) { busy = true; lastClassify = t; },
      skipped() { busy = false; },
      gotAnswer(a, t) { busy = false; held = usable(a) ? { label: a.label, confidence: a.confidence, at: t } : null; },
      failed() { busy = false; held = null; },
      // the guess to use for this moment: yours while its answer is fresh, otherwise the desk model's
      apply(base, t, allowed) {
        if (held && allowed !== false && t - held.at <= o.holdFor) {
          return { raw: base ? base.raw : held.label, label: held.label, confidence: held.confidence, by: 'yours' };
        }
        return base ? Object.assign({}, base, { by: 'desk model' }) : base;
      },
      state(t) { return !ready ? 'off' : (held && t - held.at <= o.holdFor ? 'deciding' : 'ready'); },
      options: o,
    };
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

  const api = { createHandsFree, createPersonal, normalizeLabel, collectLabel, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HandsFree = api;
})(this);
