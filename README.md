# ClearWell

Families drink from wells they cannot test. ClearWell turns a phone photo of a water test strip into a plain language screening result and a community warning map.

Live: https://clearwell-genhacks.vercel.app/  
Repo: https://github.com/Cryptdon80/clearwell-genhacks

Built for GenHacks, Healthcare and Environmental track. Deadline 26 December 2026, 23:00 WAT.

## The problem

Many households, schools and compounds rely on wells and boreholes with no easy way to check the water. A basic two pad test strip is cheap, but the colour chart is hard to read, phone photos shift colour with the light, and one household result does nothing for the street around it. ClearWell fixes those three gaps: it corrects for lighting before reading the pads, it explains the result as one clear action, and it turns repeated warnings in one area into a visible hotspot.

## Try the demo path

No login, no account, no hardware needed. Optional Google sign in is there for caretakers who want saved checks stamped with their first name. It never gates the demo.

1. Open the app and tap **Check water**.
2. Pick a sample strip. Start with **Old compound well** for the full story, or **Borehole, morning check** for a result within strip range.
3. Check the **Calibration anchor check** and **Input quality gate** panels. The gate checks exposure, glare, tilt or shadow gradient from anchor quadrants, and blur before pads are trusted, and a failed gate refuses the verdict. Tilt is a brightness proxy only, with no tilt angle claimed. Then check the calibration anchor panel: white and black reference anchors, lighting status and stated uncertainty. If an anchor fails, ClearWell refuses a verdict and asks for a retake. The **Calibration specification** panel below it publishes the card spec and a printable card with a 50 mm scale check. Then tap **Read this strip** and watch the calibration, pad reading and confidence steps.
4. On the result, tap **Reveal** on the **Invisible Glass X-Ray Reveal**. The clear glass blooms with pH and free chlorine filaments coloured by status, then shows the verdict. Tap **Play Waterprint** to hear the Welltone sound signature, or watch its bars if sound is unavailable.
5. Watch the Reaction Reel replay the bloom and freeze at the 60 second read time. Tap **Replay the bloom** to see it again. It is labelled a visualization, not a measurement.
6. Read the result: one status, the pH and chlorine cards, photo confidence, and one next action. Then follow the **Proof Thread**: six evidence knots from photo to retest, with gaps, owners and a receipt code.
7. Copy the **Neighbour Alert** slip into SMS or WhatsApp. It starts with calm wording, states what the colour threshold means, requires a fresh strip retest and neighbour or caretaker confirmation for RED, carries an alert expiry, rounded area only, readings, next step, retest date, receipt code and the screening limit. Then download, copy or print the **Lab handoff sheet** for a certified lab, or download the **structured lab JSON**: result, pH and free chlorine with uncertainty, calibration anchor, receipt code, integrity checksum, chain of custody with lab receipt and lab result still pending, date and rounded area, limits, and the lab test next step. No precise location.
8. Save the check under an area label such as `School gate area`. It is stamped into that water point's **Well Passport**, then open the **Community map** to see the timeline, neighbour confirmations, retest countdown and hotspot warning.
9. Open **Report** for a clean summary you can copy into a school or compound chat.
10. Go back and try **Dark, blurred photo**. ClearWell refuses to judge it and asks for a retake instead of guessing.
11. On Home, read the **Synthetic illuminant benchmark**. It is labelled synthetic, not field accuracy, and shows deltaE before and after correction plus TP, FP, TN, FN and refusals. Then open the **Spec** page for the full reproducible synthetic specification and the physical strip protocol. That protocol is not yet run, so no field accuracy is claimed.

You can also upload your own strip photo. Photograph the strip and the calibration card inside the frame outline so the pads and the white and black squares sit in their dashed boxes. The photo is read on the device and never sent anywhere.

## Run it locally

ClearWell is plain HTML, CSS and JavaScript with no build step and no dependencies. Any static file server works.

