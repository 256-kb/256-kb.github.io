import * as THREE from 'three';
import { getTerrainHeight, RUNWAY_ELEVATION, RUNWAY_HEADING_RAD } from './terrainAndOcean.js';

/**
 * Authentic MiG-21bis Supersonic Flight Model
 * Tumansky R-25-300 engine: 40.2 kN dry, 69.6 kN afterburner, 97.1 kN emergency boost.
 * Supports smooth mouse-flight + keyboard controls, runway takeoff/landing, G-loads, stall & Mach 2.0.
 */
export class FlightPhysics {
  constructor() {
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.angularVel = new THREE.Vector3(); // local pitch(x), yaw(y), roll(z)

    // Flight state telemetry
    this.throttle = 0.72;     // 0..1 (above 0.85 = afterburner)
    this.rpm = 0.78;
    this.afterburner = 0.0;   // 0..1
    this.speed = 185;         // m/s
    this.mach = 0.54;
    this.altitude = 1450;
    this.verticalSpeed = 0;
    this.gForce = 1.0;
    this.aoa = 2.0;           // degrees
    this.pitch = 0;
    this.roll = 0;
    this.heading = 0;

    // Aircraft systems
    this.gearTarget = 0;      // 0 retracted, 1 extended
    this.flaps = false;
    this.airbrake = false;
    this.onGround = false;
    this.isStalling = false;
    this.justCrossedMach1 = false;
    this._prevMach = 0.54;

    // Reusable vectors
    this._forward = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');

    this.spawnInAir();
  }

  spawnInAir() {
    // Cinematic approach over the Black Sea coastline & Sochi-Adler toward the Caucasus peaks!
    this.position.set(-2200, 1280, 1800);
    this.quaternion.setFromEuler(new THREE.Euler(0.0, -0.82, 0, 'YXZ'));
    this.speed = 215; // ~775 km/h
    this._forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    this.velocity.copy(this._forward).multiplyScalar(this.speed);
    this.angularVel.set(0, 0, 0);
    this.throttle = 0.72;
    this.rpm = 0.78;
    this.gearTarget = 0;
    this.flaps = false;
    this.airbrake = false;
    this.onGround = false;
    this.gForce = 1.0;
  }

  spawnOnRunway() {
    // Exact Sochi-Adler Runway 06 threshold just behind the "06" numerals pointing 062°!
    const distBack = 1335;
    const x = -Math.sin(RUNWAY_HEADING_RAD) * distBack;
    const z = Math.cos(RUNWAY_HEADING_RAD) * distBack;
    this.position.set(x, RUNWAY_ELEVATION + 1.85, z);
    this.quaternion.setFromEuler(new THREE.Euler(0, -RUNWAY_HEADING_RAD, 0, 'YXZ'));
    this.velocity.set(0, 0, 0);
    this.angularVel.set(0, 0, 0);
    this.speed = 0;
    this.throttle = 0.0;
    this.rpm = 0.25;
    this.gearTarget = 1;
    this.flaps = true;
    this.airbrake = false;
    this.onGround = true;
    this.gForce = 1.0;
  }

  update(dt, input) {
    dt = Math.min(dt, 0.05);

    // 1. Throttle & Engine Spool (Tumansky R-25-300)
    if (input.throttleUp) this.throttle = Math.min(1.0, this.throttle + dt * 0.55);
    if (input.throttleDown) this.throttle = Math.max(0.0, this.throttle - dt * 0.55);

    const boostActive = input.afterburnerBoost;
    const effectiveThrottle = boostActive ? 1.0 : this.throttle;
    const targetRpm = 0.24 + effectiveThrottle * 0.76 + (boostActive ? 0.08 : 0);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 2.4);

    const targetAB = effectiveThrottle > 0.84 ? (effectiveThrottle - 0.84) / 0.16 : 0;
    this.afterburner += (targetAB - this.afterburner) * Math.min(1, dt * 5.0);

    // 2. Local Basis Vectors
    this._forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(this.quaternion);

    // 3. Atmosphere (ISA air density & speed of sound vs altitude)
    this.altitude = Math.max(0, this.position.y);
    const airDensity = 1.225 * Math.exp(-this.altitude / 8500);
    const speedOfSound = Math.max(295, 340.3 - this.altitude * 0.004);

