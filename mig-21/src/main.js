import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SkyAndClouds } from './skyAndClouds.js';
import { TerrainAndOcean } from './terrainAndOcean.js';
import { MiG21Aircraft } from './mig21.js';
import { FlightPhysics } from './flightPhysics.js';
import { JetAudio } from './audio.js';

// --- DOM Elements ---
const container = document.getElementById('canvas-container');
const loadingScreen = document.getElementById('loading-screen');
const progressBar = document.getElementById('progress-bar');
const loadingStatus = document.getElementById('loading-status');
const hudCanvas = document.getElementById('hud-canvas');
const hudCtx = hudCanvas.getContext('2d');
const gOverlay = document.getElementById('g-overlay');
const frostOverlay = document.getElementById('frost-overlay');
const warningBanner = document.getElementById('warning-banner');
const minimalHud = document.getElementById('minimal-hud');
const cockpitTip = document.getElementById('cockpit-tip');

// Cockpit 3D Clickable Switch Raycaster & Free Head-Look State
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let hoveredSwitch = null;
let headYaw = 0, headPitch = 0;
let isHeadLooking = false;

const elSpd = document.getElementById('val-spd');
const elMach = document.getElementById('val-mach');
const elAlt = document.getElementById('val-alt');
const elThr = document.getElementById('val-thr');
const elG = document.getElementById('val-g');
const elHdg = document.getElementById('val-hdg');
const elFps = document.getElementById('fps-badge');

const menuBtn = document.getElementById('menu-btn');
const menuDrawer = document.getElementById('menu-drawer');

// --- Renderer & Scene ---
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: true
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.08, 160000);

// --- Core Subsystems ---
const sky = new SkyAndClouds(scene, renderer);
const terrain = new TerrainAndOcean(scene, sky, renderer);
const mig = new MiG21Aircraft(scene, renderer);
const flight = new FlightPhysics();
const audio = new JetAudio();

// --- Cinematic HDR UnrealBloom Post-Processing ---
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34, // subtle photographic bloom strength
  0.55, // radius
  0.88  // high threshold so only sun, afterburner Mach diamonds & strobes bloom!
);
composer.addPass(bloomPass);
let useBloom = true;

// --- Camera & Input State ---
const CAM_MODES = ['EXT', 'COCKPIT', 'ORBITE'];
let camMode = 0;
let orbitYaw = 0.52;
let orbitPitch = 0.22;
let orbitDist = 20;
let isDragging = false;
let lastMouseX = 0, lastMouseY = 0;
let mouseFlightEnabled = true;
let mouseNormX = 0, mouseNormY = 0;
let hudVisible = true;

const keys = {};
const smoothCamPos = new THREE.Vector3();
const smoothCamTarget = new THREE.Vector3();
let camInitialized = false;

// --- Quality Presets ---
function applyQuality(q) {
  const dpr = window.devicePixelRatio || 1;
  const dprMap = {
    low: 0.72,
    medium: Math.min(1.0, dpr),
    high: Math.min(1.45, dpr),
    ultra: Math.min(2.0, dpr)
  };
  renderer.setPixelRatio(dprMap[q] || 1.0);
  renderer.shadowMap.enabled = q !== 'low';
  useBloom = q !== 'low';
  sky.setQuality(q);
  composer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('lbl-qual').textContent = q.toUpperCase();
  document.querySelectorAll('#qual-btns .btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.q === q);
  });
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  hudCanvas.width = w;
  hudCanvas.height = h;
}
window.addEventListener('resize', resize);
resize();
applyQuality('high');

// --- Minimal Menu Bindings ---
const slTime = document.getElementById('sl-time');
const lblTime = document.getElementById('lbl-time');
const slClouds = document.getElementById('sl-clouds');
const lblClouds = document.getElementById('lbl-clouds');
const btnCycle = document.getElementById('btn-cycle');
const btnMouse = document.getElementById('btn-mouse');
const btnHud = document.getElementById('btn-hud');

