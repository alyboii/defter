import * as overview from "./overview.js";
import * as insights from "./insights.js";
import * as wrapped from "./wrapped.js";
import * as events from "./events.js";
import * as notes from "./notes.js";
import * as timeline from "./timeline.js";
import { initVideo } from "./video.js";

// Tüm rakamlar scripts/export_site_data.py tarafından üretilen tek bir JSON'dan gelir.
async function boot() {
  let S;
  try {
    const res = await fetch("data/site.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    S = await res.json();
  } catch (err) {
    document.body.classList.add("load-failed");
    console.error("site.json yüklenemedi", err);
    return;
  }
  for (const m of [overview, timeline, insights, wrapped, events, notes]) m.init(S);
  highlightNav();
}

function highlightNav() {
  const links = document.querySelectorAll("nav.tabs a");
  const obs = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) links.forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === "#" + en.target.id));
  }), { rootMargin: "-40% 0px -55% 0px" });
  ["genel", "zaman", "icgoru", "wrapped", "olaylar", "notlar", "yontem"].forEach((id) => obs.observe(document.getElementById(id)));
}

initVideo();
boot();
