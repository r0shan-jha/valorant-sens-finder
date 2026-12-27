"use strict";

const HISTORY_KEY = "valorant-sens-finder.history";
const HISTORY_LIMIT = 50;

function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (!Array.isArray(list)) return [];
    return list.filter(function (entry) {
      return entry !== null && typeof entry === "object" && !Array.isArray(entry);
    }).slice(0, HISTORY_LIMIT);
  } catch (error) {
    return [];
  }
}

function saveToHistory(entry) {
  const list = [entry].concat(loadHistory()).slice(0, HISTORY_LIMIT);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch (error) {
    // Storage is full or blocked. The results screen still works.
  }
}

function addRow(parent, cellTag, values) {
  const row = document.createElement("tr");
  for (const value of values) {
    const cell = document.createElement(cellTag);
    cell.textContent = String(value);
    row.appendChild(cell);
  }
  parent.appendChild(row);
}

function fillTable(table, headings, rows) {
  table.textContent = "";
  const head = document.createElement("thead");
  addRow(head, "th", headings);
  const body = document.createElement("tbody");
  for (const row of rows) addRow(body, "td", row);
  table.appendChild(head);
  table.appendChild(body);
}

function renderHistory() {
  const box = document.getElementById("history");
  const list = loadHistory();
  box.textContent = "";
  if (list.length === 0) {
    box.textContent = "No finished tests yet.";
    return;
  }

  function show(value) {
    return value === undefined || value === null ? "?" : value;
  }
  const table = document.createElement("table");
  fillTable(table,
    ["Date", "Mode", "DPI", "Sens at the time", "Recommended", "Confidence", "Good range"],
    list.map(function (entry) {
      const date = new Date(entry.date);
      return [
        Number.isNaN(date.getTime()) ? "?" : date.toLocaleString(),
        show(entry.mode),
        show(entry.dpi),
        show(entry.currentSens),
        show(entry.recommended),
        show(entry.confidence),
        show(entry.rangeLow) + " to " + show(entry.rangeHigh)
      ];
    }));
  box.appendChild(table);
}

// Round tick values that cover lo to hi with about `count` steps.
function axisTicks(lo, hi, count) {
  const rough = (hi - lo) / count;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const factor = [1, 2, 5, 10].find(function (f) { return f * power >= rough; }) || 10;
  const step = factor * power;
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = [];
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) {
    ticks.push({ value: i * step, label: (i * step).toFixed(digits) });
  }
  return ticks;
}

function drawGraph(canvas, blocks, result, currentSens) {
  const width = canvas.clientWidth || 720;
  const height = canvas.clientHeight || 360;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#161b22";
  ctx.fillRect(0, 0, width, height);
  if (blocks.length === 0) return;

  const sensValues = blocks.map(function (b) { return b.sens; });
  const minSens = Math.min.apply(null, sensValues);
  const maxSens = Math.max.apply(null, sensValues);

  // The curve uses the average height of all blocks, because each round has its own constant.
  const curve = [];
  if (result.fit) {
    let offset = 0;
    for (const b of blocks) {
      offset += (b.score - curveValue(result.fit, Math.log(b.sens / currentSens))) / blocks.length;
    }
    for (let i = 0; i <= 100; i++) {
      const sens = minSens + (maxSens - minSens) * i / 100;
      curve.push({
        sens: sens,
        score: offset + curveValue(result.fit, Math.log(sens / currentSens))
      });
    }
  }

  const scores = blocks.concat(curve).map(function (point) { return point.score; });
  const padSens = (maxSens - minSens) * 0.06 || minSens * 0.1;
  const x0 = Math.min(minSens, result.sens) - padSens;
  const x1 = Math.max(maxSens, result.sens) + padSens;
  const lowest = Math.min.apply(null, scores);
  const highest = Math.max.apply(null, scores);
  const padScore = Math.max(1, (highest - lowest) * 0.12);
  const y0 = lowest - padScore;
  const y1 = highest + padScore;

  const box = { left: 60, right: width - 16, top: 46, bottom: height - 46 };
  function px(sens) {
    return box.left + (sens - x0) / (x1 - x0) * (box.right - box.left);
  }
  function py(score) {
    return box.bottom - (score - y0) / (y1 - y0) * (box.bottom - box.top);
  }
  function line(xa, ya, xb, yb) {
    ctx.beginPath();
    ctx.moveTo(xa, ya);
    ctx.lineTo(xb, yb);
    ctx.stroke();
  }

  ctx.font = "12px system-ui, sans-serif";
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#2b323c";
  ctx.fillStyle = "#aab4c0";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const tick of axisTicks(x0, x1, 7)) {
    line(px(tick.value), box.top, px(tick.value), box.bottom);
    ctx.fillText(tick.label, px(tick.value), box.bottom + 6);
  }
  ctx.fillText("Sensitivity", (box.left + box.right) / 2, box.bottom + 26);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const tick of axisTicks(y0, y1, 5)) {
    line(box.left, py(tick.value), box.right, py(tick.value));
    ctx.fillText(tick.label, box.left - 8, py(tick.value));
  }
  ctx.save();
  ctx.translate(14, (box.top + box.bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillText("Score", 0, 0);
  ctx.restore();
  ctx.strokeStyle = "#7d8794";
  ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);

  if (curve.length > 0) {
    ctx.strokeStyle = "#e6edf3";
    ctx.lineWidth = 2;
    ctx.beginPath();
    curve.forEach(function (point, i) {
      if (i === 0) ctx.moveTo(px(point.sens), py(point.score));
      else ctx.lineTo(px(point.sens), py(point.score));
    });
    ctx.stroke();
  }

  ctx.strokeStyle = "#3fb950";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  line(px(result.sens), box.top, px(result.sens), box.bottom);
  ctx.setLineDash([]);
  ctx.fillStyle = "#3fb950";
  ctx.textAlign = px(result.sens) > (box.left + box.right) / 2 ? "right" : "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("Recommended " + result.sens, px(result.sens), box.top - 4);

  function dot(x, y, round) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 2 * Math.PI);
    if (round === 1) {
      ctx.fillStyle = "#58a6ff";
      ctx.fill();
    } else {
      ctx.strokeStyle = "#ffa657";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }
  for (const b of blocks) dot(px(b.sens), py(b.score), b.round);

  const hasRoundTwo = blocks.some(function (b) { return b.round === 2; });
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  dot(box.left + 6, 14, 1);
  ctx.fillStyle = "#aab4c0";
  ctx.fillText("Round 1", box.left + 16, 14);
  if (hasRoundTwo) {
    dot(box.left + 86, 14, 2);
    ctx.fillStyle = "#aab4c0";
    ctx.fillText("Round 2", box.left + 96, 14);
  }
}

