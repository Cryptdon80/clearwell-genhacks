# ClearWell

## Tagline

Families drink from wells they cannot test. ClearWell turns a phone photo of a water test strip into a plain language screening result and a community warning map.

## Track

Healthcare and Environmental

## Inspiration

Many households, schools and compounds rely on a well or borehole and trust it because there is no easy way to check it. A basic two pad test strip is cheap, but the colour chart is hard to compare by eye, a phone photo shifts colour with the light in the room, and one household result tells the rest of the street nothing.

ClearWell corrects for lighting before it reads the pads, turns the reading into one clear action instead of a chart, and lets repeated warnings in one area build into a hotspot. The user is a parent, student, school caretaker or compound resident with a basic phone, a cheap strip, and no lab nearby.

## What it does

Try the live demo in under a minute. No account needed. Optional Google sign in lets a caretaker stamp saved checks with their first name, and it never gates the demo. Tap Check water, then photograph a strip beside the calibration card, upload a photo, or pick one of four sample strips. Use a sample strip or your own photo.

The scan frame shows where the strip and card should sit. A guided calibration anchor check reads the white and black reference anchors first, checks brightness, contrast, glare and colour cast, shows the lighting status and stated uncertainty, and refuses a verdict with a retake request if an anchor fails. Then ClearWell corrects for the light and samples the pH and free chlorine pads. The result is one of three plain language states: Looks within strip range, Treat and retest, or Do not rely on this result. Each result shows the pH and chlorine cards, confidence in the photo, the reason for the status, one next action, and a retest time.

Built to make the result easier to understand and share:

- Reaction Reel replays the exact pad colours sampled, blooming over a compressed 60 second timeline, then freezing at read time. It is labelled a visualization, not a measurement.
- The Invisible Glass X-Ray Reveal starts with a clear glass, because clear looking water can still carry a warning. Reveal blooms filaments for pH and free chlorine only, coloured by status.
- Play Waterprint turns the result into a short Welltone sound signature, rising within strip range and falling for a poor reading, with visual bars when sound is unavailable.
- Proof Thread makes the evidence inspectable: six knots from photo evidence and light correction to decision rule, area memory and next proof due. Held, gap, refused and open states stay visible, each knot names its owner, and a receipt code spots changed copies of the recorded fields. It is not a lab certificate.
- Neighbour Alert turns the result into a copy ready plain text slip for SMS or WhatsApp with guardrails: calm wording that one strip is not a confirmed contamination result, GREEN, YELLOW, RED or GREY with a clear threshold line, confirmation and fresh strip retest language for RED, an alert expiry, rounded area only, pH and free chlorine, safe general next steps, a retest date, the Proof Thread receipt code, and the screening limit inside every alert. It reaches neighbours without the app or internet and makes no medical claims.
- Lab handoff sheet can be downloaded, copied or printed for a certified lab, with structured JSON for lab systems: result, pH and free chlorine with uncertainty, anchor status and calibration spec version, receipt code, integrity checksum, chain of custody with lab receipt and lab result pending, date and rounded area only, screening limits, and the lab test next step. It is labelled screening only, not a lab result.
- Synthetic illuminant benchmark on Home: generated pad colours under generated lighting, CIEDE2000 deltaE before and after correction, TP, FP, TN, FN and refusals. Labelled synthetic, not field accuracy.
- Printed reference card quality gate checked before any pad is read: card present, all four corner markers dark in their frame boxes with missing corners named, white and grey white balance patches ordering correctly, and the five segment scale bar alternating. A failed gate refuses the verdict with ordered fix steps. The photo check confirms pattern and alignment only. It cannot measure millimetres in a photo or certify a home printed card, so the 50 mm bar is still measured with a ruler after printing. Sample strips run the same checks on drawn pixels and are labelled simulated, never a printed card.
- SYNTHETIC sensor variance benchmark on the Spec page: 2,000 synthetic cases across 5 invented phone sensor archetypes and 4 generated lighting conditions, with MAE, bias, error variance, inter device spread, a chart and tables by archetype and lighting. Labelled SYNTHETIC throughout. Archetypes are parameter sets, not named phone models. No real phone was tested and no device ranking or field accuracy is claimed.
- Actionable input quality gate for glare, tilt or shadow gradient, exposure and blur, checked from the sampled pixels before pads are trusted. A failed gate refuses the verdict and gives ordered fix steps for that exact failure, naming the darkest corner or the worst pad. Tilt is a brightness proxy only, with no angle claimed.
- Reagent kinetics timer lock: Read stays locked until the wait printed on the strip bottle has elapsed in the app, then prompts a prompt read and locks again past the window. Photos taken outside the app are labelled attested, not verified, and synthetic samples carry no timing claim. The timer cannot verify the dip moment, brand, expiry or photo time, and it says so.
- SHA-256 image custody with pipeline version clearwell-pipeline/3.2. Uploads hash the original file bytes on the device, samples hash labelled synthetic canvas pixels, the image is never uploaded, and only the hash travels in the lab handoff.
- Synthetic spec page with the full reproducible benchmark specification, plus a ground truth protocol matrix: 5 known lab verified standard targets, 3 phones, 2 lighting conditions, 3 fresh strip replicates per cell, 90 planned reads, MAE and Bland Altman analysis planned. The matrix is not yet run and every result field is empty, so no field accuracy is claimed.
- Calibration specification and printable card: published anchor targets, 24 mm patches, grey white balance patch, four 8 mm corner markers, matte paper, 100 percent print scale and a five segment 50 mm scale bar. Print integrity rules keep the receipt, checksum and screening limit on the printed lab sheet.
- Listen to result reads the outcome aloud. Share warning card sends the action, retest countdown and screening limit together, so it cannot be forwarded as proof of safety.
- Saving a check under an area label stamps it into that water point's Well Passport: timeline, stamps, trend and a live retest countdown. Neighbours can tap I saw this too once.
- The community map raises a hotspot warning when caution or poor results repeat in one area, and a report view gives a clean summary to copy into a school or compound chat.

