/**
 * Чистая математика 3D-рельефа сферических планет, уровня воды, фонового ландшафта
 * (горы, скалы, кратеры, фоновые рощи) и лимитов размещения экосистемы.
 * Без зависимостей от THREE / DOM — 100% детерминирована и тестируется через node:test.
 */

import type {
  FloraArchetype,
  PlanetBiome,
  PlanetData,
  PlanetSizeClass,
} from './spaceContract';

export interface PlanetTerrainParams {
  seed: number;
  biome: PlanetBiome;
  tScore: 0 | 1 | 2 | 3;
  temperature: number;
  atmosphere: number;
  isHomeworld?: boolean;
  sizeClass?: PlanetSizeClass;
}

export interface TerrainSample {
  /** Итоговая нормализованная высота поверхности (-0.45 .. +1.05), 0 = уровень моря */
  height: number;
  /** Исходное значение континентального шума (0..1) */
  rawElevation: number;
  /** Интенсивность русла реки (0..1) */
  riverFactor: number;
  /** Глубина кратера (0..1) */
  craterDepth: number;
  /** Высота горного хребта (0..1) */
  ridgeHeight: number;
  /** Порог уровня моря в шкале rawElevation */
  seaLevel: number;
  /** Наличие жидкой воды (0 = сухо/лёд/лава на T0, 1 = полноценные океаны/озёра/реки) */
  waterPresence: number;
  /** Находится ли точка под поверхностью жидкой воды */
  isUnderwater: boolean;
  /** Береговая кромка (песок/прибой) */
  isBeach: boolean;
  /** Горный пояс / скалы */
  isMountain: boolean;
  /** Полярная снежная шапка */
  isPolarIce: boolean;
  /** Чистая просторная долина вокруг Столицы Родной планеты */
  isHomeClearing: boolean;
}

export interface PlanetPlacementLimits {
  maxFlora: number;
  maxCreatures: number;
  maxNatives: number;
}

export interface PlanetEcosystemCounts {
  flora: number;
  creatures: number;
  natives: number;
}

export interface BackgroundMountainInstance {
  nx: number;
  ny: number;
  nz: number;
  surfaceRadius: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yaw: number;
  kind: 'mountain' | 'volcano' | 'crater' | 'rock';
  colorHex: string;
  snowCap: boolean;
}

export interface BackgroundFloraInstance {
  nx: number;
  ny: number;
  nz: number;
  surfaceRadius: number;
  scale: number;
  yaw: number;
  archetype: FloraArchetype;
  colorHex: string;
  /** Минимальный порог озеленения (0..1), при котором это дерево/куст проявляется */
  appearThreshold: number;
}

export interface BackgroundLandscapePlan {
  mountains: BackgroundMountainInstance[];
  flora: BackgroundFloraInstance[];
}

export interface InteractiveFloraSpec {
  archetype: FloraArchetype;
  name: string;
  color: string;
  secondaryColor: string;
  minScale: number;
  maxScale: number;
}

// ============================================================================
// Детерминированный 3D value-noise на единичной сфере (без швов и полюсных артефактов)
// ============================================================================

function hash3D(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    (Math.imul(ix | 0, 374761393) +
      Math.imul(iy | 0, 668265263) +
      Math.imul(iz | 0, 2147483647) +
      Math.imul(seed | 0, 1442695041)) |
    0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);

  const n000 = hash3D(ix, iy, iz, seed);
  const n100 = hash3D(ix + 1, iy, iz, seed);
  const n010 = hash3D(ix, iy + 1, iz, seed);
  const n110 = hash3D(ix + 1, iy + 1, iz, seed);
  const n001 = hash3D(ix, iy, iz + 1, seed);
  const n101 = hash3D(ix + 1, iy, iz + 1, seed);
  const n011 = hash3D(ix, iy + 1, iz + 1, seed);
  const n111 = hash3D(ix + 1, iy + 1, iz + 1, seed);

  const x00 = n000 + (n100 - n000) * fx;
  const x10 = n010 + (n110 - n010) * fx;
  const x01 = n001 + (n101 - n001) * fx;
  const x11 = n011 + (n111 - n011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

export function fbm3D(
  nx: number,
  ny: number,
  nz: number,
  seed: number,
  octaves = 4,
  baseFreq = 2.2,
): number {
  let sum = 0;
  let amp = 0.52;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise3D(nx * freq, ny * freq, nz * freq, seed + o * 131);
    norm += amp;
    freq *= 2.04;
    amp *= 0.49;
  }
  return sum / Math.max(0.0001, norm);
}

function ridged3D(
  nx: number,
  ny: number,
  nz: number,
  seed: number,
  octaves = 3,
  baseFreq = 3.6,
): number {
  let sum = 0;
  let amp = 0.56;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise3D(nx * freq, ny * freq, nz * freq, seed + o * 197);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += amp * ridge * ridge;
    norm += amp;
    freq *= 2.1;
    amp *= 0.48;
  }
  return sum / Math.max(0.0001, norm);
}

