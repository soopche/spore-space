import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Rocket, Play, ExternalLink, X, Users, Radio, PlusCircle } from 'lucide-react';
import {
  AdventureToSpaceResult,
  CargoItem,
  ESC_HOLD_EXIT_MS,
  PlanetData,
  ShipConfig,
  ShipModuleOption,
  SpaceGameMode,
  SpaceSaveState,
  applyAdventureResultToSave,
  computePlanetTScore,
  computeShipStats,
  findPlanetInGalaxy,
  getPlanetQuestCooldownRemainingSec,
  grantShipProgress,
  isNativeBrowserFullscreen,
} from './core/spaceContract';
import {
  ATMO_GUN_LEVELS,
  BOOSTER_LEVELS,
  CREW_BAY_LEVELS,
  DNA_PER_MONEY,
  FOOD_BAY_LEVELS,
  FUEL_TANK_LEVELS,
  LASER_LEVELS,
  MISSILE_LEVELS,
  RESOURCE_META,
  ResourceType,
  SHOP_CONSUMABLES,
  ShipModuleCategory,
  ShopConsumableId,
  THERMO_GUN_LEVELS,
  addResources,
  advanceGalaxyProduction,
  convertStage2DnaToMoney,
  formatCountdownMMSS,
  getColonyUpgradeCost,
  getEffectiveCrewCapacity,
  getFuelTankCapacity,
  getRefuelCost,
  getShipPartBuyPrice,
  harvestPlanetStorage,
  makeModuleUnlockKey,
  sellAllRelics,
  sellDuplicateRelics,
  sellOneRelic,
  spendCost,
} from './core/spaceEconomy';
import {
  FACTION_CATALOG,
  SpaceFactionId,
  resetAllWarsToNeutral,
  setFactionRelation,
  syncGalaxyOwnersWithRelations,
} from './core/spaceFactions';
import type { EnemyShipClass } from './core/planetCombat';
import {
  STAGE2_HOME_URL,
  bootstrapSpaceState,
  buildAdventureMission,
  buildHomeVisitMission,
  buildStage2MissionUrl,
  clearSpaceSave,
  createDefaultTestSave,
  createMockVictoryResult,
  loadSpaceSave,
  saveSpaceSave,
} from './core/missionBridge';
import { TitleOrbitScene } from './components/TitleOrbitScene';
import { ShipBuilder } from './components/ShipBuilder';
import { PlanetFlightScene } from './components/PlanetFlightScene';
import { GalaxyScene } from './components/GalaxyScene';
import { HudVisibilityMode, SpaceHUD } from './components/SpaceHUD';
import { DnaConverterModal } from './components/DnaConverterModal';
import { DiplomacyModal } from './components/DiplomacyModal';
import { EquipmentShopPanel } from './components/EquipmentShopPanel';
import { spaceAudio } from './core/audioEngine';
import {
  COOP_MAX_PLAYERS,
  CoopClientSnapshot,
  CoopLocationInfo,
  SpaceCoopClient,
  isValidRoomCode,
  normalizeRoomCode,
} from './multiplayer/spaceCoop';
import {
  AllyShipStatePacket,
  SharedWorldEvent,
  SharedWorldSnapshot,
  applySharedWorldEvent,
  applySharedWorldSnapshot,
  extractSharedWorldSnapshot,
  formatEcoLocationTag,
  parseAllyShipState,
  shouldBroadcastSnapshotToPeer,
} from './multiplayer/spaceWorldSync';

type ScreenState = 'title' | 'playing';
type ToastState = { message: string; tone: 'info' | 'error' } | null;

// Синхронный однократный разбор URL (#dna= / #result= / ?dna= / ?result=) ДО первого рендера React (StrictMode-safe)
const INITIAL_BOOT = bootstrapSpaceState();

