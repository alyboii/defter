import { $, fmt, money, months, dlabel, chip, reduce, sgn, grow } from "./util.js";

/** Genel bakış: büyük rakam, portföy grafiği, olay pimleri, dağılım, pozisyonlar, kıyas, kapanan işlemler. */
export function init(S) {
  const sum = S.summary;
  const I = S.insights;
  $("#asOf").textContent = `Veriler ${dlabel(sum.as_of, true)} tarihli ekstreye göre`;

  // ---------- büyük rakam + sayaç
  let ccy = "TRY", range = "all";
  function setBig(target) {
    const el = $("#bigValue");
    const cur = ccy === "TRY" ? "₺" : "$";
    const d = ccy === "TRY" ? 0 : 2;
    if (reduce) { el.innerHTML = `<span class="cur">${cur}</span>${fmt(target, d)}`; return; }
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.innerHTML = `<span class="cur">${cur}</span>${fmt(target * e, d)}`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function setDeltas() {
    const el = $("#deltas");
    el.innerHTML = `${chip(sum.pnl_try, `${money(sum.pnl_try)} kâr (%${fmt(sum.pnl_pct, 1)})`)}
      <span>Net yatırılan <b class="num" style="color:var(--text)">${money(sum.invested_try)}</b></span>
      <span>Kur <b class="num" style="color:var(--text)">${fmt(sum.usdtry, 2)}</b></span>`;
  }

  // ---------- grafik
  const svg = $("#svg"), tip = $("#tip"), pinsEl = $("#pins");
  const NS = "http://www.w3.org/2000/svg";
  let view = null;

  function sliceSeries() {
    const n = S.series.date.length;
    const k = range === "all" ? n : Math.min(n, +range);
    const from = n - k;
    return S.series.date.slice(from).map((d, i) => ({
      d, v: ccy === "TRY" ? S.series.value[from + i] : S.series.value_usd[from + i],
      inv: ccy === "TRY" ? S.series.invested[from + i] : null,
    }));
  }

  function draw(animate) {
    const pts = sliceSeries();
    const W = svg.clientWidth, H = 330, padL = 0, padR = 56, padT = 10, padB = 26;
    const vals = pts.flatMap(p => p.inv == null ? [p.v] : [p.v, p.inv]);
    let max = Math.max(...vals) * 1.08, min = 0;
    const x = i => padL + (i / (pts.length - 1)) * (W - padL - padR);
    const y = v => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    // ızgara + y ekseni (sağda)
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const v = min + (max - min) * t / ticks, yy = y(v);
      const l = document.createElementNS(NS, "line");
      Object.entries({ x1: 0, x2: W - padR + 8, y1: yy, y2: yy, class: "grid-line" }).forEach(([a, b]) => l.setAttribute(a, b));
      svg.append(l);
      if (t > 0) {
        const tx = document.createElementNS(NS, "text");
        tx.setAttribute("x", W - padR + 14); tx.setAttribute("y", yy + 4); tx.setAttribute("class", "axis");
        tx.textContent = ccy === "TRY" ? (v >= 1000 ? "₺" + fmt(v / 1000) + "B" : "₺" + fmt(v)) : "$" + fmt(v);
        svg.append(tx);
      }
    }
    // x ekseni: ay etiketleri
    const step = Math.max(1, Math.round(pts.length / Math.max(3, Math.min(7, Math.floor(W / 90)))));
    let lastM = "";
    pts.forEach((p, i) => {
      if (i % step !== 0) return;
      const lab = dlabel(p.d);
      if (lab === lastM) return; lastM = lab;
      const tx = document.createElementNS(NS, "text");
      tx.setAttribute("x", x(i)); tx.setAttribute("y", H - 6); tx.setAttribute("class", "axis");
      tx.setAttribute("text-anchor", i === 0 ? "start" : "middle");
      tx.textContent = lab; svg.append(tx);
    });

    // alan dolgusu
    const defs = document.createElementNS(NS, "defs");
    defs.innerHTML = `<linearGradient id="fillG" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#338ced" stop-opacity=".28"/><stop offset="1" stop-color="#338ced" stop-opacity="0"/></linearGradient>`;
    svg.append(defs);
    const lineD = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
    const area = document.createElementNS(NS, "path");
    area.setAttribute("d", `${lineD}L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`);
    area.setAttribute("fill", "url(#fillG)");
    svg.append(area);

    if (pts[0].inv != null) {
      const inv = document.createElementNS(NS, "path");
      inv.setAttribute("d", pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.inv).toFixed(1)}`).join(""));
      inv.setAttribute("class", "invested-line");
      svg.append(inv);
    }
    const line = document.createElementNS(NS, "path");
    line.setAttribute("d", lineD); line.setAttribute("class", "value-line");
    svg.append(line);

    if (animate && !reduce) {
      const len = line.getTotalLength();
      line.style.strokeDasharray = len; line.style.strokeDashoffset = len;
      area.style.opacity = 0;
      line.getBoundingClientRect();
      line.style.transition = "stroke-dashoffset 1.4s cubic-bezier(.16,1,.3,1)";
      area.style.transition = "opacity .8s .5s";
      line.style.strokeDashoffset = 0; area.style.opacity = 1;
    }

    // crosshair
    const cross = document.createElementNS(NS, "line");
    cross.setAttribute("class", "cross"); cross.setAttribute("y1", padT); cross.setAttribute("y2", H - padB); cross.style.opacity = 0;
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", 5); dot.setAttribute("class", "dot"); dot.style.opacity = 0;
    svg.append(cross, dot);

    view = { pts, x, y, W, padR, cross, dot };
    drawPins();
  }

  function showTip(html, left, top) {
    tip.innerHTML = html;
    const cw = $("#chart").clientWidth, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(cw - tw, left - tw / 2)) + "px";
    tip.style.top = top + "px";
    tip.classList.add("show");
  }
  function hideTip() { tip.classList.remove("show"); if (view) { view.cross.style.opacity = 0; view.dot.style.opacity = 0; } pinsEl.querySelectorAll(".pin.on").forEach(p => p.classList.remove("on")); }

  svg.addEventListener("pointermove", (e) => {
    if (!view) return;
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) * (view.W / r.width);
    const n = view.pts.length;
    const i = Math.max(0, Math.min(n - 1, Math.round(px / (view.W - view.padR) * (n - 1))));
    const p = view.pts[i], xx = view.x(i), yy = view.y(p.v);
    view.cross.setAttribute("x1", xx); view.cross.setAttribute("x2", xx); view.cross.style.opacity = 1;
    view.dot.setAttribute("cx", xx); view.dot.setAttribute("cy", yy); view.dot.style.opacity = 1;
    const c = ccy, d = c === "TRY" ? 0 : 2;
    let html = `<div class="t-date">${dlabel(p.d, true)}</div><div class="row"><span>Değer</span><b class="num">${money(p.v, c, d)}</b></div>`;
    if (p.inv != null) {
      const diff = p.v - p.inv;
      html += `<div class="row"><span>Yatırılan</span><b class="num">${money(p.inv)}</b></div><div class="row"><span>Fark</span>${chip(diff, money(Math.abs(diff)))}</div>`;
    }
    showTip(html, xx * r.width / view.W, Math.max(0, yy * r.height / 330 - 120));
  });
  svg.addEventListener("pointerleave", hideTip);

  function drawPins() {
    pinsEl.innerHTML = "";
    const { pts, x, W } = view;
    const r = svg.getBoundingClientRect();
    const scale = r.width / W;
    const lastX = [null, null];
    S.events.forEach((ev) => {
      const i = pts.findIndex(p => p.d >= ev.date);
      if (i < 0 || ev.date < pts[0].d) return;
      const b = document.createElement("button");
      b.className = "pin"; b.dataset.cat = ev.category;
      const px = x(i) * scale;
      const row = lastX[0] != null && px - lastX[0] < 14 && !(lastX[1] != null && px - lastX[1] < 14) ? 1 : 0;
      lastX[row] = px;
      b.style.left = px + "px"; if (row) b.style.top = "22px";
      b.setAttribute("aria-label", `${dlabel(ev.date, true)}: ${ev.event}`);
      b.innerHTML = "<span></span>";
      const open = () => {
        hideTip(); b.classList.add("on");
        const fmtp = v => v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + "%" + fmt(Math.abs(v), 1);
        const cls = v => v == null ? "zero" : v > 0.05 ? "pos" : v < -0.05 ? "neg" : "zero";
        const mine = ev.value > 50 ? `<span class="${cls(ev.mine)}">${fmtp(ev.mine)}</span>` : `<span class="zero">portföy boştu</span>`;
        showTip(`<div class="t-date">${dlabel(ev.date, true)}</div><div class="ev-title">${ev.event}</div>
          <div class="row"><span>Ben</span>${mine}</div>
          
          <div class="row"><span>S&amp;P 500</span><span class="${cls(ev.sp)}">${fmtp(ev.sp)}</span></div>
          <div class="row"><span>Nasdaq 100</span><span class="${cls(ev.ndx)}">${fmtp(ev.ndx)}</span></div>`,
          x(i) * scale, 150);
      };
      b.addEventListener("pointerenter", open); b.addEventListener("focus", open);
      b.addEventListener("pointerleave", hideTip); b.addEventListener("blur", hideTip);
      b.addEventListener("click", () => document.getElementById("ev-" + ev.date)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }));
      pinsEl.append(b);
    });
  }

  document.querySelectorAll("[data-ccy]").forEach(b => b.addEventListener("click", () => {
    ccy = b.dataset.ccy;
    document.querySelectorAll("[data-ccy]").forEach(o => o.setAttribute("aria-pressed", o === b));
    setBig(ccy === "TRY" ? sum.value_try : sum.value_usd); draw(true);
  }));
  document.querySelectorAll("[data-range]").forEach(b => b.addEventListener("click", () => {
    range = b.dataset.range;
    document.querySelectorAll("[data-range]").forEach(o => o.setAttribute("aria-pressed", o === b));
    draw(true);
  }));
  addEventListener("resize", () => draw(false));

  // ---------- dağılım
  const totalUsd = sum.value_usd;
  const alloc = [
    { name: "Dolar nakit", v: sum.cash_usd, c: "#338ced" },
    { name: "ABD hisse ve ETF", v: sum.stocks_usd, c: "#e76624" },
    { name: "TL nakit", v: sum.cash_try / sum.usdtry, c: "#6f7a75" },
  ];
  $("#allocSub").textContent = `Toplam ${money(totalUsd, "USD", 2)}`;
  $("#allocBar").innerHTML = alloc.filter(a => a.v / totalUsd > .002).map(a => `<div style="width:${a.v / totalUsd * 100}%;background:${a.c}" title="${a.name}"></div>`).join("");
  $("#allocRows").innerHTML = alloc.map(a => `<div class="alloc-row"><span><i class="sw" style="background:${a.c}"></i>${a.name}</span><span class="num">%${fmt(a.v / totalUsd * 100, 1)}</span></div>`).join("");

  // ---------- pozisyonlar
  const logoC = { NVDA: "#0aac23", SPCX: "#e5e7e6", NASA: "#d9960a" };
  $("#holdings").innerHTML = S.holdings.map(h => {
    const pct = h.pnl / (h.value - h.pnl) * 100;
    return `<div class="h-row"><div class="logo" style="background:${logoC[h.symbol] || "#a3afa8"}">${h.symbol}</div>
      <div><div class="h-name">${h.name}</div><div class="h-sub num">${fmt(h.qty, h.qty % 1 ? 2 : 0)} adet, ort. ${money(h.cost, "USD", 2)}</div></div>
      <div class="h-val num">${money(h.value, "USD", 2)}${chip(h.pnl, "%" + fmt(Math.abs(pct), 1))}</div></div>`;
  }).join("");

  bench(S);

  // ---------- kapanan işlemler
  const rs = [...S.realized].sort((a, b) => b.pct - a.pct);
  const pick = [...rs.slice(0, 5), ...rs.slice(-3)];
  const amax = Math.max(...pick.map(t => Math.abs(t.pct)));
  $("#trades").innerHTML = pick.map(t => `<div class="t-row">
      <div><div class="t-sym">${t.symbol}</div><div class="t-meta">${t.market === "US" ? "ABD" : "BIST"}</div></div>
      <div><div class="t-meta">${dlabel(t.sold)} satış, ${t.days} gün tutuldu</div>
        <div class="diverge"><i style="left:50%;width:${Math.abs(t.pct) / amax * 50}%;${t.pct < 0 ? "transform:translateX(-100%);" : ""}background:${t.pct >= 0 ? "var(--good)" : "var(--bad)"}"></i></div></div>
      <div class="t-pct num ${t.pct >= 0 ? "pos" : "neg"}">${t.pct >= 0 ? "+" : "−"}%${fmt(Math.abs(t.pct), 1)}</div></div>`).join("");

  setBig(sum.value_try); setDeltas(); draw(true);
}

/** Piyasaya karşı: çizgiler gün gün getiri; fareyle gezince çubuklar o günün değerini gösterir. */
function bench(S) {
  const B = S.bench_series, dates = B.date, n = dates.length;
  const names = Object.keys(S.bench);
  const color = { "Portföyüm": "var(--series-1)", "Nasdaq 100": "var(--series-2)", "S&P 500": "var(--w-aqua)", "Dolar": "var(--bench)" };
  const sub = $("#benchSub"), box = $("#benchChart"), svg = $("svg", box);
  const all = names.flatMap((k) => B[k]);
  const max = Math.max(...all) * 1.05, min = Math.min(0, ...all);

  $("#bars").innerHTML = names.map((k) => `
    <div class="bar-row ${k === "Portföyüm" ? "me" : ""}"><span class="label">${k}</span>
      <div class="bar-track"><div class="bar-fill" style="background:${color[k]}"></div></div>
      <span class="v num"></span></div>`).join("");
  const rows = [...document.querySelectorAll("#bars .bar-row")];

  const show = (i) => {
    const last = i === n - 1;
    sub.textContent = last ? `${dlabel(S.bench_start, true)}'ten bu yana, TL bazında` : `${dlabel(dates[i], true)} itibarıyla, TL bazında`;
    rows.forEach((row, j) => {
      const v = B[names[j]][i];
      $(".bar-fill", row).style.width = Math.max(0, v) / max * 100 + "%";
      $(".v", row).textContent = sgn(v);
    });
  };

  let W = 0, H = 0;
  const pad = { r: 44, t: 6, b: 22 };
  const x = (i) => i / (n - 1) * (W - pad.r), y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  function draw() {
    W = box.clientWidth; H = box.clientHeight;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    let h = "";
    for (let v = 0; v <= max; v += 20) h += `<line class="grid-line" x1="0" x2="${W - pad.r + 6}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${W - pad.r + 12}" y="${y(v) + 4}">%${v}</text>`;
    const ticks = W < 420 ? 3 : 5;
    for (let t = 0; t < ticks; t++) {
      const i = Math.round(t / (ticks - 1) * (n - 1));
      h += `<text class="axis" x="${x(i)}" y="${H - 4}" text-anchor="${t === 0 ? "start" : t === ticks - 1 ? "end" : "middle"}">${dlabel(dates[i])}</text>`;
    }
    [...names].reverse().forEach((k) => {
      h += `<path class="${k === "Portföyüm" ? "me" : ""}" stroke="${color[k]}" d="${B[k].map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}"/>`;
    });
    svg.innerHTML = h + `<line class="cross" y1="${pad.t}" y2="${H - pad.b}" style="opacity:0"/>`;
  }
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left) / (W - pad.r) * (n - 1))));
    const c = $(".cross", svg);
    c.setAttribute("x1", x(i)); c.setAttribute("x2", x(i)); c.style.opacity = 1;
    show(i);
  });
  svg.addEventListener("pointerleave", () => { $(".cross", svg).style.opacity = 0; show(n - 1); });
  new ResizeObserver(draw).observe(box);
  show(n - 1);
}
