import { $, fmt, money, months, reduce, sgn } from "./util.js";

/**
 * Yılın özeti: sayfa genişliğinde, afiş gibi kartlar. Her kartın görseli gerçek veriden çizilir
 * (işlem günleri, aylık getiriler, elde tutulan gün sayısı...). Kart, basılan noktadan açılarak gelir.
 */
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const DUR = 6000;

export function init(S) {
  const W = S.wrapped, stage = $("#wr"), cardsEl = $("#wrCards"), bar = $("#wrBar"), pauseBtn = $("#wrPause");
  const T = S.trades.filter((t) => t.d.startsWith(String(W.year)));
  const dayOf = (d) => (Date.UTC(...d.split("-").map((v, i) => +v - (i === 1))) - Date.UTC(W.year, 0, 1)) / 864e5;
  const path = (a, w, h, lo, hi, n = a.length) => a.map((v, i) => `${i ? "L" : "M"}${(i / (n - 1) * w).toFixed(1)},${(h - (v - lo) / (hi - lo) * h).toFixed(1)}`).join("");
  const chars = (s) => [...s].map((c, i) => `<span style="--k:${i}"><i>${c}</i></span>`).join("");
  const big = (s, cls = "") => `<div class="wr-big num ${cls}" role="text" aria-label="${s}">${chars(s)}</div>`;
  const foot = (b, p) => `<div class="wr-foot">${big(b)}<p>${p}</p></div>`;

  // --- görseller
  const spark = W.spark, spLo = Math.min(...spark), spHi = Math.max(...spark);
  const introArt = `<svg class="wr-line" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path d="${path(spark, 1000, 400, spLo, spHi)}"/></svg>`;

  // yılın barkodu: her işlem, yapıldığı günün yerinde bir çizgi
  const seen = {};
  const barcode = `<div class="wr-code" aria-hidden="true">${T.map((t, k) => {
    const n = (seen[t.d] = (seen[t.d] || 0) + 1) - 1;
    return `<i class="${t.side}" style="--x:${(dayOf(t.d) / 365 * 100).toFixed(2)};--n:${n};--k:${k}"></i>`;
  }).join("")}<div>${months.map((m) => `<span>${m}</span>`).join("")}</div></div>
    <div class="wr-key" aria-hidden="true"><span><i class="buy"></i>alış</span><span><i class="sell"></i>satış</span></div>`;

  const n = W.top_symbol_trades;
  const echo = `<div class="wr-echo" style="--n:${n}" role="text" aria-label="${W.top_symbol}">${Array.from({ length: n }, (_, k) => `<b style="--k:${n - 1 - k}">${W.top_symbol}</b>`).join("")}</div>`;

  const B = S.bench_series, i0 = Math.max(0, B.date.findIndex((d) => d >= `${W.year}-01-01`) - 1);
  const reb = (a) => a.slice(i0).map((v) => ((100 + v) / (100 + a[i0]) - 1) * 100);
  const mine = reb(B["Portföyüm"]), sp = reb(B["S&P 500"]);
  const lo = Math.min(...mine, ...sp), hi = Math.max(...mine, ...sp);
  const endY = (a) => (1 - (a[a.length - 1] - lo) / (hi - lo)) * 100;
  const race = `<div class="wr-race" aria-hidden="true"><svg viewBox="0 0 1000 400" preserveAspectRatio="none"><path class="sp" d="${path(sp, 1000, 400, lo, hi)}"/><path class="me" d="${path(mine, 1000, 400, lo, hi)}"/></svg>
      <span class="me" style="top:${endY(mine)}%">Portföyüm</span><span class="sp" style="top:${endY(sp)}%">S&amp;P 500</span></div>`;

  const m12 = Array.from({ length: 12 }, (_, k) => (S.insights.monthly.find((x) => x.y === W.year && x.m === k + 1) || {}).pct ?? 0);
  const up = Math.max(...m12, 0), dn = Math.max(...m12.map((v) => -v), 0);
  const bars = `<div class="wr-months" style="--base:${(up / (up + dn) * 100).toFixed(1)}%" aria-hidden="true">${m12.map((v, k) => `<div class="${k + 1 === W.best_month.m ? "best" : ""}"><i class="${v < 0 ? "dn" : ""}" style="--h:${(Math.abs(v) / (up + dn) * 100).toFixed(1)}%;--k:${k}"></i><span>${months[k]}</span></div>`).join("")}</div>`;

  // elde tutulan her gün bir nokta
  const days = W.best_trade.days, cols = 53;
  const dots = (c) => { let h = ""; for (let k = 0; k < days; k++) h += `<circle cx="${(k % c) * 10 + 5}" cy="${Math.floor(k / c) * 10 + 5}" r="3.1"/>`; return `<svg preserveAspectRatio="xMinYMid" viewBox="0 0 ${c * 10} ${Math.ceil(days / c) * 10}">${h}</svg>`; };
  const dayGrid = `<div class="wr-days" aria-hidden="true"><div class="wide">${dots(cols)}</div><div class="tall">${dots(28)}</div></div>`;

  // yatırımcı tipi: dört huy, dört yaprak
  const TYPES = {
    sabir: ["Sabırlı Bahçıvan", "sabır", (v) => `${v} gün`, (v) => `Kazandıran hisselerimi tipik olarak <b>${v} gün</b> tutuyorum. Ekiyorum, suluyorum, bekliyorum.`],
    kesir: ["Kesirli Koleksiyoncu", "kesirli hisse", (v) => `%${fmt(v)}`, (v) => `İşlemlerimin <b>%${fmt(v)}</b> kadarı kesirli hisse. Bütün pastayı değil, en iyi dilimleri alıyorum.`],
    dolar: ["Dolar Avcısı", "dolar alımı", (v) => `${v} kez`, (v) => `Bu yıl <b>${v} kez</b> dolar aldım. Kuru kollamak benim işim.`],
    gece: ["Gece Kuşu", "gece işlemi", (v) => `%${fmt(v)}`, (v) => `İşlemlerimin <b>%${fmt(v)}</b> kadarı gece 22'den sonra.`],
  };
  const flower = `<svg class="wr-flower" viewBox="-250 -250 500 500" aria-hidden="true">${Object.entries(W.traits).map(([k, t], i) => {
    const L = 95 + 125 * t.s, a = -45 + i * 90, r = a * Math.PI / 180, lx = Math.sin(r) * L * 0.62, ly = -Math.cos(r) * L * 0.62;
    return `<g class="p${i}" style="--k:${i}"><path transform="rotate(${a})" d="M0 0C${-L * 0.62} ${-L * 0.34} ${-L * 0.5} ${-L} 0 ${-L}C${L * 0.5} ${-L} ${L * 0.62} ${-L * 0.34} 0 0Z"/>
      <text x="${lx}" y="${ly}"><tspan>${TYPES[k][2](t.v)}</tspan><tspan class="l" x="${lx}" dy="17">${TYPES[k][1]}</tspan></text></g>`;
  }).join("")}</svg>`;

  // --- metinler
  const [nDate, nTime] = W.night.dt.split(" "), [, nM, nD] = nDate.split("-").map(Number);
  const nWhen = `${nD} ${MONTHS[nM - 1]} ${+nTime.slice(0, 2) < 6 ? "gecesi" : "akşamı"}`;
  const vol = W.top_symbol_volume >= 1e4 ? `₺${fmt(W.top_symbol_volume / 1e3)} bin` : money(W.top_symbol_volume);
  const tweet = encodeURIComponent(`${W.year} yatırım özetim: ${sgn(W.ytd)} getiri, ${W.trades} işlem, yılın hissesi ${W.top_symbol}. Kendi Midas ekstrelerimden, pandas ve SQL ile çıkardım.`);
  const best = MONTHS[W.best_month.m - 1], ty = TYPES[W.type];

  const cards = [
    { id: "intro", t: "Giriş", h: `${big(String(W.year))}${introArt}<p class="wr-lead">Yatırımla geçen bir yılın özeti.</p>` },
    { id: "tempo", t: "Yılın temposu", h: barcode + foot(fmt(W.trades), `işlem yaptım. Yukarıdaki her çizgi biri. <b>${W.orders} emir</b> vermiştim, kalanında fikir değiştirdim.`) },
    { id: "hisse", t: "Yılın hissesi", h: `${echo}<p class="wr-lead"><b>${n} işlem</b>, ${vol} hacim. Bu yıl en çok onunla uğraştım.</p>` },
    { id: "getiri", t: "Yılın getirisi", h: race + foot(sgn(W.ytd), `yılbaşından bu yana getirim. S&amp;P 500, TL bazında <b>${sgn(W.sp_ytd)}</b> getirdi.`) },
    { id: "ay", t: "En iyi ayım", h: bars + foot(best, `<b>${sgn(W.best_month.pct)}</b> ile yılın zirvesi. En zoru ${MONTHS[W.worst_month.m - 1]} oldu, ${sgn(W.worst_month.pct)}.`) },
    { id: "gece", t: "Gece kuşu", h: `<div class="wr-moon" aria-hidden="true"></div>${foot(nTime, `${nWhen}, <b>${W.night.symbol}</b> ${W.night.side === "buy" ? "aldım" : "sattım"}. Bu yılki işlemlerimin %${fmt(W.night.share)} kadarı 22'den sonra.`)}` },
    { id: "sabir", t: "En iyi işlemim", h: dayGrid + foot(`+%${fmt(W.best_trade.pct)}`, `<b>${W.best_trade.symbol}</b> fonundan. Her nokta elimde tuttuğum bir gün, toplam <b>${fmt(days)} gün</b>.`) },
    { id: "tip", t: "Yatırımcı tipim", h: `${flower}<div class="wr-type"><h3>${ty[0].replace(" ", "<br>")}</h3><p>${ty[3](W.traits[W.type].v)}</p></div>` },
    { id: "son", t: "Özet", h: `<div class="wr-end">
        <div class="a"><span>Yılın getirisi</span><b class="num">${sgn(W.ytd)}</b></div>
        <div class="b"><span>İşlem</span><b class="num">${W.trades}</b></div>
        <div class="c"><span>Yılın hissesi</span><b>${W.top_symbol}</b></div>
        <div class="d"><span>En iyi ay</span><b>${best}</b></div>
        <div class="e"><b>defter. ${W.year}</b><div><button type="button" id="wrAgain">Baştan izle</button><a href="https://twitter.com/intent/tweet?text=${tweet}" target="_blank" rel="noopener">X'te paylaş</a></div></div>
      </div>` },
  ];
  cardsEl.innerHTML = cards.map((c, i) => `<article class="wr-card wr-${c.id}" aria-label="${c.t}" aria-hidden="true" inert>${i && i < cards.length - 1 ? `<div class="wr-kick">${c.t}</div>` : ""}${c.h}</article>`).join("");
  bar.innerHTML = cards.map((c, i) => `<button type="button" data-i="${i}" aria-label="${c.t}"><i></i></button>`).join("");

  // --- oynatıcı
  const els = [...cardsEl.children], segs = [...bar.children];
  let cur = -1, raf = 0, last = 0, spent = 0, paused = reduce, visible = false, started = false;
  function go(i, x = 100, y = 50) {
    i = Math.max(0, Math.min(cards.length - 1, i));
    if (i === cur) return;
    els.forEach((el, k) => { el.classList.toggle("under", k === cur); el.classList.remove("active"); });
    const el = els[i];
    el.style.setProperty("--cx", x + "%"); el.style.setProperty("--cy", y + "%");
    void el.offsetWidth; // animasyonlar her gelişte baştan başlasın
    el.classList.add("active");
    els.forEach((e, k) => { e.inert = k !== i; e.setAttribute("aria-hidden", k !== i); });
    cur = i; spent = 0; stage.dataset.card = cards[i].id;
    segs.forEach((b, k) => { b.firstChild.style.transform = `scaleX(${k < i ? 1 : 0})`; b.setAttribute("aria-current", k === i); });
  }
  function setPaused(v) {
    paused = v;
    pauseBtn.setAttribute("aria-label", v ? "Oynat" : "Duraklat"); pauseBtn.classList.toggle("off", v);
  }
  function tick(t) {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(100, t - last); last = t;
    if (!paused && !holding && cur < cards.length - 1) {
      spent += dt;
      segs[cur].firstChild.style.transform = `scaleX(${Math.min(1, spent / DUR)})`;
      if (spent >= DUR) go(cur + 1);
    }
    raf = requestAnimationFrame(tick);
  }

  // kısa basış kart değiştirir, basılı tutmak durdurur
  let holding = false, timer = 0, held = false;
  cardsEl.addEventListener("pointerdown", () => { held = false; timer = setTimeout(() => { holding = held = true; }, 220); });
  const release = () => { clearTimeout(timer); holding = false; };
  addEventListener("pointerup", release); addEventListener("pointercancel", release);
  cardsEl.addEventListener("click", (e) => {
    if (held || e.target.closest("a,button")) return;
    const b = stage.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 100, y = (e.clientY - b.top) / b.height * 100;
    go(cur + (x < 30 ? -1 : 1), x, y);
  });
  bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.i); });
  $("#wrPrev").addEventListener("click", () => go(cur - 1, 0));
  $("#wrNext").addEventListener("click", () => go(cur + 1));
  pauseBtn.addEventListener("click", () => setPaused(!paused));
  $("#wrAgain").addEventListener("click", () => go(0, 0));
  stage.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") go(cur + 1); else if (e.key === "ArrowLeft") go(cur - 1, 0);
    else if (e.key === " " && e.target === stage) setPaused(!paused); else return;
    e.preventDefault();
  });
  setPaused(paused);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!visible) return;
    if (!started) { started = true; go(0); }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }, { threshold: 0.45 }).observe(stage);
}