function terrainPrng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function latLonToNormal(lat: number, lon: number): [number, number, number] {
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon)];
}

// ============================================================================
// Климатические факторы: вода, озеленение, уровень моря (T0 → T3 + .5 фазы)
// ============================================================================

export interface PlanetClimateVisualFactors {
  climateHabitability: number;
  coldFactor: number;
  heatFactor: number;
  magmaFactor: number;
  vacuumFactor: number;
  denseAtmoFactor: number;
  lushLiveFactor: number;
  seaLevel: number;
  waterPresence: number;
  iceThreshold: number;
}

export function computePlanetClimateFactors(
  params: PlanetTerrainParams,
): PlanetClimateVisualFactors {
  const temp = clamp(params.temperature ?? 0, -1, 1);
  const atmo = clamp(params.atmosphere ?? 0, -1, 1);
  const isHome = Boolean(params.isHomeworld);

  const climateDist = Math.hypot(temp, atmo);
  const climateHabitability = clamp(1 - climateDist / 1.18, 0, 1);

  const coldFactor = clamp((-temp - 0.14) / 0.86, 0, 1);
  const heatFactor = clamp((temp - 0.18) / 0.82, 0, 1);
  const magmaFactor = clamp((temp - 0.5) / 0.5, 0, 1);
  const vacuumFactor = clamp((-atmo - 0.16) / 0.84, 0, 1);
  const denseAtmoFactor = clamp((atmo - 0.18) / 0.82, 0, 1);

  const tScoreBlend =
    isHome
      ? 1.0
      : params.biome === 'lush'
        ? Math.max(0.32, params.tScore / 3)
        : params.tScore === 0
          ? 0
          : params.tScore === 1
            ? 0.36
            : params.tScore === 2
              ? 0.72
              : 0.96;

  const lushLiveFactor = isHome
    ? 1.0
    : Math.max(
        tScoreBlend,
        climateHabitability *
          0.86 *
          (1 - vacuumFactor * 0.62) *
          (1 - heatFactor * 0.58) *
          (1 - coldFactor * 0.58),
      );

  const isOceanWorld = params.biome === 'ocean';

  // На T0 (сухие/каменистые/ледяные/вулканические/вакуумные планеты) жидкого океана нет (waterPresence = 0).
  // При терраформинге (T1..T3 или промежуточный прогресс климата) вода плавно наполняет океаны, озёра и реки!
  let waterPresence = 0;
  if (isHome) {
    waterPresence = 1.0;
  } else if (isOceanWorld) {
    waterPresence = clamp(1.0 - vacuumFactor * 0.65 - magmaFactor * 0.8, 0.15, 1.0);
  } else if (params.tScore >= 1) {
    const tBase = params.tScore === 1 ? 0.56 : params.tScore === 2 ? 0.84 : 1.0;
    waterPresence = clamp(
      tBase * (1 - vacuumFactor * 0.45) * (1 - magmaFactor * 0.7),
      0.22,
      1.0,
    );
  } else {
    // T0: вода начинает проступать только на промежуточной фазе (.5), когда климат уже заметно смягчён
    const warmWetness =
      climateHabitability * (1 - vacuumFactor * 0.9) * (1 - magmaFactor) * (1 - coldFactor * 0.85);
    waterPresence = warmWetness > 0.48 ? clamp((warmWetness - 0.48) * 1.4, 0, 0.45) : 0;
  }

  // Уровень моря (доля в шкале rawElevation)
  let seaLevel: number;
  if (isHome) {
    seaLevel = 0.455; // Витринный баланс Акватерры: ~42% бирюзовые океаны и озёра, ~58% зелёные долины и горы
  } else if (isOceanWorld) {
    seaLevel = clamp(0.61 + atmo * 0.04 - vacuumFactor * 0.09 - heatFactor * 0.05, 0.52, 0.68);
  } else {
    const baseSea = 0.34 + waterPresence * 0.11 + atmo * 0.06 - vacuumFactor * 0.08 - heatFactor * 0.05;
    seaLevel = clamp(baseSea, 0.18, 0.5);
  }

  const iceThreshold = isHome
    ? 0.94
    : clamp(0.88 - coldFactor * 0.54 + heatFactor * 0.24, 0.28, 1.08);

  return {
    climateHabitability,
    coldFactor,
    heatFactor,
    magmaFactor,
    vacuumFactor,
    denseAtmoFactor,
    lushLiveFactor,
    seaLevel,
    waterPresence,
    iceThreshold,
  };
}

// Координаты Столицы Акватерры (lat=0.25, lon=0.40) -> единичная нормаль для витринной долины
const HOME_CAPITAL_NORMAL = latLonToNormal(0.25, 0.4);
// Живописное озеро / бухта прямо неподалёку от Столицы (в кадре при спавне!)
const HOME_BAY_NORMAL = latLonToNormal(0.06, 0.16);
// Красивый горный хребет на горизонте при спавне на Родной планете
const HOME_RIDGE_NORMAL = latLonToNormal(0.58, 0.72);

