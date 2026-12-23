# Changelog

## Fourth Arena review fixes, 23 December 2026

- Made the input quality gate actionable (`clearwell-input-quality/1.1`, pipeline `clearwell-pipeline/3.1`). Every check now carries a named cause, ordered fix steps for that exact failure, and what not to do. Underexposure, overexposure with the clipped pad named, pads clipped black, glare, tilt or shadow gradient with the darkest corner named, and blur with the worst pad named each get different guidance. The first failure becomes the primary fix on the scan screen, other failures stay listed, and the guidance travels in the result action and the lab sheet and JSON. Tilt stays a brightness proxy only, with no tilt angle claimed.
- Added a reagent kinetics timer lock (`clearwell-reagent-kinetics/1.0`). Read stays locked until the wait selected from the strip bottle (15 to 120 seconds, 30 second default matching the sample strip print only) has elapsed in the app, then prompts a prompt read inside a 60 second app ready window and locks again past it, asking for a fresh strip. A photo uploaded inside the window is labelled timed, a photo taken outside the app can only be declared attested and not verified, and synthetic samples carry no timing claim. The timer proves only that time elapsed after the user said they dipped. It cannot verify the dip moment, brand, expiry, temperature, or photo time. Early or expired timing refuses the verdict in `readStrip`.
- Added a ground truth protocol matrix page section (`clearwell-ground-truth-protocol/1.0`) on the Spec page: 5 known standard target pairs across the warning thresholds, prepared and verified by a certified lab with the lab measured value as truth, 3 phones, 2 lighting conditions, 3 fresh strip replicates per cell, 90 planned reads, and planned MAE, bias, Bland Altman, sensitivity, specificity, refusal rate and repeatability analysis. Acceptance thresholds are deliberately blank until agreed before the first read. Status is not yet run and every result field is empty, so no field accuracy is claimed. No fake field accuracy anywhere.
- Added `tests/review4.test.js`. Suite now passes 60/60. Synthetic benchmark counts are unchanged: 336 cases, 278 accepted, 58 refused.
- Landing still opens Home. No em dash in changed surfaces. Modern line icons throughout. Optional Google sign in still never gates the demo, and the `firebase-config.js` handling note is preserved in the review zip.

## Third Arena review fixes, 23 December 2026

- Added an input quality gate (`clearwell-input-quality/1.0`) on the scan screen and in `readStrip`: exposure (underexposed white anchor, pads clipped to white or black), glare (lifted black anchor or clipped white pixels inside it), tilt or shadow gradient from anchor quadrant brightness, and blur or uneven pads. A failed gate refuses the verdict with a specific retake. Tilt is a brightness proxy only: no corner markers are detected and no tilt angle is claimed. Not measured checks are named, never silently passed.
- Added SHA-256 image custody with pipeline version `clearwell-pipeline/3.0`: uploaded photos hash the original file bytes on the device, sample strips hash the synthetic canvas pixels and are labelled synthetic, the image is never uploaded, and only the hash travels in the lab sheet, structured JSON and chain of custody. A missing hash is recorded as not recorded, never invented. The hash spots a changed image file. It does not prove time, place, strip authenticity, or that water is safe.
- Added a synthetic spec page (`#spec`, `clearwell-synthetic-benchmark/1.0`): the full reproducible benchmark specification with grid, illuminant tints, cross talk, deterministic noise and seed formula, scoring and refusal rules, results snapshot, and what the benchmark does not test. Labelled synthetic, not field accuracy.
- Published the physical strip protocol (`clearwell-physical-strip-protocol/1.0`) on the spec page: paired strip and certified lab samples, exact brand and lot recording, blinding, phones and lighting matrix, refusal logging, SHA-256 and pipeline logging, predeclared analysis with confidence intervals, and reporting fields. Status is not yet run, so no field accuracy is claimed. No fake accuracy anywhere.
- Added `tests/review3.test.js`, including SHA-256 against Node crypto and gate refusal cases. Suite now passes 51/51. Synthetic benchmark counts are unchanged: 336 cases, 278 accepted, 58 refused.
- Landing still opens Home. No em dash in changed surfaces. Optional Google sign in still never gates the demo.

## Second Arena review fixes, 23 December 2026

- Added a synthetic illuminant benchmark on Home and in `core.js`: generated pH and free chlorine pad colours under 7 generated illuminants, CIEDE2000 deltaE before and after anchor correction, MAE, warning TP, FP, TN and FN, precision, recall, false positive rate, and refusals counted separately. Labelled synthetic, not field accuracy, screening only, never proof that water is safe.
- Published calibration specification `clearwell-calibration/1.0`: anchor targets, 24 mm patches, frame geometry, matte paper, 100 percent print scale, 50 mm scale check, capture guidance, anchor fail and warn thresholds, gain clamp and uncertainty.
- Added structured lab handoff JSON (`clearwell.lab-handoff/1.0`) with download and copy actions, chain of custody with lab receipt and lab result pending, linked event hashes, rounded area only, and an integrity checksum that spots casual edits. The checksum is not a cryptographic signature.
- Added print integrity: A4 print layout, exact colour adjustment for anchor patches and scale bar, 50 mm calibration scale check, lab print footer with screening limit, receipt code and checksum, and print layout held until the browser reports printing finished.
- Added `tests/review2.test.js`. Suite now passes 41/41.
- Landing still opens Home. No em dash in changed surfaces. Optional Google sign in still never gates the demo.

## First Arena review fixes, 23 December 2026

- Calibration anchor check with lighting status, stated uncertainty and refusal on failed anchors.
- Neighbour Alert guardrails: calm wording, colour thresholds, RED confirmation, alert expiry and rounded area.
- Plain text lab handoff sheet with receipt code, limits and certified lab next step.
