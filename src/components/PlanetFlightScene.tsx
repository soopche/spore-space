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
  Users,
  PawPrint,
  Leaf,
  Hourglass,
} from 'lucide-react';
import {
  AnimalArchetype,
  CargoItem,
  NativeRaceType,
  PlanetData,
  PlanetSurfaceEntity,
  ShipComputedStats,
  ShipConfig,
  clamp,
  computePlanetTScore,
  formatPlanetClearBadge,
  getPlanetQuestCooldownRemainingSec,
  getSpeciesArchetypeLabel,
} from '../core/spaceContract';
import {
  BIOME_META,
  PLANET_SIZE_META,
  PLANET_TEMPLATE_META,
  QUEST_META,
  resolvePlanetTemplateId,
} from '../core/galaxyGenerator';
import {
  MISSILE_COOLDOWN_SEC,
  RESOURCE_META,
  ShipTechLevels,
  SpaceInventory,
  formatCountdownMMSS,
  getAtmoGunSpec,
  getBoosterSpec,
  getColonyMiningIntervalSec,
  getColonyUpgradeCost,
  getEcosystemMiningBonusPct,
  getEcosystemMiningBonusSec,
  getEffectiveCrewCapacity,
  getFuelTankCapacity,
  getLaserSpec,
  getMissileSpec,
  getNextResourceCountdownSec,
  getShipFoodCharges,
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
  createNeutralTowerVolley,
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
  buildCityBaseMesh,
  buildEnergyOrbMesh,
  buildLocalNativeMesh,
  buildRelicChestMesh,
  buildSurfaceCreatureMesh,
  buildSurfaceTurretMesh,
} from '../three/planetProps';
import {
  alignObjectToSphereNormal,
  createDisplacedPlanetGeometry,
  createPlanetCanvasTexture,
  createSurfaceMicroBumpTexture,
  latLonToVector3,
  updatePlanetGeometryRelief,
} from '../three/planetTextures';
import {
  InteractiveFloraBatcher,
  PlanetBackgroundLandscape,
  PlanetWaterLayer,
} from '../three/planetTerrain3D';
import {
  canPlaceEntityOnPlanet,
  computePlanetClimateFactors,
  countActivePlanetEcosystem,
  getPlanetPlacementLimits,
  getPlanetSurfaceRadius,
  latLonToNormal,
  samplePlanetTerrain,
} from '../core/planetTerrain';
import { spaceAudio } from '../core/audioEngine';
import {
  SphericalFlightState,
  createInitialFlightState,
  normalToLatLon,
  stepSphericalFlight,
} from '../core/flightPhysics';
import type { HudVisibilityMode } from './SpaceHUD';
import { AllyShipRenderRig } from '../three/allyShips';
import {
  type AllyActiveTool,
  type AllyShipStatePacket,
  type SharedWorldEvent,
} from '../multiplayer/spaceWorldSync';
import { COOP_STATE_SEND_INTERVAL_MS } from '../multiplayer/spaceCoop';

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
  squadCount: number;
  isCoopActive?: boolean;
  remoteAlliesRef?: React.MutableRefObject<Map<string, AllyShipStatePacket>>;
  incomingCombatEventsRef?: React.MutableRefObject<SharedWorldEvent[]>;
  onEmitAllyState?: (packet: Omit<AllyShipStatePacket, 'peerId' | 'playerName'>) => void;
  onEmitWorldEvent?: (event: SharedWorldEvent) => void;
  factionRelations: FactionRelationsMap;
  hudVisibility: HudVisibilityMode;
  onUpdatePlanet: (updater: (prev: PlanetData) => PlanetData) => void;
  onAddCargo: (item: Omit<CargoItem, 'id' | 'count'>) => void;
  onConsumeCargo: (cargoId?: string) => CargoItem | null;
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
  stunned?: boolean;
}

interface PickupHoverHud {
  name: string;
  kind: 'flora' | 'creature' | 'native' | 'relic';
}

interface ScanLabelHud {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
}

