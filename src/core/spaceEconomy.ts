/**
 * Экономика Космической Эры:
 * - 4 вида планетарных ресурсов (Красная пряность, Синяя плазма, Зелёный бионектар, Фиолетовый квант)
 * - Пассивная добыча базами игрока и сбор со складов планет
 * - Магазин снаряжения (Заряды терраформирования, Наборы колоний, Лазеры Ур.1-5, Ускорители Ур.1-5)
 * - Стоимость продвинутых деталей корабля в Деньгах + ресурсах
 * - Раздельный конвертер ДНК из Этапа 2 -> Космические Деньги (1 ДНК = 50 Денег)
 */

import type {
  PlanetBiome,
  PlanetData,
  PlanetSizeClass,
  ShipModuleOption,
  StarSystemData,
} from './spaceContract';

export type ResourceType = 'red' | 'blue' | 'green' | 'purple';

export interface ResourceBag {
  red: number;
  blue: number;
  green: number;
  purple: number;
}

export interface EconomyCost {
  money: number;
  resources: Partial<ResourceBag>;
}

export interface SpaceInventory {
  terraCharges: number;
  colonyKits: number;
}

export interface ShipTechLevels {
  laserLevel: number; // 1..5
  boosterLevel: number; // 1..5
}

export const RESOURCE_TYPES: ResourceType[] = ['red', 'blue', 'green', 'purple'];

export const DNA_TO_MONEY_RATE = 50;
export const INITIAL_SPACE_MONEY = 1500;
export const DEFAULT_TEST_DNA_RESERVE = 100;

export const RESOURCE_META: Record<
  ResourceType,
  {
    id: ResourceType;
    name: string;
    shortName: string;
    color: string;
    bgColor: string;
    sellPrice: number;
    biomesHint: string;
  }
> = {
  red: {
    id: 'red',
    name: 'Красная пряность',
    shortName: 'Пряность',
    color: '#F05D5E',
    bgColor: 'rgba(240, 93, 94, 0.18)',
    sellPrice: 95,
    biomesHint: 'Вулканические и пустынные планеты',
  },
  blue: {
    id: 'blue',
    name: 'Синяя плазма',
    shortName: 'Плазма',
    color: '#48BFE3',
    bgColor: 'rgba(72, 191, 227, 0.18)',
    sellPrice: 110,
    biomesHint: 'Ледяные и океанические планеты',
  },
  green: {
    id: 'green',
    name: 'Зелёный бионектар',
    shortName: 'Нектар',
    color: '#54B878',
    bgColor: 'rgba(84, 184, 120, 0.18)',
    sellPrice: 100,
    biomesHint: 'Живые и токсичные миры',
  },
  purple: {
    id: 'purple',
    name: 'Фиолетовый квант',
    shortName: 'Квант',
    color: '#B57BFF',
    bgColor: 'rgba(181, 123, 255, 0.2)',
    sellPrice: 165,
    biomesHint: 'Кристальные миры и редкие гиганты',
  },
};

export function createStarterResources(): ResourceBag {
  return { red: 4, blue: 4, green: 4, purple: 2 };
}

export function normalizeResources(raw: Partial<ResourceBag> | undefined): ResourceBag {
  const base = createStarterResources();
  if (!raw || typeof raw !== 'object') return base;
  return {
    red: Math.max(0, Math.floor(Number(raw.red ?? 0))),
    blue: Math.max(0, Math.floor(Number(raw.blue ?? 0))),
    green: Math.max(0, Math.floor(Number(raw.green ?? 0))),
    purple: Math.max(0, Math.floor(Number(raw.purple ?? 0))),
  };
}

export function createStarterInventory(): SpaceInventory {
  return { terraCharges: 8, colonyKits: 1 };
}

export function normalizeInventory(raw: Partial<SpaceInventory> | undefined): SpaceInventory {
  if (!raw || typeof raw !== 'object') return createStarterInventory();
  return {
    terraCharges: Math.max(0, Math.floor(Number(raw.terraCharges ?? 8))),
    colonyKits: Math.max(0, Math.floor(Number(raw.colonyKits ?? 1))),
  };
}

export function createStarterTech(): ShipTechLevels {
  return { laserLevel: 1, boosterLevel: 1 };
}

export function normalizeTech(raw: Partial<ShipTechLevels> | undefined): ShipTechLevels {
  if (!raw || typeof raw !== 'object') return createStarterTech();
  return {
    laserLevel: Math.max(1, Math.min(5, Math.floor(Number(raw.laserLevel ?? 1)))),
    boosterLevel: Math.max(1, Math.min(5, Math.floor(Number(raw.boosterLevel ?? 1)))),
  };
}

