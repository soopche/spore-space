/**
 * Чистая логика орбитального боя, патрулирования кораблей рас и обстрела ПВО с поверхности.
 * Ключевой инвариант: вражеские корабли всегда летают на орбитальной высоте игрока
 * и заходят в атаку ПЕРЕД камерой на одном уровне с игроком (а не под поверхностью планеты).
 */

import type { PlanetData, PlanetSizeClass } from './spaceContract';
import type { Vec3Like } from './flightPhysics';
import { getLaserSpec } from './spaceEconomy';
import type { SpaceFactionId } from './spaceFactions';

export interface PlanetFlightProfile {
  sizeClass: PlanetSizeClass;
  sizeLabel: string;
  flightRadius: number;
  minAlt: number;
  maxAlt: number;
  defaultAlt: number;
  camBack: number;
  camUp: number;
  baseLinearSpeed: number; // ед/с вдоль поверхности сферы
  enemyOrbitAlt: number;
  turretRange: number;
  aaFireInterval: number;
}

export function getPlanetFlightProfile(
  sizeClass: PlanetSizeClass | undefined,
  flightRadiusRaw?: number,
): PlanetFlightProfile {
  const cls: PlanetSizeClass = sizeClass || 'medium';
  if (cls === 'small') {
    const r = flightRadiusRaw && flightRadiusRaw > 10 ? flightRadiusRaw : 20;
    return {
      sizeClass: 'small',
      sizeLabel: 'Малая / Луна',
      flightRadius: r,
      minAlt: 2.8,
      maxAlt: 12.5,
      defaultAlt: 5.8,
      camBack: 9.8,
      camUp: 4.5,
      baseLinearSpeed: 10.5,
      enemyOrbitAlt: 5.8,
      turretRange: 28,
      aaFireInterval: 2.8,
    };
  }
  if (cls === 'giant') {
    const r = flightRadiusRaw && flightRadiusRaw > 50 ? flightRadiusRaw : 80;
    return {
      sizeClass: 'giant',
      sizeLabel: 'Гигантская планета',
      flightRadius: r,
      minAlt: 4.5,
      maxAlt: 28.0,
      defaultAlt: 11.0,
      camBack: 14.0,
      camUp: 6.4,
      baseLinearSpeed: 23.0,
      enemyOrbitAlt: 11.0,
      turretRange: 52,
      aaFireInterval: 2.1,
    };
  }
  const r = flightRadiusRaw && flightRadiusRaw > 25 ? flightRadiusRaw : 40;
  return {
    sizeClass: 'medium',
    sizeLabel: 'Средняя планета',
    flightRadius: r,
    minAlt: 3.4,
    maxAlt: 18.0,
    defaultAlt: 7.6,
    camBack: 11.4,
    camUp: 5.2,
    baseLinearSpeed: 14.5,
    enemyOrbitAlt: 7.6,
    turretRange: 38,
    aaFireInterval: 2.4,
  };
}

export interface OrbitalEnemyShip {
  id: string;
  name: string;
  factionId: SpaceFactionId | null;
  pos: Vec3Like;
  vel: Vec3Like;
  forward: Vec3Like;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  orbitPhase: number;
  slotAngle: number; // Смещение в боевом построении перед игроком
  preferredDist: number; // Дистанция боя перед носом игрока
  alive: boolean;
}

export interface CombatProjectile {
  id: string;
  from: 'player' | 'enemy_ship' | 'surface_aa';
  pos: Vec3Like;
  vel: Vec3Like;
  damage: number;
  color: string;
  radius: number;
  ttl: number;
}

export interface PlayerVitalsState {
  shield: number;
  maxShield: number;
  hullHp: number;
  maxHullHp: number;
  timeSinceHit: number;
}

