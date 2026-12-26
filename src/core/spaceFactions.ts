/**
 * 6 уникальных космических рас и единая галактическая дипломатия.
 * Отношения хранятся на уровне расы целиком: атака на одну планету
 * переводит в войну все системы этой расы; союз распространяется на всю империю расы.
 */

import type { FactionOwner, StarSystemData } from './spaceContract';
import type { ResourceBag } from './spaceEconomy';

export type SpaceFactionId = 'kron' | 'vela' | 'zark' | 'silva' | 'omicron' | 'ksar';
export type FactionRelationStatus = 'neutral' | 'allied' | 'war';
export type FactionRelationsMap = Record<SpaceFactionId, FactionRelationStatus>;

export interface FactionCostSpec {
  money: number;
  resources: Partial<ResourceBag>;
}

export interface FactionDefinition {
  id: SpaceFactionId;
  name: string;
  shortName: string;
  color: string;
  secondaryColor: string;
  accentColor: string;
  trait: string;
  description: string;
  defaultRelation: FactionRelationStatus;
  allianceCost: FactionCostSpec;
  truceCost: FactionCostSpec;
  tradeMultiplier: number; // Множитель цены при продаже им ресурсов
}

export const SPACE_FACTION_IDS: SpaceFactionId[] = [
  'kron',
  'vela',
  'zark',
  'silva',
  'omicron',
  'ksar',
];

export const FACTION_CATALOG: Record<SpaceFactionId, FactionDefinition> = {
  kron: {
    id: 'kron',
    name: 'Империя Крон',
    shortName: 'Крон',
    color: '#E63946',
    secondaryColor: '#F5C242',
    accentColor: '#FF8FA3',
    trait: 'Гегемон галактики (3–4 системы)',
    description:
      'Сильнейшая военная империя сектора с тяжёлым флотом. Союз дорог, но открывает надёжный тыл и мощную торговлю.',
    defaultRelation: 'neutral',
    allianceCost: {
      money: 4200,
      resources: { red: 12, blue: 8, green: 6, purple: 8 },
    },
    truceCost: {
      money: 5600,
      resources: { red: 16, purple: 10 },
    },
    tradeMultiplier: 1.15,
  },
  vela: {
    id: 'vela',
    name: 'Торговцы Вела',
    shortName: 'Вела',
    color: '#2EC4B6',
    secondaryColor: '#CBF3F0',
    accentColor: '#F5C242',
    trait: 'Торговая гильдия (1–2 системы)',
    description:
      'Дипломатичные купцы, предлагающие лучшие цены за пряность и бионектар.',
    defaultRelation: 'neutral',
    allianceCost: {
      money: 1600,
      resources: { blue: 6, green: 6 },
    },
    truceCost: {
      money: 2600,
      resources: { blue: 10, green: 8 },
    },
    tradeMultiplier: 1.3,
  },
  zark: {
    id: 'zark',
    name: 'Синдикат Зарк',
    shortName: 'Зарк',
    color: '#A855F7',
    secondaryColor: '#F43F5E',
    accentColor: '#F5C242',
    trait: 'Агрессивные корсары (1–2 системы)',
    description:
      'Пиратский синдикат, изначально враждебный чужакам. Перехватывает корабли на орбите и ценит кванты.',
    defaultRelation: 'war',
    allianceCost: {
      money: 2400,
      resources: { red: 8, purple: 6 },
    },
    truceCost: {
      money: 3000,
      resources: { red: 10, purple: 6 },
    },
    tradeMultiplier: 1.05,
  },
  silva: {
    id: 'silva',
    name: 'Хранители Сильвы',
    shortName: 'Сильва',
    color: '#54B878',
    secondaryColor: '#A8E6CF',
    accentColor: '#F5C242',
    trait: 'Эко-мудрецы (1–2 системы)',
    description:
      'Защитники живых биосфер, поощряющие терраформирование и ценящие зелёный бионектар.',
    defaultRelation: 'neutral',
    allianceCost: {
      money: 1800,
      resources: { green: 10, blue: 4 },
    },
    truceCost: {
      money: 2800,
      resources: { green: 12, blue: 6 },
    },
    tradeMultiplier: 1.15,
  },
  omicron: {
    id: 'omicron',
    name: 'Механоиды Омикрон',
    shortName: 'Омикрон',
    color: '#48BFE3',
    secondaryColor: '#A0C4FF',
    accentColor: '#E2E8F0',
    trait: 'Технократы (1–2 системы)',
    description:
      'Рациональная цивилизация машин, скупающая синюю плазму и квантовые кристаллы.',
    defaultRelation: 'neutral',
    allianceCost: {
      money: 2100,
      resources: { blue: 10, purple: 4 },
    },
    truceCost: {
      money: 3200,
      resources: { blue: 12, purple: 6 },
    },
    tradeMultiplier: 1.2,
  },
  ksar: {
    id: 'ksar',
    name: 'Кочевники Ксар',
    shortName: 'Ксар',
    color: '#E87A30',
    secondaryColor: '#FFD166',
    accentColor: '#FFF3B0',
    trait: 'Звёздные следопыты (1–2 системы)',
    description:
      'Свободолюбивые исследователи фронтира, ценящие красную пряность и быстрые двигатели.',
    defaultRelation: 'neutral',
    allianceCost: {
      money: 1750,
      resources: { red: 8, green: 4 },
    },
    truceCost: {
      money: 2700,
      resources: { red: 10, green: 6 },
    },
    tradeMultiplier: 1.12,
  },
};

