import { $ } from "./util.js";

/** Tanıtım videosu: üst menüdeki düğme YouTube videosunu sayfadan çıkmadan açar. Kimlik, düğmenin data-yt değeridir. */
export function initVideo() {
  const btn = $("#videoBtn"), dlg = $("#videoDlg"), frame = $("#videoFrame");
  const id = btn.dataset.yt;
  if (!id) return;
  btn.href = $("#videoYt").href = `https://www.youtube.com/watch?v=${id}`;
  btn.hidden = false;
  btn.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // yeni sekmede açmak isteyene karışma
    e.preventDefault();
    frame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="defter. tanıtım videosu" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
    dlg.showModal();
  });
  $("#videoClose").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { frame.innerHTML = ""; }); // ses arkada çalmasın
}
