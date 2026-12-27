import { $, fmt, dlabel, reduce, sgn } from "./util.js";
import { cat, PLACE, DC } from "./places.js";

/** Olaylar: listeden (ya da küreden, ana grafikteki pimlerden) seçilen olay kürede ve bilgi kutusunda açılır. */
export function init(S) {
  const E = S.events, box = $("#dunyaBox"), list = $("#evRows");
  const empty = (e) => !(e.value > 50);
  const max = Math.max(...E.flatMap((e) => [e.mine, e.sp, e.ndx]).filter((v) => v != null).map(Math.abs));
  const cls = (v) => (v > 0.05 ? "pos" : v < -0.05 ? "neg" : "zero");
  let cur = -1, globe = null;

  list.innerHTML = E.map((e, i) => `<button type="button" data-i="${i}" aria-pressed="false" style="--c:${cat(e.category)[1]}">
      <i></i><span><small class="num">${dlabel(e.date, true)}</small>${e.event}</span>
      <b class="num ${empty(e) ? "zero" : cls(e.mine)}">${empty(e) ? "boştu" : sgn(e.mine)}</b></button>`).reverse().join("");

  const did = (e) => {
    if (!e.buys && !e.sells) return "O günlerde hiçbir şey yapmadım.";
    const parts = [e.buys && `${e.buys} alış`, e.sells && `${e.sells} satış`].filter(Boolean).join(", ");
    return `O günlerde ${parts} yaptım: ${e.symbols}`;
  };
  function select(i, scrollList = true) {
    if (i === cur) return;
    cur = i;
    const e = E[i], [name, color] = cat(e.category);
    $("#evKick").textContent = `${name} · ${dlabel(e.date, true)}`;
    $("#evKick").style.color = color;
    $("#evTitle").textContent = e.event;
    $("#evBars").innerHTML = [["Portföyüm", empty(e) ? null : e.mine, "me"], ["S&P 500", e.sp, ""], ["Nasdaq 100", e.ndx, ""]].map(([l, v, c]) => `
      <div class="${c}"><span>${l}</span><em><i style="--w:${v == null ? 0 : Math.abs(v) / max * 50}%;${v < 0 ? "right:50%" : "left:50%"};background:${v < 0 ? "var(--bad)" : "var(--good)"}"></i></em>
      <b class="num ${v == null ? "zero" : cls(v)}">${v == null ? "boştu" : sgn(v)}</b></div>`).join("");
    $("#evDid").textContent = did(e);
    list.querySelectorAll("button").forEach((b) => {
      const on = +b.dataset.i === i;
      b.setAttribute("aria-pressed", on);
      // yalnızca listeyi kaydır, sayfayı değil
      if (on && scrollList) list.scrollTo({ top: b.offsetTop - list.clientHeight / 2 + b.offsetHeight / 2, behavior: reduce ? "auto" : "smooth" });
    });
    globe?.focus(i, E.length - 1);
  }

  list.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) select(+b.dataset.i, false); });
  document.addEventListener("olay", (ev) => {
    select(E.findIndex((e) => e.date === ev.detail));
    $("#dunya").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  });
  select(E.findIndex((e) => e.date === "2026-04-08"));

  // küre yaklaşınca yüklenir; WebGL yoksa liste ve bilgi kutusu tek başına çalışır
  const io = new IntersectionObserver(async ([en]) => {
    if (!en.isIntersecting) return;
    io.disconnect();
    try {
      const { createGlobe } = await import("../../hikaye/globe.js");
      const cv = $("#dunyaCv");
      globe = await createGlobe(cv, E.map((e) => { const [lat, lon] = PLACE[e.date] || DC; return { ...e, lat, lon, color: cat(e.category)[1] }; }), { box });
      const frame = () => globe.frame(box.clientWidth < 560 ? { dist: 5.9, offX: 0, offY: 0.62 } : { dist: 4.9, offX: 0.22, offY: 0.36 });
      frame(); new ResizeObserver(frame).observe(box);
      globe.focus(cur, E.length - 1);
      cv.classList.add("ready");
      cv.addEventListener("click", (ev) => { const k = globe.pick(ev.clientX, ev.clientY, true); if (k >= 0) select(k); });
      cv.addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse" && !ev.buttons) cv.style.cursor = globe.pick(ev.clientX, ev.clientY) >= 0 ? "pointer" : "grab"; });
    } catch (err) {
      console.warn("3D küre yüklenemedi:", err);
      $("#dunya").classList.add("no3d");
    }
  }, { rootMargin: "700px 0px" });
  io.observe(box);
}
