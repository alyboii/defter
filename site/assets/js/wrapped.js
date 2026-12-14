import { $, fmt, money, months, dlabel, chip, reduce, sgn, grow } from "./util.js";

/** Wrapped: hikâye oynatıcı (kartlar, ilerleme çubuğu, klavye, paylaşım kartı). */
export function init(S) {
  const sum = S.summary;
  const I = S.insights;
  // ---------- wrapped
  const W = S.wrapped;
  const ink = "#0b0e0d";
  const kurKazanc = (W.rate_now / W.avg_rate_all - 1) * 100;
  const monthsLong = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
  const m26 = Array.from({ length: 12 }, (_, k) => (I.monthly.find(x => x.y === W.year && x.m === k + 1) || {}).pct ?? null);
  const beat = W.ytd - W.sp_ytd;
  const daysTR = ["Pzt", "Sal", "Çar", "Per", "Cum"];

  // mini grafikler
  const vizDots = () => {
    let h = "";
    for (let k = 0; k < W.orders; k++) h += `<i class="${k < W.trades ? "" : "off"}" style="--k:${k}"></i>`;
    return `<div class="dots">${h}</div><div class="legend-ink"><span><i></i>gerçekleşen</span><span><i class="off"></i>iptal ya da süresi dolan</span></div>`;
  };
  const RL = (S.insights.real || []).find((r) => r.year === W.year), RP = (S.insights.real || []).find((r) => r.year === W.year - 1);
  const vizReal = () => `<div class="race">
      <div><span>TL getirim, ${sgn(RL.try_pct)}</span><i class="bar me" style="width:100%"></i></div>
      <div><span>Enflasyon, ${sgn(RL.cpi_pct)}</span><i class="bar them" style="width:${RL.cpi_pct / RL.try_pct * 100}%"></i></div>
    </div>`;
  const vizRace = () => `<div class="race">
      <div><span>Ali, ${sgn(W.ytd)}</span><i class="bar me" style="width:100%"></i></div>
      <div><span>S&amp;P 500, ${sgn(W.sp_ytd)}</span><i class="bar them" style="width:${W.sp_ytd / W.ytd * 100}%"></i></div>
    </div>`;
  const vizMonths = () => {
    const mx = Math.max(...m26.filter(v => v != null).map(Math.abs));
    const bi = m26.indexOf(W.best_month.pct);
    return `<div class="mbars">${m26.map((v, k) => `<div class="${k === bi ? "best" : ""}">${v == null ? "" : `<i class="${v >= 0 ? "p" : "n"}" style="--k:${k};height:${Math.max(2, Math.abs(v) / mx * 50)}%"></i>`}</div>`).join("")}</div>
      <div class="mlabels">${months.map(m => `<span>${m[0]}</span>`).join("")}</div>`;
  };
  const vizHeat = () => {
    const mx = Math.max(...W.heat.flat());
    let h = "", k = 0;
    W.heat.forEach((row, d) => {
      h += `<span>${daysTR[d]}</span>`;
      row.forEach((v, c) => {
        const fav = daysTR[d] === W.fav_day.slice(0, 3) && c + 10 === W.fav_hour;
        h += `<i class="${v ? "" : "z"} ${fav ? "fav" : ""}" style="--s:${v / mx * 5};--k:${k++}"></i>`;
      });
    });
    h += `<span></span>` + [10, 12, 14, 16, 18, 20, 22].map(x => `<span class="hl">${x}</span>`).join("");
    return `<div class="hmap">${h}</div>`;
  };
  const kb = (v) => v >= 1e6 ? `₺${fmt(v / 1e6, 1)} mn` : v >= 1e4 ? `₺${fmt(v / 1e3)} bin` : money(v);
  const VS = W.vs;
  const vizVs = () => {
    const [a, b] = VS;
    const rows = [["İşlem", a.trades, b.trades], ["Hacim", kb(a.volume), kb(b.volume)], ["Getiri", sgn(a.ret), sgn(b.ret)],
      ["Yıl sonu", kb(a.end), kb(b.end)], ["Favori hisse", a.top, b.top], ["Favori saat", `${a.hour}:00`, `${b.hour}:00`]];
    return `<div class="yvs"><span></span><span class="h">${a.year}</span><span class="h">${b.year}</span>${rows.map(([l, x, y], k) =>
      `<span class="l" style="--k:${k}">${l}</span><span class="o num" style="--k:${k}">${x}</span><b class="num" style="--k:${k}">${y}</b>`).join("")}</div>`;
  };
  const TYPES = {
    sabir: { name: "Sabırlı Bahçıvan", label: "Sabır", val: (v) => `${v} gün`,
      body: (t) => `Kazanan hisselerini tipik olarak <b>${t.v} gün</b> tuttun. Ekiyorsun, suluyorsun, bekliyorsun.` },
    kesir: { name: "Kesirli Koleksiyoncu", label: "Kesirli hisse", val: (v) => `%${fmt(v)}`,
      body: (t) => `Kesirli hisse oranın <b>%${fmt(t.v)}</b>. Bütün pastayı değil, en iyi dilimleri alıyorsun.` },
    dolar: { name: "Dolar Avcısı", label: "Dolar alımı", val: (v) => `${v} kez`,
      body: (t) => `Bu yıl <b>${t.v} kez</b> dolar aldın. Kuru kollamak senin işin.` },
    gece: { name: "Gece Kuşu", label: "Gece mesaisi", val: (v) => `%${fmt(v)}`,
      body: (t) => `İşlemlerinin <b>%${fmt(t.v)}</b> kadarı gece 22'den sonra. Piyasa New York'ta, sen yataktasın.` },
  };
  const vizTraits = () => `<div class="traits">${Object.entries(W.traits).map(([k, t], i) => `
      <div class="${k === W.type ? "top" : ""}"><span>${TYPES[k].label}</span><b class="num">${TYPES[k].val(t.v)}</b>
        <em><i style="--w:${Math.max(.06, t.s)};--k:${i}"></i></em></div>`).join("")}</div>`;
  const [nDate, nTime] = W.night.dt.split(" ");
  const nH = +nTime.slice(0, 2), [, nM, nD] = nDate.split("-").map(Number);
  const nightWhen = nH < 6 ? `${nD} ${monthsLong[nM - 1]} gecesi, herkes uyurken` : `${nD} ${monthsLong[nM - 1]} akşamı`;
  const stars = Array.from({ length: 14 }, (_, k) => `<circle cx="${(k * 53) % 300 + 10}" cy="${(k * 37) % 130 + 8}" r="${k % 3 ? 1.6 : 2.6}" style="--k:${k}"/>`).join("");
  const vizNight = () => `<svg class="sky" viewBox="0 0 320 150" aria-hidden="true"><g fill="#e9efec">${stars}</g>
      <circle cx="250" cy="62" r="40" fill="var(--w-yellow)"/><circle cx="270" cy="48" r="36" fill="var(--w-ink)"/></svg>`;
  const art = {
    rocket: `<div class="art"><svg class="rocket" viewBox="0 0 168 168" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M84 18c24 17 32 45 26 82H58c-6-37 2-65 26-82z" fill="rgb(255 255 255 / .22)"/><circle cx="84" cy="62" r="11" fill="${ink}"/><path d="M58 100l-17 19 19 2M110 100l17 19-19 2"/><path d="M72 132c4 11 8 18 12 22 4-4 8-11 12-22" fill="#ffd23f"/></svg></div>`,
    coin: `<div class="art"><svg viewBox="0 0 168 168" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"><path d="M38 100v24c0 9 21 16 46 16s46-7 46-16v-24M38 76v24c0 9 21 16 46 16s46-7 46-16V76" /><path d="M38 52v24c0 9 21 16 46 16s46-7 46-16V52"/><ellipse cx="84" cy="52" rx="46" ry="16" fill="rgb(255 255 255 / .25)"/><path d="M84 44v16M78 48h9a4 4 0 0 1 0 8h-9"/></svg></div>`,
    trophy: `<div class="art"><svg viewBox="0 0 168 168" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M54 30h60v34a30 30 0 0 1-60 0z" fill="rgb(255 255 255 / .25)"/><path d="M54 42H34c0 20 10 30 24 32M114 42h20c0 20-10 30-24 32M84 94v24M62 138h44M70 118h28v20H70z"/><path d="M76 52l6 6 12-12"/></svg></div>`,
  };

  const stories = [
    { intro: true, title: "Giriş", c: "#e9efec" },
    { c: "var(--w-blue)", title: "Yılın temposu", top: `${W.year}'da`, to: W.trades, huge: fmt(W.trades),
      body: `işlem yaptın. <b>${W.orders} emir</b> verdin, %${fmt(W.fill_rate)}'i gerçekleşti. Gerisi fikir değiştirmekti.`, viz: vizDots() },
    { c: "var(--w-orange)", title: "Yılın hissesi", top: "Yılın hissesi", huge: W.top_symbol,
      body: `<b>${W.top_symbol_trades} işlem</b>, ${money(W.top_symbol_volume)} hacim. Uzaya hiç bu kadar yakın olmamıştın.`, viz: art.rocket },
    { c: "var(--w-aqua)", title: "Yılın getirisi", top: "Yılın getirisi", to: W.ytd, dec: 1, pre: "+%", size: 92, huge: sgn(W.ytd),
      body: `Aynı dönemde S&amp;P 500, TL bazında ${sgn(W.sp_ytd)} getirdi. Endeksi <b>${fmt(beat, 1)} puan</b> geçtin.`, viz: vizRace() },
    ...(RL ? [{ c: "var(--w-orange)", title: "Gerçek getirin", top: "Enflasyondan sonra", to: Math.abs(RL.real_pct), dec: 1, pre: RL.real_pct >= 0 ? "+%" : "−%", size: 92, huge: sgn(RL.real_pct),
      body: `Fiyatlar ${sgn(RL.cpi_pct)} arttı; senin TL getirinden arta kalan bu. Dolar bazında <b>${sgn(RL.usd_pct)}</b>.${RP ? ` ${RP.year}'te <b>${sgn(RP.real_pct)}</b> idi.` : ""}`, viz: vizReal() }] : []),
    { c: "var(--w-yellow)", title: "En iyi ayın", top: "En iyi ayın", huge: monthsLong[W.best_month.m - 1], size: 84,
      body: `<b>${sgn(W.best_month.pct)}</b> ile yılın zirvesi. ${monthsLong[W.worst_month.m - 1]}'daki ${sgn(W.worst_month.pct)}'yi saymazsak, dümdüz bir tırmanış.`, viz: vizMonths() },
    { c: "var(--w-blue)", title: "Dolar maliyetin", top: "Ortalama dolar alış kurun", to: W.avg_rate_all, dec: 2, huge: fmt(W.avg_rate_all, 2), size: 96,
      body: `Bugün kur <b>${fmt(W.rate_now, 2)}</b>. Dolar alma zamanlaması Ali'ye <b>%${fmt(kurKazanc, 1)}</b> kazandırdı.`, viz: art.coin },
    { c: "var(--w-orange)", title: "Favori saatin", top: `En sevdiğin an, ${W.fav_day}`, huge: `${String(W.fav_hour).padStart(2, "0")}:00`, size: 100,
      body: `İstanbul kapanışa hazırlanırken New York'un açılışını bekliyorsun.`, viz: vizHeat() },
    { c: "var(--w-ink)", dark: true, title: "Gece kuşu", top: "Gece kuşu", huge: nTime, size: 110,
      body: `${nightWhen} <b>${W.night.symbol}</b> ${W.night.side === "buy" ? "aldın" : "sattın"}. Bu yıl işlemlerinin <b>%${fmt(W.night.share)}</b> kadarı gece 22'den sonra.`, viz: vizNight(), cls: "night" },
    { c: "var(--w-aqua)", title: "En iyi işlemin", top: "En iyi işlemin", to: W.best_trade.pct, pre: "+%", huge: `+%${fmt(W.best_trade.pct)}`, size: 96,
      body: `<b>${W.best_trade.symbol}</b> fonunu ${W.best_trade.days} gün tuttun. Sabır bu yıl da kazandırdı.`, viz: art.trophy },
    ...(VS ? [{ c: "var(--w-yellow)", title: "Geçen yılın sen'i", top: "Ortalama emrin", huge: `×${fmt(VS[1].avg / VS[0].avg, 1)}`, size: 104,
      body: `${money(VS[0].avg)} → <b>${money(VS[1].avg)}</b>. ${VS[1].avg >= VS[0].avg ? "Daha az tereddüt, daha büyük adımlar." : "Daha küçük ama daha sık adımlar."}`, viz: vizVs() }] : []),
    { c: "var(--w-blue)", title: "Yatırımcı tipin", top: "Yatırımcı tipin", huge: TYPES[W.type].name, size: 62, cls: "type",
      body: TYPES[W.type].body(W.traits[W.type]), viz: vizTraits() },
  ];

  const sp = W.spark, spMin = Math.min(...sp), spMax = Math.max(...sp);
  const spD = sp.map((v, i) => `${i ? "L" : "M"}${(i / (sp.length - 1) * 300).toFixed(1)},${(52 - (v - spMin) / (spMax - spMin) * 48).toFixed(1)}`).join("");
  const tweet = encodeURIComponent(`${W.year} yatırım özetim: ${sgn(W.ytd)} getiri (S&P 500'ü ${fmt(beat, 1)} puan geçtim), ${W.trades} işlem, yılın hissesi ${W.top_symbol}. Kendi Midas ekstrelerimden, pandas ve SQL ile çıkardım.`);
  const mark = `<svg width="18" height="18" viewBox="0 0 22 22" aria-hidden="true"><rect x="1" y="1" width="20" height="20" rx="6" fill="#338ced"/><path d="M6 15.5 9.5 11l3 2.5L16.5 7" fill="none" stroke="#0b0e0d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const storyHTML = (s) => {
    if (s.intro) return `<div class="story intro">
      <div class="shapes" aria-hidden="true">
        <i style="--k:0;--t:rotate(0deg);left:8px;top:20px;width:150px;height:150px;border-radius:50%;background:var(--w-blue)"></i>
        <i style="--k:1;--t:rotate(14deg);left:150px;top:4px;width:120px;height:120px;border-radius:22px;background:var(--w-orange)"></i>
        <i style="--k:2;--t:rotate(0deg);left:196px;top:132px;width:130px;height:130px;border-radius:130px 0 0 0;background:var(--w-aqua)"></i>
        <i style="--k:3;--t:rotate(-12deg);left:40px;top:186px;width:150px;height:56px;border-radius:28px;background:var(--w-yellow)"></i>
      </div>
      <div class="huge num" data-in style="--i:2">${W.year}</div>
      <p data-in style="--i:3">Defterimin yılı, ${["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz", "on", "on bir", "on iki"][stories.length - 1]} kartta.</p>
      <div class="hint" data-in style="--i:4">${mark} Dokun ya da bekle</div>
    </div>`;
    return `<div class="story ${s.cls || ""} ${s.dark ? "dark" : ""}" style="background:${s.c}">
      <div class="deco" aria-hidden="true"><i class="a"></i><i class="b"></i></div>
      <div class="kick" data-in style="--i:0">${s.top}</div>
      <div class="huge num" data-in style="--i:1;${s.size ? `--fs:${s.size}px` : ""}" ${s.to != null ? `data-to="${s.to}" data-dec="${s.dec || 0}" data-pre="${s.pre || ""}"` : ""}>${s.huge}</div>
      <p data-in style="--i:2">${s.body}</p>
      <div class="viz" data-in style="--i:3">${s.viz}</div>
    </div>`;
  };
  const shareHTML = `<div class="story share">
      <div class="share-card" data-in style="--i:0">
        <div class="sc-head"><span style="display:flex;align-items:center;gap:8px">${mark}defter.</span><span>${W.year} özeti</span></div>
        <div class="sc-big num">${sgn(W.ytd)}</div>
        <div class="sc-sub">yıllık getiri, S&amp;P 500'ü ${fmt(beat, 1)} puan geçti</div>
        <svg class="sc-spark" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">
          <path d="${spD}L300,56L0,56Z" fill="rgb(51 140 237 / .18)"/><path d="${spD}" fill="none" stroke="#338ced" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
        <div class="sc-grid">
          <div style="background:var(--w-blue)"><b class="num">${W.trades}</b><span>işlem</span></div>
          <div style="background:var(--w-orange)"><b>${W.top_symbol}</b><span>yılın hissesi</span></div>
          <div style="background:var(--w-aqua)"><b>${monthsLong[W.best_month.m - 1]}</b><span>en iyi ay, ${sgn(W.best_month.pct)}</span></div>
          <div style="background:var(--w-yellow)"><b class="num">${fmt(W.avg_rate_all, 2)}</b><span>ortalama dolar kurum</span></div>
        </div>
      </div>
      <a class="btn" data-in style="--i:1" href="https://twitter.com/intent/tweet?text=${tweet}" target="_blank" rel="noopener">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-6.9L4.8 22H1.7l8.1-9.3L1 2h7l4.8 6.3zm-1.2 18h1.7L7.4 3.9H5.6z"/></svg>
        X'te paylaş</a>
      <div class="sc-foot" data-in style="--i:2">Kendi aracı kurum ekstrelerimden üretildi</div>
    </div>`;

  const storiesEl = $("#stories"), progEl = $("#progress"), stepsEl = $("#wSteps"), phone = $("#phone");
  storiesEl.innerHTML = stories.map(storyHTML).join("") + shareHTML;
  const all = [...stories, { title: "Paylaşım kartı", c: "#e9efec" }];
  progEl.innerHTML = all.map(() => "<div><i></i></div>").join("");
  stepsEl.innerHTML = all.map((s, i) => `<li><button data-i="${i}"><i class="sw" style="background:${s.c}"></i>${s.title}</button></li>`).join("");

  function countUp(el) {
    const to = +el.dataset.to, dec = +el.dataset.dec, pre = el.dataset.pre;
    if (reduce) return;
    const t0 = performance.now(), dur = 1000;
    const st = (t) => {
      const p = Math.min(1, (t - t0 - 150) / dur), e = p < 0 ? 0 : 1 - Math.pow(1 - p, 4);
      el.textContent = pre + fmt(to * e, dec);
      if (p < 1) requestAnimationFrame(st);
    };
    requestAnimationFrame(st);
  }

  let cur = 0, timer = null, t0 = 0, paused = false, elapsed = 0, hover = false;
  const DUR = 5600;
  const storyEls = [...storiesEl.children];
  function go(i) {
    cur = (i + all.length) % all.length; elapsed = 0; t0 = performance.now();
    storyEls.forEach((el, k) => el.classList.toggle("active", k === cur));
    [...progEl.children].forEach((p, k) => p.firstChild.style.width = k < cur ? "100%" : "0");
    stepsEl.querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-current", k === cur));
    const isDark = ["intro", "share", "dark"].some((c) => storyEls[cur].classList.contains(c));
    phone.classList.toggle("dark", isDark);
    progEl.style.opacity = cur === all.length - 1 ? 0 : 1;
    const h = storyEls[cur].querySelector("[data-to]"); if (h) countUp(h);
  }
  function setPaused(v) {
    if (v === paused) return;
    if (v) elapsed += performance.now() - t0; else t0 = performance.now();
    paused = v; phone.classList.toggle("is-paused", v && cur < all.length - 1);
  }
  function tick(t) {
    if (!paused && cur < all.length - 1) {
      const p = Math.min(1, (elapsed + t - t0) / DUR);
      progEl.children[cur].firstChild.style.width = p * 100 + "%";
      if (p >= 1) go(cur + 1);
    }
    timer = requestAnimationFrame(tick);
  }
  phone.addEventListener("pointerenter", () => setPaused(true));
  phone.addEventListener("pointerleave", () => setPaused(false));
  phone.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { go(cur + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { go(cur - 1); e.preventDefault(); }
    else if (e.key === " ") { setPaused(!paused); e.preventDefault(); }
  });
  $(".tap.prev").addEventListener("click", () => go(cur - 1));
  $(".tap.next").addEventListener("click", () => go(cur + 1));
  stepsEl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.i); });
  // görünür olunca başla
  new IntersectionObserver(([en]) => { if (en.isIntersecting && !timer) { go(0); if (!reduce) timer = requestAnimationFrame(tick); } }, { threshold: .5 }).observe(phone);
  go(0);
}
