import * as THREE from 'three';

/**
 * Physical Atmospheric Sky + Raymarched Volumetric Clouds
 * Optimized for smooth 60 FPS across all GPUs via adjustable quality presets.
 */
export class SkyAndClouds {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.timeOfDay = 17.55; // Golden-hour sunset with sun glowing just above horizon
    this.cloudCoverage = 0.66;
    this.autoCycle = false;
    this.sunDir = new THREE.Vector3(0.4, 0.12, -0.9).normalize();
    this.sunColor = new THREE.Color(0xffb56b);
    this.skyZenithColor = new THREE.Color(0x1b3a6b);
    this.skyHorizonColor = new THREE.Color(0xf48c55);
    this.groundColor = new THREE.Color(0x1a2430);

    // Quality step counts
    this.qualitySteps = { low: 14, medium: 24, high: 36, ultra: 52 };
    this.currentQuality = 'high';

    // Lights
    this.sunLight = new THREE.DirectionalLight(0xffcf99, 3.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 220;
    const d = 45;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x88bbee, 0x26303d, 0.85);
    this.scene.add(this.hemiLight);

    // Fog synced with atmospheric horizon
    this.fog = new THREE.FogExp2(0xd88c66, 0.000032);
    this.scene.fog = this.fog;

    // Sky + Volumetric Cloud Dome Shader
    this.uniforms = {
      uSunDir: { value: this.sunDir.clone() },
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uCloudCoverage: { value: this.cloudCoverage },
      uSteps: { value: this.qualitySteps.high },
      uSunColor: { value: this.sunColor.clone() },
      uZenithColor: { value: this.skyZenithColor.clone() },
      uHorizonColor: { value: this.skyHorizonColor.clone() },
      uNightFactor: { value: 0.0 }
    };

    const skyGeo = new THREE.SphereGeometry(90000, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        varying vec3 vWorldDir;

        uniform vec3 uSunDir;
        uniform float uTime;
        uniform vec3 uCameraPos;
        uniform float uCloudCoverage;
        uniform int uSteps;
        uniform vec3 uSunColor;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform float uNightFactor;

        // Fast 3D hash & value noise for smooth volumetric clouds
        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float noise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);

