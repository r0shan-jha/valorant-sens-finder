"use strict";

// Reads the mouse path of each click target. The path gives three moments:
// the start of the first fast movement, the end of it, and the hit.

const FLICK_STEP_MS = 5;
const FLICK_HALF_WINDOW_MS = 12.5;
const FLICK_IGNORE_MS = 80;      // movement this early belongs to the previous target
const FLICK_PAUSE_MS = 40;       // a longer gap between mouse events is a pause
const MIN_FLICKS = 40;           // fewest flicks for a verdict
const MIN_GROUP = 12;            // fewest flicks for a row or a comparison
const CLEAR_Z = 2.5;             // how far a difference must stand out from luck

// Returns a function that gives the position along and across the line to the target.
function flickPath(record) {
  const start = record.path[0];
  const scale = Math.cos(toRad(record.target.pitch));
  const dx = (record.target.yaw - start.yaw) * scale;
  const dy = record.target.pitch - start.pitch;
  const distance = Math.hypot(dx, dy);
  const knots = [];
  for (const s of record.path) {
    if (s.t > record.endMs) break;
    const x = (s.yaw - start.yaw) * scale;
    const y = s.pitch - start.pitch;
    const knot = {
      t: s.t - record.shownAt,
      along: (x * dx + y * dy) / distance,
      across: (y * dx - x * dy) / distance
    };
    const last = knots[knots.length - 1];
    // The mouse sends nothing while it rests, so hold the position until just before the next event.
    if (last && knot.t - last.t > FLICK_PAUSE_MS) {
      knots.push({ t: knot.t - 16, along: last.along, across: last.across });
    }
    knots.push(knot);
  }

  function at(t) {
    let lo = 0;
    let hi = knots.length - 1;
    if (t <= knots[0].t) return knots[0];
    if (t >= knots[hi].t) return knots[hi];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (knots[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = knots[lo];
    const b = knots[hi];
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
    return {
      along: a.along + (b.along - a.along) * f,
      across: a.across + (b.across - a.across) * f
    };
  }
  return { distance: distance, at: at };
}

// Returns null when the path has no clear first movement towards the target.
function analyseFlick(record) {
  const total = record.endMs - record.shownAt;
  const path = flickPath(record);
  const speeds = [];
  for (let t = FLICK_IGNORE_MS; t <= total; t += FLICK_STEP_MS) {
    const ahead = path.at(t + FLICK_HALF_WINDOW_MS).along;
    speeds.push((ahead - path.at(t - FLICK_HALF_WINDOW_MS).along) / (2 * FLICK_HALF_WINDOW_MS));
  }
  const fastest = speeds.reduce(function (a, b) { return Math.max(a, b); }, 0);
  // Slower than the full distance in 0.8 seconds is not a flick.
  if (fastest < path.distance / 800) return null;

  const first = speeds.findIndex(function (v) { return v >= 0.4 * fastest; });
  let onset = first;
  while (onset > 0 && speeds[onset - 1] >= 0.1 * fastest) onset--;

  // The movement ends when it almost stops, turns back, or slows and speeds up again.
  let peak = speeds[first];
  let slowest = first;
  let stop = -1;
  for (let i = first; i < speeds.length; i++) {
    const v = speeds[i];
    if (v > peak) {
      peak = v;
      slowest = i;
    }
    if (v < speeds[slowest]) slowest = i;
    if (v < 0.1 * peak) {
      stop = i;
      break;
    }
    if (speeds[slowest] < 0.35 * peak && v > speeds[slowest] + 0.15 * peak) {
      stop = slowest;
      break;
    }
  }

  const onsetMs = FLICK_IGNORE_MS + onset * FLICK_STEP_MS;
  const stopMs = stop < 0 ? total : FLICK_IGNORE_MS + stop * FLICK_STEP_MS;
  const landed = path.at(stopMs);
  const error = landed.along - path.distance; // above 0 is past the target
  const radius = record.target.radius;
  let landing = "on";
  if (Math.hypot(error, landed.across) > radius) {
    if (error > radius) landing = "past";
    else if (error < -radius) landing = "short";
    else landing = "side";
  }
  return {
    drill: record.drill,
    sens: record.sens,
    distance: path.distance,
    right: record.target.yaw > record.path[0].yaw,
    landing: landing,
    error: error,
    hit: record.hit,
    reactMs: onsetMs,
    flickMs: stopMs - onsetMs,
    correctMs: total - stopMs,
    totalMs: total
  };
}

function average(values) {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length === 0 ? 0 : sum / values.length;
}

function landingSummary(name, flicks) {
  function share(landing) {
    return flicks.filter(function (f) { return f.landing === landing; }).length / flicks.length;
  }
  function size(landing) {
    return Math.abs(average(flicks.filter(function (f) { return f.landing === landing; })
      .map(function (f) { return f.error; })));
  }
  return {
    name: name,
    count: flicks.length,
    past: share("past"),
    short: share("short"),
    side: share("side"),
    on: share("on"),
    pastBy: size("past"),
    shortBy: size("short"),
    error: average(flicks.map(function (f) { return f.error; }))
  };
}

// True when a landing is clearly more common in group a than in group b.
function clearlyMore(a, b, landing) {
  if (a.count < MIN_GROUP || b.count < MIN_GROUP) return false;
  const pooled = (a[landing] * a.count + b[landing] * b.count) / (a.count + b.count);
  const spread = Math.sqrt(pooled * (1 - pooled) * (1 / a.count + 1 / b.count));
  const gap = a[landing] - b[landing];
  return gap >= 0.15 && gap / spread > CLEAR_Z;
}

function percent(share) {
  return Math.round(100 * share) + "%";
}

function flickAdvice(all, groups, flicks) {
  if (all.count < MIN_FLICKS) {
    return ["There were too few readable flicks for advice. Run the full test."];
  }
  const past = all.past * all.count;
  const short = all.short * all.count;
  const lean = (past - short) / Math.sqrt(Math.max(1, past + short));
  let main = null;
  if (lean > CLEAR_Z && all.past >= 0.25) main = "past";
  else if (lean < -CLEAR_Z && all.short >= 0.25) main = "short";

  const advice = [];
  if (main === null) {
    if (all.on >= 0.6) {
      advice.push("Your first movement usually lands on the target. Work on speed next.");
    } else if (all.side >= 0.25 && all.side > all.past && all.side > all.short) {
      advice.push("Your flicks travel the right distance but land beside the target. " +
        "Practise diagonal flicks slowly, and move in one straight line.");
    } else {
      advice.push("You miss on both sides about equally, so there is no one habit to fix. " +
        "Flick a little slower until most first movements land on the target, then speed up.");
    }
  } else if (main === "past") {
    advice.push("When a flick misses, you mostly overflick. Start the flick at the same speed, but slow down earlier. " +
      "Stop on the target before you click.");
  } else {
    const missing = -average(flicks.map(function (f) { return f.error / f.distance; }));
    advice.push(missing < 0.1
      ? "When a flick misses, you mostly underflick, but by a small amount. Stopping slightly short and then " +
        "correcting is normal, so this is not urgent."
      : "When a flick misses, you mostly underflick. Commit to one full movement to the target, " +
        "in place of a short one and a correction. Use your arm for long flicks.");
  }

  if (main !== null) {
    const word = main === "past" ? "overflick" : "underflick";
    const fast = main === "past" ? groups.high : groups.low;
    const other = main === "past" ? groups.low : groups.high;
    if (clearlyMore(fast, other, main)) {
      advice.push("You " + word + " more at the " + (main === "past" ? "higher" : "lower") +
        " sensitivities (" + percent(fast[main]) + " against " + percent(other[main]) +
        "). That points to the sens more than to a habit.");
    } else if (fast.count >= MIN_GROUP && other.count >= MIN_GROUP) {
      advice.push("There is no clear difference between low and high sensitivities, " +
        "so this looks like a habit. Changing your sens may not fix it.");
    }
    const pairs = [
      [groups.left, groups.right, "to the left"], [groups.right, groups.left, "to the right"],
      [groups.near, groups.far, "on short flicks"], [groups.far, groups.near, "on long flicks"]
    ];
    for (const pair of pairs) {
      if (clearlyMore(pair[0], pair[1], main)) {
        advice.push("You " + word + " more " + pair[2] + " (" + percent(pair[0][main]) +
          " against " + percent(pair[1][main]) + "). Practise those first.");
      }
    }
  }
  return advice;
}

function assessFlicks(flicks, currentSens) {
  function group(name, test) {
    return landingSummary(name, flicks.filter(test));
  }
  const all = landingSummary("All flicks", flicks);
  const groups = {
    left: group("To the left", function (f) { return !f.right; }),
    right: group("To the right", function (f) { return f.right; }),
    near: group("Short, under 20 degrees", function (f) { return f.distance < 20; }),
    far: group("Long, 20 degrees or more", function (f) { return f.distance >= 20; }),
    low: group("Below your current sens", function (f) { return f.sens < currentSens * 0.95; }),
    high: group("Above your current sens", function (f) { return f.sens > currentSens * 1.05; })
  };
  return {
    all: all,
    rows: [all].concat(Object.values(groups)).filter(function (g) { return g.count >= MIN_GROUP; }),
    advice: flickAdvice(all, groups, flicks)
  };
}

function timeSummary(name, flicks) {
  function mean(key) {
    return average(flicks.map(function (f) { return f[key]; }));
  }
  return {
    name: name,
    count: flicks.length,
    react: mean("reactMs"),
    flick: mean("flickMs"),
    correct: mean("correctMs"),
    total: mean("totalMs")
  };
}

function timeAdvice(flick, flicks) {
  if (flick.count < MIN_FLICKS) return ["There were too few readable flicks for advice. Run the full test."];
  const parts = [
    { name: "Reacting", ms: flick.react, tip: "Keep your eyes on the whole screen, not on the crosshair, " +
      "and start to move as soon as a target appears. Screen and mouse delay are part of this time." },
    { name: "Flicking", ms: flick.flick, tip: "Make the first movement faster, as long as it still lands close to the target." },
    { name: "Correcting and clicking", ms: flick.correct, tip: "Land the first movement closer to the target, " +
      "and click as soon as the crosshair is on it." }
  ];
  parts.sort(function (a, b) { return b.ms - a.ms; });
  const advice = [parts[0].name + " takes the most time on flicks, " + Math.round(parts[0].ms) +
    " of " + Math.round(flick.total) + " ms. " + parts[0].tip];

  const on = flicks.filter(function (f) { return f.landing === "on"; });
  for (const kind of [["past", "Overflicks"], ["short", "Underflicks"]]) {
    const off = flicks.filter(function (f) { return f.landing === kind[0]; });
    if (on.length < MIN_GROUP || off.length < MIN_GROUP) continue;
    const cost = timeSummary("", off).total - timeSummary("", on).total;
    if (cost >= 20) {
      advice.push(kind[1] + " took " + Math.round(cost) + " ms longer to hit than flicks that landed on the target.");
    }
  }
  return advice;
}

// blocks[i].records holds the raw paths of one block.
function assessAim(blocks, currentSens) {
  const records = [].concat.apply([], blocks.map(function (b) { return b.records; }));
  const read = records.map(analyseFlick).filter(function (f) { return f !== null; });
  const flicks = read.filter(function (f) { return f.drill === "flick"; });
  const hits = read.filter(function (f) { return f.hit; });
  const flickHits = hits.filter(function (f) { return f.drill === "flick"; });
  const microHits = hits.filter(function (f) { return f.drill === "micro"; });
  const flickTime = timeSummary("Flicks", flickHits);
  return {
    flickTotal: records.filter(function (r) { return r.drill === "flick"; }).length,
    flicks: assessFlicks(flicks, currentSens),
    times: [flickTime, timeSummary("Small corrections", microHits)]
      .filter(function (t) { return t.count >= MIN_GROUP; }),
    timeAdvice: timeAdvice(flickTime, flickHits)
  };
}
