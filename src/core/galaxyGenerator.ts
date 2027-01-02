import {
  AdventureQuestType,
  AnimalArchetype,
  FactionOwner,
  NativeRaceType,
  PlanetBiome,
  PlanetData,
  PlanetPOI,
  PlanetSizeClass,
  PlanetSurfaceEntity,
  PlanetTemplateId,
  StarSystemData,
  computeClimateRing,
  computePlanetTScore,
} from './spaceContract';
import { getColonyStorageCap, getPlanetResourceType } from './spaceEconomy';
import { FACTION_CATALOG, SpaceFactionId } from './spaceFactions';
import {
  findDryLandLatLon,
  pickInteractiveFloraSpec,
  type PlanetTerrainParams,
} from './planetTerrain';

export interface BiomeMeta {
  id: PlanetBiome;
  label: string;
  skyColor: string;
  oceanColor: string;
  landLow: string;
  landHigh: string;
  mountainColor: string;
  atmosphereColor: string;
  defaultTemp: number;
  defaultAtmo: number;
  floraNames: string[];
  creatureNames: string[];
}

export const BIOME_META: Record<PlanetBiome, BiomeMeta> = {
  lush: {
    id: 'lush',
    label: 'Цветущая биосфера',
    skyColor: '#48BFE3',
    oceanColor: '#1E6E9E',
    landLow: '#54B878',
    landHigh: '#3D8E5A',
    mountainColor: '#8B7E6A',
    atmosphereColor: '#69D2F5',
    defaultTemp: 0.05,
    defaultAtmo: 0.08,
    floraNames: ['Пальма-Купол', 'Нефритовый Папоротник', 'Лазурный Баобаб'],
    creatureNames: ['Солнечный Грифон', 'Береговой Прыгун', 'Лесной Щелкун'],
  },
  volcanic: {
    id: 'volcanic',
    label: 'Вулканический мир',
    skyColor: '#C84B28',
    oceanColor: '#E85D22',
    landLow: '#4B322C',
    landHigh: '#6A4134',
    mountainColor: '#2B1F1D',
    atmosphereColor: '#FF7D45',
    defaultTemp: 0.78,
    defaultAtmo: 0.52,
    floraNames: ['Пепельный Кактус', 'Огнецвет', 'Базальтовый Мох'],
    creatureNames: ['Лавовый Панцирник', 'Угольный Ползун', 'Магма-Ящер'],
  },
  ice: {
    id: 'ice',
    label: 'Ледяная тундра',
    skyColor: '#76B5E8',
    oceanColor: '#1B4965',
    landLow: '#CFE8F7',
    landHigh: '#9BC8E8',
    mountainColor: '#6E95B3',
    atmosphereColor: '#A9DEF9',
    defaultTemp: -0.76,
    defaultAtmo: -0.45,
    floraNames: ['Кристальная Ель', 'Морозный Лишайник', 'Снежный Купол'],
    creatureNames: ['Полярный Бивень', 'Снежный Сокол', 'Ледоход'],
  },
  desert: {
    id: 'desert',
    label: 'Дюнный пустынник',
    skyColor: '#E5A852',
    oceanColor: '#C87E36',
    landLow: '#E6B36A',
    landHigh: '#C98A42',
    mountainColor: '#91572B',
    atmosphereColor: '#F5C242',
    defaultTemp: 0.62,
    defaultAtmo: -0.58,
    floraNames: ['Золотая Агава', 'Барханный Шип', 'Песчаный Корень'],
    creatureNames: ['Дюнный Скорпид', 'Пустынный Крылан', 'Соляной Бегун'],
  },
  toxic: {
    id: 'toxic',
    label: 'Токсичные джунгли',
    skyColor: '#7FA638',
    oceanColor: '#4D7C28',
    landLow: '#5E6E33',
    landHigh: '#889E3C',
    mountainColor: '#3C472B',
    atmosphereColor: '#A7D129',
    defaultTemp: 0.36,
    defaultAtmo: 0.76,
    floraNames: ['Споровый Гриб', 'Кислотная Лиана', 'Фосфорный Куст'],
    creatureNames: ['Болотный Плевун', 'Спорокрыл', 'Неоновый Ползун'],
  },
  crystal: {
    id: 'crystal',
    label: 'Кристальный шпиль',
    skyColor: '#6972E0',
    oceanColor: '#2B357A',
    landLow: '#5C6BC0',
    landHigh: '#8E7CC3',
    mountainColor: '#B4D6FA',
    atmosphereColor: '#7CE2FF',
    defaultTemp: -0.35,
    defaultAtmo: 0.42,
    floraNames: ['Призма-Лоза', 'Кварцевое Древо', 'Аметистовый Лотос'],
    creatureNames: ['Кристальный Страж', 'Призмокрыл', 'Звёздный Краб'],
  },
  ocean: {
    id: 'ocean',
    label: 'Океанический мир',
    skyColor: '#2596BE',
    oceanColor: '#0A5E8A',
    landLow: '#2CC5B8',
    landHigh: '#43B581',
    mountainColor: '#3E7A8C',
    atmosphereColor: '#48D7F5',
    defaultTemp: 0.08,
    defaultAtmo: 0.42,
    floraNames: ['Коралловая Пальма', 'Аква-Лотос', 'Бирюзовый Кельп'],
    creatureNames: ['Рифовый Скат', 'Аква-Дельфин', 'Панцирный Наутилус'],
  },
};

