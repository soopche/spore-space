import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Rocket, Play, ExternalLink, X } from 'lucide-react';
import {
  AdventureToSpaceResult,
  CargoItem,
  PlanetData,
  SPACEPORT_STAGES,
  ShipConfig,
  ShipModuleOption,
  SpaceGameMode,
  SpaceSaveState,
  applyAdventureResultToSave,
  applyStage2PayloadToSave,
  computePlanetTScore,
  computeShipStats,
  findPlanetInGalaxy,
  getShipBuildBudget,
  grantShipProgress,
} from './core/spaceContract';
import { generateGalaxy } from './core/galaxyGenerator';
import {
  BOOSTER_LEVELS,
  LASER_LEVELS,
  RESOURCE_META,
  ResourceType,
  SHOP_CONSUMABLES,
  addResources,
  advanceGalaxyProduction,
  convertStage2DnaToMoney,
  getShipModuleUnlockCost,
  harvestPlanetStorage,
  makeModuleUnlockKey,
  spendCost,
} from './core/spaceEconomy';
import {
  FACTION_CATALOG,
  SpaceFactionId,
  resetAllWarsToNeutral,
  setFactionRelation,
  syncGalaxyOwnersWithRelations,
} from './core/spaceFactions';
import {
  STAGE2_URL,
  buildAdventureMission,
  buildHomeVisitMission,
  buildStage2MissionUrl,
  clearSpaceSave,
  clearUrlHash,
  createDefaultTestSave,
  createMockVictoryResult,
  loadSpaceSave,
  parseIncomingHash,
  saveSpaceSave,
} from './core/missionBridge';
import { SpaceportScene } from './components/SpaceportScene';
import { ShipBuilder } from './components/ShipBuilder';
import { PlanetFlightScene } from './components/PlanetFlightScene';
import { GalaxyScene } from './components/GalaxyScene';
import { SpaceHUD } from './components/SpaceHUD';
import { DnaConverterModal } from './components/DnaConverterModal';
import { DiplomacyModal } from './components/DiplomacyModal';
import { EquipmentShopPanel } from './components/EquipmentShopPanel';
import { spaceAudio } from './core/audioEngine';

type ScreenState = 'title' | 'playing';

