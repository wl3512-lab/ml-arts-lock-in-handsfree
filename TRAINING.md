# Training the desk model (about 15 minutes)

1. Open https://teachablemachine.withgoogle.com/train/image at the desk where you study, laptop in its usual spot, usual lighting.
2. Make 3 classes, named exactly: `working`, `phone`, `away`.
3. Record each one with "Webcam → Hold to record", about 150–250 images per class:
   - **working**: typing, reading, writing on paper, leaning in, leaning back, chin on hand, headphones on and off.
   - **phone**: phone in hand at chest, in lap, held up near the face, scrolling with both hands.
   - **away**: empty chair, chair pushed in, chair turned, you standing behind it, someone walking past.
   Move around while recording; a model trained on one pose breaks the moment you shift.
4. Train (defaults are fine). Check the preview: each class should hit 80%+ when you act it out.
5. Export Model → Tensorflow.js → Upload (shareable link) → copy the link.
6. Open the sketch (https://wl3512-lab.github.io/ml-arts-lock-in-handsfree/sketch/), paste the link, Load model. It remembers the link.
7. Try it: sit and work (focus starts after a 5 s countdown you can cancel), walk away for ~10 s (pauses), pick up your phone for ~20 s (ring dims).

Write down anything it gets wrong (light change, hoodie, night) — that is the "where it fails" part of the documentation.

Optional second session: record again at night or in a different spot and retrain with both sets, then compare.

## Why pose + TM

**What went wrong.** A desk model trained at night, under a dim lamp, in a purple hoodie (working 616, phone 562, away 479 photos) read **phone ~70%** when the same person sat face-on with the hoodie off and no phone at all. Teachable Machine learns from the whole picture, and in that training set the hoodie happened to line up with the classes, so the model learned clothing instead of the phone. More photos in the same hoodie won't fix that; only more variety will.

**What the sketch does about it.** bodyPose (MoveNet) is already running for the presence check, and it finds your nose, eyes, ears, shoulders and wrists. `poseCue()` in `handsfree-logic.js` turns those points into a second opinion on "phone":

- **head down**: the nose drops below the ear line and sinks toward the shoulders
- **hands**: both wrists together in front of you (two-thumb scrolling), or a hand raised between chest and face, looks like a phone. Both hands down on the desk or keyboard looks like work.
- **can't see your hands** (out of frame, or MoveNet unsure): no opinion. It never says "phone" from the head alone, so reading with your head down and hands on the desk isn't a phone.
- **chin on hand**: no opinion either, because it looks just like holding a phone at your face.

Every distance is divided by your shoulder width, so it works the same whether you sit close to the camera or lean back.

**How the vote works.** The pose cue gets up to half of the "phone" vote, and less the closer it is to no opinion. So:

| desk model says | pose sees | result |
|---|---|---|
| phone 70% (the hoodie case) | head up, hands on keyboard | ~40% phone, not a phone |
| phone 55% (unsure) | head down, hands together in lap | ~72% phone, counts |
| working 95% | phone at chest | ~45% phone, still not a phone |
| phone 90% | hands not in view | 90%, desk model alone |

Neither model can call "phone" on its own against a confident other. The 20 s phone hold and the grace period work exactly as before; the vote only changes what goes into them.

**Seeing why.** Under `sees:` the sketch now shows the pose reason, e.g. `pose 92% phone: head down, hands together, low`. The `?trace=1` log has it too (`posecue`).

**What it can't fix.** If your hands are out of frame the pose cue stays quiet and the desk model decides alone, so still train in a few different tops, lights and times of day. The pose thresholds live in `POSE` at the top of `poseCue()` if your camera sits much higher or lower than a laptop's.
