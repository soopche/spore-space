/**
 * Точный контракт совместимости с Игрой 2 («Эволюция: Берег и Стая»)
 * и чистая игровая логика Космической Эры (Этап 3):
 * - Разделённый уровень Корабля (начинается с Ур.1) и Капитана/Отряда из Игры 2
 * - Система очков строительства корабля (старт 400 очков, рост с уровнем корабля и квестами)
 * - Разновидности и размеры деталей (0.7x .. 1.8x), напрямую влияющие на характеристики и цену сборки
 */

import {
  INITIAL_SPACE_MONEY,
  createStarterInventory,
  createStarterResources,
  createStarterTech,
  getFuelTankCapacity,
  getShipCrewCapacity,
  type ResourceBag,
  type ResourceType,
  type ShipTechLevels,
  type SpaceInventory,
} from './spaceEconomy';
import {
  createDefaultFactionRelations,
  type FactionRelationsMap,
  type SpaceFactionId,
} from './spaceFactions';

export type DietType = 'carnivore' | 'herbivore' | 'omnivore';
export type AppearancePattern = 'solid' | 'spots' | 'stripes' | 'gradient' | 'biolum';
export type SquadClass = 'infantry' | 'archer' | 'gatherer' | 'guardian' | 'flier';
export type PlanetSizeClass = 'small' | 'medium' | 'giant';

export interface CreatureAppearance {
  primaryColor: string;
  secondaryColor: string;
  patternColor: string;
  pattern: AppearancePattern;
}

export interface CoreStats {
  physique: number;
  agility: number;
  stamina: number;
  health: number;
  intellect: number;
  leadership: number;
}

export interface Stage2SquadTransfer {
  id: string;
  name: string;
  role: SquadClass;
  level: number;
  maxHp: number;
  isCommander?: boolean;
  customColor?: string;
  upgradeTier?: number; // 0..3
}

export type CoopRole = 'host' | 'client';

export interface CoopSessionInfo {
  roomCode: string;
  role: CoopRole;
  playerName: string;
}

/** Пакет, который Игра 2 передаёт в #dna= при взлёте с космодрома (eraIndex === 6) */
export interface Stage2ToSpacePayload {
  source: 'evo_shore_stage2';
  version: number;
  species: string;
  diet: DietType;
  appearance: CreatureAppearance;
  heroLevel: number;
  stats: CoreStats;
  dnaPoints: number;
  /** Абсолютный актуальный баланс ДНК из Игры 2 (приоритетнее dnaPoints) */
  absoluteDna?: number;
  stage2DnaReserve?: number;
  pearls?: number;
  eraIndex: number;
  squad: Stage2SquadTransfer[];
  coop?: CoopSessionInfo | null;
  room?: string | null;
  isHost?: boolean;
  playerName?: string | null;
  fromUrl?: string | null;
  heroPartsSnapshot?: unknown[];
}

export type PlanetBiome =
  | 'lush'
  | 'volcanic'
  | 'ice'
  | 'desert'
  | 'toxic'
  | 'crystal'
  | 'ocean';

export type PlanetTemplateId =
  | 'p01_lava_labyrinth'
  | 'p02_ice_boss_arena'
  | 'p03_crystal_ruins_puzzle'
  | 'p04_toxic_fortress'
  | 'p05_desert_safari'
  | 'p06_sky_islands_wings'
  | 'p07_abyss_reef'
  | 'p08_magma_caldera'
  | 'p09_sunken_citadel'
  | 'p10_shadow_catacombs'
  | 'p11_aether_spires'
  | 'p12_twin_colosseum';

/** Кулдаун повторной высадки на чужую планету-квест (5 минут) */
export const QUEST_COOLDOWN_MS = 5 * 60 * 1000;

export type AdventureQuestType =
  | 'labyrinth'
  | 'super_boss'
  | 'puzzle_ruins'
  | 'base_assault'
  | 'safari_capture';

export type SpaceMissionMode = 'adventure' | 'home_visit';

/** Билет на высадку (приключение или визит на родную базу), который Игра 3 отправляет в Игру 2/4 через #mission= */
export interface SpaceToAdventureMission {
  mode: SpaceMissionMode;
  missionInstanceId: string;
  returnUrl: string;
  planetId: string;
  planetName: string;
  /** Шаблон локации 4-го сайта (12 планет-испытаний) для mode === 'adventure' */
  planetTemplateId?: PlanetTemplateId;
  seed: number;
  biome: PlanetBiome;
  gravity: number; // 0.55 .. 1.35
  skyColor: string;
  questType: AdventureQuestType;
  difficulty: number; // 1..5
  /** Абсолютный актуальный запас ДНК для синхронизации при mode === 'home_visit' (без бонусных полей) */
  absoluteDna?: number;
  stage2DnaReserve?: number;
  /** Максимальная вместимость десантного отсека корабля (3..6 бойцов) */
  shipCrewCapacity?: number;
  /** Запас порций еды на наземную высадку (1..3, от Отсека припасов) */
  foodCharges?: number;
  /** Сколько раз планета уже была пройдена победой (усиливает охрану на 4-м сайте) */
  clearCount?: number;
  hero: {
    species: string;
    diet: DietType;
    appearance: CreatureAppearance;
    heroLevel: number;
    stats: CoreStats;
    heroPartsSnapshot?: unknown[];
  };
  squad: Stage2SquadTransfer[];
  coop?: CoopSessionInfo | null;
  room?: string | null;
  isHost?: boolean;
  playerName?: string | null;
}

export interface AdventureHeroUpdate {
  species?: string;
  diet?: DietType;
  appearance?: CreatureAppearance;
  heroLevel?: number;
  stats?: CoreStats;
  dnaPoints?: number;
  heroPartsSnapshot?: unknown[];
}

/** Квитанция возврата, которую Игра 2 присылает обратно в Игру 3 через #result= */
export interface AdventureToSpaceResult {
  missionInstanceId: string;
  /** Отдельный идентификатор возврата с родной планеты (не блокируется старым missionInstanceId) */
  resupplyId?: string;
  planetId: string;
  status: 'victory' | 'evacuated' | 'defeat' | 'home_resupply';
  xpGained: number;
  dnaLoot: number;
  /** Абсолютный остаток ДНК после визита на родную планету (строго перезаписывает stage2DnaReserve) */
  absoluteDna?: number;
  dnaPoints?: number;
  stage2DnaReserve?: number;
  creditsLoot: number;
  relics: string[];
  capturedCreatures: string[];
  planetConquered: boolean;
  squadSurvivors: Stage2SquadTransfer[];
  /** Альтернативное поле отряда при home_resupply */
  squad?: Stage2SquadTransfer[];
  /** Количество убитых врагов в наземной миссии (для отчёта в модалке итогов) */
  enemiesKilled?: number;
  /** Алиас количества убитых врагов */
  kills?: number;
  /** Обновлённые данные капитана при возврате с родной базы (status === 'home_resupply') */
  hero?: AdventureHeroUpdate;
  /** Кооп-поля формата Сайта 2 (room 10–99, isHost, playerName) */
  room?: string | null;
  isHost?: boolean;
  playerName?: string | null;
  /** Активная кооп-комната при сквозном возврате с Сайта 2/4 */
  coop?: CoopSessionInfo | null;
}

// ============================================================================
// Состояние Космической Эры (Этап 3)
// ============================================================================

export type SpaceGameMode = 'ship_builder' | 'planet_flight' | 'galaxy';
export type FactionOwner = 'player' | 'neutral' | 'hostile' | 'wild';

export interface ShipPartScales {
  hull: number; // 0.7 .. 1.8
  cockpit: number; // 0.7 .. 1.8
  wings: number; // 0.7 .. 1.8
  engine: number; // 0.7 .. 1.8
  weapon: number; // 0.7 .. 1.8
  accessory: number; // 0.7 .. 1.8
}

export interface ShipConfig {
  hullId: number; // 0..5
  cockpitId: number; // 0..5
  wingsId: number; // 0..6
  engineId: number; // 0..5
  weaponId: number; // 0..5
  accessoryId: number; // 0..5
  fuelTankId?: number; // 0..3 (Топливные баки)
  missilePodId?: number; // 0..3 (Ракетные поды)
  terraformGunId?: number; // 0..2 (Терраформ-пушки)
  crewBayLevel?: number; // 1..4 (Десантный отсек: 3..6 бойцов)
  foodBayLevel?: number; // 1..3 (Отсек припасов: 1..3 порции еды)
  scales: ShipPartScales;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  canopyColor: string;
}

export interface CaptainBonuses {
  warpRangeBonus: number;
  terraformingSpeedMult: number;
  armorBonus: number;
  maneuverBonus: number;
  maxSquadSize: number;
  energyBonus: number;
}

export interface ShipStatPercents {
  speedPct: number; // 0..100
  shieldPct: number;
  energyPct: number;
  warpPct: number;
  weaponPct: number;
  cargoPct: number;
}

