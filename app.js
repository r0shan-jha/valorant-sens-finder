"use strict";

const SETTINGS_KEY = "valorant-sens-finder.settings";
const FULL_BLOCKS = 16;
const QUICK_BLOCKS = 5;

const DRILL_TEXT = {
  flick: "Next: Flicks\nClick 20 targets as fast as you can without missing.",
  micro: "Next: Small corrections\nClick 15 small targets close to the crosshair.",
  track: "Next: Tracking\nKeep the crosshair on the moving target. No clicking."
};

window.app = {
  screen: "setup",
  settings: null,
  plan: [],
  blockIndex: 0,
  blocks: [],
  block: null,
  result: null
};

(function () {
  const app = window.app;
  const canvas = byId("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  let input = null;
  let frameRequest = null;
  let restarting = false;                  // the running block was thrown away
  let calibration = { yaw: 0, pitch: 0 };  // yaw is the total turn, never wrapped

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, text) {
    const element = byId(id);
    if (element.textContent !== text) element.textContent = text;
  }

  function showScreen(name) {
    app.screen = name;
    byId("screen-setup").hidden = name !== "setup";
    byId("screen-results").hidden = name !== "results";
    const inGame = name === "calibrate" || name === "ready" || name === "playing";
    byId("screen-game").hidden = !inGame;
    if (inGame && frameRequest === null) frameRequest = requestAnimationFrame(frame);
  }

  // Setup

  function readSettings() {
    const dpiText = byId("dpi").value.trim();
    const sensText = byId("sens").value.trim();
    return {
      dpi: dpiText === "" ? NaN : Number(dpiText),
      sens: sensText === "" ? NaN : Number(sensText),
      mode: byId("mode-quick").checked ? "quick" : "full"
    };
  }

  function validDpi(dpi) {
    return dpi >= 100 && dpi <= 32000;
  }

  function validSens(sens) {
    return sens >= 0.01 && sens <= 10;
  }

  function updateLiveText() {
    const s = readSettings();
    const valid = validDpi(s.dpi) && validSens(s.sens);
    setText("edpi", valid ? String(Number(edpi(s.dpi, s.sens).toFixed(2))) : "?");
    setText("cm360", valid ? cmPer360(s.dpi, s.sens).toFixed(2) + " cm" : "?");
  }

  // Returns true and stores the settings when the inputs are valid.
  function acceptSettings() {
    const s = readSettings();
    const problems = [];
    if (!validDpi(s.dpi)) problems.push("Enter a DPI from 100 to 32000.");
    if (!validSens(s.sens)) problems.push("Enter a sens from 0.01 to 10.");
    setText("setup-error", problems.join(" "));
    if (problems.length > 0) return false;
    app.settings = s;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch (error) {
      // Storage is full or blocked. The test still works.
    }
    return true;
  }

  function loadSettings() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    } catch (error) {
      return;
    }
    if (saved === null || typeof saved !== "object") return;
    const dpi = Number(saved.dpi);
    const sens = Number(saved.sens);
    if (!validDpi(dpi) || !validSens(sens)) return;
    const mode = saved.mode === "quick" ? "quick" : "full";
    app.settings = { dpi: dpi, sens: sens, mode: mode };
    byId("dpi").value = String(dpi);
    byId("sens").value = String(sens);
    byId("mode-" + mode).checked = true;
  }

  function goToSetup() {
    app.block = null;
    showScreen("setup");
    input.unlock();
    renderHistory();
    updateLiveText();
  }

  // Session

  function startSession() {
    if (!acceptSettings()) return;
    app.plan = planRoundOne(app.settings.mode, app.settings.sens, Math.random);
    app.blockIndex = 0;
    app.blocks = [];
    app.block = null;
    app.result = null;
    restarting = false;
    goToReady();
  }

  function goToReady() {
    showScreen("ready");
    updateGameText();
  }

  function startBlock() {
    restarting = false;
    app.block = createBlock(app.plan[app.blockIndex].sens, Math.random, performance.now());
    showScreen("playing");
    updateGameText();
  }

  function finishBlock() {
    const planned = app.plan[app.blockIndex];
    const r = app.block.result;
    app.blocks.push({
      round: planned.round,
      sens: planned.sens,
      score: r.score,
      flick: r.flick,
      micro: r.micro,
      track: r.track,
      records: r.records
    });
    app.block = null;
    app.blockIndex++;

    if (app.blockIndex >= app.plan.length) {
      const hasRoundTwo = app.plan.some(function (b) { return b.round === 2; });
      if (app.settings.mode !== "full" || hasRoundTwo) {
        finishSession();
        return;
      }
      const centre = roundTwoCentre(app.blocks, app.settings.sens);
      app.plan.push.apply(app.plan, planRoundTwo(centre, Math.random));
    }
    goToReady();
  }

  function finishSession() {
    const s = app.settings;
    app.result = recommend(app.blocks, s.sens, s.mode);
    saveToHistory({
      date: Date.now(),
      mode: s.mode,
      dpi: s.dpi,
      currentSens: s.sens,
      recommended: app.result.sens,
      confidence: app.result.confidence,
      rangeLow: app.result.rangeLow,
      rangeHigh: app.result.rangeHigh
    });
    // The screen changes first, so the lock change that follows is ignored.
    showScreen("results");
    input.unlock();
    renderResults(app.result, app.blocks, s);
    window.scrollTo(0, 0);
  }

  function startCalibration() {
    if (!acceptSettings()) return;
    calibration = { yaw: 0, pitch: 0 };
    showScreen("calibrate");
    updateGameText();
  }

  // Input

  function onMove(dx, dy, atMs) {
    if (app.screen === "playing" && app.block) {
      app.block.move(dx, dy, atMs);
    } else if (app.screen === "calibrate") {
      const step = degreesPerCount(app.settings.sens);
      calibration.yaw += dx * step;
      calibration.pitch = clamp(calibration.pitch - dy * step, -89, 89);
    }
  }

  function onShoot() {
    if (app.screen === "playing" && app.block) app.block.click(performance.now());
    else if (app.screen === "ready") startBlock();
    else if (app.screen === "calibrate") calibration = { yaw: 0, pitch: 0 };
  }

  function onLockChange(locked) {
    if (locked) {
      if (app.screen === "ready") startBlock();
      else if (app.screen === "setup" || app.screen === "results") input.unlock();
      return;
    }
    if (app.screen === "calibrate") {
      goToSetup();
    } else if (app.screen === "playing") {
      // A block that ended just before the lock was lost still counts.
      if (app.block && app.block.phase === "done") {
        finishBlock();
        return;
      }
      app.block = null;
      restarting = true;
      goToReady();
    }
  }

  // Game screen text

  function updateGameText() {
    let message = "";
    let progress = "Calibration";
    if (app.screen === "calibrate") {
      // Adding 0 turns "-0" into "0".
      const turned = (Number(calibration.yaw.toFixed(1)) + 0).toFixed(1);
      message = "Turned right: " + turned + " degrees\n" +
        "One full turn takes " + cmPer360(app.settings.dpi, app.settings.sens).toFixed(2) +
        " cm of mouse movement.\n" +
        (input.isLocked()
          ? "Click to set the angle to 0. Press Esc to go back."
          : "Click to lock the pointer, then turn until the orange line comes back to the centre.");
    } else {
      const total = app.settings.mode === "full" ? FULL_BLOCKS : QUICK_BLOCKS;
      progress = "Block " + (app.blockIndex + 1) + " of " + total;
      if (app.screen === "ready") {
        message = restarting
          ? "The pointer was released, so this block will restart from the beginning.\n" +
            "Click to start. If nothing happens, wait a second and click again."
          : "Click to start.\nEach block begins with a 10 second warm-up to get used to the feel. " +
            "Press Esc to pause or exit.";
      } else if (app.block && app.block.phase === "warmup") {
        message = "Warm-up: click the targets. This part is not scored.";
      } else if (app.block && app.block.phase === "gap") {
        message = DRILL_TEXT[app.block.nextPhase];
      }
    }
    setText("game-message", message);
    setText("game-progress", progress);
    byId("raw-warning").hidden = input.isRaw();
    // A locked pointer cannot reach the button. Esc releases it first.
    byId("exit-btn").hidden = input.isLocked();
  }

  // Drawing

  function frame() {
    frameRequest = null;
    if (app.screen === "playing" && app.block) {
      app.block.update(performance.now());
      if (app.block.phase === "done") finishBlock();
    }
    if (app.screen === "setup" || app.screen === "results") return;
    updateGameText();
    draw();
    if (frameRequest === null) frameRequest = requestAnimationFrame(frame);
  }

  function draw() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#11151b";
    ctx.fillRect(0, 0, width, height);

    let camera = { yaw: 0, pitch: 0 };
    if (app.screen === "calibrate") camera = calibration;
    else if (app.block) camera = app.block;

    drawGrid(camera, width, height);
    if (app.screen === "playing" && app.block && app.block.target) {
      drawTarget(app.block, width, height);
    }
    drawCrosshair(width / 2, height / 2);
  }

  // Lines every 10 degrees of yaw and pitch, fixed in the world.
  function drawGrid(camera, width, height) {
    // Looking level, only the yaws in front of the camera can be on screen.
    const reach = Math.abs(camera.pitch) < 35 ? 80 : 180;
    const centre = Math.round(camera.yaw / 10) * 10;
    const limit = 4 * Math.max(width, height);

    function trace(count, pointAt) {
      let last = null;
      for (let i = 0; i <= count; i++) {
        const angles = pointAt(i);
        const p = project(angles[0], angles[1], camera.yaw, camera.pitch, width, height);
        const usable = p.visible && Math.abs(p.x) < limit && Math.abs(p.y) < limit;
        if (usable && last) {
          ctx.moveTo(last.x, last.y);
          ctx.lineTo(p.x, p.y);
        }
        last = usable ? p : null;
      }
    }

    function meridian(yaw) {
      trace(32, function (i) { return [yaw, -80 + 5 * i]; });
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = "#29313c";
    ctx.beginPath();
    for (let yaw = centre - reach; yaw <= centre + reach; yaw += 10) meridian(yaw);
    for (let pitch = -80; pitch <= 80; pitch += 10) {
      if (pitch === 0) continue;
      trace(reach * 2 / 5, function (i) { return [centre - reach + 5 * i, pitch]; });
    }
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeStyle = "#3d4857";
    ctx.beginPath();
    trace(reach * 2 / 5, function (i) { return [centre - reach + 5 * i, 0]; });
    ctx.stroke();

    if (app.screen === "calibrate") {
      ctx.strokeStyle = "#ffa657";
      ctx.beginPath();
      meridian(0);
      ctx.stroke();
    }
  }

  function drawTarget(block, width, height) {
    const target = block.target;
    const p = project(target.yaw, target.pitch, block.yaw, block.pitch, width, height);
    if (!p.visible) return;
    const onTarget = block.phase === "track" &&
      angleBetween(block.yaw, block.pitch, target.yaw, target.pitch) <= target.radius;
    ctx.fillStyle = onTarget ? "#3fb950" : "#ff5a5f";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.focal * Math.tan(toRad(target.radius)), 0, 2 * Math.PI);
    ctx.fill();
  }

  function drawCrosshair(x, y) {
    // A dark outline keeps the crosshair readable on top of a target.
    for (const pass of [{ colour: "#000000", grow: 1 }, { colour: "#7dfcff", grow: 0 }]) {
      const g = pass.grow;
      ctx.fillStyle = pass.colour;
      ctx.fillRect(x - 8 - g, y - 1 - g, 5 + 2 * g, 2 + 2 * g);
      ctx.fillRect(x + 3 - g, y - 1 - g, 5 + 2 * g, 2 + 2 * g);
      ctx.fillRect(x - 1 - g, y - 8 - g, 2 + 2 * g, 5 + 2 * g);
      ctx.fillRect(x - 1 - g, y + 3 - g, 2 + 2 * g, 5 + 2 * g);
    }
  }

  // Wiring

  input = createInput(canvas, {
    onMove: onMove,
    onShoot: onShoot,
    onLockChange: onLockChange
  });

  // This listener is added after the one in input.js, so the click that asks
  // for the lock has already been checked for shots and cannot count as one.
  document.addEventListener("mousedown", function (event) {
    if (event.button !== 0 || event.target !== canvas || input.isLocked()) return;
    if (app.screen === "ready" || app.screen === "calibrate") input.lock();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && app.screen === "calibrate") goToSetup();
  });

  canvas.addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  window.addEventListener("resize", function () {
    if (app.screen === "results") {
      drawGraph(byId("graph"), app.blocks, app.result, app.settings.sens);
    }
  });

  byId("dpi").addEventListener("input", updateLiveText);
  byId("sens").addEventListener("input", updateLiveText);
  byId("start-btn").addEventListener("click", startSession);
  byId("calibrate-btn").addEventListener("click", startCalibration);
  byId("again-btn").addEventListener("click", goToSetup);
  byId("exit-btn").addEventListener("click", goToSetup);

  loadSettings();
  goToSetup();
})();
