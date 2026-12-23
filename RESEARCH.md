# GenHacks research and build brief

Prepared 2026-12-23 WAT. Research only. Nothing submitted.

## Decision

Build **ClearWell** for the Healthcare & Environmental track.

Problem-first tagline: **Families drink from wells they cannot test. ClearWell turns a phone photo of a water test strip into a plain language screening result and a community warning map.**

One user: a student, parent, school caretaker, or compound resident who relies on a well or borehole and has no easy way to know whether a basic water check looks normal, needs treatment, or needs a proper lab test.

One journey: photograph a test strip beside the ClearWell calibration card, get a screened result with the reason, follow one clear next action, then add the result to a local water map without exposing an exact home address.

This is not a diagnosis tool and it must never say water is safe. It is a screening aid for visible strip indicators such as pH and chlorine. It cannot detect bacteria, viruses, lead, or many chemicals. The product must say that plainly and direct uncertain or high risk results to boiling, filtration where appropriate, retesting, or a certified lab.

## Why this concept

- The pain is specific and easy to understand in under 30 seconds.
- The demo has a visible before and after: strip photo in, result and map warning out.
- The technical work is real: guided capture, colour calibration, image sampling, scoring, uncertainty handling, local records, and hotspot clustering.
- The impact story fits DoN and Nigeria without pretending to replace public health testing.
- It avoids the crowded generic chatbot, study assistant, expense tracker, and dashboard-only patterns.
- It can work as a fast web app with seeded sample strips for judges and no login wall.

## GenHacks facts checked

Official page: https://genhacks-open.devpost.com/?ref_content=default&ref_feature=challenge&ref_medium=portfolio

- Virtual student hackathon.
- Build period: 1 November to 26 December 2026.
- Deadline: 26 December 2026 at 5:00 PM Eastern Time, which is 11:00 PM WAT.
- Work solo or in a team.
- Tracks: Healthcare & Environmental; Robotics & IoT; AI, Agentic Systems, Cybersecurity, and Dev Tools; Open.
- Required: Devpost project page, demo video up to 3 minutes on YouTube or Vimeo with embedding on, code link such as public GitHub, chosen track, and every team member added.
- Cash: CAD 500 first, CAD 200 second, CAD 150 third, CAD 50 for each track winner, plus sponsor prizes.
- Sponsor options include Deployxa, Agentboxd, and OpenDesign. Only opt in if the product genuinely uses the sponsor tool in the core path. Do not bolt one on for decoration.

## Rubric checklist

### Impact, 25 percent

Judge question: does it solve a real problem for the track audience?

Build proof:

- Name the exact user and setting in the first screen and first 15 seconds of video.
- Show a result that changes behaviour: do not drink yet, treat and retest, or seek a lab test.
- Show the community value: repeated poor results around one area become a visible hotspot for a school, compound, or local authority.
- Use plain language and large touch targets for low confidence phone users.
- Protect privacy by storing an area label or rounded location, never an exact home pin by default.

Do not claim lives saved, disease prevented, or certified safety. Those claims would be false and would hurt trust.

### Technical execution, 25 percent

Judge question: does it work, and how much was built during the hackathon?

Build proof:

- Live app opens without login and works on mobile.
- Camera upload and sample strip mode both work.
- Calibration squares correct for lighting before colours are read.
- The app samples each pad, compares it with a reference scale, and shows confidence.
- Low confidence triggers a retake instruction instead of a fake precise answer.
- Results save locally, appear on the map, and can be exported as a simple report.
- Tests cover colour matching, scoring boundaries, unclear images, and privacy rounding.
- Public GitHub repo has a clear README, setup steps, screenshots, licence, and honest limits.

### Creativity, 25 percent

Judge question: is the idea or approach original?

Build proof:

- Printable calibration card makes a cheap phone camera more reliable.
- The result is an action card, not a chart dump.
- Community hotspots turn one household check into shared local knowledge.
- The safety boundary is part of the design: the app knows what it cannot test.

Avoid calling it AI powered unless a real model is used in the core path. Deterministic image processing is stronger here because it is explainable and testable.

### Presentation, 25 percent

Judge question: can the demo video and project page explain it clearly?

Build proof:

- App on screen within 10 seconds.
- Problem and user stated within 15 seconds.
- Full journey shown with realistic sample data.
- One memorable moment: a poor strip result creates a hotspot warning on the map.
- Devpost page uses the standard headings and includes one concrete measured number from testing.
- Live link and repo link sit in the try it out area.

## What general winners do

### Evidence from 81 judged Devpost winners

Source: https://team-blog-ten.vercel.app/blog/5304415

The study read winning projects from 9 online Devpost hackathons in 2026. It is winners only, so it cannot prove cause, but the checklist is useful.