function resultMessage(result, settings) {
  const parts = [];
  if (result.tooClose) {
    parts.push("The scores are too close to call, so keep your current sens of " + result.sens + ".");
  } else {
    if (result.sens === roundSens(settings.sens)) {
      parts.push("Your current sens is already the best one in this test.");
    } else {
      parts.push("The fitted curve puts " + result.sens + " about " + result.gain.toFixed(1) +
        " points above your current sens of " + settings.sens + ".");
    }
    if (result.atEdge) {
      parts.push("The best value is at the end of the tested range, so the real best may be outside it. " +
        "Run the test again with " + result.sens + " as your current sens.");
    }
  }
  if (settings.mode === "quick") {
    parts.push("The full test gives a more reliable answer than the quick test.");
  }
  parts.push("People score better near the sens they are used to, so retest on another day before you switch.");
  return parts.join(" ");
}

function fillList(list, lines) {
  list.textContent = "";
  for (const line of lines) {
    const item = document.createElement("li");
    item.textContent = line;
    list.appendChild(item);
  }
}

function flickHeadline(all) {
  if (all.count === 0) return "No flick could be read.";
  let text = "You overflicked " + percent(all.past) + " of flicks";
  if (all.past >= 0.005) text += ", by " + all.pastBy.toFixed(1) + " degrees on average";
  text += ". You underflicked " + percent(all.short);
  if (all.short >= 0.005) text += ", by " + all.shortBy.toFixed(1) + " degrees on average";
  return text + ". " + percent(all.on) + " landed on the target.";
}

function renderFlicks(aim) {
  const flicks = aim.flicks;
  document.getElementById("flick-headline").textContent = flickHeadline(flicks.all);
  fillList(document.getElementById("flick-advice"), flicks.advice);
  fillTable(document.getElementById("flick-table"),
    ["Group", "Flicks", "Overflick", "Underflick", "Beside", "On target", "Average landing"],
    flicks.rows.map(function (g) {
      const size = Math.abs(g.error).toFixed(1);
      return [g.name, g.count, percent(g.past), percent(g.short), percent(g.side), percent(g.on),
        size === "0.0" ? "level" : size + "\u00b0 " + (g.error > 0 ? "past" : "short")];
    }));
  document.getElementById("flick-note").textContent =
    "This reads where your first fast movement stopped, before any correction. Read " +
    flicks.all.count + " of " + aim.flickTotal + " flicks. It does not change your score or recommended sens.";
}

function renderTimes(aim) {
  const box = document.getElementById("time-bars");
  box.textContent = "";
  function add(parent, tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    parent.appendChild(element);
    return element;
  }
  for (const t of aim.times) {
    add(box, "p", "time-label", t.name + ": " + Math.round(t.total) + " ms per target");
    const bar = add(box, "div", "time-bar");
    const key = add(box, "div", "time-key");
    for (const part of [["react", "Reacting"], ["flick", "Flicking"], ["correct", "Correcting"]]) {
      add(bar, "div", "part-" + part[0]).style.flex = t[part[0]] + " 0 0";
      add(key, "span", "part-" + part[0], part[1] + " " + Math.round(t[part[0]]) + " ms");
    }
  }
  fillList(document.getElementById("time-advice"), aim.timeAdvice);
}

function renderResults(result, blocks, settings) {
  function put(id, text) {
    document.getElementById(id).textContent = text;
  }
  put("recommended-sens", String(result.sens));
  put("recommended-cm360", cmPer360(settings.dpi, result.sens).toFixed(2) + " cm");
  put("confidence", result.confidence);
  put("good-range", result.rangeLow + " to " + result.rangeHigh);
  put("result-message", resultMessage(result, settings));

  fillTable(document.getElementById("block-table"),
    ["Block", "Round", "Sens", "Flick", "Micro", "Track", "Score"],
    blocks.map(function (b, i) {
      return [i + 1, b.round, b.sens, b.flick.toFixed(1), b.micro.toFixed(1),
        b.track.toFixed(1), b.score.toFixed(1)];
    }));
  drawGraph(document.getElementById("graph"), blocks, result, settings.sens);

  const aim = assessAim(blocks, settings.sens);
  renderFlicks(aim);
  renderTimes(aim);
}
