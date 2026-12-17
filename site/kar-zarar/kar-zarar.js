/** Kâr/zarar sayfası: pnl.json'daki günlük serilerden her tarih aralığını tarayıcıda hesaplar. */
import { $, fmt, sgn, reduce, months } from "../assets/js/util.js";

const [P, R] = await Promise.all([
  fetch("../data/pnl.json").then((r) => r.json()),
  fetch("../data/reviews.json").then((r) => r.json()),
]);

/* ---------- tarih yardımcıları (gün indeksi = başlangıçtan itibaren gün sayısı) */
const DAY = 86400000;
const S = Date.parse(P.start + "T00:00:00Z");
const END = P.days - 1;
const iOf = (iso) => Math.max(0, Math.min(END, Math.round((Date.parse(iso + "T00:00:00Z") - S) / DAY)));
const isoOf = (i) => new Date(S + i * DAY).toISOString().slice(0, 10);
const longDate = (i) => { const [y, m, d] = isoOf(i).split("-").map(Number); return `${d} ${months[m - 1]} ${y}`; };
const endIso = isoOf(END);
const endY = +endIso.slice(0, 4);

/* ---------- seri erişimi */
const at = (sym, key, g) => {
  if (g < sym.i0) return 0;
  const a = sym[key];
  return a[Math.min(g - sym.i0, a.length - 1)] ?? 0;
};
const worth = (sym, g, tl) => (g < 0 ? 0 : tl && sym.m === "US"
  ? at(sym, "vt", g) + at(sym, "ct", g)
  : at(sym, "v", g) + at(sym, "c", g));

/* ---------- biçim */
const cur = (c) => (c === "USD" ? "$" : "₺");
const money = (v, c, signed) => {
  const d = c === "USD" ? 2 : 0;
  const s = signed ? (v > 0.004 ? "+" : v < -0.004 ? "−" : "") : (v < 0 ? "−" : "");
  return s + cur(c) + fmt(Math.abs(v), d);
};
const tone = (v) => (v > 0.004 ? "up" : v < -0.004 ? "down" : "flat");

/* ---------- durum */
const st = { r: "ytd", c: "try", sort: "pnl", dir: -1, from: null, to: null };

function range() {
  switch (st.r) {
    case "month": return [iOf(endIso.slice(0, 8) + "01"), END];
    case "3m": { const d = new Date(Date.parse(endIso + "T00:00:00Z")); d.setUTCMonth(d.getUTCMonth() - 3); return [iOf(d.toISOString().slice(0, 10)) + 1, END]; }
    case "ytd": return [iOf(`${endY}-01-01`), END];
    case "y2025": return [iOf("2025-01-01"), iOf("2025-12-31")];
    case "all": return [0, END];
    default: return [iOf(st.from), iOf(st.to)];
  }
}

function rows(a, b) {
  const tl = st.c === "try";
  const out = [];
  for (const s of P.symbols) {
    const own = tl ? "TRY" : s.ccy;
    const qa = at(s, "q", a - 1), qb = at(s, "q", b);
    const ca = a > 0 ? at(s, "c", a - 1) : 0, cb = at(s, "c", b);
    const active = qa > 1e-9 || qb > 1e-9 || Math.abs(cb - ca) > 0.004;
    if (!active) continue;
    const pnl = worth(s, b, tl) - worth(s, a - 1, tl);
    const life = worth(s, b, tl);
    const pnlTl = worth(s, b, true) - worth(s, a - 1, true);
    const lifeTl = worth(s, b, true);
    const be = qb > 1e-6 ? -cb / qb : null;
    const status = qb > 1e-6 ? "Elimde" : s.moved ? "Taşındı" : "Satıldı";
    let label, cls;
    if (Math.abs(pnlTl) < 0.5) { label = "Değişmedi"; cls = "flat"; }
    else if (pnlTl > 0) { [label, cls] = lifeTl >= 0 ? ["Kâr ettim", "up"] : ["Zararım azaldı", "mend"]; }
    else { [label, cls] = lifeTl >= 0 ? ["Kârım azaldı", "dip"] : ["Zarar ettim", "down"]; }
    out.push({ s, own, pnl, life, pnlTl, lifeTl, be, status, label, cls });
  }
  return out;
}