/**
 * Сэмплирует полный 3D-рельеф планеты в точке на единичной сфере (nx, ny, nz).
 * Используется синхронно для:
 *  1) вершинного рельефа 3D-сферы планеты;
 *  2) процедурной текстуры 1024×512 (берега, пена, реки, горы, кратеры);
 *  3) расстановки 3D-гор, деревьев, кустов, баз и животных точно по поверхности!
 */
export function samplePlanetTerrain(
  nx: number,
  ny: number,
  nz: number,
  params: PlanetTerrainParams,
  cachedClimate?: PlanetClimateVisualFactors,
): TerrainSample {
  const climate = cachedClimate ?? computePlanetClimateFactors(params);
  const seed = params.seed | 0;
  const isHome = Boolean(params.isHomeworld);

  // 1. Базовый континентальный рельеф (3D fBM без швов)
  const contBase = fbm3D(nx, ny, nz, seed + 17, 4, isHome ? 2.15 : 2.35);
  const detail = fbm3D(nx + 4.3, ny - 2.1, nz + 1.7, seed + 313, 3, 6.2);
  let rawElevation = clamp(contBase * 0.84 + detail * 0.16, 0, 1);

  // 2. Витринная композиция Родной планеты (Акватерра):
  // - Чистая открытая зелёная долина вокруг Столицы (приятно приземляться и застраивать вручную)
  // - Живописная бирюзовая бухта/озеро рядом со Столицей (видна в кадре!)
  // - Живописная горная гряда на горизонте
  let isHomeClearing = false;
  if (isHome) {
    const dotCap = clamp(
      nx * HOME_CAPITAL_NORMAL[0] + ny * HOME_CAPITAL_NORMAL[1] + nz * HOME_CAPITAL_NORMAL[2],
      -1,
      1,
    );
    const angCap = Math.acos(dotCap);
    if (angCap < 0.44) {
      isHomeClearing = angCap < 0.34;
      const tClear = smoothstep(1 - angCap / 0.44);
      // Аккуратно выравниваем долину чуть выше уровня моря (зелёный луг ~0.55)
      const targetMeadow = 0.555 + (detail - 0.5) * 0.045;
      rawElevation = rawElevation * (1 - tClear * 0.88) + targetMeadow * (tClear * 0.88);
    }

    const dotBay = clamp(
      nx * HOME_BAY_NORMAL[0] + ny * HOME_BAY_NORMAL[1] + nz * HOME_BAY_NORMAL[2],
      -1,
      1,
    );
    const angBay = Math.acos(dotBay);
    if (angBay < 0.27) {
      const tBay = smoothstep(1 - angBay / 0.27);
      // Прозрачно-бирюзовая бухта с плавным берегом
      rawElevation = rawElevation * (1 - tBay * 0.72) + 0.33 * (tBay * 0.72);
    }

    const dotRidge = clamp(
      nx * HOME_RIDGE_NORMAL[0] + ny * HOME_RIDGE_NORMAL[1] + nz * HOME_RIDGE_NORMAL[2],
      -1,
      1,
    );
    const angRidge = Math.acos(dotRidge);
    if (angRidge < 0.34) {
      const tRidge = smoothstep(1 - angRidge / 0.34);
      rawElevation = clamp(rawElevation + tRidge * 0.24, 0, 1);
    }
  }

  // 3. Горные хребты (ridged multifractal)
  const ridgeRaw = ridged3D(nx, ny, nz, seed + 709, 3, isHome ? 3.2 : 3.8);
  const landAboveSea = Math.max(0, rawElevation - climate.seaLevel);
  const ridgeMask = smoothstep(clamp((rawElevation - (climate.seaLevel + 0.14)) / 0.26, 0, 1));
  const ridgeHeight = isHomeClearing
    ? ridgeRaw * ridgeMask * 0.15
    : ridgeRaw * ridgeMask;

  // 4. Извилистые реки на суше при наличии воды (T1..T3 / Родная / Океан)
  let riverFactor = 0;
  if (climate.waterPresence > 0.25 && rawElevation > climate.seaLevel + 0.01 && rawElevation < 0.72) {
    const rNoise = fbm3D(nx + 11.2, ny + 5.7, nz - 3.4, seed + 991, 3, isHome ? 2.35 : 2.7);
    const band = Math.abs(rNoise - 0.5);
    const riverWidth = isHome ? 0.011 : 0.0095;
    if (band < riverWidth) {
      const valleyFade = 1 - smoothstep(clamp((rawElevation - 0.6) / 0.12, 0, 1));
      const clearingReduce = isHomeClearing ? 0.15 : 1.0;
      riverFactor =
        (1 - band / riverWidth) *
        (1 - band / riverWidth) *
        valleyFade *
        climate.waterPresence *
        clearingReduce;
    }
  }

  // 5. Кратеры на сухих T0-планетах, малых лунах, вулканических и пустынных мирах
  let craterDepth = 0;
  const craterIntensity =
    isHome
      ? 0
      : params.tScore === 0
        ? params.biome === 'volcanic' || params.biome === 'desert' || params.sizeClass === 'small'
          ? 0.92
          : 0.68
        : params.biome === 'volcanic'
          ? 0.55
          : params.sizeClass === 'small'
            ? 0.35
            : 0;
  if (craterIntensity > 0.05) {
    const cRaw = valueNoise3D(nx * 5.8, ny * 5.8, nz * 5.8, seed + 1423);
    if (cRaw > 0.66) {
      const t = (cRaw - 0.66) / 0.34; // 0..1
      // В центре — впадина, по краю — приподнятый вал кратера
      if (t > 0.32) {
        craterDepth = smoothstep((t - 0.32) / 0.68) * craterIntensity;
      } else {
        // Край вала слегка приподнимает rawElevation
        rawElevation = clamp(rawElevation + Math.sin((t / 0.32) * Math.PI) * 0.045 * craterIntensity, 0, 1);
      }
    }
  }

  const poleFactor = Math.abs(ny);
  const isPolarIce = poleFactor > climate.iceThreshold - rawElevation * (isHome ? 0.05 : 0.1);

  // 6. Итоговая высота height (0 = уровень береговой кромки; вода на -0.015, суша от +0.045 -> чистые берега без клиппинга!)
  let height: number;
  if (rawElevation < climate.seaLevel) {
    // Подводная котловина или сухой каньон на T0
    const depthNorm = (climate.seaLevel - rawElevation) / Math.max(0.05, climate.seaLevel);
    height = -clamp(0.065 + depthNorm * 0.5, 0.065, 0.56);
  } else {
    // Суша + хребты - врез рек - кратеры
    const landH = (landAboveSea / Math.max(0.1, 1 - climate.seaLevel)) * 0.6;
    height = 0.048 + landH + ridgeHeight * 0.52 - riverFactor * 0.16 - craterDepth * 0.2;
  }

  // На T0 без воды даже глубокие впадины не считаются «под водой» (там сухой камень / кратеры / лава)
  const isRiverChannel = riverFactor > 0.34 && climate.waterPresence > 0.35;
  const isUnderwater =
    climate.waterPresence > 0.08 && (rawElevation < climate.seaLevel || isRiverChannel);
  const isBeach =
    !isUnderwater &&
    !isPolarIce &&
    climate.waterPresence > 0.12 &&
    (rawElevation < climate.seaLevel + 0.036 || (riverFactor > 0.12 && riverFactor <= 0.34));
  const isMountain = !isUnderwater && (rawElevation > 0.69 || ridgeHeight > 0.44);

  return {
    height,
    rawElevation,
    riverFactor,
    craterDepth,
    ridgeHeight,
    seaLevel: climate.seaLevel,
    waterPresence: climate.waterPresence,
    isUnderwater,
    isBeach,
    isMountain,
    isPolarIce,
    isHomeClearing,
  };
}