export function createDefaultFactionRelations(): FactionRelationsMap {
  return {
    kron: FACTION_CATALOG.kron.defaultRelation,
    vela: FACTION_CATALOG.vela.defaultRelation,
    zark: FACTION_CATALOG.zark.defaultRelation,
    silva: FACTION_CATALOG.silva.defaultRelation,
    omicron: FACTION_CATALOG.omicron.defaultRelation,
    ksar: FACTION_CATALOG.ksar.defaultRelation,
  };
}

export function normalizeFactionRelations(
  raw: Partial<Record<string, FactionRelationStatus>> | undefined,
): FactionRelationsMap {
  const defaults = createDefaultFactionRelations();
  if (!raw || typeof raw !== 'object') return defaults;
  const result: FactionRelationsMap = { ...defaults };
  for (const id of SPACE_FACTION_IDS) {
    const val = raw[id];
    if (val === 'neutral' || val === 'allied' || val === 'war') {
      result[id] = val;
    }
  }
  return result;
}

export function getRelationLabel(status: FactionRelationStatus): string {
  switch (status) {
    case 'allied':
      return 'Союз';
    case 'war':
      return 'Война';
    default:
      return 'Нейтралитет';
  }
}

export function getRelationColor(status: FactionRelationStatus): string {
  switch (status) {
    case 'allied':
      return '#54B878';
    case 'war':
      return '#F05D5E';
    default:
      return '#48BFE3';
  }
}

export function setFactionRelation(
  relations: FactionRelationsMap,
  factionId: SpaceFactionId,
  status: FactionRelationStatus,
): FactionRelationsMap {
  return {
    ...relations,
    [factionId]: status,
  };
}

export function resetAllWarsToNeutral(relations: FactionRelationsMap): FactionRelationsMap {
  const next: FactionRelationsMap = { ...relations };
  for (const id of SPACE_FACTION_IDS) {
    if (next[id] === 'war') {
      next[id] = 'neutral';
    }
  }
  return next;
}

export function getFactionSystemCount(galaxy: StarSystemData[], factionId: SpaceFactionId): number {
  return galaxy.filter((sys) => sys.factionId === factionId).length;
}

export function getFactionPlanetCount(galaxy: StarSystemData[], factionId: SpaceFactionId): number {
  let count = 0;
  for (const sys of galaxy) {
    for (const pl of sys.planets) {
      if (pl.factionId === factionId && pl.owner !== 'player' && pl.owner !== 'wild') {
        count += 1;
      }
    }
  }
  return count;
}

/**
 * Синхронизирует визуальный owner ('neutral' | 'hostile') всех планет и систем расы
 * в соответствии с глобальной таблицей дипломатии factionRelations.
 */
export function syncGalaxyOwnersWithRelations(
  galaxy: StarSystemData[],
  relations: FactionRelationsMap,
): StarSystemData[] {
  return galaxy.map((sys) => {
    const sysFaction = sys.factionId;
    const updatedPlanets = sys.planets.map((pl) => {
      if (pl.owner === 'player' || pl.owner === 'wild' || !pl.factionId) return pl;
      const rel = relations[pl.factionId] ?? 'neutral';
      const nextOwner: FactionOwner = rel === 'war' ? 'hostile' : 'neutral';
      return pl.owner === nextOwner ? pl : { ...pl, owner: nextOwner };
    });

    if (sys.owner === 'player' || sys.owner === 'wild' || !sysFaction) {
      return { ...sys, planets: updatedPlanets };
    }

    const rel = relations[sysFaction] ?? 'neutral';
    const nextSysOwner: FactionOwner = rel === 'war' ? 'hostile' : 'neutral';
    return {
      ...sys,
      owner: nextSysOwner,
      planets: updatedPlanets,
    };
  });
}

export function isFactionHostile(
  factionId: SpaceFactionId | null | undefined,
  relations: FactionRelationsMap,
  fallbackOwner?: FactionOwner,
): boolean {
  if (factionId) {
    return (relations[factionId] ?? 'neutral') === 'war';
  }
  return fallbackOwner === 'hostile';
}

export function isFactionAllied(
  factionId: SpaceFactionId | null | undefined,
  relations: FactionRelationsMap,
): boolean {
  if (!factionId) return false;
  return relations[factionId] === 'allied';
}