function render() {
  const [a, b] = range();
  $("#rangeLabel").textContent = `${longDate(a)} – ${longDate(b)}`;
  const list = rows(a, b);

  /* özet: hisseler toplamı her zaman TL (farklı para birimleri toplanamaz) */
  const tot = list.reduce((x, r) => x + r.pnlTl, 0);
  const wins = list.filter((r) => r.pnlTl > 0.5).length;
  const losses = list.filter((r) => r.pnlTl < -0.5).length;
  const twrA = a > 0 ? P.twr[a - 1] : 0;
  const ret = ((1 + P.twr[b]) / (1 + twrA) - 1) * 100;
  const yr = st.r === "y2025" ? 2025 : st.r === "ytd" ? endY : null;
  const cpi = yr && P.cpi[yr];
  const real = cpi ? ((1 + ret / 100) / (1 + cpi.pct / 100) - 1) * 100 : null;
  $("#sum").innerHTML = `
    <div class="kz-stat"><span>Hisselerden kâr/zarar</span><b class="${tone(tot)}">${money(tot, "TRY", true)}</b><small>${wins} hissede kâr, ${losses} hissede zarar</small></div>
    <div class="kz-stat"><span>Portföy getirisi</span><b class="${tone(ret)}">${sgn(ret)}</b><small>Nakit ve kur etkisi dahil</small></div>
    <div class="kz-stat"><span>Enflasyondan sonra</span>${real == null
      ? `<b class="flat">—</b><small>Yalnızca yılbaşından beri ve 2025 için (aylık enflasyon verisi yok)</small>`
      : `<b class="${tone(real)}">${sgn(real)}</b><small>TÜFE, ${cpi.through} itibarıyla %${fmt(cpi.pct, 2)}</small>`}</div>`;

  /* tablo */
  const key = { s: (r) => r.s.s, pnl: (r) => r.pnlTl, label: (r) => r.label, life: (r) => r.lifeTl, be: (r) => r.be ?? -Infinity }[st.sort];
  list.sort((x, y) => { const p = key(x), q = key(y); return (p < q ? -1 : p > q ? 1 : 0) * st.dir; });
  $("#tbl tbody").innerHTML = list.length ? list.map((r) => `
    <tr>
      <th scope="row"><span class="tk">${r.s.s}</span><span class="mk">${r.s.m === "US" ? "ABD" : "BIST"} · ${r.status}</span></th>
      <td class="r num ${tone(r.pnl)}">${money(r.pnl, r.own, true)}</td>
      <td><span class="lab ${r.cls}">${r.label}</span></td>
      <td class="r num ${tone(r.life)}">${money(r.life, r.own, true)}</td>
      <td class="r num">${r.be == null ? '<span class="dim">—</span>' : r.be <= 0 ? '<span class="up">Maliyeti çıktı</span>' : money(r.be, r.s.ccy)}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="empty">Bu aralıkta hiçbir hissede hareket yok.</td></tr>`;
  document.querySelectorAll("#tbl th[data-k]").forEach((th) => {
    th.setAttribute("aria-sort", th.dataset.k === st.sort ? (st.dir < 0 ? "descending" : "ascending") : "none");
  });
}

/* ---------- kontroller */
const press = (group, btn) => group.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === btn)));
$("#ranges").addEventListener("click", (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  press($("#ranges"), btn);
  st.r = btn.dataset.r;
  $("#custom").hidden = st.r !== "custom";
  render();
});
$("#ccy").addEventListener("click", (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  press($("#ccy"), btn);
  st.c = btn.dataset.c;
  render();
});
const dFrom = $("#dFrom"), dTo = $("#dTo");
dFrom.min = dTo.min = P.start; dFrom.max = dTo.max = endIso;
st.from = dFrom.value = `${endY}-06-01`; st.to = dTo.value = endIso;
const onDate = () => {
  if (!dFrom.value || !dTo.value) return;
  if (dFrom.value > dTo.value) [dFrom.value, dTo.value] = [dTo.value, dFrom.value];
  st.from = dFrom.value; st.to = dTo.value; render();
};
dFrom.addEventListener("change", onDate); dTo.addEventListener("change", onDate);
document.querySelectorAll("#tbl th[data-k]").forEach((th) => {
  th.tabIndex = 0;
  const go = () => { const k = th.dataset.k; st.dir = st.sort === k ? -st.dir : (k === "s" || k === "label" ? 1 : -1); st.sort = k; render(); };
  th.addEventListener("click", go);
  th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
});

/* ---------- yorum grafiği */
$("#revTotal").textContent = R.total;
$("#revPeriod").textContent = `${R.total} yorum, ${R.period}.`;
const maxN = Math.max(...R.cats.map((c) => c.n));
$("#revBars").innerHTML = R.cats.map((c, i) => `
  <div class="kz-bar${i === 0 ? " top" : ""}">
    <span class="nm">${c.name}</span>
    <span class="tr"><i style="width:${(c.n / maxN) * 100}%"></i></span>
    <b class="num">${c.n}</b>
  </div>`).join("");
if (!reduce) {
  const bars = $("#revBars");
  bars.classList.add("pre");
  new IntersectionObserver((es, o) => es.forEach((en) => { if (en.isIntersecting) { bars.classList.remove("pre"); o.disconnect(); } }), { threshold: 0.3 }).observe(bars);
}

/* ---------- ortalama maliyet ve başa baş */
$("#vs").innerHTML = P.symbols.filter((s) => s.midas).map((s) => {
  const q = at(s, "q", END), c = at(s, "c", END);
  const be = -c / q, life = worth(s, END, false);
  const m = s.midas;
  const fee = life - m.pnl - m.realized;
  const why = [];
  if (Math.abs(m.realized) > 0.004) why.push(`önceki ${s.s} satışlarından ${money(m.realized, "USD", true)} gerçekleşen ${m.realized > 0 ? "kâr" : "zarar"}`);
  if (Math.abs(fee) > 0.004) why.push(`ortalama maliyete eklenmeyen ${money(Math.abs(fee), "USD")} alış ücreti`);
  return `
  <article class="kz-vs-card">
    <h3>${s.s}<span>${fmt(q, q % 1 ? 2 : 0)} adet elimde</span></h3>
    <div class="kz-vs-row"><span>Ekstredeki ortalama maliyet</span><b class="num">${money(m.avg, "USD")}</b></div>
    <div class="kz-vs-row"><span>Ekstredeki kâr/zarar</span><b class="num ${tone(m.pnl)}">${money(m.pnl, "USD", true)}</b></div>
    <div class="kz-vs-row hi"><span>Başa baş fiyatı</span><b class="num">${money(be, "USD")}</b></div>
    <div class="kz-vs-row hi"><span>Ömür boyu sonuç</span><b class="num ${tone(life)}">${money(life, "USD", true)}</b></div>
    <p>${why.length ? "Fark: " + why.join(" ve ") + "." : "Fark yok."}</p>
  </article>`;
}).join("");

/* adresle seçim: ?r=month|3m|ytd|y2025|all */
const want = new URLSearchParams(location.search).get("r");
const pre = want && $(`#ranges [data-r="${want}"]`);
if (pre && want !== "custom") { press($("#ranges"), pre); st.r = want; }

render();