/**
 * Амплитуда физического 3D-рельефа сферы планеты относительно её базового радиуса.
 * Сбалансирована так, чтобы рельеф был явно объёмным в полёте, но корабль на minAlt никогда не чиркал о горы!
 */
export function getTerrainReliefAmplitude(baseRadius: number): number {
  return clamp(baseRadius * 0.032, 0.72, 2.35);
}

/**
 * Вычисляет реальный 3D-радиус поверхности планеты в точке (nx, ny, nz) с учётом рельефа.
 * На суше — точная высота рельефа; при `clampToWater = true` не опускается ниже уровня воды.
 */
export function getPlanetSurfaceRadius(
  baseRadius: number,
  sample: Pick<TerrainSample, 'height' | 'waterPresence'>,
  clampToWater = false,
): number {
  const amp = getTerrainReliefAmplitude(baseRadius);
  const terrainR = baseRadius + sample.height * amp;
  if (clampToWater && sample.waterPresence > 0.08) {
    const waterR = getPlanetWaterRadius(baseRadius, sample.waterPresence);
    return Math.max(terrainR, waterR);
  }
  return terrainR;
}

/**
 * Радиус отдельной полупрозрачной сферы воды.
 * Плавно поднимается при появлении воды (T0 -> T3), слегка ниже береговой кромки суши.
 */
export function getPlanetWaterRadius(baseRadius: number, waterPresence: number): number {
  const amp = getTerrainReliefAmplitude(baseRadius);
  const rise = clamp(waterPresence, 0, 1);
  // При waterPresence=1 вода стоит строго на отметке height = -0.015 (ниже пляжей +0.048, выше дна -0.065..-0.56!)
  return baseRadius + (-0.22 + rise * 0.205) * amp;
}

// ============================================================================
// Архетипы интерактивных деревьев/кустов и лимиты размещения экосистемы
// ============================================================================