/** Подбирает тип ресурса планеты по биому и размеру */
export function getPlanetResourceType(
  biome: PlanetBiome,
  sizeClass: PlanetSizeClass,
  seed: number,
): ResourceType {
  if (biome === 'crystal') return 'purple';
  if (sizeClass === 'giant' && Math.abs(seed) % 3 === 0) return 'purple';
  switch (biome) {
    case 'volcanic':
    case 'desert':
      return 'red';
    case 'ice':
      return 'blue';
    case 'lush':
      return Math.abs(seed) % 4 === 0 ? 'blue' : 'green';
    case 'toxic':
      return 'green';
    default:
      return 'red';
  }
}

/** Максимальный склад колонии на планете в зависимости от её размера */
export function getColonyStorageCap(sizeClass: PlanetSizeClass): number {
  switch (sizeClass) {
    case 'small':
      return 12;
    case 'giant':
      return 36;
    default:
      return 20;
  }
}

/** Скорость пассивной добычи (единиц ресурса в минуту) */
export function getColonyProductionRatePerMin(
  sizeClass: PlanetSizeClass,
  tScore: number,
  colonyCount: number,
): number {
  if (colonyCount <= 0) return 0;
  const sizeMult = sizeClass === 'giant' ? 1.85 : sizeClass === 'small' ? 0.72 : 1.0;
  const tMult = 1 + Math.max(0, tScore) * 0.45;
  const basePerColony = 1.6;
  return Number((basePerColony * colonyCount * sizeMult * tMult).toFixed(2));
}

/** Обновляет накопленные на базах игрока ресурсы за elapsedSec секунд */
export function advanceGalaxyProduction(
  galaxy: StarSystemData[],
  elapsedSec: number,
): StarSystemData[] {
  if (elapsedSec <= 0) return galaxy;
  const dtMin = elapsedSec / 60;
  let changed = false;

  const nextGalaxy = galaxy.map((sys) => {
    let sysChanged = false;
    const nextPlanets = sys.planets.map((pl) => {
      if (pl.owner !== 'player' || pl.colonyCount <= 0) return pl;
      const cap = pl.storageCap || getColonyStorageCap(pl.sizeClass);
      const current = pl.storedResources || 0;
      if (current >= cap) return pl;
      const rate = getColonyProductionRatePerMin(pl.sizeClass, pl.tScore, pl.colonyCount);
      const added = rate * dtMin;
      if (added <= 0) return pl;
      const nextStored = Math.min(cap, Number((current + added).toFixed(2)));
      if (nextStored === current) return pl;
      sysChanged = true;
      changed = true;
      return { ...pl, storedResources: nextStored, storageCap: cap };
    });
    return sysChanged ? { ...sys, planets: nextPlanets } : sys;
  });

  return changed ? nextGalaxy : galaxy;
}

/** Сбор накопленных ресурсов с планеты игрока */
export function harvestPlanetStorage(planet: PlanetData): {
  nextPlanet: PlanetData;
  amount: number;
  resourceType: ResourceType;
} {
  const whole = Math.floor(planet.storedResources || 0);
  if (whole <= 0) {
    return { nextPlanet: planet, amount: 0, resourceType: planet.resourceType };
  }
  return {
    nextPlanet: {
      ...planet,
      storedResources: Number(((planet.storedResources || 0) - whole).toFixed(2)),
    },
    amount: whole,
    resourceType: planet.resourceType,
  };
}

/** Проверка платёжеспособности (Деньги + 4 ресурса) */
export function canAffordCost(
  money: number,
  resources: ResourceBag,
  cost: EconomyCost,
): boolean {
  if (money < cost.money) return false;
  for (const key of RESOURCE_TYPES) {
    const req = cost.resources[key] || 0;
    if ((resources[key] || 0) < req) return false;
  }
  return true;
}

/** Списание Денег и ресурсов */
export function spendCost(
  money: number,
  resources: ResourceBag,
  cost: EconomyCost,
): { nextMoney: number; nextResources: ResourceBag } | null {
  if (!canAffordCost(money, resources, cost)) return null;
  return {
    nextMoney: Math.max(0, Math.round(money - cost.money)),
    nextResources: {
      red: Math.max(0, resources.red - (cost.resources.red || 0)),
      blue: Math.max(0, resources.blue - (cost.resources.blue || 0)),
      green: Math.max(0, resources.green - (cost.resources.green || 0)),
      purple: Math.max(0, resources.purple - (cost.resources.purple || 0)),
    },
  };
}

