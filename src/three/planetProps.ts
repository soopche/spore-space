import * as THREE from 'three';
import type { AnimalArchetype, NativeRaceType, PlanetBiome } from '../core/spaceContract';

/**
 * Процедурные 3D-постройки, существа, флора и сокровища на поверхности планет
 * в стилизованном стиле Spore (Панель 3: Город-база с щитом и домами, Звери с лапами и глазами,
 * Сокровища и Обелиски с высоким золотым лучом).
 * Использует общие пулы геометрий и материалов (userData.shared = true) для стабильных 60 FPS!
 */

function markSharedGeo<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.shared = true;
  return geo;
}

function markSharedMat<T extends THREE.Material>(mat: T): T {
  mat.userData.shared = true;
  return mat;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.Material>();

function getGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  const existing = geoCache.get(key);
  if (existing) return existing as T;
  const created = markSharedGeo(factory());
  geoCache.set(key, created);
  return created;
}

function getMat<T extends THREE.Material>(key: string, factory: () => T): T {
  const existing = matCache.get(key);
  if (existing) return existing as T;
  const created = markSharedMat(factory());
  matCache.set(key, created);
  return created;
}

/**
 * Главная База-Город (Цитадель):
 * - Многоярусный стеклянный купол + светящиеся окна
 * - Кольцевые крепостные стены + жилые дома вокруг периметра
 * - 4 угловых бастиона с зенитными стволами
 * - Опциональный купол энергощита (`userData.shieldDome`), пока живы ПВО-башни периметра!
 */
