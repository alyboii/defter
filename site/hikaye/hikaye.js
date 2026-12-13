import { $, fmt, money, months, sgn, reduce } from "../assets/js/util.js";

/**
 * "Defterim, dünyayla birlikte": kaydırmayla ilerleyen hikâye.
 * Her sahne (act) kendi ilerlemesini (0..1) kaydırma konumundan hesaplar;
 * film sahnesinde kaydırma bir oynatma kafasıdır ve yumuşatılarak (lerp) izlenir.
 */
const CAT = {
  "savaş": ["Savaş", "#eb6263"], "merkez_bankası": ["Merkez bankası", "#338ced"], "siyaset": ["Siyaset", "#00a888"],
  "ticaret_savaşı": ["Ticaret savaşı", "#d9960a"], "kriz": ["Kriz", "#e76624"], "teknoloji": ["Teknoloji", "#b48cf2"],
};
const cat = (c) => CAT[c] || [c, "#7d8a83"];
let scene = "intro"; // kameranın şu an baktığı bölüm

// olayların haritadaki yeri (tarih → enlem, boylam)
const DC = [38.9, -77.04], TOKYO = [35.68, 139.69], TEL_AVIV = [32.08, 34.78], TAHRAN = [35.69, 51.39], HURMUZ = [26.57, 56.25];
const PLACE = {
  "2024-04-13": TEL_AVIV, "2024-08-05": TOKYO, "2024-09-18": DC, "2024-10-01": [31.6, 35.1], "2024-11-05": [38.6, -77.6],
  "2025-01-27": [30.27, 120.15], "2025-04-02": [39.4, -76.5], "2025-04-09": [39.9, -76.9], "2025-06-13": TAHRAN,
  "2025-06-22": [34.88, 50.99], "2025-06-24": [25.29, 51.53], "2025-09-17": [38.3, -77.4], "2025-10-01": [38.9, -76.4],
  "2025-12-19": [35.2, 139.2], "2026-01-30": [40.71, -74.0], "2026-02-20": [38.0, -76.9], "2026-02-28": HURMUZ,
  "2026-04-08": [27.4, 55.2], "2026-06-16": [36.1, 140.1], "2026-07-08": [35.1, 51.9], "2026-09-16": [39.2, -77.8],
  "2026-11-03": [38.5, -76.7], "2026-11-20": [37.35, -121.95],
};
const monthsLong = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const longDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${monthsLong[m - 1]} ${y}`; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - Math.pow(1 - t, 3);

function progress(el) {
  const r = el.getBoundingClientRect(), travel = el.offsetHeight - innerHeight;
  return travel > 0 ? clamp(-r.top / travel) : (r.top < innerHeight ? 1 : 0);
}

async function boot() {
  const S = await (await fetch("../data/site.json", { cache: "no-cache" })).json();
  intro(S);
  const photos = await fetch("../data/photos.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const globe = { focus() {}, frame() {}, look() {} };
  const film = makeFilm(S, globe, photos), peak = makePeak(S), race = makeRace(S);
  year(S); ending(S); player();
  loadGlobe(S, globe);
  load3d(S);
  plak(S);
  const cam = camera(film);

  const bar = $("#pageBar");
  const loop = () => {
    const doc = document.documentElement;
    bar.style.setProperty("--p", clamp(scrollY / (doc.scrollHeight - innerHeight)));
    film(); peak(); race(); cam(globe);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/* ---------- 3D küre: WebGL yoksa ya da yüklenemezse sayfa küresiz çalışır */
async function loadGlobe(S, proxy) {
  const cv = $("#globe");
  try {
    const { createGlobe } = await import("./globe.js");
    const evs = S.events.map((e) => ({ ...e, lat: (PLACE[e.date] || DC)[0], lon: (PLACE[e.date] || DC)[1], color: cat(e.category)[1] }));
    const g = await createGlobe(cv, evs);
    Object.assign(proxy, g);
    cv.classList.add("ready");
  } catch (err) {
    console.warn("3D küre yüklenemedi:", err);
  }
}

/* ---------- yılın plağı: görününce iğne bir tur atar */
async function plak(S) {
  const { buildModel, buildUserModel, drawRecord, storyImage } = await import("./plak.js");
  await document.fonts.ready;
  const cv = $("#plakCv"), g = cv.getContext("2d"), tip = $("#plakTip"), sec = $("#plak");
  const myYears = [...new Set(S.trades.map((t) => +t.d.slice(0, 4)))].filter((y) => (S.wrapped.vs || []).some((v) => v.year === y) || y === S.wrapped.year);
  let user = null; // yüklenen ekstrelerin birleşik hâli
  const ledeMine = $("#plakLede").textContent;
  const model = (y) => (user ? buildUserModel(user, y, S.events, cat) : buildModel(S, y, cat));
  let M = model(S.wrapped.year), t = 0, t0 = 0, hover = null, hits = [], size = 0;
  const fit = () => { size = cv.clientWidth; const dpr = Math.min(devicePixelRatio, 2); cv.width = cv.height = Math.round(size * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  const draw = () => { hits = drawRecord(g, size, M, t, { hover }); };
  const syms = () => {
    $("#plakSyms").innerHTML = M.syms.slice(0, 8).map(([s, a]) => `<span style="--c:${M.color.get(s)}"><i></i>${s}</span>`).join("");
    $("#plakH").innerHTML = user ? `Senin ${M.year}'n,<br>tek bir plakta.` : `${M.year},<br>tek bir plakta.`;
    $("#plakWave").innerHTML = user
      ? "<b>İç dalga</b> para hareketlerin: yatırdığın gün dışa yeşil, çektiğin gün içe kırmızı."
      : "<b>İç dalga</b> her gün: yükselen gün dışa yeşil, düşen gün içe kırmızı.";
    $(".plak-disc").classList.toggle("user", !!user);
    $("#plakLede").textContent = user
      ? "Bu plak senin ekstrenden çizildi. Ortadaki rakam sattığın hisselerdeki getirin; günlük fiyat gerekmediği için hesap tamamen cihazında yapıldı."
      : ledeMine;
  };
  const yearsUI = (ys, sel) => {
    $("#plakYears").innerHTML = ys.map((y) => `<button type="button" data-y="${y}" aria-pressed="${y === sel}">${y}</button>`).join("");
  };
  const play = () => {
    if (reduce) { t = 1; draw(); return; }
    t0 = performance.now(); t = 0;
    const step = (now) => { t = Math.min(1, (now - t0) / 4200); draw(); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  yearsUI(myYears, M.year);
  $("#plakYears").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    document.querySelectorAll("#plakYears button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    M = model(+b.dataset.y); syms(); play();
  });
  $("#plakPlay").addEventListener("click", play);
  $("#plakSave").addEventListener("click", async () => {
    const btn = $("#plakSave"), old = btn.textContent; btn.textContent = "Hazırlanıyor…";
    const blob = await storyImage(M, { url: "alyboii.github.io/defter", title: user ? "Benim plağım" : "Yılın plağı" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${user ? "plagim" : "yilin-plagi"}-${M.year}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); btn.textContent = old;
  });
  cv.addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = (size * 0.03) ** 2;
    hits.forEach((h) => { const d = (h.x - x) ** 2 + (h.y - y) ** 2; if (d < bd) { bd = d; best = h.k; } });
    if (best !== hover) {
      hover = best; draw(); tip.classList.toggle("on", best != null);
      if (best != null) {
        const tr = M.trades[best];
        tip.style.setProperty("--c", M.color.get(tr.s));
        tip.innerHTML = `<small>${tr.side === "buy" ? "Alım" : "Satış"} · ${longDate(tr.d)}</small>${tr.s} · ${money(tr.a)}<em>${tr.m === "us" ? "ABD" : "BIST"} · saat ${String(tr.h).padStart(2, "0")}:00 civarı</em>`;
      }
    }
    if (best != null) { tip.style.left = e.clientX + "px"; tip.style.top = e.clientY + "px"; }
  });
  cv.addEventListener("pointerleave", () => { hover = null; tip.classList.remove("on"); draw(); });

  // ---- kendi ekstreni yükle: dosya tarayıcıda okunur, hiçbir yere gönderilmez
  const drop = $("#plakDrop"), msg = $("#plakMsg"), file = $("#plakFile"), mine = $("#plakMine");
  const defaultMsg = msg.textContent;
  const fxDay = new Map(S.series.date.map((d, i) => [d, S.series.value_usd[i] > 1 ? S.series.value[i] / S.series.value_usd[i] : null]));
  const fxAt = (iso) => fxDay.get(iso) || null;
  const state = (cls, text) => { drop.classList.remove("busy", "err", "ok"); if (cls) drop.classList.add(cls); msg.textContent = text; };
  const load = async (files) => {
    const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!pdfs.length) return state("err", "PDF bulunamadı. Midas'ın PDF hesap ekstresini seç.");
    state("busy", pdfs.length > 1 ? `${pdfs.length} ekstre okunuyor…` : "Ekstre okunuyor…");
    try {
      const E = await import("./ekstre.js");
      const parts = [];
      for (const f of pdfs) parts.push(await E.parseFile(f));
      const C = E.combine(parts, fxAt);
      if (!C.trades.length) throw new Error(parts.some((p) => p.midas) ? "Bu ekstrede gerçekleşmiş işlem bulunamadı." : "Bu bir Midas hesap ekstresine benzemiyor.");
      user = C;
      const y = C.years[C.years.length - 1];
      yearsUI(C.years, y); M = model(y); syms(); play();
      const mk = C.markets.map((m) => (m === "us" ? "ABD" : "BIST")).join(" + ");
      state("ok", `${C.trades.length} işlem okundu (${mk}). Plağın hazır; yıl seçip görselini indirebilirsin.`);
      mine.hidden = false;
      sec.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    } catch (e) {
      state("err", e.message || "Ekstre okunamadı.");
    }
  };
  file.addEventListener("change", () => { if (file.files.length) load(file.files); file.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { if (e.dataTransfer?.files?.length) load(e.dataTransfer.files); });
  mine.addEventListener("click", () => {
    user = null; mine.hidden = true; state(null, defaultMsg);
    yearsUI(myYears, S.wrapped.year); M = model(S.wrapped.year); syms(); play();
  });

  fit(); syms(); draw();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { fit(); draw(); }, 120); });
  let played = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !played) { played = true; play(); } }, { threshold: 0.35 }).observe(sec);
}