    // 4. Control Authority (rock-solid ground steering when on runway — zero unwanted roll/pitch drift!)
    const speedNow = this.velocity.length();
    const authority = THREE.MathUtils.clamp((speedNow - 28) / 115, 0.08, 1.0);
    const highSpeedStiff = THREE.MathUtils.clamp(1.0 - Math.max(0, speedNow - 380) / 700, 0.45, 1.0);

    let pitchRateTarget = 0;
    let rollRateTarget = 0;
    let yawRateTarget = 0;

    if (this.onGround) {
      // On runway: lock roll flat, allow gentle nosewheel steering only when moving, allow pitch rotation above 240 km/h
      const steer = input.yaw || (Math.abs(input.roll) > 0.2 ? input.roll * 0.45 : 0);
      yawRateTarget = steer * THREE.MathUtils.clamp(speedNow / 18, 0, 0.55);
      pitchRateTarget = (speedNow > 68 && input.pitch > 0.1) ? input.pitch * 0.7 : 0;
      rollRateTarget = 0;
    } else {
      pitchRateTarget = input.pitch * 1.45 * authority * highSpeedStiff;
      rollRateTarget = input.roll * 2.85 * authority;
      yawRateTarget = input.yaw * 0.72 * authority;
    }

    const damping = this.onGround ? 8.0 : 5.2;
    this.angularVel.x += (pitchRateTarget - this.angularVel.x) * Math.min(1, dt * damping);
    this.angularVel.y += (yawRateTarget - this.angularVel.y) * Math.min(1, dt * damping);
    this.angularVel.z += (rollRateTarget - this.angularVel.z) * Math.min(1, dt * (damping + 1.8));

