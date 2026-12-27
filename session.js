"use strict";

function roundOneSens(current) {
  return [0.71, 0.84, 1, 1.19, 1.41].map(function (factor) {
    return roundSens(current * factor);
  });
}

function shuffle(array, rng) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const held = out[i];
    out[i] = out[j];
    out[j] = held;
  }
  return out;
}

function planRoundOne(mode, current, rng) {
  const order = shuffle(roundOneSens(current), rng);
  // The reversed second half cancels steady improvement from practice.
  const all = mode === "full" ? order.concat(order.slice().reverse()) : order;
  return all.map(function (sens) { return { round: 1, sens: sens }; });
}

function roundTwoCentre(blocks, current) {
  const fit = fitCurve(blocks, current);
  if (fit === null) return roundSens(current);
  const range = testedRange(blocks, current);
  return roundSens(current * Math.exp(curvePeak(fit, range.minX, range.maxX)));
}

function planRoundTwo(centre, rng) {
  const values = [0.92, 1, 1.087].map(function (factor) {
    return roundSens(centre * factor);
  });
  const order = shuffle(values, rng);
  return order.concat(order.slice().reverse()).map(function (sens) {
    return { round: 2, sens: sens };
  });
}
