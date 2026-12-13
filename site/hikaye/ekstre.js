/**
 * Midas hesap ekstresi (PDF) okuyucu, tamamen tarayıcıda çalışır: dosya hiçbir sunucuya gönderilmez.
 * scripts/parse_statements.py ile aynı satır kalıplarını kullanır; kişisel bilgiler (ad, TCKN, IBAN) hiç okunmaz.
 */
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/";
let pdfjs = null;
async function lib() {
  if (!pdfjs) {
    pdfjs = await import(/* @vite-ignore */ PDFJS + "pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  }
  return pdfjs;
}

/** PDF'in her sayfasını satırlara çevirir (pdfplumber'ın extract_text çıktısına yakın). */
async function pdfLines(buf) {
  const { getDocument } = await lib();
  const task = getDocument({ data: buf, isEvalSupported: false }), doc = await task.promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 8;
      let row = rows.find((r) => Math.abs(r.y - y) < Math.max(2, h * 0.45));
      if (!row) rows.push((row = { y, h, items: [] }));
      row.items.push({ x, w: it.width, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      let line = "", end = null;
      for (const it of r.items) {
        if (end != null && it.x - end > r.h * 0.12 && !line.endsWith(" ") && !it.s.startsWith(" ")) line += " ";
        line += it.s; end = it.x + it.w;
      }
      line = line.replace(/\s+/g, " ").trim();
      if (line) out.push(line);
    }
    page.cleanup();
  }
  await task.destroy();
  return out;
}

const num = (s) => {
  if (s == null) return null;
  s = s.trim().replace(/[$€₺]/g, "").replace(/−/g, "-");
  if (s === "" || s === "-") return null;
  return parseFloat(s.replace(/\./g, "").replace(",", "."));
};
const lowerTr = (s) => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
const dt = (s) => {
  const [d, t = "00:00"] = s.split(" ");
  const [dd, mm, yy] = d.split("/");
  return { iso: `20${yy}-${mm}-${dd}`, h: +t.slice(0, 2) };
};

const D = String.raw`\d\d/\d\d/\d\d`, T = String.raw`\d\d:\d\d(?::\d\d)?`, N = String.raw`[−\-]?\$?[\d.,]+|-`;
const RE_TRADE = new RegExp(String.raw`^(${D} ${T}) (Limit [Ee]mri|Piyasa [Ee]mri|Fon [Ee]mri) (\S+) (Alış|Satış) (.+?)(?: (TRY))? (${N}) (${N}) (${N}) (${N}) (${N}) (${N})$`);
const RE_CASH = new RegExp(String.raw`^(${D} ${T}) (${D} ${T}) (Para [Yy]atırma|Para [Çç]ekme|Döviz [Aa]lış|Döviz [Ss]atış|Diğer [Gg]ider|Diğer [Gg]elir) (.+) (Gerçekleşti|İptal [Ee]dildi) (${N})(?: TRY)?$`);
const RE_DIV_BIST = new RegExp(String.raw`^(${D}) (\S+) - (.+?) (${N}) TRY (${N}) TRY (${N}) TRY$`);
const RE_DIV_US = new RegExp(String.raw`^(${D}) (\S+) (.+?) (${N}) (${N}) (${N})$`);
const RE_FX = /([\d.,]+) USD\/TRY kurundan/;
const SECTIONS = { "yatırım işlemleri": "trades", "hesap işlemleri": "cash", "temettü işlemleri": "dividends", "hisse transferleri": "transfers", "portföy özeti": "holdings" };

/** Tek bir ekstrenin satırlarından işlemler, para hareketleri, temettüler ve kur bilgisi. */
export function parseLines(lines) {
  const text = lines.join("\n");
  const market = text.includes("Amerikan Borsaları") ? "us" : "tr";
  const midas = /getmidas|Midas Menkul/i.test(text);
  const trades = [], cash = [], divs = [], fx = [];
  let section = null;
  for (const ln of lines) {
    const low = lowerTr(ln);
    for (const [k, v] of Object.entries(SECTIONS)) if (low.startsWith(k)) section = v;
    let m;
    if (section === "trades" && (m = RE_TRADE.exec(ln))) {
      const [, d, , sym, side, status, , , , fqty, avgp, fee, total] = m;
      const q = num(fqty) || 0;
      if (q <= 0) continue;
      const { iso, h } = dt(d);
      trades.push({ d: iso, h, s: sym, side: lowerTr(side) === "alış" ? "buy" : "sell", m: market, q, px: num(avgp), fee: num(fee) || 0, gross: num(total) || 0, status: lowerTr(status) });
    } else if (section === "cash" && (m = RE_CASH.exec(ln))) {
      const [, , exe, typ, desc, status, amt] = m;
      const r = RE_FX.exec(desc);
      const { iso } = dt(exe);
      if (r) fx.push({ d: iso, rate: num(r[1]) });
      if (lowerTr(status) !== "gerçekleşti") continue;
      const t = lowerTr(typ);
      if (t === "para yatırma" || t === "para çekme") cash.push({ d: iso, m: market, a: Math.abs(num(amt) || 0) * (t === "para yatırma" ? 1 : -1), internal: /Hesaplar Arası/i.test(desc) });
    } else if (section === "dividends" && (m = (market === "tr" ? RE_DIV_BIST : RE_DIV_US).exec(ln))) {
      const [, d, sym, , , , net] = m;
      divs.push({ d: dt(d).iso, s: sym, m: market, net: num(net) || 0 });
    }
  }
  return { market, midas, trades, cash, divs, fx, lines: lines.length };
}

export { pdfLines };

export async function parseFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  try {
    return parseLines(await pdfLines(buf));
  } catch (e) {
    console.warn("Ekstre okunamadı:", e);
    if (e && e.name === "PasswordException") throw new Error("Bu PDF şifreli. Şifresiz bir ekstre yükle.");
    throw new Error("Bu dosya okunamadı. Midas'ın PDF hesap ekstresini yüklediğinden emin ol.");
  }
}

/** Birden fazla ekstreyi birleştirir, USD tutarları TL'ye çevirir ve yıllara göre özet çıkarır.
 *  fxFallback: tarih -> USD/TRY (ekstrede kur yoksa sitenin kendi kur serisinden). */
export function combine(parts, fxFallback) {
  const fxPts = parts.flatMap((p) => p.fx).sort((a, b) => a.d.localeCompare(b.d));
  const rate = (iso) => {
    const daily = fxFallback(iso);
    if (daily) return daily;
    let best = null;
    for (const f of fxPts) { if (f.d <= iso) best = f; else break; }
    return (best || fxPts[0])?.rate || 1;
  };
  const toTry = (v, m, iso) => (m === "us" ? v * rate(iso) : v);
  const trades = parts.flatMap((p) => p.trades).sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h))
    .map((t) => ({ ...t, a: Math.round(toTry(t.gross, t.m, t.d)) }));
  // iç transferler (BIST <-> ABD hesabı) yatırım sayılmaz
  const cash = parts.flatMap((p) => p.cash).filter((c) => !c.internal).map((c) => ({ ...c, a: toTry(c.a, c.m, c.d) }));
  const divs = parts.flatMap((p) => p.divs).map((x) => ({ ...x, a: toTry(x.net, x.m, x.d) }));

  // FIFO ile her satışın gerçekleşen kârı (TL)
  const lots = new Map();
  for (const t of trades) {
    const k = t.m + ":" + t.s, unit = (t.gross + (t.side === "buy" ? t.fee : -t.fee)) / t.q;
    if (t.side === "buy") { (lots.get(k) || lots.set(k, []).get(k)).push({ q: t.q, c: unit, d: t.d }); continue; }
    let q = t.q, cost = 0;
    const L = lots.get(k) || [];
    while (q > 1e-9 && L.length) {
      const l = L[0], take = Math.min(q, l.q);
      cost += take * toTry(l.c, t.m, l.d); l.q -= take; q -= take;
      if (l.q <= 1e-9) L.shift();
    }
    t.cost = cost; t.pnl = cost ? toTry(t.gross - t.fee, t.m, t.d) - cost : null;
  }
  const years = [...new Set(trades.map((t) => +t.d.slice(0, 4)))].sort();
  const summary = (y) => {
    const ty = trades.filter((t) => t.d.startsWith(y)), sells = ty.filter((t) => t.pnl != null);
    const cost = sells.reduce((s, t) => s + t.cost, 0), pnl = sells.reduce((s, t) => s + t.pnl, 0);
    return { trades: ty.length, sells: sells.length, pnl, pct: cost ? (pnl / cost) * 100 : null, divs: divs.filter((x) => x.d.startsWith(y)).reduce((s, x) => s + x.a, 0) };
  };
  return { trades, cash, divs, years, summary, markets: [...new Set(parts.map((p) => p.market))] };
}
