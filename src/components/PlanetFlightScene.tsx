import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Radar,
  Magnet,
  Crosshair,
  Thermometer,
  Wind,
  Sprout,
  Building2,
  Rocket,
  Globe,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Home,
  Radio,
  PackageCheck,
  Shield,
  Wrench,
  Zap,
  Fuel,
  ArrowUpCircle,
  Clock,
} from 'lucide-react';
import {
  CargoItem,
  PlanetData,
  ShipComputedStats,
  ShipConfig,
  clamp,
  computePlanetTScore,
} from '../core/spaceContract';
import { BIOME_META, PLANET_SIZE_META, QUEST_META } from '../core/galaxyGenerator';
import {
  MISSILE_COOLDOWN_SEC,
  RESOURCE_META,
  ShipTechLevels,
  SpaceInventory,
  formatCountdownMMSS,
  getAtmoGunSpec,
  getBoosterSpec,
  getColonyUpgradeCost,
  getFuelTankCapacity,
  getLaserSpec,
  getMissileSpec,
  getNextResourceCountdownSec,
  getThermoGunSpec,
} from '../core/spaceEconomy';
import {
  FACTION_CATALOG,
  FactionRelationsMap,
  SpaceFactionId,
  getRelationColor,
  getRelationLabel,
  isFactionAllied,
  isFactionHostile,
} from '../core/spaceFactions';
import {
  CombatProjectile,
  EnemyShipClass,
  OrbitalEnemyShip,
  OrbitalWaveState,
  PlayerVitalsState,
  applyDamageToEnemyShip,
  applyDamageToPlayerVitals,
  computeCityBaseDamageMultiplier,
  createPlayerLaserProjectile,
  createPlayerMissileProjectile,
  createSurfaceAAProjectile,
  getPlanetFlightProfile,
  getTotalWavesForPlanet,
  segmentHitsSphere,
  shouldSpawnBossImmediately,
  spawnWaveShipsForPlanet,
  stepHomingVelocity,
  stepOrbitalShips,
  tickPlayerVitalsRegen,
} from '../core/planetCombat';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  startPacedLoop,
} from '../three/webglUtils';
import {
  animateShipThrusters,
  buildBossDreadnoughtMesh,
  buildCruiserMesh,
  buildHeavyRocketMesh,
  buildMissileMesh,
  buildSpaceshipMesh,
} from '../three/shipModel';
import {
  buildBiomeFloraMesh,
  buildCityBaseMesh,
  buildRelicChestMesh,
  buildSurfaceCreatureMesh,
  buildSurfaceTurretMesh,
} from '../three/planetProps';
import {
  alignObjectToSphereNormal,
  createPlanetCanvasTexture,
  latLonToVector3,
} from '../three/planetTextures';
import { spaceAudio } from '../core/audioEngine';
import {
  SphericalFlightState,
  createInitialFlightState,
  normalToLatLon,
  stepSphericalFlight,
} from '../core/flightPhysics';
import type { HudVisibilityMode } from './SpaceHUD';

export type PlanetToolId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

interface PlanetFlightSceneProps {
  planet: PlanetData;
  shipConfig: ShipConfig;
  shipStats: ShipComputedStats;
  money: number;
  shipHullHp: number;
  shipShield: number;
  shipEnergy: number;
  maxFuel: number;
  cargo: CargoItem[];
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  factionRelations: FactionRelationsMap;
  hudVisibility: HudVisibilityMode;
  onUpdatePlanet: (updater: (prev: PlanetData) => PlanetData) => void;
  onAddCargo: (item: Omit<CargoItem, 'id' | 'count'>) => void;
  onConsumeCargo: (kind?: 'flora' | 'creature') => CargoItem | null;
  onAddMoney: (amount: number) => void;
  onAddResource: (type: PlanetData['resourceType'], amount: number) => void;
  onSpendEnergy: (amount: number) => void;
  onSyncFuel: (fuel: number) => void;
  onConsumeBeamSeconds: (kind: 'thermo' | 'atmo', seconds: number) => void;
  onConsumeMissile: () => boolean;
  onConsumeColonyKit: () => boolean;
  onAddRelic: (name: string) => void;
  onGrantShipXp: (xp: number, bonusBuildPts?: number) => void;
  onSyncShipVitals: (hullHp: number, shield: number) => void;
  onTriggerRaceWar: (factionId: SpaceFactionId) => void;
  onHarvestPlanet: () => void;
  onUpgradeColony: () => void;
  onRefuelAtColony: () => void;
  onCapturePlanet: () => void;
  onKillEnemyReward: (
    shipClass: EnemyShipClass,
    name: string,
    planetResource: PlanetData['resourceType'],
  ) => void;
  onOpenDiplomacy: (factionId?: SpaceFactionId | null) => void;
  onOpenShop: () => void;
  onOpenGalaxy: () => void;
  onTriggerStage2Landing: () => void;
  onNotify: (msg: string) => void;
  devBossWaveTrigger?: number;
}

interface TargetLockHud {
  name: string;
  kind: 'ship' | 'turret' | 'base';
  hp: number;
  maxHp: number;
  shield?: number;
  maxShield?: number;
  hostile: boolean;
}

interface ScanLabelHud {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
}

interface ExplosionVfx {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  maxAge: number;
  baseScale: number;
}

// Переиспользуемые векторы для цикла рендера 60 FPS без лишнего GC
const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _shipPos = new THREE.Vector3();
const _surfPos = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _enemyUp = new THREE.Vector3();
const _enemyFwd = new THREE.Vector3();
const _enemyRight = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function createRaceShipConfig(factionId: SpaceFactionId): ShipConfig {
  const def = FACTION_CATALOG[factionId];
  const presetMap: Record<SpaceFactionId, { hull: number; wings: number; engine: number }> = {
    kron: { hull: 5, wings: 6, engine: 5 },
    vela: { hull: 4, wings: 5, engine: 3 },
    zark: { hull: 2, wings: 2, engine: 2 },
    silva: { hull: 4, wings: 3, engine: 4 },
    omicron: { hull: 3, wings: 3, engine: 3 },
    ksar: { hull: 2, wings: 1, engine: 2 },
  };
  const preset = presetMap[factionId] ?? { hull: 2, wings: 2, engine: 2 };
  return {
    hullId: preset.hull,
    cockpitId: 2,
    wingsId: preset.wings,
    engineId: preset.engine,
    weaponId: 2,
    accessoryId: 1,
    scales: { hull: 0.9, cockpit: 0.9, wings: 1.0, engine: 0.95, weapon: 1.0, accessory: 0.85 },
    primaryColor: def.color,
    secondaryColor: def.secondaryColor,
    accentColor: def.accentColor,
    canopyColor: '#7CE2FF',
  };
}

