import {
  AdventureToSpaceResult,
  PlanetData,
  PlanetSizeClass,
  SpaceSaveState,
  SpaceToAdventureMission,
  Stage2ToSpacePayload,
  StarSystemData,
  computeShipStats,
  createShipConfigFromAppearance,
  decodeBase64UrlUtf8,
  encodeBase64UrlUtf8,
  normalizeShipConfig,
} from './spaceContract';
import { generateGalaxy } from './galaxyGenerator';
import {
  DEFAULT_TEST_DNA_RESERVE,
  INITIAL_SPACE_MONEY,
  createStarterInventory,
  createStarterResources,
  createStarterTech,
  getColonyStorageCap,
  getFuelTankCapacity,
  getPlanetResourceType,
  getShipCrewCapacity,
  normalizeInventory,
  normalizeResources,
  normalizeTech,
} from './spaceEconomy';
import {
  FACTION_CATALOG,
  SPACE_FACTION_IDS,
  SpaceFactionId,
  createDefaultFactionRelations,
  normalizeFactionRelations,
  syncGalaxyOwnersWithRelations,
} from './spaceFactions';

export const STAGE2_HOME_URL = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> })?.env?.VITE_STAGE2_URL) ||
  'https://spore-man.vercel.app'
).replace(/\/+$/, '');

export const STAGE4_QUESTS_URL = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> })?.env?.VITE_STAGE4_URL) ||
  'https://spore-quests.vercel.app'
).replace(/\/+$/, '');

