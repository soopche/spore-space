import {
  AdventureQuestType,
  FactionOwner,
  PlanetBiome,
  PlanetData,
  PlanetPOI,
  PlanetSurfaceEntity,
  StarSystemData,
  computePlanetTScore,
} from './spaceContract';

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

const NEUTRAL_FACTIONS = [
  'Торговцы Лиры',
  'Хранители Сферы',
  'Учёные Ориона',
  'Гильдия Навигаторов',
];

const HOSTILE_FACTIONS = [
  'Корсары Гроксов',
  'Железный Рой',
  'Клан Багрового Солнца',
  'Пираты Пустоты',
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
  rng: () => number,
): PlanetSurfaceEntity[] {
  const meta = BIOME_META[biome];
  const entities: PlanetSurfaceEntity[] = [];

  // Флора (3 объекта)
  for (let i = 0; i < 3; i++) {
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

  // Существа (3 объекта)
  for (let i = 0; i < 3; i++) {
    entities.push({
      id: `${planetId}-creature-${i}`,
      kind: 'creature',
      name: meta.creatureNames[i % meta.creatureNames.length],
      lat: (rng() - 0.5) * 1.9,
      lon: (rng() - 0.5) * Math.PI * 2,
      color: i === 0 ? '#E87A30' : i === 1 ? '#F5C242' : '#48BFE3',
      collected: false,
      hp: 40,
      maxHp: 40,
    });
  }

  // Реликвия (1–2 объекта)
  entities.push({
    id: `${planetId}-relic-0`,
    kind: 'relic',
    name: RELIC_NAMES[Math.floor(rng() * RELIC_NAMES.length)],
    lat: (rng() - 0.5) * 1.6,
    lon: (rng() - 0.5) * Math.PI * 2,
    color: '#F5C242',
    collected: false,
    hp: 50,
    maxHp: 50,
  });

  // Турели на враждебных или диких планетах
  const turretCount = owner === 'hostile' ? 4 : owner === 'wild' ? 2 : 0;
  for (let i = 0; i < turretCount; i++) {
    entities.push({
      id: `${planetId}-turret-${i}`,
      kind: 'turret',
      name: owner === 'hostile' ? 'Плазменная турель' : 'Древний страж',
      lat: (rng() - 0.5) * 1.7,
      lon: (rng() - 0.5) * Math.PI * 2,
      color: '#E87A30',
      collected: false,
      hp: 100,
      maxHp: 100,
    });
  }

  return entities;
}

function generatePOIs(
  planetId: string,
  questType: AdventureQuestType,
  owner: FactionOwner,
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
  } else if (owner === 'hostile') {
    pois.push({
      id: `${planetId}-poi-base`,
      kind: 'enemy_base',
      name: 'Вражеский аванпост',
      lat: -0.35,
      lon: 1.8,
      cleared: false,
      hp: 180,
      maxHp: 180,
    });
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

export function generateGalaxy(speciesName: string, masterSeed = 202603): StarSystemData[] {
  const rng = mulberry32(masterSeed);
  const systems: StarSystemData[] = [];

  for (let i = 0; i < 20; i++) {
    const isHome = i === 0;
    const sysSeed = Math.floor(rng() * 1_000_000) + i * 7919;
    const sysRng = mulberry32(sysSeed);

    // Спиральная 3D-галактика (3 рукава)
    let x = 0;
    let y = 0;
    let z = 0;
    if (!isHome) {
      const arm = i % 3;
      const dist = 10 + i * 2.25 + (sysRng() - 0.5) * 4.5;
      const angle = (arm * Math.PI * 2) / 3 + dist * 0.14 + (sysRng() - 0.5) * 0.45;
      x = Math.cos(angle) * dist;
      z = Math.sin(angle) * dist;
      y = (sysRng() - 0.5) * 9.5;
    }

    let owner: FactionOwner = 'wild';
    let factionName = 'Неизведанный сектор';
    if (isHome) {
      owner = 'player';
      factionName = `Империя ${speciesName}`;
    } else {
      const roll = sysRng();
      if (roll < 0.34) {
        owner = 'wild';
        factionName = 'Дикий сектор';
      } else if (roll < 0.68) {
        owner = 'neutral';
        factionName = NEUTRAL_FACTIONS[i % NEUTRAL_FACTIONS.length];
      } else {
        owner = 'hostile';
        factionName = HOSTILE_FACTIONS[i % HOSTILE_FACTIONS.length];
      }
    }

    const planetCount = isHome ? 3 : 2 + Math.floor(sysRng() * 3); // 2..4 планеты
    const planets: PlanetData[] = [];

    for (let p = 0; p < planetCount; p++) {
      const pSeed = sysSeed + (p + 1) * 1301;
      const pRng = mulberry32(pSeed);
      const isHomeworld = isHome && p === 0;

      const biome: PlanetBiome = isHomeworld
        ? 'lush'
        : BIOMES[(i * 2 + p + Math.floor(pRng() * 3)) % BIOMES.length];
      const meta = BIOME_META[biome];
      const questType: AdventureQuestType = isHomeworld
        ? 'safari_capture'
        : owner === 'hostile' && p === 0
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

      const planetOwner: FactionOwner = isHomeworld
        ? 'player'
        : owner === 'hostile' && p === 0
          ? 'hostile'
          : owner === 'neutral' && p === 0
            ? 'neutral'
            : 'wild';

      const planetId = `sys-${i}-pl-${p}`;
      const difficulty = isHomeworld ? 1 : Math.min(5, Math.max(1, 1 + Math.floor(i / 4) + (p === 0 ? 0 : 1)));

      planets.push({
        id: planetId,
        systemId: `sys-${i}`,
        name: planetName,
        seed: pSeed,
        biome,
        gravity: Number((0.55 + pRng() * 0.8).toFixed(2)),
        skyColor: meta.skyColor,
        questType,
        difficulty,
        orbitRadius: 6.5 + p * 4.4,
        orbitSpeed: 0.16 / (1 + p * 0.45),
        orbitAngle: pRng() * Math.PI * 2,
        radius: isHomeworld ? 1.55 : Number((1.05 + pRng() * 0.65).toFixed(2)),
        hasRings: !isHomeworld && p >= 1 && pRng() > 0.58,
        ringColor: pRng() > 0.5 ? '#E8B878' : '#7CE2FF',
        owner: planetOwner,
        temperature: Number(temperature.toFixed(2)),
        atmosphere: Number(atmosphere.toFixed(2)),
        tScore,
        floraSlots,
        creatureSlots,
        colonyCount: isHomeworld ? 1 : planetOwner === 'neutral' || planetOwner === 'hostile' ? 1 : 0,
        scanned: isHomeworld,
        conquered: isHomeworld,
        isHomeworld,
        pois: generatePOIs(planetId, questType, planetOwner, isHomeworld, pRng),
        surfaceEntities: generateSurfaceEntities(planetId, biome, planetOwner, pRng),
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
      factionName,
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
  return Math.max(8, Math.round(distance * 2.1));
}
