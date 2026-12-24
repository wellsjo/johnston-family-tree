// Backdrop: a sunlit forest, modelled in 3D and rendered ONCE to a still image.
// After the single frame is captured the WebGL context is released, so the chart on top costs nothing extra.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function rngFrom(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvas2d(S, H = S) { const c = document.createElement('canvas'); c.width = S; c.height = H; return [c, c.getContext('2d')]; }
function wrapDraw(S, fn) { for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) fn(ox, oy); }

function barkTextures() {
  const r = rngFrom(11), S = 512, [c, g] = canvas2d(S);
  g.fillStyle = '#5d5146'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const x = r() * S, y = r() * S, w = 2 + r() * 8, h = 10 + r() * 46, k = r();
    g.fillStyle = `rgba(${k < 0.45 ? '34,27,22' : k < 0.85 ? '128,112,96' : '96,104,70'},${0.06 + r() * 0.13})`;
    wrapDraw(S, (ox, oy) => g.fillRect(x + ox, y + oy, w, h));
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 260; i++) {
    const pts = []; let x = r() * S, y = r() * S; const len = 40 + r() * 220;
    for (let d = 0; d < len; d += 9) { pts.push([x, y]); x += (r() - 0.5) * 6; y += 9; }
    g.strokeStyle = `rgba(16,11,8,${0.45 + r() * 0.45})`; g.lineWidth = 1.2 + r() * 4.5;
    wrapDraw(S, (ox, oy) => { g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)); g.stroke(); });
  }
  const src = g.getImageData(0, 0, S, S).data, [nc, ng] = canvas2d(S), out = ng.createImageData(S, S);
  const hgt = (x, y) => { const i = (((y + S) % S) * S + ((x + S) % S)) * 4; return (src[i] + src[i + 1] + src[i + 2]) / 765; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (hgt(x + 1, y) - hgt(x - 1, y)) * 3.4, dy = (hgt(x, y + 1) - hgt(x, y - 1)) * 3.4, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  ng.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(c), normalMap = new THREE.CanvasTexture(nc);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 9); t.anisotropy = 8; }
  return { map, normalMap };
}
function leafTexture() {
  const r = rngFrom(5), S = 256, [c, g] = canvas2d(S);
  for (let i = 0; i < 9; i++) {
    const len = 56 + r() * 40, wid = len * 0.42;
    g.save(); g.translate(46 + r() * 164, 46 + r() * 164); g.rotate(r() * Math.PI * 2);
    const grad = g.createLinearGradient(0, -len / 2, 0, len / 2), hue = 76 + r() * 30, lt = 26 + r() * 14;
    grad.addColorStop(0, `hsl(${hue},50%,${lt + 9}%)`); grad.addColorStop(1, `hsl(${hue + 6},54%,${lt - 5}%)`);
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, -len / 2);
    g.bezierCurveTo(wid, -len / 4, wid * 0.9, len / 3, 0, len / 2); g.bezierCurveTo(-wid * 0.9, len / 3, -wid, -len / 4, 0, -len / 2); g.fill();
    g.strokeStyle = 'rgba(215,228,150,.4)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -len / 2 + 4); g.lineTo(0, len / 2 - 3); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function litterTexture() {
  const r = rngFrom(3), S = 1024, [c, g] = canvas2d(S);
  g.fillStyle = '#3d2f1e'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const x = r() * S, y = r() * S, rad = 2 + r() * 20, k = r();
    g.fillStyle = `rgba(${k < 0.3 ? '22,16,10' : k < 0.55 ? '96,74,42' : k < 0.8 ? '58,70,30' : '128,98,52'},${0.07 + r() * 0.16})`;
    wrapDraw(S, (ox, oy) => { g.beginPath(); g.ellipse(x + ox, y + oy, rad, rad * (0.4 + r() * 0.6), r() * 3, 0, 7); g.fill(); });
  }
  for (let i = 0; i < 5200; i++) { // fallen leaves and twigs
    const x = r() * S, y = r() * S, a = r() * Math.PI, k = r();
    g.save(); g.translate(x, y); g.rotate(a);
    if (k < 0.8) { g.fillStyle = `hsla(${24 + r() * 26},${40 + r() * 25}%,${16 + r() * 22}%,${0.5 + r() * 0.4})`; g.beginPath(); g.ellipse(0, 0, 3 + r() * 5, 1.5 + r() * 2.5, 0, 0, 7); g.fill(); }
    else { g.strokeStyle = `rgba(${r() < 0.5 ? '20,14,9' : '110,92,66'},${0.5 + r() * 0.4})`; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(-6 - r() * 14, 0); g.lineTo(6 + r() * 14, (r() - 0.5) * 4); g.stroke(); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26); t.anisotropy = 16; return t;
}

