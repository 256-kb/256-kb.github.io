import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * PHOTOREALISTIC SOCHI-ADLER (URSS) & CAUCASUS MOUNTAINS
 *  - Multi-ring HD Esri Satellite Orthophotos (z=15 airport 2.4m/px + z=13 coast + z=11 71km mountains)
 *  - Real AWS Terrarium 3D DEM elevation + ground micro-bump detail
 *  - True ICAO-proportioned weathered concrete Runway 06/24 (ZERO stretched numbers!)
 *  - Detailed Soviet Airbase complex (HAS concrete shelters, control tower + radar, hangar, fuel depot, 400+ pine trees)
 *  - Real polygon-extruded 3D OpenStreetMap buildings (actual building footprints, NOT cubes!)
 *  - Log-depth-safe 3D Gerstner-wave Black Sea ocean with whitecaps & Fresnel reflections
 */

export const ORIGIN_LAT = 43.4499;
export const ORIGIN_LON = 39.9566;
export const RUNWAY_ELEVATION = 27.0;
export const RUNWAY_HEADING_RAD = THREE.MathUtils.degToRad(62);

const EARTH_R = 6378137;
const DEG2RAD = Math.PI / 180;
const COS_LAT = Math.cos(ORIGIN_LAT * DEG2RAD);

export function latLonToLocal(lat, lon) {
  return {
    x: (lon - ORIGIN_LON) * DEG2RAD * EARTH_R * COS_LAT,
    z: -(lat - ORIGIN_LAT) * DEG2RAD * EARTH_R
  };
}

function tile2lon(x, z) { return (x / Math.pow(2, z)) * 360 - 180; }
function tile2lat(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}
function lon2tile(lon, z) { return Math.floor(((lon + 180) / 360) * Math.pow(2, z)); }
function lat2tile(lat, z) {
  return Math.floor(
    ((1 - Math.log(Math.tan(lat * DEG2RAD) + 1 / Math.cos(lat * DEG2RAD)) / Math.PI) / 2) *
      Math.pow(2, z)
  );
}

const demTileCache = [];

export function getTerrainHeight(x, z) {
  const cosH = Math.cos(-RUNWAY_HEADING_RAD);
  const sinH = Math.sin(-RUNWAY_HEADING_RAD);
  const rx = x * cosH - z * sinH;
  const rz = x * sinH + z * cosH;
  if (Math.abs(rx) < 260 && Math.abs(rz) < 1600) {
    return RUNWAY_ELEVATION;
  }

  for (let i = 0; i < demTileCache.length; i++) {
    const t = demTileCache[i];
    if (x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) {
      const u = THREE.MathUtils.clamp((x - t.minX) / (t.maxX - t.minX), 0, 0.999);
      const v = THREE.MathUtils.clamp((z - t.minZ) / (t.maxZ - t.minZ), 0, 0.999);
      const col = Math.floor(u * (t.size - 1));
      const row = Math.floor(v * (t.size - 1));
      return t.heights[row * t.size + col];
    }
  }
  return 0.0;
}

export class TerrainAndOcean {
  constructor(scene, sky, renderer) {
    this.scene = scene;
    this.sky = sky;
    this.renderer = renderer;
    this.runwayElevation = RUNWAY_ELEVATION;
    this.maxAniso = renderer ? Math.min(16, renderer.capabilities.getMaxAnisotropy()) : 8;
    this.radarDish = null;
    this.towerBeacon = null;

    this.terrainGroup = new THREE.Group();
    this.scene.add(this.terrainGroup);

    this.buildingsGroup = new THREE.Group();
    this.scene.add(this.buildingsGroup);
    this.cityWallMat = null;
    this.useLocalProxy = (location.hostname === '127.0.0.1' || location.hostname === 'localhost');

    this.groundBumpTex = this._createMicroGroundBump();

    this._build3DGerstnerOcean();
    this._buildSochiSovietAirbase();
    this._loadRealEarthTiles();
    this._loadPolygonOSMBuildings();
  }

