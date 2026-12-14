// OpenTTV page: the heat-flow figure.
//
// The model is plain functions with no DOM, so it can be checked in Node:
//   node -e "console.log(require('./openttv.js').heatFlow(150, 0.2, 0.1))"
// The drawing below it only runs in a browser.

(function (root) {
  "use strict";

  // ---------- Model ----------
  // Values from the v0 machining drawing and the project requirements.
  const K_CU = 390;                       // W/(m·K), C110 copper
  const FACE = 0.0254;                    // m, 25.4 mm square neck
  const AREA = FACE * FACE;               // m²
  const DEPTHS = [3, 9.35, 15.7, 22.05];  // mm below the contact face
  const T_IN = 45;                        // °C, OCP inlet temperature
  const TARGET = 0.1;                     // requirement FR7: R to ±10% or better
  const N = DEPTHS.length;
  const XBAR = DEPTHS.reduce((s, x) => s + x, 0) / N;
  const SXX = DEPTHS.reduce((s, x) => s + (x - XBAR) ** 2, 0);

  // q: heater power (W). u: uncertainty of each thermocouple (°C), taken as
  // independent. r: face-to-inlet thermal resistance of the plate (K/W).
  function heatFlow(q, u, r) {
    const grad = q / (K_CU * AREA) / 1000;   // °C/mm along the neck
    const dT = r * q;                         // face minus inlet, °C
    const tFace = T_IN + dT;
    const readings = DEPTHS.map((x) => tFace + grad * x);

    // A least-squares line through the four readings: its slope gives the
    // heat flow by Fourier's law, its intercept at x = 0 the face temperature.
    const uQ = u / Math.sqrt(SXX) / grad;                       // relative
    const band = (x) => u * Math.sqrt(1 / N + (x - XBAR) ** 2 / SXX); // °C at depth x
    const uFace = band(0);

    // R = (T_face − T_in) / Q. Slope and intercept come from the same fit, so
    // their errors are correlated (cov = −x̄·u²/Sxx): a slope read too steep
    // puts the intercept too low, and both push R the same way.
    const varR = (uFace / dT) ** 2 + uQ ** 2 + (2 * XBAR * u * u) / (SXX * dT * grad);
    const uR = Math.sqrt(varR);                                 // relative

    // Every term scales as (u/q)², so uR·q is constant for a given u and r.
    const qMin = (uR * q) / TARGET;

    return {
      q, u, r, grad, dT, tFace, readings, band,
      flux: q / (AREA * 1e4),                    // W/cm²
      perSpacing: grad * (DEPTHS[1] - DEPTHS[0]),// °C between neighbors
      uQ, uFace, uR, qMin,
      meets: uR <= TARGET,
    };
  }

  const api = { heatFlow, DEPTHS, T_IN, TARGET, K_CU, AREA, XBAR, SXX };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.OpenTTV = api;
  if (typeof document === "undefined") return;

  // ---------- Figure ----------
  const fig = document.getElementById("heatflow");
  if (!fig) return;
  const SVGNS = "http://www.w3.org/2000/svg";
  const q$ = (sel) => fig.querySelector(sel);
  const power = q$("#hf-power");
  const powerOut = q$("#hf-power-out");
  const resist = q$("#hf-r");
  const resistOut = q$("#hf-r-out");
  const plot = q$(".hf-plot");
  const tip = q$(".hf-tip");
  const outs = {};
  fig.querySelectorAll("[data-out]").forEach((n) => { outs[n.dataset.out] = n; });

  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label",
    "Temperature along the copper neck: four thermocouple readings with their uncertainty, " +
    "the fitted line, and its extrapolation to the contact face");
  plot.prepend(svg);

  const el = (tag, attrs, parent, text) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    (parent || svg).appendChild(n);
    return n;
  };
  const fmtU = (u) => "±" + u.toFixed(1);
  const fmtPm = (v) => (v < 0.995 ? v.toFixed(2) : v.toFixed(1));
  const niceStep = (span, count) => {
    const raw = span / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  };
  const state = () => ({
    q: Number(power.value),
    u: Number(fig.querySelector('input[name="hf-u"]:checked').value),
    r: Number(resist.value),
  });

  // Tooltip: values lead, labels follow. Same content on hover and focus.
  const showTip = (x, y, value, label) => {
    tip.querySelector("strong").textContent = value;
    tip.querySelector("span").textContent = label;
    tip.hidden = false;
    const w = plot.clientWidth;
    const half = tip.offsetWidth / 2;
    tip.style.left = Math.min(Math.max(x, half + 4), w - half - 4) + "px";
    tip.style.top = y + "px";
  };
  const hideTip = () => { tip.hidden = true; };

  function draw() {
    const { q, u, r } = state();
    const m = heatFlow(q, u, r);

    // Layout follows the real width so text stays at its set size.
    const W = Math.max(280, Math.round(plot.clientWidth));
    const narrow = W < 640; // below this, Plate/Face/TC1 labels would collide
    const H = Math.round(Math.min(420, Math.max(280, W * 0.42)));
    const M = { l: narrow ? 40 : 52, r: narrow ? 54 : 84, t: 26, b: 46 };
    const X0 = -4, X1 = 26;
    const xs = (x) => M.l + ((x - X0) / (X1 - X0)) * (W - M.l - M.r);
    let lo = Math.min(T_IN, m.tFace - m.uFace);
    let hi = m.readings[N - 1] + u;
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const step = niceStep(hi - lo, narrow ? 4 : 5);
    const y0 = Math.floor(lo / step) * step;
    const y1 = Math.ceil(hi / step) * step;
    const ys = (t) => M.t + (1 - (t - y0) / (y1 - y0)) * (H - M.t - M.b);
    const dec = Number.isInteger(step) ? 0 : Number.isInteger(step * 10) ? 1 : 2;
    const bottom = H - M.b;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("width", W);
    svg.setAttribute("height", H);
    svg.replaceChildren();

    // Cold plate side of the contact face.
    el("rect", { class: "hf-plate", x: xs(X0), y: M.t, width: xs(0) - xs(X0), height: bottom - M.t });

    // Grid and y axis.
    for (let t = y0; t <= y1 + step / 2; t += step) {
      el("line", { class: "hf-grid", x1: M.l, x2: W - M.r, y1: ys(t), y2: ys(t) });
      el("text", { class: "hf-tick", x: M.l - 8, y: ys(t) + 4, "text-anchor": "end" }, null, t.toFixed(dec));
    }
    el("text", { class: "hf-tick", x: M.l - 8, y: M.t - 12, "text-anchor": "end" }, null, "°C");
    el("line", { class: "hf-axis", x1: M.l, x2: W - M.r, y1: bottom, y2: bottom });
    el("line", { class: "hf-axis", x1: xs(0), x2: xs(0), y1: M.t, y2: bottom });

    // x axis reads like the part: plate | face | TC1 … TC4, at drawing depths.
    const xLabel = (x, top, sub) => {
      el("line", { class: "hf-axis", x1: xs(x), x2: xs(x), y1: bottom, y2: bottom + 4 });
      el("text", { class: "hf-xlab", x: xs(x), y: bottom + 18, "text-anchor": "middle" }, null, top);
      el("text", { class: "hf-tick", x: xs(x), y: bottom + 32, "text-anchor": "middle" }, null, sub);
    };
    if (!narrow) el("text", { class: "hf-xlab", x: xs(X0 / 2), y: bottom + 18, "text-anchor": "middle" }, null, "Plate");
    xLabel(0, narrow ? "" : "Face", narrow ? "0" : "0 mm");
    DEPTHS.forEach((x, i) => xLabel(x, "TC" + (i + 1), narrow ? String(x) : `${x} mm`));

    // Coolant inlet: the reference line R is measured against.
    const yIn = ys(T_IN);
    el("line", { class: "hf-ref", x1: M.l, x2: W - M.r, y1: yIn, y2: yIn });
    el("text", { class: "hf-reflab", x: W - M.r + 8, y: yIn - 3 }, null, "Inlet");
    el("text", { class: "hf-tick", x: W - M.r + 8, y: yIn + 11 }, null, `${T_IN} °C`);

    // ΔT between the inlet and the extrapolated face: R = ΔT / Q.
    const xb = xs(narrow ? -2 : -3.2);
    const yF = ys(m.tFace);
    el("path", { class: "hf-bracket", d: `M${xb - 4},${yIn}H${xb + 4}M${xb},${yIn}V${yF}M${xb - 4},${yF}H${xb + 4}` });
    if (!narrow) {
      const mid = (yIn + yF) / 2;
      el("text", { class: "hf-xlab hf-halo", x: xb + 8, y: mid - 2 }, null, "ΔT");
      el("text", { class: "hf-tick hf-halo", x: xb + 8, y: mid + 12 }, null, `${m.dT.toFixed(1)} °C`);
    }

    // Fit uncertainty band, wider toward the face: the cost of extrapolating.
    const xsBand = [];
    for (let x = 0; x <= 25.001; x += 0.5) xsBand.push(x);
    const upper = xsBand.map((x) => `${xs(x)},${ys(m.tFace + m.grad * x + m.band(x))}`);
    const lower = [...xsBand].reverse().map((x) => `${xs(x)},${ys(m.tFace + m.grad * x - m.band(x))}`);
    el("polygon", { class: "hf-band", points: upper.concat(lower).join(" ") });
    el("line", { class: "hf-fit", x1: xs(0), y1: yF, x2: xs(25), y2: ys(m.tFace + m.grad * 25) });

    // Expected readings with their uncertainty.
    const bar = (x, t, pm, cls) => {
      const a = ys(t - pm);
      const b = ys(t + pm);
      el("path", { class: `hf-err hf-err-${cls}`, d: `M${x},${a}V${b}M${x - 4},${a}H${x + 4}M${x - 4},${b}H${x + 4}` });
    };
    const hits = [];
    m.readings.forEach((t, i) => {
      const x = xs(DEPTHS[i]);
      bar(x, t, u, "tc");
      el("circle", { class: "hf-dot", cx: x, cy: ys(t), r: 4.5 });
      hits.push({ x, y: ys(t), value: `${t.toFixed(1)} ± ${fmtPm(u)} °C`, label: `TC${i + 1}, ${DEPTHS[i]} mm below the face` });
    });

    // The extrapolated face temperature: the one marked point.
    bar(xs(0), m.tFace, m.uFace, "face");
    el("circle", { class: "hf-dot hf-dot-face", cx: xs(0), cy: yF, r: 5 });
    // Label below-right, clear of the rising fit line; above if it would hit the axis.
    const ly = yF + 40 > bottom ? yF - 26 : yF + 20;
    el("text", { class: "hf-tick hf-halo", x: xs(0) + 12, y: ly }, null, "Face, extrapolated");
    el("text", { class: "hf-val hf-halo", x: xs(0) + 12, y: ly + 14 }, null, `${m.tFace.toFixed(1)} ± ${fmtPm(m.uFace)} °C`);
    hits.push({ x: xs(0), y: yF, value: `${m.tFace.toFixed(1)} ± ${fmtPm(m.uFace)} °C`, label: "Face temperature, extrapolated from the fit" });

    // Hit targets bigger than the marks, reachable by keyboard too.
    hits.forEach((h) => {
      const c = el("circle", { class: "hf-hit", cx: h.x, cy: h.y, r: 14, tabindex: 0, role: "img", "aria-label": `${h.label}: ${h.value}` });
      const on = () => showTip(h.x, h.y - 14, h.value, h.label);
      c.addEventListener("pointerenter", on);
      c.addEventListener("focus", on);
      c.addEventListener("pointerleave", hideTip);
      c.addEventListener("blur", hideTip);
    });

    // Readouts.
    powerOut.textContent = `${q} W`;
    resistOut.textContent = `${r.toFixed(3)} K/W`;
    outs.flux.textContent = `${m.flux.toFixed(1)} W/cm²`;
    setDd(outs.grad, `${m.grad.toFixed(3)} °C/mm`, `${m.perSpacing.toFixed(2)} °C between sensors`);
    setDd(outs.uq, `±${(100 * m.uQ).toFixed(1)}%`, "From the slope fit");
    setDd(outs.face, `${m.tFace.toFixed(1)} ± ${fmtPm(m.uFace)} °C`, `${m.dT.toFixed(1)} °C above the inlet`);
    setDd(outs.ur, `±${(100 * m.uR).toFixed(1)}%`, m.meets ? "Meets the ±10% target" : "Misses the ±10% target");
    outs.ur.classList.toggle("is-ok", m.meets);
    outs.ur.classList.toggle("is-miss", !m.meets);
    const qMin = Math.round(m.qMin);
    setDd(outs.qmin, `${qMin} W`, qMin > 250 ? "More than the heaters' 250 W" : "At this sensor grade and R");

    outs.take.textContent = qMin > 250
      ? `With ${fmtU(u)} °C thermocouples, no power the heaters can deliver gets R within ±10%: it would take ${qMin} W.`
      : u <= 0.2
        ? `With ${fmtU(u)} °C thermocouples, R stays within ±10% at any power above ${qMin} W.`
        : `With ${fmtU(u)} °C thermocouples, R needs at least ${qMin} W to stay within ±10%.`;

    // Table view: the same numbers without the chart.
    const rows = [["Face, extrapolated", "0", m.tFace, m.uFace]].concat(
      m.readings.map((t, i) => [`TC${i + 1}`, String(DEPTHS[i]), t, u]),
      [["Inlet, set", "", T_IN, null]]
    );
    outs.rows.replaceChildren(...rows.map(([name, depth, t, pm]) => {
      const tr = document.createElement("tr");
      [name, depth ? `${depth} mm` : "", `${t.toFixed(1)} °C`, pm === null ? "" : `± ${fmtPm(pm)} °C`].forEach((v, k) => {
        const cell = document.createElement(k ? "td" : "th");
        if (!k) cell.scope = "row";
        cell.textContent = v;
        tr.appendChild(cell);
      });
      return tr;
    }));
  }

  function setDd(dd, value, note) {
    dd.textContent = value;
    const small = document.createElement("small");
    small.textContent = note;
    dd.appendChild(small);
  }

  [power, resist].forEach((n) => n.addEventListener("input", draw));
  fig.querySelectorAll('input[name="hf-u"]').forEach((n) => n.addEventListener("change", draw));
  if ("ResizeObserver" in window) {
    let lastW = 0;
    new ResizeObserver(() => {
      const w = Math.round(plot.clientWidth);
      if (w !== lastW) { lastW = w; draw(); }
    }).observe(plot);
  } else {
    window.addEventListener("resize", draw);
  }
  fig.classList.add("is-live");
  draw();
})(typeof window !== "undefined" ? window : globalThis);
