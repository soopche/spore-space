/**
 * Чистая векторная физика полёта по 3D-сфере без полюсных блокировок и срывов курса.
 * Хранит положение на единичной сфере как ортонормированную пару (normal, forward).
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SphericalFlightState {
  normal: Vec3Like; // Единичный вектор от центра планеты к кораблю
  forward: Vec3Like; // Единичный касательный вектор носа корабля
  speed: number; // Текущая угловая скорость (рад/с)
  turnRate: number; // Текущая скорость разворота (рад/с)
  altitude: number; // Высота над поверхностью
}

function dot(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3Like, b: Vec3Like): Vec3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3Like): Vec3Like {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Поворот вектора v вокруг единичной оси axis на угол angle (формула Родрига) */
function rotateAroundAxis(v: Vec3Like, axis: Vec3Like, angle: number): Vec3Like {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kDotV = dot(axis, v);
  const kCrossV = cross(axis, v);
  return {
    x: v.x * c + kCrossV.x * s + axis.x * kDotV * (1 - c),
    y: v.y * c + kCrossV.y * s + axis.y * kDotV * (1 - c),
    z: v.z * c + kCrossV.z * s + axis.z * kDotV * (1 - c),
  };
}

export function createInitialFlightState(lat = 0.25, lon = 0.4, altitude = 5.0): SphericalFlightState {
  const cosLat = Math.cos(lat);
  const normal = normalize({
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: cosLat * Math.sin(lon),
  });
  const worldNorth = { x: 0, y: 1, z: 0 };
  // Касательный вектор на север
  const proj = dot(worldNorth, normal);
  const forward = normalize({
    x: worldNorth.x - normal.x * proj,
    y: worldNorth.y - normal.y * proj,
    z: worldNorth.z - normal.z * proj,
  });
  return {
    normal,
    forward,
    speed: 0,
    turnRate: 0,
    altitude,
  };
}

export interface FlightInput {
  throttle: number; // -1..+1 (W/S)
  turn: number; // -1 (вправо D) .. +1 (влево A)
  altDelta: number; // -1..+1 (Q/E)
  maxAngularSpeed: number; // рад/с
  maxTurnSpeed: number; // рад/с
  dt: number;
}

/**
 * Шаг движения корабля по сфере:
 * - поворот вокруг нормали сферы (A/D) всегда поворачивает нос корабля точно влево/вправо;
 * - движение вперёд/назад (W/S) всегда вращает (normal, forward) вокруг локальной правой оси,
 *   поэтому корабль всегда летит строго туда, куда смотрит нос — даже через полюса!
 */
export function stepSphericalFlight(
  state: SphericalFlightState,
  input: FlightInput,
): SphericalFlightState {
  const dt = Math.min(Math.max(input.dt, 0.001), 0.05);
  const accelAlpha = 1 - Math.exp(-8.5 * dt);
  const turnAlpha = 1 - Math.exp(-10 * dt);

  const targetSpeed = input.throttle * input.maxAngularSpeed;
  const speed = state.speed + (targetSpeed - state.speed) * accelAlpha;

  const targetTurn = input.turn * input.maxTurnSpeed;
  const turnRate = state.turnRate + (targetTurn - state.turnRate) * turnAlpha;

  let normal = normalize(state.normal);
  let forward = state.forward;

  // 1. Поворот курса (вокруг локального верха normal)
  if (Math.abs(turnRate) > 1e-5) {
    forward = rotateAroundAxis(forward, normal, turnRate * dt);
  }

  // Ортонормализация forward относительно normal
  const fDotN = dot(forward, normal);
  forward = normalize({
    x: forward.x - normal.x * fDotN,
    y: forward.y - normal.y * fDotN,
    z: forward.z - normal.z * fDotN,
  });

  // 2. Движение вперёд/назад по дуге большого круга
  // Ось вращения = normal × forward (левая ось); положительный угол поворачивает normal в сторону forward!
  if (Math.abs(speed) > 1e-5) {
    const pitchAxis = normalize(cross(normal, forward));
    const arcAngle = speed * dt;
    normal = normalize(rotateAroundAxis(normal, pitchAxis, arcAngle));
    forward = rotateAroundAxis(forward, pitchAxis, arcAngle);
    const fDotN2 = dot(forward, normal);
    forward = normalize({
      x: forward.x - normal.x * fDotN2,
      y: forward.y - normal.y * fDotN2,
      z: forward.z - normal.z * fDotN2,
    });
  }

  const altitude = Math.max(2.6, Math.min(9.5, state.altitude + input.altDelta * 5.0 * dt));

  return {
    normal,
    forward,
    speed,
    turnRate,
    altitude,
  };
}

/** Переводит нормаль сферы обратно в (lat, lon) для привязки POI/колоний */
export function normalToLatLon(normal: Vec3Like): { lat: number; lon: number } {
  const n = normalize(normal);
  const lat = Math.asin(Math.max(-1, Math.min(1, n.y)));
  const lon = Math.atan2(n.z, n.x);
  return { lat, lon };
}
