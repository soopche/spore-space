import * as THREE from 'three';
import type { AnimalArchetype, NativeRaceType, PlanetBiome } from '../core/spaceContract';
import type { SpaceFactionId } from '../core/spaceFactions';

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

export interface CityVisualOptions {
  isHomeworld?: boolean;
  colonyLevel?: number;
  factionId?: SpaceFactionId | null;
}

interface CityPalette {
  wall: string;
  trim: string;
  road: string;
  roof: string;
  dome: string;
  window: string;
  glow: string;
  style: 'imperial' | 'trade' | 'corsair' | 'bio' | 'cyber' | 'nomad' | 'colony' | 'capital';
}

function resolveCityPalette(
  kind: 'colony' | 'enemy_base',
  accentHex: string,
  cleared: boolean,
  options?: CityVisualOptions,
): CityPalette {
  const isHomeworld = Boolean(options?.isHomeworld);
  const factionId = options?.factionId ?? null;
  const isFriendly = kind === 'colony' || cleared;

  if (isHomeworld && isFriendly) {
    return {
      wall: '#DCE7F2',
      trim: '#32526E',
      road: '#546E82',
      roof: '#2A4A66',
      dome: '#38E8FF',
      window: '#FFF0A8',
      glow: '#54E2A8',
      style: 'capital',
    };
  }

  if (!isFriendly && factionId) {
    switch (factionId) {
      case 'kron':
        return {
          wall: '#4A4E5C',
          trim: '#262933',
          road: '#353844',
          roof: '#7A1F28',
          dome: '#E63946',
          window: '#FFD166',
          glow: '#FF595E',
          style: 'imperial',
        };
      case 'vela':
        return {
          wall: '#D9ECEF',
          trim: '#296E75',
          road: '#6B99A1',
          roof: '#F5C242',
          dome: '#2EC4B6',
          window: '#FFF5C2',
          glow: '#38F2DF',
          style: 'trade',
        };
      case 'zark':
        return {
          wall: '#2D243B',
          trim: '#181224',
          road: '#3A2B4C',
          roof: '#6E1D58',
          dome: '#C056FF',
          window: '#FF70A6',
          glow: '#F43F5E',
          style: 'corsair',
        };
      case 'silva':
        return {
          wall: '#C8DFCE',
          trim: '#2D5944',
          road: '#61826B',
          roof: '#3C8C5E',
          dome: '#54E088',
          window: '#E8FFB7',
          glow: '#6EE7B7',
          style: 'bio',
        };
      case 'omicron':
        return {
          wall: '#6C8094',
          trim: '#243445',
          road: '#425568',
          roof: '#334E68',
          dome: '#48BFE3',
          window: '#A8F0FF',
          glow: '#38E8FF',
          style: 'cyber',
        };
      case 'ksar':
        return {
          wall: '#C79B6B',
          trim: '#5C3B24',
          road: '#8A6443',
          roof: '#B85422',
          dome: '#FF9F43',
          window: '#FFE999',
          glow: '#FFD166',
          style: 'nomad',
        };
    }
  }

  // Дружественная колония игрока (акцент по цвету ресурса планеты)
  const accent = accentHex || '#48D1F5';
  return {
    wall: isFriendly ? '#BCCEDB' : '#453B52',
    trim: isFriendly ? '#334F66' : '#251E2E',
    road: isFriendly ? '#536A7D' : '#352C40',
    roof: isFriendly ? '#2A4359' : '#3B2847',
    dome: isFriendly ? '#48D1F5' : accent,
    window: '#FFE89E',
    glow: isFriendly ? accent : accent,
    style: isFriendly ? 'colony' : 'imperial',
  };
}

/**
 * Крупный проработанный 3D-город на поверхности планеты (60 FPS, общие BufferGeometry/Material,
 * светящиеся emissive-окна, БЕЗ PointLight и БЕЗ castShadow):
 * - Глубокий фундамент-платформа (не висит на сферическом рельефе)
 * - Центральная многоярусная Цитадель / Ратуша с уникальной архитектурой 6 рас
 * - Жилые и промышленные кварталы разной высоты, дороги/бульвары, космодромные площадки и периметр
 * - Визуальный рост колоний по уровням (Ур. 1 → Ур. 4)
 * - Витринная «Столица и Космодром» на Родной планете (Акватерра) с орбитальным маяком
 */