export interface PlanetTemplateMeta {
  id: PlanetTemplateId;
  name: string;
  biomeLabel: string;
}

/** Все 12 шаблонов планет-испытаний 4-го сайта (https://spore-quests.vercel.app) */
export const PLANET_TEMPLATE_META: Record<PlanetTemplateId, PlanetTemplateMeta> = {
  p01_lava_labyrinth: {
    id: 'p01_lava_labyrinth',
    name: 'Лавовый Лабиринт',
    biomeLabel: 'Вулкан',
  },
  p02_ice_boss_arena: {
    id: 'p02_ice_boss_arena',
    name: 'Ледяная Арена',
    biomeLabel: 'Лёд',
  },
  p03_crystal_ruins_puzzle: {
    id: 'p03_crystal_ruins_puzzle',
    name: 'Кристальные Руины',
    biomeLabel: 'Кристалл',
  },
  p04_toxic_fortress: {
    id: 'p04_toxic_fortress',
    name: 'Токсичная Крепость',
    biomeLabel: 'Токсик',
  },
  p05_desert_safari: {
    id: 'p05_desert_safari',
    name: 'Пустынное Сафари',
    biomeLabel: 'Пустыня',
  },
  p06_sky_islands_wings: {
    id: 'p06_sky_islands_wings',
    name: 'Небесные Острова',
    biomeLabel: 'Биосфера',
  },
  p07_abyss_reef: {
    id: 'p07_abyss_reef',
    name: 'Бездна Кораллов',
    biomeLabel: 'Океан',
  },
  p08_magma_caldera: {
    id: 'p08_magma_caldera',
    name: 'Кипящая Кальдера',
    biomeLabel: 'Вулкан',
  },
  p09_sunken_citadel: {
    id: 'p09_sunken_citadel',
    name: 'Цитадель Потопа',
    biomeLabel: 'Океан',
  },
  p10_shadow_catacombs: {
    id: 'p10_shadow_catacombs',
    name: 'Катакомбы Тьмы',
    biomeLabel: 'Тьма',
  },
  p11_aether_spires: {
    id: 'p11_aether_spires',
    name: 'Шпили Урагана',
    biomeLabel: 'Эфир',
  },
  p12_twin_colosseum: {
    id: 'p12_twin_colosseum',
    name: 'Колизей Близнецов',
    biomeLabel: 'Арена',
  },
};

/**
 * Детерминированная привязка чужой планеты к одному из 12 шаблонов 4-го сайта
 * по её биому, заселённости врагами, сложности и seed.
 */
export function resolvePlanetTemplateId(
  planet: Pick<PlanetData, 'biome' | 'owner' | 'factionId' | 'difficulty' | 'seed'>,
): PlanetTemplateId {
  const seedHash = Math.abs(Math.floor(planet.seed || 1));
  const isEnemyPopulated =
    planet.owner === 'hostile' || (Boolean(planet.factionId) && planet.owner !== 'wild' && planet.owner !== 'player');
  const diff = Math.max(1, Math.min(5, Math.floor(planet.difficulty || 1)));

  switch (planet.biome) {
    case 'ocean':
      return isEnemyPopulated ? 'p09_sunken_citadel' : 'p07_abyss_reef';
    case 'volcanic':
      return diff >= 3 || seedHash % 2 === 0 ? 'p08_magma_caldera' : 'p01_lava_labyrinth';
    case 'ice':
      return 'p02_ice_boss_arena';
    case 'crystal': {
      const slot = seedHash % 3;
      if (slot === 0) return 'p03_crystal_ruins_puzzle';
      if (slot === 1) return 'p10_shadow_catacombs';
      return 'p11_aether_spires';
    }
    case 'toxic':
      return diff >= 3 && seedHash % 2 === 1 ? 'p10_shadow_catacombs' : 'p04_toxic_fortress';
    case 'desert':
      return diff >= 4 ? 'p12_twin_colosseum' : 'p05_desert_safari';
    case 'lush':
    default:
      return diff >= 4 && seedHash % 2 === 1 ? 'p12_twin_colosseum' : 'p06_sky_islands_wings';
  }
}

export const QUEST_META: Record<
  AdventureQuestType,
  { label: string; shortDesc: string; poiKind: PlanetPOI['kind']; poiTitle: string }
> = {
  labyrinth: {
    label: 'Древний лабиринт',
    shortDesc: 'Проведите отряд через каменный лабиринт к алтарю Предтеч',
    poiKind: 'ruins',
    poiTitle: 'Вход в Лабиринт',
  },
  super_boss: {
    label: 'Охота на Супер-Босса',
    shortDesc: 'Сразитесь с гигантским титаном планеты вместе с Полководцем',
    poiKind: 'boss_lair',
    poiTitle: 'Логово Титана',
  },
  puzzle_ruins: {
    label: 'Загадка Руин',
    shortDesc: 'Активируйте древние обелиски и заберите реликвию',
    poiKind: 'ruins',
    poiTitle: 'Храм Обелисков',
  },
  base_assault: {
    label: 'Штурм вражеской базы',
    shortDesc: 'Прорвите оборону цитадели и захватите планету',
    poiKind: 'enemy_base',
    poiTitle: 'Цитадель Гарнизона',
  },
  safari_capture: {
    label: 'Сафари-отлов фауны',
    shortDesc: 'Выследите и поймайте редких существ для биосферы',
    poiKind: 'ruins',
    poiTitle: 'Заповедная Долина',
  },
};

