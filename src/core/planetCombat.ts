/**
 * Чистая логика орбитального боя:
 * - Волны перехвата (взлёт снизу с поверхности планеты на орбиту перед игроком):
 *   Волна 1: 2, Волна 2: 3, Волна 3: 4, Волна 4: 5, Волна 5: 6 кораблей.
 * - 3 класса вражеских кораблей: Малый истребитель (fighter), Крейсер 2.2x (cruiser), Босс-флагман (boss).
 * - Тяжёлые ракеты крейсеров и боссов (уклонение Shift/Space/Z).
 * - Механика энергощита Главной Цитадели, пока живы ПВО-башни периметра.
 */

import type { PlanetData, PlanetSizeClass } from './spaceContract';
import type { Vec3Like } from './flightPhysics';
import { getLaserSpec, getMissileSpec } from './spaceEconomy';
import type { SpaceFactionId } from './spaceFactions';

export type EnemyShipClass = 'fighter' | 'cruiser' | 'boss';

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
  shipClass: EnemyShipClass;
  factionId: SpaceFactionId | null;
  pos: Vec3Like;
  vel: Vec3Like;
  forward: Vec3Like;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  fireCooldown: number;
  missileCooldown?: number;
  orbitPhase: number;
  slotAngle: number;
  preferredDist: number;
  isBoss?: boolean;
  waveNumber?: number;
  /** Прогресс взлёта с поверхности планеты (0..1; 1 = на боевой орбите) */
  launchProgress: number;
  launchStartPos?: Vec3Like;
  /** Оставшееся время оглушения от ракеты игрока (секунды, до 1.0с) */
  stunTimer?: number;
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
  isMissile?: boolean;
  isHeavyRocket?: boolean;
  isNeutralTowerShot?: boolean;
  isEliteOrb?: boolean;
  blastRadius?: number;
  stunDurationSec?: number;
  targetId?: string | null;
}

