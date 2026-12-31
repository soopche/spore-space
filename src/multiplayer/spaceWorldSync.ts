/**
 * Чистая логика сетевой синхронизации Этапа 3 (Космическая Эра):
 * - Сквозной маячок присутствия экосистемы (Сайты 2, 3, 4) и форматирование тегов локации.
 * - Компактные пакеты состояния 3D-кораблей союзников (~11 Гц / 90 мс).
 * - Снимки и дельта-события общей цивилизации с версионированием worldVersion.
 * - Строгое разделение общих данных (планеты, терраформинг, колонии, дипломатия 6 рас, урон по турелям/базам/флоту)
 *   и строго личных данных игрока (деньги, ДНК, 4 ресурса, топливо, реликвии, апгрейды корабля, таймеры сбора склада, КД).
 */

import {
  computePlanetTScore,
  type FactionOwner,
  type PlanetData,
  type PlanetPOI,
  type PlanetSurfaceEntity,
  type SpaceSaveState,
  type StarSystemData,
} from '../core/spaceContract';
import {
  SPACE_FACTION_IDS,
  createDefaultFactionRelations,
  normalizeFactionRelations,
  syncGalaxyOwnersWithRelations,
  type FactionRelationStatus,
  type FactionRelationsMap,
  type SpaceFactionId,
} from '../core/spaceFactions';

// ============================================================================
// 1. Сквозной маячок экосистемы (Сайты 2, 3, 4)
// ============================================================================

export type EcoSiteId = 'space' | 'home' | 'quest' | 'stage2' | 'stage4' | string;

export interface EcoPresencePacket {
  peerId: string;
  playerName: string;
  site: EcoSiteId;
  location: string;
  ts: number;
  type?: 'heartbeat' | 'leave';
}

/**
 * Форматирует понятный тег локации игрока в комнате (Сайты 2, 3, 4):
 * - Сайт 3: «Космос · Галактика» или «Космос · Акватерра»
 * - Сайт 2: «Родная планета»
 * - Сайт 4: «Квест · {название}» или «Квест»
 */
export function formatEcoLocationTag(site: EcoSiteId, location?: string | null): string {
  const cleanSite = String(site ?? '').trim().toLowerCase();
  const cleanLoc = String(location ?? '').trim();

  if (cleanSite === 'home' || cleanSite === 'stage2' || cleanSite === 'shore') {
    return 'Родная планета';
  }
  if (cleanSite === 'quest' || cleanSite === 'adventure' || cleanSite === 'stage4') {
    if (!cleanLoc || cleanLoc.toLowerCase() === 'квест') return 'Квест';
    return `Квест · ${cleanLoc}`;
  }
  // По умолчанию — Сайт 3 («Космос»)
  if (!cleanLoc || cleanLoc.toLowerCase() === 'галактика') {
    return 'Космос · Галактика';
  }
  return `Космос · ${cleanLoc}`;
}

// ============================================================================
// 2. Состояние 3D-кораблей союзников (~11 Гц / 90 мс)
// ============================================================================

export type AllyActiveTool = 'none' | 'laser' | 'missile' | 'beam' | 'terraform';

export interface AllyShipStatePacket {
  peerId: string;
  playerName: string;
  color: string;
  view: 'galaxy' | 'planet';
  systemId: string;
  planetId: string;
  pos: [number, number, number];
  rot: [number, number, number, number];
  hp: number;
  maxHp: number;
  activeTool: AllyActiveTool;
  targetPos: [number, number, number] | null;
  ts?: number;
}

const VALID_ACTIVE_TOOLS = new Set<AllyActiveTool>([
  'none',
  'laser',
  'missile',
  'beam',
  'terraform',
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function isFiniteVec3(v: unknown): v is [number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    typeof v[2] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function isFiniteQuat4(v: unknown): v is [number, number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 4 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    typeof v[2] === 'number' &&
    typeof v[3] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2]) &&
    Number.isFinite(v[3])
  );
}

