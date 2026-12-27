"use strict";

function clickDrillScore(times, misses, refSeconds) {
  if (times.length === 0) return 0;
  let sumMs = 0;
  for (const t of times) sumMs += t;
  const eff = (sumMs / 1000 + 0.3 * misses) / times.length;
  return 100 * refSeconds / (refSeconds + eff);
}

function trackingScore(onTargetMs, totalMs) {
  return totalMs === 0 ? 0 : 100 * onTargetMs / totalMs;
}

function blockScore(flick, micro, track) {
  return 0.45 * flick + 0.35 * micro + 0.20 * track;
}

function curveValue(fit, x) {
  return fit.a * x * x + fit.b * x;
}

// Smallest and largest tested x, where x = ln(sens / currentSens).
function testedRange(blocks, currentSens) {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const block of blocks) {
    const x = Math.log(block.sens / currentSens);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  return { minX: minX, maxX: maxX };
}

// Least squares fit of score = a*x*x + b*x + c_round.
// Subtracting each round's means removes the round constants from the problem.
function fitCurve(blocks, currentSens) {
  if (new Set(blocks.map(function (b) { return b.sens; })).size < 3) return null;

  const rounds = new Map();
  for (const block of blocks) {
    const x = Math.log(block.sens / currentSens);
    if (!rounds.has(block.round)) rounds.set(block.round, []);
    rounds.get(block.round).push({ u: x * x, v: x, y: block.score });
  }

  const rows = [];
  for (const group of rounds.values()) {
    let mu = 0;
    let mv = 0;
    let my = 0;
    for (const r of group) {
      mu += r.u / group.length;
      mv += r.v / group.length;
      my += r.y / group.length;
    }
    for (const r of group) rows.push({ u: r.u - mu, v: r.v - mv, y: r.y - my });
  }

  let uu = 0;
  let uv = 0;
  let vv = 0;
  let uy = 0;
  let vy = 0;
  let sst = 0;
  for (const r of rows) {
    uu += r.u * r.u;
    uv += r.u * r.v;
    vv += r.v * r.v;
    uy += r.u * r.y;
    vy += r.v * r.y;
    sst += r.y * r.y;
  }

  // The tiny limits stand in for zero, because rounding leaves small remainders.
  const det = uu * vv - uv * uv;
  if (!(uu > 1e-20 && vv > 1e-20 && det > 1e-12 * uu * vv)) return null;
  const a = (uy * vv - vy * uv) / det;
  const b = (vy * uu - uy * uv) / det;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  let sse = 0;
  for (const r of rows) {
    const residual = r.y - a * r.u - b * r.v;
    sse += residual * residual;
  }

  const df = blocks.length - 2 - rounds.size;
  let p = 1;
  if (df > 0 && sst > 1e-18) {
    p = clamp(Math.pow(sse / sst, df / 2), 0, 1);
  }
  return { a: a, b: b, p: p };
}

function curvePeak(fit, minX, maxX) {
  if (fit.a < 0) {
    const vertex = -fit.b / (2 * fit.a);
    if (vertex >= minX && vertex <= maxX) return vertex;
  }
  return curveValue(fit, maxX) > curveValue(fit, minX) ? maxX : minX;
}

function recommend(blocks, currentSens, mode) {
  const fit = fitCurve(blocks, currentSens);
  const range = testedRange(blocks, currentSens);

  let confidence = "medium";
  if (fit === null || fit.p >= 0.2) confidence = "low";
  else if (fit.p < 0.05 && mode === "full") confidence = "high";

  if (confidence === "low") {
    const tested = blocks.length > 0
      ? blocks.map(function (b) { return b.sens; })
      : [currentSens];
    return {
      sens: roundSens(currentSens),
      confidence: confidence,
      tooClose: true,
      rangeLow: roundSens(Math.min.apply(null, tested)),
      rangeHigh: roundSens(Math.max.apply(null, tested)),
      gain: 0,
      atEdge: false,
      fit: fit
    };
  }

  const peak = curvePeak(fit, range.minX, range.maxX);
  const peakValue = curveValue(fit, peak);
  let low = peak;
  let high = peak;
  for (let i = 0; i <= 200; i++) {
    const x = range.minX + (range.maxX - range.minX) * i / 200;
    if (curveValue(fit, x) >= peakValue - 1) {
      low = Math.min(low, x);
      high = Math.max(high, x);
    }
  }

  return {
    sens: roundSens(currentSens * Math.exp(peak)),
    confidence: confidence,
    tooClose: false,
    rangeLow: roundSens(currentSens * Math.exp(low)),
    rangeHigh: roundSens(currentSens * Math.exp(high)),
    gain: peakValue,
    atEdge: peak - range.minX < 1e-9 || range.maxX - peak < 1e-9,
    fit: fit
  };
}