export function addResources(resources: ResourceBag, delta: Partial<ResourceBag>): ResourceBag {
  return {
    red: Math.max(0, resources.red + Math.floor(delta.red || 0)),
    blue: Math.max(0, resources.blue + Math.floor(delta.blue || 0)),
    green: Math.max(0, resources.green + Math.floor(delta.green || 0)),
    purple: Math.max(0, resources.purple + Math.floor(delta.purple || 0)),
  };
}

/** Конвертер ДНК из Этапа 2 -> Космические Деньги (строго 1 ДНК = 50 Денег) */
export function convertStage2DnaToMoney(
  stage2DnaReserve: number,
  money: number,
  requestedDna: number,
): {
  nextDnaReserve: number;
  nextMoney: number;
  convertedDna: number;
  moneyGained: number;
} {
  const available = Math.max(0, Math.floor(stage2DnaReserve || 0));
  const amount = Math.max(0, Math.min(available, Math.floor(requestedDna || 0)));
  const moneyGained = amount * DNA_TO_MONEY_RATE;
  return {
    nextDnaReserve: available - amount,
    nextMoney: Math.round((money || 0) + moneyGained),
    convertedDna: amount,
    moneyGained,
  };
}

// ============================================================================
// Снаряжение, строения и прокачка лазеров / ускорителей (Ур. 1..5)
// ============================================================================

export interface ShopConsumableDef {
  id: 'terra_pack' | 'colony_kit';
  name: string;
  desc: string;
  grantAmount: number;
  cost: EconomyCost;
}

export const SHOP_CONSUMABLES: ShopConsumableDef[] = [
  {
    id: 'terra_pack',
    name: 'Заряды терраформирования (×6)',
    desc: 'Топливо для инструментов климата [4] Температура и [5] Атмосфера',
    grantAmount: 6,
    cost: { money: 320, resources: { green: 2, blue: 2 } },
  },
  {
    id: 'colony_kit',
    name: 'Набор колонии (Поселение)',
    desc: 'Позволяет основать добывающую базу [7] на планете уровня T1+',
    grantAmount: 1,
    cost: { money: 650, resources: { red: 3, green: 3 } },
  },
];

export interface LaserLevelSpec {
  level: number;
  name: string;
  damageMult: number;
  fireCooldown: number; // сек
  range: number;
  beamColor: string;
  beamThickness: number;
  upgradeCost: EconomyCost | null; // null для 1-го уровня
}

export const LASER_LEVELS: Record<number, LaserLevelSpec> = {
  1: {
    level: 1,
    name: 'Импульсный лазер МК-I',
    damageMult: 1.0,
    fireCooldown: 0.34,
    range: 75,
    beamColor: '#FF7D45',
    beamThickness: 0.14,
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Сфокусированный лазер МК-II',
    damageMult: 1.38,
    fireCooldown: 0.28,
    range: 92,
    beamColor: '#F5C242',
    beamThickness: 0.19,
    upgradeCost: { money: 900, resources: { red: 4, blue: 2 } },
  },
  3: {
    level: 3,
    name: 'Плазменный луч МК-III',
    damageMult: 1.85,
    fireCooldown: 0.23,
    range: 110,
    beamColor: '#48BFE3',
    beamThickness: 0.24,
    upgradeCost: { money: 1700, resources: { red: 6, blue: 5, purple: 2 } },
  },
  4: {
    level: 4,
    name: 'Квантовый излучатель МК-IV',
    damageMult: 2.45,
    fireCooldown: 0.19,
    range: 132,
    beamColor: '#B57BFF',
    beamThickness: 0.3,
    upgradeCost: { money: 2900, resources: { red: 8, blue: 6, purple: 5 } },
  },
  5: {
    level: 5,
    name: 'Сверхновая «Омега» МК-V',
    damageMult: 3.2,
    fireCooldown: 0.15,
    range: 160,
    beamColor: '#7CE2FF',
    beamThickness: 0.38,
    upgradeCost: { money: 4600, resources: { red: 12, blue: 10, green: 6, purple: 9 } },
  },
};

export interface BoosterLevelSpec {
  level: number;
  name: string;
  boostSpeedMult: number; // Множитель скорости на Shift
  maxBoostEnergy: number;
  boostDrainPerSec: number;
  boostRegenPerSec: number;
  maneuverMult: number;
  trailColor: string;
  upgradeCost: EconomyCost | null;
}