/** Округляет координаты пакета для компактного JSON-трафика по MQTT (~11 Гц) */
export function packAllyShipState(raw: AllyShipStatePacket): AllyShipStatePacket {
  return {
    peerId: raw.peerId,
    playerName: raw.playerName.slice(0, 20),
    color: raw.color || '#48BFE3',
    view: raw.view === 'galaxy' ? 'galaxy' : 'planet',
    systemId: raw.systemId || '',
    planetId: raw.planetId || '',
    pos: [round2(raw.pos[0]), round2(raw.pos[1]), round2(raw.pos[2])],
    rot: [round3(raw.rot[0]), round3(raw.rot[1]), round3(raw.rot[2]), round3(raw.rot[3])],
    hp: Math.max(0, Math.round(raw.hp)),
    maxHp: Math.max(1, Math.round(raw.maxHp)),
    activeTool: VALID_ACTIVE_TOOLS.has(raw.activeTool) ? raw.activeTool : 'none',
    targetPos: raw.targetPos
      ? [round2(raw.targetPos[0]), round2(raw.targetPos[1]), round2(raw.targetPos[2])]
      : null,
    ts: raw.ts ?? Date.now(),
  };
}

/** Безопасный разбор входящего state-пакета союзника */
export function parseAllyShipState(
  raw: Record<string, unknown>,
  fallbackPeerId: string,
  fallbackName: string,
): AllyShipStatePacket | null {
  const peerId = typeof raw.peerId === 'string' && raw.peerId ? raw.peerId : fallbackPeerId;
  if (!peerId) return null;
  const view = raw.view === 'galaxy' ? 'galaxy' : 'planet';
  const pos: [number, number, number] = isFiniteVec3(raw.pos) ? raw.pos : [0, 0, 0];
  const rot: [number, number, number, number] = isFiniteQuat4(raw.rot) ? raw.rot : [0, 0, 0, 1];
  const hp = typeof raw.hp === 'number' && Number.isFinite(raw.hp) ? Math.max(0, raw.hp) : 100;
  const maxHp =
    typeof raw.maxHp === 'number' && Number.isFinite(raw.maxHp) && raw.maxHp > 0 ? raw.maxHp : 100;
  const activeTool =
    typeof raw.activeTool === 'string' && VALID_ACTIVE_TOOLS.has(raw.activeTool as AllyActiveTool)
      ? (raw.activeTool as AllyActiveTool)
      : 'none';
  const targetPos = isFiniteVec3(raw.targetPos) ? raw.targetPos : null;

  return {
    peerId,
    playerName:
      typeof raw.playerName === 'string' && raw.playerName.trim()
        ? raw.playerName.trim().slice(0, 20)
        : fallbackName,
    color: typeof raw.color === 'string' && raw.color.startsWith('#') ? raw.color : '#48BFE3',
    view,
    systemId: typeof raw.systemId === 'string' ? raw.systemId : '',
    planetId: typeof raw.planetId === 'string' ? raw.planetId : '',
    pos,
    rot,
    hp,
    maxHp,
    activeTool,
    targetPos,
    ts: typeof raw.ts === 'number' && Number.isFinite(raw.ts) ? raw.ts : Date.now(),
  };
}

// ============================================================================
// 3. Снимок общей цивилизации (worldVersion) — БЕЗ личных полей игрока
// ============================================================================

export interface SharedPlanetState {
  id: string;
  owner: FactionOwner;
  conquered: boolean;
  factionId: SpaceFactionId | null;
  temperature: number;
  atmosphere: number;
  tScore: 0 | 1 | 2 | 3;
  floraSlots: number;
  creatureSlots: number;
  nativeSlots: number;
  colonyCount: number;
  colonyLevel: number;
  storageCap: number;
  scanned: boolean;
  pois: PlanetPOI[];
  surfaceEntities: PlanetSurfaceEntity[];
}

export interface SharedSystemState {
  id: string;
  owner: FactionOwner;
  factionId: SpaceFactionId | null;
  factionName: string;
  factionColor?: string;
  planets: SharedPlanetState[];
}

export interface SharedWorldSnapshot {
  worldVersion: number;
  factionRelations: FactionRelationsMap;
  systems: SharedSystemState[];
}

/**
 * Извлекает ТОЛЬКО общие поля цивилизации для отправки по /snapshot.
 * Личные данные игрока (деньги, ДНК, 4 ресурса, топливо, реликвии, корабль, апгрейды,
 * а также личные таймеры сбора склада storedResources/miningProgressSec/lastCollectAt и questCooldownUntil)
 * НИКОГДА не попадают в снимок.
 */
