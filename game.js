import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============================== SETTINGS ==============================
const QUALITY_PRESETS = {
  low:    { pixelRatio: 0.75, shadows: false, shadowSize: 512,  bloom: false },
  medium: { pixelRatio: 1.0,  shadows: true,  shadowSize: 1024, bloom: true },
  high:   { pixelRatio: 1.0,  shadows: true,  shadowSize: 2048, bloom: true },
  ultra:  { pixelRatio: 2.0,  shadows: true,  shadowSize: 4096, bloom: true },
};

const settings = {
  sensitivity: parseFloat(localStorage.getItem('df_sens') || '1'),
  fov: parseFloat(localStorage.getItem('df_fov') || '75'),
  quality: localStorage.getItem('df_quality') || 'high',
  noLock: localStorage.getItem('df_nolock') === '1',
};

// ============================== CORE ==============================
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.08, 900);

let composer = null, bloomPass = null;
let sunLight = null;

function applyQuality() {
  const q = QUALITY_PRESETS[settings.quality] || QUALITY_PRESETS.high;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = q.shadows;
  if (sunLight) {
    sunLight.castShadow = q.shadows;
    sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
  }
  if (!composer) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.5, 0.85);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
  bloomPass.enabled = q.bloom;
  composer.setSize(innerWidth, innerHeight);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyQuality();
});

// ============================== LIGHTING & SKY ==============================
const sunDir = new THREE.Vector3(0.45, 0.62, 0.3).normalize();

sunLight = new THREE.DirectionalLight(0xffe3b0, 2.4);
sunLight.position.copy(sunDir).multiplyScalar(120);
sunLight.shadow.camera.left = -60; sunLight.shadow.camera.right = 60;
sunLight.shadow.camera.top = 60; sunLight.shadow.camera.bottom = -60;
sunLight.shadow.camera.far = 350;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.03;
sunLight.shadow.camera.updateProjectionMatrix();
scene.add(sunLight);
scene.add(sunLight.target);

scene.add(new THREE.HemisphereLight(0x9ab5e0, 0x8a7040, 0.55));
scene.add(new THREE.AmbientLight(0xffe8c8, 0.18));

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    topColor:    { value: new THREE.Color(0x7fa4d8) },
    midColor:    { value: new THREE.Color(0xd8c8a4) },
    botColor:    { value: new THREE.Color(0xc4a878) },
    sunDirVec:   { value: sunDir },
    sunColor:    { value: new THREE.Color(0xfff0cc) },
  },
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 topColor, midColor, botColor, sunColor;
    uniform vec3 sunDirVec;
    varying vec3 vDir;
    void main() {
      float h = clamp(vDir.y, -0.1, 1.0);
      vec3 col = h > 0.18
        ? mix(midColor, topColor, smoothstep(0.18, 0.75, h))
        : mix(botColor, midColor, smoothstep(-0.1, 0.18, h));
      float s = max(dot(vDir, sunDirVec), 0.0);
      col += sunColor * (pow(s, 600.0) * 1.6 + pow(s, 24.0) * 0.28);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(820, 32, 16), skyMat));

scene.fog = new THREE.Fog(0xccb490, 70, 460);

// ============================== TEXTURES ==============================
function makeSandTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#c2a878'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const v = Math.random();
    g.fillStyle = `rgba(${v > 0.5 ? '212,190,150' : '150,128,92'},${0.06 + Math.random() * 0.12})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(160,140,100,${0.05 + Math.random() * 0.08})`;
    g.beginPath();
    g.ellipse(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 60, 12 + Math.random() * 40, Math.random() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(46, 46);
  t.anisotropy = 8;
  return t;
}

function makeMetalTexture(base, rust) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rust;
    g.globalAlpha = 0.05 + Math.random() * 0.2;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 5, 1 + Math.random() * 3);
  }
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3;
  for (let y = 32; y < 256; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  return new THREE.CanvasTexture(c);
}

// ============================== WORLD ==============================
const colliders = [];
const colliderMeshes = [];
const worldGroup = new THREE.Group();
scene.add(worldGroup);

function addCollider(x, y, z, w, h, d, mesh) {
  const box = new THREE.Box3(
    new THREE.Vector3(x - w / 2, y, z - d / 2),
    new THREE.Vector3(x + w / 2, y + h, z + d / 2)
  );
  colliders.push(box);
  if (mesh) colliderMeshes.push(mesh);
  return box;
}

function addBox(x, y, z, w, h, d, color, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: opts.roughness ?? 0.9, metalness: opts.metalness ?? 0.05,
    map: opts.map || null,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  if (opts.ry) mesh.rotation.y = opts.ry;
  mesh.castShadow = true; mesh.receiveShadow = true;
  worldGroup.add(mesh);
  if (!opts.noCollide) addCollider(x, y, z, w, h, d, mesh);
  return mesh;
}