- 79 of 81 judged winners had a demo video. All 17 top prize winners had one.
- 78 of 81 gave judges a live app or code repository. 61 had a live link and 66 had a repo.
- Problem or user first taglines were the largest group at 39 of 81, and 10 of 17 among top prizes.
- Most prizes were sponsor or category prizes, so the track choice must be deliberate.
- Median write-up length was 1,196 words. 79 percent used at least 4 of Devpost's 7 standard headings.
- 49 percent described where the tool refuses, asks approval, or hands off to a human.
- 46 percent included a concrete number.
- 62 of 81 judged winners listed one team member, so solo is not a weakness in online events.

ClearWell response: video first, live link, public repo, problem-first tagline, Healthcare & Environmental track, full write-up, explicit safety handoff, and measured test numbers.

### Devpost demo guidance

Source: https://info.devpost.com/blog/6-tips-for-making-a-hackathon-demo-video

- Judges should know the problem and user within 30 seconds.
- The recording is proof the product works.
- Realistic data beats placeholder content.
- A simple 3 minute shape is 15 seconds problem, 2 minutes product, 30 seconds build and next steps.
- App should appear within the first 10 seconds.
- Record a one-take backup early, upload early, and check the link logged out.
- One working feature shown clearly beats a tour of broken features.

### Winner patterns from recent examples

Source: https://collabnix.com/neo4j/2026/12/17/announcing-the-winners-of-the-relate-hackathon-2026/

Recent winners shared three habits worth copying in spirit, not in product:

- They closed the loop. The result reached a person or changed a record, instead of ending on a dashboard.
- They tested a hard case and reported the number, such as offline sync runs or unsupported evidence links.
- They made the product usable outside the demo through a repo, package, beta, or live build.

ClearWell response: close the loop with an action card and hotspot, test unclear photos and colour shifts, publish the live app and repo.

## Three feature build

### Feature 1, core: guided strip scan

- Start screen: Check water, View map, Sample strips.
- Capture guide shows where the strip and calibration card should sit.
- User can take a photo, upload one, or pick a seeded sample for judging.
- App reads calibration squares first, then samples pH and chlorine pads.
- Result screen shows each reading, confidence, and whether the photo is usable.

### Feature 2, intelligence: action and uncertainty engine

- Converts readings into one of three states: Looks within strip range, Treat and retest, or Do not rely on this result.
- Explains the reason in one short sentence.
- Gives one next action and a retest time.
- Refuses a firm answer when lighting, blur, or colour distance makes the scan unreliable.
- States the limit every time: screening only, not proof that water is safe.

### Feature 3, proof of impact: community water map

- User adds an area label such as school, street area, or compound zone.
- Exact location is rounded or replaced by the area label.
- Map shows recent checks, repeat warnings, and hotspot clusters.
- A shareable report summarises date, readings, action taken, and retest status.
- Seeded demo data is labelled as sample data inside the app and Devpost page.

## Screens judges should see

1. Home: problem headline, one main button, sample strip shortcut.
2. Scan: strip photo, calibration overlay, reading progress.
3. Result: large status, pH and chlorine cards, confidence, next action.
4. Map: area pins, hotspot card, recent checks.
5. Report: clean summary that can be shared with a school or compound group.

Design direction: clean modern health tool, white and deep teal base, amber only for caution, red only for serious warning, large type, rounded cards, no stock photo hero, no purple gradient, no generic AI decoration. Mobile first. Desktop should look like a calm field tool, not a landing page template.

## Demo script, 2 minutes 30 seconds

### 0:00 to 0:15, problem

Visual: ClearWell home screen already open, sample strip visible.

Narration: "Many families and schools drink from wells and boreholes they cannot test. ClearWell helps them screen a basic test strip with a phone and know what to do next."

### 0:15 to 0:35, scan

Visual: tap Check water, choose the poor sample strip, show calibration overlay.

Narration: "I place the strip beside the calibration card. ClearWell corrects for the light first, then reads the pH and chlorine pads. Judges can use the sample strips, so there is no login and no special hardware needed for the demo."

### 0:35 to 1:05, result

Visual: result screen with caution status, readings, confidence.

Narration: "This sample is outside the expected strip range. ClearWell does not pretend the water is safe or unsafe. It says treat and retest, explains why, and shows the confidence in the photo."

### 1:05 to 1:30, safety boundary

Visual: tap Why this result, then show an unclear sample being rejected.

Narration: "If the photo is too dark or blurred, it asks for a retake instead of guessing. It also states the limit clearly: a strip cannot detect bacteria or lead, so repeated warnings should go to a proper lab."

### 1:30 to 2:00, community proof

