(() => {
  'use strict';

  // --- Service Worker & PWA Install Prompt ---
  let deferredInstallPrompt = null;
  const installBtn = document.getElementById('btn-install-pwa');

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn.classList.remove('hidden');
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installBtn.classList.add('hidden');
  });

  // --- Local Storage Persistence ---
  const STORAGE_KEY = 'desi_speed_runner_pwa_v1';
  const defaultStore = {
    highScore: 0,
    bestDist: 0,
    charId: 'desi_batman',
    mapId: 'village',
    musicVol: 0.65,
    sfxVol: 0.85,
    quality: 'medium'
  };

  function loadStore() {
    try {
      return { ...defaultStore, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
    } catch {
      return { ...defaultStore };
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {}
  }

  const store = loadStore();

  // --- Characters & Maps ---
  const CHARACTERS = [
    { id: 'desi_batman', name: 'Desi Batman', desc: 'Black armor, saffron crest, cowl & flowing cape' },
    { id: 'spider_man', name: 'Spider-Man', desc: 'Crimson & blue spider suit with kinetic web trail' },
    { id: 'vijay_thalapathy', name: 'Vijay Thalapathy', desc: 'Crisp white formal shirt, white trousers & aviator shades' }
  ];

  const MAPS = [
    { id: 'village', title: 'Village – Mountains and Green Fields', desc: 'Green fields, mud huts, cows & goats, logs, potholes & Deoria signboard' },
    { id: 'city', title: 'City – Indian Traffic and Buildings', desc: 'Cars, buses, trucks, auto-rickshaws, shops, streetlights & Deoria signboard' }
  ];

  // --- Web Audio Procedural Sound Engine ---
  const audio = {
    ctx: null,
    musicTimer: null,
    stepIdx: 0,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    },
    tone(freqStart, freqEnd, dur, type, gain) {
      if (store.sfxVol <= 0.01) return;
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
      g.gain.setValueAtTime(gain * store.sfxVol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    },
    click() { this.tone(720, 520, 0.06, 'sine', 0.16); },
    lane() { this.tone(360, 540, 0.08, 'triangle', 0.16); },
    jump() { this.tone(240, 680, 0.18, 'sine', 0.22); },
    land() { this.tone(120, 55, 0.10, 'triangle', 0.22); },
    slide() { this.tone(420, 140, 0.20, 'sawtooth', 0.12); },
    footstep() { this.tone(140, 75, 0.045, 'triangle', 0.09); },
    crash() { this.tone(140, 35, 0.35, 'sawtooth', 0.32); },
    milestone() { this.tone(523, 1046, 0.26, 'triangle', 0.22); },
    startMusic() {
      if (this.musicTimer) return;
      this.ensure();
      const notes = [261.6, 329.6, 392.0, 440.0, 523.2, 440.0, 392.0, 329.6];
      this.musicTimer = setInterval(() => {
        if (!state.isRunning || state.isPaused || store.musicVol <= 0.01 || !this.ctx) return;
        const n = notes[this.stepIdx % notes.length];
        this.stepIdx++;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n, now);
        g.gain.setValueAtTime(0.09 * store.musicVol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.22);
      }, 240);
    },
    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }
  };

  // --- Three.js Setup (Pooled & Optimized) ---
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.4, 150);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x3b4d36, 0.78);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff5e0, 0.95);
  sunLight.position.set(16, 32, -14);
  scene.add(sunLight);

  function applyGraphicsQuality(q) {
    store.quality = q;
    saveStore();
    const dpr = q === 'low' ? 1 : q === 'medium' ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.far = q === 'low' ? 105 : q === 'medium' ? 132 : 155;
    camera.updateProjectionMatrix();
    if (scene.fog) {
      scene.fog.near = q === 'low' ? 45 : 65;
      scene.fog.far = q === 'low' ? 95 : q === 'medium' ? 122 : 148;
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  // Shared Geometries & Materials (zero duplicate allocations)
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    cone: new THREE.ConeGeometry(0.5, 1, 10),
    sphere: new THREE.SphereGeometry(0.5, 8, 6),
    plane: new THREE.PlaneGeometry(1, 1)
  };
  const matCache = new Map();
  function mat(hex) {
    if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshLambertMaterial({ color: hex }));
    return matCache.get(hex);
  }

  // Deoria Signboard Texture
  function makeSignTexture(isVillage) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 320;
    const g = c.getContext('2d');
    g.fillStyle = isVillage ? '#0C6E38' : '#0D529E';
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 14;
    g.strokeRect(14, 14, 484, 292);
    g.fillStyle = '#FFC314';
    g.fillRect(170, 26, 172, 34);
    g.fillStyle = '#14181E';
    g.font = 'bold 20px sans-serif';
    g.textAlign = 'center';
    g.fillText(isVillage ? 'UP • DISTRICT' : 'NH-727A • CITY', 256, 50);
    g.fillStyle = '#FFFFFF';
    g.font = 'bold 74px sans-serif';
    g.fillText('देवरिया', 256, 152);
    g.fillStyle = '#FFE878';
    g.font = 'bold 62px sans-serif';
    g.fillText('DEORIA', 256, 232);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }
  const villageDeoriaMat = new THREE.MeshBasicMaterial({ map: makeSignTexture(true) });
  const cityDeoriaMat = new THREE.MeshBasicMaterial({ map: makeSignTexture(false) });

  // --- Ground & Horizon Rig (moves smoothly with playerZ) ---
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const groundMesh = new THREE.Mesh(GEO.box, mat(0x3b8c32));
  groundMesh.scale.set(160, 0.4, 200);
  groundMesh.position.set(0, -0.25, 65);
  worldGroup.add(groundMesh);

  const roadMesh = new THREE.Mesh(GEO.box, mat(0x2b2e35));
  roadMesh.scale.set(8.4, 0.08, 200);
  roadMesh.position.set(0, -0.02, 65);
  worldGroup.add(roadMesh);

  const stripes = [];
  for (let i = 0; i < 18; i++) {
    const s1 = new THREE.Mesh(GEO.box, mat(0xf4f4f0));
    s1.scale.set(0.14, 0.03, 3.6);
    const s2 = new THREE.Mesh(GEO.box, mat(0xf4f4f0));
    s2.scale.set(0.14, 0.03, 3.6);
    worldGroup.add(s1, s2);
    stripes.push(s1, s2);
  }

  const horizonGroup = new THREE.Group();
  worldGroup.add(horizonGroup);
  function rebuildHorizon(isVillage) {
    while (horizonGroup.children.length) horizonGroup.remove(horizonGroup.children[0]);
    if (isVillage) {
      [-48, -22, 6, 32, 56].forEach((mx, i) => {
        const h = 24 + (i % 3) * 7;
        const m = new THREE.Mesh(GEO.cone, mat(0x2f606e));
        m.scale.set(36, h, 26);
        m.position.set(mx, h * 0.45, 118);
        horizonGroup.add(m);
      });
    } else {
      [-42, -26, -14, 16, 28, 44].forEach((bx, i) => {
        const h = 24 + (i % 3) * 9;
        const b = new THREE.Mesh(GEO.box, mat(0x4b5870));
        b.scale.set(10, h, 10);
        b.position.set(bx, h * 0.5, 120);
        horizonGroup.add(b);
      });
    }
  }

  // --- Player 3D Character Rig ---
  const playerRoot = new THREE.Group();
  scene.add(playerRoot);
  const bodyGroup = new THREE.Group();
  playerRoot.add(bodyGroup);
  let lArm, rArm, lLeg, rLeg, capeMesh, shadowDisc;

  function buildCharacterMesh(charId) {
    while (bodyGroup.children.length) bodyGroup.remove(bodyGroup.children[0]);

    shadowDisc = new THREE.Mesh(GEO.cyl, mat(0x111418));
    shadowDisc.scale.set(0.95, 0.03, 0.95);
    shadowDisc.position.set(0, -0.88, 0);
    bodyGroup.add(shadowDisc);

    const torso = new THREE.Mesh(GEO.box, mat(
      charId === 'desi_batman' ? 0x1e222b : charId === 'spider_man' ? 0xd9232c : 0xf8fafc
    ));
    torso.scale.set(0.54, 0.62, 0.30);
    torso.position.set(0, 0.12, 0);
    bodyGroup.add(torso);

    const head = new THREE.Mesh(GEO.sphere, mat(
      charId === 'desi_batman' ? 0x161920 : charId === 'spider_man' ? 0xd9232c : 0xb87d56
    ));
    head.scale.set(0.35, 0.39, 0.35);
    head.position.set(0, 0.62, 0);
    bodyGroup.add(head);

    if (charId === 'desi_batman') {
      const crest = new THREE.Mesh(GEO.box, mat(0xff9933));
      crest.scale.set(0.28, 0.12, 0.04);
      crest.position.set(0, 0.22, 0.16);
      bodyGroup.add(crest);
      const earL = new THREE.Mesh(GEO.cone, mat(0x161920));
      earL.scale.set(0.08, 0.18, 0.08); earL.position.set(-0.11, 0.86, 0);
      const earR = earL.clone(); earR.position.x = 0.11;
      bodyGroup.add(earL, earR);
      capeMesh = new THREE.Mesh(GEO.box, mat(0x101218));
      capeMesh.scale.set(0.58, 0.78, 0.04);
      capeMesh.position.set(0, 0.05, -0.22);
      capeMesh.rotation.x = 0.35;
      bodyGroup.add(capeMesh);
    } else if (charId === 'spider_man') {
      capeMesh = null;
      const blueBelt = new THREE.Mesh(GEO.box, mat(0x1d4ed8));
      blueBelt.scale.set(0.55, 0.16, 0.31);
      blueBelt.position.set(0, -0.14, 0);
      bodyGroup.add(blueBelt);
      const eyeL = new THREE.Mesh(GEO.box, mat(0xffffff));
      eyeL.scale.set(0.09, 0.05, 0.04); eyeL.position.set(-0.07, 0.64, 0.16);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.07;
      bodyGroup.add(eyeL, eyeR);
    } else {
      capeMesh = null;
      const hair = new THREE.Mesh(GEO.sphere, mat(0x17171a));
      hair.scale.set(0.36, 0.19, 0.36); hair.position.set(0, 0.74, -0.01);
      const shades = new THREE.Mesh(GEO.box, mat(0x0c0e14));
      shades.scale.set(0.26, 0.07, 0.05); shades.position.set(0, 0.64, 0.16);
      const pocket = new THREE.Mesh(GEO.box, mat(0xffb703));
      pocket.scale.set(0.11, 0.11, 0.03); pocket.position.set(0.12, 0.24, 0.16);
      bodyGroup.add(hair, shades, pocket);
    }

    const limbColor = charId === 'desi_batman' ? 0x242934 : charId === 'spider_man' ? 0x1d4ed8 : 0xf1f5f9;
    const armGeo = GEO.cyl;
    lArm = new THREE.Mesh(armGeo, mat(limbColor)); lArm.scale.set(0.13, 0.52, 0.13); lArm.position.set(-0.36, 0.12, 0);
    rArm = new THREE.Mesh(armGeo, mat(limbColor)); rArm.scale.set(0.13, 0.52, 0.13); rArm.position.set(0.36, 0.12, 0);
    lLeg = new THREE.Mesh(armGeo, mat(limbColor)); lLeg.scale.set(0.16, 0.62, 0.16); lLeg.position.set(-0.15, -0.48, 0);
    rLeg = new THREE.Mesh(armGeo, mat(limbColor)); rLeg.scale.set(0.16, 0.62, 0.16); rLeg.position.set(0.15, -0.48, 0);
    bodyGroup.add(lArm, rArm, lLeg, rLeg);
  }

  // --- Object Pools for Obstacles, Props & Signboards ---
  const obstaclePool = {};
  const activeObstacles = [];
  const propPool = {};
  const activeProps = [];
  const activeSigns = [];

  function createObstacleGroup(type) {
    const g = new THREE.Group();
    if (type === 'WOODEN_LOG') {
      const m = new THREE.Mesh(GEO.cyl, mat(0x73441e));
      m.scale.set(0.75, 2.1, 0.75); m.rotation.z = Math.PI / 2; m.position.y = 0.4;
      g.add(m);
    } else if (type === 'BIG_STONE') {
      const m = new THREE.Mesh(GEO.sphere, mat(0x73777c));
      m.scale.set(1.9, 1.8, 1.7); m.position.y = 0.9;
      g.add(m);
    } else if (type === 'POTHOLE') {
      const m = new THREE.Mesh(GEO.cyl, mat(0x111214));
      m.scale.set(1.7, 0.08, 1.6); m.position.y = 0.04;
      g.add(m);
    } else if (type === 'COW' || type === 'GOAT') {
      const isCow = type === 'COW';
      const s = isCow ? 1 : 0.62;
      const body = new THREE.Mesh(GEO.box, mat(isCow ? 0xebe6dd : 0x8a6b52));
      body.scale.set(0.72 * s, 0.65 * s, 1.45 * s); body.position.y = 0.85 * s;
      const head = new THREE.Mesh(GEO.box, mat(isCow ? 0xebe6dd : 0xd9d2c5));
      head.scale.set(0.42 * s, 0.38 * s, 0.44 * s); head.position.set(0, 1.1 * s, -0.82 * s);
      g.add(body, head);
    } else if (type === 'AUTO_RICKSHAW') {
      const low = new THREE.Mesh(GEO.box, mat(0x148f38));
      low.scale.set(1.45, 0.65, 2.3); low.position.y = 0.6;
      const top = new THREE.Mesh(GEO.box, mat(0xfacc15));
      top.scale.set(1.4, 0.75, 2.0); top.position.y = 1.3;
      g.add(low, top);
    } else if (type === 'BUS' || type === 'TRUCK') {
      const isBus = type === 'BUS';
      const m = new THREE.Mesh(GEO.box, mat(isBus ? 0xf57c18 : 0x248f56));
      m.scale.set(2.1, 2.4, isBus ? 6.4 : 5.2); m.position.y = 1.45;
      g.add(m);
    } else if (type === 'BARRIER_HIGH') {
      const bar = new THREE.Mesh(GEO.box, mat(0xf55a18));
      bar.scale.set(2.25, 1.25, 0.28); bar.position.y = 1.75;
      const p1 = new THREE.Mesh(GEO.cyl, mat(0xfbbf24)); p1.scale.set(0.15, 2.6, 0.15); p1.position.set(-1, 1.3, 0);
      const p2 = p1.clone(); p2.position.x = 1;
      g.add(bar, p1, p2);
    } else if (type === 'BARRIER_LOW') {
      const bar = new THREE.Mesh(GEO.box, mat(0xf56a18));
      bar.scale.set(2.1, 0.42, 0.22); bar.position.y = 0.55;
      g.add(bar);
    } else {
      const car = new THREE.Mesh(GEO.box, mat(type === 'MOTORCYCLE' ? 0x2563eb : 0xdc2626));
      car.scale.set(type === 'MOTORCYCLE' ? 0.6 : 1.8, 0.85, type === 'MOTORCYCLE' ? 1.8 : 3.6);
      car.position.y = 0.75;
      g.add(car);
    }
    return g;
  }

  function acquireObstacle(type) {
    if (!obstaclePool[type]) obstaclePool[type] = [];
    const mesh = obstaclePool[type].pop() || createObstacleGroup(type);
    mesh.visible = true;
    scene.add(mesh);
    return mesh;
  }

  function releaseObstacle(obs) {
    obs.mesh.visible = false;
    scene.remove(obs.mesh);
    obstaclePool[obs.type].push(obs.mesh);
  }

  function createPropGroup(kind) {
    const g = new THREE.Group();
    if (kind === 'MUD_HOUSE') {
      const w = new THREE.Mesh(GEO.box, mat(0xc79e70)); w.scale.set(3.5, 2.6, 3.6); w.position.y = 1.3;
      const r = new THREE.Mesh(GEO.cone, mat(0xa8522e)); r.scale.set(4.5, 1.4, 4.5); r.position.y = 3.3; r.rotation.y = Math.PI / 4;
      g.add(w, r);
    } else if (kind === 'NEEM_TREE') {
      const t = new THREE.Mesh(GEO.cyl, mat(0x6b4223)); t.scale.set(0.45, 3.0, 0.45); t.position.y = 1.5;
      const c = new THREE.Mesh(GEO.sphere, mat(0x288533)); c.scale.set(2.8, 2.2, 2.8); c.position.y = 3.4;
      g.add(t, c);
    } else if (kind === 'POLE') {
      const p = new THREE.Mesh(GEO.cyl, mat(0x8e9296)); p.scale.set(0.18, 6.6, 0.18); p.position.y = 3.3;
      const w = new THREE.Mesh(GEO.box, mat(0x1e2024)); w.scale.set(0.05, 0.05, 18); w.position.set(-0.2, 6.2, 9);
      g.add(p, w);
    } else {
      const h = 10 + (Math.random() * 6);
      const b = new THREE.Mesh(GEO.box, mat(0xcbb89d)); b.scale.set(4.8, h, 6.0); b.position.y = h * 0.5;
      g.add(b);
    }
    return g;
  }

  function acquireProp(kind) {
    if (!propPool[kind]) propPool[kind] = [];
    const mesh = propPool[kind].pop() || createPropGroup(kind);
    mesh.visible = true;
    scene.add(mesh);
    return mesh;
  }

  function releaseProp(p) {
    p.mesh.visible = false;
    scene.remove(p.mesh);
    propPool[p.kind].push(p.mesh);
  }

  function spawnDeoriaSign(z, isVillage) {
    const g = new THREE.Group();
    const p1 = new THREE.Mesh(GEO.cyl, mat(0xb0b5ba)); p1.scale.set(0.16, 3.6, 0.16); p1.position.set(-1.2, 1.8, 0);
    const p2 = p1.clone(); p2.position.x = 1.2;
    const board = new THREE.Mesh(GEO.plane, isVillage ? villageDeoriaMat : cityDeoriaMat);
    board.scale.set(3.6, 2.25, 1);
    board.position.set(0, 3.2, -0.1);
    board.rotation.y = Math.PI;
    g.add(p1, p2, board);
    g.position.set(isVillage ? -4.8 : 4.8, 0, z);
    scene.add(g);
    activeSigns.push({ z, mesh: g, announced: false });
  }

  // --- Game Simulation State ---
  const LANE_X = 2.6;
  const OBSTACLE_SPECS = {
    WOODEN_LOG: { h: 0.80, minY: 0, w: 2.1, l: 0.9, spd: 0 },
    BIG_STONE: { h: 1.95, minY: 0, w: 1.8, l: 1.7, spd: 0 },
    COW: { h: 1.65, minY: 0, w: 1.2, l: 2.0, spd: 0 },
    GOAT: { h: 1.00, minY: 0, w: 0.9, l: 1.3, spd: 0 },
    POTHOLE: { h: 0.55, minY: 0, w: 1.7, l: 1.6, spd: 0 },
    PARKED_CAR: { h: 1.65, minY: 0, w: 1.8, l: 3.6, spd: 0 },
    MOVING_CAR: { h: 1.65, minY: 0, w: 1.8, l: 3.6, spd: 7 },
    AUTO_RICKSHAW: { h: 1.85, minY: 0, w: 1.5, l: 2.4, spd: 6 },
    BUS: { h: 2.7, minY: 0, w: 2.1, l: 6.4, spd: 5.5 },
    TRUCK: { h: 2.6, minY: 0, w: 2.0, l: 5.2, spd: 5 },
    MOTORCYCLE: { h: 1.35, minY: 0, w: 0.9, l: 1.9, spd: 8.5 },
    BARRIER_LOW: { h: 0.88, minY: 0, w: 2.1, l: 0.75, spd: 0 },
    BARRIER_HIGH: { h: 2.6, minY: 0.95, w: 2.2, l: 0.8, spd: 0 }
  };

  const state = {
    screen: 'menu',
    isRunning: false,
    isPaused: false,
    isCrashing: false,
    targetLane: 0,
    px: 0, py: 0, pz: 0,
    vy: 0,
    slideTimer: 0,
    jumpBuffer: 0,
    runPhase: 0,
    idlePhase: 0,
    previewYaw: 0,
    crashTimer: 0,
    bonusScore: 0,
    nextWaveZ: 36,
    nextPropZ: -10,
    nextSignZ: 205,
    nextMilestone: 500,
    lastHalfStep: 0,
    camX: 0, camY: 4.1,
    bannerTimer: 0
  };

  function evalSpeed(d) {
    if (d < 500) return { s: 14.5 + (d / 500) * 3.5, t: 'EASY' };
    if (d < 1000) return { s: 18.0 + ((d - 500) / 500) * 3.5, t: 'CRUISING' };
    if (d < 2000) return { s: 21.5 + ((d - 1000) / 1000) * 4.5, t: 'MEDIUM' };
    if (d < 3000) return { s: 26.0 + ((d - 2000) / 1000) * 4.5, t: 'FAST' };
    if (d < 5000) return { s: 30.5 + ((d - 3000) / 2000) * 5.0, t: 'VERY FAST' };
    return { s: Math.min(39.5, 35.5 + (d - 5000) / 1200), t: 'ADVANCED' };
  }

  function clearAllPooled() {
    while (activeObstacles.length) releaseObstacle(activeObstacles.pop());
    while (activeProps.length) releaseProp(activeProps.pop());
    while (activeSigns.length) scene.remove(activeSigns.pop().mesh);
  }

  function setupEnvironmentTheme() {
    const isVillage = store.mapId === 'village';
    const sky = isVillage ? 0x6bbcf5 : 0x7aaee0;
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, store.quality === 'low' ? 45 : 65, store.quality === 'low' ? 95 : 138);
    groundMesh.material = mat(isVillage ? 0x3b8c32 : 0x565a62);
    roadMesh.material = mat(isVillage ? 0x3f434a : 0x262930);
    rebuildHorizon(isVillage);
    buildCharacterMesh(store.charId);
  }

  function startRun() {
    clearAllPooled();
    setupEnvironmentTheme();
    Object.assign(state, {
      screen: 'playing',
      isRunning: true,
      isPaused: false,
      isCrashing: false,
      targetLane: 0,
      px: 0, py: 0, pz: 0, vy: 0,
      slideTimer: 0, jumpBuffer: 0,
      runPhase: 0, crashTimer: 0,
      bonusScore: 0,
      nextWaveZ: 36,
      nextPropZ: -10,
      nextSignZ: 205,
      nextMilestone: 500,
      camX: 0, camY: 4.1,
      bannerTimer: 0
    });
    showScreen('hud');
    audio.startMusic();
  }

  // --- Ultra-Responsive Touch Swipes + Keyboard Controls ---
  const inputQueue = [];
  function doLeft() { if (state.isRunning && !state.isPaused && !state.isCrashing && state.targetLane > -1) { state.targetLane--; audio.lane(); } }
  function doRight() { if (state.isRunning && !state.isPaused && !state.isCrashing && state.targetLane < 1) { state.targetLane++; audio.lane(); } }
  function doJump() {
    if (!state.isRunning || state.isPaused || state.isCrashing) return;
    if (state.py <= 0.08) { state.slideTimer = 0; state.jumpBuffer = 0; state.vy = 15.0; state.py = 0.02; audio.jump(); }
    else state.jumpBuffer = 0.14;
  }
  function doSlide() {
    if (!state.isRunning || state.isPaused || state.isCrashing) return;
    if (state.py > 0.12) state.vy = -32;
    if (state.slideTimer <= 0.15) audio.slide();
    state.slideTimer = 0.65;
  }

  let touchAnchorX = 0, touchAnchorY = 0, lastTouchDir = 0, lastTouchTs = 0, touchThreshold = 22;
  canvas.addEventListener('touchstart', (e) => {
    if (!state.isRunning || state.isPaused) return;
    e.preventDefault();
    const t = e.changedTouches[0];
    touchAnchorX = t.clientX;
    touchAnchorY = t.clientY;
    lastTouchDir = 0;
    touchThreshold = 22;
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    if (!state.isRunning || state.isPaused) return;
    e.preventDefault();
    const t = e.changedTouches[0];
    const dx = t.clientX - touchAnchorX;
    const dy = t.clientY - touchAnchorY;
    if (Math.abs(dx) > touchThreshold || Math.abs(dy) > touchThreshold) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 4);
      const now = performance.now();
      if (dir !== lastTouchDir || now - lastTouchTs > 135) {
        inputQueue.push(dir);
        lastTouchDir = dir;
        lastTouchTs = now;
        touchAnchorX = t.clientX;
        touchAnchorY = t.clientY;
        touchThreshold = 42;
      }
    }
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') inputQueue.push(1);
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') inputQueue.push(2);
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') inputQueue.push(3);
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') inputQueue.push(4);
    else if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && state.isRunning) togglePause();
  });

  // --- World Spawning ---
  function spawnWave(z) {
    const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5);
    const count = Math.random() < 0.45 ? 2 : 1;
    const isVillage = store.mapId === 'village';
    const poolTypes = isVillage
      ? ['WOODEN_LOG', 'BIG_STONE', 'POTHOLE', 'COW', 'GOAT', 'BARRIER_HIGH']
      : ['PARKED_CAR', 'MOVING_CAR', 'AUTO_RICKSHAW', 'BUS', 'TRUCK', 'MOTORCYCLE', 'BARRIER_LOW', 'BARRIER_HIGH', 'POTHOLE'];

    for (let i = 0; i < count; i++) {
      const type = poolTypes[(Math.random() * poolTypes.length) | 0];
      const mesh = acquireObstacle(type);
      const x = -lanes[i] * LANE_X;
      mesh.position.set(x, 0, z + i * 0.5);
      activeObstacles.push({ type, x, z: z + i * 0.5, mesh, cleared: false });
    }
  }

  function spawnPropRow(z) {
    const isVillage = store.mapId === 'village';
    const step = store.quality === 'low' ? 18 : 12;
    [-1, 1].forEach((side) => {
      const kind = isVillage
        ? (Math.random() < 0.35 ? 'MUD_HOUSE' : Math.random() < 0.8 ? 'NEEM_TREE' : 'POLE')
        : (Math.random() < 0.82 ? 'APARTMENT' : 'NEEM_TREE');
      const mesh = acquireProp(kind);
      mesh.position.set(side * (kind === 'POLE' ? 4.9 : 7.8 + Math.random() * 2.5), 0, z);
      activeProps.push({ kind, z, mesh });
    });
    return step;
  }

  // --- UI Helpers ---
  const screens = {
    menu: document.getElementById('screen-menu'),
    characters: document.getElementById('screen-characters'),
    maps: document.getElementById('screen-maps'),
    hud: document.getElementById('screen-hud')
  };
  const modalPause = document.getElementById('modal-pause');
  const modalGameOver = document.getElementById('modal-gameover');
  const modalSettings = document.getElementById('modal-settings');
  const hudScore = document.getElementById('hud-score');
  const hudDist = document.getElementById('hud-dist');
  const hudSpeed = document.getElementById('hud-speed');
  const hudTier = document.getElementById('hud-tier');
  const hudBanner = document.getElementById('hud-banner');
  const hudHint = document.getElementById('hud-hint');

  function showScreen(name) {
    state.screen = name;
    Object.entries(screens).forEach(([k, el]) => el.classList.toggle('hidden', k !== name));
    modalPause.classList.add('hidden');
    modalGameOver.classList.add('hidden');
    refreshMenuBadges();
  }

  function refreshMenuBadges() {
    document.getElementById('menu-best-score').textContent = store.highScore;
    document.getElementById('menu-best-dist').textContent = `${store.bestDist}m`;
    const cName = CHARACTERS.find((c) => c.id === store.charId)?.name || 'Desi Batman';
    const mName = store.mapId === 'village' ? 'Indian Village' : 'Indian City';
    document.getElementById('menu-active-pill').textContent = `${cName} • ${mName}`;
    document.getElementById('hud-char-badge').textContent = cName;
  }

  function renderCharacterCards() {
    const root = document.getElementById('character-cards');
    root.innerHTML = '';
    CHARACTERS.forEach((c) => {
      const sel = c.id === store.charId;
      const div = document.createElement('div');
      div.className = `card ${sel ? 'selected' : ''}`;
      div.innerHTML = `<div><h3>${c.name}</h3><p>${c.desc}</p></div><button class="btn ${sel ? 'btn-primary' : 'btn-secondary'}" style="min-height:42px;padding:8px 14px;font-size:13px;">${sel ? 'SELECTED' : 'SELECT'}</button>`;
      div.onclick = () => {
        audio.click();
        store.charId = c.id;
        saveStore();
        buildCharacterMesh(c.id);
        renderCharacterCards();
      };
      root.appendChild(div);
    });
  }

  function renderMapCards() {
    const root = document.getElementById('map-cards');
    root.innerHTML = '';
    MAPS.forEach((m) => {
      const sel = m.id === store.mapId;
      const div = document.createElement('div');
      div.className = `card ${sel ? 'selected' : ''}`;
      div.innerHTML = `<div><h3>${m.title}</h3><p>${m.desc}</p></div><button class="btn ${sel ? 'btn-primary' : 'btn-secondary'}" style="min-height:42px;padding:8px 14px;font-size:13px;">${sel ? 'ACTIVE' : 'SELECT'}</button>`;
      div.onclick = () => {
        audio.click();
        store.mapId = m.id;
        saveStore();
        setupEnvironmentTheme();
        renderMapCards();
      };
      root.appendChild(div);
    });
  }

  function togglePause() {
    if (!state.isRunning) return;
    audio.click();
    state.isPaused = !state.isPaused;
    modalPause.classList.toggle('hidden', !state.isPaused);
  }

  // Wire Buttons
  document.getElementById('btn-play').onclick = () => { audio.click(); startRun(); };
  document.getElementById('btn-characters').onclick = () => { audio.click(); renderCharacterCards(); showScreen('characters'); };
  document.getElementById('btn-maps').onclick = () => { audio.click(); renderMapCards(); showScreen('maps'); };
  document.getElementById('btn-char-back').onclick = () => { audio.click(); showScreen('menu'); };
  document.getElementById('btn-map-back').onclick = () => { audio.click(); showScreen('menu'); };
  document.getElementById('btn-char-play').onclick = () => { audio.click(); startRun(); };
  document.getElementById('btn-map-play').onclick = () => { audio.click(); startRun(); };
  document.getElementById('btn-pause').onclick = togglePause;
  document.getElementById('btn-resume').onclick = togglePause;
  document.getElementById('btn-pause-restart').onclick = () => { audio.click(); startRun(); };
  document.getElementById('btn-pause-menu').onclick = () => { audio.click(); state.isRunning = false; clearAllPooled(); audio.stopMusic(); showScreen('menu'); };
  document.getElementById('btn-go-restart').onclick = () => { audio.click(); startRun(); };
  document.getElementById('btn-go-menu').onclick = () => { audio.click(); state.isRunning = false; clearAllPooled(); audio.stopMusic(); showScreen('menu'); };

  const openSettings = () => { audio.click(); modalSettings.classList.remove('hidden'); };
  document.getElementById('btn-settings').onclick = openSettings;
  document.getElementById('btn-pause-settings').onclick = openSettings;
  document.getElementById('btn-settings-close').onclick = () => { audio.click(); modalSettings.classList.add('hidden'); };

  const rngMusic = document.getElementById('rng-music');
  const rngSfx = document.getElementById('rng-sfx');
  rngMusic.value = Math.round(store.musicVol * 100);
  rngSfx.value = Math.round(store.sfxVol * 100);
  document.getElementById('lbl-music-vol').textContent = `${rngMusic.value}%`;
  document.getElementById('lbl-sfx-vol').textContent = `${rngSfx.value}%`;

  rngMusic.oninput = (e) => {
    store.musicVol = e.target.value / 100;
    document.getElementById('lbl-music-vol').textContent = `${e.target.value}%`;
    saveStore();
  };
  rngSfx.oninput = (e) => {
    store.sfxVol = e.target.value / 100;
    document.getElementById('lbl-sfx-vol').textContent = `${e.target.value}%`;
    saveStore();
  };

  document.querySelectorAll('.quality-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.q === store.quality);
    btn.onclick = () => {
      audio.click();
      document.querySelectorAll('.quality-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyGraphicsQuality(btn.dataset.q);
    };
  });

  // --- Main requestAnimationFrame Loop ---
  let lastTs = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    state.idlePhase += dt;

    if (!state.isRunning) {
      state.previewYaw += dt * 0.7;
      playerRoot.position.set(0, 0.92 + Math.sin(state.idlePhase * 2.5) * 0.03, 0);
      playerRoot.rotation.set(0, Math.PI + Math.sin(state.previewYaw) * 0.45, 0);
      worldGroup.position.z = 0;
      camera.position.set(0, 2.35, -5.0);
      camera.lookAt(0, 1.35, 1.5);
      renderer.render(scene, camera);
      return;
    }

    if (!state.isPaused) {
      while (inputQueue.length) {
        const act = inputQueue.shift();
        if (act === 1) doLeft();
        else if (act === 2) doRight();
        else if (act === 3) doJump();
        else if (act === 4) doSlide();
      }

      if (state.isCrashing) {
        state.crashTimer += dt;
        playerRoot.rotation.y += dt * 9;
        playerRoot.rotation.x = -0.8;
        if (state.crashTimer >= 0.72) {
          state.isRunning = false;
          state.isCrashing = false;
          audio.stopMusic();
          const finalScore = Math.floor(state.pz * 2.5) + state.bonusScore;
          const finalDist = Math.floor(state.pz);
          const isNew = finalScore > store.highScore && finalScore > 0;
          store.highScore = Math.max(store.highScore, finalScore);
          store.bestDist = Math.max(store.bestDist, finalDist);
          saveStore();
          document.getElementById('go-score').textContent = finalScore;
          document.getElementById('go-dist').textContent = `${finalDist} m`;
          document.getElementById('go-best').textContent = store.highScore;
          document.getElementById('gameover-record-badge').classList.toggle('hidden', !isNew);
          modalGameOver.classList.remove('hidden');
        }
      } else {
        const sp = evalSpeed(state.pz);
        state.pz += sp.s * dt;
        const desiredX = -state.targetLane * LANE_X;
        const dx = desiredX - state.px;
        state.px += dx * (1 - Math.exp(-22 * dt));

        if (state.jumpBuffer > 0) state.jumpBuffer = Math.max(0, state.jumpBuffer - dt);
        if (state.py > 0 || state.vy > 0) {
          state.py += state.vy * dt;
          state.vy -= 40 * dt;
          if (state.py <= 0) {
            state.py = 0; state.vy = 0;
            audio.land();
            if (state.jumpBuffer > 0) doJump();
          }
        }
        if (state.slideTimer > 0) state.slideTimer = Math.max(0, state.slideTimer - dt);

        state.runPhase += dt * sp.s * 0.44;
        const half = Math.floor(state.runPhase / Math.PI);
        if (half !== state.lastHalfStep) {
          state.lastHalfStep = half;
          if (state.py <= 0.05 && state.slideTimer <= 0) audio.footstep();
        }

        // Character Animation
        const swing = Math.sin(state.runPhase);
        playerRoot.position.set(state.px, state.py + 0.92 + (state.slideTimer > 0 ? -0.45 : Math.abs(swing) * 0.08), state.pz);
        playerRoot.rotation.set(state.slideTimer > 0 ? -1.05 : 0.18, 0, -dx * 0.12);
        if (lLeg) {
          lLeg.rotation.x = state.slideTimer > 0 ? 1.2 : swing * 0.9;
          rLeg.rotation.x = state.slideTimer > 0 ? 1.0 : -swing * 0.9;
          lArm.rotation.x = -swing * 0.85;
          rArm.rotation.x = swing * 0.85;
        }
        if (capeMesh) capeMesh.rotation.x = 0.45 + Math.sin(state.runPhase * 1.4) * 0.14;

        // Spawn ahead
        const horizon = store.quality === 'low' ? 92 : 124;
        while (state.nextSignZ <= state.pz + horizon) {
          spawnDeoriaSign(state.nextSignZ, store.mapId === 'village');
          state.nextSignZ += 900;
        }
        while (state.nextWaveZ <= state.pz + horizon) {
          spawnWave(state.nextWaveZ);
          state.nextWaveZ += Math.max(15, sp.s * 0.92) + Math.random() * 10;
        }
        while (state.nextPropZ <= state.pz + horizon) {
          state.nextPropZ += spawnPropRow(state.nextPropZ);
        }

        // Move & Collide
        const pH = state.slideTimer > 0 ? 0.72 : 1.82;
        for (let i = activeObstacles.length - 1; i >= 0; i--) {
          const obs = activeObstacles[i];
          const spec = OBSTACLE_SPECS[obs.type];
          if (spec.spd > 0) {
            obs.z -= spec.spd * dt;
            obs.mesh.position.z = obs.z;
          }
          if (!obs.cleared && obs.z < state.pz - 2) {
            obs.cleared = true;
            state.bonusScore += 15;
          }
          if (obs.z < state.pz - 18) {
            releaseObstacle(obs);
            activeObstacles.splice(i, 1);
            continue;
          }
          if (Math.abs(obs.z - state.pz) < spec.l * 0.44 + 0.35 &&
              Math.abs(obs.x - state.px) < spec.w * 0.42 + 0.40 &&
              state.py + pH > spec.minY + 0.06 &&
              state.py < spec.h - 0.08) {
            state.isCrashing = true;
            state.crashTimer = 0;
            audio.crash();
            break;
          }
        }

        for (let i = activeProps.length - 1; i >= 0; i--) {
          if (activeProps[i].z < state.pz - 18) {
            releaseProp(activeProps[i]);
            activeProps.splice(i, 1);
          }
        }
        for (let i = activeSigns.length - 1; i >= 0; i--) {
          const s = activeSigns[i];
          if (!s.announced && state.pz >= s.z - 1.5) {
            s.announced = true;
            state.bonusScore += 150;
            hudBanner.textContent = 'देवरिया • DEORIA (+150)';
            hudBanner.classList.remove('hidden');
            state.bannerTimer = 2.4;
            audio.milestone();
          }
          if (s.z < state.pz - 18) {
            scene.remove(s.mesh);
            activeSigns.splice(i, 1);
          }
        }

        if (state.pz >= state.nextMilestone) {
          hudBanner.textContent = `${state.nextMilestone}m • ${sp.t} SPEED!`;
          hudBanner.classList.remove('hidden');
          state.bannerTimer = 2.0;
          audio.milestone();
          state.nextMilestone += state.nextMilestone < 1000 ? 500 : 1000;
        }
        if (state.bannerTimer > 0) {
          state.bannerTimer -= dt;
          if (state.bannerTimer <= 0) hudBanner.classList.add('hidden');
        }

        // HUD Update
        const distInt = Math.floor(state.pz);
        hudScore.textContent = Math.floor(state.pz * 2.5) + state.bonusScore;
        hudDist.textContent = `${distInt} m`;
        hudSpeed.textContent = `${Math.round(sp.s * 1.92)} km/h`;
        hudTier.textContent = sp.t;
        hudHint.classList.toggle('hidden', distInt > 110);
      }

      // World & Camera Smooth Follow
      worldGroup.position.z = state.pz;
      const baseStripe = Math.floor(state.pz / 10) * 10;
      for (let i = 0; i < 18; i++) {
        const zOff = (baseStripe + (i - 1) * 10) - state.pz;
        stripes[i * 2].position.set(-1.3, 0.025, zOff);
        stripes[i * 2 + 1].position.set(1.3, 0.025, zOff);
      }

      const camLerp = 1 - Math.exp(-13 * dt);
      state.camX += (state.px * 0.72 - state.camX) * camLerp;
      state.camY += (4.15 + state.py * 0.52 - state.camY) * camLerp;
      camera.position.set(state.camX, state.camY, state.pz - 6.6 - state.py * 0.4);
      camera.lookAt(state.px * 0.85, 1.55 + state.py * 0.5, state.pz + 14);
    }

    renderer.render(scene, camera);
  }

  // Boot
  setupEnvironmentTheme();
  applyGraphicsQuality(store.quality);
  refreshMenuBadges();
  requestAnimationFrame(frame);

  setTimeout(() => {
    const splash = document.getElementById('splash-screen');
    splash.style.opacity = '0';
    setTimeout(() => splash.classList.add('hidden'), 320);
  }, 450);
})();