/** Алиас обратной совместимости для Родной планеты (Этап 2) */
export const STAGE2_URL = STAGE2_HOME_URL;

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
      if (!result || typeof result !== 'object' || (!result.missionInstanceId && !result.resupplyId)) {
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

function inferSizeClassFromLegacyPlanet(planet: Partial<PlanetData>): {
  sizeClass: PlanetSizeClass;
  flightRadius: number;
} {
  if (planet.sizeClass === 'small' || planet.sizeClass === 'medium' || planet.sizeClass === 'giant') {
    const defaultR = planet.sizeClass === 'small' ? 20 : planet.sizeClass === 'giant' ? 80 : 40;
    return {
      sizeClass: planet.sizeClass,
      flightRadius: typeof planet.flightRadius === 'number' && planet.flightRadius >= 15 ? planet.flightRadius : defaultR,
    };
  }
  if (planet.isHomeworld) {
    return { sizeClass: 'medium', flightRadius: 40 };
  }
  const r = planet.radius ?? 1.4;
  if (r < 1.2) return { sizeClass: 'small', flightRadius: 20 };
  if (r > 1.75) return { sizeClass: 'giant', flightRadius: 78 };
  return { sizeClass: 'medium', flightRadius: 40 };
}

/**
 * Безопасная миграция старых сохранений `evo_space_save_v1` (v1/v2 -> v3):
 * подставляет дефолты для 4 ресурсов, инвентаря, технологий, дипломатии 6 рас,
 * классов размера планет и раздельного запаса ДНК, не ломая прогресс игрока.
 */
export function migrateSpaceSave(rawInput: unknown): SpaceSaveState | null {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const parsed = rawInput as Partial<SpaceSaveState>;
  if (!Array.isArray(parsed.galaxy) || parsed.galaxy.length === 0) {
    return null;
  }

  const appearance = parsed.appearance ?? {
    primaryColor: '#E87A30',
    secondaryColor: '#F5C242',
    patternColor: '#48BFE3',
    pattern: 'stripes' as const,
  };
  const stats = parsed.stats ?? {
    physique: 20,
    agility: 20,
    stamina: 20,
    health: 20,
    intellect: 20,
    leadership: 20,
  };
  const shipConfig = normalizeShipConfig(parsed.shipConfig, appearance);
  const shipStats = computeShipStats(shipConfig, stats);

  const money = Math.max(0, Math.round(parsed.money ?? parsed.credits ?? INITIAL_SPACE_MONEY));
  const stage2DnaReserve = Math.max(
    0,
    Math.round(parsed.stage2DnaReserve ?? parsed.dnaPoints ?? DEFAULT_TEST_DNA_RESERVE),
  );
  const factionRelations = normalizeFactionRelations(parsed.factionRelations);

  // Мигрируем системы и планеты: заполняем sizeClass, flightRadius, resourceType, storageCap, factionId
  const migratedGalaxyRaw: StarSystemData[] = parsed.galaxy.map((sys, sysIdx) => {
    let sysFactionId: SpaceFactionId | null =
      sys.factionId && SPACE_FACTION_IDS.includes(sys.factionId) ? sys.factionId : null;
    if (!sysFactionId && sys.owner !== 'player' && sys.owner !== 'wild') {
      // Для старых сохранений мягко привязываем старые фракции к 6 новым расам
      sysFactionId =
        sys.owner === 'hostile'
          ? sysIdx % 2 === 0
            ? 'zark'
            : 'kron'
          : SPACE_FACTION_IDS[(sysIdx + 1) % SPACE_FACTION_IDS.length];
    }
    const factionDef = sysFactionId ? FACTION_CATALOG[sysFactionId] : null;

    const migratedPlanets: PlanetData[] = (sys.planets || []).map((pl) => {
      const { sizeClass, flightRadius } = inferSizeClassFromLegacyPlanet(pl);
      const resourceType =
        pl.resourceType || getPlanetResourceType(pl.biome || 'lush', sizeClass, pl.seed || 1);
      const colonyLevel = Math.max(1, Math.min(4, Math.floor(pl.colonyLevel ?? 1)));
      const storageCap =
        typeof pl.storageCap === 'number' && pl.storageCap > 0
          ? pl.storageCap
          : getColonyStorageCap(sizeClass, colonyLevel);
      const storedResources =
        typeof pl.storedResources === 'number' && pl.storedResources >= 0
          ? Math.min(storageCap, Math.floor(pl.storedResources))
          : pl.owner === 'player'
            ? 3
            : 0;

      const plFactionId: SpaceFactionId | null =
        pl.owner === 'player' || pl.owner === 'wild'
          ? null
          : pl.factionId && SPACE_FACTION_IDS.includes(pl.factionId)
            ? pl.factionId
            : sysFactionId;

      return {
        ...pl,
        sizeClass,
        flightRadius,
        resourceType,
        storageCap,
        storedResources,
        colonyLevel,
        lastCollectAt: typeof pl.lastCollectAt === 'number' ? pl.lastCollectAt : Date.now(),
        miningProgressSec: Math.max(0, Number(pl.miningProgressSec ?? 0)),
        factionId: plFactionId,
      };
    });

    return {
      ...sys,
      factionId: sysFactionId,
      factionName: factionDef ? factionDef.name : sys.factionName || 'Дикий сектор',
      factionColor:
        sys.factionColor ||
        (sys.owner === 'player' ? '#54B878' : factionDef ? factionDef.color : '#A5B8C8'),
      planets: migratedPlanets,
    };
  });

  const syncedGalaxy = syncGalaxyOwnersWithRelations(migratedGalaxyRaw, factionRelations);
  const techRaw = normalizeTech(parsed.tech);
  const resolvedCrewBayLevel = Math.max(
    1,
    Math.min(4, Math.floor(Number(parsed.tech?.crewBayLevel ?? parsed.shipConfig?.crewBayLevel ?? techRaw.crewBayLevel ?? 1))),
  );
  const tech = { ...techRaw, crewBayLevel: resolvedCrewBayLevel };
  const syncedShipConfig = { ...shipConfig, crewBayLevel: resolvedCrewBayLevel };
  const maxFuel = getFuelTankCapacity(tech.fuelTankLevel);
  const rawMode = parsed.lastMode as string | undefined;
  const safeMode =
    rawMode === 'galaxy' || rawMode === 'ship_builder' || rawMode === 'planet_flight'
      ? rawMode
      : 'planet_flight';

  return {
    version: 4,
    species: parsed.species || 'Звёздный Пионер',
    diet: parsed.diet || 'omnivore',
    appearance,
    heroLevel: Math.max(1, parsed.heroLevel ?? 15),
    heroXp: Math.max(0, parsed.heroXp ?? 0),
    stats,
    shipLevel: Math.max(1, parsed.shipLevel ?? 1),
    shipXp: Math.max(0, parsed.shipXp ?? 0),
    shipBuildBonusPoints: Math.max(0, parsed.shipBuildBonusPoints ?? 0),
    stage2DnaReserve,
    dnaPoints: stage2DnaReserve,
    money,
    credits: money,
    resources: normalizeResources(parsed.resources),
    inventory: normalizeInventory(parsed.inventory),
    tech,
    unlockedModules: Array.isArray(parsed.unlockedModules) ? parsed.unlockedModules : [],
    factionRelations,
    lastProductionTickAt:
      typeof parsed.lastProductionTickAt === 'number' ? parsed.lastProductionTickAt : Date.now(),
    spaceportStage: 3,
    squad: Array.isArray(parsed.squad) ? parsed.squad : [],
    heroPartsSnapshot: parsed.heroPartsSnapshot,
    room: parsed.room ?? null,
    isHost: parsed.isHost ?? false,
    playerName: parsed.playerName ?? null,
    fromUrl: parsed.fromUrl ?? null,
    shipConfig: syncedShipConfig,
    shipHullHp: Math.max(1, Math.min(shipStats.shield, parsed.shipHullHp ?? shipStats.shield)),
    shipShield: Math.max(0, Math.min(shipStats.shield, parsed.shipShield ?? shipStats.shield)),
    shipEnergy: Math.max(0, Math.min(maxFuel, parsed.shipEnergy ?? maxFuel)),
    cargo: Array.isArray(parsed.cargo) ? parsed.cargo : [],
    relics: Array.isArray(parsed.relics) ? parsed.relics : [],
    galaxy: syncedGalaxy,
    currentSystemId: parsed.currentSystemId || syncedGalaxy[0].id,
    currentPlanetId: parsed.currentPlanetId || syncedGalaxy[0].planets[0].id,
    processedMissionIds: Array.isArray(parsed.processedMissionIds)
      ? parsed.processedMissionIds
      : [],
    lastMode: safeMode,
  };
}

export function loadSpaceSave(): SpaceSaveState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SPACE_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return migrateSpaceSave(parsed);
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

  const starterTech = createStarterTech();
  const maxFuel = getFuelTankCapacity(starterTech.fuelTankLevel);

  return {
    version: 4,
    species,
    diet: 'omnivore',
    appearance,
    heroLevel: 15,
    heroXp: 420,
    stats,
    shipLevel: 1,
    shipXp: 0,
    shipBuildBonusPoints: 0,
    stage2DnaReserve: DEFAULT_TEST_DNA_RESERVE,
    dnaPoints: DEFAULT_TEST_DNA_RESERVE,
    money: INITIAL_SPACE_MONEY,
    credits: INITIAL_SPACE_MONEY,
    resources: createStarterResources(),
    inventory: createStarterInventory(),
    tech: starterTech,
    unlockedModules: [],
    factionRelations: createDefaultFactionRelations(),
    lastProductionTickAt: Date.now(),
    spaceportStage: 3,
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
    ],
    room: null,
    isHost: false,
    playerName: 'Капитан',
    fromUrl: STAGE2_HOME_URL,
    shipConfig,
    shipHullHp: shipStats.shield,
    shipShield: shipStats.shield,
    shipEnergy: maxFuel,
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
        speciesType: 'bird',
      },
    ],
    relics: ['Эмблема Первого Взлёта'],
    galaxy,
    currentSystemId: galaxy[0].id,
    currentPlanetId: galaxy[0].planets[0].id,
    processedMissionIds: [],
    lastMode: 'planet_flight',
  };
}

