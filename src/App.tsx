import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Rocket, Play, ExternalLink } from 'lucide-react';
import {
  AdventureToSpaceResult,
  CargoItem,
  PlanetData,
  SPACEPORT_STAGES,
  ShipConfig,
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
import { spaceAudio } from './core/audioEngine';

type ScreenState = 'title' | 'playing';

export default function App() {
  const [save, setSave] = useState<SpaceSaveState | null>(null);
  const [hasExistingSave, setHasExistingSave] = useState(false);
  const [screen, setScreen] = useState<ScreenState>('title');
  const [mode, setMode] = useState<SpaceGameMode>('spaceport');
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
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

  // Первичная инициализация: проверка #dna= / #result= / localStorage / ?autostart=1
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
      notify(`Добро пожаловать в Космическую Эру, «${imported.species}»!`);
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

    const previewSave = existing ?? createDefaultTestSave();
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

  // Синхронизация document.body.dataset.state для игрового цикла и тестов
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

  // Мягкая регенерация энергии корабля раз в секунду
  useEffect(() => {
    if (screen !== 'playing' || paused) return;
    const id = window.setInterval(() => {
      setSave((prev) => {
        if (!prev) return prev;
        const maxE = computeShipStats(prev.shipConfig, prev.stats).maxEnergy;
        if (prev.shipEnergy >= maxE) return prev;
        return { ...prev, shipEnergy: Math.min(maxE, prev.shipEnergy + 3) };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [screen, paused]);

  // Глобальные горячие клавиши: Enter/Space на титульном экране, Escape/P пауза в игре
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
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setPaused((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, hasExistingSave, continueEmpire, startNewEmpire]);

  // ============================================================================
  // Игровые обработчики
  // ============================================================================

  const handleBuildNextStage = useCallback(() => {
    setSave((prev) => {
      if (!prev || prev.spaceportStage >= 3) return prev;
      const nextDef = SPACEPORT_STAGES.find((s) => s.stage === prev.spaceportStage + 1);
      if (!nextDef || prev.credits < nextDef.cost) return prev;
      notify(`Построено: «${nextDef.title}» (${nextDef.stage}/3)!`);
      return {
        ...prev,
        credits: prev.credits - nextDef.cost,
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
        shipEnergy: Math.min(nextStats.maxEnergy, Math.max(prev.shipEnergy, nextStats.maxEnergy)),
      };
    });
  }, []);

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

  const handleSpendCredits = useCallback(
    (amount: number): boolean => {
      if (!save || save.credits < amount) return false;
      setSave((prev) => (prev ? { ...prev, credits: prev.credits - amount } : prev));
      return true;
    },
    [save],
  );

  const handleAddCredits = useCallback((amount: number) => {
    setSave((prev) => (prev ? { ...prev, credits: prev.credits + amount } : prev));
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

  const handleDescendToPlanet = useCallback(
    (systemId: string, planetId: string) => {
      setSave((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          currentSystemId: systemId,
          currentPlanetId: planetId,
        };
      });
      setMode('planet_flight');
    },
    [],
  );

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
  // Dev-инструменты (свёрнуты в углу)
  // ============================================================================
  const handleDevAddCredits = useCallback(() => {
    spaceAudio.playBuildStage();
    setSave((prev) => (prev ? { ...prev, credits: prev.credits + 5000 } : prev));
    notify('Dev: начислено +5000 космо-кредитов.');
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
      {/* Живой 3D-фон титульного экрана или активной игровой сцены */}
      {screen === 'title' ? (
        <>
          <SpaceportScene
            species={save.species}
            appearance={save.appearance}
            squad={save.squad}
            shipConfig={save.shipConfig}
            spaceportStage={3}
            credits={save.credits}
            isTitleMode
            onBuildNextStage={handleBuildNextStage}
            onOpenShipBuilder={() => setMode('ship_builder')}
            onLaunchToSpace={() => setMode('planet_flight')}
          />

          {/* Титульный оверлей с чистым SVG-гербом и кнопкой старта (без SaaS-пилюль и blur-задержек) */}
          <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-6 md:p-10 bg-gradient-to-b from-[#091522]/75 via-transparent to-[#091522]/85">
            <div className="flex flex-col items-center text-center pt-4 md:pt-8">
              {/* Кастомная inline-SVG эмблема этапа 3 */}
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
                <span>WASD полёт · 1–7 инструменты · Мышь обзор · Enter старт</span>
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
              credits={save.credits}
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
              onChangeShipConfig={handleChangeShipConfig}
              onBackToSpaceport={() => setMode('spaceport')}
              onLaunchToSpace={() => setMode('planet_flight')}
            />
          )}

          {mode === 'planet_flight' && (
            <PlanetFlightScene
              planet={currentPlanet}
              shipConfig={save.shipConfig}
              shipStats={shipStats}
              credits={save.credits}
              shipEnergy={save.shipEnergy}
              cargo={save.cargo}
              onUpdatePlanet={handleUpdateCurrentPlanet}
              onAddCargo={handleAddCargo}
              onConsumeCargo={handleConsumeCargo}
              onSpendCredits={handleSpendCredits}
              onAddCredits={handleAddCredits}
              onSpendEnergy={handleSpendEnergy}
              onAddRelic={handleAddRelic}
              onGrantShipXp={handleGrantShipXp}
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
              onWarpToSystem={handleWarpToSystem}
              onDescendToPlanet={handleDescendToPlanet}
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
            onResetEmpire={handleResetEmpire}
            onReturnTitle={() => setScreen('title')}
            onDevAddCredits={handleDevAddCredits}
            onDevCompleteSpaceport={handleDevCompleteSpaceport}
            onDevRaisePlanetT={handleDevRaisePlanetT}
            onDevUpgradeShip={handleDevUpgradeShip}
            onDevTestVictoryReturn={handleDevTestVictoryReturn}
          />
        </>
      )}
    </main>
  );
}