function buildWorld() {
  const sand = makeSandTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ map: sand, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  const containerColors = [
    ['#8a3a2a', '#5a2418'], ['#3a5a7a', '#24384e'], ['#5a7a3a', '#384e24'], ['#8a7a3a', '#4e4420'],
  ];
  const containers = [
    [18, 0, -14, 0.3], [-22, 0, -20, -0.5], [30, 0, 16, 1.2], [-14, 0, 26, 0.1],
    [-34, 0, 8, 2.2], [8, 0, -34, 0.9], [40, 0, -8, 0.2], [-8, 0, -46, 1.7],
  ];
  containers.forEach(([x, y, z, ry], i) => {
    const [base, rust] = containerColors[i % containerColors.length];
    const tex = makeMetalTexture(base, rust);
    addBox(x, y, z, 2.6, 2.6, 6.2, 0xffffff, { map: tex, metalness: 0.35, roughness: 0.6, ry });
    if (i % 3 === 0) {
      const tex2 = makeMetalTexture(containerColors[(i + 1) % 4][0], rust);
      addBox(x + Math.cos(ry) * 1.4, 2.6, z - Math.sin(ry) * 1.4, 2.6, 2.6, 6.2, 0xffffff, { map: tex2, metalness: 0.35, roughness: 0.6, ry: ry + 0.12 });
    }
  });

  const wallTex = makeMetalTexture('#9a8a6a', '#6a5a40');
  addBox(0, 0, 0, 16, 4.2, 12, 0xffffff, { map: wallTex, roughness: 0.95 });
  addBox(0, 4.2, 0, 17, 0.5, 13, 0x6a5a44, { roughness: 1 });
  addBox(0, 0, 6.4, 4, 2.6, 1, 0x5a4a34);
  addBox(-6, 0, 6.4, 2, 2.6, 1, 0x5a4a34);
  addBox(6, 0, 6.4, 2, 2.6, 1, 0x5a4a34);
  addBox(0, 0, -6.4, 5, 2.6, 1, 0x5a4a34);
  addBox(8.5, 0, 0, 1, 4.2, 4, 0x8a7a5a);
  addBox(-8.5, 0, -2, 1, 4.2, 4, 0x8a7a5a);
  addBox(-5.5, 4.7, -3, 1.4, 1.4, 1.4, 0x7a6844);
  addBox(5.5, 4.7, 3, 1.4, 1.4, 1.4, 0x7a6844);

  const crates = [
    [12, 0, 30], [13.5, 0, 30], [12.7, 1.2, 30], [-26, 0, -6], [-26, 1.2, -6], [-27.4, 0, -6],
    [24, 0, -28], [25.4, 0, -28], [24.7, 1.2, -28], [-38, 0, -30], [34, 0, 34], [-6, 0, 40],
    [46, 0, 20], [-46, 0, -14], [16, 0, -44],
  ];
  crates.forEach(([x, y, z]) => addBox(x, y, z, 1.3, 1.2, 1.3, 0x8a7448, { roughness: 0.85 }));

  const sandbags = [[-18, 14, 0.4], [20, 8, -0.7], [-30, -18, 1.3], [36, -22, 0.2]];
  sandbags.forEach(([x, z, ry]) => addBox(x, 0, z, 5, 1.0, 0.9, 0xa89468, { roughness: 1, ry }));

  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 12);
  const barrelMatA = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.7, metalness: 0.4 });
  const barrelMatB = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.7, metalness: 0.4 });
  const barrelSpots = [[15, -20], [-20, 20], [28, 4], [-32, -2], [4, 22], [-42, 24], [44, -34], [-16, -38], [22, 38]];
  barrelSpots.forEach(([x, z], i) => {
    const b = new THREE.Mesh(barrelGeo, i % 2 ? barrelMatA : barrelMatB);
    b.position.set(x, 0.55, z);
    b.castShadow = b.receiveShadow = true;
    worldGroup.add(b);
    addCollider(x, 0, z, 0.9, 1.1, 0.9, b);
  });

  [[-50, -50], [50, 50], [-50, 50], [50, -50]].forEach(([x, z]) => {
    addBox(x, 0, z, 1, 6, 1, 0x6a5a3a);
    addBox(x, 6, z, 4.5, 0.4, 4.5, 0x7a6a4a);
    addBox(x, 6.4, z - 2.1, 4.5, 1.1, 0.25, 0x6a5a3a);
    addBox(x, 6.4, z + 2.1, 4.5, 1.1, 0.25, 0x6a5a3a);
    addBox(x - 2.1, 6.4, z, 0.25, 1.1, 4.5, 0x6a5a3a);
    addBox(x + 2.1, 6.4, z, 0.25, 1.1, 4.5, 0x6a5a3a);
  });

  const L = 120, T = 2.5, H = 3.4, wallMat = 0x9a8a68;
  addBox(0, 0, -L, L * 2, H, T, wallMat);
  addBox(0, 0, L, L * 2, H, T, wallMat);
  addBox(-L, 0, -40, T, H, 160, wallMat);
  addBox(-L, 0, 55, T, H, 130, wallMat);
  addBox(L, 0, -40, T, H, 160, wallMat);
  addBox(L, 0, 55, T, H, 130, wallMat);

  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x9a8868, roughness: 1, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
    const r = 480 + Math.random() * 220;
    const h = 60 + Math.random() * 130;
    const m = new THREE.Mesh(new THREE.ConeGeometry(90 + Math.random() * 110, h, 5 + Math.floor(Math.random() * 3)), mountainMat);
    m.position.set(Math.cos(a) * r, h / 2 - 12, Math.sin(a) * r);
    m.rotation.y = Math.random() * Math.PI;
    worldGroup.add(m);
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a6244, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a7a34, roughness: 1, side: THREE.DoubleSide });
  [[-44, 32], [48, 12], [-52, -24], [38, -48], [-10, 52]].forEach(([x, z]) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 6.5, 7), trunkMat);
    trunk.position.y = 3.25;
    trunk.rotation.z = (Math.random() - 0.5) * 0.16;
    trunk.castShadow = true;
    g.add(trunk);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), leafMat);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 1.4, 6.4, Math.sin(a) * 1.4);
      leaf.rotation.y = -a + Math.PI / 2;
      leaf.rotation.z = -0.45;
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(x, 0, z);
    worldGroup.add(g);
    addCollider(x, 0, z, 0.6, 6, 0.6, null);
  });

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 1, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const s = 0.6 + Math.random() * 1.8;
    const x = (Math.random() - 0.5) * 200, z = (Math.random() - 0.5) * 200;
    if (Math.abs(x) < 14 && Math.abs(z) < 14) continue;
    const r = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
    r.position.set(x, s * 0.45, z);
    r.rotation.set(Math.random(), Math.random(), Math.random());
    r.castShadow = r.receiveShadow = true;
    worldGroup.add(r);
    addCollider(x, 0, z, s * 1.6, s, s * 1.6, null);
  }
}

// ============================== AUDIO ==============================
let audioCtx = null;
function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const noiseLen = audioCtx.sampleRate * 1.2;
  const buf = audioCtx.createBuffer(1, noiseLen, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) d[i] = Math.random() * 2 - 1;
  window.__noiseBuf = buf;

  const wind = audioCtx.createBufferSource();
  wind.buffer = buf; wind.loop = true;
  const wf = audioCtx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320;
  const wg = audioCtx.createGain(); wg.gain.value = 0.035;
  wind.connect(wf); wf.connect(wg); wg.connect(audioCtx.destination);
  wind.start();
}

function playNoise(dur, freqStart, freqEnd, vol, type = 'lowpass') {
  if (!audioCtx) return;
  const src = audioCtx.createBufferSource();
  src.buffer = window.__noiseBuf;
  const f = audioCtx.createBiquadFilter(); f.type = type;
  f.frequency.setValueAtTime(freqStart, audioCtx.currentTime);
  f.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 20), audioCtx.currentTime + dur);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  src.connect(f); f.connect(g); g.connect(audioCtx.destination);
  src.start(); src.stop(audioCtx.currentTime + dur + 0.05);
}

function playTone(freq, dur, vol, type = 'sine', slideTo = null) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, audioCtx.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + dur);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(); o.stop(audioCtx.currentTime + dur + 0.05);
}