export const OWNER_META: Record<
  FactionOwner,
  { label: string; color: string; badgeBg: string }
> = {
  player: { label: 'Своя империя', color: '#54B878', badgeBg: 'rgba(84,184,120,0.2)' },
  neutral: { label: 'Нейтральная', color: '#48BFE3', badgeBg: 'rgba(72,191,227,0.2)' },
  hostile: { label: 'Враждебная', color: '#E87A30', badgeBg: 'rgba(232,122,48,0.22)' },
  wild: { label: 'Дикий сектор', color: '#A5B8C8', badgeBg: 'rgba(165,184,200,0.18)' },
};

export const PLANET_SIZE_META: Record<
  PlanetSizeClass,
  { label: string; shortLabel: string; badgeColor: string }
> = {
  small: { label: 'Малая / Луна', shortLabel: 'Луна', badgeColor: '#94A3B8' },
  medium: { label: 'Средняя планета', shortLabel: 'Средняя', badgeColor: '#48BFE3' },
  giant: { label: 'Гигантская планета', shortLabel: 'Гигант', badgeColor: '#F5C242' },
};

const SYSTEM_NAMES = [
  'Гелиос-Прайм',
  'Альтаир Вега',
  'Орион-IX',
  'Кассиопея',
  'Сириус-Дельта',
  'Лира Севера',
  'Тау Кита',
  'Андромеда-3',
  'Гиперион',
  'Центавра',
  'Драконис',
  'Феникс-Альфа',
  'Кеплер-77',
  'Антарес',
  'Ригель-Восток',
  'Процион',
  'Эридан',
  'Канопус',
  'Мира-Космос',
  'Арктур',
  'Атлас-Омега',
  'Валкирия-V',
  'Солярис-IV',
  'Кронос-Центр',
];

const PLANET_PREFIXES = [
  'Аква',
  'Терра',
  'Пиро',
  'Крио',
  'Зефир',
  'Нова',
  'Криста',
  'Солар',
  'Орбис',
  'Веста',
  'Гея',
  'Титан',
  'Флора',
  'Астра',
  'Хром',
  'Магма',
  'Дюна',
  'Небула',
];

const PLANET_SUFFIXES = ['терра', 'он', 'ис', 'ия', 'ор', 'ар', 'ум', 'ея', 'аль', 'ос'];

const RELIC_NAMES = [
  'Сфера Предтеч',
  'Призма Зари',
  'Кристалл Варпа',
  'Амулет Стаи',
  'Диск Навигатора',
  'Осколок Звезды',
];

/**
 * Распределение 24 систем между 6 расами и дикими секторами:
 * - Сист. 0: Родная система игрока
 * - Империя Крон: 4 системы (самая сильная)
 * - Торговцы Вела, Синдикат Зарк, Хранители Сильвы, Механоиды Омикрон, Кочевники Ксар: по 2 системы
 * - Дикие необитаемые системы: 9 систем
 */
const SYSTEM_FACTION_ASSIGNMENTS: (SpaceFactionId | null)[] = [
  null, // 0: Игрок
  'vela', // 1: Ближайшие дружелюбные торговцы
  'zark', // 2: Ближайший враждебный синдикат для орбитальных боёв!
  null, // 3: Дикий сектор рядом с домом для колонизации
  'silva', // 4
  'kron', // 5: Форпост Империи Крон
  null, // 6
  'omicron', // 7
  'ksar', // 8
  'kron', // 9
  null, // 10
  'vela', // 11
  null, // 12
  'zark', // 13
  'silva', // 14
  null, // 15
  'kron', // 16
  'omicron', // 17
  null, // 18
  'ksar', // 19
  null, // 20
  'kron', // 21: Столица Крон
  null, // 22
  null, // 23
];

