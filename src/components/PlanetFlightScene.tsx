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
  Flame,
  Wrench,
} from 'lucide-react';
import {
  CargoItem,
  PlanetData,
  ShipComputedStats,
  ShipConfig,
  clamp,
  computePlanetTScore,
} from '../core/spaceContract';
import { BIOME_META, OWNER_META, PLANET_SIZE_META, QUEST_META } from '../core/galaxyGenerator';
import {
  RESOURCE_META,
  ShipTechLevels,
  SpaceInventory,
  getBoosterSpec,
  getColonyProductionRatePerMin,
  getLaserSpec,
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
  OrbitalEnemyShip,
  PlayerVitalsState,
  applyDamageToPlayerVitals,
  createPlayerLaserProjectile,
  createSurfaceAAProjectile,
  getPlanetFlightProfile,
  segmentHitsSphere,
  spawnOrbitalShipsForPlanet,
  stepOrbitalShips,
  tickPlayerVitalsRegen,
} from '../core/planetCombat';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  startPacedLoop,
} from '../three/webglUtils';
import { animateShipThrusters, buildSpaceshipMesh } from '../three/shipModel';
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

export type PlanetToolId = 1 | 2 | 3 | 4 | 5 | 6 | 7;

interface PlanetFlightSceneProps {
  planet: PlanetData;
  shipConfig: ShipConfig;
  shipStats: ShipComputedStats;
  money: number;
  shipHullHp: number;
  shipShield: number;
  shipEnergy: number;
  cargo: CargoItem[];
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  factionRelations: FactionRelationsMap;
  onUpdatePlanet: (updater: (prev: PlanetData) => PlanetData) => void;
  onAddCargo: (item: Omit<CargoItem, 'id' | 'count'>) => void;
  onConsumeCargo: (kind?: 'flora' | 'creature') => CargoItem | null;
  onAddMoney: (amount: number) => void;
  onAddResource: (type: PlanetData['resourceType'], amount: number) => void;
  onSpendEnergy: (amount: number) => void;
  onConsumeTerraCharge: () => boolean;
  onConsumeColonyKit: () => boolean;
  onAddRelic: (name: string) => void;
  onGrantShipXp: (xp: number, bonusBuildPts?: number) => void;
  onSyncShipVitals: (hullHp: number, shield: number) => void;
  onTriggerRaceWar: (factionId: SpaceFactionId) => void;
  onHarvestPlanet: () => void;
  onOpenDiplomacy: (factionId?: SpaceFactionId | null) => void;
  onOpenShop: () => void;
  onOpenGalaxy: () => void;
  onTriggerStage2Landing: () => void;
  onNotify: (msg: string) => void;
}

interface TargetLockHud {
  name: string;
  kind: 'ship' | 'turret' | 'base';
  hp: number;
  maxHp: number;
  hostile: boolean;
}