export function extractSharedWorldSnapshot(save: SpaceSaveState): SharedWorldSnapshot {
  return {
    worldVersion: Math.max(0, Math.floor(Number(save.worldVersion ?? 0))),
    factionRelations: normalizeFactionRelations(save.factionRelations),
    systems: save.galaxy.map((sys) => ({
      id: sys.id,
      owner: sys.owner,
      factionId: sys.factionId ?? null,
      factionName: sys.factionName,
      factionColor: sys.factionColor,
      planets: sys.planets.map((pl) => ({
        id: pl.id,
        owner: pl.owner,
        conquered: pl.conquered,
        factionId: pl.factionId ?? null,
        temperature: round3(pl.temperature),
        atmosphere: round3(pl.atmosphere),
        tScore: pl.tScore,
        floraSlots: pl.floraSlots,
        creatureSlots: pl.creatureSlots,
        nativeSlots: pl.nativeSlots ?? 0,
        colonyCount: pl.colonyCount,
        colonyLevel: pl.colonyLevel,
        storageCap: pl.storageCap,
        scanned: pl.scanned,
        pois: pl.pois.map((poi) => ({ ...poi })),
        surfaceEntities: pl.surfaceEntities.map((ent) => ({ ...ent })),
      })),
    })),
  };
}

/**
 * Применяет входящий снимок общей цивилизации, если его worldVersion строго выше локальной.
 * Гарантированно сохраняет 100% личного прогресса игрока и личные таймеры сбора ресурсов на планетах.
 */
export function applySharedWorldSnapshot(
  localSave: SpaceSaveState,
  rawSnapshot: Partial<SharedWorldSnapshot> | null | undefined,
): { nextSave: SpaceSaveState; applied: boolean } {
  if (!rawSnapshot || typeof rawSnapshot !== 'object') {
    return { nextSave: localSave, applied: false };
  }
  const incomingVersion = Math.floor(Number(rawSnapshot.worldVersion ?? -1));
  const localVersion = Math.max(0, Math.floor(Number(localSave.worldVersion ?? 0)));
  if (!Number.isFinite(incomingVersion) || incomingVersion <= localVersion) {
    return { nextSave: localSave, applied: false };
  }

  const nextRelations = rawSnapshot.factionRelations
    ? normalizeFactionRelations(rawSnapshot.factionRelations)
    : localSave.factionRelations;

  const incomingSystemsById = new Map<string, SharedSystemState>();
  if (Array.isArray(rawSnapshot.systems)) {
    for (const sys of rawSnapshot.systems) {
      if (sys && typeof sys.id === 'string') {
        incomingSystemsById.set(sys.id, sys);
      }
    }
  }

  const mergedGalaxy: StarSystemData[] = localSave.galaxy.map((localSys) => {
    const sharedSys = incomingSystemsById.get(localSys.id);
    if (!sharedSys) return localSys;

    const incomingPlanetsById = new Map<string, SharedPlanetState>();
    if (Array.isArray(sharedSys.planets)) {
      for (const pl of sharedSys.planets) {
        if (pl && typeof pl.id === 'string') {
          incomingPlanetsById.set(pl.id, pl);
        }
      }
    }

    const mergedPlanets: PlanetData[] = localSys.planets.map((localPl) => {
      const sharedPl = incomingPlanetsById.get(localPl.id);
      if (!sharedPl) return localPl;

      const nextStorageCap =
        typeof sharedPl.storageCap === 'number' && sharedPl.storageCap > 0
          ? sharedPl.storageCap
          : localPl.storageCap;

      // КРИТИЧНО: личные поля добычи и КД (storedResources, miningProgressSec, lastCollectAt,
      // questCooldownUntil, clearCount) строго сохраняются от локального игрока!
      return {
        ...localPl,
        owner: sharedPl.owner ?? localPl.owner,
        conquered: typeof sharedPl.conquered === 'boolean' ? sharedPl.conquered : localPl.conquered,
        factionId: sharedPl.factionId !== undefined ? sharedPl.factionId : localPl.factionId,
        temperature:
          typeof sharedPl.temperature === 'number' && Number.isFinite(sharedPl.temperature)
            ? sharedPl.temperature
            : localPl.temperature,
        atmosphere:
          typeof sharedPl.atmosphere === 'number' && Number.isFinite(sharedPl.atmosphere)
            ? sharedPl.atmosphere
            : localPl.atmosphere,
        tScore: sharedPl.tScore ?? localPl.tScore,
        floraSlots:
          typeof sharedPl.floraSlots === 'number' ? sharedPl.floraSlots : localPl.floraSlots,
        creatureSlots:
          typeof sharedPl.creatureSlots === 'number'
            ? sharedPl.creatureSlots
            : localPl.creatureSlots,
        nativeSlots:
          typeof sharedPl.nativeSlots === 'number' ? sharedPl.nativeSlots : localPl.nativeSlots,
        colonyCount:
          typeof sharedPl.colonyCount === 'number' ? sharedPl.colonyCount : localPl.colonyCount,
        colonyLevel:
          typeof sharedPl.colonyLevel === 'number' ? sharedPl.colonyLevel : localPl.colonyLevel,
        storageCap: nextStorageCap,
        // Личный склад просто ограничиваем новым максимумом, но не переписываем чужим значением
        storedResources: Math.min(nextStorageCap, localPl.storedResources),
        scanned: typeof sharedPl.scanned === 'boolean' ? sharedPl.scanned : localPl.scanned,
        pois: Array.isArray(sharedPl.pois)
          ? sharedPl.pois.map((p) => ({ ...p }))
          : localPl.pois,
        surfaceEntities: Array.isArray(sharedPl.surfaceEntities)
          ? sharedPl.surfaceEntities.map((e) => ({ ...e }))
          : localPl.surfaceEntities,
      };
    });

    return {
      ...localSys,
      owner: sharedSys.owner ?? localSys.owner,
      factionId: sharedSys.factionId !== undefined ? sharedSys.factionId : localSys.factionId,
      factionName: sharedSys.factionName || localSys.factionName,
      factionColor: sharedSys.factionColor ?? localSys.factionColor,
      planets: mergedPlanets,
    };
  });

  const syncedGalaxy = syncGalaxyOwnersWithRelations(mergedGalaxy, nextRelations);

  return {
    applied: true,
    nextSave: {
      ...localSave,
      worldVersion: incomingVersion,
      factionRelations: nextRelations,
      galaxy: syncedGalaxy,
    },
  };
}

