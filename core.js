/*
 * ClearWell core logic.
 * Pure functions only: colour matching, calibration, scoring, privacy
 * rounding and hotspot detection. The same file runs in the browser
 * (window.ClearWellCore) and in Node for the test suite.
 *
 * Safety boundary, by design: this is a screening aid for visible strip
 * indicators. It never declares water safe. It cannot detect bacteria,
 * viruses, lead or most chemicals.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ClearWellCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LIMIT_TEXT =
    "Screening guidance. A strip cannot detect bacteria, viruses, lead or many chemicals, so confirm important results with laboratory testing. Repeated warnings need a certified lab test.";

  /* Screening reference ranges, shown with units wherever a reading
     appears. These are the usual strip screening ranges ClearWell
     judges against. Sitting inside a range is a screening result,
     never a safety guarantee, and laboratory testing confirms
     important results. One definition drives the verdict, the
     result cards and the range panel so the numbers cannot drift. */
  var SCREENING_RANGES = {
    ph: {
      parameter: "pH", low: 6.5, high: 8.5, unit: "pH units",
      label: "6.5 to 8.5 pH units",
      below: "Below the screening reference range of 6.5 to 8.5 pH units.",
      within: "Inside the screening reference range of 6.5 to 8.5 pH units.",
      above: "Above the screening reference range of 6.5 to 8.5 pH units."
    },
    chlorine: {
      parameter: "Free chlorine", low: 0.2, high: 1.5, unit: "mg/L",
      label: "0.2 to 1.5 mg/L",
      below: "Below the screening reference range of 0.2 to 1.5 mg/L. No residual detected, so treated water may have lost its protection.",
      within: "Inside the screening reference range of 0.2 to 1.5 mg/L, the level expected for treated water.",
      above: "Above the screening reference range of 0.2 to 1.5 mg/L, higher than a normal treated water level."
    },
    note: "Screening reference ranges with units, not a safety guarantee. A photo reading is a screening estimate. Confirm important results with laboratory testing."
  };

  function screeningRangePosition(parameter, value) {
    var range = SCREENING_RANGES[parameter];
    var v = Number(value);
    if (!range || !isFinite(v)) {
      return { ok: false, parameter: parameter, position: "not-read",
        label: "Not read, so no range position is shown." };
    }
    var position = v < range.low ? "below" : (v > range.high ? "above" : "within");
    return { ok: true, parameter: parameter, value: v, position: position,
      low: range.low, high: range.high, unit: range.unit,
      rangeLabel: range.label, label: range[position] };
  }

  /* Reference colour scales for a common two pad strip.
     Values are the printed chart stops; colours are the pad colour a
     camera sees in neutral light. Matching interpolates between stops. */
  var PH_SCALE = [
    { value: 5.0, rgb: [228, 102, 40] },
    { value: 5.5, rgb: [232, 140, 44] },
    { value: 6.0, rgb: [230, 178, 52] },
    { value: 6.5, rgb: [196, 198, 66] },
    { value: 7.0, rgb: [128, 186, 92] },
    { value: 7.5, rgb: [64, 166, 112] },
    { value: 8.0, rgb: [44, 144, 140] },
    { value: 8.5, rgb: [48, 114, 166] },
    { value: 9.0, rgb: [66, 88, 170] }
  ];

  /* Free chlorine, mg/L. Pale at zero, deepening yellow to brown. */
  var CHLORINE_SCALE = [
    { value: 0.0, rgb: [242, 240, 224] },
    { value: 0.5, rgb: [234, 222, 172] },
    { value: 1.0, rgb: [232, 198, 112] },
    { value: 2.0, rgb: [224, 166, 68] },
    { value: 3.0, rgb: [212, 130, 50] },
    { value: 5.0, rgb: [198, 94, 42] },
    { value: 10.0, rgb: [170, 62, 46] }
  ];

  var SCALES = { ph: PH_SCALE, chlorine: CHLORINE_SCALE };

  /* Where things sit inside the capture frame, as fractions of width and
     height. The scan overlay draws exactly these regions, and uploaded
     photos are sampled from exactly these regions, so what the user
     aligns is what the code reads. */
  var REGIONS = {
    white:    { x: 0.70, y: 0.10, w: 0.20, h: 0.13 },
    black:    { x: 0.70, y: 0.27, w: 0.20, h: 0.13 },
    ph:       { x: 0.30, y: 0.34, w: 0.22, h: 0.13 },
    chlorine: { x: 0.30, y: 0.56, w: 0.22, h: 0.13 }
  };

  /* Printed reference card geometry, same frame fractions. Four black
     corner markers frame the card, a neutral grey white balance patch
     sits beside a five segment scale bar (five 10 mm segments, 50 mm
     in print). The overlay draws these boxes and the code samples
     exactly these boxes, so alignment is checked, not assumed. */
  var CARD_REGIONS = {
    markers: [
      { id: "top-left", label: "top left", x: 0.662, y: 0.062, w: 0.036, h: 0.029 },
      { id: "top-right", label: "top right", x: 0.942, y: 0.062, w: 0.036, h: 0.029 },
      { id: "bottom-left", label: "bottom left", x: 0.662, y: 0.438, w: 0.036, h: 0.029 },
      { id: "bottom-right", label: "bottom right", x: 0.942, y: 0.438, w: 0.036, h: 0.029 }
    ],
    grey: { x: 0.700, y: 0.425, w: 0.085, h: 0.045 },
    scaleSegments: [0, 1, 2, 3, 4].map(function (i) {
      return { index: i, x: 0.800 + i * 0.026, y: 0.425, w: 0.026, h: 0.045 };
    })
  };

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  /* Redmean colour distance: cheap and much closer to human perception
     than plain RGB euclidean, which matters for yellow green pads. */
  function colourDistance(a, b) {
    var rm = (a[0] + b[0]) / 2;
    var dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
    return Math.sqrt(
      (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db
    );
  }

  /* Colour for any value on a scale, interpolated between chart stops.
     Used to draw sample strips and by tests to build known inputs. */
  function colourForValue(scale, value) {
    if (value <= scale[0].value) return scale[0].rgb.slice();
    var last = scale[scale.length - 1];
    if (value >= last.value) return last.rgb.slice();
    for (var i = 0; i < scale.length - 1; i++) {
      var a = scale[i], b = scale[i + 1];
      if (value >= a.value && value <= b.value) {
        var t = (value - a.value) / (b.value - a.value);
        return [0, 1, 2].map(function (c) {
          return Math.round(a.rgb[c] + (b.rgb[c] - a.rgb[c]) * t);
        });
      }
    }
    return last.rgb.slice();
  }

  /*
   * Match an observed pad colour to a scale.
   * Returns the interpolated value, the distance to the nearest chart
   * stop, and a 0 to 1 confidence. Confidence falls when the colour is
   * far from every stop (wrong pad, shadow, blur) and when two stops
   * are almost equally close (genuinely ambiguous).
   */
  function matchColour(scale, rgb) {
    var ranked = scale
      .map(function (stop) {
        return { value: stop.value, rgb: stop.rgb, d: colourDistance(rgb, stop.rgb) };
      })
      .sort(function (a, b) { return a.d - b.d; });
    var best = ranked[0], second = ranked[1];

    /* Interpolate along the segment towards the neighbouring stop so a
       pad between two chart colours reads between their values. */
    var value = best.value;
    var idx = scale.findIndex(function (s) { return s.value === best.value; });
    var neighbour = null;
    if (idx > 0 && colourDistance(rgb, scale[idx - 1].rgb) <=
        (idx < scale.length - 1 ? colourDistance(rgb, scale[idx + 1].rgb) : Infinity)) {
      neighbour = scale[idx - 1];
    } else if (idx < scale.length - 1) {
      neighbour = scale[idx + 1];
    }
    if (neighbour) {
      var axis = [0, 1, 2].map(function (c) { return neighbour.rgb[c] - best.rgb[c]; });
      var axisSq = axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2];
      if (axisSq > 0) {
        /* Project the observed colour onto the best to neighbour axis. */
        var rel = [0, 1, 2].map(function (c) { return rgb[c] - best.rgb[c]; });
        var t = (rel[0] * axis[0] + rel[1] * axis[1] + rel[2] * axis[2]) / axisSq;
        t = clamp(t, 0, 1);
        value = best.value + (neighbour.value - best.value) * t;
      }
    }

    var distanceScore = clamp(1 - best.d / 130, 0, 1);
    var margin = second.d > 0 ? clamp((second.d - best.d) / second.d, 0, 1) : 0;
    var confidence = clamp(0.72 * distanceScore + 0.28 * Math.min(1, margin * 2.2), 0, 1);

    return {
      value: Math.round(value * 100) / 100,
      nearestStop: best.value,
      distance: Math.round(best.d * 10) / 10,
      confidence: Math.round(confidence * 1000) / 1000
    };
  }

  /*
   * Lighting correction from the calibration card.
   * The white square should read near 245 and the black square near 35.
   * Per channel gain from the white square removes most colour cast from
   * warm indoor light or shade. Gains are clamped so a bad card position
   * cannot invent colours. Returns corrected colour plus card quality.
   */
  function calibrate(observedWhite, observedBlack) {
    var targetWhite = 245, targetBlack = 35;
    var gains = [0, 1, 2].map(function (c) {
      if (!observedWhite || observedWhite[c] < 25) return 1;
      return clamp(targetWhite / observedWhite[c], 0.62, 1.7);
    });
    var whiteMean = observedWhite
      ? (observedWhite[0] + observedWhite[1] + observedWhite[2]) / 3 : 0;
    var blackMean = observedBlack
      ? (observedBlack[0] + observedBlack[1] + observedBlack[2]) / 3 : 255;
    var contrast = whiteMean - blackMean;

    /* Quality: 1 when the card is bright with strong contrast, falling
       towards 0 in dim light or when the card is not in frame. */
    var brightnessScore = clamp((whiteMean - 55) / 150, 0, 1);
    var contrastScore = clamp((contrast - 40) / 150, 0, 1);
    var quality = Math.round((0.55 * brightnessScore + 0.45 * contrastScore) * 1000) / 1000;

    return {
      gains: gains,
      quality: quality,
      whiteMean: Math.round(whiteMean),
      blackMean: Math.round(blackMean),
      tooDark: whiteMean < 80,
      apply: function (rgb) {
        return [0, 1, 2].map(function (c) {
          return clamp(Math.round(rgb[c] * gains[c]), 0, 255);
        });
      },
      targetBlack: targetBlack
    };
  }



  /* ---------- Pipeline version ----------
     Every reading and lab handoff names the exact pipeline that made
     it, so a result can be reproduced or challenged later. Bump the
     stage version when that stage changes behaviour. */
  var PIPELINE_SPEC = {
    version: "clearwell-pipeline/3.2",
    stages: [
      { id: "reagent-kinetics-timer", version: "clearwell-reagent-kinetics/1.0" },
      { id: "printed-card-quality-gate", version: "clearwell-card-quality/1.0" },
      { id: "input-quality-gate", version: "clearwell-input-quality/1.1" },
      { id: "calibration-anchor", version: "clearwell-calibration/1.1" },
      { id: "colour-match", version: "clearwell-colour-match/1.0" },
      { id: "scoring", version: "clearwell-scoring/1.0" },
      { id: "image-custody", version: "clearwell-image-custody/1.0" },
      { id: "lab-handoff", version: "clearwell.lab-handoff/1.0" }
    ],
    note: "Pipeline version identifies the software stages. It is not an accuracy claim and confirm important results with laboratory testing."
  };
  function pipelineSpec() { return JSON.parse(JSON.stringify(PIPELINE_SPEC)); }

  /* ---------- Input quality gate: glare, tilt proxy, exposure ----------
     Runs before pads are trusted. Pixel metrics come from the sampled
     regions: clipped white or black fractions, per region spread, and
     quadrant mean luminance for the two anchors. Tilt is a proxy only:
     corner markers are checked for presence and alignment by the
     printed card gate, but tilt angle measurement on the roadmap.
     Uneven anchor quadrants suggest the
     phone was not parallel, the card was bent, or a shadow or glare
     gradient crossed the frame. A failed gate refuses the verdict. */
  var INPUT_QUALITY_SPEC = {
    version: "clearwell-input-quality/1.1",
    checks: ["exposure", "glare", "tilt-or-shadow-gradient", "blur-or-uneven-pads"],
    thresholds: {
      underexposedWhiteMeanBelow: 80,
      dimWhiteMeanBelow: 130,
      glareBlackMeanAbove: 120,
      glareWarnBlackMeanAbove: 80,
      blackClippedWhiteFailAbove: 0.05,
      blackClippedWhiteWarnAbove: 0.015,
      padClippedWhiteFailAbove: 0.2,
      padClippedWhiteWarnAbove: 0.08,
      padClippedBlackFailAbove: 0.45,
      padClippedBlackWarnAbove: 0.2,
      whiteQuadrantRangeFailAbove: 55,
      whiteQuadrantRangeWarnAbove: 30,
      blackQuadrantRangeFailAbove: 45,
      blackQuadrantRangeWarnAbove: 25,
      padSpreadFailAbove: 48,
      padSpreadWarnAbove: 26
    },
    tiltNote: "Tilt is inferred from uneven anchor brightness only. Corner markers are checked separately for presence and alignment, and tilt angle measurement on the roadmap.",
    guidance: "Every check carries a named cause and ordered fix steps for that exact failure, not one generic retake line. A failed gate surfaces the first failure as the primary fix and keeps the other failures listed.",
    result: "Fail refuses the verdict and asks for a retake with specific steps per failure. Warn allows a verdict with confidence capped. Not measured checks are named, never silently passed."
  };
  function inputQualitySpec() { return JSON.parse(JSON.stringify(INPUT_QUALITY_SPEC)); }

  function qualityFraction(value) {
    var n = Number(value);
    if (!isFinite(n) || n < 0) return null;
    return n > 1 ? clamp(n / 100, 0, 1) : n;
  }
  function regionMetric(regions, key) {
    var r = regions && regions[key];
    return r && typeof r === "object" ? r : null;
  }
  function quadrantRange(region) {
    if (!region) return null;
    var q = region.quadrants || region.quadrantMeans;
    var values = null;
    if (Array.isArray(q)) values = q;
    else if (q && typeof q === "object") {
      values = [q.topLeft, q.topRight, q.bottomLeft, q.bottomRight];
      if (values.some(function (v) { return typeof v !== "number"; })) {
        values = [q.top, q.bottom, q.left, q.right];
      }
    }
    if (!values || values.length < 2 ||
        values.some(function (v) { return typeof v !== "number" || !isFinite(v); })) return null;
    return Math.round((Math.max.apply(null, values) - Math.min.apply(null, values)) * 10) / 10;
  }
  function meanOfRgb(rgb, fallback) {
    if (!Array.isArray(rgb) || rgb.length < 3) return fallback;
    return (Number(rgb[0]) + Number(rgb[1]) + Number(rgb[2])) / 3;
  }

  var QUADRANT_LABELS = ["top left", "top right", "bottom left", "bottom right"];
  function quadrantDetail(region) {
    if (!region || !Array.isArray(region.quadrants) || region.quadrants.length !== 4 ||
        region.quadrants.some(function (v) { return typeof v !== "number" || !isFinite(v); })) return null;
    var values = region.quadrants;
    var darkest = 0, brightest = 0;
    values.forEach(function (v, i) {
      if (v < values[darkest]) darkest = i;
      if (v > values[brightest]) brightest = i;
    });
    return {
      values: values.slice(),
      range: Math.round((values[brightest] - values[darkest]) * 10) / 10,
      darkest: QUADRANT_LABELS[darkest],
      brightest: QUADRANT_LABELS[brightest]
    };
  }

  function inputQualityGate(input) {
    var data = input || {};
    var regions = data.regions || data.qualityMetrics || {};
    var whiteRegion = regionMetric(regions, "white");
    var blackRegion = regionMetric(regions, "black");
    var phRegion = regionMetric(regions, "ph");
    var clRegion = regionMetric(regions, "chlorine");
    var whiteMean = Math.round(meanOfRgb(data.white, whiteRegion ? meanOfRgb(whiteRegion.rgb, 0) : 0));
    var blackMean = Math.round(meanOfRgb(data.black, blackRegion ? meanOfRgb(blackRegion.rgb, 255) : 255));
    var t = INPUT_QUALITY_SPEC.thresholds;
    var checks = [];
    function add(id, label, status, detail, metric, guidance) {
      var g = guidance || {};
      checks.push({
        id: id, label: label, status: status, detail: detail, metric: metric || null,
        icon: g.icon || "check",
        cause: g.cause || "",
        fixTitle: g.fixTitle || "",
        fixSteps: Array.isArray(g.fixSteps) ? g.fixSteps.slice() : [],
        avoid: g.avoid || ""
      });
    }
    var freshStripStep = "If the strip has dried past the read window on its bottle, use a fresh strip and restart the wait timer instead of rephotographing the old one.";

    /* Exposure: too dark to read, or pads clipped to white or black. */
    var padClipWhite = [phRegion, clRegion].map(function (r) {
      return r ? qualityFraction(r.clippedWhite) : null;
    }).filter(function (v) { return v !== null; });
    var padClipBlack = [phRegion, clRegion].map(function (r) {
      return r ? qualityFraction(r.clippedBlack) : null;
    }).filter(function (v) { return v !== null; });
    var maxPadClipWhite = padClipWhite.length ? Math.max.apply(null, padClipWhite) : null;
    var maxPadClipBlack = padClipBlack.length ? Math.max.apply(null, padClipBlack) : null;
    var clippedWhitePad = phRegion && qualityFraction(phRegion.clippedWhite) === maxPadClipWhite
      ? "pH pad" : "free chlorine pad";
    var clippedBlackPad = phRegion && qualityFraction(phRegion.clippedBlack) === maxPadClipBlack
      ? "pH pad" : "free chlorine pad";
    if (whiteMean < t.underexposedWhiteMeanBelow) {
      add("exposure", "Exposure", "fail",
        "Underexposed. The white anchor mean is " + whiteMean + ", below " + t.underexposedWhiteMeanBelow + ", so pad colours are too dark to trust.",
        { whiteMean: whiteMean, failure: "underexposed" },
        { icon: "sun", cause: "Too little light reached the calibration card, so every pad colour is shifted dark.",
          fixTitle: "Fix the light first",
          fixSteps: [
            "Move the strip and card into bright open shade or beside a window, with the light falling on them from behind the phone.",
            "Step so your body and the phone cast no shadow across the card, then line both anchors back inside their boxes.",
            "Tap the white anchor on screen to focus and expose there if your camera allows it, then retake.",
            freshStripStep
          ],
          avoid: "Do not use the flash pointed straight at the card. It fixes darkness by creating glare, which fails the next check." });
    } else if (maxPadClipWhite !== null && maxPadClipWhite > t.padClippedWhiteFailAbove) {
      add("exposure", "Exposure", "fail",
        "Overexposed. " + Math.round(maxPadClipWhite * 100) + " percent of the " + clippedWhitePad + " is clipped to white, so its colour is lost.",
        { whiteMean: whiteMean, padClippedWhite: maxPadClipWhite, failure: "overexposed", pad: clippedWhitePad },
        { icon: "sun", cause: "A bright spot or direct sun washed the " + clippedWhitePad + " out to white. The original colour cannot be recovered from this photo.",
          fixTitle: "Take the bright spot off the pads",
          fixSteps: [
            "Move the whole setup out of the direct sun spot into even shade. Keep the strip and card together so their angle to each other does not change.",
            "Turn the flash off.",
            "Tap the " + clippedWhitePad + " on screen to expose for the pad if your camera allows it, check no white shine sits on either pad, then retake.",
            freshStripStep
          ],
          avoid: "Do not darken the photo with an editor and re-upload it. Clipped white pixels hold no colour to recover." });
    } else if (maxPadClipBlack !== null && maxPadClipBlack > t.padClippedBlackFailAbove) {
      add("exposure", "Exposure", "fail",
        "Underexposed pads. " + Math.round(maxPadClipBlack * 100) + " percent of the " + clippedBlackPad + " is clipped to black, so its colour is lost.",
        { whiteMean: whiteMean, padClippedBlack: maxPadClipBlack, failure: "pads-clipped-black", pad: clippedBlackPad },
        { icon: "sun", cause: "The " + clippedBlackPad + " fell into shadow or outside the lit area, even though the card itself was bright enough.",
          fixTitle: "Light the pads, not just the card",
          fixSteps: [
            "Check the strip sits fully inside its dashed boxes with nothing covering the " + clippedBlackPad + ".",
            "Move so the same bright, even light covers the strip and the card, with no shadow edge crossing the pads.",
            "Retake with the phone parallel and both pads visible.",
            freshStripStep
          ],
          avoid: "Do not brighten the photo with an editor and re-upload it. Clipped black pixels hold no colour to recover." });
    } else if (whiteMean < t.dimWhiteMeanBelow ||
        (maxPadClipWhite !== null && maxPadClipWhite > t.padClippedWhiteWarnAbove) ||
        (maxPadClipBlack !== null && maxPadClipBlack > t.padClippedBlackWarnAbove)) {
      add("exposure", "Exposure", "warn",
        "Exposure is usable with care. White anchor mean " + whiteMean + ". Move to brighter, even light and avoid a bright spot on the pads.",
        { whiteMean: whiteMean, padClippedWhite: maxPadClipWhite, padClippedBlack: maxPadClipBlack, failure: "dim-or-near-clipping" },
        { icon: "sun", cause: "The light is near the edge of what the anchor correction can handle, so confidence is capped.",
          fixTitle: "A brighter retake would read better",
          fixSteps: [
            "If you can, retake in brighter open shade with no bright spot on the pads.",
            "Keep the same light for any retest so the two checks stay comparable."
          ],
          avoid: "Do not use direct flash to brighten it. That trades dim light for glare." });
    } else {
      add("exposure", "Exposure", "pass",
        "Exposure is readable. White anchor mean " + whiteMean + " and no pad is heavily clipped.",
        { whiteMean: whiteMean, padClippedWhite: maxPadClipWhite, padClippedBlack: maxPadClipBlack },
        { icon: "sun", cause: "Enough even light reached the card and pads.",
          fixTitle: "Keep this light", fixSteps: ["Use the same light and angle for any retest."], avoid: "" });
    }

    /* Glare: the black anchor should stay dark. Lift or clipped white
       pixels inside it mean specular reflection or the wrong square. */
    var blackClipWhite = blackRegion ? qualityFraction(blackRegion.clippedWhite) : null;
    if (blackMean > t.glareBlackMeanAbove ||
        (blackClipWhite !== null && blackClipWhite > t.blackClippedWhiteFailAbove)) {
      add("glare", "Glare", "fail",
        "Glare suspected. The black anchor mean is " + blackMean +
          (blackClipWhite !== null ? " with " + Math.round(blackClipWhite * 100) + " percent clipped white pixels inside it" : "") +
          ". The black square should stay near 35, so reflected light is flattening every colour.",
        { blackMean: blackMean, blackClippedWhite: blackClipWhite, failure: "glare" },
        { icon: "glare", cause: "Light is reflecting off the card surface into the camera. A glossy or laminated card, direct sun, or flash does this.",
          fixTitle: "Move the reflection, keep the phone parallel",
          fixSteps: [
            "Turn the flash off and look for the bright shine on the black square.",
            "Rotate the strip and card together, as one setup, a quarter turn away from the light source, or move the setup so the light comes from the side.",
            "Use the matte printed card. Replace a glossy or laminated card instead of fighting its reflection.",
            "Hold the phone parallel again once the shine is gone, check the black square looks truly black, then retake.",
            freshStripStep
          ],
          avoid: "Do not tilt only the phone to dodge the shine. That swaps glare for a tilt gradient. Move the setup or the light instead." });
    } else if (blackMean > t.glareWarnBlackMeanAbove ||
        (blackClipWhite !== null && blackClipWhite > t.blackClippedWhiteWarnAbove)) {
      add("glare", "Glare", "warn",
        "Some glare may be flattening colours. The black anchor mean is " + blackMean + ". Shade the card from direct light if you retake.",
        { blackMean: blackMean, blackClippedWhite: blackClipWhite, failure: "mild-glare" },
        { icon: "glare", cause: "A mild reflection is lifting the black anchor, so confidence is capped.",
          fixTitle: "Shade the card for a cleaner read",
          fixSteps: [
            "Rotate the strip and card together away from the light source, or shade the setup evenly.",
            "Check the black square looks truly black, then retake if you can."
          ],
          avoid: "Do not tilt only the phone. Move the setup or the light." });
    } else {
      add("glare", "Glare", "pass",
        "No strong glare signal. The black anchor stays dark at mean " + blackMean + ".",
        { blackMean: blackMean, blackClippedWhite: blackClipWhite },
        { icon: "glare", cause: "The black anchor stayed dark, so no strong reflection crossed the card.",
          fixTitle: "Keep this angle to the light", fixSteps: ["Use the same setup for any retest."], avoid: "" });
    }

    /* Tilt or shadow gradient proxy from anchor quadrants. The darkest
       quadrant names where the shadow or falloff sits, so the fix can
       point at a corner instead of saying retake in general. */
    var whiteRange = quadrantRange(whiteRegion);
    var blackRange = quadrantRange(blackRegion);
    var whiteQuad = quadrantDetail(whiteRegion);
    var blackQuad = quadrantDetail(blackRegion);
    var worstQuad = null, worstQuadName = "";
    if (whiteQuad && (!blackQuad || whiteQuad.range >= blackQuad.range)) {
      worstQuad = whiteQuad; worstQuadName = "white anchor";
    } else if (blackQuad) {
      worstQuad = blackQuad; worstQuadName = "black anchor";
    }
    if (whiteRange === null && blackRange === null) {
      add("tilt-or-shadow-gradient", "Tilt or shadow gradient", "not-measured",
        "Not measured for this input. " + INPUT_QUALITY_SPEC.tiltNote +
          " Keep the phone parallel and the strip and card flat in one plane.",
        { whiteQuadrantRange: null, blackQuadrantRange: null, failure: "not-measured" },
        { icon: "tilt", cause: "This input carried no quadrant brightness data, so tilt and shadow gradient could not be checked here. It is named, not passed silently.",
          fixTitle: "What to do without this check",
          fixSteps: [
            "Hold the phone parallel to the strip and card, both flat in one plane.",
            "Check no shadow edge crosses the frame before reading."
          ],
          avoid: "Do not treat not measured as passed. Tilt angle measurement is on the roadmap." });
    } else if ((whiteRange !== null && whiteRange > t.whiteQuadrantRangeFailAbove) ||
        (blackRange !== null && blackRange > t.blackQuadrantRangeFailAbove)) {
      var corner = worstQuad ? worstQuad.darkest : "one corner";
      add("tilt-or-shadow-gradient", "Tilt or shadow gradient", "fail",
        "Strong brightness gradient across an anchor (white quadrant range " +
          (whiteRange === null ? "not measured" : whiteRange) + ", black quadrant range " +
          (blackRange === null ? "not measured" : blackRange) + ")" +
          (worstQuad ? ". The darkest part is the " + corner + " of the " + worstQuadName +
            " and the brightest is the " + worstQuad.brightest : "") +
          ". The phone may not be parallel, the card may be bent, or shadow or glare crosses the frame. Tilt angle measurement is on the roadmap.",
        { whiteQuadrantRange: whiteRange, blackQuadrantRange: blackRange,
          darkestQuadrant: worstQuad ? worstQuad.darkest : null,
          brightestQuadrant: worstQuad ? worstQuad.brightest : null,
          anchor: worstQuadName || null, failure: "gradient" },
        { icon: "tilt", cause: "One side of the frame is much darker than the other, darkest at the " + corner + " of the " + (worstQuadName || "anchor") + ". That pattern fits a shadow, a bent card, or a phone that is not parallel.",
          fixTitle: "Clear the " + corner + " corner first",
          fixSteps: [
            "Lift whatever shadows the " + corner + " of the card. Move your hand, body or phone so its shadow falls outside the frame.",
            "Flatten the strip and card on one surface. Replace a bent or curled card.",
            "Hold the phone parallel so all four corners of the frame are the same distance from the card, with both anchors inside their boxes.",
            "Retake and check the white square looks evenly bright corner to corner.",
            freshStripStep
          ],
          avoid: "Do not crop or straighten the photo in an editor and re-upload it. The gradient is in the light, not the framing." });
    } else if ((whiteRange !== null && whiteRange > t.whiteQuadrantRangeWarnAbove) ||
        (blackRange !== null && blackRange > t.blackQuadrantRangeWarnAbove)) {
      add("tilt-or-shadow-gradient", "Tilt or shadow gradient", "warn",
        "Uneven anchor brightness suggests slight tilt, a bent card, or a soft shadow" +
          (worstQuad ? ", darkest at the " + worstQuad.darkest + " of the " + worstQuadName : "") +
          ". Keep the phone parallel and both flat. Tilt angle measurement is on the roadmap.",
        { whiteQuadrantRange: whiteRange, blackQuadrantRange: blackRange,
          darkestQuadrant: worstQuad ? worstQuad.darkest : null,
          anchor: worstQuadName || null, failure: "mild-gradient" },
        { icon: "tilt", cause: "A soft gradient is present, so confidence is capped.",
          fixTitle: "Flatten and square up for a cleaner read",
          fixSteps: [
            "Flatten the strip and card, clear any soft shadow from the " + (worstQuad ? worstQuad.darkest : "dark") + " corner, and hold the phone parallel.",
            "Retake if you can, and keep the same setup for any retest."
          ],
          avoid: "Tilt angle measurement is on the roadmap. This is a brightness proxy only." });
    } else {
      add("tilt-or-shadow-gradient", "Tilt or shadow gradient", "pass",
        "Anchor quadrants are even enough, so no strong tilt or shadow gradient is suspected. This is a brightness proxy, not a measured angle.",
        { whiteQuadrantRange: whiteRange, blackQuadrantRange: blackRange },
        { icon: "tilt", cause: "Anchor brightness is even corner to corner.",
          fixTitle: "Keep the phone parallel", fixSteps: ["Use the same flat setup for any retest."], avoid: "" });
    }

    /* Blur or uneven pads from spread inside the pad regions. The worse
       pad is named so the user knows where to tap to focus. */
    var phStd = phRegion && typeof phRegion.std === "number" ? phRegion.std : null;
    var clStd = clRegion && typeof clRegion.std === "number" ? clRegion.std : null;
    var spreads = [phStd, clStd].filter(function (v) { return v !== null; });
    var spread = spreads.length ? Math.max.apply(null, spreads)
      : (typeof data.variance === "number" ? data.variance : null);
    var worstPad = phStd !== null && (clStd === null || phStd >= clStd) ? "pH pad" : "free chlorine pad";
    if (spread === null) {
      add("blur-or-uneven-pads", "Blur or uneven pads", "not-measured",
        "Pad spread was not supplied for this input, so blur was not measured here.",
        { failure: "not-measured" },
        { icon: "focus", cause: "This input carried no pad spread data, so blur could not be checked here. It is named, not passed silently.",
          fixTitle: "What to do without this check",
          fixSteps: ["Tap a pad to focus, hold steady for two seconds, and check the pad edges look sharp before reading."],
          avoid: "Do not treat not measured as passed." });
    } else if (spread > t.padSpreadFailAbove) {
      add("blur-or-uneven-pads", "Blur or uneven pads", "fail",
        "Pad colour is very uneven (spread " + Math.round(spread) + ", worst on the " + worstPad + "), so blur, a shadow edge, or a misplaced strip is likely.",
        { padSpread: Math.round(spread * 10) / 10, pad: worstPad, failure: "blur-or-uneven" },
        { icon: "focus", cause: "The " + worstPad + " is not one steady colour. Blur, a shadow edge across the pad, water droplets, or the strip sitting outside its box all do this.",
          fixTitle: "Refocus on the " + worstPad,
          fixSteps: [
            "Wipe the camera lens, then tap the " + worstPad + " on screen to focus there and wait for the focus to settle.",
            "Check the strip sits inside its dashed boxes so the sampled area is pad, not strip edge or table.",
            "Hold the phone with both hands, elbows tucked, fill the frame without cropping the card, and hold steady for two seconds before the photo.",
            "Shake off excess water the way the strip bottle states. Droplets on a pad read as uneven colour.",
            freshStripStep
          ],
          avoid: "Do not sharpen or filter the photo in an editor and re-upload it. The pad colour itself is not steady in this photo." });
    } else if (spread > t.padSpreadWarnAbove) {
      add("blur-or-uneven-pads", "Blur or uneven pads", "warn",
        "Pad colour is uneven (spread " + Math.round(spread) + ", worst on the " + worstPad + "). Blur or shadow may be present.",
        { padSpread: Math.round(spread * 10) / 10, pad: worstPad, failure: "mild-blur" },
        { icon: "focus", cause: "The " + worstPad + " colour is somewhat uneven, so confidence is capped.",
          fixTitle: "A steadier retake would read better",
          fixSteps: [
            "Tap the " + worstPad + " to focus, hold steady for two seconds, and retake if you can.",
            "Check no shadow edge crosses the pads."
          ],
          avoid: "Do not filter the photo to smooth the pad colour." });
    } else {
      add("blur-or-uneven-pads", "Blur or uneven pads", "pass",
        "Pad colour is steady enough (spread " + Math.round(spread) + ").",
        { padSpread: Math.round(spread * 10) / 10 },
        { icon: "focus", cause: "Both pads read as steady colours.",
          fixTitle: "Keep the same focus and distance", fixSteps: ["Use the same setup for any retest."], avoid: "" });
    }

    var fails = checks.filter(function (c) { return c.status === "fail"; });
    var warns = checks.filter(function (c) { return c.status === "warn"; });
    var notMeasured = checks.filter(function (c) { return c.status === "not-measured"; })
      .map(function (c) { return c.id; });
    var status = fails.length ? "fail" : warns.length ? "warn" : "pass";
    var primary = fails[0] || warns[0] || null;
    var actionPlan = [];
    (fails.length ? fails : warns).forEach(function (check) {
      check.fixSteps.forEach(function (step) {
        if (actionPlan.indexOf(step) === -1) actionPlan.push(step);
      });
    });
    return {
      version: INPUT_QUALITY_SPEC.version,
      status: status,
      passed: status !== "fail",
      label: status === "fail" ? "Input quality gate failed. Retake needed."
        : status === "warn" ? "Input quality gate passed with caution."
        : "Input quality gate passed.",
      checks: checks,
      reasons: (fails.length ? fails : warns).map(function (c) { return c.detail; }),
      notMeasured: notMeasured,
      tiltNote: INPUT_QUALITY_SPEC.tiltNote,
      primaryFailure: primary ? {
        id: primary.id, label: primary.label, status: primary.status,
        failure: primary.metric && primary.metric.failure ? primary.metric.failure : null,
        cause: primary.cause, fixTitle: primary.fixTitle,
        fixSteps: primary.fixSteps.slice(), avoid: primary.avoid
      } : null,
      actionPlan: actionPlan,
      retake: status === "fail"
        ? "Retake needed. " + primary.fixTitle + ": " + primary.fixSteps.join(" ") +
          (fails.length > 1
            ? " Also fix: " + fails.slice(1).map(function (c) { return c.fixTitle.toLowerCase(); }).join("; ") + "."
            : "")
        : status === "warn"
          ? "No retake required, but a cleaner photo would read better. " +
            primary.fixTitle + ": " + primary.fixSteps.join(" ")
          : "No retake needed for input quality. Keep the same light and angle for any retest."
    };
  }

  /* ---------- Printed reference card quality gate ----------
     Runs before pads are trusted, on pixels sampled from the card
     boxes in the frame: is a card pattern present at all, are all
     four corner markers dark where they should be, do the white and
     grey white balance patches order and cast consistently, and does
     the five segment scale bar alternate as printed. A fail refuses
     the verdict with ordered fix steps. Proof and roadmap: this checks
     the pattern in the photo. It cannot prove the card was printed
     at true size, because a photo has no absolute scale, so the
     50 mm ruler check before first use still stands. It cannot
     certify a home printed card. Sample strips run the same checks
     on drawn pixels and are labelled as a reference card. */
  var CARD_QUALITY_SPEC = {
    version: "clearwell-card-quality/1.0",
    checks: ["card-present", "corner-markers", "white-balance-patch", "scale-bar"],
    thresholds: {
      cardContrastFailBelow: 50,
      cardWhiteMeanFailBelow: 80,
      markerDarkBelowWhiteBy: 60,
      markerMeanFailAbove: 150,
      whiteCastFailAbove: 115,
      whiteCastWarnAbove: 55,
      greyOrderingMargin: 25,
      greyCastMismatchWarnAbove: 45,
      scaleBoundaryContrastFailBelow: 40,
      scaleBoundaryContrastWarnBelow: 70
    },
    geometry: CARD_REGIONS,
    printedCard: {
      cornerMarkers: "Four solid black squares, 8 mm, one near each card corner.",
      whiteBalancePatches: "White anchor RGB 245, 245, 245 and neutral grey patch RGB 128, 128, 128, printed matte.",
      scaleBar: "Five alternating black and white segments, 10 mm each, 50 mm total. Measure with a ruler after printing at 100 percent. The photo check confirms the segment pattern and frame alignment. It cannot measure millimetres in a photo."
    },
    result: "Fail refuses the verdict before pads are trusted and gives ordered fix steps per failure. Warn caps confidence. Inputs with no card pixels supplied are named not measured, never silently passed.",
    clarity: "Pattern consistent is not certified. A home printed card is not certified, print colours vary, and the card corrects lighting only. It does not calibrate strip chemistry. Screening pH and free chlorine only, confirm important results with laboratory testing."
  };
  function cardQualitySpec() { return JSON.parse(JSON.stringify(CARD_QUALITY_SPEC)); }

  function cardRgb(value) {
    var rgb = Array.isArray(value) ? value : value && value.rgb;
    if (!Array.isArray(rgb) || rgb.length < 3) return null;
    var out = [Number(rgb[0]), Number(rgb[1]), Number(rgb[2])];
    return out.some(function (v) { return !isFinite(v); }) ? null : out;
  }
  function rgbMean(rgb) { return rgb ? (rgb[0] + rgb[1] + rgb[2]) / 3 : null; }
  function rgbCast(rgb) {
    return rgb ? Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]) : null;
  }

  function cardQualityGate(input) {
    var data = input || {};
    var sourceKind = ["uploaded-photo", "reference-sample", "simulated"].indexOf(data.sourceKind) !== -1
      ? data.sourceKind : "not-recorded";
    var simulated = sourceKind === "reference-sample" || sourceKind === "simulated";
    var sourceLabel = simulated
      ? "Example sample card. These checks ran on drawn example pixels. Roadmap: printed card and photo validation."
      : sourceKind === "uploaded-photo"
        ? "Uploaded photo card check. The pattern in the photo is checked on this device. The photo is not uploaded."
        : "Card source was not recorded for this input.";
    var white = cardRgb(data.white), black = cardRgb(data.black), grey = cardRgb(data.grey);
    var markers = Array.isArray(data.markers) ? data.markers.map(cardRgb) : [];
    var segments = Array.isArray(data.scaleSegments) ? data.scaleSegments.map(cardRgb) : [];
    var measured = !!(white && black && grey && markers.length === 4 &&
      markers.every(Boolean) && segments.length === 5 && segments.every(Boolean));
    var t = CARD_QUALITY_SPEC.thresholds;
    var checks = [];
    function add(id, label, status, detail, metric, guidance) {
      var g = guidance || {};
      checks.push({
        id: id, label: label, status: status, detail: detail, metric: metric || null,
        icon: g.icon || "scan", cause: g.cause || "", fixTitle: g.fixTitle || "",
        fixSteps: Array.isArray(g.fixSteps) ? g.fixSteps.slice() : [], avoid: g.avoid || ""
      });
    }
    if (!measured) {
      ["card-present", "corner-markers", "white-balance-patch", "scale-bar"].forEach(function (id) {
        var labels = { "card-present": "Card present", "corner-markers": "Corner markers",
          "white-balance-patch": "White balance patches", "scale-bar": "Scale bar" };
        add(id, labels[id], "not-measured",
          "Not measured for this input. No card pixels were supplied, so this check is named, not passed silently.",
          { failure: "not-measured" },
          { cause: "This input carried no printed card pixel data.",
            fixTitle: "Use the scan frame",
            fixSteps: ["Photograph the strip and printed card inside the frame boxes so the card checks can run before reading."],
            avoid: "Do not treat not measured as passed." });
      });
    } else {
      var whiteMean = rgbMean(white), blackMean = rgbMean(black), greyMean = rgbMean(grey);
      var contrast = whiteMean - blackMean;
      var freshStep = "If the strip has dried past the read window on its bottle, use a fresh strip and restart the wait timer instead of rephotographing the old one.";

      if (contrast < t.cardContrastFailBelow || whiteMean < t.cardWhiteMeanFailBelow) {
        add("card-present", "Card present", "fail",
          "No readable reference card pattern. White box mean " + Math.round(whiteMean) +
            " and black box mean " + Math.round(blackMean) + " give contrast " + Math.round(contrast) +
            ". The card may be missing, outside its boxes, shadowed, or the light is too dim.",
          { whiteMean: Math.round(whiteMean), blackMean: Math.round(blackMean),
            contrast: Math.round(contrast), failure: "card-not-found" },
          { icon: "scan", cause: "The white and black boxes do not show the strong light and dark pattern a reference card makes, so there is nothing trustworthy to correct lighting from.",
            fixTitle: "Put the printed card in the frame",
            fixSteps: [
              "Place the printed card flat on the right of the strip, white square above black square, each inside its dashed box.",
              "Move into bright, even shade and clear any shadow off the card.",
              "If you have no card, print the calibration card below at 100 percent, measure the 50 mm scale bar with a ruler, then retake.",
              freshStep],
            avoid: "Do not read pads without a card and guess the lighting correction. A refused verdict is safer than an invented one." });
      } else {
        add("card-present", "Card present", "pass",
          "Reference card pattern found. White box mean " + Math.round(whiteMean) +
            ", black box mean " + Math.round(blackMean) + ", contrast " + Math.round(contrast) + ".",
          { whiteMean: Math.round(whiteMean), blackMean: Math.round(blackMean), contrast: Math.round(contrast) },
          { icon: "scan", cause: "The light and dark card pattern is where the frame expects it.",
            fixTitle: "Keep the card there", fixSteps: ["Keep the same card position for any retest."], avoid: "" });
      }

      var markerMeans = markers.map(rgbMean);
      var missing = [];
      markerMeans.forEach(function (mean, i) {
        if (mean > t.markerMeanFailAbove || mean > whiteMean - t.markerDarkBelowWhiteBy) {
          missing.push(CARD_REGIONS.markers[i].label);
        }
      });
      if (missing.length) {
        add("corner-markers", "Corner markers", "fail",
          "Corner marker not dark where expected: " + missing.join(", ") +
            ". Marker means " + markerMeans.map(function (m) { return Math.round(m); }).join(", ") +
            " against white mean " + Math.round(whiteMean) +
            ". The card may be cropped, rotated, too far away, covered, or an old card without markers.",
          { markerMeans: markerMeans.map(function (m) { return Math.round(m); }),
            missing: missing, failure: "markers-missing" },
          { icon: "scan", cause: "All four black corner markers must sit inside their small corner boxes. A missing marker means the card geometry in the photo cannot be trusted, so patch positions may be shifted too.",
            fixTitle: "Fit all four corner markers in their boxes",
            fixSteps: [
              "Move the phone closer or further until the whole card fills the right side of the frame and each black corner square sits in its small box. Start with the " + missing[0] + " marker.",
              "Straighten the card so it is not rotated, flatten any curl, and move fingers or shadow off the corners.",
              "If your printed card has no corner markers, reprint the current card below at 100 percent and measure the scale bar before use.",
              freshStep],
            avoid: "Do not crop or rotate the photo in an editor to force markers into place. Retake it in the frame." });
      } else {
        add("corner-markers", "Corner markers", "pass",
          "All four corner markers are dark in their boxes. Marker means " +
            markerMeans.map(function (m) { return Math.round(m); }).join(", ") + ".",
          { markerMeans: markerMeans.map(function (m) { return Math.round(m); }), missing: [] },
          { icon: "scan", cause: "Card corners are aligned with the frame, so patch sampling positions are consistent.",
            fixTitle: "Keep the phone parallel", fixSteps: ["Keep all four markers in their boxes for any retest."], avoid: "" });
      }

      var whiteCast = rgbCast(white), greyCast = rgbCast(grey);
      var orderingOk = greyMean > blackMean + t.greyOrderingMargin &&
        greyMean < whiteMean - t.greyOrderingMargin;
      if (!orderingOk || whiteCast > t.whiteCastFailAbove) {
        add("white-balance-patch", "White balance patches", "fail",
          !orderingOk
            ? "Grey white balance patch does not sit between black and white. Black mean " +
              Math.round(blackMean) + ", grey mean " + Math.round(greyMean) + ", white mean " +
              Math.round(whiteMean) + ". The grey patch may be covered, faded, glossy, or outside its box."
            : "Colour cast on the white patch is " + Math.round(whiteCast) +
              ", too strong to correct honestly from this card.",
          { whiteMean: Math.round(whiteMean), greyMean: Math.round(greyMean),
            blackMean: Math.round(blackMean), whiteCast: Math.round(whiteCast),
            greyCast: Math.round(greyCast), failure: orderingOk ? "cast-too-strong" : "grey-ordering" },
          { icon: "sun", cause: "White and grey patches are the neutral references for lighting correction. If grey does not read between black and white, or the cast is extreme, the correction would invent pad colours.",
            fixTitle: "Fix the neutral patches and the light",
            fixSteps: [
              "Check the grey patch box sits fully on the grey square, with nothing covering it, and the white square is clean and matte.",
              "Move to bright, even, neutral shade. Avoid strongly coloured walls, direct sun and flash.",
              "Replace a faded, stained, wet or glossy card with a fresh matte print at 100 percent.",
              freshStep],
            avoid: "Do not white balance the photo in an editor and re-upload it. The patches must be neutral in the original photo." });
      } else if (whiteCast > t.whiteCastWarnAbove ||
          Math.abs(greyCast - whiteCast) > t.greyCastMismatchWarnAbove) {
        add("white-balance-patch", "White balance patches", "warn",
          "White and grey patches order correctly, but the light cast is noticeable. White cast " +
            Math.round(whiteCast) + ", grey cast " + Math.round(greyCast) +
            ". Correction is applied and confidence is capped.",
          { whiteMean: Math.round(whiteMean), greyMean: Math.round(greyMean),
            whiteCast: Math.round(whiteCast), greyCast: Math.round(greyCast), failure: "cast-noticeable" },
          { icon: "sun", cause: "Warm or cool light is shifting neutral patches. The white patch correction handles some of it, not all.",
            fixTitle: "Neutral shade would read cleaner",
            fixSteps: ["If you can, retake in bright neutral shade with the same card position.",
              "Keep the same light for any retest so checks stay comparable."],
            avoid: "Do not use direct flash to overpower the cast. That trades cast for glare." });
      } else {
        add("white-balance-patch", "White balance patches", "pass",
          "White and grey patches are neutral enough and order correctly. Black " +
            Math.round(blackMean) + ", grey " + Math.round(greyMean) + ", white " +
            Math.round(whiteMean) + ". White cast " + Math.round(whiteCast) + ".",
          { whiteMean: Math.round(whiteMean), greyMean: Math.round(greyMean),
            whiteCast: Math.round(whiteCast), greyCast: Math.round(greyCast) },
          { icon: "sun", cause: "Neutral references agree, so lighting correction starts from a sound base.",
            fixTitle: "Keep this light", fixSteps: ["Use the same light and card for any retest."], avoid: "" });
      }

      var segMeans = segments.map(rgbMean);
      var boundaries = [];
      for (var bi = 0; bi < segMeans.length - 1; bi++) {
        boundaries.push(Math.abs(segMeans[bi + 1] - segMeans[bi]));
      }
      var minBoundary = Math.min.apply(null, boundaries);
      var alternates = segMeans.every(function (mean, i) {
        return i % 2 === 0 ? mean < greyMean : mean > greyMean;
      });
      if (!alternates || minBoundary < t.scaleBoundaryContrastFailBelow) {
        add("scale-bar", "Scale bar", "fail",
          "Scale bar segment pattern not readable. Segment means " +
            segMeans.map(function (m) { return Math.round(m); }).join(", ") +
            ". Five alternating black and white segments should sit in the scale box. The bar may be cropped, blurred, covered, or from an old card print.",
          { segmentMeans: segMeans.map(function (m) { return Math.round(m); }),
            minBoundaryContrast: Math.round(minBoundary), failure: "scale-pattern" },
          { icon: "ruler", cause: "The segmented scale bar confirms the current card print and that the card fills the frame at the expected size. A flat or shifted bar means card scale in the frame is unproven.",
            fixTitle: "Line up the segmented scale bar",
            fixSteps: [
              "Move the phone until the five black and white segments sit inside the scale box beside the grey patch, sharp and uncovered.",
              "Before first use, measure the printed bar with a ruler. It must measure 50 mm. If it does not, reprint at 100 percent actual size, not fit to page.",
              "Replace a faded or blurred print. Use matte paper so segments stay crisp.",
              freshStep],
            avoid: "Do not stretch the photo to make the bar fit. The ruler check on paper and a fresh retake are the fix." });
      } else if (minBoundary < t.scaleBoundaryContrastWarnBelow) {
        add("scale-bar", "Scale bar", "warn",
          "Scale segments alternate, but boundary contrast is soft at " + Math.round(minBoundary) +
            ". Focus, print quality or light may be limiting the card check. Confidence is capped.",
          { segmentMeans: segMeans.map(function (m) { return Math.round(m); }),
            minBoundaryContrast: Math.round(minBoundary), failure: "scale-soft" },
          { icon: "ruler", cause: "Soft segment edges suggest slight blur, a light print, or glare over the bar.",
            fixTitle: "Sharpen the scale bar",
            fixSteps: ["Tap the card to focus, hold steady, and retake if you can.",
              "Check the printed bar measures 50 mm with a ruler and reprint if segments look pale."],
            avoid: "Do not sharpen the photo in an editor and re-upload it." });
      } else {
        add("scale-bar", "Scale bar", "pass",
          "Five scale segments alternate clearly. Segment means " +
            segMeans.map(function (m) { return Math.round(m); }).join(", ") +
            ". This confirms the pattern and frame alignment. Millimetres are confirmed by your ruler on paper, not by the photo.",
          { segmentMeans: segMeans.map(function (m) { return Math.round(m); }),
            minBoundaryContrast: Math.round(minBoundary) },
          { icon: "ruler", cause: "The current card print is in frame at the expected scale.",
            fixTitle: "Keep the ruler check", fixSteps: ["Re-measure the bar if you reprint the card. It must measure 50 mm."], avoid: "" });
      }
    }

    var fails = checks.filter(function (c) { return c.status === "fail"; });
    var warns = checks.filter(function (c) { return c.status === "warn"; });
    var notMeasured = checks.filter(function (c) { return c.status === "not-measured"; })
      .map(function (c) { return c.id; });
    var status = !measured ? "not-measured" : fails.length ? "fail" : warns.length ? "warn" : "pass";
    var primary = fails[0] || warns[0] || null;
    var actionPlan = [];
    (fails.length ? fails : warns).forEach(function (check) {
      check.fixSteps.forEach(function (step) {
        if (actionPlan.indexOf(step) === -1) actionPlan.push(step);
      });
    });
    return {
      version: CARD_QUALITY_SPEC.version,
      status: status,
      passed: status === "pass" || status === "warn",
      measured: measured,
      sourceKind: sourceKind,
      simulated: simulated,
      sourceLabel: sourceLabel,
      label: status === "fail" ? "Printed card gate failed. No verdict. Retake needed."
        : status === "warn" ? "Printed card gate passed with caution."
        : status === "pass" ? "Printed card gate passed."
        : "Printed card gate not measured for this input.",
      checks: checks,
      reasons: (fails.length ? fails : warns).map(function (c) { return c.detail; }),
      notMeasured: notMeasured,
      primaryFailure: primary ? {
        id: primary.id, label: primary.label, status: primary.status,
        failure: primary.metric && primary.metric.failure ? primary.metric.failure : null,
        cause: primary.cause, fixTitle: primary.fixTitle,
        fixSteps: primary.fixSteps.slice(), avoid: primary.avoid
      } : null,
      actionPlan: actionPlan,
      retake: status === "fail"
        ? "Retake needed before any reading. " + primary.fixTitle + ": " + primary.fixSteps.join(" ") +
          (fails.length > 1
            ? " Also fix: " + fails.slice(1).map(function (c) { return c.fixTitle.toLowerCase(); }).join("; ") + "."
            : "")
        : status === "warn"
          ? "No retake required, but a cleaner card photo would read better. " +
            primary.fixTitle + ": " + primary.fixSteps.join(" ")
          : status === "pass"
            ? "No retake needed for the printed card. Keep the same card, light and angle for any retest."
            : "Card checks were not measured for this input. Photograph the strip and printed card inside the frame boxes so the gate can run.",
      clarity: CARD_QUALITY_SPEC.clarity
    };
  }

  /* ---------- SHA-256 image custody ----------
     Pure JavaScript SHA-256 so the same code hashes on the phone and
     in Node tests. The hash identifies the exact bytes hashed. It
     does not prove when or where a photo was taken, that the strip
     was real, or that water is safe. The image itself stays on the
     device. Only the hash travels in the lab handoff. */
  var SHA256_K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  function sha256Bytes(input) {
    if (typeof input === "string") {
      var encoded = unescape(encodeURIComponent(input));
      var out = new Uint8Array(encoded.length);
      for (var i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i) & 0xff;
      return out;
    }
    if (typeof ArrayBuffer !== "undefined" && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof Uint8Array !== "undefined" && input instanceof Uint8Array) return input;
    if (Array.isArray(input)) return Uint8Array.from(input);
    if (input && typeof input.length === "number") return Uint8Array.from(input);
    return new Uint8Array(0);
  }
  function sha256Hex(input) {
    var bytes = sha256Bytes(input);
    var bitLength = bytes.length * 8;
    var paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
    var msg = new Uint8Array(paddedLength);
    msg.set(bytes);
    msg[bytes.length] = 0x80;
    var view = new DataView(msg.buffer);
    view.setUint32(paddedLength - 4, bitLength >>> 0);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 4294967296));
    var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var w = new Uint32Array(64);
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var block = 0; block < paddedLength; block += 64) {
      for (var t = 0; t < 16; t++) w[t] = view.getUint32(block + t * 4);
      for (var t2 = 16; t2 < 64; t2++) {
        var s0 = rotr(w[t2 - 15], 7) ^ rotr(w[t2 - 15], 18) ^ (w[t2 - 15] >>> 3);
        var s1 = rotr(w[t2 - 2], 17) ^ rotr(w[t2 - 2], 19) ^ (w[t2 - 2] >>> 10);
        w[t2] = (w[t2 - 16] + s0 + w[t2 - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (var t3 = 0; t3 < 64; t3++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (hh + S1 + ch + SHA256_K[t3] + w[t3]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        hh = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(function (value) {
      return ("00000000" + (value >>> 0).toString(16)).slice(-8);
    }).join("");
  }
  var IMAGE_CUSTODY_SOURCES = ["uploaded-photo", "reference-sample", "not-recorded"];
  function imageCustodyRecord(input) {
    var data = input || {};
    var sha = typeof data.sha256 === "string" ? data.sha256.trim().toLowerCase() : "";
    var valid = /^[0-9a-f]{64}$/.test(sha);
    var sourceKind = IMAGE_CUSTODY_SOURCES.indexOf(data.sourceKind) !== -1
      ? data.sourceKind : "not-recorded";
    if (!valid) {
      return {
        version: "clearwell-image-custody/1.0",
        status: "not-recorded",
        algorithm: "SHA-256",
        sha256: null,
        byteLength: null,
        sourceKind: "not-recorded",
        hashedRepresentation: null,
        pipelineVersion: PIPELINE_SPEC.version,
        hashedOnDevice: true,
        imageUploaded: false,
        note: "No image hash was recorded for this check, so none is invented here. A hash would identify the exact bytes hashed only. It would not prove time, place, strip authenticity, or that water is safe."
      };
    }
    return {
      version: "clearwell-image-custody/1.0",
      status: "recorded",
      algorithm: "SHA-256",
      sha256: sha,
      byteLength: typeof data.byteLength === "number" && data.byteLength >= 0
        ? Math.round(data.byteLength) : null,
      sourceKind: sourceKind,
      hashedRepresentation: String(data.hashedRepresentation ||
        (sourceKind === "uploaded-photo" ? "original uploaded file bytes"
          : sourceKind === "reference-sample" ? "reference sample canvas RGBA pixels"
          : "bytes supplied by the caller")).slice(0, 80),
      pipelineVersion: PIPELINE_SPEC.version,
      hashedOnDevice: true,
      imageUploaded: false,
      note: "SHA-256 of the exact bytes named in hashedRepresentation, computed on this device. The image was not uploaded. The hash spots a changed image file. It does not prove when or where the photo was taken, that the strip was real, or that water is safe."
    };
  }
  function verifyImageCustody(bytes, recordOrHash) {
    var expected = typeof recordOrHash === "string" ? recordOrHash
      : recordOrHash && recordOrHash.sha256;
    if (!/^[0-9a-f]{64}$/.test(String(expected || "").toLowerCase())) return false;
    return sha256Hex(bytes) === String(expected).toLowerCase();
  }

  /* ---------- Calibration anchor check ----------
     The white and black squares are reference anchors with known
     target colours. Before any pad is trusted, the anchors must
     prove the light is readable: white bright enough, black dark
     enough, strong contrast between them, and no extreme colour
     cast or glare. A failed anchor refuses the verdict. A weak
     anchor widens the stated uncertainty instead of hiding it. */
  var ANCHOR_TARGETS = { white: [245, 245, 245], black: [35, 35, 35] };

  function anchorCheck(observedWhite, observedBlack, variance) {
    var cal = calibrate(observedWhite, observedBlack);
    var white = Array.isArray(observedWhite) ? observedWhite : [0, 0, 0];
    var black = Array.isArray(observedBlack) ? observedBlack : [255, 255, 255];
    var whiteMean = cal.whiteMean, blackMean = cal.blackMean;
    var contrast = whiteMean - blackMean;
    var cast = Math.max(white[0], white[1], white[2]) -
      Math.min(white[0], white[1], white[2]);
    var spread = typeof variance === "number" ? variance : 8;
    var fails = [], warns = [];
    if (whiteMean < 80) fails.push("white anchor is too dark, so the light is too dim to read pads");
    if (contrast < 50) fails.push("white and black anchors are too close, so the card may be missing, shadowed or washed out");
    if (blackMean > 120) fails.push("black anchor reads grey, so glare or the wrong square is in the frame");
    if (cast > 115) fails.push("colour cast on the white anchor is too strong to correct honestly");
    if (!fails.length) {
      if (whiteMean < 130) warns.push("light is dim, so readings carry wider uncertainty");
      if (contrast < 110) warns.push("anchor contrast is weak, so check for shadow across the card");
      if (blackMean > 80) warns.push("black anchor is lifted, so glare may be flattening colours");
      if (cast > 55) warns.push("warm or cool light cast was corrected from the white anchor");
      if (spread > 22) warns.push("pad colour is uneven, so blur or shadow may be present");
    }
    var status = fails.length ? "fail" : warns.length ? "warn" : "pass";
    var lighting = whiteMean < 80 ? "Too dark" :
      blackMean > 120 ? "Glare or card misplaced" :
      cast > 55 ? "Strong colour cast, corrected" :
      whiteMean < 130 ? "Dim, usable with care" : "Bright and even enough";
    var uncertainty = status === "fail"
      ? { ph: null, chlorine: null, label: "Not read. Anchor failed, so no number is offered." }
      : status === "warn"
        ? { ph: 0.4, chlorine: 0.4, label: "About plus or minus 0.4 pH and 0.4 mg/L free chlorine. Treat borderline values as unconfirmed." }
        : { ph: 0.2, chlorine: 0.2, label: "About plus or minus 0.2 pH and 0.2 mg/L free chlorine. Strip brand, wait time and photo still add error." };
    return {
      status: status,
      passed: status !== "fail",
      label: status === "fail" ? "Anchor failed. Retake needed." :
        status === "warn" ? "Anchor passed with caution." : "Anchor passed.",
      lighting: lighting,
      targets: ANCHOR_TARGETS,
      observed: { white: white.slice(0, 3), black: black.slice(0, 3) },
      whiteMean: whiteMean, blackMean: blackMean, contrast: contrast,
      colourCast: cast, quality: cal.quality,
      reasons: fails.length ? fails : warns,
      retake: status === "fail"
        ? "Retake in bright, even light. Keep the strip and card flat, fill the frame, and keep shadow and glare off the white and black anchors."
        : "No retake needed for the anchors. Keep the same light for any retest.",
      uncertainty: uncertainty
    };
  }


  /* ---------- Calibration specification ----------
     One published spec for the card, the capture geometry and the
     acceptance gate. The scan screen, the printable card, the lab
     JSON and the README all read from these same numbers, so the
     printed card and the code cannot quietly drift apart. */
  var CALIBRATION_SPEC = {
    version: "clearwell-calibration/1.1",
    purpose: "Reference anchors for lighting correction before pH and free chlorine pads are screened. Screening guidance, confirm important results with laboratory testing.",
    anchors: {
      white: { rgb: [245, 245, 245], hex: "#F5F5F5", patchMm: 24 },
      black: { rgb: [35, 35, 35], hex: "#232323", patchMm: 24 },
      greyWhiteBalance: { rgb: [128, 128, 128], hex: "#808080", patchMm: [24, 12] }
    },
    cardQualityGate: {
      version: "clearwell-card-quality/1.0",
      checks: ["card-present", "corner-markers", "white-balance-patch", "scale-bar"],
      cornerMarkersMm: 8,
      scaleSegments: "Five alternating black and white segments, 10 mm each, 50 mm total.",
      rule: "The printed card gate runs on sampled card pixels before pads are trusted. Fail refuses the verdict with ordered fix steps. Example strips run the same gates.",
      limit: "The photo check confirms pattern and frame alignment. It cannot measure millimetres in a photo or certify a home printed card. Measure the 50 mm bar with a ruler after printing."
    },
    geometry: {
      frameRegions: REGIONS,
      cardRegions: CARD_REGIONS,
      patchMm: 24,
      patchGapMm: 8,
      scaleCheckMm: 50,
      alignment: "Strip on the left, card on the right. White anchor above black anchor, each inside its dashed frame box, card flat in the same plane as the strip."
    },
    print: {
      paper: "Matte white paper or card. No gloss, no lamination, no textured stock.",
      scale: "Print at 100 percent actual size. Do not use fit to page or shrink to fit.",
      scaleCheck: "Measure the printed scale bar with a ruler. It must measure 50 mm. If it does not, reprint at 100 percent before using the card.",
      colour: "sRGB file colours. Turn off printer colour enhancement where the printer allows it. Home and shop printers vary, so a printed card is not certified.",
      replace: "Replace the card if it fades, gets wet, creases, stains, or the anchor check starts failing in good light.",
      gate: "The anchor check is the gate. A card that fails in bright, even light must not be used to force a reading."
    },
    capture: {
      light: "Bright, even, diffuse light. No direct sun spot, shadow edge or glare across the strip or card.",
      angle: "Phone parallel to the strip and card, filling the frame, with both anchors and both pads inside their boxes.",
      timing: "Wait the time the strip maker states, then photograph promptly. Do not read a strip that has dried past its read window.",
      distance: "Close enough that each anchor patch fills its box without the phone shadow falling on the card."
    },
    acceptance: {
      fail: {
        whiteMeanBelow: 80,
        contrastBelow: 50,
        blackMeanAbove: 120,
        colourCastAbove: 115,
        result: "No verdict. Retake in bright, even light."
      },
      warn: {
        whiteMeanBelow: 130,
        contrastBelow: 110,
        blackMeanAbove: 80,
        colourCastAbove: 55,
        padVarianceAbove: 22,
        result: "Verdict allowed with wider stated uncertainty."
      },
      gainClamp: [0.62, 1.7],
      confidenceFloor: 0.55,
      uncertainty: {
        pass: { ph: 0.2, chlorineMgL: 0.2 },
        warn: { ph: 0.4, chlorineMgL: 0.4 },
        fail: null
      }
    },
    limits: [
      "The card corrects lighting. It does not calibrate the strip chemistry.",
      "Strip brand, wait time, water temperature and camera processing still add error.",
      "Field calibration against the exact local strip brand and certified lab results is still required before any accuracy claim."
    ]
  };

  function calibrationSpec() {
    return JSON.parse(JSON.stringify(CALIBRATION_SPEC));
  }

  var PRINT_SPEC = {
    version: "clearwell-print/1.0",
    page: "A4",
    marginMm: 14,
    scalePercent: 100,
    scaleCheckMm: 50,
    colourAdjust: "exact",
    checks: [
      "Print at 100 percent actual size. Do not use fit to page.",
      "For the calibration card, measure the scale bar. It must measure 50 mm.",
      "For the lab sheet, the receipt code and integrity checksum on paper must match the structured JSON. If either is missing or different, treat the copy as altered and reprint it.",
      "Keep the screening limit on the printed sheet. A printed sheet without the limit is incomplete.",
      "Use matte paper for the calibration card. Gloss and lamination create glare that can fail the anchor check."
    ]
  };

  function printSpec() {
    return JSON.parse(JSON.stringify(PRINT_SPEC));
  }

  /* ---------- Colour difference: CIEDE2000 deltaE ----------
     Used by the reference benchmark to report how far pad colours
     move under each generated illuminant, before and after anchor
     correction. DeltaE here compares generated colours only. */
  function srgbToLab(rgb) {
    var lin = [0, 1, 2].map(function (c) {
      var v = clamp(Number(rgb[c]) || 0, 0, 255) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    var x = (lin[0] * 0.4124 + lin[1] * 0.3576 + lin[2] * 0.1805) / 0.95047;
    var y = (lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722) / 1.0;
    var z = (lin[0] * 0.0193 + lin[1] * 0.1192 + lin[2] * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function deltaE2000Lab(lab1, lab2) {
    var rad = Math.PI / 180;
    var L1 = lab1[0], a1 = lab1[1], b1 = lab1[2];
    var L2 = lab2[0], a2 = lab2[1], b2 = lab2[2];
    var C1 = Math.sqrt(a1 * a1 + b1 * b1);
    var C2 = Math.sqrt(a2 * a2 + b2 * b2);
    var Cbar = (C1 + C2) / 2;
    var Cbar7 = Math.pow(Cbar, 7);
    var G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));
    var a1p = a1 * (1 + G), a2p = a2 * (1 + G);
    var C1p = Math.sqrt(a1p * a1p + b1 * b1);
    var C2p = Math.sqrt(a2p * a2p + b2 * b2);
    function hue(ap, b) {
      if (ap === 0 && b === 0) return 0;
      var h = Math.atan2(b, ap) / rad;
      return h < 0 ? h + 360 : h;
    }
    var h1p = hue(a1p, b1), h2p = hue(a2p, b2);
    var dLp = L2 - L1;
    var dCp = C2p - C1p;
    var dhp = 0;
    if (C1p * C2p !== 0) {
      dhp = h2p - h1p;
      if (dhp > 180) dhp -= 360;
      else if (dhp < -180) dhp += 360;
    }
    var dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * rad / 2);
    var Lbar = (L1 + L2) / 2;
    var CbarP = (C1p + C2p) / 2;
    var hbar;
    if (C1p * C2p === 0) hbar = h1p + h2p;
    else if (Math.abs(h1p - h2p) <= 180) hbar = (h1p + h2p) / 2;
    else hbar = (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2;
    var T = 1 - 0.17 * Math.cos((hbar - 30) * rad) +
      0.24 * Math.cos(2 * hbar * rad) +
      0.32 * Math.cos((3 * hbar + 6) * rad) -
      0.20 * Math.cos((4 * hbar - 63) * rad);
    var dTheta = 30 * Math.exp(-Math.pow((hbar - 275) / 25, 2));
    var CbarP7 = Math.pow(CbarP, 7);
    var Rc = 2 * Math.sqrt(CbarP7 / (CbarP7 + Math.pow(25, 7)));
    var Sl = 1 + (0.015 * Math.pow(Lbar - 50, 2)) / Math.sqrt(20 + Math.pow(Lbar - 50, 2));
    var Sc = 1 + 0.045 * CbarP;
    var Sh = 1 + 0.015 * CbarP * T;
    var Rt = -Math.sin(2 * dTheta * rad) * Rc;
    var termL = dLp / Sl, termC = dCp / Sc, termH = dHp / Sh;
    return Math.sqrt(termL * termL + termC * termC + termH * termH +
      Rt * termC * termH);
  }

  function deltaE(rgbA, rgbB) {
    return Math.round(deltaE2000Lab(srgbToLab(rgbA), srgbToLab(rgbB)) * 1000) / 1000;
  }

  /* ---------- Reference illuminant benchmark ----------
     Generated pad colours under generated lighting tints, read back
     through the same readStrip pipeline as a photo. This checks the
     software under controlled colour shifts. It is not field
     accuracy: reference benchmark, roadmap physical strip, water, phone and lab validation,
     and it must never be quoted as proof that water is safe. */
  var BENCHMARK_ILLUMINANTS = [
    { id: "neutral-daylight", label: "Neutral daylight", tint: [1, 1, 1] },
    { id: "bright-overcast", label: "Bright overcast", tint: [0.96, 0.98, 1] },
    { id: "warm-tungsten", label: "Warm tungsten bulb", tint: [1, 0.82, 0.58] },
    { id: "cool-shade", label: "Cool shade", tint: [0.82, 0.9, 1] },
    { id: "fluorescent", label: "Fluorescent green cast", tint: [0.88, 1, 0.82] },
    { id: "dim-warm", label: "Dim warm room", tint: [0.72, 0.58, 0.42] },
    { id: "very-dim", label: "Very dim, should refuse", tint: [0.3, 0.29, 0.28] }
  ];
  var BENCHMARK_GRID = {
    ph: [5.2, 5.8, 6.2, 6.8, 7.2, 7.8, 8.2, 8.8],
    chlorineMgL: [0, 0.1, 0.4, 1.0, 1.8, 3.0]
  };
  var BENCHMARK_LABEL =
    "Illuminant benchmark. Generated pad colours under generated lighting. Roadmap: field accuracy and lab validation. Confirm important results with laboratory testing.";

  function benchmarkNoise(seed, amplitude) {
    var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return Math.round(((x - Math.floor(x)) * 2 - 1) * amplitude);
  }

  function benchmarkObserved(rgb, tint, seed, amplitude) {
    /* Mild channel cross talk plus deterministic sensor noise, so the
       white anchor gain cannot simply invert the tint perfectly. */
    var mixed = [
      rgb[0] * 0.97 + rgb[1] * 0.02 + rgb[2] * 0.01,
      rgb[0] * 0.015 + rgb[1] * 0.97 + rgb[2] * 0.015,
      rgb[0] * 0.01 + rgb[1] * 0.02 + rgb[2] * 0.97
    ];
    return mixed.map(function (v, c) {
      return clamp(Math.round(v * tint[c]) + benchmarkNoise(seed + c * 17, amplitude), 0, 255);
    });
  }

  function roundTo(n, places) {
    if (n === null || !isFinite(n)) return null;
    var f = Math.pow(10, places);
    return Math.round(n * f) / f;
  }

  function summariseValues(values) {
    if (!values.length) return { mean: null, median: null, p95: null, max: null };
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mean = sorted.reduce(function (a, b) { return a + b; }, 0) / sorted.length;
    function pct(q) {
      return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    }
    return {
      mean: roundTo(mean, 2),
      median: roundTo(pct(0.5), 2),
      p95: roundTo(pct(0.95), 2),
      max: roundTo(sorted[sorted.length - 1], 2)
    };
  }

  function summariseBenchmarkCases(cases) {
    var accepted = cases.filter(function (c) { return !c.refused; });
    var confusion = { tp: 0, fp: 0, tn: 0, fn: 0 };
    accepted.forEach(function (c) {
      if (c.truthWarning && c.predictedWarning) confusion.tp++;
      else if (!c.truthWarning && c.predictedWarning) confusion.fp++;
      else if (!c.truthWarning && !c.predictedWarning) confusion.tn++;
      else confusion.fn++;
    });
    function ratio(num, den) { return den ? roundTo(num / den, 3) : null; }
    return {
      cases: cases.length,
      accepted: accepted.length,
      refused: cases.length - accepted.length,
      refusalRate: ratio(cases.length - accepted.length, cases.length),
      deltaEBefore: summariseValues(accepted.reduce(function (a, c) { return a.concat(c.deltaEBefore); }, [])),
      deltaEAfter: summariseValues(accepted.reduce(function (a, c) { return a.concat(c.deltaEAfter); }, [])),
      phMae: accepted.length ? roundTo(
        accepted.reduce(function (a, c) { return a + Math.abs(c.phError); }, 0) / accepted.length, 3) : null,
      chlorineMaeMgL: accepted.length ? roundTo(
        accepted.reduce(function (a, c) { return a + Math.abs(c.chlorineError); }, 0) / accepted.length, 3) : null,
      confusion: confusion,
      precision: ratio(confusion.tp, confusion.tp + confusion.fp),
      recall: ratio(confusion.tp, confusion.tp + confusion.fn),
      specificity: ratio(confusion.tn, confusion.tn + confusion.fp),
      falsePositiveRate: ratio(confusion.fp, confusion.fp + confusion.tn)
    };
  }

  function referenceBenchmark() {
    var all = [];
    var byIlluminant = BENCHMARK_ILLUMINANTS.map(function (illuminant, ii) {
      var cases = [];
      BENCHMARK_GRID.ph.forEach(function (ph, pi) {
        BENCHMARK_GRID.chlorineMgL.forEach(function (chlorine, ci) {
          var seed = 1000 + ii * 10000 + pi * 100 + ci * 7;
          var phRef = colourForValue(PH_SCALE, ph);
          var clRef = colourForValue(CHLORINE_SCALE, chlorine);
          var observed = {
            white: benchmarkObserved(ANCHOR_TARGETS.white, illuminant.tint, seed + 1, 3),
            black: benchmarkObserved(ANCHOR_TARGETS.black, illuminant.tint, seed + 2, 3),
            ph: benchmarkObserved(phRef, illuminant.tint, seed + 3, 5),
            chlorine: benchmarkObserved(clRef, illuminant.tint, seed + 4, 5)
          };
          var reading = readStrip({
            white: observed.white, black: observed.black,
            ph: observed.ph, chlorine: observed.chlorine,
            variance: 8 + Math.abs(benchmarkNoise(seed + 5, 5))
          });
          var truth = evaluate({ ph: ph, chlorine: chlorine, confidence: 1 });
          var refused = reading.verdict.severity === "unclear";
          var item = {
            illuminant: illuminant.id,
            truth: { ph: ph, chlorineMgL: chlorine, severity: truth.severity },
            predicted: {
              ph: refused ? null : reading.ph,
              chlorineMgL: refused ? null : reading.chlorine,
              severity: reading.verdict.severity,
              confidence: reading.confidence,
              anchorStatus: reading.anchor.status
            },
            refused: refused,
            truthWarning: truth.severity === "caution" || truth.severity === "poor",
            predictedWarning: reading.verdict.severity === "caution" ||
              reading.verdict.severity === "poor",
            phError: reading.ph - ph,
            chlorineError: reading.chlorine - chlorine,
            deltaEBefore: [deltaE(observed.ph, phRef), deltaE(observed.chlorine, clRef)],
            deltaEAfter: [deltaE(reading.padColours.ph, phRef),
              deltaE(reading.padColours.chlorine, clRef)]
          };
          cases.push(item);
          all.push(item);
        });
      });
      var summary = summariseBenchmarkCases(cases);
      summary.id = illuminant.id;
      summary.label = illuminant.label;
      summary.tint = illuminant.tint.slice();
      return summary;
    });
    return {
      name: "Reference illuminant benchmark",
      reference: true,
      fieldAccuracy: false,
      label: BENCHMARK_LABEL,
      method: "Generated pH and free chlorine pad colours from the reference scales, shifted by seven generated illuminant tints with mild channel cross talk and deterministic noise, then read through the same anchor check, calibration and scoring pipeline as a photo. DeltaE is CIEDE2000 against the generated reference pad colour, before and after anchor correction, across accepted cases. Warning means caution or poor. Refusals are excluded from TP, FP, TN and FN and counted separately. Borderline grid values sit near warning thresholds on purpose, so threshold flips stay visible.",
      screenedParameters: ["pH", "free chlorine"],
      grid: JSON.parse(JSON.stringify(BENCHMARK_GRID)),
      illuminants: byIlluminant,
      overall: summariseBenchmarkCases(all),
      disclaimer: BENCHMARK_LABEL + " Real accuracy needs field testing with the exact local strip brand, real phones and certified lab comparison."
    };
  }


  /* ---------- Reference benchmark specification ----------
     The published, reproducible spec behind the Home benchmark. Anyone
     can rerun it from these numbers and get the same counts. It is a
     software regression check under generated colour shifts. It is
     reference benchmark and must never be quoted as real performance. */
  function referenceSpec() {
    var bench = referenceBenchmark();
    return {
      version: "clearwell-reference-benchmark/1.0",
      name: "Reference illuminant benchmark specification",
      reference: true,
      fieldAccuracy: false,
      label: BENCHMARK_LABEL,
      pipelineVersion: PIPELINE_SPEC.version,
      generation: {
        screenedParameters: ["pH", "free chlorine"],
        grid: JSON.parse(JSON.stringify(BENCHMARK_GRID)),
        illuminants: BENCHMARK_ILLUMINANTS.map(function (i) {
          return { id: i.id, label: i.label, tintRgb: i.tint.slice() };
        }),
        casesPerIlluminant: BENCHMARK_GRID.ph.length * BENCHMARK_GRID.chlorineMgL.length,
        totalCases: bench.overall.cases,
        padColours: "Reference scale colours interpolated for each grid value, then shifted by the illuminant tint.",
        channelCrossTalk: "Each channel keeps 97 percent of itself and mixes in 1 to 2 percent of the other channels, so white anchor gain cannot simply invert the tint.",
        noise: "Deterministic pseudo noise from a fixed seed formula. Amplitude 3 counts on anchors, 5 counts on pads. Same seed, same cases, every run.",
        seedFormula: "1000 + illuminantIndex*10000 + phIndex*100 + chlorineIndex*7, with small offsets per region.",
        variance: "Pad spread supplied as 8 plus a deterministic value up to 5. Pixel level glare, tilt and blur metrics are not generated, so the input quality gate tilt check is not exercised by this benchmark."
      },
      reading: {
        pipeline: "Same anchor check, calibration gain clamp, colour matching and scoring as a photo, through readStrip.",
        warningDefinition: "Caution or poor severity. Good is not a warning. Unclear is a refusal.",
        refusals: "Refused cases are excluded from TP, FP, TN and FN and counted separately, so a dark input cannot hide inside the accuracy numbers.",
        deltaE: "CIEDE2000 against the generated reference pad colour, before and after anchor correction, accepted cases only.",
        mae: "Mean absolute error on accepted cases only, in pH units and mg/L free chlorine."
      },
      resultsSnapshot: {
        overall: bench.overall,
        note: "Snapshot computed by referenceBenchmark() at render time. Rerunning the spec must reproduce these counts exactly."
      },
      doesNotTest: [
        "Real strip chemistry, brand or lot variation, strip expiry or storage.",
        "Real water matrices, turbidity, temperature, or interfering substances.",
        "Real phone cameras, image processing, focus, glare, tilt, or compression. The separate reference sensor variance benchmark simulates archetypes only and does not close this gap.",
        "Dip technique, wait time, or reading a strip past its read window.",
        "Any certified lab result. There is no lab truth in this benchmark."
      ],
      claimGate: "Roadmap: field accuracy, sensitivity, specificity and safety validation through the physical strip protocol against certified lab results.",
      disclaimer: BENCHMARK_LABEL
    };
  }

  /* ---------- Reference sensor variance benchmark ----------
     REFERENCE. Generated pad and card colours pushed through five
     reference phone sensor archetypes and four generated lighting
     conditions, then read through the same card gate, anchor,
     calibration and scoring pipeline as a photo. It measures how
     much the software reading moves when only the reference sensor
     changes. Reference benchmark. Roadmap: physical phone, lens and image
     processor, strip, water or lab result is involved, archetypes
     are not named phone models, and no result here may be quoted
     as real device performance or proof that water is safe. */
  var SENSOR_LABEL =
    "Sensor variance benchmark. Phone sensor archetypes and generated lighting. Roadmap: field accuracy, real phone and lab validation. Confirm important results with laboratory testing.";
  var SENSOR_DEVICES = [
    { id: "low-cost-android", label: "Low cost Android archetype",
      channelGain: [1.04, 1.0, 0.94], gamma: 1.12, saturation: 1.12,
      crossTalk: 0.045, noiseSigma: 7, autoWhiteBalance: 0.35 },
    { id: "mid-android", label: "Mid range Android archetype",
      channelGain: [1.02, 1.0, 0.98], gamma: 1.06, saturation: 1.07,
      crossTalk: 0.03, noiseSigma: 5, autoWhiteBalance: 0.55 },
    { id: "flagship-android", label: "Flagship Android archetype",
      channelGain: [1.0, 1.0, 1.01], gamma: 1.03, saturation: 1.1,
      crossTalk: 0.02, noiseSigma: 3.5, autoWhiteBalance: 0.7 },
    { id: "iphone-class", label: "iPhone class archetype",
      channelGain: [1.01, 1.0, 0.99], gamma: 1.05, saturation: 1.04,
      crossTalk: 0.018, noiseSigma: 3, autoWhiteBalance: 0.75 },
    { id: "older-phone", label: "Older phone archetype",
      channelGain: [1.06, 0.99, 0.9], gamma: 1.18, saturation: 0.94,
      crossTalk: 0.06, noiseSigma: 9, autoWhiteBalance: 0.25 }
  ];
  var SENSOR_LIGHTING = [
    { id: "bright-daylight-shade", label: "Bright daylight shade", tint: [1, 0.99, 0.96] },
    { id: "warm-indoor", label: "Warm indoor bulb", tint: [1, 0.82, 0.58] },
    { id: "cool-shade", label: "Cool shade", tint: [0.82, 0.9, 1] },
    { id: "dim-warm", label: "Dim warm room", tint: [0.72, 0.58, 0.42] }
  ];
  var SENSOR_GRID = {
    ph: [5.8, 6.5, 7.2, 8.0, 8.8],
    chlorineMgL: [0, 0.4, 1.0, 2.0, 5.0],
    replicates: 4
  };

  function sensorNoise(seed, sigma) {
    /* Deterministic near normal noise: mean of three hashed uniforms,
       scaled to about sigma counts. Same seed, same case, every run. */
    var total = 0;
    for (var i = 0; i < 3; i++) {
      var x = Math.sin((seed + i * 131) * 127.1 + 311.7) * 43758.5453;
      total += (x - Math.floor(x)) * 2 - 1;
    }
    return Math.round(total / 3 * sigma * 1.7);
  }

  function sensorObserved(rgb, device, lighting, seed) {
    /* Order matters and is published: lighting tint partly removed by
       reference auto white balance, then channel gain, gamma,
       saturation around luminance, channel cross talk, then noise. */
    var tinted = rgb.map(function (v, c) {
      var residualTint = 1 + (lighting.tint[c] - 1) * (1 - device.autoWhiteBalance);
      return v * residualTint * device.channelGain[c];
    });
    var gammaed = tinted.map(function (v) {
      return 255 * Math.pow(clamp(v, 0, 255) / 255, device.gamma);
    });
    var lum = 0.2126 * gammaed[0] + 0.7152 * gammaed[1] + 0.0722 * gammaed[2];
    var saturated = gammaed.map(function (v) {
      return lum + (v - lum) * device.saturation;
    });
    var k = device.crossTalk;
    var mixed = [
      saturated[0] * (1 - k) + saturated[1] * k * 0.7 + saturated[2] * k * 0.3,
      saturated[0] * k * 0.4 + saturated[1] * (1 - k) + saturated[2] * k * 0.6,
      saturated[0] * k * 0.3 + saturated[1] * k * 0.7 + saturated[2] * (1 - k)
    ];
    return mixed.map(function (v, c) {
      return clamp(Math.round(v) + sensorNoise(seed + c * 17, device.noiseSigma), 0, 255);
    });
  }

  function errorStats(errors) {
    if (!errors.length) {
      return { mae: null, bias: null, variance: null, sd: null, p95Abs: null, maxAbs: null };
    }
    var mean = errors.reduce(function (a, b) { return a + b; }, 0) / errors.length;
    var variance = errors.reduce(function (a, b) {
      return a + (b - mean) * (b - mean);
    }, 0) / errors.length;
    var absSorted = errors.map(Math.abs).sort(function (a, b) { return a - b; });
    return {
      mae: roundTo(absSorted.reduce(function (a, b) { return a + b; }, 0) / errors.length, 3),
      bias: roundTo(mean, 3),
      variance: roundTo(variance, 4),
      sd: roundTo(Math.sqrt(variance), 3),
      p95Abs: roundTo(absSorted[Math.min(absSorted.length - 1,
        Math.floor(0.95 * absSorted.length))], 3),
      maxAbs: roundTo(absSorted[absSorted.length - 1], 3)
    };
  }

  function summariseSensorCases(cases) {
    var accepted = cases.filter(function (c) { return !c.refused; });
    var confusion = { tp: 0, fp: 0, tn: 0, fn: 0 };
    accepted.forEach(function (c) {
      if (c.truthWarning && c.predictedWarning) confusion.tp++;
      else if (!c.truthWarning && c.predictedWarning) confusion.fp++;
      else if (!c.truthWarning && !c.predictedWarning) confusion.tn++;
      else confusion.fn++;
    });
    function ratio(num, den) { return den ? roundTo(num / den, 3) : null; }
    return {
      cases: cases.length,
      accepted: accepted.length,
      refused: cases.length - accepted.length,
      refusalRate: ratio(cases.length - accepted.length, cases.length),
      ph: errorStats(accepted.map(function (c) { return c.phError; })),
      chlorine: errorStats(accepted.map(function (c) { return c.chlorineError; })),
      confusion: confusion,
      precision: ratio(confusion.tp, confusion.tp + confusion.fp),
      recall: ratio(confusion.tp, confusion.tp + confusion.fn),
      falsePositiveRate: ratio(confusion.fp, confusion.fp + confusion.tn)
    };
  }

  var sensorBenchmarkCache = null;
  function sensorVarianceBenchmark() {
    if (sensorBenchmarkCache) return JSON.parse(JSON.stringify(sensorBenchmarkCache));
    var all = [];
    var byDeviceCases = {}, byLightingCases = {};
    SENSOR_DEVICES.forEach(function (d) { byDeviceCases[d.id] = []; });
    SENSOR_LIGHTING.forEach(function (l) { byLightingCases[l.id] = []; });
    /* Inter device spread: same truth, lighting and replicate read by
       every archetype. Spread across archetypes is the sensor
       variance headline, separate from error against truth. */
    var spreadGroups = {};
    SENSOR_DEVICES.forEach(function (device, di) {
      SENSOR_LIGHTING.forEach(function (lighting, li) {
        SENSOR_GRID.ph.forEach(function (ph, pi) {
          SENSOR_GRID.chlorineMgL.forEach(function (chlorine, ci) {
            for (var rep = 0; rep < SENSOR_GRID.replicates; rep++) {
              var seed = 700000 + di * 100000 + li * 20000 + pi * 1000 + ci * 100 + rep * 7;
              function obs(rgb, offset) {
                return sensorObserved(rgb, device, lighting, seed + offset);
              }
              var white = obs(ANCHOR_TARGETS.white, 1);
              var black = obs(ANCHOR_TARGETS.black, 2);
              var reading = readStrip({
                white: white, black: black,
                ph: obs(colourForValue(PH_SCALE, ph), 3),
                chlorine: obs(colourForValue(CHLORINE_SCALE, chlorine), 4),
                variance: 8,
                card: {
                  sourceKind: "simulated",
                  white: white, black: black,
                  grey: obs([128, 128, 128], 5),
                  markers: [0, 1, 2, 3].map(function (m) { return obs([35, 35, 35], 10 + m); }),
                  scaleSegments: [0, 1, 2, 3, 4].map(function (seg) {
                    return obs(seg % 2 === 0 ? [35, 35, 35] : [245, 245, 245], 20 + seg);
                  })
                }
              });
              var truth = evaluate({ ph: ph, chlorine: chlorine, confidence: 1 });
              var refused = reading.verdict.severity === "unclear";
              var item = {
                device: device.id, lighting: lighting.id, replicate: rep,
                truth: { ph: ph, chlorineMgL: chlorine, severity: truth.severity },
                predicted: {
                  ph: refused ? null : reading.ph,
                  chlorineMgL: refused ? null : reading.chlorine,
                  severity: reading.verdict.severity,
                  confidence: reading.confidence,
                  cardGateStatus: reading.cardGate ? reading.cardGate.status : null
                },
                refused: refused,
                truthWarning: truth.severity === "caution" || truth.severity === "poor",
                predictedWarning: reading.verdict.severity === "caution" ||
                  reading.verdict.severity === "poor",
                phError: reading.ph - ph,
                chlorineError: reading.chlorine - chlorine
              };
              all.push(item);
              byDeviceCases[device.id].push(item);
              byLightingCases[lighting.id].push(item);
              var key = li + "|" + pi + "|" + ci + "|" + rep;
              if (!spreadGroups[key]) spreadGroups[key] = [];
              if (!refused) spreadGroups[key].push(item);
            }
          });
        });
      });
    });
    var phSpreads = [], clSpreads = [], phSpreadVars = [], clSpreadVars = [];
    Object.keys(spreadGroups).forEach(function (key) {
      var group = spreadGroups[key];
      if (group.length < 3) return;
      function spread(values) {
        var mean = values.reduce(function (a, b) { return a + b; }, 0) / values.length;
        var variance = values.reduce(function (a, b) {
          return a + (b - mean) * (b - mean);
        }, 0) / values.length;
        return { sd: Math.sqrt(variance), variance: variance };
      }
      var phSpread = spread(group.map(function (c) { return c.predicted.ph; }));
      var clSpread = spread(group.map(function (c) { return c.predicted.chlorineMgL; }));
      phSpreads.push(phSpread.sd); phSpreadVars.push(phSpread.variance);
      clSpreads.push(clSpread.sd); clSpreadVars.push(clSpread.variance);
    });
    function meanOf(values) {
      return values.length
        ? roundTo(values.reduce(function (a, b) { return a + b; }, 0) / values.length, 4)
        : null;
    }
    var result = {
      name: "Reference sensor variance benchmark",
      version: "clearwell-sensor-variance/1.0",
      reference: true,
      fieldAccuracy: false,
      label: SENSOR_LABEL,
      screenedParameters: ["pH", "free chlorine"],
      method: "Generated pH and free chlorine pad colours plus generated reference card colours (white, black, grey, corner markers, scale segments) are pushed through five reference phone sensor archetypes under four generated lighting conditions, with four deterministic noise replicates per cell, then read through the same printed card gate, anchor check, calibration, colour matching and scoring pipeline as a photo. Sensor model order: lighting tint partly removed by reference auto white balance, channel gain, gamma, saturation around luminance, channel cross talk, then deterministic near normal noise. Archetypes are parameter sets, not named phone models and not measurements of real devices.",
      statistics: "MAE is mean absolute error on accepted cases. Bias is mean signed error. Variance and SD are population variance and standard deviation of signed error on accepted cases. Refusals are excluded from error statistics and warning confusion and counted separately. Inter device spread groups the same truth, lighting and replicate across archetypes and reports mean within group SD and variance of the predicted value, so sensor to sensor movement is visible apart from error against truth.",
      seedFormula: "700000 + deviceIndex*100000 + lightingIndex*20000 + phIndex*1000 + chlorineIndex*100 + replicate*7, with small offsets per region. Same seed, same cases, every run.",
      grid: JSON.parse(JSON.stringify(SENSOR_GRID)),
      devices: SENSOR_DEVICES.map(function (device) {
        var summary = summariseSensorCases(byDeviceCases[device.id]);
        summary.id = device.id;
        summary.label = device.label;
        summary.parameters = {
          channelGain: device.channelGain.slice(), gamma: device.gamma,
          saturation: device.saturation, crossTalk: device.crossTalk,
          noiseSigma: device.noiseSigma, autoWhiteBalance: device.autoWhiteBalance
        };
        return summary;
      }),
      lighting: SENSOR_LIGHTING.map(function (lighting) {
        var summary = summariseSensorCases(byLightingCases[lighting.id]);
        summary.id = lighting.id;
        summary.label = lighting.label;
        summary.tint = lighting.tint.slice();
        return summary;
      }),
      overall: summariseSensorCases(all),
      interDeviceSpread: {
        groups: phSpreads.length,
        phMeanSd: meanOf(phSpreads),
        phMeanVariance: meanOf(phSpreadVars),
        chlorineMeanSdMgL: meanOf(clSpreads),
        chlorineMeanVariance: meanOf(clSpreadVars),
        note: "Mean within group spread across reference archetypes for the same generated truth, lighting and replicate, accepted reads only. Reference movement, not real phone agreement."
      },
      doesNotTest: [
        "Any real phone, sensor, lens, focus system, image signal processor, HDR, night mode, or vendor colour science. Archetypes are reference parameter sets.",
        "Real photo files: JPEG or HEIC compression, resizing, messaging app recompression, or screenshot capture.",
        "Real printed cards: printer colour error, paper, fading, gloss, or a card printed at the wrong scale.",
        "Real strip chemistry, brand or lot variation, expiry, dip technique, wait time, or water matrix effects.",
        "Glare, tilt, blur, shadow, or hand shake geometry. Card colours are generated in place, so the card gate sees pattern shifts, not placement failures.",
        "Any certified lab result. There is no lab truth in this benchmark."
      ],
      claimGate: "Roadmap: field accuracy, device ranking, sensitivity, specificity and safety validation. A low benchmark MAE for one archetype does not mean that class of phone reads real strips well. Those claims wait for the ground truth matrix and physical strip protocol, completed against certified lab results on recorded real phones.",
      disclaimer: SENSOR_LABEL
    };
    sensorBenchmarkCache = result;
    return JSON.parse(JSON.stringify(result));
  }

  /* ---------- Physical strip protocol (validation roadmap) ----------
     The honest route from reference numbers to any real accuracy
     claim. This protocol is included for field validation. */
  var PHYSICAL_STRIP_PROTOCOL = {
    version: "clearwell-physical-strip-protocol/1.0",
    status: "not-yet-run",
    fieldAccuracyClaimed: false,
    label: "Physical strip protocol. Roadmap: field accuracy. Screening guidance, confirm important results with laboratory testing.",
    purpose: "Compare ClearWell strip screening against certified lab results for the exact strip brand people will use, across real phones, lighting, and water sources, before any accuracy claim.",
    beforeStarting: [
      "Record the strip brand, product name, lot, expiry, storage conditions, and the maker stated dip and read window. A different brand needs its own run.",
      "Agree the lab reference methods with a certified lab first, including sample bottles, holding time, and transport. The lab prepares any standards. Nobody improvises chemicals at home.",
      "Write the analysis plan and claim thresholds down before collecting data, including how refusals and exclusions will be counted. No moving the goalposts after seeing results.",
      "Get consent from participating households or the school or compound caretaker. Record area labels only, never exact home pins."
    ],
    design: [
      "Paired samples: each water sample is split so the strip screen and the lab test measure the same water on the same day.",
      "Cover the decision range on purpose: low, usual, and high pH and free chlorine, including values near the warning thresholds where flips matter most.",
      "Use at least three phone models, including a low cost Android phone, and record phone, lighting, and whether the calibration card was home printed or shop printed.",
      "Repeat each condition with fresh strips so one bad strip cannot pose as a pattern. Report strip to strip variation, not just the average.",
      "Blind the reader: the person photographing and reading the strip does not see the lab result until the screening result is locked.",
      "Log every attempt, including input quality gate refusals, anchor failures, retakes, and abandoned reads, with the reason. Refusals are a result, not missing data.",
      "Record the SHA-256 image hash and pipeline version for every photo so the exact image behind each result can be checked later without uploading the photo.",
      "Photograph inside the maker read window and record the actual wait time. Strips read late are logged as protocol deviations, not quietly dropped."
    ],
    sampleSize: "Not fixed here. Set the number of paired samples with the lab or a statistician before starting, powered for the warning sensitivity and specificity the team wants to claim, with confidence intervals. A handful of agreeing samples is a pilot, not validation.",
    analysis: [
      "Report pH and free chlorine bias and mean absolute error against the lab, with a Bland Altman style spread, not correlation alone.",
      "Report warning sensitivity, specificity, false positive and false negative counts with confidence intervals, at the predeclared thresholds.",
      "Report refusal rate overall and by phone, lighting, and card type, so the gate cannot hide hard conditions.",
      "Break results down by strip lot, phone, and lighting. A pooled average that hides a failing phone or lot is not acceptable.",
      "Publish the failures and protocol deviations beside the headline numbers."
    ],
    safety: [
      "Screening never delays a lab test or treatment advice where water is already suspect.",
      "Follow the strip maker and lab safety instructions for handling samples and standards.",
      "No result from the protocol is reported to a household as proof that water is safe."
    ],
    reportingFields: [
      "stripBrand", "stripLot", "stripExpiry", "waterSourceType", "areaLabel",
      "phoneModel", "lighting", "cardPrintType", "waitSeconds",
      "inputQualityGateStatus", "anchorStatus", "pipelineVersion",
      "imageSha256", "screeningPh", "screeningChlorineMgL",
      "labPh", "labChlorineMgL", "labReportId", "deviations"
    ],
    claimGate: "Roadmap: protocol completion and review. Screening guidance, confirm important results with laboratory testing."
  };
  function physicalStripProtocol() {
    return JSON.parse(JSON.stringify(PHYSICAL_STRIP_PROTOCOL));
  }

  /* ---------- Reagent kinetics timer lock ----------
     Strip pads keep developing after the dip. Reading early reads a
     colour that has not finished forming, and reading late reads a
     dried pad. The maker stated wait on the strip bottle controls.
     ClearWell does not invent a universal wait: the default matches
     the sample strip print only, and the user selects the wait their
     bottle states. The timer locks the Read button until that wait
     has elapsed in the app. Scope: the timer proves time
     passed after the user tapped that they dipped. It cannot verify
     the dip moment, the strip brand or expiry, water temperature, or
     that an uploaded photo was taken inside the window. An uploaded
     photo taken outside the app is therefore labelled attested and
     unverified, never timed. Sample strips are reference and the
     timer does not apply to them. */
  var KINETICS_SPEC = {
    version: "clearwell-reagent-kinetics/1.0",
    name: "Reagent kinetics timer lock",
    screenedParameters: ["pH", "free chlorine"],
    defaultWaitSeconds: 30,
    waitOptionsSeconds: [15, 30, 45, 60, 90, 120],
    readyWindowSeconds: 60,
    rule: "Select the wait time printed on your strip bottle. The 30 second default matches the sample strip print only. It is not a universal strip wait, and a different bottle time always wins.",
    lockRule: "Read stays locked until the selected wait has elapsed in the app. After the wait, read promptly. The app ready window is 60 seconds as a prompt to act. If the bottle states a shorter read window, the bottle wins. Past the window the app locks again and asks for a fresh strip.",
    modes: [
      { id: "timed", label: "Timed in app", meaning: "The user tapped dipped, the selected wait elapsed in the app, and the photo was supplied inside the ready window." },
      { id: "attested", label: "Attested, not verified", meaning: "The photo was taken outside the app and the user declared it was taken at the bottle wait time. ClearWell cannot verify that from the photo." },
      { id: "reference-sample", label: "Reference sample, timer not applicable", meaning: "A generated sample strip. Roadmap: physical reagent timing validation." },
      { id: "not-recorded", label: "Timing not recorded", meaning: "No kinetics record was supplied, as in the reference benchmark. No timing claim is made." }
    ],
    clarity: "The timer proves only that time elapsed in the app after the user said they dipped. It cannot verify the dip moment, strip brand, lot, expiry, storage, water temperature, dip technique, or the moment an uploaded photo was taken. Timing is one part of a screening read, confirm important results with laboratory testing."
  };
  function kineticsSpec() { return JSON.parse(JSON.stringify(KINETICS_SPEC)); }

  function kineticsGate(input) {
    var data = input || {};
    var mode = String(data.mode || "not-recorded");
    var required = Number(data.requiredSeconds);
    var requiredValid = KINETICS_SPEC.waitOptionsSeconds.indexOf(required) !== -1;
    if (!requiredValid) required = KINETICS_SPEC.defaultWaitSeconds;
    var elapsed = typeof data.elapsedSeconds === "number" && isFinite(data.elapsedSeconds)
      ? Math.max(0, data.elapsedSeconds) : null;
    var base = {
      version: KINETICS_SPEC.version,
      mode: mode,
      requiredSeconds: required,
      requiredSecondsFromBottleOptions: requiredValid,
      elapsedSeconds: elapsed === null ? null : Math.round(elapsed * 10) / 10,
      readyWindowSeconds: KINETICS_SPEC.readyWindowSeconds,
      clarity: KINETICS_SPEC.clarity
    };
    function finish(status, canRead, remaining, label, instruction) {
      base.status = status;
      base.canRead = canRead;
      base.remainingSeconds = remaining;
      base.label = label;
      base.instruction = instruction;
      return base;
    }
    if (mode === "reference-sample") {
      return finish("not-applicable", true, 0,
        "Reference sample. Timer not applicable.",
        "This sample was generated, not dipped. No reagent timing claim is made. A real strip must wait the time on its bottle.");
    }
    if (mode === "attested") {
      if (data.attested === true) {
        return finish("attested-unverified", true, 0,
          "Photo timing attested by you, not verified by ClearWell.",
          "You declared this photo was taken at the " + required + " second wait on your strip bottle. ClearWell cannot verify that from the photo, so the result and lab sheet carry this label.");
      }
      return finish("locked", false, required,
        "Read locked. Photo timing not declared.",
        "Either start the timer before dipping a fresh strip, or declare that this photo was taken at the wait time printed on your strip bottle.");
    }
    if (mode === "timed") {
      if (elapsed === null || elapsed < required) {
        var remaining = Math.ceil(required - (elapsed || 0));
        return finish("locked", false, remaining,
          "Read locked. Pads still developing.",
          "Wait " + remaining + " more second" + (remaining === 1 ? "" : "s") +
            ". The pads are still developing colour. Reading now would read an unfinished reaction. Keep the strip flat beside the card and photograph it when the timer opens.");
      }
      if (elapsed <= required + KINETICS_SPEC.readyWindowSeconds) {
        return finish("ready", true, 0,
          "Wait complete. Read now.",
          "The " + required + " second bottle wait has elapsed in the app. Photograph and read promptly, inside the read window on your bottle.");
      }
      return finish("expired", false, 0,
        "Read window passed. Fresh strip needed.",
        "This strip waited past the app ready window and may have dried beyond its read window. Do not read it. Dip a fresh strip and restart the timer.");
    }
    if (mode === "not-recorded") {
      return finish("not-recorded", true, 0,
        "Timing not recorded. No timing claim.",
        "No kinetics record was supplied for this input. The app flow always records timed, attested, or reference sample timing.");
    }
    return finish("locked", false, required,
      "Read locked. Timing mode not recognised.",
      "Start the timer before dipping a fresh strip, or declare the photo timing for an uploaded photo.");
  }

  /* ---------- Ground truth protocol matrix (validation roadmap) ----------
     The concrete matrix behind the physical strip protocol: known
     standards prepared and verified by a certified lab, three phones,
     two lighting conditions, fresh strip replicates in every cell.
     Status: validation roadmap. Results, MAE and agreement metrics land with the run, with no
     Bland Altman numbers until the matrix is actually run and
     analysed as predeclared. Targets below are targets only. The
     lab measured value on the day is the truth. */
  var GROUND_TRUTH_PROTOCOL = {
    version: "clearwell-ground-truth-protocol/1.0",
    status: "not-yet-run",
    fieldAccuracyClaimed: false,
    label: "Ground truth protocol matrix. Roadmap: field accuracy. Screening guidance, confirm important results with laboratory testing.",
    purpose: "Measure ClearWell pH and free chlorine screening error against known standards verified by a certified lab, across three phones and two lighting conditions, before any field accuracy claim.",
    screenedParameters: ["pH", "free chlorine"],
    standards: [
      { id: "S1", targetPh: 6.0, targetChlorineMgL: 0.0, role: "Below range pH, no chlorine residual" },
      { id: "S2", targetPh: 6.5, targetChlorineMgL: 0.2, role: "Lower warning thresholds for both pads" },
      { id: "S3", targetPh: 7.2, targetChlorineMgL: 0.5, role: "Usual treated water range" },
      { id: "S4", targetPh: 8.5, targetChlorineMgL: 1.5, role: "Upper warning thresholds for both pads" },
      { id: "S5", targetPh: 8.8, targetChlorineMgL: 3.0, role: "Above range pH, high free chlorine" }
    ],
    standardsNote: "Targets only. A certified lab prepares or supplies the standards and measures the actual pH and free chlorine on the day. The lab measured value is the ground truth, never the target. Nobody mixes standards at home. If a combined pH and chlorine pair cannot be held stable, the lab runs pH buffers and free chlorine standards as separate arms and each pad is analysed against its own truth.",
    phones: [
      { id: "phone-a", label: "Phone A, low cost Android", record: "Exact model, operating system, camera app and settings recorded before the run. Not chosen yet." },
      { id: "phone-b", label: "Phone B, mid range Android", record: "Exact model, operating system, camera app and settings recorded before the run. Not chosen yet." },
      { id: "phone-c", label: "Phone C, iPhone or second camera system", record: "Exact model, operating system, camera app and settings recorded before the run. Not chosen yet." }
    ],
    lighting: [
      { id: "daylight-shade", label: "Lighting 1, bright diffuse daylight shade", record: "Source, distance and lux if a meter is available. Lux values are recorded during the run." },
      { id: "indoor-warm", label: "Lighting 2, indoor warm artificial light", record: "Bulb type, distance and lux if a meter is available. Lux values are recorded during the run." }
    ],
    replicatesPerCell: 3,
    matrix: {
      standards: 5, phones: 3, lighting: 2, replicatesPerCell: 3,
      plannedReads: 90,
      plannedReadsPerStandard: 18,
      cellRule: "Every standard is read on every phone under both lighting conditions, with 3 fresh strips per cell. 5 standards x 3 phones x 2 lighting x 3 replicates = 90 planned strip reads. Each read screens both pads. Field paired samples are a separate later arm and are not counted in the 90."
    },
    procedure: [
      "Record the exact strip brand, lot, expiry, storage, and the maker stated dip and read window before the first read. A different brand needs its own matrix.",
      "The certified lab prepares or supplies the standards, verifies actual pH and free chlorine on the day, and states holding time and disposal. Standards are never drunk and never mixed at home.",
      "Randomise the order of standards, phones and lighting. Blind the reader to the standard identity and lab values until each screening result is locked.",
      "Use a fresh strip for every replicate. Start the reagent kinetics timer at the dip, photograph inside the maker read window, and record the actual wait seconds.",
      "Photograph with the calibration card spec, flash off, default camera settings, and no filters or editing. Record phone, lighting, card print type and temperature where available.",
      "Log every attempt, including input quality gate refusals, anchor failures, retakes, expired timers and abandoned reads, with the reason. Refusals stay in the denominator.",
      "Record the SHA-256 image hash, pipeline version, quality gate status and kinetics mode for every photo. The image itself is not uploaded.",
      "Lock the screening results before unblinding. Any deviation is logged as a deviation, not quietly dropped."
    ],
    analysis: [
      { metric: "MAE, mean absolute error", definition: "Mean of the absolute difference between the ClearWell screening value and the lab value, per pad, in pH units and mg/L free chlorine. Planned for the validation run.", reportedBy: "Overall, and broken down by standard, phone and lighting. Accepted reads only, with the refusal rate beside it." },
      { metric: "Bias", definition: "Mean signed difference, screening minus lab, per pad. Shows whether ClearWell reads high or low on average. Planned for the validation run.", reportedBy: "Overall, and broken down by standard, phone and lighting." },
      { metric: "Bland Altman agreement", definition: "Difference against mean for each paired read, with the mean difference and 95 percent limits of agreement at mean plus or minus 1.96 standard deviations of the differences, per pad. Planned for the validation run.", reportedBy: "Plot and numbers per pad, overall and by phone and lighting. Correlation alone is not agreement and will not be reported as accuracy." },
      { metric: "Warning sensitivity and specificity", definition: "At the predeclared warning thresholds, with Wilson confidence intervals, counting caution or poor as a warning. Planned for the validation run.", reportedBy: "Overall and by phone and lighting, with false positive and false negative counts shown, not hidden inside a percentage." },
      { metric: "Refusal rate", definition: "Quality gate, anchor, kinetics and confidence refusals divided by all attempts. Planned for the validation run.", reportedBy: "Overall and by phone, lighting and standard, so hard conditions cannot be hidden by refusing them." },
      { metric: "Repeatability", definition: "Spread across the 3 fresh strip replicates inside each cell. Planned for the validation run.", reportedBy: "Range and standard deviation per cell, so one lucky strip cannot pose as the pattern." }
    ],
    acceptance: {
      status: "thresholds-not-yet-set",
      note: "Acceptance thresholds for MAE, bias, Bland Altman limits, sensitivity, specificity and refusal rate are written down and agreed with the certified lab or a statistician before the first read. They are deliberately blank here. Setting them after seeing results, or inventing them on this page, would not be validation.",
      phMaeMax: null, chlorineMaeMaxMgL: null,
      blandAltmanLimitsMax: null, sensitivityMin: null,
      specificityMin: null, refusalRateMax: null
    },
    safety: [
      "The certified lab handles standard preparation, storage and disposal under its own safety instructions. Nobody improvises chemicals at home.",
      "Standards and samples are never drunk. Screening never delays a lab test or treatment advice where water is already suspect.",
      "No result from this protocol is reported to a household as proof that water is safe."
    ],
    reportingFields: [
      "standardId", "labPh", "labChlorineMgL", "labReportId",
      "stripBrand", "stripLot", "stripExpiry", "phoneModel",
      "lighting", "cardPrintType", "waitSeconds", "kineticsMode",
      "inputQualityGateStatus", "anchorStatus", "pipelineVersion",
      "imageSha256", "screeningPh", "screeningChlorineMgL",
      "refused", "refusalReason", "deviations"
    ],
    results: {
      status: "not-yet-run",
      completedReads: null,
      phMae: null, chlorineMaeMgL: null,
      phBias: null, chlorineBiasMgL: null,
      blandAltman: null,
      sensitivity: null, specificity: null, refusalRate: null,
      note: "Roadmap: run every cell, then unblind and analyse as predeclared before quoting accuracy."
    },
    claimGate: "Roadmap: field accuracy after matrix completion against lab verified standards. Screening guidance, confirm important results with laboratory testing."
  };
  function groundTruthProtocol() {
    return JSON.parse(JSON.stringify(GROUND_TRUTH_PROTOCOL));
  }

  var CONFIDENCE_FLOOR = 0.55;

  /*
   * Turn readings into one status and one next action.
   * severity: good | caution | poor | unclear
   * statusLabel is one of the three plain language states. A clear but
   * poor reading still says treat and retest, with a do not drink yet
   * action. "Do not rely on this result" is reserved for scans the app
   * cannot read well enough to judge.
   */
  function evaluate(input) {
    var ph = input.ph, chlorine = input.chlorine, confidence = input.confidence;

    if (confidence < CONFIDENCE_FLOOR) {
      return {
        severity: "unclear",
        statusLabel: "Do not rely on this result",
        reason: "The photo is too dark, blurred or uneven for the pads to be read with confidence.",
        action: "Retake the photo in bright, even light with the strip flat beside the calibration card.",
        retest: "Retake now, before deciding anything from this strip.",
        limit: LIMIT_TEXT
      };
    }

    var reasons = [];
    var serious = false, caution = false;

    if (ph < 5.5) { serious = true; reasons.push("pH is well below the screening reference range of 6.5 to 8.5 pH units, which can mean acidic water that damages pipes and tastes sharp"); }
    else if (ph < SCREENING_RANGES.ph.low) { caution = true; reasons.push("pH is below the screening reference range of 6.5 to 8.5 pH units"); }
    else if (ph > 9.0) { serious = true; reasons.push("pH is well above the screening reference range of 6.5 to 8.5 pH units"); }
    else if (ph > SCREENING_RANGES.ph.high) { caution = true; reasons.push("pH is above the screening reference range of 6.5 to 8.5 pH units"); }

    if (chlorine > 5) { serious = true; reasons.push("free chlorine is far above the screening reference range of 0.2 to 1.5 mg/L"); }
    else if (chlorine > SCREENING_RANGES.chlorine.high) { caution = true; reasons.push("free chlorine is above the screening reference range of 0.2 to 1.5 mg/L"); }
    else if (chlorine < SCREENING_RANGES.chlorine.low) { caution = true; reasons.push("free chlorine is below the screening reference range of 0.2 to 1.5 mg/L, so no residual was detected and treated water may have lost its protection"); }

    if (serious) {
      return {
        severity: "poor",
        statusLabel: "Treat and retest",
        reason: capitalise(reasons.join(", and ")) + ".",
        action: "Do not drink this water yet. Use a treated source if you can, then retest with a fresh strip. If it reads the same, arrange a certified lab test.",
        retest: "Retest today with a fresh strip, and book a lab test if the reading repeats.",
        limit: LIMIT_TEXT
      };
    }
    if (caution) {
      return {
        severity: "caution",
        statusLabel: "Treat and retest",
        reason: capitalise(reasons.join(", and ")) + ".",
        action: "Boil or filter the water before drinking where you can, then retest with a fresh strip.",
        retest: "Retest after treatment, and again within 24 hours.",
        limit: LIMIT_TEXT
      };
    }
    return {
      severity: "good",
      statusLabel: "Looks within strip range",
      reason: "pH sits inside 6.5 to 8.5 pH units and free chlorine sits inside 0.2 to 1.5 mg/L, the screening reference ranges these strips are made to screen.",
      action: "Keep your normal safe storage and handling. Check again after heavy rain, repairs, or any change in taste or colour.",
      retest: "Routine retest in one week, sooner after rain or repairs.",
      limit: LIMIT_TEXT
    };
  }

  function capitalise(s) {
    /* Keep "pH" as "pH" at the start of a sentence. */
    if (s.indexOf("pH ") === 0) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /*
   * Full reading from sampled region colours.
   * samples: { white, black, ph, chlorine, variance } where each colour
   * is [r,g,b] and variance is the mean per channel standard deviation
   * inside the pad regions. High variance means blur, shadow edges or
   * the strip is not where the overlay says it is.
   */
  function readStrip(samples) {
    var cal = calibrate(samples.white, samples.black);
    var phRgb = cal.apply(samples.ph);
    var clRgb = cal.apply(samples.chlorine);
    var phMatch = matchColour(PH_SCALE, phRgb);
    var clMatch = matchColour(CHLORINE_SCALE, clRgb);

    var variance = typeof samples.variance === "number" ? samples.variance : 8;
    var steadiness = clamp(1 - Math.max(0, variance - 10) / 55, 0.25, 1);

    var confidence = clamp(
      (0.42 * phMatch.confidence + 0.33 * clMatch.confidence + 0.25 * cal.quality) *
        steadiness,
      0, 1
    );
    var anchor = anchorCheck(samples.white, samples.black, variance);
    var qualityGate = inputQualityGate({
      white: samples.white, black: samples.black, variance: variance,
      regions: samples.regions || samples.qualityMetrics || null
    });
    var kinetics = kineticsGate(samples.kinetics || { mode: "not-recorded" });
    var kineticsRefuses = !!(samples.kinetics && !kinetics.canRead);
    /* Printed card gate runs before pads are trusted. It is enforced
       whenever card pixels are supplied, which the scan screen always
       does for samples and uploads. Inputs without card pixels get a
       named not measured result instead of a silent pass. */
    var cardGate = cardQualityGate(samples.card || {
      sourceKind: samples.cardSourceKind || "not-recorded"
    });
    var cardRefuses = cardGate.status === "fail";
    if (anchor.status === "warn" || qualityGate.status === "warn" ||
        cardGate.status === "warn") confidence = Math.min(confidence, 0.82);
    if (anchor.status === "fail" || qualityGate.status === "fail" ||
        kineticsRefuses || cardRefuses) confidence = Math.min(confidence, 0.34);
    confidence = Math.round(confidence * 1000) / 1000;

    var verdict = evaluate({
      ph: phMatch.value, chlorine: clMatch.value, confidence: confidence
    });
    if (kineticsRefuses) {
      verdict = {
        severity: "unclear",
        statusLabel: "Do not rely on this result",
        reason: "Reagent kinetics timer lock: " + kinetics.label + " " + kinetics.instruction +
          (qualityGate.status === "fail"
            ? " Input quality gate also failed: " + qualityGate.reasons.join(" ") : ""),
        action: kinetics.instruction,
        retest: kinetics.status === "expired"
          ? "Dip a fresh strip and restart the timer."
          : "Wait for the timer, then photograph and read inside the bottle read window.",
        limit: LIMIT_TEXT
      };
    } else if (cardRefuses) {
      verdict = {
        severity: "unclear",
        statusLabel: "Do not rely on this result",
        reason: "Printed card gate failed before pads were trusted: " +
          cardGate.reasons.join(" ") +
          (qualityGate.status === "fail"
            ? " Input quality gate also failed: " + qualityGate.reasons.join(" ") : ""),
        action: cardGate.retake,
        retest: "Retake now with the printed card lined up in the frame, before deciding anything from this strip.",
        limit: LIMIT_TEXT
      };
    } else if (qualityGate.status === "fail") {
      verdict = {
        severity: "unclear",
        statusLabel: "Do not rely on this result",
        reason: "Input quality gate failed: " + qualityGate.reasons.join(" ") +
          (anchor.status === "fail"
            ? " Calibration anchor check failed: " + anchor.reasons.join("; ") + "." : ""),
        action: qualityGate.retake,
        retest: "Retake now, before deciding anything from this strip.",
        limit: LIMIT_TEXT
      };
    } else if (anchor.status === "fail") {
      verdict = {
        severity: "unclear",
        statusLabel: "Do not rely on this result",
        reason: "Calibration anchor check failed: " + anchor.reasons.join("; ") + ".",
        action: anchor.retake,
        retest: "Retake now, before deciding anything from this strip.",
        limit: LIMIT_TEXT
      };
    }

    return {
      ph: Math.round(phMatch.value * 10) / 10,
      chlorine: Math.round(clMatch.value * 10) / 10,
      confidence: confidence,
      calibrationQuality: cal.quality,
      anchor: anchor,
      cardGate: cardGate,
      qualityGate: qualityGate,
      kinetics: kinetics,
      pipelineVersion: PIPELINE_SPEC.version,
      uncertainty: anchor.uncertainty,
      tooDark: cal.tooDark,
      padColours: { ph: phRgb, chlorine: clRgb },
      matchDistance: { ph: phMatch.distance, chlorine: clMatch.distance },
      verdict: verdict
    };
  }

  /*
   * Privacy rounding. Exact home coordinates are never stored. Two
   * decimal places is roughly a 1.1 km square, and the app prefers a
   * plain area label over coordinates at all.
   */
  function roundLocation(lat, lng) {
    if (typeof lat !== "number" || typeof lng !== "number" ||
        !isFinite(lat) || !isFinite(lng)) return null;
    return {
      lat: Math.round(lat * 100) / 100,
      lng: Math.round(lng * 100) / 100,
      precision: "area only, about 1 km"
    };
  }

  function normaliseArea(label) {
    return String(label || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  /*
   * A hotspot is repeated trouble in one area, not one bad strip.
   * Three or more caution or poor checks, or two poor checks, in the
   * same area label raises the warning.
   */
  function findHotspots(checks) {
    var byArea = {};
    (checks || []).forEach(function (check) {
      var key = normaliseArea(check.area);
      if (!key) return;
      if (!byArea[key]) byArea[key] = { area: check.area, total: 0, caution: 0, poor: 0 };
      byArea[key].total++;
      if (check.severity === "caution") byArea[key].caution++;
      if (check.severity === "poor") byArea[key].poor++;
    });
    return Object.keys(byArea)
      .map(function (k) { return byArea[k]; })
      .filter(function (a) { return a.poor >= 2 || a.caution + a.poor >= 3; })
      .sort(function (a, b) { return (b.poor - a.poor) || (b.caution - a.caution); });
  }


  /* ---------- Well Passport ----------
     A water point earns a memory. One strip is a moment. A passport is
     the story of that point over time: checks, neighbour confirmations,
     retest timing and whether warnings repeat. This closes the loop
     winners use: sense, decide, act, then prove what happened next. */
  var RETEST_HOURS = { unclear: 0, poor: 6, caution: 24, good: 168 };
  var SEVERITY_RANK = { good: 0, caution: 1, poor: 2, unclear: 3 };

  function retestDue(severity, dateIso) {
    var start = new Date(dateIso).getTime();
    if (!isFinite(start)) return null;
    var hours = RETEST_HOURS[severity];
    if (typeof hours !== "number") hours = 24;
    return new Date(start + hours * 3600000).toISOString();
  }

  function countdownLabel(dueIso, nowIso) {
    var due = new Date(dueIso).getTime();
    var now = nowIso ? new Date(nowIso).getTime() : Date.now();
    if (!isFinite(due) || !isFinite(now)) return "Retest time not set";
    var mins = Math.round((due - now) / 60000);
    if (mins <= 0) return "Retest due now";
    if (mins < 60) return "Retest in " + mins + " min";
    var hours = Math.floor(mins / 60);
    if (hours < 48) return "Retest in " + hours + (hours === 1 ? " hour" : " hours");
    var days = Math.round(hours / 24);
    return "Retest in " + days + (days === 1 ? " day" : " days");
  }

  function passportFor(checks, area, confirmations, nowIso) {
    var key = normaliseArea(area);
    var timeline = (checks || []).filter(function (c) {
      return normaliseArea(c.area) === key;
    }).slice().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var confirms = confirmations || {};
    var neighbourCount = timeline.reduce(function (sum, c) {
      return sum + (Number(confirms[c.id]) || 0) + (Number(c.confirmations) || 0);
    }, 0);
    var warnings = timeline.filter(function (c) {
      return c.severity === "caution" || c.severity === "poor";
    }).length;
    var latest = timeline[timeline.length - 1] || null;
    var previous = timeline[timeline.length - 2] || null;
    var trend = "First recorded check";
    if (latest && previous) {
      var diff = SEVERITY_RANK[latest.severity] - SEVERITY_RANK[previous.severity];
      trend = diff < 0 ? "Improving since last check" :
        diff > 0 ? "Worse than last check" : "Same as last check";
    }
    var stamps = [];
    if (timeline.length) stamps.push({ id: "first", label: "First check recorded" });
    if (timeline.length >= 3) stamps.push({ id: "history", label: "History building" });
    if (neighbourCount >= 1) stamps.push({ id: "neighbour", label: "Neighbour confirmed" });
    if (warnings >= 3) stamps.push({ id: "watch", label: "Repeat warning watch" });
    if (latest && latest.severity === "good" && warnings === 0) {
      stamps.push({ id: "steady", label: "Steady routine" });
    }
    var due = latest ? retestDue(latest.severity, latest.date) : null;
    return {
      area: latest ? latest.area : area,
      timeline: timeline,
      total: timeline.length,
      warnings: warnings,
      neighbourCount: neighbourCount,
      latest: latest,
      trend: trend,
      stamps: stamps,
      retestDue: due,
      countdown: due ? countdownLabel(due, nowIso) : "No retest scheduled",
      trustLabel: neighbourCount >= 2 ? "Neighbour checked" :
        warnings >= 3 ? "Needs attention" :
        timeline.length >= 3 ? "Known water point" : "New water point"
    };
  }

  function passportAreas(checks) {
    var seen = {}, out = [];
    (checks || []).forEach(function (c) {
      var k = normaliseArea(c.area);
      if (k && !seen[k]) { seen[k] = true; out.push(c.area); }
    });
    return out;
  }

  function voiceScript(input) {
    var v = input.verdict || {};
    if (v.severity === "unclear") {
      return "ClearWell could not read this photo clearly. " + v.action + " " + LIMIT_TEXT;
    }
    return "ClearWell screening result. " + v.statusLabel + ". pH " +
      Number(input.ph).toFixed(1) + ". Free chlorine " +
      Number(input.chlorine).toFixed(1) + " milligrams per litre. " +
      v.reason + " Next step. " + v.action + " " + LIMIT_TEXT;
  }

  function warningCardText(input) {
    var v = input.verdict || {};
    return [
      "ClearWell warning card",
      "Area: " + (input.area || "Area not saved yet"),
      "Result: " + v.statusLabel,
      "pH: " + (v.severity === "unclear" ? "not read" : Number(input.ph).toFixed(1)),
      "Free chlorine: " + (v.severity === "unclear" ? "not read" : Number(input.chlorine).toFixed(1) + " mg/L"),
      "Do next: " + v.action,
      "Retest: " + (input.countdown || v.retest),
      "Limit: " + LIMIT_TEXT
    ].join("\n");
  }

  /* ---------- Reaction Reel ----------
     A strip changes colour over time, then the moment to read it
     passes. The reel replays that bloom as a visualization: pads start
     pale and wet, develop into the exact colours ClearWell sampled,
     then freeze at the read time. It is a replay of measured or sample
     colours, never a new measurement, and the label says so plainly. */
  var REEL_READ_SECONDS = 60;
  var REEL_DISCLAIMER =
    "Visualization, not a measurement. The Reaction Reel replays the pad colours ClearWell sampled, blooming from wet to the read moment. The screening result above is what counts.";
  var REEL_WET = [246, 244, 232];

  function sanitiseRgb(rgb) {
    if (!Array.isArray(rgb) || rgb.length < 3) return REEL_WET.slice();
    return [0, 1, 2].map(function (c) {
      var n = Number(rgb[c]);
      return isFinite(n) ? clamp(Math.round(n), 0, 255) : REEL_WET[c];
    });
  }

  /* Bloom curve: slow wetting, a strong develop, a slight overshoot in
     saturation just before the read moment, then a settle onto the exact
     sampled colour at progress 1. The freeze frame is never invented. */
  function reelColourAt(padRgb, progress) {
    var target = sanitiseRgb(padRgb);
    var p = clamp(Number(progress) || 0, 0, 1);
    if (p >= 1) return target.slice();
    if (p <= 0) return REEL_WET.slice();
    var eased = 1 - Math.pow(1 - p, 2.4);
    var overshoot = p > 0.72 ? Math.sin((p - 0.72) / 0.28 * Math.PI) * 0.07 : 0;
    var mix = clamp(eased + overshoot, 0, 1);
    return [0, 1, 2].map(function (c) {
      return clamp(Math.round(REEL_WET[c] + (target[c] - REEL_WET[c]) * mix), 0, 255);
    });
  }

  function reelPhase(seconds, readSeconds) {
    var total = readSeconds || REEL_READ_SECONDS;
    if (seconds >= total) return { id: "frozen", label: "Frozen at read time" };
    if (seconds <= 4) return { id: "wet", label: "Wet pads" };
    if (seconds < total * 0.55) return { id: "developing", label: "Colour developing" };
    return { id: "settling", label: "Settling, read soon" };
  }

  function reactionReel(padColours, options) {
    var opts = options || {};
    var readSeconds = typeof opts.readSeconds === "number" && opts.readSeconds > 0
      ? opts.readSeconds : REEL_READ_SECONDS;
    var pads = {
      ph: sanitiseRgb(padColours && padColours.ph),
      chlorine: sanitiseRgb(padColours && padColours.chlorine)
    };
    var marks = [0, 10, 25, 40, readSeconds].filter(function (s, i, arr) {
      return s <= readSeconds && arr.indexOf(s) === i;
    });
    if (marks[marks.length - 1] !== readSeconds) marks.push(readSeconds);
    return {
      readSeconds: readSeconds,
      disclaimer: REEL_DISCLAIMER,
      sample: !!opts.sample,
      pads: pads,
      keyframes: marks.map(function (seconds) {
        var progress = readSeconds ? seconds / readSeconds : 1;
        return {
          seconds: seconds,
          progress: Math.round(progress * 1000) / 1000,
          phase: reelPhase(seconds, readSeconds),
          ph: reelColourAt(pads.ph, progress),
          chlorine: reelColourAt(pads.chlorine, progress)
        };
      })
    };
  }

  function reelFrameAt(reel, seconds) {
    var total = reel && reel.readSeconds ? reel.readSeconds : REEL_READ_SECONDS;
    var at = clamp(Number(seconds) || 0, 0, total);
    var progress = total ? at / total : 1;
    return {
      seconds: Math.round(at * 10) / 10,
      progress: Math.round(progress * 1000) / 1000,
      phase: reelPhase(at, total),
      frozen: at >= total,
      ph: reelColourAt(reel && reel.pads ? reel.pads.ph : null, progress),
      chlorine: reelColourAt(reel && reel.pads ? reel.pads.chlorine : null, progress)
    };
  }

  /* ---------- Invisible Glass X-Ray Reveal ----------
     The glass looks clear until the reveal. Only the two things this
     strip actually screens become visible: pH and free chlorine.
     Filament colour and density follow each pad status. Nothing here
     claims hardness, nitrate, bacteria or any other unseen reading. */
  var XRAY_DISCLAIMER =
    "X-Ray Reveal is a visualization of the pH and free chlorine screening only. It does not show hardness, nitrate, bacteria, viruses, lead or other chemicals. Screening, not a lab test, and confirm important results with laboratory testing.";
  var XRAY_COLOURS = {
    good: "#1d9d6c", caution: "#e08a00", poor: "#d92d20", unclear: "#8aa39b"
  };

  function phStatus(ph, unclear) {
    if (unclear || !isFinite(Number(ph))) return "unclear";
    ph = Number(ph);
    if (ph < 5.5 || ph > 9.0) return "poor";
    if (ph < 6.5 || ph > 8.5) return "caution";
    return "good";
  }
  function chlorineStatus(chlorine, unclear) {
    if (unclear || !isFinite(Number(chlorine))) return "unclear";
    chlorine = Number(chlorine);
    if (chlorine > 5) return "poor";
    if (chlorine < 0.2 || chlorine > 1.5) return "caution";
    return "good";
  }
  function xrayIntensity(kind, value, status) {
    if (status === "unclear") return 0.18;
    var v = Number(value);
    var deviation = kind === "ph"
      ? Math.max(0, 6.5 - v, v - 8.5)
      : Math.max(0, 0.2 - v, v - 1.5);
    var scale = kind === "ph" ? 2.2 : 4.5;
    return Math.round(clamp(0.34 + deviation / scale, 0.34, 1) * 1000) / 1000;
  }
  function xrayFilament(kind, label, value, unit, status, note) {
    var intensity = xrayIntensity(kind, value, status);
    return {
      id: kind,
      label: label,
      value: status === "unclear" ? null : Math.round(Number(value) * 10) / 10,
      unit: unit,
      status: status,
      colour: XRAY_COLOURS[status],
      intensity: intensity,
      strands: status === "unclear" ? 4 : Math.round(7 + intensity * 11),
      note: note
    };
  }
  function glassReveal(input) {
    var data = input || {};
    var v = data.verdict || {};
    var unclear = v.severity === "unclear";
    var ph = Number(data.ph), chlorine = Number(data.chlorine);
    var filaments = [
      xrayFilament("ph", "pH", ph, "", phStatus(ph, unclear),
        unclear ? "Not read. The photo was not clear enough." :
          ph < 6.5 ? "Below the usual 6.5 to 8.5 strip range." :
          ph > 8.5 ? "Above the usual 6.5 to 8.5 strip range." :
          "Inside the usual 6.5 to 8.5 strip range."),
      xrayFilament("chlorine", "Free chlorine", chlorine, "mg/L", chlorineStatus(chlorine, unclear),
        unclear ? "Not read. The photo was not clear enough." :
          chlorine < 0.2 ? "No chlorine residual detected." :
          chlorine > 1.5 ? "Higher than a normal treated water level." :
          "In the range expected for treated water.")
    ];
    return {
      title: "Invisible Glass X-Ray Reveal",
      prompt: "The glass looks clear. Tap Reveal to see what the strip screened.",
      filaments: filaments,
      verdict: {
        severity: v.severity || "unclear",
        statusLabel: v.statusLabel || "Do not rely on this result",
        action: v.action || "Retake the photo in bright, even light."
      },
      disclaimer: XRAY_DISCLAIMER
    };
  }

  /* ---------- Welltone Waterprint ----------
     A short sound signature from the same two readings. pH sets the
     opening pitch, chlorine answers, and the verdict chooses whether
     the last notes rise, hold, fall or stay muted. It is a memory aid,
     not another measurement. Bars carry the same shape without sound. */
  function toneFrequency(value, min, max, low, high) {
    var t = clamp((Number(value) - min) / (max - min), 0, 1);
    if (!isFinite(t)) t = 0.5;
    return Math.round(low * Math.pow(high / low, t));
  }
  function welltone(input) {
    var data = input || {};
    var v = data.verdict || {};
    var severity = v.severity || "unclear";
    var phFreq = toneFrequency(data.ph, 5, 9, 262, 523);
    var chlorineFreq = toneFrequency(data.chlorine, 0, 3, 330, 660);
    var endings = {
      good: [1.25, 1.5],
      caution: [1, 0.94],
      poor: [0.89, 0.75],
      unclear: [0.82, 0.82]
    };
    var end = endings[severity] || endings.unclear;
    var raw = [
      { label: "pH", frequency: phFreq, start: 0, duration: 0.42 },
      { label: "Free chlorine", frequency: chlorineFreq, start: 0.34, duration: 0.42 },
      { label: "Verdict", frequency: Math.round(phFreq * end[0]), start: 0.72, duration: 0.4 },
      { label: "Next step", frequency: Math.round(phFreq * end[1]), start: 1.08, duration: 0.62 }
    ];
    var notes = raw.map(function (note) {
      var frequency = clamp(note.frequency, 160, 880);
      return {
        label: note.label,
        frequency: frequency,
        start: note.start,
        duration: note.duration,
        type: severity === "unclear" ? "triangle" : "sine",
        gain: severity === "unclear" ? 0.08 : 0.14,
        bar: Math.round(clamp((frequency - 160) / 720, 0.12, 1) * 1000) / 1000
      };
    });
    return {
      name: "Welltone Waterprint",
      severity: severity,
      notes: notes,
      duration: 1.78,
      description: severity === "good" ? "Two clear notes, then a rising finish." :
        severity === "caution" ? "Two notes, then a held warning finish." :
        severity === "poor" ? "Two notes, then a falling warning finish." :
        "Muted notes. The photo needs a retake before any verdict.",
      disclaimer: "Sound signature only. It repeats the screening result in tone and does not measure anything new."
    };
  }


  /* ---------- Proof Thread ----------
     Winner pattern, made original for ClearWell: do not ask people to
     trust a verdict. Show the thread that produced it. Each knot names
     the evidence used, what is still missing, and who owns the next
     step. The receipt code is a deterministic local fingerprint of the
     recorded screening fields. It helps spot a changed copy. It is not
     a blockchain record, a lab certificate, or proof water is safe. */
  var PROOF_DISCLAIMER =
    "Proof Thread shows how this screening result was reached and what is still missing. The receipt code spots changed copies of these recorded fields. It is not a lab certificate and confirm important results with laboratory testing.";

  function proofFingerprint(text) {
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    var s = String(text || "");
    for (var i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (s.charCodeAt(i) + i), 0x85ebca6b) >>> 0;
      h2 ^= h2 >>> 13;
    }
    function part(n) {
      return ("0000" + (n >>> 0).toString(36).toUpperCase()).slice(-4);
    }
    return "CW-" + part(h1) + "-" + part(h2) + "-" + part(h1 ^ h2);
  }

  function proofThread(input) {
    var data = input || {};
    var reading = data.reading || data;
    var v = reading.verdict || data.verdict || {};
    var severity = v.severity || "unclear";
    var unclear = severity === "unclear";
    var confidence = Math.round(clamp(Number(reading.confidence) || 0, 0, 1) * 100);
    var calibration = Math.round(clamp(Number(reading.calibrationQuality) || 0, 0, 1) * 100);
    var area = String(data.area || "").trim();
    var sourceLabel = String(data.sourceLabel || data.source || "Strip photo").trim();
    var date = String(data.date || "").trim();
    var retest = data.countdown || v.retest || "Retest time not set";
    var canonical = [
      "clearwell-proof-v1", date, sourceLabel, area || "area-not-saved",
      unclear ? "ph-not-read" : Number(reading.ph).toFixed(1),
      unclear ? "chlorine-not-read" : Number(reading.chlorine).toFixed(1),
      confidence, calibration, severity, v.statusLabel || ""
    ].join("|");
    var code = proofFingerprint(canonical);
    var knots = [
      {
        id: "photo", label: "Photo evidence",
        state: unclear ? "gap" : "held",
        detail: unclear
          ? "The photo did not clear the confidence floor, so no verdict was invented."
          : sourceLabel + " was read on this device at " + confidence + "% photo confidence.",
        owner: unclear ? "You retake" : "ClearWell read"
      },
      {
        id: "calibration", label: "Light corrected",
        state: reading.anchor && reading.anchor.status === "fail" ? "gap" :
          calibration >= 55 ? "held" : "gap",
        detail: reading.anchor
          ? reading.anchor.label + " Lighting: " + reading.anchor.lighting +
            ". Card quality " + calibration + "%. " + reading.anchor.uncertainty.label
          : "Calibration card quality " + calibration + "%. Colour gains stayed inside safe limits.",
        owner: "ClearWell checked"
      },
      {
        id: "pads", label: "Two pads only",
        state: unclear ? "gap" : "held",
        detail: unclear
          ? "pH and free chlorine were not read from this photo."
          : "pH " + Number(reading.ph).toFixed(1) + " and free chlorine " +
            Number(reading.chlorine).toFixed(1) + " mg/L. Nothing else was measured.",
        owner: "Strip screened"
      },
      {
        id: "decision", label: "Decision rule",
        state: unclear ? "refused" : "held",
        detail: (v.statusLabel || "Do not rely on this result") + ". " + (v.reason || "The evidence was not strong enough."),
        owner: unclear ? "ClearWell refused" : "Rule applied"
      },
      {
        id: "memory", label: "Area memory",
        state: area ? "held" : "open",
        detail: area
          ? "Saved under " + area + " only. No exact home pin."
          : "Not saved yet. Add an area label so repeated warnings can become a pattern.",
        owner: area ? "Well Passport" : "You choose"
      },
      {
        id: "retest", label: "Next proof due",
        state: "open",
        detail: String(retest) + ". A repeat warning needs a certified lab test.",
        owner: "Household or caretaker"
      }
    ];
    return {
      name: "Proof Thread",
      code: code,
      canonical: canonical,
      severity: severity,
      statusLabel: v.statusLabel || "Do not rely on this result",
      knots: knots,
      held: knots.filter(function (k) { return k.state === "held"; }).length,
      gaps: knots.filter(function (k) { return k.state === "gap" || k.state === "refused"; }).length,
      open: knots.filter(function (k) { return k.state === "open"; }).length,
      disclaimer: PROOF_DISCLAIMER
    };
  }

  function verifyProofThread(input, code) {
    return proofThread(input).code === String(code || "").trim().toUpperCase();
  }

  function proofThreadText(input) {
    var proof = proofThread(input);
    var lines = ["ClearWell Proof Thread", "Receipt code: " + proof.code,
      "Result: " + proof.statusLabel];
    proof.knots.forEach(function (knot, index) {
      lines.push((index + 1) + ". " + knot.label + " [" + knot.state + "]: " +
        knot.detail + " Owner: " + knot.owner + ".");
    });
    lines.push("Limit: " + proof.disclaimer + " " + LIMIT_TEXT);
    return lines.join("\n");
  }


  /* Area labels only. Strip coordinate-like text a user may paste,
     so an alert or lab sheet never carries a precise location. */
  function sanitiseAreaLabel(label) {
    var text = String(label || "").trim().replace(/\s+/g, " ");
    text = text.replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, "").trim();
    text = text.replace(/\s{2,}/g, " ").replace(/^[,;:\s]+|[,;:\s]+$/g, "");
    return text.slice(0, 48);
  }

  /* ---------- Neighbour Alert slip ----------
     Winner pattern, made original for ClearWell: a result only helps
     the street if it can travel without the app. The slip turns one
     screening into copy ready plain text for SMS or WhatsApp, with a
     traffic light colour word, an area only location, the two pad
     readings, one safe next step, a retest date and the same Proof
     Thread receipt code. Treatment guidance stays general: boil,
     filter, use a treated source, or book a lab test. It makes no
     medical claim and never calls the water safe. */
  var ALERT_COLOURS = {
    good: { id: "green", label: "GREEN", hex: "#1d9d6c" },
    caution: { id: "yellow", label: "YELLOW", hex: "#e08a00" },
    poor: { id: "red", label: "RED", hex: "#d92d20" },
    unclear: { id: "grey", label: "GREY, NO VERDICT", hex: "#8aa39b" }
  };
  var ALERT_LIMIT =
    "Screening guidance. This strip checks pH and free chlorine only. It cannot detect bacteria, viruses, lead or many chemicals, so confirm important results with laboratory testing.";

  /* Guardrails: calm wording, clear thresholds, confirmation for
     RED, and an expiry so an old slip is not forwarded as news. */
  var ALERT_CALM =
    "Please stay calm. This is one strip screening, not a confirmed contamination result.";
  var ALERT_THRESHOLDS = {
    good: "GREEN means pH 6.5 to 8.5 and free chlorine 0.2 to 1.5 mg/L on this strip. It does not prove water is safe.",
    caution: "YELLOW means pH outside 6.5 to 8.5, or free chlorine below 0.2 or above 1.5 mg/L, without reaching RED. Treat, then retest.",
    poor: "RED means pH below 5.5 or above 9.0, or free chlorine above 5 mg/L on this strip.",
    unclear: "GREY means the photo or calibration anchors were not clear enough, so no verdict was given. Retake before deciding."
  };
  var ALERT_EXPIRY_HOURS = { unclear: 6, poor: 24, caution: 48, good: 168 };
  var ALERT_CONFIRM_RED =
    "Confirm before spreading widely: retest with a fresh strip, ask a neighbour or caretaker to check the same point, and book a certified lab test if RED repeats.";

  function alertDateLabel(iso, withTime) {
    var d = new Date(iso);
    if (!isFinite(d.getTime())) return "date not set";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var label = d.getUTCDate() + " " + months[d.getUTCMonth()] + " " + d.getUTCFullYear();
    if (!withTime) return label;
    var hh = ("0" + d.getUTCHours()).slice(-2);
    var mm = ("0" + d.getUTCMinutes()).slice(-2);
    return label + ", " + hh + ":" + mm + " UTC";
  }

  function alertGuidance(severity, ph, chlorine) {
    if (severity === "unclear") {
      return {
        nextStep: "Do not decide from this photo. Retake it in bright, even light. Use a known treated source meanwhile if you are unsure.",
        steps: [
          { id: "retake", label: "Retake", detail: "Bright, even light, strip flat beside the calibration card." },
          { id: "source", label: "Treated source", detail: "Use a known treated source while the result is unclear." },
          { id: "lab", label: "Lab test", detail: "Book a certified lab test if clear photos keep warning." }
        ]
      };
    }
    if (severity === "poor") {
      return {
        nextStep: "Do not drink this water yet. Use a treated source if you can and tell the caretaker or local authority. Boiling or filtering may not fix pH or chemical issues, so do not rely on them alone here. Retest with a fresh strip and book a certified lab test if it repeats.",
        steps: [
          { id: "confirm", label: "Confirm first", detail: "Retest with a fresh strip and ask a neighbour or caretaker to check the same point before spreading this widely." },
          { id: "source", label: "Treated source", detail: "Use a treated source until a retest and lab result say otherwise." },
          { id: "boil-filter", label: "Boil or filter", detail: "General steps only. They may not fix pH or chemical issues." },
          { id: "lab", label: "Lab test", detail: "A repeat warning needs a certified lab test." }
        ]
      };
    }
    if (severity === "caution") {
      var phOut = ph < 6.5 || ph > 8.5;
      return {
        nextStep: phOut
          ? "Boil or use a suitable filter before drinking where you can, store it in a clean covered container, then retest. Boiling or filtering may not correct pH, so book a certified lab test if the warning repeats."
          : "Boil or use a suitable filter before drinking where you can, store it in a clean covered container, then retest with a fresh strip. Book a certified lab test if the warning repeats.",
        steps: [
          { id: "boil", label: "Boil", detail: "Bring drinking water to a rolling boil where you can, then cool it covered." },
          { id: "filter", label: "Filter", detail: "Use a suitable filter as directed, and keep stored water covered." },
          { id: "lab", label: "Lab test", detail: "Repeated warnings should go to a certified lab." }
        ]
      };
    }
    return {
      nextStep: "Keep your normal safe storage and handling, with water covered and cups clean. Check again after heavy rain, repairs, or any change in taste or colour.",
      steps: [
        { id: "store", label: "Store covered", detail: "Clean, covered storage and clean cups, as usual." },
        { id: "retest", label: "Retest", detail: "Routine retest in one week, sooner after rain or repairs." },
        { id: "lab", label: "Lab test", detail: "Book a lab test if warnings start to repeat." }
      ]
    };
  }

  function neighbourAlert(input) {
    var data = input || {};
    var reading = data.reading || data;
    var v = reading.verdict || data.verdict || {};
    var severity = ALERT_COLOURS[v.severity] ? v.severity : "unclear";
    var unclear = severity === "unclear";
    var colour = ALERT_COLOURS[severity];
    var ph = unclear ? null : Math.round(Number(reading.ph) * 10) / 10;
    var chlorine = unclear ? null : Math.round(Number(reading.chlorine) * 10) / 10;
    var area = sanitiseAreaLabel(data.area);
    var rounded = null;
    if (data.location) rounded = roundLocation(Number(data.location.lat), Number(data.location.lng));
    else if (typeof data.lat === "number" && typeof data.lng === "number") {
      rounded = roundLocation(data.lat, data.lng);
    }
    var areaLabel = area || "Area not saved yet";
    var areaNote = rounded
      ? "about " + rounded.lat.toFixed(2) + ", " + rounded.lng.toFixed(2) + ", area only"
      : "area only, no exact home pin";
    var checkedAt = String(data.date || "").trim();
    var retestAt = data.retestAt || (checkedAt ? retestDue(severity, checkedAt) : null);
    var expiresAt = null;
    if (checkedAt && isFinite(new Date(checkedAt).getTime())) {
      expiresAt = new Date(new Date(checkedAt).getTime() +
        ALERT_EXPIRY_HOURS[severity] * 3600000).toISOString();
    }
    var guidance = alertGuidance(severity, ph, chlorine);
    var receiptCode = proofThread({
      reading: reading,
      sourceLabel: data.sourceLabel || data.source,
      area: area,
      date: checkedAt,
      countdown: data.countdown
    }).code;
    var lines = [
      "ClearWell Neighbour Alert [" + colour.label + "]",
      ALERT_CALM,
      "Area: " + areaLabel + " (" + areaNote + ")",
      "Checked: " + alertDateLabel(checkedAt, false),
      "Result: " + (v.statusLabel || "Do not rely on this result"),
      unclear
        ? "pH: not read. Free chlorine: not read."
        : "pH " + ph.toFixed(1) + " | Free chlorine " + chlorine.toFixed(1) + " mg/L",
      "What this colour means: " + ALERT_THRESHOLDS[severity],
      "Next: " + guidance.nextStep,
      severity === "poor" ? ALERT_CONFIRM_RED : null,
      "Retest by: " + alertDateLabel(retestAt, true),
      "Alert expires: " + alertDateLabel(expiresAt, true) +
        ". After expiry, do not forward this slip. Retest first.",
      "Receipt: " + receiptCode,
      "Limit: " + ALERT_LIMIT,
      "Please pass this to neighbours who use this water point."
    ].filter(Boolean);
    var text = lines.join("\n");
    return {
      name: "Neighbour Alert",
      severity: severity,
      colour: colour,
      statusLabel: v.statusLabel || "Do not rely on this result",
      area: areaLabel,
      areaSaved: !!area,
      areaNote: areaNote,
      roundedLocation: rounded,
      ph: ph,
      chlorine: chlorine,
      checkedAt: checkedAt || null,
      checkedLabel: alertDateLabel(checkedAt, false),
      retestAt: retestAt,
      retestLabel: alertDateLabel(retestAt, true),
      expiresAt: expiresAt,
      expiresLabel: alertDateLabel(expiresAt, true),
      calmNote: ALERT_CALM,
      thresholdNote: ALERT_THRESHOLDS[severity],
      confirmNote: severity === "poor" ? ALERT_CONFIRM_RED : "",
      nextStep: guidance.nextStep,
      guidance: guidance.steps,
      receiptCode: receiptCode,
      limit: ALERT_LIMIT,
      text: text,
      charCount: text.length
    };
  }

  function neighbourAlertText(input) {
    return neighbourAlert(input).text;
  }


  /* ---------- Lab handoff sheet ----------
     A screening result should hand over cleanly to the people who
     can actually test water. The sheet carries the two screened
     parameters with uncertainty, the Proof Thread receipt, a
     rounded area only, the screening limits, and the next step:
     a certified lab test. It never presents the strip as a lab
     result and never carries a precise location. */

  /* ---------- Structured lab handoff JSON and chain of custody ----------
     The text sheet is for a person. The JSON is for a lab system or a
     caretaker record: same screening fields, machine readable, with a
     chain of custody that names each hand the sample still has to pass
     through. Pending lab steps stay pending. Nothing here invents a
     lab receipt or a lab result. The checksum is a local fingerprint
     for spotting casual edits. It is not a cryptographic signature. */
  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) {
      return "[" + value.map(stableStringify).join(",") + "]";
    }
    return "{" + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ":" + stableStringify(value[key]);
    }).join(",") + "}";
  }

  function sanitiseCustodyText(text, fallback, maxLength) {
    var clean = String(text || "").trim().replace(/\s+/g, " ");
    clean = clean.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "");
    clean = clean.replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, "");
    clean = clean.replace(/\s{2,}/g, " ").trim();
    return (clean || fallback).slice(0, maxLength || 120);
  }

  function custodyEventHash(event) {
    var copy = {};
    Object.keys(event).forEach(function (key) {
      if (key !== "eventHash") copy[key] = event[key];
    });
    return proofFingerprint(stableStringify(copy));
  }

  function buildChainOfCustody(data, context) {
    var events = [
      {
        type: "screened",
        status: "complete",
        at: context.checkedAt || null,
        actorRole: sanitiseCustodyText(data.collectorRole, "Household or caretaker", 48),
        location: context.areaLabel,
        pipelineVersion: PIPELINE_SPEC.version,
        imageSha256: context.imageSha256 || null,
        note: "Strip screened for pH and free chlorine only. Screening guidance, confirm important results with laboratory testing."
      },
      {
        type: "handoff-prepared",
        status: "complete",
        at: sanitiseCustodyText(data.preparedAt, "", 40) || context.checkedAt || null,
        actorRole: "ClearWell on device",
        location: context.areaLabel,
        note: "Text sheet and structured JSON prepared with Proof Thread receipt " + context.receiptCode + "."
      }
    ];
    var extra = Array.isArray(data.custodyEvents) ? data.custodyEvents.slice(0, 8) : [];
    extra.forEach(function (event) {
      if (!event || typeof event !== "object") return;
      events.push({
        type: sanitiseCustodyText(event.type, "custody-note", 40),
        status: event.status === "complete" ? "complete" : "pending",
        at: sanitiseCustodyText(event.at, "", 40) || null,
        actorRole: sanitiseCustodyText(event.actorRole, "Not recorded", 48),
        location: sanitiseAreaLabel(event.location) || context.areaLabel,
        note: sanitiseCustodyText(event.note, "Custody note recorded.", 160)
      });
    });
    events.push(
      {
        type: "lab-received",
        status: "pending",
        at: null,
        actorRole: "Certified lab",
        location: "Lab to complete",
        note: "Lab records receipt time, lab name, sample identifier and condition on arrival. ClearWell does not fill this in.",
        fieldsToComplete: ["receivedAt", "labName", "sampleId", "conditionOnArrival"]
      },
      {
        type: "lab-result-linked",
        status: "pending",
        at: null,
        actorRole: "Certified lab",
        location: "Lab to complete",
        note: "Lab report is linked here when issued. The screening result does not replace the lab result.",
        fieldsToComplete: ["reportedAt", "labReportId", "resultSummary"]
      }
    );
    var previousHash = "GENESIS";
    return events.map(function (event, index) {
      var chained = Object.assign({ sequence: index + 1 }, event, {
        previousHash: previousHash
      });
      chained.eventHash = custodyEventHash(chained);
      previousHash = chained.eventHash;
      return chained;
    });
  }

  function labJsonChecksum(payload) {
    var copy = JSON.parse(JSON.stringify(payload));
    if (copy.integrity) copy.integrity.checksum = null;
    return "CHK-" + proofFingerprint(stableStringify(copy)).slice(3);
  }

  function verifyLabHandoffJson(payload) {
    if (!payload || typeof payload !== "object") return false;
    if (payload.schemaVersion !== "clearwell.lab-handoff/1.0") return false;
    if (payload.pipeline && payload.pipeline.version !== PIPELINE_SPEC.version) return false;
    if (payload.imageCustody && payload.imageCustody.sha256 !== null &&
        !/^[0-9a-f]{64}$/.test(payload.imageCustody.sha256)) return false;
    if (payload.imageCustody && payload.imageCustody.pipelineVersion !== PIPELINE_SPEC.version) return false;
    if (!payload.integrity || !payload.integrity.checksum) return false;
    if (labJsonChecksum(payload) !== payload.integrity.checksum) return false;
    var events = payload.chainOfCustody;
    if (!Array.isArray(events) || !events.length) return false;
    var previousHash = "GENESIS";
    for (var i = 0; i < events.length; i++) {
      if (events[i].sequence !== i + 1) return false;
      if (events[i].previousHash !== previousHash) return false;
      if (custodyEventHash(events[i]) !== events[i].eventHash) return false;
      previousHash = events[i].eventHash;
    }
    return true;
  }

  function labHandoff(input) {
    var data = input || {};
    var reading = data.reading || data;
    var v = reading.verdict || data.verdict || {};
    var severity = ALERT_COLOURS[v.severity] ? v.severity : "unclear";
    var unclear = severity === "unclear";
    var area = sanitiseAreaLabel(data.area);
    var rounded = null;
    if (data.location) rounded = roundLocation(Number(data.location.lat), Number(data.location.lng));
    else if (typeof data.lat === "number" && typeof data.lng === "number") {
      rounded = roundLocation(data.lat, data.lng);
    }
    var checkedAt = String(data.date || "").trim();
    var retestAt = data.retestAt || (checkedAt ? retestDue(severity, checkedAt) : null);
    var alert = neighbourAlert(data);
    var uncertainty = reading.uncertainty ||
      { label: "Uncertainty was not recorded for this check. Treat values as approximate." };
    var anchorLabel = reading.anchor
      ? reading.anchor.label + " Lighting: " + reading.anchor.lighting + "."
      : "Calibration anchor status was not recorded for this check.";
    var nextStep = unclear
      ? "Retake a clear strip photo first. If clear photos keep warning, book a certified lab test and give the lab this sheet."
      : severity === "good"
        ? "No urgent lab step from this strip alone. Book a certified lab test if warnings repeat, after flooding or repairs, or if taste, colour or smell changes."
        : "Book a certified lab test for this water point and give the lab this sheet. Ask the lab which microbiological and chemical tests fit this source, and follow their instructions for the sample bottle, timing and storage.";
    var areaLabel = area || "Area not saved yet";
    var imageCustody = imageCustodyRecord(data.imageCustody || reading.imageCustody || {});
    var qualityGate = reading.qualityGate || null;
    var cardGate = reading.cardGate || null;
    var custody = buildChainOfCustody(data, {
      checkedAt: checkedAt || null,
      areaLabel: areaLabel,
      receiptCode: alert.receiptCode,
      imageSha256: imageCustody.sha256
    });
    var structured = {
      schemaVersion: "clearwell.lab-handoff/1.0",
      documentType: "screening-lab-handoff",
      screeningOnly: true,
      notLabResult: true,
      neverProofSafe: true,
      sample: {
        sampleId: "CW-SAMPLE-" + alert.receiptCode.replace(/^CW-/, ""),
        checkedAt: checkedAt || null,
        area: areaLabel,
        roundedLocation: rounded,
        locationPrecision: "area only, about 1 km, no exact home pin",
        waterSource: String(data.sourceType || data.source || "Not recorded").slice(0, 48),
        stripSource: String(data.sourceLabel || "Strip photo").slice(0, 80)
      },
      screening: {
        statusLabel: v.statusLabel || "Do not rely on this result",
        severity: severity,
        colour: alert.colour.label,
        parameters: {
          ph: unclear ? null : {
            value: Math.round(Number(reading.ph) * 10) / 10,
            unit: "pH",
            usualStripRange: [6.5, 8.5]
          },
          freeChlorine: unclear ? null : {
            value: Math.round(Number(reading.chlorine) * 10) / 10,
            unit: "mg/L",
            treatedWaterResidualWindowMgL: [0.2, 1.5]
          }
        },
        screenedParameters: ["pH", "free chlorine"],
        uncertainty: uncertainty,
        photoConfidencePercent: Math.round(clamp(Number(reading.confidence) || 0, 0, 1) * 100),
        thresholdNote: ALERT_THRESHOLDS[severity],
        reason: v.reason || "Not recorded."
      },
      calibration: {
        specVersion: CALIBRATION_SPEC.version,
        anchorStatus: reading.anchor ? reading.anchor.status : "not-recorded",
        anchorLabel: anchorLabel,
        lighting: reading.anchor ? reading.anchor.lighting : null,
        targets: ANCHOR_TARGETS,
        observed: reading.anchor ? reading.anchor.observed : null,
        qualityPercent: Math.round(clamp(Number(reading.calibrationQuality) || 0, 0, 1) * 100)
      },
      pipeline: pipelineSpec(),
      imageCustody: imageCustody,
      inputQualityGate: qualityGate ? {
        version: qualityGate.version,
        status: qualityGate.status,
        label: qualityGate.label,
        checks: qualityGate.checks,
        notMeasured: qualityGate.notMeasured,
        tiltNote: qualityGate.tiltNote,
        primaryFailure: qualityGate.primaryFailure || null,
        actionPlan: qualityGate.actionPlan || [],
        retake: qualityGate.retake || null
      } : {
        version: INPUT_QUALITY_SPEC.version,
        status: "not-recorded",
        label: "Input quality gate result was not recorded for this check.",
        checks: [],
        notMeasured: ["exposure", "glare", "tilt-or-shadow-gradient", "blur-or-uneven-pads"],
        tiltNote: INPUT_QUALITY_SPEC.tiltNote
      },
      printedCardGate: cardGate ? {
        version: cardGate.version,
        status: cardGate.status,
        label: cardGate.label,
        sourceKind: cardGate.sourceKind,
        simulated: cardGate.simulated,
        sourceLabel: cardGate.sourceLabel,
        checks: cardGate.checks,
        notMeasured: cardGate.notMeasured,
        primaryFailure: cardGate.primaryFailure || null,
        actionPlan: cardGate.actionPlan || [],
        retake: cardGate.retake || null,
        clarity: cardGate.clarity
      } : {
        version: CARD_QUALITY_SPEC.version,
        status: "not-recorded",
        label: "Printed card gate result was not recorded for this check.",
        sourceKind: "not-recorded",
        simulated: false,
        checks: [],
        notMeasured: ["card-present", "corner-markers", "white-balance-patch", "scale-bar"],
        clarity: CARD_QUALITY_SPEC.clarity
      },
      reagentKinetics: reading.kinetics || kineticsGate(data.kinetics || { mode: "not-recorded" }),
      validation: {
        referenceSpecVersion: "clearwell-reference-benchmark/1.0",
        sensorVarianceVersion: "clearwell-sensor-variance/1.0",
        sensorVarianceReference: true,
        referenceOnly: true,
        physicalStripProtocolVersion: PHYSICAL_STRIP_PROTOCOL.version,
        physicalStripProtocolStatus: PHYSICAL_STRIP_PROTOCOL.status,
        groundTruthProtocolVersion: GROUND_TRUTH_PROTOCOL.version,
        groundTruthProtocolStatus: GROUND_TRUTH_PROTOCOL.status,
        fieldAccuracyClaimed: false,
        note: "Reference benchmark only. The physical strip protocol and ground truth matrix have not been run, so field accuracy validation on the roadmap."
      },
      proof: {
        receiptCode: alert.receiptCode,
        retestBy: retestAt || null,
        note: "Receipt code spots changed copies of the recorded screening fields. It is not a lab certificate."
      },
      limits: {
        text: ALERT_LIMIT,
        notTested: ["bacteria", "viruses", "lead", "nitrate", "hardness", "other chemicals"]
      },
      nextStep: nextStep,
      chainOfCustody: custody,
      printIntegrity: {
        page: PRINT_SPEC.page,
        marginMm: PRINT_SPEC.marginMm,
        scalePercent: PRINT_SPEC.scalePercent,
        receiptCode: alert.receiptCode,
        check: "Receipt code and integrity checksum on paper must match this JSON. If either is missing or different, treat the copy as altered and reprint it at 100 percent actual size."
      },
      integrity: {
        algorithm: "ClearWell local fingerprint checksum over stable JSON with integrity.checksum excluded. Tamper evident for casual edits, not a cryptographic signature.",
        checksum: null
      }
    };
    structured.integrity.checksum = labJsonChecksum(structured);
    var custodyLines = custody.map(function (event) {
      return event.sequence + ". " + event.type + " [" + event.status + "]" +
        (event.at ? " at " + event.at : "") + ". " + event.actorRole +
        ". " + event.note;
    });
    var lines = [
      "ClearWell lab handoff sheet",
      "Screening only. This sheet is not a lab result and confirm important results with laboratory testing.",
      "",
      "Checked: " + alertDateLabel(checkedAt, true),
      "Area: " + (area || "Area not saved yet") + " (" +
        (rounded ? "about " + rounded.lat.toFixed(2) + ", " + rounded.lng.toFixed(2) + ", area only, about 1 km" : "area only, no exact home pin") + ")",
      "Water source: " + String(data.sourceType || data.source || "Not recorded").slice(0, 48),
      "Strip source: " + String(data.sourceLabel || "Strip photo").slice(0, 80),
      "",
      "Screening result: " + (v.statusLabel || "Do not rely on this result") +
        " [" + alert.colour.label + "]",
      unclear ? "pH: not read" : "pH: " + Number(reading.ph).toFixed(1) +
        " (usual strip range 6.5 to 8.5)",
      unclear ? "Free chlorine: not read" : "Free chlorine: " +
        Number(reading.chlorine).toFixed(1) + " mg/L (treated water residual window 0.2 to 1.5 mg/L)",
      "Uncertainty: " + uncertainty.label,
      "Photo confidence: " + Math.round(clamp(Number(reading.confidence) || 0, 0, 1) * 100) + "%",
      "Calibration anchor: " + anchorLabel,
      "Input quality gate: " + (qualityGate
        ? qualityGate.label + " Checks: " + qualityGate.checks.map(function (c) {
            return c.label + " " + c.status;
          }).join(", ") + "." +
          (qualityGate.notMeasured.length
            ? " Not measured: " + qualityGate.notMeasured.join(", ") + "." : "")
        : "not recorded for this check."),
      "Printed card gate: " + (cardGate
        ? cardGate.label + " " + cardGate.sourceLabel + " Checks: " +
          cardGate.checks.map(function (c) { return c.label + " " + c.status; }).join(", ") + "." +
          (cardGate.primaryFailure
            ? " Card fix, " + cardGate.primaryFailure.fixTitle + ": " +
              cardGate.primaryFailure.fixSteps.join(" ")
            : "") + " " + cardGate.clarity
        : "not recorded for this check. No card claim is made."),
      qualityGate && qualityGate.primaryFailure
        ? "Quality gate fix, " + qualityGate.primaryFailure.fixTitle + ": " +
          qualityGate.primaryFailure.fixSteps.join(" ") +
          (qualityGate.primaryFailure.avoid ? " " + qualityGate.primaryFailure.avoid : "")
        : "Quality gate fix: none needed for input quality.",
      "Reagent kinetics: " + (reading.kinetics
        ? reading.kinetics.label + " Mode " + reading.kinetics.mode +
          ", bottle wait " + reading.kinetics.requiredSeconds + " seconds" +
          (reading.kinetics.elapsedSeconds === null ? "" :
            ", elapsed in app " + reading.kinetics.elapsedSeconds + " seconds") +
          ". " + reading.kinetics.clarity
        : "Timing not recorded for this check. No timing claim is made."),
      "Pipeline version: " + PIPELINE_SPEC.version,
      imageCustody.sha256
        ? "Image SHA-256: " + imageCustody.sha256 + " (" + imageCustody.hashedRepresentation +
          ", " + imageCustody.byteLength + " bytes, hashed on device, image not uploaded). The hash spots a changed image file. It does not prove time, place, strip authenticity, or that water is safe."
        : "Image SHA-256: not recorded for this check. No hash is invented here.",
      "Validation status: benchmarks (clearwell-reference-benchmark/1.0 and reference sensor variance clearwell-sensor-variance/1.0, sensor archetypes. Roadmap: real phones). Physical strip protocol " +
        PHYSICAL_STRIP_PROTOCOL.version + " is " + PHYSICAL_STRIP_PROTOCOL.status +
        " and ground truth matrix " + GROUND_TRUTH_PROTOCOL.version + " is " +
        GROUND_TRUTH_PROTOCOL.status + ", so field accuracy validation on the roadmap.",
      "What this colour means: " + ALERT_THRESHOLDS[severity],
      "Reason: " + (v.reason || "Not recorded."),
      "",
      "Proof Thread receipt code: " + alert.receiptCode,
      "Retest by: " + alertDateLabel(retestAt, true),
      "",
      "Limits: " + ALERT_LIMIT,
      "This strip screened pH and free chlorine only. It did not test for bacteria, viruses, lead, nitrate, hardness or other chemicals.",
      "",
      "Next step: " + nextStep,
      "",
      "Chain of custody:",
      custodyLines.join("\n"),
      "",
      "Structured JSON: clearwell.lab-handoff/1.0, with the same screening fields, calibration anchor, limits and chain of custody. Download the JSON file beside this sheet for lab systems.",
      "Integrity checksum: " + structured.integrity.checksum,
      "Print check: print at 100 percent actual size on A4. The receipt code and integrity checksum on paper must match the JSON. If either is missing or different, treat the copy as altered and reprint it. Keep this screening limit on the printed sheet.",
      severity === "poor" ? ALERT_CONFIRM_RED : null,
      "Please stay calm. One strip screening is a reason to confirm and test, not a confirmed contamination result."
    ].filter(function (line) { return line !== null; });
    var text = lines.join("\n");
    return {
      name: "Lab handoff sheet",
      severity: severity,
      colour: alert.colour,
      statusLabel: v.statusLabel || "Do not rely on this result",
      area: area || "Area not saved yet",
      areaSaved: !!area,
      roundedLocation: rounded,
      checkedAt: checkedAt || null,
      checkedLabel: alertDateLabel(checkedAt, true),
      retestAt: retestAt,
      retestLabel: alertDateLabel(retestAt, true),
      ph: unclear ? null : Math.round(Number(reading.ph) * 10) / 10,
      chlorine: unclear ? null : Math.round(Number(reading.chlorine) * 10) / 10,
      uncertainty: uncertainty,
      anchorLabel: anchorLabel,
      receiptCode: alert.receiptCode,
      nextStep: nextStep,
      limit: ALERT_LIMIT,
      chainOfCustody: custody,
      imageCustody: imageCustody,
      pipelineVersion: PIPELINE_SPEC.version,
      cardGate: cardGate,
      qualityGate: qualityGate,
      kinetics: structured.reagentKinetics,
      integrityChecksum: structured.integrity.checksum,
      json: structured,
      jsonText: JSON.stringify(structured, null, 2),
      jsonFileName: "clearwell-lab-handoff-" + alert.receiptCode.toLowerCase() + ".json",
      fileName: "clearwell-lab-handoff-" + alert.receiptCode.toLowerCase() + ".txt",
      text: text,
      charCount: text.length
    };
  }

  function labHandoffText(input) { return labHandoff(input).text; }
  function labHandoffJson(input) { return labHandoff(input).json; }
  function labHandoffJsonText(input) { return labHandoff(input).jsonText; }


  /* Super checks: glare median, duplicate consensus, strip expiry guard,
     and trend versus uncertainty. All screening only. */
  function medianOf(values) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  function multiFrameMedian(frames) {
    var clean = (frames || []).filter(function (f) {
      return Array.isArray(f) && f.length === 3 && f.every(function (v) { return Number.isFinite(v) && v >= 0 && v <= 255; });
    });
    if (clean.length < 3) return { ok: false, framesUsed: clean.length, reason: "Need at least 3 sampled frames. One photo can hide glare, so ClearWell will not fuse fewer.", limit: "Screening pH and free chlorine only, confirm important results with laboratory testing." };
    var median = [0, 1, 2].map(function (c) { return Math.round(medianOf(clean.map(function (f) { return f[c]; }))); });
    var distances = clean.map(function (f) { return colourDistance(f, median); });
    var glareFrames = distances.filter(function (d) { return d > 60; }).length;
    var spread = Math.round(Math.max.apply(null, distances) * 10) / 10;
    var stable = clean.length - glareFrames >= 3;
    return {
      ok: stable, framesUsed: clean.length, medianRgb: median,
      glareFramesRejected: glareFrames, maxDistanceFromMedian: spread,
      verdict: stable ? "Median colour kept. Glare frames were treated as outliers, not averaged into the pad." : "Too few stable frames after glare rejection. Retake in shade with the phone tilted slightly.",
      method: "Per channel temporal median across sampled frames. This demo fuses sampled RGB values. Roadmap: live video capture.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing."
    };
  }
  function duplicateConsensus(first, second) {
    if (!first || !second || !Number.isFinite(first.ph) || !Number.isFinite(second.ph) || !Number.isFinite(first.chlorine) || !Number.isFinite(second.chlorine)) {
      return { ok: false, decision: "incomplete", action: "Run two fresh strips from the same water point. One strip cannot confirm itself.", limit: "Screening guidance, confirm important results with laboratory testing." };
    }
    var phGap = Math.round(Math.abs(first.ph - second.ph) * 10) / 10;
    var clGap = Math.round(Math.abs(first.chlorine - second.chlorine) * 10) / 10;
    var rank = { good: 0, caution: 1, poor: 2, unclear: 3 };
    var worst = (rank[first.severity] || 0) >= (rank[second.severity] || 0) ? first.severity : second.severity;
    var agree = phGap <= 0.4 && clGap <= 0.5 && first.severity === second.severity;
    return {
      ok: agree, phGap: phGap, chlorineGapMgL: clGap, worstSeverityKept: worst,
      decision: agree ? "Strips agree" : "Strips disagree",
      action: agree ? "Keep the worse reading on the passport and follow its next step. Agreement raises confidence in the screening, not into a safety claim." : "Do not average the warning away. Run a third fresh strip. If it still disagrees, send a sample for lab testing.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing."
    };
  }
  function stripExpiryGuard(input) {
    input = input || {};
    var today = input.today ? new Date(input.today) : new Date();
    var expiry = input.expiryDate ? new Date(input.expiryDate) : null;
    var openedDays = Number.isFinite(input.openedDaysAgo) ? input.openedDaysAgo : null;
    var issues = [];
    if (!expiry || isNaN(expiry)) issues.push("No expiry date entered. Read it off the bottle before trusting a result.");
    else if (expiry < today) issues.push("Strip bottle is past its expiry date. Refuse the verdict and use a fresh bottle.");
    if (openedDays !== null && openedDays > 90) issues.push("Bottle opened more than 90 days ago in this guard. Check the bottle instruction. Humidity can weaken pads.");
    if (input.wetOrStained) issues.push("Pads look wet, stained or faded. Refuse the verdict and use a fresh strip.");
    var daysLeft = expiry && !isNaN(expiry) ? Math.ceil((expiry - today) / 86400000) : null;
    return {
      ok: issues.length === 0, daysToExpiry: daysLeft, issues: issues,
      action: issues.length ? issues[0] : "Bottle date and pad condition pass this guard. Still follow the bottle wait time and card gate.",
      note: "The 90 day opened check is a ClearWell guard prompt, not a manufacturer rule. The bottle instruction always wins.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing."
    };
  }
  function trendVsUncertainty(previous, current, uncertainty) {
    var u = Number.isFinite(uncertainty) ? Math.abs(uncertainty) : 0.2;
    if (!previous || !current || !Number.isFinite(previous.ph) || !Number.isFinite(current.ph)) {
      return { ok: false, label: "No trend yet", action: "Save a second check for the same water point before calling anything a trend.", limit: "Screening guidance, confirm important results with laboratory testing." };
    }
    var phChange = Math.round((current.ph - previous.ph) * 10) / 10;
    var clChange = Number.isFinite(previous.chlorine) && Number.isFinite(current.chlorine) ? Math.round((current.chlorine - previous.chlorine) * 10) / 10 : null;
    var beyondNoise = Math.abs(phChange) > u * 2 || (clChange !== null && Math.abs(clChange) > 0.5);
    return {
      ok: true, phChange: phChange, chlorineChangeMgL: clChange, uncertaintyUsed: u,
      label: beyondNoise ? "Change is larger than the stated uncertainty" : "Change sits inside the stated uncertainty",
      action: beyondNoise ? "Treat this as a real screening change. Follow the worse reading, retest on schedule, and escalate repeated warnings to a lab." : "Do not celebrate or panic over this move yet. Retest with a fresh strip in even light.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing."
    };
  }


  function retestSchedule(input) {
    input = input || {};
    var status = String(input.status || "").toLowerCase();
    var repeats = Math.max(0, Math.floor(Number(input.repeatedWarnings) || 0));
    var last = input.lastCheckISO ? new Date(input.lastCheckISO) : new Date();
    if (isNaN(last)) last = new Date();
    var days, urgency, reason;
    if (status === "poor" || status === "red" || status === "do-not-rely") {
      days = repeats >= 2 ? 1 : 2; urgency = "high";
      reason = repeats >= 2 ? "Repeated warnings. Retest tomorrow and send a sample to a certified lab. Do not wait for the strip to agree with itself."
        : "Poor screening result. Treat or switch source as advised, then retest in 2 days.";
    } else if (status === "caution" || status === "amber") {
      days = 7; urgency = "medium"; reason = "Caution result. Retest within a week, sooner after rain, repairs or a change in taste or smell.";
    } else if (status === "unclear") {
      days = 0; urgency = "high"; reason = "Unclear reading. Retake today with a fresh strip in even light. An unclear photo is not a result.";
    } else {
      days = 30; urgency = "low"; reason = "Within strip range on this screening. Retest monthly, and sooner after rain, repairs or a change in taste or smell.";
    }
    var due = new Date(last.getTime() + days * 86400000);
    return { ok: true, status: status || "unknown", urgency: urgency, retestInDays: days,
      dueISO: due.toISOString().slice(0, 10), reason: reason,
      escalateToLab: repeats >= 2 && (status === "poor" || status === "red"),
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing." };
  }
  function stripCostPlanner(input) {
    input = input || {};
    var households = Math.floor(Number(input.households));
    var checks = Number(input.checksPerMonth);
    var stripCost = Number(input.stripCostNaira);
    var labCost = Number(input.labCostNaira);
    if (!isFinite(households) || households < 1 || !isFinite(checks) || checks <= 0 || !isFinite(stripCost) || stripCost < 0) {
      return { ok: false, note: "Enter households, checks per month and your local strip cost. ClearWell invents no prices." };
    }
    var monthlyStrips = households * checks;
    var monthlyCost = Math.round(monthlyStrips * stripCost);
    var out = { ok: true, households: households, checksPerMonth: checks, stripsPerMonth: monthlyStrips,
      monthlyCostNaira: monthlyCost, perHouseholdMonthlyNaira: Math.round(monthlyCost / households),
      pooledShareNote: "One shared bottle across " + households + " households keeps the per home share at the figure above, if strips stay dry and in date.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing. A strip never replaces a lab test after repeated warnings." };
    if (isFinite(labCost) && labCost > 0) {
      out.labTestsCoveredByOneMonthOfStrips = Math.floor(monthlyCost / labCost);
      out.labNote = "At your entered lab price, one month of community screening costs about the same as " + out.labTestsCoveredByOneMonthOfStrips + " lab test" + (out.labTestsCoveredByOneMonthOfStrips === 1 ? "" : "s") + ". Screening finds where to spend the lab money first.";
    }
    return out;
  }
  function uncertaintyBand(input) {
    input = input || {};
    var ph = Number(input.ph), cl = Number(input.chlorine), conf = Number(input.confidence);
    if (!isFinite(ph) || !isFinite(cl)) return { ok: false, note: "No reading yet, so no band. Take a clear strip photo first.", limit: "Screening guidance, confirm important results with laboratory testing." };
    var c = isFinite(conf) ? Math.max(0, Math.min(100, conf)) : 70;
    var phHalf = c >= 85 ? 0.2 : c >= 65 ? 0.4 : 0.7;
    var clHalf = c >= 85 ? 0.2 : c >= 65 ? 0.4 : 0.8;
    return { ok: true, confidence: c,
      phBand: [Math.round((ph - phHalf) * 10) / 10, Math.round((ph + phHalf) * 10) / 10],
      chlorineBandMgL: [Math.max(0, Math.round((cl - clHalf) * 10) / 10), Math.round((cl + clHalf) * 10) / 10],
      label: "Read it as a band, not a point. Lower confidence widens the band instead of hiding behind one number.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing." };
  }

  /* Manual fallback: values typed from the bottle chart when a photo
     fails or is refused. Typed values are not verified by ClearWell,
     so the interval is wider and the method stays labelled manual. */
  function manualReading(input) {
    input = input || {};
    var ph = Number(input.ph), chlorine = Number(input.chlorine);
    if (input.ph === "" || input.ph === null || input.ph === undefined ||
        input.chlorine === "" || input.chlorine === null ||
        input.chlorine === undefined ||
        !isFinite(ph) || !isFinite(chlorine) || ph < 0 || ph > 14 ||
        chlorine < 0 || chlorine > 10) {
      return { ok: false,
        note: "Enter pH from 0 to 14 and free chlorine from 0 to 10 mg/L, read from the chart on your strip bottle at the bottle wait time.",
        limit: LIMIT_TEXT };
    }
    ph = Math.round(ph * 10) / 10;
    chlorine = Math.round(chlorine * 10) / 10;
    var reading = {
      ph: ph, chlorine: chlorine, confidence: 0.6, manual: true,
      method: "manual-entry",
      calibrationQuality: 0,
      anchor: null, cardGate: null, qualityGate: null, kinetics: null,
      uncertainty: { label: "Manual entry, wider interval. Typed values were not checked against a photo." },
      padColours: { ph: colourForValue(PH_SCALE, ph),
        chlorine: colourForValue(CHLORINE_SCALE, chlorine) },
      verdict: evaluate({ ph: ph, chlorine: chlorine, confidence: 0.6 })
    };
    reading.interval = confidenceInterval(reading);
    return { ok: true, reading: reading, limit: LIMIT_TEXT };
  }

  /* Confidence interval display. This is a screening uncertainty band
     around the strip reading, widened when confidence is low and wider
     again for manual entry. It is not a lab confidence interval from
     field trials, and it is labelled that way wherever it is shown. */
  function confidenceInterval(input) {
    input = input || {};
    var ph = Number(input.ph), chlorine = Number(input.chlorine);
    if (!isFinite(ph) || !isFinite(chlorine)) {
      return { ok: false, note: "No reading yet, so no interval is shown.",
        limit: LIMIT_TEXT };
    }
    var conf = isFinite(Number(input.confidence))
      ? Math.max(0, Math.min(100, Number(input.confidence) <= 1
          ? Number(input.confidence) * 100 : Number(input.confidence))) : 70;
    var manual = !!input.manual;
    var phHalf = manual ? 0.5 : conf >= 85 ? 0.2 : conf >= 65 ? 0.4 : 0.7;
    var clHalf = manual ? 0.5 : conf >= 85 ? 0.2 : conf >= 65 ? 0.4 : 0.8;
    function band(v, half, lo, hi) {
      return [Math.max(lo, Math.round((v - half) * 10) / 10),
              Math.min(hi, Math.round((v + half) * 10) / 10)];
    }
    return { ok: true, manual: manual, confidencePercent: Math.round(conf),
      phInterval: band(ph, phHalf, 0, 14),
      chlorineIntervalMgL: band(chlorine, clHalf, 0, 10),
      phHalfWidth: phHalf, chlorineHalfWidthMgL: clHalf,
      label: "Confidence interval display: a screening uncertainty band around the strip reading" +
        (manual ? ", widened because the values were typed by hand" :
          ", widened when photo confidence is lower") +
        ". It is not a lab confidence interval from field trials.",
      limit: "Screening pH and free chlorine only, confirm important results with laboratory testing." };
  }

  /* History export: whitelisted fields only, sample entries stay
     labelled sample, and the screening limit travels in both files. */
  function historyExport(entries, exportedAtISO) {
    var list = (Array.isArray(entries) ? entries : []).map(function (e) {
      e = e || {};
      return {
        date: e.date || null,
        kind: e.kind || "check",
        sample: !!e.sample,
        sampleLabel: e.sample ? "Sample data" : "Your check",
        sourceLabel: e.sourceLabel || "",
        area: e.area || null,
        severity: e.severity || null,
        statusLabel: e.statusLabel || "",
        ph: isFinite(Number(e.ph)) ? Number(e.ph) : null,
        chlorineMgL: isFinite(Number(e.chlorine)) ? Number(e.chlorine) : null,
        confidencePercent: isFinite(Number(e.confidencePercent))
          ? Number(e.confidencePercent) : null,
        phInterval: e.phInterval || null,
        chlorineIntervalMgL: e.chlorineIntervalMgL || null
      };
    });
    var payload = {
      schema: "clearwell.history/1.0",
      exportedAt: exportedAtISO || new Date().toISOString(),
      count: list.length,
      limit: "Screening guidance for pH and free chlorine. Confirm important results with laboratory testing. Example entries included.",
      entries: list
    };
    var lines = ["ClearWell history export",
      "Exported: " + payload.exportedAt,
      "Entries: " + list.length,
      "Limit: " + payload.limit, ""];
    if (!list.length) lines.push("No history entries on this device yet.");
    list.forEach(function (e, i) {
      lines.push((i + 1) + ". " + (e.date || "No date") + " | " + e.sampleLabel +
        " | " + (e.statusLabel || e.severity || "Screening result") +
        " | pH " + (e.ph === null ? "not read" : e.ph.toFixed(1)) +
        (e.phInterval ? " (interval " + e.phInterval[0].toFixed(1) + " to " + e.phInterval[1].toFixed(1) + ")" : "") +
        " | free chlorine " + (e.chlorineMgL === null ? "not read" : e.chlorineMgL.toFixed(1) + " mg/L") +
        (e.chlorineIntervalMgL ? " (interval " + e.chlorineIntervalMgL[0].toFixed(1) + " to " + e.chlorineIntervalMgL[1].toFixed(1) + " mg/L)" : "") +
        (e.area ? " | Area: " + e.area : "") +
        (e.sourceLabel ? " | " + e.sourceLabel : ""));
    });
    return { ok: true, count: list.length, payload: payload,
      jsonText: JSON.stringify(payload, null, 2) + "\n",
      text: lines.join("\n") + "\n", limit: payload.limit };
  }

  return {
    manualReading: manualReading,
    confidenceInterval: confidenceInterval,
    historyExport: historyExport,
    retestSchedule: retestSchedule,
    stripCostPlanner: stripCostPlanner,
    uncertaintyBand: uncertaintyBand,
    multiFrameMedian: multiFrameMedian,
    duplicateConsensus: duplicateConsensus,
    stripExpiryGuard: stripExpiryGuard,
    trendVsUncertainty: trendVsUncertainty,
    LIMIT_TEXT: LIMIT_TEXT,
    SCREENING_RANGES: SCREENING_RANGES,
    screeningRangePosition: screeningRangePosition,
    PH_SCALE: PH_SCALE,
    CHLORINE_SCALE: CHLORINE_SCALE,
    SCALES: SCALES,
    REGIONS: REGIONS,
    CARD_REGIONS: CARD_REGIONS,
    CARD_QUALITY_SPEC: CARD_QUALITY_SPEC,
    cardQualitySpec: cardQualitySpec,
    cardQualityGate: cardQualityGate,
    CONFIDENCE_FLOOR: CONFIDENCE_FLOOR,
    colourDistance: colourDistance,
    colourForValue: colourForValue,
    matchColour: matchColour,
    calibrate: calibrate,
    ANCHOR_TARGETS: ANCHOR_TARGETS,
    anchorCheck: anchorCheck,
    PIPELINE_SPEC: PIPELINE_SPEC,
    pipelineSpec: pipelineSpec,
    INPUT_QUALITY_SPEC: INPUT_QUALITY_SPEC,
    inputQualitySpec: inputQualitySpec,
    inputQualityGate: inputQualityGate,
    sha256Hex: sha256Hex,
    imageCustodyRecord: imageCustodyRecord,
    verifyImageCustody: verifyImageCustody,
    referenceSpec: referenceSpec,
    PHYSICAL_STRIP_PROTOCOL: PHYSICAL_STRIP_PROTOCOL,
    physicalStripProtocol: physicalStripProtocol,
    KINETICS_SPEC: KINETICS_SPEC,
    kineticsSpec: kineticsSpec,
    kineticsGate: kineticsGate,
    GROUND_TRUTH_PROTOCOL: GROUND_TRUTH_PROTOCOL,
    groundTruthProtocol: groundTruthProtocol,
    sanitiseAreaLabel: sanitiseAreaLabel,
    evaluate: evaluate,
    readStrip: readStrip,
    roundLocation: roundLocation,
    normaliseArea: normaliseArea,
    findHotspots: findHotspots,
    retestDue: retestDue,
    countdownLabel: countdownLabel,
    passportFor: passportFor,
    passportAreas: passportAreas,
    voiceScript: voiceScript,
    warningCardText: warningCardText,
    REEL_READ_SECONDS: REEL_READ_SECONDS,
    REEL_DISCLAIMER: REEL_DISCLAIMER,
    reelColourAt: reelColourAt,
    reelPhase: reelPhase,
    reactionReel: reactionReel,
    reelFrameAt: reelFrameAt,
    XRAY_DISCLAIMER: XRAY_DISCLAIMER,
    glassReveal: glassReveal,
    welltone: welltone,
    PROOF_DISCLAIMER: PROOF_DISCLAIMER,
    proofFingerprint: proofFingerprint,
    proofThread: proofThread,
    verifyProofThread: verifyProofThread,
    proofThreadText: proofThreadText,
    ALERT_LIMIT: ALERT_LIMIT,
    neighbourAlert: neighbourAlert,
    neighbourAlertText: neighbourAlertText,
    ALERT_THRESHOLDS: ALERT_THRESHOLDS,
    ALERT_EXPIRY_HOURS: ALERT_EXPIRY_HOURS,
    CALIBRATION_SPEC: CALIBRATION_SPEC,
    calibrationSpec: calibrationSpec,
    PRINT_SPEC: PRINT_SPEC,
    printSpec: printSpec,
    srgbToLab: srgbToLab,
    deltaE2000Lab: deltaE2000Lab,
    deltaE: deltaE,
    BENCHMARK_ILLUMINANTS: BENCHMARK_ILLUMINANTS,
    BENCHMARK_LABEL: BENCHMARK_LABEL,
    referenceBenchmark: referenceBenchmark,
    SENSOR_LABEL: SENSOR_LABEL,
    SENSOR_DEVICES: SENSOR_DEVICES,
    SENSOR_LIGHTING: SENSOR_LIGHTING,
    sensorVarianceBenchmark: sensorVarianceBenchmark,
    labHandoff: labHandoff,
    labHandoffText: labHandoffText,
    labHandoffJson: labHandoffJson,
    labHandoffJsonText: labHandoffJsonText,
    verifyLabHandoffJson: verifyLabHandoffJson,
    stableStringify: stableStringify
  };
});
