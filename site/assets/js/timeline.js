import { $, fmt, money, months, sgn } from "./util.js";

/** Yatay zaman çizgisi: yılın değer eğrisi, üstünde ve altında önemli anlar, eksende dünya olayları. */
export function init(S) {
  const T = S.timeline;
  if (!T) return;
  const Y = T.year;
  $("#tlTitle").textContent = `${Y}, tek bir çizgide`;

  const ser = S.series.date.map((d, i) => [d, S.series.value[i]]).filter(([d, v]) => d.startsWith(Y) && v != null);
  const evs = S.events.filter((e) => e.date.startsWith(Y));
  const t0 = Date.UTC(Y, 0, 1), t1 = Date.UTC(Y + 1, 0, 1);
  const frac = (iso) => { const [y, m, d] = iso.split("-").map(Number); return (Date.UTC(y, m - 1, d) - t0) / (t1 - t0); };
  const vals = ser.map((p) => p[1]), vmin = Math.min(...vals), vmax = Math.max(...vals);
  const dm = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${months[m - 1]}`; };

  const TXT = {
    start: (e) => `Yıla <b>${money(e.value)}</b> ile başladım`,
    mile: (e) => `Portföy <b>${String(e.value).length} haneye</b> çıktı`,
    first: (e) => `İlk <b>${e.symbol}</b>`,
    best: (e) => `Yılın en iyi günü <b class="pos">${sgn(e.pct)}</b>`,
    worst: (e) => `Yılın en kötü günü <b class="neg">${sgn(e.pct)}</b>`,
    sale: (e) => `<b>${e.n} işlemle</b> büyük satış`,
    deposit: (e) => `Rekor para girişi <b>${money(e.value)}</b>`,
    peak: (e) => `Zirve <b>${money(e.value)}</b>`,
  };

  const inner = $("#tlInner");
  const LANE = 54, NL = 3, TOP = LANE * NL + 14, BAND = 120, AX = 26;
  const H = TOP + BAND + AX + LANE * NL + 14;

  function render() {
    const W = Math.max(inner.parentElement.clientWidth, 980);
    inner.style.width = W + "px"; inner.style.height = H + "px";
    const px = (iso) => 20 + frac(iso) * (W - 40);
    const py = (v) => TOP + 10 + (1 - (v - vmin) / (vmax - vmin)) * (BAND - 20);

    const line = ser.map(([d, v], i) => `${i ? "L" : "M"}${px(d).toFixed(1)},${py(v).toFixed(1)}`).join("");
    const base = TOP + BAND;
    let svg = `<svg class="tl-svg" width="${W}" height="${H}" aria-hidden="true">
      <defs><linearGradient id="tlg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#338ced" stop-opacity=".28"/><stop offset="1" stop-color="#338ced" stop-opacity="0"/></linearGradient></defs>
      <path d="${line}L${px(ser.at(-1)[0])},${base}L${px(ser[0][0])},${base}Z" fill="url(#tlg)"/>
      <path class="tl-line" d="${line}" pathLength="1"/>
      <line x1="20" x2="${W - 20}" y1="${base}" y2="${base}" class="tl-axis"/>`;
    for (let m = 0; m < 12; m++) {
      const x = px(`${Y}-${String(m + 1).padStart(2, "0")}-01`);
      svg += `<line x1="${x}" x2="${x}" y1="${base}" y2="${base + 6}" class="tl-axis"/><text x="${x + 4}" y="${base + 19}" class="tl-mon">${months[m]}</text>`;
    }

    // etiket şeritleri: üstte ve altta NL'er tane; 0 = çizgiye en yakın
    const lastR = { up: Array(NL).fill(-1e9), down: Array(NL).fill(-1e9) };
    let html = "", bottom = base + AX;
    T.items.forEach((e, k) => {
      const x = px(e.date), y = py(e.at), minor = e.kind === "first";
      const w = minor ? 92 : 188;
      let left = x - 12; if (left + w > W - 4) left = x - w + 12;
      const sides = y < TOP + BAND / 2 ? ["up", "down"] : ["down", "up"];
      const cands = [];
      for (let l = 0; l < NL; l++) for (const sd of sides) cands.push([sd, l]);
      let pick = cands.find(([sd, l]) => left > lastR[sd][l] + 8);
      if (!pick) pick = cands.reduce((a, c) => (lastR[c[0]][c[1]] < lastR[a[0]][a[1]] ? c : a));
      const [side, lane] = pick;
      lastR[side][lane] = left + w;
      const above = side === "up";
      const ly = above ? TOP - 14 - (lane + 1) * LANE + 10 : base + AX + 6 + lane * LANE;
      if (!above) bottom = Math.max(bottom, ly + 44);
      const stemA = above ? ly + 44 : y, stemB = above ? y : ly;
      svg += `<line x1="${x}" x2="${x}" y1="${stemA}" y2="${stemB}" class="tl-stem" style="--k:${k}"/>
        <circle cx="${x}" cy="${y}" r="${minor ? 4 : 5.5}" class="tl-dot k-${e.kind}" style="--k:${k}"/>`;
      html += `<div class="tl-lab ${minor ? "minor" : ""} ${above ? "up" : "down"} k-${e.kind}" style="left:${left}px;top:${ly}px;width:${w}px;--k:${k}">
        <time>${dm(e.date)}${minor && e.time ? ` · ${e.time}` : ""}</time><span>${TXT[e.kind](e)}</span></div>`;
    });
    evs.forEach((e) => {
      const x = px(e.date);
      svg += `<g class="tl-ev"><title>${dm(e.date)}: ${e.event}</title><rect x="${x - 4}" y="${base - 4}" width="8" height="8" transform="rotate(45 ${x} ${base})"/></g>`;
    });
    inner.style.height = (bottom + 8) + "px";
    inner.innerHTML = svg + "</svg>" + html;
  }

  render();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(render, 150); });
  const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { inner.classList.add("in"); io.disconnect(); } }, { threshold: .3 });
  io.observe(inner);
}
