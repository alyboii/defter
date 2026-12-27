import { $, reduce } from "./util.js";

/** Tanıtım videosu: üst menüdeki düğme YouTube videosunu sayfadan çıkmadan açar. Kimlik, düğmenin data-yt değeridir. */
export function initVideo() {
  const btn = $("#videoBtn"), dlg = $("#videoDlg"), frame = $("#videoFrame"), vid = $("#introVid");
  const id = btn.dataset.yt;
  if (!id) return;
  btn.href = $("#videoYt").href = `https://www.youtube.com/watch?v=${id}`;
  btn.hidden = false;
  const open = () => {
    frame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="defter. tanıtım videosu" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
    dlg.showModal();
    vid.pause();
  };
  btn.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // yeni sekmede açmak isteyene karışma
    e.preventDefault();
    open();
  });
  $("#introOpen").addEventListener("click", open);
  $("#videoClose").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { frame.innerHTML = ""; sync(); }); // ses arkada çalmasın

  // girişteki sessiz önizleme: ekrandayken döner; hareket azaltma ya da veri tasarrufu açıksa kendiliğinden başlamaz
  let seen = false, stopped = reduce || !!navigator.connection?.saveData;
  const pause = $("#introPause");
  function sync() {
    pause.setAttribute("aria-label", stopped ? "Önizlemeyi oynat" : "Önizlemeyi durdur");
    pause.classList.toggle("off", stopped);
    if (seen && !stopped && !dlg.open) vid.play().catch(() => {}); else vid.pause();
  }
  pause.addEventListener("click", () => { stopped = !stopped; sync(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { threshold: 0.25 }).observe(vid);
  sync();
}
