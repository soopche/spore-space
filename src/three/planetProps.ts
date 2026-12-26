import * as THREE from 'three';
import type { PlanetBiome } from '../core/spaceContract';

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

/** Высокая наземная зенитная башня ПВО (вокруг Главной Цитадели) */
export function buildSurfaceTurretMesh(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const armorMat = getMat('aa-armor', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#394B5C'),
      metalness: 0.62,
      roughness: 0.36,
    }),
  );
  const barrelMat = getMat('aa-barrel', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#AFC6D8'),
      metalness: 0.72,
      roughness: 0.28,
    }),
  );
  const hex = accentHex || '#FF9F43';
  const coreMat = getMat(`aa-core-${hex}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) }),
  );

  const base = new THREE.Mesh(
    getGeo('aa-base', () => new THREE.CylinderGeometry(0.56, 0.84, 0.75, 10)),
    armorMat,
  );
  base.position.y = 0.38;
  const shaft = new THREE.Mesh(
    getGeo('aa-shaft', () => new THREE.CylinderGeometry(0.38, 0.5, 0.75, 8)),
    armorMat,
  );
  shaft.position.y = 1.05;
  const turretHead = new THREE.Mesh(
    getGeo('aa-head', () => new THREE.SphereGeometry(0.46, 12, 10)),
    armorMat,
  );
  turretHead.position.y = 1.5;
  const glowBand = new THREE.Mesh(
    getGeo('aa-band', () => new THREE.TorusGeometry(0.5, 0.075, 8, 16)),
    coreMat,
  );
  glowBand.rotation.x = Math.PI / 2;
  glowBand.position.y = 1.5;

  const barrelGeo = getGeo('aa-barrel-geo', () => new THREE.CylinderGeometry(0.08, 0.115, 1.25, 8));
  const tipGeo = getGeo('aa-tip-geo', () => new THREE.SphereGeometry(0.105, 8, 8));
  for (const side of [-0.17, 0.17]) {
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(side, 2.02, 0.12);
    barrel.rotation.x = 0.24;
    const tip = new THREE.Mesh(tipGeo, coreMat);
    tip.position.set(side, 2.6, 0.26);
    g.add(barrel, tip);
  }

  g.add(base, shaft, turretHead, glowBand);
  return g;
}

/**
 * Стилизованный 3D-зверь на поверхности планеты:
 * - 4 разновидности силуэта (зверь, рогатый травоядный, гребнистый ящер, инопланетный прыгун)
 * - Отдельная голова, два контрастных белых глаза с тёмными зрачками
 * - 4 анимируемые лапы (`userData.legs`), которые двигаются при ходьбе!
 */
export function buildSurfaceCreatureMesh(colorHex: string, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const variant = Math.abs(seed) % 4;
  const bodyHex = colorHex || '#54B878';
  const crestHex = variant === 0 ? '#F5C242' : variant === 1 ? '#E87A30' : variant === 2 ? '#48BFE3' : '#C084FC';

  const bodyMat = getMat(`cr-body-${bodyHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bodyHex),
      roughness: 0.52,
      metalness: 0.08,
    }),
  );
  const crestMat = getMat(`cr-crest-${crestHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(crestHex),
      roughness: 0.45,
    }),
  );
  const scleraMat = getMat('cr-eye-white', () =>
    new THREE.MeshBasicMaterial({ color: '#FFFFFF' }),
  );
  const pupilMat = getMat('cr-eye-pupil', () =>
    new THREE.MeshBasicMaterial({ color: '#0F172A' }),
  );

  // 4 лапы с пивотом у бедра для плавной анимации шага!
  const legGeo = getGeo('cr-leg', () => {
    const geo = new THREE.CapsuleGeometry(0.075, 0.22, 4, 8);
    geo.translate(0, -0.14, 0);
    return geo;
  });
  const legSpreadZ = variant === 2 ? 0.26 : 0.21;
  const legOffsets: [number, number, number][] = [
    [-0.2, 0.34, legSpreadZ],
    [0.2, 0.34, legSpreadZ],
    [-0.2, 0.34, -legSpreadZ],
    [0.2, 0.34, -legSpreadZ],
  ];
  const legs: THREE.Mesh[] = [];
  for (const [lx, ly, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(lx, ly, lz);
    g.add(leg);
    legs.push(leg);
  }
  g.userData.legs = legs;

  // Тело (зависит от силуэта)
  const torso = new THREE.Mesh(
    getGeo('cr-torso', () => new THREE.SphereGeometry(0.34, 12, 10)),
    bodyMat,
  );
  if (variant === 1) {
    torso.scale.set(1.05, 0.92, 1.48); // Рогатый травоядный
  } else if (variant === 2) {
    torso.scale.set(0.84, 0.74, 1.65); // Гребнистый ящер
  } else if (variant === 3) {
    torso.scale.set(0.95, 1.05, 1.18); // Прыгун
  } else {
    torso.scale.set(0.94, 0.85, 1.4); // Классический четвероногий
  }
  torso.position.set(0, 0.45, 0);
  g.add(torso);

  // Шея + отдельная голова
  const neck = new THREE.Mesh(
    getGeo('cr-neck', () => new THREE.CylinderGeometry(0.11, 0.16, 0.28, 8)),
    bodyMat,
  );
  neck.position.set(0, 0.58, 0.36);
  neck.rotation.x = 0.45;
  g.add(neck);

  const head = new THREE.Mesh(
    getGeo('cr-head', () => new THREE.SphereGeometry(0.24, 10, 8)),
    bodyMat,
  );
  head.scale.set(0.96, 0.9, 1.24);
  head.position.set(0, 0.72, 0.48);
  g.add(head);

  // Два контрастных белых глаза с тёмными зрачками + рожки/ушки
  const scleraGeo = getGeo('cr-sclera', () => new THREE.SphereGeometry(0.068, 8, 6));
  const pupilGeo = getGeo('cr-pupil', () => new THREE.SphereGeometry(0.036, 6, 6));
  const hornGeo = getGeo('cr-horn', () => new THREE.ConeGeometry(0.055, 0.24, 6));

  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.position.set(side * 0.125, 0.77, 0.66);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.125, 0.77, 0.715);
    g.add(sclera, pupil);

    const horn = new THREE.Mesh(hornGeo, crestMat);
    if (variant === 1) {
      horn.position.set(side * 0.16, 0.92, 0.46);
      horn.rotation.z = -side * 0.55;
      horn.rotation.x = 0.25;
      horn.scale.set(1.2, 1.35, 1.2);
    } else {
      horn.position.set(side * 0.12, 0.92, 0.4);
      horn.rotation.z = -side * 0.38;
    }
    g.add(horn);
  }

  // Хвост и спинной гребень
  const tail = new THREE.Mesh(
    getGeo('cr-tail', () => new THREE.ConeGeometry(0.12, 0.56, 8)),
    bodyMat,
  );
  tail.rotation.x = -Math.PI * 0.62;
  tail.position.set(0, 0.42, -0.58);
  g.add(tail);

  const crest = new THREE.Mesh(
    getGeo('cr-crest-geo', () => new THREE.BoxGeometry(0.09, 0.18, 0.52)),
    crestMat,
  );
  crest.position.set(0, 0.72, -0.02);
  g.add(crest);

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