          float n000 = hash31(i + vec3(0,0,0));
          float n100 = hash31(i + vec3(1,0,0));
          float n010 = hash31(i + vec3(0,1,0));
          float n110 = hash31(i + vec3(1,1,0));
          float n001 = hash31(i + vec3(0,0,1));
          float n101 = hash31(i + vec3(1,0,1));
          float n011 = hash31(i + vec3(0,1,1));
          float n111 = hash31(i + vec3(1,1,1));

          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          float nxy0 = mix(nx00, nx10, f.y);
          float nxy1 = mix(nx01, nx11, f.y);
          return mix(nxy0, nxy1, f.z);
        }

        float fbmCloud(vec3 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise3(p);
            p.xz = rot * p.xz;
            p = p * 2.04 + vec3(17.1, 3.7, 9.3);
            a *= 0.49;
          }
          return v;
        }

        // Cloud density between 1200m and 3200m (right around flight altitude!)
        float sampleCloud(vec3 pos) {
          float h = (pos.y - 1200.0) / 2000.0;
          if (h <= 0.0 || h >= 1.0) return 0.0;

          // Cumulus vertical profile: flat base, billowy rounded top
          float heightGrad = smoothstep(0.0, 0.14, h) * smoothstep(1.0, 0.38, h);

          vec3 wind = vec3(uTime * 16.0, 0.0, uTime * 7.0);
          vec3 q = (pos + wind) * 0.00026;
          float n = fbmCloud(q);

          // Erode edges for billowy cumulus puffs
          float coverage = mix(0.66, 0.30, uCloudCoverage);
          float d = smoothstep(coverage, coverage + 0.24, n) * heightGrad;

          // High-frequency billow erosion
          if (d > 0.001) {
            float detail = noise3(q * 3.8 + vec3(0.0, uTime * 0.01, 0.0));
            d = max(0.0, d - detail * 0.16 * (1.0 - d));
          }
          return d * 1.35;
        }

        // Henyey-Greenstein phase for silver lining
        float hgPhase(float cosTheta, float g) {
          float g2 = g * g;
          return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
        }

        // Procedural starfield for night/twilight
        float stars(vec3 dir) {
          vec3 p = floor(dir * 380.0);
          float h = hash31(p);
          if (h > 0.9965) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + h * 100.0);
            return smoothstep(0.9965, 1.0, h) * twinkle;
          }
          return 0.0;
        }

        void main() {
          vec3 rd = normalize(vWorldDir);
          vec3 sunDir = normalize(uSunDir);
          float cosTheta = dot(rd, sunDir);
          float up = max(rd.y, 0.0);

          // 1. Physical-inspired Atmospheric Sky Gradient
          float horizonBand = pow(1.0 - up, 3.6);
          vec3 sky = mix(uZenithColor, uHorizonColor, horizonBand);

          // Mie forward glow around sun (golden/crimson sunset halo)
          float sunElev = sunDir.y;
          float sunsetWarmth = smoothstep(0.32, -0.05, sunElev) * smoothstep(-0.18, -0.02, sunElev);
          float mieHalo = pow(max(cosTheta, 0.0), 6.0) * (0.42 + 0.65 * sunsetWarmth);
          float mieTight = pow(max(cosTheta, 0.0), 64.0) * 0.85;
          sky += uSunColor * (mieHalo * 0.55 + mieTight * 0.75) * (1.0 - uNightFactor * 0.9);

          // Crisp Sun Disk
          float sunDisk = smoothstep(0.99945, 0.99982, cosTheta);
          sky += uSunColor * sunDisk * 10.0 * smoothstep(-0.04, 0.03, sunElev);

          // Below horizon haze blend
          if (rd.y < 0.0) {
            vec3 belowCol = mix(uHorizonColor * 0.68, uZenithColor * 0.22, min(1.0, -rd.y * 4.5));
            sky = mix(sky, belowCol, smoothstep(0.0, -0.08, rd.y));
          }

          // Stars at twilight / night
          if (uNightFactor > 0.05 && rd.y > 0.02) {
            sky += vec3(0.85, 0.92, 1.0) * stars(rd) * uNightFactor * smoothstep(0.02, 0.25, rd.y) * 1.4;
          }

          // 2. High-altitude Cirrus wisps (9500m)
          if (rd.y > 0.015 && uCloudCoverage > 0.05) {
            float tCirrus = (9500.0 - uCameraPos.y) / max(rd.y, 0.02);
            if (tCirrus > 0.0 && tCirrus < 140000.0) {
              vec3 cPos = uCameraPos + rd * tCirrus;
              float cir = fbmCloud(vec3(cPos.x * 0.00007 + uTime * 0.002, 1.5, cPos.z * 0.00007));
              float cirAlpha = smoothstep(0.56, 0.82, cir) * 0.28 * uCloudCoverage * smoothstep(0.015, 0.14, rd.y);
              vec3 cirCol = mix(uHorizonColor * 1.15, uSunColor * 1.25, pow(max(cosTheta, 0.0), 3.0));
              sky = mix(sky, cirCol * (1.0 - uNightFactor * 0.82), cirAlpha);
            }
          }

          // 3. True Raymarched Volumetric Cloud Layer (1200m - 3200m)
          if (uCloudCoverage > 0.02) {
            float yMin = 1200.0;
            float yMax = 3200.0;
            float camY = uCameraPos.y;

            float tStart = -1.0;
            float tEnd = -1.0;

            if (abs(rd.y) > 0.004) {
              float t0 = (yMin - camY) / rd.y;
              float t1 = (yMax - camY) / rd.y;
              float tNear = min(t0, t1);
              float tFar = max(t0, t1);
              if (tFar > 0.0) {
                tStart = max(0.0, tNear);
                tEnd = min(tFar, 42000.0);
              }
            } else if (camY >= yMin && camY <= yMax) {
              tStart = 0.0;
              tEnd = 28000.0;
            }

            if (tEnd > tStart && tStart < 38000.0) {
              int steps = uSteps;
              float marchDist = tEnd - tStart;
              float stepLen = marchDist / float(steps);

              // Blue-noise-like jitter to eliminate banding
              float jitter = hash31(rd * 1000.0 + fract(uTime));
              float t = tStart + jitter * stepLen;

              float transmittance = 1.0;
              vec3 scatteredLight = vec3(0.0);

              float phase = mix(hgPhase(cosTheta, 0.65), hgPhase(cosTheta, -0.2), 0.35);
              vec3 ambientCloud = mix(uZenithColor * 0.72, uHorizonColor * 1.05, 0.55) * (1.0 - uNightFactor * 0.78);
              vec3 directSun = uSunColor * (3.2 + 1.8 * sunsetWarmth) * (1.0 - uNightFactor * 0.90);

              for (int i = 0; i < 56; i++) {
                if (i >= steps || transmittance < 0.03) break;

                vec3 p = uCameraPos + rd * t;
                float dens = sampleCloud(p);

                if (dens > 0.002) {
                  // Cheap 2-tap directional sun self-shadowing
                  float dSun1 = sampleCloud(p + sunDir * 240.0);
                  float dSun2 = sampleCloud(p + sunDir * 680.0);
                  float opticalDepthSun = (dSun1 * 240.0 + dSun2 * 440.0) * 0.0022;

                  // Multi-scattering powder effect
                  float beer = exp(-opticalDepthSun * 1.45);
                  float powder = 1.0 - exp(-dens * 3.5);
                  float lightEnergy = mix(beer, beer * (0.65 + 0.55 * powder), 0.6);

                  // Height-based ambient occlusion (brighter tops, moody bottoms)
                  float hNorm = clamp((p.y - yMin) / (yMax - yMin), 0.0, 1.0);
                  vec3 amb = ambientCloud * mix(0.45, 1.15, hNorm);
                  vec3 lum = amb + directSun * lightEnergy * (0.55 + phase * 1.8);

                  float stepExt = dens * stepLen * 0.00115;
                  float stepTrans = exp(-stepExt);
                  scatteredLight += transmittance * lum * (1.0 - stepTrans);
                  transmittance *= stepTrans;
                }
                t += stepLen;
              }

              // Atmospheric perspective fade for very distant clouds
              float distFade = exp(-tStart * 0.000042);
              float cloudAlpha = (1.0 - transmittance) * distFade;
              sky = sky * (1.0 - cloudAlpha) + scatteredLight * distFade;
            }
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });

    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    // PMREM Environment generator for metallic MiG-21 reflections
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          uSunDir: this.uniforms.uSunDir,
          uSunColor: this.uniforms.uSunColor,
          uZenithColor: this.uniforms.uZenithColor,
          uHorizonColor: this.uniforms.uHorizonColor,
          uGroundColor: { value: this.groundColor }
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uSunDir, uSunColor, uZenithColor, uHorizonColor, uGroundColor;
          void main() {
            vec3 d = normalize(vDir);
            vec3 col = d.y >= 0.0
              ? mix(uHorizonColor, uZenithColor, pow(d.y, 0.55))
              : mix(uHorizonColor * 0.55, uGroundColor, pow(-d.y, 0.45));
            col += uSunColor * pow(max(dot(d, normalize(uSunDir)), 0.0), 32.0) * 2.5;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      })
    );
    this.envScene.add(this.envSkyMesh);
    this.envRT = null;
    this.lastEnvTime = -999;

    this._build3DCumulusCloudField();
    this.setTimeOfDay(this.timeOfDay, true);
  }

  _build3DCumulusCloudField() {
    // True 3D fly-through billowy cumulus cloud field floating across Sochi & Caucasus (1050m - 2900m)!
    // Uses a soft multi-lobe cloud puff texture + custom sunlit/shadowed volumetric shader (1 instanced draw call!)
    const puffC = document.createElement('canvas');
    puffC.width = 256; puffC.height = 256;
    const ctx = puffC.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // Paint organic multi-lobe cumulus puff silhouette
    const lobes = [
      [128, 128, 86, 0.72], [86, 138, 62, 0.58], [172, 136, 64, 0.58],
      [108, 92, 58, 0.62], [154, 96, 54, 0.56], [128, 152, 72, 0.50],
      [66, 148, 44, 0.42], [192, 146, 44, 0.42]
    ];
    for (const [cx, cy, r, a] of lobes) {
      const g = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.55})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    const puffTex = new THREE.CanvasTexture(puffC);

    this.cloud3dUniforms = {
      uMap: { value: puffTex },
      uSunDir: this.uniforms.uSunDir,
      uSunColor: this.uniforms.uSunColor,
      uZenithColor: this.uniforms.uZenithColor,
      uHorizonColor: this.uniforms.uHorizonColor,
      uNightFactor: this.uniforms.uNightFactor,
      uCoverage: this.uniforms.uCloudCoverage
    };

    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: this.cloud3dUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aOffset;
        attribute float aScale;
        attribute float aRot;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vCamDist;

        void main() {
          vUv = uv;
          float c = cos(aRot);
          float s = sin(aRot);
          vec2 rotated = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aScale;

          // Camera-facing volumetric billboard puff
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aOffset + camRight * rotated.x + camUp * rotated.y;

          vWorldPos = worldPos;
          vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
          vCamDist = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform float uNightFactor;
        uniform float uCoverage;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vCamDist;

        void main() {
          #include <logdepthbuf_fragment>
          if (uCoverage < 0.03) discard;
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.02) discard;

          // Soft fade when flying directly through a cloud puff (no harsh pop!)
          float nearFade = smoothstep(85.0, 380.0, vCamDist);
          float farFade  = 1.0 - smoothstep(18000.0, 36000.0, vCamDist);

          // Volumetric top-to-bottom lighting + silver lining toward sun
          vec3 sunDir = normalize(uSunDir);
          float topLit = smoothstep(0.12, 0.88, vUv.y);
          vec3 viewDir = normalize(vWorldPos - cameraPosition);
          float forwardScatter = pow(max(dot(viewDir, sunDir), 0.0), 5.0);

          vec3 shadowCol = mix(uZenithColor * 0.65, uHorizonColor * 0.72, 0.52) * (1.0 - uNightFactor * 0.82);
          vec3 litCol    = mix(vec3(0.98, 0.96, 0.94), uSunColor * 1.25, 0.62) * (1.0 - uNightFactor * 0.88);
          vec3 col = mix(shadowCol, litCol, topLit * 0.82 + 0.18);
          col += uSunColor * forwardScatter * (0.45 + 0.55 * (1.0 - tex.a)) * (1.0 - uNightFactor * 0.85);

          // Atmospheric distance aerial perspective blend
          float fogT = 1.0 - exp(-vCamDist * 0.000028);
          col = mix(col, uHorizonColor, clamp(fogT, 0.0, 0.85));

          float alpha = tex.a * nearFade * farFade * clamp(uCoverage * 1.25, 0.0, 0.88);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    // Generate 45 dramatic cumulus cloud clusters (each made of 10 overlapping 3D puffs = 450 volumetric puffs in 1 draw call!)
    const totalPuffs = 450;
    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.uv = baseGeo.attributes.uv;

    const offsets = new Float32Array(totalPuffs * 3);
    const scales = new Float32Array(totalPuffs);
    const rots = new Float32Array(totalPuffs);

    let idx = 0;
    for (let c = 0; c < 45; c++) {
      // Spread across Sochi coastline, Black Sea & Caucasus foothills
      const angle = (c / 45) * Math.PI * 2 + (c % 5) * 0.27;
      const radius = 1600 + ((c * 1373) % 16500);
      const cx = Math.cos(angle) * radius;
      const cz = Math.sin(angle) * radius;
      const cy = 1150 + ((c * 419) % 1750);

      for (let p = 0; p < 10; p++) {
        offsets[idx * 3]     = cx + (Math.sin(c * 13 + p * 7) * 780);
        offsets[idx * 3 + 1] = cy + (Math.cos(c * 9 + p * 11) * 260);
        offsets[idx * 3 + 2] = cz + (Math.cos(c * 17 + p * 5) * 780);
        scales[idx] = 920 + ((c * 71 + p * 113) % 1050);
        rots[idx] = ((c + p) % 12) * 0.52;
        idx++;
      }
    }

    instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    instGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1));
    instGeo.setAttribute('aRot', new THREE.InstancedBufferAttribute(rots, 1));

    this.cloud3dMesh = new THREE.Mesh(instGeo, cloudMat);
    this.cloud3dMesh.frustumCulled = false;
    this.cloud3dMesh.renderOrder = 2;
    this.scene.add(this.cloud3dMesh);
  }

  setQuality(q) {
    this.currentQuality = q;
    this.uniforms.uSteps.value = this.qualitySteps[q] || 32;
    const shadowSizes = { low: 512, medium: 1024, high: 2048, ultra: 2048 };
    const sz = shadowSizes[q] || 2048;
    if (this.sunLight.shadow.mapSize.x !== sz) {
      this.sunLight.shadow.mapSize.set(sz, sz);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  setCloudCoverage(v) {
    this.cloudCoverage = THREE.MathUtils.clamp(v, 0, 1);
    this.uniforms.uCloudCoverage.value = this.cloudCoverage;
  }

  setTimeOfDay(hours, forceEnv = false) {
    this.timeOfDay = ((hours % 24) + 24) % 24;

    // Sun angle: 6:00 sunrise (0°), 12:30 noon (~62°), 19:00 sunset (0°), midnight (-55°)
    const phase = ((this.timeOfDay - 6.0) / 24.0) * Math.PI * 2.0;
    const elev = Math.sin(phase) * 1.08; // ~62 deg max elevation
    const azim = Math.cos(phase) * 1.35 + 0.55;

    this.sunDir.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      -Math.cos(elev) * Math.cos(azim)
    ).normalize();

    const sinE = this.sunDir.y;

    // Color interpolation across Night -> Dawn/Sunset -> Golden Hour -> Midday
    const nightT = THREE.MathUtils.smoothstep(-sinE, 0.02, 0.22);
    const sunsetT = 1.0 - THREE.MathUtils.smoothstep(Math.abs(sinE - 0.04), 0.0, 0.28);
    const dayT = THREE.MathUtils.smoothstep(sinE, 0.05, 0.45);

    const colZenithDay = new THREE.Color(0x164488);
    const colZenithSunset = new THREE.Color(0x1d2b53);
    const colZenithNight = new THREE.Color(0x040812);

    const colHorizonDay = new THREE.Color(0x9ec9eb);
    const colHorizonSunset = new THREE.Color(0xf47b42);
    const colHorizonNight = new THREE.Color(0x0a1324);

    const colSunDay = new THREE.Color(0xfff5e4);
    const colSunSunset = new THREE.Color(0xff7733);
    const colSunNight = new THREE.Color(0x3a527a);

    this.skyZenithColor.copy(colZenithSunset).lerp(colZenithDay, dayT).lerp(colZenithNight, nightT);
    this.skyHorizonColor.copy(colHorizonSunset).lerp(colHorizonDay, dayT).lerp(colHorizonNight, nightT);
    this.sunColor.copy(colSunSunset).lerp(colSunDay, dayT).lerp(colSunNight, nightT);
    this.groundColor.setRGB(
      THREE.MathUtils.lerp(0.14, 0.02, nightT),
      THREE.MathUtils.lerp(0.16, 0.03, nightT),
      THREE.MathUtils.lerp(0.19, 0.05, nightT)
    );

    // Update shader uniforms
    this.uniforms.uSunDir.value.copy(this.sunDir);
    this.uniforms.uSunColor.value.copy(this.sunColor);
    this.uniforms.uZenithColor.value.copy(this.skyZenithColor);
    this.uniforms.uHorizonColor.value.copy(this.skyHorizonColor);
    this.uniforms.uNightFactor.value = nightT;

    // Update Three.js lights
    this.sunLight.color.copy(this.sunColor);
    this.sunLight.intensity = THREE.MathUtils.lerp(0.45, 4.4, 1.0 - nightT) * (0.8 + 0.25 * dayT + 0.35 * sunsetT);
    this.hemiLight.color.copy(this.skyHorizonColor).lerp(this.skyZenithColor, 0.35);
    this.hemiLight.groundColor.copy(this.groundColor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.35, 1.35, 1.0 - nightT);

    // Fog color & density
    this.fog.color.copy(this.skyHorizonColor);
    this.fog.density = THREE.MathUtils.lerp(0.000024, 0.000038, sunsetT);

    // Refresh PMREM reflection map periodically when time shifts
    if (forceEnv || Math.abs(this.timeOfDay - this.lastEnvTime) > 0.25) {
      this.updateEnvironmentMap();
      this.lastEnvTime = this.timeOfDay;
    }
  }

  updateEnvironmentMap() {
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmremGenerator.fromScene(this.envScene, 0.02);
    this.scene.environment = this.envRT.texture;
  }

  update(dt, elapsed, cameraPos, aircraftPos) {
    if (this.autoCycle) {
      this.setTimeOfDay(this.timeOfDay + dt * 0.18);
    }
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uCameraPos.value.copy(cameraPos);

    // Keep sky dome centered on camera
    this.skyMesh.position.copy(cameraPos);

    // Keep directional sun shadow frustum centered on the MiG-21bis
    this.sunLight.position.copy(aircraftPos).addScaledVector(this.sunDir, 90);
    this.sunLight.target.position.copy(aircraftPos);
    this.sunLight.target.updateMatrixWorld();
  }
}