```bash
cd genhacks-clearwell
python3 -m http.server 8765
```

Then open `http://localhost:8765/`.

Run the tests with Node 18 or newer:

```bash
npm test
```

## How it works

- **Guided capture.** The scan frame defines four regions: the white calibration square, the black calibration square, the pH pad and the chlorine pad. The overlay the user aligns to is the exact geometry the code samples.
- **Calibration anchor first.** The white and black squares are reference anchors with known target colours. A guided panel checks anchor brightness, contrast, glare and colour cast before pads are trusted, shows the lighting status, and states uncertainty (about plus or minus 0.2 on a clean anchor, 0.4 on a weak one). A failed anchor refuses the verdict and asks for a retake. The white anchor also sets a per channel gain that removes most colour cast, clamped so a badly placed card cannot invent colours.
- **Colour matching.** Each pad colour is matched against the printed chart scale for pH (5.0 to 9.0) and free chlorine (0 to 10 mg/L) using a redmean colour distance, with interpolation between chart stops so a pad between two colours reads between their values.
- **Synthetic illuminant benchmark.** Home renders a benchmark computed in `core.js` from generated pH and free chlorine pad colours under 7 generated illuminant tints, with mild channel cross talk and deterministic noise, read through the same anchor, calibration and scoring pipeline as a photo. It reports CIEDE2000 deltaE before and after anchor correction, pH and chlorine MAE, warning TP, FP, TN and FN, precision, recall, false positive rate, and refusals counted separately. Current synthetic run: 336 synthetic cases across 7 generated illuminants, 278 accepted and 58 refused. Mean CIEDE2000 deltaE fell from 9.64 before anchor correction to 2.63 after, across accepted cases. Accepted case MAE was 0.039 pH and 0.090 mg/L free chlorine. Warning confusion on accepted cases was TP 226, FP 1, TN 44, FN 7, precision 99.6 percent, recall 97.0 percent, false positive rate 2.2 percent. Refusals were counted outside TP, FP, TN and FN. The very dim illuminant refused all 48 cases. These are generated colours under generated lighting, not field accuracy. Screening only, never proof that water is safe.
- **Calibration specification.** One published spec, `clearwell-calibration/1.0`, drives the scan panel, printable card, lab JSON and tests: white anchor RGB 245, 245, 245, black anchor RGB 35, 35, 35, 24 mm patches, matte paper, print at 100 percent actual size, 50 mm scale check bar, capture lighting and angle, anchor fail and warn thresholds, gain clamp 0.62 to 1.7, and stated uncertainty. A home printed card is not certified. The anchor check is the gate, and the card corrects lighting only. It does not calibrate strip chemistry.
- **Input quality gate.** `clearwell-input-quality/1.0` runs on the sampled region pixels before pads are trusted: exposure (white anchor mean below 80 fails as underexposed, pads clipped to white or black fail as over or underexposed), glare (black anchor mean above 120 or clipped white pixels inside the black anchor fail), tilt or shadow gradient (anchor quadrant brightness range, a proxy only because no corner markers are detected and no tilt angle is claimed), and blur or uneven pads (pad spread). Fail refuses the verdict with a specific retake, warn caps confidence, and not measured checks are named instead of silently passed.
- **SHA-256 image custody and pipeline version.** Every reading names pipeline `clearwell-pipeline/3.0` with stage versions. Uploaded photos are hashed with SHA-256 over the original file bytes on the device. Sample strips hash the synthetic canvas pixels and are labelled synthetic. The image is never uploaded, only the hash travels in the lab sheet, structured JSON and chain of custody, and a missing hash is recorded as not recorded, never invented. The hash spots a changed image file. It does not prove time, place, strip authenticity, or that water is safe.
- **Synthetic spec page and physical strip protocol.** The Spec page publishes `clearwell-synthetic-benchmark/1.0` in full: grid, illuminant tints, channel cross talk, deterministic noise and seed formula, scoring, refusal handling, results snapshot, and what the benchmark does not test, including real strip chemistry, real phones, glare and tilt, and lab truth. Beside it sits `clearwell-physical-strip-protocol/1.0`: paired strip and certified lab samples for the exact local brand and lot, blinding, a phones and lighting matrix, refusal and deviation logging, SHA-256 and pipeline logging, predeclared analysis with confidence intervals, and reporting fields. Its status is not yet run, so ClearWell claims no field accuracy at all. That is the claim gate, and it stays shut until the protocol is completed and reviewed.
- **Confidence and refusal.** Confidence combines match distance, ambiguity between neighbouring stops, calibration quality and colour steadiness inside the pad. Below 55 percent the app refuses a verdict, shows **Do not rely on this result**, and asks for a retake. A refusal is a feature here: guessing about drinking water would be worse than saying the photo is not good enough.
- **One action.** Readings become one of three plain language states: **Looks within strip range**, **Treat and retest**, or **Do not rely on this result**. A clear but poor reading says treat and retest with a do not drink yet action. Every result carries the reason, a retest time and the screening limit.
- **Invisible Glass X-Ray Reveal and Welltone.** The result glass starts clear, because clear looking water can still carry a warning. Tapping Reveal blooms filaments for only the two screened signals, pH and free chlorine, with colour and density following each pad status, then the verdict appears. It does not invent hardness, nitrate or bacteria readings. Play Waterprint turns the same result into a short Web Audio signature, rising for a result within strip range and falling for a poor reading, with visual bars as the fallback when sound is unavailable or blocked.
- **Reaction Reel.** A real strip keeps changing after the read moment, so timing is part of the reading. The reel replays the exact pad colours ClearWell sampled, blooming from pale and wet over a compressed 60 second timeline, then freezes at read time with a replay button. It is plainly labelled a visualization, not a measurement, so it teaches the timing without inventing a second result.
- **Proof Thread.** Winners make evidence inspectable instead of asking judges to trust a verdict. ClearWell turns each result into six knots: photo evidence, light correction, two pads only, decision rule, area memory and next proof due. Held, gap, refused and open states stay visible, each knot names its owner, and a deterministic receipt code spots changed copies of the recorded fields. It is not a blockchain record, lab certificate, or proof that water is safe.
- **Neighbour Alert slip with guardrails.** Copy ready plain text for SMS or WhatsApp: GREEN, YELLOW, RED or GREY with no verdict, calm wording that one strip is not a confirmed contamination result, a clear threshold line for the colour, confirmation and fresh strip retest language required for RED, an alert expiry after which the slip should not be forwarded, rounded area only, pH and free chlorine, safe general next steps, a retest date, and the same Proof Thread receipt code. The screening limit travels inside every alert, so it cannot be forwarded as proof that water is safe. No medical claims are made.
- **Lab handoff sheet and structured JSON.** Download, copy or print a plain text sheet for a certified lab, or download and copy structured JSON (`clearwell.lab-handoff/1.0`) for lab systems: screening result, pH and free chlorine with uncertainty, photo confidence, calibration anchor status and spec version, Proof Thread receipt code, integrity checksum, date and rounded area only, what the strip did not test, and the next step of booking a certified lab test and following the lab sample instructions. The chain of custody records screened and handoff prepared as complete, then leaves lab received and lab result linked pending for the certified lab, with linked event hashes. The checksum spots casual edits and is not a cryptographic signature. Both formats are labelled screening only, not a lab result.
- **Print integrity.** Lab sheets and the calibration card print on A4 at 100 percent actual size with exact colour adjustment for anchor patches and the scale bar. The calibration card scale bar must measure 50 mm after printing. The lab sheet print footer repeats the screening limit, receipt code and integrity checksum, and the sheet tells the reader to treat a copy as altered if the receipt or checksum is missing or does not match the JSON. Print layout stays applied until the browser reports printing finished.
- **Well Passport.** A strip is a moment, a passport is the story. Each area label builds a timeline with stamps for first check, history building, neighbour confirmation and repeat warning watch, plus trend and a live retest countdown. Neighbours tap **I saw this too** once, which helps separate one bad strip from a real pattern without storing an exact home pin.
- **Voice and warning card.** Results can be read aloud in plain language for low vision or busy hands, and shared as a warning card that carries the action, countdown and screening limit so it cannot be forwarded as proof of safety.
- **Community map.** Checks are saved under an area label only. There is no exact home pin, and coordinates, where used, are rounded to about a 1 km square. Three or more caution or poor checks, or two poor checks, in one area raise a hotspot warning. Seeded demo checks are labelled sample data inside the app. Checks you save are stored in your browser local storage for the demo.
- **Sample strips are honest.** The four seeded strips are drawn onto the canvas with known pad values and a lighting tint, then read back through the same sampling and scoring pipeline as an uploaded photo. If the pipeline broke, the samples would break too.