const sfx = {
  shot()      { playNoise(0.14, 3800, 400, 0.55); playTone(140, 0.1, 0.35, 'square', 55); },
  pistol()    { playNoise(0.1, 3000, 500, 0.4); playTone(180, 0.07, 0.25, 'square', 80); },
  enemyShot(dist) { playNoise(0.18, 1400, 200, Math.max(0.05, 0.3 - dist * 0.004)); },
  hit()       { playTone(1300, 0.05, 0.2, 'sine', 900); },
  headshot()  { playTone(1600, 0.06, 0.25, 'sine', 1100); playTone(2200, 0.09, 0.15, 'sine'); },
  kill()      { playTone(500, 0.12, 0.2, 'sine', 260); },
  hurt()      { playNoise(0.2, 700, 150, 0.4); playTone(90, 0.18, 0.3, 'sine', 50); },
  reload1()   { playNoise(0.05, 2500, 1200, 0.25, 'bandpass'); },
  reload2()   { playNoise(0.06, 3200, 1600, 0.3, 'bandpass'); },
  empty()     { playNoise(0.04, 4000, 2500, 0.2, 'bandpass'); },
  swap()      { playNoise(0.07, 2000, 900, 0.2, 'bandpass'); },
  waveStart() { playTone(220, 0.3, 0.25, 'sine', 330); playTone(330, 0.4, 0.2, 'sine', 440); },
  step()      { playNoise(0.05, 500, 200, 0.08); },
};

// ============================== WEAPONS ==============================
const WEAPONS = {
  rifle: {
    name: 'M4A1 CARBINE', mode: 'AUTO', damage: 34, headMult: 2.6,
    magSize: 30, reserveMax: 150, fireRate: 0.098, reloadTime: 2.2,
    spreadBase: 0.011, spreadMove: 0.02, spreadAds: 0.0028,
    recoilPitch: 0.011, recoilYaw: 0.004, kick: 0.045,
    sound: 'shot', trigger: 'auto',
  },
  pistol: {
    name: 'M9 SIDEARM', mode: 'SEMI', damage: 26, headMult: 2.4,
    magSize: 15, reserveMax: Infinity, fireRate: 0.16, reloadTime: 1.5,
    spreadBase: 0.008, spreadMove: 0.016, spreadAds: 0.003,
    recoilPitch: 0.02, recoilYaw: 0.006, kick: 0.06,
    sound: 'pistol', trigger: 'semi',
  },
};

const viewRoot = new THREE.Group();
camera.add(viewRoot);
scene.add(camera);

function buildViewModel(type) {
  const g = new THREE.Group();
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.55, metalness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.7, metalness: 0.4 });
  const tanMat = new THREE.MeshStandardMaterial({ color: 0x8a7a58, roughness: 0.8, metalness: 0.1 });
  const handMat = new THREE.MeshStandardMaterial({ color: 0x9a8264, roughness: 0.9 });

  function part(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }

  if (type === 'rifle') {
    part(0.06, 0.09, 0.5, gunMat, 0, 0, -0.1);
    part(0.035, 0.035, 0.42, darkMat, 0, 0.01, -0.52);
    part(0.05, 0.06, 0.16, darkMat, 0, 0.01, -0.78);
    part(0.05, 0.16, 0.1, darkMat, 0, -0.12, -0.05);
    part(0.05, 0.05, 0.22, gunMat, 0, -0.02, 0.2);
    part(0.055, 0.09, 0.05, tanMat, 0, 0.075, -0.28);
    part(0.02, 0.05, 0.02, darkMat, 0, 0.09, -0.62);
    part(0.05, 0.1, 0.07, tanMat, 0, -0.06, -0.28);
    part(0.055, 0.05, 0.2, tanMat, 0, -0.055, -0.44);
    part(0.07, 0.07, 0.09, handMat, 0, -0.05, -0.42);
    part(0.07, 0.09, 0.08, handMat, 0, -0.09, -0.27);
  } else {
    part(0.05, 0.09, 0.22, gunMat, 0, 0, -0.05);
    part(0.04, 0.05, 0.14, darkMat, 0, 0.045, -0.09);
    part(0.045, 0.11, 0.06, darkMat, 0, -0.08, 0.04);
    part(0.06, 0.08, 0.06, handMat, 0, -0.07, 0.04);
  }

  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flash.position.set(0, 0.01, type === 'rifle' ? -0.95 : -0.2);
  g.add(flash);
  const flashLight = new THREE.PointLight(0xffc060, 0, 6);
  flashLight.position.copy(flash.position);
  g.add(flashLight);

  g.userData.flash = flash;
  g.userData.flashLight = flashLight;
  return g;
}

const viewModels = { rifle: buildViewModel('rifle'), pistol: buildViewModel('pistol') };
viewModels.pistol.visible = false;
viewRoot.add(viewModels.rifle);
viewRoot.add(viewModels.pistol);

const HIP_POS = { rifle: new THREE.Vector3(0.22, -0.22, -0.45), pistol: new THREE.Vector3(0.2, -0.2, -0.4) };
const ADS_POS = { rifle: new THREE.Vector3(0, -0.085, -0.3), pistol: new THREE.Vector3(0, -0.075, -0.26) };

// ============================== GAME STATE ==============================
const $ = id => document.getElementById(id);

const state = {
  mode: 'loading',
  hp: 100, armor: 50,
  lastDamageTime: -10,
  weapon: 'rifle',
  mag: { rifle: 30, pistol: 15 },
  reserve: { rifle: 120, pistol: Infinity },
  reloading: false, reloadEnd: 0,
  lastShot: 0, __fired: false,
  ads: false,
  score: 0, kills: 0, headshots: 0,
  wave: 0, enemiesAlive: 0, spawnQueue: 0, nextSpawnTime: 0,
  waveBreak: false, waveBreakEnd: 0,
  recoilPitch: 0, recoilYaw: 0,
  crouch: false, sprint: false,
  velY: 0, onGround: true,
  eyeHeight: 1.68,
  bobPhase: 0, stepAccum: 0,
  swapAnim: 0,
};

const player = {
  pos: new THREE.Vector3(0, 0, 40),
  yaw: Math.PI, pitch: 0,
  radius: 0.42, height: 1.8,
};

const keys = {};
let mouseDown = false, adsDown = false;
let perfTime = 0;
let vmBaseRotX = 0;

const PLAYER_SPEED = 5.4, SPRINT_MULT = 1.55, CROUCH_MULT = 0.5;
const GRAVITY = 18, JUMP_VEL = 6.4;

// ============================== ENEMIES ==============================
const enemies = [];
const raycaster = new THREE.Raycaster();
const ENEMY_SPAWNS = [[-90, -90], [90, -90], [-90, 90], [90, 90], [0, -95], [0, 95], [-95, 0], [95, 20]];