export function buildCityBaseMesh(
  kind: 'colony' | 'enemy_base',
  accentHex: string,
  cleared: boolean,
  hasEnergyShield = false,
): THREE.Group {
  const group = new THREE.Group();
  const isFriendly = kind === 'colony' || cleared;
  const domeHex = isFriendly ? '#48D1F5' : accentHex || '#E87A30';
  const ringHex = isFriendly ? '#54B878' : accentHex || '#E87A30';

  const wallMat = getMat(`city-wall-${isFriendly ? 'f' : 'e'}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isFriendly ? '#8CA2B3' : '#3B3245'),
      roughness: 0.6,
      metalness: 0.38,
    }),
  );
  const trimMat = getMat(`city-trim-${isFriendly ? 'f' : 'e'}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isFriendly ? '#38546B' : '#241D2B'),
      roughness: 0.45,
      metalness: 0.55,
    }),
  );
  const domeMat = getMat(`city-dome-${domeHex}`, () =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(domeHex),
      emissive: new THREE.Color(domeHex),
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const barrelMat = getMat('city-barrel', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#B8CEDE'),
      roughness: 0.32,
      metalness: 0.72,
    }),
  );
  const glowMat = getMat(`city-glow-${ringHex}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(ringHex) }),
  );
  const windowMat = getMat('city-window', () =>
    new THREE.MeshBasicMaterial({ color: '#FFE599' }),
  );

  // Основание-фундамент города
  const foundation = new THREE.Mesh(
    getGeo('city-found', () => new THREE.CylinderGeometry(2.05, 2.28, 0.32, 12)),
    trimMat,
  );
  foundation.position.y = 0.16;
  group.add(foundation);

  // Восьмиугольная крепостная стена вокруг купола
  const outerWall = new THREE.Mesh(
    getGeo('city-wall', () => new THREE.CylinderGeometry(1.78, 1.88, 0.56, 8, 1, true)),
    wallMat,
  );
  outerWall.position.y = 0.48;
  group.add(outerWall);

  const wallRim = new THREE.Mesh(
    getGeo('city-rim', () => new THREE.TorusGeometry(1.78, 0.085, 6, 8)),
    trimMat,
  );
  wallRim.rotation.x = Math.PI / 2;
  wallRim.position.y = 0.76;
  group.add(wallRim);

  // Двухъярусная центральная цитадель + стеклянный био-купол
  const lowerTier = new THREE.Mesh(
    getGeo('city-tier1', () => new THREE.CylinderGeometry(1.1, 1.22, 0.54, 12)),
    trimMat,
  );
  lowerTier.position.y = 0.46;
  group.add(lowerTier);

  const windowRing = new THREE.Mesh(
    getGeo('city-winring', () => new THREE.CylinderGeometry(1.13, 1.13, 0.14, 12)),
    windowMat,
  );
  windowRing.position.y = 0.56;
  group.add(windowRing);

  const dome = new THREE.Mesh(
    getGeo('city-dome', () => new THREE.SphereGeometry(1.06, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    domeMat,
  );
  dome.position.y = 0.68;
  group.add(dome);

  for (let a = 0; a < 2; a++) {
    const rib = new THREE.Mesh(
      getGeo('city-rib', () => new THREE.TorusGeometry(1.08, 0.04, 6, 20, Math.PI)),
      trimMat,
    );
    rib.position.y = 0.69;
    rib.rotation.y = (a * Math.PI) / 2;
    group.add(rib);
  }

  // Входные ворота
  const gate = new THREE.Mesh(
    getGeo('city-gate', () => new THREE.BoxGeometry(0.58, 0.6, 0.4)),
    trimMat,
  );
  gate.position.set(0, 0.46, 1.82);
  const gateLight = new THREE.Mesh(
    getGeo('city-gatelight', () => new THREE.BoxGeometry(0.34, 0.3, 0.44)),
    glowMat,
  );
  gateLight.position.set(0, 0.38, 1.84);
  group.add(gate, gateLight);

  // 4 жилых домика-квартала с окнами внутри и у стен (как на Панели 3!)
  const houseGeo = getGeo('city-house', () => new THREE.BoxGeometry(0.46, 0.36, 0.42));
  const roofGeo = getGeo('city-roof', () => new THREE.ConeGeometry(0.34, 0.24, 4));
  const houseWinGeo = getGeo('city-hwin', () => new THREE.BoxGeometry(0.16, 0.12, 0.44));
  for (let h = 0; h < 4; h++) {
    const ang = (h * Math.PI) / 2;
    const hx = Math.cos(ang) * 1.32;
    const hz = Math.sin(ang) * 1.32;
    if (h === 1) continue; // Не перекрываем главные ворота
    const house = new THREE.Mesh(houseGeo, wallMat);
    house.position.set(hx, 0.48, hz);
    house.rotation.y = ang;
    const roof = new THREE.Mesh(roofGeo, trimMat);
    roof.position.set(hx, 0.76, hz);
    roof.rotation.y = ang + Math.PI / 4;
    const hWin = new THREE.Mesh(houseWinGeo, windowMat);
    hWin.position.set(hx, 0.5, hz);
    hWin.rotation.y = ang;
    group.add(house, roof, hWin);
  }

  // 4 угловых бастиона с зенитными стволами
  const towerGeo = getGeo('city-tower', () => new THREE.CylinderGeometry(0.28, 0.36, 0.78, 8));
  const capGeo = getGeo('city-tcap', () => new THREE.SphereGeometry(0.25, 10, 8));
  const gunGeo = getGeo('city-tgun', () => new THREE.CylinderGeometry(0.055, 0.078, 0.68, 8));
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const bx = Math.cos(angle) * 1.72;
    const bz = Math.sin(angle) * 1.72;

    const tower = new THREE.Mesh(towerGeo, wallMat);
    tower.position.set(bx, 0.52, bz);
    const cap = new THREE.Mesh(capGeo, trimMat);
    cap.position.set(bx, 0.94, bz);
    const gun = new THREE.Mesh(gunGeo, barrelMat);
    gun.position.set(bx, 1.24, bz);
    gun.rotation.z = Math.cos(angle) * 0.32;
    gun.rotation.x = -Math.sin(angle) * 0.32;
    group.add(tower, cap, gun);
  }

  // Сигнальное кольцо по периметру
  const halo = new THREE.Mesh(
    getGeo('city-halo', () => new THREE.TorusGeometry(2.24, 0.065, 6, 24)),
    glowMat,
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.14;
  group.add(halo);

  // Энергетический купол щита (виден на вражеской цитадели, пока живы ПВО периметра!)
  if (kind === 'enemy_base' && !cleared) {
    const shieldMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#48BFE3'),
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shieldDome = new THREE.Mesh(
      getGeo('city-shield-dome', () => new THREE.SphereGeometry(2.55, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      shieldMat,
    );
    shieldDome.position.y = 0.15;
    shieldDome.visible = hasEnergyShield;
    group.userData.shieldDome = shieldDome;
    group.add(shieldDome);
  }

  return group;
}

/**
 * Высокая наземная зенитная башня ПВО или мощная заброшенная вышка на нейтральной планете.
 * Элитные вышки имеют двойные светящиеся кольца, 2–4 ствола и крупный кристальный реактор.
 */
export function buildSurfaceTurretMesh(
  accentHex: string,
  isEliteTower = false,
  salvoCount = 1,
  provoked = false,
): THREE.Group {
  const g = new THREE.Group();
  const armorMat = getMat(isEliteTower ? 'aa-armor-elite' : 'aa-armor', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isEliteTower ? '#2A273B' : '#394B5C'),
      metalness: isEliteTower ? 0.72 : 0.62,
      roughness: isEliteTower ? 0.28 : 0.36,
    }),
  );
  const barrelMat = getMat('aa-barrel', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#AFC6D8'),
      metalness: 0.72,
      roughness: 0.28,
    }),
  );
  const hex = provoked ? '#FF3B30' : accentHex || '#FF9F43';
  const coreMat = getMat(`aa-core-${hex}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) }),
  );

  const base = new THREE.Mesh(
    getGeo('aa-base', () => new THREE.CylinderGeometry(0.56, 0.84, 0.75, 10)),
    armorMat,
  );
  base.position.y = 0.38;
  const shaft = new THREE.Mesh(
    getGeo('aa-shaft', () => new THREE.CylinderGeometry(0.38, 0.5, 0.85, 8)),
    armorMat,
  );
  shaft.position.y = 1.08;
  const turretHead = new THREE.Mesh(
    getGeo('aa-head', () => new THREE.SphereGeometry(0.48, 12, 10)),
    armorMat,
  );
  turretHead.position.y = 1.56;
  const glowBand = new THREE.Mesh(
    getGeo('aa-band', () => new THREE.TorusGeometry(0.54, 0.08, 8, 16)),
    coreMat,
  );
  glowBand.rotation.x = Math.PI / 2;
  glowBand.position.y = 1.56;

  g.add(base, shaft, turretHead, glowBand);

  if (isEliteTower) {
    const lowerRing = new THREE.Mesh(
      getGeo('aa-elite-ring', () => new THREE.TorusGeometry(0.84, 0.07, 8, 18)),
      coreMat,
    );
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.y = 0.78;
    const crownCrystal = new THREE.Mesh(
      getGeo('aa-elite-crown', () => new THREE.OctahedronGeometry(0.32, 0)),
      coreMat,
    );
    crownCrystal.position.y = 2.45;
    g.add(lowerRing, crownCrystal);
  }

  const barrelCount = Math.max(2, Math.min(4, isEliteTower ? Math.max(2, salvoCount) : 2));
  const barrelGeo = getGeo('aa-barrel-geo', () => new THREE.CylinderGeometry(0.08, 0.115, 1.25, 8));
  const tipGeo = getGeo('aa-tip-geo', () => new THREE.SphereGeometry(0.11, 8, 8));
  for (let i = 0; i < barrelCount; i++) {
    const ang = barrelCount === 2 ? (i === 0 ? 0 : Math.PI) : (i / barrelCount) * Math.PI * 2;
    const rad = barrelCount === 2 ? 0.19 : 0.26;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(bx, 2.08, bz);
    barrel.rotation.z = -bx * 0.6;
    barrel.rotation.x = bz * 0.6 + 0.18;
    const tip = new THREE.Mesh(tipGeo, coreMat);
    tip.position.set(bx * 1.18, 2.66, bz * 1.18 + 0.12);
    g.add(barrel, tip);
  }

  return g;
}

