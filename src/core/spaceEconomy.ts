/**
 * Экономика Космической Эры:
 * - 4 вида планетарных ресурсов (Красная пряность, Синяя плазма, Зелёный бионектар, Фиолетовый квант)
 * - Добыча колониями (от 6 мин в базе до 3 мин с прокачкой и биосферой!) + уровни колоний (Ур. 1..4)
 * - Топливные баки (100 / 180 / 280 / 420), Ракеты (Ур. 1..4 + оглушение 1с),
 *   Раздельные терраформ-пушки (Термо-пушка Ур. 0..4 и Атмо-пушка Ур. 0..4 + секунды луча)
 * - Лазеры (Ур. 1..5), Ускорители (Ур. 1..5), Дозаправка у нейтралов/союзников
 * - Конвертер ДНК из Этапа 2 -> Космические Деньги (строго 10 ДНК = 1 Деньги)
 */

import type {
  PlanetBiome,
  PlanetData,
  PlanetSizeClass,
  ShipModuleOption,
  StarSystemData,
} from './spaceContract';
import type { FactionRelationStatus } from './spaceFactions';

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
  /** Запас секунд работы Термо-пушки (инструмент [6] Темп.) */
  thermoSeconds: number;
  /** Запас секунд работы Атмо-пушки (инструмент [7] Атмосф.) */
  atmoSeconds: number;
  /** Боезапас ракет (инструмент [4] Ракеты / клавиша R) */
  missilesCount: number;
  /** Наборы основания колонии (инструмент [8] Колония) */
  colonyKits: number;
  /** Устаревшее поле для обратной совместимости миграций */
  terraCharges?: number;
}

export interface ShipTechLevels {
  laserLevel: number; // 1..5
  boosterLevel: number; // 1..5
  fuelTankLevel: number; // 1..4 (100 / 180 / 280 / 420)
  missileLevel: number; // 1..4
  thermoGunLevel: number; // 0..4 (0 = не куплена!)
  atmoGunLevel: number; // 0..4 (0 = не куплена!)
  crewBayLevel: number; // 1..4 (3 / 4 / 5 / 6 бойцов в отряде)
  foodBayLevel: number; // 1..3 (1 / 2 / 3 порции еды на высадку)
}

export const RESOURCE_TYPES: ResourceType[] = ['red', 'blue', 'green', 'purple'];

/** Строгий курс обмена ДНК -> Деньги: 10 ДНК = 1 Деньги */
export const DNA_PER_MONEY = 10;
export const INITIAL_SPACE_MONEY = 1500;
export const DEFAULT_TEST_DNA_RESERVE = 1500;
export const MISSILE_COOLDOWN_SEC = 5.0;
export const PLAYER_MISSILE_STUN_SEC = 1.0;

/** Жёстко закреплённые цвета кружочков для 4 ресурсов (никогда не перекрашиваются при нехватке) */
export const RESOURCE_DOT_COLORS: Record<ResourceType, string> = {
  red: '#EF4444',
  blue: '#38BDF8',
  green: '#4ADE80',
  purple: '#C084FC',
};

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
    shortName: 'Бионектар',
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
  return {
    thermoSeconds: 0,
    atmoSeconds: 0,
    missilesCount: 5,
    colonyKits: 1,
  };
}

export function normalizeInventory(raw: Partial<SpaceInventory> | undefined): SpaceInventory {
  if (!raw || typeof raw !== 'object') return createStarterInventory();
  return {
    thermoSeconds: Math.max(0, Number(Number(raw.thermoSeconds ?? 0).toFixed(1))),
    atmoSeconds: Math.max(0, Number(Number(raw.atmoSeconds ?? 0).toFixed(1))),
    missilesCount: Math.max(0, Math.floor(Number(raw.missilesCount ?? 5))),
    colonyKits: Math.max(0, Math.floor(Number(raw.colonyKits ?? 1))),
  };
}

export function createStarterTech(): ShipTechLevels {
  return {
    laserLevel: 1,
    boosterLevel: 1,
    fuelTankLevel: 1,
    missileLevel: 1,
    thermoGunLevel: 0,
    atmoGunLevel: 0,
    crewBayLevel: 1,
    foodBayLevel: 1,
  };
}

