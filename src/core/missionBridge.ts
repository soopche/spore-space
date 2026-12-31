import {
  AdventureToSpaceResult,
  CoopSessionInfo,
  PlanetData,
  PlanetSizeClass,
  SpaceGameMode,
  SpaceSaveState,
  SpaceToAdventureMission,
  Stage2ToSpacePayload,
  StarSystemData,
  applyAdventureResultToSave,
  applyStage2PayloadToSave,
  computeShipStats,
  createShipConfigFromAppearance,
  decodeBase64UrlUtf8,
  encodeBase64UrlUtf8,
  normalizeShipConfig,
} from './spaceContract';
import { generateGalaxy, resolvePlanetTemplateId } from './galaxyGenerator';
import {
  DEFAULT_TEST_DNA_RESERVE,
  INITIAL_SPACE_MONEY,
  advanceGalaxyProduction,
  createStarterInventory,
  createStarterResources,
  createStarterTech,
  getColonyStorageCap,
  getEffectiveCrewCapacity,
  getFuelTankCapacity,
  getPlanetResourceType,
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
import {
  isValidRoomCode,
  loadCoopSession,
  normalizeCoopRole,
  normalizeRoomCode,
  sanitizePilotName,
  saveCoopSession,
} from '../multiplayer/spaceCoop';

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
  | { type: 'dna_numeric'; dnaValue: number }
  | { type: 'result'; result: AdventureToSpaceResult }
  | { type: 'none' }
  | { type: 'error'; message: string };

function extractParamFromSegment(raw: string, key: string): string | null {
  if (!raw) return null;
  const trimmed = raw.startsWith('#') || raw.startsWith('?') ? raw.slice(1) : raw;
  if (!trimmed) return null;
  const parts = trimmed.split('&');
  const prefix = `${key}=`;
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      const value = part.slice(prefix.length);
      if (!value) return '';
      if (value.includes('%')) {
        try {
          return decodeURIComponent(value);
        } catch {
          return value;
        }
      }
      return value;
    }
  }
  return null;
}

export function parseCoopParamsFromUrl(rawHash: string, rawSearch = ''): CoopSessionInfo | null {
  const rawRoom =
    extractParamFromSegment(rawHash, 'coopRoom') ?? extractParamFromSegment(rawSearch, 'coopRoom');
  const roomCode = normalizeRoomCode(rawRoom);
  if (!isValidRoomCode(roomCode)) return null;

  const rawRole =
    extractParamFromSegment(rawHash, 'coopRole') ?? extractParamFromSegment(rawSearch, 'coopRole');
  const rawName =
    extractParamFromSegment(rawHash, 'coopName') ?? extractParamFromSegment(rawSearch, 'coopName');

  return {
    roomCode,
    role: normalizeCoopRole(rawRole),
    playerName: sanitizePilotName(rawName),
  };
}

function normalizeCoopFromPayload(
  coop?: Partial<CoopSessionInfo> | null,
  legacyRoom?: string | null,
  legacyIsHost?: boolean,
  legacyPlayerName?: string | null,
): CoopSessionInfo | null {
  const candidateCode = normalizeRoomCode(coop?.roomCode ?? legacyRoom);
  if (!isValidRoomCode(candidateCode)) return null;
  return {
    roomCode: candidateCode,
    role: coop?.role ? normalizeCoopRole(coop.role) : legacyIsHost ? 'host' : 'client',
    playerName: sanitizePilotName(coop?.playerName ?? legacyPlayerName),
  };
}

