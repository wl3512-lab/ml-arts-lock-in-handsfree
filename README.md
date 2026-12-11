# lock in, hands-free

ML for the Arts final (Lucy Liu, Fall 2026). A study timer that starts when you sit down, pauses when you walk away, and dims when you pick up your phone, using a Teachable Machine image model trained on your own desk.

- `index.html`: proposal post
- `slides/`: proposal slides (arrow keys)
- `sketch/`: p5.js 1.11.10 + ml5 1.4.0 code sketch; `handsfree-logic.js` holds the rules
- `tests/`: `node tests/handsfree-logic.test.cjs`
- `TRAINING.md`: how to train the desk model

## Tests

Run the hands-free state and model-bridge tests with:

```sh
npm test
```

GitHub Actions runs this command for every push to `main` and every pull request.

## Project boundary

This repository contains the p5.js camera sketch and its supporting materials. It does not contain the native macOS lock in app or Apple Developer release configuration. The intended product is the Mac app; an iPhone version is out of scope. See [`HANDOFF.md`](HANDOFF.md) for the verified release handoff and next steps.