The core logic in `core.js` is pure functions with no DOM access, so the same file runs in the browser and in the Node test suite. Tests cover colour matching at and between chart stops, calibration under warm light and shade, calibration anchor pass, caution and refusal, scoring boundaries for pH and chlorine, unclear image refusal, privacy rounding, hotspot rules, Well Passport timeline and stamps, voice script, warning card honesty, Reaction Reel bloom and freeze behaviour, X-Ray Reveal status colours and unclear refusal, Welltone determinism and frequency bounds, Proof Thread evidence states, owners, receipt stability and unclear refusal, Neighbour Alert colour mapping, guardrails, expiry, area rounding, receipt matching and treatment guidance honesty, lab handoff export contents, CIEDE2000 deltaE against a published test pair, the synthetic illuminant benchmark confusion and refusal counts, calibration specification thresholds, structured JSON chain of custody hashing and tamper checks, print integrity CSS, input quality gate glare, tilt proxy, exposure and blur refusals, SHA-256 against Node crypto, image custody honesty, pipeline version, synthetic spec reproducibility, physical strip protocol claim gate, and smoke tests for the landing Home path and sample result. The suite passes 51/51.

## Optional Google sign in

Advice applied: a login wall would hurt judges and households, so ClearWell stays open. **Continue with Google** is optional identity only. When signed in, a saved check can carry the checker's first name on this device. Email is never shown, signing out never deletes saved checks, and every feature works signed out.