const ARCHETYPE_FALLBACK: AnimalArchetype[] = ['monkey', 'snake', 'bird', 'crab', 'mammoth', 'deer'];

/**
 * 6 визуально абсолютно разных, лёгких 3D-архетипов животных (60 FPS, общие пулы геометрий):
 * - monkey (обезьяна/примат), snake (змея/кобра), bird (птица/страус),
 *   crab (краб/панцирник), mammoth (крупный мамонт/титан), deer (олень/спринтер).
 */
export function buildSurfaceCreatureMesh(
  colorHex: string,
  seed = 1,
  speciesType?: AnimalArchetype,
  secondaryHex?: string,
): THREE.Group {
  const g = new THREE.Group();
  const archetype: AnimalArchetype =
    speciesType ?? ARCHETYPE_FALLBACK[Math.abs(seed) % ARCHETYPE_FALLBACK.length];
  const bodyHex = colorHex || '#54B878';
  const accentHex =
    secondaryHex ||
    (archetype === 'mammoth'
      ? '#F8FAFC'
      : archetype === 'snake'
        ? '#F5C242'
        : archetype === 'bird'
          ? '#FDE047'
          : '#F5C242');

  const bodyMat = getMat(`cr-body-${bodyHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bodyHex),
      roughness: 0.52,
      metalness: 0.08,
    }),
  );
  const accentMat = getMat(`cr-acc-${accentHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      roughness: 0.42,
      metalness: 0.1,
    }),
  );
  const scleraMat = getMat('cr-eye-white', () =>
    new THREE.MeshBasicMaterial({ color: '#FFFFFF' }),
  );
  const pupilMat = getMat('cr-eye-pupil', () =>
    new THREE.MeshBasicMaterial({ color: '#0F172A' }),
  );
  const scleraGeo = getGeo('cr-sclera', () => new THREE.SphereGeometry(0.068, 8, 6));
  const pupilGeo = getGeo('cr-pupil', () => new THREE.SphereGeometry(0.036, 6, 6));

  g.userData.archetype = archetype;

  if (archetype === 'monkey') {
    // ОБЕЗЬЯНА / ПРИМАТ: прямоходящее тело, длинные машущие руки, круглые ушки, закрученный хвост
    const legGeo = getGeo('mk-leg', () => {
      const geo = new THREE.CapsuleGeometry(0.065, 0.26, 4, 8);
      geo.translate(0, -0.15, 0);
      return geo;
    });
    const armGeo = getGeo('mk-arm', () => {
      const geo = new THREE.CapsuleGeometry(0.058, 0.44, 4, 8);
      geo.translate(0, -0.22, 0);
      return geo;
    });

    const legs: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, bodyMat);
      leg.position.set(side * 0.14, 0.34, 0);
      g.add(leg);
      legs.push(leg);
    }
    const arms: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, bodyMat);
      arm.position.set(side * 0.28, 0.72, 0.04);
      arm.rotation.z = side * 0.22;
      g.add(arm);
      arms.push(arm);
    }
    g.userData.legs = legs;
    g.userData.arms = arms;

    const torso = new THREE.Mesh(
      getGeo('mk-torso', () => new THREE.CapsuleGeometry(0.22, 0.3, 6, 10)),
      bodyMat,
    );
    torso.position.set(0, 0.56, 0);
    const belly = new THREE.Mesh(
      getGeo('mk-belly', () => new THREE.SphereGeometry(0.16, 10, 8)),
      accentMat,
    );
    belly.position.set(0, 0.54, 0.14);
    const head = new THREE.Mesh(
      getGeo('mk-head', () => new THREE.SphereGeometry(0.23, 10, 8)),
      bodyMat,
    );
    head.position.set(0, 0.96, 0.06);
    const snout = new THREE.Mesh(
      getGeo('mk-snout', () => new THREE.SphereGeometry(0.13, 8, 8)),
      accentMat,
    );
    snout.scale.set(1.1, 0.85, 0.9);
    snout.position.set(0, 0.91, 0.24);
    g.add(torso, belly, head, snout);

    const earGeo = getGeo('mk-ear', () => new THREE.SphereGeometry(0.09, 8, 6));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, accentMat);
      ear.scale.set(1, 1, 0.5);
      ear.position.set(side * 0.24, 0.99, 0.04);
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.position.set(side * 0.09, 1.0, 0.25);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.09, 1.0, 0.3);
      g.add(ear, sclera, pupil);
    }

    // Длинный изогнутый вверх хвост
    const tail1 = new THREE.Mesh(
      getGeo('mk-tail1', () => new THREE.CapsuleGeometry(0.045, 0.45, 4, 6)),
      bodyMat,
    );
    tail1.position.set(0, 0.52, -0.34);
    tail1.rotation.x = -0.85;
    const tailTip = new THREE.Mesh(
      getGeo('mk-tail2', () => new THREE.TorusGeometry(0.13, 0.04, 6, 12, Math.PI * 1.4)),
      accentMat,
    );
    tailTip.position.set(0, 0.78, -0.54);
    tailTip.rotation.y = Math.PI / 2;
    g.add(tail1, tailTip);
    return g;
  }

  if (archetype === 'snake') {
    // ЗМЕЯ / КОБРА: извивающееся сегментное тело, поднятый капюшон и раздвоенный язычок
    const segGeo = getGeo('sn-seg', () => new THREE.SphereGeometry(0.18, 10, 8));
    const segments: THREE.Mesh[] = [];
    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(segGeo, s % 2 === 0 ? bodyMat : accentMat);
      const shrink = 1 - s * 0.13;
      seg.scale.set(shrink * 1.05, shrink * 0.85, shrink * 1.35);
      seg.position.set(Math.sin(s * 0.9) * 0.18, 0.16, 0.18 - s * 0.34);
      g.add(seg);
      segments.push(seg);
    }
    g.userData.segments = segments;

    const neck = new THREE.Mesh(
      getGeo('sn-neck', () => new THREE.CylinderGeometry(0.11, 0.17, 0.55, 8)),
      bodyMat,
    );
    neck.position.set(0, 0.44, 0.36);
    neck.rotation.x = 0.22;

    const hood = new THREE.Mesh(
      getGeo('sn-hood', () => new THREE.SphereGeometry(0.28, 10, 8)),
      accentMat,
    );
    hood.scale.set(1.28, 1.15, 0.32);
    hood.position.set(0, 0.64, 0.38);

    const head = new THREE.Mesh(
      getGeo('sn-head', () => new THREE.ConeGeometry(0.18, 0.44, 8)),
      bodyMat,
    );
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0.74, 0.56);

    const tongue = new THREE.Mesh(
      getGeo('sn-tongue', () => new THREE.BoxGeometry(0.04, 0.02, 0.24)),
      getMat('sn-tongue-mat', () => new THREE.MeshBasicMaterial({ color: '#FF3B30' })),
    );
    tongue.position.set(0, 0.71, 0.84);
    g.add(neck, hood, head, tongue);

    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.position.set(side * 0.11, 0.79, 0.58);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.11, 0.79, 0.63);
      g.add(sclera, pupil);
    }
    return g;
  }

  if (archetype === 'bird') {
    // ПТИЦА / СТРАУС: две длинные ноги, округлое оперение, машущие крылья, длинная шея и клюв
    const legGeo = getGeo('bd-leg', () => {
      const geo = new THREE.CylinderGeometry(0.045, 0.04, 0.52, 6);
      geo.translate(0, -0.26, 0);
      return geo;
    });
    const legs: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, accentMat);
      leg.position.set(side * 0.15, 0.52, 0);
      g.add(leg);
      legs.push(leg);
    }
    g.userData.legs = legs;

    const torso = new THREE.Mesh(
      getGeo('bd-torso', () => new THREE.SphereGeometry(0.32, 12, 10)),
      bodyMat,
    );
    torso.scale.set(0.92, 0.85, 1.38);
    torso.position.set(0, 0.66, -0.04);

    const wingGeo = getGeo('bd-wing', () => {
      const geo = new THREE.BoxGeometry(0.42, 0.08, 0.56);
      geo.translate(0.2, 0, 0);
      return geo;
    });
    const wings: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, accentMat);
      wing.position.set(side * 0.25, 0.72, -0.05);
      if (side < 0) wing.scale.x = -1;
      g.add(wing);
      wings.push(wing);
    }
    g.userData.wings = wings;

    const neck = new THREE.Mesh(
      getGeo('bd-neck', () => new THREE.CylinderGeometry(0.08, 0.12, 0.48, 8)),
      bodyMat,
    );
    neck.position.set(0, 0.98, 0.26);
    neck.rotation.x = 0.2;

    const head = new THREE.Mesh(
      getGeo('bd-head', () => new THREE.SphereGeometry(0.17, 10, 8)),
      bodyMat,
    );
    head.position.set(0, 1.24, 0.34);

    const beak = new THREE.Mesh(
      getGeo('bd-beak', () => new THREE.ConeGeometry(0.09, 0.32, 6)),
      accentMat,
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 1.22, 0.56);

    const plume = new THREE.Mesh(
      getGeo('bd-plume', () => new THREE.ConeGeometry(0.07, 0.28, 6)),
      accentMat,
    );
    plume.position.set(0, 1.44, 0.28);
    plume.rotation.x = -0.45;

    const tailFan = new THREE.Mesh(
      getGeo('bd-tail', () => new THREE.ConeGeometry(0.24, 0.44, 6)),
      accentMat,
    );
    tailFan.position.set(0, 0.74, -0.54);
    tailFan.rotation.x = -Math.PI * 0.42;

    g.add(torso, neck, head, beak, plume, tailFan);
    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.position.set(side * 0.11, 1.28, 0.44);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.11, 1.28, 0.49);
      g.add(sclera, pupil);
    }
    return g;
  }

  if (archetype === 'crab') {
    // КРАБ / ПАНЦИРНИК: широкий плоский панцирь, 6 боковых ног, 2 мощные клешни и глаза на стебельках
    const shell = new THREE.Mesh(
      getGeo('cb-shell', () => new THREE.SphereGeometry(0.42, 12, 8)),
      bodyMat,
    );
    shell.scale.set(1.38, 0.55, 1.05);
    shell.position.set(0, 0.34, 0);
    const ridge = new THREE.Mesh(
      getGeo('cb-ridge', () => new THREE.TorusGeometry(0.38, 0.06, 6, 12)),
      accentMat,
    );
    ridge.rotation.x = Math.PI / 2;
    ridge.scale.set(1.32, 0.98, 1);
    ridge.position.set(0, 0.3, 0);
    g.add(shell, ridge);

    const legGeo = getGeo('cb-leg', () => {
      const geo = new THREE.CylinderGeometry(0.045, 0.03, 0.44, 6);
      geo.translate(0, -0.22, 0);
      return geo;
    });
    const legs: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      for (const lz of [-0.24, 0, 0.24]) {
        const leg = new THREE.Mesh(legGeo, bodyMat);
        leg.position.set(side * 0.46, 0.3, lz);
        leg.rotation.z = side * 0.72;
        g.add(leg);
        legs.push(leg);
      }
    }
    g.userData.legs = legs;

    // 2 крупные поднятые клешни спереди
    const clawGeo = getGeo('cb-claw', () => new THREE.SphereGeometry(0.17, 10, 8));
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(
        getGeo('cb-arm', () => new THREE.CylinderGeometry(0.06, 0.07, 0.38, 6)),
        bodyMat,
      );
      arm.position.set(side * 0.42, 0.44, 0.36);
      arm.rotation.x = 0.65;
      arm.rotation.z = -side * 0.35;
      const claw = new THREE.Mesh(clawGeo, accentMat);
      claw.scale.set(1.1, 0.8, 1.45);
      claw.position.set(side * 0.46, 0.58, 0.56);
      g.add(arm, claw);

      const stalk = new THREE.Mesh(
        getGeo('cb-stalk', () => new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6)),
        bodyMat,
      );
      stalk.position.set(side * 0.18, 0.6, 0.3);
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.position.set(side * 0.18, 0.72, 0.34);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.18, 0.72, 0.39);
      g.add(stalk, sclera, pupil);
    }
    return g;
  }

  if (archetype === 'mammoth') {
    // МАМОНТ / ТИТАН: массивный крупный силуэт, толстые колонны-ноги, большие уши, хобот и изогнутые бивни
    const legGeo = getGeo('mm-leg', () => {
      const geo = new THREE.CylinderGeometry(0.13, 0.15, 0.48, 8);
      geo.translate(0, -0.24, 0);
      return geo;
    });
    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [
      [-0.28, 0.3],
      [0.28, 0.3],
      [-0.28, -0.32],
      [0.28, -0.32],
    ]) {
      const leg = new THREE.Mesh(legGeo, bodyMat);
      leg.position.set(lx, 0.48, lz);
      g.add(leg);
      legs.push(leg);
    }
    g.userData.legs = legs;

    const torso = new THREE.Mesh(
      getGeo('mm-torso', () => new THREE.SphereGeometry(0.46, 12, 10)),
      bodyMat,
    );
    torso.scale.set(1.02, 1.04, 1.38);
    torso.position.set(0, 0.76, -0.02);

    const hump = new THREE.Mesh(
      getGeo('mm-hump', () => new THREE.SphereGeometry(0.32, 10, 8)),
      bodyMat,
    );
    hump.position.set(0, 1.04, 0.18);

    const head = new THREE.Mesh(
      getGeo('mm-head', () => new THREE.SphereGeometry(0.32, 10, 8)),
      bodyMat,
    );
    head.position.set(0, 0.94, 0.56);

    const trunk = new THREE.Mesh(
      getGeo('mm-trunk', () => new THREE.CapsuleGeometry(0.085, 0.46, 5, 8)),
      bodyMat,
    );
    trunk.position.set(0, 0.62, 0.82);
    trunk.rotation.x = 0.25;

    const earGeo = getGeo('mm-ear', () => new THREE.BoxGeometry(0.34, 0.34, 0.08));
    const tuskGeo = getGeo('mm-tusk', () => new THREE.ConeGeometry(0.065, 0.58, 8));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(side * 0.38, 0.96, 0.46);
      ear.rotation.y = side * 0.45;
      const tusk = new THREE.Mesh(tuskGeo, accentMat);
      tusk.position.set(side * 0.2, 0.74, 0.86);
      tusk.rotation.x = Math.PI * 0.36;
      tusk.rotation.z = -side * 0.24;
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.position.set(side * 0.17, 1.0, 0.79);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.17, 1.0, 0.84);
      g.add(ear, tusk, sclera, pupil);
    }
    g.add(torso, hump, head, trunk);
    return g;
  }

  // DEER (ОЛЕНЬ / СПРИНТЕР): стройное тело, длинные изящные ноги и ветвистые рога
  const legGeo = getGeo('dr-leg', () => {
    const geo = new THREE.CylinderGeometry(0.052, 0.04, 0.5, 6);
    geo.translate(0, -0.25, 0);
    return geo;
  });
  const legs: THREE.Mesh[] = [];
  for (const [lx, lz] of [
    [-0.16, 0.28],
    [0.16, 0.28],
    [-0.16, -0.28],
    [0.16, -0.28],
  ]) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(lx, 0.5, lz);
    g.add(leg);
    legs.push(leg);
  }
  g.userData.legs = legs;

  const torso = new THREE.Mesh(
    getGeo('dr-torso', () => new THREE.CapsuleGeometry(0.22, 0.44, 6, 10)),
    bodyMat,
  );
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.58, 0);

  const neck = new THREE.Mesh(
    getGeo('dr-neck', () => new THREE.CylinderGeometry(0.09, 0.13, 0.42, 8)),
    bodyMat,
  );
  neck.position.set(0, 0.84, 0.34);
  neck.rotation.x = 0.28;

  const head = new THREE.Mesh(
    getGeo('dr-head', () => new THREE.SphereGeometry(0.17, 10, 8)),
    bodyMat,
  );
  head.scale.set(0.88, 0.85, 1.45);
  head.position.set(0, 1.06, 0.46);

  const tail = new THREE.Mesh(
    getGeo('dr-tail', () => new THREE.SphereGeometry(0.1, 8, 6)),
    accentMat,
  );
  tail.position.set(0, 0.64, -0.44);

  const antlerMainGeo = getGeo('dr-ant1', () => new THREE.CylinderGeometry(0.025, 0.035, 0.42, 6));
  const antlerBranchGeo = getGeo('dr-ant2', () => new THREE.CylinderGeometry(0.02, 0.025, 0.22, 6));
  for (const side of [-1, 1]) {
    const main = new THREE.Mesh(antlerMainGeo, accentMat);
    main.position.set(side * 0.16, 1.32, 0.4);
    main.rotation.z = -side * 0.42;
    const branch = new THREE.Mesh(antlerBranchGeo, accentMat);
    branch.position.set(side * 0.24, 1.38, 0.46);
    branch.rotation.z = -side * 0.1;
    branch.rotation.x = 0.55;
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.position.set(side * 0.11, 1.1, 0.58);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.11, 1.1, 0.63);
    g.add(main, branch, sclera, pupil);
  }
  g.add(torso, neck, head, tail);
  return g;
}