export function parseIncomingHash(rawHash: string, rawSearch = ''): IncomingHashEvent {
  const dnaEncoded =
    extractParamFromSegment(rawHash, 'dna') ?? extractParamFromSegment(rawSearch, 'dna');
  if (dnaEncoded !== null) {
    const trimmedDna = dnaEncoded.trim();
    if (!trimmedDna) {
      return { type: 'error', message: 'Ошибка синхронизации: пустой параметр #dna= из Игры 2.' };
    }
    if (/^\d+$/.test(trimmedDna)) {
      const parsedNum = Number(trimmedDna);
      if (Number.isFinite(parsedNum) && parsedNum >= 0) {
        return { type: 'dna_numeric', dnaValue: Math.max(0, Math.round(parsedNum)) };
      }
    }
    try {
      const payload = decodeBase64UrlUtf8<Stage2ToSpacePayload>(trimmedDna);
      if (!payload || typeof payload !== 'object') {
        return { type: 'error', message: 'Ошибка синхронизации: некорректный объект #dna= из Игры 2.' };
      }
      return { type: 'dna', payload };
    } catch (err) {
      const details = err instanceof Error ? err.message : String(err);
      return {
        type: 'error',
        message: `Ошибка декодирования #dna= из Игры 2 (${details}).`,
      };
    }
  }

  const resultEncoded =
    extractParamFromSegment(rawHash, 'result') ?? extractParamFromSegment(rawSearch, 'result');
  if (resultEncoded !== null) {
    if (!resultEncoded.trim()) {
      return { type: 'error', message: 'Ошибка синхронизации: пустой параметр #result=.' };
    }
    try {
      const result = decodeBase64UrlUtf8<AdventureToSpaceResult>(resultEncoded);
      if (!result || typeof result !== 'object') {
        return { type: 'error', message: 'Ошибка синхронизации: некорректный объект #result=.' };
      }
      // ЯВНО разрешаем status === 'home_resupply' даже при пустом planetId / missionInstanceId / resupplyId
      if (result.status === 'home_resupply') {
        return { type: 'result', result };
      }
      if (!result.missionInstanceId && !result.resupplyId && !result.status) {
        return {
          type: 'error',
          message: 'Ошибка синхронизации: в #result= отсутствует статус и идентификатор миссии.',
        };
      }
      return { type: 'result', result };
    } catch (err) {
      const details = err instanceof Error ? err.message : String(err);
      return {
        type: 'error',
        message: `Ошибка декодирования #result= (${details}).`,
      };
    }
  }

  return { type: 'none' };
}

export function clearUrlHash(): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState(null, '', window.location.pathname);
  } catch {
    // Игнорируем ограничения sandbox iframe
  }
}

export interface SpaceBootstrapToast {
  message: string;
  tone: 'info' | 'error';
  durationMs: number;
}

export interface SpaceBootstrapResult {
  save: SpaceSaveState;
  hasExistingSave: boolean;
  initialScreen: 'title' | 'playing';
  initialMode: SpaceGameMode;
  initialToast: SpaceBootstrapToast | null;
  initialMissionResultModal: { result: AdventureToSpaceResult; planetName: string } | null;
  initialSound: 'none' | 'build' | 'victory' | 'click';
  initialCoopSession: CoopSessionInfo | null;
  source: 'dna' | 'home_resupply' | 'quest_result' | 'autostart' | 'error' | 'default';
}

export interface SpaceBootstrapOverrides {
  hash?: string;
  search?: string;
  existingSave?: SpaceSaveState | null;
  existingCoopSession?: CoopSessionInfo | null;
  skipBrowserSideEffects?: boolean;
}

let cachedBootResult: SpaceBootstrapResult | null = null;

export function resetBootstrapCacheForTests(): void {
  cachedBootResult = null;
}

/**
 * Единый синхронный разбор URL (#dna= / #result= / ?dna= / ?result= / ?autostart=1)
 * и загрузка `evo_space_save_v1` ДО рендера React (кешируется в модуле, защита от StrictMode).
 */