    // Apply local rotation
    const dq = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        this.angularVel.x * dt,
        this.angularVel.y * dt,
        this.angularVel.z * dt,
        'YXZ'
      )
    );
    this.quaternion.multiply(dq).normalize();

    // Refresh basis after rotation
    this._forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(this.quaternion);

    // 5. Forces: Thrust, Lift, Drag, Gravity
    const mass = 7800; // kg
    const maxDryThrust = 46000;
    const maxABThrust = 96000;
    const thrustMag = (maxDryThrust * Math.min(1, this.rpm) + (maxABThrust - maxDryThrust) * this.afterburner) * (0.35 + 0.65 * (airDensity / 1.225));

    // Angle of Attack (between velocity vector and nose)
    let aoaRad = 0;
    if (speedNow > 15) {
      const velDir = this.velocity.clone().divideScalar(speedNow);
      const localY = velDir.dot(this._up);
      const localZ = velDir.dot(this._forward);
      aoaRad = Math.atan2(-localY, Math.max(0.1, localZ));
    }
    this.aoa = THREE.MathUtils.radToDeg(aoaRad);

    // Delta-wing lift curve + flaps bonus
    const wingArea = 23.0; // m^2 MiG-21 delta wing
    const q = 0.5 * airDensity * speedNow * speedNow;
    const clBase = (this.flaps ? 0.34 : 0.08) + Math.sin(aoaRad * 2.0) * 1.45;
    const stallFactor = Math.abs(this.aoa) > 26 ? 0.55 : 1.0;
    const liftMag = q * wingArea * clBase * stallFactor;

    // Aerodynamic drag (parasitic + transonic wave + induced + airbrake/gear/flaps)
    let cd = 0.021;
    if (this.gearTarget > 0.5) cd += 0.028;
    if (this.flaps) cd += 0.024;
    if (this.airbrake) cd += 0.062;
    const machNow = speedNow / speedOfSound;
    if (machNow > 0.85 && machNow < 1.2) cd += 0.022 * Math.exp(-Math.pow((machNow - 1.0) / 0.12, 2));
    cd += (aoaRad * aoaRad) * 0.42; // Delta-wing high-alpha induced drag!
    const dragMag = q * wingArea * cd;

    // Sum accelerations
    const accel = new THREE.Vector3();
    accel.addScaledVector(this._forward, thrustMag / mass);
    accel.addScaledVector(this._up, liftMag / mass);

    if (speedNow > 0.5) {
      accel.addScaledVector(this.velocity, -(dragMag / mass) / speedNow);
    }

    // Weathervane stability: naturally align velocity vector slightly toward nose
    if (!this.onGround && speedNow > 25) {
      const targetVel = this._forward.clone().multiplyScalar(speedNow);
      const alignRate = 2.6 * (airDensity / 1.225);
      accel.addScaledVector(targetVel.sub(this.velocity), alignRate);
    }

    // Gravity
    accel.y -= 9.81;

    // G-Force calculation (load factor along aircraft vertical axis)
    const feltAccel = accel.clone();
    feltAccel.y += 9.81;
    const rawG = feltAccel.dot(this._up) / 9.81;
    this.gForce += (THREE.MathUtils.clamp(rawG, -4.5, 10.5) - this.gForce) * Math.min(1, dt * 8);

    // Integrate velocity & position
    this.velocity.addScaledVector(accel, dt);

    // Clamp top speed to MiG-21bis Mach ~2.05 envelope
    const maxSpeed = speedOfSound * 2.08;
    if (this.velocity.length() > maxSpeed) {
      this.velocity.setLength(maxSpeed);
    }

    this.position.addScaledVector(this.velocity, dt);

    // 6. Ground & Runway Interaction
    const groundY = Math.max(0, getTerrainHeight(this.position.x, this.position.z));
    const clearance = this.gearTarget > 0.5 ? 1.82 : 1.15;

    if (this.position.y <= groundY + clearance) {
      this.position.y = groundY + clearance;

      // Check if on Sochi-Adler airport plateau / runway strip
      const onRunway = Math.hypot(this.position.x, this.position.z) < 2200 && groundY >= 20;

      if (onRunway && this.gearTarget > 0.5 && this.velocity.y > -18) {
        this.onGround = true;
        if (this.velocity.y < 0) this.velocity.y = 0;

        // Strictly level wings & nose on runway so aircraft NEVER drifts sideways or tilts!
        this._euler.setFromQuaternion(this.quaternion, 'YXZ');
        this._euler.z = 0;
        if (this._euler.x < 0 || speedNow < 68) this._euler.x = 0;
        this.quaternion.setFromEuler(this._euler);
        this.angularVel.z = 0;

        // Align rolling velocity cleanly with nose + wheel braking
        const fwdSpeed = Math.max(0, this.velocity.dot(this._forward));
        const brakeDecel = this.airbrake ? 22.0 : 1.8;
        const newSpd = Math.max(0, fwdSpeed - brakeDecel * dt);
        this.velocity.copy(this._forward).multiplyScalar(newSpd);

        // Clean takeoff rotation when speed > 70 m/s (~252 km/h) and pulling up!
        if (newSpd > 70 && input.pitch > 0.15) {
          this.onGround = false;
          this.velocity.y += 5.0;
        }
      } else {
        // Soft bounce / safe recovery instead of frustrating freeze
        if (this.position.y <= 1.2) {
          this.position.y = 40;
          this.velocity.y = Math.max(12, this.velocity.y);
        } else {
          this.velocity.y = Math.max(6, Math.abs(this.velocity.y) * 0.35);
          this._euler.setFromQuaternion(this.quaternion, 'YXZ');
          this._euler.x = Math.max(0.15, this._euler.x);
          this.quaternion.setFromEuler(this._euler);
        }
      }
    } else {
      this.onGround = false;
    }

    // 7. Update Telemetry
    this.speed = this.velocity.length();
    this.mach = this.speed / speedOfSound;
    this.justCrossedMach1 = (this._prevMach < 1.0 && this.mach >= 1.0);
    this._prevMach = this.mach;

    this.verticalSpeed = this.velocity.y;
    this.isStalling = !this.onGround && (this.speed < 66 || Math.abs(this.aoa) > 25);

    this._euler.setFromQuaternion(this.quaternion, 'YXZ');
    this.pitch = this._euler.x;
    this.roll = this._euler.z;
    this.heading = (((-THREE.MathUtils.radToDeg(this._euler.y)) % 360) + 360) % 360;
  }
}
