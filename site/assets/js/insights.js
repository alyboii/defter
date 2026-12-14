import { $, fmt, money, months, dlabel, chip, reduce, sgn, grow } from "./util.js";

/** İçgörüler: aynı parayla endeks, kazanan/kaybeden, aylık ısı haritası, dolar bazı, düşüş, komisyon. */
export function init(S) {
  const sum = S.summary;
  const I = S.insights;
  // 1) aynı parayla
  {
    const entries = Object.entries(I.what_if).sort((a, b) => b[1] - a[1]);
    const mine = I.what_if["Benim portföyüm"], sp = I.what_if["S&P 500"];
    const vmax = Math.max(...entries.map(e => e[1])) * 1.04;
    const diff = mine - sp;
    $("#whatLede").innerHTML = diff >= 0
      ? `S&amp;P 500'ü <span class="pos">${money(diff)}</span> geçtim. Nasdaq 100'ü de ${money(mine - I.what_if["Nasdaq 100"])} geride bıraktım.`
      : `S&amp;P 500'ün <span class="neg">${money(-diff)}</span> gerisindeyim.`;
    $("#whatBars").innerHTML = entries.map(([k, v]) => `
      <div class="wf-row ${k === "Benim portföyüm" ? "me" : ""} ${v < I.invested_try ? "under" : ""}">
        <span class="label">${k === "Benim portföyüm" ? "Portföyüm" : k}</span>
        <div class="wf-track"><i style="width:${v / vmax * 100}%"></i></div>
        <span class="v num">${money(v)}</span></div>`).join("");
    // "yatırılan" çizgisi: ilk izin genişliğine göre konumla
    requestAnimationFrame(() => {
      const tr = $("#whatBars .wf-track"), box = $("#whatBars").getBoundingClientRect(), tb = tr.getBoundingClientRect();
      const m = document.createElement("div"); m.className = "wf-mark";
      m.style.left = (tb.left - box.left + tb.width * I.invested_try / vmax) + "px";
      m.innerHTML = `<span>yatırılan ${money(I.invested_try)}</span>`;
      $("#whatBars").append(m);
    });
    grow($("#whatBars"), ".wf-track i");
  }

  // 2) kazananlar
  {
    const w = I.wins;
    $("#winsSub").textContent = `${w.n} kapanan işlemin ${w.won}'sı kârla kapandı`;
    $("#winRate").innerHTML = `%${fmt(w.rate)}`;
    const mx = Math.max(w.hold_win, w.hold_loss);
    $("#winDur").innerHTML = `
      <div class="dur-row"><div class="top"><span>Kazananları medyan <b>${w.hold_win} gün</b> tuttum</span><b class="pos">${sgn(w.avg_win)}</b></div>
        <div class="dur-track"><i style="width:${w.hold_win / mx * 100}%;background:var(--good)"></i></div></div>
      <div class="dur-row"><div class="top"><span>Kaybedenleri medyan <b>${w.hold_loss} günde</b> sattım</span><b class="neg">${sgn(w.avg_loss)}</b></div>
        <div class="dur-track"><i style="width:${Math.max(1.5, w.hold_loss / mx * 100)}%;background:var(--bad)"></i></div></div>`;
    grow($("#winDur"), ".dur-track i", 150);
  }

  // 3) ısı haritası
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
      let prod = 1;
      for (let m = 1; m <= 12; m++) {
        const c = I.monthly.find(x => x.y === y && x.m === m);
        if (!c) { h += `<span></span>`; continue; }
        if (c.pct == null) { h += `<span class="c na" title="${months[m-1]} ${y}: portföy boştu">·</span>`; continue; }
        prod *= 1 + c.pct / 100;
        h += `<span class="c" style="${tone(c.pct)}" title="${months[m-1]} ${y}: ${sgn(c.pct)}">${c.pct > 0 ? "+" : c.pct < 0 ? "−" : ""}${fmt(Math.abs(c.pct), Math.abs(c.pct) < 10 ? 1 : 0)}</span>`;
      }
      const t = (prod - 1) * 100;
      h += `<span class="tot num ${t >= 0 ? "pos" : "neg"}">${sgn(t)}</span>`;
    });
    $("#heat").innerHTML = h;
    const ramp = [-12, -6, -2, 2, 6, 12].map(v => `<i style="${tone(v)}"></i>`).join("");
    $("#heatLegend").innerHTML = `<span>Kayıp</span><span class="ramp">${ramp}</span><span>Kazanç</span>`;
  }

  // 4) gerçek getiri: enflasyondan ve kurdan arındırılmış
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

  // 5) düşüş (sualtı grafiği)
  {
    const D = I.drawdown, s = D.series;
    $("#ddSub").textContent = `${dlabel(D.peak, true)} zirvesinden ${dlabel(D.trough, true)} dibine. ${D.recovered ? dlabel(D.recovered, true) + "'te zirveye döndü." : "Henüz toparlanmadı."}`;
    const wv = 600, hv = 120, mn = Math.min(...s, -1) * 1.1;
    const px = i => i / (s.length - 1) * wv, py = v => (v / mn) * (hv - 18);
    const d = s.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join("");
    const ti = s.indexOf(Math.min(...s));
    const start = new Date(D.start);
    const yrs = [...new Set(s.map((_, i) => new Date(start.getTime() + i * 7 * 864e5).getFullYear()))];
    const ticks = yrs.map(y => { const i = s.findIndex((_, k) => new Date(start.getTime() + k * 7 * 864e5).getFullYear() === y); return `<text class="axis" x="${px(i)}" y="${hv}">${y}</text>`; }).join("");
    $("#uw").innerHTML = `<svg viewBox="0 0 ${wv} ${hv}" preserveAspectRatio="none" role="img" aria-label="Zirveden uzaklık grafiği">
      <line x1="0" x2="${wv}" y1="0" y2="0" stroke="var(--line)"/>
      <path d="${d}L${wv},0L0,0Z" fill="color-mix(in oklab, var(--bad) 30%, transparent)"/>
      <path d="${d}" fill="none" stroke="var(--bad)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
      <circle cx="${px(ti)}" cy="${py(s[ti])}" r="3.5" fill="var(--bad)"/>
      ${ticks}</svg>`;
    const dd = I.days;
    $("#days").innerHTML = `<div><b class="neg num">${sgn(D.pct)}</b>en derin nokta</div>
      <div><b class="pos num">${sgn(dd.best.pct)}</b>en iyi gün, ${dlabel(dd.best.date, true)}</div>
      <div><b class="neg num">${sgn(dd.worst.pct)}</b>en kötü gün, ${dlabel(dd.worst.date, true)}</div>`;
  }

  // 6) komisyon
  {
    const F = I.fees;
    const x = F.small_pct / F.big_pct;
    $("#feeLede").innerHTML = `100 doların altındaki emirlerde komisyon ${fmt(x, 0)} kat daha ağır.`;
    $("#feeDur").innerHTML = `
      <div class="dur-row"><div class="top"><span>$100 altı, ${F.small_n} emir</span><b class="neg">%${fmt(F.small_pct, 1)}</b></div>
        <div class="dur-track"><i style="width:100%;background:var(--bad)"></i></div></div>
      <div class="dur-row"><div class="top"><span>$100 ve üstü</span><b>%${fmt(F.big_pct, 2)}</b></div>
        <div class="dur-track"><i style="width:${F.big_pct / F.small_pct * 100}%;background:var(--bench)"></i></div></div>`;
    $("#feeFoot").textContent = `Toplam ${money(F.total_usd, "USD", 2)} komisyon, ${money(F.volume_usd, "USD")} işlem hacmi üzerinden. Ders: daha az ama daha büyük emir.`;
    grow($("#feeDur"), ".dur-track i", 150);
  }
}