function toggleMenu() {
  const open = menuDrawer.classList.toggle('open');
  menuBtn.classList.toggle('open', open);
}
menuBtn.addEventListener('click', toggleMenu);

function formatTime(h) {
  const hrs = Math.floor(h) % 24;
  const mins = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

slTime.addEventListener('input', () => {
  const v = parseFloat(slTime.value);
  sky.setTimeOfDay(v);
  lblTime.textContent = formatTime(v);
});

document.querySelectorAll('[data-time]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = parseFloat(btn.dataset.time);
    slTime.value = t;
    sky.setTimeOfDay(t, true);
    lblTime.textContent = formatTime(t);
    document.querySelectorAll('[data-time]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

slClouds.addEventListener('input', () => {
  const v = parseFloat(slClouds.value);
  sky.setCloudCoverage(v);
  lblClouds.textContent = `${Math.round(v * 100)}%`;
});

btnCycle.addEventListener('click', () => {
  sky.autoCycle = !sky.autoCycle;
  btnCycle.classList.toggle('active', sky.autoCycle);
  btnCycle.textContent = `Cycle: ${sky.autoCycle ? 'ON' : 'OFF'}`;
});

btnMouse.addEventListener('click', () => {
  mouseFlightEnabled = !mouseFlightEnabled;
  btnMouse.textContent = `Souris: ${mouseFlightEnabled ? 'ON' : 'OFF'}`;
  btnMouse.classList.toggle('active', mouseFlightEnabled);
  if (!mouseFlightEnabled) { mouseNormX = 0; mouseNormY = 0; }
});

function setHudVisible(v) {
  hudVisible = v;
  btnHud.textContent = `UI: ${hudVisible ? 'ON' : 'OFF'} (H)`;
  updateHudVisibility();
}
btnHud.addEventListener('click', () => setHudVisible(!hudVisible));

function updateHudVisibility() {
  // In COCKPIT 3D view, hide minimal text HUD automatically so only the real 3D cockpit is visible!
  minimalHud.style.display = (hudVisible && camMode === 0) ? 'block' : 'none';
}

document.querySelectorAll('#qual-btns .btn').forEach((btn) => {
  btn.addEventListener('click', () => applyQuality(btn.dataset.q));
});

function cycleCamera() {
  camMode = (camMode + 1) % CAM_MODES.length;
  camInitialized = false;
  updateHudVisibility();
}
document.getElementById('btn-cam').addEventListener('click', cycleCamera);
document.getElementById('btn-runway').addEventListener('click', () => {
  flight.spawnOnRunway();
  camInitialized = false;
});
document.getElementById('btn-air').addEventListener('click', () => {
  flight.spawnInAir();
  camInitialized = false;
});

// --- Keyboard & Mouse Controls ---
function unlockAudio() { audio.init(); }

window.addEventListener('keydown', (e) => {
  unlockAudio();
  const code = e.code;
  keys[code] = true;

  if (code === 'Tab') { e.preventDefault(); toggleMenu(); }
  else if (code === 'Escape' && menuDrawer.classList.contains('open')) toggleMenu();
  else if (code === 'KeyC') { cycleCamera(); headYaw = 0; headPitch = 0; }
  else if (code === 'KeyV') { headYaw = 0; headPitch = 0; }
  else if (code === 'KeyG') { flight.gearTarget = flight.gearTarget > 0.5 ? 0 : 1; audio.triggerSwitchClick(); }
  else if (code === 'KeyF') { flight.flaps = !flight.flaps; audio.triggerSwitchClick(); }
  else if (code === 'KeyB') { flight.airbrake = !flight.airbrake; audio.triggerSwitchClick(); }
  else if (code === 'KeyR') { flight.spawnOnRunway(); camInitialized = false; }
  else if (code === 'KeyT') { flight.spawnInAir(); camInitialized = false; }
  else if (code === 'KeyM') audio.toggleMute();
  else if (code === 'KeyH') setHudVisible(!hudVisible);
});

window.addEventListener('keyup', (e) => { keys[e.code] = false; });

renderer.domElement.addEventListener('mousedown', (e) => {
  unlockAudio();
  // In COCKPIT 3D view: Left-click triggers hovered 3D switch/lever; Right-click drags free head-look!
  if (camMode === 1 && e.button === 0 && hoveredSwitch) {
    mig.cockpit3d.triggerAction(hoveredSwitch.userData.action, flight);
    audio.triggerSwitchClick();
    return;
  }
  if (camMode === 1 && e.button === 2) {
    isHeadLooking = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    return;
  }
  if (e.button === 0 || e.button === 2) {
    isDragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});

window.addEventListener('mouseup', () => { isDragging = false; isHeadLooking = false; });

window.addEventListener('mousemove', (e) => {
  // Cockpit 3D Free Head-Look (hold Right Mouse Button)
  if (isHeadLooking && camMode === 1) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX; lastMouseY = e.clientY;
    headYaw = THREE.MathUtils.clamp(headYaw - dx * 0.005, -1.65, 1.65);
    headPitch = THREE.MathUtils.clamp(headPitch - dy * 0.0045, -0.75, 0.95);
    return;
  }

  // Cockpit 3D Switch Hover Raycasting!
  if (camMode === 1 && e.target === renderer.domElement) {
    pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(mig.cockpit3d.clickables, false);
    if (hits.length > 0) {
      hoveredSwitch = hits[0].object;
      renderer.domElement.style.cursor = 'pointer';
      cockpitTip.style.display = 'block';
      cockpitTip.style.left = `${e.clientX}px`;
      cockpitTip.style.top = `${e.clientY}px`;
      cockpitTip.textContent = hoveredSwitch.userData.label;
    } else {
      hoveredSwitch = null;
      renderer.domElement.style.cursor = 'default';
      cockpitTip.style.display = 'none';
    }
  } else {
    hoveredSwitch = null;
    cockpitTip.style.display = 'none';
    renderer.domElement.style.cursor = 'default';
  }

  if (isDragging && (camMode === 2 || camMode === 0)) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (camMode === 2) {
      orbitYaw -= dx * 0.006;
      orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.005, -1.1, 1.25);
    }
  } else if (mouseFlightEnabled && camMode !== 2) {
    if (e.target !== renderer.domElement) {
      mouseNormX = 0; mouseNormY = 0;
      return;
    }
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    mouseNormX = Math.abs(nx) < 0.06 ? 0 : (nx - Math.sign(nx) * 0.06) / 0.94;
    mouseNormY = Math.abs(ny) < 0.06 ? 0 : (ny - Math.sign(ny) * 0.06) / 0.94;
  }
});

renderer.domElement.addEventListener('wheel', (e) => {
  if (camMode === 2) {
    orbitDist = THREE.MathUtils.clamp(orbitDist + e.deltaY * 0.015, 9, 65);
  } else {
    flight.throttle = THREE.MathUtils.clamp(flight.throttle - e.deltaY * 0.0005, 0, 1);
  }
}, { passive: true });

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

function readInput() {
  let pitch = 0, roll = 0, yaw = 0;
  if (keys['ArrowDown'] || keys['KeyS']) pitch += 1;
  if (keys['ArrowUp'] || keys['KeyW']) pitch -= 1;
  if (keys['ArrowLeft'] || keys['KeyA']) roll += 1;
  if (keys['ArrowRight'] || keys['KeyD']) roll -= 1;
  if (keys['KeyQ']) yaw += 1;
  if (keys['KeyE']) yaw -= 1;

  if (mouseFlightEnabled && camMode !== 2) {
    if (pitch === 0) pitch = THREE.MathUtils.clamp(mouseNormY * 0.85, -1, 1);
    if (roll === 0) roll = THREE.MathUtils.clamp(-mouseNormX * 0.95, -1, 1);
  }

  return {
    pitch, roll, yaw,
    throttleUp: !!(keys['ShiftLeft'] || keys['ShiftRight'] || keys['Equal']),
    throttleDown: !!(keys['ControlLeft'] || keys['ControlRight'] || keys['Minus']),
    afterburnerBoost: !!keys['Space']
  };
}

// --- Ultra-minimal 2D Crosshair (ONLY in 3rd-person; zero clutter in Cockpit 3D!) ---
function drawHUD() {
  const w = hudCanvas.width;
  const h = hudCanvas.height;
  hudCtx.clearRect(0, 0, w, h);
  if (!hudVisible || camMode !== 0) return;

  const cx = w * 0.5;
  const cy = h * 0.5;

  hudCtx.save();
  hudCtx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  hudCtx.lineWidth = 1.2;

  // Tiny center boresight dot
  hudCtx.beginPath();
  hudCtx.arc(cx, cy, 3, 0, Math.PI * 2);
  hudCtx.stroke();

  // Subtle mouse-aim ring
  if (mouseFlightEnabled && !isDragging && (Math.abs(mouseNormX) > 0.01 || Math.abs(mouseNormY) > 0.01)) {
    const mx = cx + mouseNormX * (w * 0.22);
    const my = cy + mouseNormY * (h * 0.22);
    hudCtx.beginPath();
    hudCtx.arc(mx, my, 7, 0, Math.PI * 2);
    hudCtx.stroke();
  }
  hudCtx.restore();
}

// --- Camera Rig ---
function updateCamera(dt, elapsed) {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(flight.quaternion);

  const targetFov = camMode === 1
    ? 74 + flight.afterburner * 4
    : 62 + flight.afterburner * 12 + Math.min(8, flight.mach * 4);
  const desiredNear = camMode === 1 ? 0.015 : 0.4;
  if (camera.near !== desiredNear) camera.near = desiredNear;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  const shakeAmp = (flight.afterburner * 0.045 + (flight.isStalling ? 0.09 : 0) + Math.max(0, Math.abs(flight.gForce) - 4) * 0.015);
  const shake = new THREE.Vector3(Math.sin(elapsed * 53) * shakeAmp, Math.cos(elapsed * 61) * shakeAmp, 0);

  if (camMode === 0) {
    const desiredPos = flight.position.clone()
      .addScaledVector(fwd, -17.5 - flight.afterburner * 2.2)
      .addScaledVector(up, 4.2);
    const desiredTarget = flight.position.clone().addScaledVector(fwd, 28);

    if (!camInitialized) {
      smoothCamPos.copy(desiredPos);
      smoothCamTarget.copy(desiredTarget);
      camInitialized = true;
    } else {
      smoothCamPos.lerp(desiredPos, Math.min(1, dt * 7.5));
      smoothCamTarget.lerp(desiredTarget, Math.min(1, dt * 11));
    }

    camera.position.copy(smoothCamPos).add(shake);
    camera.up.lerp(up, Math.min(1, dt * 4.5)).normalize();
    camera.lookAt(smoothCamTarget);
  } else if (camMode === 1) {
    const gDrop = THREE.MathUtils.clamp((flight.gForce - 1.0) * -0.008, -0.035, 0.025);
    const localEye = mig.cockpitEyeLocal.clone();
    localEye.y += gDrop;
    localEye.applyQuaternion(flight.quaternion);

    camera.position.copy(flight.position).add(localEye).addScaledVector(shake, 0.04);
    const lookQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(headPitch, headYaw, 0, 'YXZ'));
    camera.quaternion.copy(flight.quaternion).multiply(lookQuat);
  } else {
    const offset = new THREE.Vector3(
      Math.cos(orbitPitch) * Math.sin(orbitYaw) * orbitDist,
      Math.sin(orbitPitch) * orbitDist,
      Math.cos(orbitPitch) * Math.cos(orbitYaw) * orbitDist
    );
    camera.position.copy(flight.position).add(offset);
    camera.up.set(0, 1, 0);
    camera.lookAt(flight.position);
  }
}