const STAR_COLORS = ['#FFE28A', '#7CE2FF', '#FF9F5A', '#F5C242', '#B5D6FF', '#FF785A'];
const BIOMES: PlanetBiome[] = ['lush', 'volcanic', 'ice', 'desert', 'toxic', 'crystal'];
const QUESTS: AdventureQuestType[] = [
  'labyrinth',
  'super_boss',
  'puzzle_ruins',
  'base_assault',
  'safari_capture',
];

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const ANIMAL_SPECIES_POOL: Array<{
  archetype: AnimalArchetype;
  names: string[];
  colors: string[];
  secondary: string[];
  minScale: number;
  maxScale: number;
}> = [
  {
    archetype: 'monkey',
    names: ['Древесный Примат', 'Золотая Мартышка', 'Скальный Гиббон'],
    colors: ['#D97736', '#A46234', '#E6A23C'],
    secondary: ['#F5C242', '#FCE7B2', '#48BFE3'],
    minScale: 0.95,
    maxScale: 1.35,
  },
  {
    archetype: 'snake',
    names: ['Изумрудная Кобра', 'Неоновый Питон', 'Песчаная Гадюка'],
    colors: ['#34D399', '#A855F7', '#F59E0B'],
    secondary: ['#F5C242', '#38BDF8', '#EF4444'],
    minScale: 1.0,
    maxScale: 1.48,
  },
  {
    archetype: 'bird',
    names: ['Гребнистый Страус', 'Лазурный Бегун', 'Огненная Птица'],
    colors: ['#38BDF8', '#FB7185', '#FBBF24'],
    secondary: ['#F5C242', '#FFFFFF', '#48BFE3'],
    minScale: 1.0,
    maxScale: 1.42,
  },
  {
    archetype: 'crab',
    names: ['Рифовый Краб', 'Панцирный Скорпид', 'Кристальный Краб'],
    colors: ['#EF4444', '#F97316', '#8B5CF6'],
    secondary: ['#FDE047', '#38BDF8', '#F5C242'],
    minScale: 0.95,
    maxScale: 1.5,
  },
  {
    archetype: 'mammoth',
    names: ['Гигантский Мамонт', 'Мохнатый Титан', 'Рогатый Бегемот'],
    colors: ['#9B6B43', '#64748B', '#54B878'],
    secondary: ['#F8FAFC', '#F5C242', '#E2E8F0'],
    minScale: 1.55,
    maxScale: 2.05,
  },
  {
    archetype: 'deer',
    names: ['Светлорогий Олень', 'Быстрый Спринтер', 'Лесной Олень'],
    colors: ['#C58B59', '#60A5FA', '#54B878'],
    secondary: ['#FDE68A', '#F5C242', '#E0F2FE'],
    minScale: 1.05,
    maxScale: 1.55,
  },
];

const NATIVE_RACE_POOL: Array<{
  raceType: NativeRaceType;
  names: string[];
  colors: string[];
  secondary: string[];
}> = [
  {
    raceType: 'tribal',
    names: ['Житель племени Солнца', 'Охотник Долины', 'Хранитель Костра'],
    colors: ['#E87A30', '#54B878', '#F59E0B', '#EC4899'],
    secondary: ['#F5C242', '#38BDF8', '#FEF08A'],
  },
  {
    raceType: 'horned',
    names: ['Рогатый Кочевник', 'Воин Саванны', 'Следопыт Дюн'],
    colors: ['#EF4444', '#D97706', '#C084FC', '#14B8A6'],
    secondary: ['#F5C242', '#F8FAFC', '#FDBA74'],
  },
  {
    raceType: 'aquatic',
    names: ['Амфибия-Ныряльщик', 'Ловец Приливов', 'Лазурный Житель'],
    colors: ['#38BDF8', '#06B6D4', '#3B82F6', '#34D399'],
    secondary: ['#FDE047', '#F472B6', '#A7F3D0'],
  },
  {
    raceType: 'crystalline',
    names: ['Кристальный Мудрец', 'Звёздный Поселенец', 'Призменный Житель'],
    colors: ['#A855F7', '#6366F1', '#2DD4BF', '#F43F5E'],
    secondary: ['#7CE2FF', '#F5C242', '#E9D5FF'],
  },
];