export default function App() {
  const [save, setSave] = useState<SpaceSaveState | null>(() => INITIAL_BOOT.save);
  const [hasExistingSave, setHasExistingSave] = useState<boolean>(
    () => INITIAL_BOOT.hasExistingSave,
  );
  const [screen, setScreen] = useState<ScreenState>(() => INITIAL_BOOT.initialScreen);
  const [mode, setMode] = useState<SpaceGameMode>(() => INITIAL_BOOT.initialMode);
  const [paused, setPaused] = useState(false);
  const [hudVisibility, setHudVisibility] = useState<HudVisibilityMode>('full');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;
    return (
      Boolean(document.fullscreenElement) ||
      isNativeBrowserFullscreen(
        window.innerWidth,
        window.innerHeight,
        window.screen?.width ?? 0,
        window.screen?.height ?? 0,
      )
    );
  });
  const [escHoldActive, setEscHoldActive] = useState(false);
  const [toast, setToast] = useState<ToastState>(() =>
    INITIAL_BOOT.initialToast
      ? { message: INITIAL_BOOT.initialToast.message, tone: INITIAL_BOOT.initialToast.tone }
      : null,
  );
  const [showDnaModal, setShowDnaModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [showCoopPanel, setShowCoopPanel] = useState(false);
  const [titleMode, setTitleMode] = useState<'solo' | 'coop'>(() =>
    INITIAL_BOOT.initialCoopSession ? 'coop' : 'solo',
  );
  const [titleCoopSaveChoice, setTitleCoopSaveChoice] = useState<'continue' | 'new'>(() =>
    INITIAL_BOOT.hasExistingSave ? 'continue' : 'new',
  );
  const [titlePilotName, setTitlePilotName] = useState<string>(
    () =>
      INITIAL_BOOT.initialCoopSession?.playerName ||
      INITIAL_BOOT.save.playerName ||
      INITIAL_BOOT.save.species ||
      'Пилот',
  );
  const [titleRoomCode, setTitleRoomCode] = useState<string>(
    () => INITIAL_BOOT.initialCoopSession?.roomCode || '',
  );
  const [titleCoopError, setTitleCoopError] = useState<string | null>(null);
  const [coopSnapshot, setCoopSnapshot] = useState<CoopClientSnapshot>(() => ({
    status: INITIAL_BOOT.initialCoopSession ? 'connecting' : 'disconnected',
    session: INITIAL_BOOT.initialCoopSession,
    peerId: '',
    hostPeerId: INITIAL_BOOT.initialCoopSession?.role === 'host' ? 'self_init' : null,
    isHost: INITIAL_BOOT.initialCoopSession?.role === 'host',
    pingMs: null,
    maxPlayers: COOP_MAX_PLAYERS,
    peers: INITIAL_BOOT.initialCoopSession
      ? [
          {
            peerId: 'self_init',
            playerName: INITIAL_BOOT.initialCoopSession.playerName,
            joinedAt: Date.now(),
            preferHost: INITIAL_BOOT.initialCoopSession.role === 'host',
            role: INITIAL_BOOT.initialCoopSession.role,
            location: 'Орбита',
            mode: INITIAL_BOOT.initialMode,
            lastSeen: Date.now(),
            isSelf: true,
          },
        ]
      : [],
    roomPeers: INITIAL_BOOT.initialCoopSession
      ? [
          {
            peerId: 'self_init',
            playerName: INITIAL_BOOT.initialCoopSession.playerName,
            site: 'space',
            location: 'Галактика',
            locationTag: formatEcoLocationTag('space', 'Галактика'),
            role: INITIAL_BOOT.initialCoopSession.role,
            inSpace: true,
            isSelf: true,
            color: INITIAL_BOOT.save.shipConfig.primaryColor || '#48BFE3',
            lastSeen: Date.now(),
          },
        ]
      : [],
    brokerUrl: null,
    error: null,
  }));
  const [remoteAlliesSummary, setRemoteAlliesSummary] = useState<AllyShipStatePacket[]>([]);
  const [diplomacyFactionId, setDiplomacyFactionId] = useState<SpaceFactionId | null | undefined>(
    undefined,
  );
  const [missionResultModal, setMissionResultModal] = useState<{
    result: AdventureToSpaceResult;
    planetName: string;
  } | null>(() => INITIAL_BOOT.initialMissionResultModal);
  const [devBossWaveTrigger, setDevBossWaveTrigger] = useState(0);

  const isCoopActive = Boolean(coopSnapshot.session);

  const toastTimerRef = useRef<number>(0);
  const autoFullscreenTriedRef = useRef<boolean>(false);
  const bootFxAppliedRef = useRef<boolean>(false);
  const modeRef = useRef<SpaceGameMode>(mode);
  const escHoldTimerRef = useRef<number>(0);
  const escHoldTriggeredRef = useRef<boolean>(false);
  const coopClientRef = useRef<SpaceCoopClient | null>(null);
  const saveRef = useRef<SpaceSaveState | null>(save);
  saveRef.current = save;
  const coopSnapshotRef = useRef<CoopClientSnapshot>(coopSnapshot);
  coopSnapshotRef.current = coopSnapshot;
  const remoteAlliesRef = useRef<Map<string, AllyShipStatePacket>>(new Map());
  const incomingCombatEventsRef = useRef<SharedWorldEvent[]>([]);
  const lastAlliesSummarySyncRef = useRef<number>(0);
  const lastSnapshotBroadcastAtRef = useRef<number>(0);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const notify = useCallback(
    (msg: string, durationMs = 4500, tone: 'info' | 'error' = 'info') => {
      setToast({ message: msg, tone });
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
    },
    [],
  );

  // Однократный запуск таймера начального уведомления и звука прилёта (без повторного чтения URL!)
  useEffect(() => {
    if (bootFxAppliedRef.current) return;
    bootFxAppliedRef.current = true;
    if (INITIAL_BOOT.initialToast) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        INITIAL_BOOT.initialToast.durationMs,
      );
    }
    if (INITIAL_BOOT.initialSound === 'build') {
      spaceAudio.playBuildStage();
    } else if (INITIAL_BOOT.initialSound === 'victory') {
      spaceAudio.playVictory();
    } else if (INITIAL_BOOT.initialSound === 'click') {
      spaceAudio.playClick();
    }
  }, []);

  const cycleHudVisibility = useCallback(() => {
    setHudVisibility((prev) =>
      prev === 'full' ? 'minimal' : prev === 'minimal' ? 'clean' : 'full',
    );
  }, []);

  const checkNativeFullscreen = useCallback((): boolean => {
    if (typeof window === 'undefined') return false;
    return isNativeBrowserFullscreen(
      window.innerWidth,
      window.innerHeight,
      window.screen?.width ?? 0,
      window.screen?.height ?? 0,
    );
  }, []);

  const lockEscapeKey = useCallback(() => {
    const kb = (
      navigator as Navigator & {
        keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
      }
    ).keyboard;
    kb?.lock?.(['Escape']).catch(() => {});
  }, []);

  const unlockEscapeKey = useCallback(() => {
    const kb = (
      navigator as Navigator & {
        keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
      }
    ).keyboard;
    try {
      kb?.unlock?.();
    } catch {
      // ignore unsupported unlock
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      unlockEscapeKey();
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (checkNativeFullscreen()) {
      notify('Полный экран уже открыт через F11 — нажмите F11 для выхода.', 3200);
      return;
    }
    document.documentElement
      .requestFullscreen?.()
      .then(() => lockEscapeKey())
      .catch(() => {});
  }, [checkNativeFullscreen, lockEscapeKey, unlockEscapeKey, notify]);

  // Синхронизация состояния полноэкранного режима (DOM Fullscreen + нативный F11 + Keyboard Lock)
  useEffect(() => {
    const syncFullscreen = () => {
      const hasDomFs = Boolean(document.fullscreenElement);
      if (hasDomFs) {
        lockEscapeKey();
      } else {
        unlockEscapeKey();
        window.clearTimeout(escHoldTimerRef.current);
        escHoldTimerRef.current = 0;
        escHoldTriggeredRef.current = false;
        setEscHoldActive(false);
      }
      setIsFullscreen(hasDomFs || checkNativeFullscreen());
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    window.addEventListener('resize', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      window.removeEventListener('resize', syncFullscreen);
      unlockEscapeKey();
    };
  }, [checkNativeFullscreen, lockEscapeKey, unlockEscapeKey]);

  // Однократный мягкий автопереход в полноэкранный режим по первому клику/нажатию (пропускаем, если уже в F11!)
  useEffect(() => {
    if (screen !== 'playing' || autoFullscreenTriedRef.current) return;
    const onFirstInteraction = () => {
      if (autoFullscreenTriedRef.current) return;
      autoFullscreenTriedRef.current = true;
      if (!document.fullscreenElement && !checkNativeFullscreen()) {
        document.documentElement
          .requestFullscreen?.()
          .then(() => lockEscapeKey())
          .catch(() => {});
      }
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
    };
    window.addEventListener('pointerdown', onFirstInteraction, { passive: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
    };
  }, [screen, checkNativeFullscreen, lockEscapeKey]);

  // Автосохранение прогресса в localStorage
  useEffect(() => {
    if (save && screen === 'playing') {
      saveSpaceSave({ ...save, lastMode: mode });
      setHasExistingSave(true);
    }
  }, [save, mode, screen]);

  // Синхронизация document.body.dataset.state (в коопе мир никогда не переходит в paused)
  useEffect(() => {
    document.body.dataset.state =
      screen === 'title' ? 'title' : paused && !isCoopActive ? 'paused' : 'playing';
  }, [screen, paused, isCoopActive]);

  const shipStats = useMemo(() => {
    const active = save ?? createDefaultTestSave();
    return computeShipStats(active.shipConfig, active.stats);
  }, [save]);

  const maxFuel = useMemo(() => {
    if (!save) return getFuelTankCapacity(1);
    return getFuelTankCapacity(save.tech.fuelTankLevel);
  }, [save]);

  const currentPlanet = useMemo(() => {
    if (!save) return null;
    const found = findPlanetInGalaxy(save.galaxy, save.currentPlanetId);
    return found?.planet ?? save.galaxy[0]?.planets[0] ?? null;
  }, [save]);

  const currentSystem = useMemo(() => {
    if (!save) return null;
    return save.galaxy.find((s) => s.id === save.currentSystemId) ?? save.galaxy[0] ?? null;
  }, [save]);

  const coopLocationInfo = useMemo<CoopLocationInfo>(() => {
    if (mode === 'galaxy') {
      return {
        location: 'Галактика',
        ecoLocation: 'Галактика',
        mode,
        systemId: save?.currentSystemId,
      };
    }
    if (mode === 'ship_builder') {
      return {
        location: currentPlanet ? currentPlanet.name : 'Ангар',
        ecoLocation: currentPlanet ? currentPlanet.name : 'Ангар',
        mode,
        systemId: save?.currentSystemId,
        planetId: currentPlanet?.id,
      };
    }
    return {
      location: currentPlanet ? currentPlanet.name : 'Орбита',
      ecoLocation: currentPlanet ? currentPlanet.name : 'Галактика',
      mode,
      systemId: save?.currentSystemId,
      planetId: currentPlanet?.id,
    };
  }, [mode, currentPlanet, save?.currentSystemId]);

  const syncRemoteAlliesSummary = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastAlliesSummarySyncRef.current < 400) return;
    lastAlliesSummarySyncRef.current = now;
    const active: AllyShipStatePacket[] = [];
    for (const [pid, pkt] of remoteAlliesRef.current.entries()) {
      if (now - (pkt.ts ?? now) > 9500) {
        remoteAlliesRef.current.delete(pid);
      } else {
        active.push(pkt);
      }
    }
    setRemoteAlliesSummary(active);
  }, []);

  const broadcastWorldEvent = useCallback((event: SharedWorldEvent) => {
    const client = coopClientRef.current;
    const snap = coopSnapshotRef.current;
    if (!client || !snap.session) return;
    const isHostNow = snap.isHost;
    const curVer = saveRef.current?.worldVersion ?? 0;
    const payload: SharedWorldEvent = isHostNow
      ? { ...event, authoritative: true, worldVersion: curVer }
      : { ...event, authoritative: false };
    client.sendEvent(event.kind, payload as unknown as Record<string, unknown>);
  }, []);

  const handleEmitAllyState = useCallback(
    (packet: Omit<AllyShipStatePacket, 'peerId' | 'playerName'>) => {
      coopClientRef.current?.sendAllyState(packet);
    },
    [],
  );

  // Жизненный цикл MQTT кооп-клиента (автоподключение при наличии комнаты в URL или sessionStorage)
  useEffect(() => {
    const client = new SpaceCoopClient({
      onChange: (snap) => setCoopSnapshot(snap),
      onState: (msg) => {
        const parsed = parseAllyShipState(msg.payload, msg.peerId, msg.playerName);
        if (!parsed) return;
        const prev = remoteAlliesRef.current.get(parsed.peerId);
        const locationChanged =
          !prev ||
          prev.view !== parsed.view ||
          prev.systemId !== parsed.systemId ||
          prev.planetId !== parsed.planetId;
        remoteAlliesRef.current.set(parsed.peerId, { ...parsed, ts: Date.now() });
        syncRemoteAlliesSummary(locationChanged);
      },
      onPeerLeft: (peerId) => {
        if (remoteAlliesRef.current.delete(peerId)) {
          syncRemoteAlliesSummary(true);
        }
      },
      onPeerWorldVersion: (_peerId, peerWorldVersion) => {
        const localSave = saveRef.current;
        if (!localSave) return;
        const localVer = Math.max(0, Math.floor(Number(localSave.worldVersion ?? 0)));
        if (shouldBroadcastSnapshotToPeer(localVer, peerWorldVersion)) {
          const now = Date.now();
          if (now - lastSnapshotBroadcastAtRef.current >= 1400) {
            lastSnapshotBroadcastAtRef.current = now;
            const snapshot = extractSharedWorldSnapshot(localSave);
            client.sendSnapshot(snapshot as unknown as Record<string, unknown>);
          }
        }
      },
      onSnapshot: (msg) => {
        const incoming = msg.payload as unknown as Partial<SharedWorldSnapshot>;
        setSave((prev) => {
          if (!prev) return prev;
          const res = applySharedWorldSnapshot(prev, incoming);
          if (!res.applied) return prev;
          saveSpaceSave({ ...res.nextSave, lastMode: modeRef.current });
          return res.nextSave;
        });
      },
      onEvent: (msg) => {
        const ev = msg.payload as unknown as SharedWorldEvent;
        if (!ev || typeof ev.kind !== 'string') return;

        // Кооперативные боевые события (урон/оглушение кораблей, турелей, волны) передаём в 3D-сцену
        if (
          ev.kind === 'enemy_ship_damage' ||
          ev.kind === 'wave_sync' ||
          (ev.kind === 'turret_damage' && (ev.stunDurationSec || ev.provoked))
        ) {
          incomingCombatEventsRef.current.push(ev);
          if (incomingCombatEventsRef.current.length > 48) {
            incomingCombatEventsRef.current.splice(0, incomingCombatEventsRef.current.length - 48);
          }
        }

        if (ev.kind === 'enemy_ship_damage' || ev.kind === 'wave_sync') {
          return;
        }

        const isHostNow = client.getSnapshot().isHost;
        setSave((prev) => {
          if (!prev) return prev;
          const forcedVer = ev.authoritative ? ev.worldVersion : undefined;
          const { nextSave, changed } = applySharedWorldEvent(prev, ev, forcedVer);
          if (!changed) return prev;
          if (isHostNow && !ev.authoritative) {
            const authEvent: SharedWorldEvent = {
              ...ev,
              authoritative: true,
              worldVersion: nextSave.worldVersion,
            };
            client.sendEvent(ev.kind, authEvent as unknown as Record<string, unknown>);
          }
          return nextSave;
        });
      },
    });
    coopClientRef.current = client;
    client.setWorldVersion(INITIAL_BOOT.save.worldVersion ?? 0);
    client.setShipColor(INITIAL_BOOT.save.shipConfig.primaryColor || '#48BFE3');

    if (INITIAL_BOOT.initialCoopSession) {
      const initPlanet = findPlanetInGalaxy(
        INITIAL_BOOT.save.galaxy,
        INITIAL_BOOT.save.currentPlanetId,
      )?.planet;
      client.reconnectSession(INITIAL_BOOT.initialCoopSession, {
        location:
          INITIAL_BOOT.initialMode === 'galaxy'
            ? 'Галактика'
            : initPlanet?.name || 'Орбита',
        ecoLocation:
          INITIAL_BOOT.initialMode === 'galaxy'
            ? 'Галактика'
            : initPlanet?.name || 'Галактика',
        mode: INITIAL_BOOT.initialMode,
        systemId: INITIAL_BOOT.save.currentSystemId,
        planetId: INITIAL_BOOT.save.currentPlanetId,
      });
    } else {
      setCoopSnapshot(client.getSnapshot());
    }

    return () => {
      client.destroy();
      if (coopClientRef.current === client) {
        coopClientRef.current = null;
      }
    };
    // Инициализируем ровно один раз на монтировании (локация обновляется отдельным эффектом)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Обновление текущей локации, цвета корабля и worldVersion пилота в presence-топике
  useEffect(() => {
    coopClientRef.current?.updateLocation(coopLocationInfo);
  }, [coopLocationInfo]);

  useEffect(() => {
    if (!save) return;
    coopClientRef.current?.setWorldVersion(save.worldVersion ?? 0);
    coopClientRef.current?.setShipColor(save.shipConfig.primaryColor || '#48BFE3');
  }, [save?.worldVersion, save?.shipConfig.primaryColor, save]);

  const handleCreateCoopRoom = useCallback(
    (pilotName: string) => {
      const client = coopClientRef.current;
      if (!client) return;
      const session = client.createRoom(pilotName, coopLocationInfo);
      notify(`Кооп-комната ${session.roomCode} создана! Поделитесь кодом с друзьями.`, 5000);
    },
    [coopLocationInfo, notify],
  );

  const handleJoinCoopRoom = useCallback(
    (roomCode: string, pilotName: string) => {
      const client = coopClientRef.current;
      if (!client) return;
      const session = client.joinRoom(roomCode, pilotName, coopLocationInfo, 'client');
      if (session) {
        notify(`Вход в кооп-комнату ${session.roomCode}…`, 4500);
      }
    },
    [coopLocationInfo, notify],
  );

  const handleLeaveCoopRoom = useCallback(() => {
    coopClientRef.current?.leaveRoom();
    remoteAlliesRef.current.clear();
    setRemoteAlliesSummary([]);
    notify('Вы вышли из кооп-комнаты (Соло-режим).', 4000);
  }, [notify]);

  // Медленная пассивная добыча ресурсов колониями игрока (1 тик/сек для живого таймера MM:SS, без паузы в коопе!)
  useEffect(() => {
    if (screen !== 'playing' || (paused && !isCoopActive)) return;
    const id = window.setInterval(() => {
      setSave((prev) => {
        if (!prev) return prev;
        const nextGalaxy = advanceGalaxyProduction(prev.galaxy, 1);
        if (nextGalaxy === prev.galaxy) return prev;
        return {
          ...prev,
          galaxy: nextGalaxy,
          lastProductionTickAt: Date.now(),
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [screen, paused, isCoopActive]);

  const startNewEmpire = useCallback(() => {
    spaceAudio.playBuildStage();
    const fresh = createDefaultTestSave();
    saveSpaceSave(fresh);
    setSave(fresh);
    setHasExistingSave(true);
    setMode('planet_flight');
    setScreen('playing');
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  const continueEmpire = useCallback(() => {
    spaceAudio.playClick();
    const loaded = loadSpaceSave() ?? save ?? createDefaultTestSave();
    saveSpaceSave(loaded);
    setSave(loaded);
    setMode(loaded.lastMode || 'planet_flight');
    setScreen('playing');
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [save]);

  const launchEmpireForCoop = useCallback(() => {
    if (hasExistingSave && titleCoopSaveChoice === 'continue') {
      continueEmpire();
    } else {
      startNewEmpire();
    }
  }, [hasExistingSave, titleCoopSaveChoice, continueEmpire, startNewEmpire]);

  const handleTitleCoopCreate = useCallback(() => {
    setTitleCoopError(null);
    launchEmpireForCoop();
    const client = coopClientRef.current;
    if (!client) return;
    const session = client.createRoom(titlePilotName, coopLocationInfo);
    notify(`Комната #${session.roomCode} создана! Поделитесь кодом с друзьями (2–4 игрока).`, 5000);
  }, [launchEmpireForCoop, titlePilotName, coopLocationInfo, notify]);

  const handleTitleCoopJoin = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const code = normalizeRoomCode(titleRoomCode);
      if (!isValidRoomCode(code)) {
        setTitleCoopError('Введите 2-значный код комнаты (от 10 до 99).');
        return;
      }
      setTitleCoopError(null);
      launchEmpireForCoop();
      const client = coopClientRef.current;
      if (!client) return;
      const session = client.joinRoom(code, titlePilotName, coopLocationInfo, 'client');
      if (session) {
        notify(`Вход в комнату #${session.roomCode}…`, 4500);
      }
    },
    [titleRoomCode, launchEmpireForCoop, titlePilotName, coopLocationInfo, notify],
  );

  // Короткое нажатие Esc: закрывает открытую модалку или переключает меню
  const handleShortEscape = useCallback(() => {
    if (missionResultModal) {
      setMissionResultModal(null);
    } else if (showCoopPanel) {
      setShowCoopPanel(false);
    } else if (showDnaModal) {
      setShowDnaModal(false);
    } else if (showShopModal) {
      setShowShopModal(false);
    } else if (diplomacyFactionId !== undefined) {
      setDiplomacyFactionId(undefined);
    } else {
      setPaused((p) => !p);
    }
  }, [missionResultModal, showCoopPanel, showDnaModal, showShopModal, diplomacyFactionId]);

  // Глобальные горячие клавиши:
  // - В DOM fullscreen удержание Esc 1.0 сек выходит из полного экрана, а короткое нажатие закрывает модалку / Паузу
  // - В окне и нативном F11 Esc сразу закрывает модалку / Паузу
  // - P (Пауза), H (переключение HUD full/minimal/clean)
  useEffect(() => {
    const clearEscHold = () => {
      if (escHoldTimerRef.current) {
        window.clearTimeout(escHoldTimerRef.current);
        escHoldTimerRef.current = 0;
      }
      setEscHoldActive(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (screen === 'title') {
        if (titleMode === 'solo' && (e.code === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          if (hasExistingSave) continueEmpire();
          else startNewEmpire();
        }
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (e.repeat) return;
        if (document.fullscreenElement) {
          escHoldTriggeredRef.current = false;
          setEscHoldActive(true);
          window.clearTimeout(escHoldTimerRef.current);
          escHoldTimerRef.current = window.setTimeout(() => {
            escHoldTimerRef.current = 0;
            escHoldTriggeredRef.current = true;
            setEscHoldActive(false);
            unlockEscapeKey();
            document.exitFullscreen?.().catch(() => {});
          }, ESC_HOLD_EXIT_MS);
        } else {
          handleShortEscape();
        }
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        cycleHudVisibility();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      const hadActiveHold = escHoldTimerRef.current !== 0;
      clearEscHold();
      if (hadActiveHold && !escHoldTriggeredRef.current && screen === 'playing') {
        handleShortEscape();
      }
      escHoldTriggeredRef.current = false;
    };

    const onWindowBlur = () => {
      clearEscHold();
      escHoldTriggeredRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      clearEscHold();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    screen,
    hasExistingSave,
    continueEmpire,
    startNewEmpire,
    titleMode,
    handleShortEscape,
    unlockEscapeKey,
    cycleHudVisibility,
  ]);

  // ============================================================================
  // Игровые обработчики (Экономика, Баки, Ракеты, Термо/Атмо-пушки, Дипломатия, Бой)
  // ============================================================================

  const handleChangeShipConfig = useCallback((nextConfig: ShipConfig) => {
    setSave((prev) => {
      if (!prev) return prev;
      const nextStats = computeShipStats(nextConfig, prev.stats);
      return {
        ...prev,
        shipConfig: nextConfig,
        shipHullHp: Math.min(nextStats.shield, Math.max(prev.shipHullHp, nextStats.shield)),
        shipShield: Math.min(nextStats.shield, Math.max(prev.shipShield, nextStats.shield)),
      };
    });
  }, []);

  const handleUnlockShipModule = useCallback(
    (category: ShipModuleCategory, option: ShipModuleOption): boolean => {
      if (!save) return false;
      const price = getShipPartBuyPrice(category, option);
      const key = makeModuleUnlockKey(category, option.id);
      if (price <= 0 || save.unlockedModules.includes(key)) return true;

      if (save.money < price) {
        notify(`Нужно ✦ ${price} для покупки «${option.name}»`);
        return false;
      }

      setSave((prev) => {
        if (!prev) return prev;
        if (prev.unlockedModules.includes(key) || prev.money < price) return prev;
        const nextMoney = Math.max(0, Math.round(prev.money - price));
        const nextSave: SpaceSaveState = {
          ...prev,
          money: nextMoney,
          credits: nextMoney,
          unlockedModules: [...prev.unlockedModules, key],
        };
        saveSpaceSave(nextSave);
        return nextSave;
      });
      notify(`Куплена деталь «${option.name}» (−✦ ${price})`);
      return true;
    },
    [save, notify],
  );

  const handleConvertDna = useCallback(
    (requestedDna: number) => {
      setSave((prev) => {
        if (!prev) return prev;
        const res = convertStage2DnaToMoney(prev.stage2DnaReserve, prev.money, requestedDna);
        if (res.convertedDna <= 0) {
          notify(`Для обмена нужно минимум ${DNA_PER_MONEY} ДНК (${DNA_PER_MONEY} ДНК = 1 Деньги).`);
          return prev;
        }
        notify(`Обменено ${res.convertedDna} ДНК → +${res.moneyGained} Денег!`);
        return {
          ...prev,
          stage2DnaReserve: res.nextDnaReserve,
          dnaPoints: res.nextDnaReserve,
          money: res.nextMoney,
          credits: res.nextMoney,
        };
      });
    },
    [notify],
  );

  const handleBuyConsumable = useCallback(
    (id: ShopConsumableId) => {
      const def = SHOP_CONSUMABLES.find((c) => c.id === id);
      if (!def) return;
      setSave((prev) => {
        if (!prev) return prev;
        const paid = spendCost(prev.money, prev.resources, def.cost);
        if (!paid) {
          notify('Недостаточно Денег или планетарных ресурсов.');
          return prev;
        }
        const inv = { ...prev.inventory };
        if (id === 'missiles_5' || id === 'missiles_10') {
          inv.missilesCount = (inv.missilesCount || 0) + def.grantAmount;
        } else if (id === 'thermo_30' || id === 'thermo_60') {
          inv.thermoSeconds = (inv.thermoSeconds || 0) + def.grantAmount;
        } else if (id === 'atmo_30' || id === 'atmo_60') {
          inv.atmoSeconds = (inv.atmoSeconds || 0) + def.grantAmount;
        } else if (id === 'colony_kit') {
          inv.colonyKits = (inv.colonyKits || 0) + def.grantAmount;
        }
        notify(`Куплено: ${def.name}!`);
        return {
          ...prev,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          inventory: inv,
        };
      });
    },
    [notify],
  );

  const handleUpgradeLaser = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.laserLevel >= 5) return prev;
      const nextSpec = LASER_LEVELS[prev.tech.laserLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения лазеров.');
        return prev;
      }
      notify(`Установлены ${nextSpec.name} (Ур.${nextSpec.level}/5)!`);
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        tech: { ...prev.tech, laserLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeBooster = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.boosterLevel >= 5) return prev;
      const nextSpec = BOOSTER_LEVELS[prev.tech.boosterLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения ускорителей.');
        return prev;
      }
      notify(`Установлены ${nextSpec.name} (Ур.${nextSpec.level}/5)!`);
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        tech: { ...prev.tech, boosterLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeFuelTank = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.fuelTankLevel >= 4) return prev;
      const nextSpec = FUEL_TANK_LEVELS[prev.tech.fuelTankLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения топливного бака.');
        return prev;
      }
      notify(`Установлен ${nextSpec.name}: объём бака ${nextSpec.capacity} топл.!`);
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        shipEnergy: nextSpec.capacity,
        tech: { ...prev.tech, fuelTankLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeMissile = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.missileLevel >= 4) return prev;
      const nextSpec = MISSILE_LEVELS[prev.tech.missileLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения ракетных подов.');
        return prev;
      }
      notify(`Установлены ${nextSpec.name} (урон ${nextSpec.damage}, сплеш ${nextSpec.blastRadius}м)!`);
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        tech: { ...prev.tech, missileLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeThermoGun = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.thermoGunLevel >= 4) return prev;
      const nextSpec = THERMO_GUN_LEVELS[prev.tech.thermoGunLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для Термо-пушки.');
        return prev;
      }
      const bonusSec = nextSpec.starterSecondsOnBuy || 0;
      notify(
        `Установлена ${nextSpec.name}!${bonusSec > 0 ? ` (+${bonusSec}с топлива луча в комплекте)` : ''}`,
      );
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        inventory: {
          ...prev.inventory,
          thermoSeconds: (prev.inventory.thermoSeconds || 0) + bonusSec,
        },
        tech: { ...prev.tech, thermoGunLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeAtmoGun = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.tech.atmoGunLevel >= 4) return prev;
      const nextSpec = ATMO_GUN_LEVELS[prev.tech.atmoGunLevel + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для Атмо-пушки.');
        return prev;
      }
      const bonusSec = nextSpec.starterSecondsOnBuy || 0;
      notify(
        `Установлен ${nextSpec.name}!${bonusSec > 0 ? ` (+${bonusSec}с топлива луча в комплекте)` : ''}`,
      );
      return {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        inventory: {
          ...prev.inventory,
          atmoSeconds: (prev.inventory.atmoSeconds || 0) + bonusSec,
        },
        tech: { ...prev.tech, atmoGunLevel: nextSpec.level },
      };
    });
  }, [notify]);

  const handleUpgradeCrewBay = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const curLvl = Math.max(1, Math.min(4, prev.tech.crewBayLevel ?? 1));
      if (isCoopActive && getEffectiveCrewCapacity(curLvl, true) >= 3) {
        notify('Лимит коопа: до 3 бойцов в отряде.');
        return prev;
      }
      if (curLvl >= 4) return prev;
      const nextSpec = CREW_BAY_LEVELS[curLvl + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения Десантного отсека.');
        return prev;
      }
      const nextEffectiveCap = getEffectiveCrewCapacity(nextSpec.level, isCoopActive);
      notify(
        `Установлен ${nextSpec.name}: отряд до ${nextEffectiveCap} бойцов! Слетайте на родную планету, чтобы добрать бойцов.`,
        6000,
      );
      const nextState: SpaceSaveState = {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        shipConfig: { ...prev.shipConfig, crewBayLevel: nextSpec.level },
        tech: { ...prev.tech, crewBayLevel: nextSpec.level },
      };
      saveSpaceSave({ ...nextState, lastMode: modeRef.current });
      return nextState;
    });
  }, [isCoopActive, notify]);

  const handleUpgradeFoodBay = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const curLvl = Math.max(1, Math.min(3, prev.tech.foodBayLevel ?? 1));
      if (curLvl >= 3) return prev;
      const nextSpec = FOOD_BAY_LEVELS[curLvl + 1];
      if (!nextSpec?.upgradeCost) return prev;
      const paid = spendCost(prev.money, prev.resources, nextSpec.upgradeCost);
      if (!paid) {
        notify('Недостаточно Денег или ресурсов для улучшения Отсека припасов.');
        return prev;
      }
      notify(
        `Установлен ${nextSpec.name}: запас еды на высадку — ${nextSpec.charges}/3 порции!`,
        5500,
      );
      const nextState: SpaceSaveState = {
        ...prev,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        shipConfig: { ...prev.shipConfig, foodBayLevel: nextSpec.level },
        tech: { ...prev.tech, foodBayLevel: nextSpec.level },
      };
      saveSpaceSave({ ...nextState, lastMode: modeRef.current });
      return nextState;
    });
  }, [notify]);

  const handleSellOneRelic = useCallback(
    (relicName: string) => {
      setSave((prev) => {
        if (!prev) return prev;
        const res = sellOneRelic(prev.relics, relicName);
        if (res.soldCount <= 0) return prev;
        const nextMoney = prev.money + res.moneyGained;
        const nextState: SpaceSaveState = {
          ...prev,
          money: nextMoney,
          credits: nextMoney,
          relics: res.nextRelics,
        };
        saveSpaceSave({ ...nextState, lastMode: modeRef.current });
        notify(`Продано: ${relicName} (+${res.moneyGained} ✦)`);
        return nextState;
      });
    },
    [notify],
  );

  const handleSellDuplicateRelics = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const res = sellDuplicateRelics(prev.relics);
      if (res.soldCount <= 0) return prev;
      const nextMoney = prev.money + res.moneyGained;
      const nextState: SpaceSaveState = {
        ...prev,
        money: nextMoney,
        credits: nextMoney,
        relics: res.nextRelics,
      };
      saveSpaceSave({ ...nextState, lastMode: modeRef.current });
      notify(`Продано дублей: ${res.soldCount} шт. (+${res.moneyGained} ✦)`);
      return nextState;
    });
  }, [notify]);

  const handleSellAllRelics = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const res = sellAllRelics(prev.relics);
      if (res.soldCount <= 0) return prev;
      const nextMoney = prev.money + res.moneyGained;
      const nextState: SpaceSaveState = {
        ...prev,
        money: nextMoney,
        credits: nextMoney,
        relics: res.nextRelics,
      };
      saveSpaceSave({ ...nextState, lastMode: modeRef.current });
      notify(`Проданы все реликвии: ${res.soldCount} шт. (+${res.moneyGained} ✦)`);
      return nextState;
    });
  }, [notify]);

  const handleConsumeBeamSeconds = useCallback((kind: 'thermo' | 'atmo', seconds: number) => {
    if (seconds <= 0) return;
    setSave((prev) => {
      if (!prev) return prev;
      if (kind === 'thermo') {
        return {
          ...prev,
          inventory: {
            ...prev.inventory,
            thermoSeconds: Math.max(0, Number(((prev.inventory.thermoSeconds || 0) - seconds).toFixed(2))),
          },
        };
      }
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          atmoSeconds: Math.max(0, Number(((prev.inventory.atmoSeconds || 0) - seconds).toFixed(2))),
        },
      };
    });
  }, []);

  const handleConsumeMissile = useCallback((): boolean => {
    if (!save || (save.inventory.missilesCount || 0) <= 0) return false;
    setSave((prev) =>
      prev && (prev.inventory.missilesCount || 0) > 0
        ? {
            ...prev,
            inventory: { ...prev.inventory, missilesCount: prev.inventory.missilesCount - 1 },
          }
        : prev,
    );
    return true;
  }, [save]);

  const handleConsumeColonyKit = useCallback((): boolean => {
    if (!save || save.inventory.colonyKits <= 0) return false;
    setSave((prev) =>
      prev && prev.inventory.colonyKits > 0
        ? {
            ...prev,
            inventory: { ...prev.inventory, colonyKits: prev.inventory.colonyKits - 1 },
          }
        : prev,
    );
    return true;
  }, [save]);

  const handleUpdateCurrentPlanet = useCallback((updater: (p: PlanetData) => PlanetData) => {
    setSave((prev) => {
      if (!prev) return prev;
      const nextGalaxy = prev.galaxy.map((sys) => {
        if (sys.id !== prev.currentSystemId) return sys;
        return {
          ...sys,
          planets: sys.planets.map((pl) => (pl.id === prev.currentPlanetId ? updater(pl) : pl)),
        };
      });
      return {
        ...prev,
        worldVersion: (prev.worldVersion ?? 0) + 1,
        galaxy: nextGalaxy,
      };
    });
  }, []);

  const handleHarvestCurrentPlanet = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const found = findPlanetInGalaxy(prev.galaxy, prev.currentPlanetId);
      if (!found || found.planet.owner !== 'player') {
        notify('Сбор ресурсов доступен только на планетах с вашими колониями.');
        return prev;
      }
      const { nextPlanet, amount, resourceType } = harvestPlanetStorage(found.planet);
      if (amount <= 0) {
        notify('Склад колонии пока пуст — дождитесь завершения цикла добычи.');
        return prev;
      }
      const meta = RESOURCE_META[resourceType];
      notify(`Собрано +${amount} «${meta.name}» со склада «${found.planet.name}»!`);
      const nextGalaxy = prev.galaxy.map((sys) =>
        sys.id === found.system.id
          ? {
              ...sys,
              planets: sys.planets.map((pl) => (pl.id === found.planet.id ? nextPlanet : pl)),
            }
          : sys,
      );
      return {
        ...prev,
        galaxy: nextGalaxy,
        resources: addResources(prev.resources, { [resourceType]: amount }),
      };
    });
  }, [notify]);

  const handleUpgradeColony = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const found = findPlanetInGalaxy(prev.galaxy, prev.currentPlanetId);
      if (!found || found.planet.owner !== 'player' || found.planet.colonyCount <= 0) return prev;
      const curLvl = Math.max(1, Math.min(4, found.planet.colonyLevel || 1));
      const costInfo = getColonyUpgradeCost(curLvl);
      if (!costInfo) {
        notify('Колония уже достигла максимального 4-го уровня!');
        return prev;
      }
      const paid = spendCost(prev.money, prev.resources, costInfo);
      if (!paid) {
        const resParts = (Object.keys(costInfo.resources) as Array<keyof typeof RESOURCE_META>)
          .filter((k) => (costInfo.resources[k] || 0) > 0)
          .map((k) => `${costInfo.resources[k]} «${RESOURCE_META[k].shortName}»`);
        const resStr = resParts.length > 0 ? ` и ${resParts.join(', ')}` : '';
        notify(`Для улучшения колонии до Ур.${curLvl + 1} нужно ${costInfo.money} Д.${resStr}.`);
        return prev;
      }
      const nextLvl = curLvl + 1;
      const nextCap = Math.round(found.planet.storageCap + 6);
      const nextVer = (prev.worldVersion ?? 0) + 1;
      notify(
        `Колония на «${found.planet.name}» улучшена до Ур.${nextLvl}/4! Добыча ускорена, склад расширен.`,
      );
      const nextGalaxy = prev.galaxy.map((sys) =>
        sys.id === found.system.id
          ? {
              ...sys,
              planets: sys.planets.map((pl) =>
                pl.id === found.planet.id
                  ? {
                      ...pl,
                      colonyLevel: nextLvl,
                      storageCap: nextCap,
                    }
                  : pl,
              ),
            }
          : sys,
      );
      broadcastWorldEvent({
        kind: 'colony_upgrade',
        systemId: found.system.id,
        planetId: found.planet.id,
        colonyLevel: nextLvl,
        storageCap: nextCap,
        worldVersion: nextVer,
      });
      return {
        ...prev,
        worldVersion: nextVer,
        money: paid.nextMoney,
        credits: paid.nextMoney,
        resources: paid.nextResources,
        galaxy: nextGalaxy,
      };
    });
  }, [notify, broadcastWorldEvent]);

  const handleRefuelAtColony = useCallback(() => {
    setSave((prev) => {
      if (!prev) return prev;
      const cap = getFuelTankCapacity(prev.tech.fuelTankLevel);
      if (prev.shipEnergy >= cap - 0.5) return prev;
      notify(`Топливный бак полностью заправлен на своей колонии (${cap}/${cap})!`);
      return { ...prev, shipEnergy: cap };
    });
  }, [notify]);

  const handleRefuelAtFaction = useCallback(
    (factionId: SpaceFactionId) => {
      const race = FACTION_CATALOG[factionId];
      setSave((prev) => {
        if (!prev) return prev;
        const rel = prev.factionRelations[factionId] ?? 'neutral';
        const cap = getFuelTankCapacity(prev.tech.fuelTankLevel);
        const missing = Math.max(0, cap - prev.shipEnergy);
        const price = getRefuelCost(missing, rel);
        if (price === null) {
          notify(`«${race.name}» отказывает в дозаправке во время войны!`);
          return prev;
        }
        if (missing < 1) {
          notify('Бак уже полон!');
          return prev;
        }
        if (prev.money < price) {
          notify(`Недостаточно Денег для дозаправки (нужно ${price} Д.).`);
          return prev;
        }
        const nextMoney = prev.money - price;
        notify(`Дозаправка у «${race.shortName}»: бак полон (${cap}/${cap}) за ${price} Д.!`);
        return {
          ...prev,
          money: nextMoney,
          credits: nextMoney,
          shipEnergy: cap,
        };
      });
    },
    [notify],
  );

  // Захват планеты после уничтожения Главной Цитадели
  const handleCapturePlanet = useCallback(() => {
    spaceAudio.playVictory();
    setSave((prev) => {
      if (!prev) return prev;
      const found = findPlanetInGalaxy(prev.galaxy, prev.currentPlanetId);
      if (!found) return prev;
      const pName = found.planet.name;
      const resType = found.planet.resourceType;
      const nextMoney = prev.money + 750;
      const nextGalaxy = prev.galaxy.map((sys) => {
        if (sys.id !== found.system.id) return sys;
        const updatedPlanets = sys.planets.map((pl) =>
          pl.id === found.planet.id
            ? {
                ...pl,
                owner: 'player' as const,
                conquered: true,
                factionId: null,
                colonyCount: Math.max(1, pl.colonyCount),
                colonyLevel: Math.max(1, pl.colonyLevel || 1),
                lastCollectAt: Date.now(),
                pois: pl.pois.map((poi) =>
                  poi.kind === 'enemy_base'
                    ? { ...poi, kind: 'colony' as const, cleared: true, hp: 260, maxHp: 260, name: `Цитадель «${pl.name}»` }
                    : poi,
                ),
              }
            : pl,
        );
        const stillEnemy = updatedPlanets.some((pl) => pl.factionId !== null && pl.owner !== 'player');
        return {
          ...sys,
          owner: stillEnemy ? sys.owner : ('player' as const),
          factionId: stillEnemy ? sys.factionId : null,
          planets: updatedPlanets,
        };
      });
      const nextVer = (prev.worldVersion ?? 0) + 1;
      const progressed = grantShipProgress(
        {
          ...prev,
          worldVersion: nextVer,
          money: nextMoney,
          credits: nextMoney,
          resources: addResources(prev.resources, { [resType]: 5 }),
          galaxy: nextGalaxy,
        },
        240,
        45,
      );
      broadcastWorldEvent({
        kind: 'planet_capture',
        systemId: found.system.id,
        planetId: found.planet.id,
        empireName: `Империя ${prev.species}`,
        worldVersion: nextVer,
      });
      notify(
        `ПЛАНЕТА «${pName}» ЗАХВАЧЕНА! (+✦ 750, +5 ${RESOURCE_META[resType].shortName}, +240 XP)`,
        6500,
      );
      return progressed.nextSave;
    });
  }, [notify, broadcastWorldEvent]);

  const handleKillEnemyReward = useCallback(
    (shipClass: EnemyShipClass, name: string, planetResource: ResourceType) => {
      setSave((prev) => {
        if (!prev) return prev;
        if (shipClass === 'boss') {
          const nextMoney = prev.money + 1150;
          const progressed = grantShipProgress(
            {
              ...prev,
              money: nextMoney,
              credits: nextMoney,
              resources: addResources(prev.resources, { [planetResource]: 6, purple: 3 }),
            },
            280,
            55,
          );
          notify(
            `БОСС «${name}» УНИЧТОЖЕН! (+✦ 1150, +6 ${RESOURCE_META[planetResource].shortName}, +3 Квант, +280 XP)`,
            6000,
          );
          return progressed.nextSave;
        }
        if (shipClass === 'cruiser') {
          const nextMoney = prev.money + 420;
          const progressed = grantShipProgress(
            {
              ...prev,
              money: nextMoney,
              credits: nextMoney,
              resources: addResources(prev.resources, { [planetResource]: 3, blue: 1 }),
            },
            130,
            25,
          );
          notify(
            `Сбит крейсер «${name}»! (+✦ 420, +3 ${RESOURCE_META[planetResource].shortName}, +130 XP)`,
          );
          return progressed.nextSave;
        }
        const nextMoney = prev.money + 190;
        const progressed = grantShipProgress(
          {
            ...prev,
            money: nextMoney,
            credits: nextMoney,
            resources: addResources(prev.resources, { [planetResource]: 1 }),
          },
          65,
          10,
        );
        notify(`Сбит «${name}»! (+190 Д., +1 ${RESOURCE_META[planetResource].shortName})`);
        return progressed.nextSave;
      });
    },
    [notify],
  );

  // Дипломатия (действует сразу на всю расу во всех системах галактики)
  const handleTriggerRaceWar = useCallback(
    (factionId: SpaceFactionId) => {
      setSave((prev) => {
        if (!prev || prev.factionRelations[factionId] === 'war') return prev;
        const race = FACTION_CATALOG[factionId];
        const nextRels = setFactionRelation(prev.factionRelations, factionId, 'war');
        const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
        const nextVer = (prev.worldVersion ?? 0) + 1;
        broadcastWorldEvent({
          kind: 'diplomacy_change',
          factionId,
          relation: 'war',
          worldVersion: nextVer,
        });
        notify(`Внимание! «${race.name}» объявила вам ВОЙНУ во всех своих системах!`, 6000);
        return { ...prev, worldVersion: nextVer, factionRelations: nextRels, galaxy: nextGalaxy };
      });
    },
    [notify, broadcastWorldEvent],
  );

  const handleMakeAlliance = useCallback(
    (factionId: SpaceFactionId) => {
      const race = FACTION_CATALOG[factionId];
      setSave((prev) => {
        if (!prev) return prev;
        const paid = spendCost(prev.money, prev.resources, race.allianceCost);
        if (!paid) {
          notify(`Недостаточно Денег или ресурсов для союза с «${race.name}».`);
          return prev;
        }
        const nextRels = setFactionRelation(prev.factionRelations, factionId, 'allied');
        const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
        const nextVer = (prev.worldVersion ?? 0) + 1;
        broadcastWorldEvent({
          kind: 'diplomacy_change',
          factionId,
          relation: 'allied',
          worldVersion: nextVer,
        });
        notify(`Заключён СОЮЗ с «${race.name}»! Все их системы теперь дружественны.`, 5500);
        return {
          ...prev,
          worldVersion: nextVer,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          factionRelations: nextRels,
          galaxy: nextGalaxy,
        };
      });
    },
    [notify, broadcastWorldEvent],
  );

  const handlePayTruce = useCallback(
    (factionId: SpaceFactionId) => {
      const race = FACTION_CATALOG[factionId];
      setSave((prev) => {
        if (!prev) return prev;
        const paid = spendCost(prev.money, prev.resources, race.truceCost);
        if (!paid) {
          notify(`Недостаточно Денег или ресурсов для перемирия с «${race.name}».`);
          return prev;
        }
        const nextRels = setFactionRelation(prev.factionRelations, factionId, 'neutral');
        const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
        const nextVer = (prev.worldVersion ?? 0) + 1;
        broadcastWorldEvent({
          kind: 'diplomacy_change',
          factionId,
          relation: 'neutral',
          worldVersion: nextVer,
        });
        notify(`Перемирие с «${race.name}»! Их флоты прекратили огонь во всех системах.`, 5500);
        return {
          ...prev,
          worldVersion: nextVer,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          factionRelations: nextRels,
          galaxy: nextGalaxy,
        };
      });
    },
    [notify, broadcastWorldEvent],
  );

  const handleSellResource = useCallback(
    (factionId: SpaceFactionId, resourceType: ResourceType, amount: number) => {
      const race = FACTION_CATALOG[factionId];
      const meta = RESOURCE_META[resourceType];
      setSave((prev) => {
        if (!prev || prev.factionRelations[factionId] === 'war') return prev;
        const available = prev.resources[resourceType] || 0;
        const qty = Math.min(available, Math.max(0, Math.floor(amount)));
        if (qty <= 0) return prev;
        const earned = Math.round(meta.sellPrice * race.tradeMultiplier) * qty;
        const nextMoney = prev.money + earned;
        notify(`Продано ${qty} «${meta.shortName}» (${race.shortName}) → +${earned} Денег!`);
        return {
          ...prev,
          money: nextMoney,
          credits: nextMoney,
          resources: { ...prev.resources, [resourceType]: available - qty },
        };
      });
    },
    [notify],
  );

  const handleFreeRepair = useCallback(
    (factionId: SpaceFactionId) => {
      const race = FACTION_CATALOG[factionId];
      setSave((prev) => {
        if (!prev || prev.factionRelations[factionId] !== 'allied') return prev;
        const st = computeShipStats(prev.shipConfig, prev.stats);
        notify(`Союзные верфи «${race.name}» бесплатно восстановили корпус и щиты до 100%!`);
        return { ...prev, shipHullHp: st.shield, shipShield: st.shield };
      });
    },
    [notify],
  );

  const handleSyncShipVitals = useCallback((hullHp: number, shield: number) => {
    setSave((prev) =>
      prev ? { ...prev, shipHullHp: Math.max(0, hullHp), shipShield: Math.max(0, shield) } : prev,
    );
  }, []);

  const handleSyncFuel = useCallback((fuel: number) => {
    setSave((prev) => {
      if (!prev) return prev;
      const cap = getFuelTankCapacity(prev.tech.fuelTankLevel);
      const clamped = Math.max(0, Math.min(cap, fuel));
      if (Math.abs(prev.shipEnergy - clamped) < 0.25) return prev;
      return { ...prev, shipEnergy: clamped };
    });
  }, []);

  const handleAddCargo = useCallback((item: Omit<CargoItem, 'id' | 'count'>) => {
    setSave((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.cargo.findIndex(
        (c) =>
          c.kind === item.kind &&
          c.name === item.name &&
          (c.speciesType ?? '') === (item.speciesType ?? ''),
      );
      if (existingIdx >= 0) {
        const nextCargo = prev.cargo.map((c, idx) =>
          idx === existingIdx ? { ...c, count: c.count + 1 } : c,
        );
        return { ...prev, cargo: nextCargo };
      }
      return {
        ...prev,
        cargo: [
          ...prev.cargo,
          {
            ...item,
            id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            count: 1,
          },
        ],
      };
    });
  }, []);

  const handleConsumeCargo = useCallback(
    (cargoId?: string): CargoItem | null => {
      if (!save) return null;
      const isDeployable = (c: CargoItem) =>
        (c.kind === 'flora' || c.kind === 'creature' || c.kind === 'native') && c.count > 0;
      const target =
        (cargoId
          ? save.cargo.find((c) => c.id === cargoId && isDeployable(c))
          : save.cargo.find((c) => isDeployable(c))) ?? null;
      if (!target) return null;

      setSave((prev) => {
        if (!prev) return prev;
        const nextCargo = prev.cargo
          .map((c) => (c.id === target.id ? { ...c, count: c.count - 1 } : c))
          .filter((c) => c.count > 0);
        return { ...prev, cargo: nextCargo };
      });
      return target;
    },
    [save],
  );

  const handleAddMoney = useCallback((amount: number) => {
    setSave((prev) => {
      if (!prev) return prev;
      const nextMoney = prev.money + Math.round(amount);
      return { ...prev, money: nextMoney, credits: nextMoney };
    });
  }, []);

  const handleAddResource = useCallback((type: ResourceType, amount: number) => {
    setSave((prev) =>
      prev ? { ...prev, resources: addResources(prev.resources, { [type]: amount }) } : prev,
    );
  }, []);

  const handleSpendEnergy = useCallback((amount: number) => {
    setSave((prev) =>
      prev ? { ...prev, shipEnergy: Math.max(0, prev.shipEnergy - amount) } : prev,
    );
  }, []);

  const handleAddRelic = useCallback((relicName: string) => {
    setSave((prev) => (prev ? { ...prev, relics: [...prev.relics, relicName] } : prev));
  }, []);

  const handleGrantShipXp = useCallback(
    (xp: number, bonusBuildPts = 0) => {
      setSave((prev) => {
        if (!prev) return prev;
        const { nextSave, leveledUp } = grantShipProgress(prev, xp, bonusBuildPts);
        if (leveledUp) {
          spaceAudio.playVictory();
          notify(`Новый уровень корабля: Ур.${nextSave.shipLevel}!`);
        }
        return nextSave;
      });
    },
    [notify],
  );

  const handleWarpToSystem = useCallback(
    (systemId: string, energyCost: number) => {
      setSave((prev) => {
        if (!prev) return prev;
        const sys = prev.galaxy.find((s) => s.id === systemId);
        if (!sys) return prev;
        notify(`Варп-прыжок завершён: система «${sys.name}» (−${energyCost} топл.)!`);
        return {
          ...prev,
          currentSystemId: sys.id,
          currentPlanetId: sys.planets[0]?.id ?? prev.currentPlanetId,
          shipEnergy: Math.max(0, prev.shipEnergy - energyCost),
        };
      });
    },
    [notify],
  );

  const handleDescendToPlanet = useCallback((systemId: string, planetId: string) => {
    setSave((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        currentSystemId: systemId,
        currentPlanetId: planetId,
      };
    });
    setMode('planet_flight');
  }, []);

  // Мост высадки в Игру 2/4 (#mission=): приключение или визит на Родную базу (mode: 'home_visit')
  const handleTriggerStage2Landing = useCallback(() => {
    if (!save || !currentPlanet) return;
    const cooldownSec = getPlanetQuestCooldownRemainingSec(currentPlanet);
    if (!currentPlanet.isHomeworld && cooldownSec > 0) {
      notify(`Повторная высадка на «${currentPlanet.name}» через ${formatCountdownMMSS(cooldownSec)}.`);
      return;
    }
    const savedState: SpaceSaveState = { ...save, lastMode: 'planet_flight' };
    saveSpaceSave(savedState);

    if (coopSnapshot.session) {
      // Уведомляем оставшихся в Сайте 3 пилотов, чтобы хост мгновенно перешёл дальше (sessionStorage сохраняем!)
      coopClientRef.current?.notifyTransitionAway();
    }

    const origin = window.location.origin;
    const returnUrl = origin;
    const mission = currentPlanet.isHomeworld
      ? buildHomeVisitMission(savedState, currentPlanet, returnUrl, coopSnapshot.session)
      : buildAdventureMission(savedState, currentPlanet, returnUrl, coopSnapshot.session);
    const targetUrl = buildStage2MissionUrl(mission, origin);

    window.location.assign(targetUrl);
  }, [save, currentPlanet, coopSnapshot.session, notify]);

  // ============================================================================
  // Dev-инструменты
  // ============================================================================
  const handleDevAddCredits = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) => {
      if (!prev) return prev;
      const nextMoney = prev.money + 5000;
      return { ...prev, money: nextMoney, credits: nextMoney };
    });
    notify('Dev: начислено +5000 Денег.');
  }, [notify]);

  const handleDevAddAllResources = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) =>
      prev
        ? {
            ...prev,
            resources: addResources(prev.resources, { red: 20, blue: 20, green: 20, purple: 20 }),
          }
        : prev,
    );
    notify('Dev: начислено +20 всех 4 планетарных ресурсов.');
  }, [notify]);

  const handleDevAddDnaReserve = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) => {
      if (!prev) return prev;
      const nextDna = prev.stage2DnaReserve + 500;
      return { ...prev, stage2DnaReserve: nextDna, dnaPoints: nextDna };
    });
    notify(`Dev: начислено +500 ДНК в запас (${DNA_PER_MONEY} ДНК = 1 Деньги).`);
  }, [notify]);

  const handleDevResetAllWars = useCallback(() => {
    spaceAudio.playVictory();
    setSave((prev) => {
      if (!prev) return prev;
      const nextRels = resetAllWarsToNeutral(prev.factionRelations);
      const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
      const nextVer = (prev.worldVersion ?? 0) + 1;
      broadcastWorldEvent({ kind: 'diplomacy_change', resetAllWars: true, worldVersion: nextVer });
      return { ...prev, worldVersion: nextVer, factionRelations: nextRels, galaxy: nextGalaxy };
    });
    notify('Dev: все войны сброшены до нейтралитета со всеми расами!');
  }, [notify, broadcastWorldEvent]);

  const handleDevRaisePlanetT = useCallback(() => {
    spaceAudio.playVictory();
    handleUpdateCurrentPlanet((prev) => {
      const targetT = Math.min(3, prev.tScore + 1) as 0 | 1 | 2 | 3;
      const distForT = targetT === 3 ? 0.08 : targetT === 2 ? 0.36 : 0.65;
      const nextFlora = Math.min(3, Math.max(prev.floraSlots, targetT));
      const nextCreature = Math.min(3, Math.max(prev.creatureSlots, targetT));
      const nextT = computePlanetTScore(distForT, distForT * 0.5, nextFlora, nextCreature);
      broadcastWorldEvent({
        kind: 'planet_terraform',
        systemId: prev.systemId,
        planetId: prev.id,
        temperature: distForT,
        atmosphere: distForT * 0.5,
        tScore: nextT,
        floraSlots: nextFlora,
        creatureSlots: nextCreature,
      });
      return {
        ...prev,
        temperature: distForT,
        atmosphere: distForT * 0.5,
        floraSlots: nextFlora,
        creatureSlots: nextCreature,
        tScore: nextT,
      };
    });
    notify('Dev: био-уровень текущей планеты повышен!');
  }, [handleUpdateCurrentPlanet, broadcastWorldEvent, notify]);

  const handleDevUpgradeShip = useCallback(() => {
    spaceAudio.playVictory();
    setSave((prev) => {
      if (!prev) return prev;
      const nextLevel = (prev.shipLevel || 1) + 1;
      const nextBonus = (prev.shipBuildBonusPoints || 0) + 75;
      notify(`Dev: Корабль Ур.${nextLevel}!`);
      return {
        ...prev,
        shipLevel: nextLevel,
        shipBuildBonusPoints: nextBonus,
      };
    });
  }, [notify]);

  const handleDevSpawnBossWave = useCallback(() => {
    spaceAudio.playLaser();
    setSave((prev) => {
      if (!prev) return prev;
      const cur = findPlanetInGalaxy(prev.galaxy, prev.currentPlanetId);
      const curHasHostileFaction =
        cur?.planet.factionId && prev.factionRelations[cur.planet.factionId] === 'war';
      if (curHasHostileFaction) {
        return prev;
      }
      const zarkSys = prev.galaxy.find((s) => s.factionId === 'zark');
      const zarkPlanet = zarkSys?.planets.find((p) => p.factionId === 'zark') ?? zarkSys?.planets[0];
      if (!zarkSys || !zarkPlanet) return prev;
      const nextRels = setFactionRelation(prev.factionRelations, 'zark', 'war');
      const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
      return {
        ...prev,
        factionRelations: nextRels,
        galaxy: nextGalaxy,
        currentSystemId: zarkSys.id,
        currentPlanetId: zarkPlanet.id,
      };
    });
    setMode('planet_flight');
    setDevBossWaveTrigger((c) => c + 1);
    notify('ВНИМАНИЕ! Зафиксирован варп-сигнал БОСС-ФЛАГМАНА с эскортом крейсеров!', 5500);
  }, [notify]);

  const handleDevResetQuestCooldowns = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) => {
      if (!prev) return prev;
      const nextGalaxy = prev.galaxy.map((sys) => ({
        ...sys,
        planets: sys.planets.map((pl) =>
          pl.questCooldownUntil ? { ...pl, questCooldownUntil: undefined } : pl,
        ),
      }));
      return { ...prev, galaxy: nextGalaxy };
    });
    notify('Dev: КД высадок на все планеты сброшен!');
  }, [notify]);

  const handleDevTestVictoryReturn = useCallback(() => {
    if (!save || !currentPlanet) return;
    const mockRes = createMockVictoryResult(save, currentPlanet);
    const { nextSave, applied, planetName } = applyAdventureResultToSave(save, mockRes);
    if (applied) {
      spaceAudio.playVictory();
      saveSpaceSave(nextSave);
      setSave(nextSave);
      setMode('planet_flight');
      setMissionResultModal({ result: mockRes, planetName });
    }
  }, [save, currentPlanet]);

  const handleResetEmpire = useCallback(() => {
    clearSpaceSave();
    const fresh = createDefaultTestSave();
    saveSpaceSave(fresh);
    setSave(fresh);
    setMode('planet_flight');
    notify('Создана новая космическая империя.');
  }, [notify]);

  if (!save || !currentPlanet) return null;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0B141D]">
      {screen === 'title' ? (
        <>
          <TitleOrbitScene planet={currentPlanet} shipConfig={save.shipConfig} tech={save.tech} />

          <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-6 md:p-10 bg-gradient-to-b from-[#091522]/75 via-transparent to-[#091522]/85">
            <div className="flex flex-col items-center text-center pt-4 md:pt-8">
              <svg
                viewBox="0 0 560 112"
                className="w-full max-w-[520px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                role="img"
                aria-label="Эволюция: Космическая Эра — Этап 3"
              >
                <defs>
                  <linearGradient id="plaqueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1E3548" stopOpacity="0.96" />
                    <stop offset="100%" stopColor="#10202E" stopOpacity="0.96" />
                  </linearGradient>
                </defs>
                <path
                  d="M28 14 L532 14 L548 56 L532 98 L28 98 L12 56 Z"
                  fill="url(#plaqueGrad)"
                  stroke="#48BFE3"
                  strokeWidth="2.5"
                />
                <path
                  d="M42 24 L518 24 M42 88 L518 88"
                  stroke="#F5C242"
                  strokeOpacity="0.45"
                  strokeWidth="1.2"
                />
                <text
                  x="280"
                  y="42"
                  textAnchor="middle"
                  fill="#8ECAE6"
                  fontFamily="Exo 2, sans-serif"
                  fontSize="13"
                  fontWeight="700"
                  letterSpacing="4"
                >
                  ЭТАП 3 · ЭКОСИСТЕМА «БЕРЕГ И СТАЯ»
                </text>
                <text
                  x="280"
                  y="77"
                  textAnchor="middle"
                  fill="#F5C242"
                  fontFamily="Exo 2, sans-serif"
                  fontSize="31"
                  fontWeight="800"
                  letterSpacing="1.5"
                >
                  КОСМИЧЕСКАЯ ЭРА
                </text>
              </svg>
            </div>

            <div className="flex flex-col items-center gap-3 pb-3">
              {/* Переключатель режимов в стиле Сайта 2: [ Одиночная ] | [ Кооператив (MQTT) ] */}
              <div
                role="tablist"
                aria-label="Режим игры"
                className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-2xl hud-panel-solid border border-[#48BFE3]/40 shadow-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={titleMode === 'solo'}
                  data-testid="title-mode-solo"
                  onClick={() => {
                    spaceAudio.playClick();
                    setTitleMode('solo');
                    setTitleCoopError(null);
                  }}
                  className={`px-4 py-2 rounded-xl font-display font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                    titleMode === 'solo'
                      ? 'bg-[#E87A30] text-white shadow'
                      : 'text-[#A9C4D8] hover:text-white hover:bg-[#192D3E]'
                  }`}
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>Одиночная</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={titleMode === 'coop'}
                  data-testid="title-mode-coop"
                  onClick={() => {
                    spaceAudio.playClick();
                    setTitleMode('coop');
                    setTitleCoopError(null);
                  }}
                  className={`px-4 py-2 rounded-xl font-display font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                    titleMode === 'coop'
                      ? 'bg-[#1D5C8A] border border-[#48BFE3]/70 text-white shadow'
                      : 'text-[#A9C4D8] hover:text-white hover:bg-[#192D3E]'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Кооператив (MQTT)</span>
                </button>
              </div>

              {titleMode === 'solo' ? (
                <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3">
                  {hasExistingSave && (
                    <button
                      type="button"
                      data-start="true"
                      onClick={continueEmpire}
                      className="flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#E87A30] hover:bg-[#F38C45] border-2 border-[#F5C242] text-white font-display font-extrabold text-base shadow-2xl transition-transform hover:scale-[1.02] cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>Продолжить экспедицию</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-start={hasExistingSave ? undefined : 'true'}
                    onClick={startNewEmpire}
                    className={`flex items-center gap-2.5 px-7 py-3.5 rounded-2xl font-display font-extrabold text-base shadow-2xl transition-transform hover:scale-[1.02] cursor-pointer ${
                      hasExistingSave
                        ? 'hud-panel-solid hover:border-[#F5C242] text-[#EAF4FA]'
                        : 'bg-[#E87A30] hover:bg-[#F38C45] border-2 border-[#F5C242] text-white'
                    }`}
                  >
                    <Rocket className="w-5 h-5" />
                    <span>Новая космическая империя</span>
                  </button>
                </div>
              ) : (
                <div
                  data-testid="title-coop-card"
                  className="pointer-events-auto w-full max-w-[430px] hud-panel-solid rounded-2xl p-4 border border-[#48BFE3]/50 shadow-2xl space-y-3"
                >
                  {/* Выбор сейва для входа в комнату (если сохранение есть) */}
                  {hasExistingSave && (
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#48BFE3]/20">
                      <span className="text-[11px] font-semibold text-[#9AB6CA] inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#48BFE3]" />
                        <span>Империя:</span>
                      </span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[#0D1A26] border border-[#48BFE3]/25">
                        <button
                          type="button"
                          data-testid="title-coop-save-continue"
                          onClick={() => {
                            spaceAudio.playClick();
                            setTitleCoopSaveChoice('continue');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold transition-colors cursor-pointer ${
                            titleCoopSaveChoice === 'continue'
                              ? 'bg-[#1D4B43] text-[#89F0B0] border border-[#4ADE80]/50'
                              : 'text-[#8DAAC0] hover:text-white'
                          }`}
                        >
                          Продолжить сохранение
                        </button>
                        <button
                          type="button"
                          data-testid="title-coop-save-new"
                          onClick={() => {
                            spaceAudio.playClick();
                            setTitleCoopSaveChoice('new');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold transition-colors cursor-pointer ${
                            titleCoopSaveChoice === 'new'
                              ? 'bg-[#2A2212] text-[#F5C242] border border-[#F5C242]/50'
                              : 'text-[#8DAAC0] hover:text-white'
                          }`}
                        >
                          Новая империя
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Имя пилота */}
                  <div className="space-y-1">
                    <label
                      htmlFor="title-coop-pilot-name"
                      className="block text-xs font-semibold text-[#A9C4D8]"
                    >
                      Ваше имя в комнате (2–4 игрока)
                    </label>
                    <input
                      id="title-coop-pilot-name"
                      data-testid="title-coop-name-input"
                      type="text"
                      maxLength={20}
                      value={titlePilotName}
                      onChange={(e) => setTitlePilotName(e.target.value)}
                      placeholder="Пилот"
                      className="w-full px-3 py-2 rounded-xl bg-[#0C1823] border border-[#48BFE3]/40 focus:border-[#F5C242] focus:outline-none text-sm font-semibold text-[#EAF4FA]"
                    />
                  </div>

                  {/* Оранжевая кнопка «Создать комнату (10–99)» с бейджем «Хост» */}
                  <button
                    type="button"
                    data-testid="title-coop-create-btn"
                    onClick={handleTitleCoopCreate}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border-2 border-[#F5C242] text-white font-display font-extrabold text-sm flex items-center justify-between gap-2 shadow-lg transition-transform hover:scale-[1.01] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <PlusCircle className="w-4 h-4 shrink-0" />
                      <span>Создать комнату (10–99)</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#2A1708]/70 border border-[#F5C242]/70 text-[11px] font-bold text-[#FDE68A]">
                      Хост
                    </span>
                  </button>

                  {/* Строка «Войти по коду комнаты (10–99)» */}
                  <div className="space-y-1 pt-0.5">
                    <div className="text-xs font-semibold text-[#A9C4D8]">
                      Войти по коду комнаты (10–99)
                    </div>
                    <form onSubmit={handleTitleCoopJoin} className="flex items-center gap-2">
                      <input
                        data-testid="title-coop-code-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={titleRoomCode}
                        onChange={(e) => {
                          setTitleRoomCode(normalizeRoomCode(e.target.value));
                          if (titleCoopError) setTitleCoopError(null);
                        }}
                        placeholder="10–99"
                        aria-label="Код комнаты (10–99)"
                        className="w-24 px-3 py-2 rounded-xl bg-[#0C1823] border border-[#48BFE3]/45 focus:border-[#48BFE3] focus:outline-none text-center text-sm font-mono font-extrabold tracking-widest text-[#EAF4FA]"
                      />
                      <button
                        type="submit"
                        data-testid="title-coop-join-btn"
                        className="flex-1 py-2 px-4 rounded-xl bg-[#1D5C8A] hover:bg-[#2574AE] border border-[#48BFE3]/80 text-white font-display font-bold text-sm shadow transition-colors cursor-pointer"
                      >
                        Войти в комнату
                      </button>
                    </form>
                  </div>

                  {titleCoopError && (
                    <div
                      data-testid="title-coop-error"
                      className="text-xs font-semibold text-[#FCA5A5] bg-[#3B151A]/85 border border-[#EF4444]/50 rounded-xl px-3 py-1.5"
                    >
                      {titleCoopError}
                    </div>
                  )}
                </div>
              )}

              <div className="pointer-events-auto flex items-center gap-4 text-xs text-[#9AB6CA]">
                <a
                  href={STAGE2_HOME_URL}
                  className="inline-flex items-center gap-1.5 hover:text-[#48BFE3] transition-colors font-medium"
                >
                  <span>← Родная планета (Этап 2)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <span aria-hidden="true">·</span>
                <span>WASD полёт · Space ↑ / Z ↓ · Shift форсаж · [R] ракеты · [H] режим HUD</span>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {mode === 'ship_builder' && (
            <ShipBuilder
              appearance={save.appearance}
              heroStats={save.stats}
              shipLevel={save.shipLevel}
              shipXp={save.shipXp}
              shipConfig={save.shipConfig}
              money={save.money}
              stage2DnaReserve={save.stage2DnaReserve}
              inventory={save.inventory}
              tech={save.tech}
              squadCount={save.squad.length}
              isCoopActive={isCoopActive}
              unlockedModules={save.unlockedModules}
              onChangeShipConfig={handleChangeShipConfig}
              onUnlockModule={handleUnlockShipModule}
              onOpenDnaConverter={() => setShowDnaModal(true)}
              onOpenShop={() => setShowShopModal(true)}
              onLaunchToSpace={() => setMode('planet_flight')}
            />
          )}

          {mode === 'planet_flight' && (
            <PlanetFlightScene
              planet={currentPlanet}
              shipConfig={save.shipConfig}
              shipStats={shipStats}
              money={save.money}
              shipHullHp={save.shipHullHp}
              shipShield={save.shipShield}
              shipEnergy={save.shipEnergy}
              maxFuel={maxFuel}
              cargo={save.cargo}
              inventory={save.inventory}
              tech={save.tech}
              squadCount={save.squad.length}
              isCoopActive={isCoopActive}
              remoteAlliesRef={remoteAlliesRef}
              incomingCombatEventsRef={incomingCombatEventsRef}
              onEmitAllyState={handleEmitAllyState}
              onEmitWorldEvent={broadcastWorldEvent}
              factionRelations={save.factionRelations}
              hudVisibility={hudVisibility}
              onUpdatePlanet={handleUpdateCurrentPlanet}
              onAddCargo={handleAddCargo}
              onConsumeCargo={handleConsumeCargo}
              onAddMoney={handleAddMoney}
              onAddResource={handleAddResource}
              onSpendEnergy={handleSpendEnergy}
              onSyncFuel={handleSyncFuel}
              onConsumeBeamSeconds={handleConsumeBeamSeconds}
              onConsumeMissile={handleConsumeMissile}
              onConsumeColonyKit={handleConsumeColonyKit}
              onAddRelic={handleAddRelic}
              onGrantShipXp={handleGrantShipXp}
              onSyncShipVitals={handleSyncShipVitals}
              onTriggerRaceWar={handleTriggerRaceWar}
              onHarvestPlanet={handleHarvestCurrentPlanet}
              onUpgradeColony={handleUpgradeColony}
              onRefuelAtColony={handleRefuelAtColony}
              onCapturePlanet={handleCapturePlanet}
              onKillEnemyReward={handleKillEnemyReward}
              onOpenDiplomacy={(fid) => setDiplomacyFactionId(fid ?? currentSystem?.factionId ?? null)}
              onOpenShop={() => setShowShopModal(true)}
              onOpenGalaxy={() => setMode('galaxy')}
              onTriggerStage2Landing={handleTriggerStage2Landing}
              onNotify={notify}
              devBossWaveTrigger={devBossWaveTrigger}
            />
          )}

          {mode === 'galaxy' && (
            <GalaxyScene
              galaxy={save.galaxy}
              currentSystemId={save.currentSystemId}
              currentPlanetId={save.currentPlanetId}
              shipConfig={save.shipConfig}
              shipStats={shipStats}
              shipEnergy={save.shipEnergy}
              maxFuel={maxFuel}
              tech={save.tech}
              factionRelations={save.factionRelations}
              isCoopActive={isCoopActive}
              remoteAllies={remoteAlliesSummary}
              onEmitAllyState={handleEmitAllyState}
              onWarpToSystem={handleWarpToSystem}
              onDescendToPlanet={handleDescendToPlanet}
              onOpenDiplomacy={(fid) => setDiplomacyFactionId(fid ?? null)}
              onNotify={notify}
            />
          )}

          <SpaceHUD
            save={save}
            mode={mode}
            shipStats={shipStats}
            paused={paused}
            hudVisibility={hudVisibility}
            isFullscreen={isFullscreen}
            toast={toast && toast.tone === 'info' ? toast.message : null}
            missionResult={missionResultModal}
            coopSnapshot={coopSnapshot}
            showCoopPanel={showCoopPanel}
            defaultPilotName={save.playerName || save.species || 'Пилот'}
            onToggleCoopPanel={() => setShowCoopPanel((v) => !v)}
            onCreateCoopRoom={handleCreateCoopRoom}
            onJoinCoopRoom={handleJoinCoopRoom}
            onLeaveCoopRoom={handleLeaveCoopRoom}
            onChangeMode={setMode}
            onTogglePause={() => setPaused((p) => !p)}
            onCycleHudVisibility={cycleHudVisibility}
            onToggleFullscreen={toggleFullscreen}
            onCloseMissionResult={() => setMissionResultModal(null)}
            onOpenDnaConverter={() => setShowDnaModal(true)}
            onOpenDiplomacy={() =>
              setDiplomacyFactionId(currentPlanet.factionId ?? currentSystem?.factionId ?? null)
            }
            onOpenShop={() => setShowShopModal(true)}
            onSellOneRelic={handleSellOneRelic}
            onSellDuplicateRelics={handleSellDuplicateRelics}
            onSellAllRelics={handleSellAllRelics}
            onResetEmpire={handleResetEmpire}
            onReturnTitle={() => setScreen('title')}
            onDevAddCredits={handleDevAddCredits}
            onDevAddAllResources={handleDevAddAllResources}
            onDevAddDnaReserve={handleDevAddDnaReserve}
            onDevResetAllWars={handleDevResetAllWars}
            onDevRaisePlanetT={handleDevRaisePlanetT}
            onDevUpgradeShip={handleDevUpgradeShip}
            onDevSpawnBossWave={handleDevSpawnBossWave}
            onDevResetQuestCooldowns={handleDevResetQuestCooldowns}
            onDevTestVictoryReturn={handleDevTestVictoryReturn}
          />

          {/* Модалка обмена ДНК (строго 50 ДНК = 1 Деньги) */}
          {showDnaModal && (
            <DnaConverterModal
              dnaReserve={save.stage2DnaReserve}
              money={save.money}
              onConvertDna={handleConvertDna}
              onClose={() => setShowDnaModal(false)}
            />
          )}

          {/* Модалка дипломатии с 6 расами + дозаправка */}
          {diplomacyFactionId !== undefined && (
            <DiplomacyModal
              initialFactionId={diplomacyFactionId}
              galaxy={save.galaxy}
              factionRelations={save.factionRelations}
              money={save.money}
              resources={save.resources}
              fuelCurrent={save.shipEnergy}
              fuelMax={maxFuel}
              needsRepair={save.shipHullHp < shipStats.shield || save.shipShield < shipStats.shield}
              onMakeAlliance={handleMakeAlliance}
              onPayTruce={handlePayTruce}
              onDeclareWar={handleTriggerRaceWar}
              onSellResource={handleSellResource}
              onFreeRepair={handleFreeRepair}
              onRefuelAtFaction={handleRefuelAtFaction}
              onClose={() => setDiplomacyFactionId(undefined)}
            />
          )}

          {/* Модалка магазина «Снаряжение и Строения» */}
          {showShopModal && (
            <div
              className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Снаряжение и Строения"
            >
              <div
                data-testid="equipment-shop-modal"
                className="hud-panel-solid rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between px-5 py-3 border-b border-[#48BFE3]/30">
                  <h2 className="font-display font-bold text-lg text-[#EAF4FA]">
                    Снаряжение и Строения
                  </h2>
                  <button
                    type="button"
                    aria-label="Закрыть магазин"
                    onClick={() => setShowShopModal(false)}
                    className="p-1.5 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto">
                  <EquipmentShopPanel
                    money={save.money}
                    resources={save.resources}
                    inventory={save.inventory}
                    tech={save.tech}
                    isCoopActive={isCoopActive}
                    onBuyConsumable={handleBuyConsumable}
                    onUpgradeLaser={handleUpgradeLaser}
                    onUpgradeBooster={handleUpgradeBooster}
                    onUpgradeFuelTank={handleUpgradeFuelTank}
                    onUpgradeMissile={handleUpgradeMissile}
                    onUpgradeThermoGun={handleUpgradeThermoGun}
                    onUpgradeAtmoGun={handleUpgradeAtmoGun}
                    onUpgradeCrewBay={handleUpgradeCrewBay}
                    onUpgradeFoodBay={handleUpgradeFoodBay}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Индикатор удержания Esc (1 сек) для выхода из DOM-полноэкранного режима */}
      {escHoldActive && (
        <div
          data-testid="esc-hold-exit-indicator"
          className="pointer-events-none fixed top-5 left-1/2 -translate-x-1/2 z-[95] px-4"
        >
          <div className="rounded-xl bg-[#0D1B28]/92 border border-[#48BFE3]/60 px-4 py-2 text-xs font-semibold text-[#DCEEF8] shadow-xl">
            Удерживайте Esc 1 сек для выхода из полного экрана…
          </div>
        </div>
      )}

      {/* Красный тост ошибки синхронизации — виден на ЛЮБОМ экране (и на стартовом, и на орбите) */}
      {toast && toast.tone === 'error' && (
        <div
          data-testid="sync-error-toast"
          role="alert"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-[90] px-4 pointer-events-auto"
        >
          <div className="flex items-center gap-3 rounded-xl bg-[#3B1219]/95 border-2 border-[#EF4444] px-4 py-2.5 text-xs font-semibold text-[#FEE2E2] shadow-2xl max-w-[92vw]">
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Закрыть ошибку"
              onClick={() => setToast(null)}
              className="p-0.5 rounded hover:bg-[#7F1D1D]/70 text-[#FCA5A5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
