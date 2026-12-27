import * as THREE from "three";

/**
 * 3D ekstre: sürüklenip döndürülen bir kâğıt destesi. Üstteki sayfanın satırları tıklanabilir;
 * seçilen satır kâğıttan kalkıp okuma paneline doğru uçar.
 */
const TW = 1024, TH = 1400, HEAD = 262, ROW = 74;       // doku ölçüleri (px)
export const ROWS = 14;
const PW = 2.2, PH = PW * TH / TW;                       // kâğıt ölçüleri (3D birim)
const COLS = [[0, 60, "left"], [2, 236, "left"], [3, 392, "left"], [8, 650, "right"], [9, 806, "right"], [11, 966, "right"]];
const HEADS = ["Tarih", "Sembol", "Tip", "Adet", "Fiyat", "Tutar"];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - Math.pow(1 - t, 3);

function drawRow(g, row, y) {
  g.textBaseline = "middle"; g.fillStyle = "#23262b"; g.font = "500 30px Geist, system-ui, sans-serif";
  COLS.forEach(([i, x, al]) => {
    g.textAlign = al;
    g.font = `${i === 2 ? 700 : 500} 30px Geist, system-ui, sans-serif`;
    g.fillText(i === 0 ? row.g[0].slice(0, 8) : row.g[i], x, y + ROW / 2);
  });
}

function drawPage(g, page, sel, hover) {
  g.fillStyle = "#f4f1e8"; g.fillRect(0, 0, TW, TH);
  g.fillStyle = "#23262b"; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.font = "800 50px 'Bricolage Grotesque', Geist, sans-serif"; g.fillText("Hesap ekstresi", 60, 112);
  g.fillStyle = "#77766f"; g.font = "500 27px Geist, sans-serif"; g.fillText(page.title, 60, 158);
  g.textAlign = "right"; g.fillText(page.no, 966, 158);
  g.font = "600 24px Geist, sans-serif";
  COLS.forEach(([, x, al], k) => { g.textAlign = al; g.fillText(HEADS[k], x, 232); });
  g.fillStyle = "#23262b"; g.fillRect(60, 250, 906, 3);
  page.rows.forEach((row, k) => {
    const y = HEAD + k * ROW;
    if (k === sel) { g.fillStyle = "#ffd84d"; g.fillRect(44, y + 5, 938, ROW - 10); }
    else if (k === hover) { g.fillStyle = "#dfe9f4"; g.fillRect(44, y + 5, 938, ROW - 10); }
    drawRow(g, row, y);
    g.fillStyle = "#dcd8cb"; g.fillRect(60, y + ROW - 1, 906, 1.5);
  });
}

const makeTex = (w, h, r) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = r.capabilities.getMaxAnisotropy();
  return [c.getContext("2d"), t];
};

