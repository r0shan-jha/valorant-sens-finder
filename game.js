"use strict";

const GAP_MS = 1000;
const TARGET_TIMEOUT_MS = 3000;

const DRILLS = {
  warmup: { next: "flick", lengthMs: 10000, radius: 1.0, minDist: 10, maxDist: 35 },
  flick: { next: "micro", targets: 20, radius: 1.0, minDist: 10, maxDist: 35, refSeconds: 0.6 },
  micro: { next: "track", targets: 15, radius: 0.6, minDist: 2, maxDist: 6, refSeconds: 0.45 },
  track: { next: "done", lengthMs: 10000, radius: 1.5 }
};

// Drill logic for one block. Drawing happens in app.js.
function createBlock(sens, rng, startMs) {
  let phaseStart = startMs; // when the current phase began
  let shownAt = startMs;    // when the current click target appeared
  let times = [];           // times of the current click drill
  let path = null;          // movement of the tracking target
  let aimPath = [];         // where the view pointed since the click target appeared
  const records = [];       // one entry per finished click target, read by flicks.js
  let trackedUntil = 0;     // last moment counted in the tracking drill
  let onTargetMs = 0;
  const scores = { flick: 0, micro: 0, track: 0 };

  const block = {
    phase: "warmup",
    nextPhase: null,
    yaw: 0,
    pitch: 0,
    target: null,
    sens: sens,
    hits: 0,
    misses: 0,
    result: null,
    move: move,
    click: click,
    update: update
  };

  function isClickDrill() {
    return block.phase === "flick" || block.phase === "micro";
  }

  function placeTarget(atMs) {
    const drill = DRILLS[block.phase];
    const distance = drill.minDist + rng() * (drill.maxDist - drill.minDist);
    const side = rng() < 0.5 ? -1 : 1;
    const angle = toRad(-25 + rng() * 50);
    let pitchOffset = distance * Math.sin(angle);
    if (Math.abs(block.pitch + pitchOffset) > 20) pitchOffset = -pitchOffset;
    block.target = {
      yaw: block.yaw + side * distance * Math.cos(angle),
      pitch: clamp(block.pitch + pitchOffset, -20, 20),
      radius: drill.radius
    };
    shownAt = atMs;
    aimPath = [{ t: atMs, yaw: block.yaw, pitch: block.pitch }];
  }

  function sway(t) {
    return 12 * Math.sin(0.9 * t + path.p1) + 6 * Math.sin(2.1 * t + path.p2);
  }

  function moveTrackTarget(atMs) {
    const t = (atMs - phaseStart) / 1000;
    block.target = {
      yaw: path.yaw + sway(t) - sway(0),
      pitch: path.pitch + 2 * Math.sin(1.3 * t),
      radius: DRILLS.track.radius
    };
  }

  function startDrill(name, atMs) {
    block.phase = name;
    block.nextPhase = null;
    block.hits = 0;
    block.misses = 0;
    phaseStart = atMs;
    times = [];
    if (name === "track") {
      path = {
        p1: rng() * 2 * Math.PI,
        p2: rng() * 2 * Math.PI,
        yaw: block.yaw,
        pitch: clamp(block.pitch, -20, 20)
      };
      trackedUntil = atMs;
      onTargetMs = 0;
      moveTrackTarget(atMs);
    } else {
      placeTarget(atMs);
    }
  }

  function endDrill(atMs) {
    const drill = DRILLS[block.phase];
    if (isClickDrill()) {
      scores[block.phase] = clickDrillScore(times, block.misses, drill.refSeconds);
    }
    block.target = null;
    phaseStart = atMs;
    if (block.phase === "track") {
      scores.track = clamp(trackingScore(onTargetMs, drill.lengthMs), 0, 100);
      block.phase = "done";
      block.result = {
        flick: scores.flick,
        micro: scores.micro,
        track: scores.track,
        records: records,
        score: clamp(blockScore(scores.flick, scores.micro, scores.track), 0, 100)
      };
    } else {
      block.phase = "gap";
      block.nextPhase = drill.next;
    }
  }

  // Records one finished target of a click drill, then shows the next or ends the drill.
  function finishTarget(timeMs, atMs, hit) {
    records.push({
      drill: block.phase,
      sens: block.sens,
      target: block.target,
      shownAt: shownAt,
      endMs: atMs,
      hit: hit,
      path: aimPath
    });
    times.push(timeMs);
    if (times.length >= DRILLS[block.phase].targets) endDrill(atMs);
    else placeTarget(atMs);
  }

  function move(dx, dy, atMs) {
    const step = degreesPerCount(block.sens);
    block.yaw += dx * step;
    block.pitch = clamp(block.pitch - dy * step, -89, 89);
    if (isClickDrill()) {
      // An event can be stamped just before the click that placed the target.
      const last = aimPath[aimPath.length - 1];
      aimPath.push({ t: Math.max(last.t, atMs), yaw: block.yaw, pitch: block.pitch });
    }
  }

  function click(nowMs) {
    update(nowMs);
    if (block.phase !== "warmup" && !isClickDrill()) return;
    const target = block.target;
    if (angleBetween(block.yaw, block.pitch, target.yaw, target.pitch) > target.radius) {
      block.misses++;
      return;
    }
    block.hits++;
    if (block.phase === "warmup") placeTarget(nowMs);
    else finishTarget(nowMs - shownAt, nowMs, true);
  }

  // Each pass handles one event at the moment it was due, until none is left.
  function update(nowMs) {
    while (block.phase !== "done") {
      if (block.phase === "gap") {
        const gapEnd = phaseStart + GAP_MS;
        if (nowMs < gapEnd) return;
        startDrill(block.nextPhase, gapEnd);
      } else if (isClickDrill()) {
        const timeout = shownAt + TARGET_TIMEOUT_MS;
        if (nowMs < timeout) return;
        finishTarget(TARGET_TIMEOUT_MS, timeout, false);
      } else {
        const end = phaseStart + DRILLS[block.phase].lengthMs;
        if (block.phase === "track") countTracking(Math.min(nowMs, end));
        if (nowMs < end) return;
        endDrill(end);
      }
    }
  }

  function countTracking(atMs) {
    if (atMs <= trackedUntil) return;
    moveTrackTarget(atMs);
    const target = block.target;
    if (angleBetween(block.yaw, block.pitch, target.yaw, target.pitch) <= target.radius) {
      onTargetMs += atMs - trackedUntil;
    }
    trackedUntil = atMs;
  }

  placeTarget(startMs);
  return block;
}