/**
 * Местный житель планеты (4 уникальных визуальных расы разных цветов):
 * - tribal (племенной с плюмажем и копьём)
 * - horned (рогатый кочевник в плаще)
 * - aquatic (амфибия с плавником и светящимися полосами)
 * - crystalline (кристальный мудрец с парящей короной и посохом)
 */
export function buildLocalNativeMesh(
  raceType: NativeRaceType = 'tribal',
  primaryHex = '#E87A30',
  secondaryHex = '#F5C242',
): THREE.Group {
  const g = new THREE.Group();
  g.userData.isNative = true;

  const skinMat = getMat(`nat-skin-${primaryHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(primaryHex),
      roughness: 0.48,
      metalness: raceType === 'crystalline' ? 0.35 : 0.08,
    }),
  );
  const outfitMat = getMat(`nat-outfit-${secondaryHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(secondaryHex),
      emissive: raceType === 'crystalline' || raceType === 'aquatic' ? new THREE.Color(secondaryHex) : new THREE.Color('#000000'),
      emissiveIntensity: raceType === 'crystalline' ? 0.42 : raceType === 'aquatic' ? 0.22 : 0,
      roughness: 0.42,
      metalness: 0.18,
    }),
  );
  const scleraMat = getMat('cr-eye-white', () =>
    new THREE.MeshBasicMaterial({ color: '#FFFFFF' }),
  );
  const pupilMat = getMat('cr-eye-pupil', () =>
    new THREE.MeshBasicMaterial({ color: '#0F172A' }),
  );
  const woodMat = getMat('nat-wood', () =>
    new THREE.MeshStandardMaterial({ color: '#7C4D2B', roughness: 0.78 }),
  );

  // Ноги с пивотом у бедра для анимации ходьбы
  const legGeo = getGeo('nat-leg', () => {
    const geo = new THREE.CapsuleGeometry(0.07, 0.28, 4, 8);
    geo.translate(0, -0.15, 0);
    return geo;
  });
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, skinMat);
    leg.position.set(side * 0.13, 0.36, 0);
    g.add(leg);
    legs.push(leg);
  }
  g.userData.legs = legs;

  // Туловище + одежда/накидка
  const torso = new THREE.Mesh(
    getGeo('nat-torso', () => new THREE.CylinderGeometry(0.18, 0.24, 0.48, 8)),
    outfitMat,
  );
  torso.position.set(0, 0.62, 0);

  const head = new THREE.Mesh(
    getGeo('nat-head', () => new THREE.SphereGeometry(0.22, 10, 8)),
    skinMat,
  );
  head.position.set(0, 1.06, 0.02);

  // Руки + посох/копьё
  const armGeo = getGeo('nat-arm', () => {
    const geo = new THREE.CapsuleGeometry(0.055, 0.26, 4, 6);
    geo.translate(0, -0.13, 0);
    return geo;
  });
  const arms: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, skinMat);
    arm.position.set(side * 0.26, 0.8, 0);
    arm.rotation.z = side * 0.22;
    g.add(arm);
    arms.push(arm);
  }
  g.userData.arms = arms;

  const staff = new THREE.Mesh(
    getGeo('nat-staff', () => new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6)),
    woodMat,
  );
  staff.position.set(0.32, 0.66, 0.12);
  const staffOrb = new THREE.Mesh(
    getGeo('nat-storb', () => new THREE.OctahedronGeometry(0.11, 0)),
    outfitMat,
  );
  staffOrb.position.set(0.32, 1.28, 0.12);

  g.add(torso, head, staff, staffOrb);

  // Глаза
  const scleraGeo = getGeo('cr-sclera', () => new THREE.SphereGeometry(0.068, 8, 6));
  const pupilGeo = getGeo('cr-pupil', () => new THREE.SphereGeometry(0.036, 6, 6));
  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.position.set(side * 0.09, 1.09, 0.19);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.09, 1.09, 0.24);
    g.add(sclera, pupil);
  }

  // Расовые отличия!
  if (raceType === 'tribal') {
    // Веер перьев на голове
    const featherGeo = getGeo('nat-feather', () => new THREE.ConeGeometry(0.06, 0.34, 5));
    for (const ang of [-0.45, 0, 0.45]) {
      const f = new THREE.Mesh(featherGeo, outfitMat);
      f.position.set(Math.sin(ang) * 0.14, 1.36, -0.02);
      f.rotation.z = -ang;
      g.add(f);
    }
  } else if (raceType === 'horned') {
    // Крупные рога + наплечники
    const hornGeo = getGeo('nat-horn', () => new THREE.ConeGeometry(0.065, 0.36, 6));
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(hornGeo, outfitMat);
      horn.position.set(side * 0.18, 1.28, 0);
      horn.rotation.z = -side * 0.62;
      g.add(horn);
    }
  } else if (raceType === 'aquatic') {
    // Спинной и головной гребень-плавник амфибии
    const fin = new THREE.Mesh(
      getGeo('nat-fin', () => new THREE.BoxGeometry(0.06, 0.32, 0.34)),
      outfitMat,
    );
    fin.position.set(0, 1.28, -0.06);
    g.add(fin);
  } else {
    // Парящее кристальное кольцо-корона мудреца
    const halo = new THREE.Mesh(
      getGeo('nat-halo', () => new THREE.TorusGeometry(0.24, 0.04, 6, 14)),
      outfitMat,
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 1.36, 0);
    g.add(halo);
  }

  // Мягкий кольцевой маркер под жителем, чтобы хорошо различать с орбиты
  const ring = new THREE.Mesh(
    getGeo('nat-ring', () => new THREE.TorusGeometry(0.36, 0.035, 6, 16)),
    getMat(`nat-ring-${secondaryHex}`, () =>
      new THREE.MeshBasicMaterial({ color: new THREE.Color(secondaryHex), transparent: true, opacity: 0.72 }),
    ),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);

  return g;
}