function createEnemy(x, z) {
  const g = new THREE.Group();
  const uniform = new THREE.MeshStandardMaterial({ color: 0x5a5a3a, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3a28, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a7a5a, roughness: 0.9 });
  const vest = new THREE.MeshStandardMaterial({ color: 0x2e3226, roughness: 0.85 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.85, 4, 10), uniform);
  body.position.y = 1.05;
  const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.4), vest);
  vestMesh.position.y = 1.18;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), skin);
  head.position.y = 1.78;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), dark);
  helmet.position.y = 1.8;
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.6, 3, 6), dark);
  legL.position.set(-0.14, 0.4, 0);
  const legR = legL.clone(); legR.position.x = 0.14;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.75), dark);
  gun.position.set(0.22, 1.28, -0.35);

  [body, vestMesh, head, helmet, legL, legR, gun].forEach(m => { m.castShadow = true; g.add(m); });

  const e = {
    group: g, body,
    meshes: [body, vestMesh, head, helmet, legL, legR],
    hp: 100, alive: true,
    state: 'chase',
    speed: 3.0 + Math.random() * 1.2,
    nextShot: 0, nextDecision: 0,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    deathTime: 0,
    hitFlash: 0,
    remove: false,
  };
  for (const m of [body, vestMesh, head, helmet, legL, legR]) {
    m.userData.enemy = e;
    m.userData.part = (m === head || m === helmet) ? 'head' : 'body';
  }
  g.position.set(x, 0, z);
  scene.add(g);
  enemies.push(e);
  return e;
}

function updateEnemy(e, dt, time) {
  if (!e.alive) {
    e.deathTime += dt;
    const t = Math.min(e.deathTime / 0.4, 1);
    e.group.rotation.x = -t * Math.PI / 2;
    e.group.position.y = -t * 0.3;
    if (e.deathTime > 2.5) {
      const fade = Math.max(1 - (e.deathTime - 2.5), 0);
      e.group.traverse(m => { if (m.isMesh) { m.material.transparent = true; m.material.opacity = fade; } });
      if (e.deathTime > 3.5) { scene.remove(e.group); e.remove = true; }
    }
    return;
  }

  if (e.hitFlash > 0) {
    e.hitFlash = Math.max(e.hitFlash - dt * 4, 0);
    e.body.material.emissive.setRGB(e.hitFlash * 0.8, 0, 0);
  }

  const toPlayerFlat = new THREE.Vector3(player.pos.x - e.group.position.x, 0, player.pos.z - e.group.position.z);
  const dist = Math.max(toPlayerFlat.length(), 0.001);
  toPlayerFlat.normalize();
  const dir = toPlayerFlat;

  const eye = e.group.position.clone().add(new THREE.Vector3(0, 1.7, 0));
  const playerEye = player.pos.clone().add(new THREE.Vector3(0, state.eyeHeight, 0));
  const losDir = new THREE.Vector3().subVectors(playerEye, eye);
  const losDist = losDir.length();
  losDir.normalize();
  raycaster.set(eye, losDir);
  raycaster.far = losDist;
  const blocked = raycaster.intersectObjects(colliderMeshes, false).length > 0;

  e.state = (blocked || dist >= 30) ? 'chase' : 'strafe';

  const move = new THREE.Vector3();
  e.group.rotation.y = Math.atan2(dir.x, dir.z);

  if (e.state === 'chase') {
    if (dist > 8) move.copy(dir);
  } else {
    if (time > e.nextDecision) {
      e.nextDecision = time + 1.2 + Math.random() * 1.4;
      e.strafeDir = Math.random() > 0.5 ? 1 : -1;
    }
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(e.strafeDir);
    move.copy(side);
    if (dist < 7) move.addScaledVector(dir, -0.8);
    else if (dist > 20) move.addScaledVector(dir, 0.7);
  }

  if (!blocked && time > e.nextShot && dist < 34) {
    e.nextShot = time + 0.7 + Math.random() * 1.1;
    enemyShoot(e, eye, playerEye, dist);
  }

  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(e.speed * dt);
    const nx = e.group.position.x + move.x;
    const nz = e.group.position.z + move.z;
    if (!collidesAt(nx, e.group.position.z, 0.45, 0.1, 1.8)) e.group.position.x = nx;
    if (!collidesAt(e.group.position.x, nz, 0.45, 0.1, 1.8)) e.group.position.z = nz;
    e.group.position.y = Math.abs(Math.sin(time * 9 + e.strafeDir)) * 0.04;
  } else {
    e.group.position.y = 0;
  }
}

function enemyShoot(e, eye, playerEye, dist) {
  const p = eye.clone().add(new THREE.Vector3(0, -0.4, 0));
  const f = new THREE.PointLight(0xffa040, 14, 8);
  f.position.copy(p);
  scene.add(f);
  setTimeout(() => scene.remove(f), 50);
  sfx.enemyShot(dist);
  const hitChance = Math.max(0.08, 0.42 - dist * 0.008 - (state.crouch ? 0.06 : 0));
  const hit = Math.random() < hitChance;
  const target = playerEye.clone();
  if (!hit) {
    target.add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2 + 0.5, (Math.random() - 0.5) * 3));
  }
  spawnTracer(p, target, 0xffaa44);
  if (hit) damagePlayer(6 + Math.random() * 9);
}

function damageEnemy(e, dmg, isHead, hitPoint) {
  if (!e.alive) return;
  e.hp -= dmg;
  e.hitFlash = 1;
  spawnImpact(hitPoint, 0xaa2222);
  if (e.hp <= 0) {
    e.alive = false;
    e.deathTime = 0;
    state.kills++;
    state.enemiesAlive--;
    if (isHead) state.headshots++;
    state.score += isHead ? 150 : 100;
    sfx.kill();
    addKillfeed(isHead);
    updateHUD();
  }
}

function damagePlayer(dmg) {
  if (state.mode !== 'playing') return;
  state.lastDamageTime = perfTime;
  if (state.armor > 0) {
    const absorbed = Math.min(state.armor, dmg * 0.6);
    state.armor -= absorbed;
    dmg -= absorbed;
  }
  state.hp -= dmg;
  sfx.hurt();
  const flash = $('damageFlash');
  flash.style.opacity = '0.85';
  setTimeout(() => { flash.style.opacity = '0'; }, 120);
  if (state.hp <= 0) { state.hp = 0; die(); }
  updateHUD();
}

// ============================== TRACERS & IMPACTS ==============================
const tracers = [];
const impacts = [];
const tracerGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
tracerGeo.rotateX(Math.PI / 2);
tracerGeo.translate(0, 0, -0.5);

function spawnTracer(from, to, color) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const m = new THREE.Mesh(tracerGeo, mat);
  m.position.copy(from);
  m.lookAt(to);
  m.scale.set(1, 1, from.distanceTo(to));
  scene.add(m);
  tracers.push({ mesh: m, life: 0.09, max: 0.09 });
}

