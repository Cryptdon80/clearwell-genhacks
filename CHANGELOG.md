# Changelog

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