export function buildCityBaseMesh(
  kind: 'colony' | 'enemy_base',
  accentHex: string,
  cleared: boolean,
  hasEnergyShield = false,
  options?: CityVisualOptions,
): THREE.Group {
  const group = new THREE.Group();
  const isHomeworld = Boolean(options?.isHomeworld && (kind === 'colony' || cleared));
  const rawLevel = options?.colonyLevel ?? (kind === 'enemy_base' && !cleared ? 3 : 1);
  const tier = isHomeworld ? 5 : Math.max(1, Math.min(4, Math.floor(rawLevel)));
  const pal = resolveCityPalette(kind, accentHex, cleared, options);

  const wallMat = getMat(`city2-wall-${pal.wall}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.wall),
      roughness: 0.56,
      metalness: 0.34,
    }),
  );
  const trimMat = getMat(`city2-trim-${pal.trim}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.trim),
      roughness: 0.44,
      metalness: 0.52,
    }),
  );
  const roadMat = getMat(`city2-road-${pal.road}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.road),
      roughness: 0.78,
      metalness: 0.16,
    }),
  );
  const roofMat = getMat(`city2-roof-${pal.roof}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.roof),
      roughness: 0.42,
      metalness: 0.46,
    }),
  );
  const domeMat = getMat(`city2-dome-${pal.dome}`, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.dome),
      emissive: new THREE.Color(pal.dome),
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.24,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const windowMat = getMat(`city2-win-${pal.window}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.window) }),
  );
  const glowMat = getMat(`city2-glow-${pal.glow}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow) }),
  );
  const padMat = getMat('city2-pad', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2E3E4E'),
      roughness: 0.52,
      metalness: 0.58,
    }),
  );
  const parkMat = getMat('city2-park', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#46A868'),
      roughness: 0.86,
      metalness: 0.05,
    }),
  );

  // 1. Глубокая ступенчатая платформа-фундамент (утоплена на -0.98, чтобы края никогда не висели на кривизне малых сфер и склонах!)
  const baseRadius = tier === 5 ? 5.15 : tier >= 4 ? 4.35 : tier === 3 ? 3.85 : tier === 2 ? 3.35 : 2.85;
  const plinth = new THREE.Mesh(
    getGeo(`city2-plinth-${tier}`, () =>
      new THREE.CylinderGeometry(baseRadius, baseRadius * 1.12, 1.26, 12),
    ),
    trimMat,
  );
  plinth.position.y = -0.35; // верх на y = +0.28, низ на y = -0.98
  group.add(plinth);

  const plaza = new THREE.Mesh(
    getGeo(`city2-plaza-${tier}`, () =>
      new THREE.CylinderGeometry(baseRadius * 0.94, baseRadius * 0.96, 0.1, 12),
    ),
    roadMat,
  );
  plaza.position.y = 0.31;
  group.add(plaza);

  // Дороги / бульвары (крестообразные проспекты + кольцевая разметка)
  const avenueLen = baseRadius * 1.82;
  const avenueGeo = getGeo(`city2-ave-${tier}`, () => new THREE.BoxGeometry(0.46, 0.06, avenueLen));
  const ave1 = new THREE.Mesh(avenueGeo, trimMat);
  ave1.position.y = 0.35;
  const ave2 = new THREE.Mesh(avenueGeo, trimMat);
  ave2.position.y = 0.35;
  ave2.rotation.y = Math.PI / 2;
  group.add(ave1, ave2);

  const ringRoad = new THREE.Mesh(
    getGeo(`city2-rroad-${tier}`, () => new THREE.TorusGeometry(baseRadius * 0.62, 0.08, 6, 20)),
    trimMat,
  );
  ringRoad.rotation.x = Math.PI / 2;
  ringRoad.position.y = 0.35;
  group.add(ringRoad);

  // Зелёные парковые террасы для Столицы и расы Сильва
  if (isHomeworld || pal.style === 'bio') {
    const parkRing = new THREE.Mesh(
      getGeo(`city2-park-${tier}`, () =>
        new THREE.CylinderGeometry(baseRadius * 0.72, baseRadius * 0.74, 0.05, 16),
      ),
      parkMat,
    );
    parkRing.position.y = 0.34;
    group.add(parkRing);
  }

  // 2. ЦЕНТРАЛЬНАЯ ЦИТАДЕЛЬ / РАТУША (уникальная архитектура по расам и уровню)
  const citScale = isHomeworld ? 1.38 : tier >= 4 ? 1.2 : tier === 3 ? 1.12 : tier === 2 ? 1.02 : 0.92;
  const citadel = new THREE.Group();
  citadel.position.y = 0.36;
  citadel.scale.setScalar(citScale);

  const podium = new THREE.Mesh(
    getGeo('city2-cit-pod', () => new THREE.CylinderGeometry(1.18, 1.38, 0.56, 8)),
    trimMat,
  );
  podium.position.y = 0.28;
  citadel.add(podium);

  const podWin = new THREE.Mesh(
    getGeo('city2-cit-pwin', () => new THREE.CylinderGeometry(1.22, 1.26, 0.14, 8)),
    windowMat,
  );
  podWin.position.y = 0.34;
  citadel.add(podWin);

  if (pal.style === 'imperial') {
    // Империя Крон: ступенчатый зиккурат с тяжёлыми бастионными рёбрами и боевым шпилем
    const t2 = new THREE.Mesh(
      getGeo('city2-kron-t2', () => new THREE.CylinderGeometry(0.86, 1.06, 0.92, 4)),
      wallMat,
    );
    t2.position.y = 0.98;
    t2.rotation.y = Math.PI / 4;
    const t3 = new THREE.Mesh(
      getGeo('city2-kron-t3', () => new THREE.CylinderGeometry(0.52, 0.72, 0.86, 4)),
      roofMat,
    );
    t3.position.y = 1.82;
    t3.rotation.y = Math.PI / 4;
    const wBand = new THREE.Mesh(
      getGeo('city2-kron-wb', () => new THREE.BoxGeometry(1.36, 0.16, 1.36)),
      windowMat,
    );
    wBand.position.y = 1.08;
    const spire = new THREE.Mesh(
      getGeo('city2-kron-sp', () => new THREE.ConeGeometry(0.28, 1.15, 4)),
      trimMat,
    );
    spire.position.y = 2.75;
    spire.rotation.y = Math.PI / 4;
    const crown = new THREE.Mesh(
      getGeo('city2-kron-cr', () => new THREE.OctahedronGeometry(0.24, 0)),
      glowMat,
    );
    crown.position.y = 3.38;
    citadel.add(t2, t3, wBand, spire, crown);
  } else if (pal.style === 'corsair') {
    // Синдикат Зарк: острые обсидиановые иглы-шпили + неоновые энерголезвия
    const core = new THREE.Mesh(
      getGeo('city2-zark-core', () => new THREE.CylinderGeometry(0.55, 1.02, 1.72, 6)),
      wallMat,
    );
    core.position.y = 1.38;
    const needle = new THREE.Mesh(
      getGeo('city2-zark-needle', () => new THREE.ConeGeometry(0.46, 1.75, 6)),
      roofMat,
    );
    needle.position.y = 3.05;
    const ring = new THREE.Mesh(
      getGeo('city2-zark-ring', () => new THREE.TorusGeometry(0.82, 0.08, 6, 6)),
      glowMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.95;
    citadel.add(core, needle, ring);
    const finGeo = getGeo('city2-zark-fin', () => new THREE.ConeGeometry(0.22, 1.85, 4));
    for (let f = 0; f < 4; f++) {
      const a = (f * Math.PI) / 2 + Math.PI / 4;
      const fin = new THREE.Mesh(finGeo, trimMat);
      fin.position.set(Math.cos(a) * 0.92, 1.25, Math.sin(a) * 0.92);
      fin.rotation.z = -Math.cos(a) * 0.22;
      fin.rotation.x = Math.sin(a) * 0.22;
      citadel.add(fin);
    }
  } else if (pal.style === 'cyber') {
    // Механоиды Омикрон: гексагональный техно-монолит и парящие голографические кольца
    const hex1 = new THREE.Mesh(
      getGeo('city2-omi-h1', () => new THREE.CylinderGeometry(0.76, 0.86, 1.65, 6)),
      wallMat,
    );
    hex1.position.y = 1.35;
    const hexWin = new THREE.Mesh(
      getGeo('city2-omi-hw', () => new THREE.CylinderGeometry(0.8, 0.82, 0.24, 6)),
      windowMat,
    );
    hexWin.position.y = 1.55;
    const hex2 = new THREE.Mesh(
      getGeo('city2-omi-h2', () => new THREE.CylinderGeometry(0.46, 0.62, 0.95, 6)),
      trimMat,
    );
    hex2.position.y = 2.55;
    const halo1 = new THREE.Mesh(
      getGeo('city2-omi-r1', () => new THREE.TorusGeometry(1.06, 0.065, 6, 18)),
      glowMat,
    );
    halo1.rotation.x = Math.PI / 2;
    halo1.position.y = 2.15;
    const halo2 = new THREE.Mesh(
      getGeo('city2-omi-r2', () => new THREE.TorusGeometry(0.74, 0.055, 6, 18)),
      glowMat,
    );
    halo2.rotation.x = Math.PI / 2;
    halo2.position.y = 2.95;
    const orb = new THREE.Mesh(
      getGeo('city2-omi-orb', () => new THREE.OctahedronGeometry(0.32, 0)),
      domeMat,
    );
    orb.position.y = 3.32;
    citadel.add(hex1, hexWin, hex2, halo1, halo2, orb);
  } else if (pal.style === 'bio') {
    // Хранители Сильвы: ярусные био-пагоды и светящийся изумрудный купол-сад
    const t1 = new THREE.Mesh(
      getGeo('city2-silva-t1', () => new THREE.CylinderGeometry(0.96, 1.08, 0.78, 12)),
      wallMat,
    );
    t1.position.y = 0.92;
    const canopy1 = new THREE.Mesh(
      getGeo('city2-silva-c1', () => new THREE.ConeGeometry(1.36, 0.36, 12)),
      roofMat,
    );
    canopy1.position.y = 1.44;
    const t2 = new THREE.Mesh(
      getGeo('city2-silva-t2', () => new THREE.CylinderGeometry(0.68, 0.78, 0.76, 12)),
      wallMat,
    );
    t2.position.y = 1.85;
    const dome = new THREE.Mesh(
      getGeo('city2-silva-dome', () =>
        new THREE.SphereGeometry(0.72, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      ),
      domeMat,
    );
    dome.position.y = 2.18;
    const spire = new THREE.Mesh(
      getGeo('city2-silva-sp', () => new THREE.ConeGeometry(0.16, 0.85, 8)),
      glowMat,
    );
    spire.position.y = 3.18;
    citadel.add(t1, canopy1, t2, dome, spire);
  } else if (pal.style === 'nomad') {
    // Кочевники Ксар: песчано-бронзовый бастион с золотым куполом и парными солнечными иглами
    const keep = new THREE.Mesh(
      getGeo('city2-ksar-k', () => new THREE.CylinderGeometry(0.92, 1.12, 1.15, 8)),
      wallMat,
    );
    keep.position.y = 1.12;
    const dome = new THREE.Mesh(
      getGeo('city2-ksar-d', () =>
        new THREE.SphereGeometry(0.88, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      ),
      domeMat,
    );
    dome.position.y = 1.65;
    const solarRing = new THREE.Mesh(
      getGeo('city2-ksar-sr', () => new THREE.TorusGeometry(1.16, 0.06, 6, 20)),
      glowMat,
    );
    solarRing.rotation.x = Math.PI / 2;
    solarRing.position.y = 1.68;
    citadel.add(keep, dome, solarRing);
    const needleGeo = getGeo('city2-ksar-nd', () => new THREE.CylinderGeometry(0.08, 0.18, 2.55, 6));
    for (const sx of [-0.95, 0.95]) {
      const nd = new THREE.Mesh(needleGeo, roofMat);
      nd.position.set(sx, 1.68, 0);
      const tip = new THREE.Mesh(
        getGeo('city2-ksar-tip', () => new THREE.OctahedronGeometry(0.18, 0)),
        glowMat,
      );
      tip.position.set(sx, 3.04, 0);
      citadel.add(nd, tip);
    }
  } else {
    // Торговцы Вела / Колония игрока / Столица Акватерры: светлая высокая башня с куполом и крыльями-ребрами
    const tower = new THREE.Mesh(
      getGeo('city2-std-tw', () => new THREE.CylinderGeometry(0.78, 1.02, 1.32, 12)),
      wallMat,
    );
    tower.position.y = 1.18;
    const win1 = new THREE.Mesh(
      getGeo('city2-std-w1', () => new THREE.CylinderGeometry(0.89, 0.95, 0.16, 12)),
      windowMat,
    );
    win1.position.y = 1.12;
    const win2 = new THREE.Mesh(
      getGeo('city2-std-w2', () => new THREE.CylinderGeometry(0.81, 0.85, 0.14, 12)),
      windowMat,
    );
    win2.position.y = 1.56;
    const dome = new THREE.Mesh(
      getGeo('city2-std-dome', () =>
        new THREE.SphereGeometry(0.84, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      ),
      domeMat,
    );
    dome.position.y = 1.82;
    const spire = new THREE.Mesh(
      getGeo('city2-std-sp', () => new THREE.CylinderGeometry(0.05, 0.16, 1.05, 8)),
      roofMat,
    );
    spire.position.y = 2.95;
    const beacon = new THREE.Mesh(
      getGeo('city2-std-bc', () => new THREE.SphereGeometry(0.18, 10, 8)),
      glowMat,
    );
    beacon.position.y = 3.52;
    citadel.add(tower, win1, win2, dome, spire, beacon);

    // Архитектурные рёбра-контрфорсы вокруг башни (особенно на Веле и Столице)
    const finGeo = getGeo('city2-std-fin', () => new THREE.BoxGeometry(0.16, 1.55, 0.44));
    for (let f = 0; f < 4; f++) {
      const ang = (f * Math.PI) / 2;
      const fin = new THREE.Mesh(finGeo, pal.style === 'trade' ? roofMat : trimMat);
      fin.position.set(Math.cos(ang) * 0.92, 1.18, Math.sin(ang) * 0.92);
      fin.rotation.y = -ang + Math.PI / 2;
      citadel.add(fin);
    }
  }
  group.add(citadel);

  // 3. ВНУТРЕННИЙ КВАРТАЛ ЗДАНИЙ (6 разновысотных зданий с окнами вокруг площади — уже с Ур. 1!)
  const bldgBoxGeo = getGeo('city2-bldg-box', () => new THREE.BoxGeometry(1, 1, 1));
  const bldgWinGeo = getGeo('city2-bldg-win', () => new THREE.BoxGeometry(1.04, 0.14, 1.04));
  const bldgRoofCone = getGeo('city2-bldg-rcone', () => new THREE.ConeGeometry(0.68, 0.42, 4));
  const bldgRoofDome = getGeo('city2-bldg-rdome', () =>
    new THREE.SphereGeometry(0.46, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  );

  const innerCount = 6;
  const innerRadius = isHomeworld ? 2.25 : 1.98;
  for (let i = 0; i < innerCount; i++) {
    const ang = (i / innerCount) * Math.PI * 2 + Math.PI / 6;
    // Оставляем широкий парадный проезд спереди (z > 0)
    if (Math.abs(Math.sin(ang) - 1) < 0.08 && Math.abs(Math.cos(ang)) < 0.3) continue;
    const bx = Math.cos(ang) * innerRadius;
    const bz = Math.sin(ang) * innerRadius;
    const h = 0.78 + ((i * 37) % 5) * 0.22 + (tier >= 3 ? 0.26 : 0);
    const w = 0.58 + (i % 2) * 0.16;

    const body = new THREE.Mesh(bldgBoxGeo, wallMat);
    body.scale.set(w, h, w * 0.92);
    body.position.set(bx, 0.36 + h * 0.5, bz);
    body.rotation.y = -ang;
    group.add(body);

    const winBand = new THREE.Mesh(bldgWinGeo, windowMat);
    winBand.scale.set(w, 1, w * 0.92);
    winBand.position.set(bx, 0.36 + h * 0.65, bz);
    winBand.rotation.y = -ang;
    group.add(winBand);

    if (h > 1.05) {
      const winBandLow = new THREE.Mesh(bldgWinGeo, windowMat);
      winBandLow.scale.set(w, 1, w * 0.92);
      winBandLow.position.set(bx, 0.36 + h * 0.32, bz);
      winBandLow.rotation.y = -ang;
      group.add(winBandLow);
    }

    const useDomeRoof = pal.style === 'trade' || pal.style === 'bio' || pal.style === 'nomad';
    const roof = new THREE.Mesh(useDomeRoof ? bldgRoofDome : bldgRoofCone, roofMat);
    roof.scale.setScalar(w * 0.9);
    roof.position.set(bx, 0.36 + h + (useDomeRoof ? 0 : 0.18 * w), bz);
    roof.rotation.y = -ang + Math.PI / 4;
    group.add(roof);
  }

  // 4. ВНЕШНИЙ ЖИЛОЙ И ДЕЛОВОЙ РАЙОН (Ур. 2+ — 8 разновысотных башен и небоскрёбов!)
  if (tier >= 2) {
    const outerCount = tier >= 5 ? 12 : tier >= 4 ? 10 : 8;
    const outerDist = isHomeworld ? 3.55 : tier >= 4 ? 3.12 : tier === 3 ? 2.86 : 2.55;
    for (let i = 0; i < outerCount; i++) {
      const ang = (i / outerCount) * Math.PI * 2 + 0.24;
      // Не перекрываем площадку космодрома спереди (+Z) и боковую (для Ур. 3+)
      if (Math.sin(ang) > 0.84) continue;
      if (tier >= 3 && Math.cos(ang) > 0.86) continue;

      const ox = Math.cos(ang) * outerDist;
      const oz = Math.sin(ang) * outerDist;
      const tall = i % 3 === 0;
      const h = (tall ? 1.55 : 0.86) + ((i * 19) % 4) * 0.18 + (isHomeworld ? 0.35 : 0);
      const w = tall ? 0.54 : 0.68;

      const tower = new THREE.Mesh(bldgBoxGeo, i % 2 === 0 ? wallMat : trimMat);
      tower.scale.set(w, h, w);
      tower.position.set(ox, 0.36 + h * 0.5, oz);
      tower.rotation.y = -ang;
      group.add(tower);

      const wb1 = new THREE.Mesh(bldgWinGeo, windowMat);
      wb1.scale.set(w, 1, w);
      wb1.position.set(ox, 0.36 + h * 0.72, oz);
      wb1.rotation.y = -ang;
      group.add(wb1);

      if (h > 1.15) {
        const wb2 = new THREE.Mesh(bldgWinGeo, windowMat);
        wb2.scale.set(w, 1, w);
        wb2.position.set(ox, 0.36 + h * 0.38, oz);
        wb2.rotation.y = -ang;
        group.add(wb2);
      }

      if (tall) {
        const cap = new THREE.Mesh(bldgBoxGeo, roofMat);
        cap.scale.set(w * 0.84, 0.14, w * 0.84);
        cap.position.set(ox, 0.36 + h + 0.07, oz);
        cap.rotation.y = -ang;
        const ant = new THREE.Mesh(
          getGeo('city2-ant', () => new THREE.CylinderGeometry(0.03, 0.06, 0.65, 6)),
          glowMat,
        );
        ant.position.set(ox, 0.36 + h + 0.38, oz);
        group.add(cap, ant);
      } else {
        const cap = new THREE.Mesh(bldgBoxGeo, roofMat);
        cap.scale.set(w * 0.9, 0.1, w * 0.9);
        cap.position.set(ox, 0.36 + h + 0.05, oz);
        cap.rotation.y = -ang;
        group.add(cap);
      }
    }
  }

  // 5. КОСМОДРОМНЫЕ ПОСАДОЧНЫЕ ПЛОЩАДКИ (1 площадка с Ур. 1, 2-я с Ур. 3, Гранд-Космодром на Родной планете!)
  const addLandingPad = (px: number, pz: number, padScale: number, withControlTower: boolean) => {
    const padGrp = new THREE.Group();
    padGrp.position.set(px, 0.36, pz);
    padGrp.scale.setScalar(padScale);

    const apron = new THREE.Mesh(
      getGeo('city2-pad-apron', () => new THREE.CylinderGeometry(0.95, 1.14, 0.96, 10)),
      padMat,
    );
    apron.position.y = -0.38; // глубоко в грунт даже на малых сферах!
    const ring = new THREE.Mesh(
      getGeo('city2-pad-ring', () => new THREE.TorusGeometry(0.76, 0.065, 6, 20)),
      glowMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    const crossH = new THREE.Mesh(
      getGeo('city2-pad-ch', () => new THREE.BoxGeometry(0.62, 0.04, 0.12)),
      windowMat,
    );
    crossH.position.y = 0.11;
    const crossV = new THREE.Mesh(
      getGeo('city2-pad-cv', () => new THREE.BoxGeometry(0.12, 0.04, 0.62)),
      windowMat,
    );
    crossV.position.y = 0.11;
    padGrp.add(apron, ring, crossH, crossV);

    if (withControlTower) {
      const ctrl = new THREE.Mesh(
        getGeo('city2-pad-ctrl', () => new THREE.BoxGeometry(0.42, 1.35, 0.42)),
        wallMat,
      );
      ctrl.position.set(1.05, 0.65, -0.35);
      const deck = new THREE.Mesh(
        getGeo('city2-pad-deck', () => new THREE.CylinderGeometry(0.36, 0.28, 0.34, 8)),
        domeMat,
      );
      deck.position.set(1.05, 1.48, -0.35);
      const gantry = new THREE.Mesh(
        getGeo('city2-pad-gantry', () => new THREE.BoxGeometry(0.18, 0.92, 0.28)),
        trimMat,
      );
      gantry.position.set(-0.92, 0.46, 0);
      padGrp.add(ctrl, deck, gantry);
    }

    group.add(padGrp);
  };

  if (isHomeworld) {
    // Витринный Гранд-Космодром Столицы Акватерры!
    addLandingPad(0, 4.45, 1.42, true);
    addLandingPad(4.25, 0.35, 1.05, false);
    addLandingPad(-4.25, 0.35, 1.05, false);
  } else {
    addLandingPad(0, baseRadius * 0.82, tier >= 3 ? 1.05 : 0.88, tier >= 3);
    if (tier >= 3) {
      addLandingPad(baseRadius * 0.84, 0, 0.92, false);
    }
  }

  // 6. КРЕПОСТНАЯ СТЕНА, УГЛОВЫЕ БАСТИОНЫ И ЭНЕРГОПИЛОНЫ ПЕРИМЕТРА (Ур. 3+ и Столица)
  const wallRadius = baseRadius * 0.91;
  const perimeterWall = new THREE.Mesh(
    getGeo(`city2-pwall-${tier}`, () =>
      new THREE.CylinderGeometry(wallRadius, wallRadius * 1.03, tier >= 3 ? 0.56 : 0.36, 12, 1, true),
    ),
    trimMat,
  );
  perimeterWall.position.y = tier >= 3 ? 0.52 : 0.44;
  group.add(perimeterWall);

  const bastionCount = tier >= 4 ? 8 : 4;
  const bastionGeo = getGeo('city2-bastion', () => new THREE.CylinderGeometry(0.32, 0.44, 1.05, 8));
  const bastionCapGeo = getGeo('city2-bcap', () => new THREE.ConeGeometry(0.38, 0.45, 8));
  const pylonGeo = getGeo('city2-pylon', () => new THREE.CylinderGeometry(0.12, 0.24, 1.55, 6));
  const pylonOrbGeo = getGeo('city2-porb', () => new THREE.OctahedronGeometry(0.2, 0));

  for (let i = 0; i < bastionCount; i++) {
    const ang = (i / bastionCount) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(ang) * wallRadius;
    const bz = Math.sin(ang) * wallRadius;
    if (tier >= 4 && i % 2 === 1) {
      // Энергопилон высокого уровня
      const pylon = new THREE.Mesh(pylonGeo, trimMat);
      pylon.position.set(bx, 0.98, bz);
      const orb = new THREE.Mesh(pylonOrbGeo, glowMat);
      orb.position.set(bx, 1.88, bz);
      group.add(pylon, orb);
    } else {
      const bTower = new THREE.Mesh(bastionGeo, wallMat);
      bTower.position.set(bx, 0.72, bz);
      const bCap = new THREE.Mesh(bastionCapGeo, roofMat);
      bCap.position.set(bx, 1.44, bz);
      const bLight = new THREE.Mesh(pylonOrbGeo, glowMat);
      bLight.scale.setScalar(0.65);
      bLight.position.set(bx, 1.72, bz);
      group.add(bTower, bCap, bLight);
    }
  }

  // Сигнальное светящееся кольцо по периметру города
  const halo = new THREE.Mesh(
    getGeo(`city2-halo-${tier}`, () => new THREE.TorusGeometry(baseRadius * 1.01, 0.085, 6, 28)),
    glowMat,
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.26;
  group.add(halo);

  // Голографическая корона (Ур. 4+) и высокий орбитальный маяк Столицы (Родная планета)
  if (tier >= 4) {
    const skyRing = new THREE.Mesh(
      getGeo(`city2-skyring-${tier}`, () => new THREE.TorusGeometry(isHomeworld ? 2.15 : 1.65, 0.06, 6, 24)),
      glowMat,
    );
    skyRing.rotation.x = Math.PI / 2;
    skyRing.position.y = isHomeworld ? 4.35 : 3.55;
    group.add(skyRing);
  }

  if (isHomeworld) {
    const beaconBeamMat = getMat('city2-capital-beam', () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#38E8FF'),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const beaconBeam = new THREE.Mesh(
      getGeo('city2-capital-beam-geo', () => new THREE.CylinderGeometry(0.14, 0.44, 5.2, 10, 1, true)),
      beaconBeamMat,
    );
    beaconBeam.position.y = 7.1;
    group.add(beaconBeam);
  }

  // Энергетический купол щита (виден на вражеской цитадели, пока живы ПВО периметра!)
  if (kind === 'enemy_base' && !cleared) {
    const shieldMat = getMat('city2-shield-mat', () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#48BFE3'),
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const shieldDome = new THREE.Mesh(
      getGeo('city2-shield-dome', () =>
        new THREE.SphereGeometry(4.55, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      ),
      shieldMat,
    );
    shieldDome.position.y = 0.2;
    shieldDome.visible = hasEnergyShield;
    group.userData.shieldDome = shieldDome;
    group.add(shieldDome);
  }

  return group;
}

/**
 * Мощная бронированная оборонительная башня ПВО или усиленная заброшенная крепость-вышка:
 * - Массивный восьмиугольный бронированный фундамент с контрфорсами (утоплен в рельеф)
 * - Укреплённый корпус с пульсирующим энергореактором (`userData.reactorCore`)
 * - Поворотная орудийная башня (`userData.turretHead`) с 2–4 тяжёлыми плазменными стволами
 * - Видимый слой повреждений < 40% HP (`userData.damageGroup`: дым и искры!)
 * Все геометрии и материалы — из общего кеша (60 FPS, без PointLight/castShadow).
 */
export function buildSurfaceTurretMesh(
  accentHex: string,
  isEliteTower = false,
  salvoCount = 1,
  provoked = false,
  hpRatio = 1,
): THREE.Group {
  const g = new THREE.Group();
  const armorMat = getMat(isEliteTower ? 'aa2-armor-elite' : 'aa2-armor-std', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isEliteTower ? '#262136' : '#354556'),
      metalness: isEliteTower ? 0.72 : 0.62,
      roughness: isEliteTower ? 0.3 : 0.38,
    }),
  );
  const darkPlateMat = getMat(isEliteTower ? 'aa2-plate-elite' : 'aa2-plate-std', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isEliteTower ? '#171324' : '#212D3A'),
      metalness: 0.78,
      roughness: 0.34,
    }),
  );
  const barrelMat = getMat('aa2-barrel', () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#BDD4E6'),
      metalness: 0.76,
      roughness: 0.24,
    }),
  );
  const hex = provoked ? '#FF3B30' : accentHex || '#FF9F1C';
  const coreMat = getMat(`aa2-core-${hex}`, () =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) }),
  );
  const whiteHotMat = getMat('aa2-whitehot', () =>
    new THREE.MeshBasicMaterial({ color: '#FFF6CC' }),
  );

  // 1. Массивный восьмиугольный фундамент-бастион (глубоко в грунт до y = -0.72)
  const plinth = new THREE.Mesh(
    getGeo('aa2-plinth', () => new THREE.CylinderGeometry(1.16, 1.58, 1.24, 8)),
    darkPlateMat,
  );
  plinth.position.y = -0.11;
  g.add(plinth);

  const upperBase = new THREE.Mesh(
    getGeo('aa2-ubase', () => new THREE.CylinderGeometry(0.88, 1.18, 0.56, 8)),
    armorMat,
  );
  upperBase.position.y = 0.76;
  g.add(upperBase);

  // 8 тяжёлых наклонных контрфорсов вокруг основания
  const buttressGeo = getGeo('aa2-buttress', () => new THREE.BoxGeometry(0.24, 0.88, 0.52));
  for (let b = 0; b < 8; b++) {
    const a = (b / 8) * Math.PI * 2;
    const bt = new THREE.Mesh(buttressGeo, darkPlateMat);
    bt.position.set(Math.cos(a) * 1.14, 0.44, Math.sin(a) * 1.14);
    bt.rotation.y = -a + Math.PI / 2;
    bt.rotation.x = 0.28;
    g.add(bt);
  }

  // Сигнальное кольцо вокруг бастиона
  const baseGlowRing = new THREE.Mesh(
    getGeo('aa2-basering', () => new THREE.TorusGeometry(1.26, 0.075, 6, 16)),
    coreMat,
  );
  baseGlowRing.rotation.x = Math.PI / 2;
  baseGlowRing.position.y = 0.52;
  g.add(baseGlowRing);

  // 2. Укреплённый бронированный ствол башни + внутренний светящийся реактор
  const shaftH = isEliteTower ? 1.52 : 1.18;
  const shaftY = 1.04 + shaftH * 0.5;
  const shaft = new THREE.Mesh(
    getGeo(`aa2-shaft-${isEliteTower ? 'e' : 's'}`, () =>
      new THREE.CylinderGeometry(0.56, 0.76, shaftH, 8),
    ),
    armorMat,
  );
  shaft.position.y = shaftY;
  g.add(shaft);

  // 4 вертикальных бронеребра корпуса
  const ribGeo = getGeo(`aa2-rib-${isEliteTower ? 'e' : 's'}`, () =>
    new THREE.BoxGeometry(0.2, shaftH * 1.04, 0.34),
  );
  for (let r = 0; r < 4; r++) {
    const ang = (r * Math.PI) / 2 + Math.PI / 4;
    const rib = new THREE.Mesh(ribGeo, darkPlateMat);
    rib.position.set(Math.cos(ang) * 0.68, shaftY, Math.sin(ang) * 0.68);
    rib.rotation.y = -ang + Math.PI / 2;
    g.add(rib);
  }

  // Светящееся ядро энергореактора (пульсирует в анимации!)
  const reactorCore = new THREE.Mesh(
    getGeo('aa2-reactor', () => new THREE.OctahedronGeometry(isEliteTower ? 0.52 : 0.42, 1)),
    coreMat,
  );
  reactorCore.position.y = shaftY + 0.06;
  const reactorRing = new THREE.Mesh(
    getGeo(`aa2-rring-${isEliteTower ? 'e' : 's'}`, () =>
      new THREE.TorusGeometry(isEliteTower ? 0.86 : 0.72, 0.075, 6, 18),
    ),
    coreMat,
  );
  reactorRing.rotation.x = Math.PI / 2;
  reactorRing.position.y = shaftY + 0.06;
  g.add(reactorCore, reactorRing);
  g.userData.reactorCore = reactorCore;

  // Дополнительные внешние щитовые пилоны на тяжёлой элитной мега-башне
  if (isEliteTower) {
    const upperRing = new THREE.Mesh(
      getGeo('aa2-elite-uring', () => new THREE.TorusGeometry(1.06, 0.07, 6, 18)),
      coreMat,
    );
    upperRing.rotation.x = Math.PI / 2;
    upperRing.position.y = 1.24;
    g.add(upperRing);

    const wingGeo = getGeo('aa2-elite-wing', () => new THREE.BoxGeometry(0.22, 1.48, 0.56));
    for (let w = 0; w < 4; w++) {
      const a = (w * Math.PI) / 2;
      const wing = new THREE.Mesh(wingGeo, darkPlateMat);
      wing.position.set(Math.cos(a) * 1.06, 1.56, Math.sin(a) * 1.06);
      wing.rotation.y = -a + Math.PI / 2;
      wing.rotation.x = -0.18;
      g.add(wing);
    }
  }

  // 3. ПОВОРОТНАЯ ОРУДИЙНАЯ БАШНЯ (`userData.turretHead` вращается в сторону корабля игрока!)
  const headY = isEliteTower ? 2.62 : 2.26;
  const turretHead = new THREE.Group();
  turretHead.position.y = headY;

  const collar = new THREE.Mesh(
    getGeo('aa2-collar', () => new THREE.CylinderGeometry(0.68, 0.74, 0.24, 10)),
    darkPlateMat,
  );
  collar.position.y = -0.14;

  const breech = new THREE.Mesh(
    getGeo(`aa2-breech-${isEliteTower ? 'e' : 's'}`, () =>
      new THREE.BoxGeometry(isEliteTower ? 1.22 : 0.96, 0.64, isEliteTower ? 1.26 : 1.02),
    ),
    armorMat,
  );
  breech.position.y = 0.24;

  const cap = new THREE.Mesh(
    getGeo(`aa2-cap-${isEliteTower ? 'e' : 's'}`, () =>
      new THREE.CylinderGeometry(isEliteTower ? 0.52 : 0.42, isEliteTower ? 0.68 : 0.54, 0.28, 8),
    ),
    darkPlateMat,
  );
  cap.position.y = 0.68;

  // Яркий целеуказатель / прицельный визор спереди (+Z)
  const visor = new THREE.Mesh(
    getGeo('aa2-visor', () => new THREE.BoxGeometry(0.56, 0.2, 0.14)),
    coreMat,
  );
  visor.position.set(0, 0.28, isEliteTower ? 0.64 : 0.52);

  turretHead.add(collar, breech, cap, visor);

  if (isEliteTower) {
    const crownCrystal = new THREE.Mesh(
      getGeo('aa2-elite-crown', () => new THREE.OctahedronGeometry(0.32, 0)),
      coreMat,
    );
    crownCrystal.position.y = 1.08;
    turretHead.add(crownCrystal);
  }

  // Тяжёлые сдвоенные (2) или многоствольные (2–4) плазменные орудия, направленные вперёд (+Z) и слегка вверх (+Y)
  const barrelCount = Math.max(2, Math.min(4, isEliteTower ? Math.max(2, salvoCount) : 2));
  const barrelLen = isEliteTower ? 1.72 : 1.42;
  const barrelGeo = getGeo(`aa2-bgeo-${isEliteTower ? 'e' : 's'}`, () =>
    new THREE.CylinderGeometry(0.115, 0.165, barrelLen, 8),
  );
  const sleeveGeo = getGeo('aa2-sleeve', () => new THREE.CylinderGeometry(0.18, 0.2, 0.42, 8));
  const muzzleGeo = getGeo('aa2-muzzle', () => new THREE.TorusGeometry(0.14, 0.042, 6, 12));
  const muzzleOrbGeo = getGeo('aa2-morb', () => new THREE.SphereGeometry(0.115, 8, 8));

  const barrelPitch = 0.42; // приподняты в небо под углом ~24°
  const barrelOffsets: Array<[number, number]> =
    barrelCount === 2
      ? [
          [-0.32, 0.28],
          [0.32, 0.28],
        ]
      : barrelCount === 3
        ? [
            [-0.4, 0.22],
            [0.4, 0.22],
            [0, 0.52],
          ]
        : [
            [-0.42, 0.16],
            [0.42, 0.16],
            [-0.3, 0.48],
            [0.3, 0.48],
          ];

  for (const [ox, oy] of barrelOffsets) {
    const mount = new THREE.Group();
    mount.position.set(ox, oy, 0.32);
    mount.rotation.x = Math.PI / 2 - barrelPitch; // +Y цилиндра направлен вперёд (+Z) и вверх (+Y)

    const tube = new THREE.Mesh(barrelGeo, barrelMat);
    tube.position.y = barrelLen * 0.5;
    const sleeve = new THREE.Mesh(sleeveGeo, darkPlateMat);
    sleeve.position.y = barrelLen * 0.25;
    const coil = new THREE.Mesh(muzzleGeo, coreMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = barrelLen * 0.82;
    const glowTip = new THREE.Mesh(muzzleOrbGeo, whiteHotMat);
    glowTip.position.y = barrelLen + 0.04;

    mount.add(tube, sleeve, coil, glowTip);
    turretHead.add(mount);
  }

  g.add(turretHead);
  g.userData.turretHead = turretHead;

  // 4. ВИДИМОЕ СОСТОЯНИЕ ПОВРЕЖДЕНИЯ (< 40% HP): тёмный дым + яркие электрические искры!
  const damageGroup = new THREE.Group();
  damageGroup.visible = hpRatio < 0.4;
  const smokeMat = getMat('aa2-dmg-smoke', () =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#2B3038'),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  const sparkMat = getMat('aa2-dmg-spark', () =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFB703'),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const smokeGeo = getGeo('aa2-dmg-sgeo', () => new THREE.DodecahedronGeometry(0.36, 0));
  const sparkGeo = getGeo('aa2-dmg-kgeo', () => new THREE.OctahedronGeometry(0.16, 0));

  const smokePuffs: THREE.Mesh[] = [];
  for (let s = 0; s < 4; s++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    puff.position.set(Math.cos(s * 1.6) * 0.42, headY + 0.35 + s * 0.48, Math.sin(s * 1.6) * 0.42);
    puff.userData.phase = s * 0.25;
    puff.userData.baseX = puff.position.x;
    puff.userData.baseZ = puff.position.z;
    puff.userData.baseY = headY + 0.22;
    damageGroup.add(puff);
    smokePuffs.push(puff);
  }

  const sparkShards: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    const spark = new THREE.Mesh(sparkGeo, sparkMat);
    const a = (k / 5) * Math.PI * 2;
    spark.position.set(Math.cos(a) * 0.72, shaftY + 0.35 + (k % 2) * 0.45, Math.sin(a) * 0.72);
    spark.userData.phase = k * 1.25;
    spark.userData.baseY = spark.position.y;
    damageGroup.add(spark);
    sparkShards.push(spark);
  }

  damageGroup.userData.smokePuffs = smokePuffs;
  damageGroup.userData.sparkShards = sparkShards;
  g.add(damageGroup);
  g.userData.damageGroup = damageGroup;

  return g;
}

