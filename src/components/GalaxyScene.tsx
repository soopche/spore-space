import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  Compass,
  Zap,
  Globe,
  ArrowLeft,
  Navigation,
  Sparkles,
  List,
  X,
} from 'lucide-react';
import {
  PlanetData,
  ShipComputedStats,
  ShipConfig,
  StarSystemData,
} from '../core/spaceContract';
import {
  BIOME_META,
  OWNER_META,
  QUEST_META,
  calculateSystemDistance,
  calculateWarpEnergyCost,
} from '../core/galaxyGenerator';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  getSoftGlowSpriteTexture,
  startPacedLoop,
} from '../three/webglUtils';
import { animateShipThrusters, buildSpaceshipMesh } from '../three/shipModel';
import { createPlanetCanvasTexture } from '../three/planetTextures';
import { spaceAudio } from '../core/audioEngine';

interface GalaxySceneProps {
  galaxy: StarSystemData[];
  currentSystemId: string;
  currentPlanetId: string;
  shipConfig: ShipConfig;
  shipStats: ShipComputedStats;
  shipEnergy: number;
  onWarpToSystem: (systemId: string, energyCost: number) => void;
  onDescendToPlanet: (systemId: string, planetId: string) => void;
  onNotify: (msg: string) => void;
}

type MapSubView = 'galaxy' | 'system';

