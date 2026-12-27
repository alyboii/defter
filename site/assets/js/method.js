import { $, fmt, money, dlabel, reduce } from "./util.js";

/** Yöntem: ekstredeki bir satırın tabloya ve grafiğe giden yolu + tarayıcıda çalışan SQL. */
export function init(S) {
  whenNear($("#kagit"), () => paper(S).catch((err) => { console.warn("Ekstre yüklenemedi:", err); $("#kagit").hidden = true; }));
  whenNear($("#sor"), () => sql());
}

function whenNear(el, go) {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); go(); } }, { rootMargin: "600px 0px" });
  io.observe(el);
}

/* =================================================================== 3D EKSTRE */
async function paper(S) {
  const all = await (await fetch("data/ekstre.json")).json();
  const PER = 14, sets = { US: all.filter((r) => r.m === "US"), BIST: all.filter((r) => r.m === "BIST") };
  const NAME = { US: "Amerikan borsaları", BIST: "Borsa İstanbul" };
  let m = "US", idx = 0;

  const pageOf = () => {
    const n = Math.floor(idx / PER), total = Math.ceil(sets[m].length / PER);
    return { key: m + n, title: `${NAME[m]} · işlemler`, no: `${n + 1} / ${total}`, rows: sets[m].slice(n * PER, n * PER + PER) };
  };

  let view = null;
  function show(animate) {
    const row = sets[m][idx];
    if (view) view.show(pageOf(), idx % PER, animate);
    $("#kgNo").textContent = `${idx + 1} / ${sets[m].length}`;
    document.querySelectorAll("#kgM button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m));
    steps(S, row, animate && !reduce);
  }
  const go = (i) => { idx = (i + sets[m].length) % sets[m].length; show(true); };

  $("#kgM").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && b.dataset.m !== m) { m = b.dataset.m; idx = 0; show(true); } });
  $("#kgPrev").addEventListener("click", () => go(idx - 1));
  $("#kgNext").addEventListener("click", () => go(idx + 1));

  idx = sets.US.findIndex((r) => r.g[2] === "NVDA");
  show(false);
  try {
    const [{ createPaper }] = await Promise.all([import("./paper3d.js"), document.fonts.ready]);
    view = createPaper($("#kagitCv"), { reduce, onPick: (k) => go(Math.floor(idx / PER) * PER + k) });
    view.show(pageOf(), idx % PER, false);
  } catch (err) {
    // WebGL yoksa panel, düğmelerle çalışmaya devam eder
    console.warn("3D ekstre çizilemedi:", err);
    $("#kagit").classList.add("no3d");
  }
}

const FIELDS = [[0, "tarih"], [2, "hisse"], [3, "yön"], [8, "adet"], [9, "fiyat"], [10, "komisyon"], [11, "tutar"]];
function steps(S, row, animate) {
  const used = new Map(FIELDS);
  const raw = $("#kgRaw"), tab = $("#kgTab");
  raw.replaceChildren(...row.g.flatMap((v, i) => {
    if (v == null) return [];
    const s = document.createElement("span"); s.textContent = v;
    if (used.has(i)) { s.className = "tok"; s.dataset.f = i; }
    return [s, " "];
  }));
  tab.replaceChildren(...FIELDS.map(([i, name]) => {
    const d = document.createElement("div"); d.dataset.f = i;
    const k = document.createElement("small"), v = document.createElement("b");
    k.textContent = name; v.textContent = i === 0 ? row.d : i === 3 ? row.g[3].toLocaleLowerCase("tr") : row.g[i].replace("$", "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
    d.append(k, v); return d;
  }));

  const D = S.series.date, V = S.series.value, i = Math.max(0, D.findIndex((d) => d >= row.d));
  const W = 420, H = 96, max = Math.max(...V) * 1.04, x = (k) => 6 + k / (D.length - 1) * (W - 12), y = (v) => 6 + (1 - v / max) * (H - 12);
  $("#kgChart").innerHTML = `<path d="${V.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(v || 0).toFixed(1)}`).join("")}"/><line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H}"/><circle cx="${x(i)}" cy="${y(V[i] || 0)}" r="5"/>`;
  $("#kgWhen").textContent = `${dlabel(row.d, true)}: gün sonunda portföyüm ${money(V[i] || 0)}`;

  const box = $("#kgSteps");
  box.classList.remove("run");
  if (animate) { void box.offsetWidth; box.classList.add("run"); }
}
document.addEventListener("pointerover", (e) => {
  const f = e.target.closest?.("#kgSteps [data-f]")?.dataset.f;
  document.querySelectorAll("#kgSteps [data-f]").forEach((el) => el.classList.toggle("hot", el.dataset.f === f));
});

/* =================================================================== SQL */
const ASK = [
  ["En çok hangi hissede işlem yaptım?", `select hisse,
       count(*) as islem,
       round(sum(tutar_tl)) as hacim_tl