export interface ShipComputedStats {
  speed: number;
  shield: number;
  maxEnergy: number;
  warpRange: number;
  weaponPower: number;
  cargoCapacity: number;
  terraformingSpeed: number;
  maxSquadSize: number;
  buildCost: number;
  missileSalvoCount: number; // 2..6 самонаводящихся ракет в залпе
  missileDamage: number;
  fuelBonusPct: number; // % доп. запаса топлива/форсажа от баков
  terraSaveChance: number; // 0..0.45 шанс не потратить заряд терраформирования
  percents: ShipStatPercents;
}

export type AnimalArchetype = 'monkey' | 'snake' | 'bird' | 'crab' | 'mammoth' | 'deer';
export type NativeRaceType = 'tribal' | 'horned' | 'aquatic' | 'crystalline';
export type FloraArchetype =
  | 'pine'
  | 'broadleaf'
  | 'palm'
  | 'bio_tree'
  | 'crystal_spire'
  | 'coral_tree'
  | 'fern_bush'
  | 'bush';

export function getSpeciesArchetypeLabel(
  speciesType?: AnimalArchetype | NativeRaceType | FloraArchetype,
): string {
  switch (speciesType) {
    case 'monkey':
      return 'Примат';
    case 'snake':
      return 'Змея';
    case 'bird':
      return 'Птица';
    case 'crab':
      return 'Краб';
    case 'mammoth':
      return 'Гигант';
    case 'deer':
      return 'Олень';
    case 'tribal':
      return 'Племенной';
    case 'horned':
      return 'Рогатый';
    case 'aquatic':
      return 'Амфибия';
    case 'crystalline':
      return 'Кристальный';
    case 'pine':
      return 'Хвойное';
    case 'broadleaf':
      return 'Лиственное';
    case 'palm':
      return 'Пальма';
    case 'bio_tree':
      return 'Био-дерево';
    case 'crystal_spire':
      return 'Кристалл';
    case 'coral_tree':
      return 'Коралл';
    case 'fern_bush':
      return 'Папоротник';
    case 'bush':
      return 'Кустарник';
    default:
      return '';
  }
}

export interface CargoItem {
  id: string;
  kind: 'creature' | 'flora' | 'native' | 'relic';
  name: string;
  biome: PlanetBiome;
  color: string;
  secondaryColor?: string;
  speciesType?: AnimalArchetype | NativeRaceType | FloraArchetype;
  sizeScale?: number;
  count: number;
}

export interface PlanetPOI {
  id: string;
  kind: 'ruins' | 'boss_lair' | 'enemy_base' | 'colony';
  name: string;
  lat: number;
  lon: number;
  cleared: boolean;
  hp: number;
  maxHp: number;
}

export interface PlanetSurfaceEntity {
  id: string;
  kind: 'creature' | 'flora' | 'native' | 'relic' | 'turret';
  name: string;
  lat: number;
  lon: number;
  color: string;
  secondaryColor?: string;
  speciesType?: AnimalArchetype | NativeRaceType | FloraArchetype;
  sizeScale?: number;
  /** Элитная усиленная вышка на диких/нейтральных планетах (крупнее, больше HP, залп 2-4 снаряда) */
  isEliteTower?: boolean;
  /** Число снарядов в ответном залпе вышки (1 для обычной, 2..4 для элитной) */
  salvoCount?: number;
  /** Вышка спровоцирована первым выстрелом игрока и ведёт ответный огонь */
  provoked?: boolean;
  collected: boolean;
  hp: number;
  maxHp: number;
}

export interface PlanetData {
  id: string;
  systemId: string;
  name: string;
  seed: number;
  biome: PlanetBiome;
  sizeClass: PlanetSizeClass;
  /** Радиус 3D-сферы планеты в режиме полёта (20 = малая, 40 = средняя, 75..85 = гигант) */
  flightRadius: number;
  resourceType: ResourceType;
  storedResources: number;
  storageCap: number;
  factionId?: SpaceFactionId | null;
  gravity: number;
  skyColor: string;
  questType: AdventureQuestType;
  difficulty: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitAngle: number;
  radius: number;
  hasRings: boolean;
  ringColor: string;
  owner: FactionOwner;
  temperature: number;
  atmosphere: number;
  tScore: 0 | 1 | 2 | 3;
  floraSlots: number;
  creatureSlots: number;
  /** Заселённые местные жители на планете (ускоряют добычу и усиливают биосферу) */
  nativeSlots?: number;
  colonyCount: number;
  /** Уровень колонии игрока (1..4) — ускоряет добычу (с 10 мин до 5 мин) и расширяет склад */
  colonyLevel: number;
  /** Отметка времени последнего сбора со склада */
  lastCollectAt: number;
  /** Накопленный прогресс текущей единицы ресурса в секундах */
  miningProgressSec?: number;
  scanned: boolean;
  conquered: boolean;
  isHomeworld?: boolean;
  /** Детерминированный ID шаблона 4-го сайта (12 планет-квестов) */
  planetTemplateId?: PlanetTemplateId;
  /** Timestamp (Date.now() мс), до которого повторная высадка на чужую планету заблокирована (5 мин) */
  questCooldownUntil?: number;
  /** Сколько раз игрок успешно зачищал эту планету на 4-м сайте (по умолчанию 0) */
  clearCount?: number;
  pois: PlanetPOI[];
  surfaceEntities: PlanetSurfaceEntity[];
}

export interface StarSystemData {
  id: string;
  name: string;
  seed: number;
  x: number;
  y: number;
  z: number;
  starColor: string;
  starSize: number;
  owner: FactionOwner;
  factionId?: SpaceFactionId | null;
  factionName: string;
  factionColor?: string;
  planets: PlanetData[];
}

export interface SpaceSaveState {
  version: number;
  species: string;
  diet: DietType;
  appearance: CreatureAppearance;
  /** Уровень персонажа и отряд из Игры 2 — сохраняются без обнуления */
  heroLevel: number;
  heroXp: number;
  stats: CoreStats;
  /** Прогрессия Корабля — всегда начинается с 1-го уровня и 400 очков сборки */
  shipLevel: number;
  shipXp: number;
  shipBuildBonusPoints: number;
  /** Раздельный запас ДНК из Этапа 2 (не конвертируется автоматически в Деньги!) */
  stage2DnaReserve: number;
  /** Совместимость со старыми ссылками — синхронизируется с stage2DnaReserve */
  dnaPoints: number;
  /** Космические Деньги */
  money: number;
  /** Совместимость со старыми ссылками — синхронизируется с money */
  credits: number;
  /** 4 вида планетарных ресурсов */
  resources: ResourceBag;
  /** Расходники: заряды терраформирования и наборы колоний */
  inventory: SpaceInventory;
  /** Уровни технологий: усиленные лазеры и ускорители (1..5) */
  tech: ShipTechLevels;
  /** Разблокированные в редакторе детали Tier 2 и Tier 3 (ключи 'category:id') */
  unlockedModules: string[];
  /** Единая галактическая дипломатия по всем 6 расам */
  factionRelations: FactionRelationsMap;
  /** Время последнего тика пассивной добычи баз */
  lastProductionTickAt: number;
  spaceportStage: 0 | 1 | 2 | 3;
  squad: Stage2SquadTransfer[];
  heroPartsSnapshot?: unknown[];
  room?: string | null;
  isHost?: boolean;
  playerName?: string | null;
  fromUrl?: string | null;
  shipConfig: ShipConfig;
  shipHullHp: number;
  shipShield: number;
  shipEnergy: number;
  cargo: CargoItem[];
  relics: string[];
  /** Версия общего состояния галактики/цивилизации для кооп-синхронизации */
  worldVersion: number;
  galaxy: StarSystemData[];
  currentSystemId: string;
  currentPlanetId: string;
  processedMissionIds: string[];
  lastMode: SpaceGameMode;
}

// ============================================================================
// UTF-8 безопасное Base64URL кодирование / декодирование
// ============================================================================

