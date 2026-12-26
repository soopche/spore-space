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
} from 'lucide-react';
import {
  CargoItem,
  PlanetData,
  ShipComputedStats,
  ShipConfig,
  clamp,
  computePlanetTScore,
} from '../core/spaceContract';
import { BIOME_META, OWNER_META, QUEST_META } from '../core/galaxyGenerator';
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
  credits: number;
  shipEnergy: number;
  cargo: CargoItem[];
  onUpdatePlanet: (updater: (prev: PlanetData) => PlanetData) => void;
  onAddCargo: (item: Omit<CargoItem, 'id' | 'count'>) => void;
  onConsumeCargo: (kind?: 'flora' | 'creature') => CargoItem | null;
  onSpendCredits: (amount: number) => boolean;
  onAddCredits: (amount: number) => void;
  onSpendEnergy: (amount: number) => void;
  onAddRelic: (name: string) => void;
  onGrantShipXp: (xp: number, bonusBuildPts?: number) => void;
  onOpenGalaxy: () => void;
  onTriggerStage2Landing: () => void;
  onNotify: (msg: string) => void;
}

const PLANET_RADIUS = 16;

// Переиспользуемые векторы для цикла рендера без GC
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

export const PlanetFlightScene: React.FC<PlanetFlightSceneProps> = ({
  planet,
  shipConfig,
  shipStats,
  credits,
  shipEnergy,
  cargo,
  onUpdatePlanet,
  onAddCargo,
  onConsumeCargo,
  onSpendCredits,
  onAddCredits,
  onSpendEnergy,
  onAddRelic,
  onGrantShipXp,
  onOpenGalaxy,
  onTriggerStage2Landing,
  onNotify,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeTool, setActiveTool] = useState<PlanetToolId>(1);
  const [tempDir, setTempDir] = useState<1 | -1>(1); // +1 нагрев, -1 охлаждение
  const [atmoDir, setAtmoDir] = useState<1 | -1>(1); // +1 уплотнение, -1 разрежение
  const [altitudePct, setAltitudePct] = useState<number>(40);
  const [isDescending, setIsDescending] = useState(false);

  const planetRef = useRef(planet);
  planetRef.current = planet;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const shipStatsRef = useRef(shipStats);
  shipStatsRef.current = shipStats;
  const isDescendingRef = useRef(isDescending);
  isDescendingRef.current = isDescending;

  // Ссылки на обновляемые объекты Three.js и векторное состояние полёта по сфере
  const sceneRefs = useRef<{
    planetMesh?: THREE.Mesh;
    atmoMesh?: THREE.Mesh;
    surfaceGroup?: THREE.Group;
    beamMesh?: THREE.Mesh;
    beamRing?: THREE.Mesh;
    laserLine?: THREE.Mesh;
    shipRoot?: THREE.Group;
    flight: SphericalFlightState;
    pointerTurnPulse: number;
    beamTimer: number;
    laserTimer: number;
    maxAniso: number;
    lastTextureKey: string;
  }>({
    flight: createInitialFlightState(0.22, 0.35, 5.2),
    pointerTurnPulse: 0,
    beamTimer: 0,
    laserTimer: 0,
    maxAniso: 4,
    lastTextureKey: '',
  });

  // Текущие координаты поверхности под кораблём (из векторной нормали)
  const getShipSurfaceCoords = () => normalToLatLon(sceneRefs.current.flight.normal);

  const triggerBeamVisual = (colorHex: string, duration = 0.45) => {
    const { beamMesh, beamRing } = sceneRefs.current;
    if (beamMesh) {
      const mat = beamMesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      beamMesh.visible = true;
    }
    if (beamRing) {
      const mat = beamRing.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      beamRing.visible = true;
    }
    sceneRefs.current.beamTimer = duration;
  };

  const executeActiveTool = useCallback(() => {
    const tool = activeToolRef.current;
    const p = planetRef.current;
    const stats = shipStatsRef.current;
    const { lat, lon } = getShipSurfaceCoords();

    if (tool === 1) {
      // Сканер
      spaceAudio.playScan();
      triggerBeamVisual('#48BFE3', 0.65);
      const isFirstScan = !p.scanned;
      onUpdatePlanet((prev) => ({ ...prev, scanned: true }));
      if (isFirstScan) {
        onGrantShipXp(75, 15);
      }
      const qMeta = QUEST_META[p.questType];
      onNotify(
        isFirstScan
          ? `Планета изучена (+75 XP, +15 очк. сборки): ${BIOME_META[p.biome].label}, квест — «${qMeta.label}»`
          : `Сканирование: ${BIOME_META[p.biome].label}, грав. ${p.gravity}g, квест — «${qMeta.label}»`,
      );
      return;
    }

    if (tool === 2) {
      // Луч захвата (поднимает ближайшее существо, растение или реликвию)
      const candidates = p.surfaceEntities.filter(
        (e) => !e.collected && e.kind !== 'turret',
      );
      if (candidates.length === 0) {
        onNotify('На поверхности не осталось доступных образцов для луча захвата.');
        return;
      }

      // Находим ближайший по угловому расстоянию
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
        onAddCredits(250);
        onGrantShipXp(90, 25);
        onNotify(`Реликвия «${best.name}» на борту! (+250 кр., +90 XP, +25 очк. сборки)`);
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

    if (tool === 3) {
      // Лазер корабля (огонь по турелям и вражеским базам)
      spaceAudio.playLaser();
      triggerBeamVisual('#FF6B35', 0.3);
      sceneRefs.current.laserTimer = 0.25;
      onSpendEnergy(5);

      const turrets = p.surfaceEntities.filter((e) => !e.collected && e.kind === 'turret');
      const hostilePois = p.pois.filter((poi) => !poi.cleared && poi.kind === 'enemy_base');

      if (turrets.length > 0) {
        const target = turrets[0];
        const dmg = Math.max(30, Math.round(stats.weaponPower * 1.15));
        const remaining = target.hp - dmg;
        if (remaining <= 0) {
          onAddCredits(140);
          onGrantShipXp(55, 10);
          onNotify(`Лазер уничтожил «${target.name}»! (+140 кр., +55 XP, +10 очк. сборки)`);
        } else {
          onNotify(`Попадание по «${target.name}»: осталось ${remaining}/${target.maxHp} HP.`);
        }
        onUpdatePlanet((prev) => ({
          ...prev,
          surfaceEntities: prev.surfaceEntities.map((e) =>
            e.id === target.id
              ? { ...e, hp: Math.max(0, remaining), collected: remaining <= 0 }
              : e,
          ),
        }));
      } else if (hostilePois.length > 0) {
        const base = hostilePois[0];
        const dmg = Math.max(35, stats.weaponPower);
        const rem = base.hp - dmg;
        if (rem <= 0) {
          onAddCredits(320);
          onGrantShipXp(110, 25);
          onNotify(`Оборона «${base.name}» подавлена! (+320 кр., +110 XP, +25 очк. сборки)`);
        } else {
          onNotify(`Удар по базе «${base.name}»: ${rem}/${base.maxHp} HP.`);
        }
        onUpdatePlanet((prev) => ({
          ...prev,
          pois: prev.pois.map((poi) =>
            poi.id === base.id
              ? { ...poi, hp: Math.max(0, rem), cleared: rem <= 0 }
              : poi,
          ),
        }));
      } else {
        onNotify('Лазерный залп по поверхности: вражеских турелей в секторе нет.');
      }
      return;
    }

    if (tool === 4) {
      // Терраформинг: Температура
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
            ? 'Тепловой луч: температура планеты повышена.'
            : 'Крио-луч: температура планеты снижена.',
        );
      }
      return;
    }

    if (tool === 5) {
      // Терраформинг: Атмосфера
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
            ? 'Атмосферный генератор: плотность атмосферы увеличена.'
            : 'Вакуумный насос: плотность атмосферы снижена.',
        );
      }
      return;
    }

    if (tool === 6) {
      // Высадить растение/существо из трюма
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
      // Основать колонию (на планете T1+)
      if (p.tScore < 1) {
        onNotify('Для основания колонии нужен био-уровень не ниже T1! Используйте терраформинг [4][5].');
        return;
      }
      const colonyCost = 500;
      if (!onSpendCredits(colonyCost)) {
        onNotify(`Недостаточно кредитов! Нужно ${colonyCost} кр.`);
        return;
      }
      spaceAudio.playVictory();
      triggerBeamVisual('#F5C242', 0.85);
      onGrantShipXp(120, 30);
      onUpdatePlanet((prev) => ({
        ...prev,
        owner: 'player',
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
      onNotify(`Колония основана на ${p.name}! (+120 XP кораблю, +30 очк. сборки)`);
    }
  }, [
    tempDir,
    atmoDir,
    onUpdatePlanet,
    onAddCargo,
    onConsumeCargo,
    onSpendCredits,
    onAddCredits,
    onSpendEnergy,
    onAddRelic,
    onGrantShipXp,
    onNotify,
  ]);

  const executeToolRef = useRef(executeActiveTool);
  executeToolRef.current = executeActiveTool;

  // Перестроение 3D-маркеров на поверхности сферы (POI, флора, существа, турели, колонии)
  const rebuildSurfaceProps = useCallback((group: THREE.Group, p: PlanetData) => {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }

    // POI объекты (руины, логово босса, вражеская база, колония)
    for (const poi of p.pois) {
      const poiGroup = new THREE.Group();
      if (poi.kind === 'colony') {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 1.15, 0.4, 14),
          new THREE.MeshStandardMaterial({ color: '#334E68', roughness: 0.45, metalness: 0.5 }),
        );
        base.position.y = 0.2;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.78, 14, 10),
          new THREE.MeshStandardMaterial({
            color: '#54B878',
            emissive: '#1D6B42',
            emissiveIntensity: 0.35,
            roughness: 0.3,
          }),
        );
        dome.scale.set(1, 0.72, 1);
        dome.position.y = 0.45;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.15, 0.08, 8, 20),
          new THREE.MeshBasicMaterial({ color: '#48BFE3' }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.14;
        poiGroup.add(base, dome, ring);
      } else if (poi.kind === 'enemy_base') {
        const fort = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 1.25, 0.9, 8),
          new THREE.MeshStandardMaterial({ color: '#3A282B', roughness: 0.55, metalness: 0.6 }),
        );
        fort.position.y = 0.45;
        const spire = new THREE.Mesh(
          new THREE.ConeGeometry(0.45, 1.2, 8),
          new THREE.MeshStandardMaterial({
            color: poi.cleared ? '#54B878' : '#E87A30',
            emissive: poi.cleared ? '#235937' : '#A83A12',
            emissiveIntensity: 0.5,
          }),
        );
        spire.position.y = 1.25;
        poiGroup.add(fort, spire);
      } else if (poi.kind === 'boss_lair') {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.9, 0),
          new THREE.MeshStandardMaterial({ color: '#4A3B52', roughness: 0.8 }),
        );
        rock.position.y = 0.45;
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshBasicMaterial({ color: poi.cleared ? '#54B878' : '#FF595E' }),
        );
        beacon.position.y = 1.55;
        poiGroup.add(rock, beacon);
      } else {
        // Древние руины (арка из 2 обелисков + перемычка + золотой маркер)
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#C5B084', roughness: 0.75 });
        for (const side of [-0.48, 0.48]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.25, 0.26), stoneMat);
          pillar.position.set(side, 0.62, 0);
          poiGroup.add(pillar);
        }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.24, 0.34), stoneMat);
        lintel.position.y = 1.32;
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.28, 0),
          new THREE.MeshBasicMaterial({ color: '#F5C242' }),
        );
        orb.position.y = 1.85;
        poiGroup.add(lintel, orb);
      }

      const pt = latLonToVector3(poi.lat, poi.lon, PLANET_RADIUS - 0.08);
      alignObjectToSphereNormal(poiGroup, pt);
      group.add(poiGroup);
    }

    // Существа, флора, реликвии, турели
    for (const ent of p.surfaceEntities) {
      if (ent.collected) continue;
      const eGroup = new THREE.Group();
      if (ent.kind === 'flora') {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.16, 0.65, 8),
          new THREE.MeshStandardMaterial({ color: '#7D5A3F', roughness: 0.85 }),
        );
        trunk.position.y = 0.32;
        const top = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 10, 8),
          new THREE.MeshStandardMaterial({ color: ent.color, roughness: 0.7 }),
        );
        top.position.y = 0.82;
        eGroup.add(trunk, top);
      } else if (ent.kind === 'creature') {
        const body = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 10, 8),
          new THREE.MeshStandardMaterial({ color: ent.color, roughness: 0.55 }),
        );
        body.position.y = 0.35;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 8),
          new THREE.MeshStandardMaterial({ color: '#F5C242', roughness: 0.5 }),
        );
        head.position.set(0, 0.66, 0.12);
        eGroup.add(body, head);
      } else if (ent.kind === 'relic') {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.36, 0),
          new THREE.MeshBasicMaterial({ color: '#F5C242' }),
        );
        crystal.position.y = 0.55;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.45, 0.05, 8, 16),
          new THREE.MeshBasicMaterial({ color: '#48BFE3' }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.25;
        eGroup.add(crystal, halo);
      } else if (ent.kind === 'turret') {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.5, 0.42, 10),
          new THREE.MeshStandardMaterial({ color: '#394B5C', metalness: 0.6, roughness: 0.4 }),
        );
        base.position.y = 0.21;
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 10, 8),
          new THREE.MeshBasicMaterial({ color: '#FF6B35' }),
        );
        core.position.y = 0.55;
        eGroup.add(base, core);
      }

      const pt = latLonToVector3(ent.lat, ent.lon, PLANET_RADIUS - 0.05);
      alignObjectToSphereNormal(eGroup, pt);
      group.add(eGroup);
    }
  }, []);

  // Инициализация WebGL-сцены полёта над планетой-сферой
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#09131E');

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      400,
    );

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);
    sceneRefs.current.maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Космическое освещение: мягкое, яркое, подчёркивающее форму сферы
    scene.add(new THREE.HemisphereLight('#B8E5FF', '#1F3448', 1.05));
    const starLight = new THREE.DirectionalLight('#FFF1D0', 2.0);
    starLight.position.set(42, 30, 38);
    scene.add(starLight);
    const rimLight = new THREE.DirectionalLight('#48BFE3', 0.75);
    rimLight.position.set(-36, -15, -30);
    scene.add(rimLight);

    // Звёздное небо через THREE.Points + далёкая луна как на концепте 4
    scene.add(createStarfieldPoints(1300, 95, 220));
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 20, 16),
      new THREE.MeshStandardMaterial({ color: '#7D92A4', roughness: 0.85 }),
    );
    moon.position.set(-34, 24, -46);
    scene.add(moon);

    // Сфера планеты
    const initialPlanet = planetRef.current;
    const initTex = createPlanetCanvasTexture(initialPlanet, 512, 256, sceneRefs.current.maxAniso);
    sceneRefs.current.lastTextureKey = `${initialPlanet.id}_${initialPlanet.tScore}_${Math.round(initialPlanet.temperature * 4)}`;

    const planetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: initTex,
      roughness: 0.82,
      metalness: 0.04,
    });
    const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 44, 32), planetMat);
    scene.add(planetMesh);
    sceneRefs.current.planetMesh = planetMesh;

    // Мягкая светящаяся атмосфера вокруг сферы (Френель-свечение горизонта)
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
          float rim = pow(clamp(0.75 - dot(vNormal, vViewDir), 0.0, 1.0), 2.4);
          gl_FragColor = vec4(uColor, rim * uIntensity);
        }
      `,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_RADIUS * 1.09, 36, 26),
      atmoMat,
    );
    scene.add(atmoMesh);
    sceneRefs.current.atmoMesh = atmoMesh;

    // Кольца планеты (если есть)
    if (initialPlanet.hasRings) {
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(PLANET_RADIUS * 1.38, PLANET_RADIUS * 1.85, 48),
        new THREE.MeshBasicMaterial({
          color: initialPlanet.ringColor,
          transparent: true,
          opacity: 0.35,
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

    // Корабль игрока
    const shipRoot = new THREE.Group();
    const shipModel = buildSpaceshipMesh(shipConfig);
    shipModel.scale.setScalar(0.55);
    shipRoot.add(shipModel);
    scene.add(shipRoot);
    sceneRefs.current.shipRoot = shipRoot;

    // Световой конус луча захвата / терраформинга / высадки под кораблём (как на концепте 4!)
    const beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 1.35, 1, 18, 1, true),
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
      new THREE.RingGeometry(0.95, 1.45, 24),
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

    // Сброс стартового состояния полёта для выбранной планеты
    sceneRefs.current.flight = createInitialFlightState(0.22, 0.35, 5.2);
    sceneRefs.current.pointerTurnPulse = 0;

    // Управление клавиатурой (WASD / стрелки / русская раскладка ЦФЫВ, Q/E высота, 1-7 инструменты, Space действие)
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
      if (lower === 'q' || lower === 'й') keys.add('KeyQ');
      if (lower === 'e' || lower === 'у') keys.add('KeyE');

      if (e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) as PlanetToolId;
        setActiveTool(idx);
        spaceAudio.playClick();
      } else if (e.code === 'Space') {
        executeToolRef.current();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      const lower = e.key.toLowerCase();
      if (lower === 'w' || lower === 'ц') keys.delete('KeyW');
      if (lower === 's' || lower === 'ы') keys.delete('KeyS');
      if (lower === 'a' || lower === 'ф') keys.delete('KeyA');
      if (lower === 'd' || lower === 'в') keys.delete('KeyD');
      if (lower === 'q' || lower === 'й') keys.delete('KeyQ');
      if (lower === 'e' || lower === 'у') keys.delete('KeyE');
    };
    const onBlur = () => keys.clear();
    const onVisibilityChange = () => {
      if (document.hidden) keys.clear();
    };

    // Перетаскивание мышью плавно поворачивает курс корабля; колесо регулирует высоту; клик активирует инструмент
    let dragging = false;
    let movedDist = 0;
    let lastX = 0;
    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      dragging = true;
      movedDist = 0;
      lastX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      movedDist += Math.abs(dx);
      // Поворот вправо (dx > 0) = отрицательный импульс turn вокруг нормали
      sceneRefs.current.pointerTurnPulse = clamp(
        sceneRefs.current.pointerTurnPulse - dx * 0.045,
        -2.5,
        2.5,
      );
    };
    const onPointerUp = () => {
      if (dragging && movedDist < 6) {
        executeToolRef.current();
      }
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const nextAlt = clamp(sceneRefs.current.flight.altitude + e.deltaY * 0.004, 2.6, 9.5);
      sceneRefs.current.flight = { ...sceneRefs.current.flight, altitude: nextAlt };
      setAltitudePct(Math.round(((nextAlt - 2.6) / (9.5 - 2.6)) * 100));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    dom.addEventListener('pointerdown', onPointerDown);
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

    // Начальная позиция корабля и камеры строго по ортонормированному базису (normal, forward)
    const f0 = sceneRefs.current.flight;
    _up.set(f0.normal.x, f0.normal.y, f0.normal.z);
    _forward.set(f0.forward.x, f0.forward.y, f0.forward.z);
    _shipPos.copy(_up).multiplyScalar(PLANET_RADIUS + f0.altitude);
    camera.position
      .copy(_shipPos)
      .addScaledVector(_up, 5.2)
      .addScaledVector(_forward, -10.5);
    camera.up.copy(_up);
    camera.lookAt(_shipPos);

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      const ref = sceneRefs.current;

      let throttle = 0;
      let turn = 0;
      let altDelta = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 0.72;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) turn += 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) turn -= 1;
      if (keys.has('KeyQ')) altDelta -= 1;
      if (keys.has('KeyE')) altDelta += 1;

      // Добавляем импульс от перетаскивания мышью и затухаем его
      const combinedTurn = clamp(turn + ref.pointerTurnPulse, -1.6, 1.6);
      ref.pointerTurnPulse *= Math.exp(-12 * dt);
      if (Math.abs(ref.pointerTurnPulse) < 0.005) ref.pointerTurnPulse = 0;

      // Стабильная угловая скорость: всегда плавный и предсказуемый полёт строго по курсу носа!
      const maxAngularSpeed = 0.28 + (shipStatsRef.current.speed / 220) * 0.44;
      const maxTurnSpeed = 2.15;

      ref.flight = stepSphericalFlight(ref.flight, {
        throttle: isDescendingRef.current ? 0 : throttle,
        turn: isDescendingRef.current ? 0 : combinedTurn,
        altDelta: isDescendingRef.current ? -1.4 : altDelta,
        maxAngularSpeed,
        maxTurnSpeed,
        dt,
      });

      const displayAlt = isDescendingRef.current
        ? Math.max(1.2, ref.flight.altitude)
        : ref.flight.altitude + Math.sin(elapsed * 2.1) * 0.1;

      _up.set(ref.flight.normal.x, ref.flight.normal.y, ref.flight.normal.z).normalize();
      _forward.set(ref.flight.forward.x, ref.flight.forward.y, ref.flight.forward.z).normalize();
      // Правая ось базиса (X = Y × Z -> детерминант +1)
      _right.crossVectors(_up, _forward).normalize();

      const orbitR = PLANET_RADIUS + displayAlt;
      _shipPos.copy(_up).multiplyScalar(orbitR);
      _surfPos.copy(_up).multiplyScalar(PLANET_RADIUS + 0.08);

      _rotMat.makeBasis(_right, _up, _forward);
      _targetQuat.setFromRotationMatrix(_rotMat);

      shipRoot.position.copy(_shipPos);
      shipRoot.quaternion.slerp(_targetQuat, 1 - Math.exp(-14 * dt));

      // Плавный крен при повороте и лёгкий тангаж при разгоне
      shipModel.rotation.z = THREE.MathUtils.damp(
        shipModel.rotation.z,
        -clamp(combinedTurn, -1, 1) * 0.34,
        9,
        dt,
      );
      shipModel.rotation.x = THREE.MathUtils.damp(
        shipModel.rotation.x,
        throttle * 0.08,
        8,
        dt,
      );

      const thrustVisual = Math.abs(ref.flight.speed) > 0.04 ? 1.55 : 0.72;
      animateShipThrusters(shipModel, elapsed, thrustVisual);

      // Луч инструмента / высадки
      if (isDescendingRef.current) {
        ref.beamTimer = 0.5;
      }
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
        const pulse = 0.92 + Math.sin(elapsed * 16) * 0.15;
        beamRing.scale.setScalar(pulse);
      } else {
        beamMesh.visible = false;
        beamRing.visible = false;
      }

      // Плавная камера строго позади хвоста (-forward) и чуть выше корабля (+up)
      _camPos
        .copy(_shipPos)
        .addScaledVector(_up, 4.3 + displayAlt * 0.28)
        .addScaledVector(_forward, -8.8 - displayAlt * 0.34);
      camera.position.lerp(_camPos, 1 - Math.exp(-7.5 * dt));

      _camLook.copy(_shipPos).addScaledVector(_forward, 2.4).addScaledVector(_up, -1.5);
      camera.up.lerp(_up, 1 - Math.exp(-7.5 * dt)).normalize();
      camera.lookAt(_camLook);

      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      initTex.dispose();
      disposeObject3D(scene);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planet.id]);

  // Обновляем текстуру, атмосферу и наземные объекты при терраформинге или постройке колоний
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
    const nextAlt = clamp(sceneRefs.current.flight.altitude + delta, 2.6, 9.5);
    sceneRefs.current.flight = { ...sceneRefs.current.flight, altitude: nextAlt };
    setAltitudePct(Math.round(((nextAlt - 2.6) / (9.5 - 2.6)) * 100));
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

  const tools: { id: PlanetToolId; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 1, label: 'Сканер планеты', short: 'Сканер', icon: Radar },
    { id: 2, label: 'Луч захвата', short: 'Захват', icon: Magnet },
    { id: 3, label: 'Лазер корабля', short: 'Лазер', icon: Crosshair },
    { id: 4, label: 'Температура', short: 'Темп.', icon: Thermometer },
    { id: 5, label: 'Атмосфера', short: 'Атмосф.', icon: Wind },
    { id: 6, label: 'Высадить из трюма', short: 'Высадка', icon: Sprout },
    { id: 7, label: 'Основать колонию (500)', short: 'Колония', icon: Building2 },
  ];

  // Координаты точки на круговой мишени климата Spore (центр 64,64, радиус 54)
  const dotX = 64 + clamp(planet.temperature, -1, 1) * 50;
  const dotY = 64 - clamp(planet.atmosphere, -1, 1) * 50;

  const cargoCount = useMemo(
    () => cargo.reduce((acc, item) => acc + item.count, 0),
    [cargo],
  );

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

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="planet-flight-canvas"
        className="w-full h-full cursor-crosshair"
      />

      {/* Левая верхняя карточка текущей планеты и сканера */}
      <div className="pointer-events-none fixed left-4 top-20 z-20 flex flex-col gap-2 w-[274px]">
        <div className="pointer-events-auto hud-panel rounded-2xl p-3.5 space-y-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold" style={{ color: ownerMeta.color }}>
                {ownerMeta.label} · T{planet.tScore}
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
            <h2 className="font-display font-bold text-base text-[#EAF4FA] leading-tight">
              {planet.name}
            </h2>
          </div>

          <div className="text-xs text-[#A5C0D4] space-y-1 border-t border-[#48BFE3]/20 pt-2">
            <div className="flex justify-between">
              <span className="text-[#7E9DB3]">Биом:</span>
              <span className="text-[#EAF4FA] font-medium">{biomeMeta.label}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#7E9DB3]">Гравитация:</span>
              <span className="hud-num text-[#EAF4FA]">{planet.gravity.toFixed(2)} g</span>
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

          {/* Управление высотой и энергией */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#48BFE3]/20">
            <span className="text-[11px] text-[#8DAAC0]">Высота {altitudePct}%</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Снизить высоту"
                onClick={() => adjustAltitude(-1.2)}
                className="p-1 rounded-md bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Набрать высоту"
                onClick={() => adjustAltitude(1.2)}
                className="p-1 rounded-md bg-[#182B3B] hover:bg-[#243E54] text-[#CFE4F2] cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Правая панель терраформинга с круговой мишенью Spore (концепт 4) */}
      <aside className="fixed right-4 top-20 z-20 w-[238px] hud-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display font-bold text-xs uppercase tracking-wide text-[#8ECAE6]">
            Терраформинг
          </span>
          <span className="hud-num font-extrabold text-sm px-2 py-0.5 rounded-md bg-[#12202C] text-[#54B878] border border-[#54B878]/50">
            T{planet.tScore}
          </span>
        </div>

        {/* Круговая мишень климата как в Spore */}
        <div className="flex justify-center">
          <svg
            viewBox="0 0 128 128"
            className="w-[126px] h-[126px]"
            aria-label="Климатическая мишень терраформинга"
          >
            <circle cx="64" cy="64" r="58" fill="#101D28" stroke="#48BFE3" strokeOpacity="0.4" strokeWidth="1.5" />
            <circle cx="64" cy="64" r="46" fill="#2A2C22" stroke="#E87A30" strokeOpacity="0.45" strokeWidth="1" />
            <circle cx="64" cy="64" r="30" fill="#1E3F3B" stroke="#48BFE3" strokeOpacity="0.55" strokeWidth="1" />
            <circle cx="64" cy="64" r="15" fill="#266B48" stroke="#54B878" strokeWidth="1.5" />
            {/* Оси координат */}
            <line x1="8" y1="64" x2="120" y2="64" stroke="#48BFE3" strokeOpacity="0.22" strokeDasharray="3 3" />
            <line x1="64" y1="8" x2="64" y2="120" stroke="#48BFE3" strokeOpacity="0.22" strokeDasharray="3 3" />
            <text x="64" y="16" textAnchor="middle" fill="#8ECAE6" fontSize="8">АТМ+</text>
            <text x="64" y="121" textAnchor="middle" fill="#8ECAE6" fontSize="8">АТМ-</text>
            <text x="14" y="67" textAnchor="start" fill="#69D2F5" fontSize="8">Х</text>
            <text x="114" y="67" textAnchor="end" fill="#E87A30" fontSize="8">Ж</text>
            {/* Текущий климат планеты */}
            <circle cx={dotX} cy={dotY} r="5.5" fill="#F5C242" stroke="#0B141D" strokeWidth="2" />
          </svg>
        </div>

        {/* Шкалы Температуры, Атмосферы, Био-уровня */}
        <div className="space-y-1.5 text-[11px]">
          <div>
            <div className="flex justify-between text-[#A8C2D6]">
              <span>Температура</span>
              <span className="font-semibold text-[#EAF4FA]">{tempLabel}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#101C26] mt-0.5 overflow-hidden relative">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.round(((planet.temperature + 1) / 2) * 100)}%`,
                  backgroundColor:
                    Math.abs(planet.temperature) <= 0.28
                      ? '#54B878'
                      : planet.temperature > 0
                        ? '#E87A30'
                        : '#48BFE3',
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[#A8C2D6]">
              <span>Атмосфера</span>
              <span className="font-semibold text-[#EAF4FA]">{atmoLabel}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#101C26] mt-0.5 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.round(((planet.atmosphere + 1) / 2) * 100)}%`,
                  backgroundColor: Math.abs(planet.atmosphere) <= 0.28 ? '#54B878' : '#48BFE3',
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 text-[#9AB6C9]">
            <span>Флора: {planet.floraSlots}/3</span>
            <span>Фауна: {planet.creatureSlots}/3</span>
            <span>Кол.: {planet.colonyCount}</span>
          </div>
        </div>

        {/* Переключатели направления луча для инструментов 4 и 5 */}
        {activeTool === 4 && (
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setTempDir(1)}
              className={`py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                tempDir === 1 ? 'bg-[#E87A30] text-white' : 'bg-[#172836] text-[#9AB6C9]'
              }`}
            >
              Нагрев +
            </button>
            <button
              type="button"
              onClick={() => setTempDir(-1)}
              className={`py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                tempDir === -1 ? 'bg-[#48BFE3] text-[#0D1A24]' : 'bg-[#172836] text-[#9AB6C9]'
              }`}
            >
              Охлажд. −
            </button>
          </div>
        )}
        {activeTool === 5 && (
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setAtmoDir(1)}
              className={`py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                atmoDir === 1 ? 'bg-[#54B878] text-[#0D1A24]' : 'bg-[#172836] text-[#9AB6C9]'
              }`}
            >
              Уплотн. +
            </button>
            <button
              type="button"
              onClick={() => setAtmoDir(-1)}
              className={`py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                atmoDir === -1 ? 'bg-[#48BFE3] text-[#0D1A24]' : 'bg-[#172836] text-[#9AB6C9]'
              }`}
            >
              Разред. −
            </button>
          </div>
        )}

        {/* Удобная кнопка применения инструмента (и для ПК, и для Android) */}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            executeActiveTool();
          }}
          className="w-full py-2 rounded-xl bg-[#20394D] hover:bg-[#2B4D66] border border-[#48BFE3]/60 text-xs font-display font-bold text-[#EAF4FA] transition-colors cursor-pointer"
        >
          Применить [{activeTool}] · Пробел
        </button>
      </aside>

      {/* Нижний док инструментов 1–7 + крупная кнопка ВЫСАДИТЬСЯ НА ПЛАНЕТУ (ЭТАП 2) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-20 flex flex-col items-center gap-2 px-3">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            data-testid="planet-stage2-landing-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              handleStage2Click();
            }}
            disabled={isDescending}
            className={`flex items-center gap-2.5 px-6 py-2.5 rounded-xl border-2 font-display font-extrabold text-sm tracking-wide shadow-xl transition-transform hover:scale-[1.02] whitespace-nowrap cursor-pointer ${
              planet.isHomeworld
                ? 'bg-[#17332F] hover:bg-[#1E443E] border-[#54B878] text-[#89F0B0]'
                : 'bg-[#1A2D3D] hover:bg-[#233E54] border-[#F5C242] text-[#F5C242]'
            }`}
          >
            {isDescending ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>
                  {planet.isHomeworld
                    ? 'Посадка на родную базу...'
                    : 'Спуск десанта в Этап 2...'}
                </span>
              </>
            ) : planet.isHomeworld ? (
              <>
                <Home className="w-4 h-4 text-[#54B878]" />
                <span>Сесть на родную планету (База / Нанять отряд)</span>
              </>
            ) : (
              <>
                <Rocket className="w-4 h-4 text-[#E87A30]" />
                <span>ВЫСАДИТЬСЯ НА ПЛАНЕТУ (ЭТАП 2)</span>
              </>
            )}
          </button>
        </div>

        <div className="pointer-events-auto hud-panel rounded-2xl px-2.5 py-1.5 flex items-center gap-1.5 overflow-x-auto max-w-[96vw]">
          {tools.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            const disabled = t.id === 7 && (planet.tScore < 1 || credits < 500);
            return (
              <button
                key={t.id}
                type="button"
                tabIndex={-1}
                title={t.label}
                onClick={(e) => {
                  e.currentTarget.blur();
                  spaceAudio.playClick();
                  setActiveTool(t.id);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-display font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F5C242] text-[#0E1A24] shadow-md'
                    : disabled
                      ? 'bg-[#14222F] text-[#5C7589]'
                      : 'bg-[#172836] text-[#C8DCEB] hover:bg-[#22394D]'
                }`}
              >
                <span
                  className={`hud-num text-[11px] font-bold px-1 rounded ${
                    active ? 'bg-[#0E1A24]/20 text-[#0E1A24]' : 'bg-[#0E1A24]/60 text-[#8ECAE6]'
                  }`}
                >
                  {t.id}
                </span>
                <Icon className="w-3.5 h-3.5" />
                <span>{t.short}</span>
              </button>
            );
          })}
          <span className="hidden xl:inline text-[11px] text-[#7D9AB0] pl-2 pr-1 whitespace-nowrap">
            WASD полёт · Колесо высота · Клик/Пробел луч · Энергия {Math.round(shipEnergy)}
          </span>
        </div>
      </div>
    </div>
  );
};