// Переиспользуемые векторы для цикла рендера 60 FPS без GC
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
const _aimPoint = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _enemyUp = new THREE.Vector3();
const _enemyFwd = new THREE.Vector3();
const _enemyRight = new THREE.Vector3();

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
  cargo,
  inventory,
  tech,
  factionRelations,
  onUpdatePlanet,
  onAddCargo,
  onConsumeCargo,
  onAddMoney,
  onAddResource,
  onSpendEnergy,
  onConsumeTerraCharge,
  onConsumeColonyKit,
  onAddRelic,
  onGrantShipXp,
  onSyncShipVitals,
  onTriggerRaceWar,
  onHarvestPlanet,
  onOpenDiplomacy,
  onOpenShop,
  onOpenGalaxy,
  onTriggerStage2Landing,
  onNotify,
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

  const [activeTool, setActiveTool] = useState<PlanetToolId>(() => (isHostileNow ? 3 : 1));
  const [tempDir, setTempDir] = useState<1 | -1>(1);
  const [atmoDir, setAtmoDir] = useState<1 | -1>(1);
  const [altitudePct, setAltitudePct] = useState<number>(35);
  const [boostPct, setBoostPct] = useState<number>(100);
  const [isBoostingHud, setIsBoostingHud] = useState<boolean>(false);
  const [isDescending, setIsDescending] = useState(false);
  const [orbitalShipsAlive, setOrbitalShipsAlive] = useState<number>(0);

  // Живой прицел под курсором (свободное 3D-прицеливание!)
  const [reticle, setReticle] = useState<{
    x: number;
    y: number;
    visible: boolean;
    lock: TargetLockHud | null;
  }>({ x: 720, y: 450, visible: false, lock: null });

  // Ссылки на актуальные пропсы внутри WebGL-цикла
  const planetRef = useRef(planet);
  planetRef.current = planet;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const shipStatsRef = useRef(shipStats);
  shipStatsRef.current = shipStats;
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
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;

  const callbacksRef = useRef({
    onUpdatePlanet,
    onAddMoney,
    onAddResource,
    onGrantShipXp,
    onSyncShipVitals,
    onTriggerRaceWar,
    onHarvestPlanet,
    onOpenDiplomacy,
    onNotify,
  });
  callbacksRef.current = {
    onUpdatePlanet,
    onAddMoney,
    onAddResource,
    onGrantShipXp,
    onSyncShipVitals,
    onTriggerRaceWar,
    onHarvestPlanet,
    onOpenDiplomacy,
    onNotify,
  };

  // Внутренние ссылки 3D-сцены и боевой симуляции
  const sceneRefs = useRef<{
    planetMesh?: THREE.Mesh;
    atmoMesh?: THREE.Mesh;
    surfaceGroup?: THREE.Group;
    beamMesh?: THREE.Mesh;
    beamRing?: THREE.Mesh;
    laserBeamMesh?: THREE.Mesh;
    boostTrailMesh?: THREE.Mesh;
    shipRoot?: THREE.Group;
    camera?: THREE.PerspectiveCamera;
    enemyShipsGroup?: THREE.Group;
    enemyMeshes: Map<string, THREE.Group>;
    enemyShips: OrbitalEnemyShip[];
    projectilesGroup?: THREE.Group;
    projectileMeshes: Map<string, THREE.Mesh>;
    projectiles: CombatProjectile[];
    flight: SphericalFlightState;
    vitals: PlayerVitalsState;
    boostEnergy: number;
    pointerNdc: THREE.Vector2;
    pointerScreen: { x: number; y: number; inside: boolean };
    pointerTurnPulse: number;
    leftMouseHeld: boolean;
    fireCooldown: number;
    aaCooldown: number;
    beamTimer: number;
    laserVisualTimer: number;
    hudSyncTimer: number;
    vitalsSyncTimer: number;
    currentAimPoint: THREE.Vector3;
    lockedTarget:
      | { kind: 'ship'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | { kind: 'turret'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | { kind: 'base'; id: string; name: string; hp: number; maxHp: number; pos: THREE.Vector3 }
      | null;
    maxAniso: number;
    lastTextureKey: string;
  }>({
    enemyMeshes: new Map(),
    enemyShips: [],
    projectileMeshes: new Map(),
    projectiles: [],
    flight: createInitialFlightState(0.22, 0.35, 7.6),
    vitals: {
      shield: shipShield,
      maxShield: shipStats.shield,
      hullHp: shipHullHp,
      maxHullHp: shipStats.shield,
      timeSinceHit: 5,
    },
    boostEnergy: boosterSpec.maxBoostEnergy,
    pointerNdc: new THREE.Vector2(0, 0),
    pointerScreen: { x: 720, y: 450, inside: false },
    pointerTurnPulse: 0,
    leftMouseHeld: false,
    fireCooldown: 0,
    aaCooldown: 1.5,
    beamTimer: 0,
    laserVisualTimer: 0,
    hudSyncTimer: 0,
    vitalsSyncTimer: 0,
    currentAimPoint: new THREE.Vector3(0, 50, 0),
    lockedTarget: null,
    maxAniso: 4,
    lastTextureKey: '',
  });

  // Синхронизируем внешние изменения прочности/щита (например, бесплатный ремонт у союзника)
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

  // Авто-ремонт корпуса при прилёте на свою или союзную планету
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
            : `Союзная орбитальная станция бесплатно починила корабль до 100%!`,
        );
      }
    }
  }, [planet.id, planet.owner, isAlliedNow, shipHullHp, shipShield, shipStats.shield, onSyncShipVitals, onNotify]);

  const getShipSurfaceCoords = () => normalToLatLon(sceneRefs.current.flight.normal);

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

  /** Выстрел свободным 3D-лазером прямо в точку под курсором (по кораблям в космосе ИЛИ по турелям/базам на поверхности!) */
  const fireFreeAimLaser = useCallback(() => {
    const ref = sceneRefs.current;
    if (ref.fireCooldown > 0 || !ref.shipRoot) return;

    const lSpec = laserSpecRef.current;
    ref.fireCooldown = lSpec.fireCooldown;
    spaceAudio.playLaser();

    // Позиция пушек (чуть впереди носа корабля)
    const muzzle = _tmpVec
      .copy(ref.shipRoot.position)
      .addScaledVector(_forward, 0.9);
    const targetPt = ref.lockedTarget ? ref.lockedTarget.pos : ref.currentAimPoint;

    const bolt = createPlayerLaserProjectile(
      `pl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      { x: targetPt.x, y: targetPt.y, z: targetPt.z },
      shipStatsRef.current.weaponPower,
      lSpec.level,
    );
    ref.projectiles.push(bolt);

    // Мгновенная вспышка лазерного луча от пушек точно к точке прицеливания
    if (ref.laserBeamMesh) {
      const dist = Math.min(lSpec.range, muzzle.distanceTo(targetPt));
      const mid = _tmpVec2.copy(muzzle).lerp(targetPt, 0.5);
      const dir = _move.copy(targetPt).sub(muzzle).normalize();
      ref.laserBeamMesh.position.copy(mid);
      ref.laserBeamMesh.scale.set(lSpec.beamThickness * 6, dist, lSpec.beamThickness * 6);
      ref.laserBeamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      (ref.laserBeamMesh.material as THREE.MeshBasicMaterial).color.set(lSpec.beamColor);
      ref.laserBeamMesh.visible = true;
      ref.laserVisualTimer = 0.095;
    }

    onSpendEnergy(2);
  }, [onSpendEnergy]);

  const fireLaserRef = useRef(fireFreeAimLaser);
  fireLaserRef.current = fireFreeAimLaser;

  const executeActiveTool = useCallback(() => {
    const tool = activeToolRef.current;
    const p = planetRef.current;
    const stats = shipStatsRef.current;
    const { lat, lon } = getShipSurfaceCoords();

    // Если прицел наведён на вражеский корабль/турель и выбран лазер (или игрок кликнул по врагу в бою) — стреляем!
    if (tool === 3) {
      fireLaserRef.current();
      return;
    }

    if (tool === 1) {
      // Сканер планеты
      spaceAudio.playScan();
      triggerBeamVisual('#48BFE3', 0.65);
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
          ? `Изучена ${sizeMeta.label}: ресурс «${resMeta.name}», квест — «${qMeta.label}» (+75 XP, +15 очк. сборки)`
          : `Скан: ${sizeMeta.label}, ресурс «${resMeta.name}», грав. ${p.gravity}g, квест — «${qMeta.label}»`,
      );
      return;
    }

    if (tool === 2) {
      // Луч захвата: если на своей планете скопились ресурсы на складе — забирает их тоже!
      if (p.owner === 'player' && Math.floor(p.storedResources || 0) > 0) {
        spaceAudio.playBeam();
        triggerBeamVisual(RESOURCE_META[p.resourceType].color, 0.65);
        onHarvestPlanet();
        return;
      }

      const candidates = p.surfaceEntities.filter((e) => !e.collected && e.kind !== 'turret');
      if (candidates.length === 0) {
        onNotify('На поверхности не осталось образцов для луча захвата.');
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
      onSpendEnergy(6);

      onUpdatePlanet((prev) => ({
        ...prev,
        surfaceEntities: prev.surfaceEntities.map((e) =>
          e.id === best.id ? { ...e, collected: true } : e,
        ),
      }));

      if (best.kind === 'relic') {
        onAddRelic(best.name);
        onAddMoney(280);
        onGrantShipXp(90, 25);
        onNotify(`Реликвия «${best.name}» на борту! (+280 Денег, +90 XP, +25 очк. сборки)`);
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

    if (tool === 4) {
      // Терраформинг: Температура (тратит 1 Заряд терраформирования!)
      if (!onConsumeTerraCharge()) {
        onNotify('Нет зарядов терраформирования! Купите их в магазине «Снаряжение и Строения».');
        return;
      }
      spaceAudio.playBeam();
      triggerBeamVisual(tempDir > 0 ? '#E87A30' : '#69D2F5', 0.5);
      onSpendEnergy(8);
      const step = Number((0.18 * stats.terraformingSpeed * tempDir).toFixed(2));
      const nextTemp = Number(clamp(p.temperature + step, -1, 1).toFixed(2));
      const nextT = computePlanetTScore(nextTemp, p.atmosphere, p.floraSlots, p.creatureSlots);
      onUpdatePlanet((prev) => {
        const nt = Number(clamp(prev.temperature + step, -1, 1).toFixed(2));
        const nts = computePlanetTScore(nt, prev.atmosphere, prev.floraSlots, prev.creatureSlots);
        return { ...prev, temperature: nt, tScore: nts };
      });
      if (nextT > p.tScore) {
        onGrantShipXp(80, 20);
        onNotify(`Био-уровень повышен до T${nextT}! (+80 XP кораблю, +20 очк. сборки)`);
      } else {
        onGrantShipXp(10, 0);
        onNotify(
          tempDir > 0
            ? 'Тепловой луч (−1 заряд): температура планеты повышена.'
            : 'Крио-луч (−1 заряд): температура планеты снижена.',
        );
      }
      return;
    }

    if (tool === 5) {
      // Терраформинг: Атмосфера (тратит 1 Заряд терраформирования!)
      if (!onConsumeTerraCharge()) {
        onNotify('Нет зарядов терраформирования! Купите их в магазине «Снаряжение и Строения».');
        return;
      }
      spaceAudio.playBeam();
      triggerBeamVisual(atmoDir > 0 ? '#54B878' : '#8FAEC4', 0.5);
      onSpendEnergy(8);
      const step = Number((0.18 * stats.terraformingSpeed * atmoDir).toFixed(2));
      const nextAtmo = Number(clamp(p.atmosphere + step, -1, 1).toFixed(2));
      const nextT = computePlanetTScore(p.temperature, nextAtmo, p.floraSlots, p.creatureSlots);
      onUpdatePlanet((prev) => {
        const na = Number(clamp(prev.atmosphere + step, -1, 1).toFixed(2));
        const nts = computePlanetTScore(prev.temperature, na, prev.floraSlots, prev.creatureSlots);
        return { ...prev, atmosphere: na, tScore: nts };
      });
      if (nextT > p.tScore) {
        onGrantShipXp(80, 20);
        onNotify(`Био-уровень повышен до T${nextT}! (+80 XP кораблю, +20 очк. сборки)`);
      } else {
        onGrantShipXp(10, 0);
        onNotify(
          atmoDir > 0
            ? 'Атмосферный генератор (−1 заряд): атмосфера уплотнена.'
            : 'Вакуумный насос (−1 заряд): атмосфера разрежена.',
        );
      }
      return;
    }

    if (tool === 6) {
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
        onNotify(`Высажено «${specimen.name}»! Биосфера достигла T${nextT} (+90 XP, +20 очк. сборки).`);
      } else {
        onGrantShipXp(25, 5);
        onNotify(`Высажено «${specimen.name}»! (+25 XP кораблю, +5 очк. сборки).`);
      }
      return;
    }

    if (tool === 7) {
      // Основать колонию (на планете T1+, тратит 1 Набор колонии!)
      if (p.owner !== 'wild' && p.owner !== 'player') {
        onNotify('Планета занята другой расой! Сначала захватите её или выберите дикую планету.');
        return;
      }
      if (p.tScore < 1) {
        onNotify('Для основания колонии нужен био-уровень не ниже T1! Используйте терраформинг [4][5].');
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
        pois: [
          ...prev.pois,
          {
            id: `col-${Date.now()}`,
            kind: 'colony',
            name: `Колония #${prev.colonyCount + 1}`,
            lat,
            lon,
            cleared: true,
            hp: 250,
            maxHp: 250,
          },
        ],
      }));
      onNotify(
        `Колония основана на ${p.name}! Начата добыча ресурса «${resMeta.name}» (+120 XP, +30 очк. сборки).`,
      );
    }
  }, [
    tempDir,
    atmoDir,
    onUpdatePlanet,
    onAddCargo,
    onConsumeCargo,
    onConsumeTerraCharge,
    onConsumeColonyKit,
    onAddMoney,
    onSpendEnergy,
    onAddRelic,
    onGrantShipXp,
    onHarvestPlanet,
    onNotify,
  ]);

  const executeToolRef = useRef(executeActiveTool);
  executeToolRef.current = executeActiveTool;

  // Перестроение 3D-маркеров на поверхности сферы (масштабируется к радиусу планеты!)
  const rebuildSurfaceProps = useCallback((group: THREE.Group, p: PlanetData) => {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }

    const pProf = getPlanetFlightProfile(p.sizeClass, p.flightRadius);
    const planetR = pProf.flightRadius;
    const propScale = p.sizeClass === 'giant' ? 1.55 : p.sizeClass === 'small' ? 0.88 : 1.1;
    const factionCol = p.factionId ? FACTION_CATALOG[p.factionId].color : '#E87A30';

    for (const poi of p.pois) {
      const poiGroup = new THREE.Group();
      if (poi.kind === 'colony') {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.35, 0.45, 14),
          new THREE.MeshStandardMaterial({ color: '#334E68', roughness: 0.45, metalness: 0.5 }),
        );
        base.position.y = 0.22;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.88, 14, 10),
          new THREE.MeshStandardMaterial({
            color: '#54B878',
            emissive: '#1D6B42',
            emissiveIntensity: 0.38,
            roughness: 0.3,
          }),
        );
        dome.scale.set(1, 0.72, 1);
        dome.position.y = 0.5;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.3, 0.09, 8, 20),
          new THREE.MeshBasicMaterial({ color: RESOURCE_META[p.resourceType].color }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.16;
        poiGroup.add(base, dome, ring);
      } else if (poi.kind === 'enemy_base') {
        const fort = new THREE.Mesh(
          new THREE.CylinderGeometry(1.0, 1.45, 1.05, 8),
          new THREE.MeshStandardMaterial({ color: '#2F262E', roughness: 0.52, metalness: 0.62 }),
        );
        fort.position.y = 0.52;
        const spire = new THREE.Mesh(
          new THREE.ConeGeometry(0.55, 1.45, 8),
          new THREE.MeshStandardMaterial({
            color: poi.cleared ? '#54B878' : factionCol,
            emissive: poi.cleared ? '#235937' : factionCol,
            emissiveIntensity: 0.48,
          }),
        );
        spire.position.y = 1.5;
        const shieldRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.35, 0.08, 8, 20),
          new THREE.MeshBasicMaterial({ color: poi.cleared ? '#54B878' : factionCol }),
        );
        shieldRing.rotation.x = Math.PI / 2;
        shieldRing.position.y = 0.2;
        poiGroup.add(fort, spire, shieldRing);
      } else if (poi.kind === 'boss_lair') {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.95, 0),
          new THREE.MeshStandardMaterial({ color: '#4A3B52', roughness: 0.8 }),
        );
        rock.position.y = 0.48;
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.45, 0),
          new THREE.MeshBasicMaterial({ color: poi.cleared ? '#54B878' : '#FF595E' }),
        );
        beacon.position.y = 1.65;
        poiGroup.add(rock, beacon);
      } else {
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#C5B084', roughness: 0.75 });
        for (const side of [-0.5, 0.5]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.3, 0.28), stoneMat);
          pillar.position.set(side, 0.65, 0);
          poiGroup.add(pillar);
        }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.36), stoneMat);
        lintel.position.y = 1.38;
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.3, 0),
          new THREE.MeshBasicMaterial({ color: '#F5C242' }),
        );
        orb.position.y = 1.92;
        poiGroup.add(lintel, orb);
      }

      poiGroup.scale.setScalar(propScale);
      const pt = latLonToVector3(poi.lat, poi.lon, planetR - 0.08);
      alignObjectToSphereNormal(poiGroup, pt);
      group.add(poiGroup);
    }

    for (const ent of p.surfaceEntities) {
      if (ent.collected) continue;
      const eGroup = new THREE.Group();
      if (ent.kind === 'flora') {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.17, 0.7, 8),
          new THREE.MeshStandardMaterial({ color: '#7D5A3F', roughness: 0.85 }),
        );
        trunk.position.y = 0.35;
        const top = new THREE.Mesh(
          new THREE.SphereGeometry(0.45, 10, 8),
          new THREE.MeshStandardMaterial({ color: ent.color, roughness: 0.7 }),
        );
        top.position.y = 0.88;
        eGroup.add(trunk, top);
      } else if (ent.kind === 'creature') {
        const body = new THREE.Mesh(
          new THREE.SphereGeometry(0.35, 10, 8),
          new THREE.MeshStandardMaterial({ color: ent.color, roughness: 0.55 }),
        );
        body.position.y = 0.38;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 10, 8),
          new THREE.MeshStandardMaterial({ color: '#F5C242', roughness: 0.5 }),
        );
        head.position.set(0, 0.7, 0.14);
        eGroup.add(body, head);
      } else if (ent.kind === 'relic') {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.4, 0),
          new THREE.MeshBasicMaterial({ color: '#F5C242' }),
        );
        crystal.position.y = 0.6;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.48, 0.06, 8, 16),
          new THREE.MeshBasicMaterial({ color: '#48BFE3' }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.28;
        eGroup.add(crystal, halo);
      } else if (ent.kind === 'turret') {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.62, 0.52, 10),
          new THREE.MeshStandardMaterial({ color: '#394B5C', metalness: 0.65, roughness: 0.35 }),
        );
        base.position.y = 0.26;
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.16, 0.85, 8),
          new THREE.MeshStandardMaterial({ color: '#8DAAC0', metalness: 0.7, roughness: 0.3 }),
        );
        barrel.position.y = 0.88;
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 10, 8),
          new THREE.MeshBasicMaterial({ color: ent.color || '#FF6B35' }),
        );
        core.position.y = 0.62;
        eGroup.add(base, barrel, core);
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

    const camera = new THREE.PerspectiveCamera(
      54,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.15,
      Math.max(700, planetR * 14),
    );
    sceneRefs.current.camera = camera;

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);
    sceneRefs.current.maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Космическое освещение
    scene.add(new THREE.HemisphereLight('#B8E5FF', '#1F3448', 1.1));
    const starLight = new THREE.DirectionalLight('#FFF1D0', 2.05);
    starLight.position.set(planetR * 2.5, planetR * 1.8, planetR * 2.2);
    scene.add(starLight);
    const rimLight = new THREE.DirectionalLight('#48BFE3', 0.8);
    rimLight.position.set(-planetR * 2.2, -planetR, -planetR * 1.8);
    scene.add(rimLight);

    // Звёздное небо (масштабируется к радиусу планеты!)
    scene.add(createStarfieldPoints(1500, planetR * 2.6 + 60, planetR * 5.2 + 160));
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(3.5, planetR * 0.12), 20, 16),
      new THREE.MeshStandardMaterial({ color: '#7D92A4', roughness: 0.85 }),
    );
    moon.position.set(-planetR * 1.9, planetR * 1.3, -planetR * 2.4);
    scene.add(moon);

    // Сфера планеты (динамический радиус: 20 = луна, 40 = средняя, 75..85 = гигант!)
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

    // Светящаяся атмосфера вокруг сферы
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
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(planetR * 1.08, 36, 26),
      atmoMat,
    );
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

    // Группа наземных объектов
    const surfaceGroup = new THREE.Group();
    scene.add(surfaceGroup);
    sceneRefs.current.surfaceGroup = surfaceGroup;
    rebuildSurfaceProps(surfaceGroup, initialPlanet);

    // Корабль игрока + яркий визуальный след форсажа (Shift)
    const shipRoot = new THREE.Group();
    const shipModel = buildSpaceshipMesh(shipConfig);
    shipModel.scale.setScalar(0.58);
    shipRoot.add(shipModel);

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

    // Световой конус луча захвата / терраформинга / высадки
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

    // Мгновенный сходящийся лазерный луч от пушек к точке прицеливания
    const laserBeamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: laserSpecRef.current.beamColor,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    laserBeamMesh.visible = false;
    scene.add(laserBeamMesh);
    sceneRefs.current.laserBeamMesh = laserBeamMesh;

    // Стартовое положение полёта под радиус планеты
    const initialFlight = createInitialFlightState(0.22, 0.35, initProfile.defaultAlt);
    sceneRefs.current.flight = initialFlight;
    sceneRefs.current.pointerTurnPulse = 0;
    sceneRefs.current.boostEnergy = boosterSpecRef.current.maxBoostEnergy;

    // Группы орбитальных кораблей рас и боевых снарядов
    const enemyShipsGroup = new THREE.Group();
    scene.add(enemyShipsGroup);
    sceneRefs.current.enemyShipsGroup = enemyShipsGroup;
    sceneRefs.current.enemyMeshes = new Map();

    const raceDef = initialPlanet.factionId ? FACTION_CATALOG[initialPlanet.factionId] : null;
    const spawnedShips = spawnOrbitalShipsForPlanet(
      initialPlanet,
      initialFlight.normal,
      initialFlight.forward,
      initialFlight.altitude,
      raceDef?.shortName ?? 'Флот',
    );
    sceneRefs.current.enemyShips = spawnedShips;
    setOrbitalShipsAlive(spawnedShips.length);

    if (initialPlanet.factionId && spawnedShips.length > 0) {
      const raceShipCfg = createRaceShipConfig(initialPlanet.factionId);
      for (const eShip of spawnedShips) {
        const holder = new THREE.Group();
        const mesh = buildSpaceshipMesh(raceShipCfg);
        mesh.scale.setScalar(0.55);
        holder.add(mesh);

        // Светящееся кольцо-маркер вокруг вражеского корабля в космосе для отличной читаемости
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(1.15, 1.32, 20),
          new THREE.MeshBasicMaterial({
            color: raceDef?.color ?? '#FF595E',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.65,
          }),
        );
        halo.rotation.x = Math.PI / 2;
        holder.add(halo);

        holder.position.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
        enemyShipsGroup.add(holder);
        sceneRefs.current.enemyMeshes.set(eShip.id, holder);
      }
    }

    const projectilesGroup = new THREE.Group();
    scene.add(projectilesGroup);
    sceneRefs.current.projectilesGroup = projectilesGroup;
    sceneRefs.current.projectileMeshes = new Map();
    sceneRefs.current.projectiles = [];

    const sharedBoltGeo = new THREE.SphereGeometry(0.36, 8, 8);

    // Управление клавиатурой:
    // WASD (ЦФЫВ) — вперёд/назад/стрейф, Space — подъём, Z (Я) — снижение, Shift — форсаж,
    // ArrowLeft/Right или Q/C — разворот курса, E (У) — собрать ресурсы, T (Е) — связь с расой, 1-7 — инструменты!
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
      const lower = e.key.toLowerCase();
      if (lower === 'w' || lower === 'ц') keys.add('KeyW');
      if (lower === 's' || lower === 'ы') keys.add('KeyS');
      if (lower === 'a' || lower === 'ф') keys.add('KeyA');
      if (lower === 'd' || lower === 'в') keys.add('KeyD');
      if (lower === 'z' || lower === 'я') keys.add('KeyZ');
      if (lower === 'q' || lower === 'й') keys.add('KeyQ');
      if (lower === 'c' || lower === 'с') keys.add('KeyC');
      if (e.key === 'Shift') keys.add('ShiftLeft');

      if (e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) as PlanetToolId;
        setActiveTool(idx);
        spaceAudio.playClick();
      } else if (lower === 'e' || lower === 'у') {
        callbacksRef.current.onHarvestPlanet();
      } else if (lower === 't' || lower === 'е') {
        spaceAudio.playClick();
        callbacksRef.current.onOpenDiplomacy(planetRef.current.factionId ?? null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      const lower = e.key.toLowerCase();
      if (lower === 'w' || lower === 'ц') keys.delete('KeyW');
      if (lower === 's' || lower === 'ы') keys.delete('KeyS');
      if (lower === 'a' || lower === 'ф') keys.delete('KeyA');
      if (lower === 'd' || lower === 'в') keys.delete('KeyD');
      if (lower === 'z' || lower === 'я') keys.delete('KeyZ');
      if (lower === 'q' || lower === 'й') keys.delete('KeyQ');
      if (lower === 'c' || lower === 'с') keys.delete('KeyC');
      if (e.key === 'Shift') {
        keys.delete('ShiftLeft');
        keys.delete('ShiftRight');
      }
    };

    const onBlur = () => {
      keys.clear();
      sceneRefs.current.leftMouseHeld = false;
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        keys.clear();
        sceneRefs.current.leftMouseHeld = false;
      }
    };

    // Мышь:
    // - Движение мыши наводит свободный 3D-прицел по всему экрану!
    // - ЛКМ (кнопка 0): стреляет лазером точно в прицел (или применяет выбранный инструмент).
    // - ПКМ (кнопка 2) + перетаскивание: плавный поворот курса корабля и камеры!
    // - Колесо: дополнительная плавная регулировка высоты орбиты.
    let rightDragging = false;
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
        lastX = e.clientX;
        return;
      }
      if (e.button === 0) {
        sceneRefs.current.leftMouseHeld = true;
        // Если навели на вражеский корабль/турель — сразу стреляем свободным лазером; иначе применяем активный инструмент
        if (activeToolRef.current === 3 || sceneRefs.current.lockedTarget !== null) {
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
        lastX = e.clientX;
        sceneRefs.current.pointerTurnPulse = clamp(
          sceneRefs.current.pointerTurnPulse - dx * 0.045,
          -2.4,
          2.4,
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 2) rightDragging = false;
      if (e.button === 0) sceneRefs.current.leftMouseHeld = false;
    };

    const onPointerLeave = () => {
      sceneRefs.current.pointerScreen.inside = false;
      sceneRefs.current.leftMouseHeld = false;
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

    // Начальная позиция корабля и камеры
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

      // 1. Сбор ввода: WASD (вперёд/назад/стрейф), Space (вверх), Z (вниз), Shift (форсаж), стрелки/Q/C/ПКМ (поворот)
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

      // Мягкий авто-доворот курса к краям экрана при движении с зажатым W (чтобы легко маневрировать одной рукой)
      const edgeSteer =
        ref.pointerScreen.inside && Math.abs(ref.pointerNdc.x) > 0.62 && throttle > 0
          ? -(ref.pointerNdc.x - Math.sign(ref.pointerNdc.x) * 0.62) * 1.15
          : 0;

      const combinedTurn = clamp(turn + ref.pointerTurnPulse + edgeSteer, -1.8, 1.8);
      ref.pointerTurnPulse *= Math.exp(-12 * dt);
      if (Math.abs(ref.pointerTurnPulse) < 0.005) ref.pointerTurnPulse = 0;

      // Форсаж (Shift) с расходом и регенерацией полоски энергии ускорителей
      const wantsBoost =
        (keys.has('ShiftLeft') || keys.has('ShiftRight')) &&
        (Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05) &&
        !isDescendingRef.current;
      const isBoosting = wantsBoost && ref.boostEnergy > 4;
      if (isBoosting) {
        ref.boostEnergy = Math.max(0, ref.boostEnergy - bSpec.boostDrainPerSec * dt);
      } else {
        ref.boostEnergy = Math.min(
          bSpec.maxBoostEnergy,
          ref.boostEnergy + bSpec.boostRegenPerSec * dt,
        );
      }

      // Линейная скорость переводится в угловую через радиус сферы — на малой луне быстрый облёт, на гиганте масштабный!
      const linearSpeed =
        prof.baseLinearSpeed * (0.85 + (shipStatsRef.current.speed / 220) * 0.65);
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

      // Крен при стрейфе и повороте + яркий след форсажа
      shipModel.rotation.z = THREE.MathUtils.damp(
        shipModel.rotation.z,
        -clamp(combinedTurn * 0.6 + strafe * 0.85, -1, 1) * 0.36,
        9,
        dt,
      );
      shipModel.rotation.x = THREE.MathUtils.damp(shipModel.rotation.x, throttle * 0.09, 8, dt);

      const thrustVisual = isBoosting
        ? 2.45
        : Math.abs(ref.flight.speed) > 0.02 || Math.abs(ref.flight.strafeSpeed) > 0.02
          ? 1.5
          : 0.72;
      animateShipThrusters(shipModel, elapsed, thrustVisual);

      if (ref.boostTrailMesh) {
        ref.boostTrailMesh.visible = isBoosting;
        if (isBoosting) {
          (ref.boostTrailMesh.material as THREE.MeshBasicMaterial).color.set(bSpec.trailColor);
          const flicker = 0.88 + Math.sin(elapsed * 38) * 0.22;
          ref.boostTrailMesh.scale.set(1.0, flicker * (1.1 + bSpec.level * 0.14), 1.0);
        }
      }

      // Камера позади и чуть выше корабля (динамически масштабируется под размер планеты)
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

      // 2a. Проверяем наведение на орбитальные корабли расы в космосе
      for (const eShip of ref.enemyShips) {
        if (!eShip.alive) continue;
        _tmpVec.set(eShip.pos.x, eShip.pos.y, eShip.pos.z);
        const toCenter = _tmpVec2.copy(_tmpVec).sub(_rayOrigin);
        const proj = toCenter.dot(_rayDir);
        if (proj > 1 && proj < lSpec.range) {
          const perpSq = toCenter.lengthSq() - proj * proj;
          if (perpSq <= 2.9 * 2.9 && proj < bestRayDist) {
            bestRayDist = proj;
            bestLock = {
              kind: 'ship',
              id: eShip.id,
              name: eShip.name,
              hp: Math.ceil(eShip.hp),
              maxHp: eShip.maxHp,
              pos: _tmpVec.clone(),
            };
          }
        }
      }

      // 2b. Проверяем наведение на наземные ПВО-турели и вражеские базы
      const propScale = curPlanet.sizeClass === 'giant' ? 1.55 : curPlanet.sizeClass === 'small' ? 0.88 : 1.1;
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
          const hitR = 2.9 * propScale;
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
      if (bestLock) {
        ref.currentAimPoint.copy(bestLock.pos);
      } else {
        const surfHits = raycaster.intersectObject(planetMesh, false);
        if (surfHits.length > 0 && surfHits[0].distance <= lSpec.range) {
          ref.currentAimPoint.copy(surfHits[0].point);
        } else {
          ref.currentAimPoint.copy(_rayOrigin).addScaledVector(_rayDir, lSpec.range * 0.85);
        }
      }

      // Непрерывный огонь лазером при удержании ЛКМ (если выбран лазер [3])
      if (ref.fireCooldown > 0) ref.fireCooldown = Math.max(0, ref.fireCooldown - dt);
      if (ref.leftMouseHeld && activeToolRef.current === 3 && ref.fireCooldown <= 0) {
        fireLaserRef.current();
      }

      if (ref.laserVisualTimer > 0) {
        ref.laserVisualTimer -= dt;
        if (ref.laserVisualTimer <= 0 && ref.laserBeamMesh) {
          ref.laserBeamMesh.visible = false;
        }
      }

      // 3. ШАГ ОРБИТАЛЬНЫХ КОРАБЛЕЙ РАСЫ (всегда на высоте игрока ПЕРЕД камерой!)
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
          }
        }
        for (const [id, mesh] of ref.enemyMeshes.entries()) {
          if (!aliveIds.has(id)) {
            enemyShipsGroup.remove(mesh);
            disposeObject3D(mesh);
            ref.enemyMeshes.delete(id);
          }
        }
      }

      // 4. ОГОНЬ ПВО С ПОВЕРХНОСТИ (снизу вверх по кораблю игрока при войне!)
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
        // Выбирает ближайшие 2 башни в радиусе огня ПВО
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

      // 5. СИМУЛЯЦИЯ СНАРЯДОВ И ПОПАДАНИЙ (лазеры игрока, орбитальные враги, ПВО снизу)
      const survivingProjectiles: CombatProjectile[] = [];
      const activeProjIds = new Set<string>();

      for (const proj of ref.projectiles) {
        const prevPos = proj.pos;
        const nextPos = {
          x: prevPos.x + proj.vel.x * dt,
          y: prevPos.y + proj.vel.y * dt,
          z: prevPos.z + proj.vel.z * dt,
        };
        const nextTtl = proj.ttl - dt;
        if (nextTtl <= 0) continue;

        let consumed = false;

        if (proj.from === 'player') {
          // 5a. Попадание по орбитальному кораблю расы
          for (const eShip of ref.enemyShips) {
            if (!eShip.alive) continue;
            if (segmentHitsSphere(prevPos, nextPos, eShip.pos, 2.2 + proj.radius)) {
              consumed = true;
              eShip.hp -= proj.damage;
              if (eShip.factionId && !isHostileRef.current) {
                callbacksRef.current.onTriggerRaceWar(eShip.factionId);
              }
              if (eShip.hp <= 0) {
                eShip.alive = false;
                const aliveLeft = ref.enemyShips.filter((s) => s.alive).length;
                setOrbitalShipsAlive(aliveLeft);
                const reward = eShip.factionId === 'kron' ? 280 : 190;
                callbacksRef.current.onAddMoney(reward);
                callbacksRef.current.onAddResource(curPlanet.resourceType, 2);
                callbacksRef.current.onGrantShipXp(70, 12);
                callbacksRef.current.onNotify(
                  `Сбит «${eShip.name}»! (+${reward} Денег, +2 ${RESOURCE_META[curPlanet.resourceType].shortName}, +70 XP)`,
                );
              }
              break;
            }
          }

          // 5b. Попадание по наземным ПВО-турелям
          if (!consumed) {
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
                  callbacksRef.current.onAddMoney(150);
                  callbacksRef.current.onAddResource(curPlanet.resourceType, 1);
                  callbacksRef.current.onGrantShipXp(55, 10);
                  callbacksRef.current.onNotify(
                    `Уничтожена «${ent.name}»! (+150 Денег, +1 ${RESOURCE_META[curPlanet.resourceType].shortName})`,
                  );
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

          // 5c. Попадание по вражеской базе на поверхности
          if (!consumed) {
            for (const poi of curPlanet.pois) {
              if (poi.cleared || poi.kind !== 'enemy_base') continue;
              const bPos = latLonToVector3(poi.lat, poi.lon, prof.flightRadius + 0.9 * propScale);
              if (
                segmentHitsSphere(
                  prevPos,
                  nextPos,
                  { x: bPos.x, y: bPos.y, z: bPos.z },
                  2.4 * propScale + proj.radius,
                )
              ) {
                consumed = true;
                if (curPlanet.factionId && !isHostileRef.current) {
                  callbacksRef.current.onTriggerRaceWar(curPlanet.factionId);
                }
                const rem = poi.hp - proj.damage;
                if (rem <= 0) {
                  callbacksRef.current.onAddMoney(340);
                  callbacksRef.current.onAddResource(curPlanet.resourceType, 3);
                  callbacksRef.current.onGrantShipXp(110, 25);
                  callbacksRef.current.onNotify(
                    `База «${poi.name}» подавлена! (+340 Денег, +3 ${RESOURCE_META[curPlanet.resourceType].shortName}, +25 очк. сборки)`,
                  );
                }
                callbacksRef.current.onUpdatePlanet((prev) => ({
                  ...prev,
                  pois: prev.pois.map((x) =>
                    x.id === poi.id ? { ...x, hp: Math.max(0, rem), cleared: rem <= 0 } : x,
                  ),
                }));
                break;
              }
            }
          }

          // Столкновение снаряда со сферой планеты
          if (!consumed && Math.hypot(nextPos.x, nextPos.y, nextPos.z) <= prof.flightRadius - 0.1) {
            consumed = true;
          }
        } else {
          // Снаряд вражеского корабля или ПВО летит в игрока
          if (
            segmentHitsSphere(
              prevPos,
              nextPos,
              { x: _shipPos.x, y: _shipPos.y, z: _shipPos.z },
              1.65 + proj.radius,
            )
          ) {
            consumed = true;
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
          const updatedProj: CombatProjectile = { ...proj, pos: nextPos, ttl: nextTtl };
          survivingProjectiles.push(updatedProj);
          activeProjIds.add(updatedProj.id);

          let pMesh = ref.projectileMeshes.get(updatedProj.id);
          if (!pMesh) {
            pMesh = new THREE.Mesh(
              sharedBoltGeo,
              new THREE.MeshBasicMaterial({ color: updatedProj.color }),
            );
            const s = updatedProj.from === 'player' ? 0.9 : 1.25;
            pMesh.scale.setScalar(s);
            projectilesGroup.add(pMesh);
            ref.projectileMeshes.set(updatedProj.id, pMesh);
          }
          pMesh.position.set(nextPos.x, nextPos.y, nextPos.z);
        }
      }

      ref.projectiles = survivingProjectiles;
      for (const [id, mesh] of ref.projectileMeshes.entries()) {
        if (!activeProjIds.has(id)) {
          projectilesGroup.remove(mesh);
          (mesh.material as THREE.Material).dispose();
          ref.projectileMeshes.delete(id);
        }
      }

      // 6. Регенерация энергощита вне боя (через 4.5с) и периодическая синхронизация HUD
      const prevShield = ref.vitals.shield;
      ref.vitals = tickPlayerVitalsRegen(ref.vitals, dt);
      ref.vitalsSyncTimer += dt;
      if (ref.vitalsSyncTimer >= 0.4 && Math.abs(ref.vitals.shield - prevShield) > 0.01) {
        ref.vitalsSyncTimer = 0;
        callbacksRef.current.onSyncShipVitals(ref.vitals.hullHp, ref.vitals.shield);
      }

      // Луч инструмента / высадки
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

      // Обновляем React HUD (высота, форсаж, позиция прицела/захвата цели) ~20 раз/с без лишних ререндеров
      ref.hudSyncTimer += dt;
      if (ref.hudSyncTimer >= 0.05) {
        ref.hudSyncTimer = 0;
        const nextAltPct = Math.round(
          ((ref.flight.altitude - prof.minAlt) / Math.max(0.1, prof.maxAlt - prof.minAlt)) * 100,
        );
        const nextBoostPct = Math.round(
          (ref.boostEnergy / Math.max(1, bSpec.maxBoostEnergy)) * 100,
        );
        setAltitudePct(nextAltPct);
        setBoostPct(nextBoostPct);
        setIsBoostingHud(isBoosting);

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
                hostile: isHostileRef.current || lk.kind !== 'ship',
              }
            : null,
        });
      }

      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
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
      sharedBoltGeo.dispose();
      initTex.dispose();
      disposeObject3D(scene);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planet.id]);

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

  const biomeMeta = BIOME_META[planet.biome];
  const questMeta = QUEST_META[planet.questType];
  const ownerMeta = OWNER_META[planet.owner];
  const resMeta = RESOURCE_META[planet.resourceType];
  const sizeMeta = PLANET_SIZE_META[planet.sizeClass];
  const raceDef = planet.factionId ? FACTION_CATALOG[planet.factionId] : null;
  const raceRelation = planet.factionId ? factionRelations[planet.factionId] ?? 'neutral' : null;
  const prodRate =
    planet.owner === 'player'
      ? getColonyProductionRatePerMin(planet.sizeClass, planet.tScore, planet.colonyCount)
      : 0;
  const harvestableWhole = Math.floor(planet.storedResources || 0);

  const tools: {
    id: PlanetToolId;
    label: string;
    short: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 1, label: 'Сканер планеты', short: 'Сканер', icon: Radar },
    { id: 2, label: 'Луч захвата / Сбор', short: 'Захват', icon: Magnet },
    { id: 3, label: `Лазер Ур.${tech.laserLevel}`, short: 'Лазер', badge: `М${tech.laserLevel}`, icon: Crosshair },
    { id: 4, label: 'Температура (−1 заряд)', short: 'Темп.', badge: `${inventory.terraCharges}`, icon: Thermometer },
    { id: 5, label: 'Атмосфера (−1 заряд)', short: 'Атмосф.', badge: `${inventory.terraCharges}`, icon: Wind },
    { id: 6, label: 'Высадить из трюма', short: 'Высадка', icon: Sprout },
    { id: 7, label: 'Основать колонию (−1 набор)', short: 'Колония', badge: `${inventory.colonyKits}`, icon: Building2 },
  ];

  const dotX = 64 + clamp(planet.temperature, -1, 1) * 50;
  const dotY = 64 - clamp(planet.atmosphere, -1, 1) * 50;

  const cargoCount = useMemo(() => cargo.reduce((acc, item) => acc + item.count, 0), [cargo]);
  const hullPct = Math.min(100, Math.round((shipHullHp / Math.max(1, shipStats.shield)) * 100));
  const shieldPct = Math.min(100, Math.round((shipShield / Math.max(1, shipStats.shield)) * 100));

  const tempLabel =
    Math.abs(planet.temperature) <= 0.28
      ? 'Норма'
      : planet.temperature > 0.28
        ? 'Жарко'
        : 'Холодно';
  const atmoLabel =
    Math.abs(planet.atmosphere) <= 0.28
      ? 'Норма'
      : planet.atmosphere > 0.28
        ? 'Плотная'
        : 'Разреж.';

  const activeTurretsCount = planet.surfaceEntities.filter(
    (e) => !e.collected && e.kind === 'turret',
  ).length;
  const activeBasesCount = planet.pois.filter(
    (p) => !p.cleared && p.kind === 'enemy_base',
  ).length;

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="planet-flight-canvas"
        className="w-full h-full cursor-none"
      />

      {/* Свободный 3D-прицел под курсором + индикатор захвата цели и HP врага */}
      {reticle.visible && (
        <div
          data-testid="free-aim-reticle"
          className="pointer-events-none fixed z-30"
          style={{
            left: `${reticle.x}px`,
            top: `${reticle.y}px`,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <div className="relative flex flex-col items-center">
            <svg
              width={reticle.lock ? 46 : 30}
              height={reticle.lock ? 46 : 30}
              viewBox="0 0 46 46"
              aria-hidden="true"
            >
              {reticle.lock ? (
                <>
                  <path
                    d="M6 14 V6 H14 M32 6 H40 V14 M40 32 V40 H32 M14 40 H6 V32"
                    fill="none"
                    stroke="#FF595E"
                    strokeWidth="2.4"
                  />
                  <circle cx="23" cy="23" r="4.5" fill="none" stroke="#F5C242" strokeWidth="1.6" />
                  <circle cx="23" cy="23" r="1.6" fill="#FF595E" />
                </>
              ) : (
                <>
                  <circle
                    cx="23"
                    cy="23"
                    r="10"
                    fill="none"
                    stroke={activeTool === 3 ? laserSpec.beamColor : '#48BFE3'}
                    strokeWidth="1.6"
                    strokeOpacity="0.85"
                  />
                  <line x1="23" y1="7" x2="23" y2="14" stroke="#EAF4FA" strokeWidth="1.4" />
                  <line x1="23" y1="32" x2="23" y2="39" stroke="#EAF4FA" strokeWidth="1.4" />
                  <line x1="7" y1="23" x2="14" y2="23" stroke="#EAF4FA" strokeWidth="1.4" />
                  <line x1="32" y1="23" x2="39" y2="23" stroke="#EAF4FA" strokeWidth="1.4" />
                  <circle cx="23" cy="23" r="1.8" fill="#F5C242" />
                </>
              )}
            </svg>

            {reticle.lock && (
              <div className="mt-1 px-2 py-1 rounded-lg bg-[#121D27]/95 border border-[#FF595E] min-w-[138px] shadow-lg">
                <div className="text-[10px] font-display font-bold text-[#FF9496] truncate text-center">
                  {reticle.lock.name}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#2A1518] overflow-hidden mt-1">
                  <div
                    className="h-full bg-[#FF595E]"
                    style={{
                      width: `${Math.max(4, Math.round((reticle.lock.hp / Math.max(1, reticle.lock.maxHp)) * 100))}%`,
                    }}
                  />
                </div>
                <div className="text-[9px] hud-num text-[#EAF4FA] text-center mt-0.5">
                  HP {reticle.lock.hp}/{reticle.lock.maxHp}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Левая верхняя карточка планеты, сканера, орбитального боя и склада */}
      <div className="pointer-events-none fixed left-4 top-[76px] z-20 flex flex-col gap-2 w-[286px]">
        <div className="pointer-events-auto hud-panel rounded-2xl p-3.5 space-y-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div
                className="text-[11px] font-semibold truncate"
                style={{ color: raceDef ? raceDef.color : ownerMeta.color }}
              >
                {raceDef ? raceDef.name : ownerMeta.label} · T{planet.tScore}
              </div>
              <button
                type="button"
                onClick={() => {
                  spaceAudio.playClick();
                  onOpenGalaxy();
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1A3042] hover:bg-[#244259] border border-[#48BFE3]/50 text-[11px] font-semibold text-[#EAF4FA] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#48BFE3]" />
                <span>Галактика</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base text-[#EAF4FA] leading-tight truncate">
                {planet.name}
              </h2>
              <span
                className="text-[10px] font-display font-bold px-1.5 py-0.5 rounded border shrink-0"
                style={{
                  color: sizeMeta.badgeColor,
                  borderColor: `${sizeMeta.badgeColor}66`,
                  backgroundColor: `${sizeMeta.badgeColor}18`,
                }}
              >
                {sizeMeta.shortLabel}
              </span>
            </div>
          </div>

          <div className="text-xs text-[#A5C0D4] space-y-1 border-t border-[#48BFE3]/20 pt-2">
            <div className="flex justify-between">
              <span className="text-[#7E9DB3]">Биом:</span>
              <span className="text-[#EAF4FA] font-medium">{biomeMeta.label}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#7E9DB3]">Ресурс планеты:</span>
              <span
                className="font-semibold flex items-center gap-1"
                style={{ color: resMeta.color }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: resMeta.color }}
                />
                {resMeta.name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#7E9DB3]">Квест высадки:</span>
              <span className="text-[#F5C242] font-medium text-right">
                {planet.scanned ? questMeta.label : 'Нужен скан [1]'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#7E9DB3]">Сложность / Трюм:</span>
              <span className="hud-num text-[#EAF4FA]">
                ★{planet.difficulty} · {cargoCount}/{shipStats.cargoCapacity}
              </span>
            </div>
          </div>

          {/* Боевой радар (на планетах рас или при наличии турелей) */}
          {(raceDef || activeTurretsCount > 0 || orbitalShipsAlive > 0) && (
            <div
              className={`rounded-xl p-2 border text-[11px] space-y-1 ${
                isHostileNow
                  ? 'bg-[#2C171B] border-[#FF595E]/60'
                  : 'bg-[#122230] border-[#48BFE3]/35'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className="font-display font-bold"
                  style={{
                    color: raceRelation ? getRelationColor(raceRelation) : '#F5C242',
                  }}
                >
                  {raceRelation ? `Раса: ${getRelationLabel(raceRelation)}` : 'Оборона сектора'}
                </span>
                <span className="hud-num text-[#EAF4FA]">
                  Флот: {orbitalShipsAlive} · ПВО: {activeTurretsCount + activeBasesCount}
                </span>
              </div>
              {raceDef && (
                <button
                  type="button"
                  data-testid="flight-diplomacy-btn"
                  onClick={() => {
                    spaceAudio.playClick();
                    onOpenDiplomacy(planet.factionId ?? null);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#1A3448] hover:bg-[#234864] border border-[#48BFE3]/50 text-[#EAF4FA] font-display font-semibold text-[11px] cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#48BFE3]" />
                  <span>[T] Связь с расой ({raceDef.shortName})</span>
                </button>
              )}
            </div>
          )}

          {/* Склад добывающей колонии игрока + [E] Собрать ресурсы */}
          {planet.owner === 'player' && planet.colonyCount > 0 && (
            <div className="rounded-xl bg-[#122629] border border-[#54B878]/50 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-display font-semibold text-[#89F0B0]">
                  Склад колонии ({planet.colonyCount})
                </span>
                <span className="hud-num font-bold text-[#EAF4FA]">
                  {Math.floor(planet.storedResources)} / {planet.storageCap}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#0A161A] overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.round(((planet.storedResources || 0) / Math.max(1, planet.storageCap)) * 100))}%`,
                    backgroundColor: resMeta.color,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#8DAAC0]">
                <span>Добыча: +{prodRate}/мин</span>
                <button
                  type="button"
                  data-testid="harvest-planet-btn"
                  disabled={harvestableWhole <= 0}
                  onClick={() => {
                    spaceAudio.playBeam();
                    onHarvestPlanet();
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#246646] hover:bg-[#2F845A] disabled:opacity-40 text-white font-display font-bold text-[10px] cursor-pointer"
                >
                  <PackageCheck className="w-3 h-3" />
                  <span>[E] Собрать ({harvestableWhole})</span>
                </button>
              </div>
            </div>
          )}

          {/* Полоски Щита, Корпуса и Форсажа (Shift) + Высота (Space / Z) */}
          <div className="space-y-1.5 pt-1 border-t border-[#48BFE3]/20">
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div>
                <div className="flex justify-between text-[#8ECAE6] hud-num">
                  <span className="flex items-center gap-1">
                    <Shield className="w-3 h-3" /> Щит
                  </span>
                  <span>
                    {Math.round(shipShield)}/{shipStats.shield}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#0C1822] overflow-hidden mt-0.5">
                  <div className="h-full bg-[#48BFE3] transition-all" style={{ width: `${shieldPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[#54B878] hud-num">
                  <span className="flex items-center gap-1">
                    <Wrench className="w-3 h-3" /> Корпус
                  </span>
                  <span>
                    {Math.round(shipHullHp)}/{shipStats.shield}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#0C1822] overflow-hidden mt-0.5">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${hullPct}%`,
                      backgroundColor: hullPct < 35 ? '#FF595E' : '#54B878',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Полоска форсажа Shift */}
            <div>
              <div className="flex justify-between text-[10px] hud-num">
                <span className="flex items-center gap-1 text-[#F5C242]">
                  <Flame className="w-3 h-3" />
                  Форсаж [Shift] Ур.{tech.boosterLevel}
                </span>
                <span className={isBoostingHud ? 'text-[#FF9F43] font-bold' : 'text-[#8DAAC0]'}>
                  {boostPct}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#0C1822] overflow-hidden mt-0.5">
                <div
                  className="h-full transition-all"
                  style={{ width: `${boostPct}%`, backgroundColor: boosterSpec.trailColor }}
                />
              </div>
            </div>

            {/* Высота орбиты (Space вверх / Z вниз) */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-[#8DAAC0] hud-num">
                Высота {altitudePct}% (Space ↑ · Z ↓)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Снизить высоту"
                  onClick={() => adjustAltitude(-1.8)}
                  className="p-1 rounded-md bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Набрать высоту"
                  onClick={() => adjustAltitude(1.8)}
                  className="p-1 rounded-md bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Правая панель терраформинга с круговой мишенью Spore */}
      <aside className="fixed right-4 top-[76px] z-20 w-[238px] hud-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display font-bold text-xs uppercase tracking-wide text-[#8ECAE6]">
            Терраформинг
          </span>
          <span className="hud-num font-extrabold text-sm px-2 py-0.5 rounded-md bg-[#12202C] text-[#54B878] border border-[#54B878]/50">
            T{planet.tScore}
          </span>
        </div>

        <div className="flex justify-center">
          <svg
            viewBox="0 0 128 128"
            className="w-[122px] h-[122px]"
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
          <div className="bg-[#12202C] rounded-lg px-2 py-1 text-center">
            <div className="text-[#7E9DB3]">Флора</div>
            <div className="hud-num font-bold text-[#54B878]">{planet.floraSlots}/3</div>
          </div>
          <div className="bg-[#12202C] rounded-lg px-2 py-1 text-center">
            <div className="text-[#7E9DB3]">Фауна</div>
            <div className="hud-num font-bold text-[#F5C242]">{planet.creatureSlots}/3</div>
          </div>
        </div>

        {(activeTool === 4 || activeTool === 5) && (
          <div className="flex gap-1 pt-1 border-t border-[#48BFE3]/20">
            {activeTool === 4 ? (
              <>
                <button
                  type="button"
                  onClick={() => setTempDir(1)}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    tempDir > 0 ? 'bg-[#E87A30] text-white' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Нагрев +
                </button>
                <button
                  type="button"
                  onClick={() => setTempDir(-1)}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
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
                  className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    atmoDir > 0 ? 'bg-[#54B878] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Уплотн. +
                </button>
                <button
                  type="button"
                  onClick={() => setAtmoDir(-1)}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    atmoDir < 0 ? 'bg-[#48BFE3] text-[#0B1722]' : 'bg-[#152634] text-[#9AB6CA]'
                  }`}
                >
                  Разреж. −
                </button>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            spaceAudio.playClick();
            onOpenShop();
          }}
          className="w-full py-1.5 rounded-xl bg-[#192F41] hover:bg-[#23415A] border border-[#48BFE3]/40 text-[11px] font-display font-semibold text-[#8ECAE6] cursor-pointer"
        >
          Заряды: {inventory.terraCharges} · Колонии: {inventory.colonyKits} · Магазин
        </button>

        {/* Главная кнопка высадки / визита на Родную планету (мост с Игрой 2 — не ломать!) */}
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
                : 'Высадиться с отрядом (Этап 2)'}
          </span>
        </button>
      </aside>

      {/* Нижний компактный док инструментов 1–7 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-20 flex flex-col items-center gap-1.5 px-3">
        <div className="pointer-events-auto hud-panel rounded-2xl p-1.5 flex items-center gap-1 max-w-full overflow-x-auto">
          {tools.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={`${tool.label} [${tool.id}]`}
                onClick={() => {
                  setActiveTool(tool.id);
                  spaceAudio.playClick();
                }}
                className={`relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-display font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F5C242] text-[#0E1924] shadow-md'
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
                    className={`hud-num text-[9px] font-bold px-1 rounded ${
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
            onClick={executeActiveTool}
            className="ml-1 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-xs whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{activeTool === 3 ? 'Огонь (ЛКМ)' : 'Применить'}</span>
          </button>
        </div>

        <div className="text-[11px] text-[#8DAAC0] bg-[#0D1A26]/90 border border-[#48BFE3]/25 rounded-full px-3.5 py-0.5 text-center">
          WASD полёт и стрейф · Space ↑ / Z ↓ высота · Shift форсаж · Мышь/ЛКМ 3D-прицел и огонь · ПКМ поворот · [E] сбор · [T] связь
        </div>
      </div>
    </div>
  );
};