export function getFloraArchetypeLabel(archetype?: FloraArchetype): string {
  switch (archetype) {
    case 'pine':
      return 'Хвойное дерево';
    case 'broadleaf':
      return 'Раскидистое дерево';
    case 'palm':
      return 'Пальма';
    case 'bio_tree':
      return 'Био-дерево';
    case 'crystal_spire':
      return 'Кристальное древо';
    case 'coral_tree':
      return 'Коралловое древо';
    case 'fern_bush':
      return 'Папоротник-куст';
    case 'bush':
      return 'Кустарник';
    default:
      return 'Растение';
  }
}

export const BIOME_INTERACTIVE_FLORA: Record<PlanetBiome, InteractiveFloraSpec[]> = {
  lush: [
    { archetype: 'broadleaf', name: 'Изумрудный Дуб', color: '#47B86A', secondaryColor: '#76D68B', minScale: 0.95, maxScale: 1.38 },
    { archetype: 'pine', name: 'Кедровая Ель', color: '#2F8F5B', secondaryColor: '#52B788', minScale: 0.95, maxScale: 1.42 },
    { archetype: 'palm', name: 'Лазурная Пальма', color: '#58C472', secondaryColor: '#A3E635', minScale: 0.92, maxScale: 1.32 },
    { archetype: 'bush', name: 'Ягодный Куст', color: '#4CAF50', secondaryColor: '#F59E0B', minScale: 0.85, maxScale: 1.25 },
    { archetype: 'fern_bush', name: 'Нефритовый Папоротник', color: '#2DD4BF', secondaryColor: '#54B878', minScale: 0.82, maxScale: 1.22 },
  ],
  ocean: [
    { archetype: 'palm', name: 'Коралловая Пальма', color: '#38C98F', secondaryColor: '#5EEAD4', minScale: 0.95, maxScale: 1.35 },
    { archetype: 'coral_tree', name: 'Рифовое Древо', color: '#FF7B89', secondaryColor: '#48D7F5', minScale: 0.92, maxScale: 1.36 },
    { archetype: 'fern_bush', name: 'Бирюзовый Кельп', color: '#14B8A6', secondaryColor: '#67E8F9', minScale: 0.85, maxScale: 1.25 },
    { archetype: 'bush', name: 'Аква-Куст', color: '#34D399', secondaryColor: '#38BDF8', minScale: 0.85, maxScale: 1.22 },
  ],
  ice: [
    { archetype: 'pine', name: 'Морозная Ель', color: '#63B8D8', secondaryColor: '#E0F4FF', minScale: 0.95, maxScale: 1.4 },
    { archetype: 'crystal_spire', name: 'Ледяной Шпиль', color: '#93E5FF', secondaryColor: '#FFFFFF', minScale: 0.9, maxScale: 1.35 },
    { archetype: 'bush', name: 'Снежный Кустарник', color: '#7CC6DE', secondaryColor: '#E2F1FA', minScale: 0.82, maxScale: 1.18 },
  ],
  desert: [
    { archetype: 'palm', name: 'Оазисная Пальма', color: '#74B84A', secondaryColor: '#E6B36A', minScale: 0.92, maxScale: 1.32 },
    { archetype: 'bio_tree', name: 'Золотая Агава', color: '#86B846', secondaryColor: '#F5C242', minScale: 0.88, maxScale: 1.28 },
    { archetype: 'bush', name: 'Барханный Куст', color: '#A3A847', secondaryColor: '#E6A23C', minScale: 0.8, maxScale: 1.18 },
  ],
  volcanic: [
    { archetype: 'bio_tree', name: 'Пепельное Древо', color: '#D96B38', secondaryColor: '#FF9F43', minScale: 0.92, maxScale: 1.35 },
    { archetype: 'crystal_spire', name: 'Обсидиановый Куст', color: '#EF4444', secondaryColor: '#F59E0B', minScale: 0.88, maxScale: 1.28 },
    { archetype: 'bush', name: 'Огнецвет-Куст', color: '#F97316', secondaryColor: '#FDE047', minScale: 0.82, maxScale: 1.18 },
  ],
  toxic: [
    { archetype: 'bio_tree', name: 'Споровое Древо', color: '#9ED428', secondaryColor: '#D9F99D', minScale: 0.95, maxScale: 1.4 },
    { archetype: 'fern_bush', name: 'Кислотный Папоротник', color: '#84CC16', secondaryColor: '#A3E635', minScale: 0.86, maxScale: 1.26 },
    { archetype: 'bush', name: 'Фосфорный Куст', color: '#65A30D', secondaryColor: '#BEF264', minScale: 0.82, maxScale: 1.2 },
  ],
  crystal: [
    { archetype: 'crystal_spire', name: 'Кварцевое Древо', color: '#9F8BFF', secondaryColor: '#7CE2FF', minScale: 0.95, maxScale: 1.42 },
    { archetype: 'bio_tree', name: 'Призма-Крона', color: '#7C8CF8', secondaryColor: '#C4B5FD', minScale: 0.92, maxScale: 1.34 },
    { archetype: 'fern_bush', name: 'Аметистовый Куст', color: '#C084FC', secondaryColor: '#67E8F9', minScale: 0.84, maxScale: 1.22 },
  ],
};

