import * as THREE from "three";

/**
 * 3D dünya sahnesi: noktalı kıtalar, atmosfer, yıldızlar, olay yerlerinde ışık sütunları
 * ve olaydan İstanbul'a akan ışık yayları. Kamera değil küre döner; hedef konum hep öne gelir.
 * Kıta verisi: Natural Earth (kamu malı), world-atlas paketiyle.
 */
const HOME = [41.01, 28.98]; // İstanbul
const R = 1;

const dir = (lat, lon, r = R) => {
  const a = THREE.MathUtils.degToRad(lat), b = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)).multiplyScalar(r);
};
const shortAngle = (from, to) => from + ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);

async function landMask() {
  try {
    const [{ feature }, topo] = await Promise.all([
      import("https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm"),
      fetch("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json").then((r) => r.json()),
    ]);
    const W = 720, H = 360, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#fff";
    const land = feature(topo, topo.objects.land);
    for (const f of land.features) {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) {
        g.beginPath();
        for (const ring of poly) ring.forEach(([lo, la], i) => { const x = ((lo + 180) / 360) * W, y = ((90 - la) / 180) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.fill("evenodd");
      }
    }
    const px = g.getImageData(0, 0, W, H).data;
    return (lat, lon) => px[(Math.min(H - 1, Math.floor(((90 - lat) / 180) * H)) * W + Math.min(W - 1, Math.floor(((lon + 180) / 360) * W))) * 4] > 128;
  } catch (err) {
    console.warn("kıta verisi yüklenemedi:", err);
    return null;
  }
}


/** box verilirse küre o kutunun içinde yaşar (pano); verilmezse tüm ekranı kaplar (hikâye). */
export async function createGlobe(canvas, events, { box = null } = {}) {
  const area = () => (box ? box.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight });
  const small = innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  camera.position.set(0, 0, 4.2);

  const world = new THREE.Group(); // ekranda kaydırılan taşıyıcı
  const globe = new THREE.Group(); // dönen küre
  world.add(globe); scene.add(world);

  // --- yıldızlar
  {
    const n = small ? 900 : 1800, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(25 + Math.random() * 40);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fb3c8, size: 0.09, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false })));
  }

  // --- küre gövdesi (koyu, noktaların arkasını kapatır)
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.985, 64, 64), new THREE.MeshBasicMaterial({ color: 0x07100d })));

  // --- noktalı kıtalar: kara parlak, deniz çok soluk
  const isLand = await landMask();
  {
    const N = small ? 16000 : 30000, land = [], landC = [], sea = [];
    const base = new THREE.Color(0x7cc0ff), white = new THREE.Color(0xffffff);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), t = golden * i;
      const v = new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
      const lat = THREE.MathUtils.radToDeg(Math.asin(v.y)), lon = THREE.MathUtils.radToDeg(Math.atan2(v.x, v.z));
      if (!isLand || isLand(lat, lon)) {
        land.push(v.x, v.y, v.z);
        const c = base.clone().lerp(white, Math.random() * 0.35);
        landC.push(c.r, c.g, c.b);
      } else if (i % 4 === 0) sea.push(v.x, v.y, v.z);
    }
    canvas.dataset.dots = `${land.length / 3}+${sea.length / 3}`;
    const pts = (arr, mat, col) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      if (col) geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      globe.add(new THREE.Points(geo, mat));
    };
    pts(land, new THREE.PointsMaterial({ size: small ? 0.016 : 0.0125, vertexColors: true, transparent: true, depthWrite: false }), landC);
    pts(sea, new THREE.PointsMaterial({ size: small ? 0.008 : 0.006, color: 0x2a5a8a, transparent: true, opacity: 0.55, depthWrite: false }));
  }

  // --- atmosfer (fresnel parıltısı)
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 64, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0x338ced) }, uPow: { value: 4.0 } },
    vertexShader: "varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "uniform vec3 uColor; uniform float uPow; varying vec3 vN; void main(){ float i = pow(0.66 - dot(vN, vec3(0.,0.,1.)), uPow); gl_FragColor = vec4(uColor, 1.) * i * 0.9; }",
  }));
  world.add(atmo);

  // --- ev: İstanbul
  const homeDot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  homeDot.position.copy(dir(...HOME, R * 1.005)); globe.add(homeDot);

  // --- olay sütunları
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const pins = events.map((e) => {
    const color = new THREE.Color(e.color), base = dir(e.lat, e.lon, R), up = base.clone().normalize();
    const g = new THREE.Group();
    const h = 0.32;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, h, 8, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.y = h / 2; g.add(beam);
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    tip.position.y = h; tip.scale.setScalar(0.09); g.add(tip);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; g.add(ring);
    g.position.copy(base); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    g.scale.setScalar(0.001); g.visible = false;
    globe.add(g);

    // olaydan İstanbul'a yay
    const a = dir(e.lat, e.lon, R * 1.01), b = dir(...HOME, R * 1.01);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const lift = 1 + Math.max(0.18, a.distanceTo(b) * 0.45);
    const curve = new THREE.QuadraticBezierCurve3(a, mid.normalize().multiplyScalar(R * lift), b);
    const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.0035, 6, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    globe.add(arc);
    const runners = [0, 1, 2].map(() => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.scale.setScalar(0.05); globe.add(s); return s;
    });
    return { g, ring, arc, curve, runners, beam, tip, shown: 0, focus: 0 };
  });

  // --- işlem kuyruklu yıldızları: ABD alım/satımı İstanbul'dan New York'a uçar, BIST işlemi İstanbul'da parlar
  const NYC = [40.71, -74.0], Z = new THREE.Vector3(0, 0, 1);
  const comets = [];
  const tradeCurve = (from, to) => {
    const a = dir(...from, R * 1.01), b = dir(...to, R * 1.01);
    const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(R * (1 + Math.max(0.25, a.distanceTo(b) * 0.5)));
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  };
  const usCurve = tradeCurve(HOME, NYC), usBack = tradeCurve(NYC, HOME);
  function launch(side, market) {
    const color = new THREE.Color(side === "buy" ? 0x5aa8ff : 0xff8a3d);
    const trail = Array.from({ length: 14 }, (_, j) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.setScalar(0.07 * (1 - j / 16)); globe.add(sp); return sp;
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.028, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    const end = market === "us" ? (side === "buy" ? NYC : HOME) : HOME;
    ring.position.copy(dir(...end, R * 1.004)); ring.quaternion.setFromUnitVectors(Z, ring.position.clone().normalize()); globe.add(ring);
    comets.push({ curve: market === "us" ? (side === "buy" ? usCurve : usBack) : null, trail, ring, t: 0, life: market === "us" ? 1.7 : 1.1 });
    if (comets.length > 10) kill(comets.shift());
  }
  function kill(c) {
    c.trail.forEach((sp) => { globe.remove(sp); sp.material.dispose(); });
    globe.remove(c.ring); c.ring.geometry.dispose(); c.ring.material.dispose();
  }
  const homeV = dir(...HOME, R * 1.01), upV = homeV.clone().normalize();
  function stepComets(dt) {
    for (let n = comets.length - 1; n >= 0; n--) {
      const c = comets[n]; c.t += dt / c.life;
      if (c.t >= 1.35) { kill(c); comets.splice(n, 1); continue; }
      c.trail.forEach((sp, j) => {
        const u = Math.min(1, c.t - j * 0.018);
        if (u < 0 || c.t > 1) { sp.material.opacity = Math.max(0, sp.material.opacity - dt * 3); return; }
        if (c.curve) sp.position.copy(c.curve.getPoint(u));
        else sp.position.copy(homeV).addScaledVector(upV, Math.sin(u * Math.PI) * 0.35);
        sp.material.opacity = 1 - j / 14;
      });
      const hit = Math.max(0, (c.t - 0.95) / 0.4);
      c.ring.material.opacity = hit > 0 && hit < 1 ? (1 - hit) : 0;
      c.ring.scale.setScalar(1 + hit * 5);
    }
  }

  // --- olay şok dalgası: odak yeni bir olaya geçince yüzeyde büyük bir halka yayılır
  const waves = [];
  function shock(e) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.065, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(e.color), transparent: true, opacity: 1, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(dir(e.lat, e.lon, R * 1.006)); m.quaternion.setFromUnitVectors(Z, m.position.clone().normalize()); globe.add(m);
    waves.push({ m, t: 0 });
  }
  function stepWaves(dt) {
    for (let n = waves.length - 1; n >= 0; n--) {
      const w = waves[n]; w.t += dt / 1.6;
      if (w.t >= 1) { globe.remove(w.m); w.m.geometry.dispose(); w.m.material.dispose(); waves.splice(n, 1); continue; }
      w.m.scale.setScalar(1 + w.t * 9); w.m.material.opacity = (1 - w.t) ** 1.5;
    }
  }

  // --- etkileşim: fareyle sürükleyip döndürme, imleçle hafif eğilme
  const user = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, px: 0, py: 0, drag: null, idle: 0 };
  const isUI = (el) => el.closest && el.closest("a,button,input,.lanes,.year-rows");
  (box ? canvas : window).addEventListener("pointerdown", (ev) => {
    if ((!box && ev.pointerType !== "mouse") || ev.button !== 0 || isUI(ev.target)) return;
    user.drag = { x: ev.clientX, y: ev.clientY, yaw: user.tYaw, pitch: user.tPitch, moved: 0 };
  });
  addEventListener("pointermove", (ev) => {
    if (!box) user.px = (ev.clientX / innerWidth - 0.5) * 2, user.py = (ev.clientY / innerHeight - 0.5) * 2;
    if (!user.drag) return;
    const dx = ev.clientX - user.drag.x, dy = ev.clientY - user.drag.y;
    user.drag.moved = Math.max(user.drag.moved, Math.abs(dx) + Math.abs(dy));
    user.tYaw = user.drag.yaw + dx * 0.006; user.tPitch = THREE.MathUtils.clamp(user.drag.pitch + dy * 0.004, -0.9, 0.9);
    user.idle = 0;
    document.body.classList.toggle("grabbing", user.drag.moved > 4);
  });
  addEventListener("pointerup", () => { user.lastMoved = user.drag ? user.drag.moved : 0; user.drag = null; document.body.classList.remove("grabbing"); });

  // --- ekrandaki pinleri bulma (tıklama ve üstüne gelme için)
  const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
  function pickAt(x, y) {
    let best = -1, bd = 22 * 22;
    const a = area();
    pins.forEach((p, i) => {
      if (!p.g.visible || p.shown < 0.5) return;
      p.tip.getWorldPosition(tmp);
      const n = p.g.getWorldPosition(new THREE.Vector3()).sub(world.position).normalize();
      camDir.copy(camera.position).sub(tmp).normalize();
      if (n.dot(camDir) < 0.15) return; // kürenin arkasında
      tmp.project(camera);
      const sx = a.left + (tmp.x + 1) / 2 * a.width, sy = a.top + (1 - tmp.y) / 2 * a.height;
      const d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  // --- durum
  const st = { lat: HOME[0], lon: HOME[1], dist: 4.2, offX: 0.9, offY: 0, passed: -1, active: -1, spin: 0, tint: new THREE.Color(0x338ced) };
  const cur = { rx: 0, ry: 0, dist: 4.2, offX: 0.9, offY: 0 };
  function resize() {
    const { width: w, height: h } = area();
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();
  if (box) new ResizeObserver(resize).observe(box); else addEventListener("resize", resize);
  addEventListener("pointercancel", () => { user.drag = null; });
  let on = !box;
  if (box) new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) requestAnimationFrame(tick); }).observe(box);

  const clock = new THREE.Timer();
  function tick() {
    if (!on) return;
    clock.update(); const dt = Math.min(0.05, clock.getDelta()), t = clock.getElapsed(), k = 1 - Math.pow(0.0025, dt);
    st.spin += dt * 0.05;
    const tx = THREE.MathUtils.degToRad(st.lat), ty = -THREE.MathUtils.degToRad(st.lon) + (st.active === -1 ? st.spin : 0);
    cur.rx += (tx - cur.rx) * k;
    cur.ry = cur.ry + (shortAngle(cur.ry, ty) - cur.ry) * k;
    user.idle += dt;
    if (!user.drag && user.idle > 3) { user.tYaw *= 1 - Math.min(1, dt * 0.8); user.tPitch *= 1 - Math.min(1, dt * 0.8); }
    user.yaw += (user.tYaw - user.yaw) * k; user.pitch += (user.tPitch - user.pitch) * k;
    globe.rotation.set(cur.rx + user.pitch + user.py * 0.06, cur.ry + user.yaw + user.px * 0.1, 0);
    stepComets(dt); stepWaves(dt);
    cur.dist += (st.dist - cur.dist) * k; cur.offX += (st.offX - cur.offX) * k; cur.offY += (st.offY - cur.offY) * k;
    camera.position.z = cur.dist; world.position.set(cur.offX, cur.offY, 0);
    atmo.material.uniforms.uColor.value.lerp(st.tint, k * 0.5);

    pins.forEach((p, i) => {
      const want = i <= st.passed ? 1 : 0, act = i === st.active ? 1 : 0;
      p.shown += (want - p.shown) * k; p.focus += (act - p.focus) * k;
      p.g.visible = p.shown > 0.01;
      p.g.scale.set(Math.max(0.001, p.shown), Math.max(0.001, p.shown * (0.5 + p.focus * 1.2)), Math.max(0.001, p.shown));
      p.beam.material.opacity = 0.35 + p.focus * 0.65;
      p.tip.scale.setScalar(0.07 + p.focus * 0.08 + Math.sin(t * 4 + i) * 0.01 * p.focus);
      const ph = (t * 0.9 + i * 0.13) % 1;
      p.ring.material.opacity = p.focus * (1 - ph) * 0.9; p.ring.scale.setScalar(1 + ph * 3.5 * p.focus);
      p.arc.material.opacity = p.focus * 0.55;
      p.runners.forEach((s, j) => { const u = (t * 0.35 + j / 3) % 1; s.position.copy(p.curve.getPoint(u)); s.material.opacity = p.focus * Math.sin(u * Math.PI); });
    });
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }
  if (on) requestAnimationFrame(tick);

  return {
    /** Odak: bir olay (index) ya da -1 ile İstanbul. */
    focus(active, passed) {
      if (active >= 0 && active !== st.active && events[active]) shock(events[active]);
      st.passed = passed; st.active = active;
      const e = events[active];
      [st.lat, st.lon] = e ? [e.lat, e.lon] : HOME;
    },
    /** Bir işlem: kuyruklu yıldız fırlat. */
    trade(side, market) { launch(side, market); },
    /** Ekran noktasındaki görünür pin (yoksa -1); sürükleme sonrası tıklamaları sayma. */
    pick(x, y, click) { return (click && user.lastMoved > 4) || (user.drag && user.drag.moved > 4) ? -1 : pickAt(x, y); },
    /** Olay dışı bir yere bak (null: İstanbul'a dön, yavaşça dön). */
    look(lat, lon) {
      st.active = lat == null ? -1 : -2;
      [st.lat, st.lon] = lat == null ? HOME : [lat, lon];
    },
    /** Kamera ve kürenin ekrandaki yeri; mobilde küre üstte, masaüstünde sağda. */
    frame({ dist, offX, offY, tint }) {
      if (dist != null) st.dist = dist;
      if (offX != null) st.offX = offX;
      if (offY != null) st.offY = offY;
      if (tint) st.tint.set(tint);
    },
  };
}