/* ---------- zaman tüneli ve portföy şehri: yaklaşınca yüklenir */
function load3d(S) {
  const go = async () => {
    try {
      await document.fonts.ready;
      const { createTunnel } = await import("./scenes3d.js");
      const D = S.series.date, V = S.series.value, I = S.series.invested;
      const tn = $("#tunel"), tDate = $("#tnDate"), tVal = $("#tnVal"), tSub = $("#tnSub");
      let lastI = -1;
      createTunnel($("#tunnelCv"), S, cat, () => progress(tn), (i) => {
        if (i === lastI) return; lastI = i;
        tDate.textContent = longDate(D[i]);
        const v = V[i] || 0, inv = I[i] || 0;
        tVal.textContent = v < 50 ? "Portföy boştu" : money(v);
        tVal.classList.toggle("empty", v < 50);
        const pnl = inv > 0 ? (v / inv - 1) * 100 : 0;
        tSub.innerHTML = inv > 0 && v >= 50 ? `<span style="color:var(--${pnl >= 0 ? "good" : "bad"})">${sgn(pnl)}</span> yatırdığıma göre` : "";
      });
    } catch (err) {
      console.warn("3D sahneler yüklenemedi:", err);
      document.querySelectorAll(".s3-fallback").forEach((el) => (el.hidden = false));
    }
  };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "1200px 0px" });
  io.observe($("#tunel"));
}