// ============================================================================
// 4. События общей цивилизации и кооперативного боя (/events)
// ============================================================================

export interface SharedEnemyShipDescriptor {
  id: string;
  kind: 'pirate' | 'faction_fighter' | 'boss_dreadnought' | 'ally_patrol';
  name: string;
  color: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  lat: number;
  lon: number;
  orbitAlt: number;
  orbitSpeed: number;
}

export type SharedWorldEvent =
  | {
      kind: 'colony_found';
      systemId: string;
      planetId: string;
      colonyCount: number;
      poi: PlanetPOI;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'colony_upgrade';
      systemId: string;
      planetId: string;
      colonyLevel: number;
      storageCap: number;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'planet_capture';
      systemId: string;
      planetId: string;
      empireName?: string;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'planet_terraform';
      systemId: string;
      planetId: string;
      temperature: number;
      atmosphere: number;
      tScore?: 0 | 1 | 2 | 3;
      floraSlots?: number;
      creatureSlots?: number;
      nativeSlots?: number;
      addedEntity?: PlanetSurfaceEntity;
      collectedEntityId?: string;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'diplomacy_change';
      factionId?: SpaceFactionId;
      relation?: FactionRelationStatus;
      resetAllWars?: boolean;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'turret_damage';
      systemId: string;
      planetId: string;
      entityId: string;
      damage: number;
      provoked?: boolean;
      stunDurationSec?: number;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'base_damage';
      systemId: string;
      planetId: string;
      poiId: string;
      damage: number;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'enemy_ship_damage';
      planetId: string;
      shipId: string;
      damage: number;
      stunDurationSec?: number;
      killed?: boolean;
      worldVersion?: number;
      authoritative?: boolean;
    }
  | {
      kind: 'wave_sync';
      planetId: string;
      waveNumber: number;
      totalWaves: number;
      ships: SharedEnemyShipDescriptor[];
      bannerText?: string;
      worldVersion?: number;
      authoritative?: boolean;
    };