## How we built it

ClearWell is plain HTML, CSS and JavaScript, no build step, no dependencies, hosted on Vercel and GitHub Pages. Fast on a basic phone, simple to fork.

The scan frame defines the white and black calibration squares, the pH pad, the chlorine pad, four corner marker boxes, the grey patch and the segmented scale bar. The overlay the user aligns to is the exact geometry the code samples. The white square sets a per channel gain that removes most colour cast from warm light or shade, clamped so a badly placed card cannot invent colours. Each pad is matched against the chart scale, pH 5.0 to 9.0 and free chlorine 0 to 10 mg/L, using redmean colour distance with interpolation.

Confidence combines match distance, ambiguity, calibration anchor quality and colour steadiness in the pad. Uncertainty is stated with the result, wider on a weak anchor. Below 55 percent, or when a calibration anchor fails, the app refuses a verdict and asks for a retake. Core logic is pure functions, so the same file runs in the browser and the Node test suite. Sample strips are drawn with known values and a lighting tint, then read through the same pipeline as an upload. Checks use an area label only, no exact home pin, with coordinates rounded to about a 1 km square. The synthetic benchmark runs generated colours through the same pipeline: 336 synthetic cases across 7 generated illuminants, 278 accepted and 58 refused. Mean CIEDE2000 deltaE fell from 9.64 before anchor correction to 2.63 after, across accepted cases. Accepted case MAE was 0.039 pH and 0.090 mg/L free chlorine. Warning confusion on accepted cases was TP 226, FP 1, TN 44, FN 7, precision 99.6 percent, recall 97.0 percent, false positive rate 2.2 percent. Refusals were counted outside TP, FP, TN and FN. The very dim illuminant refused all 48 cases. These are generated colours under generated lighting, not field accuracy. The SYNTHETIC sensor variance benchmark adds 2,000 synthetic cases across 5 simulated archetypes and 4 generated lighting conditions: 1,968 accepted, 32 refused, pH MAE 0.055 with error variance 0.0076, free chlorine MAE 0.276 mg/L with error variance 0.2606, inter device mean SD 0.055 pH and 0.236 mg/L. Simulated archetypes only, not real phones, not field accuracy.

