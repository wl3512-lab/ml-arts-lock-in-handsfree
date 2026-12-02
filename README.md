# lock in, hands-free

ML for the Arts final (Lucy Liu, Fall 2026). A study timer that starts when you sit down, pauses when you walk away, and dims when you pick up your phone, using a Teachable Machine image model trained on your own desk.

- `index.html`: proposal post
- `slides/`: proposal slides (arrow keys)
- `sketch/`: p5.js 1.11.10 + ml5 1.4.0 code sketch; `handsfree-logic.js` holds the rules
- `tests/`: `node tests/handsfree-logic.test.cjs`
- `TRAINING.md`: how to train the desk model, and why the sketch adds a pose vote on top of it