function generateSurfaceEntities(
  planetId: string,
  biome: PlanetBiome,
  owner: FactionOwner,
  sizeClass: PlanetSizeClass,
  factionId: SpaceFactionId | null,
  tScore: number,
  climateRing: number,
  isHomeworld: boolean,
  terrainParams: PlanetTerrainParams,
  rng: () => number,
): PlanetSurfaceEntity[] {
  const entities: PlanetSurfaceEntity[] = [];

  // Интерактивная флора (Слой B — захватывается лучом [2] и высаживается [5]):
  // на Родной планете расставляем 10 разнообразных деревьев и кустов по краям долины (центр у Столицы оставляем просторным!)
  const floraCount = isHomeworld
    ? 10
    : sizeClass === 'giant'
      ? 9
      : sizeClass === 'small'
        ? 5
        : 7;
  const creatureCount = isHomeworld ? 5 : sizeClass === 'giant' ? 6 : sizeClass === 'small' ? 3 : 5;

  for (let i = 0; i < floraCount; i++) {
    let prefLat: number;
    let prefLon: number;
    if (isHomeworld) {
      // Обрамляем просторную поляну вокруг Столицы (lat=0.25, lon=0.40) на расстоянии 0.24..0.52 рад,
      // чтобы центральная долина была свободна для ручной засадки игроком.
      const ringAng = (i / floraCount) * Math.PI * 2 + 0.32;
      const ringDist = i < 6 ? 0.27 + (i % 2) * 0.08 : 0.44 + (i % 3) * 0.08;
      prefLat = 0.25 + Math.sin(ringAng) * ringDist;
      prefLon = 0.4 + Math.cos(ringAng) * ringDist;
    } else {
      prefLat = i === 0 ? 0.28 : (rng() - 0.5) * 1.95;
      prefLon = i === 0 ? 0.2 : (rng() - 0.5) * Math.PI * 2;
    }
    const { lat, lon } = findDryLandLatLon(terrainParams, prefLat, prefLon, rng);
    const spec = pickInteractiveFloraSpec(biome, i);
    entities.push({
      id: `${planetId}-flora-${i}`,
      kind: 'flora',
      name: spec.name,
      lat,
      lon,
      color: spec.color,
      secondaryColor: spec.secondaryColor,
      speciesType: spec.archetype,
      sizeScale: Number((0.92 + rng() * 0.42).toFixed(2)),
      collected: false,
      hp: 30,
      maxHp: 30,
    });
  }

  // Разнообразные животные (обезьяны, змеи, птицы, крабы, крупные мамонты, олени) + разный размер!
  const speciesOffset = isHomeworld ? 0 : Math.floor(rng() * ANIMAL_SPECIES_POOL.length);
  for (let i = 0; i < creatureCount; i++) {
    const prefLat = isHomeworld
      ? 0.25 + Math.sin(i * 1.25 + 0.4) * 0.23
      : i === 0
        ? 0.3
        : i === 1
          ? 0.19
          : i === 2
            ? 0.14
            : (rng() - 0.5) * 1.85;
    const prefLon = isHomeworld
      ? 0.4 + Math.cos(i * 1.25 + 0.4) * 0.25
      : i === 0
        ? 0.27
        : i === 1
          ? 0.48
          : i === 2
            ? 0.34
            : (rng() - 0.5) * Math.PI * 2;
    const { lat, lon } = findDryLandLatLon(terrainParams, prefLat, prefLon, rng);
    const spec = ANIMAL_SPECIES_POOL[(speciesOffset + i) % ANIMAL_SPECIES_POOL.length];
    const scale = Number(
      (spec.minScale + rng() * (spec.maxScale - spec.minScale)).toFixed(2),
    );
    const primaryCol = spec.colors[Math.floor(rng() * spec.colors.length)];
    const secCol = spec.secondary[Math.floor(rng() * spec.secondary.length)];
    const spName = spec.names[Math.floor(rng() * spec.names.length)];
    entities.push({
      id: `${planetId}-creature-${i}`,
      kind: 'creature',
      name: scale >= 1.5 ? `${spName} (Крупн.)` : spName,
      lat,
      lon,
      color: primaryCol,
      secondaryColor: secCol,
      speciesType: spec.archetype,
      sizeScale: scale,
      collected: false,
      hp: 40,
      maxHp: 40,
    });
  }

  // Местные жители появляются ТОЛЬКО на планетах с лучшим климатом (T2+ / зелёное кольцо / цветущие миры)!
  const hasGoodClimate = isHomeworld || tScore >= 2 || (climateRing >= 2 && biome === 'lush');
  if (hasGoodClimate) {
    const nativeCount = sizeClass === 'giant' ? 4 : sizeClass === 'small' ? 2 : 3;
    const raceOffset = Math.floor(rng() * NATIVE_RACE_POOL.length);
    for (let i = 0; i < nativeCount; i++) {
      const raceSpec = NATIVE_RACE_POOL[(raceOffset + i) % NATIVE_RACE_POOL.length];
      const prefLat = i === 0 ? 0.24 : i === 1 ? 0.34 : (rng() - 0.5) * 1.4;
      const prefLon = i === 0 ? 0.33 : i === 1 ? 0.22 : (rng() - 0.5) * Math.PI * 2;
      const { lat, lon } = findDryLandLatLon(terrainParams, prefLat, prefLon, rng);
      entities.push({
        id: `${planetId}-native-${i}`,
        kind: 'native',
        name: raceSpec.names[Math.floor(rng() * raceSpec.names.length)],
        lat,
        lon,
        color: raceSpec.colors[Math.floor(rng() * raceSpec.colors.length)],
        secondaryColor: raceSpec.secondary[Math.floor(rng() * raceSpec.secondary.length)],
        speciesType: raceSpec.raceType,
        sizeScale: Number((1.0 + rng() * 0.25).toFixed(2)),
        collected: false,
        hp: 45,
        maxHp: 45,
      });
    }
  }

  const relicCount = sizeClass === 'giant' ? 3 : 2;
  for (let i = 0; i < relicCount; i++) {
    const prefLat = i === 0 ? 0.36 : (rng() - 0.5) * 1.5;
    const prefLon = i === 0 ? 0.54 : (rng() - 0.5) * Math.PI * 2;
    const { lat, lon } = findDryLandLatLon(terrainParams, prefLat, prefLon, rng);
    entities.push({
      id: `${planetId}-relic-${i}`,
      kind: 'relic',
      name: RELIC_NAMES[Math.floor(rng() * RELIC_NAMES.length)],
      lat,
      lon,
      color: '#F5C242',
      collected: false,
      hp: 50,
      maxHp: 50,
    });
  }

  // ПВО-башни цитаделей рас И мощные заброшенные вышки на диких/нейтральных планетах
  const isPopulatedRace = Boolean(factionId) && owner !== 'player' && owner !== 'wild';
  const turretCount = isPopulatedRace
    ? sizeClass === 'giant'
      ? 6
      : sizeClass === 'small'
        ? 4
        : 5
    : owner === 'wild'
      ? sizeClass === 'giant'
        ? 3
        : sizeClass === 'small'
          ? 1
          : 2
      : 0;

  const factionColor = factionId ? FACTION_CATALOG[factionId].color : '#E87A30';
  const baseRaceTurretHp = sizeClass === 'giant' ? 185 : sizeClass === 'small' ? 115 : 145;

  const citadelLat = 0.32;
  const citadelLon = 0.38;
  const ringSpan = sizeClass === 'small' ? 0.30 : sizeClass === 'giant' ? 0.125 : 0.19;

  for (let i = 0; i < turretCount; i++) {
    let lat: number;
    let lon: number;
    if (isPopulatedRace) {
      const ang = (i / turretCount) * Math.PI * 2 + 0.35;
      lat = citadelLat + Math.sin(ang) * ringSpan;
      lon = citadelLon + (Math.cos(ang) * ringSpan) / Math.max(0.5, Math.cos(citadelLat));
      entities.push({
        id: `${planetId}-turret-${i}`,
        kind: 'turret',
        name: `ПВО-башня цитадели #${i + 1}`,
        lat,
        lon,
        color: factionColor,
        sizeScale: 1.0,
        salvoCount: 1,
        provoked: false,
        collected: false,
        hp: baseRaceTurretHp,
        maxHp: baseRaceTurretHp,
      });
    } else {
      // Дикая/нейтральная заброшенная вышка: серьёзно усилена (×5 прочности!), пассивна до 1-го выстрела,
      // а усиленные мега-вышки бьют крупными опасными энерго-шарами (2–4 в залпе)!
      const prefLat = i === 0 ? 0.3 : i === 1 ? 0.16 : (rng() - 0.5) * 1.5;
      const prefLon = i === 0 ? 0.26 : i === 1 ? 0.44 : (rng() - 0.5) * Math.PI * 2;
      const pos = findDryLandLatLon(terrainParams, prefLat, prefLon, rng);
      lat = pos.lat;
      lon = pos.lon;
      const isElite = (i === 1 && sizeClass !== 'small') || rng() < 0.42;
      const salvoCount = isElite ? 2 + Math.floor(rng() * 3) : 1; // 2, 3 или 4 энерго-шара!
      const baseTowerHp = isElite
        ? Math.round(520 + salvoCount * 65 + (sizeClass === 'giant' ? 120 : 0))
        : Math.round(290 + (sizeClass === 'giant' ? 90 : sizeClass === 'small' ? 0 : 40));
      const towerHp = baseTowerHp * 5; // ×5 здоровья для грозных нейтральных/заброшенных башен!
      const towerScale = isElite ? Number((1.62 + salvoCount * 0.08).toFixed(2)) : 1.28;

      entities.push({
        id: `${planetId}-turret-${i}`,
        kind: 'turret',
        name: isElite
          ? `Тяжёлая древняя башня (×${salvoCount})`
          : 'Заброшенная боевая башня',
        lat,
        lon,
        color: isElite ? '#FF3D71' : '#F59E0B',
        sizeScale: towerScale,
        isEliteTower: isElite,
        salvoCount,
        provoked: false,
        collected: false,
        hp: towerHp,
        maxHp: towerHp,
      });
    }
  }

  return entities;
}