// --- Telemetry & Vignettes ---
let fpsFrames = 0;
let fpsAccum = 0;

function updateUI(dt) {
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    const fps = Math.round(fpsFrames / fpsAccum);
    elFps.textContent = `${fps}fps`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (camMode === 0 && hudVisible) {
    elSpd.textContent = Math.round(flight.speed * 3.6);
    elMach.textContent = `M${flight.mach.toFixed(2)}`;
    elAlt.textContent = Math.round(flight.altitude);
    elThr.textContent = `${Math.round(flight.rpm * 100)}%`;
    elThr.className = flight.afterburner > 0.08 ? 'ab-hot' : '';
    elG.textContent = flight.gForce.toFixed(1);
    elHdg.textContent = String(Math.round(flight.heading)).padStart(3, '0');
  }

  if (sky.autoCycle) {
    slTime.value = sky.timeOfDay;
    lblTime.textContent = formatTime(sky.timeOfDay);
  }

  if (flight.isStalling) {
    warningBanner.style.display = 'block';
    warningBanner.textContent = 'STALL';
  } else if (flight.gForce > 7.5) {
    warningBanner.style.display = 'block';
    warningBanner.textContent = 'OVER-G';
  } else {
    warningBanner.style.display = 'none';
  }

  if (flight.gForce > 5.8) {
    const t = THREE.MathUtils.clamp((flight.gForce - 5.8) / 3.5, 0, 0.85);
    gOverlay.style.background = 'radial-gradient(circle, transparent 20%, rgba(0,0,0,0.95) 95%)';
    gOverlay.style.opacity = t.toFixed(2);
  } else if (flight.gForce < -2.2) {
    const t = THREE.MathUtils.clamp((-flight.gForce - 2.2) / 2.2, 0, 0.75);
    gOverlay.style.background = 'radial-gradient(circle, rgba(180,10,10,0.25) 10%, rgba(160,0,0,0.85) 95%)';
    gOverlay.style.opacity = t.toFixed(2);
  } else {
    gOverlay.style.opacity = '0';
  }

  if (camMode === 1) {
    const altFrost = THREE.MathUtils.clamp((flight.altitude - 3200) / 5500, 0, 0.65);
    const gCondense = THREE.MathUtils.clamp((Math.abs(flight.gForce) - 3.2) / 4.0, 0, 0.45);
    frostOverlay.style.opacity = Math.min(0.85, altFrost + gCondense).toFixed(2);
  } else {
    frostOverlay.style.opacity = '0';
  }
}

// --- Boot & Main Loop ---
async function start() {
  try {
    await mig.load((pct) => {
      const p = Math.round(pct * 100);
      progressBar.style.width = `${Math.max(8, p)}%`;
      loadingStatus.textContent = `${p}%`;
    });

    progressBar.style.width = '100%';
    setTimeout(() => loadingScreen.classList.add('hidden'), 250);

    const clock = new THREE.Clock();
    function animate() {
      requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      const input = readInput();
      flight.update(dt, input);

      const isCockpit = camMode === 1;
      const nightFactor = sky.uniforms.uNightFactor.value;
      mig.update(dt, elapsed, flight, isCockpit, nightFactor, input);
      updateCamera(dt, elapsed);

      sky.update(dt, elapsed, camera.position, flight.position);
      terrain.update(dt, elapsed, camera.position);
      audio.update(flight, isCockpit, elapsed);

      if (useBloom) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
      drawHUD();
      updateUI(dt);
    }
    animate();
  } catch (err) {
    console.error(err);
    loadingStatus.textContent = `Erreur: ${err.message}`;
  }
}

start();