/* sahneye göre kamera: hangi bölüm ekranın ortasındaysa küre oraya göre konumlanır */
let globeRef = { pick: () => -1 };
function camera(film) {
  // dikey ekranda (telefon) küre üstte, yatayda sağda durur
  const tall = () => innerWidth / innerHeight < 1;
  const shots = {
    intro: () => (tall() ? { dist: 5.2, offX: 0, offY: 0.55, tint: "#338ced" } : { dist: 4.0, offX: 1.05, offY: 0, tint: "#338ced" }),
    film: () => (tall() ? { dist: 5.4, offX: 0, offY: 0.92, tint: null } : { dist: 4.4, offX: 0.62, offY: 0.25, tint: null }),
    karar: () => (tall() ? { dist: 4.2, offX: 0, offY: 1.0, tint: "#e76624" } : { dist: 3.5, offX: 0.95, offY: 0.05, tint: "#e76624" }),
    yaris: () => (tall() ? { dist: 6, offX: 0, offY: -2.1, tint: "#338ced" } : { dist: 5.5, offX: -2.1, offY: -1.65, tint: "#338ced" }),
    yil: () => ({ dist: 9, offX: 0, offY: 0, tint: "#d9960a" }),
    plak: () => ({ dist: 30, offX: 0, offY: 0, tint: null }),
    tunel: () => ({ dist: 30, offX: 0, offY: 0, tint: null }),
    son: () => (tall() ? { dist: 3.2, offX: 0, offY: -1.7, tint: "#00a888" } : { dist: 2.7, offX: 0, offY: -1.5, tint: "#00a888" }),
  };
  const ids = Object.keys(shots).map((id) => document.getElementById(id)).filter(Boolean);
  const tip = $("#pinTip"), evs = window.__evs || [];
  let hov = -1;
  addEventListener("mousemove", (ev) => {
    const k = ["intro", "film", "son"].includes(scene) ? globeRef.pick(ev.clientX, ev.clientY) : -1;
    if (k !== hov) {
      hov = k; document.body.classList.toggle("pin-hover", k >= 0); tip.classList.toggle("on", k >= 0);
      if (k >= 0) { const e = evs[k]; tip.style.setProperty("--c", cat(e.category)[1]); tip.innerHTML = `<small>${cat(e.category)[0]} · ${longDate(e.date)}</small>${e.event.replace(/\s*\([^)]*\)/g, "")}<em>Tıkla, o güne git</em>`; }
    }
    if (k >= 0) { tip.style.left = ev.clientX + "px"; tip.style.top = ev.clientY + "px"; }
  });
  const hideTip = () => { if (hov < 0) return; hov = -1; tip.classList.remove("on"); document.body.classList.remove("pin-hover"); };
  addEventListener("scroll", hideTip, { passive: true });
  addEventListener("click", (ev) => {
    if (!["intro", "film", "son"].includes(scene)) return;
    const k = globeRef.pick(ev.clientX, ev.clientY, true);
    if (k >= 0 && film.jump) film.jump(k);
  });
  let lastId = "";
  return (globe) => {
    globeRef = globe;
    const mid = innerHeight / 2;
    const sec = ids.find((el) => { const r = el.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; }) || ids[0];
    const shot = shots[sec.id]();
    globe.frame(shot);
    if (sec.id !== lastId) {
      lastId = scene = sec.id;
      if (sec.id === "karar") globe.look(40.71, -74.0); // ABD hisseleri: New York
      else if (sec.id === "film") film.refocus();
      else globe.look(null);
    }
  };
}

