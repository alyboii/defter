/**
 * Yılın plağı: bir yatırım yılını tek bir dairesel esere çevirir.
 * Yalnızca işlem listesi ve günlük portföy değeri ister; bu yüzden herhangi bir kullanıcının
 * verisiyle aynı şekilde çalışır. Daire bir yıl: tepe 1 Ocak, saat yönünde 31 Aralık.
 *  - iç halka (dalga): her gün bir çizgi; yükselen gün dışa yeşil, düşen gün içe kırmızı
 *  - dış halka: her işlem bir iğne; alım dışa, satış içe; uzunluk tutar, renk hisse
 *  - en dış: dünya olayları
 *  - orta: yıllık getiri
 */
const TAU = Math.PI * 2;
const AYLAR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function buildModel(S, year, cat) {
  const D = S.series.date, V = S.series.value, I = S.series.invested;
  const y0 = Date.UTC(year, 0, 1), y1 = Date.UTC(year + 1, 0, 1), span = y1 - y0;
  const frac = (iso) => (Date.parse(iso) - y0) / span;
  const days = [];
  for (let i = 1; i < D.length; i++) {
    if (!D[i].startsWith(String(year))) continue;
    const prev = V[i - 1] || 0, flow = (I[i] || 0) - (I[i - 1] || 0);
    const r = prev > 50 ? ((V[i] || 0) - prev - flow) / prev : 0;
    days.push({ f: frac(D[i]), r: clamp(r, -0.12, 0.12) });
  }
  const trades = S.trades.filter((t) => t.d.startsWith(String(year))).map((t) => ({ ...t, f: frac(t.d) + 0.5 / 365 }));
  const vs = (S.wrapped.vs || []).find((v) => v.year === year);
  const ret = year === S.wrapped.year ? S.wrapped.ytd : vs ? vs.ret : null;
  const events = S.events.filter((e) => e.date.startsWith(String(year))).map((e) => ({ ...e, f: frac(e.date), c: cat(e.category)[1] }));
  const last = D.filter((d) => d.startsWith(String(year))).pop();
  return finish({ year, days, trades, events, partial: frac(last) < 0.99, lastF: frac(last),
    center: { big: pctTxt(ret), sub: `${trades.length} işlem · ${new Set(trades.map((t) => t.s)).size} hisse` }, wave: "iç dalga günlük getiri" });
}