It uses Firebase Authentication with the existing `declutter-clips` project. Fill the public web config in `firebase-config.js` from Firebase Console, Project settings, Your apps, Web app. Add `clearwell-genhacks.vercel.app`, `cryptdon80.github.io` and `localhost` under Authentication, Settings, Authorized domains. A Firebase web apiKey is a public identifier. Never add a service account, client secret or private key. Until config is filled, the button says Google is not switched on yet and the demo stays open.

## Honest limits

ClearWell is a screening aid, not a lab and not a diagnosis.

- A strip cannot detect bacteria, viruses, lead or many chemicals. ClearWell never declares water safe, and every result and report says so.
- Colour reading depends on the strip brand, how long the strip waited, and the photo. The calibration card and confidence score reduce error, they do not remove it.
- The reference scales in this build are for a common two pad strip. A production version needs field calibration against the exact strips people buy locally, checked against lab results. The synthetic illuminant benchmark is not field accuracy and must not be quoted as real world performance.
- The map in this demo is seeded sample data plus checks saved on the device. A real deployment needs a shared backend, moderation against fake reports, and a route for hotspots to reach the people responsible for the water point.
- Repeated warnings should always go to a certified lab test. ClearWell exists to make that decision clearer and earlier, not to replace it.

## What is next

Field testing with real strips at a school or compound against certified lab results, offline support for low connectivity areas, more strip types, and a lab referral path for confirmed hotspots.

## Licence

MIT. Use it, fork it, and please keep the safety boundary intact: screening only, never proof that water is safe.