/* ---------- 1. açılış: arkada akan olay başlıkları */
function intro(S) {
  const evs = S.events.map((e) => `<span><b style="--c:${cat(e.category)[1]}">${e.date.slice(0, 4)}</b>${e.event.split(/[(;:]/)[0].trim()}</span>`);
  const rows = [0, 1, 2, 3].map((k) => {
    const part = evs.filter((_, i) => i % 4 === k).join("");
    return `<div style="--t:${70 + k * 18}s;--dir:${k % 2 ? "reverse" : "normal"}">${part}${part}</div>`;
  });
  $("#drift").innerHTML = rows.join("");
}

/* ---------- 2. film */
function makeFilm(S, globe, photos) {
  const sec = $("#film"), svg = $("#chart");
  const D = S.series.date, V = S.series.value.map((v) => v || 0), I = S.series.invested.map((v) => v || 0);
  const N = D.length;
  const idxOf = (iso) => { let i = D.findIndex((d) => d >= iso); return i < 0 ? N - 1 : i; };
  const evs = S.events.map((e) => ({ ...e, i: idxOf(e.date) }));
  const trades = S.trades.map((t) => ({ ...t, i: idxOf(t.d) }));

  // haber katmanı
  $("#news").innerHTML = evs.map((e, k) => {
    const [name, c] = cat(e.category);
    const cls = (v) => (v > 0 ? "p" : v < 0 ? "n" : "");
    const did = e.buys || e.sells ? `<span>O günlerde: ${[e.buys && `${e.buys} alım`, e.sells && `${e.sells} satış`].filter(Boolean).join(", ")}</span>` : "";
    return `<div class="news-item" data-k="${k}" style="--c:${c}">
      <div class="news-tag">${name} · ${longDate(e.date)}</div>
      <div class="news-h">${e.event.replace(/\s*\([^)]*\)/g, "")}</div>
      <div class="news-r"><span>10 gün sonra</span><span>Ben <b class="${cls(e.mine)}">${sgn(e.mine)}</b></span><span>S&amp;P 500 <b class="${cls(e.sp)}">${sgn(e.sp)}</b></span>${did}</div>
    </div>`;
  }).join("");
  const newsEls = [...document.querySelectorAll(".news-item")];
  const flash = document.createElement("div"); flash.className = "flash"; sec.querySelector(".stage").prepend(flash);
  let tradeAt = -1; // en son kuyruklu yıldızı fırlatılan gün

  // olay fotoğrafları (Wikimedia Commons): yalnızca o an ve sıradaki yüklenir
  const credit = $("#credit");
  $("#photos").innerHTML = evs.map((e) => `<div class="ph" data-d="${e.date}"></div>`).join("");
  const phEls = [...document.querySelectorAll(".ph")];
  const load = (k) => { const el = phEls[k], p = el && photos[el.dataset.d]; if (p && !el.style.backgroundImage) el.style.backgroundImage = `url("${p.src}")`; };
  const showPhoto = (a) => {
    load(a); load(a + 1);
    phEls.forEach((el, k) => el.classList.toggle("on", k === a && !!photos[el.dataset.d]));
    const p = a >= 0 && photos[evs[a].date];
    credit.classList.toggle("on", !!p);
    if (p) { credit.href = p.page; credit.textContent = `Fotoğraf: ${p.artist} · ${p.license} · Wikimedia Commons`; credit.title = p.title; }
  };
  load(0);

  // kayan bant
  const tick = evs.map((e, k) => `<span data-k="${k}"><b style="--c:${cat(e.category)[1]}">${e.date.slice(5).split("-").reverse().join(".")}.${e.date.slice(2, 4)}</b>${e.event.split(/[(;:]/)[0].trim()}</span>`).join("");
  $("#ticker").innerHTML = tick + tick;
  const tickEls = [...document.querySelectorAll("#ticker span")];

  // kamera ölçeği: y ekseni o güne kadarki zirveye göre yumuşakça uzaklaşır
  const PM = []; V.reduce((m, v, k) => (PM[k] = Math.max(m, v, I[k])), 0);
  const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e; };
  const kb = (v) => (v >= 1000 ? `₺${fmt(v / 1000)} bin` : money(v));

  let cur = 0, last = -1, active = -2, lastTradeKey = "", vm = 0, lastVm = 0, lastPassed = -2, lastFocus = -2;
  let W = 0, H = 0, pad = 24, x, gLine, gArea, gInv, gGrid, gEv, head, glow;
  function layout() {
    W = svg.clientWidth; H = svg.clientHeight; pad = Math.max(24, W * 0.05);
    x = (i) => pad + (i / (N - 1)) * (W - pad * 2);
    let years = `<text class="yr" x="${x(0)}" y="${H + 18}">2024</text>`;
    for (const yr of [2025, 2026]) {
      const xi = x(idxOf(`${yr}-01-01`));
      years += `<line class="yl" x1="${xi}" x2="${xi}" y1="0" y2="${H}"/><text class="yr" x="${xi + 6}" y="${H + 18}">${yr}</text>`;
    }
    svg.innerHTML = `<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#338ced" stop-opacity=".28"/><stop offset="1" stop-color="#338ced" stop-opacity="0"/></linearGradient></defs>
      <g class="grid"></g>${years}
      <path class="area" fill="url(#fill)"/><path class="inv"/><path class="ln"/><g class="evs"></g>
      <circle class="glow" r="16"/><circle class="head" r="7"/>`;
    gGrid = svg.querySelector(".grid"); gArea = svg.querySelector(".area"); gInv = svg.querySelector(".inv");
    gLine = svg.querySelector(".ln"); gEv = svg.querySelector(".evs"); head = svg.querySelector(".head"); glow = svg.querySelector(".glow");
    last = -1;
  }
  layout();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(layout, 120); });

  const hudDate = $("#hudDate"), hudVal = $("#hudVal"), hudSub = $("#hudSub"), hudAct = $("#hudAct");
  frame.refocus = () => globe.focus(lastFocus, lastPassed);
  window.__evs = evs;
  frame.jump = (k) => {
    const tgt = Math.min(N - 1, evs[k].i + 2);
    scrollTo({ top: sec.offsetTop + (sec.offsetHeight - innerHeight) * (tgt / (N - 1)) + 1, behavior: "smooth" });
  };
  return frame;
  function frame() {
    const target = progress(sec) * (N - 1);
    cur += (target - cur) * (reduce ? 1 : 0.14);
    if (Math.abs(target - cur) < 0.02) cur = target;
    const i = Math.round(cur);
    const vmT = Math.max(PM[i] * 1.18, 3000);
    vm = vm ? vm + (vmT - vm) * (reduce ? 1 : 0.08) : vmT;
    if (i === last && Math.abs(vm - lastVm) / vm < 0.002) return;
    const newDay = i !== last;
    last = i; lastVm = vm;

    const y = (v) => H - (v / vm) * H;
    let dl = "", di = "";
    for (let k = 0; k <= i; k++) {
      const xk = x(k).toFixed(1);
      dl += `${k ? "L" : "M"}${xk},${y(V[k]).toFixed(1)}`;
      di += `${k ? "L" : "M"}${xk},${y(I[k]).toFixed(1)}`;
    }
    gLine.setAttribute("d", dl); gInv.setAttribute("d", di);
    gArea.setAttribute("d", `${dl}L${x(i)},${H}L${x(0)},${H}Z`);
    const step = nice(vm / 3);
    let gr = "";
    for (let v = step; v < vm; v += step) gr += `<line class="yl" x1="${pad}" x2="${W - pad}" y1="${y(v)}" y2="${y(v)}"/><text class="yr" x="${W - pad}" y="${y(v) - 6}" text-anchor="end">${kb(v)}</text>`;
    gGrid.innerHTML = gr;
    gEv.innerHTML = evs.filter((e) => e.i <= i).map((e) => {
      const ex = x(e.i), ey = y(V[e.i]);
      return `<g class="ev on" style="--c:${cat(e.category)[1]}"><line x1="${ex}" x2="${ex}" y1="${ey - 46}" y2="${ey - 8}"/><rect x="${ex - 5}" y="${ey - 52}" width="10" height="10" transform="rotate(45 ${ex} ${ey - 47})"/></g>`;
    }).join("");
    const xi = x(i), vi = V[i];
    head.setAttribute("cx", xi); head.setAttribute("cy", y(vi));
    glow.setAttribute("cx", xi); glow.setAttribute("cy", y(vi));
    if (!newDay) return;

    hudDate.textContent = longDate(D[i]);
    const empty = vi < 50;
    hudVal.textContent = empty ? "Portföy boştu" : money(vi);
    hudVal.classList.toggle("empty", empty);
    const pnl = I[i] > 0 ? (vi / I[i] - 1) * 100 : 0;
    hudSub.innerHTML = I[i] > 0 && !empty ? `<span style="color:${pnl >= 0 ? "var(--good)" : "var(--bad)"}">${sgn(pnl)}</span> <span style="color:var(--text-3)">yatırdığıma göre</span>` : "";

    // o hafta ne yaptım
    const recent = trades.filter((t) => t.i <= i && t.i > i - 6).slice(-4);
    const key = recent.map((t) => t.d + t.s + t.side).join("|");
    if (key !== lastTradeKey) {
      lastTradeKey = key;
      hudAct.innerHTML = recent.map((t) => `<span class="${t.side}">${t.s} ${t.side === "buy" ? "aldım" : "sattım"}</span>`).join("");
    }

    // arkadaki haber: son geçilen olay, 40 işlem günü boyunca
    let a = -1;
    evs.forEach((e, k) => { if (e.i <= i && i - e.i < 40) a = k; });
    if (a !== active) {
      active = a;
      newsEls.forEach((el, k) => { el.classList.toggle("on", k === a); el.classList.toggle("past", a >= 0 && k < a); });
      showPhoto(a);
      if (a >= 0 && scene === "film") { flash.style.setProperty("--c", cat(evs[a].category)[1]); flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); }
      tickEls.forEach((el) => el.classList.toggle("on", +el.dataset.k === a));
    }
    // ileri oynarken bu güne kadarki işlemler küreden uçar (geri sararken uçmaz)
    if (scene === "film" && i > tradeAt) {
      const fresh = trades.filter((t) => t.i > tradeAt && t.i <= i);
      if (i - tradeAt < 40) fresh.slice(-3).forEach((t) => globe.trade(t.side, t.m));
    }
    tradeAt = i;
    let passed = -1;
    evs.forEach((e, k) => { if (e.i <= i) passed = k; });
    if (passed !== lastPassed || a !== lastFocus) {
      lastPassed = passed; lastFocus = a;
      if (scene === "film") globe.focus(a, passed);
    }
  };
}