export const PlanetFlightScene: React.FC<PlanetFlightSceneProps> = ({
  planet,
  shipConfig,
  shipStats,
  shipHullHp,
  shipShield,
  shipEnergy,
  maxFuel,
  cargo,
  inventory,
  tech,
  factionRelations,
  hudVisibility,
  onUpdatePlanet,
  onAddCargo,
  onConsumeCargo,
  onAddMoney,
  onAddResource,
  onSpendEnergy,
  onSyncFuel,
  onConsumeBeamSeconds,
  onConsumeMissile,
  onConsumeColonyKit,
  onAddRelic,
  onGrantShipXp,
  onSyncShipVitals,
  onTriggerRaceWar,
  onHarvestPlanet,
  onUpgradeColony,
  onRefuelAtColony,
  onCapturePlanet,
  onKillEnemyReward,
  onOpenDiplomacy,
  onOpenShop,
  onOpenGalaxy,
  onTriggerStage2Landing,
  onNotify,
  devBossWaveTrigger = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const profile = useMemo(
    () => getPlanetFlightProfile(planet.sizeClass, planet.flightRadius),
    [planet.sizeClass, planet.flightRadius],
  );

  const isHostileNow = useMemo(
    () => isFactionHostile(planet.factionId, factionRelations, planet.owner),
    [planet.factionId, factionRelations, planet.owner],
  );
  const isAlliedNow = useMemo(
    () => isFactionAllied(planet.factionId, factionRelations),
    [planet.factionId, factionRelations],
  );

  const laserSpec = useMemo(() => getLaserSpec(tech.laserLevel), [tech.laserLevel]);
  const boosterSpec = useMemo(() => getBoosterSpec(tech.boosterLevel), [tech.boosterLevel]);
  const missileSpec = useMemo(() => getMissileSpec(tech.missileLevel), [tech.missileLevel]);
  const thermoSpec = useMemo(() => getThermoGunSpec(tech.thermoGunLevel), [tech.thermoGunLevel]);
  const atmoSpec = useMemo(() => getAtmoGunSpec(tech.atmoGunLevel), [tech.atmoGunLevel]);
  const effectiveMaxFuel = maxFuel || getFuelTankCapacity(tech.fuelTankLevel);

  const [activeTool, setActiveTool] = useState<PlanetToolId>(() => (isHostileNow ? 3 : 1));
  const [tempDir, setTempDir] = useState<1 | -1>(1);
  const [atmoDir, setAtmoDir] = useState<1 | -1>(1);
  const [altitudePct, setAltitudePct] = useState<number>(35);
  const [fuelHud, setFuelHud] = useState<number>(shipEnergy);
  const [isBoostingHud, setIsBoostingHud] = useState<boolean>(false);
  const [isDescending, setIsDescending] = useState(false);
  const [orbitalShipsAlive, setOrbitalShipsAlive] = useState<number>(0);
  const [missileCooldownSec, setMissileCooldownSec] = useState<number>(0);
  const [waveBanner, setWaveBanner] = useState<string | null>(null);
  const [scanLabels, setScanLabels] = useState<ScanLabelHud[]>([]);
  const [liveClimate, setLiveClimate] = useState<{ temp: number; atmo: number }>({
    temp: planet.temperature,
    atmo: planet.atmosphere,
  });
  const [waveHud, setWaveHud] = useState<{
    wave: number;
    totalWaves: number;
    bossName: string | null;
    bossHp: number;
    bossMaxHp: number;
    bossShield: number;
    bossMaxShield: number;
  }>({
    wave: 1,
    totalWaves: getTotalWavesForPlanet(planet),
    bossName: null,
    bossHp: 0,
    bossMaxHp: 0,
    bossShield: 0,
    bossMaxShield: 0,
  });

  // Живой прицел под курсором (свободное 3D-прицеливание)
  const [reticle, setReticle] = useState<{
    x: number;
    y: number;
    visible: boolean;
    lock: TargetLockHud | null;
  }>({ x: 720, y: 450, visible: false, lock: null });

  // Ссылки на актуальные значения для 60 FPS WebGL-цикла
  const planetRef = useRef(planet);
  planetRef.current = planet;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const tempDirRef = useRef(tempDir);
  tempDirRef.current = tempDir;
  const atmoDirRef = useRef(atmoDir);
  atmoDirRef.current = atmoDir;
  const shipStatsRef = useRef(shipStats);
  shipStatsRef.current = shipStats;
  const shipConfigRef = useRef(shipConfig);
  shipConfigRef.current = shipConfig;
  const techRef = useRef(tech);
  techRef.current = tech;
  const isDescendingRef = useRef(isDescending);
  isDescendingRef.current = isDescending;
  const isHostileRef = useRef(isHostileNow);
  isHostileRef.current = isHostileNow;
  const isAlliedRef = useRef(isAlliedNow);
  isAlliedRef.current = isAlliedNow;
  const laserSpecRef = useRef(laserSpec);
  laserSpecRef.current = laserSpec;
  const boosterSpecRef = useRef(boosterSpec);
  boosterSpecRef.current = boosterSpec;
  const missileSpecRef = useRef(missileSpec);
  missileSpecRef.current = missileSpec;
  const thermoSpecRef = useRef(thermoSpec);
  thermoSpecRef.current = thermoSpec;
  const atmoSpecRef = useRef(atmoSpec);
  atmoSpecRef.current = atmoSpec;
  const maxFuelRef = useRef(effectiveMaxFuel);
  maxFuelRef.current = effectiveMaxFuel;
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const devBossTriggerRef = useRef(devBossWaveTrigger);
  devBossTriggerRef.current = devBossWaveTrigger;
  const consumedBossTriggerRef = useRef(0);

  const callbacksRef = useRef({
    onUpdatePlanet,
    onAddMoney,
    onAddResource,
    onSpendEnergy,
    onSyncFuel,
    onConsumeBeamSeconds,
    onConsumeMissile,
    onGrantShipXp,
    onSyncShipVitals,
    onTriggerRaceWar,
    onHarvestPlanet,
    onCapturePlanet,
    onKillEnemyReward,
    onOpenDiplomacy,
    onNotify,
  });
  callbacksRef.current = {
    onUpdatePlanet,
    onAddMoney,
    onAddResource,
    onSpendEnergy,
    onSyncFuel,
    onConsumeBeamSeconds,
    onConsumeMissile,
    onGrantShipXp,
    onSyncShipVitals,
    onTriggerRaceWar,
    onHarvestPlanet,
    onCapturePlanet,
    onKillEnemyReward,
    onOpenDiplomacy,
    onNotify,
  };

  // Внутренние ссылки 3D-сцены и боевой симуляции
  const sceneRefs = useRef<{
    scene?: THREE.Scene;
    planetMesh?: THREE.Mesh;
    atmoMesh?: THREE.Mesh;
    surfaceGroup?: THREE.Group;
    beamMesh?: THREE.Mesh;
    beamRing?: THREE.Mesh;
    laserBeamMesh?: THREE.Mesh;
    laserCoreMesh?: THREE.Mesh;
    impactRingMesh?: THREE.Mesh;
    impactCoreMesh?: THREE.Mesh;
    boostTrailMesh?: THREE.Mesh;
    shipRoot?: THREE.Group;
    shipModel?: THREE.Group;
    camera?: THREE.PerspectiveCamera;
    enemyShipsGroup?: THREE.Group;
    enemyMeshes: Map<string, THREE.Group>;
    enemyShips: OrbitalEnemyShip[];
    waveState: OrbitalWaveState;
    waveBannerTimer: number;
    projectilesGroup?: THREE.Group;
    projectileMeshes: Map<string, THREE.Object3D>;
    projectiles: CombatProjectile[];
    explosions: ExplosionVfx[];
    roamingCreatures: Array<{
      group: THREE.Group;
      baseLat: number;
      baseLon: number;
      radius: number;
      phase: number;
      speed: number;
      planetR: number;
    }>;
    relicPillars: THREE.Object3D[];
    scanRevealTimer: number;
    flight: SphericalFlightState;
    vitals: PlayerVitalsState;
    fuel: number;
    fuelSyncTimer: number;
    lowFuelToastCooldown: number;
    shieldToastCooldown: number;
    terraBeamCommitTimer: number;
    pendingThermoSec: number;
    pendingAtmoSec: number;
    pendingTempDelta: number;
    pendingAtmoDelta: number;
    liveTemp: number;
    liveAtmo: number;
    pointerNdc: THREE.Vector2;
    pointerScreen: { x: number; y: number; inside: boolean };
    pointerTurnPulse: number;
    leftMouseHeld: boolean;
    fireCooldown: number;
    missileCooldown: number;
    aaCooldown: number;
    beamTimer: number;
    laserVisualTimer: number;
    impactTimer: number;
    hudSyncTimer: number;
    vitalsSyncTimer: number;
    currentAimPoint: THREE.Vector3;
    lockedTarget:
      | {
          kind: 'ship';
          id: string;
          name: string;
          hp: number;
          maxHp: number;
          shield?: number;
          maxShield?: number;
          pos: THREE.Vector3;
        }
      | { kind: 'turret'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | { kind: 'base'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | null;
    maxAniso: number;
    lastTextureKey: string;
  }>({
    enemyMeshes: new Map(),
    enemyShips: [],
    waveState: {
      currentWave: 1,
      totalWaves: getTotalWavesForPlanet(planet),
      bossActive: false,
      bossDefeated: false,
      nextWaveTimer: 0,
      bannerText: null,
    },
    waveBannerTimer: 0,
    projectileMeshes: new Map(),
    projectiles: [],
    explosions: [],
    roamingCreatures: [],
    relicPillars: [],
    scanRevealTimer: 0,
    flight: createInitialFlightState(0.22, 0.35, 7.6),
    vitals: {
      shield: shipShield,
      maxShield: shipStats.shield,
      hullHp: shipHullHp,
      maxHullHp: shipStats.shield,
      timeSinceHit: 5,
    },
    fuel: shipEnergy,
    fuelSyncTimer: 0,
    lowFuelToastCooldown: 0,
    shieldToastCooldown: 0,
    terraBeamCommitTimer: 0,
    pendingThermoSec: 0,
    pendingAtmoSec: 0,
    pendingTempDelta: 0,
    pendingAtmoDelta: 0,
    liveTemp: planet.temperature,
    liveAtmo: planet.atmosphere,
    pointerNdc: new THREE.Vector2(0, 0),
    pointerScreen: { x: 720, y: 450, inside: false },
    pointerTurnPulse: 0,
    leftMouseHeld: false,
    fireCooldown: 0,
    missileCooldown: 0,
    aaCooldown: 1.5,
    beamTimer: 0,
    laserVisualTimer: 0,
    impactTimer: 0,
    hudSyncTimer: 0,
    vitalsSyncTimer: 0,
    currentAimPoint: new THREE.Vector3(0, 50, 0),
    lockedTarget: null,
    maxAniso: 4,
    lastTextureKey: '',
  });

  // Синхронизация live климата при смене планеты или внешнем изменении (например Dev +T)
  useEffect(() => {
    sceneRefs.current.liveTemp = planet.temperature;
    sceneRefs.current.liveAtmo = planet.atmosphere;
    setLiveClimate({ temp: planet.temperature, atmo: planet.atmosphere });
  }, [planet.id, planet.temperature, planet.atmosphere]);

  // Синхронизируем внешние изменения топлива (дозаправка, покупка бака)
  useEffect(() => {
    if (Math.abs(sceneRefs.current.fuel - shipEnergy) > 2.2) {
      sceneRefs.current.fuel = clamp(shipEnergy, 0, effectiveMaxFuel);
      setFuelHud(sceneRefs.current.fuel);
    }
  }, [shipEnergy, effectiveMaxFuel]);

  // Синхронизируем внешние изменения прочности/щита
  useEffect(() => {
    const v = sceneRefs.current.vitals;
    if (
      Math.abs(v.hullHp - shipHullHp) > 2.5 ||
      Math.abs(v.shield - shipShield) > 2.5 ||
      v.maxShield !== shipStats.shield
    ) {
      sceneRefs.current.vitals = {
        ...v,
        hullHp: Math.min(shipStats.shield, shipHullHp),
        shield: Math.min(shipStats.shield, shipShield),
        maxHullHp: shipStats.shield,
        maxShield: shipStats.shield,
      };
    }
  }, [shipHullHp, shipShield, shipStats.shield]);

  // Обновляем 3D-меш корабля игрока при апгрейде баков/ракет/пушек или изменении редактора
  useEffect(() => {
    const ref = sceneRefs.current;
    if (!ref.shipRoot) return;
    if (ref.shipModel) {
      ref.shipRoot.remove(ref.shipModel);
      disposeObject3D(ref.shipModel);
    }
    const nextModel = buildSpaceshipMesh(shipConfig, tech);
    nextModel.scale.setScalar(0.58);
    ref.shipRoot.add(nextModel);
    ref.shipModel = nextModel;
  }, [shipConfig, tech]);

  // Авто-ремонт корпуса и бесплатная дозаправка на своей или союзной планете
  const repairedOnPlanetRef = useRef<string>('');
  useEffect(() => {
    const canFreeRepair = planet.owner === 'player' || isAlliedNow;
    if (canFreeRepair && (shipHullHp < shipStats.shield || shipShield < shipStats.shield)) {
      if (repairedOnPlanetRef.current !== planet.id) {
        repairedOnPlanetRef.current = planet.id;
        onSyncShipVitals(shipStats.shield, shipStats.shield);
        onNotify(
          planet.owner === 'player'
            ? 'Колония бесплатно восстановила корпус и щиты корабля до 100%.'
            : 'Союзная орбитальная станция бесплатно починила корабль до 100%!',
        );
      }
    }
  }, [
    planet.id,
    planet.owner,
    isAlliedNow,
    shipHullHp,
    shipShield,
    shipStats.shield,
    onSyncShipVitals,
    onNotify,
  ]);

  const getShipSurfaceCoords = () => normalToLatLon(sceneRefs.current.flight.normal);

  const spawnExplosion = useCallback((pos: THREE.Vector3, colorHex = '#FF8C24', scale = 1.6) => {
    const sc = sceneRefs.current.scene;
    if (!sc) return;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.9 * scale, 12, 10),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sphere.position.copy(pos);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6 * scale, 1.3 * scale, 24),
      new THREE.MeshBasicMaterial({
        color: '#FFF4C2',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.position.copy(pos);
    const upNorm = pos.clone().normalize();
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), upNorm);
    sc.add(sphere, ring);
    sceneRefs.current.explosions.push({
      mesh: sphere,
      ring,
      age: 0,
      maxAge: 0.55,
      baseScale: scale,
    });
  }, []);

  const spawnExplosionRef = useRef(spawnExplosion);
  spawnExplosionRef.current = spawnExplosion;

  const triggerBeamVisual = (colorHex: string, duration = 0.45) => {
    const { beamMesh, beamRing } = sceneRefs.current;
    if (beamMesh) {
      (beamMesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
      beamMesh.visible = true;
    }
    if (beamRing) {
      (beamRing.material as THREE.MeshBasicMaterial).color.set(colorHex);
      beamRing.visible = true;
    }
    sceneRefs.current.beamTimer = duration;
  };

  /** Фиксирует накопленные секунды терраформинга в React-состоянии (без лагов на 60 FPS) */
  const flushPendingTerraforming = useCallback(() => {
    const ref = sceneRefs.current;
    const usedThermo = ref.pendingThermoSec;
    const usedAtmo = ref.pendingAtmoSec;
    const dTemp = ref.pendingTempDelta;
    const dAtmo = ref.pendingAtmoDelta;

    ref.pendingThermoSec = 0;
    ref.pendingAtmoSec = 0;
    ref.pendingTempDelta = 0;
    ref.pendingAtmoDelta = 0;

    if (usedThermo > 0.01) {
      callbacksRef.current.onConsumeBeamSeconds('thermo', usedThermo);
    }
    if (usedAtmo > 0.01) {
      callbacksRef.current.onConsumeBeamSeconds('atmo', usedAtmo);
    }
    if (Math.abs(dTemp) > 0.0005 || Math.abs(dAtmo) > 0.0005) {
      const prevT = planetRef.current.tScore;
      callbacksRef.current.onUpdatePlanet((prev) => {
        const nextTemp = Number(clamp(prev.temperature + dTemp, -1, 1).toFixed(3));
        const nextAtmo = Number(clamp(prev.atmosphere + dAtmo, -1, 1).toFixed(3));
        const nextT = computePlanetTScore(nextTemp, nextAtmo, prev.floraSlots, prev.creatureSlots);
        if (nextT > prevT) {
          callbacksRef.current.onGrantShipXp(80, 20);
          callbacksRef.current.onNotify(
            `Био-уровень повышен до T${nextT}! (+80 XP кораблю, +20 очк. сборки)`,
          );
        }
        return {
          ...prev,
          temperature: nextTemp,
          atmosphere: nextAtmo,
          tScore: nextT,
        };
      });
    }
  }, []);

  const flushTerraRef = useRef(flushPendingTerraforming);
  flushTerraRef.current = flushPendingTerraforming;

  /** Спавн нарастающей волны орбитальных кораблей (Волна 1: 2 -> Волна 2: 3 -> ... -> Волна 5: 6, Крейсеры + Босс!) */
  const spawnOrbitalWave = useCallback((waveNumber: number, announce = false, forceBoss = false) => {
    const ref = sceneRefs.current;
    const p = planetRef.current;
    const enemyGroup = ref.enemyShipsGroup;
    if (!enemyGroup) return;

    for (const [, mesh] of ref.enemyMeshes.entries()) {
      enemyGroup.remove(mesh);
      disposeObject3D(mesh);
    }
    ref.enemyMeshes.clear();

    const totalWaves = getTotalWavesForPlanet(p);
    const raceDef = p.factionId ? FACTION_CATALOG[p.factionId] : null;
    const spawnBoss = forceBoss || waveNumber >= totalWaves || (waveNumber === 1 && shouldSpawnBossImmediately(p));
    const spawned = spawnWaveShipsForPlanet(
      p,
      waveNumber,
      totalWaves,
      ref.flight.normal,
      ref.flight.forward,
      ref.flight.altitude,
      raceDef?.shortName ?? 'Флот',
      { forceBoss: spawnBoss },
    );
    ref.enemyShips = spawned;
    const boss = spawned.find((s) => s.shipClass === 'boss' || s.isBoss);
    const banner = boss
      ? `Волна ${waveNumber}/${totalWaves}: БОСС-ФЛАГМАН «${boss.name}»!`
      : `Волна ${waveNumber}/${totalWaves}: взлетает перехват (${spawned.length} кор.)!`;

    ref.waveState = {
      currentWave: waveNumber,
      totalWaves,
      bossActive: Boolean(boss),
      bossDefeated: false,
      nextWaveTimer: 0,
      bannerText: announce ? banner : null,
    };
    if (announce && spawned.length > 0) {
      ref.waveBannerTimer = 3.4;
      setWaveBanner(banner);
    }

    setOrbitalShipsAlive(spawned.length);
    setWaveHud({
      wave: waveNumber,
      totalWaves,
      bossName: boss ? boss.name : null,
      bossHp: boss ? Math.ceil(boss.hp) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      bossShield: boss ? Math.ceil(boss.shield) : 0,
      bossMaxShield: boss ? boss.maxShield : 0,
    });

    if (p.factionId && spawned.length > 0) {
      const raceShipCfg = createRaceShipConfig(p.factionId);
      const col1 = raceDef?.color ?? '#8B5CF6';
      const col2 = raceDef?.secondaryColor ?? '#F5C242';
      const col3 = raceDef?.accentColor ?? '#FF595E';

      for (const eShip of spawned) {
        const holder = new THREE.Group();
        if (eShip.shipClass === 'boss' || eShip.isBoss) {
          const bossMesh = buildBossDreadnoughtMesh(col1, col2, col3);
          bossMesh.scale.setScalar(0.95);
          holder.add(bossMesh);
        } else if (eShip.shipClass === 'cruiser') {
          const cruiserMesh = buildCruiserMesh(col1, col2, col3);
          cruiserMesh.scale.setScalar(0.82);
          holder.add(cruiserMesh);
        } else {
          const mesh = buildSpaceshipMesh(raceShipCfg);
          mesh.scale.setScalar(0.55);
          holder.add(mesh);

          const halo = new THREE.Mesh(
            new THREE.RingGeometry(1.15, 1.32, 20),
            new THREE.MeshBasicMaterial({
              color: col1,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.65,
            }),
          );
          halo.rotation.x = Math.PI / 2;
          holder.add(halo);
        }

        holder.position.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
        enemyGroup.add(holder);
        ref.enemyMeshes.set(eShip.id, holder);
      }

      if (announce) {
        if (boss) {
          callbacksRef.current.onNotify(
            `Волна ${waveNumber}/${totalWaves}! Взлетает ${boss.name} (${boss.maxHp} HP + ${boss.maxShield} щит) с эскортом!`,
          );
        } else {
          callbacksRef.current.onNotify(banner);
        }
      }
    }
  }, []);

  const spawnOrbitalWaveRef = useRef(spawnOrbitalWave);
  spawnOrbitalWaveRef.current = spawnOrbitalWave;

  /** Свободный 3D-лазер [3] прямо в точку под курсором */
  const fireFreeAimLaser = useCallback(() => {
    const ref = sceneRefs.current;
    if (ref.fireCooldown > 0 || !ref.shipRoot) return;
    if (ref.fuel < 2.0) {
      if (ref.lowFuelToastCooldown <= 0) {
        ref.lowFuelToastCooldown = 3.5;
        callbacksRef.current.onNotify(
          'Топливо на нуле! Отпустите движение для аварийного восстановления или дозаправьтесь на колонии.',
        );
      }
      return;
    }

    const lSpec = laserSpecRef.current;
    ref.fireCooldown = lSpec.fireCooldown;
    ref.fuel = Math.max(0, ref.fuel - 2.4);
    spaceAudio.playLaser();

    const muzzle = _tmpVec.copy(ref.shipRoot.position).addScaledVector(_forward, 1.05);
    const targetPt = ref.lockedTarget ? ref.lockedTarget.pos : ref.currentAimPoint;

    const bolt = createPlayerLaserProjectile(
      `pl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      { x: targetPt.x, y: targetPt.y, z: targetPt.z },
      shipStatsRef.current.weaponPower,
      lSpec.level,
    );
    ref.projectiles.push(bolt);

    const dist = Math.min(lSpec.range, muzzle.distanceTo(targetPt));
    const dir = _move.copy(targetPt).sub(muzzle).normalize();
    const endPt = _tmpVec2.copy(muzzle).addScaledVector(dir, dist);
    const mid = new THREE.Vector3().copy(muzzle).lerp(endPt, 0.5);
    const beamQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const beamWidth = 1.05 + lSpec.level * 0.16;

    if (ref.laserBeamMesh) {
      ref.laserBeamMesh.position.copy(mid);
      ref.laserBeamMesh.scale.set(beamWidth, dist, beamWidth);
      ref.laserBeamMesh.quaternion.copy(beamQuat);
      (ref.laserBeamMesh.material as THREE.MeshBasicMaterial).color.set('#FF7A1A');
      ref.laserBeamMesh.visible = true;
    }
    if (ref.laserCoreMesh) {
      ref.laserCoreMesh.position.copy(mid);
      ref.laserCoreMesh.scale.set(beamWidth * 0.9, dist, beamWidth * 0.9);
      ref.laserCoreMesh.quaternion.copy(beamQuat);
      (ref.laserCoreMesh.material as THREE.MeshBasicMaterial).color.set('#FFF8CC');
      ref.laserCoreMesh.visible = true;
    }
    if (ref.impactRingMesh && ref.impactCoreMesh) {
      const hitNorm = endPt.clone().normalize();
      ref.impactRingMesh.position.copy(endPt).addScaledVector(hitNorm, 0.28);
      ref.impactRingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hitNorm);
      ref.impactRingMesh.scale.setScalar(1.0);
      (ref.impactRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
      ref.impactRingMesh.visible = true;

      ref.impactCoreMesh.position.copy(endPt).addScaledVector(hitNorm, 0.22);
      ref.impactCoreMesh.scale.setScalar(1.1);
      ref.impactCoreMesh.visible = true;
      ref.impactTimer = 0.36;
    }
    ref.laserVisualTimer = 0.3;
  }, []);

  const fireLaserRef = useRef(fireFreeAimLaser);
  fireLaserRef.current = fireFreeAimLaser;

  /** Запуск ракеты [4] / клавиша [R] с боезапасом и строгим КД 5.0с + урон по области */
  const fireMissileShot = useCallback(() => {
    const ref = sceneRefs.current;
    if (!ref.shipRoot) return;
    if (ref.missileCooldown > 0) {
      callbacksRef.current.onNotify(
        `Перезарядка ракетных подов: ${ref.missileCooldown.toFixed(1)} с`,
      );
      return;
    }
    if (inventoryRef.current.missilesCount <= 0 || !callbacksRef.current.onConsumeMissile()) {
      callbacksRef.current.onNotify(
        'Ракеты закончились! Купите боекомплект ракет в магазине «Снаряжение и Строения».',
      );
      return;
    }

    const mSpec = missileSpecRef.current;
    ref.missileCooldown = mSpec.cooldownSec || MISSILE_COOLDOWN_SEC;
    setMissileCooldownSec(Number(ref.missileCooldown.toFixed(1)));
    spaceAudio.playLaser();

    const aliveEnemies = ref.enemyShips.filter((s) => s.alive);
    const bossTarget = aliveEnemies.find((s) => s.shipClass === 'boss' || s.isBoss) ?? null;

    // Запускаем пару синхронных ракет (усиленный удар по цели + сплеш-урон по области)
    const podWorld = new THREE.Vector3()
      .copy(ref.shipRoot.position)
      .addScaledVector(_right, 0.95)
      .addScaledVector(_up, -0.24)
      .addScaledVector(_forward, 0.65);

    let targetId: string | null = null;
    const aimPos = ref.currentAimPoint.clone();

    if (ref.lockedTarget) {
      targetId = ref.lockedTarget.kind === 'ship' ? ref.lockedTarget.id : null;
      aimPos.copy(ref.lockedTarget.pos);
    } else if (bossTarget) {
      targetId = bossTarget.id;
      aimPos.set(bossTarget.pos.x, bossTarget.pos.y, bossTarget.pos.z);
    } else if (aliveEnemies.length > 0) {
      const picked = aliveEnemies[0];
      targetId = picked.id;
      aimPos.set(picked.pos.x, picked.pos.y, picked.pos.z);
    }

    ref.projectiles.push(
      createPlayerMissileProjectile(
        `pm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        { x: podWorld.x, y: podWorld.y, z: podWorld.z },
        { x: aimPos.x, y: aimPos.y, z: aimPos.z },
        mSpec.level,
        targetId,
        true,
      ),
    );

    callbacksRef.current.onNotify(
      `Ракета ${mSpec.name} запущена! (урон ${mSpec.damage}, сплеш ${mSpec.blastRadius}м, КД ${mSpec.cooldownSec}с)`,
    );
  }, []);

  const fireMissileRef = useRef(fireMissileShot);
  fireMissileRef.current = fireMissileShot;

  const executeActiveTool = useCallback(() => {
    const tool = activeToolRef.current;
    const p = planetRef.current;
    const { lat, lon } = getShipSurfaceCoords();

    if (tool === 3) {
      fireLaserRef.current();
      return;
    }

    if (tool === 4) {
      fireMissileRef.current();
      return;
    }

    if (tool === 1) {
      // Сканер планеты + подсветка 3D-меток объектов поверхности!
      spaceAudio.playScan();
      triggerBeamVisual('#48BFE3', 0.7);
      sceneRefs.current.scanRevealTimer = 14.0;
      const isFirstScan = !p.scanned;
      onUpdatePlanet((prev) => ({ ...prev, scanned: true }));
      if (isFirstScan) {
        onGrantShipXp(75, 15);
      }
      const qMeta = QUEST_META[p.questType];
      const resMeta = RESOURCE_META[p.resourceType];
      const sizeMeta = PLANET_SIZE_META[p.sizeClass];
      onNotify(
        isFirstScan
          ? `Сканирование: ${sizeMeta.label}, ресурс «${resMeta.name}», квест «${qMeta.label}» (+75 XP, +15 очк. сборки)`
          : `Скан: ${sizeMeta.label}, ресурс «${resMeta.name}», T${p.tScore}, квест «${qMeta.label}»`,
      );
      return;
    }

    if (tool === 2) {
      // Луч захвата: если на своей планете есть накопленные ресурсы — забирает со склада
      if (p.owner === 'player' && Math.floor(p.storedResources || 0) > 0) {
        spaceAudio.playBeam();
        triggerBeamVisual(RESOURCE_META[p.resourceType].color, 0.65);
        onHarvestPlanet();
        return;
      }

      const candidates = p.surfaceEntities.filter((e) => !e.collected && e.kind !== 'turret');
      if (candidates.length === 0) {
        onNotify('На поверхности не осталось образцов или сокровищ для луча захвата.');
        return;
      }

      const shipVec = latLonToVector3(lat, lon, 1);
      let best = candidates[0];
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = shipVec.distanceTo(latLonToVector3(c.lat, c.lon, 1));
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }

      spaceAudio.playBeam();
      triggerBeamVisual('#56CFE1', 0.6);
      sceneRefs.current.fuel = Math.max(0, sceneRefs.current.fuel - 4);

      onUpdatePlanet((prev) => ({
        ...prev,
        surfaceEntities: prev.surfaceEntities.map((e) =>
          e.id === best.id ? { ...e, collected: true } : e,
        ),
      }));

      if (best.kind === 'relic') {
        onAddRelic(best.name);
        onAddMoney(320);
        onGrantShipXp(90, 25);
        onNotify(`Сокровище «${best.name}» на борту! (+320 Денег, +90 XP, +25 очк. сборки)`);
      } else if (best.kind === 'flora' || best.kind === 'creature') {
        onAddCargo({
          kind: best.kind,
          name: best.name,
          biome: p.biome,
          color: best.color,
        });
        onGrantShipXp(20, 0);
        onNotify(
          `Луч захвата: «${best.name}» (${best.kind === 'flora' ? 'флора' : 'существо'}) помещено в трюм.`,
        );
      }
      return;
    }

    if (tool === 5) {
      // Высадить флору / существо из трюма
      const specimen = onConsumeCargo();
      if (!specimen) {
        onNotify('Трюм пуст! Соберите флору или существ Лучом захвата [2].');
        return;
      }
      spaceAudio.playBuildStage();
      triggerBeamVisual('#54B878', 0.6);
      const nextFlora = specimen.kind === 'flora' ? Math.min(3, p.floraSlots + 1) : p.floraSlots;
      const nextCreatures =
        specimen.kind === 'creature' ? Math.min(3, p.creatureSlots + 1) : p.creatureSlots;
      const nextT = computePlanetTScore(p.temperature, p.atmosphere, nextFlora, nextCreatures);
      onUpdatePlanet((prev) => {
        const nf = specimen.kind === 'flora' ? Math.min(3, prev.floraSlots + 1) : prev.floraSlots;
        const nc =
          specimen.kind === 'creature' ? Math.min(3, prev.creatureSlots + 1) : prev.creatureSlots;
        const nts = computePlanetTScore(prev.temperature, prev.atmosphere, nf, nc);
        return {
          ...prev,
          floraSlots: nf,
          creatureSlots: nc,
          tScore: nts,
          surfaceEntities: [
            ...prev.surfaceEntities,
            {
              id: `planted-${Date.now()}`,
              kind: specimen.kind === 'flora' ? 'flora' : 'creature',
              name: specimen.name,
              lat,
              lon,
              color: specimen.color,
              collected: false,
              hp: 40,
              maxHp: 40,
            },
          ],
        };
      });
      if (nextT > p.tScore) {
        onGrantShipXp(90, 20);
        onNotify(
          `Высажено «${specimen.name}»! Биосфера достигла T${nextT} (+90 XP, +20 очк. сборки).`,
        );
      } else {
        onGrantShipXp(25, 5);
        onNotify(`Высажено «${specimen.name}»! (+25 XP кораблю, +5 очк. сборки).`);
      }
      return;
    }

    if (tool === 6) {
      // Термо-пушка (основная работа — удержание ЛКМ; кнопка «Применить» даёт импульс 1.5с или подсказку)
      if (techRef.current.thermoGunLevel <= 0) {
        onNotify('Термо-пушка не установлена! Купите «Термо-луч МК-I» в магазине снаряжения.');
        return;
      }
      if (inventoryRef.current.thermoSeconds <= 0.1) {
        onNotify('Нет топлива для Термо-луча! Купите секунды Термо-луча в магазине.');
        return;
      }
      const pulseSec = Math.min(1.5, inventoryRef.current.thermoSeconds);
      const tSpec = thermoSpecRef.current;
      spaceAudio.playBeam();
      triggerBeamVisual(tempDirRef.current > 0 ? tSpec.beamColorPlus : tSpec.beamColorMinus, 0.55);
      sceneRefs.current.pendingThermoSec += pulseSec;
      sceneRefs.current.pendingTempDelta += tSpec.shiftPerSec * pulseSec * tempDirRef.current;
      sceneRefs.current.liveTemp = clamp(
        sceneRefs.current.liveTemp + tSpec.shiftPerSec * pulseSec * tempDirRef.current,
        -1,
        1,
      );
      flushTerraRef.current();
      return;
    }

    if (tool === 7) {
      // Атмо-пушка (основная работа — удержание ЛКМ; кнопка «Применить» даёт импульс 1.5с или подсказку)
      if (techRef.current.atmoGunLevel <= 0) {
        onNotify('Атмо-пушка не установлена! Купите «Атмо-генератор МК-I» в магазине снаряжения.');
        return;
      }
      if (inventoryRef.current.atmoSeconds <= 0.1) {
        onNotify('Нет топлива для Атмо-луча! Купите секунды Атмо-луча в магазине.');
        return;
      }
      const pulseSec = Math.min(1.5, inventoryRef.current.atmoSeconds);
      const aSpec = atmoSpecRef.current;
      spaceAudio.playBeam();
      triggerBeamVisual(atmoDirRef.current > 0 ? aSpec.beamColorPlus : aSpec.beamColorMinus, 0.55);
      sceneRefs.current.pendingAtmoSec += pulseSec;
      sceneRefs.current.pendingAtmoDelta += aSpec.shiftPerSec * pulseSec * atmoDirRef.current;
      sceneRefs.current.liveAtmo = clamp(
        sceneRefs.current.liveAtmo + aSpec.shiftPerSec * pulseSec * atmoDirRef.current,
        -1,
        1,
      );
      flushTerraRef.current();
      return;
    }

    if (tool === 8) {
      // Основать колонию на T1+ планете (тратит 1 Набор колонии)
      if (p.owner !== 'wild' && p.owner !== 'player') {
        onNotify('Планета занята другой расой! Захватите её или выберите дикую планету.');
        return;
      }
      if (p.tScore < 1) {
        onNotify('Для колонии нужен уровень T1+! Настройте климат лучами [6] Темп. и [7] Атмосф.');
        return;
      }
      if (!onConsumeColonyKit()) {
        onNotify('Нет Наборов колонии! Купите «Набор колонии» в магазине «Снаряжение и Строения».');
        return;
      }
      spaceAudio.playVictory();
      triggerBeamVisual('#F5C242', 0.85);
      onGrantShipXp(120, 30);
      const resMeta = RESOURCE_META[p.resourceType];
      onUpdatePlanet((prev) => ({
        ...prev,
        owner: 'player',
        factionId: null,
        colonyCount: prev.colonyCount + 1,
        colonyLevel: Math.max(1, prev.colonyLevel || 1),
        lastCollectAt: Date.now(),
        pois: [
          ...prev.pois,
          {
            id: `col-${Date.now()}`,
            kind: 'colony',
            name: `Колония #${prev.colonyCount + 1}`,
            lat,
            lon,
            cleared: true,
            hp: 260,
            maxHp: 260,
          },
        ],
      }));
      onNotify(
        `Колония основана на ${p.name}! Начата добыча «${resMeta.name}» (+120 XP, +30 очк. сборки).`,
      );
    }
  }, [
    onUpdatePlanet,
    onAddCargo,
    onConsumeCargo,
    onConsumeColonyKit,
    onAddMoney,
    onAddRelic,
    onGrantShipXp,
    onHarvestPlanet,
    onNotify,
  ]);

  const executeToolRef = useRef(executeActiveTool);
  executeToolRef.current = executeActiveTool;

  // Перестроение 3D-построек, биомной флоры, зверей с лапами и сокровищ с золотым лучом
  const rebuildSurfaceProps = useCallback((group: THREE.Group, p: PlanetData) => {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }
    sceneRefs.current.roamingCreatures = [];
    sceneRefs.current.relicPillars = [];

    const pProf = getPlanetFlightProfile(p.sizeClass, p.flightRadius);
    const planetR = pProf.flightRadius;
    const propScale = p.sizeClass === 'giant' ? 1.65 : p.sizeClass === 'small' ? 0.96 : 1.22;
    const factionCol = p.factionId ? FACTION_CATALOG[p.factionId].color : '#E87A30';
    const aliveAaCount = p.surfaceEntities.filter((e) => !e.collected && e.kind === 'turret').length;

    let mainBaseSeen = false;
    for (const poi of p.pois) {
      let poiGroup: THREE.Group;
      if (poi.kind === 'colony' || poi.kind === 'enemy_base') {
        const accent = poi.kind === 'colony' ? RESOURCE_META[p.resourceType].color : factionCol;
        const hasShield = poi.kind === 'enemy_base' && !poi.cleared && !mainBaseSeen && aliveAaCount > 0;
        if (poi.kind === 'enemy_base') mainBaseSeen = true;
        poiGroup = buildCityBaseMesh(poi.kind, accent, poi.cleared, hasShield);
      } else if (poi.kind === 'boss_lair') {
        poiGroup = new THREE.Group();
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.05, 0),
          new THREE.MeshStandardMaterial({ color: '#4A3B52', roughness: 0.8 }),
        );
        rock.position.y = 0.52;
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.48, 0),
          new THREE.MeshBasicMaterial({ color: poi.cleared ? '#54B878' : '#FF595E' }),
        );
        beacon.position.y = 1.78;
        poiGroup.add(rock, beacon);
      } else {
        poiGroup = new THREE.Group();
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#C5B084', roughness: 0.75 });
        for (const side of [-0.52, 0.52]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.35, 0.28), stoneMat);
          pillar.position.set(side, 0.68, 0);
          poiGroup.add(pillar);
        }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.24, 0.36), stoneMat);
        lintel.position.y = 1.42;
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.32, 0),
          new THREE.MeshBasicMaterial({ color: '#F5C242' }),
        );
        orb.position.y = 1.98;
        poiGroup.add(lintel, orb);
      }

      poiGroup.scale.setScalar(propScale);
      const pt = latLonToVector3(poi.lat, poi.lon, planetR - 0.08);
      alignObjectToSphereNormal(poiGroup, pt);
      group.add(poiGroup);
    }

    let creatureIdx = 0;
    let floraIdx = 0;
    let relicIdx = 0;
    for (const ent of p.surfaceEntities) {
      if (ent.collected) continue;
      let eGroup: THREE.Group;
      if (ent.kind === 'flora') {
        floraIdx += 1;
        eGroup = buildBiomeFloraMesh(p.biome, ent.color, floraIdx);
      } else if (ent.kind === 'creature') {
        creatureIdx += 1;
        eGroup = buildSurfaceCreatureMesh(ent.color, creatureIdx);
        sceneRefs.current.roamingCreatures.push({
          group: eGroup,
          baseLat: ent.lat,
          baseLon: ent.lon,
          radius: 0.032 + (creatureIdx % 3) * 0.014,
          phase: creatureIdx * 1.7,
          speed: 0.44 + (creatureIdx % 4) * 0.12,
          planetR: planetR - 0.04,
        });
      } else if (ent.kind === 'relic') {
        relicIdx += 1;
        eGroup = buildRelicChestMesh(relicIdx);
        sceneRefs.current.relicPillars.push(eGroup);
      } else if (ent.kind === 'turret') {
        eGroup = buildSurfaceTurretMesh(ent.color || factionCol);
      } else {
        eGroup = new THREE.Group();
      }

      eGroup.scale.setScalar(propScale);
      const pt = latLonToVector3(ent.lat, ent.lon, planetR - 0.05);
      alignObjectToSphereNormal(eGroup, pt);
      group.add(eGroup);
    }
  }, []);

  // Инициализация WebGL-сцены полёта над планетой-сферой + орбитальный бой
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialPlanet = planetRef.current;
    const initProfile = getPlanetFlightProfile(initialPlanet.sizeClass, initialPlanet.flightRadius);
    const planetR = initProfile.flightRadius;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#09131E');
    sceneRefs.current.scene = scene;

    const camera = new THREE.PerspectiveCamera(
      54,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.15,
      Math.max(700, planetR * 14),
    );
    sceneRefs.current.camera = camera;

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);
    sceneRefs.current.maxAniso = renderer.capabilities.getMaxAnisotropy();

    scene.add(new THREE.HemisphereLight('#B8E5FF', '#1F3448', 1.1));
    const starLight = new THREE.DirectionalLight('#FFF1D0', 2.05);
    starLight.position.set(planetR * 2.5, planetR * 1.8, planetR * 2.2);
    scene.add(starLight);
    const rimLight = new THREE.DirectionalLight('#48BFE3', 0.8);
    rimLight.position.set(-planetR * 2.2, -planetR, -planetR * 1.8);
    scene.add(rimLight);

    scene.add(createStarfieldPoints(1500, planetR * 2.6 + 60, planetR * 5.2 + 160));
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(3.5, planetR * 0.12), 20, 16),
      new THREE.MeshStandardMaterial({ color: '#7D92A4', roughness: 0.85 }),
    );
    moon.position.set(-planetR * 1.9, planetR * 1.3, -planetR * 2.4);
    scene.add(moon);

    const initTex = createPlanetCanvasTexture(initialPlanet, 512, 256, sceneRefs.current.maxAniso);
    sceneRefs.current.lastTextureKey = `${initialPlanet.id}_${initialPlanet.tScore}_${Math.round(initialPlanet.temperature * 4)}`;

    const planetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: initTex,
      roughness: 0.82,
      metalness: 0.04,
    });
    const segW = initialPlanet.sizeClass === 'giant' ? 56 : 44;
    const segH = initialPlanet.sizeClass === 'giant' ? 40 : 32;
    const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(planetR, segW, segH), planetMat);
    scene.add(planetMesh);
    sceneRefs.current.planetMesh = planetMesh;

    const atmoColor = new THREE.Color(BIOME_META[initialPlanet.biome].atmosphereColor);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: atmoColor },
        uIntensity: { value: 0.45 + initialPlanet.tScore * 0.14 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = pow(clamp(0.76 - dot(vNormal, vViewDir), 0.0, 1.0), 2.35);
          gl_FragColor = vec4(uColor, rim * uIntensity);
        }
      `,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(planetR * 1.08, 36, 26), atmoMat);
    scene.add(atmoMesh);
    sceneRefs.current.atmoMesh = atmoMesh;

    if (initialPlanet.hasRings) {
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(planetR * 1.34, planetR * 1.82, 56),
        new THREE.MeshBasicMaterial({
          color: initialPlanet.ringColor,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ringMesh.rotation.x = Math.PI / 2.3;
      ringMesh.rotation.y = 0.25;
      scene.add(ringMesh);
    }

    const surfaceGroup = new THREE.Group();
    scene.add(surfaceGroup);
    sceneRefs.current.surfaceGroup = surfaceGroup;
    rebuildSurfaceProps(surfaceGroup, initialPlanet);

    // Корабль игрока (синхронизируется с tech: баки, ракеты, термо/атмо-пушки!)
    const shipRoot = new THREE.Group();
    const shipModel = buildSpaceshipMesh(shipConfigRef.current, techRef.current);
    shipModel.scale.setScalar(0.58);
    shipRoot.add(shipModel);
    sceneRefs.current.shipModel = shipModel;

    const boostTrailMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 3.8, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: boosterSpecRef.current.trailColor,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    boostTrailMesh.rotation.x = -Math.PI / 2;
    boostTrailMesh.position.set(0, 0, -2.5);
    boostTrailMesh.visible = false;
    shipRoot.add(boostTrailMesh);
    sceneRefs.current.boostTrailMesh = boostTrailMesh;

    scene.add(shipRoot);
    sceneRefs.current.shipRoot = shipRoot;

    // Световой конус луча захвата / сканера / высадки
    const beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 1.5, 1, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#56CFE1',
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    beamMesh.visible = false;
    scene.add(beamMesh);
    sceneRefs.current.beamMesh = beamMesh;

    const beamRing = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.55, 24),
      new THREE.MeshBasicMaterial({
        color: '#F5C242',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    beamRing.visible = false;
    scene.add(beamRing);
    sceneRefs.current.beamRing = beamRing;

    // Двухслойный яркий луч (для лазера [3] и непрерывного удержания терраформинга [6][7])
    const laserBeamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.34, 1, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#FF7A1A',
        transparent: true,
        opacity: 0.74,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    laserBeamMesh.visible = false;
    scene.add(laserBeamMesh);
    sceneRefs.current.laserBeamMesh = laserBeamMesh;

    const laserCoreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.13, 1, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#FFF8CC',
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    laserCoreMesh.visible = false;
    scene.add(laserCoreMesh);
    sceneRefs.current.laserCoreMesh = laserCoreMesh;

    const impactRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.35, 2.55, 32),
      new THREE.MeshBasicMaterial({
        color: '#FF8C1A',
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    impactRingMesh.visible = false;
    scene.add(impactRingMesh);
    sceneRefs.current.impactRingMesh = impactRingMesh;

    const impactCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 14, 12),
      new THREE.MeshBasicMaterial({
        color: '#FFF4B8',
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    impactCoreMesh.visible = false;
    scene.add(impactCoreMesh);
    sceneRefs.current.impactCoreMesh = impactCoreMesh;

    const initialFlight = createInitialFlightState(0.22, 0.35, initProfile.defaultAlt);
    sceneRefs.current.flight = initialFlight;
    sceneRefs.current.pointerTurnPulse = 0;
    sceneRefs.current.explosions = [];

    const enemyShipsGroup = new THREE.Group();
    scene.add(enemyShipsGroup);
    sceneRefs.current.enemyShipsGroup = enemyShipsGroup;
    sceneRefs.current.enemyMeshes = new Map();

    const totalW = getTotalWavesForPlanet(initialPlanet);
    const startBoss = devBossTriggerRef.current > consumedBossTriggerRef.current && Boolean(initialPlanet.factionId);
    if (startBoss) {
      consumedBossTriggerRef.current = devBossTriggerRef.current;
    }
    spawnOrbitalWaveRef.current(startBoss ? totalW : 1, startBoss, startBoss);

    const projectilesGroup = new THREE.Group();
    scene.add(projectilesGroup);
    sceneRefs.current.projectilesGroup = projectilesGroup;
    sceneRefs.current.projectileMeshes = new Map();
    sceneRefs.current.projectiles = [];

    const sharedBoltGeo = new THREE.SphereGeometry(0.36, 8, 8);

    // Клавиатура (с поддержкой русской и английской раскладки через e.code!)
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }
      keys.add(e.code);

      if (e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) as PlanetToolId;
        setActiveTool(idx);
        spaceAudio.playClick();
      } else if (e.code === 'KeyR') {
        fireMissileRef.current();
      } else if (e.code === 'KeyE') {
        callbacksRef.current.onHarvestPlanet();
      } else if (e.code === 'KeyT') {
        spaceAudio.playClick();
        callbacksRef.current.onOpenDiplomacy(planetRef.current.factionId ?? null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onBlur = () => {
      keys.clear();
      sceneRefs.current.leftMouseHeld = false;
      flushTerraRef.current();
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        keys.clear();
        sceneRefs.current.leftMouseHeld = false;
        flushTerraRef.current();
      }
    };

    let rightDragging = false;
    let rightDragDist = 0;
    let lastX = 0;
    const dom = renderer.domElement;

    const updatePointerCoords = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      sceneRefs.current.pointerNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      sceneRefs.current.pointerScreen = { x: clientX, y: clientY, inside: true };
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onPointerDown = (e: PointerEvent) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      updatePointerCoords(e.clientX, e.clientY);
      if (e.button === 2) {
        rightDragging = true;
        rightDragDist = 0;
        lastX = e.clientX;
        return;
      }
      if (e.button === 0) {
        sceneRefs.current.leftMouseHeld = true;
        const tool = activeToolRef.current;
        if (tool === 4) {
          fireMissileRef.current();
        } else if (tool === 6) {
          if (techRef.current.thermoGunLevel <= 0) {
            callbacksRef.current.onNotify(
              'Термо-пушка не куплена! Откройте магазин «Снаряжение и Строения».',
            );
            sceneRefs.current.leftMouseHeld = false;
          } else if (inventoryRef.current.thermoSeconds <= 0.05) {
            callbacksRef.current.onNotify(
              'Закончилось топливо Термо-луча! Купите секунды в магазине.',
            );
            sceneRefs.current.leftMouseHeld = false;
          } else {
            spaceAudio.playBeam();
          }
        } else if (tool === 7) {
          if (techRef.current.atmoGunLevel <= 0) {
            callbacksRef.current.onNotify(
              'Атмо-пушка не куплена! Откройте магазин «Снаряжение и Строения».',
            );
            sceneRefs.current.leftMouseHeld = false;
          } else if (inventoryRef.current.atmoSeconds <= 0.05) {
            callbacksRef.current.onNotify(
              'Закончилось топливо Атмо-луча! Купите секунды в магазине.',
            );
            sceneRefs.current.leftMouseHeld = false;
          } else {
            spaceAudio.playBeam();
          }
        } else if (tool === 3 || sceneRefs.current.lockedTarget !== null) {
          fireLaserRef.current();
        } else {
          executeToolRef.current();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerCoords(e.clientX, e.clientY);
      if (rightDragging) {
        const dx = e.clientX - lastX;
        rightDragDist += Math.abs(dx);
        lastX = e.clientX;
        sceneRefs.current.pointerTurnPulse = clamp(
          sceneRefs.current.pointerTurnPulse - dx * 0.045,
          -2.4,
          2.4,
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 2) {
        // Короткий клик ПКМ при выбранных лучах [6] или [7] переключает полярность + / -
        if (rightDragging && rightDragDist < 6) {
          if (activeToolRef.current === 6) {
            setTempDir((d) => (d > 0 ? -1 : 1));
            spaceAudio.playClick();
          } else if (activeToolRef.current === 7) {
            setAtmoDir((d) => (d > 0 ? -1 : 1));
            spaceAudio.playClick();
          }
        }
        rightDragging = false;
      }
      if (e.button === 0) {
        sceneRefs.current.leftMouseHeld = false;
        flushTerraRef.current();
      }
    };

    const onPointerLeave = () => {
      sceneRefs.current.pointerScreen.inside = false;
      sceneRefs.current.leftMouseHeld = false;
      flushTerraRef.current();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const prof = profileRef.current;
      const nextAlt = clamp(
        sceneRefs.current.flight.altitude + e.deltaY * 0.006,
        prof.minAlt,
        prof.maxAlt,
      );
      sceneRefs.current.flight = { ...sceneRefs.current.flight, altitude: nextAlt };
      setAltitudePct(Math.round(((nextAlt - prof.minAlt) / (prof.maxAlt - prof.minAlt)) * 100));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    _up.set(initialFlight.normal.x, initialFlight.normal.y, initialFlight.normal.z);
    _forward.set(initialFlight.forward.x, initialFlight.forward.y, initialFlight.forward.z);
    _shipPos.copy(_up).multiplyScalar(planetR + initialFlight.altitude);
    camera.position
      .copy(_shipPos)
      .addScaledVector(_up, initProfile.camUp)
      .addScaledVector(_forward, -initProfile.camBack);
    camera.up.copy(_up);
    camera.lookAt(_shipPos);

    const raycaster = new THREE.Raycaster();

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      const ref = sceneRefs.current;
      const prof = profileRef.current;
      const curPlanet = planetRef.current;
      const bSpec = boosterSpecRef.current;
      const lSpec = laserSpecRef.current;

      if (ref.lowFuelToastCooldown > 0) ref.lowFuelToastCooldown = Math.max(0, ref.lowFuelToastCooldown - dt);
      if (ref.shieldToastCooldown > 0) ref.shieldToastCooldown = Math.max(0, ref.shieldToastCooldown - dt);
      if (ref.scanRevealTimer > 0) ref.scanRevealTimer = Math.max(0, ref.scanRevealTimer - dt);
      if (ref.waveBannerTimer > 0) {
        ref.waveBannerTimer = Math.max(0, ref.waveBannerTimer - dt);
        if (ref.waveBannerTimer <= 0) setWaveBanner(null);
      }

      // 1. Ввод управления (WASD, Space, Z, Shift, стрелки/Q/C/ПКМ)
      let throttle = 0;
      let strafe = 0;
      let turn = 0;
      let altDelta = 0;

      if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 0.78;
      if (keys.has('KeyD')) strafe += 1;
      if (keys.has('KeyA')) strafe -= 1;
      if (keys.has('ArrowLeft') || keys.has('KeyQ')) turn += 1;
      if (keys.has('ArrowRight') || keys.has('KeyC')) turn -= 1;
      if (keys.has('Space')) altDelta += 1;
      if (keys.has('KeyZ')) altDelta -= 1;

      const edgeSteer =
        ref.pointerScreen.inside && Math.abs(ref.pointerNdc.x) > 0.62 && throttle > 0
          ? -(ref.pointerNdc.x - Math.sign(ref.pointerNdc.x) * 0.62) * 1.15
          : 0;

      const combinedTurn = clamp(turn + ref.pointerTurnPulse + edgeSteer, -1.8, 1.8);
      ref.pointerTurnPulse *= Math.exp(-12 * dt);
      if (Math.abs(ref.pointerTurnPulse) < 0.005) ref.pointerTurnPulse = 0;

      // Ощутимый расход топлива (1.2/с полёт, 6.0/с форсаж, 0.35/с только в покое!)
      const isMoving =
        Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05 || Math.abs(altDelta) > 0.05;
      const wantsBoost =
        (keys.has('ShiftLeft') || keys.has('ShiftRight')) &&
        (Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05) &&
        !isDescendingRef.current;
      const isBoosting = wantsBoost && ref.fuel > 1.0;

      if (isBoosting) {
        ref.fuel = Math.max(0, ref.fuel - 6.0 * dt);
      } else if (isMoving && !isDescendingRef.current) {
        ref.fuel = Math.max(0, ref.fuel - 1.2 * dt);
      } else if (!ref.leftMouseHeld && ref.fuel < maxFuelRef.current) {
        // Очень медленный аварийный реген в полном покое (0.35/с)
        ref.fuel = Math.min(maxFuelRef.current, ref.fuel + 0.35 * dt);
      }

      if (wantsBoost && ref.fuel <= 1.0 && ref.lowFuelToastCooldown <= 0) {
        ref.lowFuelToastCooldown = 4.0;
        callbacksRef.current.onNotify(
          'Топливо на исходе! Форсаж недоступен — дозаправьтесь на своей колонии или у расы [T].',
        );
      }

      ref.fuelSyncTimer += dt;
      if (ref.fuelSyncTimer >= 0.45) {
        ref.fuelSyncTimer = 0;
        callbacksRef.current.onSyncFuel(Number(ref.fuel.toFixed(1)));
      }

      const fuelSpeedPenalty = ref.fuel <= 0.4 ? 0.45 : 1.0;
      const linearSpeed =
        prof.baseLinearSpeed *
        (0.85 + (shipStatsRef.current.speed / 220) * 0.65) *
        fuelSpeedPenalty;
      const orbitRadiusNow = prof.flightRadius + ref.flight.altitude;
      const maxAngularSpeed = linearSpeed / Math.max(12, orbitRadiusNow);
      const maxTurnSpeed = 2.05 * bSpec.maneuverMult;

      ref.flight = stepSphericalFlight(ref.flight, {
        throttle: isDescendingRef.current ? 0 : throttle,
        strafe: isDescendingRef.current ? 0 : strafe,
        turn: isDescendingRef.current ? 0 : combinedTurn,
        altDelta: isDescendingRef.current ? -1.4 : altDelta,
        maxAngularSpeed,
        maxTurnSpeed,
        boostMultiplier: isBoosting ? bSpec.boostSpeedMult : 1.0,
        minAltitude: prof.minAlt,
        maxAltitude: prof.maxAlt,
        altSpeed: prof.sizeClass === 'giant' ? 11.5 : 7.5,
        dt,
      });

      const displayAlt = isDescendingRef.current
        ? Math.max(1.4, ref.flight.altitude)
        : ref.flight.altitude + Math.sin(elapsed * 2.0) * 0.09;

      _up.set(ref.flight.normal.x, ref.flight.normal.y, ref.flight.normal.z).normalize();
      _forward.set(ref.flight.forward.x, ref.flight.forward.y, ref.flight.forward.z).normalize();
      _right.crossVectors(_up, _forward).normalize();

      const orbitR = prof.flightRadius + displayAlt;
      _shipPos.copy(_up).multiplyScalar(orbitR);
      _surfPos.copy(_up).multiplyScalar(prof.flightRadius + 0.08);

      _rotMat.makeBasis(_right, _up, _forward);
      _targetQuat.setFromRotationMatrix(_rotMat);

      shipRoot.position.copy(_shipPos);
      shipRoot.quaternion.slerp(_targetQuat, 1 - Math.exp(-14 * dt));

      const activeShipModel = ref.shipModel ?? shipModel;
      activeShipModel.rotation.z = THREE.MathUtils.damp(
        activeShipModel.rotation.z,
        -clamp(combinedTurn * 0.6 + strafe * 0.85, -1, 1) * 0.36,
        9,
        dt,
      );
      activeShipModel.rotation.x = THREE.MathUtils.damp(
        activeShipModel.rotation.x,
        throttle * 0.09,
        8,
        dt,
      );

      const thrustVisual = isBoosting
        ? 2.45
        : Math.abs(ref.flight.speed) > 0.02 || Math.abs(ref.flight.strafeSpeed) > 0.02
          ? 1.5
          : 0.72;
      animateShipThrusters(activeShipModel, elapsed, thrustVisual);

      if (ref.boostTrailMesh) {
        ref.boostTrailMesh.visible = isBoosting;
        if (isBoosting) {
          (ref.boostTrailMesh.material as THREE.MeshBasicMaterial).color.set(bSpec.trailColor);
          const flicker = 0.88 + Math.sin(elapsed * 38) * 0.22;
          ref.boostTrailMesh.scale.set(1.0, flicker * (1.1 + bSpec.level * 0.14), 1.0);
        }
      }

      _camPos
        .copy(_shipPos)
        .addScaledVector(_up, prof.camUp + (displayAlt - prof.minAlt) * 0.22)
        .addScaledVector(_forward, -(prof.camBack + (displayAlt - prof.minAlt) * 0.24));
      camera.position.lerp(_camPos, 1 - Math.exp(-8.0 * dt));

      _camLook
        .copy(_shipPos)
        .addScaledVector(_forward, prof.sizeClass === 'giant' ? 5.2 : 3.4)
        .addScaledVector(_up, -0.8);
      camera.up.lerp(_up, 1 - Math.exp(-8.0 * dt)).normalize();
      camera.lookAt(_camLook);

      // 2. СВОБОДНОЕ 3D-ПРИЦЕЛИВАНИЕ ПОД КУРСОРОМ МЫШИ
      raycaster.setFromCamera(ref.pointerNdc, camera);
      _rayOrigin.copy(raycaster.ray.origin);
      _rayDir.copy(raycaster.ray.direction);

      let bestLock: typeof ref.lockedTarget = null;
      let bestRayDist = Infinity;

      for (const eShip of ref.enemyShips) {
        if (!eShip.alive) continue;
        _tmpVec.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
        const toCenter = _tmpVec2.copy(_tmpVec).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        const lockR = eShip.shipClass === 'boss' ? 5.4 : eShip.shipClass === 'cruiser' ? 3.8 : 2.9;
        if (proj > 1 && proj < lSpec.range * 1.25) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          if (perpSq <= lockR * lockR && proj < bestRayDist) {
            bestRayDist = proj;
            bestLock = {
              kind: 'ship',
              id: eShip.id,
              name: eShip.name,
              hp: Math.ceil(eShip.hp),
              maxHp: eShip.maxHp,
              shield: Math.ceil(eShip.shield),
              maxShield: eShip.maxShield,
              pos: _tmpVec.clone(),
            };
          }
        }
      }

      const propScale =
        curPlanet.sizeClass === 'giant' ? 1.65 : curPlanet.sizeClass === 'small' ? 0.96 : 1.22;
      for (const ent of curPlanet.surfaceEntities) {
        if (ent.collected || ent.kind !== 'turret') continue;
        const tPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 0.6 * propScale);
        const toCenter = _tmpVec2.copy(tPos).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        if (proj > 1 && proj < lSpec.range) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          const hitR = 2.4 * propScale;
          if (perpSq <= hitR * hitR && proj < bestRayDist) {
            bestRayDist = proj;
            bestLock = {
              kind: 'turret',
              id: ent.id,
              name: ent.name,
              hp: Math.ceil(ent.hp),
              maxHp: ent.maxHp,
              pos: tPos,
            };
          }
        }
      }

      for (const poi of curPlanet.pois) {
        if (poi.cleared || poi.kind !== 'enemy_base') continue;
        const bPos = latLonToVector3(poi.lat, poi.lon, prof.flightRadius + 0.9 * propScale);
        const toCenter = _tmpVec2.copy(bPos).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        if (proj > 1 && proj < lSpec.range) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          const hitR = 3.1 * propScale;
          if (perpSq <= hitR * hitR && proj < bestRayDist) {
            bestRayDist = proj;
            bestLock = {
              kind: 'base',
              id: poi.id,
              name: poi.name,
              hp: Math.ceil(poi.hp),
              maxHp: poi.maxHp,
              pos: bPos,
            };
          }
        }
      }

      ref.lockedTarget = bestLock;
      const surfHits = raycaster.intersectObject(planetMesh, false);
      if (bestLock) {
        ref.currentAimPoint.copy(bestLock.pos);
      } else if (surfHits.length > 0 && surfHits[0].distance <= lSpec.range) {
        ref.currentAimPoint.copy(surfHits[0].point);
      } else {
        ref.currentAimPoint.copy(_rayOrigin).addScaledVector(_rayDir, lSpec.range * 0.85);
      }

      // Непрерывный огонь лазером [3] или непрерывный луч терраформинга [6] / [7] при удержании ЛКМ
      if (ref.fireCooldown > 0) ref.fireCooldown = Math.max(0, ref.fireCooldown - dt);
      if (ref.missileCooldown > 0) ref.missileCooldown = Math.max(0, ref.missileCooldown - dt);

      const holdingThermo =
        ref.leftMouseHeld &&
        activeToolRef.current === 6 &&
        techRef.current.thermoGunLevel > 0 &&
        inventoryRef.current.thermoSeconds - ref.pendingThermoSec > 0.02;
      const holdingAtmo =
        ref.leftMouseHeld &&
        activeToolRef.current === 7 &&
        techRef.current.atmoGunLevel > 0 &&
        inventoryRef.current.atmoSeconds - ref.pendingAtmoSec > 0.02;

      if (holdingThermo || holdingAtmo) {
        const isThermo = holdingThermo;
        const spec = isThermo ? thermoSpecRef.current : atmoSpecRef.current;
        const dirSign = isThermo ? tempDirRef.current : atmoDirRef.current;
        const beamCol = dirSign > 0 ? spec.beamColorPlus : spec.beamColorMinus;

        if (isThermo) {
          ref.pendingThermoSec += dt;
          const dVal = spec.shiftPerSec * dt * dirSign;
          ref.pendingTempDelta += dVal;
          ref.liveTemp = clamp(ref.liveTemp + dVal, -1, 1);
        } else {
          ref.pendingAtmoSec += dt;
          const dVal = spec.shiftPerSec * dt * dirSign;
          ref.pendingAtmoDelta += dVal;
          ref.liveAtmo = clamp(ref.liveAtmo + dVal, -1, 1);
        }

        // Отрисовка мощного непрерывного терраформ-луча прямо на поверхность планеты (Панель 1!)
        const muzzle = _tmpVec.copy(shipRoot.position).addScaledVector(_forward, 1.05);
        const targetPt = surfHits.length > 0 ? surfHits[0].point : _surfPos;
        const dist = Math.max(1.0, muzzle.distanceTo(targetPt));
        const dir = _move.copy(targetPt).sub(muzzle).normalize();
        const mid = new THREE.Vector3().copy(muzzle).lerp(targetPt, 0.5);
        const beamQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const pulse = 1.0 + Math.sin(elapsed * 24) * 0.16;

        if (ref.laserBeamMesh) {
          ref.laserBeamMesh.position.copy(mid);
          ref.laserBeamMesh.scale.set(1.35 * pulse, dist, 1.35 * pulse);
          ref.laserBeamMesh.quaternion.copy(beamQuat);
          (ref.laserBeamMesh.material as THREE.MeshBasicMaterial).color.set(beamCol);
          ref.laserBeamMesh.visible = true;
        }
        if (ref.laserCoreMesh) {
          ref.laserCoreMesh.position.copy(mid);
          ref.laserCoreMesh.scale.set(0.95 * pulse, dist, 0.95 * pulse);
          ref.laserCoreMesh.quaternion.copy(beamQuat);
          (ref.laserCoreMesh.material as THREE.MeshBasicMaterial).color.set('#FFFFFF');
          ref.laserCoreMesh.visible = true;
        }
        if (ref.impactRingMesh && ref.impactCoreMesh) {
          const hitNorm = targetPt.clone().normalize();
          ref.impactRingMesh.position.copy(targetPt).addScaledVector(hitNorm, 0.28);
          ref.impactRingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hitNorm);
          ref.impactRingMesh.scale.setScalar(1.25 + Math.sin(elapsed * 18) * 0.25);
          (ref.impactRingMesh.material as THREE.MeshBasicMaterial).color.set(beamCol);
          (ref.impactRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
          ref.impactRingMesh.visible = true;

          ref.impactCoreMesh.position.copy(targetPt).addScaledVector(hitNorm, 0.22);
          ref.impactCoreMesh.scale.setScalar(1.1 + Math.sin(elapsed * 22) * 0.18);
          (ref.impactCoreMesh.material as THREE.MeshBasicMaterial).color.set(beamCol);
          ref.impactCoreMesh.visible = true;
          ref.impactTimer = 0.28;
        }
        ref.laserVisualTimer = 0.12;

        ref.terraBeamCommitTimer += dt;
        if (ref.terraBeamCommitTimer >= 0.35) {
          ref.terraBeamCommitTimer = 0;
          flushTerraRef.current();
        }
      } else if (ref.leftMouseHeld && activeToolRef.current === 3 && ref.fireCooldown <= 0) {
        fireLaserRef.current();
      }

      if (ref.laserVisualTimer > 0 && !holdingThermo && !holdingAtmo) {
        if (!ref.leftMouseHeld || activeToolRef.current !== 3) {
          ref.laserVisualTimer -= dt;
        } else if (ref.shipRoot) {
          const muzzle = _tmpVec.copy(ref.shipRoot.position).addScaledVector(_forward, 1.05);
          const targetPt = ref.lockedTarget ? ref.lockedTarget.pos : ref.currentAimPoint;
          const dist = Math.min(lSpec.range, muzzle.distanceTo(targetPt));
          const dir = _move.copy(targetPt).sub(muzzle).normalize();
          const endPt = _tmpVec2.copy(muzzle).addScaledVector(dir, dist);
          const mid = new THREE.Vector3().copy(muzzle).lerp(endPt, 0.5);
          const beamQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          const pulse = 0.95 + Math.sin(elapsed * 32) * 0.14;
          const beamWidth = (1.05 + lSpec.level * 0.16) * pulse;
          if (ref.laserBeamMesh) {
            ref.laserBeamMesh.position.copy(mid);
            ref.laserBeamMesh.scale.set(beamWidth, dist, beamWidth);
            ref.laserBeamMesh.quaternion.copy(beamQuat);
            (ref.laserBeamMesh.material as THREE.MeshBasicMaterial).color.set('#FF7A1A');
            ref.laserBeamMesh.visible = true;
          }
          if (ref.laserCoreMesh) {
            ref.laserCoreMesh.position.copy(mid);
            ref.laserCoreMesh.scale.set(beamWidth * 0.9, dist, beamWidth * 0.9);
            ref.laserCoreMesh.quaternion.copy(beamQuat);
            (ref.laserCoreMesh.material as THREE.MeshBasicMaterial).color.set('#FFF8CC');
            ref.laserCoreMesh.visible = true;
          }
          if (ref.impactRingMesh && ref.impactCoreMesh) {
            const hitNorm = endPt.clone().normalize();
            ref.impactRingMesh.position.copy(endPt).addScaledVector(hitNorm, 0.28);
            ref.impactRingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hitNorm);
            ref.impactRingMesh.scale.setScalar(1.05 + Math.sin(elapsed * 22) * 0.18);
            (ref.impactRingMesh.material as THREE.MeshBasicMaterial).color.set('#FF8C1A');
            (ref.impactRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
            ref.impactRingMesh.visible = true;
            ref.impactCoreMesh.position.copy(endPt).addScaledVector(hitNorm, 0.22);
            ref.impactCoreMesh.scale.setScalar(1.0 + Math.sin(elapsed * 28) * 0.16);
            (ref.impactCoreMesh.material as THREE.MeshBasicMaterial).color.set('#FFF4B8');
            ref.impactCoreMesh.visible = true;
            ref.impactTimer = 0.34;
          }
        }
        if (ref.laserVisualTimer <= 0) {
          if (ref.laserBeamMesh) ref.laserBeamMesh.visible = false;
          if (ref.laserCoreMesh) ref.laserCoreMesh.visible = false;
        }
      }

      if (
        ref.impactTimer > 0 &&
        !holdingThermo &&
        !holdingAtmo &&
        (!ref.leftMouseHeld || activeToolRef.current !== 3)
      ) {
        ref.impactTimer -= dt;
        const progress = 1 - Math.max(0, ref.impactTimer) / 0.38;
        if (ref.impactRingMesh) {
          ref.impactRingMesh.scale.setScalar(0.95 + progress * 1.45);
          (ref.impactRingMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
            0,
            0.94 * (1 - progress),
          );
          if (ref.impactTimer <= 0) ref.impactRingMesh.visible = false;
        }
        if (ref.impactCoreMesh) {
          ref.impactCoreMesh.scale.setScalar(Math.max(0.1, 1.1 - progress * 0.85));
          if (ref.impactTimer <= 0) ref.impactCoreMesh.visible = false;
        }
      }

      // Анимация взрывов
      if (ref.explosions.length > 0) {
        const nextExps: ExplosionVfx[] = [];
        for (const ex of ref.explosions) {
          ex.age += dt;
          if (ex.age >= ex.maxAge) {
            scene.remove(ex.mesh, ex.ring);
            ex.mesh.geometry.dispose();
            (ex.mesh.material as THREE.Material).dispose();
            ex.ring.geometry.dispose();
            (ex.ring.material as THREE.Material).dispose();
            continue;
          }
          const t = ex.age / ex.maxAge;
          ex.mesh.scale.setScalar(1 + t * 2.2);
          (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.92 * (1 - t));
          ex.ring.scale.setScalar(1 + t * 3.1);
          (ex.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t));
          nextExps.push(ex);
        }
        ref.explosions = nextExps;
      }

      // Анимация бродячих 3D-зверей (с ходьбой лап!) и мерцающих лучей сокровищ
      for (const cr of ref.roamingCreatures) {
        const ang = elapsed * cr.speed + cr.phase;
        const curLat = cr.baseLat + Math.sin(ang) * cr.radius;
        const curLon = cr.baseLon + Math.cos(ang * 0.85) * cr.radius;
        const bob = Math.abs(Math.sin(elapsed * 5.6 + cr.phase)) * 0.07;
        const posVec = latLonToVector3(curLat, curLon, cr.planetR + bob);
        alignObjectToSphereNormal(cr.group, posVec);

        const legs = cr.group.userData.legs as THREE.Object3D[] | undefined;
        if (legs && legs.length >= 4) {
          const swing = Math.sin(elapsed * 7.2 + cr.phase) * 0.42;
          legs[0].rotation.x = swing;
          legs[3].rotation.x = swing;
          legs[1].rotation.x = -swing;
          legs[2].rotation.x = -swing;
        }
      }
      for (let ri = 0; ri < ref.relicPillars.length; ri++) {
        const rel = ref.relicPillars[ri];
        const pillar = rel.userData.pillar as THREE.Mesh | undefined;
        const halo = rel.userData.halo as THREE.Mesh | undefined;
        if (pillar) {
          const pulse = 0.9 + Math.sin(elapsed * 3.4 + ri * 1.3) * 0.16;
          pillar.scale.set(pulse, 1, pulse);
        }
        if (halo) {
          halo.rotation.z += dt * 1.6;
        }
      }

      // 3. ОРБИТАЛЬНЫЕ ВОЛНЫ КОРАБЛЕЙ (Истребители, Крейсеры 2.2x, Босс-флагман!)
      if (ref.enemyShips.length > 0) {
        const { nextShips, newProjectiles } = stepOrbitalShips(
          ref.enemyShips,
          ref.flight.normal,
          ref.flight.forward,
          ref.flight.altitude,
          prof,
          isHostileRef.current,
          elapsed,
          dt,
        );
        ref.enemyShips = nextShips;
        if (newProjectiles.length > 0) {
          ref.projectiles.push(...newProjectiles);
        }

        const aliveIds = new Set<string>();
        for (const eShip of ref.enemyShips) {
          if (!eShip.alive) continue;
          aliveIds.add(eShip.id);
          const holder = ref.enemyMeshes.get(eShip.id);
          if (holder) {
            holder.position.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
            _enemyUp.set(eShip.pos.x, eShip.pos.y, eShip.pos.z).normalize();
            _enemyFwd.set(eShip.forward.x, eShip.forward.y, eShip.forward.z).normalize();
            const fd = _enemyFwd.dot(_enemyUp);
            _enemyFwd.addScaledVector(_enemyUp, -fd).normalize();
            if (_enemyFwd.lengthSq() > 0.01) {
              _enemyRight.crossVectors(_enemyUp, _enemyFwd).normalize();
              _rotMat.makeBasis(_enemyRight, _enemyUp, _enemyFwd);
              _targetQuat.setFromRotationMatrix(_rotMat);
              holder.quaternion.slerp(_targetQuat, 1 - Math.exp(-10 * dt));
            }
            if ((eShip.shipClass === 'boss' || eShip.shipClass === 'cruiser') && holder.children[0]) {
              animateShipThrusters(holder.children[0] as THREE.Group, elapsed, 1.55);
            }
          }
        }
        for (const [id, mesh] of ref.enemyMeshes.entries()) {
          if (!aliveIds.has(id)) {
            enemyShipsGroup.remove(mesh);
            disposeObject3D(mesh);
            ref.enemyMeshes.delete(id);
          }
        }
      } else if (
        isHostileRef.current &&
        curPlanet.factionId &&
        ref.waveState.nextWaveTimer > 0
      ) {
        ref.waveState.nextWaveTimer -= dt;
        if (ref.waveState.nextWaveTimer <= 0 && ref.waveState.currentWave < ref.waveState.totalWaves) {
          spawnOrbitalWaveRef.current(ref.waveState.currentWave + 1, true);
        }
      }

      // 4. ОГОНЬ ПВО С ПОВЕРХНОСТИ (снизу вверх по кораблю игрока при войне)
      ref.aaCooldown -= dt;
      if (isHostileRef.current && ref.aaCooldown <= 0) {
        ref.aaCooldown = prof.aaFireInterval;
        const aaOrigins: THREE.Vector3[] = [];
        for (const ent of curPlanet.surfaceEntities) {
          if (!ent.collected && ent.kind === 'turret') {
            aaOrigins.push(latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 0.9 * propScale));
          }
        }
        for (const poi of curPlanet.pois) {
          if (!poi.cleared && poi.kind === 'enemy_base') {
            aaOrigins.push(latLonToVector3(poi.lat, poi.lon, prof.flightRadius + 1.4 * propScale));
          }
        }
        aaOrigins.sort((a, b) => a.distanceTo(_shipPos) - b.distanceTo(_shipPos));
        let shots = 0;
        for (const origin of aaOrigins) {
          if (origin.distanceTo(_shipPos) <= prof.turretRange && shots < 2) {
            ref.projectiles.push(
              createSurfaceAAProjectile(
                `aa_${Date.now()}_${shots}`,
                { x: origin.x, y: origin.y, z: origin.z },
                { x: _shipPos.x, y: _shipPos.y, z: _shipPos.z },
                curPlanet.sizeClass === 'giant' ? 14 : 10,
                curPlanet.factionId ? FACTION_CATALOG[curPlanet.factionId].color : '#FF9F1C',
              ),
            );
            shots += 1;
          }
        }
      }

      // 5. СИМУЛЯЦИЯ СНАРЯДОВ, ТЯЖЁЛЫХ РАКЕТ И СПЛЕШ-УРОНА
      const survivingProjectiles: CombatProjectile[] = [];
      const activeProjIds = new Set<string>();

      const handleShipDestroyed = (deadShip: OrbitalEnemyShip) => {
        spawnExplosionRef.current(
          new THREE.Vector3(deadShip.pos.x, deadShip.pos.y, deadShip.pos.z),
          deadShip.shipClass === 'boss' ? '#F5C242' : '#FF7D45',
          deadShip.shipClass === 'boss' ? 3.2 : deadShip.shipClass === 'cruiser' ? 2.1 : 1.3,
        );
        const aliveLeft = ref.enemyShips.filter((s) => s.alive).length;
        setOrbitalShipsAlive(aliveLeft);

        if (deadShip.shipClass === 'boss' || deadShip.isBoss) {
          ref.waveState.bossActive = false;
          ref.waveState.bossDefeated = true;
        }
        callbacksRef.current.onKillEnemyReward(
          deadShip.shipClass,
          deadShip.name,
          curPlanet.resourceType,
        );

        if (
          aliveLeft === 0 &&
          isHostileRef.current &&
          ref.waveState.currentWave < ref.waveState.totalWaves
        ) {
          ref.waveState.nextWaveTimer = 3.0;
          const nextW = ref.waveState.currentWave + 1;
          const banner =
            nextW >= ref.waveState.totalWaves
              ? `Волна ${nextW}/${ref.waveState.totalWaves}: взлетает БОСС-ФЛАГМАН!`
              : `Волна ${nextW}/${ref.waveState.totalWaves}: взлетает перехват!`;
          ref.waveBannerTimer = 3.2;
          setWaveBanner(banner);
          callbacksRef.current.onNotify(`${banner} (через 3 сек)`);
        }
      };

      for (const proj of ref.projectiles) {
        const prevPos = proj.pos;
        let curVel = proj.vel;

        if (proj.isMissile) {
          if (proj.from === 'player') {
            const targetShip =
              ref.enemyShips.find((s) => s.alive && s.id === proj.targetId) ??
              ref.enemyShips.find((s) => s.alive && (s.shipClass === 'boss' || s.isBoss)) ??
              ref.enemyShips.find((s) => s.alive);
            if (targetShip) {
              curVel = stepHomingVelocity(prevPos, curVel, targetShip.pos, 6.8, dt);
            }
          } else if (proj.targetId === 'player') {
            // Тяжёлые вражеские ракеты плавно доворачивают — можно уйти Shift/Space/Z!
            curVel = stepHomingVelocity(
              prevPos,
              curVel,
              { x: _shipPos.x, y: _shipPos.y, z: _shipPos.z },
              proj.isHeavyRocket ? 2.1 : 3.0,
              dt,
            );
          }
        }

        const nextPos = {
          x: prevPos.x + curVel.x * dt,
          y: prevPos.y + curVel.y * dt,
          z: prevPos.z + curVel.z * dt,
        };
        const nextTtl = proj.ttl - dt;
        if (nextTtl <= 0) continue;

        let consumed = false;

        if (proj.from === 'player') {
          // 5a. Попадание по орбитальному кораблю (истребитель / крейсер / босс)
          for (let si = 0; si < ref.enemyShips.length; si++) {
            const eShip = ref.enemyShips[si];
            if (!eShip.alive) continue;
            const hitRadius =
              (eShip.shipClass === 'boss' ? 4.8 : eShip.shipClass === 'cruiser' ? 3.2 : 2.2) +
              proj.radius;
            if (segmentHitsSphere(prevPos, nextPos, eShip.pos, hitRadius)) {
              consumed = true;
              if (eShip.factionId && !isHostileRef.current) {
                callbacksRef.current.onTriggerRaceWar(eShip.factionId);
              }
              const { nextShip, destroyed } = applyDamageToEnemyShip(eShip, proj.damage);
              ref.enemyShips[si] = nextShip;
              if (destroyed) handleShipDestroyed(nextShip);

              // Сплеш-урон по области для ракет!
              if (proj.isMissile && (proj.blastRadius ?? 0) > 0) {
                const blastR = proj.blastRadius ?? 5.5;
                spawnExplosionRef.current(
                  new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z),
                  '#FF8C1A',
                  1.9,
                );
                for (let oi = 0; oi < ref.enemyShips.length; oi++) {
                  if (oi === si || !ref.enemyShips[oi].alive) continue;
                  const o = ref.enemyShips[oi];
                  const d = Math.hypot(
                    o.pos.x - nextPos.x,
                    o.pos.y - nextPos.y,
                    o.pos.z - nextPos.z,
                  );
                  if (d <= blastR) {
                    const splashRes = applyDamageToEnemyShip(o, Math.round(proj.damage * 0.6));
                    ref.enemyShips[oi] = splashRes.nextShip;
                    if (splashRes.destroyed) handleShipDestroyed(splashRes.nextShip);
                  }
                }
              }
              break;
            }
          }

          // 5b. Попадание по наземным ПВО-турелям периметра
          if (!consumed) {
            const aliveAaBefore = curPlanet.surfaceEntities.filter(
              (e) => !e.collected && e.kind === 'turret',
            ).length;
            for (const ent of curPlanet.surfaceEntities) {
              if (ent.collected || ent.kind !== 'turret') continue;
              const tPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 0.6 * propScale);
              if (
                segmentHitsSphere(
                  prevPos,
                  nextPos,
                  { x: tPos.x, y: tPos.y, z: tPos.z },
                  1.9 * propScale + proj.radius,
                )
              ) {
                consumed = true;
                if (curPlanet.factionId && !isHostileRef.current) {
                  callbacksRef.current.onTriggerRaceWar(curPlanet.factionId);
                }
                const rem = ent.hp - proj.damage;
                if (rem <= 0) {
                  spawnExplosionRef.current(tPos, '#FF7D45', 1.6);
                  callbacksRef.current.onAddMoney(160);
                  callbacksRef.current.onAddResource(curPlanet.resourceType, 1);
                  callbacksRef.current.onGrantShipXp(55, 10);
                  if (aliveAaBefore <= 1) {
                    callbacksRef.current.onNotify(
                      'Все башни ПВО уничтожены! Энергощит Главной Цитадели снят — атакуйте базу!',
                    );
                  } else {
                    callbacksRef.current.onNotify(
                      `Уничтожена «${ent.name}»! Осталось ПВО: ${aliveAaBefore - 1}`,
                    );
                  }
                }
                callbacksRef.current.onUpdatePlanet((prev) => ({
                  ...prev,
                  surfaceEntities: prev.surfaceEntities.map((e) =>
                    e.id === ent.id ? { ...e, hp: Math.max(0, rem), collected: rem <= 0 } : e,
                  ),
                }));
                break;
              }
            }
          }

          // 5c. Попадание по Главной Цитадели / базе (щит снижает урон до 15%, пока живы ПВО!)
          if (!consumed) {
            const aliveAaCount = curPlanet.surfaceEntities.filter(
              (e) => !e.collected && e.kind === 'turret',
            ).length;
            const dmgMult = computeCityBaseDamageMultiplier(aliveAaCount);

            for (const poi of curPlanet.pois) {
              if (poi.cleared || poi.kind !== 'enemy_base') continue;
              const bPos = latLonToVector3(poi.lat, poi.lon, prof.flightRadius + 0.9 * propScale);
              if (
                segmentHitsSphere(
                  prevPos,
                  nextPos,
                  { x: bPos.x, y: bPos.y, z: bPos.z },
                  2.6 * propScale + proj.radius,
                )
              ) {
                consumed = true;
                if (curPlanet.factionId && !isHostileRef.current) {
                  callbacksRef.current.onTriggerRaceWar(curPlanet.factionId);
                }
                if (aliveAaCount > 0 && ref.shieldToastCooldown <= 0) {
                  ref.shieldToastCooldown = 3.2;
                  callbacksRef.current.onNotify(
                    `Щит Цитадели активен (урон 15%) — уничтожьте ${aliveAaCount} башни ПВО по периметру!`,
                  );
                }
                const effDamage = Math.max(2, Math.round(proj.damage * dmgMult));
                const rem = poi.hp - effDamage;
                if (rem <= 0) {
                  spawnExplosionRef.current(bPos, '#F5C242', 3.4);
                  callbacksRef.current.onCapturePlanet();
                } else {
                  callbacksRef.current.onUpdatePlanet((prev) => ({
                    ...prev,
                    pois: prev.pois.map((x) =>
                      x.id === poi.id ? { ...x, hp: Math.max(0, rem), cleared: false } : x,
                    ),
                  }));
                }
                break;
              }
            }
          }

          if (!consumed && Math.hypot(nextPos.x, nextPos.y, nextPos.z) <= prof.flightRadius - 0.1) {
            consumed = true;
            if (proj.isMissile) {
              spawnExplosionRef.current(
                new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z),
                '#FF8C1A',
                1.8,
              );
            }
          }
        } else {
          // Вражеский выстрел / тяжёлая ракета / ПВО летит в игрока
          if (
            segmentHitsSphere(
              prevPos,
              nextPos,
              { x: _shipPos.x, y: _shipPos.y, z: _shipPos.z },
              1.65 + proj.radius,
            )
          ) {
            consumed = true;
            if (proj.isHeavyRocket) {
              spawnExplosionRef.current(
                new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z),
                '#FF592B',
                1.5,
              );
            }
            const { nextVitals, destroyed } = applyDamageToPlayerVitals(ref.vitals, proj.damage);
            if (destroyed) {
              ref.vitals = {
                ...nextVitals,
                hullHp: Math.round(nextVitals.maxHullHp * 0.38),
                shield: Math.round(nextVitals.maxShield * 0.35),
                timeSinceHit: 0,
              };
              callbacksRef.current.onNotify(
                'Корпус критически повреждён! Аварийный маневр — отремонтируйтесь на своей или союзной планете!',
              );
            } else {
              ref.vitals = nextVitals;
            }
            callbacksRef.current.onSyncShipVitals(ref.vitals.hullHp, ref.vitals.shield);
          }
        }

        if (!consumed) {
          const updatedProj: CombatProjectile = {
            ...proj,
            pos: nextPos,
            vel: curVel,
            ttl: nextTtl,
          };
          survivingProjectiles.push(updatedProj);
          activeProjIds.add(updatedProj.id);

          let pMesh = ref.projectileMeshes.get(updatedProj.id);
          if (!pMesh) {
            if (updatedProj.isHeavyRocket) {
              pMesh = buildHeavyRocketMesh(updatedProj.color);
            } else if (updatedProj.isMissile) {
              const missileGrp = buildMissileMesh(updatedProj.color);
              missileGrp.scale.setScalar(updatedProj.from === 'player' ? 1.2 : 1.45);
              pMesh = missileGrp;
            } else {
              const boltMesh = new THREE.Mesh(
                sharedBoltGeo,
                new THREE.MeshBasicMaterial({ color: updatedProj.color }),
              );
              const s = updatedProj.from === 'player' ? 0.9 : 1.25;
              boltMesh.scale.setScalar(s);
              pMesh = boltMesh;
            }
            projectilesGroup.add(pMesh);
            ref.projectileMeshes.set(updatedProj.id, pMesh);
          }
          pMesh.position.set(nextPos.x, nextPos.y, nextPos.z);
          if (updatedProj.isMissile || updatedProj.isHeavyRocket) {
            const vDir = _tmpVec.set(curVel.x, curVel.y, curVel.z).normalize();
            pMesh.quaternion.setFromUnitVectors(_tmpVec2.set(0, 0, 1), vDir);
          }
        }
      }

      ref.projectiles = survivingProjectiles;
      for (const [id, mesh] of ref.projectileMeshes.entries()) {
        if (!activeProjIds.has(id)) {
          projectilesGroup.remove(mesh);
          disposeObject3D(mesh);
          ref.projectileMeshes.delete(id);
        }
      }

      // 6. Регенерация щита вне боя и синхронизация
      const prevShield = ref.vitals.shield;
      ref.vitals = tickPlayerVitalsRegen(ref.vitals, dt);
      ref.vitalsSyncTimer += dt;
      if (ref.vitalsSyncTimer >= 0.4 && Math.abs(ref.vitals.shield - prevShield) > 0.01) {
        ref.vitalsSyncTimer = 0;
        callbacksRef.current.onSyncShipVitals(ref.vitals.hullHp, ref.vitals.shield);
      }

      // Луч инструмента (сканер/захват/высадка)
      if (isDescendingRef.current) ref.beamTimer = 0.5;
      if (ref.beamTimer > 0) {
        ref.beamTimer -= dt;
        const distToSurf = _shipPos.distanceTo(_surfPos);
        beamMesh.visible = true;
        beamMesh.position.copy(_shipPos).lerp(_surfPos, 0.5);
        beamMesh.scale.set(1, distToSurf, 1);
        beamMesh.quaternion.setFromUnitVectors(_move.set(0, 1, 0), _up);

        beamRing.visible = true;
        beamRing.position.copy(_surfPos).addScaledVector(_up, 0.14);
        beamRing.quaternion.setFromUnitVectors(_move.set(0, 0, 1), _up);
        beamRing.scale.setScalar(0.92 + Math.sin(elapsed * 16) * 0.15);
      } else {
        beamMesh.visible = false;
        beamRing.visible = false;
      }

      // 7. Синхронизация React HUD ~16 раз/с
      ref.hudSyncTimer += dt;
      if (ref.hudSyncTimer >= 0.06) {
        ref.hudSyncTimer = 0;
        const nextAltPct = Math.round(
          ((ref.flight.altitude - prof.minAlt) / Math.max(0.1, prof.maxAlt - prof.minAlt)) * 100,
        );
        setAltitudePct(nextAltPct);
        setFuelHud(ref.fuel);
        setIsBoostingHud(isBoosting);
        setMissileCooldownSec(Number(ref.missileCooldown.toFixed(1)));
        setLiveClimate({ temp: ref.liveTemp, atmo: ref.liveAtmo });

        const aliveBoss = ref.enemyShips.find(
          (s) => s.alive && (s.shipClass === 'boss' || s.isBoss),
        );
        setWaveHud({
          wave: ref.waveState.currentWave,
          totalWaves: ref.waveState.totalWaves,
          bossName: aliveBoss ? aliveBoss.name : null,
          bossHp: aliveBoss ? Math.max(0, Math.ceil(aliveBoss.hp)) : 0,
          bossMaxHp: aliveBoss ? aliveBoss.maxHp : 0,
          bossShield: aliveBoss ? Math.max(0, Math.ceil(aliveBoss.shield)) : 0,
          bossMaxShield: aliveBoss ? aliveBoss.maxShield : 0,
        });

        const lk = ref.lockedTarget;
        setReticle({
          x: ref.pointerScreen.x,
          y: ref.pointerScreen.y,
          visible: ref.pointerScreen.inside,
          lock: lk
            ? {
                name: lk.name,
                kind: lk.kind,
                hp: lk.hp,
                maxHp: lk.maxHp,
                shield: lk.kind === 'ship' ? lk.shield : undefined,
                maxShield: lk.kind === 'ship' ? lk.maxShield : undefined,
                hostile: isHostileRef.current || lk.kind !== 'ship',
              }
            : null,
        });

        // Проекция HTML-меток сканера (Панель 3: Город-база, Существа, Реликвии)
        if (ref.scanRevealTimer > 0 || activeToolRef.current === 1) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const labels: ScanLabelHud[] = [];
          const tryProject = (
            id: string,
            label: string,
            color: string,
            worldPos: THREE.Vector3,
          ) => {
            if (labels.length >= 7) return;
            // Проверяем, что объект на видимой стороне планеты
            if (worldPos.clone().normalize().dot(_up) < 0.25) return;
            _projVec.copy(worldPos).project(camera);
            if (_projVec.z < -1 || _projVec.z > 1) return;
            const sx = (_projVec.x * 0.5 + 0.5) * w;
            const sy = (-_projVec.y * 0.5 + 0.5) * h;
            if (sx < 40 || sx > w - 40 || sy < 70 || sy > h - 130) return;
            labels.push({ id, label, color, x: sx, y: sy });
          };

          for (const poi of curPlanet.pois) {
            const pPos = latLonToVector3(poi.lat, poi.lon, prof.flightRadius + 2.8 * propScale);
            tryProject(
              poi.id,
              poi.kind === 'enemy_base' && !poi.cleared
                ? `Город-база (${Math.ceil(poi.hp)} HP)`
                : poi.name,
              poi.kind === 'colony' ? '#54B878' : '#48BFE3',
              pPos,
            );
          }
          for (const ent of curPlanet.surfaceEntities) {
            if (ent.collected) continue;
            if (ent.kind === 'relic') {
              const rPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 2.4 * propScale);
              tryProject(ent.id, `Реликвия: ${ent.name}`, '#F5C242', rPos);
            } else if (ent.kind === 'creature') {
              const cPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 1.5 * propScale);
              tryProject(ent.id, `Существо: ${ent.name}`, '#54B878', cPos);
            }
          }
          setScanLabels(labels);
        } else {
          setScanLabels((prev) => (prev.length > 0 ? [] : prev));
        }
      }

      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      flushTerraRef.current();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      sceneRefs.current.enemyShipsGroup = undefined;
      sceneRefs.current.scene = undefined;
      sharedBoltGeo.dispose();
      initTex.dispose();
      disposeObject3D(scene);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planet.id]);

  // Реагируем на кнопку Dev «Вызвать Босс-волну с крейсерами» ПОСЛЕ создания сцены
  useEffect(() => {
    if (devBossWaveTrigger > 0 && devBossWaveTrigger !== consumedBossTriggerRef.current) {
      if (planet.factionId && sceneRefs.current.enemyShipsGroup) {
        consumedBossTriggerRef.current = devBossWaveTrigger;
        const totalW = getTotalWavesForPlanet(planet);
        spawnOrbitalWaveRef.current(totalW, true, true);
      }
    }
  }, [devBossWaveTrigger, planet]);

  // Обновляем текстуру, атмосферу и наземные объекты при терраформинге, боях или постройке колоний
  useEffect(() => {
    const ref = sceneRefs.current;
    if (ref.surfaceGroup) {
      rebuildSurfaceProps(ref.surfaceGroup, planet);
    }

    const texKey = `${planet.id}_${planet.tScore}_${Math.round(planet.temperature * 4)}`;
    if (ref.planetMesh && texKey !== ref.lastTextureKey) {
      ref.lastTextureKey = texKey;
      const mat = ref.planetMesh.material as THREE.MeshStandardMaterial;
      const oldMap = mat.map;
      mat.map = createPlanetCanvasTexture(planet, 512, 256, ref.maxAniso);
      mat.needsUpdate = true;
      oldMap?.dispose();
    }

    if (ref.atmoMesh) {
      const mat = ref.atmoMesh.material as THREE.ShaderMaterial;
      if (mat.uniforms?.uColor && mat.uniforms?.uIntensity) {
        const baseCol = new THREE.Color(BIOME_META[planet.biome].atmosphereColor);
        const lushCol = new THREE.Color('#69D2F5');
        mat.uniforms.uColor.value.copy(baseCol).lerp(lushCol, planet.tScore / 3);
        mat.uniforms.uIntensity.value = clamp(
          0.32 + (planet.atmosphere + 1) * 0.2 + planet.tScore * 0.12,
          0.22,
          0.95,
        );
      }
    }
  }, [planet, rebuildSurfaceProps]);

  const adjustAltitude = (delta: number) => {
    const nextAlt = clamp(sceneRefs.current.flight.altitude + delta, profile.minAlt, profile.maxAlt);
    sceneRefs.current.flight = { ...sceneRefs.current.flight, altitude: nextAlt };
    setAltitudePct(
      Math.round(((nextAlt - profile.minAlt) / Math.max(0.1, profile.maxAlt - profile.minAlt)) * 100),
    );
  };

  const handleStage2Click = () => {
    if (isDescending) return;
    spaceAudio.playWarp();
    setIsDescending(true);
    triggerBeamVisual('#F5C242', 0.8);
    window.setTimeout(() => {
      onTriggerStage2Landing();
    }, 500);
  };

  const resMeta = RESOURCE_META[planet.resourceType];
  const sizeMeta = PLANET_SIZE_META[planet.sizeClass];
  const raceDef = planet.factionId ? FACTION_CATALOG[planet.factionId] : null;
  const raceRelation = planet.factionId ? factionRelations[planet.factionId] ?? 'neutral' : null;
  const harvestableWhole = Math.floor(planet.storedResources || 0);
  const colonyLevel = Math.max(1, Math.min(4, planet.colonyLevel || 1));
  const nextColonyUpgradeCost = getColonyUpgradeCost(colonyLevel);
  const nextResourceCountdown = formatCountdownMMSS(getNextResourceCountdownSec(planet));

  // ТОЧНЫЙ ПОРЯДОК ДОКА 1–8 ПО ТЗ:
  // 1 Сканер, 2 Захват, 3 Лазер, 4 Ракеты, 5 Высадка, 6 Темп., 7 Атмосф., 8 Колония
  const tools: {
    id: PlanetToolId;
    label: string;
    short: string;
    badge?: string;
    locked?: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 1, label: 'Сканер планеты и меток', short: 'Сканер', icon: Radar },
    { id: 2, label: 'Луч захвата / Сбор', short: 'Захват', icon: Magnet },
    { id: 3, label: `Лазер Ур.${tech.laserLevel} (ЛКМ)`, short: 'Лазер', badge: `М${tech.laserLevel}`, icon: Crosshair },
    {
      id: 4,
      label: `Ракеты Ур.${tech.missileLevel} [R] (КД ${MISSILE_COOLDOWN_SEC}с)`,
      short: 'Ракеты',
      badge: missileCooldownSec > 0 ? `${missileCooldownSec}с` : `${inventory.missilesCount}`,
      icon: Zap,
    },
    { id: 5, label: `Высадить из трюма (${cargo.reduce((s, c) => s + c.count, 0)})`, short: 'Высадка', icon: Sprout },
    {
      id: 6,
      label:
        tech.thermoGunLevel > 0
          ? `Термо-луч Ур.${tech.thermoGunLevel} (зажать ЛКМ · ПКМ ±)`
          : 'Термо-пушка (купить в магазине)',
      short: 'Темп.',
      badge: tech.thermoGunLevel > 0 ? `${Math.round(inventory.thermoSeconds)}с` : '🔒',
      locked: tech.thermoGunLevel <= 0,
      icon: Thermometer,
    },
    {
      id: 7,
      label:
        tech.atmoGunLevel > 0
          ? `Атмо-луч Ур.${tech.atmoGunLevel} (зажать ЛКМ · ПКМ ±)`
          : 'Атмо-пушка (купить в магазине)',
      short: 'Атмосф.',
      badge: tech.atmoGunLevel > 0 ? `${Math.round(inventory.atmoSeconds)}с` : '🔒',
      locked: tech.atmoGunLevel <= 0,
      icon: Wind,
    },
    {
      id: 8,
      label: 'Основать колонию (T1+, −1 набор)',
      short: 'Колония',
      badge: `${inventory.colonyKits}`,
      icon: Building2,
    },
  ];

  const dotX = 64 + clamp(liveClimate.temp, -1, 1) * 48;
  const dotY = 64 - clamp(liveClimate.atmo, -1, 1) * 48;
  const tempLabel =
    liveClimate.temp < -0.45 ? 'Холод' : liveClimate.temp > 0.45 ? 'Жара' : 'Норма';
  const atmoLabel =
    liveClimate.atmo < -0.45 ? 'Вакуум' : liveClimate.atmo > 0.45 ? 'Плотная' : 'Норма';

  const shieldPct = Math.max(0, Math.min(100, Math.round((shipShield / Math.max(1, shipStats.shield)) * 100)));
  const hullPct = Math.max(0, Math.min(100, Math.round((shipHullHp / Math.max(1, shipStats.shield)) * 100)));
  const fuelPct = Math.max(0, Math.min(100, Math.round((fuelHud / Math.max(1, effectiveMaxFuel)) * 100)));
  const activeTurretsCount = planet.surfaceEntities.filter((e) => !e.collected && e.kind === 'turret').length;
  const activeBasesCount = planet.pois.filter((p) => !p.cleared && p.kind === 'enemy_base').length;

  const showTerraPanel = hudVisibility !== 'clean' && (activeTool === 6 || activeTool === 7);

  return (
    <div className="relative w-full h-full select-none">
      <div
        ref={mountRef}
        data-testid="planet-flight-canvas"
        className="w-full h-full cursor-crosshair"
      />

      {/* Проекционные метки сканера над 3D-объектами поверхности (Панель 3!) */}
      {hudVisibility !== 'clean' && scanLabels.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {scanLabels.map((lbl) => (
            <div
              key={lbl.id}
              className="absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded-md bg-[#0E1D2A]/90 border text-[10px] font-display font-bold whitespace-nowrap shadow-md"
              style={{ left: lbl.x, top: lbl.y, borderColor: `${lbl.color}99`, color: lbl.color }}
            >
              {lbl.label}
            </div>
          ))}
        </div>
      )}

      {/* Свободный 3D-прицел под курсором мыши */}
      {reticle.visible && (
        <div
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2"
          style={{ left: reticle.x, top: reticle.y }}
        >
          <div
            className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-transform ${
              reticle.lock
                ? 'border-[#FF595E] scale-110 shadow-[0_0_12px_rgba(255,89,94,0.8)]'
                : activeTool === 3 || activeTool === 4
                  ? 'border-[#F5C242]/85'
                  : activeTool === 6 || activeTool === 7
                    ? 'border-[#54B878]/85'
                    : 'border-[#48BFE3]/65'
            }`}
          >
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                reticle.lock ? 'bg-[#FF595E]' : 'bg-[#F5C242]'
              }`}
            />
          </div>
          {reticle.lock && (
            <div className="absolute left-1/2 top-11 -translate-x-1/2 whitespace-nowrap bg-[#101D2A]/95 border border-[#FF595E]/70 rounded-lg px-2 py-0.5 text-[10px] font-display font-bold text-[#FFE8E8] shadow-lg">
              {reticle.lock.name} · {reticle.lock.hp}/{reticle.lock.maxHp} HP
              {reticle.lock.maxShield && reticle.lock.maxShield > 0
                ? ` · Щит ${reticle.lock.shield ?? 0}`
                : ''}
            </div>
          )}
        </div>
      )}

      {/* Верхняя полоса БОСС-КОРАБЛЯ (Панель 2: HP + Щит!) */}
      {waveHud.bossName && waveHud.bossHp > 0 && (
        <div
          data-testid="boss-hp-bar"
          className="pointer-events-none fixed top-[64px] left-1/2 -translate-x-1/2 z-30 w-[400px] max-w-[90vw] hud-panel-solid rounded-2xl px-4 py-2.5 border border-[#FF595E]/85 shadow-2xl"
        >
          <div className="flex items-center justify-between text-xs font-display font-extrabold mb-1">
            <span className="text-[#FF8D8E] uppercase tracking-wider truncate">
              {waveHud.bossName}
            </span>
            <span className="hud-num text-[#F5C242] shrink-0 ml-2">
              {waveHud.bossHp} / {waveHud.bossMaxHp} HP
            </span>
          </div>
          {waveHud.bossMaxShield > 0 && (
            <div className="h-1.5 w-full rounded-full bg-[#091826] overflow-hidden mb-1">
              <div
                className="h-full bg-[#48BFE3] transition-all duration-150"
                style={{
                  width: `${Math.max(0, Math.min(100, Math.round((waveHud.bossShield / waveHud.bossMaxShield) * 100)))}%`,
                }}
              />
            </div>
          )}
          <div className="h-2.5 w-full rounded-full bg-[#1B0E14] overflow-hidden border border-[#FF595E]/40">
            <div
              className="h-full bg-gradient-to-r from-[#FF595E] via-[#E87A30] to-[#F5C242] transition-all duration-150"
              style={{
                width: `${Math.max(0, Math.min(100, Math.round((waveHud.bossHp / Math.max(1, waveHud.bossMaxHp)) * 100)))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Баннер смены волны («Волна 2/4: взлетает перехват!») */}
      {waveBanner && !waveHud.bossName && (
        <div
          data-testid="wave-banner"
          className="pointer-events-none fixed top-[66px] left-1/2 -translate-x-1/2 z-30 hud-panel-solid rounded-xl px-4 py-2 border border-[#F5C242]/80 text-xs font-display font-extrabold text-[#F5C242] tracking-wide shadow-xl"
        >
          {waveBanner}
        </div>
      )}

      {/* Минималистичная верхняя левая пилюля (только в режиме 'full', строго вертикальный стек без наезда на правую панель!) */}
      {hudVisibility === 'full' && (
        <div className="fixed left-4 top-3 z-20 flex flex-col items-start gap-1.5 max-w-[340px]">
          <div className="hud-panel rounded-2xl px-3 py-1.5 flex items-center gap-2.5">
            <button
              type="button"
              data-testid="open-galaxy-btn"
              onClick={() => {
                spaceAudio.playClick();
                onOpenGalaxy();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#1A3042] hover:bg-[#25445E] border border-[#48BFE3]/50 text-xs font-display font-bold text-[#EAF4FA] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#48BFE3]" />
              <span>Карта</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display font-bold text-sm text-[#EAF4FA] truncate max-w-[160px]">
                {planet.name}
              </span>
              <span className="hud-num text-xs font-extrabold px-1.5 py-0.5 rounded-md bg-[#12242E] text-[#54B878] border border-[#54B878]/50">
                T{planet.tScore}
              </span>
              <span
                className="text-[10px] font-display font-bold px-1.5 py-0.5 rounded border hidden md:inline"
                style={{
                  color: sizeMeta.badgeColor,
                  borderColor: `${sizeMeta.badgeColor}66`,
                }}
              >
                {sizeMeta.shortLabel}
              </span>
            </div>
          </div>

          {/* Компактный боевой статус при наличии флота / ПВО */}
          {(isHostileNow || orbitalShipsAlive > 0 || activeBasesCount > 0) && raceDef && (
            <div
              className={`hud-panel rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-xs border ${
                isHostileNow ? 'border-[#FF595E]/70' : 'border-[#48BFE3]/40'
              }`}
            >
              <span
                className="font-display font-bold"
                style={{ color: raceRelation ? getRelationColor(raceRelation) : '#F5C242' }}
              >
                {raceDef.shortName}
              </span>
              <span className="hud-num text-[#F5C242] font-bold">
                В.{waveHud.wave}/{waveHud.totalWaves}
              </span>
              <span className="hud-num text-[#CFE4F2]">
                Кор: {orbitalShipsAlive} · ПВО: {activeTurretsCount}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Правая панель терраформинга — СКРЫТА ПО УМОЛЧАНИЮ, появляется ТОЛЬКО при выборе [6] Темп. или [7] Атмосф. (Панель 1!) */}
      {showTerraPanel && (
        <aside
          data-testid="terraforming-panel"
          className="fixed right-4 top-[72px] z-20 w-[228px] hud-panel rounded-2xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-xs uppercase tracking-wide text-[#8ECAE6]">
              {activeTool === 6 ? 'Термо-луч [6]' : 'Атмо-луч [7]'}
            </span>
            <span className="hud-num font-extrabold text-sm px-2 py-0.5 rounded-md bg-[#12202C] text-[#54B878] border border-[#54B878]/50">
              T{planet.tScore}
            </span>
          </div>

          <div className="flex justify-center">
            <svg
              viewBox="0 0 128 128"
              className="w-[116px] h-[116px]"
              aria-label="Климатическая мишень терраформинга"
            >
              <circle cx="64" cy="64" r="58" fill="#101D28" stroke="#48BFE3" strokeOpacity="0.4" strokeWidth="1.5" />
              <circle cx="64" cy="64" r="46" fill="#2A2C22" stroke="#E87A30" strokeOpacity="0.45" strokeWidth="1" />
              <circle cx="64" cy="64" r="30" fill="#1E3F3B" stroke="#48BFE3" strokeOpacity="0.55" strokeWidth="1" />
              <circle cx="64" cy="64" r="15" fill="#266B48" stroke="#54B878" strokeWidth="1.5" />
              <line x1="8" y1="64" x2="120" y2="64" stroke="#48BFE3" strokeOpacity="0.22" strokeDasharray="3 3" />
              <line x1="64" y1="8" x2="64" y2="120" stroke="#48BFE3" strokeOpacity="0.22" strokeDasharray="3 3" />
              <text x="64" y="16" textAnchor="middle" fill="#8ECAE6" fontSize="8">АТМ+</text>
              <text x="64" y="121" textAnchor="middle" fill="#8ECAE6" fontSize="8">АТМ-</text>
              <text x="14" y="67" textAnchor="start" fill="#69D2F5" fontSize="8">Х</text>
              <text x="114" y="67" textAnchor="end" fill="#E87A30" fontSize="8">Ж</text>
              <circle cx={dotX} cy={dotY} r="5.5" fill="#F5C242" stroke="#0B141D" strokeWidth="1.5" />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="bg-[#12202C] rounded-lg px-2 py-1 text-center">
              <div className="text-[#7E9DB3]">Темп.</div>
              <div className="font-semibold text-[#EAF4FA]">{tempLabel}</div>
            </div>
            <div className="bg-[#12202C] rounded-lg px-2 py-1 text-center">
              <div className="text-[#7E9DB3]">Атмосф.</div>
              <div className="font-semibold text-[#EAF4FA]">{atmoLabel}</div>
            </div>
          </div>

          {/* Переключатель полярности + / - (также работает по ПКМ!) */}
          <div className="flex gap-1">
            {activeTool === 6 ? (
              <>
                <button
                  type="button"
                  onClick={() => setTempDir(1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    tempDir > 0 ? 'bg-[#E87A30] text-white' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Нагрев +
                </button>
                <button
                  type="button"
                  onClick={() => setTempDir(-1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    tempDir < 0 ? 'bg-[#48BFE3] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Охлажд. −
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAtmoDir(1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    atmoDir > 0 ? 'bg-[#54B878] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Уплотн. +
                </button>
                <button
                  type="button"
                  onClick={() => setAtmoDir(-1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    atmoDir < 0 ? 'bg-[#A78BFA] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Разреж. −
                </button>
              </>
            )}
          </div>

          <div className="text-[11px] bg-[#101E2A] rounded-xl px-2.5 py-2 space-y-1 border border-[#48BFE3]/25">
            {activeTool === 6 ? (
              tech.thermoGunLevel > 0 ? (
                <>
                  <div className="flex justify-between text-[#EAF4FA]">
                    <span>{thermoSpec.name}</span>
                    <span className="hud-num font-bold text-[#F5C242]">
                      {Math.round(inventory.thermoSeconds)}с
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8DAAC0]">
                    Зажмите ЛКМ по планете · ПКМ меняет ±
                  </div>
                </>
              ) : (
                <div className="text-[#FF9E8A] text-[10px]">
                  Пушка не установлена — купите Термо-луч в магазине!
                </div>
              )
            ) : tech.atmoGunLevel > 0 ? (
              <>
                <div className="flex justify-between text-[#EAF4FA]">
                  <span>{atmoSpec.name}</span>
                  <span className="hud-num font-bold text-[#54B878]">
                    {Math.round(inventory.atmoSeconds)}с
                  </span>
                </div>
                <div className="text-[10px] text-[#8DAAC0]">
                  Зажмите ЛКМ по планете · ПКМ меняет ±
                </div>
              </>
            ) : (
              <div className="text-[#FF9E8A] text-[10px]">
                Пушка не установлена — купите Атмо-генератор в магазине!
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              spaceAudio.playClick();
              onOpenShop();
            }}
            className="w-full py-1.5 rounded-xl bg-[#192F41] hover:bg-[#23415A] border border-[#48BFE3]/40 text-[11px] font-display font-semibold text-[#8ECAE6] cursor-pointer"
          >
            Магазин пушек и топлива лучей
          </button>
        </aside>
      )}

      {/* Компактный блок действий справа внизу (Колония + Связь с расой + Высадка в Этап 2) */}
      {hudVisibility !== 'clean' && (
        <div className="fixed right-4 bottom-[106px] z-20 w-[236px] flex flex-col gap-2">
          {/* Карточка своей колонии: Уровень 1..4, таймер добычи MM:SS, сбор, улучшение и бесплатная дозаправка */}
          {planet.owner === 'player' && planet.colonyCount > 0 && hudVisibility === 'full' && (
            <div className="hud-panel rounded-2xl p-2.5 space-y-1.5 border border-[#54B878]/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-[#89F0B0]">
                  Колония Ур.{colonyLevel}/4
                </span>
                <span className="hud-num font-bold text-[#EAF4FA]">
                  {harvestableWhole}/{planet.storageCap}
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] text-[#9AB6CA]">
                <span className="flex items-center gap-1" style={{ color: resMeta.color }}>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: resMeta.color }}
                  />
                  {resMeta.shortName}
                </span>
                <span className="hud-num flex items-center gap-1 text-[#CFE4F2]">
                  <Clock className="w-3 h-3 text-[#48BFE3]" />
                  {harvestableWhole >= planet.storageCap ? 'Склад полон' : `+1 через ${nextResourceCountdown}`}
                </span>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  data-testid="harvest-planet-btn"
                  disabled={harvestableWhole <= 0}
                  onClick={() => {
                    spaceAudio.playBeam();
                    onHarvestPlanet();
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#246646] hover:bg-[#2F845A] disabled:opacity-40 text-white font-display font-bold text-[11px] cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span>[E] ({harvestableWhole})</span>
                </button>

                {nextColonyUpgradeCost && (
                  <button
                    type="button"
                    data-testid="upgrade-colony-btn"
                    onClick={() => {
                      spaceAudio.playBuildStage();
                      onUpgradeColony();
                    }}
                    title={`Улучшить колонию до Ур.${colonyLevel + 1}: ${nextColonyUpgradeCost.money} Д.${
                      Object.entries(nextColonyUpgradeCost.resources)
                        .filter(([, amt]) => (amt || 0) > 0)
                        .map(
                          ([key, amt]) =>
                            ` + ${amt} ${RESOURCE_META[key as keyof typeof RESOURCE_META].shortName}`,
                        )
                        .join('')
                    }`}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#1A3448] hover:bg-[#254A66] border border-[#48BFE3]/50 text-[#EAF4FA] font-display font-bold text-[11px] cursor-pointer"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5 text-[#F5C242]" />
                    <span>Ур.{colonyLevel + 1}</span>
                  </button>
                )}
              </div>

              {fuelHud < effectiveMaxFuel - 1 && (
                <button
                  type="button"
                  data-testid="colony-refuel-btn"
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onRefuelAtColony();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#262112] hover:bg-[#362E18] border border-[#F5C242]/60 text-[#F5C242] font-display font-bold text-[11px] cursor-pointer"
                >
                  <Fuel className="w-3.5 h-3.5" />
                  <span>Дозаправка бака (бесплатно)</span>
                </button>
              )}
            </div>
          )}

          {/* Связь с расой (если планета принадлежит инопланетной расе) */}
          {raceDef && (
            <button
              type="button"
              data-testid="flight-diplomacy-btn"
              onClick={() => {
                spaceAudio.playClick();
                onOpenDiplomacy(planet.factionId ?? null);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl hud-panel hover:border-[#F5C242] text-[#EAF4FA] font-display font-bold text-xs cursor-pointer"
            >
              <Radio className="w-4 h-4 text-[#48BFE3]" />
              <span>[T] Связь: {raceDef.shortName}</span>
            </button>
          )}

          {/* Кнопка высадки в Этап 2 / возврат на Родную планету (мост со Stage 2 — не ломать!) */}
          <button
            type="button"
            data-testid="stage2-landing-btn"
            disabled={isDescending}
            onClick={handleStage2Click}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-white font-display font-bold text-xs shadow-lg transition-all cursor-pointer disabled:opacity-70 ${
              planet.isHomeworld
                ? 'bg-[#2A7B56] hover:bg-[#349468] border-[#78E0A8]'
                : 'bg-[#E87A30] hover:bg-[#F38C45] border-[#F5C242]'
            }`}
          >
            {planet.isHomeworld ? (
              <Home className="w-4 h-4 shrink-0" />
            ) : (
              <Rocket className="w-4 h-4 shrink-0" />
            )}
            <span className="leading-snug text-center">
              {isDescending
                ? planet.isHomeworld
                  ? 'Посадка на базу...'
                  : 'Спуск капсулы...'
                : planet.isHomeworld
                  ? 'Сесть на родную планету (База / Нанять отряд)'
                  : 'Высадиться с отрядом'}
            </span>
          </button>
        </div>
      )}

      {/* Нижняя зона: тонкая полоска статуса (Корпус / Щит / Топливо) + компактный док 1–8 */}
      {hudVisibility !== 'clean' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center gap-1.5 px-3">
          {/* Тонкая полоска Корпус / Щит / Топливо прямо над доком */}
          <div
            data-testid="flight-vitals-strip"
            className="pointer-events-auto hud-panel rounded-xl px-3.5 py-1.5 flex items-center gap-4 flex-wrap justify-center text-[11px]"
          >
            {/* Корпус */}
            <div className="flex items-center gap-1.5 min-w-[105px]">
              <Wrench className="w-3.5 h-3.5 text-[#54B878] shrink-0" />
              <div className="w-16 h-2 rounded-full bg-[#0C1822] overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${hullPct}%`,
                    backgroundColor: hullPct < 35 ? '#FF595E' : '#54B878',
                  }}
                />
              </div>
              <span className="hud-num font-bold text-[#EAF4FA]">{Math.round(shipHullHp)}</span>
            </div>

            {/* Щит */}
            <div className="flex items-center gap-1.5 min-w-[105px]">
              <Shield className="w-3.5 h-3.5 text-[#48BFE3] shrink-0" />
              <div className="w-16 h-2 rounded-full bg-[#0C1822] overflow-hidden">
                <div className="h-full bg-[#48BFE3] transition-all" style={{ width: `${shieldPct}%` }} />
              </div>
              <span className="hud-num font-bold text-[#8ECAE6]">{Math.round(shipShield)}</span>
            </div>

            {/* Топливо бака */}
            <div className="flex items-center gap-1.5 min-w-[135px]">
              <Fuel
                className={`w-3.5 h-3.5 shrink-0 ${
                  fuelPct < 20 ? 'text-[#FF595E]' : isBoostingHud ? 'text-[#FF9F43]' : 'text-[#F5C242]'
                }`}
              />
              <div className="w-20 h-2 rounded-full bg-[#0C1822] overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${fuelPct}%`,
                    backgroundColor:
                      fuelPct < 20 ? '#FF595E' : isBoostingHud ? boosterSpec.trailColor : '#F5C242',
                  }}
                />
              </div>
              <span
                className={`hud-num font-bold ${fuelPct < 20 ? 'text-[#FF8D8E]' : 'text-[#F5C242]'}`}
              >
                {Math.round(fuelHud)}/{effectiveMaxFuel}
              </span>
            </div>

            {/* Компактная высота орбиты */}
            <div className="hidden sm:flex items-center gap-1 text-[10px] text-[#8DAAC0] hud-num border-l border-[#48BFE3]/25 pl-3">
              <span>Выс. {altitudePct}%</span>
              <button
                type="button"
                aria-label="Снизить высоту"
                onClick={() => adjustAltitude(-1.8)}
                className="p-0.5 rounded bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Набрать высоту"
                onClick={() => adjustAltitude(1.8)}
                className="p-0.5 rounded bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Док инструментов 1–8 */}
          <div
            data-testid="flight-tool-dock"
            className="pointer-events-auto hud-panel rounded-2xl p-1.5 flex items-center gap-1 max-w-full overflow-x-auto"
          >
            {tools.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-testid={`tool-slot-${tool.id}`}
                  title={`${tool.label} [${tool.id}]`}
                  onClick={() => {
                    setActiveTool(tool.id);
                    spaceAudio.playClick();
                  }}
                  className={`relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-display font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#F5C242] text-[#0E1924] shadow-md'
                      : tool.locked
                        ? 'bg-[#121D27] text-[#6B8599] hover:bg-[#192836]'
                        : 'bg-[#142432] text-[#B8D0E0] hover:bg-[#1E3548]'
                  }`}
                >
                  <span
                    className={`hud-num text-[10px] font-extrabold px-1 rounded ${
                      active ? 'bg-[#0E1924]/20 text-[#0E1924]' : 'bg-[#0C1720] text-[#48BFE3]'
                    }`}
                  >
                    {tool.id}
                  </span>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{tool.short}</span>
                  {tool.badge !== undefined && (
                    <span
                      className={`hud-num text-[10px] font-bold px-1 rounded ${
                        active ? 'bg-[#0E1924]/20 text-[#0E1924]' : 'bg-[#0A141D] text-[#F5C242]'
                      }`}
                    >
                      {tool.badge}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              data-testid="execute-tool-btn"
              onClick={executeActiveTool}
              className="ml-1 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-xs whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {activeTool === 3
                  ? 'Огонь'
                  : activeTool === 4
                    ? 'Запуск [R]'
                    : activeTool === 6 || activeTool === 7
                      ? 'Луч (ЛКМ)'
                      : 'Применить'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