const pctTxt = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}%${Math.abs(v).toFixed(1).replace(".", ",")}`);
const tlTxt = (v) => `${v >= 0 ? "+" : "−"}₺${Math.round(Math.abs(v)).toLocaleString("tr-TR")}`;

function finish(M) {
  const bySym = new Map();
  M.trades.forEach((t) => bySym.set(t.s, (bySym.get(t.s) || 0) + (t.a || 0)));
  M.syms = [...bySym.entries()].sort((a, b) => b[1] - a[1]);
  M.color = new Map(M.syms.map(([s], i) => [s, `hsl(${(212 + i * 137.508) % 360} 78% ${i ? 64 : 62}%)`]));
  M.maxA = Math.max(1, ...M.trades.map((t) => t.a || 0));
  return M;
}

/** Yüklenen ekstrelerden plak: iğneler işlemler, iç dalga para girişi/çıkışı, ortada satışlardaki getiri.
 *  Günlük fiyat gerektirmez; bu yüzden herkesin ekstresiyle tarayıcıda çalışır. */
export function buildUserModel(C, year, allEvents, cat) {
  const y0 = Date.UTC(year, 0, 1), span = Date.UTC(year + 1, 0, 1) - y0;
  const frac = (iso) => (Date.parse(iso) - y0) / span;
  const inYear = (x) => x.d.startsWith(String(year));
  const trades = C.trades.filter(inYear).map((t) => ({ ...t, f: frac(t.d) + 0.5 / 365 }));
  const flows = new Map();
  C.cash.filter(inYear).forEach((c) => flows.set(c.d, (flows.get(c.d) || 0) + c.a));
  const maxF = Math.max(1, ...[...flows.values()].map(Math.abs));
  const days = [...flows.entries()].map(([d, a]) => ({ f: frac(d), r: Math.sign(a) * 0.12 * Math.sqrt(Math.abs(a) / maxF) }));
  const sm = C.summary(String(year));
  const center = sm.pct != null
    ? { big: pctTxt(sm.pct), sub: `satışlarımda · ${tlTxt(sm.pnl)}` }
    : { big: String(sm.trades), sub: "işlem" };
  const events = allEvents.filter((e) => e.date.startsWith(String(year))).map((e) => ({ ...e, f: frac(e.date), c: cat(e.category)[1] }));
  const dates = [...trades.map((t) => t.d), ...C.cash.filter(inYear).map((c) => c.d)].sort();
  const lastF = dates.length ? frac(dates[dates.length - 1]) : 1;
  const now = new Date(), partial = year >= now.getFullYear();
  return finish({ year, days, trades, events, partial, lastF: partial ? Math.max(lastF, frac(now.toISOString().slice(0, 10))) : 1, center, wave: "iç dalga para girişi ve çıkışı", user: true });
}

/** t: 0..1 iğnenin ilerlemesi. size: tuval kenarı (css px). */
export function drawRecord(g, size, M, t = 1, { hover = null, fonts = {} } = {}) {
  const c = size / 2, s = size;
  const ang = (f) => -Math.PI / 2 + f * TAU;
  const P = (f, r) => [c + Math.cos(ang(f)) * r, c + Math.sin(ang(f)) * r];
  const fD = fonts.d || "'Bricolage Grotesque', Geist, sans-serif", fU = fonts.u || "Geist, system-ui, sans-serif";
  g.clearRect(0, 0, s, s);

  // plak gövdesi ve oluklar
  const body = g.createRadialGradient(c, c, s * 0.05, c, c, s * 0.5);
  body.addColorStop(0, "#151b19"); body.addColorStop(1, "#0d1110");
  g.fillStyle = body; g.beginPath(); g.arc(c, c, s * 0.495, 0, TAU); g.fill();
  g.lineWidth = 1;
  for (let r = s * 0.15; r < s * 0.49; r += s * 0.0055) {
    g.strokeStyle = `rgba(255,255,255,${0.018 + 0.012 * Math.sin(r * 0.7)})`;
    g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke();
  }
  // ışık yansıması
  const sheen = g.createConicGradient ? g.createConicGradient(-0.6, c, c) : null;
  if (sheen) {
    sheen.addColorStop(0, "rgba(255,255,255,0)"); sheen.addColorStop(0.08, "rgba(255,255,255,.05)"); sheen.addColorStop(0.16, "rgba(255,255,255,0)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0)"); sheen.addColorStop(0.58, "rgba(255,255,255,.04)"); sheen.addColorStop(0.66, "rgba(255,255,255,0)"); sheen.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = sheen; g.beginPath(); g.arc(c, c, s * 0.495, 0, TAU); g.fill();
  }

  // ay çizgileri ve adları
  g.font = `600 ${Math.round(s * 0.017)}px ${fU}`; g.textAlign = "center"; g.textBaseline = "middle";
  for (let m = 0; m < 12; m++) {
    const f = m / 12, [x1, y1] = P(f, s * 0.2), [x2, y2] = P(f, s * 0.455);
    g.strokeStyle = "rgba(255,255,255,.05)"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    const [lx, ly] = P(f + 1 / 24, s * 0.468);
    g.fillStyle = "rgba(200,212,206,.45)"; g.fillText(AYLAR[m], lx, ly);
  }

  // günlük dalga
  const R0 = s * 0.27, AMP = s * 0.075;
  M.days.forEach((d) => {
    if (d.f > t) return;
    const h = Math.max(1, Math.sqrt(Math.abs(d.r) / 0.12) * AMP);
    const [x1, y1] = P(d.f, R0), [x2, y2] = P(d.f, R0 + (d.r >= 0 ? h : -h));
    g.strokeStyle = d.r >= 0 ? "rgba(47,211,154,.85)" : "rgba(255,90,95,.85)";
    g.lineWidth = Math.max(1, s * 0.0028); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  });
  g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1; g.beginPath(); g.arc(c, c, R0, ang(0), ang(Math.min(t, M.lastF))); g.stroke();

  // işlem iğneleri
  const R1 = s * 0.385;
  g.strokeStyle = "rgba(255,255,255,.1)"; g.beginPath(); g.arc(c, c, R1, ang(0), ang(Math.min(t, M.lastF))); g.stroke();
  const hits = [];
  M.trades.forEach((tr, k) => {
    if (tr.f > t) return;
    const L = (0.25 + 0.75 * Math.sqrt((tr.a || 0) / M.maxA)) * s * (tr.side === "buy" ? 0.075 : 0.05);
    const end = tr.side === "buy" ? R1 + L : R1 - L;
    const [x1, y1] = P(tr.f, R1), [x2, y2] = P(tr.f, end);
    const col = M.color.get(tr.s), hot = hover === k;
    g.strokeStyle = col; g.lineWidth = Math.max(1.5, s * (hot ? 0.007 : 0.0042)); g.lineCap = "round";
    g.shadowColor = col; g.shadowBlur = hot ? s * 0.03 : s * 0.012;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.beginPath(); g.arc(x2, y2, s * (hot ? 0.011 : 0.0075), 0, TAU);
    if (tr.side === "buy") { g.fillStyle = col; g.fill(); } else { g.fillStyle = "#0d1110"; g.fill(); g.lineWidth = Math.max(1.2, s * 0.003); g.stroke(); }
    g.shadowBlur = 0;
    hits.push({ k, x: x2, y: y2 });
  });

  // dünya olayları
  M.events.forEach((e) => {
    if (e.f > t) return;
    const [x, y] = P(e.f, s * 0.437), r = s * 0.0085;
    g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
    g.fillStyle = "#0d1110"; g.strokeStyle = e.c; g.lineWidth = Math.max(1.2, s * 0.0028);
    g.fillRect(-r, -r, r * 2, r * 2); g.strokeRect(-r, -r, r * 2, r * 2); g.restore();
  });

  // orta etiket
  const top = M.syms[0] ? M.color.get(M.syms[0][0]) : "#338ced";
  const lab = g.createRadialGradient(c - s * 0.04, c - s * 0.05, s * 0.01, c, c, s * 0.15);
  lab.addColorStop(0, "#f2f5f3"); lab.addColorStop(1, "#d9e1dd");
  g.fillStyle = lab; g.beginPath(); g.arc(c, c, s * 0.145, 0, TAU); g.fill();
  g.strokeStyle = top; g.lineWidth = s * 0.006; g.beginPath(); g.arc(c, c, s * 0.135, 0, TAU); g.stroke();
  g.fillStyle = "#0b0e0d";
  g.font = `700 ${Math.round(s * 0.024)}px ${fU}`; g.fillText(`${M.year}${M.partial ? " · şimdiye kadar" : ""}`, c, c - s * 0.068);
  const big = M.center.big;
  g.font = `800 ${Math.round(s * (big.length > 7 ? 0.056 : 0.068))}px ${fD}`; g.fillText(big, c, c + s * 0.004);
  g.font = `600 ${Math.round(s * 0.02)}px ${fU}`; g.fillStyle = "#4a5550";
  g.fillText(M.center.sub, c, c + s * 0.062);
  g.fillStyle = "#0b0e0d"; g.beginPath(); g.arc(c, c, s * 0.008, 0, TAU); g.fill();

  // iğne
  if (t < 1) {
    const [x, y] = P(t, s * 0.49), [x0, y0] = P(t, s * 0.15);
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = Math.max(1.5, s * 0.003); g.shadowColor = "#fff"; g.shadowBlur = s * 0.02;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke(); g.shadowBlur = 0;
  }
  return hits;
}

/** Instagram hikâyesi boyutunda (1080x1920) paylaşım görseli. */
export async function storyImage(M, extra) {
  const W = 1080, H = 1920, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0b0e0d"); bg.addColorStop(1, "#111816");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const fD = "'Bricolage Grotesque', Geist, sans-serif", fU = "Geist, system-ui, sans-serif";
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "#9aa6a0"; g.font = `600 38px ${fU}`; g.fillText(`${M.year} · yatırım yılım`, 80, 170);
  g.fillStyle = "#f2f5f3"; g.font = `800 112px ${fD}`; g.fillText(extra.title || "Yılın plağı", 76, 290);
  const rec = document.createElement("canvas"); rec.width = rec.height = 960;
  drawRecord(rec.getContext("2d"), 960, M, 1);
  g.drawImage(rec, 60, 360);
  // en çok işlem gören hisseler
  let y = 1430;
  g.font = `600 32px ${fU}`; g.fillStyle = "#9aa6a0"; g.fillText("En büyük hisselerim", 80, y);
  y += 30;
  M.syms.slice(0, 5).forEach(([sym], i) => {
    const x = 80 + (i % 3) * 320, yy = y + 30 + Math.floor(i / 3) * 70;
    g.fillStyle = M.color.get(sym); g.beginPath(); g.arc(x + 14, yy + 18, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f2f5f3"; g.font = `800 44px ${fD}`; g.fillText(sym, x + 44, yy + 34);
  });
  g.fillStyle = "#6f7a75"; g.font = `500 28px ${fU}`;
  g.fillText(`Dış iğneler alım, içe dönükler satış · ${M.wave}`, 80, 1700);
  g.fillStyle = "#f2f5f3"; g.font = `700 36px ${fU}`; g.fillText(extra.url, 80, 1820);
  return new Promise((res) => cv.toBlob(res, "image/png"));
}