/* ---------- 3. zirve: 14 Ekim */
function makePeak(S) {
  const b = S.notes.big_sale, sec = $("#karar");
  $("#peakKick").textContent = `${longDate(b.date)} · yılın en büyük kararı`;
  $("#peakH").innerHTML = `Tek günde <em>${b.n} işlemle</em> ABD hisselerimin çoğunu sattım.`;
  const mx = Math.max(b.sold_usd, b.now_usd);
  $("#peakBars").innerHTML = `
    <div class="pb me"><span>Sattığım gün</span><i style="--w:0" data-w="${b.sold_usd / mx}"></i><b>${money(b.sold_usd, "USD")}</b></div>
    <div class="pb"><span>Tutsaydım bugün</span><i style="--w:0" data-w="${b.now_usd / mx}"></i><b>${money(b.now_usd, "USD")}</b></div>`;
  $("#peakTxt").textContent = `Satmasaydım bugün bu kadar daha az param olurdu. Sattıklarım o günden beri %${fmt(Math.abs(b.pct), 1)} ${b.pct < 0 ? "düştü" : "yükseldi"}.`;
  const cues = [...sec.querySelectorAll("[data-cue]")].map((el) => [el, ...el.dataset.cue.split(" ").map(Number)]);
  const bars = [...sec.querySelectorAll(".pb i")], num = $("#peakNum");
  let lastN = -1;
  return () => {
    const p = progress(sec);
    cues.forEach(([el, a, z]) => el.classList.toggle("on", p >= a && p <= z));
    bars.forEach((el) => el.style.setProperty("--w", p >= 0.3 ? el.dataset.w : 0));
    const n = Math.round(b.saved_try * ease(clamp((p - 0.55) / 0.3)));
    if (n !== lastN) { lastN = n; num.textContent = money(n); }
  };
}