function vAdd(a: Vec3Like, b: Vec3Like): Vec3Like {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function vSub(a: Vec3Like, b: Vec3Like): Vec3Like {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vScale(a: Vec3Like, s: number): Vec3Like {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function vDot(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function vCross(a: Vec3Like, b: Vec3Like): Vec3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vLen(a: Vec3Like): number {
  return Math.hypot(a.x, a.y, a.z);
}

function vNorm(a: Vec3Like): Vec3Like {
  const len = vLen(a);
  if (len < 1e-7) return { x: 0, y: 1, z: 0 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

/** Определяет количество патрульных кораблей на орбите по размеру и населённости планеты */
export function getOrbitalShipCountForPlanet(planet: PlanetData): number {
  if (planet.owner === 'player' || planet.owner === 'wild' || !planet.factionId) {
    return 0;
  }
  const baseSeed = Math.abs(planet.seed || 1);
  if (planet.sizeClass === 'small') {
    return 1 + (baseSeed % 2); // 1..2
  }
  if (planet.sizeClass === 'giant') {
    return 5 + (baseSeed % 4); // 5..8
  }
  return 2 + (baseSeed % 3); // 2..4
}

/**
 * Создаёт эскадрилью орбитальных кораблей расы строго НА ОРБИТАЛЬНОЙ ВЫСОТЕ игрока
 * и в видимом секторе перед ним (никакого спавна под поверхностью планеты!).
 */
export function spawnOrbitalShipsForPlanet(
  planet: PlanetData,
  playerNormal: Vec3Like,
  playerForward: Vec3Like,
  playerAltitude: number,
  raceShortName: string,
): OrbitalEnemyShip[] {
  const count = getOrbitalShipCountForPlanet(planet);
  if (count <= 0) return [];

  const profile = getPlanetFlightProfile(planet.sizeClass, planet.flightRadius);
  const orbitR = profile.flightRadius + Math.max(profile.minAlt + 1.2, playerAltitude);
  const up = vNorm(playerNormal);
  const fwd = vNorm(playerForward);
  const right = vNorm(vCross(up, fwd));

  const ships: OrbitalEnemyShip[] = [];
  const isKron = planet.factionId === 'kron';
  const baseHp = (isKron ? 155 : 105) + planet.difficulty * 28;

  for (let i = 0; i < count; i++) {
    const spread = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.35;
    const forwardDist = 17 + (i % 3) * 6.5;
    const sideOffset = Math.sin(spread) * (10 + (i % 2) * 5);
    const altOffset = ((i % 3) - 1) * 1.1;

    // Точка на орбитальной оболочке строго впереди игрока и на его высоте
    const rough = vAdd(
      vScale(up, orbitR + altOffset),
      vAdd(vScale(fwd, forwardDist), vScale(right, sideOffset)),
    );
    const pos = vScale(vNorm(rough), orbitR + altOffset);
    const toPlayer = vNorm(vSub(vScale(up, orbitR), pos));

    ships.push({
      id: `${planet.id}-orbship-${i}`,
      name: `${raceShortName} · Перехватчик #${i + 1}`,
      factionId: planet.factionId ?? null,
      pos,
      vel: { x: 0, y: 0, z: 0 },
      forward: toPlayer,
      hp: baseHp,
      maxHp: baseHp,
      fireCooldown: 1.2 + i * 0.45,
      orbitPhase: i * 1.35,
      slotAngle: spread,
      preferredDist: 16 + (i % 3) * 5,
      alive: true,
    });
  }

  return ships;
}

/**
 * Шаг ИИ орбитальных кораблей:
 * - При войне: активно выходят на орбитальную высоту игрока ПРЯМО ПЕРЕД ним и ведут воздушный бой!
 * - При мире/союзе: плавно патрулируют орбиту на орбитальной высоте.
 */
export function stepOrbitalShips(
  ships: OrbitalEnemyShip[],
  playerNormal: Vec3Like,
  playerForward: Vec3Like,
  playerAltitude: number,
  profile: PlanetFlightProfile,
  isHostile: boolean,
  elapsed: number,
  dt: number,
): { nextShips: OrbitalEnemyShip[]; newProjectiles: CombatProjectile[] } {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
  const up = vNorm(playerNormal);
  const fwd = vNorm(playerForward);
  const right = vNorm(vCross(up, fwd));
  const playerOrbitR = profile.flightRadius + playerAltitude;
  const playerPos = vScale(up, playerOrbitR);

  const newProjectiles: CombatProjectile[] = [];
  const nextShips: OrbitalEnemyShip[] = [];

  for (let idx = 0; idx < ships.length; idx++) {
    const ship = ships[idx];
    if (!ship.alive) continue;

    // Желаемая орбитальная высота: строго вровень с игроком (безопасно выше поверхности!)
    const desiredAlt = Math.max(
      profile.minAlt + 1.0,
      Math.min(profile.maxAlt - 0.5, playerAltitude + Math.sin(elapsed * 1.4 + ship.orbitPhase) * 1.2),
    );
    const targetOrbitR = profile.flightRadius + desiredAlt;

    let desiredPos: Vec3Like;
    if (isHostile) {
      // Точка перехвата ПЕРЕД носом игрока (в видимом конусе перед камерой!)
      const weave = Math.sin(elapsed * 1.15 + ship.orbitPhase) * 7.5;
      const forwardLead = ship.preferredDist + Math.cos(elapsed * 0.8 + ship.orbitPhase) * 3.5;
      const lateral = Math.sin(ship.slotAngle) * 11 + weave;
      const candidate = vAdd(
        playerPos,
        vAdd(vScale(fwd, forwardLead), vScale(right, lateral)),
      );
      desiredPos = vScale(vNorm(candidate), targetOrbitR);
    } else {
      // Мирный патруль по орбите вокруг видимой зоны над планетой
      const angle = elapsed * 0.32 + ship.orbitPhase;
      const patrolR = 16 + (idx % 3) * 5;
      const candidate = vAdd(
        playerPos,
        vAdd(vScale(fwd, Math.cos(angle) * patrolR + 8), vScale(right, Math.sin(angle) * patrolR)),
      );
      desiredPos = vScale(vNorm(candidate), targetOrbitR);
    }

    const toTarget = vSub(desiredPos, ship.pos);
    const distToTarget = vLen(toTarget);
    const maxSpeed = isHostile ? profile.baseLinearSpeed * 1.38 : profile.baseLinearSpeed * 0.85;
    const desiredVel =
      distToTarget > 0.2
        ? vScale(vNorm(toTarget), Math.min(maxSpeed, distToTarget * 2.4))
        : { x: 0, y: 0, z: 0 };

    const steerAlpha = 1 - Math.exp(-4.5 * safeDt);
    const nextVel: Vec3Like = {
      x: ship.vel.x + (desiredVel.x - ship.vel.x) * steerAlpha,
      y: ship.vel.y + (desiredVel.y - ship.vel.y) * steerAlpha,
      z: ship.vel.z + (desiredVel.z - ship.vel.z) * steerAlpha,
    };

    const rawNextPos = vAdd(ship.pos, vScale(nextVel, safeDt));
    // Привязываем к безопасной орбитальной высоте — корабль НИКОГДА не проваливается в планету!
    const currentR = vLen(rawNextPos);
    const clampedR = Math.max(
      profile.flightRadius + profile.minAlt + 0.8,
      currentR + (targetOrbitR - currentR) * (1 - Math.exp(-5 * safeDt)),
    );
    const nextPos = vScale(vNorm(rawNextPos), clampedR);

    // Ориентация носа: в бою смотрит на игрока, в мире — по направлению полёта
    const lookDir = isHostile
      ? vNorm(vSub(playerPos, nextPos))
      : vLen(nextVel) > 0.3
        ? vNorm(nextVel)
        : ship.forward;

    let nextCooldown = ship.fireCooldown - safeDt;
    if (isHostile && nextCooldown <= 0) {
      const distToPlayer = vLen(vSub(playerPos, nextPos));
      if (distToPlayer < profile.turretRange * 1.35) {
        const aimDir = vNorm(vSub(playerPos, nextPos));
        const boltSpeed = 34 + (profile.sizeClass === 'giant' ? 8 : 0);
        newProjectiles.push({
          id: `ep_${ship.id}_${Math.round(elapsed * 1000)}`,
          from: 'enemy_ship',
          pos: vAdd(nextPos, vScale(aimDir, 1.4)),
          vel: vScale(aimDir, boltSpeed),
          damage: ship.factionId === 'kron' ? 16 : 11,
          color: '#FF595E',
          radius: 0.45,
          ttl: 2.8,
        });
        nextCooldown = ship.factionId === 'kron' ? 1.45 : 1.9;
      } else {
        nextCooldown = 0.5;
      }
    }

    nextShips.push({
      ...ship,
      pos: nextPos,
      vel: nextVel,
      forward: lookDir,
      fireCooldown: nextCooldown,
    });
  }

  return { nextShips, newProjectiles };
}

/** Создаёт выстрел ПВО-башни снизу вверх с поверхности планеты по кораблю игрока */
export function createSurfaceAAProjectile(
  id: string,
  originSurfacePos: Vec3Like,
  playerPos: Vec3Like,
  damage: number,
  color = '#FF9F1C',
): CombatProjectile {
  const dir = vNorm(vSub(playerPos, originSurfacePos));
  const boltSpeed = 24;
  return {
    id,
    from: 'surface_aa',
    pos: vAdd(originSurfacePos, vScale(dir, 1.1)),
    vel: vScale(dir, boltSpeed),
    damage,
    color,
    radius: 0.52,
    ttl: 3.2,
  };
}

/** Создаёт выстрел лазера игрока точно из пушек в 3D-точку под курсором */
export function createPlayerLaserProjectile(
  id: string,
  muzzlePos: Vec3Like,
  aimTargetPos: Vec3Like,
  baseWeaponPower: number,
  laserLevel: number,
): CombatProjectile {
  const spec = getLaserSpec(laserLevel);
  const dir = vNorm(vSub(aimTargetPos, muzzlePos));
  const boltSpeed = 95 + laserLevel * 12;
  const damage = Math.max(18, Math.round(baseWeaponPower * 0.65 * spec.damageMult));
  return {
    id,
    from: 'player',
    pos: muzzlePos,
    vel: vScale(dir, boltSpeed),
    damage,
    color: spec.beamColor,
    radius: spec.beamThickness * 2.2,
    ttl: spec.range / boltSpeed,
  };
}

/** Применяет урон к щиту игрока, излишек — к прочности корпуса */
export function applyDamageToPlayerVitals(
  vitals: PlayerVitalsState,
  damage: number,
): { nextVitals: PlayerVitalsState; destroyed: boolean } {
  const dmg = Math.max(0, damage);
  let shield = vitals.shield;
  let hullHp = vitals.hullHp;

  if (shield >= dmg) {
    shield -= dmg;
  } else {
    const overflow = dmg - shield;
    shield = 0;
    hullHp = Math.max(0, hullHp - overflow);
  }

  return {
    nextVitals: {
      ...vitals,
      shield: Number(shield.toFixed(1)),
      hullHp: Number(hullHp.toFixed(1)),
      timeSinceHit: 0,
    },
    destroyed: hullHp <= 0,
  };
}

/** Регенерация энергощита вне боя (через 4.5с без попаданий) */
export function tickPlayerVitalsRegen(
  vitals: PlayerVitalsState,
  dt: number,
): PlayerVitalsState {
  const timeSinceHit = vitals.timeSinceHit + dt;
  if (timeSinceHit < 4.5 || vitals.shield >= vitals.maxShield) {
    return { ...vitals, timeSinceHit };
  }
  const regenRate = Math.max(12, vitals.maxShield * 0.12);
  return {
    ...vitals,
    timeSinceHit,
    shield: Math.min(vitals.maxShield, Number((vitals.shield + regenRate * dt).toFixed(1))),
  };
}

/** Проверка попадания снаряда в сферический хитбокс (отрезок prevPos -> nextPos) */
export function segmentHitsSphere(
  a: Vec3Like,
  b: Vec3Like,
  center: Vec3Like,
  radius: number,
): boolean {
  const ab = vSub(b, a);
  const abLenSq = vDot(ab, ab);
  if (abLenSq < 1e-8) {
    return vLen(vSub(a, center)) <= radius;
  }
  const t = Math.max(0, Math.min(1, vDot(vSub(center, a), ab) / abLenSq));
  const closest = vAdd(a, vScale(ab, t));
  return vLen(vSub(closest, center)) <= radius;
}