/**
 * Сундук-сокровище или Древний светящийся Обелиск с высоким вертикальным золотым лучом-маяком (Панель 3!)
 */
export function buildRelicChestMesh(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const isObelisk = Math.abs(seed) % 2 === 1;

  const goldMat = getMat('relic-gold', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F5C242'),
      emissive: new THREE.Color('#D99116'),
      emissiveIntensity: 0.58,
      roughness: 0.24,
      metalness: 0.75,
    }),
  );
  const glowCoreMat = getMat('relic-core', () =>
    new THREE.MeshBasicMaterial({ color: '#FFF0A6' }),
  );
  const pillarMat = getMat('relic-pillar-mat', () =>
    new THREE.MeshBasicMaterial({
      color: '#F5C242',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  if (isObelisk) {
    const stoneMat = getMat('relic-stone', () =>
      new THREE.MeshStandardMaterial({
        color: '#34495E',
        roughness: 0.48,
        metalness: 0.45,
      }),
    );
    const pedestal = new THREE.Mesh(
      getGeo('relic-ob-ped', () => new THREE.CylinderGeometry(0.55, 0.72, 0.3, 6)),
      stoneMat,
    );
    pedestal.position.y = 0.15;
    const spire = new THREE.Mesh(
      getGeo('relic-ob-spire', () => new THREE.CylinderGeometry(0.18, 0.42, 1.55, 4)),
      stoneMat,
    );
    spire.position.y = 1.05;
    const crystal = new THREE.Mesh(
      getGeo('relic-ob-crys', () => new THREE.OctahedronGeometry(0.28, 0)),
      goldMat,
    );
    crystal.position.y = 2.15;
    g.add(pedestal, spire, crystal);
  } else {
    const woodMat = getMat('relic-wood', () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#8C522B'),
        roughness: 0.6,
        metalness: 0.15,
      }),
    );
    const baseBox = new THREE.Mesh(
      getGeo('relic-base', () => new THREE.BoxGeometry(0.88, 0.46, 0.6)),
      woodMat,
    );
    baseBox.position.y = 0.24;
    const lid = new THREE.Mesh(
      getGeo('relic-lid', () => new THREE.CylinderGeometry(0.3, 0.3, 0.88, 10, 1, false, 0, Math.PI)),
      goldMat,
    );
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.48;
    const clasp = new THREE.Mesh(
      getGeo('relic-clasp', () => new THREE.BoxGeometry(0.18, 0.22, 0.66)),
      goldMat,
    );
    clasp.position.y = 0.44;
    const seam = new THREE.Mesh(
      getGeo('relic-seam', () => new THREE.BoxGeometry(0.9, 0.09, 0.62)),
      glowCoreMat,
    );
    seam.position.y = 0.48;
    g.add(baseBox, lid, clasp, seam);
  }

  // Высокий вертикальный золотой световой луч-маяк в небо!
  const lightPillar = new THREE.Mesh(
    getGeo('relic-pillar', () => new THREE.CylinderGeometry(0.28, 0.56, 7.2, 12, 1, true)),
    pillarMat,
  );
  lightPillar.position.y = 3.65;
  g.userData.pillar = lightPillar;

  const halo = new THREE.Mesh(
    getGeo('relic-halo', () => new THREE.TorusGeometry(0.82, 0.07, 8, 20)),
    getMat('relic-halo-mat', () => new THREE.MeshBasicMaterial({ color: '#F5C242' })),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.1;
  g.userData.halo = halo;

  g.add(lightPillar, halo);
  return g;
}

/** Стилизованная биомная флора (деревья / грибы / кристаллы / кактусы) на общих пулах */
export function buildBiomeFloraMesh(
  biome: PlanetBiome,
  colorHex: string,
  seed = 1,
): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = getMat('flora-trunk', () =>
    new THREE.MeshStandardMaterial({ color: '#6E4C36', roughness: 0.85 }),
  );
  const foliageHex = colorHex || '#54B878';
  const foliageMat = getMat(`flora-leaf-${foliageHex}`, () =>
    new THREE.MeshStandardMaterial({ color: new THREE.Color(foliageHex), roughness: 0.65 }),
  );

  if (biome === 'crystal') {
    const crysMat = getMat(`flora-crys-${foliageHex}`, () =>
      new THREE.MeshStandardMaterial({
        color: '#8B7BFF',
        emissive: '#48BFE3',
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.35,
      }),
    );
    const main = new THREE.Mesh(
      getGeo('flora-crys-main', () => new THREE.ConeGeometry(0.24, 1.35, 5)),
      crysMat,
    );
    main.position.y = 0.65;
    const sub = new THREE.Mesh(
      getGeo('flora-crys-sub', () => new THREE.ConeGeometry(0.15, 0.85, 5)),
      crysMat,
    );
    sub.position.set(0.22, 0.38, 0.1);
    sub.rotation.z = -0.35;
    g.add(main, sub);
    return g;
  }

  if (biome === 'toxic') {
    const stalk = new THREE.Mesh(
      getGeo('flora-mush-stalk', () => new THREE.CylinderGeometry(0.1, 0.16, 0.82, 8)),
      getMat('flora-mush-stem', () => new THREE.MeshStandardMaterial({ color: '#D4E6B5', roughness: 0.7 })),
    );
    stalk.position.y = 0.4;
    const cap = new THREE.Mesh(
      getGeo('flora-mush-cap', () => new THREE.SphereGeometry(0.48, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      getMat('flora-mush-capmat', () =>
        new THREE.MeshStandardMaterial({
          color: '#A7D129',
          emissive: '#5C8A12',
          emissiveIntensity: 0.35,
          roughness: 0.5,
        }),
      ),
    );
    cap.position.y = 0.72;
    g.add(stalk, cap);
    return g;
  }

  if (biome === 'ocean') {
    const coralMat = getMat(`flora-coral-${foliageHex}`, () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(foliageHex),
        emissive: '#14849C',
        emissiveIntensity: 0.35,
        roughness: 0.45,
      }),
    );
    const stem = new THREE.Mesh(
      getGeo('flora-coral-stem', () => new THREE.CylinderGeometry(0.11, 0.2, 0.72, 7)),
      coralMat,
    );
    stem.position.y = 0.36;
    const branchL = new THREE.Mesh(
      getGeo('flora-coral-branch', () => new THREE.CapsuleGeometry(0.1, 0.44, 4, 7)),
      coralMat,
    );
    branchL.position.set(-0.22, 0.66, 0.06);
    branchL.rotation.z = 0.55;
    const branchR = new THREE.Mesh(
      getGeo('flora-coral-branch', () => new THREE.CapsuleGeometry(0.1, 0.44, 4, 7)),
      coralMat,
    );
    branchR.position.set(0.24, 0.72, -0.05);
    branchR.rotation.z = -0.48;
    g.add(stem, branchL, branchR);
    return g;
  }

  if (biome === 'desert' || biome === 'volcanic') {
    const cactus = new THREE.Mesh(
      getGeo('flora-cactus', () => new THREE.CapsuleGeometry(0.16, 0.78, 5, 8)),
      foliageMat,
    );
    cactus.position.y = 0.5;
    const arm = new THREE.Mesh(
      getGeo('flora-cact-arm', () => new THREE.CapsuleGeometry(0.1, 0.35, 4, 6)),
      foliageMat,
    );
    arm.position.set(0.22, 0.58, 0);
    arm.rotation.z = -0.55;
    g.add(cactus, arm);
    return g;
  }

  // Пышные и ледяные биомы: стилизованное дерево
  const trunk = new THREE.Mesh(
    getGeo('flora-tree-trunk', () => new THREE.CylinderGeometry(0.11, 0.17, 0.85, 7)),
    trunkMat,
  );
  trunk.position.y = 0.42;
  const crown =
    biome === 'ice' || seed % 2 === 0
      ? new THREE.Mesh(getGeo('flora-pine', () => new THREE.ConeGeometry(0.52, 1.15, 7)), foliageMat)
      : new THREE.Mesh(getGeo('flora-dome-leaf', () => new THREE.DodecahedronGeometry(0.5, 0)), foliageMat);
  crown.position.y = biome === 'ice' || seed % 2 === 0 ? 1.12 : 1.02;
  g.add(trunk, crown);
  return g;
}