function generatePOIs(
  planetId: string,
  questType: AdventureQuestType,
  owner: FactionOwner,
  sizeClass: PlanetSizeClass,
  factionId: SpaceFactionId | null,
  isHomeworld: boolean,
  terrainParams: PlanetTerrainParams,
  rng: () => number,
): PlanetPOI[] {
  const qMeta = QUEST_META[questType];
  const mainPos = findDryLandLatLon(
    terrainParams,
    isHomeworld ? -0.35 : (rng() - 0.5) * 1.3,
    isHomeworld ? -0.85 : (rng() - 0.5) * Math.PI * 2,
    rng,
  );
  const pois: PlanetPOI[] = [
    {
      id: `${planetId}-poi-main`,
      kind: qMeta.poiKind,
      name: qMeta.poiTitle,
      lat: mainPos.lat,
      lon: mainPos.lon,
      cleared: isHomeworld,
      hp: 150,
      maxHp: 150,
    },
  ];

  if (isHomeworld || owner === 'player') {
    pois.push({
      id: `${planetId}-poi-capital`,
      kind: 'colony',
      name: isHomeworld ? 'Столица и Космодром' : 'Колония Империи',
      lat: 0.25,
      lon: 0.4,
      cleared: true,
      hp: 300,
      maxHp: 300,
    });
    return pois;
  }

  // Количество поселений / баз на заселённых планетах по классу размера:
  // Малая: 0..1 база, Средняя: 2..3 поселения, Гигант: 5..8 поселений!
  const isPopulatedRace = Boolean(factionId) && owner !== 'wild';
  if (isPopulatedRace) {
    const raceName = factionId ? FACTION_CATALOG[factionId].shortName : 'Чужих';
    const baseCount =
      sizeClass === 'small'
        ? 1
        : sizeClass === 'giant'
          ? 5 + Math.floor(rng() * 4) // 5..8
          : 2 + Math.floor(rng() * 2); // 2..3
    const baseHp = sizeClass === 'giant' ? 240 : sizeClass === 'small' ? 140 : 185;

    for (let b = 0; b < baseCount; b++) {
      const angleStep = (b / Math.max(1, baseCount)) * Math.PI * 2;
      const pos =
        b === 0
          ? { lat: 0.32, lon: 0.38 }
          : findDryLandLatLon(
              terrainParams,
              Math.sin(angleStep * 1.5) * 0.72 + (rng() - 0.5) * 0.25,
              angleStep - Math.PI,
              rng,
            );
      pois.push({
        id: `${planetId}-poi-base-${b}`,
        kind: 'enemy_base',
        name: b === 0 ? `Цитадель ${raceName}` : `Аванпост ${raceName} #${b + 1}`,
        lat: pos.lat,
        lon: pos.lon,
        cleared: false,
        hp: baseHp,
        maxHp: baseHp,
      });
    }
  } else {
    const bossPos = findDryLandLatLon(terrainParams, -0.45, -1.4, rng);
    pois.push({
      id: `${planetId}-poi-boss`,
      kind: 'boss_lair',
      name: 'Аномальная зона',
      lat: bossPos.lat,
      lon: bossPos.lon,
      cleared: false,
      hp: 120,
      maxHp: 120,
    });
  }

  return pois;
}