interface AllyLabelHud {
  peerId: string;
  name: string;
  color: string;
  hp: number;
  maxHp: number;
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
const _prevShipPos = new THREE.Vector3();
const _shipVel = new THREE.Vector3();
const _surfPos = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _enemyUp = new THREE.Vector3();
const _enemyFwd = new THREE.Vector3();
const _enemyRight = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _invTurretQuat = new THREE.Quaternion();
const _turretLocalTarget = new THREE.Vector3();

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
  squadCount,
  isCoopActive = false,
  remoteAlliesRef,
  incomingCombatEventsRef,
  onEmitAllyState,
  onEmitWorldEvent,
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
  const [cooldownNowMs, setCooldownNowMs] = useState<number>(() => Date.now());
  const [orbitalShipsAlive, setOrbitalShipsAlive] = useState<number>(0);
  const [missileCooldownSec, setMissileCooldownSec] = useState<number>(0);
  const [waveBanner, setWaveBanner] = useState<string | null>(null);
  const [scanLabels, setScanLabels] = useState<ScanLabelHud[]>([]);
  const [allyLabels, setAllyLabels] = useState<AllyLabelHud[]>([]);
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
    bossStunned: boolean;
  }>({
    wave: 1,
    totalWaves: getTotalWavesForPlanet(planet),
    bossName: null,
    bossHp: 0,
    bossMaxHp: 0,
    bossShield: 0,
    bossMaxShield: 0,
    bossStunned: false,
  });

  // Выбор конкретного существа / растения / жителя для инструмента [5] Высадка
  const deployableCargo = useMemo(
    () =>
      cargo.filter(
        (c) => (c.kind === 'flora' || c.kind === 'creature' || c.kind === 'native') && c.count > 0,
      ),
    [cargo],
  );
  const [selectedCargoId, setSelectedCargoId] = useState<string>(
    () => deployableCargo[0]?.id ?? '',
  );
  useEffect(() => {
    if (deployableCargo.length === 0) {
      if (selectedCargoId !== '') setSelectedCargoId('');
    } else if (!deployableCargo.some((c) => c.id === selectedCargoId)) {
      setSelectedCargoId(deployableCargo[0].id);
    }
  }, [deployableCargo, selectedCargoId]);
  const selectedCargoIdRef = useRef(selectedCargoId);
  selectedCargoIdRef.current = selectedCargoId;
  const deployableCargoRef = useRef(deployableCargo);
  deployableCargoRef.current = deployableCargo;
  const ecoCounts = useMemo(() => countActivePlanetEcosystem(planet), [planet]);
  const placementLimits = useMemo(() => getPlanetPlacementLimits(planet), [planet]);

  // Живой прицел под курсором (свободное 3D-прицеливание + прицел захвата [2])
  const [reticle, setReticle] = useState<{
    x: number;
    y: number;
    visible: boolean;
    lock: TargetLockHud | null;
    pickup: PickupHoverHud | null;
  }>({ x: 720, y: 450, visible: false, lock: null, pickup: null });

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

  const isCoopActiveRef = useRef(isCoopActive);
  isCoopActiveRef.current = isCoopActive;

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
    onEmitAllyState,
    onEmitWorldEvent,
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
    onEmitAllyState,
    onEmitWorldEvent,
  };

  // Внутренние ссылки 3D-сцены и боевой симуляции
  const sceneRefs = useRef<{
    scene?: THREE.Scene;
    planetMesh?: THREE.Mesh;
    waterLayer?: PlanetWaterLayer;
    bgLandscape?: PlanetBackgroundLandscape;
    interactiveFlora?: InteractiveFloraBatcher;
    atmoMesh?: THREE.Mesh;
    surfaceGroup?: THREE.Group;
    beamMesh?: THREE.Mesh;
    beamRing?: THREE.Mesh;
    beamTargetPos: THREE.Vector3 | null;
    laserBeamMesh?: THREE.Mesh;
    laserCoreMesh?: THREE.Mesh;
    impactRingMesh?: THREE.Mesh;
    impactCoreMesh?: THREE.Mesh;
    terraVfxRings: THREE.Mesh[];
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
      entityId: string;
      kind: 'creature' | 'native';
      speciesType?: string;
      group: THREE.Group;
      baseLat: number;
      baseLon: number;
      radius: number;
      phase: number;
      speed: number;
      planetR: number;
      currentPos: THREE.Vector3;
    }>;
    relicPillars: THREE.Object3D[];
    surfaceTurrets: Array<{
      entityId: string;
      group: THREE.Group;
      turretHead?: THREE.Group;
      reactorCore?: THREE.Mesh;
      damageGroup?: THREE.Group;
      pos: THREE.Vector3;
      hp: number;
      maxHp: number;
      provoked: boolean;
      isElite: boolean;
    }>;
    turretYaws: Map<string, number>;
    neutralTowerVolleyCounts: Map<string, number>;
    scanRevealTimer: number;
    flight: SphericalFlightState;
    vitals: PlayerVitalsState;
    fuel: number;
    fuelSyncTimer: number;
    lowFuelToastCooldown: number;
    shieldToastCooldown: number;
    missToastCooldown: number;
    terraBeamCommitTimer: number;
    liveTerraTexTimer: number;
    pendingThermoSec: number;
    pendingAtmoSec: number;
    pendingTempDelta: number;
    pendingAtmoDelta: number;
    liveTemp: number;
    liveAtmo: number;
    pointerNdc: THREE.Vector2;
    pointerScreen: { x: number; y: number; inside: boolean };
    pointerTurnPulse: number;
    cameraPitch: number;
    cameraPitchSmoothed: number;
    leftMouseHeld: boolean;
    fireCooldown: number;
    missileCooldown: number;
    aaCooldown: number;
    beamTimer: number;
    laserVisualTimer: number;
    missileVisualTimer: number;
    lastMissileTargetPos: THREE.Vector3 | null;
    allyStateTimer: number;
    impactTimer: number;
    hudSyncTimer: number;
    vitalsSyncTimer: number;
    currentAimPoint: THREE.Vector3;
    currentSurfHit: THREE.Vector3 | null;
    provokedTurretIds: Set<string>;
    neutralTowerCooldowns: Map<string, number>;
    turretStunTimers: Map<string, number>;
    pickupHoverTarget: {
      id: string;
      kind: 'flora' | 'creature' | 'native' | 'relic';
      name: string;
      pos: THREE.Vector3;
      ent: PlanetSurfaceEntity;
    } | null;
    lockedTarget:
      | {
          kind: 'ship';
          id: string;
          name: string;
          hp: number;
          maxHp: number;
          shield?: number;
          maxShield?: number;
          stunned?: boolean;
          pos: THREE.Vector3;
        }
      | {
          kind: 'turret';
          id: string;
          name: string;
          hp: number;
          maxHp: number;
          stunned?: boolean;
          pos: THREE.Vector3;
        }
      | { kind: 'base'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | null;
    maxAniso: number;
    lastTextureKey: string;
  }>({
    beamTargetPos: null,
    terraVfxRings: [],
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
    surfaceTurrets: [],
    turretYaws: new Map(),
    neutralTowerVolleyCounts: new Map(),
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
    missToastCooldown: 0,
    terraBeamCommitTimer: 0,
    liveTerraTexTimer: 0,
    pendingThermoSec: 0,
    pendingAtmoSec: 0,
    pendingTempDelta: 0,
    pendingAtmoDelta: 0,
    liveTemp: planet.temperature,
    liveAtmo: planet.atmosphere,
    pointerNdc: new THREE.Vector2(0, 0),
    pointerScreen: { x: 720, y: 450, inside: false },
    pointerTurnPulse: 0,
    cameraPitch: 0.14,
    cameraPitchSmoothed: 0.14,
    leftMouseHeld: false,
    fireCooldown: 0,
    missileCooldown: 0,
    aaCooldown: 1.5,
    beamTimer: 0,
    laserVisualTimer: 0,
    missileVisualTimer: 0,
    lastMissileTargetPos: null,
    allyStateTimer: 0,
    impactTimer: 0,
    hudSyncTimer: 0,
    vitalsSyncTimer: 0,
    currentAimPoint: new THREE.Vector3(0, 50, 0),
    currentSurfHit: null,
    provokedTurretIds: new Set(),
    neutralTowerCooldowns: new Map(),
    turretStunTimers: new Map(),
    pickupHoverTarget: null,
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

  const triggerBeamVisual = (
    colorHex: string,
    duration = 0.45,
    targetWorldPos: THREE.Vector3 | null = null,
  ) => {
    const { beamMesh, beamRing } = sceneRefs.current;
    if (beamMesh) {
      (beamMesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
      beamMesh.visible = true;
    }
    if (beamRing) {
      (beamRing.material as THREE.MeshBasicMaterial).color.set(colorHex);
      beamRing.visible = true;
    }
    sceneRefs.current.beamTargetPos = targetWorldPos ? targetWorldPos.clone() : null;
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
      const curPl = planetRef.current;
      const prevT = curPl.tScore;
      const nextTemp = Number(clamp(curPl.temperature + dTemp, -1, 1).toFixed(3));
      const nextAtmo = Number(clamp(curPl.atmosphere + dAtmo, -1, 1).toFixed(3));
      const nextT = computePlanetTScore(
        nextTemp,
        nextAtmo,
        curPl.floraSlots,
        curPl.creatureSlots,
        curPl.nativeSlots ?? 0,
      );
      if (nextT > prevT) {
        callbacksRef.current.onGrantShipXp(80, 20);
        callbacksRef.current.onNotify(`Био-уровень повышен до T${nextT}! (+80 XP)`);
      }
      callbacksRef.current.onUpdatePlanet((prev) => ({
        ...prev,
        temperature: nextTemp,
        atmosphere: nextAtmo,
        tScore: nextT,
      }));
      callbacksRef.current.onEmitWorldEvent?.({
        kind: 'planet_terraform',
        systemId: curPl.systemId,
        planetId: curPl.id,
        temperature: nextTemp,
        atmosphere: nextAtmo,
        tScore: nextT,
      });
    }
  }, []);

  const flushTerraRef = useRef(flushPendingTerraforming);
  flushTerraRef.current = flushPendingTerraforming;

  /** Спавн нарастающей волны орбитальных кораблей (Волна 1: 2 -> Волна 2: 3 -> ... -> Волна 5: 6, Крейсеры + Босс!) */
  const spawnOrbitalWave = useCallback(
    (waveNumber: number, announce = false, forceBoss = false, broadcastWave = true) => {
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
      bossStunned: false,
    });

    if (p.factionId && spawned.length > 0) {
      const raceShipCfg = createRaceShipConfig(p.factionId);
      const col1 = raceDef?.color ?? '#8B5CF6';
      const col2 = raceDef?.secondaryColor ?? '#F5C242';
      const col3 = raceDef?.accentColor ?? '#FF595E';

      for (const eShip of spawned) {
        const holder = new THREE.Group();
        let stunRadius = 1.65;
        if (eShip.shipClass === 'boss' || eShip.isBoss) {
          const bossMesh = buildBossDreadnoughtMesh(col1, col2, col3);
          bossMesh.scale.setScalar(0.95);
          holder.add(bossMesh);
          stunRadius = 4.4;
        } else if (eShip.shipClass === 'cruiser') {
          const cruiserMesh = buildCruiserMesh(col1, col2, col3);
          cruiserMesh.scale.setScalar(0.82);
          holder.add(cruiserMesh);
          stunRadius = 2.9;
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

        // Электрический ореол оглушения от ракет игрока (1.0с)
        const stunRing = new THREE.Mesh(
          new THREE.TorusGeometry(stunRadius, 0.12, 8, 24),
          new THREE.MeshBasicMaterial({
            color: '#38E8FF',
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        stunRing.rotation.x = Math.PI / 2;
        stunRing.visible = false;
        holder.add(stunRing);
        holder.userData.stunRing = stunRing;

        holder.position.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
        enemyGroup.add(holder);
        ref.enemyMeshes.set(eShip.id, holder);
      }

      if (broadcastWave && isCoopActiveRef.current) {
        callbacksRef.current.onEmitWorldEvent?.({
          kind: 'wave_sync',
          planetId: p.id,
          waveNumber,
          totalWaves,
          bannerText: banner,
          ships: spawned.map((s) => ({
            id: s.id,
            kind:
              s.shipClass === 'boss' || s.isBoss
                ? 'boss_dreadnought'
                : 'faction_fighter',
            name: s.name,
            color: col1,
            hp: Math.ceil(s.hp),
            maxHp: s.maxHp,
            shield: Math.ceil(s.shield),
            maxShield: s.maxShield,
            lat: s.slotAngle,
            lon: s.orbitPhase,
            orbitAlt: s.preferredDist,
            orbitSpeed: 1.0,
          })),
        });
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

    ref.missileVisualTimer = 0.65;
    ref.lastMissileTargetPos = aimPos.clone();

    callbacksRef.current.onNotify(
      `Торпеда ${mSpec.name} запущена! (урон ${mSpec.damage}, сплеш ${mSpec.blastRadius}м, оглушение ${mSpec.stunDurationSec}с)`,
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
      const tplId = p.planetTemplateId ?? resolvePlanetTemplateId(p);
      const tplMeta = PLANET_TEMPLATE_META[tplId];
      const clearBadge = p.isHomeworld ? null : formatPlanetClearBadge(p.clearCount);
      const trialInfo = p.isHomeworld
        ? `квест «${qMeta.label}»`
        : `испытание «${tplMeta.name}» (${tplMeta.biomeLabel})${clearBadge ? ` · ${clearBadge}` : ''}`;
      onNotify(
        isFirstScan
          ? `Скан: ${sizeMeta.shortLabel} · ${resMeta.shortName} · ${trialInfo} (+75 XP)`
          : `Скан: ${sizeMeta.shortLabel} · ${resMeta.shortName} · T${p.tScore}`,
      );
      return;
    }

    if (tool === 2) {
      // Строгое прицеливание Луча захвата [2]: если не попал по существу/растению/жителю/реликвии — не собирает и не тратит топливо!
      const ref = sceneRefs.current;
      const prof = profileRef.current;
      const pScale = p.sizeClass === 'giant' ? 1.65 : p.sizeClass === 'small' ? 0.96 : 1.22;

      let picked: { ent: PlanetSurfaceEntity; pos: THREE.Vector3 } | null = null;
      const hover = ref.pickupHoverTarget;
      if (hover) {
        const liveEnt = p.surfaceEntities.find((e) => e.id === hover.id && !e.collected);
        if (liveEnt) {
          picked = { ent: liveEnt, pos: hover.pos.clone() };
        }
      }

      // Если навели прямо на склад своей колонии (или нажали кнопку «Применить» вне 3D-холста)
      const pickClimate = computePlanetClimateFactors(p);
      if (!picked && p.owner === 'player' && Math.floor(p.storedResources || 0) > 0) {
        const aimRefPt = ref.pointerScreen.inside ? ref.currentSurfHit : _surfPos;
        if (aimRefPt) {
          const nearColony = p.pois.some((poi) => {
            if (poi.kind !== 'colony') return false;
            const [cnx, cny, cnz] = latLonToNormal(poi.lat, poi.lon);
            const cRad = getPlanetSurfaceRadius(
              prof.flightRadius,
              samplePlanetTerrain(cnx, cny, cnz, p, pickClimate),
              true,
            );
            const cPos = latLonToVector3(poi.lat, poi.lon, cRad);
            return cPos.distanceTo(aimRefPt) <= 5.2 * pScale;
          });
          if (nearColony || !ref.pointerScreen.inside) {
            spaceAudio.playBeam();
            triggerBeamVisual(RESOURCE_META[p.resourceType].color, 0.65, aimRefPt);
            onHarvestPlanet();
            return;
          }
        }
      }

      // Фоллбэк ТОЛЬКО для нажатия кнопки «Применить» (когда курсор вне 3D-холста) — строго прямо под кораблём (<= 4.2 м)
      if (!picked && !ref.pointerScreen.inside) {
        let bestDist = 4.2 * pScale;
        for (const ent of p.surfaceEntities) {
          if (ent.collected || ent.kind === 'turret') continue;
          const rc = ref.roamingCreatures.find((r) => r.entityId === ent.id);
          let ePos: THREE.Vector3;
          if (rc) {
            ePos = rc.currentPos;
          } else {
            const [enx, eny, enz] = latLonToNormal(ent.lat, ent.lon);
            const eRad = getPlanetSurfaceRadius(
              prof.flightRadius,
              samplePlanetTerrain(enx, eny, enz, p, pickClimate),
              true,
            );
            ePos = latLonToVector3(ent.lat, ent.lon, eRad);
          }
          const d = ePos.distanceTo(_surfPos);
          if (d <= bestDist) {
            bestDist = d;
            picked = { ent, pos: ePos.clone() };
          }
        }
      }

      if (!picked) {
        // Промах: ничего не собирается и топливо НЕ тратится!
        spaceAudio.playClick();
        if (ref.currentSurfHit) {
          triggerBeamVisual('#6E8DA6', 0.22, ref.currentSurfHit);
        }
        if (ref.missToastCooldown <= 0) {
          ref.missToastCooldown = 2.0;
          onNotify(
            'Луч захвата: промах — наведите прицел точно на существо, растение, жителя или реликвию.',
          );
        }
        return;
      }

      const best = picked.ent;
      spaceAudio.playBeam();
      triggerBeamVisual(best.kind === 'native' ? '#7CF5C4' : '#56CFE1', 0.6, picked.pos);
      ref.fuel = Math.max(0, ref.fuel - 3);
      ref.pickupHoverTarget = null;

      onUpdatePlanet((prev) => ({
        ...prev,
        surfaceEntities: prev.surfaceEntities.map((e) =>
          e.id === best.id ? { ...e, collected: true } : e,
        ),
      }));
      callbacksRef.current.onEmitWorldEvent?.({
        kind: 'planet_terraform',
        systemId: p.systemId,
        planetId: p.id,
        temperature: p.temperature,
        atmosphere: p.atmosphere,
        tScore: p.tScore,
        collectedEntityId: best.id,
      });

      if (best.kind === 'relic') {
        onAddRelic(best.name);
        onAddMoney(320);
        onGrantShipXp(90, 25);
        onNotify(`Сокровище «${best.name}» (+✦ 320, +90 XP)`);
      } else if (best.kind === 'flora' || best.kind === 'creature' || best.kind === 'native') {
        onAddCargo({
          kind: best.kind,
          name: best.name,
          biome: p.biome,
          color: best.color,
          secondaryColor: best.secondaryColor,
          speciesType: best.speciesType,
          sizeScale: best.sizeScale,
        });
        onGrantShipXp(best.kind === 'native' ? 35 : 20, best.kind === 'native' ? 5 : 0);
        const kindLabel =
          best.kind === 'flora'
            ? 'растение'
            : best.kind === 'native'
              ? `местный житель · ${getSpeciesArchetypeLabel(best.speciesType)}`
              : `животное · ${getSpeciesArchetypeLabel(best.speciesType)}`;
        onNotify(`Луч захвата: «${best.name}» (${kindLabel}) помещено в трюм!`);
      }
      return;
    }

    if (tool === 5) {
      // Высадить ВЫБРАННОЕ растение / животное / жителя из трюма — проверяем лимит планеты ДО списания груза!
      const ref = sceneRefs.current;
      const previewCargo =
        deployableCargoRef.current.find((c) => c.id === selectedCargoIdRef.current) ??
        deployableCargoRef.current[0];
      if (!previewCargo) {
        onNotify('Трюм пуст! Соберите растения, животных или жителей Лучом захвата [2].');
        return;
      }
      const previewKind: 'flora' | 'creature' | 'native' =
        previewCargo.kind === 'flora'
          ? 'flora'
          : previewCargo.kind === 'native'
            ? 'native'
            : 'creature';
      const capCheck = canPlaceEntityOnPlanet(p, previewKind);
      if (!capCheck.allowed) {
        spaceAudio.playClick();
        const typeTitle =
          previewKind === 'flora'
            ? 'деревьев и кустов'
            : previewKind === 'native'
              ? 'местных жителей'
              : 'животных';
        onNotify(
          `На планете достигнут лимит ${typeTitle}: ${capCheck.current}/${capCheck.max}.`,
        );
        return;
      }

      const specimen = onConsumeCargo(previewCargo.id);
      if (!specimen) {
        onNotify('Трюм пуст! Соберите растения, животных или жителей Лучом захвата [2].');
        return;
      }

      // Высаживаем в точку под курсором (если наведено на планету), иначе под кораблём
      let deployLat = lat;
      let deployLon = lon;
      let beamPt: THREE.Vector3 | null = null;
      if (ref.pointerScreen.inside && ref.currentSurfHit) {
        const hitN = ref.currentSurfHit.clone().normalize();
        const coords = normalToLatLon({ x: hitN.x, y: hitN.y, z: hitN.z });
        deployLat = coords.lat;
        deployLon = coords.lon;
        beamPt = ref.currentSurfHit.clone();
      }

      spaceAudio.playBuildStage();
      triggerBeamVisual(specimen.kind === 'native' ? '#7CF5C4' : '#54B878', 0.62, beamPt);

      const nextFlora = specimen.kind === 'flora' ? Math.min(3, p.floraSlots + 1) : p.floraSlots;
      const nextCreatures =
        specimen.kind === 'creature' ? Math.min(3, p.creatureSlots + 1) : p.creatureSlots;
      const nextNatives =
        specimen.kind === 'native' ? Math.min(2, (p.nativeSlots ?? 0) + 1) : (p.nativeSlots ?? 0);
      // Высадка жизни мягко стабилизирует климат планеты (8% ближе к идеалу 0,0) и поднимает T-уровень!
      const nextTempPreview = Number((p.temperature * 0.92).toFixed(3));
      const nextAtmoPreview = Number((p.atmosphere * 0.92).toFixed(3));
      const nextT = computePlanetTScore(
        nextTempPreview,
        nextAtmoPreview,
        nextFlora,
        nextCreatures,
        nextNatives,
      );
      const bonusSec = getEcosystemMiningBonusSec(nextFlora, nextCreatures, nextNatives);
      const bonusPct = getEcosystemMiningBonusPct(nextFlora, nextCreatures, nextNatives);

      const entKind: PlanetSurfaceEntity['kind'] =
        specimen.kind === 'flora'
          ? 'flora'
          : specimen.kind === 'native'
            ? 'native'
            : 'creature';
      const plantedEntity: PlanetSurfaceEntity = {
        id: `planted-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: entKind,
        name: specimen.name,
        lat: deployLat,
        lon: deployLon,
        color: specimen.color,
        secondaryColor: specimen.secondaryColor,
        speciesType: specimen.speciesType,
        sizeScale: specimen.sizeScale,
        collected: false,
        hp: 40,
        maxHp: 40,
      };

      onUpdatePlanet((prev) => {
        const nf = specimen.kind === 'flora' ? Math.min(3, prev.floraSlots + 1) : prev.floraSlots;
        const nc =
          specimen.kind === 'creature' ? Math.min(3, prev.creatureSlots + 1) : prev.creatureSlots;
        const nn =
          specimen.kind === 'native'
            ? Math.min(2, (prev.nativeSlots ?? 0) + 1)
            : (prev.nativeSlots ?? 0);
        const nTemp = Number((prev.temperature * 0.92).toFixed(3));
        const nAtmo = Number((prev.atmosphere * 0.92).toFixed(3));
        const nts = computePlanetTScore(nTemp, nAtmo, nf, nc, nn);
        return {
          ...prev,
          temperature: nTemp,
          atmosphere: nAtmo,
          floraSlots: nf,
          creatureSlots: nc,
          nativeSlots: nn,
          tScore: nts,
          surfaceEntities: [...prev.surfaceEntities, plantedEntity],
        };
      });
      callbacksRef.current.onEmitWorldEvent?.({
        kind: 'planet_terraform',
        systemId: p.systemId,
        planetId: p.id,
        temperature: nextTempPreview,
        atmosphere: nextAtmoPreview,
        tScore: nextT,
        floraSlots: nextFlora,
        creatureSlots: nextCreatures,
        nativeSlots: nextNatives,
        addedEntity: plantedEntity,
      });

      if (nextT > p.tScore) {
        onGrantShipXp(95, 22);
        onNotify(
          `Высажено «${specimen.name}»! Биосфера подняла планету до T${nextT}, добыча ускорена на −${bonusSec}с (+${bonusPct}%)!`,
        );
      } else {
        onGrantShipXp(30, 5);
        onNotify(
          `Высажено «${specimen.name}»! Климат стабилизирован, ускорение добычи: −${bonusSec}с/цикл (+${bonusPct}%).`,
        );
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
      const nextColonyCount = p.colonyCount + 1;
      const newColonyPoi = {
        id: `col-${Date.now()}`,
        kind: 'colony' as const,
        name: `Колония #${nextColonyCount}`,
        lat,
        lon,
        cleared: true,
        hp: 260,
        maxHp: 260,
      };
      onUpdatePlanet((prev) => ({
        ...prev,
        owner: 'player',
        factionId: null,
        colonyCount: prev.colonyCount + 1,
        colonyLevel: Math.max(1, prev.colonyLevel || 1),
        lastCollectAt: Date.now(),
        pois: [...prev.pois, newColonyPoi],
      }));
      callbacksRef.current.onEmitWorldEvent?.({
        kind: 'colony_found',
        systemId: p.systemId,
        planetId: p.id,
        colonyCount: nextColonyCount,
        poi: newColonyPoi,
      });
      onNotify(`Колония на ${p.name}: добыча ${resMeta.shortName} (+120 XP)`);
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

  // Перестроение 3D-построек, инстансированной флоры, зверей с лапами и сокровищ с привязкой к рельефу
  const rebuildSurfaceProps = useCallback((group: THREE.Group, p: PlanetData) => {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }
    sceneRefs.current.roamingCreatures = [];
    sceneRefs.current.relicPillars = [];
    sceneRefs.current.surfaceTurrets = [];

    const pProf = getPlanetFlightProfile(p.sizeClass, p.flightRadius);
    const planetR = pProf.flightRadius;
    const propScale = p.sizeClass === 'giant' ? 1.65 : p.sizeClass === 'small' ? 0.96 : 1.22;
    const factionCol = p.factionId ? FACTION_CATALOG[p.factionId].color : '#E87A30';
    const aliveAaCount = p.surfaceEntities.filter((e) => !e.collected && e.kind === 'turret').length;
    const climate = computePlanetClimateFactors(p);

    const getGroundedRadius = (lat: number, lon: number, offset: number): number => {
      const [nx, ny, nz] = latLonToNormal(lat, lon);
      const sample = samplePlanetTerrain(nx, ny, nz, p, climate);
      return getPlanetSurfaceRadius(planetR, sample, true) + offset;
    };

    // Интерактивная 3D-флора (до 120 деревьев и кустов на Родной планете!) рисуется через InstancedMesh
    sceneRefs.current.interactiveFlora?.rebuild(p, planetR, propScale);

    let mainBaseSeen = false;
    for (const poi of p.pois) {
      let poiGroup: THREE.Group;
      if (poi.kind === 'colony' || poi.kind === 'enemy_base') {
        const accent = poi.kind === 'colony' ? RESOURCE_META[p.resourceType].color : factionCol;
        const hasShield = poi.kind === 'enemy_base' && !poi.cleared && !mainBaseSeen && aliveAaCount > 0;
        if (poi.kind === 'enemy_base') mainBaseSeen = true;
        poiGroup = buildCityBaseMesh(poi.kind, accent, poi.cleared, hasShield, {
          isHomeworld: p.isHomeworld,
          colonyLevel:
            poi.kind === 'enemy_base' && !poi.cleared
              ? p.sizeClass === 'giant'
                ? 4
                : 3
              : p.colonyLevel || 1,
          factionId: p.factionId ?? null,
        });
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
      const pt = latLonToVector3(poi.lat, poi.lon, getGroundedRadius(poi.lat, poi.lon, -0.08));
      alignObjectToSphereNormal(poiGroup, pt);
      group.add(poiGroup);
    }

    let creatureIdx = 0;
    let nativeIdx = 0;
    let relicIdx = 0;
    for (const ent of p.surfaceEntities) {
      if (ent.collected || ent.kind === 'flora') continue;
      let eGroup: THREE.Group;
      const sizeMul = ent.sizeScale ?? 1.0;
      const groundedR = getGroundedRadius(ent.lat, ent.lon, -0.05);
      const pt = latLonToVector3(ent.lat, ent.lon, groundedR);

      if (ent.kind === 'creature') {
        creatureIdx += 1;
        eGroup = buildSurfaceCreatureMesh(
          ent.color,
          creatureIdx,
          ent.speciesType as AnimalArchetype | undefined,
          ent.secondaryColor,
        );
        sceneRefs.current.roamingCreatures.push({
          entityId: ent.id,
          kind: 'creature',
          speciesType: ent.speciesType,
          group: eGroup,
          baseLat: ent.lat,
          baseLon: ent.lon,
          radius: ent.speciesType === 'bird' ? 0.06 : 0.032 + (creatureIdx % 3) * 0.014,
          phase: creatureIdx * 1.7,
          speed:
            ent.speciesType === 'bird'
              ? 0.78
              : ent.speciesType === 'mammoth'
                ? 0.28
                : 0.44 + (creatureIdx % 4) * 0.12,
          planetR: planetR - 0.04,
          currentPos: pt.clone(),
        });
      } else if (ent.kind === 'native') {
        nativeIdx += 1;
        eGroup = buildLocalNativeMesh(
          (ent.speciesType as NativeRaceType) || 'tribal',
          ent.color,
          ent.secondaryColor,
        );
        sceneRefs.current.roamingCreatures.push({
          entityId: ent.id,
          kind: 'native',
          speciesType: ent.speciesType,
          group: eGroup,
          baseLat: ent.lat,
          baseLon: ent.lon,
          radius: 0.026 + (nativeIdx % 3) * 0.01,
          phase: nativeIdx * 2.1,
          speed: 0.32 + (nativeIdx % 3) * 0.09,
          planetR: planetR - 0.04,
          currentPos: pt.clone(),
        });
      } else if (ent.kind === 'relic') {
        relicIdx += 1;
        eGroup = buildRelicChestMesh(relicIdx);
        sceneRefs.current.relicPillars.push(eGroup);
      } else if (ent.kind === 'turret') {
        const isProvoked = Boolean(ent.provoked) || sceneRefs.current.provokedTurretIds.has(ent.id);
        const hpRatio = ent.maxHp > 0 ? ent.hp / ent.maxHp : 1;
        eGroup = buildSurfaceTurretMesh(
          ent.color || factionCol,
          Boolean(ent.isEliteTower),
          ent.salvoCount ?? 1,
          isProvoked,
          hpRatio,
        );
        const head = eGroup.userData.turretHead as THREE.Group | undefined;
        const savedYaw = sceneRefs.current.turretYaws.get(ent.id);
        if (head && typeof savedYaw === 'number') {
          head.rotation.y = savedYaw;
        }
        sceneRefs.current.surfaceTurrets.push({
          entityId: ent.id,
          group: eGroup,
          turretHead: head,
          reactorCore: eGroup.userData.reactorCore as THREE.Mesh | undefined,
          damageGroup: eGroup.userData.damageGroup as THREE.Group | undefined,
          pos: pt.clone(),
          hp: ent.hp,
          maxHp: ent.maxHp,
          provoked: isProvoked,
          isElite: Boolean(ent.isEliteTower),
        });
      } else {
        eGroup = new THREE.Group();
      }

      eGroup.traverse((obj) => {
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
      eGroup.scale.setScalar(propScale * sizeMul);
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

    const initTex = createPlanetCanvasTexture(initialPlanet, 1024, 512, sceneRefs.current.maxAniso);
    sceneRefs.current.lastTextureKey = `${initialPlanet.id}_${initialPlanet.tScore}_${Math.round(initialPlanet.temperature * 8)}_${Math.round(initialPlanet.atmosphere * 8)}`;

    const planetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: initTex,
      bumpMap: createSurfaceMicroBumpTexture(),
      bumpScale: 0.22,
      roughness: 0.86,
      metalness: 0.04,
    });
    const segW = initialPlanet.sizeClass === 'giant' ? 84 : 72;
    const segH = initialPlanet.sizeClass === 'giant' ? 56 : 48;
    const planetGeo = createDisplacedPlanetGeometry(initialPlanet, planetR, segW, segH);
    const planetMesh = new THREE.Mesh(planetGeo, planetMat);
    scene.add(planetMesh);
    sceneRefs.current.planetMesh = planetMesh;

    // Отдельный полупрозрачный слой воды с бликом (скрыт на сухих T0-планетах)
    const waterLayer = new PlanetWaterLayer(
      initialPlanet,
      planetR,
      initialPlanet.sizeClass === 'giant' ? 64 : 56,
      initialPlanet.sizeClass === 'giant' ? 44 : 38,
    );
    scene.add(waterLayer.mesh);
    sceneRefs.current.waterLayer = waterLayer;

    // Фоновый 3D-ландшафт (горы, вулканы, кратеры, скалы, фоновые рощи — НЕ захватываются лучом [2])
    const bgLandscape = new PlanetBackgroundLandscape(initialPlanet, planetR);
    scene.add(bgLandscape.group);
    sceneRefs.current.bgLandscape = bgLandscape;

    // Батчинг интерактивной 3D-флоры (захватываемые и высаживаемые деревья и кусты до 120 шт.)
    const interactiveFlora = new InteractiveFloraBatcher();
    scene.add(interactiveFlora.group);
    sceneRefs.current.interactiveFlora = interactiveFlora;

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

    // 3D-группа кораблей союзников в кооперативе (общие BufferGeometry, 60 FPS)
    const allyGroup = new THREE.Group();
    scene.add(allyGroup);
    const allyRigs = new Map<string, AllyShipRenderRig>();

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

    // Кольца стихийного потока для лучей терраформинга (огонь / лёд-шестигранник / ветер / вихрь)
    const terraVfxRings: THREE.Mesh[] = [];
    for (let ri = 0; ri < 3; ri++) {
      const segs = ri === 1 ? 6 : 24;
      const ringGeo = new THREE.RingGeometry(0.45 + ri * 0.16, 0.72 + ri * 0.2, segs);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FF7A1A',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(ringGeo, ringMat);
      rMesh.visible = false;
      scene.add(rMesh);
      terraVfxRings.push(rMesh);
    }
    sceneRefs.current.terraVfxRings = terraVfxRings;

    const initialFlight = createInitialFlightState(0.22, 0.35, initProfile.defaultAlt);
    sceneRefs.current.flight = initialFlight;
    sceneRefs.current.pointerTurnPulse = 0;
    sceneRefs.current.explosions = [];
    sceneRefs.current.provokedTurretIds = new Set(
      initialPlanet.surfaceEntities.filter((e) => e.provoked).map((e) => e.id),
    );
    sceneRefs.current.neutralTowerCooldowns = new Map();
    sceneRefs.current.neutralTowerVolleyCounts = new Map();
    sceneRefs.current.turretYaws = new Map();
    sceneRefs.current.turretStunTimers = new Map();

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
    let lastY = 0;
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
        lastY = e.clientY;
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
        } else if (tool === 3 || (tool === 1 && sceneRefs.current.lockedTarget !== null)) {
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
        const dy = e.clientY - lastY;
        rightDragDist += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;
        sceneRefs.current.pointerTurnPulse = clamp(
          sceneRefs.current.pointerTurnPulse - dx * 0.045,
          -2.4,
          2.4,
        );
        // ПКМ вверх/вниз наклоняет камеру вниз к поверхности планеты для удобного обзора!
        sceneRefs.current.cameraPitch = clamp(
          sceneRefs.current.cameraPitch + dy * 0.0055,
          -0.18,
          0.92,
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
    _prevShipPos.copy(_shipPos);
    _shipVel.set(0, 0, 0);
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
      const frameClimate = computePlanetClimateFactors(curPlanet);
      ref.waterLayer?.tick(dt, elapsed);

      if (ref.lowFuelToastCooldown > 0) ref.lowFuelToastCooldown = Math.max(0, ref.lowFuelToastCooldown - dt);
      if (ref.shieldToastCooldown > 0) ref.shieldToastCooldown = Math.max(0, ref.shieldToastCooldown - dt);
      if (ref.missToastCooldown > 0) ref.missToastCooldown = Math.max(0, ref.missToastCooldown - dt);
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
      if (dt > 0.0005) {
        _shipVel.copy(_shipPos).sub(_prevShipPos).divideScalar(dt);
        if (_shipVel.lengthSq() > 140 * 140) {
          _shipVel.set(0, 0, 0);
        }
      }
      _prevShipPos.copy(_shipPos);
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

      ref.cameraPitchSmoothed = THREE.MathUtils.damp(
        ref.cameraPitchSmoothed,
        ref.cameraPitch,
        8.5,
        dt,
      );
      const pTilt = ref.cameraPitchSmoothed;
      const tiltDown = Math.max(0, pTilt);

      _camPos
        .copy(_shipPos)
        .addScaledVector(_up, prof.camUp + (displayAlt - prof.minAlt) * 0.22 + pTilt * 9.5)
        .addScaledVector(
          _forward,
          -(prof.camBack + (displayAlt - prof.minAlt) * 0.24) * (1 - tiltDown * 0.34),
        );
      camera.position.lerp(_camPos, 1 - Math.exp(-8.0 * dt));

      _camLook
        .copy(_shipPos)
        .addScaledVector(_forward, (prof.sizeClass === 'giant' ? 5.2 : 3.4) * (1 - tiltDown * 0.55))
        .addScaledVector(_up, -0.8 - pTilt * 8.2);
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
              stunned: (eShip.stunTimer ?? 0) > 0,
              pos: _tmpVec.clone(),
            };
          }
        }
      }

      const propScale =
        curPlanet.sizeClass === 'giant' ? 1.65 : curPlanet.sizeClass === 'small' ? 0.96 : 1.22;
      for (const ent of curPlanet.surfaceEntities) {
        if (ent.collected || ent.kind !== 'turret') continue;
        const tScale = ent.sizeScale ?? 1.0;
        const [tnx, tny, tnz] = latLonToNormal(ent.lat, ent.lon);
        const tRad =
          getPlanetSurfaceRadius(
            prof.flightRadius,
            samplePlanetTerrain(tnx, tny, tnz, curPlanet, frameClimate),
            true,
          ) +
          1.35 * propScale * tScale;
        const tPos = latLonToVector3(ent.lat, ent.lon, tRad);
        const toCenter = _tmpVec2.copy(tPos).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        if (proj > 1 && proj < lSpec.range) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          const hitR = 2.75 * propScale * Math.max(1, tScale * 0.9);
          if (perpSq <= hitR * hitR && proj < bestRayDist) {
            bestRayDist = proj;
            bestLock = {
              kind: 'turret',
              id: ent.id,
              name: ent.name,
              hp: Math.ceil(ent.hp),
              maxHp: ent.maxHp,
              stunned: (ref.turretStunTimers.get(ent.id) ?? 0) > 0,
              pos: tPos,
            };
          }
        }
      }

      for (const poi of curPlanet.pois) {
        if (poi.cleared || poi.kind !== 'enemy_base') continue;
        const [bnx, bny, bnz] = latLonToNormal(poi.lat, poi.lon);
        const bRad =
          getPlanetSurfaceRadius(
            prof.flightRadius,
            samplePlanetTerrain(bnx, bny, bnz, curPlanet, frameClimate),
            true,
          ) +
          1.45 * propScale;
        const bPos = latLonToVector3(poi.lat, poi.lon, bRad);
        const toCenter = _tmpVec2.copy(bPos).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        if (proj > 1 && proj < lSpec.range) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          const hitR = 3.85 * propScale;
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
      ref.currentSurfHit = surfHits.length > 0 ? surfHits[0].point.clone() : null;

      // Точный рейкаст целей Луча захвата [2] (только интерактивные растения, животные, жители и реликвии — фоновые рощи/горы не захватываются)
      if (activeToolRef.current === 2 && ref.pointerScreen.inside) {
        let bestPick: typeof ref.pickupHoverTarget = null;
        let bestPickDist = Infinity;
        for (const ent of curPlanet.surfaceEntities) {
          if (ent.collected || ent.kind === 'turret') continue;
          const rc = ref.roamingCreatures.find((r) => r.entityId === ent.id);
          let ePos: THREE.Vector3;
          if (rc) {
            ePos = rc.currentPos;
          } else {
            const [enx, eny, enz] = latLonToNormal(ent.lat, ent.lon);
            const eRad =
              getPlanetSurfaceRadius(
                prof.flightRadius,
                samplePlanetTerrain(enx, eny, enz, curPlanet, frameClimate),
                true,
              ) +
              0.55 * propScale;
            ePos = latLonToVector3(ent.lat, ent.lon, eRad, _tmpVec);
          }
          // Проверка видимой стороны сферы
          const invLen = 1 / Math.max(0.001, ePos.length());
          if (
            (ePos.x * _up.x + ePos.y * _up.y + ePos.z * _up.z) * invLen < 0.08
          ) {
            continue;
          }
          const toCenter = _tmpVec2.copy(ePos).sub(_rayOrigin);
          const proj = toCenter.dot(_rayDir);
          if (proj > 1 && proj < lSpec.range * 1.15) {
            const perpSq = toCenter.lengthSq() - proj * proj;
            const pickR = Math.max(1.85, 2.2 * propScale * (ent.sizeScale ?? 1.0));
            if (perpSq <= pickR * pickR && proj < bestPickDist) {
              bestPickDist = proj;
              bestPick = {
                id: ent.id,
                kind: ent.kind,
                name: ent.name,
                pos: ePos.clone(),
                ent,
              };
            }
          }
        }
        ref.pickupHoverTarget = bestPick;
      } else {
        ref.pickupHoverTarget = null;
      }

      if (bestLock) {
        ref.currentAimPoint.copy(bestLock.pos);
      } else if (surfHits.length > 0 && surfHits[0].distance <= lSpec.range) {
        ref.currentAimPoint.copy(surfHits[0].point);
      } else {
        ref.currentAimPoint.copy(_rayOrigin).addScaledVector(_rayDir, lSpec.range * 0.85);
      }

      // Непрерывный огонь лазером [3] или стихийный луч терраформинга [6] / [7] при удержании ЛКМ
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

        // Стихийная палитра лучей: Огонь (+T), Лёд (-T), Ветер/Облака (+Atm), Вакуумный вихрь (-Atm)
        const beamCol = isThermo
          ? dirSign > 0
            ? '#FF4500'
            : '#38BDF8'
          : dirSign > 0
            ? '#2DD4BF'
            : '#8B5CF6';
        const coreCol = isThermo
          ? dirSign > 0
            ? '#FFE066'
            : '#ECFEFF'
          : dirSign > 0
            ? '#D1FAE5'
            : '#EDE9FE';
        const ringCol = isThermo
          ? dirSign > 0
            ? '#FF7A00'
            : '#A5F3FC'
          : dirSign > 0
            ? '#5EEAD4'
            : '#C4B5FD';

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

        const muzzle = _tmpVec.copy(shipRoot.position).addScaledVector(_forward, 1.05);
        const targetPt = surfHits.length > 0 ? surfHits[0].point : _surfPos;
        const dist = Math.max(1.0, muzzle.distanceTo(targetPt));
        const dir = _move.copy(targetPt).sub(muzzle).normalize();
        const mid = new THREE.Vector3().copy(muzzle).lerp(targetPt, 0.5);
        const beamQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const pulse = isThermo && dirSign > 0
          ? 1.05 + Math.sin(elapsed * 36) * 0.24
          : 1.0 + Math.sin(elapsed * 20) * 0.14;

        if (ref.laserBeamMesh) {
          ref.laserBeamMesh.position.copy(mid);
          ref.laserBeamMesh.scale.set(1.42 * pulse, dist, 1.42 * pulse);
          ref.laserBeamMesh.quaternion.copy(beamQuat);
          (ref.laserBeamMesh.material as THREE.MeshBasicMaterial).color.set(beamCol);
          ref.laserBeamMesh.visible = true;
        }
        if (ref.laserCoreMesh) {
          ref.laserCoreMesh.position.copy(mid);
          ref.laserCoreMesh.scale.set(0.92 * pulse, dist, 0.92 * pulse);
          ref.laserCoreMesh.quaternion.copy(beamQuat);
          (ref.laserCoreMesh.material as THREE.MeshBasicMaterial).color.set(coreCol);
          ref.laserCoreMesh.visible = true;
        }

        // Анимация стихийных колец вдоль луча (Огонь/Лёд/Ветер летят вниз; Вакуум тянет вихрем вверх!)
        const ringQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        const isVacuumSiphon = !isThermo && dirSign < 0;
        const isFrostBeam = isThermo && dirSign < 0;
        for (let ri = 0; ri < ref.terraVfxRings.length; ri++) {
          const rMesh = ref.terraVfxRings[ri];
          const phase = (elapsed * (isVacuumSiphon ? 1.55 : 1.85) + ri / 3) % 1;
          const tAlong = isVacuumSiphon ? 1 - phase : phase;
          rMesh.position.copy(muzzle).lerp(targetPt, tAlong);
          rMesh.quaternion.copy(ringQuat);
          if (isFrostBeam) {
            rMesh.rotateZ(elapsed * 3.2 + ri);
          } else if (!isThermo) {
            rMesh.rotateZ(elapsed * (isVacuumSiphon ? -5.0 : 2.6) + ri);
          }
          const rScale = isVacuumSiphon
            ? 0.55 + (1 - phase) * 1.45
            : 0.65 + phase * (isThermo && dirSign > 0 ? 1.65 : 1.35);
          rMesh.scale.setScalar(rScale);
          const rMat = rMesh.material as THREE.MeshBasicMaterial;
          rMat.color.set(ringCol);
          rMat.opacity = Math.sin(phase * Math.PI) * 0.88;
          rMesh.visible = true;
        }

        if (ref.impactRingMesh && ref.impactCoreMesh) {
          const hitNorm = targetPt.clone().normalize();
          ref.impactRingMesh.position.copy(targetPt).addScaledVector(hitNorm, 0.28);
          ref.impactRingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hitNorm);
          ref.impactRingMesh.scale.setScalar(1.32 + Math.sin(elapsed * 18) * 0.28);
          (ref.impactRingMesh.material as THREE.MeshBasicMaterial).color.set(beamCol);
          (ref.impactRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.94;
          ref.impactRingMesh.visible = true;

          ref.impactCoreMesh.position.copy(targetPt).addScaledVector(hitNorm, 0.22);
          ref.impactCoreMesh.scale.setScalar(1.15 + Math.sin(elapsed * 24) * 0.2);
          (ref.impactCoreMesh.material as THREE.MeshBasicMaterial).color.set(coreCol);
          ref.impactCoreMesh.visible = true;
          ref.impactTimer = 0.28;
        }
        ref.laserVisualTimer = 0.12;

        // Плавное живое обновление атмосферного ореола и промежуточных циклов текстуры прямо во время луча!
        if (ref.atmoMesh) {
          const aMat = ref.atmoMesh.material as THREE.ShaderMaterial;
          if (aMat.uniforms?.uColor && aMat.uniforms?.uIntensity) {
            const targetAtmoCol =
              ref.liveTemp > 0.35
                ? new THREE.Color('#F59E0B')
                : ref.liveTemp < -0.35
                  ? new THREE.Color('#93E5FF')
                  : new THREE.Color('#69D2F5');
            aMat.uniforms.uColor.value.lerp(targetAtmoCol, Math.min(1, dt * 3.5));
            aMat.uniforms.uIntensity.value = clamp(
              0.24 + (ref.liveAtmo + 1) * 0.28 + curPlanet.tScore * 0.08,
              0.16,
              0.96,
            );
          }
        }
        ref.liveTerraTexTimer += dt;
        if (ref.liveTerraTexTimer >= 0.42 && ref.planetMesh) {
          ref.liveTerraTexTimer = 0;
          const liveKey = `${curPlanet.id}_${curPlanet.tScore}_${Math.round(ref.liveTemp * 8)}_${Math.round(ref.liveAtmo * 8)}`;
          if (liveKey !== ref.lastTextureKey) {
            ref.lastTextureKey = liveKey;
            const liveParams = {
              seed: curPlanet.seed,
              biome: curPlanet.biome,
              tScore: curPlanet.tScore,
              temperature: ref.liveTemp,
              atmosphere: ref.liveAtmo,
              isHomeworld: curPlanet.isHomeworld,
              sizeClass: curPlanet.sizeClass,
            };
            const pMat = ref.planetMesh.material as THREE.MeshStandardMaterial;
            const oldMap = pMat.map;
            pMat.map = createPlanetCanvasTexture(liveParams, 512, 256, ref.maxAniso);
            pMat.needsUpdate = true;
            oldMap?.dispose();
            updatePlanetGeometryRelief(
              ref.planetMesh.geometry as THREE.SphereGeometry,
              liveParams,
              prof.flightRadius,
            );
            ref.waterLayer?.syncClimate(liveParams);
            ref.bgLandscape?.updateFloraGrowth(liveParams);
          }
        }

        ref.terraBeamCommitTimer += dt;
        if (ref.terraBeamCommitTimer >= 0.35) {
          ref.terraBeamCommitTimer = 0;
          flushTerraRef.current();
        }
      } else {
        for (const rMesh of ref.terraVfxRings) {
          if (rMesh.visible) rMesh.visible = false;
        }
        if (ref.leftMouseHeld && activeToolRef.current === 3 && ref.fireCooldown <= 0) {
          fireLaserRef.current();
        }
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

      // Анимация бродячих животных (обезьяны, змеи, птицы, крабы, мамонты, олени) и местных жителей с привязкой к рельефу!
      for (const cr of ref.roamingCreatures) {
        const ang = elapsed * cr.speed + cr.phase;
        const curLat = cr.baseLat + Math.sin(ang) * cr.radius;
        const curLon = cr.baseLon + Math.cos(ang * 0.85) * cr.radius;
        const isBird = cr.speciesType === 'bird';
        const isSnake = cr.speciesType === 'snake';
        const bob = isBird
          ? 0.55 + Math.sin(elapsed * 4.2 + cr.phase) * 0.24
          : isSnake
            ? 0
            : Math.abs(Math.sin(elapsed * 5.6 + cr.phase)) * 0.065;
        const cosLat = Math.cos(curLat);
        const nx = cosLat * Math.cos(curLon);
        const ny = Math.sin(curLat);
        const nz = cosLat * Math.sin(curLon);
        const surfSample = samplePlanetTerrain(nx, ny, nz, curPlanet, frameClimate);
        const surfR = getPlanetSurfaceRadius(prof.flightRadius, surfSample, true) - 0.04 + bob;
        _tmpVec.set(nx * surfR, ny * surfR, nz * surfR);
        cr.currentPos.copy(_tmpVec);
        cr.group.position.copy(_tmpVec);
        _tmpVec2.set(nx, ny, nz);
        cr.group.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _tmpVec2);

        const legs = cr.group.userData.legs as THREE.Object3D[] | undefined;
        if (legs && legs.length > 0) {
          const swing = Math.sin(elapsed * 7.2 + cr.phase) * 0.42;
          for (let li = 0; li < legs.length; li++) {
            legs[li].rotation.x = li % 2 === 0 ? swing : -swing;
          }
        }
        const arms = cr.group.userData.arms as THREE.Object3D[] | undefined;
        if (arms && arms.length >= 2) {
          const aSwing = Math.sin(elapsed * 6.4 + cr.phase) * 0.38;
          arms[0].rotation.x = -aSwing;
          arms[1].rotation.x = aSwing;
        }
        const wings = cr.group.userData.wings as THREE.Object3D[] | undefined;
        if (wings && wings.length >= 2) {
          const flap = Math.sin(elapsed * 13.0 + cr.phase) * 0.55;
          wings[0].rotation.z = flap;
          wings[1].rotation.z = -flap;
        }
        const segments = cr.group.userData.segments as THREE.Object3D[] | undefined;
        if (segments && segments.length > 0) {
          for (let si = 0; si < segments.length; si++) {
            segments[si].position.x = Math.sin(elapsed * 6.5 - si * 0.85 + cr.phase) * 0.14;
          }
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

      // Анимация оборонительных башен: поворот орудийной головы к кораблю, пульсация реактора и дым/искры (<40% HP)!
      for (let ti = 0; ti < ref.surfaceTurrets.length; ti++) {
        const t = ref.surfaceTurrets[ti];
        const isStunned = (ref.turretStunTimers.get(t.entityId) ?? 0) > 0;
        const isActiveTarget =
          t.provoked ||
          ref.provokedTurretIds.has(t.entityId) ||
          isHostileRef.current;

        if (t.reactorCore) {
          t.reactorCore.rotation.y += dt * (isActiveTarget ? 2.4 : 0.9);
          const p = 1.0 + Math.sin(elapsed * (isActiveTarget ? 7.2 : 3.2) + ti) * 0.13;
          t.reactorCore.scale.setScalar(p);
        }

        if (t.turretHead && !isStunned) {
          if (isActiveTarget && t.pos.distanceTo(_shipPos) <= prof.turretRange * 1.6) {
            _invTurretQuat.copy(t.group.quaternion).invert();
            _turretLocalTarget.copy(_shipPos).sub(t.pos).applyQuaternion(_invTurretQuat);
            const desiredYaw = Math.atan2(_turretLocalTarget.x, _turretLocalTarget.z);
            let diff = desiredYaw - t.turretHead.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            t.turretHead.rotation.y += diff * Math.min(1, dt * 4.8);
          } else {
            // Патрульное сканирование неба в пассивном режиме
            t.turretHead.rotation.y += dt * (t.isElite ? 0.36 : 0.24);
          }
          ref.turretYaws.set(t.entityId, t.turretHead.rotation.y);
        }

        if (t.damageGroup) {
          const isDamaged = t.maxHp > 0 && t.hp / t.maxHp < 0.4;
          t.damageGroup.visible = isDamaged;
          if (isDamaged) {
            const puffs = t.damageGroup.userData.smokePuffs as THREE.Mesh[] | undefined;
            if (puffs) {
              for (let s = 0; s < puffs.length; s++) {
                const puff = puffs[s];
                const ph = (elapsed * 0.55 + (puff.userData.phase as number)) % 1;
                puff.position.y = (puff.userData.baseY as number) + ph * 2.1;
                puff.position.x = (puff.userData.baseX as number) + Math.sin(elapsed * 2.2 + s) * 0.22;
                puff.position.z = (puff.userData.baseZ as number) + Math.cos(elapsed * 1.9 + s) * 0.22;
                const sc = 0.65 + ph * 1.15;
                puff.scale.setScalar(sc);
              }
            }
            const sparks = t.damageGroup.userData.sparkShards as THREE.Mesh[] | undefined;
            if (sparks) {
              for (let k = 0; k < sparks.length; k++) {
                const sp = sparks[k];
                const flick = Math.sin(elapsed * 24 + (sp.userData.phase as number));
                sp.visible = flick > 0.15;
                if (sp.visible) {
                  sp.position.y = (sp.userData.baseY as number) + Math.abs(Math.sin(elapsed * 9 + k)) * 0.55;
                  sp.rotation.y = elapsed * 8 + k;
                  sp.scale.setScalar(0.85 + flick * 0.55);
                }
              }
            }
          }
        }
      }

      // 3. ОРБИТАЛЬНЫЕ ВОЛНЫ КОРАБЛЕЙ (Истребители, Крейсеры 2.2x, Босс-флагман + визуал оглушения!)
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
            const isStunned = (eShip.stunTimer ?? 0) > 0;
            const jitter = isStunned ? Math.sin(elapsed * 55 + eShip.orbitPhase) * 0.16 : 0;
            holder.position.set(eShip.pos.x + jitter, eShip.pos.y, eShip.pos.z - jitter);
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
            const stunRing = holder.userData.stunRing as THREE.Mesh | undefined;
            if (stunRing) {
              stunRing.visible = isStunned;
              if (isStunned) {
                stunRing.rotation.z += dt * 9.5;
                const sp = 0.94 + Math.sin(elapsed * 32) * 0.12;
                stunRing.scale.setScalar(sp);
              }
            }
            if ((eShip.shipClass === 'boss' || eShip.shipClass === 'cruiser') && holder.children[0]) {
              animateShipThrusters(holder.children[0] as THREE.Group, elapsed, isStunned ? 0.18 : 1.55);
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

      // 4. ОГОНЬ ПВО С ПОВЕРХНОСТИ (враждебные ПВО + спровоцированные нейтральные / усиленные вышки!)
      for (const [tid, st] of ref.turretStunTimers.entries()) {
        const nextSt = st - dt;
        if (nextSt <= 0) ref.turretStunTimers.delete(tid);
        else ref.turretStunTimers.set(tid, nextSt);
      }

      ref.aaCooldown -= dt;
      if (isHostileRef.current && ref.aaCooldown <= 0) {
        ref.aaCooldown = prof.aaFireInterval;
        const aaOrigins: THREE.Vector3[] = [];
        for (const ent of curPlanet.surfaceEntities) {
          if (
            !ent.collected &&
            ent.kind === 'turret' &&
            (ref.turretStunTimers.get(ent.id) ?? 0) <= 0
          ) {
            const [anx, any, anz] = latLonToNormal(ent.lat, ent.lon);
            const aRad =
              getPlanetSurfaceRadius(
                prof.flightRadius,
                samplePlanetTerrain(anx, any, anz, curPlanet, frameClimate),
                true,
              ) +
              2.2 * propScale * (ent.sizeScale ?? 1.0);
            aaOrigins.push(latLonToVector3(ent.lat, ent.lon, aRad));
          }
        }
        for (const poi of curPlanet.pois) {
          if (!poi.cleared && poi.kind === 'enemy_base') {
            const [bnx, bny, bnz] = latLonToNormal(poi.lat, poi.lon);
            const bRad =
              getPlanetSurfaceRadius(
                prof.flightRadius,
                samplePlanetTerrain(bnx, bny, bnz, curPlanet, frameClimate),
                true,
              ) +
              2.8 * propScale;
            aaOrigins.push(latLonToVector3(poi.lat, poi.lon, bRad));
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
                curPlanet.sizeClass === 'giant' ? 16 : 12,
                curPlanet.factionId ? FACTION_CATALOG[curPlanet.factionId].color : '#FF9F1C',
                { x: _shipVel.x, y: _shipVel.y, z: _shipVel.z },
              ),
            );
            shots += 1;
          }
        }
      }

      // Спровоцированные нейтральные / заброшенные вышки: пассивны строго до 1-го попадания игрока,
      // затем бьют крупными опасными энерго-шарами (1–4 в залпе) с упреждением и прямым + фланговым веером!
      if (!curPlanet.factionId || curPlanet.owner === 'wild') {
        for (const ent of curPlanet.surfaceEntities) {
          if (ent.collected || ent.kind !== 'turret') continue;
          const isProvoked = Boolean(ent.provoked) || ref.provokedTurretIds.has(ent.id);
          if (!isProvoked) continue;
          if ((ref.turretStunTimers.get(ent.id) ?? 0) > 0) continue;

          const curCd = (ref.neutralTowerCooldowns.get(ent.id) ?? 0.5) - dt;
          if (curCd > 0) {
            ref.neutralTowerCooldowns.set(ent.id, curCd);
            continue;
          }
          const tScale = ent.sizeScale ?? 1.0;
          const [tnx, tny, tnz] = latLonToNormal(ent.lat, ent.lon);
          const tSurfR = getPlanetSurfaceRadius(
            prof.flightRadius,
            samplePlanetTerrain(tnx, tny, tnz, curPlanet, frameClimate),
            true,
          );
          const origin = latLonToVector3(
            ent.lat,
            ent.lon,
            tSurfR + (ent.isEliteTower ? 2.85 : 2.45) * propScale * tScale,
          );
          if (origin.distanceTo(_shipPos) <= prof.turretRange * 1.24) {
            const salvo = ent.salvoCount ?? 1;
            const volleyIdx = ref.neutralTowerVolleyCounts.get(ent.id) ?? 0;
            ref.neutralTowerVolleyCounts.set(ent.id, volleyIdx + 1);
            const volley = createNeutralTowerVolley(
              `nt_${ent.id}_${Date.now()}`,
              { x: origin.x, y: origin.y, z: origin.z },
              { x: _shipPos.x, y: _shipPos.y, z: _shipPos.z },
              salvo,
              Boolean(ent.isEliteTower),
              { x: _shipVel.x, y: _shipVel.y, z: _shipVel.z },
              volleyIdx,
            );
            ref.projectiles.push(...volley);
            ref.neutralTowerCooldowns.set(ent.id, ent.isEliteTower ? 1.95 : 2.2);
          } else {
            ref.neutralTowerCooldowns.set(ent.id, 0.45);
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
              const stunSec = proj.stunDurationSec ?? (proj.isMissile ? 1.0 : 0);
              const { nextShip, destroyed } = applyDamageToEnemyShip(eShip, proj.damage, stunSec);
              ref.enemyShips[si] = nextShip;
              if (destroyed) handleShipDestroyed(nextShip);
              if (isCoopActiveRef.current) {
                callbacksRef.current.onEmitWorldEvent?.({
                  kind: 'enemy_ship_damage',
                  planetId: curPlanet.id,
                  shipId: eShip.id,
                  damage: proj.damage,
                  stunDurationSec: stunSec > 0 ? stunSec : undefined,
                  killed: destroyed,
                });
              }

              // Сплеш-урон + оглушение 1с по области для ракет игрока!
              if (proj.isMissile && (proj.blastRadius ?? 0) > 0) {
                const blastR = proj.blastRadius ?? 6.2;
                spawnExplosionRef.current(
                  new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z),
                  '#38E8FF',
                  2.25,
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
                    const splashDmg = Math.round(proj.damage * 0.65);
                    const splashRes = applyDamageToEnemyShip(o, splashDmg, stunSec);
                    ref.enemyShips[oi] = splashRes.nextShip;
                    if (splashRes.destroyed) handleShipDestroyed(splashRes.nextShip);
                    if (isCoopActiveRef.current) {
                      callbacksRef.current.onEmitWorldEvent?.({
                        kind: 'enemy_ship_damage',
                        planetId: curPlanet.id,
                        shipId: o.id,
                        damage: splashDmg,
                        stunDurationSec: stunSec > 0 ? stunSec : undefined,
                        killed: splashRes.destroyed,
                      });
                    }
                  }
                }
              }
              break;
            }
          }

          // 5b. Попадание по наземным ПВО-турелям и нейтральным / усиленным вышкам
          if (!consumed) {
            const aliveAaBefore = curPlanet.surfaceEntities.filter(
              (e) => !e.collected && e.kind === 'turret',
            ).length;
            const isWildPlanet = !curPlanet.factionId || curPlanet.owner === 'wild';

            for (const ent of curPlanet.surfaceEntities) {
              if (ent.collected || ent.kind !== 'turret') continue;
              const tScale = ent.sizeScale ?? 1.0;
              const [tnx, tny, tnz] = latLonToNormal(ent.lat, ent.lon);
              const tSurfR = getPlanetSurfaceRadius(
                prof.flightRadius,
                samplePlanetTerrain(tnx, tny, tnz, curPlanet, frameClimate),
                true,
              );
              const tPos = latLonToVector3(
                ent.lat,
                ent.lon,
                tSurfR + 1.35 * propScale * tScale,
              );
              if (
                segmentHitsSphere(
                  prevPos,
                  nextPos,
                  { x: tPos.x, y: tPos.y, z: tPos.z },
                  2.45 * propScale * Math.max(1, tScale * 0.88) + proj.radius,
                )
              ) {
                consumed = true;
                if (curPlanet.factionId && !isHostileRef.current) {
                  callbacksRef.current.onTriggerRaceWar(curPlanet.factionId);
                }
                if (proj.isMissile) {
                  ref.turretStunTimers.set(ent.id, proj.stunDurationSec ?? 1.0);
                  spawnExplosionRef.current(tPos, '#38E8FF', 1.65);
                }

                const wasProvoked = Boolean(ent.provoked) || ref.provokedTurretIds.has(ent.id);
                if (isWildPlanet && !wasProvoked) {
                  ref.provokedTurretIds.add(ent.id);
                  ref.neutralTowerCooldowns.set(ent.id, 0.75);
                  callbacksRef.current.onNotify(
                    ent.isEliteTower
                      ? `Внимание! «${ent.name}» активировалась (залп ×${ent.salvoCount ?? 3}) — уклоняйтесь от плазмы!`
                      : `Внимание! «${ent.name}» активировалась и открыла ответный огонь — уклоняйтесь!`,
                  );
                }

                const rem = ent.hp - proj.damage;
                if (rem <= 0) {
                  ref.provokedTurretIds.delete(ent.id);
                  ref.neutralTowerCooldowns.delete(ent.id);
                  ref.turretStunTimers.delete(ent.id);
                  if (isWildPlanet && ent.isEliteTower) {
                    spawnExplosionRef.current(tPos, '#F5C242', 2.45);
                    callbacksRef.current.onAddMoney(680);
                    callbacksRef.current.onAddResource(curPlanet.resourceType, 4);
                    callbacksRef.current.onAddResource('purple', 1);
                    callbacksRef.current.onGrantShipXp(170, 35);
                    callbacksRef.current.onNotify(
                      `Вышка «${ent.name}» уничтожена (+✦ 680, +4 рес., +1 Квант, +170 XP)`,
                    );
                  } else if (isWildPlanet) {
                    spawnExplosionRef.current(tPos, '#FF8C1A', 1.85);
                    callbacksRef.current.onAddMoney(300);
                    callbacksRef.current.onAddResource(curPlanet.resourceType, 2);
                    callbacksRef.current.onGrantShipXp(90, 15);
                    callbacksRef.current.onNotify(
                      `Вышка «${ent.name}» уничтожена (+✦ 300, +2 рес., +90 XP)`,
                    );
                  } else {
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
                }
                callbacksRef.current.onUpdatePlanet((prev) => ({
                  ...prev,
                  surfaceEntities: prev.surfaceEntities.map((e) =>
                    e.id === ent.id
                      ? {
                          ...e,
                          hp: Math.max(0, rem),
                          collected: rem <= 0,
                          provoked: isWildPlanet ? true : e.provoked,
                        }
                      : e,
                  ),
                }));
                if (isCoopActiveRef.current) {
                  callbacksRef.current.onEmitWorldEvent?.({
                    kind: 'turret_damage',
                    systemId: curPlanet.systemId,
                    planetId: curPlanet.id,
                    entityId: ent.id,
                    damage: proj.damage,
                    provoked: isWildPlanet ? true : ent.provoked,
                    stunDurationSec: proj.isMissile ? (proj.stunDurationSec ?? 1.0) : undefined,
                  });
                }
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
              const [bnx, bny, bnz] = latLonToNormal(poi.lat, poi.lon);
              const bSurfR = getPlanetSurfaceRadius(
                prof.flightRadius,
                samplePlanetTerrain(bnx, bny, bnz, curPlanet, frameClimate),
                true,
              );
              const bPos = latLonToVector3(poi.lat, poi.lon, bSurfR + 1.45 * propScale);
              if (
                segmentHitsSphere(
                  prevPos,
                  nextPos,
                  { x: bPos.x, y: bPos.y, z: bPos.z },
                  3.6 * propScale + proj.radius,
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
                  if (isCoopActiveRef.current) {
                    callbacksRef.current.onEmitWorldEvent?.({
                      kind: 'base_damage',
                      systemId: curPlanet.systemId,
                      planetId: curPlanet.id,
                      poiId: poi.id,
                      damage: effDamage,
                    });
                  }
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
            if (proj.isHeavyRocket || proj.isNeutralTowerShot) {
              spawnExplosionRef.current(
                new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z),
                proj.isHeavyRocket ? '#FF592B' : proj.color,
                proj.isHeavyRocket ? 1.5 : proj.isEliteOrb ? 1.45 : 1.15,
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
              const missileGrp = buildMissileMesh(updatedProj.color, updatedProj.from === 'player');
              missileGrp.scale.setScalar(updatedProj.from === 'player' ? 1.42 : 1.45);
              pMesh = missileGrp;
            } else if (updatedProj.isNeutralTowerShot || updatedProj.from === 'surface_aa') {
              // Крупный яркий энерго-шар башни с раскалённым ядром, аурой и плазменным хвостом (без PointLight!)
              pMesh = buildEnergyOrbMesh(
                updatedProj.color,
                updatedProj.radius,
                Boolean(updatedProj.isEliteOrb),
              );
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
          if (
            updatedProj.isMissile ||
            updatedProj.isHeavyRocket ||
            updatedProj.isNeutralTowerShot ||
            updatedProj.from === 'surface_aa'
          ) {
            const vDir = _tmpVec.set(curVel.x, curVel.y, curVel.z).normalize();
            pMesh.quaternion.setFromUnitVectors(_tmpVec2.set(0, 0, 1), vDir);
            const orbRing = pMesh.userData.orbRing as THREE.Object3D | undefined;
            if (orbRing) {
              orbRing.rotation.z += dt * 7.5;
            }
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

      // Луч инструмента (сканер/захват/высадка — бьёт строго в выбранную цель!)
      if (isDescendingRef.current) {
        ref.beamTimer = 0.5;
        ref.beamTargetPos = null;
      }
      if (ref.beamTimer > 0) {
        ref.beamTimer -= dt;
        const targetPos = ref.beamTargetPos ?? _surfPos;
        const distToTarget = Math.max(0.8, _shipPos.distanceTo(targetPos));
        const bDir = _tmpVec.copy(_shipPos).sub(targetPos).normalize();
        const tNorm = _tmpVec2.copy(targetPos).normalize();

        beamMesh.visible = true;
        beamMesh.position.copy(_shipPos).lerp(targetPos, 0.5);
        beamMesh.scale.set(1, distToTarget, 1);
        beamMesh.quaternion.setFromUnitVectors(_move.set(0, 1, 0), bDir);

        beamRing.visible = true;
        beamRing.position.copy(targetPos).addScaledVector(tNorm, 0.16);
        beamRing.quaternion.setFromUnitVectors(_move.set(0, 0, 1), tNorm);
        beamRing.scale.setScalar(0.92 + Math.sin(elapsed * 16) * 0.15);
      } else {
        beamMesh.visible = false;
        beamRing.visible = false;
      }

      // 6b. Кооператив: входящие боевые события, 3D-корабли союзников и отправка 11 Гц /state
      if (ref.missileVisualTimer > 0) {
        ref.missileVisualTimer = Math.max(0, ref.missileVisualTimer - dt);
      }

      if (incomingCombatEventsRef && incomingCombatEventsRef.current.length > 0) {
        const queued = incomingCombatEventsRef.current.splice(0, incomingCombatEventsRef.current.length);
        for (const ev of queued) {
          if (ev.kind === 'enemy_ship_damage' && ev.planetId === curPlanet.id) {
            let idx = ref.enemyShips.findIndex((s) => s.alive && s.id === ev.shipId);
            if (idx === -1) {
              const suffix = ev.shipId.split('_').pop();
              idx = ref.enemyShips.findIndex(
                (s) => s.alive && suffix && s.id.split('_').pop() === suffix,
              );
            }
            if (idx === -1) {
              idx = ref.enemyShips.findIndex((s) => s.alive);
            }
            if (idx >= 0) {
              const targetShip = ref.enemyShips[idx];
              const stunSec = ev.stunDurationSec ?? 0;
              const { nextShip, destroyed } = applyDamageToEnemyShip(targetShip, ev.damage, stunSec);
              ref.enemyShips[idx] = nextShip;
              if (stunSec > 0) {
                spawnExplosionRef.current(
                  new THREE.Vector3(targetShip.pos.x, targetShip.pos.y, targetShip.pos.z),
                  '#38E8FF',
                  1.6,
                );
              }
              if (destroyed || ev.killed) {
                ref.enemyShips[idx] = { ...nextShip, alive: false, hp: 0 };
                handleShipDestroyed(ref.enemyShips[idx]);
              }
            }
          } else if (ev.kind === 'turret_damage' && ev.planetId === curPlanet.id) {
            if (ev.provoked) ref.provokedTurretIds.add(ev.entityId);
            if (ev.stunDurationSec && ev.stunDurationSec > 0) {
              ref.turretStunTimers.set(ev.entityId, ev.stunDurationSec);
            }
            const tRef = ref.surfaceTurrets.find((st) => st.entityId === ev.entityId);
            if (tRef) {
              tRef.hp = Math.max(0, tRef.hp - Math.max(0, ev.damage));
              if (ev.provoked) tRef.provoked = true;
              if (tRef.damageGroup && tRef.maxHp > 0) {
                tRef.damageGroup.visible = tRef.hp / tRef.maxHp < 0.4;
              }
              if (tRef.hp <= 0) {
                spawnExplosionRef.current(tRef.pos, tRef.isElite ? '#F5C242' : '#FF8C1A', 2.0);
              }
            }
          } else if (ev.kind === 'wave_sync' && ev.planetId === curPlanet.id) {
            const aliveNow = ref.enemyShips.filter((s) => s.alive).length;
            if (ev.waveNumber > ref.waveState.currentWave || (aliveNow === 0 && ev.ships.length > 0)) {
              spawnOrbitalWaveRef.current(ev.waveNumber, true, false, false);
            }
          }
        }
      }

      if (remoteAlliesRef) {
        const nowMs = Date.now();
        const activeAllyIds = new Set<string>();
        for (const [peerId, ally] of remoteAlliesRef.current.entries()) {
          if (
            ally.view === 'planet' &&
            ally.planetId === curPlanet.id &&
            nowMs - (ally.ts ?? nowMs) < 9500
          ) {
            activeAllyIds.add(peerId);
            let rig = allyRigs.get(peerId);
            if (!rig) {
              rig = new AllyShipRenderRig(ally);
              allyGroup.add(rig.root);
              allyRigs.set(peerId, rig);
            } else {
              rig.applyPacket(ally);
            }
            rig.update(dt, elapsed);
          }
        }
        for (const [peerId, rig] of allyRigs.entries()) {
          if (!activeAllyIds.has(peerId)) {
            allyGroup.remove(rig.root);
            rig.dispose();
            allyRigs.delete(peerId);
          }
        }
      }

      if (isCoopActiveRef.current && callbacksRef.current.onEmitAllyState && ref.shipRoot) {
        ref.allyStateTimer += dt;
        if (ref.allyStateTimer >= COOP_STATE_SEND_INTERVAL_MS / 1000) {
          ref.allyStateTimer = 0;
          let toolTag: AllyActiveTool = 'none';
          let targetTuple: [number, number, number] | null = null;
          if (holdingThermo || holdingAtmo) {
            toolTag = 'terraform';
            const tp = surfHits.length > 0 ? surfHits[0].point : _surfPos;
            targetTuple = [tp.x, tp.y, tp.z];
          } else if (ref.missileVisualTimer > 0 && ref.lastMissileTargetPos) {
            toolTag = 'missile';
            targetTuple = [
              ref.lastMissileTargetPos.x,
              ref.lastMissileTargetPos.y,
              ref.lastMissileTargetPos.z,
            ];
          } else if (ref.laserVisualTimer > 0 && activeToolRef.current === 3) {
            toolTag = 'laser';
            const tp = ref.lockedTarget ? ref.lockedTarget.pos : ref.currentAimPoint;
            targetTuple = [tp.x, tp.y, tp.z];
          } else if (ref.beamTimer > 0) {
            toolTag = 'beam';
            const tp = ref.beamTargetPos ?? _surfPos;
            targetTuple = [tp.x, tp.y, tp.z];
          }
          callbacksRef.current.onEmitAllyState({
            color: shipConfigRef.current.primaryColor || '#48BFE3',
            view: 'planet',
            systemId: curPlanet.systemId,
            planetId: curPlanet.id,
            pos: [ref.shipRoot.position.x, ref.shipRoot.position.y, ref.shipRoot.position.z],
            rot: [
              ref.shipRoot.quaternion.x,
              ref.shipRoot.quaternion.y,
              ref.shipRoot.quaternion.z,
              ref.shipRoot.quaternion.w,
            ],
            hp: Math.round(ref.vitals.hullHp + ref.vitals.shield),
            maxHp: Math.round(ref.vitals.maxHullHp + ref.vitals.maxShield),
            activeTool: toolTag,
            targetPos: targetTuple,
          });
        }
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
          bossStunned: Boolean(aliveBoss && (aliveBoss.stunTimer ?? 0) > 0),
        });

        const lk = ref.lockedTarget;
        const pk = ref.pickupHoverTarget;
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
                stunned: lk.kind !== 'base' ? lk.stunned : false,
              }
            : null,
          pickup: pk ? { name: pk.name, kind: pk.kind } : null,
        });

        // Проекция HTML-меток сканера (Город-база, Существа, Местные жители, Вышки, Реликвии)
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
            if (labels.length >= 9) return;
            if (worldPos.clone().normalize().dot(_up) < 0.22) return;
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
            const rc = ref.roamingCreatures.find((r) => r.entityId === ent.id);
            if (ent.kind === 'relic') {
              const rPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 2.4 * propScale);
              tryProject(ent.id, `Реликвия: ${ent.name}`, '#F5C242', rPos);
            } else if (ent.kind === 'native') {
              const nPos = rc
                ? rc.currentPos.clone().addScaledVector(rc.currentPos.clone().normalize(), 1.6 * propScale)
                : latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 1.6 * propScale);
              tryProject(ent.id, `Житель: ${ent.name}`, '#7CF5C4', nPos);
            } else if (ent.kind === 'creature') {
              const cPos = rc
                ? rc.currentPos.clone().addScaledVector(rc.currentPos.clone().normalize(), 1.5 * propScale)
                : latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 1.5 * propScale);
              tryProject(ent.id, `${ent.name}`, '#54B878', cPos);
            } else if (ent.kind === 'turret' && (!curPlanet.factionId || curPlanet.owner === 'wild')) {
              const tPos = latLonToVector3(ent.lat, ent.lon, prof.flightRadius + 2.1 * propScale);
              tryProject(
                ent.id,
                ent.isEliteTower ? `★ ${ent.name} (${Math.ceil(ent.hp)} HP)` : `${ent.name}`,
                ent.isEliteTower ? '#F5C242' : '#FFB74D',
                tPos,
              );
            }
          }
          setScanLabels(labels);
        } else {
          setScanLabels((prev) => (prev.length > 0 ? [] : prev));
        }

        // Проекция имён и HP-полосок союзников над их 3D-кораблями
        if (allyRigs.size > 0) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const nextAllyHud: AllyLabelHud[] = [];
          for (const rig of allyRigs.values()) {
            _tmpVec.copy(rig.shipGroup.position);
            if (_tmpVec.lengthSq() < 0.01) continue;
            _tmpVec2.copy(_tmpVec).normalize();
            if (_tmpVec2.dot(_up) < -0.15) continue;
            _tmpVec.addScaledVector(_tmpVec2, 1.9);
            _projVec.copy(_tmpVec).project(camera);
            if (_projVec.z < -1 || _projVec.z > 1) continue;
            const sx = (_projVec.x * 0.5 + 0.5) * w;
            const sy = (-_projVec.y * 0.5 + 0.5) * h;
            if (sx < 20 || sx > w - 20 || sy < 50 || sy > h - 90) continue;
            nextAllyHud.push({
              peerId: rig.peerId,
              name: rig.playerName,
              color: rig.color,
              hp: rig.hp,
              maxHp: rig.maxHp,
              x: sx,
              y: sy,
            });
          }
          setAllyLabels(nextAllyHud);
        } else {
          setAllyLabels((prev) => (prev.length > 0 ? [] : prev));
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
      for (const rig of allyRigs.values()) {
        allyGroup.remove(rig.root);
        rig.dispose();
      }
      allyRigs.clear();
      sceneRefs.current.waterLayer?.dispose();
      sceneRefs.current.waterLayer = undefined;
      sceneRefs.current.bgLandscape?.dispose();
      sceneRefs.current.bgLandscape = undefined;
      sceneRefs.current.interactiveFlora?.dispose();
      sceneRefs.current.interactiveFlora = undefined;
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

  // Обновляем текстуру, рельеф, воду, фоновые рощи, атмосферу и наземные объекты при терраформинге/посадках/боях
  useEffect(() => {
    const ref = sceneRefs.current;
    const pProf = getPlanetFlightProfile(planet.sizeClass, planet.flightRadius);
    if (ref.surfaceGroup) {
      rebuildSurfaceProps(ref.surfaceGroup, planet);
    }

    const texKey = `${planet.id}_${planet.tScore}_${Math.round(planet.temperature * 8)}_${Math.round(planet.atmosphere * 8)}`;
    if (ref.planetMesh && texKey !== ref.lastTextureKey) {
      ref.lastTextureKey = texKey;
      const mat = ref.planetMesh.material as THREE.MeshStandardMaterial;
      const oldMap = mat.map;
      mat.map = createPlanetCanvasTexture(planet, 1024, 512, ref.maxAniso);
      mat.needsUpdate = true;
      oldMap?.dispose();
      updatePlanetGeometryRelief(
        ref.planetMesh.geometry as THREE.SphereGeometry,
        planet,
        pProf.flightRadius,
      );
    }
    ref.waterLayer?.syncClimate(planet);
    ref.bgLandscape?.updateFloraGrowth(planet);

    if (ref.atmoMesh) {
      const mat = ref.atmoMesh.material as THREE.ShaderMaterial;
      if (mat.uniforms?.uColor && mat.uniforms?.uIntensity) {
        const baseCol = new THREE.Color(BIOME_META[planet.biome].atmosphereColor);
        const targetCol =
          planet.temperature > 0.42
            ? new THREE.Color('#F59E0B')
            : planet.temperature < -0.42
              ? new THREE.Color('#93E5FF')
              : new THREE.Color('#69D2F5');
        mat.uniforms.uColor.value.copy(baseCol).lerp(targetCol, Math.max(0.25, planet.tScore / 3));
        mat.uniforms.uIntensity.value = clamp(
          0.26 + (planet.atmosphere + 1) * 0.25 + planet.tScore * 0.1,
          0.18,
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

  // Живой 1-секундный тикер для обратного отсчёта 5-минутного КД высадки на планету
  useEffect(() => {
    setCooldownNowMs(Date.now());
    if (planet.isHomeworld || !planet.questCooldownUntil || planet.questCooldownUntil <= Date.now()) {
      return;
    }
    const id = window.setInterval(() => {
      const now = Date.now();
      setCooldownNowMs(now);
      if (planet.questCooldownUntil && now >= planet.questCooldownUntil) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [planet.id, planet.isHomeworld, planet.questCooldownUntil]);

  const questCooldownRemainingSec = getPlanetQuestCooldownRemainingSec(planet, cooldownNowMs);
  const isQuestOnCooldown = !planet.isHomeworld && questCooldownRemainingSec > 0;
  const planetTemplateId = planet.planetTemplateId ?? resolvePlanetTemplateId(planet);
  const planetTemplateMeta = PLANET_TEMPLATE_META[planetTemplateId];
  const planetClearBadge = planet.isHomeworld ? null : formatPlanetClearBadge(planet.clearCount);

  const handleStage2Click = () => {
    if (isDescending || isQuestOnCooldown) return;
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
  const fullCycleSec = getColonyMiningIntervalSec(
    planet.tScore,
    colonyLevel,
    planet.floraSlots,
    planet.creatureSlots,
    planet.nativeSlots ?? 0,
  );
  const ecoBonusSec = getEcosystemMiningBonusSec(
    planet.floraSlots,
    planet.creatureSlots,
    planet.nativeSlots ?? 0,
  );
  const ecoBonusPct = getEcosystemMiningBonusPct(
    planet.floraSlots,
    planet.creatureSlots,
    planet.nativeSlots ?? 0,
  );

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
    { id: 2, label: 'Луч захвата (наведите точно на цель)', short: 'Захват', icon: Magnet },
    { id: 3, label: `Лазер Ур.${tech.laserLevel} (ЛКМ)`, short: 'Лазер', badge: `М${tech.laserLevel}`, icon: Crosshair },
    {
      id: 4,
      label: `Торпеды Ур.${tech.missileLevel} [R] (урон ${missileSpec.damage}, оглуш. 1с)`,
      short: 'Ракеты',
      badge: missileCooldownSec > 0 ? `${missileCooldownSec}с` : `${inventory.missilesCount}`,
      icon: Zap,
    },
    {
      id: 5,
      label: `Высадить из трюма (${deployableCargo.reduce((s, c) => s + c.count, 0)})`,
      short: 'Высадка',
      badge: `${deployableCargo.reduce((s, c) => s + c.count, 0)}`,
      icon: Sprout,
    },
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
  const showDeployPanel = hudVisibility !== 'clean' && activeTool === 5;

  return (
    <div className="relative w-full h-full select-none">
      <div
        ref={mountRef}
        data-testid="planet-flight-canvas"
        className="w-full h-full cursor-crosshair"
      />

      {/* Проекционные метки сканера над 3D-объектами поверхности */}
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

      {/* Проекционные метки союзников (имя + HP-полоска) над их 3D-кораблями */}
      {hudVisibility !== 'clean' && allyLabels.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {allyLabels.map((ally) => {
            const hpPct = Math.max(0, Math.min(100, Math.round((ally.hp / Math.max(1, ally.maxHp)) * 100)));
            return (
              <div
                key={ally.peerId}
                data-testid="ally-ship-badge"
                className="absolute -translate-x-1/2 -translate-y-full px-2 py-1 rounded-lg bg-[#0C1B27]/92 border shadow-lg min-w-[78px]"
                style={{ left: ally.x, top: ally.y, borderColor: `${ally.color}BB` }}
              >
                <div className="flex items-center gap-1.5 text-[10px] font-display font-bold text-[#EAF4FA] whitespace-nowrap">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: ally.color }}
                  />
                  <span className="truncate max-w-[110px]">{ally.name}</span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-[#132635] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${hpPct}%`, backgroundColor: ally.color }}
                  />
                </div>
              </div>
            );
          })}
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
              reticle.pickup && activeTool === 2
                ? 'border-[#38E8FF] scale-110 shadow-[0_0_12px_rgba(56,232,255,0.85)]'
                : reticle.lock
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
                reticle.pickup && activeTool === 2
                  ? 'bg-[#38E8FF]'
                  : reticle.lock
                    ? 'bg-[#FF595E]'
                    : 'bg-[#F5C242]'
              }`}
            />
          </div>
          {reticle.pickup && activeTool === 2 ? (
            <div className="absolute left-1/2 top-11 -translate-x-1/2 whitespace-nowrap bg-[#0E2230]/95 border border-[#38E8FF]/80 rounded-lg px-2 py-0.5 text-[10px] font-display font-bold text-[#B8F6FF] shadow-lg">
              Захват: {reticle.pickup.name} · ЛКМ
            </div>
          ) : reticle.lock ? (
            <div className="absolute left-1/2 top-11 -translate-x-1/2 whitespace-nowrap bg-[#101D2A]/95 border border-[#FF595E]/70 rounded-lg px-2 py-0.5 text-[10px] font-display font-bold text-[#FFE8E8] shadow-lg">
              {reticle.lock.name} · {reticle.lock.hp}/{reticle.lock.maxHp} HP
              {reticle.lock.maxShield && reticle.lock.maxShield > 0
                ? ` · Щит ${reticle.lock.shield ?? 0}`
                : ''}
              {reticle.lock.stunned ? ' · ⚡ ОГЛУШЁН' : ''}
            </div>
          ) : null}
        </div>
      )}

      {/* Верхняя полоса БОСС-КОРАБЛЯ (HP + Щит + статус оглушения!) */}
      {waveHud.bossName && waveHud.bossHp > 0 && (
        <div
          data-testid="boss-hp-bar"
          className="pointer-events-none fixed top-[64px] left-1/2 -translate-x-1/2 z-30 w-[400px] max-w-[90vw] hud-panel-solid rounded-2xl px-4 py-2.5 border border-[#FF595E]/85 shadow-2xl"
        >
          <div className="flex items-center justify-between text-xs font-display font-extrabold mb-1">
            <span className="text-[#FF8D8E] uppercase tracking-wider truncate">
              {waveHud.bossName}
              {waveHud.bossStunned ? ' · ⚡ ОГЛУШЁН' : ''}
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

      {/* Минималистичная верхняя левая пилюля (только в режиме 'full') */}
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

      {/* Панель выбора вида для высадки [5] — выбор растения, животного или жителя из трюма */}
      {showDeployPanel && (
        <aside
          data-testid="deploy-cargo-panel"
          className="fixed right-4 top-[72px] z-20 w-[256px] hud-panel rounded-2xl p-3 space-y-2.5 border border-[#54B878]/55"
        >
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-xs uppercase tracking-wide text-[#89F0B0]">
              Высадка биосферы [5]
            </span>
            <span className="hud-num font-extrabold text-xs px-1.5 py-0.5 rounded-md bg-[#12202C] text-[#54B878] border border-[#54B878]/50">
              T{planet.tScore}
            </span>
          </div>

          <div className="bg-[#101E2A] rounded-xl px-2.5 py-1.5 border border-[#48BFE3]/25 space-y-1 text-[10px] hud-num">
            <div className="flex items-center justify-between">
              <span className="text-[#CFE4F2]">
                Бонус T: Фл.{planet.floraSlots}/3 · Зв.{planet.creatureSlots}/3 · Ж.{planet.nativeSlots ?? 0}/2
              </span>
              <span className="text-[#89F0B0] font-bold">−{ecoBonusSec}с</span>
            </div>
            <div
              data-testid="deploy-eco-limits"
              className="flex items-center justify-between text-[#98B8CE] border-t border-white/10 pt-1"
            >
              <span>
                На планете: 🌳 {ecoCounts.flora}/{placementLimits.maxFlora} · 🐾 {ecoCounts.creatures}/{placementLimits.maxCreatures}
              </span>
              {planet.isHomeworld && (
                <span className="text-[#69D2F5] font-semibold">Дом</span>
              )}
            </div>
          </div>

          {deployableCargo.length === 0 ? (
            <div className="text-[11px] text-[#9AB6CA] bg-[#12202C] rounded-xl p-2 text-center">
              Трюм пуст · соберите лучом [2]
            </div>
          ) : (
            <div className="max-h-[196px] overflow-y-auto space-y-1.5 pr-0.5">
              {deployableCargo.map((item) => {
                const isSelected = item.id === selectedCargoId;
                const kindIcon =
                  item.kind === 'flora' ? (
                    <Leaf className="w-3.5 h-3.5 text-[#54B878] shrink-0" />
                  ) : item.kind === 'native' ? (
                    <Users className="w-3.5 h-3.5 text-[#7CF5C4] shrink-0" />
                  ) : (
                    <PawPrint className="w-3.5 h-3.5 text-[#F5C242] shrink-0" />
                  );
                const archLabel = item.speciesType
                  ? getSpeciesArchetypeLabel(item.speciesType)
                  : item.kind === 'flora'
                    ? 'Растение'
                    : 'Существо';
                const sizeTag =
                  item.sizeScale && item.sizeScale >= 1.35
                    ? ` · ${item.sizeScale.toFixed(1)}×`
                    : '';
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`deploy-cargo-item-${item.id}`}
                    onClick={() => {
                      setSelectedCargoId(item.id);
                      spaceAudio.playClick();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#1D3E36] border-[#54B878] text-white shadow-md'
                        : 'bg-[#13222F] border-[#48BFE3]/25 text-[#B8D0E0] hover:bg-[#1B3143]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: item.color }}
                      />
                      {kindIcon}
                      <div className="min-w-0">
                        <div className="text-[11px] font-display font-bold truncate">
                          {item.name}
                        </div>
                        <div className="text-[9px] text-[#8DAAC0] truncate">
                          {archLabel}
                          {sizeTag}
                        </div>
                      </div>
                    </div>
                    <span className="hud-num text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-[#0C1720] text-[#F5C242] shrink-0">
                      ×{item.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="text-[10px] text-[#8DAAC0] text-center">
            ЛКМ по планете — высадить
          </div>
        </aside>
      )}

      {/* Правая панель терраформинга — появляется при выборе [6] Темп. или [7] Атмосф. */}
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

          <div className="bg-[#101E2A] rounded-lg px-2 py-1.5 text-[10px] text-[#9EC7B2] border border-[#54B878]/30 flex items-center justify-between hud-num">
            <span>Фл.{planet.floraSlots}/3 · Фауна {planet.creatureSlots}/3</span>
            <span className="text-[#89F0B0] font-bold">−{ecoBonusSec}с</span>
          </div>

          {/* Переключатель стихии луча + / - (также работает по короткому клику ПКМ!) */}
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
                  Огонь +
                </button>
                <button
                  type="button"
                  onClick={() => setTempDir(-1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    tempDir < 0 ? 'bg-[#38BDF8] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Лёд −
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAtmoDir(1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    atmoDir > 0 ? 'bg-[#2DD4BF] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Ветер +
                </button>
                <button
                  type="button"
                  onClick={() => setAtmoDir(-1)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    atmoDir < 0 ? 'bg-[#A78BFA] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Вакуум −
                </button>
              </>
            )}
          </div>

          <div className="text-[11px] bg-[#101E2A] rounded-xl px-2.5 py-1.5 space-y-0.5 border border-[#48BFE3]/25">
            {activeTool === 6 ? (
              tech.thermoGunLevel > 0 ? (
                <>
                  <div className="flex justify-between text-[#EAF4FA]">
                    <span className="truncate">Термо Ур.{tech.thermoGunLevel}</span>
                    <span className="hud-num font-bold text-[#F5C242]">
                      {Math.round(inventory.thermoSeconds)}с
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8DAAC0]">ЛКМ луч · ПКМ ±</div>
                </>
              ) : (
                <div className="text-[#FF9E8A] text-[10px]">Не куплена</div>
              )
            ) : tech.atmoGunLevel > 0 ? (
              <>
                <div className="flex justify-between text-[#EAF4FA]">
                  <span className="truncate">Атмо Ур.{tech.atmoGunLevel}</span>
                  <span className="hud-num font-bold text-[#54B878]">
                    {Math.round(inventory.atmoSeconds)}с
                  </span>
                </div>
                <div className="text-[10px] text-[#8DAAC0]">ЛКМ луч · ПКМ ±</div>
              </>
            ) : (
              <div className="text-[#FF9E8A] text-[10px]">Не куплена</div>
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
            Магазин пушек
          </button>
        </aside>
      )}

      {/* Компактный блок действий справа внизу (Колония + Связь с расой + Высадка в Этап 2) */}
      {hudVisibility !== 'clean' && (
        <div className="fixed right-4 bottom-[106px] z-20 w-[236px] flex flex-col gap-2">
          {/* Карточка своей колонии: Уровень 1..4, цикл 3–6 мин, бонус биосферы, сбор и дозаправка */}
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
                <span
                  className="flex items-center gap-1 font-semibold"
                  style={{ color: resMeta.color }}
                  title={resMeta.name}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: resMeta.color }}
                  />
                  {resMeta.shortName}
                </span>
                <span className="hud-num flex items-center gap-1 text-[#CFE4F2]">
                  <Clock className="w-3 h-3 text-[#48BFE3]" />
                  {harvestableWhole >= planet.storageCap ? 'Полон' : nextResourceCountdown}
                </span>
              </div>

              <div
                data-testid="colony-biosphere-bonus"
                className="flex items-center justify-between text-[10px] px-2 py-1 rounded-lg bg-[#101F2B] border border-[#54B878]/30 hud-num"
              >
                <span className="text-[#9EC7B2]">{formatCountdownMMSS(fullCycleSec)}</span>
                <span className="text-[#89F0B0] font-bold">
                  Фл.{planet.floraSlots} · Зв.{planet.creatureSlots} · −{ecoBonusSec}с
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
                    title={`Ур.${colonyLevel + 1}: ✦ ${nextColonyUpgradeCost.money}${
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
                  <span>Заправка 100%</span>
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

          {/* Компактная сводка десанта и припасов перед высадкой */}
          {(() => {
            const crewCap = getEffectiveCrewCapacity(tech.crewBayLevel ?? 1, isCoopActive);
            const foodCharges = getShipFoodCharges(tech.foodBayLevel ?? 1);
            const aliveReady = Math.min(squadCount, crewCap);
            const hasFreeSeats = aliveReady < crewCap;
            return (
              <div
                data-testid="flight-crew-readout"
                className="w-full rounded-xl hud-panel px-2.5 py-1.5 space-y-0.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#B8D3E6] font-semibold">
                    <Users className="w-3.5 h-3.5 text-[#54B878] shrink-0" />
                    <span>Десант:</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`hud-num font-extrabold ${
                        hasFreeSeats ? 'text-[#F5C242]' : 'text-[#54B878]'
                      }`}
                    >
                      {aliveReady}/{crewCap}
                    </span>
                    <span className="text-[#48BFE3]/40">·</span>
                    <span
                      data-testid="flight-food-readout"
                      className="hud-num font-bold text-[#F5C242]"
                      title="Запас порций еды на высадку"
                    >
                      Еда {foodCharges}/3
                    </span>
                  </div>
                </div>
                {hasFreeSeats && (
                  <div className="text-[10px] text-[#F5C242]">Добор на родной базе</div>
                )}
              </div>
            );
          })()}

          {/* Кнопка высадки в Этап 4 / возврат на Родную планету (Этап 2) с живым КД 5 минут */}
          <button
            type="button"
            data-testid="stage2-landing-btn"
            disabled={isDescending || isQuestOnCooldown}
            onClick={handleStage2Click}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border font-display font-bold text-xs shadow-lg transition-all ${
              isQuestOnCooldown
                ? 'bg-[#192632]/90 border-[#48BFE3]/30 text-[#9AB6CA] cursor-not-allowed opacity-85'
                : planet.isHomeworld
                  ? 'bg-[#2A7B56] hover:bg-[#349468] border-[#78E0A8] text-white cursor-pointer disabled:opacity-70'
                  : 'bg-[#E87A30] hover:bg-[#F38C45] border-[#F5C242] text-white cursor-pointer disabled:opacity-70'
            }`}
          >
            {isQuestOnCooldown ? (
              <Hourglass className="w-4 h-4 shrink-0 text-[#F5C242]" />
            ) : planet.isHomeworld ? (
              <Home className="w-4 h-4 shrink-0" />
            ) : (
              <Rocket className="w-4 h-4 shrink-0" />
            )}
            <span className="leading-snug text-center flex flex-col items-center">
              <span>
                {isDescending
                  ? planet.isHomeworld
                    ? 'Посадка...'
                    : 'Спуск...'
                  : isQuestOnCooldown
                    ? `КД ${formatCountdownMMSS(questCooldownRemainingSec)}`
                    : planet.isHomeworld
                      ? 'Родная база (Нанять отряд)'
                      : `Высадка: ${planetTemplateMeta.name}`}
              </span>
              {planetClearBadge && !isDescending && (
                <span
                  data-testid="landing-clear-badge"
                  className={`text-[10px] font-semibold mt-0.5 ${
                    isQuestOnCooldown ? 'text-[#F5C242]' : 'text-[#FFF1C2]'
                  }`}
                >
                  {planetClearBadge}
                </span>
              )}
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