const impactGeo = new THREE.SphereGeometry(0.045, 6, 5);
function spawnImpact(pos, color) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
  const m = new THREE.Mesh(impactGeo, mat);
  m.position.copy(pos);
  scene.add(m);
  impacts.push({ mesh: m, life: 0.25, max: 0.25 });
}

function updateEffects(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    t.mesh.material.opacity = Math.max(t.life / t.max, 0) * 0.85;
    if (t.life <= 0) { scene.remove(t.mesh); t.mesh.material.dispose(); tracers.splice(i, 1); }
  }
  for (let i = impacts.length - 1; i >= 0; i--) {
    const p = impacts[i];
    p.life -= dt;
    const k = 1 + (1 - p.life / p.max) * 2.2;
    p.mesh.scale.set(k, k, k);
    p.mesh.material.opacity = Math.max(p.life / p.max, 0) * 0.9;
    if (p.life <= 0) { scene.remove(p.mesh); p.mesh.material.dispose(); impacts.splice(i, 1); }
  }
}

// ============================== COLLISION ==============================
function collidesAt(x, z, radius, feetY, headY) {
  for (const box of colliders) {
    if (headY < box.min.y || feetY > box.max.y - 0.01) continue;
    const cx = Math.max(box.min.x, Math.min(x, box.max.x));
    const cz = Math.max(box.min.z, Math.min(z, box.max.z));
    const dx = x - cx, dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

function groundHeightAt(x, z, currentY) {
  let h = 0;
  for (const box of colliders) {
    if (x > box.min.x - 0.3 && x < box.max.x + 0.3 && z > box.min.z - 0.3 && z < box.max.z + 0.3) {
      if (box.max.y <= currentY + 0.55 && box.max.y > h) h = box.max.y;
    }
  }
  return h;
}

// ============================== SHOOTING ==============================
function getMoveSpeed() {
  let sp = PLAYER_SPEED;
  if (state.sprint && !state.ads && !state.crouch) sp *= SPRINT_MULT;
  if (state.crouch) sp *= CROUCH_MULT;
  if (state.ads) sp *= 0.6;
  return sp;
}

function currentSpread() {
  const w = WEAPONS[state.weapon];
  let s = w.spreadBase;
  const speed = getMoveSpeed();
  if (speed > 0.1) s += w.spreadMove * Math.min(speed / PLAYER_SPEED, 1.4);
  if (!state.onGround) s += 0.03;
  if (state.crouch) s *= 0.7;
  if (state.ads) s = w.spreadAds + (s - w.spreadBase) * 0.25;
  s += state.recoilPitch * 0.6;
  return s;
}

function tryShoot(time) {
  const w = WEAPONS[state.weapon];
  if (state.reloading || time - state.lastShot < w.fireRate) return;
  if (state.mag[state.weapon] <= 0) {
    if (time - state.lastShot > 0.3) { sfx.empty(); state.lastShot = time; }
    return;
  }
  state.lastShot = time;
  state.mag[state.weapon]--;
  sfx[w.sound]();

  const vm = viewModels[state.weapon];
  vm.userData.flash.material.opacity = 0.9;
  vm.userData.flash.rotation.z = Math.random() * Math.PI;
  vm.userData.flash.scale.setScalar(0.8 + Math.random() * 0.6);
  vm.userData.flashLight.intensity = 20;

  state.recoilPitch += w.recoilPitch * (0.8 + Math.random() * 0.4);
  state.recoilYaw += (Math.random() - 0.5) * w.recoilYaw * 2;
  vm.userData.kick = (vm.userData.kick || 0) + w.kick;

  const spread = currentSpread();
  const dir = new THREE.Vector3(0, 0, -1);
  dir.x += (Math.random() - 0.5) * spread * 2;
  dir.y += (Math.random() - 0.5) * spread * 2;
  dir.normalize().applyQuaternion(camera.quaternion);

  const origin = camera.getWorldPosition(new THREE.Vector3());
  raycaster.set(origin, dir);
  raycaster.far = 400;

  const targets = [...colliderMeshes];
  for (const e of enemies) if (e.alive) targets.push(...e.meshes);
  const hits = raycaster.intersectObjects(targets, false);

  const muzzleWorld = vm.userData.flash.getWorldPosition(new THREE.Vector3());
  let endPoint = origin.clone().addScaledVector(dir, 200);

  if (hits.length > 0) {
    const hit = hits[0];
    endPoint = hit.point;
    const enemy = hit.object.userData.enemy;
    if (enemy && enemy.alive) {
      const isHead = hit.object.userData.part === 'head';
      damageEnemy(enemy, w.damage * (isHead ? w.headMult : 1), isHead, hit.point);
      showHitmarker(isHead);
      if (isHead) sfx.headshot(); else sfx.hit();
    } else {
      spawnImpact(hit.point, 0xccb888);
    }
  }
  spawnTracer(muzzleWorld, endPoint, 0xffe0a0);
  updateHUD();
  if (state.mag[state.weapon] === 0) $('reloadHint').classList.remove('hidden');
}

function reload() {
  const w = WEAPONS[state.weapon];
  if (state.reloading || state.mag[state.weapon] >= w.magSize) return;
  if (state.reserve[state.weapon] <= 0) return;
  state.reloading = true;
  state.reloadEnd = perfTime + w.reloadTime;
  sfx.reload1();
  setTimeout(() => sfx.reload2(), w.reloadTime * 600);
  vmBaseRotX = -0.9;
}

function finishReload() {
  const w = WEAPONS[state.weapon];
  const need = w.magSize - state.mag[state.weapon];
  const take = Math.min(need, state.reserve[state.weapon]);
  state.mag[state.weapon] += take;
  if (state.reserve[state.weapon] !== Infinity) state.reserve[state.weapon] -= take;
  state.reloading = false;
  vmBaseRotX = 0;
  $('reloadHint').classList.add('hidden');
  updateHUD();
}

function switchWeapon(w) {
  if (state.weapon === w || state.reloading) return;
  state.weapon = w;
  state.swapAnim = 0.25;
  viewModels.rifle.visible = w === 'rifle';
  viewModels.pistol.visible = w === 'pistol';
  sfx.swap();
  updateHUD();
}

// ============================== PLAYER ==============================
function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(-forward.z, 0, forward.x);

  let moveX = 0, moveZ = 0;
  if (keys['KeyW']) moveZ += 1;
  if (keys['KeyS']) moveZ -= 1;
  if (keys['KeyA']) moveX -= 1;
  if (keys['KeyD']) moveX += 1;

  const speed = getMoveSpeed();
  const move = new THREE.Vector3();
  move.addScaledVector(forward, moveZ).addScaledVector(right, moveX);
  const moving = move.lengthSq() > 0;
  if (moving) move.normalize().multiplyScalar(speed * dt);

  const feet = player.pos.y;
  const nx = player.pos.x + move.x;
  const nz = player.pos.z + move.z;
  if (!collidesAt(nx, player.pos.z, player.radius, feet + 0.25, feet + player.height)) player.pos.x = nx;
  if (!collidesAt(player.pos.x, nz, player.radius, feet + 0.25, feet + player.height)) player.pos.z = nz;

  const ground = groundHeightAt(player.pos.x, player.pos.z, player.pos.y);
  state.velY -= GRAVITY * dt;
  player.pos.y += state.velY * dt;
  if (player.pos.y <= ground) {
    player.pos.y = ground;
    state.velY = 0;
    state.onGround = true;
  } else {
    state.onGround = false;
  }

  const targetEye = state.crouch ? 1.05 : 1.68;
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(dt * 10, 1);

  const bobbing = moving && state.onGround;
  if (bobbing) {
    const rate = state.sprint && !state.ads ? 11.5 : 8;
    state.bobPhase += dt * rate;
    state.stepAccum += dt * rate;
    if (state.stepAccum > Math.PI) { state.stepAccum -= Math.PI; sfx.step(); }
  }

  if (perfTime - state.lastDamageTime > 5 && state.hp < 100) {
    state.hp = Math.min(100, state.hp + dt * 9);
  }

  const bobAmt = bobbing ? 1 : 0;
  camera.position.set(
    player.pos.x + Math.cos(state.bobPhase) * 0.012 * bobAmt,
    player.pos.y + state.eyeHeight + Math.sin(state.bobPhase * 2) * 0.03 * bobAmt,
    player.pos.z
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw + state.recoilYaw;
  camera.rotation.x = player.pitch + state.recoilPitch;
}

function updateViewModel(dt) {
  const w = state.weapon;
  const vm = viewModels[w];
  const target = (state.ads ? ADS_POS[w] : HIP_POS[w]).clone();

  if (!state.ads) {
    target.x += Math.cos(state.bobPhase) * 0.012;
    target.y += Math.sin(state.bobPhase * 2) * 0.01;
  }

  viewRoot.position.lerp(target, Math.min(dt * (state.ads ? 14 : 10), 1));

  let rotX = vmBaseRotX;
  if (state.reloading) {
    const p = 1 - Math.max(state.reloadEnd - perfTime, 0) / WEAPONS[w].reloadTime;
    rotX = -0.9 * Math.sin(Math.min(p * 1.3, 1) * Math.PI);
  }
  if (state.swapAnim > 0) { state.swapAnim -= dt; rotX -= 0.6; }

  vm.userData.kick = Math.max((vm.userData.kick || 0) - dt * 0.35, 0);
  const kick = vm.userData.kick || 0;

  vm.position.set(0, 0, kick);
  vm.rotation.set(rotX + kick * 1.6, 0, 0);

  const fl = vm.userData.flash;
  fl.material.opacity = Math.max(fl.material.opacity - dt * 14, 0);
  vm.userData.flashLight.intensity = Math.max(vm.userData.flashLight.intensity - dt * 350, 0);
}

function updateRecoil(dt) {
  const rec = Math.min(dt * 6, 1);
  state.recoilPitch -= state.recoilPitch * rec;
  state.recoilYaw -= state.recoilYaw * rec;
}

// ============================== HUD ==============================
const chEls = {
  t: document.querySelector('.ch-t'),
  b: document.querySelector('.ch-b'),
  l: document.querySelector('.ch-l'),
  r: document.querySelector('.ch-r'),
};

function updateCrosshair() {
  const gap = 5 + currentSpread() * 750;
  chEls.t.style.transform = `translateY(${-gap - 9}px)`;
  chEls.b.style.transform = `translateY(${gap}px)`;
  chEls.l.style.transform = `translateX(${-gap - 9}px)`;
  chEls.r.style.transform = `translateX(${gap}px)`;
  document.getElementById('crosshair').style.opacity = state.ads ? 0.35 : 1;
}

function updateHUD() {
  $('hpFill').style.width = state.hp + '%';
  $('hpText').textContent = Math.ceil(state.hp);
  $('hpFill').classList.toggle('low', state.hp < 35);
  $('armorFill').style.width = (state.armor / 50 * 100) + '%';
  $('armorText').textContent = Math.ceil(state.armor);

  const w = WEAPONS[state.weapon];
  $('weaponName').textContent = w.name;
  $('ammoMag').textContent = state.mag[state.weapon];
  $('ammoReserve').textContent = state.reserve[state.weapon] === Infinity ? '∞' : state.reserve[state.weapon];
  $('fireMode').textContent = w.mode;
  $('ammoMag').classList.toggle('low', state.mag[state.weapon] <= w.magSize * 0.25);

  $('score').textContent = state.score;
  $('waveNum').textContent = Math.max(state.wave, 1);
  $('hostilesLeft').textContent = state.enemiesAlive + state.spawnQueue;

  const lowHp = state.hp < 30 && state.mode === 'playing';
  $('lowHpPulse').style.opacity = lowHp ? (0.35 + Math.sin(perfTime * 4) * 0.2) : 0;
}

function showHitmarker(crit) {
  const hm = $('hitmarker');
  hm.classList.toggle('crit', crit);
  hm.style.opacity = 1;
  clearTimeout(hm.__t);
  hm.__t = setTimeout(() => { hm.style.opacity = 0; }, 90);
}

function addKillfeed(crit) {
  const kf = $('killfeed');
  const entry = document.createElement('div');
  entry.className = 'kfEntry' + (crit ? ' crit' : '');
  entry.innerHTML = crit
    ? '<span class="kfYou">ВЫ</span> ⟨ В ГОЛОВУ ⟩ врага'
    : '<span class="kfYou">ВЫ</span> ликвидировали врага';
  kf.appendChild(entry);
  setTimeout(() => entry.remove(), 4000);
  while (kf.children.length > 5) kf.firstChild.remove();
}

const compassStrip = $('compassStrip');
(function buildCompass() {
  const names = { 0: 'С', 45: 'СВ', 90: 'В', 135: 'ЮВ', 180: 'Ю', 225: 'ЮЗ', 270: 'З', 315: 'СЗ' };
  const marks = [];
  for (let a = 0; a < 360; a += 15) {
    const label = names[a] !== undefined ? names[a] : '·';
    marks.push(`<span style="display:inline-block;width:60px;text-align:center">${label}</span>`);
  }
  compassStrip.innerHTML = marks.join('') + marks.join('');
})();

function updateCompass() {
  const deg = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
  const px = 180 - (deg / 15) * 60 - 30;
  compassStrip.style.transform = `translateX(${px}px)`;
}

const mmCtx = $('minimap').getContext('2d');
function drawMinimap() {
  const S = 170, R = 52, scale = S / (R * 2);
  mmCtx.clearRect(0, 0, S, S);
  mmCtx.fillStyle = 'rgba(14,16,10,0.75)';
  mmCtx.fillRect(0, 0, S, S);

  mmCtx.save();
  mmCtx.translate(S / 2, S / 2);
  mmCtx.rotate(player.yaw + Math.PI);

  mmCtx.fillStyle = 'rgba(140,130,100,0.5)';
  for (const box of colliders) {
    const bx = (box.min.x + box.max.x) / 2 - player.pos.x;
    const bz = (box.min.z + box.max.z) / 2 - player.pos.z;
    if (bx * bx + bz * bz > (R * 1.6) * (R * 1.6)) continue;
    const w = (box.max.x - box.min.x) * scale;
    const d = (box.max.z - box.min.z) * scale;
    mmCtx.fillRect((box.min.x - player.pos.x) * scale, (box.min.z - player.pos.z) * scale, w, d);
  }

  mmCtx.fillStyle = '#e03c3c';
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = (e.group.position.x - player.pos.x) * scale;
    const dz = (e.group.position.z - player.pos.z) * scale;
    const dist = Math.hypot(dx, dz);
    const maxD = R * 1.4 * scale;
    const k = dist > maxD ? maxD / dist : 1;
    mmCtx.beginPath();
    mmCtx.arc(dx * k, dz * k, 3.2, 0, Math.PI * 2);
    mmCtx.fill();
  }
  mmCtx.restore();

  mmCtx.fillStyle = '#d8a63a';
  mmCtx.beginPath();
  mmCtx.moveTo(S / 2, S / 2 - 6);
  mmCtx.lineTo(S / 2 - 4.5, S / 2 + 5);
  mmCtx.lineTo(S / 2 + 4.5, S / 2 + 5);
  mmCtx.closePath();
  mmCtx.fill();

  mmCtx.strokeStyle = 'rgba(216,166,58,0.5)';
  mmCtx.strokeRect(0.5, 0.5, S - 1, S - 1);
}

// ============================== WAVES ==============================
function startWave(n) {
  state.wave = n;
  state.waveBreak = false;
  state.spawnQueue = 4 + n * 2;
  state.nextSpawnTime = 0;
  showWaveBanner(`ВОЛНА ${n}`);
  sfx.waveStart();
  updateHUD();
}

function showWaveBanner(text) {
  const b = $('waveBanner');
  b.textContent = text;
  b.classList.remove('hidden');
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = 'wavePulse 0.5s ease';
  clearTimeout(b.__t);
  b.__t = setTimeout(() => b.classList.add('hidden'), 2600);
}

function updateWaves(time) {
  if (state.waveBreak) {
    if (time > state.waveBreakEnd) startWave(state.wave + 1);
    return;
  }
  if (state.spawnQueue > 0 && time > state.nextSpawnTime) {
    state.nextSpawnTime = time + 0.9 + Math.random() * 0.8;
    state.spawnQueue--;
    const sp = ENEMY_SPAWNS[Math.floor(Math.random() * ENEMY_SPAWNS.length)];
    createEnemy(sp[0] + (Math.random() - 0.5) * 10, sp[1] + (Math.random() - 0.5) * 10);
    state.enemiesAlive++;
    updateHUD();
  }
  if (state.spawnQueue === 0 && state.enemiesAlive === 0) {
    state.waveBreak = true;
    state.waveBreakEnd = time + 6;
    state.score += 250;
    state.armor = Math.min(50, state.armor + 25);
    state.reserve.rifle = Math.min(WEAPONS.rifle.reserveMax, state.reserve.rifle + 60);
    showWaveBanner('ВОЛНА ЗАЧИЩЕНА\n+250 ОЧКОВ\nСЛЕДУЮЩАЯ ЧЕРЕЗ 6 СЕК');
    updateHUD();
  }
}

// ============================== INPUT ==============================
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state.mode !== 'playing') return;
  if (e.code === 'KeyR') reload();
  if (e.code === 'Digit1') switchWeapon('rifle');
  if (e.code === 'Digit2') switchWeapon('pistol');
  if (e.code === 'KeyC') state.crouch = !state.crouch;
  if (e.code === 'ShiftLeft') state.sprint = true;
  if (e.code === 'Space' && state.onGround) { state.velY = JUMP_VEL; state.onGround = false; }
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft') state.sprint = false;
});