function pickPlanetSizeClass(
  isHomeworld: boolean,
  planetIdx: number,
  planetCount: number,
  rng: () => number,
): { sizeClass: PlanetSizeClass; flightRadius: number; mapRadius: number } {
  if (isHomeworld) {
    return { sizeClass: 'medium', flightRadius: 40, mapRadius: 1.55 };
  }
  // Гарантируем разнообразие размеров внутри систем: встречаются Малые луны, Средние и Гиганты
  const roll = rng();
  if (planetIdx === planetCount - 1 && roll > 0.35) {
    const giantR = 75 + Math.floor(rng() * 11); // 75..85
    return { sizeClass: 'giant', flightRadius: giantR, mapRadius: Number((2.05 + rng() * 0.38).toFixed(2)) };
  }
  if (roll < 0.34) {
    return { sizeClass: 'small', flightRadius: 20, mapRadius: Number((0.92 + rng() * 0.22).toFixed(2)) };
  }
  if (roll > 0.72) {
    const giantR = 75 + Math.floor(rng() * 11); // 75..85
    return { sizeClass: 'giant', flightRadius: giantR, mapRadius: Number((2.05 + rng() * 0.38).toFixed(2)) };
  }
  return { sizeClass: 'medium', flightRadius: 40, mapRadius: Number((1.35 + rng() * 0.3).toFixed(2)) };
}

