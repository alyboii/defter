import { $, fmt, months, sgn } from "./util.js";

/** Getiri: aylık ısı haritası, enflasyondan ve kurdan arındırılmış getiri. */
export function init(S) {
  const I = S.insights;
  // ısı haritası
  {
    const years = [...new Set(I.monthly.map(m => m.y))];
    const lim = Math.max(...I.monthly.filter(m => m.pct != null).map(m => Math.abs(m.pct)));
    const tone = v => {
      const k = Math.min(1, Math.abs(v) / Math.min(lim, 15));
      const base = v >= 0 ? "var(--good)" : "var(--bad)";
      return `background:color-mix(in oklab, ${base} ${Math.round(14 + k * 66)}%, var(--ink-1));${k > .55 ? "color:#0b0e0d" : ""}`;
    };
    let h = `<span></span>${months.map(m => `<span class="h">${m}</span>`).join("")}<span class="h tot-h" style="text-align:right">Yıl</span>`;
    years.forEach(y => {
      h += `<span class="yr">${y}</span>`;
      for (let m = 1; m <= 12; m++) {
        const c = I.monthly.find(x => x.y === y && x.m === m);
        if (!c) { h += `<span></span>`; continue; }
        if (c.pct == null) { h += `<span class="c na" title="${months[m-1]} ${y}: portföy boştu">·</span>`; continue; }
        h += `<span class="c" style="${tone(c.pct)}" title="${months[m-1]} ${y}: ${sgn(c.pct)}">${c.pct > 0 ? "+" : c.pct < 0 ? "−" : ""}${fmt(Math.abs(c.pct), Math.abs(c.pct) < 10 ? 1 : 0)}</span>`;
      }
      const t = I.years[y];
      h += `<span class="tot num ${t >= 0 ? "pos" : "neg"}">${sgn(t)}</span>`;
    });
    $("#heat").innerHTML = h;
    const ramp = [-12, -6, -2, 2, 6, 12].map(v => `<i style="${tone(v)}"></i>`).join("");
    $("#heatLegend").innerHTML = `<span>Kayıp</span><span class="ramp">${ramp}</span><span>Kazanç</span>`;
  }

  // gerçek getiri: enflasyondan ve kurdan arındırılmış
  {
    const R = I.real, byY = new Map(R.map((r) => [r.year, r]));
    const ayAdi = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
    const show = (y) => {
      const r = byY.get(y), prev = byY.get(y - 1);
      const big = $("#realBig");
      big.textContent = sgn(r.real_pct);
      big.className = `big-stat num ${r.real_pct >= 0 ? "pos" : "neg"}`;
      $("#realCap").textContent = `${y}, enflasyondan sonra kalan`;
      const rows = [
        ["TL getirim", r.try_pct, "var(--series-1)"],
        ["Enflasyon (TÜFE)", r.cpi_pct, "var(--bad)"],
        ["Dolar kuru", r.fx_pct, "var(--bench)"],
        ["Dolar bazında getirim", r.usd_pct, "#8fc2f7"],
      ];
      const mx = Math.max(...rows.map((x) => Math.abs(x[1])));
      $("#realBars").innerHTML = rows.map(([l, v, c]) => `<div class="${v < 0 ? "neg-bar" : ""}"><span>${l}</span><b class="num">${sgn(v)}</b>
        <em><i style="--w:${Math.max(2, Math.abs(v) / mx * 100)}%;--c:${c}"></i></em></div>`).join("");
      const beat = r.real_pct >= 0;
      let t = beat
        ? `TL'de ${sgn(r.try_pct)} kazandım, fiyatlar da ${sgn(r.cpi_pct)} arttı. Enflasyonu ${r.real_pct < 5 ? "kıl payı" : "rahatça"} geçtim.`
        : `TL'de ${sgn(r.try_pct)} kazandım ama fiyatlar ${sgn(r.cpi_pct)} arttı. Gerçekte alım gücüm azaldı.`;
      if (prev) t += ` ${prev.year}'te bu rakam ${sgn(prev.real_pct)} idi.`;
      $("#realText").textContent = t;
      const [yy, mm, dd] = r.until.split("-").map(Number);
      $("#realFoot").textContent = `Enflasyon: TÜİK TÜFE, yılbaşından ${r.cpi_through} verisine kadar. Getiri zaman ağırlıklı, ${dd} ${ayAdi[mm - 1]} ${yy} itibarıyla.`;
      document.querySelectorAll("#realYears button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.y === y));
    };
    $("#realYears").innerHTML = R.map((r) => `<button type="button" data-y="${r.year}">${r.year}</button>`).join("");
    $("#realYears").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(+b.dataset.y); });
    show(R[R.length - 1].year);
  }
}