addEventListener('mousedown', e => {
  if (state.mode !== 'playing') return;
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) adsDown = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) adsDown = false;
});
addEventListener('contextmenu', e => e.preventDefault());

const mousePos = { x: innerWidth / 2, y: innerHeight / 2 };

addEventListener('mousemove', e => {
  mousePos.x = e.clientX; mousePos.y = e.clientY;
  if (state.mode !== 'playing' || settings.noLock || document.pointerLockElement !== canvas) return;
  const sens = settings.sensitivity * 0.0021 * (state.ads ? 0.65 : 1);
  player.yaw -= e.movementX * sens;
  player.pitch -= e.movementY * sens;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch));
});

function updateFreeLook(dt) {
  const nx = (mousePos.x / innerWidth) * 2 - 1;
  const ny = (mousePos.y / innerHeight) * 2 - 1;
  const dead = 0.12;
  const ax = Math.abs(nx) < dead ? 0 : (nx - Math.sign(nx) * dead) / (1 - dead);
  const ay = Math.abs(ny) < dead ? 0 : (ny - Math.sign(ny) * dead) / (1 - dead);
  player.yaw -= ax * 2.6 * dt * settings.sensitivity;
  player.pitch -= ay * 1.4 * dt * settings.sensitivity;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch));
}