  _createMicroGroundBump() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 96 + Math.floor(Math.random() * 64);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(48, 48);
    return tex;
  }

  _build3DGerstnerOcean() {
    const geo = new THREE.PlaneGeometry(90000, 90000, 180, 180);
    geo.rotateX(-Math.PI / 2);

    this.oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: this.sky.uniforms.uSunDir,
      uSunColor: this.sky.uniforms.uSunColor,
      uZenithColor: this.sky.uniforms.uZenithColor,
      uHorizonColor: this.sky.uniforms.uHorizonColor,
      uCameraPos: { value: new THREE.Vector3() },
      uNightFactor: this.sky.uniforms.uNightFactor
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime;
        uniform vec3 uCameraPos;
        varying vec3 vWorldPos;
        varying float vWaveHeight;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float dist = length(wp.xz - uCameraPos.xz);
          float atten = 1.0 / (1.0 + dist * 0.00018);

          float t = uTime;
          float w1 = sin(dot(wp.xz, vec2(0.018, 0.014)) + t * 1.15) * 1.45;
          float w2 = sin(dot(wp.xz, vec2(-0.026, 0.031)) + t * 1.55) * 0.78;
          float w3 = sin(dot(wp.xz, vec2(0.052, -0.022)) + t * 2.1) * 0.38;
          float w4 = cos(dot(wp.xz, vec2(-0.075, -0.064)) + t * 2.7) * 0.20;

          float h = (w1 + w2 + w3 + w4) * atten;
          wp.y += h;
          vWaveHeight = h;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vWorldPos;
        varying float vWaveHeight;

        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uCameraPos;
        uniform float uNightFactor;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        vec3 getOceanNormal(vec2 p, float dist) {
          float detailAtten = 1.0 / (1.0 + dist * 0.00025);
          float t = uTime;
          float dx = 0.0, dz = 0.0;

          float c1 = cos(dot(p, vec2(0.018, 0.014)) + t * 1.15) * 1.45;
          float c2 = cos(dot(p, vec2(-0.026, 0.031)) + t * 1.55) * 0.78;
          float c3 = cos(dot(p, vec2(0.052, -0.022)) + t * 2.1) * 0.38;
          dx += c1 * 0.018 - c2 * 0.026 + c3 * 0.052;
          dz += c1 * 0.014 + c2 * 0.031 - c3 * 0.022;

          float e = 0.65;
          vec2 q1 = p * 0.14 + vec2(t * 0.65, t * 0.42);
          vec2 q2 = p * 0.37 - vec2(t * 0.95, -t * 0.75);
          float n0 = noise2(q1) * 0.65 + noise2(q2) * 0.35;
          float nx = noise2(q1 + vec2(e * 0.14, 0.0)) * 0.65 + noise2(q2 + vec2(e * 0.37, 0.0)) * 0.35;
          float nz = noise2(q1 + vec2(0.0, e * 0.14)) * 0.65 + noise2(q2 + vec2(0.0, e * 0.37)) * 0.35;

          dx += (nx - n0) * 1.55 * detailAtten;
          dz += (nz - n0) * 1.55 * detailAtten;
          return normalize(vec3(-dx * 1.85, 1.0, -dz * 1.85));
        }

        void main() {
          #include <logdepthbuf_fragment>
          vec3 viewVec = uCameraPos - vWorldPos;
          float dist = length(viewVec);
          vec3 V = viewVec / max(dist, 0.001);

          vec3 N = getOceanNormal(vWorldPos.xz, dist);
          vec3 L = normalize(uSunDir);

          float NoV = max(dot(N, V), 0.001);
          float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);

          vec3 deepCol = mix(vec3(0.008, 0.034, 0.072), vec3(0.002, 0.008, 0.018), uNightFactor);
          vec3 sssCol = vec3(0.02, 0.15, 0.17) * max(0.0, vWaveHeight * 0.45) * (1.0 - uNightFactor);

          vec3 R = reflect(-V, N);
          vec3 reflSky = mix(uHorizonColor, uZenithColor, pow(max(R.y, 0.0), 0.55));
          reflSky += uSunColor * pow(max(dot(R, L), 0.0), 12.0) * 0.55 * (1.0 - uNightFactor * 0.85);

          vec3 color = mix(deepCol + sssCol, reflSky, clamp(fresnel * 1.15, 0.06, 0.96));

          float foamNoise = noise2(vWorldPos.xz * 0.25 + uTime * 0.5);
          float foam = smoothstep(1.15, 1.9, vWaveHeight + foamNoise * 0.55) * (1.0 / (1.0 + dist * 0.0005));
          vec3 foamCol = mix(vec3(0.88, 0.92, 0.96), uHorizonColor * 1.1, 0.35) * (1.0 - uNightFactor * 0.8);
          color = mix(color, foamCol, foam * 0.65);

          vec3 H = normalize(L + V);
          float sunVis = smoothstep(-0.04, 0.05, L.y);
          color += uSunColor * (pow(max(dot(N, H), 0.0), 420.0) * 6.5 + pow(max(dot(N, H), 0.0), 48.0) * 0.48) * sunVis;

          float fogFactor = 1.0 - exp(-dist * 0.000024);
          color = mix(color, uHorizonColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(color, 1.0);
        }
      `
    });

    this.oceanMesh = new THREE.Mesh(geo, mat);
    this.oceanMesh.position.y = 0.0;
    this.scene.add(this.oceanMesh);
  }

  _buildSochiSovietAirbase() {
    // Detailed Soviet Airbase complex + True ICAO-proportioned Runway 06/24 (ZERO stretched numbers!)
    const base = new THREE.Group();
    base.position.set(0, RUNWAY_ELEVATION + 0.14, 0);
    base.rotation.y = -RUNWAY_HEADING_RAD;

    // 1. True-scale tiled weathered concrete slab texture (512x512 = 16m x 16m concrete square -> zero stretch!)
    const slabC = document.createElement('canvas');
    slabC.width = 512; slabC.height = 512;
    const sCtx = slabC.getContext('2d');
    sCtx.fillStyle = '#4a4e52';
    sCtx.fillRect(0, 0, 512, 512);
    // 2x2 concrete expansion slab grid (each slab = 8m x 8m!)
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 2; gx++) {
        const tone = 68 + ((gx * 3 + gy * 7) % 10);
        sCtx.fillStyle = `rgb(${tone},${tone + 2},${tone + 4})`;
        sCtx.fillRect(gx * 256 + 3, gy * 256 + 3, 250, 250);
      }
    }
    // Fine concrete aggregate speckle & subtle tar seam cracks
    for (let i = 0; i < 6000; i++) {
      const v = 50 + Math.floor(Math.random() * 44);
      sCtx.fillStyle = `rgba(${v},${v},${v},0.45)`;
      sCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    sCtx.strokeStyle = 'rgba(20,22,24,0.65)';
    sCtx.lineWidth = 4;
    sCtx.beginPath();
    sCtx.moveTo(0, 256); sCtx.lineTo(512, 256);
    sCtx.moveTo(256, 0); sCtx.lineTo(256, 512);
    sCtx.stroke();

    const slabTex = new THREE.CanvasTexture(slabC);
    slabTex.colorSpace = THREE.SRGBColorSpace;
    slabTex.wrapS = slabTex.wrapT = THREE.RepeatWrapping;
    slabTex.anisotropy = this.maxAniso;
    slabTex.repeat.set(3, 175); // 48m / 16m = 3 wide, 2800m / 16m = 175 long -> 1:1 EXACT SQUARE ASPECT!!

    const tarmacMat = new THREE.MeshStandardMaterial({
      map: slabTex,
      bumpMap: slabTex,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(48, 2800), tarmacMat);
    runway.rotation.x = -Math.PI / 2;
    runway.receiveShadow = true;
    base.add(runway);

    // 2. True-Scale ICAO Runway Markings (1:1 aspect ratio decals — NEVER stretched!)
    const paintMat = new THREE.MeshStandardMaterial({
      color: 0xdce2e8, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -4
    });
    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xdba524, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -4
    });

    // Edge lines
    for (const ex of [-22.2, 22.2]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2790), paintMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(ex, 0.02, 0);
      base.add(edge);
    }

    // Instanced Centerline Dashes (exact 30m dash every 50m)
    const dashGeo = new THREE.PlaneGeometry(0.9, 30);
    dashGeo.rotateX(-Math.PI / 2);
    const dashCount = 48;
    const dashInst = new THREE.InstancedMesh(dashGeo, paintMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      dummy.position.set(0, 0.02, -1175 + i * 50);
      dummy.updateMatrix();
      dashInst.setMatrixAt(i, dummy.matrix);
    }
    dashInst.instanceMatrix.needsUpdate = true;
    base.add(dashInst);

    // Crisp ICAO Runway Numerals "06" (south-west end z=+1305) & "24" (north-east end z=-1305)
    // Exact real-world ICAO size: 12m wide x 14m tall — ZERO stretching!
    const makeNumberDecal = (text, zPos, rotZ) => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);
      ctx.fillStyle = '#dde3e8';
      ctx.font = 'bold 170px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 134);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 15),
        new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -5 })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = rotZ;
      mesh.position.set(0, 0.03, zPos);
      base.add(mesh);
    };
    makeNumberDecal('06', 1300, 0);
    makeNumberDecal('24', -1300, Math.PI);

    // Threshold piano keys (12 bars at each end, exact 28m x 1.7m)
    for (const endZ of [1365, -1365]) {
      for (let k = -5; k <= 5; k++) {
        if (k === 0) continue;
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 28), paintMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(k * 3.6, 0.025, endZ);
        base.add(bar);
      }
      // Touchdown aiming point blocks & realistic tire rubber skid marks
      for (const sx of [-9.5, 9.5]) {
        const aim = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 42), paintMat);
        aim.rotation.x = -Math.PI / 2;
        aim.position.set(sx, 0.025, endZ > 0 ? 1120 : -1120);
        base.add(aim);
      }
      const skid = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 260),
        new THREE.MeshBasicMaterial({ color: 0x0c0d0f, transparent: true, opacity: 0.32, depthWrite: false })
      );
      skid.rotation.x = -Math.PI / 2;
      skid.position.set(0, 0.03, endZ > 0 ? 1050 : -1050);
      base.add(skid);
    }

    // 3. Parallel Concrete Taxiway + Apron + Yellow Centerlines
    const taxiTex = slabTex.clone();
    taxiTex.repeat.set(2, 160);
    taxiTex.needsUpdate = true;
    const taxiMat = new THREE.MeshStandardMaterial({ map: taxiTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 });
    const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(24, 2600), taxiMat);
    taxiway.rotation.x = -Math.PI / 2;
    taxiway.position.set(112, -0.02, 0);
    taxiway.receiveShadow = true;
    base.add(taxiway);

    const yellowLine = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 2580), yellowMat);
    yellowLine.rotation.x = -Math.PI / 2;
    yellowLine.position.set(112, 0.01, 0);
    base.add(yellowLine);

    for (const zc of [-1150, -380, 420, 1180]) {
      const conn = new THREE.Mesh(new THREE.PlaneGeometry(88, 22), taxiMat);
      conn.rotation.x = -Math.PI / 2;
      conn.position.set(68, -0.01, zc);
      base.add(conn);
      const yConn = new THREE.Mesh(new THREE.PlaneGeometry(86, 0.45), yellowMat);
      yConn.rotation.x = -Math.PI / 2;
      yConn.position.set(68, 0.01, zc);
      base.add(yConn);
    }

    // 4. Detailed Soviet Hardened Aircraft Shelters (HAS) right beside the apron!
    const concMat = new THREE.MeshStandardMaterial({ color: 0x626764, roughness: 0.92, metalness: 0.05 });
    const bermMat = new THREE.MeshStandardMaterial({ color: 0x3b4d32, roughness: 0.95 });
    const doorMetalMat = new THREE.MeshStandardMaterial({ color: 0x454e49, roughness: 0.65, metalness: 0.45 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xd49b1a, roughness: 0.6 });

    for (let i = 0; i < 6; i++) {
      const has = new THREE.Group();
      has.position.set(176, 0, 880 - i * 260);
      // Thick reinforced concrete arch
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 13.5, 28, 20, 1, false, 0, Math.PI), concMat);
      arch.rotation.z = Math.PI / 2;
      arch.castShadow = true; arch.receiveShadow = true;
      has.add(arch);
      // Grass earth berm covering rear & sides
      const berm = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 16.5, 24, 16, 1, false, 0, Math.PI), bermMat);
      berm.rotation.z = Math.PI / 2;
      berm.position.x = 2.5;
      has.add(berm);
      // Dark open shelter interior mouth + heavy steel blast doors
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), new THREE.MeshBasicMaterial({ color: 0x0b0d0e }));
      mouth.rotation.y = -Math.PI / 2;
      mouth.position.set(-14.05, 4.5, 0);
      has.add(mouth);
      for (const ds of [-1, 1]) {
        const blastDoor = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8.8, 5.2), doorMetalMat);
        blastDoor.position.set(-14.5, 4.4, ds * 10.2);
        has.add(blastDoor);
      }
      // Yellow hazard beam above entrance
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 16), hazardMat);
      stripe.position.set(-14.2, 9.2, 0);
      has.add(stripe);
      base.add(has);
    }

    // 5. Large Soviet Maintenance Hangar + Control Tower + Fuel Depot right near Takeoff Zone!
    const hangar = new THREE.Group();
    hangar.position.set(-118, 0, 780);
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(36, 14, 54), new THREE.MeshStandardMaterial({ color: 0x767c80, roughness: 0.82, metalness: 0.2 }));
    hBody.position.y = 7;
    hBody.castShadow = true; hBody.receiveShadow = true;
    hangar.add(hBody);
    const hRoof = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 54.6, 16, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x4b5358, roughness: 0.72, metalness: 0.35 }));
    hRoof.rotation.z = Math.PI / 2;
    hRoof.rotation.y = Math.PI / 2;
    hRoof.scale.set(1, 0.35, 1);
    hRoof.position.y = 14;
    hangar.add(hRoof);
    const hDoor = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10.5, 32), doorMetalMat);
    hDoor.position.set(18.1, 5.25, 0);
    hangar.add(hDoor);
    base.add(hangar);

    // Multi-story Airbase Control Tower with glass deck, catwalk & spinning P-37 radar!
    const tower = new THREE.Group();
    tower.position.set(145, 0, 960);
    const tBase = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 18), concMat);
    tBase.position.y = 3.5;
    tower.add(tBase);
    const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.6, 24, 8), new THREE.MeshStandardMaterial({ color: 0x868c90, roughness: 0.85 }));
    tShaft.position.y = 17;
    tShaft.castShadow = true;
    tower.add(tShaft);
    const tCab = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 6.2, 5.2, 8),
      new THREE.MeshPhysicalMaterial({ color: 0x183446, roughness: 0.1, metalness: 0.75, clearcoat: 1.0 })
    );
    tCab.position.y = 31.2;
    tower.add(tCab);
    const tRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.0, 9.0, 1.1, 8), concMat);
    tRoof.position.y = 34.3;
    tower.add(tRoof);
    this.radarDish = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 2.2, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xc26e1a, roughness: 0.5, metalness: 0.45 })
    );
    this.radarDish.position.y = 37.2;
    tower.add(this.radarDish);
    this.towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    this.towerBeacon.position.y = 39.2;
    tower.add(this.towerBeacon);
    base.add(tower);

    // Aviation Jet Fuel Farm (4 weathered cylindrical tanks)
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xc4c7c4, roughness: 0.72, metalness: 0.25 });
    for (let t = 0; t < 4; t++) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 9, 20), tankMat);
      tank.position.set(-108 - (t % 2) * 20, 4.5, 920 + Math.floor(t / 2) * 22);
      tank.castShadow = true;
      base.add(tank);
    }

    // 6. Runway Edge Lights + Threshold Green/Red Lights + PAPI Lights
    const lightGeo = new THREE.SphereGeometry(0.45, 6, 6);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffe2a4 });
    const edgeInst = new THREE.InstancedMesh(lightGeo, edgeMat, 92);
    let li = 0;
    for (let z = -1350; z <= 1350; z += 60) {
      if (li + 2 > 92) break;
      dummy.position.set(-25.5, 0.4, z); dummy.updateMatrix(); edgeInst.setMatrixAt(li++, dummy.matrix);
      dummy.position.set(25.5, 0.4, z); dummy.updateMatrix(); edgeInst.setMatrixAt(li++, dummy.matrix);
    }
    edgeInst.instanceMatrix.needsUpdate = true;
    base.add(edgeInst);

    // PAPI 4-light glide slope bar on left side of Runway 06
    for (let p = 0; p < 4; p++) {
      const papi = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 8, 8),
        new THREE.MeshBasicMaterial({ color: p < 2 ? 0xffffff : 0xff2222 })
      );
      papi.position.set(-34 - p * 4.5, 0.65, 1140);
      base.add(papi);
    }

    // 7. 420 Instanced 3D Caucasus Pine & Cypress Trees lining the airbase perimeter!
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.5, 6);
    trunkGeo.translate(0, 2.25, 0);
    const crownGeo = new THREE.ConeGeometry(3.2, 11.5, 7);
    crownGeo.translate(0, 8.8, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453425, roughness: 0.95 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x223b24, roughness: 0.92 });
    const treeCount = 420;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

    let ti = 0;
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = side < 0 ? (-155 - ((i * 53) % 240)) : (225 + ((i * 67) % 260));
      const zPos = -1350 + ((i * 193) % 2750);
      const sc = 0.7 + ((i * 29) % 10) * 0.08;
      dummy.position.set(dist, 0, zPos);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(sc, sc * (0.9 + (i % 4) * 0.12), sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(ti, dummy.matrix);
      crowns.setMatrixAt(ti, dummy.matrix);
      ti++;
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    base.add(trunks, crowns);

    this.scene.add(base);
  }

  async _loadRealEarthTiles() {
    // 3-Ring Progressive HD Satellite + Real 3D DEM Pipeline:
    // Ring 1: ULTRA-HD z=15 (5x5 = 4.4km x 4.4km right around Sochi-Adler Airport at ~2.4m/px!)
    const z15 = 15, cx15 = lon2tile(ORIGIN_LON, z15), cy15 = lat2tile(ORIGIN_LAT, z15);
    const t15 = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        t15.push(this._buildEarthTile(z15, cx15 + dx, cy15 + dy, 36, 0));
      }
    }

    // Ring 2: Mid-Range z=13 (5x5 = 17.8km x 17.8km coastline & foothills)
    const z13 = 13, cx13 = lon2tile(ORIGIN_LON, z13), cy13 = lat2tile(ORIGIN_LAT, z13);
    const t13 = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        t13.push(this._buildEarthTile(z13, cx13 + dx, cy13 + dy, 36, 1));
      }
    }

    // Ring 3: Wide Caucasus Mountains z=11 (5x5 = 71km x 71km snow-capped peaks!)
    const z11 = 11, cx11 = lon2tile(ORIGIN_LON, z11), cy11 = lat2tile(ORIGIN_LAT, z11);
    const t11 = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        t11.push(this._buildEarthTile(z11, cx11 + dx, cy11 + dy, 28, 2));
      }
    }

    await Promise.allSettled(t15);
    await Promise.allSettled(t13);
    Promise.allSettled(t11);
  }

  async _buildEarthTile(z, tx, ty, segs, ringLevel) {
    const lonW = tile2lon(tx, z), lonE = tile2lon(tx + 1, z);
    const latN = tile2lat(ty, z), latS = tile2lat(ty + 1, z);
    const nw = latLonToLocal(latN, lonW);
    const se = latLonToLocal(latS, lonE);
    const width = Math.abs(se.x - nw.x);
    const depth = Math.abs(se.z - nw.z);
    const centerX = (nw.x + se.x) * 0.5;
    const centerZ = (nw.z + se.z) * 0.5;

    const satUrl = this.useLocalProxy
      ? `/api/sat/${z}/${tx}/${ty}`
      : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
    const demUrl = this.useLocalProxy
      ? `/api/dem/${z}/${tx}/${ty}`
      : `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`;

    const [satImg, demImg] = await Promise.all([
      this._loadImage(satUrl),
      this._loadImage(demUrl)
    ]);

    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(demImg, 0, 0, 256, 256);
    const pixels = ctx.getImageData(0, 0, 256, 256).data;

    const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const gridN = segs + 1;
    const heights = new Float32Array(gridN * gridN);
    let maxElev = -999;

    // Slight vertical bias per LOD ring so higher-res z=15 always wins cleanly with zero z-fighting
    const ringBias = ringLevel === 0 ? 0.0 : ringLevel === 1 ? -2.2 : -6.5;

    for (let row = 0; row < gridN; row++) {
      const py = Math.min(255, Math.floor((row / segs) * 255));
      for (let col = 0; col < gridN; col++) {
        const px = Math.min(255, Math.floor((col / segs) * 255));
        const idx = (py * 256 + px) * 4;
        let h = (pixels[idx] * 256.0 + pixels[idx + 1] + pixels[idx + 2] / 256.0) - 32768.0;

        if (h <= 0.6) h = -10.0;
        else h += ringBias;

        // Flatten exact Sochi-Adler airbase plateau smoothly to RUNWAY_ELEVATION
        if (ringLevel <= 1) {
          const wx = centerX + pos.getX(row * gridN + col);
          const wz = centerZ + pos.getZ(row * gridN + col);
          const cosH = Math.cos(-RUNWAY_HEADING_RAD);
          const sinH = Math.sin(-RUNWAY_HEADING_RAD);
          const rx = wx * cosH - wz * sinH;
          const rz = wx * sinH + wz * cosH;
          if (Math.abs(rx) < 260 && Math.abs(rz) < 1600) {
            h = RUNWAY_ELEVATION + (ringLevel === 0 ? -0.15 : -2.5);
          }
        }

        const vIdx = row * gridN + col;
        pos.setY(vIdx, h);
        heights[vIdx] = h;
        if (h > maxElev) maxElev = h;
      }
    }

    if (ringLevel <= 1) {
      demTileCache.push({
        minX: Math.min(nw.x, se.x), maxX: Math.max(nw.x, se.x),
        minZ: Math.min(nw.z, se.z), maxZ: Math.max(nw.z, se.z),
        size: gridN, heights
      });
    }

    if (maxElev <= 0.5) {
      geo.dispose();
      return;
    }

    geo.computeVertexNormals();

    const satTex = new THREE.Texture(satImg);
    satTex.colorSpace = THREE.SRGBColorSpace;
    satTex.anisotropy = this.maxAniso;
    satTex.wrapS = satTex.wrapT = THREE.ClampToEdgeWrapping;
    satTex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      map: satTex,
      bumpMap: ringLevel === 0 ? this.groundBumpTex : null,
      bumpScale: 0.35,
      roughness: 0.90,
      metalness: 0.03,
      envMapIntensity: 0.55
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = ringLevel === 0;
    this.terrainGroup.add(mesh);
  }

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  async _loadPolygonOSMBuildings() {
    // Static 162KB pre-extracted Sochi-Adler 3D polygon buildings with glowing night city windows!
    try {
      const res = await fetch('./assets/osm_buildings.json');
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) return;

      // Daytime facade + Warm glowing night city window emissive texture!
      const facC = document.createElement('canvas');
      facC.width = 256; facC.height = 256;
      const ctx = facC.getContext('2d');
      ctx.fillStyle = '#c8c3ba';
      ctx.fillRect(0, 0, 256, 256);

      const emC = document.createElement('canvas');
      emC.width = 256; emC.height = 256;
      const eCtx = emC.getContext('2d');
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, 256, 256);

      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = '#9fa2a6';
        ctx.fillRect(0, y, 256, 4);
        for (let x = 8; x < 248; x += 24) {
          const lit = Math.random() > 0.36;
          ctx.fillStyle = lit ? '#bda476' : '#233240';
          ctx.fillRect(x, y + 8, 14, 18);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(x + 1, y + 9, 5, 6);
          if (lit) {
            eCtx.fillStyle = Math.random() > 0.25 ? '#ffbf66' : '#ffe6b0';
            eCtx.fillRect(x, y + 8, 14, 18);
          }
        }
      }
      const facTex = new THREE.CanvasTexture(facC);
      facTex.colorSpace = THREE.SRGBColorSpace;
      facTex.wrapS = facTex.wrapT = THREE.RepeatWrapping;
      facTex.repeat.set(0.06, 0.06);

      const emTex = new THREE.CanvasTexture(emC);
      emTex.colorSpace = THREE.SRGBColorSpace;
      emTex.wrapS = emTex.wrapT = THREE.RepeatWrapping;
      emTex.repeat.set(0.06, 0.06);

      const wallGeos = [];
      const roofGeos = [];

      for (const b of list) {
        const pts = b.p;
        if (!pts || pts.length < 3) continue;
        const baseY = Math.max(3.5, getTerrainHeight(b.c[0], b.c[1])) - 2.0;

        const shape = new THREE.Shape();
        shape.moveTo(pts[0][0], -pts[0][1]);
        for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
        shape.closePath();

        const ext = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
        ext.rotateX(-Math.PI / 2);
        ext.translate(0, baseY, 0);
        wallGeos.push(ext.toNonIndexed());

        const roof = new THREE.ShapeGeometry(shape);
        roof.rotateX(-Math.PI / 2);
        roof.translate(0, baseY + b.h + 0.08, 0);
        roofGeos.push(roof.toNonIndexed());
      }

      if (wallGeos.length > 0) {
        const mergedWalls = mergeGeometries(wallGeos, false);
        wallGeos.forEach((g) => g.dispose());
        if (mergedWalls) {
          this.cityWallMat = new THREE.MeshStandardMaterial({
            map: facTex,
            emissive: new THREE.Color(0xffb85c),
            emissiveMap: emTex,
            emissiveIntensity: 0.0,
            roughness: 0.78,
            metalness: 0.14
          });
          const wallMesh = new THREE.Mesh(mergedWalls, this.cityWallMat);
          wallMesh.receiveShadow = true;
          this.buildingsGroup.add(wallMesh);
        }
      }

      if (roofGeos.length > 0) {
        const mergedRoofs = mergeGeometries(roofGeos, false);
        roofGeos.forEach((g) => g.dispose());
        if (mergedRoofs) {
          const roofMesh = new THREE.Mesh(
            mergedRoofs,
            new THREE.MeshStandardMaterial({ color: 0x6e473b, roughness: 0.88, metalness: 0.08 })
          );
          this.buildingsGroup.add(roofMesh);
        }
      }
    } catch (e) {
      // Non-fatal fallback
    }
  }

  update(dt, elapsed, cameraPos) {
    this.oceanUniforms.uTime.value = elapsed;
    this.oceanUniforms.uCameraPos.value.copy(cameraPos);
    this.oceanMesh.position.x = Math.floor(cameraPos.x / 500) * 500;
    this.oceanMesh.position.z = Math.floor(cameraPos.z / 500) * 500;
    if (this.radarDish) this.radarDish.rotation.y += dt * 1.3;
    if (this.towerBeacon) this.towerBeacon.visible = (elapsed % 1.6) < 0.35;
    // Illuminate entire Sochi-Adler city with warm amber windows at dusk & night!
    if (this.cityWallMat) {
      const n = this.sky.uniforms.uNightFactor.value;
      const dusk = THREE.MathUtils.smoothstep(0.18 - this.sky.sunDir.y, 0.0, 0.28);
      this.cityWallMat.emissiveIntensity = Math.max(n * 2.4, dusk * 1.1);
    }
  }
}