// Leaves and grass let sunlight through: add a transmitted term wherever the sun reaches them.
function translucent(mat, amount, fadeBase) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTrans = { value: amount };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = uv.y;');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTrans;\nvarying float vH;');
    if (!f.includes('shadowmask_pars_fragment')) f = f.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>');
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.3, 1.22, 0.5) * uTrans * getShadowMask();
      ${fadeBase ? 'reflectedLight.directDiffuse *= mix(0.3, 1.0, vH); reflectedLight.indirectDiffuse *= mix(0.35, 1.0, vH);' : ''}`);
    sh.fragmentShader = f;
  };
  return mat;
}

export async function renderBackdrop(opts = {}) {
  const W = opts.width || 2048, H = opts.height || 1280, r = rngFrom((opts.seed || 7) ^ 0x51f15e);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  try {
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), haze = new THREE.Color().setRGB(0.4, 0.48, 0.25);
    scene.fog = new THREE.FogExp2(haze, 0.022);
    const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 600);
    camera.position.set(0.3, 1.65, 16); camera.lookAt(-1.6, 5.4, -12); camera.updateMatrixWorld();
    const sunDir = V(-0.26, 0.47, -1).normalize();

    const pathX = z => 1.6 * Math.sin(z * 0.075 + 0.4) - 0.4;
    const ground = (x, z) => { const off = Math.abs(x - pathX(z)), k = Math.min(1, Math.max(0, (off - 1.2) / 5)); return k * k * (3 - 2 * k) * (0.45 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) + 0.2 * Math.sin(x * 0.31 + z * 0.27) + 0.08 * Math.sin(x * 0.9) * Math.sin(z * 0.8)); };

    // sky: bright haze, far brighter around the sun so shafts can form
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: sunDir }, uHaze: { value: haze } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uSun; uniform vec3 uHaze; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); float s = max(dot(d, uSun), 0.0);
          vec3 c = mix(uHaze * 1.35, vec3(0.62, 0.78, 1.0) * 1.2, smoothstep(0.1, 0.8, d.y));
          c += vec3(1.0, 0.84, 0.55) * (pow(s, 14.0) * 1.5 + pow(s, 90.0) * 7.0 + pow(s, 700.0) * 70.0);
          gl_FragColor = vec4(c, 1.0); }`
    })));

    scene.add(new THREE.HemisphereLight(new THREE.Color().setRGB(0.55, 0.72, 0.4), new THREE.Color().setRGB(0.12, 0.095, 0.06), 2.1));
    const fill = new THREE.DirectionalLight(new THREE.Color().setRGB(0.8, 0.9, 0.6), 0.7); fill.position.set(3, 7, 30); scene.add(fill);
    const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1.0, 0.9, 0.72), 5.2);
    sun.position.copy(sunDir).multiplyScalar(110).add(V(0, 0, -14)); sun.target.position.set(0, 0, -14); scene.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix();

    { // forest floor
      const g = new THREE.PlaneGeometry(260, 260, 200, 200).rotateX(-Math.PI / 2).translate(0, 0, -50), p = g.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), on = Math.max(0, 1 - Math.abs(x - pathX(z)) / 1.5), n = 0.86 + 0.14 * Math.sin(x * 1.7 + z * 2.3) * Math.sin(x * 0.6 - z * 1.1);
        p.setY(i, ground(x, z)); col.set([n * (0.8 + on * 0.25), n * (0.86 - on * 0.1), n * (0.66 - on * 0.14)], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: litterTexture(), roughness: 1, metalness: 0, vertexColors: true }));
      m.receiveShadow = true; scene.add(m);
    }

    // trunks
    const trunks = [];
    for (let tries = 0; trunks.length < 250 && tries < 9000; tries++) {
      const z = 9 - Math.pow(r(), 0.8) * 100, x = (r() - 0.5) * (70 + (9 - z) * 0.9);
      if (Math.abs(x - pathX(z)) < 3.6 || Math.hypot(x - 0.3, z - 16) < 11) continue;
      if (trunks.some(t => Math.hypot(t.x - x, t.z - z) < 2.3)) continue;
      trunks.push({ x, z, rad: 0.2 + Math.pow(r(), 2.2) * 0.5, h: 26 + r() * 9 });
    }
    trunks.push({ x: -10.8, z: 9.5, rad: 0.6, h: 32 }, { x: 11.4, z: 8.2, rad: 0.66, h: 34 });
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    {
      const g = new THREE.CylinderGeometry(0.62, 1, 1, 18, 10, false), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5, flare = 1 + 0.9 * Math.exp(-y * 26), a = Math.atan2(p.getZ(i), p.getX(i)), wob = 1 + 0.05 * Math.sin(a * 3 + y * 9) + 0.03 * Math.sin(a * 7 - y * 17); p.setX(i, p.getX(i) * flare * wob); p.setZ(i, p.getZ(i) * flare * wob); }
      g.computeVertexNormals();
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(Object.assign(barkTextures(), { roughness: 0.95, metalness: 0, normalScale: new THREE.Vector2(1.6, 1.6) })), trunks.length);
      trunks.forEach((t, i) => {
        e.set((r() - 0.5) * 0.07, r() * 6.28, (r() - 0.5) * 0.07); q.setFromEuler(e);
        m.setMatrixAt(i, M.compose(V(t.x, ground(t.x, t.z) - 0.5 + t.h / 2, t.z), q, V(t.rad, t.h, t.rad)));
        m.setColorAt(i, col.setHSL(0.07 + r() * 0.05, 0.12 + r() * 0.14, 0.5 + r() * 0.28));
      });
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    }

    // foliage: canopy masses, limbs, understory, and a little framing the top of the shot
    const cards = [], limbs = [];
    const blob = (c, n, spread, size, hue) => { for (let i = 0; i < n; i++) { const u = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - u * u) * Math.cbrt(r()); cards.push({ p: V(c.x + s * Math.cos(a) * spread.x, c.y + u * Math.cbrt(r()) * spread.y, c.z + s * Math.sin(a) * spread.z), s: size * (0.7 + r() * 0.6), hue }); } };
    trunks.forEach(t => {
      const far = t.z < -55, n = far ? 2 : 4 + (r() * 3 | 0), hue = 0.2 + r() * 0.1;
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283, R = 1.4 + r() * 4.2, y = 8.5 + Math.pow(r(), 0.8) * 17, c = V(t.x + Math.cos(a) * R, y, t.z + Math.sin(a) * R);
        blob(c, far ? 30 : 85, V(2.3, 1.2, 2.3), 0.95, hue);
        limbs.push([V(t.x, y - 1.6 - r(), t.z), c, 0.05 + t.rad * 0.16]);
      }
    });
    for (let i = 0; i < 650; i++) { const z = 12 - r() * 62, x = (r() - 0.5) * 80; if (Math.abs(x - pathX(z)) < 1.9) continue; blob(V(x, ground(x, z) + 0.3 + r() * 0.9, z), 10, V(0.55, 0.4, 0.55), 0.4, 0.2 + r() * 0.12); }
    blob(V(-3.9, 5.7, 10.6), 120, V(1.5, 0.6, 1.0), 0.34, 0.24); blob(V(4.3, 5.9, 10.2), 100, V(1.4, 0.55, 1.0), 0.34, 0.22); blob(V(0.6, 6.5, 9.8), 50, V(1.6, 0.4, 0.8), 0.32, 0.26);
    {
      const leafMap = leafTexture(), mat = translucent(new THREE.MeshLambertMaterial({ map: leafMap, alphaTest: 0.45, side: THREE.DoubleSide }), 0.85, false);
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, cards.length);
      cards.forEach((c, i) => { e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e); m.setMatrixAt(i, M.compose(c.p, q, V(c.s, c.s, c.s))); m.setColorAt(i, col.setHSL(c.hue + (r() - 0.5) * 0.05, 0.5 + r() * 0.25, 0.24 + r() * 0.2)); });
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMap, alphaTest: 0.45 });
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
      const lm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 1, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x4a3d31, roughness: 1 }), limbs.length), up = V(0, 1, 0);
      limbs.forEach(([a, b, rad], i) => { const d = b.clone().sub(a), len = d.length(); q.setFromUnitVectors(up, d.divideScalar(len)); lm.setMatrixAt(i, M.compose(a, q, V(rad, len, rad))); });
      lm.castShadow = true; lm.frustumCulled = false; scene.add(lm);
    }
    { // grass and low plants
      const N = 170000, g = new THREE.BufferGeometry(), w = 0.011, h = 0.3;
      g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.8, h * 0.4, 0, w * 0.8, h * 0.4, 0, -w * 0.45, h * 0.75, 0, w * 0.45, h * 0.75, 0, 0, h, 0], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(7).fill([0, 1, 0]).flat(), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 0.4, 1, 0.4, 0, 0.75, 1, 0.75, 0.5, 1], 2));
      g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
      const m = new THREE.InstancedMesh(g, translucent(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 0.7, true), N);
      let n = 0;
      while (n < N) {
        const z = 14.2 - Math.pow(r(), 1.5) * 46, x = (r() - 0.5) * (22 + (16 - z) * 1.5), off = Math.abs(x - pathX(z));
        if (off < 1.5 && r() < 0.93 - off * 0.3) continue;
        e.set((r() - 0.5) * 0.7, r() * Math.PI, (r() - 0.5) * 0.45); q.setFromEuler(e);
        m.setMatrixAt(n, M.compose(V(x, ground(x, z), z), q, V(1 + r() * 1.2, 0.5 + r() * 1.1, 1)));
        m.setColorAt(n, col.setHSL(0.2 + r() * 0.1, 0.45 + r() * 0.25, 0.16 + r() * 0.16)); n++;
      }
      m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    }

    // one frame into a float buffer, then light shafts, grade and tone-mapping in a second pass
    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
    renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null);
    const sp = sunDir.clone().multiplyScalar(300).add(camera.position).project(camera);
    const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { tScene: { value: rt.texture }, uSun: { value: new THREE.Vector2(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5) }, uAspect: { value: W / H } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tScene; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 bright(vec2 uv){ vec3 c = texture2D(tScene, clamp(uv, 0.0, 1.0)).rgb; return c * smoothstep(2.2, 5.5, dot(c, vec3(0.2126, 0.7152, 0.0722))); }
        void main(){
          vec3 col = texture2D(tScene, vUv).rgb; vec2 d = uSun - vUv; float j = hash(vUv * 917.0), w = 1.0, tot = 0.0; vec3 rays = vec3(0.0);
          for (int i = 0; i < 110; i++) { float t = (float(i) + j) / 110.0; rays += min(bright(vUv + d * t), vec3(7.0)) * w; tot += w; w *= 0.987; }
          rays /= tot;
          vec3 glow = vec3(0.0); for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; glow += min(bright(vUv + vec2(cos(a) / uAspect, sin(a)) * 0.012 * (1.0 + mod(float(i), 3.0))), vec3(12.0)); }
          col += rays * vec3(1.0, 0.86, 0.56) * 0.6 + glow / 16.0 * 0.2;
          vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * 0.75;
          col = mix(col, col * vec3(1.05, 1.0, 0.9), 0.5) + (hash(vUv * 1531.0 + 3.1) - 0.5) * 0.012;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    const postScene = new THREE.Scene(); postScene.add(post);
    renderer.render(postScene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
    // optional depth-of-field: soften the whole frame so it reads as an out-of-focus photograph behind the chart
    let out = canvas;
    if (opts.blur) { const ow = opts.outWidth || W, oh = Math.round(ow * H / W), m = opts.blur * 3; out = document.createElement('canvas'); out.width = ow; out.height = oh; const g = out.getContext('2d'); g.filter = `blur(${opts.blur}px)`; g.drawImage(canvas, -m, -m, ow + 2 * m, oh + 2 * m); }
    const blob2 = await new Promise((ok, no) => out.toBlob(b => b ? ok(b) : no(new Error('The backdrop image could not be captured.')), 'image/jpeg', 0.9));
    rt.dispose(); scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const k of ['map', 'normalMap']) if (o.material[k]) o.material[k].dispose(); o.material.dispose(); } });
    return URL.createObjectURL(blob2);
  } finally { renderer.dispose(); renderer.forceContextLoss(); }
}
