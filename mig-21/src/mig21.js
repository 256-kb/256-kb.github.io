import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MiG21Cockpit3D } from './cockpit3d.js';

/**
 * Loads the fully rigged, clean-2K upscaled 1972 MiG-21bis (assets/mig21bis_rigged.glb):
 *  - Animates the REAL extracted MiG-21bis wings/tail parts (zero fake boxes!):
 *      * Real supersonic green intake shock cone (slides forward with Mach!)
 *      * Real left & right flaps, ailerons, all-moving stabilators, vertical rudder, 3 airbrakes
 *  - Mounts the REAL 5,216-tri KT-92 main wheels & 2,912-tri KT-102 nose wheel extracted from
 *    the MiG-21bis model onto high-detail forged 3D hydraulic landing gear legs!
 *  - Log-depth-safe multi-layered Tumansky R-25-300 afterburner (never clips behind mountains!)
 *  - Houses the interactive, clickable DCS-grade 3D cockpit.
 */
export class MiG21Aircraft {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.modelGroup = new THREE.Group();
    this.root.add(this.modelGroup);

    // Interactive DCS-grade 3D Cockpit
    this.cockpitEyeLocal = new THREE.Vector3(0, 0.01, 0.16);
    this.cockpit3d = new MiG21Cockpit3D();
    this.root.add(this.cockpit3d.root);

    // Real extracted rig nodes from mig21bis_rigged.glb
    this.rig = {
      shockCone: null,
      shockConeBaseY: -6.31,
      flapL: null, flapR: null,
      aileronL: null, aileronR: null,
      stabL: null, stabR: null,
      rudder: null,
      airbrakeL: null, airbrakeR: null, airbrakeRear: null
    };

    // High-detail forged hydraulic landing gear carrying the REAL MiG-21bis GLB wheels!
    this.gearDeploy = 0;
    this.gearParts = {
      nosePivot: null, leftPivot: null, rightPivot: null,
      noseWheelMount: null, leftWheelMount: null, rightWheelMount: null,
      wheels: []
    };

    this.navLights = { port: null, starboard: null, strobe: null };
    this.canopyMat = null;

    // Multi-layer Log-Depth-Safe Afterburner & VFX
    this.abGroup = null;
    this.abLight = null;
    this.abUniforms = { uTime: { value: 0 }, uIntensity: { value: 0 }, uMil: { value: 0 } };
    this.abCoreMesh = null;
    this.abOuterMesh = null;
    this.vaporCone = null;
    this.vortexTrails = [];