export function generateGalaxy(speciesName: string, masterSeed = 202603): StarSystemData[] {
  const rng = mulberry32(masterSeed);
  const systems: StarSystemData[] = [];
  const totalSystems = SYSTEM_NAMES.length; // 24 системы

  for (let i = 0; i < totalSystems; i++) {
    const isHome = i === 0;
    const sysSeed = Math.floor(rng() * 1_000_000) + i * 7919;
    const sysRng = mulberry32(sysSeed);

    // Спиральная 3D-галактика (3 рукава, 24 системы)
    let x = 0;
    let y = 0;
    let z = 0;
    if (!isHome) {
      const arm = i % 3;
      const dist = 10 + i * 2.15 + (sysRng() - 0.5) * 4.2;
      const angle = (arm * Math.PI * 2) / 3 + dist * 0.135 + (sysRng() - 0.5) * 0.42;
      x = Math.cos(angle) * dist;
      z = Math.sin(angle) * dist;
      y = (sysRng() - 0.5) * 9.5;
    }

    const assignedFaction = isHome ? null : SYSTEM_FACTION_ASSIGNMENTS[i] ?? null;
    let owner: FactionOwner = 'wild';
    let factionName = 'Дикий сектор';
    let factionColor: string | undefined = '#A5B8C8';

    if (isHome) {
      owner = 'player';
      factionName = `Империя ${speciesName}`;
      factionColor = '#54B878';
    } else if (assignedFaction) {
      const def = FACTION_CATALOG[assignedFaction];
      owner = def.defaultRelation === 'war' ? 'hostile' : 'neutral';
      factionName = def.name;
      factionColor = def.color;
    }

    // 2..5 планет в каждой системе
    const planetCount = isHome ? 4 : 2 + Math.floor(sysRng() * 4);
    // Правило заселённости: строго 0..2 обитаемых планеты в системе!
    const populatedTarget = isHome
      ? 1
      : assignedFaction
        ? Math.min(2, planetCount, assignedFaction === 'kron' || i % 2 === 0 ? 2 : 1)
        : 0;

    const planets: PlanetData[] = [];

    for (let p = 0; p < planetCount; p++) {
      const pSeed = sysSeed + (p + 1) * 1301;
      const pRng = mulberry32(pSeed);
      const isHomeworld = isHome && p === 0;

      const oceanRoll = pRng();
      const biome: PlanetBiome = isHomeworld
        ? 'lush'
        : isHome && p === 2
          ? 'ocean'
          : oceanRoll < 0.21
            ? 'ocean'
            : BIOMES[(i * 2 + p + Math.floor(pRng() * 3)) % BIOMES.length];
      const meta = BIOME_META[biome];

      const { sizeClass, flightRadius, mapRadius } = isHome && p === 1
        ? { sizeClass: 'small' as const, flightRadius: 20, mapRadius: 1.0 }
        : isHome && p === 3
          ? { sizeClass: 'giant' as const, flightRadius: 80, mapRadius: 2.25 }
          : pickPlanetSizeClass(isHomeworld, p, planetCount, pRng);

      const isPopulatedByRace = !isHome && Boolean(assignedFaction) && p < populatedTarget;
      const planetOwner: FactionOwner = isHomeworld
        ? 'player'
        : isPopulatedByRace
          ? owner
          : 'wild';
      const planetFactionId: SpaceFactionId | null = isPopulatedByRace ? assignedFaction : null;

      const questType: AdventureQuestType = isHomeworld
        ? 'safari_capture'
        : isPopulatedByRace
          ? 'base_assault'
          : QUESTS[(i + p * 2) % QUESTS.length];

      const temperature = isHomeworld
        ? 0.04
        : Math.max(-0.95, Math.min(0.95, meta.defaultTemp + (pRng() - 0.5) * 0.25));
      const atmosphere = isHomeworld
        ? 0.05
        : Math.max(-0.95, Math.min(0.95, meta.defaultAtmo + (pRng() - 0.5) * 0.25));
      const floraSlots = isHomeworld ? 3 : biome === 'lush' ? 2 : pRng() > 0.65 ? 1 : 0;
      const creatureSlots = isHomeworld ? 3 : biome === 'lush' ? 2 : pRng() > 0.72 ? 1 : 0;
      const tScore = isHomeworld
        ? 3
        : computePlanetTScore(temperature, atmosphere, floraSlots, creatureSlots);

      const planetName = isHomeworld
        ? 'Акватерра (Родная)'
        : `${PLANET_PREFIXES[(i * 3 + p) % PLANET_PREFIXES.length]}${PLANET_SUFFIXES[(i + p * 3) % PLANET_SUFFIXES.length]}-${p + 1}`;

      const planetId = `sys-${i}-pl-${p}`;
      const difficulty = isHomeworld
        ? 1
        : Math.min(
            5,
            Math.max(1, 1 + Math.floor(i / 5) + (assignedFaction === 'kron' ? 1 : 0) + (sizeClass === 'giant' ? 1 : 0)),
          );

      const resourceType = isHomeworld ? 'green' : getPlanetResourceType(biome, sizeClass, pSeed);
      const storageCap = getColonyStorageCap(sizeClass);

      const terrainParams: PlanetTerrainParams = {
        seed: pSeed,
        biome,
        temperature: Number(temperature.toFixed(2)),
        atmosphere: Number(atmosphere.toFixed(2)),
        tScore,
        isHomeworld,
      };

      const pois = generatePOIs(
        planetId,
        questType,
        planetOwner,
        sizeClass,
        planetFactionId,
        isHomeworld,
        terrainParams,
        pRng,
      );

      const enemyBasesCount = pois.filter((poi) => poi.kind === 'enemy_base').length;

      const climateRing = isHomeworld ? 3 : computeClimateRing(temperature, atmosphere);
      const nativeSlots = isHomeworld ? 2 : tScore >= 2 ? 1 : 0;
      const planetTemplateId = resolvePlanetTemplateId({
        biome,
        owner: planetOwner,
        factionId: planetFactionId,
        difficulty,
        seed: pSeed,
      });

      planets.push({
        id: planetId,
        systemId: `sys-${i}`,
        name: planetName,
        seed: pSeed,
        biome,
        sizeClass,
        flightRadius,
        resourceType,
        storedResources: isHomeworld ? 5 : 0,
        storageCap,
        factionId: planetFactionId,
        gravity: Number((0.55 + pRng() * 0.8).toFixed(2)),
        skyColor: meta.skyColor,
        questType,
        difficulty,
        orbitRadius: 6.2 + p * 4.3,
        orbitSpeed: 0.16 / (1 + p * 0.45),
        orbitAngle: pRng() * Math.PI * 2,
        radius: mapRadius,
        hasRings: !isHomeworld && (sizeClass === 'giant' || (p >= 1 && pRng() > 0.64)),
        ringColor: pRng() > 0.5 ? '#E8B878' : '#7CE2FF',
        owner: planetOwner,
        temperature: terrainParams.temperature,
        atmosphere: terrainParams.atmosphere,
        tScore,
        floraSlots,
        creatureSlots,
        nativeSlots,
        colonyCount: isHomeworld ? 1 : isPopulatedByRace ? Math.max(1, enemyBasesCount) : 0,
        colonyLevel: 1,
        lastCollectAt: Date.now(),
        miningProgressSec: 0,
        scanned: isHomeworld,
        conquered: isHomeworld,
        isHomeworld,
        planetTemplateId,
        pois,
        surfaceEntities: generateSurfaceEntities(
          planetId,
          biome,
          planetOwner,
          sizeClass,
          planetFactionId,
          tScore,
          climateRing,
          isHomeworld,
          terrainParams,
          pRng,
        ),
      });
    }

    systems.push({
      id: `sys-${i}`,
      name: SYSTEM_NAMES[i],
      seed: sysSeed,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      starColor: isHome ? '#FFE484' : STAR_COLORS[i % STAR_COLORS.length],
      starSize: isHome ? 1.85 : Number((1.2 + sysRng() * 0.7).toFixed(2)),
      owner,
      factionId: assignedFaction,
      factionName,
      factionColor,
      planets,
    });
  }

  return systems;
}

export function calculateSystemDistance(a: StarSystemData, b: StarSystemData): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Number(Math.sqrt(dx * dx + dy * dy + dz * dz).toFixed(1));
}

export function calculateWarpEnergyCost(distance: number): number {
  return Math.round(35 + Math.max(0, distance) * 2.2);
}