/* ---------- 4. yarış */
function makeRace(S) {
  const sec = $("#yaris"), W = S.insights.what_if, inv = S.insights.invested_try;
  const cols = { "Benim portföyüm": "#338ced", "S&P 500": "#6f7a75", "Nasdaq 100": "#6f7a75", "Dolar": "#6f7a75", "Altın": "#6f7a75" };
  const rows = Object.entries(W);
  const mx = Math.max(...rows.map((r) => r[1])), base = inv;
  $("#raceNote").textContent = `Çubuklar, yatırdığım paranın (${money(inv)}) üstünde ne kadar kazandırdığını gösteriyor.`;
  $("#lanes").innerHTML = rows.map(([k, v]) => `<div class="lane ${k === "Benim portföyüm" ? "me" : ""}" data-v="${v}">
      <span class="nm">${k === "Benim portföyüm" ? "Ben" : k}<span class="crown" aria-hidden="true">👑</span></span><span class="vl num">₺0</span>
      <div class="tr" style="--c:${cols[k]}"><i></i><span class="runner" aria-hidden="true">${k === "Benim portföyüm" ? "A" : ""}</span>
</div></div>`).join("");
  const lanes = [...sec.querySelectorAll(".lane")];
  let lastP = -1;
  return () => {
    const p = progress(sec);
    if (Math.abs(p - lastP) < 0.001) return;
    lastP = p;
    lanes.forEach((el, k) => {
      const v = +el.dataset.v, t = ease(clamp((p - 0.05 - k * 0.02) / 0.75));
      el.style.setProperty("--w", (t * Math.max(0, v - base)) / (mx - base));
      el.querySelector(".vl").textContent = money(Math.round(v * t));
      const win = t >= 0.999 && v === mx;
      if (win && !el.classList.contains("win") && !reduce) confetti(el.querySelector(".runner"));
      el.classList.toggle("win", win);
    });
  };
}

