/**
 * Чистая векторная физика полёта по 3D-сфере без полюсных блокировок и срывов курса.
 * Поддерживает:
 * - WASD: полёт вперёд/назад и стрейф влево/вправо вдоль поверхности сферы относительно камеры;
 * - Пробел (Space) / Z: плавный подъём и снижение над планетой с безопасными границами;
 * - Shift: форсаж (ускорение), зависящий от уровня Ускорителей;
 * - Поворот курса стрелками / мышью без потери ориентации даже над полюсами.
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SphericalFlightState {
  normal: Vec3Like; // Единичный вектор от центра планеты к кораблю
  forward: Vec3Like; // Единичный касательный вектор носа корабля
  speed: number; // Текущая продольная угловая скорость (рад/с)
  strafeSpeed: number; // Текущая боковая угловая скорость стрейфа (рад/с)
  turnRate: number; // Текущая скорость разворота курса (рад/с)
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

export function createInitialFlightState(
  lat = 0.25,
  lon = 0.4,
  altitude = 7.6,
): SphericalFlightState {
  const cosLat = Math.cos(lat);
  const normal = normalize({
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: cosLat * Math.sin(lon),
  });
  const worldNorth = { x: 0, y: 1, z: 0 };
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
    strafeSpeed: 0,
    turnRate: 0,
    altitude,
  };
}

export interface FlightInput {
  throttle: number; // -1..+1 (W/S)
  strafe?: number; // -1 (влево A) .. +1 (вправо D)
  turn: number; // -1 (вправо) .. +1 (влево)
  altDelta: number; // -1 (снижение Z) .. +1 (подъём Space)
  maxAngularSpeed: number; // рад/с (масштабируется к радиусу планеты)
  maxTurnSpeed: number; // рад/с
  boostMultiplier?: number; // >= 1 (при зажатом Shift и наличии энергии форсажа)
  minAltitude?: number; // безопасный нижний предел над сферой
  maxAltitude?: number; // верхний орбитальный предел
  altSpeed?: number; // скорость подъёма/снижения (ед/с)
  dt: number;
}

/**
 * Шаг движения корабля по сфере:
 * - поворот вокруг нормали сферы (стрелки / ПКМ) плавно поворачивает курс влево/вправо;
 * - движение вперёд/назад (W/S) вращает (normal, forward) вокруг локальной левой оси;
 * - стрейф влево/вправо (A/D) вращает normal вокруг оси forward (движение по касательной вбок);
 * - Space / Z плавно меняют высоту орбиты в безопасных пределах [minAltitude, maxAltitude].
 */
export function stepSphericalFlight(
  state: SphericalFlightState,
  input: FlightInput,
): SphericalFlightState {
  const dt = Math.min(Math.max(input.dt, 0.001), 0.05);
  const boostMult = Math.max(1.0, input.boostMultiplier ?? 1.0);
  const accelAlpha = 1 - Math.exp(-9.0 * dt);
  const turnAlpha = 1 - Math.exp(-11.0 * dt);

  const rawThrottle = input.throttle || 0;
  const rawStrafe = input.strafe || 0;
  // Нормализуем диагональ W+D чтобы корабль не ускорялся сверх лимита по диагонали
  const planarLen = Math.hypot(rawThrottle, rawStrafe);
  const normThrottle = planarLen > 1 ? rawThrottle / planarLen : rawThrottle;
  const normStrafe = planarLen > 1 ? rawStrafe / planarLen : rawStrafe;

  const targetSpeed = normThrottle * input.maxAngularSpeed * boostMult;
  const speed = state.speed + (targetSpeed - state.speed) * accelAlpha;

  const targetStrafe = normStrafe * input.maxAngularSpeed * 0.88 * boostMult;
  const prevStrafe = state.strafeSpeed ?? 0;
  const strafeSpeed = prevStrafe + (targetStrafe - prevStrafe) * accelAlpha;

  const targetTurn = (input.turn || 0) * input.maxTurnSpeed;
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

  // 2. Движение вперёд/назад по дуге большого круга (W/S)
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

  // 3. Стрейф влево/вправо вдоль поверхности сферы (A/D)
  // Ось вращения = forward; положительный угол поворачивает normal к right = forward × normal!
  if (Math.abs(strafeSpeed) > 1e-5) {
    const strafeAngle = strafeSpeed * dt;
    normal = normalize(rotateAroundAxis(normal, forward, strafeAngle));
    const fDotN3 = dot(forward, normal);
    forward = normalize({
      x: forward.x - normal.x * fDotN3,
      y: forward.y - normal.y * fDotN3,
      z: forward.z - normal.z * fDotN3,
    });
  }

  const minAlt = input.minAltitude ?? 2.6;
  const maxAlt = input.maxAltitude ?? 18.0;
  const altSpeed = input.altSpeed ?? 7.0;
  const altitude = Math.max(minAlt, Math.min(maxAlt, state.altitude + input.altDelta * altSpeed * dt));

  return {
    normal,
    forward,
    speed,
    strafeSpeed,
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
