import {
  AdventureToSpaceResult,
  PlanetData,
  SpaceSaveState,
  SpaceToAdventureMission,
  Stage2ToSpacePayload,
  computeShipStats,
  createShipConfigFromAppearance,
  decodeBase64UrlUtf8,
  encodeBase64UrlUtf8,
  normalizeShipConfig,
} from './spaceContract';
import { generateGalaxy } from './galaxyGenerator';

const envObj = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export const STAGE2_URL = (
  envObj?.VITE_STAGE2_URL || 'https://spore-man.vercel.app'
).replace(/\/+$/, '');

export const SPACE_SAVE_KEY = 'evo_space_save_v1';

export type IncomingHashEvent =
  | { type: 'dna'; payload: Stage2ToSpacePayload }
  | { type: 'result'; result: AdventureToSpaceResult }
  | { type: 'none' }
  | { type: 'error'; message: string };

export function parseIncomingHash(rawHash: string): IncomingHashEvent {
  if (!rawHash || rawHash.length < 4) return { type: 'none' };
  const hash = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;

  if (hash.startsWith('dna=')) {
    const encoded = hash.slice(4);
    try {
      const payload = decodeBase64UrlUtf8<Stage2ToSpacePayload>(encoded);
      if (!payload || typeof payload !== 'object' || !payload.species) {
        return { type: 'error', message: 'Некорректный пакет ДНК из Этапа 2.' };
      }
      return { type: 'dna', payload };
    } catch {
      return { type: 'error', message: 'Не удалось расшифровать #dna= из Этапа 2.' };
    }
  }

  if (hash.startsWith('result=')) {
    const encoded = hash.slice(7);
    try {
      const result = decodeBase64UrlUtf8<AdventureToSpaceResult>(encoded);
      if (!result || typeof result !== 'object' || !result.missionInstanceId) {
        return { type: 'error', message: 'Некорректная квитанция возврата #result=.' };
      }
      return { type: 'result', result };
    } catch {
      return { type: 'error', message: 'Не удалось расшифровать #result= из Этапа 2.' };
    }
  }

  return { type: 'none' };
}

export function clearUrlHash(): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  } catch {
    // Игнорируем ограничения sandbox iframe
  }
}

export function loadSpaceSave(): SpaceSaveState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SPACE_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpaceSaveState;
    if (!parsed || !Array.isArray(parsed.galaxy) || parsed.galaxy.length === 0) {
      return null;
    }
    return {
      ...parsed,
      shipLevel: Math.max(1, parsed.shipLevel ?? 1),
      shipXp: Math.max(0, parsed.shipXp ?? 0),
      shipBuildBonusPoints: Math.max(0, parsed.shipBuildBonusPoints ?? 0),
      shipConfig: normalizeShipConfig(parsed.shipConfig, parsed.appearance),
    };
  } catch {
    return null;
  }
}

export function saveSpaceSave(state: SpaceSaveState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SPACE_SAVE_KEY, JSON.stringify(state));
  } catch {
    // Превышена квота localStorage
  }
}

export function clearSpaceSave(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SPACE_SAVE_KEY);
  } catch {
    // ignore
  }
}

export function createDefaultTestSave(): SpaceSaveState {
  const appearance = {
    primaryColor: '#E87A30',
    secondaryColor: '#F5C242',
    patternColor: '#C9445B',
    pattern: 'stripes' as const,
  };
  const stats = {
    physique: 36,
    agility: 32,
    stamina: 28,
    health: 40,
    intellect: 34,
    leadership: 30,
  };
  const species = 'Огненный Плавник';
  const galaxy = generateGalaxy(species);
  const shipConfig = createShipConfigFromAppearance(appearance);
  const shipStats = computeShipStats(shipConfig, stats);

  return {
    version: 2,
    species,
    diet: 'omnivore',
    appearance,
    heroLevel: 15,
    heroXp: 420,
    stats,
    shipLevel: 1,
    shipXp: 0,
    shipBuildBonusPoints: 0,
    dnaPoints: 1320,
    credits: 2200,
    spaceportStage: 0,
    squad: [
      {
        id: 'cmd-1',
        name: 'Полководец',
        role: 'infantry',
        level: 20,
        maxHp: 2483,
        isCommander: true,
        customColor: '#F5F7FA',
        upgradeTier: 3,
      },
      {
        id: 'sq-2',
        name: 'Грант #4',
        role: 'infantry',
        level: 10,
        maxHp: 790,
        upgradeTier: 3,
      },
      {
        id: 'sq-3',
        name: 'Шельф #3',
        role: 'flier',
        level: 8,
        maxHp: 320,
        upgradeTier: 2,
      },
      {
        id: 'sq-4',
        name: 'Бриз #5',
        role: 'flier',
        level: 7,
        maxHp: 290,
        upgradeTier: 2,
      },
      {
        id: 'sq-5',
        name: 'Скала #6',
        role: 'guardian',
        level: 9,
        maxHp: 640,
        upgradeTier: 2,
      },
      {
        id: 'sq-6',
        name: 'Искра #7',
        role: 'archer',
        level: 8,
        maxHp: 410,
        upgradeTier: 1,
      },
    ],
    room: null,
    isHost: false,
    playerName: 'Капитан',
    fromUrl: STAGE2_URL,
    shipConfig,
    shipHullHp: shipStats.shield,
    shipEnergy: shipStats.maxEnergy,
    cargo: [
      {
        id: 'cargo-flora-home',
        kind: 'flora',
        name: 'Пальма-Купол',
        biome: 'lush',
        color: '#54B878',
        count: 4,
      },
      {
        id: 'cargo-creature-home',
        kind: 'creature',
        name: 'Солнечный Грифон',
        biome: 'lush',
        color: '#E87A30',
        count: 3,
      },
    ],
    relics: ['Эмблема Первого Взлёта'],
    galaxy,
    currentSystemId: galaxy[0].id,
    currentPlanetId: galaxy[0].planets[0].id,
    processedMissionIds: [],
    lastMode: 'spaceport',
  };
}