function confetti(from) {
  const box = $("#confetti"), r = from.getBoundingClientRect(), cols = ["#338ced", "#00a888", "#d9960a", "#eb6263", "#b48cf2", "#f2f5f3"];
  box.innerHTML = Array.from({ length: 70 }, () => {
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 320;
    return `<i style="--x:${r.left + r.width / 2}px;--y:${r.top + r.height / 2}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.7 + 220}px;--r:${Math.random() * 900 - 450}deg;--t:${1.2 + Math.random() * 1.2}s;--c:${cols[(Math.random() * cols.length) | 0]}"></i>`;
  }).join("");
  setTimeout(() => (box.innerHTML = ""), 2600);
}

/* ---------- 5. geçen yıl, 6. kapanış */
function onView(els, fn) {
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { fn(en.target); io.unobserve(en.target); } }), { threshold: 0.3 });
  els.forEach((el) => io.observe(el));
}
function year(S) {
  const vs = S.wrapped.vs;
  if (!vs) { $("#yil").remove(); return; }
  const [a, b] = vs;
  const kb = (v) => (v >= 1e4 ? `₺${fmt(v / 1e3)} bin` : money(v));
  $("#yKick").textContent = `${a.year} → ${b.year} · ortalama emrim`;
  $("#yX").textContent = `×${fmt(b.avg / a.avg, 1)}`;
  $("#yTxt").textContent = `${money(a.avg)} → ${money(b.avg)}. Daha az tereddüt, daha büyük adımlar.`;
  const rows = [["İşlem", a.trades, b.trades], ["Hacim", kb(a.volume), kb(b.volume)], ["Getiri", sgn(a.ret), sgn(b.ret)],
    ["Yıl sonu", kb(a.end), kb(b.end)], ["Favori hisse", a.top, b.top], ["Favori saat", `${a.hour}:00`, `${b.hour}:00`]];
  $("#yRows").innerHTML = `<span class="h"></span><span class="h o">${a.year}</span><span class="h" style="text-align:right">${b.year}</span>` +
    rows.map(([l, x, y], k) => `<span style="--k:${k}">${l}</span><span class="o num" style="--k:${k}">${x}</span><b class="num" style="--k:${k}">${y}</b>`).join("");
  onView([$("#yRows"), ...document.querySelectorAll("#yil .reveal-io")], (el) => el.classList.add("in"));
}
function ending(S) {
  const W = S.wrapped, sm = S.summary;
  const big = $("#endBig");
  big.textContent = sgn(W.ytd);
  $("#endTxt").innerHTML = `Yıllık getiri. S&amp;P 500'ü <b style="color:var(--text)">${fmt(W.ytd - W.sp_ytd, 1)} puan</b> geçtim. Üç yılda ${money(sm.invested_try)} yatırdım, defterim bugün ${money(sm.value_try)}.`;
  onView([...document.querySelectorAll("#son .reveal-io")], (el) => {
    el.classList.add("in");
    if (el === big && !reduce) {
      const t0 = performance.now();
      const st = (t) => { const p = ease(clamp((t - t0) / 1400)); big.textContent = "+%" + fmt(W.ytd * p, 1); if (p < 1) requestAnimationFrame(st); };
      requestAnimationFrame(st);
    }
  });
}