export function pickInteractiveFloraSpec(
  biome: PlanetBiome,
  index: number,
): InteractiveFloraSpec {
  const pool = BIOME_INTERACTIVE_FLORA[biome] ?? BIOME_INTERACTIVE_FLORA.lush;
  return pool[Math.abs(index) % pool.length];
}

/**
 * Лимиты ручного размещения объектов биосферы на планете:
 * - Родная планета (Акватерра): до 120 деревьев/кустов и до 60 животных одновременно!
 * - Прочие планеты: 16..36 флоры и 10..24 животных по размеру планеты.
 */
export function getPlanetPlacementLimits(
  planet: Pick<PlanetData, 'isHomeworld' | 'sizeClass'>,
): PlanetPlacementLimits {
  if (planet.isHomeworld) {
    return {
      maxFlora: 120,
      maxCreatures: 60,
      maxNatives: 16,
    };
  }
  if (planet.sizeClass === 'giant') {
    return { maxFlora: 36, maxCreatures: 24, maxNatives: 8 };
  }
  if (planet.sizeClass === 'small') {
    return { maxFlora: 16, maxCreatures: 10, maxNatives: 4 };
  }
  return { maxFlora: 24, maxCreatures: 16, maxNatives: 6 };
}

export function countActivePlanetEcosystem(
  planet: Pick<PlanetData, 'surfaceEntities'>,
): PlanetEcosystemCounts {
  let flora = 0;
  let creatures = 0;
  let natives = 0;
  for (const ent of planet.surfaceEntities) {
    if (ent.collected) continue;
    if (ent.kind === 'flora') flora += 1;
    else if (ent.kind === 'creature') creatures += 1;
    else if (ent.kind === 'native') natives += 1;
  }
  return { flora, creatures, natives };
}

export function canPlaceEntityOnPlanet(
  planet: Pick<PlanetData, 'isHomeworld' | 'sizeClass' | 'surfaceEntities'>,
  kind: 'flora' | 'creature' | 'native',
): { allowed: boolean; current: number; max: number } {
  const limits = getPlanetPlacementLimits(planet);
  const counts = countActivePlanetEcosystem(planet);
  if (kind === 'flora') {
    return { allowed: counts.flora < limits.maxFlora, current: counts.flora, max: limits.maxFlora };
  }
  if (kind === 'creature') {
    return {
      allowed: counts.creatures < limits.maxCreatures,
      current: counts.creatures,
      max: limits.maxCreatures,
    };
  }
  return { allowed: counts.natives < limits.maxNatives, current: counts.natives, max: limits.maxNatives };
}

/**
 * Поиск гарантированно сухопутной точки (lat, lon) рядом с предпочтительной позицией
 * (чтобы колонии, деревья, животные и реликвии не спавнились в глубоком океане).
 */
export function findDryLandLatLon(
  params: PlanetTerrainParams,
  preferredLat: number,
  preferredLon: number,
  rng: () => number,
  maxTries = 18,
): { lat: number; lon: number; sample: TerrainSample } {
  const climate = computePlanetClimateFactors(params);
  let bestLat = preferredLat;
  let bestLon = preferredLon;
  let bestSample = samplePlanetTerrain(...latLonToNormal(bestLat, bestLon), params, climate);
  if (!bestSample.isUnderwater && !bestSample.isMountain) {
    return { lat: bestLat, lon: bestLon, sample: bestSample };
  }

  for (let i = 0; i < maxTries; i++) {
    const spread = i < 6 ? 0.28 : 1.1;
    const candLat = clamp(
      i < 6 ? preferredLat + (rng() - 0.5) * spread : (rng() - 0.5) * 1.9,
      -1.18,
      1.18,
    );
    const candLon =
      i < 6 ? preferredLon + (rng() - 0.5) * spread * 1.4 : (rng() - 0.5) * Math.PI * 2;
    const s = samplePlanetTerrain(...latLonToNormal(candLat, candLon), params, climate);
    if (!s.isUnderwater && !s.isMountain) {
      return { lat: candLat, lon: candLon, sample: s };
    }
    if (s.height > bestSample.height) {
      bestLat = candLat;
      bestLon = candLon;
      bestSample = s;
    }
  }
  return { lat: bestLat, lon: bestLon, sample: bestSample };
}

// ============================================================================
// Детерминированная генерация фонового 3D-ландшафта (горы, скалы, фоновые рощи)
// ============================================================================

