/** Ortak biçimlendirme ve küçük yardımcılar. Sayılar tr-TR biçiminde. */
export const $ = (s, el = document) => el.querySelector(s);
export const fmt = (v, d = 0) => v.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const money = (v, ccy = "TRY", d = 0) => (ccy === "TRY" ? "₺" : "$") + fmt(v, d);
export const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export const dlabel = (iso, long) => {
  const [y, m, d] = iso.split("-").map(Number);
  return long ? `${d} ${months[m - 1]} ${y}` : `${months[m - 1]} '${String(y).slice(2)}`;
};
/** İşaretli yüzde, Türkçe sırayla: +%12,3 / −%4,5 */
export const sgn = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + "%" + fmt(Math.abs(v), d);

const up = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5 9 8H1z" fill="currentColor"/></svg>';
const down = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5 1 2h8z" fill="currentColor"/></svg>';
export const chip = (v, txt) => `<span class="chip ${v >= 0 ? "up" : "down"}">${v >= 0 ? up : down}${txt}</span>`;

export const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Kök görünür olunca içindeki çubukları sırayla büyüt. */
export const grow = (root, sel, delay = 70) => {
  const o = new IntersectionObserver((es) => es.forEach((en) => {
    if (!en.isIntersecting) return;
    en.target.querySelectorAll(sel).forEach((b, i) => { b.style.transitionDelay = (i * delay) + "ms"; b.style.transform = "scaleX(1)"; });
    o.unobserve(en.target);
  }), { threshold: 0.35 });
  o.observe(root);
};
