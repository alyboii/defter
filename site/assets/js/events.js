import { $, fmt, money, months, dlabel, chip, reduce, sgn, grow } from "./util.js";

/** Olaylar: olay tablosu ve öne çıkan olay kutusu. */
export function init(S) {
  const sum = S.summary;
  const I = S.insights;
  // ---------- olaylar
  const pctCell = (v) => v == null ? `<span class="zero">—</span>` : `<span class="${v > 0.05 ? "pos" : v < -0.05 ? "neg" : "zero"}">${v > 0 ? "+" : v < 0 ? "−" : ""}%${fmt(Math.abs(v), 1)}</span>`;
  $("#evRows").innerHTML = [...S.events].reverse().map(ev => {
    const did = ev.buys || ev.sells ? `${ev.buys ? ev.buys + " alış" : ""}${ev.buys && ev.sells ? ", " : ""}${ev.sells ? ev.sells + " satış" : ""}${ev.symbols ? " (" + ev.symbols + ")" : ""}` : "Hiçbir şey";
    return `<tr id="ev-${ev.date}"><td class="num" style="white-space:nowrap;color:var(--text-2)">${dlabel(ev.date, true)}</td>
      <td>${ev.event}<div style="margin-top:4px"><span class="tag ${ev.category}">${ev.category.replace("_", " ")}</span></div></td>
      <td class="n num">${ev.value > 50 ? pctCell(ev.mine) : '<span class="zero">boştu</span>'}</td>
      <td class="n num">${pctCell(ev.sp)}</td><td class="n num hide-sm">${pctCell(ev.ndx)}</td>
      <td class="did hide-sm">${did}</td></tr>`;
  }).join("");
  const ai = S.events.find(e => e.date === "2026-11-20");
  $("#warText").innerHTML = `Nvidia'daki liderlik krizi yapay zekâ hisselerinde satışı büyüttü, S&amp;P 500 düzeltme bölgesine girdi. Ben panikle satmadım: o günlerde ${ai.buys} alım yaptım ve olaydan 10 gün sonra portföyüm ${sgn(ai.mine)}'deydi.`;
  const kp = (v, l) => `<div><b class="num ${v >= 0 ? "pos" : "neg"}">${sgn(v)}</b><span>${l}</span></div>`;
  $("#warKpis").innerHTML = kp(ai.mine, "portföyüm") + kp(ai.ndx, "Nasdaq 100") + kp(ai.sp, "S&amp;P 500") + `<div><b class="num">${ai.buys} alım</b><span>düşüş sırasında</span></div>`;
}