/** Hafif kıvrık kâğıt yüzeyi. */
function sheetGeo() {
  const geo = new THREE.PlaneGeometry(PW, PH, 24, 32), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / PW, y = p.getY(i) / PH;
    p.setZ(i, 0.05 * Math.cos(x * Math.PI) + 0.16 * Math.pow(Math.max(0, x + y - 0.35), 2));
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPaper(canvas, { onPick, reduce }) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd5dbe6, 2.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-2, 3, 4); scene.add(sun);

  const stack = new THREE.Group(); scene.add(stack);
  const geo = sheetGeo();
  [[-0.10, -0.05, 0.055], [0.09, -0.03, -0.04], [-0.03, 0.03, 0.018]].forEach(([x, y, rot], k) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: [0xb9b5a8, 0xcbc7ba, 0xdcd8cc][k], side: THREE.DoubleSide }));
    m.position.set(x, y, -0.10 + k * 0.028); m.rotation.z = rot; stack.add(m);
  });
  const [pg, ptex] = makeTex(TW, TH, R);
  const front = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: ptex, side: THREE.DoubleSide }));
  stack.add(front);

  const [sg, stex] = makeTex(TW, ROW, R);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(PW * 938 / TW, PH * (ROW - 10) / TH), new THREE.MeshBasicMaterial({ map: stex, transparent: true, side: THREE.DoubleSide }));
  strip.visible = false; stack.add(strip);

  let page = null, sel = -1, hover = -1, fly = 0, flip = 0;
  const paint = () => { if (!page) return; drawPage(pg, page, sel, hover); ptex.needsUpdate = true; };

  // ---------- kamera ve boyut
  let W = 0, H = 0, tall = false;
  const fit = () => {
    W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return;
    R.setSize(W, H, false); cam.aspect = W / H;
    const half = Math.tan(cam.fov * Math.PI / 360);
    cam.position.z = Math.max((PH * 0.61) / half, (PW * 0.68) / (half * cam.aspect));
    cam.position.y = -0.09; // alttaki ipucu yazısına yer
    cam.updateProjectionMatrix();
    tall = matchMedia("(max-width: 1060px)").matches; // panel altta: satır aşağı uçar
  };
  new ResizeObserver(fit).observe(canvas);

  // ---------- sürükleme ve satır seçme
  const REST = { x: -0.10, y: 0.34 };
  const rot = { x: REST.x, y: REST.y }, aim = { ...REST };
  let drag = null, moved = 0;
  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  const rowAt = (e) => {
    const b = canvas.getBoundingClientRect();
    pt.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
    ray.setFromCamera(pt, cam);
    const hit = ray.intersectObject(front)[0];
    if (!hit || !page) return -1;
    const k = Math.floor(((1 - hit.uv.y) * TH - HEAD) / ROW);
    return k >= 0 && k < page.rows.length ? k : -1;
  };
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, rx: aim.x, ry: aim.y }; moved = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved > 5) { aim.y = clamp(drag.ry + dx * 0.008, -1.1, 1.1); if (e.pointerType === "mouse") aim.x = clamp(drag.rx + dy * 0.006, -0.7, 0.7); canvas.style.cursor = "grabbing"; }
      return;
    }
    const k = e.pointerType === "mouse" ? rowAt(e) : -1;
    canvas.style.cursor = k >= 0 ? "pointer" : "grab";
    if (k !== hover) { hover = k; paint(); }
  });
  canvas.addEventListener("pointerup", (e) => {
    const click = drag && moved <= 5; drag = null; canvas.style.cursor = "grab";
    if (click) { const k = rowAt(e); if (k >= 0) onPick(k); }
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("pointerleave", () => { if (hover >= 0) { hover = -1; paint(); } });

  // ---------- döngü (yalnızca ekrandayken)
  let on = false, last = 0;
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  function frame(t) {
    if (!on) return;
    const dt = Math.min(50, t - (last || t)) / 1000; last = t;
    const k = 1 - Math.exp(-dt * 9), sway = drag || reduce ? 0 : Math.sin(t / 1900) * 0.05;
    rot.x += (aim.x - rot.x) * k; rot.y += (aim.y + sway - rot.y) * k;
    if (flip > 0) flip = Math.max(0, flip - dt / 0.5);
    stack.rotation.set(rot.x, rot.y, 0.035);
    front.position.set(ease(flip) * 0.5, 0, 0.004 + Math.sin(flip * Math.PI) * 0.3); front.rotation.z = -ease(flip) * 0.12;
    if (fly > 0) {
      fly = Math.max(0, fly - dt / 0.85);
      const p = 1 - fly, e = p * p * (3 - 2 * p);
      strip.visible = fly > 0;
      strip.position.lerpVectors(from, to, e); strip.position.z += Math.sin(p * Math.PI) * 0.35;
      strip.rotation.set(0, tall ? 0 : -e * 0.5, 0);
      strip.material.opacity = p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5;
    }
    R.render(scene, cam);
    requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) { last = 0; requestAnimationFrame(frame); } }, { rootMargin: "100px" }).observe(canvas);

  return {
    show(p, row, animate) {
      const turned = page && p.key !== page.key;
      page = p; sel = row; hover = -1; paint();
      if (turned && !reduce) flip = 1;
      if (!animate || reduce) return;
      sg.fillStyle = "#ffd84d"; sg.fillRect(0, 0, TW, ROW); drawRow(sg, p.rows[row], 0); stex.needsUpdate = true;
      from.set(0, PH / 2 - PH * (HEAD + (row + 0.5) * ROW) / TH, 0.08);
      to.set(tall ? 0 : PW * 0.7, tall ? -PH * 0.62 : 0.2, 0.5);
      fly = 1;
    },
  };
}
