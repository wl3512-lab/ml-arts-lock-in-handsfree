# lock in — iOS App Store continuation handoff

**For:** Braxton Hauw  
**Prepared:** 2026-12-10  
**Design/process source:** [Lock In, hands-free · process (FigJam)](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0)  
**Code repository:** [wl3512-lab/ml-arts-lock-in-handsfree](https://github.com/wl3512-lab/ml-arts-lock-in-handsfree)

## What you are picking up

Continue the `lock in` product toward an iOS App Store release. The FigJam board documents the product history, camera/model experiments, user research, visual direction, and the native Mac app. Treat that board as product context and validate every release decision against the intended iOS experience.

## Verified starting point

At handoff, the linked GitHub repository is a **p5.js camera sketch**, not the native app. `main` was at `66dc70d` (`Sketch: camera really turns off after focus`) with a clean working tree before this handoff. It contains no `.xcodeproj`, `.xcworkspace`, Swift source, iOS target, Fastlane setup, or App Store Connect release configuration. The native Swift/Metal Mac app is in the separate [wl3512-lab/study-timer repository](https://github.com/wl3512-lab/study-timer).

The local native checkout at `/Users/lucyliu/study-timer` was on branch `orb-engine` at `ea0681d` when checked. Its working tree has uncommitted edits in `.gitignore`, `docs/offer-rules.md`, `menubar/StudyTimerBar.swift`, and `menubar/build.sh`, plus untracked `HANDOFF.md`, `.claude/`, `graphify-out/`, `menubar/lockin.entitlements`, and `menubar/release.sh`. Review and preserve these before switching branches or cleaning the checkout; this handoff did not modify it. The GitHub `study-timer` `main` branch is at `d5fb716` and is also macOS-only.

The board's target was originally the Mac menu bar: a liquid-glass orb, camera-based phone/working detection, focus timer, calendar/task offers, and a personal camera model. For iOS, first map which capabilities fit iPhone/iPad and which need a redesign; do not assume a macOS menu-bar implementation or continuous background camera access transfers directly.

## Read these first

1. This handoff.
2. [FigJam process board](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0) — read left to right, top to bottom, especially Steps 12–15.
3. [`README.md`](README.md), [`TRAINING.md`](TRAINING.md), and [`SUBMISSION.md`](SUBMISSION.md) — note that some submission/training copy still describes the class proposal stage.
4. [`sketch/handsfree-logic.js`](sketch/handsfree-logic.js) and [`tests/handsfree-logic.test.cjs`](tests/handsfree-logic.test.cjs) — current state-machine behavior and regression cases.

## Current test baseline

Run from the repository root:

```sh
npm test
```

The baseline before adding CI was **21 passing assertions/cases** via `node tests/handsfree-logic.test.cjs`. `npm test` now runs that same suite. GitHub Actions is configured to run it on pushes to `main` and on pull requests; verify the first Actions run after this handoff is pushed.

The suite covers focus start/cancel timing, away pause and undo, phone alert grace/clear timing, label normalization, collection behavior, and the personal-model bridge. It does not test camera permissions, model quality, UI, iOS lifecycle/background behavior, accessibility, signing, or App Store submission.

The existing native Mac app's checked-in executable also passed `./menubar/StudyTimerBar.app/Contents/MacOS/StudyTimerBar --test` during this handoff. That exercises its embedded self-tests, but the local native source has uncommitted edits and the app was not rebuilt here; rerun after rebuilding the source you choose to continue.

## Next steps

1. **Inspect the native source without disturbing Lucy's local work.** Start with [`wl3512-lab/study-timer`](https://github.com/wl3512-lab/study-timer) and its README/build instructions. If using `/Users/lucyliu/study-timer`, inspect `git status` first and preserve every uncommitted file. Record the current macOS bundle identifier and build process, then agree with Lucy whether to port or start a separate iOS target. Record supported iOS versions/devices and whether this is iPhone, iPad, or universal.
2. **Reconcile product scope with the board.** The board specifies a Mac app. Define the iOS interaction model and camera behavior for foreground, interruption, lock screen, and background before porting features.
3. **Build a release inventory.** Locate the app icon source, onboarding/orb artwork or shader, sound files, privacy text, and approved App Store screenshots. The portfolio's public case-study imagery is in [`assets/lock-in`](https://github.com/wl3512-lab/lucys-portfolio/tree/main/assets/lock-in); use it for reference, not as a substitute for production icon/screenshots. The Figma board is the source for visual/process context.
4. **Set up the iOS release path.** Add an iOS project/target, signing and provisioning, camera usage descriptions, privacy disclosures, version/build numbering, archive export, and an App Store Connect/TestFlight checklist. Confirm current Apple requirements in the developer account before submission.
5. **Add automated coverage in the app repo.** Preserve the pure logic tests here as a reference, then add unit/UI tests for the iOS implementation, permission-denied paths, interruptions, wrong pauses, accessibility labels, and supported device sizes. Keep CI required for PRs and run it after each meaningful change.
6. **Test through TestFlight.** Validate install, first-run permissions, camera denial/recovery, session timing, low-light/side-profile behavior, phone false positives, interruptions, battery/thermal behavior, VoiceOver, and upgrade paths on real supported devices. Record bugs and retest fixes.
7. **Prepare store materials and release.** Finalize privacy policy URL, support URL, metadata, age/content answers, privacy nutrition labels, screenshots/previews for each supported size, and review notes. Upload a signed build, distribute to internal/external testers, resolve review feedback, then release in App Store Connect.

## Product and research findings from the board

- Product rule: machine learning should remove a step, not add one. Starting remains user-controlled and a start countdown can be cancelled.
- A wrong pause needs a one-tap undo. Walking away for about 10 seconds pauses; a short stretch should not.
- A phone signal dims/alerts only after a sustained confident detection. False accusations while writing on paper were the most damaging error in the five-person test.
- The five-person test found strong interest (four of five would use it), but also false phone detections and onboarding uncertainty. A second test with new people is needed before claiming improved accuracy.
- The board reports 1,114 labelled photos from six people. Retraining did not beat the original model; the stricter rule reduced false detections on the same test recordings, so treat that result as tuned on the evaluation set, not independent proof.
- Keep camera/model claims modest and explain local data handling. The board says tester photos remain on Lucy's Mac; verify actual iOS data collection and disclosure before repeating this claim.

## Assets and links

- [Figma/FigJam process board](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0)
- [GitHub repository](https://github.com/wl3512-lab/ml-arts-lock-in-handsfree)
- [Current project screenshots and video reference](https://github.com/wl3512-lab/lucys-portfolio/tree/main/assets/lock-in)
- Existing model files are under `sketch/model/`, `sketch/model-desk/`, and `sketch/model-classroom/`; these are TensorFlow.js sketch assets, not an iOS/Core ML production bundle.

## Known gaps and gotchas

- Do not treat this repository's static camera sketch as a releasable iOS application.
- Do not assume the Mac app's Metal shader, menu-bar UX, Calendar access, or camera loop is portable without a platform redesign and lifecycle/privacy review.
- The legacy `SUBMISSION.md` and `TRAINING.md` describe an earlier class proposal. Update or clearly label them if this repository becomes the public app release repo.
- The model's three classes can force an unfamiliar empty room into the wrong class. The board's later body-presence check helps identify absence, but dark side profiles can be missed.
- The analytics/results in the board include very small samples. Preserve the caveats and test with new participants before making broader performance claims.

## Scope fence

This handoff does not claim that an iOS app, archive, signed binary, TestFlight build, store listing, or App Store submission exists. The immediate work is to locate the actual native app source and establish an iOS release plan; do not submit until the target, privacy behavior, permissions, and device testing are verified.