document.addEventListener('pointerlockchange', () => {
  if (!settings.noLock && document.pointerLockElement !== canvas && state.mode === 'playing') pauseGame();
});

canvas.addEventListener('click', () => {
  if (state.mode === 'playing' && !settings.noLock && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});

addEventListener('keydown', e => {
  if (e.code === 'Escape' && state.mode === 'playing') pauseGame();
});

function applyCursor() {
  canvas.style.cursor = (state.mode === 'playing' && settings.noLock) ? 'none' : 'default';
}

// ============================== STATE FLOW ==============================
function clearGame() {
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  for (const t of tracers) scene.remove(t.mesh);
  tracers.length = 0;
  for (const p of impacts) scene.remove(p.mesh);
  impacts.length = 0;
}

function startGame() {
  initAudio();
  clearGame();
  Object.assign(state, {
    mode: 'playing', hp: 100, armor: 50, lastDamageTime: -10,
    weapon: 'rifle', mag: { rifle: 30, pistol: 15 }, reserve: { rifle: 120, pistol: Infinity },
    reloading: false, __fired: false, ads: false,
    score: 0, kills: 0, headshots: 0, wave: 0,
    enemiesAlive: 0, spawnQueue: 0, waveBreak: false,
    recoilPitch: 0, recoilYaw: 0, crouch: false, sprint: false,
    velY: 0, onGround: true, eyeHeight: 1.68, swapAnim: 0,
  });
  player.pos.set(0, 0, 40);
  player.yaw = Math.PI; player.pitch = 0;
  mouseDown = false; adsDown = false;
  viewModels.rifle.visible = true;
  viewModels.pistol.visible = false;
  vmBaseRotX = 0;

  $('menu').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('death').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('reloadHint').classList.add('hidden');
  $('killfeed').innerHTML = '';

  startWave(1);
  updateHUD();
  applyCursor();
  if (!settings.noLock) canvas.requestPointerLock();
}

function pauseGame() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  $('pause').classList.remove('hidden');
  applyCursor();
  document.exitPointerLock?.();
}

