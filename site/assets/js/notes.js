import { $, fmt, money, dlabel, chip, sgn, grow } from "./util.js";

/** Kenar notları: en büyük satış günü ve sattıktan sonra yükselenler. */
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
}