## Challenges we ran into

Lighting came first: the same pad photographs differently under a warm bulb and in shade, so calibration happens before reading. Honesty came second: unclear photos end in a retake request, not a precise looking guess. Privacy came third: the map needs an area, not a home address. Every visual had to stay tied to the two real screened signals, nothing invented.

## Accomplishments that we're proud of

The full path works on the live link with no login: scan, calibrated read, plain language result, voice readout, Neighbour Alert slip, warning card, Well Passport stamp, hotspot map and shareable report. The unclear sample is refused instead of judged. The test suite passes 70/70, covering colour matching at and between chart stops, calibration under warm light and shade, calibration anchor pass, caution and refusal, scoring boundaries, unclear image refusal, privacy rounding, hotspot rules, Well Passport stamps, the voice script, warning card honesty, Reaction Reel freeze behaviour, X-Ray Reveal status colours, Welltone bounds, Proof Thread evidence states, owners, receipt stability and unclear refusal, Neighbour Alert guardrails, expiry, area rounding, receipt matching and guidance honesty, lab handoff export, CIEDE2000 deltaE, synthetic benchmark TP, FP and refusals, calibration specification, structured JSON chain of custody and tamper checks, print integrity, input quality gate refusals with per failure fix steps, kinetics timer lock boundaries and attested timing labels, ground truth matrix counts and empty results, SHA-256 image custody, pipeline version, synthetic spec reproducibility, physical strip protocol claim gate, printed card gate refusals and simulated labelling, synthetic sensor variance MAE and variance, and smoke tests for landing Home and the sample result.

## What we learned

A refusal can be a feature. Saying a photo is too dark or blurred protects the user more than a confident guess. The memorable parts of a health tool should explain the real signal, not decorate it. The reel, reveal and sound signature all come from the same two pad readings.

## What's next for ClearWell

Field testing with real strips at a school or compound, checked against lab results for local strip brands. Then offline support, more strip types, a moderated shared backend, and a lab referral path for confirmed hotspots.

ClearWell is a screening aid, not a lab. A strip cannot detect bacteria, viruses, lead or many chemicals, and ClearWell never declares water safe. Every result, warning card and report says so. Reading depends on strip brand, wait time and photo. Calibration reduces error, it does not remove it. The demo map uses seeded sample data, labelled in the app, plus checks saved on the device. Repeated warnings should go to a certified lab test.

## Built with

- HTML5
- CSS
- JavaScript
- Canvas API
- Web Audio API
- Web Speech API
- Local storage
- Firebase Authentication, optional Google sign in
- Node.js test runner
- Vercel
- GitHub Pages

## Try it out

- Live app: https://clearwell-genhacks.vercel.app/
- Mirror: https://clearwell-genhacks.vercel.app/
- GitHub repo: https://github.com/Cryptdon80/clearwell-genhacks

Tap Check water, pick Old compound well, check the calibration anchor panel, tap Read this strip, then Reveal and Play Waterprint. Read the Neighbour Alert guardrails, download the lab handoff sheet and lab JSON, then check the synthetic benchmark on Home and the calibration specification on the scan screen. Save under School gate area to see the Well Passport and hotspot. Then try Dark, blurred photo to see the anchor refusal.

## AI tools used

AI assistants were used for research, brainstorming, code drafting and review. The product logic, tests and final copy were checked in the repository. No AI narration is used in the demo unless the hackathon rules allow it.
