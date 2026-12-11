# lock in — macOS Apple Developer release handoff

**For:** Braxton Hauw  
**Prepared:** 2026-12-10  
**Design/process source:** [Lock In, hands-free · process (FigJam)](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0)  
**Handoff and prototype repository:** [wl3512-lab/ml-arts-lock-in-handsfree](https://github.com/wl3512-lab/ml-arts-lock-in-handsfree)
**Native Mac source:** [bhauw/lock-in-redesign](https://github.com/bhauw/lock-in-redesign/tree/redesign)

## What you are picking up

Continue the existing native Mac app toward a public macOS release using Lucy's Apple Developer account. Keep the product Mac-only: **do not create an iPhone/iOS version or port the app to iPhone.** The FigJam board documents the product history, camera/model experiments, user research, visual direction, and Mac app.

## Verified starting point

This GitHub repository is a **p5.js camera sketch**, not the native app. `main` is at `ba9ff9c` (`docs: point release handoff to native app source`). It contains no native Mac app target, Swift source, signing setup, or App Store Connect release configuration.

The native Swift/Metal app is in the separate [bhauw/lock-in-redesign repository](https://github.com/bhauw/lock-in-redesign), branch `redesign`. Its latest verified source commit is [`194aca3`](https://github.com/bhauw/lock-in-redesign/commit/194aca3), which includes the latest music settings and Apple Intelligence preference. On 2026-12-10, that source built as a universal `x86_64`/`arm64` macOS app and its embedded suite passed **622 checks, 0 failures**. The app is ad-hoc signed, not Developer ID signed or notarized, and is not ready for public release. No iPhone version is wanted; keep the release scope macOS-only.

The product target is the Mac menu bar: a liquid-glass orb, camera-based phone/working detection, focus timer, calendar/task offers, and a personal camera model. Preserve and polish the Mac interaction; do not create an iPhone port.

## Read these first

1. This handoff.
2. [FigJam process board](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0) — read left to right, top to bottom, especially Steps 12–15.
3. [`README.md`](README.md), [`TRAINING.md`](TRAINING.md), and [`SUBMISSION.md`](SUBMISSION.md) — this repo is the original class sketch and some copy still describes the proposal stage.
4. The native source repo's README/build script and Mac app implementation. The sketch logic and tests here are a reference, not the release app.

## Current test baseline

Run from the repository root:

```sh
npm test
```

The current baseline is **21 passing assertions/cases** via `node tests/handsfree-logic.test.cjs`. `npm test` runs that suite. GitHub Actions is configured to run it on pushes to `main` and on pull requests; check the latest workflow result after updates.

The suite covers focus start/cancel timing, away pause and undo, phone alert grace/clear timing, label normalization, collection behavior, and the personal-model bridge. It does not test the native Mac UI, camera permission flows, model quality, accessibility, signing, notarization, or Mac App Store submission.

The latest native Mac source built and passed `./menubar/StudyTimerBar.app/Contents/MacOS/StudyTimerBar --test` at commit `194aca3` (622 checks, 0 failures). Rebuild and rerun after any source change. The p5 sketch suite here is separate and does not cover the native UI, camera behavior, accessibility, signing, notarization, or Mac App Store submission.

## Next steps

1. **Continue from the native Mac source.** Work in [bhauw/lock-in-redesign](https://github.com/bhauw/lock-in-redesign), branch `redesign`, starting from `194aca3`. Check `git status` before editing and preserve any local work. Confirm the bundle identifier, deployment target, signing entitlements, and universal build process.
2. **Confirm the Mac distribution route with Lucy.** Determine whether she wants a Mac App Store listing or a direct download signed with Developer ID and notarized. Both use Apple Developer services, but signing, sandboxing, and delivery requirements differ. Do not start an iPhone/iOS project.
3. **Build a Mac release inventory.** Locate the macOS app icon source, onboarding/orb artwork or shader, sound files, privacy text, support and privacy policy URLs, and approved Mac screenshots. The portfolio's public case-study imagery is in [`assets/lock-in`](https://github.com/wl3512-lab/lucys-portfolio/tree/main/assets/lock-in); use it for reference, not as a substitute for production icons/screenshots. The Figma board is the source for product and visual context.
4. **Prepare the Apple Developer release path.** Configure the chosen distribution signing, provisioning and entitlements; verify camera, calendar, automation and other permission descriptions; set version/build numbers; archive for both supported Mac architectures; and validate install/upgrade behavior. For Mac App Store, configure App Store Connect, sandboxing, metadata and review materials. For direct distribution, use Developer ID signing and notarization. Confirm current Apple requirements in the developer account before release.
5. **Keep automated coverage current.** Rerun the native embedded suite after every meaningful change, maintain CI where available, and add coverage for permission-denied paths, sleep/wake and interruptions, wrong pauses, accessibility labels, and supported Mac sizes. Keep the sketch tests here as reference only.
6. **Test the release on real Macs.** Validate fresh install, first-run permissions, camera denial/recovery, session timing, low-light/side-profile behavior, phone false positives, sleep/wake, battery/thermal behavior, VoiceOver, and upgrades on supported macOS versions and Intel/Apple Silicon. Record issues and retest fixes.
7. **Prepare and publish the Mac release.** Finalize privacy policy and support URLs, product metadata, age/content answers, privacy disclosures, Mac screenshots/previews, and review notes. Upload the appropriately signed build, use TestFlight for Mac if choosing the Mac App Store, resolve review feedback, then release through the chosen Apple Developer distribution route.

## Product and research findings from the board

- Product rule: machine learning should remove a step, not add one. Starting remains user-controlled and a start countdown can be cancelled.
- Lucy's model preference: use Apple Intelligence on-device when macOS supports it; use deterministic rules when it does not. Do not add Gemini or another cloud-model fallback. The current Mac implementation follows this preference.
- Music settings: only show the playlist-link field when “open when a session starts” is enabled. With the switch off, hide the link area.
- A wrong pause needs a one-tap undo. Walking away for about 10 seconds pauses; a short stretch should not.
- A phone signal dims/alerts only after a sustained confident detection. False accusations while writing on paper were the most damaging error in the five-person test.
- The five-person test found strong interest (four of five would use it), but also false phone detections and onboarding uncertainty. A second test with new people is needed before claiming improved accuracy.
- The board reports 1,114 labelled photos from six people. Retraining did not beat the original model; the stricter rule reduced false detections on the same test recordings, so treat that result as tuned on the evaluation set, not independent proof.
- Keep camera/model claims modest and explain local data handling. The board says tester photos remain on Lucy's Mac; verify the Mac app's actual data handling and disclosures before repeating this claim.

## Assets and links

- [Figma/FigJam process board](https://www.figma.com/board/tJpzQMuCopumpGpJGmS89F/ML-Arts-final-%E2%80%94-lock-in--hands-free-%C2%B7-process?node-id=0-1&t=roSsEPLoGmialhSF-0)
- [GitHub repository](https://github.com/wl3512-lab/ml-arts-lock-in-handsfree)
- [Current project screenshots and video reference](https://github.com/wl3512-lab/lucys-portfolio/tree/main/assets/lock-in)
- Existing model files are under `sketch/model/`, `sketch/model-desk/`, and `sketch/model-classroom/`; these are TensorFlow.js sketch assets, not necessarily the native Mac app's production model assets. Verify what the native app uses before packaging.

## Known gaps and gotchas

- Do not treat this repository's static camera sketch as the releasable Mac app.
- Keep the product Mac-only. Focus on packaging, signing, testing, and publishing the native menu-bar app.
- The legacy `SUBMISSION.md` and `TRAINING.md` describe an earlier class proposal. Update or clearly label them if this repository becomes the public app release repo.
- The model's three classes can force an unfamiliar empty room into the wrong class. The board's later body-presence check helps identify absence, but dark side profiles can be missed.
- The analytics/results in the board include very small samples. Preserve the caveats and test with new participants before making broader performance claims.

## Scope fence

This handoff does not claim that a Developer ID signed/notarized archive, TestFlight build, Mac App Store listing, or public release exists. The immediate work is to finish and verify the native Mac release path; do not publish until the distribution route, privacy behavior, permissions, and Mac testing are verified.