export function buildHomeVisitMission(
  save: SpaceSaveState,
  planet: PlanetData,
  returnUrl: string,
): SpaceToAdventureMission {
  const accumulatedDna = Math.max(0, Math.round(save.dnaPoints || 0));
  return {
    mode: 'home_visit',
    missionInstanceId: `home_${planet.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    returnUrl,
    planetId: planet.id,
    planetName: planet.name,
    seed: planet.seed,
    biome: planet.biome,
    gravity: planet.gravity,
    skyColor: planet.skyColor,
    questType: planet.questType,
    difficulty: planet.difficulty,
    dnaBonus: accumulatedDna,
    dnaPoints: accumulatedDna,
    hero: {
      species: save.species,
      diet: save.diet,
      appearance: save.appearance,
      heroLevel: save.heroLevel,
      stats: save.stats,
      heroPartsSnapshot: save.heroPartsSnapshot,
    },
    squad: save.squad.map((m) => ({ ...m })),
    room: save.room ?? null,
    isHost: save.isHost ?? false,
    playerName: save.playerName ?? null,
  };
}

export function buildAdventureMission(
  save: SpaceSaveState,
  planet: PlanetData,
  returnUrl: string,
): SpaceToAdventureMission {
  if (planet.isHomeworld) {
    return buildHomeVisitMission(save, planet, returnUrl);
  }
  const shipStats = computeShipStats(save.shipConfig, save.stats);
  const deploySquad = save.squad.slice(0, shipStats.maxSquadSize);

  return {
    mode: 'adventure',
    missionInstanceId: `mis_${planet.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    returnUrl,
    planetId: planet.id,
    planetName: planet.name,
    seed: planet.seed,
    biome: planet.biome,
    gravity: planet.gravity,
    skyColor: planet.skyColor,
    questType: planet.questType,
    difficulty: planet.difficulty,
    hero: {
      species: save.species,
      diet: save.diet,
      appearance: save.appearance,
      heroLevel: save.heroLevel,
      stats: save.stats,
      heroPartsSnapshot: save.heroPartsSnapshot,
    },
    squad: deploySquad,
    room: save.room ?? null,
    isHost: save.isHost ?? false,
    playerName: save.playerName ?? null,
  };
}

export function buildStage2MissionUrl(
  mission: SpaceToAdventureMission,
  originUrl: string,
): string {
  const encoded = encodeBase64UrlUtf8(mission);
  return `${STAGE2_URL}/?from=${encodeURIComponent(originUrl)}#mission=${encoded}`;
}

export function createMockVictoryResult(
  save: SpaceSaveState,
  planet: PlanetData,
): AdventureToSpaceResult {
  const rewardCredits = 650 + planet.difficulty * 240;
  return {
    missionInstanceId: `dev_win_${planet.id}_${Date.now()}`,
    planetId: planet.id,
    status: 'victory',
    xpGained: 320 + planet.difficulty * 110,
    dnaLoot: 85 + planet.difficulty * 30,
    creditsLoot: rewardCredits,
    relics: [`Артефакт ${planet.name}`],
    capturedCreatures: [`Экземпляр с ${planet.name}`],
    planetConquered: true,
    squadSurvivors: save.squad.map((m) => ({ ...m, level: m.level + 1 })),
  };
}