from islemler
group by hisse
order by hacim_tl desc
limit 8`],
  ["Daha çok alıyor muyum, satıyor muyum?", `select yon,
       count(*) as islem,
       round(sum(tutar_tl)) as toplam_tl
from islemler
group by yon`],
  ["Hangi saatte işlem yapıyorum?", `select substr(saat, 1, 2) || ':00' as saat_dilimi,
       count(*) as islem
from islemler
group by saat_dilimi
order by islem desc
limit 8`],
  ["Kârım en yüksek hangi gündü?", `select tarih, deger_tl, yatirilan_tl,
       deger_tl - yatirilan_tl as kar_tl
from gunluk
order by kar_tl desc
limit 5`],
  ["En büyük alımlarım?", `select tarih, saat, hisse, tutar, para
from islemler
where yon = 'alış'
order by tutar_tl desc
limit 6`],
];

function sql() {
  const ta = $("#sqlText"), out = $("#sqlOut"), info = $("#sqlInfo"), run = $("#sqlRun"), chips = $("#sqlAsk");
  let worker = null, timer = 0, job = 0;

  const say = (msg, bad) => { info.textContent = msg; info.classList.toggle("bad", !!bad); };
  const start = () => {
    worker = new Worker("assets/js/sql-worker.js");
    worker.onmessage = ({ data }) => {
      if (data.job !== job) return;
      clearTimeout(timer); run.disabled = false;
      if (data.error) { out.replaceChildren(); say(data.error, true); return; }
      table(data.cols, data.rows);
      say(`${data.more ? "İlk " : ""}${data.rows.length} satır · ${fmt(data.ms, data.ms < 10 ? 1 : 0)} ms · senin tarayıcında çalıştı`);
    };
    worker.onerror = () => { clearTimeout(timer); run.disabled = false; worker = null; say("SQL motoru yüklenemedi. Sayfayı yenilemeyi dene.", true); };
  };
  const exec = () => {
    if (run.disabled || !ta.value.trim()) return;
    if (!worker) start();
    run.disabled = true; say("Çalışıyor…");
    // sonsuz dönen sorgu sayfayı kilitlemesin
    timer = setTimeout(() => { worker?.terminate(); worker = null; run.disabled = false; out.replaceChildren(); say("Sorgu çok uzun sürdü, durdurdum.", true); }, 15000);
    worker.postMessage({ job: ++job, sql: ta.value });
  };
  function table(cols, rows) {
    const t = document.createElement("table"), h = t.createTHead().insertRow(), b = t.createTBody();
    const isNum = cols.map((_, i) => rows.length > 0 && rows.every((r) => r[i] === null || typeof r[i] === "number"));
    cols.forEach((c, i) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = c; if (isNum[i]) th.className = "n"; h.append(th); });
    rows.forEach((r) => { const tr = b.insertRow(); r.forEach((v, i) => { const td = tr.insertCell(); td.textContent = v === null ? "boş" : isNum[i] ? v.toLocaleString("tr-TR", { maximumFractionDigits: 4 }) : v; if (isNum[i]) td.className = "n num"; }); });
    out.replaceChildren(t);
  }

  ASK.forEach(([q, code], i) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = q; b.setAttribute("aria-pressed", i === 0);
    b.addEventListener("click", () => { if (run.disabled) return; ta.value = code; mark(b); exec(); });
    chips.append(b);
  });
  const mark = (on) => chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b === on));
  ta.addEventListener("input", () => mark(null));
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); exec(); } });
  run.addEventListener("click", exec);
  ta.value = ASK[0][1]; exec();
}