export const BOOSTER_LEVELS: Record<number, BoosterLevelSpec> = {
  1: {
    level: 1,
    name: 'Базовый форсаж МК-I',
    boostSpeedMult: 1.55,
    maxBoostEnergy: 100,
    boostDrainPerSec: 34,
    boostRegenPerSec: 18,
    maneuverMult: 1.0,
    trailColor: '#FF9F43',
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Ионный форсаж МК-II',
    boostSpeedMult: 1.78,
    maxBoostEnergy: 130,
    boostDrainPerSec: 30,
    boostRegenPerSec: 24,
    maneuverMult: 1.12,
    trailColor: '#F5C242',
    upgradeCost: { money: 850, resources: { blue: 4, red: 2 } },
  },
  3: {
    level: 3,
    name: 'Плазменный ускоритель МК-III',
    boostSpeedMult: 2.02,
    maxBoostEnergy: 165,
    boostDrainPerSec: 27,
    boostRegenPerSec: 31,
    maneuverMult: 1.24,
    trailColor: '#48BFE3',
    upgradeCost: { money: 1600, resources: { blue: 6, red: 5, green: 3 } },
  },
  4: {
    level: 4,
    name: 'Грави-форсаж МК-IV',
    boostSpeedMult: 2.28,
    maxBoostEnergy: 205,
    boostDrainPerSec: 24,
    boostRegenPerSec: 39,
    maneuverMult: 1.38,
    trailColor: '#7CE2FF',
    upgradeCost: { money: 2700, resources: { blue: 8, red: 6, purple: 4 } },
  },
  5: {
    level: 5,
    name: 'Квантовый рывок МК-V',
    boostSpeedMult: 2.6,
    maxBoostEnergy: 250,
    boostDrainPerSec: 21,
    boostRegenPerSec: 48,
    maneuverMult: 1.52,
    trailColor: '#C084FC',
    upgradeCost: { money: 4300, resources: { blue: 12, red: 8, green: 6, purple: 8 } },
  },
};

export function getLaserSpec(level: number): LaserLevelSpec {
  const clamped = Math.max(1, Math.min(5, Math.floor(level || 1)));
  return LASER_LEVELS[clamped];
}

export function getBoosterSpec(level: number): BoosterLevelSpec {
  const clamped = Math.max(1, Math.min(5, Math.floor(level || 1)));
  return BOOSTER_LEVELS[clamped];
}

/**
 * Цена разблокировки продвинутых деталей корабля в Редакторе (Tier 2 и Tier 3)
 * в Деньгах + ресурсах (Tier 1 доступны бесплатно с самого старта).
 */
export function getShipModuleUnlockCost(
  category: 'hull' | 'cockpit' | 'wings' | 'engine' | 'weapon' | 'accessory',
  option: ShipModuleOption,
): EconomyCost | null {
  if (option.tier <= 1) return null;
  if (option.tier === 2) {
    switch (category) {
      case 'weapon':
        return { money: 680, resources: { red: 4, blue: 2 } };
      case 'engine':
        return { money: 650, resources: { blue: 4, red: 2 } };
      case 'hull':
        return { money: 720, resources: { red: 3, green: 3 } };
      case 'wings':
        return { money: 580, resources: { green: 3, blue: 2 } };
      case 'cockpit':
        return { money: 600, resources: { blue: 3, green: 2 } };
      case 'accessory':
        return { money: 550, resources: { green: 2, purple: 1 } };
    }
  }
  // Tier 3 (элитные модули флагмана)
  switch (category) {
    case 'weapon':
      return { money: 1950, resources: { red: 8, purple: 5 } };
    case 'engine':
      return { money: 1900, resources: { blue: 8, purple: 5 } };
    case 'hull':
      return { money: 2200, resources: { red: 8, green: 6, purple: 4 } };
    case 'wings':
      return { money: 1750, resources: { blue: 6, green: 6, purple: 4 } };
    case 'cockpit':
      return { money: 1650, resources: { blue: 6, purple: 4 } };
    case 'accessory':
      return { money: 1550, resources: { red: 5, purple: 4 } };
  }
}

export function makeModuleUnlockKey(
  category: 'hull' | 'cockpit' | 'wings' | 'engine' | 'weapon' | 'accessory',
  id: number,
): string {
  return `${category}:${id}`;
}