/* ---------- oynat: sayfayı kendiliğinden kaydır, kullanıcı dokununca dur */
function player() {
  const btn = $("#play"), film = $("#film");
  let on = false, last = 0;
  const set = (v) => { on = v; btn.setAttribute("aria-pressed", v); btn.querySelector(".tx").textContent = v ? "Durdur" : "Oynat"; };
  const step = (t) => {
    if (!on) return;
    const dt = Math.min(50, t - (last || t)); last = t;
    const inFilm = scrollY >= film.offsetTop - 2 && scrollY < film.offsetTop + film.offsetHeight - innerHeight;
    const speed = inFilm ? (film.offsetHeight - innerHeight) / 42000 : innerHeight / 2600; // film ~42 sn
    scrollTo(0, scrollY + speed * dt);
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) { set(false); return; }
    requestAnimationFrame(step);
  };
  btn.addEventListener("click", () => {
    if (on) { set(false); return; }
    set(true); last = 0;
    if (scrollY < film.offsetTop) scrollTo(0, film.offsetTop);
    requestAnimationFrame(step);
  });
  const stop = () => on && set(false);
  addEventListener("wheel", stop, { passive: true });
  addEventListener("touchstart", stop, { passive: true });
  addEventListener("keydown", (e) => { if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(e.key)) stop(); });
}

boot();
