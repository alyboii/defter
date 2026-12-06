import { $, fmt, money, months, dlabel, chip, sgn, grow } from "./util.js";

/** Kenar notları: en büyük satış günü, sattıktan sonra yükselenler, küçük gerçekler. */
export function init(S) {
  const N = S.notes;
  if (!N) return;

  // 1) En büyük satış günü
  {
    const b = N.big_sale;
    const saved = b.sold_usd > b.now_usd;
    $("#saleTitle").textContent = `${dlabel(b.date, true)}: yılın en büyük kararı`;
    $("#saleSub").textContent = `Tek günde ${b.n} işlemle ABD hisselerimin çoğunu sattım.`;
    const move = `O günden beri sattıklarım %${fmt(Math.abs(b.pct), 1)} ${b.pct < 0 ? "düştü" : "yükseldi"}.`;
    $("#saleLede").innerHTML = saved
      ? `${move} Satmasaydım bugün <span class="pos">${money(b.saved_try)}</span> daha az param olurdu.`
      : `${move} Tutsaydım bugün <span class="neg">${money(-b.saved_try)}</span> daha fazla param olurdu.`;
    const vmax = Math.max(b.sold_usd, b.now_usd) * 1.04;
    $("#saleBars").innerHTML = [["Sattığım gün", b.sold_usd, saved], ["Tutsaydım bugün", b.now_usd, !saved]].map(([k, v, me]) => `
      <div class="wf-row ${me ? "me" : ""}">
        <span class="label">${k}</span>
        <div class="wf-track"><i style="width:${v / vmax * 100}%"></i></div>
        <span class="v num">${money(v, "USD")}</span></div>`).join("");
    grow($("#saleBars"), ".wf-track i", 120);
    $("#saleItems").innerHTML = b.items.map((x) => `
      <div><b>${x.symbol}</b><span class="num">${money(x.usd, "USD")}</span>${chip(x.pct, sgn(x.pct))}</div>`).join("");
  }

  // 2) Sattım, sonra uçtu
  $("#regret").innerHTML = N.regret.map((x) => {
    const c = x.ccy === "USD" ? "$" : "₺";
    return `<div class="rg">
      <div class="rg-l"><b>${x.symbol}</b><span>${dlabel(x.date, true)} · ${fmt(x.qty, x.qty % 1 ? 2 : 0)} adet</span></div>
      <div class="rg-p num">${c}${fmt(x.sold, 2)} <span aria-hidden="true">→</span><span class="sr">sonra</span> ${c}${fmt(x.now, 2)}</div>
      <div class="rg-v num">${sgn(x.pct, 0)}</div></div>`;
  }).join("");

  // 3) Küçük gerçekler
  const F = N.facts;
  const [nd, nt] = F.night.dt.split(" ");
  const mon = (iso) => { const [y, m] = iso.split("-").map(Number); return `${months[m - 1]} ${y}`; };
  const tiles = [
    [`${F.pause.days} gün`, `${mon(F.pause.start)} ile ${mon(F.pause.end)} arasında hiç işlem yapmadım. En uzun ara.`],
    [nt, `${dlabel(nd, true)}, gece: ${F.night.symbol} ${F.night.side === "buy" ? "aldım" : "sattım"}. Defterdeki en geç saatli emir.`],
    [`%${fmt(F.tiny.pct)}`, `En küçük emrim ${money(F.tiny.usd, "USD", 2)} ${F.tiny.symbol}. Komisyonu ${money(F.tiny.fee, "USD", 2)}.`],
    [`${F.unfilled.n}/${F.unfilled.of}`, `Verdiğim emirlerden bu kadarı hiç gerçekleşmedi: iptal ya da süresi doldu.`],
    [`${F.fractional.n}/${F.fractional.of}`, `İşlemlerin bu kadarı kesirli hisseydi. Bir hissenin tamamını almak şart değil.`],
    [`${F.divs.n} temettü`, `Toplam ${money(F.divs.TRY || 0, "TRY", 2)} ve ${money(F.divs.USD || 0, "USD", 2)}. Küçük ama düzenli.`],
    [`%${fmt(F.lira.pct)}`, `İlk dolar alımım ${money(F.lira.first, "TRY", 2)}, bugün kur ${money(F.lira.now, "TRY", 2)}. Lira bu sürede dolar karşısında bu kadar değer kaybetti.`],
    [`%${fmt(F.cash.pct)}`, `Portföyümün bu kısmı şu an nakit dolar (${money(F.cash.usd, "USD")}). Sıradaki fırsatı bekliyor.`],
  ];
  $("#facts").innerHTML = tiles.map(([b, t], i) => `<div class="fact f${i % 4}"><b class="num">${b}</b><p>${t}</p></div>`).join("");
}