export function encodeBase64UrlUtf8(data: unknown): string {
  const json = typeof data === 'string' ? data : JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64UrlUtf8<T = unknown>(encoded: string): T {
  const normalized = encoded.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as T;
}

// ============================================================================
// Каталог деталей корабля, цены в Очках Сборки и масштабирование
// ============================================================================

export interface ShipModuleOption {
  id: number;
  name: string;
  desc: string;
  tier: 1 | 2 | 3;
  /** Базовая стоимость в очках сборки при размере 1.0x */
  baseCost: number;
  /** Сырые очки вклада в характеристики (при размере 1.0x) */
  speed: number;
  shield: number;
  energy: number;
  warp: number;
  weapon: number;
  cargo: number;
}

export const SHIP_STAT_MAX = {
  speed: 220,
  shield: 600,
  energy: 600,
  warp: 155,
  weapon: 215,
  cargo: 80,
} as const;

export const BASE_SHIP_BUILD_BUDGET = 400;
export const BUDGET_PER_SHIP_LEVEL = 125;

export const DEFAULT_PART_SCALES: ShipPartScales = {
  hull: 1.0,
  cockpit: 1.0,
  wings: 1.0,
  engine: 1.0,
  weapon: 1.0,
  accessory: 1.0,
};

export const SHIP_HULLS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Мини-капсула «Искра»',
    desc: 'Сверхлёгкий каркас, минимум затрат бюджета',
    tier: 1,
    baseCost: 55,
    speed: 18,
    shield: 36,
    energy: 32,
    warp: 7,
    weapon: 6,
    cargo: 5,
  },
  {
    id: 1,
    name: 'Капсула «Звезда»',
    desc: 'Сбалансированный округлый фюзеляж Spore',
    tier: 1,
    baseCost: 90,
    speed: 16,
    shield: 62,
    energy: 50,
    warp: 10,
    weapon: 10,
    cargo: 8,
  },
  {
    id: 2,
    name: 'Стрела-Перехватчик',
    desc: 'Аэродинамичный скоростной корпус',
    tier: 2,
    baseCost: 135,
    speed: 36,
    shield: 44,
    energy: 48,
    warp: 15,
    weapon: 18,
    cargo: 6,
  },
  {
    id: 3,
    name: 'Бастион-Крейсер',
    desc: 'Усиленная броня и объёмный грузовой отсек',
    tier: 2,
    baseCost: 160,
    speed: 10,
    shield: 118,
    energy: 64,
    warp: 9,
    weapon: 22,
    cargo: 15,
  },
  {
    id: 4,
    name: 'Био-Наутилус',
    desc: 'Дисковидный научный корпус с резонатором',
    tier: 2,
    baseCost: 170,
    speed: 19,
    shield: 76,
    energy: 106,
    warp: 24,
    weapon: 12,
    cargo: 12,
  },
  {
    id: 5,
    name: 'Титан-Дредноут',
    desc: 'Тяжёлый флагман с максимальной бронёй',
    tier: 3,
    baseCost: 265,
    speed: 12,
    shield: 195,
    energy: 115,
    warp: 16,
    weapon: 42,
    cargo: 20,
  },
];

export const SHIP_COCKPITS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Малый купол',
    desc: 'Экономичная обзорная кабина новичка',
    tier: 1,
    baseCost: 35,
    speed: 6,
    shield: 20,
    energy: 22,
    warp: 5,
    weapon: 4,
    cargo: 2,
  },
  {
    id: 1,
    name: 'Панорамный купол',
    desc: 'Классический сферический колпак Spore',
    tier: 1,
    baseCost: 65,
    speed: 9,
    shield: 36,
    energy: 40,
    warp: 9,
    weapon: 8,
    cargo: 4,
  },
  {
    id: 2,
    name: 'Визор Пилота',
    desc: 'Низкий боевой фонарь, +скорость и наведение',
    tier: 2,
    baseCost: 95,
    speed: 20,
    shield: 28,
    energy: 36,
    warp: 10,
    weapon: 19,
    cargo: 2,
  },
  {
    id: 3,
    name: 'Мостик Адмирала',
    desc: 'Бронированная рубка с радаром',
    tier: 2,
    baseCost: 120,
    speed: 6,
    shield: 74,
    energy: 54,
    warp: 13,
    weapon: 15,
    cargo: 7,
  },
  {
    id: 4,
    name: 'Био-Сфера',
    desc: 'Усиливает энергоядро и дальность варпа',
    tier: 2,
    baseCost: 135,
    speed: 10,
    shield: 42,
    energy: 86,
    warp: 20,
    weapon: 10,
    cargo: 5,
  },
  {
    id: 5,
    name: 'Квантовая Рубка',
    desc: 'Элитный командный центр дальнего космоса',
    tier: 3,
    baseCost: 210,
    speed: 18,
    shield: 88,
    energy: 98,
    warp: 28,
    weapon: 24,
    cargo: 9,
  },
];

export const SHIP_WINGS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Короткие закрылки',
    desc: 'Минимальные стабилизаторы за низкую цену',
    tier: 1,
    baseCost: 35,
    speed: 8,
    shield: 14,
    energy: 14,
    warp: 4,
    weapon: 5,
    cargo: 2,
  },
  {
    id: 1,
    name: 'Стреловидные крылья',
    desc: 'Уверенная манёвренность и баланс',
    tier: 1,
    baseCost: 65,
    speed: 16,
    shield: 28,
    energy: 24,
    warp: 6,
    weapon: 11,
    cargo: 4,
  },
  {
    id: 2,
    name: 'Двойные X-плавники',
    desc: 'Высокая скорость виража и бортовые крепления',
    tier: 2,
    baseCost: 115,
    speed: 28,
    shield: 24,
    energy: 30,
    warp: 10,
    weapon: 22,
    cargo: 3,
  },
  {
    id: 3,
    name: 'Кольцевой стабилизатор',
    desc: 'Мощное силовое кольцо вокруг корпуса',
    tier: 2,
    baseCost: 135,
    speed: 12,
    shield: 90,
    energy: 52,
    warp: 14,
    weapon: 10,
    cargo: 5,
  },
  {
    id: 4,
    name: 'Грузовые пилоны',
    desc: 'Массивные контейнеры-крылья для трюма',
    tier: 2,
    baseCost: 125,
    speed: 7,
    shield: 62,
    energy: 34,
    warp: 8,
    weapon: 16,
    cargo: 16,
  },
  {
    id: 5,
    name: 'Солнечные паруса',
    desc: 'Огромный запас энергии и дальний варп',
    tier: 2,
    baseCost: 145,
    speed: 16,
    shield: 32,
    energy: 96,
    warp: 22,
    weapon: 8,
    cargo: 6,
  },
  {
    id: 6,
    name: 'Крылья «Серафим»',
    desc: 'Трёхсекционные элитные крылья флагмана',
    tier: 3,
    baseCost: 225,
    speed: 34,
    shield: 76,
    energy: 84,
    warp: 25,
    weapon: 28,
    cargo: 9,
  },
];

export const SHIP_ENGINES: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Малый ионник',
    desc: 'Компактный экономный двигатель Ур.1',
    tier: 1,
    baseCost: 40,
    speed: 10,
    shield: 8,
    energy: 16,
    warp: 7,
    weapon: 0,
    cargo: 0,
  },
  {
    id: 1,
    name: 'Сдвоенная плазма',
    desc: 'Классические парные дюзы с ровной тягой',
    tier: 1,
    baseCost: 75,
    speed: 19,
    shield: 16,
    energy: 28,
    warp: 12,
    weapon: 2,
    cargo: 1,
  },
  {
    id: 2,
    name: 'Квадро-Форсаж',
    desc: 'Четыре реактивных ускорителя для скорости',
    tier: 2,
    baseCost: 130,
    speed: 38,
    shield: 18,
    energy: 30,
    warp: 16,
    weapon: 8,
    cargo: 0,
  },
  {
    id: 3,
    name: 'Квантовая турбина',
    desc: 'Сверхдальние гиперпрыжки между системами',
    tier: 2,
    baseCost: 145,
    speed: 22,
    shield: 24,
    energy: 68,
    warp: 32,
    weapon: 2,
    cargo: 3,
  },
  {
    id: 4,
    name: 'Грави-Ядро',
    desc: 'Питает силовые щиты и вместительный трюм',
    tier: 2,
    baseCost: 135,
    speed: 16,
    shield: 68,
    energy: 64,
    warp: 18,
    weapon: 4,
    cargo: 8,
  },
  {
    id: 5,
    name: 'Привод Антиматерии',
    desc: 'Предельная тяга и межгалактический варп',
    tier: 3,
    baseCost: 235,
    speed: 44,
    shield: 44,
    energy: 92,
    warp: 38,
    weapon: 12,
    cargo: 4,
  },
];

export const SHIP_WEAPONS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Базовый эмиттер',
    desc: 'Простой лазер и луч захвата',
    tier: 1,
    baseCost: 35,
    speed: 0,
    shield: 6,
    energy: 10,
    warp: 0,
    weapon: 14,
    cargo: 2,
  },
  {
    id: 1,
    name: 'Импульсный лазер',
    desc: 'Надёжный универсальный орудийный блок',
    tier: 1,
    baseCost: 70,
    speed: 0,
    shield: 12,
    energy: 18,
    warp: 2,
    weapon: 28,
    cargo: 3,
  },
  {
    id: 2,
    name: 'Спаренные плазмаганы',
    desc: 'Высокий урон по турелям и вражеским базам',
    tier: 2,
    baseCost: 135,
    speed: -2,
    shield: 18,
    energy: 16,
    warp: 0,
    weapon: 58,
    cargo: 1,
  },
  {
    id: 3,
    name: 'Грави-Захват МК-II',
    desc: 'Усиленный луч захвата и большой трюм',
    tier: 2,
    baseCost: 115,
    speed: 2,
    shield: 28,
    energy: 36,
    warp: 4,
    weapon: 22,
    cargo: 14,
  },
  {
    id: 4,
    name: 'Кристальная пушка',
    desc: 'Фокусированный луч + энергорегенерация',
    tier: 2,
    baseCost: 150,
    speed: 2,
    shield: 32,
    energy: 58,
    warp: 8,
    weapon: 48,
    cargo: 5,
  },
  {
    id: 5,
    name: 'Орбитальная «Нова»',
    desc: 'Тяжёлая плазменная установка дредноута',
    tier: 3,
    baseCost: 230,
    speed: -4,
    shield: 36,
    energy: 42,
    warp: 4,
    weapon: 88,
    cargo: 4,
  },
];