/**
 * Крупный светящийся энерго-шар башни ПВО / нейтральной вышки (БЕЗ PointLight и БЕЗ castShadow!).
 * Имеет раскалённое белое ядро, плазменную оболочку, яркую ауру и хвост-шлейф вдоль вектора полёта.
 */
export function buildEnergyOrbMesh(
  colorHex: string,
  radius: number,
  isElite = false,
): THREE.Group {
  const grp = new THREE.Group();
  const r = Math.max(0.65, radius);

  const coreMat = getMat('orb-core-white', () =>
    new THREE.MeshBasicMaterial({ color: '#FFFCE0' }),
  );
  const shellMat = getMat(`orb-shell-${colorHex}`, () =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const auraMat = getMat(`orb-aura-${colorHex}`, () =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const sphereGeo = getGeo('orb-unit-sphere', () => new THREE.SphereGeometry(1, 12, 10));
  const tailGeo = getGeo('orb-unit-tail', () => new THREE.ConeGeometry(0.76, 3.2, 10, 1, true));

  const core = new THREE.Mesh(sphereGeo, coreMat);
  core.scale.setScalar(r * 0.56);

  const shell = new THREE.Mesh(sphereGeo, shellMat);
  shell.scale.setScalar(r * 0.94);

  const aura = new THREE.Mesh(sphereGeo, auraMat);
  aura.scale.setScalar(r * 1.48);

  // Плазменный шлейф позади шара (-Z при ориентации к +Z)
  const tail = new THREE.Mesh(tailGeo, auraMat);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(r * 0.85, r * 0.95, r * 0.85);
  tail.position.z = -r * 1.55;

  grp.add(core, shell, aura, tail);

  if (isElite) {
    const ring = new THREE.Mesh(
      getGeo('orb-elite-ring', () => new THREE.TorusGeometry(1.18, 0.12, 6, 16)),
      shellMat,
    );
    ring.scale.setScalar(r);
    grp.add(ring);
    grp.userData.orbRing = ring;
  }

  return grp;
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