function mapPlanetInGalaxy(
  galaxy: StarSystemData[],
  planetId: string,
  updater: (planet: PlanetData, system: StarSystemData) => PlanetData,
  systemUpdater?: (system: StarSystemData, updatedPlanets: PlanetData[]) => StarSystemData,
): { nextGalaxy: StarSystemData[]; changed: boolean } {
  let changed = false;
  const nextGalaxy = galaxy.map((sys) => {
    const idx = sys.planets.findIndex((p) => p.id === planetId);
    if (idx === -1) return sys;
    const oldPl = sys.planets[idx];
    const nextPl = updater(oldPl, sys);
    if (nextPl === oldPl && !systemUpdater) return sys;
    changed = true;
    const updatedPlanets = sys.planets.map((p, i) => (i === idx ? nextPl : p));
    return systemUpdater
      ? systemUpdater(sys, updatedPlanets)
      : { ...sys, planets: updatedPlanets };
  });
  return { nextGalaxy, changed };
}

/**
 * Применяет событие общей цивилизации к SpaceSaveState и инкрементирует worldVersion.
 * События реального времени по орбитальным кораблям (enemy_ship_damage / wave_sync) обрабатываются
 * непосредственно в PlanetFlightScene и не меняют сохранённую галактику.
 */
export function applySharedWorldEvent(
  save: SpaceSaveState,
  event: SharedWorldEvent,
  forcedWorldVersion?: number,
): { nextSave: SpaceSaveState; changed: boolean } {
  const currentVersion = Math.max(0, Math.floor(Number(save.worldVersion ?? 0)));
  const resolveNextVersion = () =>
    typeof forcedWorldVersion === 'number' && forcedWorldVersion > currentVersion
      ? forcedWorldVersion
      : currentVersion + 1;

  switch (event.kind) {
    case 'colony_found': {
      const { nextGalaxy, changed } = mapPlanetInGalaxy(
        save.galaxy,
        event.planetId,
        (pl) => {
          const hasPoi = pl.pois.some((p) => p.id === event.poi.id);
          return {
            ...pl,
            owner: 'player',
            conquered: true,
            factionId: null,
            colonyCount: Math.max(pl.colonyCount, event.colonyCount, 1),
            pois: hasPoi ? pl.pois : [...pl.pois, { ...event.poi }],
          };
        },
      );
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'colony_upgrade': {
      const { nextGalaxy, changed } = mapPlanetInGalaxy(save.galaxy, event.planetId, (pl) => {
        const nextLevel = Math.max(pl.colonyLevel, Math.min(4, Math.floor(event.colonyLevel)));
        const nextCap = Math.max(pl.storageCap, Math.floor(event.storageCap));
        if (nextLevel === pl.colonyLevel && nextCap === pl.storageCap) return pl;
        return {
          ...pl,
          colonyLevel: nextLevel,
          storageCap: nextCap,
          // storedResources и miningProgressSec — личные, не трогаем!
        };
      });
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'planet_capture': {
      const { nextGalaxy, changed } = mapPlanetInGalaxy(
        save.galaxy,
        event.planetId,
        (pl) => ({
          ...pl,
          owner: 'player',
          conquered: true,
          factionId: null,
          colonyCount: Math.max(1, pl.colonyCount),
          pois: pl.pois.map((poi) =>
            poi.kind === 'enemy_base' ? { ...poi, cleared: true, hp: 0 } : poi,
          ),
          surfaceEntities: pl.surfaceEntities.map((ent) =>
            ent.kind === 'turret' ? { ...ent, collected: true, hp: 0 } : ent,
          ),
        }),
        (sys, updatedPlanets) => {
          const allPlayerOrWild = updatedPlanets.every(
            (p) => p.owner === 'player' || p.owner === 'wild',
          );
          return {
            ...sys,
            owner: allPlayerOrWild ? 'player' : sys.owner,
            factionId: allPlayerOrWild ? null : sys.factionId,
            factionName: allPlayerOrWild
              ? event.empireName || `Империя ${save.species}`
              : sys.factionName,
            planets: updatedPlanets,
          };
        },
      );
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'planet_terraform': {
      const { nextGalaxy, changed } = mapPlanetInGalaxy(save.galaxy, event.planetId, (pl) => {
        const nextTemp = Math.max(-1, Math.min(1, event.temperature));
        const nextAtmo = Math.max(-1, Math.min(1, event.atmosphere));
        const nextFlora =
          typeof event.floraSlots === 'number'
            ? Math.max(0, Math.floor(event.floraSlots))
            : pl.floraSlots;
        const nextCreatures =
          typeof event.creatureSlots === 'number'
            ? Math.max(0, Math.floor(event.creatureSlots))
            : pl.creatureSlots;
        const nextNatives =
          typeof event.nativeSlots === 'number'
            ? Math.max(0, Math.floor(event.nativeSlots))
            : (pl.nativeSlots ?? 0);

        let nextEntities = pl.surfaceEntities;
        if (event.addedEntity) {
          const exists = nextEntities.some((e) => e.id === event.addedEntity!.id);
          if (!exists) {
            nextEntities = [...nextEntities, { ...event.addedEntity }];
          }
        }
        if (event.collectedEntityId) {
          nextEntities = nextEntities.map((e) =>
            e.id === event.collectedEntityId ? { ...e, collected: true } : e,
          );
        }

        const nextTScore =
          event.tScore ??
          computePlanetTScore(nextTemp, nextAtmo, nextFlora, nextCreatures, nextNatives);

        return {
          ...pl,
          temperature: nextTemp,
          atmosphere: nextAtmo,
          tScore: nextTScore,
          floraSlots: nextFlora,
          creatureSlots: nextCreatures,
          nativeSlots: nextNatives,
          surfaceEntities: nextEntities,
        };
      });
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'diplomacy_change': {
      let nextRelations: FactionRelationsMap;
      if (event.resetAllWars) {
        const defaults = createDefaultFactionRelations();
        nextRelations = { ...save.factionRelations };
        for (const fid of SPACE_FACTION_IDS) {
          if (nextRelations[fid] === 'war') {
            nextRelations[fid] = defaults[fid] === 'war' ? 'neutral' : defaults[fid];
          }
        }
      } else if (event.factionId && event.relation && SPACE_FACTION_IDS.includes(event.factionId)) {
        if (save.factionRelations[event.factionId] === event.relation) {
          return { nextSave: save, changed: false };
        }
        nextRelations = {
          ...save.factionRelations,
          [event.factionId]: event.relation,
        };
      } else {
        return { nextSave: save, changed: false };
      }

      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          factionRelations: nextRelations,
          galaxy: syncGalaxyOwnersWithRelations(save.galaxy, nextRelations),
        },
      };
    }

    case 'turret_damage': {
      const dmg = Math.max(0, Math.round(event.damage));
      const { nextGalaxy, changed } = mapPlanetInGalaxy(save.galaxy, event.planetId, (pl) => {
        let entChanged = false;
        const nextEntities = pl.surfaceEntities.map((ent) => {
          if (ent.id !== event.entityId || ent.collected) return ent;
          entChanged = true;
          const nextHp = Math.max(0, ent.hp - dmg);
          return {
            ...ent,
            hp: nextHp,
            provoked: event.provoked !== undefined ? event.provoked : true,
            collected: nextHp <= 0 ? true : ent.collected,
          };
        });
        return entChanged ? { ...pl, surfaceEntities: nextEntities } : pl;
      });
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'base_damage': {
      const dmg = Math.max(0, Math.round(event.damage));
      const { nextGalaxy, changed } = mapPlanetInGalaxy(save.galaxy, event.planetId, (pl) => {
        let poiChanged = false;
        const nextPois = pl.pois.map((poi) => {
          if (poi.id !== event.poiId || poi.cleared) return poi;
          poiChanged = true;
          const nextHp = Math.max(0, poi.hp - dmg);
          return {
            ...poi,
            hp: nextHp,
            cleared: nextHp <= 0 ? true : poi.cleared,
          };
        });
        return poiChanged ? { ...pl, pois: nextPois } : pl;
      });
      if (!changed) return { nextSave: save, changed: false };
      return {
        changed: true,
        nextSave: {
          ...save,
          worldVersion: resolveNextVersion(),
          galaxy: nextGalaxy,
        },
      };
    }

    case 'enemy_ship_damage':
    case 'wave_sync':
      return { nextSave: save, changed: false };
  }
}

/** Проверяет, должен ли локальный клиент разослать снимок пиру с более старой версией мира */
export function shouldBroadcastSnapshotToPeer(
  localWorldVersion: number,
  remoteWorldVersion: number,
): boolean {
  return (
    Number.isFinite(localWorldVersion) &&
    Number.isFinite(remoteWorldVersion) &&
    localWorldVersion > remoteWorldVersion
  );
}