export interface OrbitalWaveState {
  currentWave: number; // 1..totalWaves
  totalWaves: number;
  bossActive: boolean;
  bossDefeated: boolean;
  nextWaveTimer: number;
  bannerText: string | null;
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

/** Количество волн на планете по её размеру и силе (малая: 2-3, средняя: 3-4, гигант/Крон: 4-5) */
export function getTotalWavesForPlanet(planet: PlanetData): number {
  if (planet.owner === 'player' || planet.owner === 'wild' || !planet.factionId) return 0;
  const isKron = planet.factionId === 'kron';
  if (planet.sizeClass === 'giant' || isKron) {
    return planet.sizeClass === 'giant' && (isKron || planet.difficulty >= 4) ? 5 : 4;
  }
  if (planet.sizeClass === 'small') {
    return planet.difficulty >= 3 ? 3 : 2;
  }
  return planet.difficulty >= 3 ? 4 : 3;
}

/** Эскалация числа кораблей по номеру волны: Волна 1 -> 2, Волна 2 -> 3, Волна 3 -> 4, Волна 4 -> 5, Волна 5 -> 6 */
export function getWaveShipCount(waveNumber: number): number {
  const w = Math.max(1, Math.floor(waveNumber || 1));
  return Math.min(6, w + 1);
}

/** Присутствует ли Босс-корабль сразу на орбите (столицы / Империя Крон / высокая сложность) */
export function shouldSpawnBossImmediately(planet: PlanetData): boolean {
  if (planet.owner === 'player' || planet.owner === 'wild' || !planet.factionId) return false;
  if (planet.factionId === 'kron') return true;
  return planet.difficulty >= 4 && planet.sizeClass !== 'small';
}

/**
 * Множитель урона по Главной Базе-Городу (Цитадели):
 * Пока жива хотя бы одна ПВО-башня периметра, щит поглощает 85% урона (0.15x).
 */
export function computeCityBaseDamageMultiplier(aliveAaTurretsCount: number): number {
  return aliveAaTurretsCount > 0 ? 0.15 : 1.0;
}

/** Применяет урон (и опциональное оглушение) к вражескому кораблю (сначала по щиту, затем по корпусу) */
export function applyDamageToEnemyShip(
  ship: OrbitalEnemyShip,
  damage: number,
  stunDurationSec = 0,
): { nextShip: OrbitalEnemyShip; destroyed: boolean } {
  const dmg = Math.max(0, damage);
  let shield = ship.shield || 0;
  let hp = ship.hp;

  if (shield >= dmg) {
    shield -= dmg;
  } else {
    const overflow = dmg - shield;
    shield = 0;
    hp = Math.max(0, hp - overflow);
  }

  const alive = hp > 0;
  const nextStun =
    alive && stunDurationSec > 0
      ? Math.max(ship.stunTimer ?? 0, stunDurationSec)
      : ship.stunTimer ?? 0;

  return {
    nextShip: {
      ...ship,
      shield: Math.round(shield),
      hp: Math.round(hp),
      stunTimer: Number(nextStun.toFixed(3)),
      alive,
    },
    destroyed: !alive,
  };
}

/** Определяет базовое число кораблей на орбите (совместимость со старыми ссылками) */
export function getOrbitalShipCountForPlanet(planet: PlanetData): number {
  if (planet.owner === 'player' || planet.owner === 'wild' || !planet.factionId) {
    return 0;
  }
  return getWaveShipCount(1);
}

/** Создаёт эскадрилью 1-й волны (обратная совместимость) */
export function spawnOrbitalShipsForPlanet(
  planet: PlanetData,
  playerNormal: Vec3Like,
  playerForward: Vec3Like,
  playerAltitude: number,
  raceShortName: string,
): OrbitalEnemyShip[] {
  const total = getTotalWavesForPlanet(planet);
  return spawnWaveShipsForPlanet(
    planet,
    1,
    total,
    playerNormal,
    playerForward,
    playerAltitude,
    raceShortName,
    { spawnOnOrbit: true },
  );
}

export interface SpawnWaveOptions {
  /** Сразу на орбите (без анимации взлёта с поверхности) */
  spawnOnOrbit?: boolean;
  /** Принудительно включить Босса в волну (например из Dev-кнопки) */
  forceBoss?: boolean;
  /** Не спавнить Босса повторно, если он уже был уничтожен */
  bossAlreadyDefeated?: boolean;
}

/**
 * Генерирует волну орбитальных кораблей (2, 3, 4, 5, 6 кораблей):
 * - Корабли взлетают с поверхности планеты на орбиту прямо перед игроком (`launchProgress: 0 -> 1`).
 * - Волна 2+ включает тяжёлые Крейсеры (`cruiser`, 2.2x размер, щит + тяжёлые ракеты).
 * - Финальная волна (или сразу на орбите у Крон / столиц) включает Босса-флагмана (`boss`).
 */
export function spawnWaveShipsForPlanet(
  planet: PlanetData,
  waveNumber: number,
  totalWavesOrNormal: number | Vec3Like,
  playerNormalOrForward: Vec3Like,
  playerForwardOrAlt: Vec3Like | number,
  playerAltitudeOrName: number | string,
  raceShortNameMaybe?: string,
  options?: SpawnWaveOptions,
): OrbitalEnemyShip[] {
  // Поддержка старой 6-аргументной сигнатуры (planet, wave, normal, forward, alt, raceName)
  let totalWaves: number;
  let playerNormal: Vec3Like;
  let playerForward: Vec3Like;
  let playerAltitude: number;
  let raceShortName: string;

  if (typeof totalWavesOrNormal === 'number') {
    totalWaves = Math.max(1, totalWavesOrNormal);
    playerNormal = playerNormalOrForward;
    playerForward = playerForwardOrAlt as Vec3Like;
    playerAltitude = playerAltitudeOrName as number;
    raceShortName = raceShortNameMaybe || 'Флот';
  } else {
    totalWaves = Math.max(3, getTotalWavesForPlanet(planet));
    playerNormal = totalWavesOrNormal;
    playerForward = playerNormalOrForward;
    playerAltitude = playerForwardOrAlt as number;
    raceShortName = playerAltitudeOrName as string;
  }

  if (planet.owner === 'player' || planet.owner === 'wild' || !planet.factionId) {
    return [];
  }

  const profile = getPlanetFlightProfile(planet.sizeClass, planet.flightRadius);
  const orbitR = profile.flightRadius + Math.max(profile.minAlt + 1.5, playerAltitude);
  const surfaceLaunchR = profile.flightRadius + 0.85;
  const up = vNorm(playerNormal);
  const fwd = vNorm(playerForward);
  const right = vNorm(vCross(up, fwd));

  const ships: OrbitalEnemyShip[] = [];
  const isKron = planet.factionId === 'kron';
  const count = getWaveShipCount(waveNumber); // 2, 3, 4, 5, 6

  const includeBoss =
    !options?.bossAlreadyDefeated &&
    (Boolean(options?.forceBoss) ||
      (waveNumber === 1 && shouldSpawnBossImmediately(planet)) ||
      (waveNumber >= totalWaves && (planet.sizeClass !== 'small' || isKron || totalWaves >= 3)));

  // 1) Босс-корабль / Флагман (если положен в этой волне или сразу на орбите)
  if (includeBoss) {
    const bossForward = 25;
    const bossRough = vAdd(vScale(up, orbitR + 1.8), vScale(fwd, bossForward));
    const bossDir = vNorm(bossRough);
    const bossOrbitPos = vScale(bossDir, orbitR + 1.8);
    const bossStartPos = vScale(bossDir, surfaceLaunchR);
    const bossOnOrbit = Boolean(options?.spawnOnOrbit) || (waveNumber === 1 && shouldSpawnBossImmediately(planet));
    const bossHp = (isKron ? 1050 : 820) + planet.difficulty * 195;
    const bossShield = Math.round(bossHp * 0.45);

    ships.push({
      id: `${planet.id}-boss-w${waveNumber}`,
      name: `БОСС-КОРАБЛЬ · Флагман ${raceShortName}`,
      shipClass: 'boss',
      factionId: planet.factionId,
      pos: bossOnOrbit ? bossOrbitPos : bossStartPos,
      vel: { x: 0, y: 0, z: 0 },
      forward: vNorm(vSub(vScale(up, orbitR), bossOrbitPos)),
      hp: bossHp,
      maxHp: bossHp,
      shield: bossShield,
      maxShield: bossShield,
      fireCooldown: 1.25,
      missileCooldown: 3.1,
      orbitPhase: 0,
      slotAngle: 0,
      preferredDist: 24,
      isBoss: true,
      waveNumber,
      launchProgress: bossOnOrbit ? 1 : 0,
      launchStartPos: bossStartPos,
      alive: true,
    });
  }

  // 2) Определение числа Крейсеров в волне (с Волны 2+: 1 крейсер, с Волны 4+: 2 крейсера)
  const cruiserCount =
    waveNumber >= 4 ? Math.min(2, Math.max(1, count - 2)) : waveNumber >= 2 ? 1 : 0;

  const fighterHp = Math.round(
    ((isKron ? 135 : 95) + planet.difficulty * 22) * (1 + (waveNumber - 1) * 0.16),
  );
  const cruiserHp = Math.round(
    ((isKron ? 360 : 280) + planet.difficulty * 55) * (1 + (waveNumber - 1) * 0.14),
  );
  const cruiserShield = Math.round(cruiserHp * 0.55);

  for (let i = 0; i < count; i++) {
    const isCruiser = i < cruiserCount;
    const shipClass: EnemyShipClass = isCruiser ? 'cruiser' : 'fighter';
    const spread = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.65;
    const forwardDist = (isCruiser ? 21.5 : 16.5) + (i % 3) * 4.8;
    const sideOffset = Math.sin(spread) * (12 + (i % 2) * 5.2);
    const altOffset = isCruiser ? 1.2 : ((i % 3) - 1) * 1.1;

    const rough = vAdd(
      vScale(up, orbitR + altOffset),
      vAdd(vScale(fwd, forwardDist), vScale(right, sideOffset)),
    );
    const radialDir = vNorm(rough);
    const orbitPos = vScale(radialDir, orbitR + altOffset);
    const launchStartPos = vScale(radialDir, surfaceLaunchR);
    const startOnOrbit = Boolean(options?.spawnOnOrbit);

    ships.push({
      id: `${planet.id}-w${waveNumber}-${shipClass}-${i}`,
      name: isCruiser
        ? `${raceShortName} · Крейсер #${i + 1}`
        : `${raceShortName} · Истребитель #${i + 1}`,
      shipClass,
      factionId: planet.factionId,
      pos: startOnOrbit ? orbitPos : launchStartPos,
      vel: { x: 0, y: 0, z: 0 },
      forward: vNorm(vSub(vScale(up, orbitR), orbitPos)),
      hp: isCruiser ? cruiserHp : fighterHp,
      maxHp: isCruiser ? cruiserHp : fighterHp,
      shield: isCruiser ? cruiserShield : 0,
      maxShield: isCruiser ? cruiserShield : 0,
      fireCooldown: 1.25 + i * 0.35,
      missileCooldown: isCruiser ? 3.4 + i * 0.9 : undefined,
      orbitPhase: i * 1.35 + waveNumber,
      slotAngle: spread,
      preferredDist: isCruiser ? 21 : 15.5 + (i % 3) * 4,
      isBoss: false,
      waveNumber,
      launchProgress: startOnOrbit ? 1 : 0,
      launchStartPos,
      alive: true,
    });
  }

  return ships;
}

/**
 * Шаг ИИ орбитальных кораблей:
 * - Плавный взлёт с поверхности планеты (`launchProgress: 0 -> 1`).
 * - Истребители маневрируют и стреляют лазерами.
 * - Крейсеры держат среднюю дистанцию, защищены щитом и пускают крупные тяжёлые ракеты (уклонимые!).
 * - Босс-флагман ведёт веерный огонь и выпускает парные тяжёлые ракеты.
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

    const desiredAlt = Math.max(
      profile.minAlt + 1.0,
      Math.min(profile.maxAlt - 0.5, playerAltitude + Math.sin(elapsed * 1.4 + ship.orbitPhase) * 1.2),
    );
    const targetOrbitR = profile.flightRadius + desiredAlt;

    let desiredPos: Vec3Like;
    if (isHostile) {
      const weaveAmp = ship.shipClass === 'boss' ? 4.5 : ship.shipClass === 'cruiser' ? 5.5 : 8.5;
      const weave = Math.sin(elapsed * (ship.shipClass === 'fighter' ? 1.25 : 0.75) + ship.orbitPhase) * weaveAmp;
      const forwardLead = ship.preferredDist + Math.cos(elapsed * 0.8 + ship.orbitPhase) * 3.2;
      const lateral = Math.sin(ship.slotAngle) * 12 + weave;
      const candidate = vAdd(
        playerPos,
        vAdd(vScale(fwd, forwardLead), vScale(right, lateral)),
      );
      desiredPos = vScale(vNorm(candidate), targetOrbitR);
    } else {
      const angle = elapsed * 0.32 + ship.orbitPhase;
      const patrolR = 16 + (idx % 3) * 5;
      const candidate = vAdd(
        playerPos,
        vAdd(vScale(fwd, Math.cos(angle) * patrolR + 8), vScale(right, Math.sin(angle) * patrolR)),
      );
      desiredPos = vScale(vNorm(candidate), targetOrbitR);
    }

    // Фаза взлёта и проверка оглушения (1.0с от ракет игрока)
    const prevStun = Math.max(0, ship.stunTimer ?? 0);
    const nextStun = Math.max(0, prevStun - safeDt);
    const isStunned = prevStun > 0;

    let nextLaunchProgress = ship.launchProgress ?? 1;
    let nextPos: Vec3Like;
    let nextVel: Vec3Like;
    let lookDir: Vec3Like;

    if (isStunned) {
      const damp = Math.exp(-8.5 * safeDt);
      nextVel = vScale(ship.vel, damp);
      const rawPos = vAdd(ship.pos, vScale(nextVel, safeDt));
      const curR = Math.max(profile.flightRadius + profile.minAlt + 0.8, vLen(rawPos));
      nextPos = vScale(vNorm(rawPos), curR);
      lookDir = ship.forward;
    } else if (nextLaunchProgress < 1) {
      nextLaunchProgress = Math.min(1, nextLaunchProgress + safeDt / 1.45);
      const ease = 1 - Math.pow(1 - nextLaunchProgress, 3);
      const startPos = ship.launchStartPos ?? ship.pos;
      const raw = {
        x: startPos.x + (desiredPos.x - startPos.x) * ease,
        y: startPos.y + (desiredPos.y - startPos.y) * ease,
        z: startPos.z + (desiredPos.z - startPos.z) * ease,
      };
      const curAltR = profile.flightRadius + 0.85 + (targetOrbitR - (profile.flightRadius + 0.85)) * ease;
      nextPos = vScale(vNorm(raw), curAltR);
      nextVel = vScale(vSub(nextPos, ship.pos), 1 / safeDt);
      lookDir = vLen(nextVel) > 0.2 ? vNorm(nextVel) : vNorm(nextPos);
    } else {
      const toTarget = vSub(desiredPos, ship.pos);
      const distToTarget = vLen(toTarget);
      const speedMult =
        ship.shipClass === 'boss'
          ? 0.82
          : ship.shipClass === 'cruiser'
            ? 0.96
            : isHostile
              ? 1.42
              : 0.85;
      const maxSpeed = profile.baseLinearSpeed * speedMult;
      const desiredVel =
        distToTarget > 0.2
          ? vScale(vNorm(toTarget), Math.min(maxSpeed, distToTarget * 2.4))
          : { x: 0, y: 0, z: 0 };

      const steerAlpha = 1 - Math.exp(-(ship.shipClass === 'fighter' ? 4.8 : 3.2) * safeDt);
      nextVel = {
        x: ship.vel.x + (desiredVel.x - ship.vel.x) * steerAlpha,
        y: ship.vel.y + (desiredVel.y - ship.vel.y) * steerAlpha,
        z: ship.vel.z + (desiredVel.z - ship.vel.z) * steerAlpha,
      };

      const rawNextPos = vAdd(ship.pos, vScale(nextVel, safeDt));
      const currentR = vLen(rawNextPos);
      const clampedR = Math.max(
        profile.flightRadius + profile.minAlt + 0.8,
        currentR + (targetOrbitR - currentR) * (1 - Math.exp(-5 * safeDt)),
      );
      nextPos = vScale(vNorm(rawNextPos), clampedR);

      lookDir = isHostile
        ? vNorm(vSub(playerPos, nextPos))
        : vLen(nextVel) > 0.3
          ? vNorm(nextVel)
          : ship.forward;
    }

    let nextCooldown = isStunned ? Math.max(0.25, ship.fireCooldown) : ship.fireCooldown - safeDt;
    let nextMissileCooldown = isStunned
      ? Math.max(0.5, ship.missileCooldown ?? 3.8)
      : (ship.missileCooldown ?? 3.8) - safeDt;

    if (!isStunned && isHostile && nextLaunchProgress >= 0.92 && nextCooldown <= 0) {
      const distToPlayer = vLen(vSub(playerPos, nextPos));
      if (distToPlayer < profile.turretRange * 1.55) {
        const aimDir = vNorm(vSub(playerPos, nextPos));
        const boltSpeed = (ship.shipClass === 'boss' ? 38 : 34) + (profile.sizeClass === 'giant' ? 8 : 0);

        if (ship.shipClass === 'boss') {
          const wingRight = vNorm(vCross(vNorm(nextPos), aimDir));
          for (const side of [-1, 0, 1]) {
            const origin = vAdd(nextPos, vAdd(vScale(aimDir, 2.5), vScale(wingRight, side * 2.5)));
            const shotDir = vNorm(vSub(playerPos, origin));
            newProjectiles.push({
              id: `eb_${ship.id}_${side}_${Math.round(elapsed * 1000)}`,
              from: 'enemy_ship',
              pos: origin,
              vel: vScale(shotDir, boltSpeed),
              damage: 14,
              color: '#F59E0B',
              radius: 0.62,
              ttl: 3.1,
            });
          }
          nextCooldown = 1.35;
        } else if (ship.shipClass === 'cruiser') {
          const wingRight = vNorm(vCross(vNorm(nextPos), aimDir));
          for (const side of [-1, 1]) {
            const origin = vAdd(nextPos, vAdd(vScale(aimDir, 1.8), vScale(wingRight, side * 1.45)));
            newProjectiles.push({
              id: `ec_${ship.id}_${side}_${Math.round(elapsed * 1000)}`,
              from: 'enemy_ship',
              pos: origin,
              vel: vScale(aimDir, boltSpeed * 0.95),
              damage: 12,
              color: '#FF7D45',
              radius: 0.52,
              ttl: 2.9,
            });
          }
          nextCooldown = 1.65;
        } else {
          newProjectiles.push({
            id: `ep_${ship.id}_${Math.round(elapsed * 1000)}`,
            from: 'enemy_ship',
            pos: vAdd(nextPos, vScale(aimDir, 1.4)),
            vel: vScale(aimDir, boltSpeed),
            damage: ship.factionId === 'kron' ? 14 : 10,
            color: '#FF595E',
            radius: 0.45,
            ttl: 2.8,
          });
          nextCooldown = ship.factionId === 'kron' ? 1.55 : 1.95;
        }
      } else {
        nextCooldown = 0.5;
      }
    }

    // Тяжёлые уклонимые ракеты Крейсеров и Босса!
    if (
      !isStunned &&
      isHostile &&
      nextLaunchProgress >= 0.95 &&
      (ship.shipClass === 'cruiser' || ship.shipClass === 'boss') &&
      nextMissileCooldown <= 0
    ) {
      const distToPlayer = vLen(vSub(playerPos, nextPos));
      if (distToPlayer < profile.turretRange * 1.75) {
        const aimDir = vNorm(vSub(playerPos, nextPos));
        const wingRight = vNorm(vCross(vNorm(nextPos), aimDir));
        const salvos = ship.shipClass === 'boss' ? [-1, 1] : [0];
        for (const side of salvos) {
          const origin = vAdd(nextPos, vAdd(vScale(aimDir, 2.4), vScale(wingRight, side * 2.1)));
          const dir = vNorm(vSub(playerPos, origin));
          newProjectiles.push({
            id: `ehr_${ship.id}_${side}_${Math.round(elapsed * 1000)}`,
            from: 'enemy_ship',
            pos: origin,
            vel: vScale(dir, ship.shipClass === 'boss' ? 21 : 18.5), // Медленнее лазера -> можно увернуться Shift/Space/Z!
            damage: ship.shipClass === 'boss' ? 28 : 24,
            color: '#FF592B',
            radius: 0.95,
            ttl: 4.8,
            isMissile: true,
            isHeavyRocket: true,
            targetId: 'player',
          });
        }
        nextMissileCooldown = ship.shipClass === 'boss' ? 3.8 : 4.4;
      } else {
        nextMissileCooldown = 1.0;
      }
    }

    nextShips.push({
      ...ship,
      pos: nextPos,
      vel: nextVel,
      forward: lookDir,
      fireCooldown: nextCooldown,
      missileCooldown: nextMissileCooldown,
      launchProgress: nextLaunchProgress,
      stunTimer: Number(nextStun.toFixed(3)),
    });
  }

  return { nextShips, newProjectiles };
}

/**
 * Вычисляет точку упреждения по текущему вектору скорости цели (для умного наведения ПВО и башен).
 * При неподвижной цели возвращает точную позицию цели.
 */
export function computeLeadInterceptPoint(
  origin: Vec3Like,
  targetPos: Vec3Like,
  targetVel: Vec3Like | null | undefined,
  projectileSpeed: number,
  leadFactor = 0.72,
): Vec3Like {
  if (!targetVel || projectileSpeed <= 0.05) {
    return { x: targetPos.x, y: targetPos.y, z: targetPos.z };
  }
  const speedSq =
    targetVel.x * targetVel.x + targetVel.y * targetVel.y + targetVel.z * targetVel.z;
  if (speedSq < 0.01) {
    return { x: targetPos.x, y: targetPos.y, z: targetPos.z };
  }
  const dist = vLen(vSub(targetPos, origin));
  const leadSec = Math.min(1.35, Math.max(0, dist / projectileSpeed)) * leadFactor;
  return vAdd(targetPos, vScale(targetVel, leadSec));
}

/** Создаёт выстрел ПВО-башни снизу вверх с поверхности планеты по кораблю игрока (крупный плазменный шар с упреждением) */
export function createSurfaceAAProjectile(
  id: string,
  originSurfacePos: Vec3Like,
  playerPos: Vec3Like,
  damage: number,
  color = '#FF9F1C',
  playerVel?: Vec3Like | null,
): CombatProjectile {
  const boltSpeed = 26;
  const aimPoint = computeLeadInterceptPoint(originSurfacePos, playerPos, playerVel, boltSpeed, 0.65);
  const dir = vNorm(vSub(aimPoint, originSurfacePos));
  return {
    id,
    from: 'surface_aa',
    pos: vAdd(originSurfacePos, vScale(dir, 1.45)),
    vel: vScale(dir, boltSpeed),
    damage,
    color,
    radius: 0.86,
    ttl: 3.6,
  };
}

/**
 * Создаёт опасный ответный залп (1..4 крупных светящихся энерго-шаров) нейтральной / заброшенной башни.
 * - Использует упреждение по скорости корабля (playerVel).
 * - Шаблон веера гарантирует: 1-й шар ВСЕГДА летит строго по прямой в точку прицеливания (включая залп ×2:
 *   1 шар прямо в игрока + 1 шар под углом вбок!), чтобы стоящий на месте корабль гарантированно получал попадание,
 *   а уклонение требовало активного манёвра / форсажа Shift!
 */
export function createNeutralTowerVolley(
  idPrefix: string,
  originSurfacePos: Vec3Like,
  playerPos: Vec3Like,
  salvoCount: number,
  isElite: boolean,
  playerVel?: Vec3Like | null,
  volleyIndex = 0,
): CombatProjectile[] {
  const count = Math.max(1, Math.min(4, Math.floor(salvoCount || 1)));
  const boltSpeed = isElite ? 24.5 : 21.5;
  const damage = isElite ? 22 : 16;
  const orbRadius = isElite ? 1.28 : 1.08;

  const aimPoint = computeLeadInterceptPoint(originSurfacePos, playerPos, playerVel, boltSpeed, 0.72);
  const baseDir = vNorm(vSub(aimPoint, originSurfacePos));
  const surfUp = vNorm(originSurfacePos);
  let sideAxis = vCross(baseDir, surfUp);
  if (vLen(sideAxis) < 0.05) {
    sideAxis = vCross(baseDir, { x: 1, y: 0, z: 0 });
  }
  sideAxis = vNorm(sideAxis);
  const altAxis = vNorm(vCross(sideAxis, baseDir));

  const sideSign = Math.abs(Math.floor(volleyIndex)) % 2 === 0 ? 1 : -1;
  const spreadStep = count >= 4 ? 0.145 : 0.175;

  // Строгий шаблон: индекс 0 ВСЕГДА = 0 (прямой выстрел в цель!), остальные — фланговые веерные шары
  const lateralOffsets: number[] =
    count === 1
      ? [0]
      : count === 2
        ? [0, sideSign * spreadStep]
        : count === 3
          ? [0, -spreadStep, spreadStep]
          : [0, sideSign * spreadStep, -sideSign * spreadStep, sideSign * spreadStep * 1.72];

  const projectiles: CombatProjectile[] = [];
  for (let i = 0; i < lateralOffsets.length; i++) {
    const latOff = lateralOffsets[i];
    const pitchJitter = i === 0 ? 0 : count >= 3 ? (i % 2 === 1 ? 0.032 : -0.022) : 0;
    const shotDir =
      i === 0
        ? baseDir
        : vNorm(
            vAdd(
              vAdd(baseDir, vScale(sideAxis, latOff)),
              vScale(altAxis, pitchJitter),
            ),
          );
    projectiles.push({
      id: `${idPrefix}_${i}`,
      from: 'surface_aa',
      pos: vAdd(originSurfacePos, vScale(shotDir, 1.85)),
      vel: vScale(shotDir, boltSpeed),
      damage,
      color: isElite ? '#FF3D71' : '#FF9F1C',
      radius: orbRadius,
      ttl: 4.6,
      isNeutralTowerShot: true,
      isEliteOrb: isElite,
    });
  }
  return projectiles;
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

/** Создаёт мощную отличимую ракету игрока (высокий урон + оглушение цели на 1.0с!) */
export function createPlayerMissileProjectile(
  id: string,
  podPos: Vec3Like,
  aimTargetPos: Vec3Like,
  missileLevelOrDamage: number,
  targetId: string | null = null,
  useTechSpec = false,
): CombatProjectile {
  const dir = vNorm(vSub(aimTargetPos, podPos));
  const spec = useTechSpec ? getMissileSpec(missileLevelOrDamage) : null;
  const speed = spec ? spec.speed : 56;
  const damage = spec ? spec.damage : missileLevelOrDamage;
  const blastRadius = spec ? spec.blastRadius : 6.2;
  const stunDurationSec = spec ? spec.stunDurationSec : 1.0;
  return {
    id,
    from: 'player',
    pos: podPos,
    vel: vScale(dir, speed),
    damage,
    color: '#38E8FF',
    radius: 1.05,
    ttl: 4.0,
    isMissile: true,
    blastRadius,
    stunDurationSec,
    targetId,
  };
}

/** Плавный доворот самонаводящейся ракеты к текущей позиции цели */
export function stepHomingVelocity(
  pos: Vec3Like,
  vel: Vec3Like,
  targetPos: Vec3Like,
  turnRate: number,
  dt: number,
): Vec3Like {
  const speed = Math.max(12, vLen(vel));
  const curDir = vNorm(vel);
  const desiredDir = vNorm(vSub(targetPos, pos));
  const blend = 1 - Math.exp(-turnRate * dt);
  const steered = vNorm({
    x: curDir.x + (desiredDir.x - curDir.x) * blend,
    y: curDir.y + (desiredDir.y - curDir.y) * blend,
    z: curDir.z + (desiredDir.z - curDir.z) * blend,
  });
  return vScale(steered, speed);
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
