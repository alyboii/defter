import * as THREE from "three";

/**
 * İki 3D sahne: zaman tüneli (portföy çizgisinin içinden uçuş) ve portföy şehri (her hisse bir bina).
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

/* =================================================================== PORTFÖY ŞEHRİ */
export function createCity(canvas, S, getP, ui) {
  const R = renderer(canvas);
  R.shadowMap.enabled = innerWidth >= 760;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0e0d, 60, 160);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 300);

  scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x0b0e0d, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(18, 30, 12); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 });
  scene.add(sun);

  // zemin: koyu cadde, ızgara ve iki semt (BIST / ABD)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x0d1311, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const grid = new THREE.GridHelper(120, 40, 0x1c2a25, 0x141d1a); grid.position.y = 0.01; scene.add(grid);

  // pencere dokusu
  const winTex = (() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 128;
    const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 64, 128);
    for (let y = 6; y < 128; y += 14) for (let x = 6; x < 64; x += 14) {
      const on = Math.random() > 0.28; g.fillStyle = on ? `rgba(255,255,255,${0.55 + Math.random() * 0.45})` : "rgba(255,255,255,.06)";
      g.fillRect(x, y, 8, 9);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();

  const city = S.city || [];
  const maxInv = Math.max(...city.map((c) => c.inv));
  // iki semt: soldaki BIST, sağdaki ABD; her semtte ilk alınan merkeze yakın
  const spots = { tr: [], us: [] };
  const spiral = (n) => { const out = []; let x = 0, y = 0, dx = 0, dy = -1; for (let i = 0; i < n; i++) { out.push([x, y]); if (x === y || (x < 0 && x === -y) || (x > 0 && x === 1 - y)) [dx, dy] = [-dy, dx]; x += dx; y += dy; } return out; };
  const sp = spiral(40);
  const GAP = 4.2;
  const blds = city.map((c, k) => {
    const n = spots[c.m].length; spots[c.m].push(k);
    const [gx, gz] = sp[n], cx = c.m === "us" ? 9 : -11;
    const h = 0.8 + Math.sqrt(c.inv / maxInv) * 22, w = c.m === "us" ? 2.6 : 2.2;
    const tone = c.moved ? new THREE.Color(0x6f8aa0) : c.pct >= 0 ? new THREE.Color(0x2fd39a).lerp(new THREE.Color(0x4aa3ff), clamp(1 - c.pct / 60)) : new THREE.Color(0xff5a5f);
    const tex = winTex.clone(); tex.needsUpdate = true; tex.repeat.set(1, Math.max(1, h / 2.2));
    const mat = new THREE.MeshStandardMaterial({ color: tone.clone().multiplyScalar(0.22), roughness: 0.5, metalness: 0.35, emissive: tone, emissiveMap: tex, emissiveIntensity: 1.3, transparent: true });
    const geo = new THREE.BoxGeometry(w, 1, w); geo.translate(0, 0.5, 0);
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tone, transparent: true }));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.25, w * 0.6), new THREE.MeshBasicMaterial({ color: tone }));
    const g = new THREE.Group(); g.add(mesh, edges, roof);
    g.position.set(cx + gx * GAP, 0, gz * GAP); scene.add(g);
    const pctTxt = c.moved ? "başka kuruma taşındı" : `${c.pct >= 0 ? "+" : "−"}%${Math.abs(c.pct).toFixed(1).replace(".", ",")}`;
    const lab = label([pctTxt, c.s], { color: "#f2f5f3", sub: "#" + tone.getHexString(), size: 1.7 });
    lab.center.set(0.12, 0); scene.add(lab);
    mesh.userData.k = k;
    return { c, g, mesh, edges, roof, lab, h, tone, a: Date.parse(c.a), z: c.z ? Date.parse(c.z) : null, grow: 0, ghost: 0 };
  });

  // semt tabelaları
  const sign = (txt, x) => { const s = label(["", txt], { color: "#3a4a44", size: 2 }); s.position.set(x, 0.2, 13); scene.add(s); };
  sign("BIST", -16); sign("ABD", 4);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  resize(); addEventListener("resize", resize);

  // fareyle döndürme ve binaya gelince bilgi
  const user = { yaw: 0, tYaw: 0, drag: null };
  canvas.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") user.drag = { x: e.clientX, yaw: user.tYaw }; });
  addEventListener("pointerup", () => (user.drag = null));
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  let hover = -1;
  canvas.addEventListener("pointermove", (e) => {
    if (user.drag) user.tYaw = user.drag.yaw + (e.clientX - user.drag.x) * 0.006;
    const r = canvas.getBoundingClientRect();
    m2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(m2, cam);
    const hit = ray.intersectObjects(blds.filter((b) => b.grow > 0.05).map((b) => b.mesh))[0];
    const k = hit ? hit.object.userData.k : -1;
    if (k !== hover) { hover = k; ui.hover(k >= 0 ? city[k] : null); }
    if (k >= 0) ui.move(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerleave", () => { hover = -1; ui.hover(null); });

  const t0 = Date.parse(S.series.date[0]), t1 = Date.parse(S.series.date[S.series.date.length - 1]);
  const DAY = 864e5;
  let cur = 0;
  const clock = new THREE.Timer();
  loopWhenVisible(canvas, () => {
    clock.update(); const t = clock.getElapsed();
    const target = clamp((getP() - 0.04) / 0.86);
    cur += (target - cur) * 0.12;
    const now = t0 + cur * (t1 - t0);
    let standing = 0, tallest = null;
    blds.forEach((b) => {
      const grow = clamp((now - b.a) / (50 * DAY));
      const ghost = b.z ? clamp((now - b.z) / (25 * DAY)) : 0;
      b.grow = grow; b.ghost = ghost;
      const e = 1 - Math.pow(1 - grow, 3);
      b.g.visible = grow > 0.001;
      b.mesh.scale.y = Math.max(0.001, b.h * e); b.edges.scale.y = b.mesh.scale.y;
      b.roof.position.y = b.mesh.scale.y + 0.12;
      b.mesh.material.opacity = 1 - ghost * 0.88;
      b.mesh.castShadow = ghost < 0.5;
      b.mesh.material.emissiveIntensity = (1.2 - ghost * 1.05) * (0.85 + Math.sin(t * 2 + b.h) * 0.05);
      b.edges.material.opacity = 1 - ghost * 0.6;
      b.roof.visible = ghost < 0.5;
      b.lab.position.set(b.g.position.x - 0.6, b.mesh.scale.y + 0.6, b.g.position.z);
      b.lab.material.opacity = grow < 0.6 ? 0 : 1 - ghost * 0.65;
      if (grow > 0.5 && ghost < 0.5) { standing++; if (!tallest || b.h > tallest.h) tallest = b; }
    });
    // kamera: şehrin etrafında yavaşça döner, şehir büyüdükçe yükselir
    user.yaw += (user.tYaw - user.yaw) * 0.08;
    const small = innerWidth / innerHeight < 1;
    const ang = 0.35 + cur * Math.PI * 0.55 + user.yaw, rad = (small ? 78 : 58) - cur * 4, hgt = 20 + cur * 16;
    cam.position.set(Math.sin(ang) * rad, hgt, Math.cos(ang) * rad);
    cam.lookAt(0, 3 + cur * 6, 0);
    R.render(scene, cam);
    ui.frame(new Date(now).toISOString().slice(0, 10), standing, tallest ? tallest.c.s : null);
  });
}
