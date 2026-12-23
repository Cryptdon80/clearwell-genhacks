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
    "Screening only. A strip cannot detect bacteria, viruses, lead or many chemicals, so this result is never proof that water is safe. Repeated warnings need a certified lab test.";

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
    version: "clearwell-calibration/1.0",
    purpose: "Reference anchors for lighting correction before pH and free chlorine pads are screened. Screening only, never proof that water is safe.",
    anchors: {
      white: { rgb: [245, 245, 245], hex: "#F5F5F5", patchMm: 24 },
      black: { rgb: [35, 35, 35], hex: "#232323", patchMm: 24 }
    },
    geometry: {
      frameRegions: REGIONS,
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
     Used by the synthetic benchmark to report how far pad colours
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

  /* ---------- Synthetic illuminant benchmark ----------
     Generated pad colours under generated lighting tints, read back
     through the same readStrip pipeline as a photo. This checks the
     software under controlled colour shifts. It is not field
     accuracy: no real strip, water, phone or lab result is involved,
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
    "Synthetic illuminant benchmark. Generated pad colours under generated lighting only. This is not field accuracy, not a lab result, and never proof that water is safe.";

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

  function syntheticBenchmark() {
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
      name: "Synthetic illuminant benchmark",
      synthetic: true,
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

    if (ph < 5.5) { serious = true; reasons.push("pH is well below the usual strip range, which can mean acidic water that damages pipes and tastes sharp"); }
    else if (ph < 6.5) { caution = true; reasons.push("pH is below the usual 6.5 to 8.5 strip range"); }
    else if (ph > 9.0) { serious = true; reasons.push("pH is well above the usual strip range"); }
    else if (ph > 8.5) { caution = true; reasons.push("pH is above the usual 6.5 to 8.5 strip range"); }

    if (chlorine > 5) { serious = true; reasons.push("chlorine is far above a normal treated water level"); }
    else if (chlorine > 1.5) { caution = true; reasons.push("chlorine is higher than a normal treated water level"); }
    else if (chlorine < 0.2) { caution = true; reasons.push("no chlorine residual was detected, so treated water may have lost its protection"); }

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
      reason: "pH and chlorine both sit inside the range these strips are made to screen.",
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
    if (anchor.status === "warn") confidence = Math.min(confidence, 0.82);
    if (anchor.status === "fail") confidence = Math.min(confidence, 0.34);
    confidence = Math.round(confidence * 1000) / 1000;

    var verdict = evaluate({
      ph: phMatch.value, chlorine: clMatch.value, confidence: confidence
    });
    if (anchor.status === "fail") {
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
    "X-Ray Reveal is a visualization of the pH and free chlorine screening only. It does not show hardness, nitrate, bacteria, viruses, lead or other chemicals. Screening, not a lab test, and never proof that water is safe.";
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
    "Proof Thread shows how this screening result was reached and what is still missing. The receipt code spots changed copies of these recorded fields. It is not a lab certificate and never proof that water is safe.";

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
    "Screening only. This strip checks pH and free chlorine only. It cannot detect bacteria, viruses, lead or many chemicals, so this alert is never proof that water is safe.";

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
        note: "Strip screened for pH and free chlorine only. Screening only, never proof that water is safe."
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
    var custody = buildChainOfCustody(data, {
      checkedAt: checkedAt || null,
      areaLabel: areaLabel,
      receiptCode: alert.receiptCode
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
      "Screening only. This sheet is not a lab result and never proof that water is safe.",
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

  return {
    LIMIT_TEXT: LIMIT_TEXT,
    PH_SCALE: PH_SCALE,
    CHLORINE_SCALE: CHLORINE_SCALE,
    SCALES: SCALES,
    REGIONS: REGIONS,
    CONFIDENCE_FLOOR: CONFIDENCE_FLOOR,
    colourDistance: colourDistance,
    colourForValue: colourForValue,
    matchColour: matchColour,
    calibrate: calibrate,
    ANCHOR_TARGETS: ANCHOR_TARGETS,
    anchorCheck: anchorCheck,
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
    syntheticBenchmark: syntheticBenchmark,
    labHandoff: labHandoff,
    labHandoffText: labHandoffText,
    labHandoffJson: labHandoffJson,
    labHandoffJsonText: labHandoffJsonText,
    verifyLabHandoffJson: verifyLabHandoffJson,
    stableStringify: stableStringify
  };
});