export function buildHomeVisitMission(
  save: SpaceSaveState,
  planet: PlanetData,
  returnUrl: string,
): SpaceToAdventureMission {
  const currentDna = Math.max(0, Math.round(save.stage2DnaReserve ?? 0));
  const shipCrewCapacity = getShipCrewCapacity(
    save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
  );
  const missionInstanceId = `home_${planet.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  console.log('[DNA-SYNC Stage3] send home_visit', {
    missionInstanceId,
    absoluteDna: currentDna,
    stage2DnaReserve: currentDna,
  });
  return {
    mode: 'home_visit',
    missionInstanceId,
    returnUrl,
    planetId: planet.id,
    planetName: planet.name,
    seed: planet.seed,
    biome: planet.biome,
    gravity: planet.gravity,
    skyColor: planet.skyColor,
    questType: planet.questType,
    difficulty: planet.difficulty,
    absoluteDna: currentDna,
    stage2DnaReserve: currentDna,
    shipCrewCapacity,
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
  const shipCrewCapacity = getShipCrewCapacity(
    save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
  );
  const deploySquad = save.squad.slice(0, shipCrewCapacity).map((m) => ({ ...m }));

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
    shipCrewCapacity,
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
  const targetBaseUrl = mission.mode === 'home_visit' ? STAGE2_HOME_URL : STAGE4_QUESTS_URL;
  return `${targetBaseUrl}/?from=${encodeURIComponent(originUrl)}#mission=${encoded}`;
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