const BIOME_ROCK_COLORS: Record<PlanetBiome, [string, string]> = {
  lush: ['#7A8A8E', '#67746F'],
  ocean: ['#547C8C', '#446A78'],
  ice: ['#8EB2C9', '#A8CBE0'],
  desert: ['#B37742', '#915A2F'],
  volcanic: ['#3B2B28', '#52322A'],
  toxic: ['#4E5E35', '#3D4A2A'],
  crystal: ['#6D74B8', '#8980C4'],
};

/**
 * Генерирует детерминированный план фонового 3D-ландшафта (НЕ захватываемого лучом):
 *  - Горы, скальные хребты, вулканы, кратерные валы и прибрежные камни
 *  - Фоновые рощи (крупные деревья и кусты), которые плавно прорастают при терраформинге
 *  - На Родной планете (Акватерре) специально оставляет просторные зелёные поляны!
 */
export function generateBackgroundLandscape(
  params: PlanetTerrainParams,
  baseRadius: number,
  avoidNormals: Array<[number, number, number]> = [],
): BackgroundLandscapePlan {
  const rng = terrainPrng((params.seed ^ 0x5f3759df) >>> 0);
  const climate = computePlanetClimateFactors(params);
  const isHome = Boolean(params.isHomeworld);
  const sizeMul = params.sizeClass === 'giant' ? 1.45 : params.sizeClass === 'small' ? 0.68 : 1.0;

  const mountains: BackgroundMountainInstance[] = [];
  const flora: BackgroundFloraInstance[] = [];

  const targetMountains = Math.round((isHome ? 54 : 68) * sizeMul);
  const targetRocks = Math.round((isHome ? 34 : 46) * sizeMul);
  // На Акватерре — умеренные аккуратные рощи на дальних холмах и по берегам, чтобы центр оставался чистым!
  const targetBgFlora = Math.round((isHome ? 58 : 76) * sizeMul);

  const rockColors = BIOME_ROCK_COLORS[params.biome] ?? BIOME_ROCK_COLORS.lush;
  const floraPool = BIOME_INTERACTIVE_FLORA[params.biome] ?? BIOME_INTERACTIVE_FLORA.lush;

  const isNearAvoid = (nx: number, ny: number, nz: number, minAngle: number): boolean => {
    const cosLimit = Math.cos(minAngle);
    for (const [ax, ay, az] of avoidNormals) {
      if (nx * ax + ny * ay + nz * az > cosLimit) return true;
    }
    return false;
  };

  // 1. Горы, хребты, вулканы и кратеры
  const mAttempts = targetMountains * 8;
  for (let i = 0; i < mAttempts && mountains.length < targetMountains; i++) {
    // Равномерное распределение точек по сфере (Марсалья / архимедова проекция)
    const u = rng();
    const v = rng();
    const z = u * 2 - 1;
    const phi = v * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const nx = r * Math.cos(phi);
    const ny = z;
    const nz = r * Math.sin(phi);

    if (isNearAvoid(nx, ny, nz, isHome ? 0.34 : 0.18)) continue;

    const sample = samplePlanetTerrain(nx, ny, nz, params, climate);
    if (sample.isHomeClearing) continue;
    if (sample.isUnderwater) continue;

    const isCraterWorld =
      !isHome && (params.tScore === 0 || params.biome === 'volcanic' || params.sizeClass === 'small');
    const wantMountain = sample.isMountain || sample.ridgeHeight > 0.34 || sample.rawElevation > 0.64;
    const wantCrater = isCraterWorld && sample.craterDepth > 0.28;

    if (!wantMountain && !wantCrater) continue;

    const surfaceRadius = getPlanetSurfaceRadius(baseRadius, sample, false) - 0.22;
    const baseS = (baseRadius / 40) * (0.95 + rng() * 0.72);
    const kind: BackgroundMountainInstance['kind'] = wantCrater
      ? params.biome === 'volcanic'
        ? 'volcano'
        : 'crater'
      : params.biome === 'volcanic' && rng() < 0.35
        ? 'volcano'
        : 'mountain';

    const heightBoost = kind === 'crater' ? 0.45 : 0.78 + sample.ridgeHeight * 0.58;
    mountains.push({
      nx,
      ny,
      nz,
      surfaceRadius,
      scaleX: Number((baseS * (1.35 + rng() * 0.65)).toFixed(3)),
      scaleY: Number((baseS * heightBoost * (0.78 + rng() * 0.42)).toFixed(3)),
      scaleZ: Number((baseS * (1.3 + rng() * 0.65)).toFixed(3)),
      yaw: Number((rng() * Math.PI * 2).toFixed(3)),
      kind,
      colorHex: rockColors[i % rockColors.length],
      snowCap:
        kind === 'mountain' &&
        (sample.isPolarIce ||
          params.biome === 'ice' ||
          ((isHome || climate.lushLiveFactor > 0.35) && sample.height > 0.46)),
    });
  }

  // 2. Прибрежные скалы и валуны
  const rAttempts = targetRocks * 6;
  let rockCount = 0;
  for (let i = 0; i < rAttempts && rockCount < targetRocks; i++) {
    const u = rng();
    const v = rng();
    const z = u * 2 - 1;
    const phi = v * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const nx = r * Math.cos(phi);
    const ny = z;
    const nz = r * Math.sin(phi);

    if (isNearAvoid(nx, ny, nz, 0.16)) continue;
    const sample = samplePlanetTerrain(nx, ny, nz, params, climate);
    if (sample.isUnderwater || sample.isHomeClearing) continue;

    const surfaceRadius = getPlanetSurfaceRadius(baseRadius, sample, false) - 0.08;
    const baseS = (baseRadius / 40) * (0.45 + rng() * 0.55);
    mountains.push({
      nx,
      ny,
      nz,
      surfaceRadius,
      scaleX: Number((baseS * (1.1 + rng() * 0.5)).toFixed(3)),
      scaleY: Number((baseS * (0.65 + rng() * 0.45)).toFixed(3)),
      scaleZ: Number((baseS * (1.0 + rng() * 0.5)).toFixed(3)),
      yaw: Number((rng() * Math.PI * 2).toFixed(3)),
      kind: 'rock',
      colorHex: rockColors[(i + 1) % rockColors.length],
      snowCap: false,
    });
    rockCount += 1;
  }

  // 3. Фоновые рощи (деревья и кусты, появляющиеся по уровню терраформинга; на Акватерре — не в центральной поляне)
  // Используем кластеры-рощи по 2-4 дерева для живописной силуэтности, оставляя поляны свободными
  const maxClusterAttempts = Math.max(48, targetBgFlora * 5);
  const targetGroves = Math.max(10, Math.round(targetBgFlora / 2.5));
  let acceptedGroves = 0;
  for (let c = 0; c < maxClusterAttempts && flora.length < targetBgFlora; c++) {
    const u = rng();
    const v = rng();
    const z = u * 2 - 1;
    const phi = v * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const cx = r * Math.cos(phi);
    const cy = z;
    const cz = r * Math.sin(phi);

    if (Math.abs(cy) > 0.78) continue;
    if (isNearAvoid(cx, cy, cz, isHome ? 0.34 : 0.18)) continue;

    const cSample = samplePlanetTerrain(cx, cy, cz, params, climate);
    if (cSample.isUnderwater || cSample.isMountain || cSample.isPolarIce) continue;
    if (isHome && cSample.isHomeClearing) continue;

    const groveIndex = acceptedGroves;
    let placedInGrove = 0;
    const treesInGrove = isHome ? 2 + Math.floor(rng() * 2) : 2 + Math.floor(rng() * 3);
    for (let t = 0; t < treesInGrove && flora.length < targetBgFlora; t++) {
      const jitter = 0.055 + rng() * 0.07;
      const ox = cx + (rng() - 0.5) * jitter;
      const oy = cy + (rng() - 0.5) * jitter;
      const oz = cz + (rng() - 0.5) * jitter;
      const len = Math.hypot(ox, oy, oz) || 1;
      const nx = ox / len;
      const ny = oy / len;
      const nz = oz / len;

      const s = samplePlanetTerrain(nx, ny, nz, params, climate);
      if (s.isUnderwater || s.isMountain || s.isPolarIce) continue;
      if (isHome && s.isHomeClearing) continue;

      // У берега чаще пальмы, в долинах — раскидистые, на холмах — хвойные и кусты
      let spec = floraPool[(groveIndex + t) % floraPool.length];
      if (params.biome === 'lush') {
        if (s.isBeach || s.rawElevation < climate.seaLevel + 0.075) {
          spec = floraPool[2]; // Пальма у берега
        } else if (s.rawElevation > 0.6) {
          spec = floraPool[1]; // Хвойная ель на предгорьях
        } else if (t === treesInGrove - 1) {
          spec = floraPool[3 + (groveIndex % 2)]; // Кустарник или папоротник на опушке
        } else {
          spec = floraPool[0]; // Раскидистое дерево
        }
      }

      const surfaceRadius = getPlanetSurfaceRadius(baseRadius, s, false) - 0.06;
      const scaleMul = (params.sizeClass === 'giant' ? 1.5 : params.sizeClass === 'small' ? 0.92 : 1.15);
      flora.push({
        nx,
        ny,
        nz,
        surfaceRadius,
        scale: Number((scaleMul * (spec.minScale + rng() * (spec.maxScale - spec.minScale))).toFixed(3)),
        yaw: Number((rng() * Math.PI * 2).toFixed(3)),
        archetype: spec.archetype,
        colorHex: spec.color,
        // Порог появления при терраформинге: первые 35% появляются уже на T1, остальные к T2–T3
        appearThreshold: Number((Math.min(1, groveIndex / Math.max(1, targetGroves)) * 0.85).toFixed(3)),
      });
      placedInGrove += 1;
    }
    if (placedInGrove > 0) acceptedGroves += 1;
  }

  return { mountains, flora };
}
