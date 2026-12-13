import * as THREE from "three";

/**
 * 3D zaman tüneli: portföy çizgisinin içinden uçuş.
 * Her sahne yalnızca ekrandayken çizilir; ilerlemeyi (0..1) dışarıdan alır.
 */
const monthsShort = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const short = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${monthsShort[m - 1]} ${y}`; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function renderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  r.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 760 ? 1.5 : 2));
  r.setClearColor(0x0b0e0d, 1);
  return r;
}

/** Metni bir sprite'a çevirir (3D sahnede yüzen etiket). */
function label(lines, { color = "#f2f5f3", sub = "#9aa6a0", w = 1024, h = 256, size = 1 } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.textBaseline = "top";
  g.fillStyle = sub; g.font = "700 46px Geist, system-ui, sans-serif"; g.fillText(lines[0], 12, 10);
  g.fillStyle = color; g.font = "800 66px 'Bricolage Grotesque', Geist, system-ui, sans-serif";
  if (lines[1]) g.fillText(lines[1], 10, 76);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(4 * size, 1 * size, 1);
  sp.center.set(0, 0);
  return sp;
}

function dotTex() {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d"), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
}

function loopWhenVisible(el, draw) {
  let on = false, raf = 0;
  const tick = () => { if (!on) return; draw(); raf = requestAnimationFrame(tick); };
  new IntersectionObserver(([e]) => {
    on = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (on) raf = requestAnimationFrame(tick);
  }, { rootMargin: "200px" }).observe(el);
}

/* =================================================================== ZAMAN TÜNELİ */
export function createTunnel(canvas, S, cat, getP, onFrame) {
  const R = renderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b0e0d, 0.024);
  const cam = new THREE.PerspectiveCamera(62, 1, 0.05, 400);

  const D = S.series.date, V = S.series.value.map((v) => v || 0), I = S.series.invested.map((v) => v || 0);
  const N = D.length, STEP = 3, L = 240;
  const yOf = (v) => Math.log10(v / 1000 + 1) * 8;
  const ptsV = [], ptsI = [], idx = [];
  for (let i = 0; i < N; i += STEP) idx.push(i);
  if (idx[idx.length - 1] !== N - 1) idx.push(N - 1);
  idx.forEach((i) => {
    const u = i / (N - 1), x = Math.sin(u * 9) * 3 + Math.sin(u * 23) * 0.8;
    ptsV.push(new THREE.Vector3(x, yOf(V[i]), -u * L));
    ptsI.push(new THREE.Vector3(x, yOf(I[i]), -u * L));
  });
  const curve = new THREE.CatmullRomCurve3(ptsV, false, "centripetal");
  const curveI = new THREE.CatmullRomCurve3(ptsI, false, "centripetal");
  const at = (u) => curve.getPoint(clamp(u));

  // ana şerit: kârdayken mavi, zarardayken kırmızı
  const SEG = idx.length * 3, RAD = 10;
  const tube = new THREE.TubeGeometry(curve, SEG, 0.16, RAD, false);
  const col = [], cGain = new THREE.Color(0x4aa3ff), cLoss = new THREE.Color(0xff5a5f), cHot = new THREE.Color(0x7fffd4);
  for (let s = 0; s <= SEG; s++) {
    const i = Math.round((s / SEG) * (N - 1));
    const r = I[i] > 0 ? V[i] / I[i] - 1 : 0;
    const c = r < 0 ? cLoss : cGain.clone().lerp(cHot, clamp(r * 2.5));
    for (let k = 0; k <= RAD; k++) col.push(c.r, c.g, c.b);
  }
  tube.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ vertexColors: true })));
  const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, SEG, 0.5, 10, false),
    new THREE.MeshBasicMaterial({ color: 0x338ced, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(halo);
  // yatırdığım para: ince gri çizgi
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(curveI, SEG, 0.05, 6, false), new THREE.MeshBasicMaterial({ color: 0x6f7a75 })));

  // zemin ızgarası ve yol boyunca uçuşan parçacıklar
  const grid = new THREE.GridHelper(400, 200, 0x1e2a26, 0x141c19);
  grid.position.set(0, -0.6, -L / 2); scene.add(grid);
  {
    const n = innerWidth < 760 ? 2500 : 5000, pos = new Float32Array(n * 3), c = new Float32Array(n * 3);
    const pal = [new THREE.Color(0x338ced), new THREE.Color(0x9fb3c8), new THREE.Color(0x00a888)];
    for (let k = 0; k < n; k++) {
      const p = at(Math.random()), a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 14;
      pos.set([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.7 + 2, p.z + (Math.random() - 0.5) * 3], k * 3);
      const cc = pal[k % 3]; c.set([cc.r, cc.g, cc.b], k * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: dotTex(), vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })));
  }

  // olay kapıları: yol üstünde ışıklı halkalar ve etiketleri
  const idxOf = (iso) => { const i = D.findIndex((d) => d >= iso); return i < 0 ? N - 1 : i; };
  const gates = S.events.map((e) => {
    const u = idxOf(e.date) / (N - 1), p = at(u), t = curve.getTangent(u);
    const color = new THREE.Color(cat(e.category)[1]);
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.045, 10, 80),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.22, 10, 80),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(ring, glow);
    g.position.copy(p);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t.clone().normalize());
    scene.add(g);
    const name = e.event.replace(/\s*\([^)]*\)/g, "").split(/[;:]/)[0].trim();
    const lab = label([`${short(e.date)} · ${cat(e.category)[0]}`, name.length > 30 ? name.slice(0, 29) + "…" : name], { sub: cat(e.category)[1], size: 0.85 });
    lab.position.copy(p).add(new THREE.Vector3(1.9, 1.2, 0));
    scene.add(lab);
    return { u, ring, glow, lab };
  });

  // yıl tabelaları
  ["2025", "2026"].forEach((yr) => {
    const u = idxOf(`${yr}-01-01`) / (N - 1), p = at(u);
    const s = label(["", yr], { color: "#2b3a34", size: 2.4 });
    s.position.set(p.x - 9, p.y + 2, p.z); scene.add(s);
  });

  // oynatma kafası
  const headTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "#fff"); gr.addColorStop(0.3, "rgba(127,200,255,.7)"); gr.addColorStop(1, "rgba(51,140,237,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: headTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  head.scale.setScalar(1.6); scene.add(head);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  resize(); addEventListener("resize", resize);

  let cur = 0; const mouse = { x: 0, y: 0 };
  addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });
  const clock = new THREE.Timer();
  loopWhenVisible(canvas, () => {
    clock.update(); const t = clock.getElapsed();
    const target = clamp(getP() * 1.02 - 0.01) * 0.995;
    cur += (target - cur) * 0.1;
    const p = at(cur), ahead = at(cur + 0.03), behind = at(cur - 0.022);
    cam.position.set(behind.x + mouse.x * 2.4 + 1.2, Math.max(behind.y, p.y) + 3.2 - mouse.y * 1.4, p.z + 5.5);
    cam.lookAt(ahead.x, ahead.y + 0.4, ahead.z);
    head.position.copy(p); head.scale.setScalar(1.4 + Math.sin(t * 5) * 0.15);
    gates.forEach((g) => {
      const d = g.u - cur, near = clamp(1 - Math.abs(d) * 30);
      g.ring.material.opacity = 0.35 + near * 0.65; g.glow.material.opacity = 0.06 + near * 0.3;
      g.ring.scale.setScalar(1 + near * 0.12);
      g.lab.material.opacity = d < -0.004 ? 0.15 : 0.4 + near * 0.6;
    });
    R.render(scene, cam);
    onFrame(Math.round(cur * (N - 1)));
  });
}