Visual: add area label, save result, map hotspot appears.

Narration: "One check helps one household. Saved checks help the area. When poor results repeat near the same school or street, ClearWell marks a hotspot that can be shared with the people responsible for the water point."

### 2:00 to 2:30, build and close

Visual: report screen, then GitHub or live app link card.

Narration: "I built the capture flow, colour calibration, scoring rules, local records, and map for GenHacks. The next step is field testing with real strips and a local clinic or school. ClearWell turns an unreadable strip into a clear next action."

Record a backup one-take as soon as the scan, result, and map path works. Final video target is 2 minutes 30 seconds, safely under the 3 minute limit.

## Devpost page outline

Tagline: Families drink from wells they cannot test. ClearWell turns a phone photo of a test strip into a plain language screening result and a community warning map.

Headings:

- Inspiration: wells and boreholes are trusted because there is no easy check.
- What it does: scan, explain, act, map.
- How we built it: capture, calibration, colour sampling, scoring, local storage, map, tests.
- Challenges: lighting changes colour, health claims must stay honest, exact locations must stay private.
- Accomplishments: working scan path, retake logic, hotspot map, measured test results.
- What we learned: a refusal can be a feature when the input is unreliable.
- What's next: real strip field tests, school pilot, lab referral partners, offline mode.
- Where it stops: screening only, no bacteria or heavy metal detection, lab confirmation for repeated warnings.

Target about 1,000 to 1,200 words. Human voice. No hype. No em dash.

## Build order by deadline

GenHacks is the earliest deadline in the current queue, so it goes first while other builds continue in parallel.

1. Lock demo script and sample data.
2. Deploy a blank live shell early so the judge link exists.
3. Build scan, result, and map happy path.
4. Add calibration, confidence, and retake logic.
5. Add tests and measure colour matching on sample strips.
6. Polish mobile screens and screenshots.
7. Freeze features on 25 December.
8. Record backup demo, then final demo.
9. Write Devpost page and README.
10. Submit early on 26 December, well before 11:00 PM WAT.

## Risks and controls

- Health claim risk: use screening language only and show limits on the result screen.
- Colour accuracy risk: calibration card, confidence score, retake path, sample tests.
- Privacy risk: area labels and rounded location by default.
- Judge access risk: no login, sample strips, live link, public repo.
- Scope risk: no accounts, no payments, no chat, no admin panel unless the core path is already polished.
- Sponsor risk: only opt in if a sponsor tool is truly used and tested.

## Success measures to report honestly

- Time from opening the app to result on a sample strip.
- Colour pad match rate across prepared sample images.
- Retake rate on deliberately dark or blurred samples.
- Number of seeded area checks shown on the map, labelled as sample data.
- Mobile layout checked at small and large widths.

No submission has been made from this research task.


## Post submission winner research, 23 December 2026

- AquaHacking winners paired a concrete freshwater problem with decision support, real time monitoring, interactive maps and community evidence. Source: https://onicse.uqat.ca/en/news/resultats-defi-aquahacking-quebec
- AquaHacking Prairies People's Choice turned local knowledge and community reports into verified geolocated evidence on an interactive map, with an accountability ledger. Source: https://yourcier.org/solving-the-freshwater-future-of-the-prairies/
- PayPal and AG Studio winner review stressed real data, useful agent work, design, impact, innovation and presentation. Source: https://www.ag-grid.com/blog/paypal-ai-hackathon-meet-the-best-ag-studio-dashboards/
- LIFELINE showed the value of explicit evidence gaps, human approval and verifiable audit artifacts under uncertainty. Source: https://devpost.com/software/lifeline-dt95bv

Implemented originally as Proof Thread. ClearWell does not copy a winner product or claim blockchain verification. It exposes the screening evidence chain, names missing proof, assigns the next owner, and gives the result a deterministic receipt code while keeping the screening limit attached.

## Super build research, 2026-12-23
- StripVision describes wet glare, lighting bias and sensor differences, and uses multi frame median fusion plus quality gates: https://stripvision.app/en/blog/how-we-turned-phone-camera-into-spectrophotometer and https://www.stripvision.app/
- Smartphone pH colorimetry needs calibration because ambient light and auto white balance shift colour: https://www.mdpi.com/1424-8220/17/7/1604/xml
- South African strip study: strips suit trend detection with standardised protocols, not regulatory enforcement, and phone reading did not beat visual reading there: https://www.ajol.info/index.php/sajsci/article/view/336863
- ClearWell response, original: glare median fusion on sampled RGB, duplicate strip consensus keeping worse severity, strip expiry guard, trend versus uncertainty. Screening pH and free chlorine only, never proof water is safe. Live video capture is not claimed.