export function bootstrapSpaceState(overrides?: SpaceBootstrapOverrides): SpaceBootstrapResult {
  const isDefaultRuntimeCall = !overrides;
  if (isDefaultRuntimeCall && cachedBootResult) {
    return cachedBootResult;
  }

  const rawHash = overrides?.hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const rawSearch =
    overrides?.search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const existing =
    overrides?.existingSave !== undefined ? overrides.existingSave : loadSpaceSave();
  const skipBrowser = Boolean(overrides?.skipBrowserSideEffects);
  const incoming = parseIncomingHash(rawHash, rawSearch);
  const urlCoopSession = parseCoopParamsFromUrl(rawHash, rawSearch);
  const storedCoopSession =
    overrides?.existingCoopSession !== undefined
      ? overrides.existingCoopSession
      : loadCoopSession();

  let incomingPayloadCoop: CoopSessionInfo | null = null;
  if (incoming.type === 'dna') {
    incomingPayloadCoop = normalizeCoopFromPayload(
      incoming.payload.coop,
      incoming.payload.room,
      incoming.payload.isHost,
      incoming.payload.playerName,
    );
  } else if (incoming.type === 'result') {
    incomingPayloadCoop = normalizeCoopFromPayload(
      incoming.result.coop,
      incoming.result.room,
      incoming.result.isHost,
      incoming.result.playerName,
    );
  }

  const resolvedCoopSession = incomingPayloadCoop ?? urlCoopSession ?? storedCoopSession ?? null;
  if (!skipBrowser && (incomingPayloadCoop || urlCoopSession) && resolvedCoopSession) {
    saveCoopSession(resolvedCoopSession);
  }
  const isCoopBoot = Boolean(resolvedCoopSession);

  let boot: SpaceBootstrapResult;

  if (incoming.type === 'dna') {
    const galaxy = existing?.galaxy?.length
      ? existing.galaxy
      : generateGalaxy(incoming.payload.species || 'Звёздный Пионер');
    const imported = applyStage2PayloadToSave(incoming.payload, galaxy, existing);
    if (!skipBrowser) {
      saveSpaceSave(imported);
      clearUrlHash();
    }
    const crewCap = getEffectiveCrewCapacity(imported.tech.crewBayLevel, isCoopBoot);
    boot = {
      save: imported,
      hasExistingSave: true,
      initialScreen: 'playing',
      initialMode: 'planet_flight',
      initialToast: {
        message: `Синхронизация с родной планетой: ДНК = ${imported.stage2DnaReserve}, Десант = ${Math.min(imported.squad.length, crewCap)}/${crewCap}`,
        tone: 'info',
        durationMs: 4000,
      },
      initialMissionResultModal: null,
      initialSound: 'build',
      initialCoopSession: resolvedCoopSession,
      source: 'dna',
    };
  } else if (incoming.type === 'dna_numeric') {
    const baseSave = existing ?? createDefaultTestSave();
    const strictDna = Math.max(0, Math.round(incoming.dnaValue));
    const imported: SpaceSaveState = {
      ...baseSave,
      stage2DnaReserve: strictDna,
      dnaPoints: strictDna,
      room: resolvedCoopSession?.roomCode ?? baseSave.room ?? null,
      isHost: resolvedCoopSession ? resolvedCoopSession.role === 'host' : baseSave.isHost,
      playerName: resolvedCoopSession?.playerName ?? baseSave.playerName ?? null,
    };
    if (!skipBrowser) {
      saveSpaceSave(imported);
      clearUrlHash();
    }
    const crewCap = getEffectiveCrewCapacity(imported.tech.crewBayLevel, isCoopBoot);
    boot = {
      save: imported,
      hasExistingSave: true,
      initialScreen: 'playing',
      initialMode: 'planet_flight',
      initialToast: {
        message: `Синхронизация с родной планетой: ДНК = ${imported.stage2DnaReserve}, Десант = ${Math.min(imported.squad.length, crewCap)}/${crewCap}`,
        tone: 'info',
        durationMs: 4000,
      },
      initialMissionResultModal: null,
      initialSound: 'build',
      initialCoopSession: resolvedCoopSession,
      source: 'dna',
    };
  } else if (incoming.type === 'result') {
    const baseSave = existing ?? createDefaultTestSave();
    const { nextSave, applied, planetName } = applyAdventureResultToSave(baseSave, incoming.result);
    if (!skipBrowser) {
      saveSpaceSave(nextSave);
      clearUrlHash();
    }
    const crewCap = getEffectiveCrewCapacity(nextSave.tech.crewBayLevel, isCoopBoot);
    if (incoming.result.status === 'home_resupply') {
      boot = {
        save: nextSave,
        hasExistingSave: true,
        initialScreen: 'playing',
        initialMode: 'planet_flight',
        initialToast: {
          message: `Синхронизация с родной планетой: ДНК = ${nextSave.stage2DnaReserve}, Десант = ${Math.min(nextSave.squad.length, crewCap)}/${crewCap}`,
          tone: 'info',
          durationMs: 4000,
        },
        initialMissionResultModal: null,
        initialSound: applied ? 'build' : 'none',
        initialCoopSession: resolvedCoopSession,
        source: 'home_resupply',
      };
    } else if (applied) {
      const isDefeat = incoming.result.status === 'defeat';
      boot = {
        save: nextSave,
        hasExistingSave: true,
        initialScreen: 'playing',
        initialMode: 'planet_flight',
        initialToast: null,
        initialMissionResultModal: {
          result: isDefeat
            ? {
                ...incoming.result,
                creditsLoot: 0,
                dnaLoot: 0,
                relics: [],
                capturedCreatures: [],
                planetConquered: false,
              }
            : incoming.result,
          planetName,
        },
        initialSound: isDefeat ? 'click' : 'victory',
        initialCoopSession: resolvedCoopSession,
        source: 'quest_result',
      };
    } else {
      boot = {
        save: nextSave,
        hasExistingSave: true,
        initialScreen: 'playing',
        initialMode: 'planet_flight',
        initialToast: {
          message: `Награда за миссию на ${planetName} уже была начислена.`,
          tone: 'info',
          durationMs: 4000,
        },
        initialMissionResultModal: null,
        initialSound: 'none',
        initialCoopSession: resolvedCoopSession,
        source: 'quest_result',
      };
    }
  } else {
    let previewSave = existing ?? createDefaultTestSave();
    const elapsedSec = Math.min(
      600,
      Math.max(0, (Date.now() - (previewSave.lastProductionTickAt || Date.now())) / 1000),
    );
    if (elapsedSec > 5) {
      previewSave = {
        ...previewSave,
        galaxy: advanceGalaxyProduction(previewSave.galaxy, elapsedSec),
        lastProductionTickAt: Date.now(),
      };
    }

    const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
    const autostart = params.get('autostart') === '1';

    if (incoming.type === 'error') {
      console.error('[DNA-SYNC Stage3] URL parse error:', incoming.message);
      if (!skipBrowser) {
        clearUrlHash();
      }
      boot = {
        save: previewSave,
        hasExistingSave: Boolean(existing),
        initialScreen: autostart ? 'playing' : 'title',
        initialMode: previewSave.lastMode || 'planet_flight',
        initialToast: {
          message: incoming.message,
          tone: 'error',
          durationMs: 8000,
        },
        initialMissionResultModal: null,
        initialSound: 'none',
        initialCoopSession: resolvedCoopSession,
        source: 'error',
      };
    } else if (autostart) {
      if (!skipBrowser) {
        saveSpaceSave(previewSave);
      }
      boot = {
        save: previewSave,
        hasExistingSave: true,
        initialScreen: 'playing',
        initialMode: previewSave.lastMode || 'planet_flight',
        initialToast: null,
        initialMissionResultModal: null,
        initialSound: 'none',
        initialCoopSession: resolvedCoopSession,
        source: 'autostart',
      };
    } else {
      if (!skipBrowser && urlCoopSession) {
        clearUrlHash();
      }
      boot = {
        save: previewSave,
        hasExistingSave: Boolean(existing),
        initialScreen: 'title',
        initialMode: previewSave.lastMode || 'planet_flight',
        initialToast: null,
        initialMissionResultModal: null,
        initialSound: 'none',
        initialCoopSession: resolvedCoopSession,
        source: 'default',
      };
    }
  }

  if (isDefaultRuntimeCall) {
    cachedBootResult = boot;
  }
  return boot;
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

      const resolvedTemplateId =
        pl.planetTemplateId ||
        resolvePlanetTemplateId({
          biome: pl.biome || 'lush',
          owner: pl.owner || 'wild',
          factionId: plFactionId,
          difficulty: pl.difficulty ?? 2,
          seed: pl.seed ?? 1,
        });
      const validCooldownUntil =
        !pl.isHomeworld &&
        typeof pl.questCooldownUntil === 'number' &&
        Number.isFinite(pl.questCooldownUntil) &&
        pl.questCooldownUntil > 0
          ? pl.questCooldownUntil
          : undefined;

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
        planetTemplateId: resolvedTemplateId,
        questCooldownUntil: validCooldownUntil,
        clearCount: Math.max(0, Math.floor(Number(pl.clearCount ?? 0))),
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
  const resolvedFoodBayLevel = Math.max(
    1,
    Math.min(3, Math.floor(Number(parsed.tech?.foodBayLevel ?? parsed.shipConfig?.foodBayLevel ?? techRaw.foodBayLevel ?? 1))),
  );
  const tech = { ...techRaw, crewBayLevel: resolvedCrewBayLevel, foodBayLevel: resolvedFoodBayLevel };
  const syncedShipConfig = {
    ...shipConfig,
    crewBayLevel: resolvedCrewBayLevel,
    foodBayLevel: resolvedFoodBayLevel,
  };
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
    worldVersion: Math.max(0, Math.floor(Number(parsed.worldVersion ?? 0))),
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
    worldVersion: 0,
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
  coopSession?: CoopSessionInfo | null,
): SpaceToAdventureMission {
  const currentDna = Math.max(0, Math.round(save.stage2DnaReserve ?? 0));
  const activeCoop =
    coopSession && isValidRoomCode(coopSession.roomCode)
      ? {
          roomCode: normalizeRoomCode(coopSession.roomCode),
          role: normalizeCoopRole(coopSession.role),
          playerName: sanitizePilotName(coopSession.playerName),
        }
      : null;
  const shipCrewCapacity = getEffectiveCrewCapacity(
    save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
    Boolean(activeCoop),
  );
  const missionInstanceId = `home_${planet.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  console.log('[DNA-SYNC Stage3] send home_visit', {
    missionInstanceId,
    absoluteDna: currentDna,
    stage2DnaReserve: currentDna,
    coop: activeCoop,
    shipCrewCapacity,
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
    coop: activeCoop ?? undefined,
    room: activeCoop ? activeCoop.roomCode : null,
    isHost: activeCoop ? activeCoop.role === 'host' : false,
    playerName: activeCoop ? activeCoop.playerName : (save.playerName ?? null),
  };
}

export function buildAdventureMission(
  save: SpaceSaveState,
  planet: PlanetData,
  returnUrl: string,
  coopSession?: CoopSessionInfo | null,
): SpaceToAdventureMission {
  if (planet.isHomeworld) {
    return buildHomeVisitMission(save, planet, returnUrl, coopSession);
  }
  const activeCoop =
    coopSession && isValidRoomCode(coopSession.roomCode)
      ? {
          roomCode: normalizeRoomCode(coopSession.roomCode),
          role: normalizeCoopRole(coopSession.role),
          playerName: sanitizePilotName(coopSession.playerName),
        }
      : null;
  const shipCrewCapacity = getEffectiveCrewCapacity(
    save.tech?.crewBayLevel ?? save.shipConfig?.crewBayLevel ?? 1,
    Boolean(activeCoop),
  );
  const foodCharges = Math.min(
    3,
    Math.max(1, Math.floor(Number(save.tech?.foodBayLevel ?? save.shipConfig?.foodBayLevel ?? 1))),
  );
  const clearCount = Math.max(0, Math.floor(Number(planet.clearCount ?? 0)));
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
    planetTemplateId: planet.planetTemplateId ?? resolvePlanetTemplateId(planet),
    difficulty: planet.difficulty,
    shipCrewCapacity,
    foodCharges,
    clearCount,
    hero: {
      species: save.species,
      diet: save.diet,
      appearance: save.appearance,
      heroLevel: save.heroLevel,
      stats: save.stats,
      heroPartsSnapshot: save.heroPartsSnapshot,
    },
    squad: deploySquad,
    coop: activeCoop ?? undefined,
    room: activeCoop ? activeCoop.roomCode : null,
    isHost: activeCoop ? activeCoop.role === 'host' : false,
    playerName: activeCoop ? activeCoop.playerName : (save.playerName ?? null),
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
    enemiesKilled: 8 + planet.difficulty * 3,
    squadSurvivors: save.squad.map((m) => ({ ...m, level: m.level + 1 })),
  };
}