function resumeGame() {
  state.mode = 'playing';
  $('pause').classList.add('hidden');
  applyCursor();
  if (!settings.noLock) canvas.requestPointerLock();
}

function die() {
  state.mode = 'dead';
  applyCursor();
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  $('statScore').textContent = state.score;
  $('statKills').textContent = state.kills;
  $('statHeadshots').textContent = state.headshots;
  $('statWaves').textContent = state.wave;
  $('death').classList.remove('hidden');
}

function quitToMenu() {
  state.mode = 'menu';
  clearGame();
  applyCursor();
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('death').classList.add('hidden');
  $('menu').classList.remove('hidden');
}

$('btnStart').onclick = startGame;
$('btnResume').onclick = resumeGame;
$('btnPauseRestart').onclick = startGame;
$('btnRetry').onclick = startGame;
$('btnQuit').onclick = quitToMenu;
$('btnDeathQuit').onclick = quitToMenu;

$('btnSettings').onclick = () => { $('settings').classList.remove('hidden'); $('menu').classList.add('hidden'); };
$('btnSettingsBack').onclick = () => { $('settings').classList.add('hidden'); $('menu').classList.remove('hidden'); };
$('btnHelp').onclick = () => { $('help').classList.remove('hidden'); $('menu').classList.add('hidden'); };
$('btnHelpBack').onclick = () => { $('help').classList.add('hidden'); $('menu').classList.remove('hidden'); };

const sensInput = $('sens'), fovInput = $('fov');
sensInput.value = settings.sensitivity; $('sensVal').textContent = settings.sensitivity;
fovInput.value = settings.fov; $('fovVal').textContent = settings.fov;
sensInput.oninput = () => { settings.sensitivity = parseFloat(sensInput.value); $('sensVal').textContent = sensInput.value; localStorage.setItem('df_sens', sensInput.value); };
fovInput.oninput = () => { settings.fov = parseFloat(fovInput.value); $('fovVal').textContent = fovInput.value; localStorage.setItem('df_fov', fovInput.value); };

const lockBtnWrap = document.getElementById('lockBtns');
function syncLockBtns() {
  lockBtnWrap.querySelectorAll('button').forEach(b =>
    b.classList.toggle('active', (b.dataset.lock === 'off') === settings.noLock));
}
lockBtnWrap.querySelectorAll('button').forEach(b => {
  b.onclick = () => {
    settings.noLock = b.dataset.lock === 'off';
    localStorage.setItem('df_nolock', settings.noLock ? '1' : '0');
    syncLockBtns();
  };
});
syncLockBtns();

document.querySelectorAll('.qualityBtns button').forEach(b => {
  if (b.dataset.q === settings.quality) b.classList.add('active');
  b.onclick = () => {
    document.querySelectorAll('.qualityBtns button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    settings.quality = b.dataset.q;
    localStorage.setItem('df_quality', b.dataset.q);
    applyQuality();
  };
});

// ============================== MAIN LOOP ==============================
let menuAngle = 0;
const clock = new THREE.Clock();

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  perfTime += dt;

  if (state.mode === 'playing') {
    if (settings.noLock) updateFreeLook(dt);
    state.ads = adsDown && !state.reloading;
    updatePlayer(dt);
    updateViewModel(dt);
    updateRecoil(dt);

    if (state.reloading && perfTime >= state.reloadEnd) finishReload();

    const trigger = WEAPONS[state.weapon].trigger;
    if (mouseDown && (trigger === 'auto' || !state.__fired)) {
      if (trigger === 'semi') state.__fired = true;
      tryShoot(perfTime);
    }
    if (!mouseDown) state.__fired = false;

    for (let i = enemies.length - 1; i >= 0; i--) {
      updateEnemy(enemies[i], dt, perfTime);
      if (enemies[i].remove) enemies.splice(i, 1);
    }
    updateWaves(perfTime);
    updateEffects(dt);

    const targetFov = settings.fov * (state.ads ? 0.72 : 1);
    camera.fov += (targetFov - camera.fov) * Math.min(dt * 12, 1);
    camera.updateProjectionMatrix();

    updateCompass();
    drawMinimap();
    updateCrosshair();
    updateHUD();

    sunLight.position.set(player.pos.x + sunDir.x * 120, sunDir.y * 120, player.pos.z + sunDir.z * 120);
    sunLight.target.position.set(player.pos.x, 0, player.pos.z);
    sunLight.target.updateMatrixWorld();

  } else {
    menuAngle += dt * 0.06;
    const r = 55;
    camera.position.set(Math.cos(menuAngle) * r, 24, Math.sin(menuAngle) * r);
    camera.lookAt(0, 4, 0);
    camera.rotation.z = 0;
    if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
    updateEffects(dt);
    sunLight.position.set(sunDir.x * 120, sunDir.y * 120, sunDir.z * 120);
    sunLight.target.position.set(0, 0, 0);
    sunLight.target.updateMatrixWorld();
  }

  if (composer) composer.render();
  else renderer.render(scene, camera);
}

// ============================== BOOT ==============================
buildWorld();
applyQuality();
camera.fov = 60;
camera.updateProjectionMatrix();
state.mode = 'menu';

let loadStep = 0;
const loadInterval = setInterval(() => {
  loadStep += 12 + Math.random() * 18;
  $('loadingFill').style.width = Math.min(loadStep, 100) + '%';
  if (loadStep >= 100) {
    clearInterval(loadInterval);
    setTimeout(() => { $('loading').classList.add('hidden'); }, 350);
  }
}, 90);

loop();