export default function App() {
  const [save, setSave] = useState<SpaceSaveState | null>(null);
  const [hasExistingSave, setHasExistingSave] = useState(false);
  const [screen, setScreen] = useState<ScreenState>('title');
  const [mode, setMode] = useState<SpaceGameMode>('spaceport');
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showDnaModal, setShowDnaModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [diplomacyFactionId, setDiplomacyFactionId] = useState<SpaceFactionId | null | undefined>(
    undefined,
  );
  const [missionResultModal, setMissionResultModal] = useState<{
    result: AdventureToSpaceResult;
    planetName: string;
  } | null>(null);

  const toastTimerRef = useRef<number>(0);

  const notify = useCallback((msg: string, durationMs = 4500) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
  }, []);

  // Первичная инициализация: проверка #dna= / #result= / localStorage (с безопасной миграцией) / ?autostart=1
  useEffect(() => {
    const existing = loadSpaceSave();
    setHasExistingSave(Boolean(existing));
    const incoming = parseIncomingHash(window.location.hash);

    if (incoming.type === 'dna') {
      const galaxy = existing?.galaxy?.length
        ? existing.galaxy
        : generateGalaxy(incoming.payload.species);
      const imported = applyStage2PayloadToSave(incoming.payload, galaxy, existing);
      saveSpaceSave(imported);
      clearUrlHash();
      setSave(imported);
      setHasExistingSave(true);
      setMode('spaceport');
      setScreen('playing');
      notify(
        `Добро пожаловать в Космическую Эру, «${imported.species}»! Запас ДНК (${imported.stage2DnaReserve}) сохранён отдельно.`,
      );
      return;
    }

    if (incoming.type === 'result') {
      const baseSave = existing ?? createDefaultTestSave();
      const { nextSave, applied, planetName } = applyAdventureResultToSave(
        baseSave,
        incoming.result,
      );
      saveSpaceSave(nextSave);
      clearUrlHash();
      setSave(nextSave);
      setHasExistingSave(true);
      setMode('planet_flight');
      setScreen('playing');
      if (applied) {
        if (incoming.result.status === 'home_resupply') {
          spaceAudio.playBuildStage();
          notify('Экипаж и снаряжение обновлены на родной планете!', 6500);
        } else {
          spaceAudio.playVictory();
          setMissionResultModal({ result: incoming.result, planetName });
        }
      } else if (incoming.result.status === 'home_resupply') {
        notify('Обновление экипажа на родной планете уже применено.');
      } else {
        notify(`Награда за миссию на ${planetName} уже была начислена.`);
      }
      return;
    }

    if (incoming.type === 'error') {
      notify(incoming.message);
      clearUrlHash();
    }

    let previewSave = existing ?? createDefaultTestSave();
    // Начисляем пассивную добычу за время с последнего тика (до 5 мин оффлайн-бонуса)
    const elapsedSec = Math.min(
      300,
      Math.max(0, (Date.now() - (previewSave.lastProductionTickAt || Date.now())) / 1000),
    );
    if (elapsedSec > 5) {
      previewSave = {
        ...previewSave,
        galaxy: advanceGalaxyProduction(previewSave.galaxy, elapsedSec),
        lastProductionTickAt: Date.now(),
      };
    }
    setSave(previewSave);

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      saveSpaceSave(previewSave);
      setMode(previewSave.spaceportStage >= 3 ? previewSave.lastMode : 'spaceport');
      setScreen('playing');
    }
  }, [notify]);

  // Автосохранение прогресса в localStorage
  useEffect(() => {
    if (save && screen === 'playing') {
      saveSpaceSave({ ...save, lastMode: mode });
      setHasExistingSave(true);
    }
  }, [save, mode, screen]);

  // Синхронизация document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state =
      screen === 'title' ? 'title' : paused ? 'paused' : 'playing';
  }, [screen, paused]);

  const shipStats = useMemo(() => {
    const active = save ?? createDefaultTestSave();
    return computeShipStats(active.shipConfig, active.stats);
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

  // Регенерация энергии + пассивная добыча ресурсов колониями игрока каждые 2 секунды
  useEffect(() => {
    if (screen !== 'playing' || paused) return;
    const id = window.setInterval(() => {
      setSave((prev) => {
        if (!prev) return prev;
        const maxE = computeShipStats(prev.shipConfig, prev.stats).maxEnergy;
        const nextEnergy = Math.min(maxE, prev.shipEnergy + 6);
        const nextGalaxy = advanceGalaxyProduction(prev.galaxy, 2);
        if (nextEnergy === prev.shipEnergy && nextGalaxy === prev.galaxy) {
          return prev;
        }
        return {
          ...prev,
          shipEnergy: nextEnergy,
          galaxy: nextGalaxy,
          lastProductionTickAt: Date.now(),
        };
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [screen, paused]);

  const startNewEmpire = useCallback(() => {
    spaceAudio.playBuildStage();
    const fresh = createDefaultTestSave();
    saveSpaceSave(fresh);
    setSave(fresh);
    setHasExistingSave(true);
    setMode('spaceport');
    setScreen('playing');
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  const continueEmpire = useCallback(() => {
    spaceAudio.playClick();
    const loaded = loadSpaceSave() ?? save ?? createDefaultTestSave();
    saveSpaceSave(loaded);
    setSave(loaded);
    setMode(loaded.spaceportStage >= 3 ? loaded.lastMode : 'spaceport');
    setScreen('playing');
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [save]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (screen === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (hasExistingSave) continueEmpire();
          else startNewEmpire();
        }
      } else {
        if (e.code === 'Escape') {
          e.preventDefault();
          if (showDnaModal) {
            setShowDnaModal(false);
          } else if (showShopModal) {
            setShowShopModal(false);
          } else if (diplomacyFactionId !== undefined) {
            setDiplomacyFactionId(undefined);
          } else {
            setPaused((p) => !p);
          }
        } else if (e.code === 'KeyP') {
          e.preventDefault();
          setPaused((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    hasExistingSave,
    continueEmpire,
    startNewEmpire,
    showDnaModal,
    showShopModal,
    diplomacyFactionId,
  ]);

  // ============================================================================
  // Игровые обработчики (Космодром, Экономика, ДНК-обмен, Снаряжение, Дипломатия)
  // ============================================================================

  const handleBuildNextStage = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.spaceportStage >= 3) return prev;
      const nextDef = SPACEPORT_STAGES.find((s) => s.stage === prev.spaceportStage + 1);
      if (!nextDef || prev.money < nextDef.cost) return prev;
      const nextMoney = prev.money - nextDef.cost;
      notify(`Построено: «${nextDef.title}» (${nextDef.stage}/3)!`);
      return {
        ...prev,
        money: nextMoney,
        credits: nextMoney,
        spaceportStage: nextDef.stage,
      };
    });
  }, [notify]);

  const handleChangeShipConfig = useCallback((nextConfig: ShipConfig) => {
    setSave((prev) => {
      if (!prev) return prev;
      const nextStats = computeShipStats(nextConfig, prev.stats);
      return {
        ...prev,
        shipConfig: nextConfig,
        shipHullHp: Math.min(nextStats.shield, Math.max(prev.shipHullHp, nextStats.shield)),
        shipShield: Math.min(nextStats.shield, Math.max(prev.shipShield, nextStats.shield)),
        shipEnergy: Math.min(nextStats.maxEnergy, Math.max(prev.shipEnergy, nextStats.maxEnergy)),
      };
    });
  }, []);

  const handleUnlockShipModule = useCallback(
    (
      category: 'hull' | 'cockpit' | 'wings' | 'engine' | 'weapon' | 'accessory',
      option: ShipModuleOption,
    ): boolean => {
      if (!save) return false;
      const cost = getShipModuleUnlockCost(category, option);
      if (!cost) return true;
      const key = makeModuleUnlockKey(category, option.id);
      if (save.unlockedModules.includes(key)) return true;

      const paid = spendCost(save.money, save.resources, cost);
      if (!paid) {
        notify(`Недостаточно Денег или ресурсов для открытия «${option.name}»!`);
        return false;
      }

      setSave((prev) => {
        if (!prev) return prev;
        const p2 = spendCost(prev.money, prev.resources, cost);
        if (!p2) return prev;
        return {
          ...prev,
          money: p2.nextMoney,
          credits: p2.nextMoney,
          resources: p2.nextResources,
          unlockedModules: [...prev.unlockedModules, key],
        };
      });
      notify(`Открыт чертёж модуля: «${option.name}»!`);
      return true;
    },
    [save, notify],
  );

  const handleConvertDna = useCallback(
    (requestedDna: number) => {
      setSave((prev) => {
        if (!prev) return prev;
        const res = convertStage2DnaToMoney(prev.stage2DnaReserve, prev.money, requestedDna);
        if (res.convertedDna <= 0) return prev;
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
    (id: 'terra_pack' | 'colony_kit') => {
      const def = SHOP_CONSUMABLES.find((c) => c.id === id);
      if (!def) return;
      setSave((prev) => {
        if (!prev) return prev;
        const paid = spendCost(prev.money, prev.resources, def.cost);
        if (!paid) {
          notify('Недостаточно Денег или планетарных ресурсов.');
          return prev;
        }
        const nextInv =
          id === 'terra_pack'
            ? { ...prev.inventory, terraCharges: prev.inventory.terraCharges + def.grantAmount }
            : { ...prev.inventory, colonyKits: prev.inventory.colonyKits + def.grantAmount };
        notify(`Куплено: ${def.name}!`);
        return {
          ...prev,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          inventory: nextInv,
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

  const handleConsumeTerraCharge = useCallback((): boolean => {
    if (!save || save.inventory.terraCharges <= 0) return false;
    setSave((prev) =>
      prev && prev.inventory.terraCharges > 0
        ? {
            ...prev,
            inventory: { ...prev.inventory, terraCharges: prev.inventory.terraCharges - 1 },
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
      return { ...prev, galaxy: nextGalaxy };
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
        notify('Склад колонии пока пуст — подождите накопления добычи.');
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

  // Дипломатия (действует сразу на всю расу во всех системах галактики!)
  const handleTriggerRaceWar = useCallback(
    (factionId: SpaceFactionId) => {
      setSave((prev) => {
        if (!prev || prev.factionRelations[factionId] === 'war') return prev;
        const race = FACTION_CATALOG[factionId];
        const nextRels = setFactionRelation(prev.factionRelations, factionId, 'war');
        const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
        notify(
          `Внимание! «${race.name}» объявила вам ВОЙНУ во всех своих системах!`,
          6000,
        );
        return { ...prev, factionRelations: nextRels, galaxy: nextGalaxy };
      });
    },
    [notify],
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
        notify(`Заключён СОЮЗ с «${race.name}»! Все их системы теперь дружественны.`, 5500);
        return {
          ...prev,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          factionRelations: nextRels,
          galaxy: nextGalaxy,
        };
      });
    },
    [notify],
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
        notify(`Перемирие с «${race.name}»! Их флоты прекратили огонь во всех системах.`, 5500);
        return {
          ...prev,
          money: paid.nextMoney,
          credits: paid.nextMoney,
          resources: paid.nextResources,
          factionRelations: nextRels,
          galaxy: nextGalaxy,
        };
      });
    },
    [notify],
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

  const handleAddCargo = useCallback((item: Omit<CargoItem, 'id' | 'count'>) => {
    setSave((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.cargo.findIndex(
        (c) => c.kind === item.kind && c.name === item.name,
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
    (preferredKind?: 'flora' | 'creature'): CargoItem | null => {
      if (!save) return null;
      const target =
        (preferredKind
          ? save.cargo.find((c) => c.kind === preferredKind && c.count > 0)
          : save.cargo.find((c) => (c.kind === 'flora' || c.kind === 'creature') && c.count > 0)) ??
        null;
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
          const nextBudget = getShipBuildBudget(
            nextSave.shipLevel,
            nextSave.shipBuildBonusPoints,
          );
          notify(
            `Новый уровень корабля: Ур.${nextSave.shipLevel}! Бюджет сборки вырос до ${nextBudget} очк.`,
          );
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
        notify(`Варп-прыжок завершён: система «${sys.name}»!`);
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

  // Мост высадки в Игру 2 (#mission=): приключение или визит на Родную базу (mode: 'home_visit')
  const handleTriggerStage2Landing = useCallback(() => {
    if (!save || !currentPlanet) return;
    const savedState: SpaceSaveState = { ...save, lastMode: 'planet_flight' };
    saveSpaceSave(savedState);

    const origin = window.location.origin;
    const returnUrl = `${origin}${window.location.pathname}`;
    const mission = currentPlanet.isHomeworld
      ? buildHomeVisitMission(savedState, currentPlanet, returnUrl)
      : buildAdventureMission(savedState, currentPlanet, returnUrl);
    const targetUrl = buildStage2MissionUrl(mission, origin);

    window.location.assign(targetUrl);
  }, [save, currentPlanet]);

  // ============================================================================
  // Dev-инструменты (обновлены по ТЗ)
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
      const nextDna = prev.stage2DnaReserve + 100;
      return { ...prev, stage2DnaReserve: nextDna, dnaPoints: nextDna };
    });
    notify('Dev: начислено +100 ДНК в запас (Этап 2).');
  }, [notify]);

  const handleDevResetAllWars = useCallback(() => {
    spaceAudio.playVictory();
    setSave((prev) => {
      if (!prev) return prev;
      const nextRels = resetAllWarsToNeutral(prev.factionRelations);
      const nextGalaxy = syncGalaxyOwnersWithRelations(prev.galaxy, nextRels);
      return { ...prev, factionRelations: nextRels, galaxy: nextGalaxy };
    });
    notify('Dev: все войны сброшены до нейтралитета со всеми расами!');
  }, [notify]);

  const handleDevCompleteSpaceport = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) => (prev ? { ...prev, spaceportStage: 3 } : prev));
    notify('Dev: космодром полностью построен (3/3)!');
  }, [notify]);

  const handleDevRaisePlanetT = useCallback(() => {
    spaceAudio.playVictory();
    handleUpdateCurrentPlanet((prev) => {
      const targetT = Math.min(3, prev.tScore + 1) as 0 | 1 | 2 | 3;
      const distForT = targetT === 3 ? 0.08 : targetT === 2 ? 0.36 : 0.65;
      const nextFlora = Math.max(prev.floraSlots, targetT);
      const nextCreature = Math.max(prev.creatureSlots, targetT);
      return {
        ...prev,
        temperature: distForT,
        atmosphere: distForT * 0.5,
        floraSlots: Math.min(3, nextFlora),
        creatureSlots: Math.min(3, nextCreature),
        tScore: computePlanetTScore(
          distForT,
          distForT * 0.5,
          Math.min(3, nextFlora),
          Math.min(3, nextCreature),
        ),
      };
    });
    notify('Dev: био-уровень текущей планеты повышен!');
  }, [handleUpdateCurrentPlanet, notify]);

  const handleDevUpgradeShip = useCallback(() => {
    spaceAudio.playVictory();
    setSave((prev) => {
      if (!prev) return prev;
      const nextLevel = (prev.shipLevel || 1) + 1;
      const nextBonus = (prev.shipBuildBonusPoints || 0) + 75;
      const nextBudget = getShipBuildBudget(nextLevel, nextBonus);
      notify(`Dev: Корабль Ур.${nextLevel}! Бюджет сборки: ${nextBudget} очк.`);
      return {
        ...prev,
        shipLevel: nextLevel,
        shipBuildBonusPoints: nextBonus,
      };
    });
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
    setMode('spaceport');
    notify('Создана новая космическая империя.');
  }, [notify]);

  if (!save || !currentPlanet) return null;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0B141D]">
      {screen === 'title' ? (
        <>
          <SpaceportScene
            species={save.species}
            appearance={save.appearance}
            squad={save.squad}
            shipConfig={save.shipConfig}
            spaceportStage={3}
            credits={save.money}
            isTitleMode
            onBuildNextStage={handleBuildNextStage}
            onOpenShipBuilder={() => setMode('ship_builder')}
            onLaunchToSpace={() => setMode('planet_flight')}
          />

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

            <div className="flex flex-col items-center gap-3 pb-4">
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
                  <span>Новая космическая империя (тестовый старт)</span>
                </button>
              </div>

              <div className="pointer-events-auto flex items-center gap-4 text-xs text-[#9AB6CA]">
                <a
                  href={STAGE2_URL}
                  className="inline-flex items-center gap-1.5 hover:text-[#48BFE3] transition-colors font-medium"
                >
                  <span>← Родная планета (Этап 2)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <span aria-hidden="true">·</span>
                <span>WASD полёт/стрейф · Space ↑ / Z ↓ · Shift форсаж · Мышь 3D-прицел</span>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {mode === 'spaceport' && (
            <SpaceportScene
              species={save.species}
              appearance={save.appearance}
              squad={save.squad}
              shipConfig={save.shipConfig}
              spaceportStage={save.spaceportStage}
              credits={save.money}
              onBuildNextStage={handleBuildNextStage}
              onOpenShipBuilder={() => setMode('ship_builder')}
              onLaunchToSpace={() => setMode('planet_flight')}
            />
          )}

          {mode === 'ship_builder' && (
            <ShipBuilder
              species={save.species}
              appearance={save.appearance}
              heroLevel={save.heroLevel}
              heroStats={save.stats}
              shipLevel={save.shipLevel}
              shipXp={save.shipXp}
              shipBuildBonusPoints={save.shipBuildBonusPoints}
              shipConfig={save.shipConfig}
              money={save.money}
              stage2DnaReserve={save.stage2DnaReserve}
              resources={save.resources}
              inventory={save.inventory}
              tech={save.tech}
              unlockedModules={save.unlockedModules}
              onChangeShipConfig={handleChangeShipConfig}
              onUnlockModule={handleUnlockShipModule}
              onBuyConsumable={handleBuyConsumable}
              onUpgradeLaser={handleUpgradeLaser}
              onUpgradeBooster={handleUpgradeBooster}
              onOpenDnaConverter={() => setShowDnaModal(true)}
              onBackToSpaceport={() => setMode('spaceport')}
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
              cargo={save.cargo}
              inventory={save.inventory}
              tech={save.tech}
              factionRelations={save.factionRelations}
              onUpdatePlanet={handleUpdateCurrentPlanet}
              onAddCargo={handleAddCargo}
              onConsumeCargo={handleConsumeCargo}
              onAddMoney={handleAddMoney}
              onAddResource={handleAddResource}
              onSpendEnergy={handleSpendEnergy}
              onConsumeTerraCharge={handleConsumeTerraCharge}
              onConsumeColonyKit={handleConsumeColonyKit}
              onAddRelic={handleAddRelic}
              onGrantShipXp={handleGrantShipXp}
              onSyncShipVitals={handleSyncShipVitals}
              onTriggerRaceWar={handleTriggerRaceWar}
              onHarvestPlanet={handleHarvestCurrentPlanet}
              onOpenDiplomacy={(fid) => setDiplomacyFactionId(fid ?? currentSystem?.factionId ?? null)}
              onOpenShop={() => setShowShopModal(true)}
              onOpenGalaxy={() => setMode('galaxy')}
              onTriggerStage2Landing={handleTriggerStage2Landing}
              onNotify={notify}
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
              factionRelations={save.factionRelations}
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
            toast={toast}
            missionResult={missionResultModal}
            onChangeMode={setMode}
            onTogglePause={() => setPaused((p) => !p)}
            onCloseMissionResult={() => setMissionResultModal(null)}
            onOpenDnaConverter={() => setShowDnaModal(true)}
            onOpenDiplomacy={() =>
              setDiplomacyFactionId(currentPlanet.factionId ?? currentSystem?.factionId ?? null)
            }
            onOpenShop={() => setShowShopModal(true)}
            onResetEmpire={handleResetEmpire}
            onReturnTitle={() => setScreen('title')}
            onDevAddCredits={handleDevAddCredits}
            onDevAddAllResources={handleDevAddAllResources}
            onDevAddDnaReserve={handleDevAddDnaReserve}
            onDevResetAllWars={handleDevResetAllWars}
            onDevCompleteSpaceport={handleDevCompleteSpaceport}
            onDevRaisePlanetT={handleDevRaisePlanetT}
            onDevUpgradeShip={handleDevUpgradeShip}
            onDevTestVictoryReturn={handleDevTestVictoryReturn}
          />

          {/* Модалка обмена ДНК (1 ДНК = 50 Денег) */}
          {showDnaModal && (
            <DnaConverterModal
              dnaReserve={save.stage2DnaReserve}
              money={save.money}
              onConvertDna={handleConvertDna}
              onClose={() => setShowDnaModal(false)}
            />
          )}

          {/* Модалка дипломатии с 6 расами */}
          {diplomacyFactionId !== undefined && (
            <DiplomacyModal
              initialFactionId={diplomacyFactionId}
              galaxy={save.galaxy}
              factionRelations={save.factionRelations}
              money={save.money}
              resources={save.resources}
              needsRepair={save.shipHullHp < shipStats.shield || save.shipShield < shipStats.shield}
              onMakeAlliance={handleMakeAlliance}
              onPayTruce={handlePayTruce}
              onDeclareWar={handleTriggerRaceWar}
              onSellResource={handleSellResource}
              onFreeRepair={handleFreeRepair}
              onClose={() => setDiplomacyFactionId(undefined)}
            />
          )}

          {/* Модалка магазина «Снаряжение и Строения» (доступна прямо с орбиты и станции) */}
          {showShopModal && (
            <div
              className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Снаряжение и Строения"
            >
              <div className="hud-panel-solid rounded-2xl w-full max-w-lg max-h-[86vh] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#48BFE3]/30">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#EAF4FA]">
                      Снаряжение и Строения
                    </h2>
                    <p className="text-[11px] text-[#8DAAC0]">
                      Расходники, наборы колоний, лазеры и ускорители форсажа
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть магазин"
                    onClick={() => setShowShopModal(false)}
                    className="p-1.5 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-5 overflow-y-auto">
                  <EquipmentShopPanel
                    money={save.money}
                    resources={save.resources}
                    inventory={save.inventory}
                    tech={save.tech}
                    onBuyConsumable={handleBuyConsumable}
                    onUpgradeLaser={handleUpgradeLaser}
                    onUpgradeBooster={handleUpgradeBooster}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