    this._buildForgedLandingGear();
    this._buildPhotorealAfterburner();
    this._buildTransonicVaporCone();
    this._buildWingtipVortices();
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());

    return new Promise((resolve, reject) => {
      loader.load(
        './assets/mig21bis_rigged.glb',
        (gltf) => {
          const model = gltf.scene;
          model.updateMatrixWorld(true);

          const extractedWheels = {};

          model.traverse((child) => {
            // Grab named real rigged parts!
            if (child.name === 'Rig_ShockCone') {
              this.rig.shockCone = child;
              this.rig.shockConeBaseY = child.position.y;
            } else if (child.name === 'Rig_Flap_L') this.rig.flapL = child;
            else if (child.name === 'Rig_Flap_R') this.rig.flapR = child;
            else if (child.name === 'Rig_Aileron_L') this.rig.aileronL = child;
            else if (child.name === 'Rig_Aileron_R') this.rig.aileronR = child;
            else if (child.name === 'Rig_Stab_L') this.rig.stabL = child;
            else if (child.name === 'Rig_Stab_R') this.rig.stabR = child;
            else if (child.name === 'Rig_Rudder') this.rig.rudder = child;
            else if (child.name === 'Rig_Airbrake_L') this.rig.airbrakeL = child;
            else if (child.name === 'Rig_Airbrake_R') this.rig.airbrakeR = child;
            else if (child.name === 'Rig_Airbrake_Rear') this.rig.airbrakeRear = child;
            else if (child.name === 'Rig_Wheel_Nose') extractedWheels.nose = child;
            else if (child.name === 'Rig_Wheel_Main_L') extractedWheels.left = child;
            else if (child.name === 'Rig_Wheel_Main_R') extractedWheels.right = child;

            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;

            const mat = child.material;
            if (!mat) return;

            for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
              if (mat[key]) {
                mat[key].anisotropy = maxAniso;
                mat[key].needsUpdate = true;
              }
            }

            const b = new THREE.Box3().setFromObject(child);
            const bSize = new THREE.Vector3();
            b.getSize(bSize);

            if (mat.transparent && bSize.length() > 1.2) {
              // Photorealistic slightly worn reflective armoured canopy glass
              const canopyMat = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(0xcceeff),
                transparent: true,
                opacity: 0.24,
                roughness: 0.08,
                metalness: 0.12,
                reflectivity: 1.0,
                clearcoat: 1.0,
                clearcoatRoughness: 0.05,
                envMapIntensity: 2.4,
                depthWrite: false,
                side: THREE.DoubleSide
              });
              child.material = canopyMat;
              child.castShadow = false;
              this.canopyMat = canopyMat;
            } else if (mat.transparent && bSize.length() < 0.5) {
              const bCenter = new THREE.Vector3();
              b.getCenter(bCenter);
              let lightColor = 0xffffff;
              if (bCenter.x < -1.5) lightColor = 0xff2222;
              else if (bCenter.x > 1.5) lightColor = 0x22ff44;
              else lightColor = 0xffeecc;
              child.material = new THREE.MeshBasicMaterial({ color: lightColor });
              if (bCenter.x < -1.5) this.navLights.port = child;
              else if (bCenter.x > 1.5) this.navLights.starboard = child;
              else this.navLights.strobe = child;
            } else {
              // Realistic weathered bare-metal Soviet MiG-21bis PBR sheen
              mat.metalness = Math.max(mat.metalness || 0, 0.52);
              mat.roughness = Math.min(mat.roughness || 0.65, 0.44);
              mat.envMapIntensity = 1.5;
              if (mat.normalScale) mat.normalScale.set(1.25, 1.25);
              mat.needsUpdate = true;
            }
          });

          // Mount the REAL 5,216-tri & 2,912-tri MiG-21bis GLB wheels onto our articulated landing gear struts!
          const mountRealWheel = (wheelMesh, mountGroup, isMain) => {
            if (!wheelMesh || !mountGroup) return;
            wheelMesh.parent.remove(wheelMesh);
            wheelMesh.position.set(0, 0, 0);
            // Convert raw OBJ Z-up wheel orientation into Three.js Y-up wheel mount (axle along X!)
            wheelMesh.rotation.set(-Math.PI / 2, 0, 0);
            // Slightly scale up main wheel thickness if stowed flat so it has commanding presence
            if (isMain) wheelMesh.scale.set(1.08, 1.08, 1.08);
            else wheelMesh.scale.set(1.05, 1.05, 1.05);
            mountGroup.add(wheelMesh);
          };

          mountRealWheel(extractedWheels.nose, this.gearParts.noseWheelMount, false);
          mountRealWheel(extractedWheels.left, this.gearParts.leftWheelMount, true);
          mountRealWheel(extractedWheels.right, this.gearParts.rightWheelMount, true);

          this.modelGroup.add(model);
          resolve();
        },
        (xhr) => {
          if (onProgress && xhr.total > 0) onProgress(xhr.loaded / xhr.total);
        },
        (err) => reject(err)
      );
    });
  }

  _buildForgedLandingGear() {
    // High-detail forged hydraulic landing gear legs that carry the REAL extracted MiG-21bis GLB wheels!
    const strutMat = new THREE.MeshStandardMaterial({ color: 0x737e8a, metalness: 0.78, roughness: 0.34, envMapIntensity: 1.4 });
    const darkCastMat = new THREE.MeshStandardMaterial({ color: 0x30363c, metalness: 0.65, roughness: 0.45 });
    const oleoMat = new THREE.MeshStandardMaterial({ color: 0xecf2f8, metalness: 0.98, roughness: 0.06, envMapIntensity: 2.0 });
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x16181c, metalness: 0.1, roughness: 0.85 });
    const doorOuterMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.62, roughness: 0.4, side: THREE.DoubleSide });
    const doorInnerMat = new THREE.MeshStandardMaterial({ color: 0x45604d, metalness: 0.35, roughness: 0.6 }); // Soviet interior primer green!
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d4 });

    const createForgedLeg = (height, wheelRadius, isNose, side = 0) => {
      const pivot = new THREE.Group();

      // Forged upper hydraulic housing with stepped collars
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.18, 16), darkCastMat);
      collar.position.y = -0.10;
      pivot.add(collar);

      const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, height * 0.56, 16), strutMat);
      upperStrut.position.y = -height * 0.34;
      upperStrut.castShadow = true;
      pivot.add(upperStrut);

      // Machined collar ring
      const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.068, 0.07, 16), darkCastMat);
      midRing.position.y = -height * 0.60;
      pivot.add(midRing);

      // Mirror-polished chrome telescopic oleo shock piston
      const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, height * 0.42, 16), oleoMat);
      oleo.position.y = -height * 0.78;
      pivot.add(oleo);

      // Articulated 3D Torque Scissor Links (upper + lower arms + pivot pin!)
      const link1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.038), strutMat);
      link1.position.set(0, -height * 0.58, 0.085);
      link1.rotation.x = 0.58;
      pivot.add(link1);

      const link2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.038), strutMat);
      link2.position.set(0, -height * 0.74, 0.085);
      link2.rotation.x = -0.58;
      pivot.add(link2);

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.055, 10), oleoMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(0, -height * 0.66, 0.145);
      pivot.add(pin);

      // Diagonal hydraulic retraction actuator (cylinder + chrome rod)
      const actBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, height * 0.42, 12), darkCastMat);
      actBody.position.set(side * -0.14, -height * 0.22, isNose ? -0.18 : 0.18);
      actBody.rotation.x = isNose ? -0.58 : 0.52;
      actBody.rotation.z = side * 0.35;
      pivot.add(actBody);

      const actRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, height * 0.42, 10), oleoMat);
      actRod.position.set(side * -0.08, -height * 0.42, isNose ? -0.09 : 0.09);
      actRod.rotation.x = isNose ? -0.58 : 0.52;
      actRod.rotation.z = side * 0.35;
      pivot.add(actRod);

      // Flexible black hydraulic brake hose curving down the strut (TubeGeometry!)
      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.04, -0.12, -0.04),
        new THREE.Vector3(0.065, -height * 0.48, -0.05),
        new THREE.Vector3(0.09, -height * 0.72, 0.02),
        new THREE.Vector3(0.05, -height * 0.94, 0.0)
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.0085, 6, false), hoseMat);
      pivot.add(hose);

      // Axle spindle & forged wheel fork / brake caliper housing
      const fork = new THREE.Mesh(new THREE.BoxGeometry(isNose ? 0.26 : 0.32, 0.08, 0.11), darkCastMat);
      fork.position.set(0, -height + 0.03, 0);
      pivot.add(fork);

      // Articulated wheel-well door (metallic exterior + Soviet interior primer green!)
      const doorGroup = new THREE.Group();
      doorGroup.position.set(isNose ? 0.22 : side * 0.28, -height * 0.28, 0);
      const doorOuter = new THREE.Mesh(new THREE.BoxGeometry(0.022, height * 0.56, 0.48), doorOuterMat);
      const doorInner = new THREE.Mesh(new THREE.BoxGeometry(0.008, height * 0.52, 0.44), doorInnerMat);
      doorInner.position.x = isNose ? -0.013 : -side * 0.013;
      doorGroup.add(doorOuter, doorInner);
      pivot.add(doorGroup);

      if (isNose) {
        // Iconic MiG-21bis FOD mudguard fender & twin recessed landing spotlights
        const fender = new THREE.Mesh(
          new THREE.CylinderGeometry(wheelRadius + 0.045, wheelRadius + 0.045, 0.22, 20, 1, true, -Math.PI * 0.25, Math.PI * 0.8),
          strutMat
        );
        fender.rotation.z = Math.PI / 2;
        fender.position.y = -height;
        pivot.add(fender);

        for (const lx of [-0.08, 0.08]) {
          const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.09, 14), darkCastMat);
          pod.rotation.x = Math.PI / 2;
          pod.position.set(lx, -height * 0.44, -0.09);
          pivot.add(pod);
          const lens = new THREE.Mesh(new THREE.CircleGeometry(0.044, 14), lampMat);
          lens.rotation.y = Math.PI;
          lens.position.set(lx, -height * 0.44, -0.136);
          pivot.add(lens);
        }
      }

      // Mount point where the REAL extracted 5,216-tri / 2,912-tri MiG-21bis GLB wheel attaches!
      const wheelMount = new THREE.Group();
      wheelMount.position.set(0, -height, 0);
      pivot.add(wheelMount);
      this.gearParts.wheels.push(wheelMount);

      return { pivot, wheelMount };
    };

    const nose = createForgedLeg(1.22, 0.25, true, 0);
    nose.pivot.position.set(0, -0.46, -4.42);
    this.root.add(nose.pivot);
    this.gearParts.nosePivot = nose.pivot;
    this.gearParts.noseWheelMount = nose.wheelMount;

    const left = createForgedLeg(1.30, 0.36, false, -1);
    left.pivot.position.set(-1.36, -0.34, 0.46);
    this.root.add(left.pivot);
    this.gearParts.leftPivot = left.pivot;
    this.gearParts.leftWheelMount = left.wheelMount;

    const right = createForgedLeg(1.30, 0.36, false, 1);
    right.pivot.position.set(1.36, -0.34, 0.46);
    this.root.add(right.pivot);
    this.gearParts.rightPivot = right.pivot;
    this.gearParts.rightWheelMount = right.wheelMount;
  }

  _buildPhotorealAfterburner() {
    this.abGroup = new THREE.Group();
    this.abGroup.position.set(0, 0.04, 6.72);

    // Log-depth-safe multi-layered Tumansky R-25-300 supersonic exhaust shader!
    const makePlumeMat = (isInner) => new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: this.abUniforms.uTime,
        uIntensity: this.abUniforms.uIntensity,
        uMil: this.abUniforms.uMil,
        uIsInner: { value: isInner ? 1.0 : 0.0 }
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        varying float vAxial;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uMil;
        uniform float uIsInner;

        void main() {
          vUv = uv;
          float maxLen = uIsInner > 0.5 ? 6.2 : 8.4;
          vAxial = clamp(position.z / maxLen, 0.0, 1.0);
          vec3 p = position;

          float power = max(uIntensity, uMil * 0.35);
          // Fierce supersonic shock-wave expansion & flame roar!
          float shockPinch = 1.0 - 0.16 * sin(vAxial * 40.0 - uTime * 28.0) * uIntensity;
          float flutter = sin(uTime * 95.0 + p.z * 7.5) * 0.035 * vAxial * power;
          float radialScale = (0.85 + 0.42 * uIntensity) * shockPinch;
          p.x *= radialScale * (1.0 + flutter);
          p.y *= radialScale * (1.0 - flutter);
          p.z *= (0.22 + 1.02 * power);

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vUv;
        varying float vAxial;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uMil;
        uniform float uIsInner;

        void main() {
          #include <logdepthbuf_fragment>
          float power = max(uIntensity, uMil * 0.32);
          if (power < 0.04) discard;

          // Soft cylindrical edge falloff that stays vivid from BOTH straight behind and side views!
          float fresnelSoft = 0.42 + 0.58 * pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.85);

          // 7 razor-sharp supersonic Mach shock diamonds!
          float diamondWave = 0.5 + 0.5 * cos(vAxial * 40.0 - uTime * 22.0);
          float diamonds = pow(diamondWave, 4.0);
          float fadeTail = pow(1.0 - vAxial, uIsInner > 0.5 ? 1.35 : 1.85);
          float fadeRoot = smoothstep(0.0, 0.04, vAxial);
          float coreHot = exp(-vAxial * 3.0);

          vec3 colBluePlasma = vec3(0.45, 0.74, 1.0);
          vec3 colWhiteDiamond = vec3(1.0, 0.96, 0.88);
          vec3 colAmberFlame = vec3(1.0, 0.46, 0.08);
          vec3 colDeepOrange = vec3(0.95, 0.22, 0.02);

          vec3 col;
          if (uIsInner > 0.5) {
            col = mix(colAmberFlame, colBluePlasma, coreHot * 0.8 + 0.2);
            col = mix(col, colWhiteDiamond, diamonds * (0.9 * uIntensity + 0.25));
          } else {
            col = mix(colAmberFlame, colDeepOrange, smoothstep(0.32, 1.0, vAxial));
            col += colBluePlasma * coreHot * 0.45;
          }

          float flicker = 0.92 + 0.08 * sin(uTime * 115.0 + vAxial * 16.0);
          float alpha = fadeRoot * fadeTail * fresnelSoft * (0.48 + 0.52 * diamonds) * power * flicker;
          alpha *= (uIsInner > 0.5 ? 1.45 : 0.92);

          gl_FragColor = vec4(col * (2.6 + uIntensity * 2.8), clamp(alpha, 0.0, 1.0));
        }
      `
    });

    // Inner blazing blue-white Mach-diamond plasma core
    const innerGeo = new THREE.CylinderGeometry(0.38, 0.08, 6.2, 28, 32, true);
    innerGeo.rotateX(Math.PI / 2);
    innerGeo.translate(0, 0, 3.1);
    this.abCoreMesh = new THREE.Mesh(innerGeo, makePlumeMat(true));
    this.abCoreMesh.renderOrder = 4;
    this.abGroup.add(this.abCoreMesh);

    // Outer fiercely glowing orange-amber afterburner flame envelope
    const outerGeo = new THREE.CylinderGeometry(0.52, 0.14, 8.4, 28, 28, true);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, 4.2);
    this.abOuterMesh = new THREE.Mesh(outerGeo, makePlumeMat(false));
    this.abOuterMesh.renderOrder = 3;
    this.abGroup.add(this.abOuterMesh);

    // Incandescent deep-nozzle turbine burner ring (multi-line #include for GLSL preprocessor!)
    const ringMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uPower: this.abUniforms.uMil, uAB: this.abUniforms.uIntensity },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vUv;
        uniform float uPower;
        uniform float uAB;
        void main() {
          #include <logdepthbuf_fragment>
          float r = length(vUv - 0.5) * 2.0;
          if (r > 1.0) discard;
          float glow = pow(1.0 - r, 1.5);
          float ring = exp(-pow((r - 0.62) * 5.0, 2.0)) * 0.75;
          vec3 col = mix(vec3(1.0, 0.38, 0.05), vec3(1.0, 0.88, 0.68), uAB * 0.75 + ring * 0.4);
          gl_FragColor = vec4(col * (1.5 + uAB * 2.5), (glow + ring) * (0.4 + uPower * 0.6));
        }
      `
    });
    const glowDisk = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), ringMat);
    glowDisk.position.z = -0.02;
    this.abGroup.add(glowDisk);

    this.abLight = new THREE.PointLight(0xff7722, 0, 32, 1.4);
    this.abLight.position.set(0, 0, 1.6);
    this.abGroup.add(this.abLight);

    this.root.add(this.abGroup);
  }

  _buildTransonicVaporCone() {
    const geo = new THREE.ConeGeometry(3.8, 4.8, 32, 1, true);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: `
        precision highp float;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vUv;
        uniform float uOpacity;
        void main() {
          #include <logdepthbuf_fragment>
          float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
          gl_FragColor = vec4(0.92, 0.96, 1.0, edge * uOpacity * 0.42);
        }
      `
    });
    this.vaporCone = new THREE.Mesh(geo, mat);
    this.vaporCone.position.set(0, 0.1, 1.2);
    this.vaporCone.visible = false;
    this.root.add(this.vaporCone);
  }

  _buildWingtipVortices() {
    const maxPts = 36;
    for (const side of [-1, 1]) {
      const positions = new Float32Array(maxPts * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.0 });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.vortexTrails.push({
        side, line, mat,
        points: Array.from({ length: maxPts }, () => new THREE.Vector3()),
        initialized: false
      });
    }
  }

  update(dt, elapsed, flight, isCockpitView, nightFactor, input = { pitch: 0, roll: 0, yaw: 0 }) {
    this.root.position.copy(flight.position);
    this.root.quaternion.copy(flight.quaternion);

    // Toggle between external rigged 181k-tri MiG-21bis and interactive DCS-grade 3D Cockpit
    this.modelGroup.visible = !isCockpitView;
    this.cockpit3d.root.visible = isCockpitView;
    if (isCockpitView) {
      this.cockpit3d.update(dt, elapsed, flight, input, nightFactor);
    }

    // 1. Animate Landing Gear (carrying the REAL extracted 5,216-tri & 2,912-tri MiG-21bis wheels!)
    this.gearDeploy += (flight.gearTarget - this.gearDeploy) * Math.min(1, dt * 2.8);
    const g = this.gearDeploy;
    const showGear = !isCockpitView && g > 0.02;
    if (this.gearParts.nosePivot) {
      this.gearParts.nosePivot.visible = showGear;
      this.gearParts.nosePivot.rotation.x = -(1 - g) * (Math.PI * 0.52);
      this.gearParts.leftPivot.visible = showGear;
      this.gearParts.leftPivot.rotation.z = -(1 - g) * (Math.PI * 0.52);
      this.gearParts.rightPivot.visible = showGear;
      this.gearParts.rightPivot.rotation.z = (1 - g) * (Math.PI * 0.52);

      if (flight.onGround && flight.speed > 0.1) {
        const wheelSpin = (flight.speed / 0.34) * dt;
        for (const w of this.gearParts.wheels) {
          w.rotation.x -= wheelSpin;
        }
      }
    }

    // 2. Animate ALL 11 REAL RIGGED MiG-21bis PARTS (Zero fake cubes!)
    const r = this.rig;
    const lerpRate = Math.min(1, dt * 8.0);

    // Supersonic Intake Shock Cone slides forward with Mach speed (real MiG-21bis feature: 0m subsonic -> +0.42m at Mach 2.0!)
    if (r.shockCone) {
      const coneExt = THREE.MathUtils.clamp((flight.mach - 0.5) / 1.35, 0, 1) * 0.42;
      const targetY = r.shockConeBaseY - coneExt; // -Y in OBJ space is forward!
      r.shockCone.position.y += (targetY - r.shockCone.position.y) * Math.min(1, dt * 4.0);
    }

    // Real Wing Flaps (45° down on F)
    const flapT = flight.flaps ? -0.75 : 0.0;
    if (r.flapL) r.flapL.rotation.x += (flapT - r.flapL.rotation.x) * lerpRate;
    if (r.flapR) r.flapR.rotation.x += (flapT - r.flapR.rotation.x) * lerpRate;

    // Real Wing Ailerons (roll left/right!)
    const ailT = (input.roll || 0) * 0.42;
    if (r.aileronL) r.aileronL.rotation.x += (-ailT - r.aileronL.rotation.x) * lerpRate;
    if (r.aileronR) r.aileronR.rotation.x += (ailT - r.aileronR.rotation.x) * lerpRate;

    // Real All-Moving Horizontal Stabilators (pitch up/down!)
    const stabT = (input.pitch || 0) * 0.34;
    if (r.stabL) r.stabL.rotation.x += (stabT - r.stabL.rotation.x) * lerpRate;
    if (r.stabR) r.stabR.rotation.x += (stabT - r.stabR.rotation.x) * lerpRate;

    // Real Vertical Tail Rudder (yaw Q/E!)
    const rudT = (input.yaw || 0) * 0.42;
    if (r.rudder) r.rudder.rotation.z += (rudT - r.rudder.rotation.z) * lerpRate;

    // All 3 Real Airbrakes (open downward/outward on B!)
    const brkT = flight.airbrake ? 0.85 : 0.0;
    if (r.airbrakeL) r.airbrakeL.rotation.x += (-brkT - r.airbrakeL.rotation.x) * lerpRate;
    if (r.airbrakeR) r.airbrakeR.rotation.x += (-brkT - r.airbrakeR.rotation.x) * lerpRate;
    if (r.airbrakeRear) r.airbrakeRear.rotation.x += (-brkT * 0.9 - r.airbrakeRear.rotation.x) * lerpRate;

    // 3. Tail Strobe Light
    if (this.navLights.strobe) {
      this.navLights.strobe.visible = (elapsed % 1.4) < 0.12;
    }

    // 4. Photorealistic Log-Depth-Safe Afterburner (always visible glow at military power + full Mach diamonds on AB!)
    const ab = flight.afterburner;
    const mil = THREE.MathUtils.clamp((flight.rpm - 0.35) / 0.65, 0, 1);
    this.abUniforms.uTime.value = elapsed;
    this.abUniforms.uIntensity.value = ab;
    this.abUniforms.uMil.value = mil;
    this.abGroup.visible = !isCockpitView && flight.rpm > 0.3;
    this.abLight.intensity = (mil * 1.4 + ab * 8.5) * (0.9 + Math.sin(elapsed * 75) * 0.1);

    // 5. Transonic Prandtl-Glauert Vapor Cone near Mach 1.0
    const machDist = Math.abs(flight.mach - 1.0);
    if (machDist < 0.05 && !isCockpitView) {
      this.vaporCone.visible = true;
      this.vaporCone.material.uniforms.uOpacity.value = 1.0 - machDist / 0.05;
    } else {
      this.vaporCone.visible = false;
    }

    // 6. High-G Wingtip Condensation Trails
    const vortexStrength = THREE.MathUtils.clamp((Math.abs(flight.gForce) - 2.6) / 3.2, 0, 0.55) * (flight.speed > 95 ? 1 : 0);
    for (const vt of this.vortexTrails) {
      const tipWorld = new THREE.Vector3(vt.side * 3.56, -0.08, 2.35).applyMatrix4(this.root.matrixWorld);
      if (!vt.initialized) {
        for (const p of vt.points) p.copy(tipWorld);
        vt.initialized = true;
      } else {
        for (let i = vt.points.length - 1; i > 0; i--) vt.points[i].copy(vt.points[i - 1]);
        vt.points[0].copy(tipWorld);
      }
      const attr = vt.line.geometry.attributes.position;
      for (let i = 0; i < vt.points.length; i++) attr.setXYZ(i, vt.points[i].x, vt.points[i].y, vt.points[i].z);
      attr.needsUpdate = true;
      vt.mat.opacity += (vortexStrength - vt.mat.opacity) * Math.min(1, dt * 6);
    }
  }
}