export function normalizeTech(raw: Partial<ShipTechLevels> | undefined): ShipTechLevels {
  if (!raw || typeof raw !== 'object') return createStarterTech();
  return {
    laserLevel: Math.max(1, Math.min(5, Math.floor(Number(raw.laserLevel ?? 1)))),
    boosterLevel: Math.max(1, Math.min(5, Math.floor(Number(raw.boosterLevel ?? 1)))),
    fuelTankLevel: Math.max(1, Math.min(4, Math.floor(Number(raw.fuelTankLevel ?? 1)))),
    missileLevel: Math.max(1, Math.min(4, Math.floor(Number(raw.missileLevel ?? 1)))),
    thermoGunLevel: Math.max(0, Math.min(4, Math.floor(Number(raw.thermoGunLevel ?? 0)))),
    atmoGunLevel: Math.max(0, Math.min(4, Math.floor(Number(raw.atmoGunLevel ?? 0)))),
    crewBayLevel: Math.max(1, Math.min(4, Math.floor(Number(raw.crewBayLevel ?? 1)))),
    foodBayLevel: Math.max(1, Math.min(3, Math.floor(Number(raw.foodBayLevel ?? 1)))),
  };
}

/** Подбирает тип ресурса планеты по биому и размеру */
export function getPlanetResourceType(
  biome: PlanetBiome,
  sizeClass: PlanetSizeClass,
  seed: number,
): ResourceType {
  if (biome === 'ocean') return 'blue';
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

/** Максимальный склад колонии на планете в зависимости от её размера и уровня колонии */
export function getColonyStorageCap(sizeClass: PlanetSizeClass, colonyLevel = 1): number {
  const lvlBonus = Math.max(0, Math.min(3, Math.floor(colonyLevel || 1) - 1)) * 8;
  switch (sizeClass) {
    case 'small':
      return 12 + lvlBonus;
    case 'giant':
      return 36 + lvlBonus;
    default:
      return 20 + lvlBonus;
  }
}

/**
 * Ускорение добычи ресурсов от заселённой биосферы (растения, животные, местные жители), в секундах за цикл:
 * - Каждое растение (до 3): -6с (до -18с)
 * - Каждое животное (до 3): -7с (до -21с)
 * - Каждый местный житель (до 2): -4.5с (до -9с)
 * Максимум бонуса биосферы: -48 секунд к каждому циклу добычи!
 */
export function getEcosystemMiningBonusSec(
  floraSlots = 0,
  creatureSlots = 0,
  nativeSlots = 0,
): number {
  const f = Math.max(0, Math.min(3, Math.floor(floraSlots || 0)));
  const c = Math.max(0, Math.min(3, Math.floor(creatureSlots || 0)));
  const n = Math.max(0, Math.min(2, Math.floor(nativeSlots || 0)));
  return Math.min(48, Math.round(f * 6 + c * 7 + n * 4.5));
}

/** Процент ускорения добычи от биосферы для отображения в HUD колонии */
export function getEcosystemMiningBonusPct(
  floraSlots = 0,
  creatureSlots = 0,
  nativeSlots = 0,
): number {
  const savedSec = getEcosystemMiningBonusSec(floraSlots, creatureSlots, nativeSlots);
  if (savedSec <= 0) return 0;
  return Math.round((savedSec / 180) * 100);
}

/**
 * Интервал добычи 1 единицы ресурса на колонии игрока (секунды):
 * - Худший вариант (T0, колония Ур.1, без растений/животных): 360 сек (6 минут)
 * - Полная прокачка (T3, колония Ур.4 + полная биосфера): 180 сек (3 минуты)
 */
export function getColonyMiningIntervalSec(
  tScore: number,
  colonyLevel: number,
  floraSlots = 0,
  creatureSlots = 0,
  nativeSlots = 0,
): number {
  const clampedT = Math.max(0, Math.min(3, Math.floor(tScore || 0)));
  const clampedLvl = Math.max(1, Math.min(4, Math.floor(colonyLevel || 1)));
  const levelReduction = ((clampedLvl - 1) / 3) * 90; // до -90с
  const tScoreReduction = (clampedT / 3) * 42; // до -42с
  const ecoReduction = getEcosystemMiningBonusSec(floraSlots, creatureSlots, nativeSlots); // до -48с
  return Math.max(180, Math.round(360 - levelReduction - tScoreReduction - ecoReduction));
}

/** Сколько секунд осталось до следующей единицы ресурса на колонии */
export function getNextResourceCountdownSec(planet: PlanetData): number {
  if (planet.owner !== 'player' || planet.colonyCount <= 0) return 0;
  const lvl = Math.max(1, Math.min(4, Math.floor(planet.colonyLevel || 1)));
  const cap = planet.storageCap || getColonyStorageCap(planet.sizeClass, lvl);
  if ((planet.storedResources || 0) >= cap) return 0;
  const interval = getColonyMiningIntervalSec(
    planet.tScore,
    lvl,
    planet.floraSlots,
    planet.creatureSlots,
    planet.nativeSlots ?? 0,
  );
  const progress = Math.max(0, planet.miningProgressSec || 0);
  return Math.max(0, Math.ceil(interval - progress));
}

/** Форматирует секунды в MM:SS */
export function formatCountdownMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Скорость добычи (ед/мин) для отображения в сводке */
export function getColonyProductionRatePerMin(
  _sizeClass: PlanetSizeClass,
  tScore: number,
  colonyCount: number,
  colonyLevel = 1,
  floraSlots = 0,
  creatureSlots = 0,
  nativeSlots = 0,
): number {
  if (colonyCount <= 0) return 0;
  const intervalSec = getColonyMiningIntervalSec(
    tScore,
    colonyLevel,
    floraSlots,
    creatureSlots,
    nativeSlots,
  );
  return Number((60 / intervalSec).toFixed(2));
}

export const COLONY_UPGRADE_COSTS: Record<number, EconomyCost> = {
  2: { money: 950, resources: { red: 3, green: 3, blue: 2 } },
  3: { money: 1900, resources: { red: 6, green: 6, blue: 4, purple: 2 } },
  4: { money: 3500, resources: { red: 10, green: 8, blue: 8, purple: 5 } },
};

export function getColonyUpgradeCost(currentLevel: number): EconomyCost | null {
  const nextLevel = Math.floor(currentLevel || 1) + 1;
  return COLONY_UPGRADE_COSTS[nextLevel] ?? null;
}

/** Обновляет медленную добычу (1 ед за 300..600с) на всех колониях игрока за elapsedSec секунд */
export function advanceGalaxyProduction(
  galaxy: StarSystemData[],
  elapsedSec: number,
): StarSystemData[] {
  if (elapsedSec <= 0) return galaxy;
  let changed = false;

  const nextGalaxy = galaxy.map((sys) => {
    let sysChanged = false;
    const nextPlanets = sys.planets.map((pl) => {
      if (pl.owner !== 'player' || pl.colonyCount <= 0) return pl;
      const lvl = Math.max(1, Math.min(4, Math.floor(pl.colonyLevel || 1)));
      const cap = pl.storageCap || getColonyStorageCap(pl.sizeClass, lvl);
      const current = Math.floor(pl.storedResources || 0);
      if (current >= cap) {
        if ((pl.miningProgressSec || 0) !== 0) {
          sysChanged = true;
          changed = true;
          return { ...pl, storedResources: cap, storageCap: cap, miningProgressSec: 0 };
        }
        return pl;
      }

      const interval = getColonyMiningIntervalSec(
        pl.tScore,
        lvl,
        pl.floraSlots,
        pl.creatureSlots,
        pl.nativeSlots ?? 0,
      );
      let progress = (pl.miningProgressSec || 0) + elapsedSec;
      const produced = Math.floor(progress / interval);
      let nextStored = current;
      if (produced > 0) {
        nextStored = Math.min(cap, current + produced);
        progress = nextStored >= cap ? 0 : progress - produced * interval;
      }

      const roundedProgress = Number(progress.toFixed(1));
      if (nextStored === current && roundedProgress === Number((pl.miningProgressSec || 0).toFixed(1))) {
        return pl;
      }
      sysChanged = true;
      changed = true;
      return {
        ...pl,
        storedResources: nextStored,
        storageCap: cap,
        miningProgressSec: roundedProgress,
      };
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
      storedResources: Math.max(0, Math.floor((planet.storedResources || 0) - whole)),
      lastCollectAt: Date.now(),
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

/**
 * Конвертер ДНК из Этапа 2 -> Космические Деньги.
 * СТРОГО: 10 ДНК = 1 Деньги (остаток < 10 остаётся в запасе ДНК!).
 */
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
  const capped = Math.max(0, Math.min(available, Math.floor(requestedDna || 0)));
  const moneyGained = Math.floor(capped / DNA_PER_MONEY);
  const convertedDna = moneyGained * DNA_PER_MONEY;
  return {
    nextDnaReserve: available - convertedDna,
    nextMoney: Math.round((money || 0) + moneyGained),
    convertedDna,
    moneyGained,
  };
}

// ============================================================================
// ТОПЛИВНЫЕ БАКИ (Ур. 1..4), ДОЗАПРАВКА, РАКЕТЫ (Ур. 1..4), ТЕРРАФОРМ-ПУШКИ (Ур. 0..4)
// ============================================================================

export interface FuelTankLevelSpec {
  level: number;
  name: string;
  capacity: number; // 100 / 180 / 280 / 420
  desc: string;
  upgradeCost: EconomyCost | null;
}

export const FUEL_TANK_LEVELS: Record<number, FuelTankLevelSpec> = {
  1: {
    level: 1,
    name: 'Базовый топливный бак МК-I',
    capacity: 100,
    desc: 'Ёмкость 100 ед. — хватает на 1–2 варп-прыжка и короткий бой',
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Сдвоенные баки МК-II',
    capacity: 180,
    desc: 'Ёмкость 180 ед. — увеличенные бортовые баллоны',
    upgradeCost: { money: 750, resources: { blue: 4, green: 2 } },
  },
  3: {
    level: 3,
    name: 'Крио-резервуары МК-III',
    capacity: 280,
    desc: 'Ёмкость 280 ед. — дальние перелёты по спиральному рукаву',
    upgradeCost: { money: 1650, resources: { blue: 7, red: 4, purple: 2 } },
  },
  4: {
    level: 4,
    name: 'Квантовые баки «Гипер» МК-IV',
    capacity: 420,
    desc: 'Ёмкость 420 ед. — автономный запас флагмана империи',
    upgradeCost: { money: 3100, resources: { blue: 10, red: 6, green: 4, purple: 5 } },
  },
};

export function getFuelTankSpec(level: number): FuelTankLevelSpec {
  const clamped = Math.max(1, Math.min(4, Math.floor(level || 1)));
  return FUEL_TANK_LEVELS[clamped];
}

export function getFuelTankCapacity(level: number): number {
  return getFuelTankSpec(level).capacity;
}

// ============================================================================
// ДЕСАНТНЫЙ ОТСЕК КОРАБЛЯ (Ур. 1..4 -> 3 / 4 / 5 / 6 бойцов в отряде)
// ============================================================================

export function getShipCrewCapacity(level = 1): number {
  const lvl = Math.floor(Number(level || 1));
  return Math.min(6, Math.max(3, 2 + lvl));
}

/**
 * Эффективная вместимость десантного отсека:
 * - Соло: 3 / 4 / 5 / 6 бойцов (Ур. 1..4)
 * - Кооп: 1 / 2 / 3 бойца (Ур. 1 -> 1, Ур. 2 -> 2, Ур. 3+ -> 3, без учёта самого игрока)
 */
export function getEffectiveCrewCapacity(bayLevel = 1, isCoopActive = false): number {
  if (!isCoopActive) return getShipCrewCapacity(bayLevel);
  const lvl = Math.floor(Number(bayLevel || 1));
  return Math.min(3, Math.max(1, lvl));
}

export interface CrewBayLevelSpec {
  level: number;
  name: string;
  capacity: number; // 3 / 4 / 5 / 6
  desc: string;
  upgradeCost: EconomyCost | null;
}

export const CREW_BAY_LEVELS: Record<number, CrewBayLevelSpec> = {
  1: {
    level: 1,
    name: 'Десантный отсек МК-I',
    capacity: 3,
    desc: 'Базовые бортовые капсулы — вмещает 3 бойца для высадки на планеты',
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Десантный отсек МК-II',
    capacity: 4,
    desc: 'Расширенные боковые шлюзы — до 4 бойцов в отряде высадки',
    upgradeCost: { money: 800, resources: { red: 2, blue: 2, green: 3, purple: 1 } },
  },
  3: {
    level: 3,
    name: 'Десантный отсек МК-III',
    capacity: 5,
    desc: 'Сдвоенные десантные капсулы — до 5 бойцов в отряде высадки',
    upgradeCost: { money: 1750, resources: { red: 4, blue: 4, green: 5, purple: 2 } },
  },
  4: {
    level: 4,
    name: 'Десантный отсек «Легион» МК-IV',
    capacity: 6,
    desc: 'Бронированный штурмовой ангар — максимум 6 бойцов в десанте',
    upgradeCost: { money: 3200, resources: { red: 7, blue: 7, green: 8, purple: 5 } },
  },
};

export function getCrewBaySpec(level: number): CrewBayLevelSpec {
  const clamped = Math.max(1, Math.min(4, Math.floor(level || 1)));
  return CREW_BAY_LEVELS[clamped];
}

// ============================================================================
// ОТСЕК ПРИПАСОВ / ЕДА НА ВЫСАДКУ (Ур. 1..3 -> 1 / 2 / 3 порции еды)
// ============================================================================

export function getShipFoodCharges(level = 1): number {
  const lvl = Math.floor(Number(level || 1));
  return Math.min(3, Math.max(1, lvl));
}

export interface FoodBayLevelSpec {
  level: number;
  name: string;
  charges: number; // 1 / 2 / 3 порции еды
  desc: string;
  upgradeCost: EconomyCost | null;
}

export const FOOD_BAY_LEVELS: Record<number, FoodBayLevelSpec> = {
  1: {
    level: 1,
    name: 'Отсек припасов МК-I',
    charges: 1,
    desc: 'Базовый полевой паёк — 1 порция еды на высадку отряда',
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Отсек припасов МК-II',
    charges: 2,
    desc: 'Био-контейнеры питания — 2 порции еды на высадку отряда',
    upgradeCost: { money: 700, resources: { green: 4, blue: 2, red: 1 } },
  },
  3: {
    level: 3,
    name: 'Отсек припасов «Провиант» МК-III',
    charges: 3,
    desc: 'Автономный пищеблок десанта — максимум 3 порции еды на высадку',
    upgradeCost: { money: 1650, resources: { green: 8, blue: 4, red: 3, purple: 2 } },
  },
};

export function getFoodBaySpec(level: number): FoodBayLevelSpec {
  const clamped = Math.max(1, Math.min(3, Math.floor(level || 1)));
  return FOOD_BAY_LEVELS[clamped];
}

/** Стоимость полной дозаправки на орбите нейтрала, союзника или своей колонии */
export function getRefuelCost(
  missingFuel: number,
  relation: FactionRelationStatus | 'player',
): number | null {
  const missing = Math.max(0, Math.ceil(missingFuel));
  if (missing <= 0) return 0;
  if (relation === 'player') return 0; // Бесплатная дозаправка на своих колониях и родной планете
  if (relation === 'war') return null; // Враги не заправляют
  if (relation === 'allied') return Math.max(15, Math.round(missing * 0.65));
  return Math.max(30, Math.round(missing * 1.35));
}

export interface MissileLevelSpec {
  level: number;
  name: string;
  damage: number;
  blastRadius: number;
  speed: number;
  cooldownSec: number;
  stunDurationSec: number;
  desc: string;
  upgradeCost: EconomyCost | null;
}

export const MISSILE_LEVELS: Record<number, MissileLevelSpec> = {
  1: {
    level: 1,
    name: 'Ионные ракеты «Искра» МК-I',
    damage: 220,
    blastRadius: 6.2,
    speed: 56,
    cooldownSec: MISSILE_COOLDOWN_SEC,
    stunDurationSec: PLAYER_MISSILE_STUN_SEC,
    desc: 'Урон 220 + взрыв 6.2 м · Оглушение 1.0с · КД 5.0с',
    upgradeCost: null,
  },
  2: {
    level: 2,
    name: 'Плазмо-ракеты «Оса» МК-II',
    damage: 340,
    blastRadius: 7.8,
    speed: 60,
    cooldownSec: MISSILE_COOLDOWN_SEC,
    stunDurationSec: PLAYER_MISSILE_STUN_SEC,
    desc: 'Урон 340 + взрыв 7.8 м · Оглушение 1.0с · Сокрушает крейсеры',
    upgradeCost: { money: 850, resources: { red: 5, blue: 2 } },
  },
  3: {
    level: 3,
    name: 'Импульс-торпеды «Шквал» МК-III',
    damage: 490,
    blastRadius: 9.8,
    speed: 65,
    cooldownSec: MISSILE_COOLDOWN_SEC,
    stunDurationSec: PLAYER_MISSILE_STUN_SEC,
    desc: 'Урон 490 + взрыв 9.8 м · Оглушение 1.0с · Пробивает щиты дредноутов',
    upgradeCost: { money: 1850, resources: { red: 8, blue: 4, purple: 3 } },
  },
  4: {
    level: 4,
    name: 'Квантовые торпеды «Нова» МК-IV',
    damage: 680,
    blastRadius: 12.5,
    speed: 70,
    cooldownSec: MISSILE_COOLDOWN_SEC,
    stunDurationSec: PLAYER_MISSILE_STUN_SEC,
    desc: 'Урон 680 + взрыв 12.5 м · Оглушение 1.0с · Максимальный удар по боссам',
    upgradeCost: { money: 3400, resources: { red: 12, green: 4, purple: 6 } },
  },
};

export function getMissileSpec(level: number): MissileLevelSpec {
  const clamped = Math.max(1, Math.min(4, Math.floor(level || 1)));
  return MISSILE_LEVELS[clamped];
}

export interface TerraGunLevelSpec {
  level: number; // 0 = не куплена, 1..4 = активная
  name: string;
  shiftPerSec: number; // Сдвиг климата в секунду при удержании ЛКМ
  beamColorPlus: string;
  beamColorMinus: string;
  starterSecondsOnBuy: number;
  desc: string;
  upgradeCost: EconomyCost | null;
}

export const THERMO_GUN_LEVELS: Record<number, TerraGunLevelSpec> = {
  0: {
    level: 0,
    name: 'Термо-пушка не установлена',
    shiftPerSec: 0,
    beamColorPlus: '#FF6B35',
    beamColorMinus: '#38BDF8',
    starterSecondsOnBuy: 0,
    desc: 'Купите Термо-пушку в магазине снаряжения, чтобы менять температуру планет [6]',
    upgradeCost: null,
  },
  1: {
    level: 1,
    name: 'Термо-излучатель МК-I',
    shiftPerSec: 0.008,
    beamColorPlus: '#FF7D45',
    beamColorMinus: '#38BDF8',
    starterSecondsOnBuy: 30,
    desc: 'Плавный тепло/крио-луч (0.008/с) + 30 сек топлива в комплекте',
    upgradeCost: { money: 600, resources: { red: 3, blue: 2 } },
  },
  2: {
    level: 2,
    name: 'Термо-излучатель МК-II',
    shiftPerSec: 0.015,
    beamColorPlus: '#FF6B35',
    beamColorMinus: '#48BFE3',
    starterSecondsOnBuy: 15,
    desc: 'Усиленный луч нагрева/охлаждения (0.015/с)',
    upgradeCost: { money: 1150, resources: { red: 5, blue: 3 } },
  },
  3: {
    level: 3,
    name: 'Термо-резонатор МК-III',
    shiftPerSec: 0.025,
    beamColorPlus: '#F59E0B',
    beamColorMinus: '#60A5FA',
    starterSecondsOnBuy: 20,
    desc: 'Быстрая коррекция температуры (0.025/с)',
    upgradeCost: { money: 2100, resources: { red: 7, blue: 5, purple: 2 } },
  },
  4: {
    level: 4,
    name: 'Термо-ядро «Гелиос» МК-IV',
    shiftPerSec: 0.04,
    beamColorPlus: '#FBBF24',
    beamColorMinus: '#7CE2FF',
    starterSecondsOnBuy: 30,
    desc: 'Максимальная мощность термолуча (0.040/с)',
    upgradeCost: { money: 3600, resources: { red: 10, blue: 8, purple: 5 } },
  },
};

export const ATMO_GUN_LEVELS: Record<number, TerraGunLevelSpec> = {
  0: {
    level: 0,
    name: 'Атмо-пушка не установлена',
    shiftPerSec: 0,
    beamColorPlus: '#54B878',
    beamColorMinus: '#A78BFA',
    starterSecondsOnBuy: 0,
    desc: 'Купите Атмо-пушку в магазине снаряжения, чтобы управлять атмосферой планет [7]',
    upgradeCost: null,
  },
  1: {
    level: 1,
    name: 'Атмо-генератор МК-I',
    shiftPerSec: 0.008,
    beamColorPlus: '#54B878',
    beamColorMinus: '#A78BFA',
    starterSecondsOnBuy: 30,
    desc: 'Плавный атмосферный луч (0.008/с) + 30 сек топлива в комплекте',
    upgradeCost: { money: 600, resources: { green: 3, blue: 2 } },
  },
  2: {
    level: 2,
    name: 'Атмо-генератор МК-II',
    shiftPerSec: 0.015,
    beamColorPlus: '#34D399',
    beamColorMinus: '#C084FC',
    starterSecondsOnBuy: 15,
    desc: 'Усиленный луч сгущения/разрежения атмосферы (0.015/с)',
    upgradeCost: { money: 1150, resources: { green: 5, blue: 3 } },
  },
  3: {
    level: 3,
    name: 'Био-конденсатор МК-III',
    shiftPerSec: 0.025,
    beamColorPlus: '#10B981',
    beamColorMinus: '#A855F7',
    starterSecondsOnBuy: 20,
    desc: 'Ускоренное формирование атмосферы (0.025/с)',
    upgradeCost: { money: 2100, resources: { green: 7, blue: 5, purple: 2 } },
  },
  4: {
    level: 4,
    name: 'Атмо-сфера «Гея» МК-IV',
    shiftPerSec: 0.04,
    beamColorPlus: '#6EE7B7',
    beamColorMinus: '#D8B4FE',
    starterSecondsOnBuy: 30,
    desc: 'Максимальная мощность атмолуча (0.040/с)',
    upgradeCost: { money: 3600, resources: { green: 10, blue: 8, purple: 5 } },
  },
};

export function getThermoGunSpec(level: number): TerraGunLevelSpec {
  const clamped = Math.max(0, Math.min(4, Math.floor(level || 0)));
  return THERMO_GUN_LEVELS[clamped];
}

export function getAtmoGunSpec(level: number): TerraGunLevelSpec {
  const clamped = Math.max(0, Math.min(4, Math.floor(level || 0)));
  return ATMO_GUN_LEVELS[clamped];
}

// ============================================================================
// Магазин расходников (секунды лучей, ракеты, колонии) + Лазеры / Ускорители (Ур. 1..5)
// ============================================================================

export type ShopConsumableId =
  | 'thermo_30'
  | 'thermo_60'
  | 'atmo_30'
  | 'atmo_60'
  | 'missiles_5'
  | 'missiles_10'
  | 'colony_kit';

export interface ShopConsumableDef {
  id: ShopConsumableId;
  name: string;
  desc: string;
  grantAmount: number;
  unitLabel: string;
  cost: EconomyCost;
}

export const SHOP_CONSUMABLES: ShopConsumableDef[] = [
  {
    id: 'missiles_5',
    name: 'Боекомплект ракет (+5 шт)',
    desc: 'Боезапас для инструмента [4] Ракеты и клавиши [R]',
    grantAmount: 5,
    unitLabel: 'шт',
    cost: { money: 240, resources: { red: 2 } },
  },
  {
    id: 'missiles_10',
    name: 'Кассета ракет (+10 шт)',
    desc: 'Выгодный запас мощных ракет с уроном по области',
    grantAmount: 10,
    unitLabel: 'шт',
    cost: { money: 430, resources: { red: 3, blue: 1 } },
  },
  {
    id: 'thermo_30',
    name: 'Топливо Термо-луча (+30 сек)',
    desc: 'Секунды непрерывного удержания ЛКМ для инструмента [6] Темп.',
    grantAmount: 30,
    unitLabel: 'сек',
    cost: { money: 220, resources: { red: 2 } },
  },
  {
    id: 'thermo_60',
    name: 'Баллон Термо-луча (+60 сек)',
    desc: 'Большой запас терморегуляции климата планет',
    grantAmount: 60,
    unitLabel: 'сек',
    cost: { money: 390, resources: { red: 3, blue: 1 } },
  },
  {
    id: 'atmo_30',
    name: 'Топливо Атмо-луча (+30 сек)',
    desc: 'Секунды непрерывного удержания ЛКМ для инструмента [7] Атмосф.',
    grantAmount: 30,
    unitLabel: 'сек',
    cost: { money: 220, resources: { green: 2 } },
  },
  {
    id: 'atmo_60',
    name: 'Баллон Атмо-луча (+60 сек)',
    desc: 'Большой запас атмосферного терраформирования',
    grantAmount: 60,
    unitLabel: 'сек',
    cost: { money: 390, resources: { green: 3, blue: 1 } },
  },
  {
    id: 'colony_kit',
    name: 'Набор колонии (+1 шт)',
    desc: 'Позволяет основать добывающую базу [8] на планете уровня T1+',
    grantAmount: 1,
    unitLabel: 'шт',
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

export type ShipModuleCategory =
  | 'hull'
  | 'cockpit'
  | 'wings'
  | 'engine'
  | 'weapon'
  | 'accessory'
  | 'fuelTank'
  | 'missilePod'
  | 'terraformGun';

/**
 * Цена разблокировки продвинутых деталей корабля в Редакторе (Tier 2 и Tier 3)
 * в Деньгах + ресурсах (Tier 1 доступны бесплатно с самого старта).
 */
export function getShipModuleUnlockCost(
  category: ShipModuleCategory,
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
      case 'fuelTank':
        return { money: 740, resources: { blue: 5, green: 2 } };
      case 'missilePod':
        return { money: 820, resources: { red: 5, purple: 2 } };
      case 'terraformGun':
        return { money: 760, resources: { green: 5, blue: 3 } };
    }
  }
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
    case 'fuelTank':
      return { money: 1850, resources: { blue: 10, purple: 5 } };
    case 'missilePod':
      return { money: 2150, resources: { red: 10, purple: 6 } };
    case 'terraformGun':
      return { money: 1950, resources: { green: 10, blue: 6, purple: 4 } };
  }
}

/**
 * Одноразовая цена покупки детали корабля в Редакторе строго за Деньги (✦).
 * Стартовые детали Tier 1 бесплатны (0 ✦), Tier 2/3 покупаются 1 раз и навсегда.
 */
export function getShipPartBuyPrice(
  category: ShipModuleCategory,
  option: ShipModuleOption,
): number {
  const legacyCost = getShipModuleUnlockCost(category, option);
  if (!legacyCost) return 0;
  return Math.max(0, Math.round(legacyCost.money));
}

export function makeModuleUnlockKey(category: ShipModuleCategory, id: number): string {
  return `${category}:${id}`;
}

// ============================================================================
// ГРУППИРОВКА И ПРОДАЖА РЕЛИКВИЙ (60 обычная / 100 редкая — детерминированно)
// ============================================================================

export interface RelicStack {
  name: string;
  count: number;
  unitPrice: 60 | 100;
  isRare: boolean;
  duplicateCount: number;
  duplicateValue: number;
  totalValue: number;
}

/** Детерминированная цена продажи реликвии по названию: 60 (обычная) или 100 (редкая) */
export function getRelicSellPrice(name: string): 60 | 100 {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return 60;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 3 === 0 ? 100 : 60;
}

/** Группирует одинаковые реликвии в стаки с подсчётом дублей и стоимости продажи */
export function groupRelics(relics: string[]): RelicStack[] {
  const order: string[] = [];
  const counts = new Map<string, number>();

  for (const raw of relics) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    if (!name) continue;
    if (!counts.has(name)) {
      order.push(name);
      counts.set(name, 1);
    } else {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  return order.map((name) => {
    const count = counts.get(name) ?? 1;
    const unitPrice = getRelicSellPrice(name);
    const duplicateCount = Math.max(0, count - 1);
    return {
      name,
      count,
      unitPrice,
      isRare: unitPrice === 100,
      duplicateCount,
      duplicateValue: duplicateCount * unitPrice,
      totalValue: count * unitPrice,
    };
  });
}

/** Продает ровно 1 экземпляр указанной реликвии */
export function sellOneRelic(
  relics: string[],
  relicName: string,
): { nextRelics: string[]; soldCount: number; moneyGained: number } {
  const target = relicName.trim();
  const idx = relics.findIndex((r) => typeof r === 'string' && r.trim() === target);
  if (idx === -1) {
    return { nextRelics: relics, soldCount: 0, moneyGained: 0 };
  }
  const nextRelics = [...relics.slice(0, idx), ...relics.slice(idx + 1)];
  return {
    nextRelics,
    soldCount: 1,
    moneyGained: getRelicSellPrice(target),
  };
}

/** Продает все лишние копии реликвий, оставляя по 1 экземпляру каждого вида для коллекции */
export function sellDuplicateRelics(
  relics: string[],
): { nextRelics: string[]; soldCount: number; moneyGained: number } {
  const seen = new Set<string>();
  const kept: string[] = [];
  let soldCount = 0;
  let moneyGained = 0;

  for (const raw of relics) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    if (!name) continue;
    if (!seen.has(name)) {
      seen.add(name);
      kept.push(name);
    } else {
      soldCount += 1;
      moneyGained += getRelicSellPrice(name);
    }
  }

  return {
    nextRelics: soldCount > 0 ? kept : relics,
    soldCount,
    moneyGained,
  };
}

/** Продает все реликвии сразу */
export function sellAllRelics(
  relics: string[],
): { nextRelics: string[]; soldCount: number; moneyGained: number } {
  let soldCount = 0;
  let moneyGained = 0;
  for (const raw of relics) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    if (!name) continue;
    soldCount += 1;
    moneyGained += getRelicSellPrice(name);
  }
  return {
    nextRelics: [],
    soldCount,
    moneyGained,
  };
}