export const SHIP_ACCESSORIES: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Без обвеса',
    desc: 'Свободный слот — экономия очков бюджета',
    tier: 1,
    baseCost: 0,
    speed: 0,
    shield: 0,
    energy: 0,
    warp: 0,
    weapon: 0,
    cargo: 0,
  },
  {
    id: 1,
    name: 'Сенсорный шпиль',
    desc: 'Дальняя разведка и +дальность варпа',
    tier: 1,
    baseCost: 60,
    speed: 4,
    shield: 10,
    energy: 32,
    warp: 14,
    weapon: 4,
    cargo: 2,
  },
  {
    id: 2,
    name: 'Генератор щита',
    desc: 'Дополнительный силовой барьер корпуса',
    tier: 2,
    baseCost: 105,
    speed: -2,
    shield: 84,
    energy: 26,
    warp: 2,
    weapon: 0,
    cargo: 2,
  },
  {
    id: 3,
    name: 'Грузовые контейнеры',
    desc: 'Подвесные отсеки для флоры и фауны',
    tier: 2,
    baseCost: 90,
    speed: -3,
    shield: 28,
    energy: 14,
    warp: 0,
    weapon: 0,
    cargo: 15,
  },
  {
    id: 4,
    name: 'Плазменный реактор',
    desc: 'Мощное дополнительное энергоядро',
    tier: 2,
    baseCost: 110,
    speed: 6,
    shield: 18,
    energy: 86,
    warp: 12,
    weapon: 6,
    cargo: 0,
  },
  {
    id: 5,
    name: 'Бортовые турели',
    desc: 'Автоматические пушки прикрытия по бокам',
    tier: 3,
    baseCost: 165,
    speed: -2,
    shield: 36,
    energy: 24,
    warp: 2,
    weapon: 52,
    cargo: 2,
  },
];

// ============================================================================
// СПЕЦМОДУЛИ ФЛАГМАНА (Панель 4): ТОПЛИВНЫЕ БАКИ, РАКЕТНЫЕ ПОДЫ, ТЕРРАФОРМ-ПУШКИ
// ============================================================================

export const SHIP_FUEL_TANKS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Стандартные баки',
    desc: 'Базовые бортовые баллоны плазменного топлива',
    tier: 1,
    baseCost: 0,
    speed: 0,
    shield: 0,
    energy: 0,
    warp: 0,
    weapon: 0,
    cargo: 0,
  },
  {
    id: 1,
    name: 'Сдвоенные баки МК-II',
    desc: '+25% запаса форсажа, +42 энергии и +8 пк дальности варпа',
    tier: 1,
    baseCost: 55,
    speed: 4,
    shield: 12,
    energy: 42,
    warp: 8,
    weapon: 0,
    cargo: 2,
  },
  {
    id: 2,
    name: 'Крио-баки «Аврора»',
    desc: '+50% запаса форсажа, +78 энергии и +16 пк варпа',
    tier: 2,
    baseCost: 105,
    speed: 6,
    shield: 24,
    energy: 78,
    warp: 16,
    weapon: 0,
    cargo: 4,
  },
  {
    id: 3,
    name: 'Квантовые баки «Гипер»',
    desc: '+85% запаса форсажа, +120 энергии и +26 пк варпа',
    tier: 3,
    baseCost: 170,
    speed: 10,
    shield: 36,
    energy: 120,
    warp: 26,
    weapon: 4,
    cargo: 6,
  },
];

export const SHIP_MISSILE_PODS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Поды «Искра» (×2)',
    desc: 'Базовые подкрыльевые ракеты — залп из 2 самонаводящихся ракет [8]',
    tier: 1,
    baseCost: 0,
    speed: 0,
    shield: 0,
    energy: 0,
    warp: 0,
    weapon: 0,
    cargo: 0,
  },
  {
    id: 1,
    name: 'Ракетные поды «Оса» (×3)',
    desc: 'Залп из 3 самонаводящихся ракет с повышенным уроном по кораблям',
    tier: 1,
    baseCost: 65,
    speed: -1,
    shield: 8,
    energy: 6,
    warp: 0,
    weapon: 24,
    cargo: 0,
  },
  {
    id: 2,
    name: 'Залп «Шквал» (×4)',
    desc: 'Сдвоенные подкрыльевые кассеты — залп из 4 тяжёлых ракет',
    tier: 2,
    baseCost: 120,
    speed: -3,
    shield: 18,
    energy: 14,
    warp: 0,
    weapon: 48,
    cargo: 0,
  },
  {
    id: 3,
    name: 'Квантовые торпеды (×6)',
    desc: 'Элитные анти-дредноутные торпеды — сокрушительный залп из 6 ракет',
    tier: 3,
    baseCost: 190,
    speed: -4,
    shield: 28,
    energy: 22,
    warp: 4,
    weapon: 76,
    cargo: 2,
  },
];

export const SHIP_TERRAFORM_GUNS: ShipModuleOption[] = [
  {
    id: 0,
    name: 'Базовый эмиттер Т-луча',
    desc: 'Стандартный носовой излучатель климата и био-сканирования',
    tier: 1,
    baseCost: 0,
    speed: 0,
    shield: 0,
    energy: 0,
    warp: 0,
    weapon: 0,
    cargo: 0,
  },
  {
    id: 1,
    name: 'Терраформ-пушка МК-II',
    desc: '+35% силы климат-луча и 22% шанс сохранить заряд терраформирования',
    tier: 2,
    baseCost: 80,
    speed: 2,
    shield: 14,
    energy: 30,
    warp: 6,
    weapon: 10,
    cargo: 4,
  },
  {
    id: 2,
    name: 'Био-резонатор «Гея»',
    desc: '+75% силы климат-луча и 45% шанс бесплатного импульса терраформинга',
    tier: 3,
    baseCost: 145,
    speed: 4,
    shield: 28,
    energy: 54,
    warp: 12,
    weapon: 22,
    cargo: 8,
  },
];

