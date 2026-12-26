import {
  AdventureQuestType,
  FactionOwner,
  PlanetBiome,
  PlanetData,
  PlanetPOI,
  PlanetSizeClass,
  PlanetSurfaceEntity,
  StarSystemData,
  computePlanetTScore,
} from './spaceContract';
import { getColonyStorageCap, getPlanetResourceType } from './spaceEconomy';
import { FACTION_CATALOG, SpaceFactionId } from './spaceFactions';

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
};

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

function generateSurfaceEntities(
  planetId: string,
  biome: PlanetBiome,
  owner: FactionOwner,
  sizeClass: PlanetSizeClass,
  factionId: SpaceFactionId | null,
  rng: () => number,
): PlanetSurfaceEntity[] {
  const meta = BIOME_META[biome];
  const entities: PlanetSurfaceEntity[] = [];

  const floraCount = sizeClass === 'giant' ? 5 : sizeClass === 'small' ? 2 : 3;
  const creatureCount = sizeClass === 'giant' ? 5 : sizeClass === 'small' ? 2 : 3;

  for (let i = 0; i < floraCount; i++) {
    entities.push({
      id: `${planetId}-flora-${i}`,
      kind: 'flora',
      name: meta.floraNames[i % meta.floraNames.length],
      lat: (rng() - 0.5) * 2.1,
      lon: (rng() - 0.5) * Math.PI * 2,
      color: meta.landLow,
      collected: false,
      hp: 30,
      maxHp: 30,
    });
  }

  for (let i = 0; i < creatureCount; i++) {
    // Первые 2 существа бродят неподалёку от зоны входа на орбиту (вокруг базы-города), остальные по всей планете
    const lat = i === 0 ? 0.31 : i === 1 ? 0.2 : (rng() - 0.5) * 1.9;
    const lon = i === 0 ? 0.28 : i === 1 ? 0.5 : (rng() - 0.5) * Math.PI * 2;
    entities.push({
      id: `${planetId}-creature-${i}`,
      kind: 'creature',
      name: meta.creatureNames[i % meta.creatureNames.length],
      lat,
      lon,
      color: i % 3 === 0 ? '#54B878' : i % 3 === 1 ? '#F5C242' : '#A855F7',
      collected: false,
      hp: 40,
      maxHp: 40,
    });
  }

  const relicCount = sizeClass === 'giant' ? 3 : 2;
  for (let i = 0; i < relicCount; i++) {
    // Первый сундук-реликвия с золотым лучом виден уже на стартовом полушарии!
    const lat = i === 0 ? 0.34 : (rng() - 0.5) * 1.6;
    const lon = i === 0 ? 0.48 : (rng() - 0.5) * Math.PI * 2;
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

  // ПВО-турели: 4..6 высоких башен плотным кольцом вокруг Главной Цитадели (lat: 0.32, lon: 0.38)
  const isPopulatedRace = Boolean(factionId) && owner !== 'player' && owner !== 'wild';
  const turretCount = isPopulatedRace
    ? sizeClass === 'giant'
      ? 6
      : sizeClass === 'small'
        ? 4
        : 5
    : owner === 'wild'
      ? sizeClass === 'giant'
        ? 2
        : sizeClass === 'small'
          ? 0
          : 1
      : 0;

  const factionColor = factionId ? FACTION_CATALOG[factionId].color : '#E87A30';
  const turretHp = sizeClass === 'giant' ? 145 : sizeClass === 'small' ? 90 : 115;

  // Кольцевой периметр ПВО вокруг Главной Базы-Города (lat: 0.32, lon: 0.38)
  const citadelLat = 0.32;
  const citadelLon = 0.38;
  const ringSpan = sizeClass === 'small' ? 0.24 : sizeClass === 'giant' ? 0.085 : 0.145;

  for (let i = 0; i < turretCount; i++) {
    let lat: number;
    let lon: number;
    if (isPopulatedRace) {
      const ang = (i / turretCount) * Math.PI * 2 + 0.35;
      lat = citadelLat + Math.sin(ang) * ringSpan;
      lon = citadelLon + (Math.cos(ang) * ringSpan) / Math.max(0.5, Math.cos(citadelLat));
    } else {
      lat = i === 0 ? 0.36 : (rng() - 0.5) * 1.65;
      lon = i === 0 ? 0.24 : (rng() - 0.5) * Math.PI * 2;
    }
    entities.push({
      id: `${planetId}-turret-${i}`,
      kind: 'turret',
      name: isPopulatedRace ? `ПВО-башня цитадели #${i + 1}` : 'Древняя ПВО-башня',
      lat,
      lon,
      color: factionColor,
      collected: false,
      hp: turretHp,
      maxHp: turretHp,
    });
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
  rng: () => number,
): PlanetPOI[] {
  const qMeta = QUEST_META[questType];
  const pois: PlanetPOI[] = [
    {
      id: `${planetId}-poi-main`,
      kind: qMeta.poiKind,
      name: qMeta.poiTitle,
      lat: (rng() - 0.5) * 1.3,
      lon: (rng() - 0.5) * Math.PI * 2,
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
      pois.push({
        id: `${planetId}-poi-base-${b}`,
        kind: 'enemy_base',
        name: b === 0 ? `Цитадель ${raceName}` : `Аванпост ${raceName} #${b + 1}`,
        lat: b === 0 ? 0.32 : Math.sin(angleStep * 1.5) * 0.72 + (rng() - 0.5) * 0.25,
        lon: b === 0 ? 0.38 : angleStep - Math.PI,
        cleared: false,
        hp: baseHp,
        maxHp: baseHp,
      });
    }
  } else {
    pois.push({
      id: `${planetId}-poi-boss`,
      kind: 'boss_lair',
      name: 'Аномальная зона',
      lat: -0.45,
      lon: -1.4,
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

      const biome: PlanetBiome = isHomeworld
        ? 'lush'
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

      const pois = generatePOIs(
        planetId,
        questType,
        planetOwner,
        sizeClass,
        planetFactionId,
        isHomeworld,
        pRng,
      );

      const enemyBasesCount = pois.filter((poi) => poi.kind === 'enemy_base').length;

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
        temperature: Number(temperature.toFixed(2)),
        atmosphere: Number(atmosphere.toFixed(2)),
        tScore,
        floraSlots,
        creatureSlots,
        colonyCount: isHomeworld ? 1 : isPopulatedByRace ? Math.max(1, enemyBasesCount) : 0,
        colonyLevel: 1,
        lastCollectAt: Date.now(),
        miningProgressSec: 0,
        scanned: isHomeworld,
        conquered: isHomeworld,
        isHomeworld,
        pois,
        surfaceEntities: generateSurfaceEntities(
          planetId,
          biome,
          planetOwner,
          sizeClass,
          planetFactionId,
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