export const GalaxyScene: React.FC<GalaxySceneProps> = ({
  galaxy,
  currentSystemId,
  currentPlanetId,
  shipConfig,
  shipStats,
  shipEnergy,
  onWarpToSystem,
  onDescendToPlanet,
  onNotify,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [subView, setSubView] = useState<MapSubView>('galaxy');
  const [selectedSystemId, setSelectedSystemId] = useState<string>(currentSystemId);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string>(currentPlanetId);
  const [showSystemList, setShowSystemList] = useState(false);

  const currentSystem = useMemo(
    () => galaxy.find((s) => s.id === currentSystemId) ?? galaxy[0],
    [galaxy, currentSystemId],
  );
  const selectedSystem = useMemo(
    () => galaxy.find((s) => s.id === selectedSystemId) ?? currentSystem,
    [galaxy, selectedSystemId, currentSystem],
  );
  const selectedPlanet: PlanetData | null = useMemo(() => {
    const inCurrent = currentSystem.planets.find((p) => p.id === selectedPlanetId);
    return inCurrent ?? currentSystem.planets[0] ?? null;
  }, [currentSystem, selectedPlanetId]);

  const subViewRef = useRef(subView);
  subViewRef.current = subView;
  const currentSystemRef = useRef(currentSystem);
  currentSystemRef.current = currentSystem;
  const selectedSystemRef = useRef(selectedSystem);
  selectedSystemRef.current = selectedSystem;
  const galaxyRef = useRef(galaxy);
  galaxyRef.current = galaxy;

  const sceneBundleRef = useRef<{
    galaxyGroup?: THREE.Group;
    systemGroup?: THREE.Group;
    starPickables: THREE.Object3D[];
    planetPickables: THREE.Object3D[];
    routeLine?: THREE.Line;
    warpCircle?: THREE.Mesh;
    systemPlanetNodes: { mesh: THREE.Object3D; data: PlanetData }[];
    systemShip?: THREE.Group;
    controls?: OrbitControls;
    camera?: THREE.PerspectiveCamera;
    maxAniso: number;
  }>({
    starPickables: [],
    planetPickables: [],
    systemPlanetNodes: [],
    maxAniso: 4,
  });

  // Перестраивает 3D-группу звёздной системы (солнце, орбиты, 2-4 планеты, пояс астероидов, корабль)
  const populateSystemGroup = (
    group: THREE.Group,
    sys: StarSystemData,
    maxAniso: number,
  ) => {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }
    sceneBundleRef.current.planetPickables = [];
    sceneBundleRef.current.systemPlanetNodes = [];

    // Центральная звезда + свечение
    const starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.3, 24, 18),
      new THREE.MeshBasicMaterial({ color: sys.starColor }),
    );
    group.add(starMesh);

    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getSoftGlowSpriteTexture(),
        color: sys.starColor,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glowSprite.scale.set(11, 11, 1);
    group.add(glowSprite);

    const sysPointLight = new THREE.PointLight('#FFF2D2', 3.4, 90, 0.35);
    group.add(sysPointLight);

    // Пояс астероидов (InstancedMesh для 60 FPS)
    const astGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const astMat = new THREE.MeshStandardMaterial({ color: '#877C72', roughness: 0.88 });
    const astCount = 48;
    const astMesh = new THREE.InstancedMesh(astGeo, astMat, astCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < astCount; i++) {
      const a = (i / astCount) * Math.PI * 2;
      const r = 18.5 + (i % 5) * 0.9;
      dummy.position.set(Math.cos(a) * r, ((i % 7) - 3) * 0.28, Math.sin(a) * r);
      dummy.rotation.set(i, i * 0.7, 0);
      dummy.scale.setScalar(0.65 + (i % 4) * 0.3);
      dummy.updateMatrix();
      astMesh.setMatrixAt(i, dummy.matrix);
    }
    astMesh.computeBoundingSphere();
    group.add(astMesh);

    // Планеты системы (2-4 шт.)
    for (const pl of sys.planets) {
      // Кольцо орбиты
      const orbitRing = new THREE.Mesh(
        new THREE.RingGeometry(pl.orbitRadius - 0.04, pl.orbitRadius + 0.04, 64),
        new THREE.MeshBasicMaterial({
          color: '#48BFE3',
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      orbitRing.rotation.x = -Math.PI / 2;
      group.add(orbitRing);

      const pPivot = new THREE.Group();
      const tex = createPlanetCanvasTexture(pl, 256, 128, maxAniso);
      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(pl.radius, 24, 18),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex,
          roughness: 0.75,
          metalness: 0.06,
        }),
      );
      pPivot.add(pMesh);

      if (pl.hasRings) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(pl.radius * 1.35, pl.radius * 1.95, 32),
          new THREE.MeshBasicMaterial({
            color: pl.ringColor,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.rotation.x = Math.PI / 2.4;
        pPivot.add(ring);
      }

      // Невидимая увеличенная сфера для лёгкого клика
      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(pl.radius * 1.65, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitSphere.userData.planetId = pl.id;
      pPivot.add(hitSphere);
      sceneBundleRef.current.planetPickables.push(hitSphere);

      // Кольцо-индикатор владельца под планетой
      const ownerRing = new THREE.Mesh(
        new THREE.RingGeometry(pl.radius * 1.15, pl.radius * 1.3, 24),
        new THREE.MeshBasicMaterial({
          color: OWNER_META[pl.owner].color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
        }),
      );
      ownerRing.rotation.x = -Math.PI / 2;
      ownerRing.position.y = -pl.radius - 0.15;
      pPivot.add(ownerRing);

      pPivot.position.set(
        Math.cos(pl.orbitAngle) * pl.orbitRadius,
        0,
        Math.sin(pl.orbitAngle) * pl.orbitRadius,
      );
      group.add(pPivot);
      sceneBundleRef.current.systemPlanetNodes.push({ mesh: pPivot, data: pl });
    }

    // Корабль игрока парит в системе (концепт 3)
    const ship = buildSpaceshipMesh(shipConfig);
    ship.scale.setScalar(0.58);
    ship.position.set(4.6, 2.2, 6.2);
    ship.rotation.y = -0.6;
    group.add(ship);
    sceneBundleRef.current.systemShip = ship;
  };

  // Инициализация WebGL сцены 3D-галактики и звёздной системы
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07101B');

    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      500,
    );
    camera.position.set(0, 38, 52);

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);
    sceneBundleRef.current.maxAniso = renderer.capabilities.getMaxAnisotropy();
    sceneBundleRef.current.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 12;
    controls.maxDistance = 115;
    controls.update();
    sceneBundleRef.current.controls = controls;

    scene.add(new THREE.HemisphereLight('#9FD8FF', '#152536', 1.15));
    const dirLight = new THREE.DirectionalLight('#FFF0D4', 1.2);
    dirLight.position.set(25, 40, 20);
    scene.add(dirLight);

    // Фоновые звёзды космоса
    scene.add(createStarfieldPoints(1600, 110, 280));

    // =========================================================================
    // ГРУППА 1: 3D-ГАЛАКТИКА (20 СИСТЕМ)
    // =========================================================================
    const galaxyGroup = new THREE.Group();
    scene.add(galaxyGroup);
    sceneBundleRef.current.galaxyGroup = galaxyGroup;

    // Светящееся ядро галактики
    const coreSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getSoftGlowSpriteTexture(),
        color: '#48BFE3',
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreSprite.scale.set(55, 55, 1);
    galaxyGroup.add(coreSprite);

    // Тонкая плоскость галактической сетки
    const gridRing1 = new THREE.Mesh(
      new THREE.RingGeometry(20, 20.15, 64),
      new THREE.MeshBasicMaterial({
        color: '#48BFE3',
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      }),
    );
    gridRing1.rotation.x = -Math.PI / 2;
    const gridRing2 = new THREE.Mesh(
      new THREE.RingGeometry(42, 42.18, 64),
      new THREE.MeshBasicMaterial({
        color: '#48BFE3',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
      }),
    );
    gridRing2.rotation.x = -Math.PI / 2;
    galaxyGroup.add(gridRing1, gridRing2);

    // Круг дальности варп-двигателя вокруг текущей системы
    const warpCircle = new THREE.Mesh(
      new THREE.RingGeometry(shipStats.warpRange - 0.18, shipStats.warpRange, 64),
      new THREE.MeshBasicMaterial({
        color: '#54B878',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    warpCircle.rotation.x = -Math.PI / 2;
    galaxyGroup.add(warpCircle);
    sceneBundleRef.current.warpCircle = warpCircle;

    // Линия маршрута до выбранной звезды
    const routeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    const routeLine = new THREE.Line(
      routeGeo,
      new THREE.LineBasicMaterial({ color: '#F5C242', transparent: true, opacity: 0.85 }),
    );
    galaxyGroup.add(routeLine);
    sceneBundleRef.current.routeLine = routeLine;

    // 20 звёздных систем
    sceneBundleRef.current.starPickables = [];
    for (const sys of galaxyRef.current) {
      const node = new THREE.Group();
      node.position.set(sys.x, sys.y, sys.z);

      const star = new THREE.Mesh(
        new THREE.SphereGeometry(sys.starSize * 0.72, 16, 12),
        new THREE.MeshBasicMaterial({ color: sys.starColor }),
      );
      node.add(star);

      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getSoftGlowSpriteTexture(),
          color: sys.starColor,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      glow.scale.set(sys.starSize * 3.6, sys.starSize * 3.6, 1);
      node.add(glow);

      const ownerHalo = new THREE.Mesh(
        new THREE.RingGeometry(sys.starSize * 0.95, sys.starSize * 1.25, 24),
        new THREE.MeshBasicMaterial({
          color: OWNER_META[sys.owner].color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.82,
        }),
      );
      ownerHalo.rotation.x = -Math.PI / 2;
      node.add(ownerHalo);

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(2.1, sys.starSize * 1.4), 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.userData.systemId = sys.id;
      node.add(hit);
      sceneBundleRef.current.starPickables.push(hit);

      galaxyGroup.add(node);
    }

    // =========================================================================
    // ГРУППА 2: ЗВЁЗДНАЯ СИСТЕМА
    // =========================================================================
    const systemGroup = new THREE.Group();
    systemGroup.visible = false;
    scene.add(systemGroup);
    sceneBundleRef.current.systemGroup = systemGroup;
    populateSystemGroup(systemGroup, currentSystemRef.current, sceneBundleRef.current.maxAniso);

    // Raycasting по звёздам или планетам
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (subViewRef.current === 'galaxy') {
        const hits = raycaster.intersectObjects(sceneBundleRef.current.starPickables, false);
        if (hits.length > 0) {
          const sysId = hits[0].object.userData.systemId as string;
          if (sysId) {
            spaceAudio.playClick();
            setSelectedSystemId(sysId);
          }
        }
      } else {
        const hits = raycaster.intersectObjects(sceneBundleRef.current.planetPickables, false);
        if (hits.length > 0) {
          const plId = hits[0].object.userData.planetId as string;
          if (plId) {
            spaceAudio.playClick();
            setSelectedPlanetId(plId);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      const inSystem = subViewRef.current === 'system';
      galaxyGroup.visible = !inSystem;
      systemGroup.visible = inSystem;

      if (!inSystem) {
        const cur = currentSystemRef.current;
        const sel = selectedSystemRef.current;
        warpCircle.position.set(cur.x, cur.y - 0.1, cur.z);

        const posAttr = routeLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, cur.x, cur.y, cur.z);
        posAttr.setXYZ(1, sel.x, sel.y, sel.z);
        posAttr.needsUpdate = true;
        routeLine.visible = cur.id !== sel.id;
      } else {
        // Вращаем планеты по орбитам
        for (const node of sceneBundleRef.current.systemPlanetNodes) {
          const angle = node.data.orbitAngle + elapsed * node.data.orbitSpeed;
          node.mesh.position.set(
            Math.cos(angle) * node.data.orbitRadius,
            0,
            Math.sin(angle) * node.data.orbitRadius,
          );
          node.mesh.rotation.y += dt * 0.25;
        }
        if (sceneBundleRef.current.systemShip) {
          sceneBundleRef.current.systemShip.position.y = 2.1 + Math.sin(elapsed * 2) * 0.22;
          animateShipThrusters(sceneBundleRef.current.systemShip, elapsed, 0.9);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      disposeObject3D(scene);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // При смене текущей системы или переключении в вид системы обновляем 3D-планеты и камеру
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (bundle.systemGroup) {
      populateSystemGroup(bundle.systemGroup, currentSystem, bundle.maxAniso);
    }
    setSelectedPlanetId(currentSystem.planets[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSystem.id]);

  useEffect(() => {
    const { camera, controls } = sceneBundleRef.current;
    if (!camera || !controls) return;
    if (subView === 'system') {
      camera.position.set(0, 18, 25);
      controls.target.set(0, 0, 0);
      controls.update();
    } else {
      camera.position.set(currentSystem.x, currentSystem.y + 36, currentSystem.z + 48);
      controls.target.set(currentSystem.x, currentSystem.y, currentSystem.z);
      controls.update();
    }
  }, [subView, currentSystem.x, currentSystem.y, currentSystem.z]);

  const distance = calculateSystemDistance(currentSystem, selectedSystem);
  const energyCost = currentSystem.id === selectedSystem.id ? 0 : calculateWarpEnergyCost(distance);
  const withinRange = distance <= shipStats.warpRange;
  const enoughEnergy = shipEnergy >= energyCost;

  const handleJump = () => {
    if (selectedSystem.id === currentSystem.id) {
      spaceAudio.playClick();
      setSubView('system');
      return;
    }
    if (!withinRange) {
      onNotify(
        `Слишком далеко (${distance} пк)! Дальность вашего варпа: ${shipStats.warpRange} пк. Улучшите двигатель в редакторе.`,
      );
      return;
    }
    if (!enoughEnergy) {
      onNotify(`Недостаточно энергии (${Math.round(shipEnergy)}/${energyCost})! Подождите подзарядки.`);
      return;
    }
    spaceAudio.playWarp();
    onWarpToSystem(selectedSystem.id, energyCost);
    setSubView('system');
  };

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="galaxy-canvas"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Верхняя левая панель режима карты */}
      <div className="fixed left-4 top-20 z-20 flex flex-col gap-2">
        <div className="hud-panel rounded-2xl px-4 py-2.5 flex items-center gap-3">
          {subView === 'system' ? (
            <button
              type="button"
              onClick={() => {
                spaceAudio.playClick();
                setSubView('galaxy');
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A3042] hover:bg-[#25445E] border border-[#48BFE3]/50 text-xs font-display font-semibold text-[#EAF4FA] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#48BFE3]" />
              <span>К галактике (20 систем)</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#48BFE3]" />
              <div>
                <div className="font-display font-bold text-sm text-[#EAF4FA]">
                  Звёздная карта · 20 систем
                </div>
                <div className="text-[11px] text-[#8DAAC0]">
                  Дальность варпа: {shipStats.warpRange} пк · Энергия: {Math.round(shipEnergy)}
                </div>
              </div>
            </div>
          )}

          {subView === 'galaxy' && (
            <button
              type="button"
              onClick={() => setShowSystemList((v) => !v)}
              aria-label="Список звёздных систем"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#192D3E] hover:bg-[#244058] border border-[#48BFE3]/40 text-xs font-semibold text-[#CFE3F2] cursor-pointer"
            >
              {showSystemList ? <X className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
              <span>Список</span>
            </button>
          )}
        </div>

        {/* Выдвижной список 20 систем для быстрого выбора на любом устройстве */}
        {subView === 'galaxy' && showSystemList && (
          <div className="hud-panel rounded-2xl p-2.5 w-[268px] max-h-[54vh] overflow-y-auto space-y-1">
            {galaxy.map((sys) => {
              const d = calculateSystemDistance(currentSystem, sys);
              const isSel = sys.id === selectedSystem.id;
              const isCur = sys.id === currentSystem.id;
              return (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => {
                    spaceAudio.playClick();
                    setSelectedSystemId(sys.id);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-[#223D54] border border-[#F5C242]'
                      : 'bg-[#142330] hover:bg-[#1B2F40] border border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-[#EAF4FA] truncate">
                      {sys.name} {isCur ? '(Вы здесь)' : ''}
                    </div>
                    <div className="text-[10px]" style={{ color: OWNER_META[sys.owner].color }}>
                      {OWNER_META[sys.owner].label} · {sys.planets.length} пл.
                    </div>
                  </div>
                  <span className="hud-num text-[11px] text-[#9AB6CA] shrink-0 ml-2">
                    {isCur ? '0 пк' : `${d} пк`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Нижний левый мини-радар звёздной системы (вдохновлено концептом 3!) */}
      {subView === 'system' && (
        <div className="fixed left-4 bottom-14 z-20 hud-panel rounded-2xl p-2.5 w-[176px]">
          <div className="text-[10px] font-display font-semibold text-[#8ECAE6] mb-1 flex justify-between">
            <span>{currentSystem.name}</span>
            <span>{currentSystem.planets.length} пл.</span>
          </div>
          <svg viewBox="0 0 140 100" className="w-full h-[94px]" aria-label="Мини-карта системы">
            <rect width="140" height="100" rx="8" fill="#0D1924" />
            <circle cx="70" cy="50" r="8" fill={currentSystem.starColor} />
            {currentSystem.planets.map((pl, idx) => {
              const rx = 18 + idx * 14;
              const ry = 11 + idx * 8.5;
              const px = 70 + Math.cos(pl.orbitAngle) * rx;
              const py = 50 + Math.sin(pl.orbitAngle) * ry;
              const isSel = selectedPlanet?.id === pl.id;
              return (
                <g
                  key={pl.id}
                  onClick={() => {
                    spaceAudio.playClick();
                    setSelectedPlanetId(pl.id);
                  }}
                  className="cursor-pointer"
                >
                  <ellipse
                    cx="70"
                    cy="50"
                    rx={rx}
                    ry={ry}
                    fill="none"
                    stroke="#48BFE3"
                    strokeOpacity={isSel ? 0.8 : 0.28}
                    strokeWidth={isSel ? 1.3 : 0.8}
                  />
                  <circle
                    cx={px}
                    cy={py}
                    r={isSel ? 4.8 : 3.5}
                    fill={OWNER_META[pl.owner].color}
                    stroke={isSel ? '#F5C242' : '#0D1924'}
                    strokeWidth="1.2"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Правая карточка выбранной Звезды или Планеты */}
      <aside className="fixed right-4 bottom-5 md:top-20 md:bottom-auto z-20 w-[292px] max-w-[92vw] hud-panel rounded-2xl p-4 space-y-3">
        {subView === 'galaxy' ? (
          <>
            <div className="flex items-start justify-between gap-2 border-b border-[#48BFE3]/25 pb-2.5">
              <div>
                <h3 className="font-display font-bold text-base text-[#EAF4FA]">
                  {selectedSystem.name}
                </h3>
                <div
                  className="text-xs font-semibold"
                  style={{ color: OWNER_META[selectedSystem.owner].color }}
                >
                  {OWNER_META[selectedSystem.owner].label} · {selectedSystem.factionName}
                </div>
              </div>
              <span
                className="w-4 h-4 rounded-full shrink-0 mt-1 border border-white/40"
                style={{ backgroundColor: selectedSystem.starColor }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#12202C] rounded-xl p-2.5">
                <div className="text-[#7E9CB2] text-[11px]">Расстояние</div>
                <div className="hud-num font-bold text-sm text-[#EAF4FA] mt-0.5">
                  {selectedSystem.id === currentSystem.id ? 'Текущая' : `${distance} пк`}
                </div>
              </div>
              <div className="bg-[#12202C] rounded-xl p-2.5">
                <div className="text-[#7E9CB2] text-[11px]">Расход энергии</div>
                <div
                  className={`hud-num font-bold text-sm mt-0.5 flex items-center gap-1 ${
                    enoughEnergy ? 'text-[#F5C242]' : 'text-[#E87A30]'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{energyCost}</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-[#8DAAC0] font-medium">
                Планеты в системе ({selectedSystem.planets.length}):
              </div>
              <div className="space-y-1">
                {selectedSystem.planets.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between text-xs bg-[#13222F] rounded-lg px-2.5 py-1.5"
                  >
                    <span className="text-[#DCEAF5] truncate">{pl.name}</span>
                    <span className="text-[11px] text-[#8ECAE6] whitespace-nowrap ml-2">
                      {BIOME_META[pl.biome].label.split(' ')[0]} · T{pl.tScore}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {!withinRange && selectedSystem.id !== currentSystem.id && (
              <div className="text-[11px] text-[#E87A30] bg-[#2B1D19] border border-[#E87A30]/40 rounded-xl px-3 py-2">
                Вне зоны варпа ({shipStats.warpRange} пк). Прыгните сначала к ближайшей звезде или улучшите двигатель.
              </div>
            )}

            <button
              type="button"
              onClick={handleJump}
              className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-display font-bold text-sm transition-all cursor-pointer ${
                selectedSystem.id === currentSystem.id
                  ? 'bg-[#48BFE3] hover:bg-[#62CEEE] text-[#0C1A24]'
                  : withinRange && enoughEnergy
                    ? 'bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white shadow-lg'
                    : 'bg-[#233443] text-[#7D97AB]'
              }`}
            >
              {selectedSystem.id === currentSystem.id ? (
                <>
                  <Globe className="w-4 h-4" />
                  <span>Войти в систему</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Прыжок ({energyCost} эн.)</span>
                </>
              )}
            </button>
          </>
        ) : (
          selectedPlanet && (
            <>
              <div className="border-b border-[#48BFE3]/25 pb-2.5">
                <div className="text-[11px] text-[#8ECAE6] font-medium">
                  Система {currentSystem.name}
                </div>
                <h3 className="font-display font-bold text-base text-[#EAF4FA]">
                  {selectedPlanet.name}
                </h3>
                <div
                  className="text-xs font-semibold"
                  style={{ color: OWNER_META[selectedPlanet.owner].color }}
                >
                  {OWNER_META[selectedPlanet.owner].label} · Био-уровень T{selectedPlanet.tScore}
                </div>
              </div>

              {/* Быстрый переключатель планет системы */}
              <div className="flex flex-wrap gap-1.5">
                {currentSystem.planets.map((pl, i) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      spaceAudio.playClick();
                      setSelectedPlanetId(pl.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-display font-semibold cursor-pointer ${
                      selectedPlanet.id === pl.id
                        ? 'bg-[#F5C242] text-[#0F1B26]'
                        : 'bg-[#152634] text-[#B8D0E0] hover:bg-[#1F374A]'
                    }`}
                  >
                    Пл. {i + 1}
                  </button>
                ))}
              </div>

              <div className="text-xs space-y-1.5 text-[#A5C0D4]">
                <div className="flex justify-between">
                  <span className="text-[#7E9DB3]">Биом:</span>
                  <span className="text-[#EAF4FA] font-medium">
                    {BIOME_META[selectedPlanet.biome].label}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7E9DB3]">Гравитация:</span>
                  <span className="hud-num text-[#EAF4FA]">
                    {selectedPlanet.gravity.toFixed(2)} g
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7E9DB3]">Наземный квест:</span>
                  <span className="text-[#F5C242] font-medium">
                    {QUEST_META[selectedPlanet.questType].label}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7E9DB3]">Сложность:</span>
                  <span className="hud-num text-[#EAF4FA]">★{selectedPlanet.difficulty}/5</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  spaceAudio.playWarp();
                  onDescendToPlanet(currentSystem.id, selectedPlanet.id);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-sm shadow-lg cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                <span>Спуститься в атмосферу</span>
              </button>
            </>
          )
        )}
      </aside>
    </div>
  );
};