export const SPACEPORT_STAGES = [
  {
    stage: 1 as const,
    title: 'Стартовый стол',
    desc: 'Укреплённая пусковая площадка с гравитационным кольцом',
    cost: 400,
  },
  {
    stage: 2 as const,
    title: 'Башня связи и ангар',
    desc: 'Орбитальный радар, центр управления и сборочный цех',
    cost: 600,
  },
  {
    stage: 3 as const,
    title: 'Заправка и запуск ангара',
    desc: 'Заполнение топливных баков и активация Редактора корабля',
    cost: 800,
  },
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeShipConfig(raw: Partial<ShipConfig> | undefined, appearance?: CreatureAppearance): ShipConfig {
  const scales: ShipPartScales = {
    hull: clamp(raw?.scales?.hull ?? 1.0, 0.7, 1.8),
    cockpit: clamp(raw?.scales?.cockpit ?? 1.0, 0.7, 1.8),
    wings: clamp(raw?.scales?.wings ?? 1.0, 0.7, 1.8),
    engine: clamp(raw?.scales?.engine ?? 1.0, 0.7, 1.8),
    weapon: clamp(raw?.scales?.weapon ?? 1.0, 0.7, 1.8),
    accessory: clamp(raw?.scales?.accessory ?? 1.0, 0.7, 1.8),
  };
  return {
    hullId: clamp(raw?.hullId ?? 1, 0, SHIP_HULLS.length - 1),
    cockpitId: clamp(raw?.cockpitId ?? 1, 0, SHIP_COCKPITS.length - 1),
    wingsId: clamp(raw?.wingsId ?? 1, 0, SHIP_WINGS.length - 1),
    engineId: clamp(raw?.engineId ?? 1, 0, SHIP_ENGINES.length - 1),
    weaponId: clamp(raw?.weaponId ?? 1, 0, SHIP_WEAPONS.length - 1),
    accessoryId: clamp(raw?.accessoryId ?? 0, 0, SHIP_ACCESSORIES.length - 1),
    fuelTankId: clamp(raw?.fuelTankId ?? 0, 0, SHIP_FUEL_TANKS.length - 1),
    missilePodId: clamp(raw?.missilePodId ?? 0, 0, SHIP_MISSILE_PODS.length - 1),
    terraformGunId: clamp(raw?.terraformGunId ?? 0, 0, SHIP_TERRAFORM_GUNS.length - 1),
    crewBayLevel: clamp(Math.floor(raw?.crewBayLevel ?? 1), 1, 4),
    foodBayLevel: clamp(Math.floor(raw?.foodBayLevel ?? 1), 1, 3),
    scales,
    primaryColor: raw?.primaryColor || appearance?.primaryColor || '#E87A30',
    secondaryColor: raw?.secondaryColor || appearance?.secondaryColor || '#F5C242',
    accentColor: raw?.accentColor || appearance?.patternColor || '#48BFE3',
    canopyColor: raw?.canopyColor || '#56CFE1',
  };
}

/** Возвращает доступный лимит очков строительства корабля */
export function getShipBuildBudget(shipLevel: number, bonusPoints = 0): number {
  const lvl = Math.max(1, Math.floor(shipLevel || 1));
  return BASE_SHIP_BUILD_BUDGET + (lvl - 1) * BUDGET_PER_SHIP_LEVEL + Math.max(0, bonusPoints || 0);
}

/** Сколько опыта корабля нужно для следующего уровня корабля */
export function getShipXpToNextLevel(shipLevel: number): number {
  const lvl = Math.max(1, Math.floor(shipLevel || 1));
  return 250 + (lvl - 1) * 150;
}

/** Начисляет опыт кораблю (поднимает уровень корабля с 1-го и расширяет бюджет сборки) */
export function grantShipProgress(
  save: SpaceSaveState,
  xpGain: number,
  bonusBuildPoints = 0,
): { nextSave: SpaceSaveState; leveledUp: boolean } {
  let shipLevel = Math.max(1, save.shipLevel || 1);
  let shipXp = (save.shipXp || 0) + Math.max(0, xpGain);
  let leveledUp = false;

  while (shipXp >= getShipXpToNextLevel(shipLevel)) {
    shipXp -= getShipXpToNextLevel(shipLevel);
    shipLevel += 1;
    leveledUp = true;
  }

  return {
    leveledUp,
    nextSave: {
      ...save,
      shipLevel,
      shipXp,
      shipBuildBonusPoints: (save.shipBuildBonusPoints || 0) + Math.max(0, bonusBuildPoints),
    },
  };
}

/**
 * Расчёт стоимости одного модуля в очках сборки с учётом его размера (scale 0.7..1.8).
 * Больший размер стоит дороже (квадратично-плавный рост), меньший — экономит бюджет!
 */
export function computeModuleCost(option: ShipModuleOption, scale: number): number {
  if (option.baseCost <= 0) return 0;
  const s = clamp(scale, 0.7, 1.8);
  // При 1.0x -> 1.0, при 0.7x -> ~0.62, при 1.5x -> ~1.72, при 1.8x -> ~2.25
  const mult = Math.pow(s, 1.38);
  return Math.round(option.baseCost * mult);
}

/** Множитель характеристик от размера детали (при 1.0 -> 1.0, при 1.8 -> 1.68, при 0.7 -> 0.745) */
export function computeScaleStatMultiplier(scale: number): number {
  const s = clamp(scale, 0.7, 1.8);
  return 0.15 + s * 0.85;
}

export function computeCaptainBonuses(stats: CoreStats): CaptainBonuses {
  const intellect = Math.max(0, stats.intellect || 0);
  const physique = Math.max(0, stats.physique || 0);
  const agility = Math.max(0, stats.agility || 0);
  const leadership = Math.max(0, stats.leadership || 0);
  const stamina = Math.max(0, stats.stamina || 0);

  return {
    // Умеренные пассивные бонусы капитана из Игры 2, чтобы на 1-м уровне корабля статы оставались в рамках ~30%
    warpRangeBonus: Math.round(intellect * 0.14),
    terraformingSpeedMult: Number((1 + Math.min(1.1, intellect * 0.015)).toFixed(2)),
    armorBonus: Math.round(physique * 0.55),
    maneuverBonus: Math.round(agility * 0.18),
    maxSquadSize: Math.min(10, Math.max(4, 4 + Math.floor(leadership / 10))),
    energyBonus: Math.round(stamina * 0.4),
  };
}

export function computeShipStats(rawConfig: ShipConfig, stats: CoreStats): ShipComputedStats {
  const config = normalizeShipConfig(rawConfig);
  const hull = SHIP_HULLS[config.hullId] ?? SHIP_HULLS[0];
  const cockpit = SHIP_COCKPITS[config.cockpitId] ?? SHIP_COCKPITS[0];
  const wings = SHIP_WINGS[config.wingsId] ?? SHIP_WINGS[0];
  const engine = SHIP_ENGINES[config.engineId] ?? SHIP_ENGINES[0];
  const weapon = SHIP_WEAPONS[config.weaponId] ?? SHIP_WEAPONS[0];
  const acc = SHIP_ACCESSORIES[config.accessoryId] ?? SHIP_ACCESSORIES[0];
  const fuelTank = SHIP_FUEL_TANKS[config.fuelTankId ?? 0] ?? SHIP_FUEL_TANKS[0];
  const missilePod = SHIP_MISSILE_PODS[config.missilePodId ?? 0] ?? SHIP_MISSILE_PODS[0];
  const terraformGun = SHIP_TERRAFORM_GUNS[config.terraformGunId ?? 0] ?? SHIP_TERRAFORM_GUNS[0];
  const cap = computeCaptainBonuses(stats);

  const parts: { opt: ShipModuleOption; scale: number; key: keyof ShipPartScales }[] = [
    { opt: hull, scale: config.scales.hull, key: 'hull' },
    { opt: cockpit, scale: config.scales.cockpit, key: 'cockpit' },
    { opt: wings, scale: config.scales.wings, key: 'wings' },
    { opt: engine, scale: config.scales.engine, key: 'engine' },
    { opt: weapon, scale: config.scales.weapon, key: 'weapon' },
    { opt: acc, scale: config.scales.accessory, key: 'accessory' },
  ];

  let buildCost = 0;
  let speedRaw = 2 + cap.maneuverBonus * 0.25;
  let shieldRaw = 6 + cap.armorBonus * 0.35;
  let energyRaw = 8 + cap.energyBonus * 0.35;
  let warpRaw = 4 + cap.warpRangeBonus * 0.35;
  let weaponRaw = 2;
  let cargoRaw = 2;

  for (const p of parts) {
    buildCost += computeModuleCost(p.opt, p.scale);
    const m = computeScaleStatMultiplier(p.scale);

    // Огромный корпус тяжелее, поэтому скорость от размера корпуса чуть снижается, а щит и трюм растут сильнее
    if (p.key === 'hull') {
      const hullMassPenalty = Math.max(0.65, 1.25 - p.scale * 0.25);
      speedRaw += p.opt.speed * hullMassPenalty;
      shieldRaw += p.opt.shield * (m * 1.08);
      cargoRaw += p.opt.cargo * (m * 1.12);
    } else {
      speedRaw += p.opt.speed * m;
      shieldRaw += p.opt.shield * m;
      cargoRaw += p.opt.cargo * m;
    }

    energyRaw += p.opt.energy * m;
    warpRaw += p.opt.warp * m;
    weaponRaw += p.opt.weapon * m;
  }

  // Спецмодули (Топливные баки, Ракетные поды, Терраформ-пушки)
  for (const special of [fuelTank, missilePod, terraformGun]) {
    buildCost += special.baseCost;
    speedRaw += special.speed;
    shieldRaw += special.shield;
    energyRaw += special.energy;
    warpRaw += special.warp;
    weaponRaw += special.weapon;
    cargoRaw += special.cargo;
  }

  const speed = clamp(Math.round(speedRaw), 10, SHIP_STAT_MAX.speed);
  const shield = clamp(Math.round(shieldRaw), 30, SHIP_STAT_MAX.shield);
  const maxEnergy = clamp(Math.round(energyRaw), 40, SHIP_STAT_MAX.energy);
  const warpRange = clamp(Math.round(warpRaw), 10, SHIP_STAT_MAX.warp);
  const weaponPower = clamp(Math.round(weaponRaw), 8, SHIP_STAT_MAX.weapon);
  const cargoCapacity = clamp(Math.round(cargoRaw), 4, SHIP_STAT_MAX.cargo);

  const missileSalvoMap = [2, 3, 4, 6];
  const missileBaseDmgMap = [42, 62, 85, 125];
  const fuelBonusMap = [0, 25, 50, 85];
  const terraMultMap = [1.0, 1.35, 1.75];
  const terraSaveMap = [0, 0.22, 0.45];

  const mIdx = clamp(config.missilePodId ?? 0, 0, 3);
  const fIdx = clamp(config.fuelTankId ?? 0, 0, 3);
  const tIdx = clamp(config.terraformGunId ?? 0, 0, 2);

  return {
    speed,
    shield,
    maxEnergy,
    warpRange,
    weaponPower,
    cargoCapacity,
    terraformingSpeed: Number((cap.terraformingSpeedMult * terraMultMap[tIdx]).toFixed(2)),
    maxSquadSize: cap.maxSquadSize,
    buildCost,
    missileSalvoCount: missileSalvoMap[mIdx],
    missileDamage: Math.round(missileBaseDmgMap[mIdx] + weaponPower * 0.45),
    fuelBonusPct: fuelBonusMap[fIdx],
    terraSaveChance: terraSaveMap[tIdx],
    percents: {
      speedPct: Math.min(100, Math.round((speed / SHIP_STAT_MAX.speed) * 100)),
      shieldPct: Math.min(100, Math.round((shield / SHIP_STAT_MAX.shield) * 100)),
      energyPct: Math.min(100, Math.round((maxEnergy / SHIP_STAT_MAX.energy) * 100)),
      warpPct: Math.min(100, Math.round((warpRange / SHIP_STAT_MAX.warp) * 100)),
      weaponPct: Math.min(100, Math.round((weaponPower / SHIP_STAT_MAX.weapon) * 100)),
      cargoPct: Math.min(100, Math.round((cargoCapacity / SHIP_STAT_MAX.cargo) * 100)),
    },
  };
}

export function computeClimateRing(temperature: number, atmosphere: number): 0 | 1 | 2 | 3 {
  const dist = Math.hypot(temperature, atmosphere);
  if (dist <= 0.28) return 3;
  if (dist <= 0.58) return 2;
  if (dist <= 0.88) return 1;
  return 0;
}

export function computePlanetTScore(
  temperature: number,
  atmosphere: number,
  floraSlots: number,
  creatureSlots: number,
  nativeSlots = 0,
): 0 | 1 | 2 | 3 {
  const dist = Math.hypot(temperature, atmosphere);
  const ring = computeClimateRing(temperature, atmosphere);
  const flora = Math.max(0, Math.floor(floraSlots || 0));
  const creatures = Math.max(0, Math.floor(creatureSlots || 0));
  const natives = Math.max(0, Math.floor(nativeSlots || 0));
  const ecoTotal = flora + creatures + natives * 1.5;

  // Пионерская биосфера способна стабилизировать пограничный климат до T1!
  if (ring === 0) {
    if (dist <= 1.05 && flora >= 2 && creatures >= 1) return 1;
    return 0;
  }
  if (ring === 1) {
    // Богатая экосистема из растений и животных поднимает планету с T1 сразу до T2!
    if (flora >= 2 && creatures >= 2) return 2;
    return 1;
  }
  if (ring === 2) {
    // Полная биосфера (флора + фауна + жители) позволяет достичь T3 даже в среднем кольце!
    if (flora >= 3 && creatures >= 3) return 3;
    if (ecoTotal >= 6.5 && flora >= 2 && creatures >= 2) return 3;
    return flora >= 1 || creatures >= 1 ? 2 : 1;
  }
  // Кольцо 3 (идеальный климат): растения и животные обязательны для полного T3
  if (flora >= 2 && creatures >= 2) return 3;
  if (ecoTotal >= 4 && (flora >= 1 && creatures >= 1)) return 3;
  if (ecoTotal >= 1.5) return 2;
  return 1;
}

/** Стартовая конфигурация корабля Ур.1 (укладывается в 400 очков, ~28-30% от макс. характеристик) */
export function createShipConfigFromAppearance(appearance: CreatureAppearance): ShipConfig {
  return {
    hullId: 1, // Капсула «Звезда» (90)
    cockpitId: 1, // Панорамный купол (65)
    wingsId: 1, // Стреловидные крылья (65)
    engineId: 1, // Сдвоенная плазма (75)
    weaponId: 1, // Импульсный лазер (70)
    accessoryId: 0, // Без обвеса (0) -> Итого 365 / 400 очков!
    fuelTankId: 0, // Стандартные баки (видимые на корабле, 0 очк.)
    missilePodId: 0, // Поды «Искра» (видимые под крыльями, 0 очк.)
    terraformGunId: 0, // Базовый Т-эмиттер (0 очк.)
    scales: { ...DEFAULT_PART_SCALES },
    primaryColor: appearance.primaryColor || '#E87A30',
    secondaryColor: appearance.secondaryColor || '#F5C242',
    accentColor: appearance.patternColor || '#48BFE3',
    canopyColor: '#56CFE1',
  };
}

export function applyStage2PayloadToSave(
  payload: Stage2ToSpacePayload,
  baseGalaxy: StarSystemData[],
  existingSave: SpaceSaveState | null,
): SpaceSaveState {
  // Важно: ДНК из Этапа 2 больше НЕ конвертируется автоматически в космические Деньги!
  // Игрок начинает космос с фиксированной стартовой суммой Денег и сам решает, когда обменять запас ДНК (1 ДНК = 50 Денег).
  const startingMoney = existingSave
    ? Math.max(0, existingSave.money ?? existingSave.credits ?? INITIAL_SPACE_MONEY)
    : INITIAL_SPACE_MONEY;
  const rawDna = payload.absoluteDna ?? payload.dnaPoints ?? payload.stage2DnaReserve;
  const prevDnaReserve = existingSave?.stage2DnaReserve ?? existingSave?.dnaPoints ?? 0;
  const importedDnaReserve =
    typeof rawDna === 'number' && Number.isFinite(rawDna) && rawDna >= 0
      ? Math.round(rawDna)
      : Math.max(0, Math.round(prevDnaReserve));
  console.log('[DNA-SYNC Stage3] recv #dna=', {
    incoming: rawDna ?? null,
    prev: existingSave?.stage2DnaReserve ?? null,
    next: importedDnaReserve,
  });

  const mergedAppearance: CreatureAppearance = {
    primaryColor: payload.appearance?.primaryColor || existingSave?.appearance?.primaryColor || '#E87A30',
    secondaryColor: payload.appearance?.secondaryColor || existingSave?.appearance?.secondaryColor || '#F5C242',
    patternColor: payload.appearance?.patternColor || existingSave?.appearance?.patternColor || '#48BFE3',
    pattern: payload.appearance?.pattern || existingSave?.appearance?.pattern || 'stripes',
  };
  const mergedStats: CoreStats = {
    physique: payload.stats?.physique ?? existingSave?.stats?.physique ?? 20,
    agility: payload.stats?.agility ?? existingSave?.stats?.agility ?? 20,
    stamina: payload.stats?.stamina ?? existingSave?.stats?.stamina ?? 20,
    health: payload.stats?.health ?? existingSave?.stats?.health ?? 20,
    intellect: payload.stats?.intellect ?? existingSave?.stats?.intellect ?? 20,
    leadership: payload.stats?.leadership ?? existingSave?.stats?.leadership ?? 20,
  };

  const rawShipConfig =
    existingSave?.shipConfig ?? createShipConfigFromAppearance(mergedAppearance);
  const syncedShipConfig: ShipConfig = normalizeShipConfig(
    {
      ...rawShipConfig,
      primaryColor: mergedAppearance.primaryColor || rawShipConfig.primaryColor,
      secondaryColor: mergedAppearance.secondaryColor || rawShipConfig.secondaryColor,
      accentColor: mergedAppearance.patternColor || rawShipConfig.accentColor,
    },
    mergedAppearance,
  );
  const computed = computeShipStats(syncedShipConfig, mergedStats);

  const galaxy = existingSave?.galaxy?.length ? existingSave.galaxy : baseGalaxy;
  const homeSystem = galaxy[0];
  const homePlanet = homeSystem.planets[0];

  const sourceSquad = Array.isArray(payload.squad) ? payload.squad : existingSave?.squad ?? [];
  const normalizedSquad: Stage2SquadTransfer[] = sourceSquad.map((member, idx, arr) => {
    const hasCommander = arr.some((m) => m.isCommander);
    return {
      ...member,
      isCommander: hasCommander ? Boolean(member.isCommander) : idx === 0,
    };
  });

  const starterTech = existingSave?.tech ?? createStarterTech();
  const tankCap = getFuelTankCapacity(starterTech.fuelTankLevel);

  return {
    version: 4,
    species: payload.species || existingSave?.species || 'Звёздный Пионер',
    diet: payload.diet || existingSave?.diet || 'omnivore',
    appearance: mergedAppearance,
    heroLevel: payload.heroLevel || existingSave?.heroLevel || 15,
    heroXp: existingSave?.heroXp ?? 0,
    stats: mergedStats,
    shipLevel: existingSave?.shipLevel ?? 1,
    shipXp: existingSave?.shipXp ?? 0,
    shipBuildBonusPoints: existingSave?.shipBuildBonusPoints ?? 0,
    stage2DnaReserve: importedDnaReserve,
    dnaPoints: importedDnaReserve,
    money: startingMoney,
    credits: startingMoney,
    resources: existingSave?.resources ?? createStarterResources(),
    inventory: existingSave?.inventory ?? createStarterInventory(),
    tech: starterTech,
    unlockedModules: existingSave?.unlockedModules ?? [],
    factionRelations: existingSave?.factionRelations ?? createDefaultFactionRelations(),
    lastProductionTickAt: Date.now(),
    spaceportStage: 3,
    squad: normalizedSquad,
    heroPartsSnapshot: payload.heroPartsSnapshot,
    room: payload.room ?? null,
    isHost: payload.isHost ?? false,
    playerName: payload.playerName ?? null,
    fromUrl: payload.fromUrl ?? null,
    shipConfig: syncedShipConfig,
    shipHullHp: computed.shield,
    shipShield: computed.shield,
    shipEnergy: tankCap,
    cargo: existingSave?.cargo ?? [
      {
        id: 'starter-flora-1',
        kind: 'flora',
        name: 'Пальма-Купол',
        biome: 'lush',
        color: '#54B878',
        count: 3,
      },
      {
        id: 'starter-creature-1',
        kind: 'creature',
        name: 'Древесный Примат',
        biome: 'lush',
        color: payload.appearance.primaryColor || '#E87A30',
        secondaryColor: '#F5C242',
        speciesType: 'monkey',
        sizeScale: 1.15,
        count: 2,
      },
      {
        id: 'starter-creature-2',
        kind: 'creature',
        name: 'Изумрудная Кобра',
        biome: 'lush',
        color: '#34D399',
        secondaryColor: '#F5C242',
        speciesType: 'snake',
        sizeScale: 1.2,
        count: 1,
      },
    ],
    relics: existingSave?.relics ?? [],
    worldVersion: Math.max(0, Math.floor(Number(existingSave?.worldVersion ?? 0))),
    galaxy,
    currentSystemId: homeSystem.id,
    currentPlanetId: homePlanet.id,
    processedMissionIds: existingSave?.processedMissionIds ?? [],
    lastMode: 'planet_flight',
  };
}

export function getPlanetQuestCooldownRemainingSec(
  planet: Pick<PlanetData, 'isHomeworld' | 'questCooldownUntil'>,
  nowMs = Date.now(),
): number {
  if (planet.isHomeworld) return 0;
  const until = planet.questCooldownUntil;
  if (typeof until !== 'number' || !Number.isFinite(until) || until <= nowMs) return 0;
  return Math.max(0, Math.ceil((until - nowMs) / 1000));
}

export function formatCooldownShort(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function applyQuestCooldownToGalaxy(
  galaxy: StarSystemData[],
  planetId: string,
  nowMs = Date.now(),
): StarSystemData[] {
  if (!planetId) return galaxy;
  const cooldownUntil = nowMs + QUEST_COOLDOWN_MS;
  return galaxy.map((sys) => {
    if (!sys.planets.some((p) => p.id === planetId)) return sys;
    return {
      ...sys,
      planets: sys.planets.map((p) =>
        p.id === planetId && !p.isHomeworld
          ? { ...p, questCooldownUntil: cooldownUntil }
          : p,
      ),
    };
  });
}

export function applyAdventureResultToSave(
  save: SpaceSaveState,
  result: AdventureToSpaceResult,
  nowMs = Date.now(),
): { nextSave: SpaceSaveState; applied: boolean; planetName: string } {
  // Возврат с Родной планеты (База / Наём отряда / Переодевание) — без сброса и изменения галактики.
  // НЕ блокируем старым missionInstanceId — проверяем отдельный result.resupplyId! КД на дом НЕ вешается!
  if (result.status === 'home_resupply') {
    const home =
      findHomeworldInGalaxy(save.galaxy) ?? findPlanetInGalaxy(save.galaxy, result.planetId);
    const homeName = home?.planet.name ?? 'Родная планета';

    const resupplyKey =
      typeof result.resupplyId === 'string' && result.resupplyId.trim().length > 0
        ? result.resupplyId.trim()
        : null;
    if (resupplyKey && save.processedMissionIds.includes(resupplyKey)) {
      return {
        nextSave: save,
        applied: false,
        planetName: homeName,
      };
    }

    const nextSpecies = result.hero?.species?.trim() || save.species;
    const nextDiet = result.hero?.diet || save.diet;
    const nextAppearance: CreatureAppearance = result.hero?.appearance
      ? { ...save.appearance, ...result.hero.appearance }
      : save.appearance;
    const nextStats: CoreStats = result.hero?.stats
      ? { ...save.stats, ...result.hero.stats }
      : save.stats;
    const nextHeroLevel =
      typeof result.hero?.heroLevel === 'number' && result.hero.heroLevel > 0
        ? result.hero.heroLevel
        : save.heroLevel;
    const nextPartsSnapshot =
      result.hero?.heroPartsSnapshot !== undefined
        ? result.hero.heroPartsSnapshot
        : save.heroPartsSnapshot;

    const rawDna =
      result.absoluteDna ??
      result.dnaPoints ??
      result.stage2DnaReserve ??
      result.hero?.dnaPoints;
    const prevDnaReserve = Math.max(0, Math.round(save.stage2DnaReserve ?? 0));
    const nextDnaReserve =
      typeof rawDna === 'number' && Number.isFinite(rawDna) && rawDna >= 0
        ? Math.round(rawDna)
        : prevDnaReserve;
    console.log('[DNA-SYNC Stage3] recv #result=home_resupply', {
      resupplyId: resupplyKey,
      missionInstanceId: result.missionInstanceId ?? null,
      incoming: rawDna ?? null,
      prev: prevDnaReserve,
      next: nextDnaReserve,
    });

    const nextMoney = (save.money ?? save.credits ?? 0) + Math.max(0, result.creditsLoot || 0);

    const shipCrewCapacity = getShipCrewCapacity(
      save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
    );
    const incomingSquad = Array.isArray(result.squadSurvivors) && result.squadSurvivors.length > 0
      ? result.squadSurvivors
      : Array.isArray(result.squad) && result.squad.length > 0
        ? result.squad
        : null;
    const rawSquad = incomingSquad
      ? incomingSquad.slice(0, shipCrewCapacity)
      : save.squad.slice(0, shipCrewCapacity);
    const hasCommander = rawSquad.some((m) => m.isCommander);
    const nextSquad: Stage2SquadTransfer[] = rawSquad.map((member, idx) => ({
      ...member,
      isCommander: hasCommander ? Boolean(member.isCommander) : idx === 0,
    }));

    const refreshedShipStats = computeShipStats(save.shipConfig, nextStats);
    const maxFuel = getFuelTankCapacity(save.tech?.fuelTankLevel ?? 1);

    const nextSave: SpaceSaveState = {
      ...save,
      species: nextSpecies,
      diet: nextDiet,
      appearance: nextAppearance,
      heroLevel: nextHeroLevel,
      stats: nextStats,
      heroPartsSnapshot: nextPartsSnapshot,
      stage2DnaReserve: nextDnaReserve,
      dnaPoints: nextDnaReserve,
      money: nextMoney,
      credits: nextMoney,
      squad: nextSquad,
      shipHullHp: refreshedShipStats.shield,
      shipShield: refreshedShipStats.shield,
      shipEnergy: maxFuel,
      // Галактика и статус захвата планет не трогаем — возвращаем корабль на орбиту родной планеты
      currentSystemId: home?.system.id ?? save.currentSystemId,
      currentPlanetId: home?.planet.id ?? save.currentPlanetId,
      processedMissionIds: resupplyKey
        ? [...save.processedMissionIds, resupplyKey]
        : save.processedMissionIds,
      lastMode: 'planet_flight',
    };

    return { nextSave, applied: true, planetName: homeName };
  }

  const effectiveMissionId =
    (typeof result.missionInstanceId === 'string' && result.missionInstanceId.trim()) ||
    `mis_${result.planetId || 'unknown'}_${result.status}_${Math.round(Number(result.xpGained) || 0)}_${Math.round(Number(result.creditsLoot) || 0)}_${Math.round(Number(result.dnaLoot) || 0)}`;

  if (save.processedMissionIds.includes(effectiveMissionId)) {
    const existingPlanet = findPlanetInGalaxy(save.galaxy, result.planetId);
    return {
      nextSave: save,
      applied: false,
      planetName: existingPlanet?.planet.name ?? 'Неизвестная планета',
    };
  }

  const shipCrewCapacity = getShipCrewCapacity(
    save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
  );
  const exactXp = Math.max(0, Math.round(Number(result.xpGained) || 0));

  // СТРОГАЯ СТРАХОВКА ПРИ ПОРАЖЕНИИ: начисляем ТОЛЬКО xpGained, обновляем выживший squad и вешаем КД 5 мин;
  // creditsLoot, dnaLoot, relics, capturedCreatures и planetConquered полностью игнорируются (0 ресурсов).
  if (result.status === 'defeat') {
    const foundDefeat = findPlanetInGalaxy(save.galaxy, result.planetId);
    const defeatPlanetName = foundDefeat?.planet.name ?? 'Неизвестная планета';

    const totalXp = save.heroXp + exactXp;
    const levelUps = Math.floor(totalXp / 1000);
    const nextLevel = save.heroLevel + levelUps;
    const remainderXp = totalXp % 1000;

    const nextSquad: Stage2SquadTransfer[] = Array.isArray(result.squadSurvivors)
      ? result.squadSurvivors.slice(0, shipCrewCapacity).map((m) => ({ ...m }))
      : save.squad;

    const galaxyWithCooldown = applyQuestCooldownToGalaxy(save.galaxy, result.planetId, nowMs);

    const nextSave: SpaceSaveState = {
      ...save,
      heroLevel: nextLevel,
      heroXp: remainderXp,
      squad: nextSquad,
      galaxy: galaxyWithCooldown,
      currentSystemId: foundDefeat?.system.id ?? save.currentSystemId,
      currentPlanetId: foundDefeat?.planet.id ?? save.currentPlanetId,
      processedMissionIds: [...save.processedMissionIds, effectiveMissionId],
      lastMode: 'planet_flight',
    };

    return { nextSave, applied: true, planetName: defeatPlanetName };
  }

  const found = findPlanetInGalaxy(save.galaxy, result.planetId);
  const planetName = found?.planet.name ?? 'Неизвестная планета';

  const nextCargo: CargoItem[] = save.cargo.map((c) => ({ ...c }));
  for (const creatureName of result.capturedCreatures || []) {
    const existing = nextCargo.find((c) => c.kind === 'creature' && c.name === creatureName);
    if (existing) {
      existing.count += 1;
    } else {
      nextCargo.push({
        id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'creature',
        name: creatureName,
        biome: found?.planet.biome ?? 'lush',
        color: '#F5C242',
        count: 1,
      });
    }
  }

  // Строго точные значения из квитанции 4-го сайта: без скрытых множителей, бонусов за сложность и авто-бонусов
  const exactCredits = Math.max(0, Math.round(Number(result.creditsLoot) || 0));
  const exactDna = Math.max(0, Math.round(Number(result.dnaLoot) || 0));
  const exactRelics = Array.isArray(result.relics)
    ? result.relics.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const nextRelics = [...save.relics, ...exactRelics];
  const questCooldownUntil = nowMs + QUEST_COOLDOWN_MS;

  const nextGalaxy: StarSystemData[] = save.galaxy.map((sys) => {
    const hasPlanet = sys.planets.some((p) => p.id === result.planetId);
    if (!hasPlanet) return sys;

    const updatedPlanets = sys.planets.map((p) => {
      if (p.id !== result.planetId) return p;
      const conquered = p.conquered || Boolean(result.planetConquered);
      const nextClearCount =
        result.status === 'victory' && !p.isHomeworld
          ? Math.max(0, Math.floor(Number(p.clearCount ?? 0))) + 1
          : Math.max(0, Math.floor(Number(p.clearCount ?? 0)));
      return {
        ...p,
        conquered,
        scanned: true,
        questCooldownUntil: p.isHomeworld ? undefined : questCooldownUntil,
        clearCount: nextClearCount,
        owner: conquered ? ('player' as const) : p.owner,
        factionId: conquered ? null : p.factionId,
        colonyCount: conquered ? Math.max(1, p.colonyCount) : p.colonyCount,
        pois: p.pois.map((poi) =>
          result.status === 'victory' ? { ...poi, cleared: true } : poi,
        ),
      };
    });

    const allOwnedOrWild = updatedPlanets.some((p) => p.owner === 'player');
    return {
      ...sys,
      owner: result.planetConquered && allOwnedOrWild ? ('player' as const) : sys.owner,
      factionId: result.planetConquered && allOwnedOrWild ? null : sys.factionId,
      factionName:
        result.planetConquered && allOwnedOrWild ? `Империя ${save.species}` : sys.factionName,
      planets: updatedPlanets,
    };
  });

  // Точный опыт персонажа (+exactXp) и прогресс корабля без скрытых бонусов к деньгам/ДНК/реликвиям
  const totalXp = save.heroXp + exactXp;
  const levelUps = Math.floor(totalXp / 1000);
  const nextLevel = save.heroLevel + levelUps;
  const remainderXp = totalXp % 1000;

  const shipXpGain = result.status === 'victory' ? 180 + (result.planetConquered ? 100 : 0) : 60;
  const shipBonusBuild = result.status === 'victory' ? 50 + exactRelics.length * 20 : 15;

  const nextSquad =
    Array.isArray(result.squadSurvivors) && result.squadSurvivors.length > 0
      ? result.squadSurvivors.slice(0, shipCrewCapacity).map((m) => ({ ...m }))
      : save.squad;

  const nextMoney = (save.money ?? save.credits ?? 0) + exactCredits;
  const nextDnaReserve = (save.stage2DnaReserve ?? save.dnaPoints ?? 0) + exactDna;

  const intermediate: SpaceSaveState = {
    ...save,
    heroLevel: nextLevel,
    heroXp: remainderXp,
    stage2DnaReserve: nextDnaReserve,
    dnaPoints: nextDnaReserve,
    money: nextMoney,
    credits: nextMoney,
    relics: nextRelics,
    cargo: nextCargo,
    squad: nextSquad,
    worldVersion:
      Math.max(0, Math.floor(Number(save.worldVersion ?? 0))) +
      (result.planetConquered || result.status === 'victory' ? 1 : 0),
    galaxy: nextGalaxy,
    currentSystemId: found?.system.id ?? save.currentSystemId,
    currentPlanetId: found?.planet.id ?? save.currentPlanetId,
    processedMissionIds: [...save.processedMissionIds, effectiveMissionId],
    lastMode: 'planet_flight',
  };

  const { nextSave } = grantShipProgress(intermediate, shipXpGain, shipBonusBuild);
  return { nextSave, applied: true, planetName };
}

export function findPlanetInGalaxy(
  galaxy: StarSystemData[],
  planetId: string,
): { system: StarSystemData; planet: PlanetData } | null {
  for (const system of galaxy) {
    const planet = system.planets.find((p) => p.id === planetId);
    if (planet) return { system, planet };
  }
  return null;
}

export function findHomeworldInGalaxy(
  galaxy: StarSystemData[],
): { system: StarSystemData; planet: PlanetData } | null {
  for (const system of galaxy) {
    const home = system.planets.find((p) => p.isHomeworld);
    if (home) return { system, planet: home };
  }
  if (galaxy[0]?.planets[0]) {
    return { system: galaxy[0], planet: galaxy[0].planets[0] };
  }
  return null;
}

export function getSquadRoleLabel(role: SquadClass): string {
  switch (role) {
    case 'infantry':
      return 'Пехотинец';
    case 'archer':
      return 'Стрелок';
    case 'gatherer':
      return 'Собиратель';
    case 'guardian':
      return 'Страж';
    case 'flier':
      return 'Летун';
    default:
      return 'Боец';
  }
}

export function getDietLabel(diet: DietType): string {
  switch (diet) {
    case 'carnivore':
      return 'Хищник';
    case 'herbivore':
      return 'Травоядный';
    case 'omnivore':
      return 'Всеядный';
  }
}

/** Форматирует пометку повторного прохождения планеты для сканера и кнопки высадки */
export function formatPlanetClearBadge(clearCount?: number): string | null {
  const n = Math.max(0, Math.floor(Number(clearCount ?? 0)));
  if (n <= 0) return null;
  const mod100 = n % 100;
  const mod10 = n % 10;
  const word = mod100 >= 12 && mod100 <= 14 ? 'раз' : mod10 >= 2 && mod10 <= 4 ? 'раза' : 'раз';
  return `Пройдено: ${n} ${word} • Усиленная охрана`;
}

/** Время удержания Esc (мс) для выхода из полноэкранного режима DOM */
export const ESC_HOLD_EXIT_MS = 1000;

/** Проверяет, открыт ли браузер в нативном полноэкранном режиме F11 */
export function isNativeBrowserFullscreen(
  innerWidth: number,
  innerHeight: number,
  screenWidth: number,
  screenHeight: number,
): boolean {
  if (
    !Number.isFinite(innerWidth) ||
    !Number.isFinite(innerHeight) ||
    !Number.isFinite(screenWidth) ||
    !Number.isFinite(screenHeight) ||
    screenWidth <= 0 ||
    screenHeight <= 0
  ) {
    return false;
  }
  return Math.abs(innerHeight - screenHeight) < 8 && Math.abs(innerWidth - screenWidth) < 8;
}

