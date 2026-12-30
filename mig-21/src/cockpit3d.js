import * as THREE from 'three';

/**
 * High-Poly Interactive, Clickable DCS-Style MiG-21bis 3D Cockpit
 *  - Clean, realistic satin Soviet turquoise-green steel enamel (NO polka-dot rivets!)
 *  - Subtle chipped metal wear, fine micro-grain & weathered canopy glass with subtle scratches
 *  - Hinged opening 3D canopy (click left red canopy latch to swing open sideways!)
 *  - Clickable 3D switches, levers & knobs (Landing Gear Lever, Flaps, Airbrake, ASP Sight,
 *    Cockpit Red Floodlights, Emergency Brake, Canopy Latch) via Three.js Raycaster!
 *  - 512px razor-sharp Soviet dial faces, 3D beveled bezels, 3D counterweighted needles,
 *    3D rotating KPP artificial horizon sphere, live RP-22 Sapfir-21 radar CRT,
 *    animated 3D flight stick & throttle quadrant, and laminated Caucasus airfield card.
 */
export class MiG21Cockpit3D {
  constructor() {
    this.root = new THREE.Group();
    this.root.visible = false;

    // Interactive clickable meshes registered for raycasting
    this.clickables = [];
    this.switches = {};
    this.canopyPivot = null;
    this.canopyOpen = false;
    this.canopyAngle = 0;
    this.aspEnabled = true;
    this.floodLevel = 1; // 0 = off, 1 = auto/low, 2 = bright red Soviet night lighting

    // Animated references
    this.needles = {};
    this.adiBall = null;
    this.compassRose = null;
    this.stickPivot = null;
    this.throttlePivot = null;
    this.lamps = {};
    this.radarCanvas = null;
    this.radarCtx = null;
    this.radarTex = null;
    this.radarTimer = 0;
    this.sightCombiner = null;
    this.cockpitFloodLeft = null;
    this.cockpitFloodRight = null;

    this._createMaterials();
    this._buildCanopyAndWindscreen();
    this._buildSculptedDashboard();
    this._buildASPGunsight();
    this._buildAllInstruments();
    this._buildRadarScope();
    this._buildClickableSwitchesAndLevers();
    this._buildControlStickAndThrottle();
    this._buildSideConsolesAndDetails();
    this._buildCockpitLights();
  }

  _createCleanSovietEnamelTextures() {
    // Clean, realistic satin-matte Soviet MiG-21bis emerald-turquoise steel paint (NO polka-dot grid!)
    const size = 1024;
    const colC = document.createElement('canvas');
    colC.width = size; colC.height = size;
    const ctx = colC.getContext('2d');

    // Authentic MiG-21bis turquoise-green enamel (#1c9398)
    ctx.fillStyle = '#1d9399';
    ctx.fillRect(0, 0, size, size);

    // Subtle organic brushed/painted enamel variation & tonal patina
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 12 + Math.random() * 48;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(10, 56, 62, 0.035)' : 'rgba(72, 185, 192, 0.03)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }

    // Fine painted steel orange-peel micro-texture (realistic metal paint grain)
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 9;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    // Fine hair-thin scratches & subtle bare-aluminum edge scuffs (restrained & realistic!)
    const roughC = document.createElement('canvas');
    roughC.width = size; roughC.height = size;
    const rCtx = roughC.getContext('2d');
    rCtx.fillStyle = '#888888'; // Satin enamel roughness ~0.53
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 180; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const len = 4 + Math.random() * 16;
      const a = Math.random() * Math.PI * 2;
      ctx.strokeStyle = 'rgba(182, 196, 202, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      rCtx.strokeStyle = '#3c3c3c';
      rCtx.lineWidth = 1.5;
      rCtx.beginPath(); rCtx.moveTo(x, y); rCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); rCtx.stroke();
    }

    // Subtle hand-wear satin polish zones in roughness map
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 30 + Math.random() * 80;
      rCtx.fillStyle = Math.random() > 0.5 ? 'rgba(65,65,65,0.12)' : 'rgba(165,165,165,0.12)';
      rCtx.beginPath(); rCtx.arc(x, y, r, 0, Math.PI * 2); rCtx.fill();
    }

    const map = new THREE.CanvasTexture(colC);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;

    const rough = new THREE.CanvasTexture(roughC);
    rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
    return { map, rough };
  }

  _createWornGlassTexture() {
    // Subtle authentic aircraft canopy plexiglass micro-scratches & faint edge haze
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const len = 10 + Math.random() * 55;
      const a = Math.random() * Math.PI;
      ctx.strokeStyle = `rgba(110, 120, 130, ${0.06 + Math.random() * 0.14})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  _createLeatherTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181716';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4000; i++) {
      const v = 14 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 2})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  _createMaterials() {
    const { map, rough } = this._createCleanSovietEnamelTextures();
    const leatherTex = this._createLeatherTexture();
    const glassWear = this._createWornGlassTexture();

    this.matTurquoise = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      roughnessMap: rough,
      roughness: 0.72,
      metalness: 0.28,
      envMapIntensity: 1.35
    });

    this.matTurquoiseDark = new THREE.MeshStandardMaterial({
      color: 0x6ca2a6,
      map,
      roughnessMap: rough,
      roughness: 0.82,
      metalness: 0.22
    });

    this.matDarkMetal = new THREE.MeshStandardMaterial({
      color: 0x16191e,
      roughness: 0.42,
      metalness: 0.76,
      envMapIntensity: 1.4
    });

    this.matBezel = new THREE.MeshStandardMaterial({
      color: 0x101318,
      roughness: 0.30,
      metalness: 0.84,
      envMapIntensity: 1.6
    });

    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0xa6b2be,
      roughness: 0.24,
      metalness: 0.92
    });

    this.matRubberSeal = new THREE.MeshStandardMaterial({
      color: 0x4c1d1b,
      roughness: 0.78,
      metalness: 0.06
    });

    this.matLeather = new THREE.MeshStandardMaterial({
      map: leatherTex,
      bumpMap: leatherTex,
      bumpScale: 0.008,
      roughness: 0.85,
      metalness: 0.04
    });

    this.matRedPaint = new THREE.MeshStandardMaterial({ color: 0xc92222, roughness: 0.35, metalness: 0.22 });
    this.matGreenPaint = new THREE.MeshStandardMaterial({ color: 0x2c8a48, roughness: 0.38, metalness: 0.2 });
    this.matYellowPaint = new THREE.MeshStandardMaterial({ color: 0xdfa620, roughness: 0.4, metalness: 0.2 });

    this.matGlassLens = new THREE.MeshPhysicalMaterial({
      color: 0xe8f6ff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.04,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.5,
      depthWrite: false
    });

    this.matCanopyGlass = new THREE.MeshPhysicalMaterial({
      color: 0xd8f0ff,
      roughnessMap: glassWear,
      transparent: true,
      opacity: 0.11,
      roughness: 0.14,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 1.0,
      envMapIntensity: 2.1,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.matNeedleWhite = new THREE.MeshBasicMaterial({ color: 0xf4f8fa });
    this.matNeedleOrange = new THREE.MeshBasicMaterial({ color: 0xff6229 });
  }

  _registerClickable(mesh, action, label) {
    mesh.userData.clickable = true;
    mesh.userData.action = action;
    mesh.userData.label = label;
    this.clickables.push(mesh);
    return mesh;
  }

  _buildCanopyAndWindscreen() {
    // 1. Hinged Side-Opening MiG-21bis Canopy (pivots on right rail like the real MiG-21bis!)
    this.canopyPivot = new THREE.Group();
    this.canopyPivot.position.set(0.50, -0.10, -0.52);

    const canopyFrame = new THREE.Group();
    canopyFrame.position.set(-0.50, 0.08, 0);

    // Outer dark burgundy-brown rubber pressure seal
    const outerSeal = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.036, 18, 64, Math.PI * 1.18),
      this.matRubberSeal
    );
    outerSeal.rotation.z = -Math.PI * 0.09;
    outerSeal.position.z = -0.015;
    outerSeal.castShadow = true;
    canopyFrame.add(outerSeal);

    // Smooth curved turquoise-green canopy arch
    const innerArch = new THREE.Mesh(
      new THREE.TorusGeometry(0.525, 0.034, 20, 64, Math.PI * 1.18),
      this.matTurquoise
    );
    innerArch.rotation.z = -Math.PI * 0.09;
    innerArch.castShadow = true;
    innerArch.receiveShadow = true;
    canopyFrame.add(innerArch);

    // Subtle countersunk fasteners along arch ONLY (clean, realistic, NOT noisy!)
    const boltGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 8);
    boltGeo.rotateX(Math.PI / 2);
    for (let i = 0; i <= 18; i++) {
      const a = -0.05 + (i / 18) * (Math.PI + 0.1);
      const b = new THREE.Mesh(boltGeo, this.matDarkMetal);
      b.position.set(Math.cos(a) * 0.525, Math.sin(a) * 0.525, 0.033);
      canopyFrame.add(b);
    }

    // Overhead center rear-view mirror & periscope housing
    const mirrorMount = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.055, 0.035), this.matDarkMetal);
    mirrorMount.position.set(0, 0.49, 0.018);
    canopyFrame.add(mirrorMount);

    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.036, 0.022), this.matDarkMetal);
    mirrorHousing.position.set(0, 0.455, 0.024);
    mirrorHousing.rotation.x = 0.25;
    canopyFrame.add(mirrorHousing);

    const mirrorGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.074, 0.028),
      new THREE.MeshStandardMaterial({ color: 0xaaccdd, metalness: 0.98, roughness: 0.04, envMapIntensity: 2.2 })
    );
    mirrorGlass.position.set(0, 0.455, 0.036);
    mirrorGlass.rotation.x = 0.25;
    canopyFrame.add(mirrorGlass);

    // Side canopy rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.042, 0.82), this.matTurquoise);
      rail.position.set(side * 0.50, -0.11, 0.24);
      rail.rotation.y = side * 0.06;
      rail.receiveShadow = true;
      canopyFrame.add(rail);
    }

    // Real curved plexiglass canopy bubble dome (slightly weathered!)
    const bubbleGeo = new THREE.CylinderGeometry(0.515, 0.515, 0.78, 36, 1, true, -Math.PI * 0.52, Math.PI * 1.04);
    bubbleGeo.rotateZ(Math.PI / 2);
    bubbleGeo.rotateY(Math.PI / 2);
    const bubble = new THREE.Mesh(bubbleGeo, this.matCanopyGlass);
    bubble.position.set(0, 0.0, 0.36);
    canopyFrame.add(bubble);

    // CLICKABLE Red Canopy Open/Close Latch on Left Rail!
    const canopyLatch = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.028, 0.095), this.matRedPaint);
    canopyLatch.position.set(-0.46, -0.07, 0.04);
    this._registerClickable(canopyLatch, 'canopy', 'VERRIÈRE (Ouvrir / Fermer)');
    canopyFrame.add(canopyLatch);

    this.canopyPivot.add(canopyFrame);
    this.root.add(this.canopyPivot);

    // 2. Fixed Oval Front Armoured Windscreen Frame (flush with glare shield)
    const windGroup = new THREE.Group();
    windGroup.position.set(0, 0.04, -0.82);

    const windOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.265, 0.028, 16, 48, Math.PI * 1.32),
      this.matRubberSeal
    );
    windOuter.rotation.z = -Math.PI * 0.16;
    windOuter.position.z = -0.01;
    windGroup.add(windOuter);

    const windInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.025, 18, 48, Math.PI * 1.32),
      this.matTurquoise
    );
    windInner.rotation.z = -Math.PI * 0.16;
    windInner.castShadow = true;
    windInner.receiveShadow = true;
    windGroup.add(windInner);

    // Armoured front quartz windscreen glass
    const windGlass = new THREE.Mesh(new THREE.CircleGeometry(0.23, 36), this.matCanopyGlass);
    windGlass.position.z = -0.02;
    windGroup.add(windGlass);

    // Sleek metallic MiG-21bis nose cone & pitot boom visible straight ahead!
    const noseCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.37, 2.3, 28),
      new THREE.MeshStandardMaterial({ color: 0x909ca8, metalness: 0.68, roughness: 0.36, envMapIntensity: 1.5 })
    );
    noseCone.rotation.x = Math.PI / 2;
    noseCone.position.set(0, -0.26, -1.98);
    windGroup.add(noseCone);

    const pitotBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 1.45, 10), this.matSteel);
    pitotBoom.rotation.x = Math.PI / 2;
    pitotBoom.position.set(0.06, -0.06, -2.60);
    windGroup.add(pitotBoom);

    this.root.add(windGroup);
  }

  _buildSculptedDashboard() {
    const dashGroup = new THREE.Group();
    dashGroup.position.set(0, -0.23, -0.68);
    dashGroup.rotation.x = -0.09;

    // Sculpted beveled MiG-21bis main instrument plate
    const shape = new THREE.Shape();
    shape.moveTo(-0.47, -0.23);
    shape.lineTo(0.47, -0.23);
    shape.lineTo(0.45, 0.08);
    shape.lineTo(0.25, 0.24);
    shape.lineTo(-0.25, 0.24);
    shape.lineTo(-0.45, 0.08);
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 4
    });
    extrudeGeo.translate(0, 0, -0.045);

    const dashMesh = new THREE.Mesh(extrudeGeo, this.matTurquoise);
    dashMesh.castShadow = true;
    dashMesh.receiveShadow = true;
    dashGroup.add(dashMesh);

    // Sculpted dark glare-shield coaming over upper panel
    const glareLeft = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.018, 0.16), this.matDarkMetal);
    glareLeft.position.set(-0.31, 0.175, 0.03);
    glareLeft.rotation.z = 0.62;
    glareLeft.castShadow = true;
    dashGroup.add(glareLeft);

    const glareRight = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.018, 0.16), this.matDarkMetal);
    glareRight.position.set(0.31, 0.175, 0.03);
    glareRight.rotation.z = -0.62;
    glareRight.castShadow = true;
    dashGroup.add(glareRight);

    // Lower knee sub-panel
    const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.22, 0.06), this.matTurquoiseDark);
    lowerPanel.position.set(0, -0.28, -0.01);
    lowerPanel.receiveShadow = true;
    dashGroup.add(lowerPanel);

    // Authentic dark metal radar/switch sub-bezel box above radar scope (like DCS screenshot!)
    const midBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.03), this.matDarkMetal);
    midBox.position.set(0.115, 0.035, 0.01);
    midBox.castShadow = true;
    dashGroup.add(midBox);

    this.dashGroup = dashGroup;
    this.root.add(dashGroup);
  }

  _buildASPGunsight() {
    const asp = new THREE.Group();
    asp.position.set(0, 0.18, 0.05);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.135, 0.145), this.matDarkMetal);
    body.castShadow = true;
    body.receiveShadow = true;
    asp.add(body);

    // Textured matte black leather crash pad with stitching bevel
    const crashPad = new THREE.Mesh(new THREE.BoxGeometry(0.128, 0.106, 0.028), this.matLeather);
    crashPad.position.set(0, -0.004, 0.074);
    crashPad.castShadow = true;
    asp.add(crashPad);

    for (const side of [-1, 1]) {
      const sideMount = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.095, 0.085), this.matDarkMetal);
      sideMount.position.set(side * 0.098, 0.01, 0.01);
      asp.add(sideMount);

      const redHood = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.024, 16), this.matDarkMetal);
      redHood.rotation.x = Math.PI / 2;
      redHood.position.set(side * 0.086, 0.072, 0.044);
      asp.add(redHood);

      const redLamp = new THREE.Mesh(new THREE.SphereGeometry(0.010, 12, 12), this.matRedPaint);
      redLamp.position.set(side * 0.086, 0.072, 0.055);
      asp.add(redLamp);

      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.145, 0.018), this.matDarkMetal);
      strut.position.set(side * 0.080, 0.135, -0.02);
      strut.rotation.z = side * -0.14;
      asp.add(strut);
    }

    // Upper curved metallic range scale arc
    const arcScale = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.007, 10, 32, Math.PI * 0.72), this.matSteel);
    arcScale.rotation.z = Math.PI * 0.14;
    arcScale.position.set(0, 0.045, 0.070);
    asp.add(arcScale);

    // High-res glowing ASP-PFD optical combiner glass
    const retC = document.createElement('canvas');
    retC.width = 512; retC.height = 512;
    const ctx = retC.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255, 228, 160, 0.92)';
    ctx.fillStyle = 'rgba(255, 228, 160, 0.96)';
    ctx.lineWidth = 2.6;

    ctx.beginPath(); ctx.arc(256, 256, 175, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 256, 42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 256, 4.5, 0, Math.PI * 2); ctx.fill();

    ctx.beginPath();
    ctx.moveTo(256, 60); ctx.lineTo(256, 214);
    ctx.moveTo(256, 298); ctx.lineTo(256, 452);
    ctx.moveTo(90, 256); ctx.lineTo(214, 256);
    ctx.moveTo(298, 256); ctx.lineTo(422, 256);
    ctx.stroke();

    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      ctx.beginPath();
      ctx.moveTo(245, 256 + i * 32); ctx.lineTo(267, 256 + i * 32);
      ctx.moveTo(256 + i * 32, 245); ctx.lineTo(256 + i * 32, 267);
      ctx.stroke();
    }

    const retTex = new THREE.CanvasTexture(retC);
    const mat = new THREE.MeshBasicMaterial({
      map: retTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.sightCombiner = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.165), mat);
    this.sightCombiner.position.set(0, 0.155, -0.02);
    this.sightCombiner.rotation.x = -0.35;
    asp.add(this.sightCombiner);

    this.dashGroup.add(asp);
  }

  _create3DGauge({ x, y, r, title, labels, startDeg = -135, endDeg = 135, dualNeedle = false, needleColor = 'white', key }) {
    const g = new THREE.Group();
    g.position.set(x, y, 0.006);

    // Sculpted recessed 3D metallic instrument casing + outer beveled ring
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.07, r * 1.09, 0.016, 32), this.matBezel);
    housing.rotation.x = Math.PI / 2;
    housing.position.z = 0.004;
    housing.castShadow = true;
    g.add(housing);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, r * 0.095, 12, 36), this.matBezel);
    bezel.position.z = 0.012;
    bezel.castShadow = true;
    g.add(bezel);

    // 4 machined mounting screws
    const screwGeo = new THREE.CylinderGeometry(r * 0.068, r * 0.068, 0.008, 8);
    screwGeo.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const sc = new THREE.Mesh(screwGeo, this.matSteel);
        sc.position.set(sx * r * 0.90, sy * r * 0.90, 0.004);
        g.add(sc);
      }
    }

    // Razor-sharp 512px dial face texture!
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0a0d10';
    ctx.beginPath(); ctx.arc(256, 256, 250, 0, Math.PI * 2); ctx.fill();

    const grad = ctx.createRadialGradient(256, 256, 175, 256, 256, 250);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(256, 256, 250, 0, Math.PI * 2); ctx.fill();

    const nTicks = labels.length;
    const sRad = THREE.MathUtils.degToRad(startDeg - 90);
    const eRad = THREE.MathUtils.degToRad(endDeg - 90);

    ctx.strokeStyle = 'rgba(235, 244, 240, 0.58)';
    ctx.lineWidth = 3.5;
    const minorCount = (nTicks - 1) * 4;
    for (let i = 0; i <= minorCount; i++) {
      const a = sRad + (i / minorCount) * (eRad - sRad);
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 212, 256 + Math.sin(a) * 212);
      ctx.lineTo(256 + Math.cos(a) * 236, 256 + Math.sin(a) * 236);
      ctx.stroke();
    }

    ctx.strokeStyle = '#f2f7f4';
    ctx.fillStyle = '#f2f7f4';
    ctx.font = 'bold 40px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < nTicks; i++) {
      const a = sRad + (i / Math.max(1, nTicks - 1)) * (eRad - sRad);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 192, 256 + Math.sin(a) * 192);
      ctx.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240);
      ctx.stroke();
      ctx.fillText(labels[i], 256 + Math.cos(a) * 150, 256 + Math.sin(a) * 150);
    }

    ctx.fillStyle = '#8ecad8';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(title, 256, 344);

    const faceTex = new THREE.CanvasTexture(c);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(r * 0.96, 36),
      new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.72, metalness: 0.05 })
    );
    face.position.z = 0.0125;
    g.add(face);

    // Real 3D tapered aviation needle with counterweight tail!
    const needlePivot = new THREE.Group();
    needlePivot.position.z = 0.0155;
    const nMat = needleColor === 'orange' ? this.matNeedleOrange : this.matNeedleWhite;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(r * 0.065, r * 0.86, 0.0022), nMat);
    blade.position.y = r * 0.28;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(r * 0.11, r * 0.22, 0.0022), this.matBezel);
    tail.position.y = -r * 0.18;
    needlePivot.add(blade, tail);
    g.add(needlePivot);

    let needle2Pivot = null;
    if (dualNeedle) {
      needle2Pivot = new THREE.Group();
      needle2Pivot.position.z = 0.0175;
      const n2 = new THREE.Mesh(new THREE.BoxGeometry(r * 0.08, r * 0.54, 0.0022), this.matNeedleOrange);
      n2.position.y = r * 0.20;
      needle2Pivot.add(n2);
      g.add(needle2Pivot);
    }

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.13, 0.006, 16), this.matBezel);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.0185;
    g.add(cap);

    const glass = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 32), this.matGlassLens);
    glass.position.z = 0.0205;
    g.add(glass);

    this.dashGroup.add(g);
    if (key) {
      this.needles[key] = {
        pivot: needlePivot,
        pivot2: needle2Pivot,
        startRad: THREE.MathUtils.degToRad(-startDeg),
        endRad: THREE.MathUtils.degToRad(-endDeg)
      };
    }
  }

  _buildAllInstruments() {
    // 1. KPP 3D Spherical Artificial Horizon
    {
      const x = -0.155, y = -0.025, r = 0.068;
      const adiGroup = new THREE.Group();
      adiGroup.position.set(x, y, 0.008);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0085, 14, 36), this.matBezel);
      bezel.position.z = 0.014;
      bezel.castShadow = true;
      adiGroup.add(bezel);

      const ballC = document.createElement('canvas');
      ballC.width = 512; ballC.height = 256;
      const ctx = ballC.getContext('2d');
      ctx.fillStyle = '#ddd0bc';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#4e2b1a';
      ctx.fillRect(0, 128, 512, 128);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(512, 128); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
      for (const deg of [-30, -20, -10, 10, 20, 30]) {
        const py = 128 - (deg / 90) * 128;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(220, py); ctx.lineTo(292, py); ctx.stroke();
        ctx.fillText(`${Math.abs(deg)}`, 256, py - 4);
      }
      const ballTex = new THREE.CanvasTexture(ballC);
      ballTex.colorSpace = THREE.SRGBColorSpace;
      this.adiBall = new THREE.Mesh(
        new THREE.SphereGeometry(r * 0.88, 28, 24),
        new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.52, metalness: 0.05 })
      );
      this.adiBall.position.z = -r * 0.40;
      this.adiBall.rotation.y = -Math.PI / 2;
      adiGroup.add(this.adiBall);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(r * 0.55, 0.005, 0.003), this.matYellowPaint);
      wingL.position.set(-r * 0.42, 0, 0.014);
      const wingR = wingL.clone(); wingR.position.x = r * 0.42;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 10, 10), this.matYellowPaint);
      dot.position.set(0, 0, 0.014);
      adiGroup.add(wingL, wingR, dot);

      const glass = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 32), this.matGlassLens);
      glass.position.z = 0.019;
      adiGroup.add(glass);

      this.dashGroup.add(adiGroup);
    }

    this._create3DGauge({ x: -0.295, y: -0.02, r: 0.052, title: 'KM/H • M', labels: ['0','3','6','9','12','15','18','22'], dualNeedle: true, key: 'airspeed' });
    this._create3DGauge({ x: -0.032, y: -0.025, r: 0.044, title: 'VARIO', labels: ['-60','-30','0','+30','+60'], startDeg: -150, endDeg: 150, key: 'vsi' });
    this._create3DGauge({ x: -0.285, y: -0.14, r: 0.046, title: 'ALT M', labels: ['0','1','2','3','4','5','6','7','8','9'], startDeg: 0, endDeg: 324, dualNeedle: true, key: 'altitude' });

    // NPP Rotating Compass Rose
    {
      const x = -0.155, y = -0.165, r = 0.058;
      const hsiGroup = new THREE.Group();
      hsiGroup.position.set(x, y, 0.008);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0075, 12, 32), this.matBezel);
      bezel.position.z = 0.012;
      hsiGroup.add(bezel);

      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0c1015';
      ctx.beginPath(); ctx.arc(256, 256, 248, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#edf5f0'; ctx.fillStyle = '#edf5f0';
      ctx.font = 'bold 38px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let d = 0; d < 360; d += 15) {
        const a = THREE.MathUtils.degToRad(d - 90);
        const major = d % 30 === 0;
        ctx.lineWidth = major ? 6 : 3;
        ctx.beginPath();
        ctx.moveTo(256 + Math.cos(a) * (major ? 186 : 210), 256 + Math.sin(a) * (major ? 186 : 210));
        ctx.lineTo(256 + Math.cos(a) * 238, 256 + Math.sin(a) * 238);
        ctx.stroke();
        if (d % 90 === 0) {
          ctx.fillStyle = d === 0 ? '#ff6229' : '#edf5f0';
          ctx.fillText(d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : 'W', 256 + Math.cos(a) * 144, 256 + Math.sin(a) * 144);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.compassRose = new THREE.Mesh(
        new THREE.CircleGeometry(r * 0.94, 32),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })
      );
      this.compassRose.position.z = 0.008;
      hsiGroup.add(this.compassRose);

      const tri = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.012, 3), this.matNeedleOrange);
      tri.rotation.z = Math.PI;
      tri.position.set(0, r * 0.88, 0.014);
      hsiGroup.add(tri);

      const glass = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 32), this.matGlassLens);
      glass.position.z = 0.017;
      hsiGroup.add(glass);

      this.dashGroup.add(hsiGroup);
    }

    this._create3DGauge({ x: 0.215, y: 0.125, r: 0.044, title: 'Ny (G)', labels: ['-2','0','2','4','6','8','10'], needleColor: 'orange', key: 'gforce' });
    this._create3DGauge({ x: 0.315, y: 0.125, r: 0.038, title: 'AoA°', labels: ['-5','0','10','20','30'], key: 'aoa' });
    this._create3DGauge({ x: 0.295, y: -0.025, r: 0.048, title: 'RPM %', labels: ['0','20','40','60','80','100'], dualNeedle: true, key: 'rpm' });
    this._create3DGauge({ x: 0.295, y: -0.14, r: 0.042, title: 'EGT °C', labels: ['3','5','7','9','11'], needleColor: 'orange', key: 'egt' });
    this._create3DGauge({ x: -0.225, y: 0.155, r: 0.036, title: 'MACH', labels: ['0.4','0.8','1.2','1.6','2.0'], key: 'mach' });
    this._create3DGauge({ x: -0.042, y: -0.15, r: 0.038, title: 'AChS-1', labels: ['12','3','6','9'], startDeg: 0, endDeg: 270, key: 'clock' });

    // Glowing Soviet Annunciator Lamps
    const lampDefs = [
      { key: 'ab', x: 0.14, y: 0.13, col: 0xff6b1a },
      { key: 'gear', x: -0.36, y: 0.08, col: 0x22ee55 },
      { key: 'flaps', x: -0.36, y: 0.052, col: 0x38bdf8 },
      { key: 'brake', x: -0.36, y: 0.024, col: 0xfacc15 },
      { key: 'stall', x: 0.14, y: 0.10, col: 0xff2222 }
    ];
    for (const ld of lampDefs) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x22262c, emissive: new THREE.Color(ld.col), emissiveIntensity: 0.0, roughness: 0.28
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), mat);
      bulb.position.set(ld.x, ld.y, 0.014);
      this.dashGroup.add(bulb);
      this.lamps[ld.key] = mat;
    }
  }

  _buildRadarScope() {
    const radGroup = new THREE.Group();
    radGroup.position.set(0.115, -0.085, 0.01);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.088, 0.072, 36, 1, true),
      this.matDarkMetal
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.z = 0.034;
    hood.castShadow = true;
    radGroup.add(hood);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.008, 12, 36), this.matBezel);
    rim.position.z = 0.070;
    radGroup.add(rim);

    this.radarCanvas = document.createElement('canvas');
    this.radarCanvas.width = 256; this.radarCanvas.height = 256;
    this.radarCtx = this.radarCanvas.getContext('2d');
    this.radarTex = new THREE.CanvasTexture(this.radarCanvas);

    const crt = new THREE.Mesh(new THREE.CircleGeometry(0.079, 32), new THREE.MeshBasicMaterial({ map: this.radarTex }));
    crt.position.z = 0.006;
    radGroup.add(crt);

    const crtGlass = new THREE.Mesh(new THREE.CircleGeometry(0.080, 32), this.matGlassLens);
    crtGlass.position.z = 0.013;
    radGroup.add(crtGlass);

    this.dashGroup.add(radGroup);
  }

  _buildClickableSwitchesAndLevers() {
    // 1. CLICKABLE 3D Landing Gear Lever (left panel — green ball knob, physically flips UP/DOWN!)
    const gearPivot = new THREE.Group();
    gearPivot.position.set(-0.37, -0.08, 0.015);
    const gShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.055, 10), this.matSteel);
    gShaft.rotation.x = Math.PI / 2;
    gShaft.position.z = 0.028;
    const gBall = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 16), this.matGreenPaint);
    gBall.position.z = 0.058;
    this._registerClickable(gBall, 'gear', 'TRAIN D\'ATTERRISSAGE [G]');
    this._registerClickable(gShaft, 'gear', 'TRAIN D\'ATTERRISSAGE [G]');
    gearPivot.add(gShaft, gBall);
    this.dashGroup.add(gearPivot);
    this.switches.gear = gearPivot;

    // 2. CLICKABLE Red EMER BRAKE / Wheel Brake Button
    const emerBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 0.020, 18), this.matRedPaint);
    emerBtn.rotation.x = Math.PI / 2;
    emerBtn.position.set(-0.29, 0.060, 0.016);
    this._registerClickable(emerBtn, 'airbrake', 'AÉROFREIN / FREINS [B]');
    this.dashGroup.add(emerBtn);
    this.switches.brake = emerBtn;

    // 3. CLICKABLE Yellow Flaps Button (next to ADI!)
    const flapBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.018, 0.020, 18), this.matYellowPaint);
    flapBtn.rotation.x = Math.PI / 2;
    flapBtn.position.set(-0.105, 0.065, 0.016);
    this._registerClickable(flapBtn, 'flaps', 'VOLETS [F]');
    this.dashGroup.add(flapBtn);
    this.switches.flaps = flapBtn;

    // 4. CLICKABLE ASP-PFD Gunsight Toggle Switch (center-right below ASP!)
    const aspPivot = new THREE.Group();
    aspPivot.position.set(0.055, 0.036, 0.026);
    const aspBat = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.0035, 0.034, 10), this.matSteel);
    aspBat.rotation.x = Math.PI / 2;
    aspBat.position.z = 0.016;
    this._registerClickable(aspBat, 'asp', 'COLLIMATEUR ASP-PFD (ON/OFF)');
    aspPivot.add(aspBat);
    this.dashGroup.add(aspPivot);
    this.switches.asp = aspPivot;

    // 5. CLICKABLE Soviet Red Floodlight Rotary Knob (above radar!)
    const lightKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.022, 16), this.matDarkMetal);
    lightKnob.rotation.x = Math.PI / 2;
    lightKnob.position.set(0.165, 0.036, 0.026);
    const knobTick = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.024), this.matNeedleWhite);
    knobTick.position.y = 0.004;
    lightKnob.add(knobTick);
    this._registerClickable(lightKnob, 'lights', 'ÉCLAIRAGE ROUGE COCKPIT');
    this.dashGroup.add(lightKnob);
    this.switches.lights = lightKnob;

    // 6. CLICKABLE Afterburner / Emergency Boost Red Guarded Switch
    const abBtn = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.024), this.matRedPaint);
    abBtn.position.set(-0.165, 0.068, 0.016);
    this._registerClickable(abBtn, 'afterburner', 'FORSAZH / POSTCOMBUSTION');
    this.dashGroup.add(abBtn);
  }

  _drawRadarCRT(flight, elapsed) {
    const ctx = this.radarCtx;
    ctx.fillStyle = '#060a05';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(130, 210, 75, 0.25)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(256, i * 64); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 256); ctx.stroke();
    }

    const sweepX = 48 + (0.5 + 0.5 * Math.sin(elapsed * 2.8)) * 160;
    const grad = ctx.createRadialGradient(sweepX, 134, 4, sweepX, 134, 68);
    grad.addColorStop(0, 'rgba(225, 255, 80, 0.72)');
    grad.addColorStop(0.5, 'rgba(160, 215, 45, 0.24)');
    grad.addColorStop(1, 'rgba(40, 80, 15, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(28, 92, 200, 84);

    ctx.strokeStyle = 'rgba(215, 245, 90, 0.8)';
    ctx.lineWidth = 2;
    for (let x = 68; x <= 188; x += 6) {
      const h = 14 + Math.sin(x * 0.7 + elapsed * 14) * 10 + Math.random() * 12;
      ctx.beginPath(); ctx.moveTo(x, 134 - h); ctx.lineTo(x, 134 + h * 0.75); ctx.stroke();
    }

    ctx.save();
    ctx.translate(128, 134);
    ctx.rotate(-flight.roll);
    ctx.strokeStyle = 'rgba(255, 220, 85, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-70, 0); ctx.lineTo(70, 0); ctx.stroke();
    ctx.restore();

    this.radarTex.needsUpdate = true;
  }

  _buildControlStickAndThrottle() {
    this.stickPivot = new THREE.Group();
    this.stickPivot.position.set(0, -0.62, -0.46);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 16), this.matDarkMetal);
    shaft.position.y = 0.13;
    shaft.castShadow = true;
    this.stickPivot.add(shaft);

    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.022, 0.145, 18),
      new THREE.MeshStandardMaterial({ color: 0x5c3a24, roughness: 0.76, metalness: 0.08 })
    );
    grip.position.set(0, 0.26, 0.01);
    grip.rotation.x = 0.16;
    grip.castShadow = true;
    this.stickPivot.add(grip);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.055, 0.062), this.matDarkMetal);
    head.position.set(0, 0.34, 0.025);
    head.castShadow = true;
    this.stickPivot.add(head);

    const redCap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 14), this.matRedPaint);
    redCap.rotation.x = Math.PI / 2;
    redCap.position.set(-0.024, 0.345, 0.058);
    this.stickPivot.add(redCap);

    const trimHat = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.02, 12), this.matSteel);
    trimHat.rotation.x = Math.PI / 2;
    trimHat.position.set(0.022, 0.345, 0.058);
    this.stickPivot.add(trimHat);

    this.root.add(this.stickPivot);

    // Animated Left Throttle Lever
    this.throttlePivot = new THREE.Group();
    this.throttlePivot.position.set(-0.44, -0.44, -0.34);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.15, 0.025), this.matDarkMetal);
    arm.position.y = 0.075;
    this.throttlePivot.add(arm);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.095, 20), this.matSteel);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.04, 0.145, 0);
    handle.castShadow = true;
    this.throttlePivot.add(handle);

    this.root.add(this.throttlePivot);
  }

  _buildSideConsolesAndDetails() {
    for (const side of [-1, 1]) {
      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.74), this.matTurquoise);
      consoleBox.position.set(side * 0.48, -0.42, -0.30);
      consoleBox.rotation.z = side * -0.18;
      consoleBox.receiveShadow = true;
      this.root.add(consoleBox);

      const swGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.024, 8);
      for (let i = 0; i < 8; i++) {
        const sw = new THREE.Mesh(swGeo, this.matSteel);
        sw.position.set(side * (0.43 + (i % 2) * 0.045), -0.32, -0.52 + Math.floor(i / 2) * 0.08);
        sw.rotation.x = (i % 3 - 1) * 0.35;
        this.root.add(sw);
      }
    }

    // Laminated Soviet Airfield Frequency Card mounted on right arch
    const cardC = document.createElement('canvas');
    cardC.width = 256; cardC.height = 160;
    const ctx = cardC.getContext('2d');
    ctx.fillStyle = '#dde6ea';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#1d3540'; ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 152);
    ctx.fillStyle = '#0f222a'; ctx.font = 'bold 13px monospace';
    ctx.fillText('CH  MHz    AIRFIELD', 14, 24);
    ctx.font = '11px monospace';
    ['01  124.0  KRASNODAR','04  127.5  NOVOROSSIYSK','08  131.0  GELENDZHIK','12  135.0  MINERALNYE VODY','16  128.0  SOCHI-ADLER','19  133.0  SUKHUMI','20  138.0  TBILISI'].forEach((r, idx) => {
      ctx.fillStyle = idx === 4 ? '#b91c1c' : '#1e293b';
      ctx.fillText(r, 14, 44 + idx * 16);
    });
    const cardTex = new THREE.CanvasTexture(cardC);
    cardTex.colorSpace = THREE.SRGBColorSpace;
    const cardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.115),
      new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.45, metalness: 0.05 })
    );
    cardMesh.position.set(0.45, -0.18, -0.45);
    cardMesh.rotation.y = -0.68;
    cardMesh.rotation.z = -0.22;
    this.root.add(cardMesh);

    const jettison = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.12), this.matRedPaint);
    jettison.position.set(0.46, -0.34, -0.32);
    this._registerClickable(jettison, 'canopy', 'VERRIÈRE (Ouvrir / Fermer)');
    this.root.add(jettison);

    // Solid cockpit tub floor, sidewalls & rear bulkhead so you NEVER see through gaps when looking around!
    const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 1.35), this.matDarkMetal);
    tubFloor.position.set(0, -0.54, -0.18);
    this.root.add(tubFloor);
    const rearBulk = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.95, 0.08), this.matTurquoiseDark);
    rearBulk.position.set(0, -0.08, 0.48);
    this.root.add(rearBulk);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 1.32), this.matTurquoiseDark);
      wall.position.set(side * 0.54, -0.28, -0.16);
      this.root.add(wall);
    }

    const leftPlacard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.008), this.matRedPaint);
    leftPlacard.position.set(-0.42, -0.18, -0.52);
    leftPlacard.rotation.y = 0.58;
    this.root.add(leftPlacard);
  }

  _buildCockpitLights() {
    this.cockpitFloodLeft = new THREE.PointLight(0xff5528, 0.35, 1.9);
    this.cockpitFloodLeft.position.set(-0.32, 0.18, -0.28);
    this.root.add(this.cockpitFloodLeft);

    this.cockpitFloodRight = new THREE.PointLight(0xff5528, 0.35, 1.9);
    this.cockpitFloodRight.position.set(0.32, 0.18, -0.28);
    this.root.add(this.cockpitFloodRight);
  }

  triggerAction(action, flight) {
    if (action === 'gear') flight.gearTarget = flight.gearTarget > 0.5 ? 0 : 1;
    else if (action === 'flaps') flight.flaps = !flight.flaps;
    else if (action === 'airbrake') flight.airbrake = !flight.airbrake;
    else if (action === 'asp') {
      this.aspEnabled = !this.aspEnabled;
      if (this.sightCombiner) this.sightCombiner.visible = this.aspEnabled;
    } else if (action === 'lights') {
      this.floodLevel = (this.floodLevel + 1) % 3;
    } else if (action === 'canopy') {
      this.canopyOpen = !this.canopyOpen;
    } else if (action === 'afterburner') {
      flight.throttle = flight.throttle > 0.9 ? 0.72 : 1.0;
    }
  }

  _setNeedle(key, t01, t2 = null) {
    const n = this.needles[key];
    if (!n) return;
    n.pivot.rotation.z = THREE.MathUtils.lerp(n.startRad, n.endRad, THREE.MathUtils.clamp(t01, 0, 1));
    if (n.pivot2 && t2 !== null) {
      n.pivot2.rotation.z = THREE.MathUtils.lerp(n.startRad, n.endRad, THREE.MathUtils.clamp(t2, 0, 1));
    }
  }

  update(dt, elapsed, flight, input, nightFactor) {
    if (!this.root.visible) return;

    // 1. Animate Hinged Opening Canopy (authentic right-side hinge!)
    const targetCanopy = this.canopyOpen ? -1.12 : 0.0;
    this.canopyAngle += (targetCanopy - this.canopyAngle) * Math.min(1, dt * 3.5);
    if (this.canopyPivot) this.canopyPivot.rotation.z = this.canopyAngle;

    // 2. Animate Physical Clickable Switches & Levers!
    if (this.switches.gear) {
      const gt = flight.gearTarget > 0.5 ? 0.45 : -0.45;
      this.switches.gear.rotation.x += (gt - this.switches.gear.rotation.x) * Math.min(1, dt * 12);
    }
    if (this.switches.asp) {
      this.switches.asp.rotation.x = this.aspEnabled ? -0.4 : 0.4;
    }
    if (this.switches.lights) {
      this.switches.lights.rotation.z = this.floodLevel * 1.1;
    }

    // 3. 3D Rotating KPP Horizon Sphere & Compass Rose
    if (this.adiBall) {
      this.adiBall.rotation.order = 'ZYX';
      this.adiBall.rotation.z = -flight.roll;
      this.adiBall.rotation.x = THREE.MathUtils.clamp(flight.pitch, -1.2, 1.2);
      this.adiBall.rotation.y = -Math.PI / 2;
    }
    if (this.compassRose) {
      this.compassRose.rotation.z = THREE.MathUtils.degToRad(flight.heading);
    }

    // 4. All Live 3D Instrument Needles
    const kph = flight.speed * 3.6;
    this._setNeedle('airspeed', kph / 2200, flight.mach / 2.2);
    this._setNeedle('vsi', (flight.verticalSpeed + 60) / 120);
    this._setNeedle('altitude', (flight.altitude % 1000) / 1000, Math.min(1, flight.altitude / 15000));
    this._setNeedle('gforce', (flight.gForce + 2) / 12);
    this._setNeedle('aoa', (flight.aoa + 5) / 35);
    this._setNeedle('rpm', flight.rpm / 1.08, Math.min(1, flight.rpm * 0.94));
    this._setNeedle('egt', 0.25 + flight.rpm * 0.45 + flight.afterburner * 0.3);
    this._setNeedle('mach', (flight.mach - 0.4) / 1.6);
    this._setNeedle('clock', (elapsed % 60) / 60);

    // 5. Animated Center Stick & Left Throttle
    if (this.stickPivot) {
      this.stickPivot.rotation.x += (input.pitch * 0.26 - this.stickPivot.rotation.x) * Math.min(1, dt * 12);
      this.stickPivot.rotation.z += (input.roll * 0.28 - this.stickPivot.rotation.z) * Math.min(1, dt * 12);
    }
    if (this.throttlePivot) {
      const targetThrRot = 0.42 - (flight.rpm - 0.24) * 0.95;
      this.throttlePivot.rotation.x += (targetThrRot - this.throttlePivot.rotation.x) * Math.min(1, dt * 8);
    }

    // 6. Annunciator Lamps & Radar CRT
    this.lamps.ab.emissiveIntensity = flight.afterburner > 0.08 ? 2.6 : 0.0;
    this.lamps.gear.emissiveIntensity = flight.gearTarget > 0.5 ? 2.2 : 0.0;
    this.lamps.flaps.emissiveIntensity = flight.flaps ? 1.8 : 0.0;
    this.lamps.brake.emissiveIntensity = flight.airbrake ? 2.2 : 0.0;
    this.lamps.stall.emissiveIntensity = (flight.isStalling && ((elapsed * 6) % 1 < 0.5)) ? 3.2 : 0.0;

    this.radarTimer += dt;
    if (this.radarTimer >= 0.05) {
      this.radarTimer = 0;
      this._drawRadarCRT(flight, elapsed);
    }

    // 7. Soviet Red Floodlight Control
    const flood = this.floodLevel === 0 ? 0.0 : this.floodLevel === 2 ? 2.2 : (0.18 + nightFactor * 1.4);
    this.cockpitFloodLeft.intensity = flood;
    this.cockpitFloodRight.intensity = flood;
  }
}
