import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Rocket, Wrench, CheckCircle2, Hammer, Sparkles } from 'lucide-react';
import {
  CreatureAppearance,
  SPACEPORT_STAGES,
  ShipConfig,
  Stage2SquadTransfer,
} from '../core/spaceContract';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  startPacedLoop,
} from '../three/webglUtils';
import {
  animateShipThrusters,
  buildSpaceshipMesh,
  buildStage2CreatureMesh,
} from '../three/shipModel';
import { spaceAudio } from '../core/audioEngine';

interface SpaceportSceneProps {
  species: string;
  appearance: CreatureAppearance;
  squad: Stage2SquadTransfer[];
  shipConfig: ShipConfig;
  spaceportStage: 0 | 1 | 2 | 3;
  credits: number;
  isTitleMode?: boolean;
  onBuildNextStage: () => void;
  onOpenShipBuilder: () => void;
  onLaunchToSpace: () => void;
}

export const SpaceportScene: React.FC<SpaceportSceneProps> = ({
  species,
  appearance,
  squad,
  shipConfig,
  spaceportStage,
  credits,
  isTitleMode = false,
  onBuildNextStage,
  onOpenShipBuilder,
  onLaunchToSpace,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [launching, setLaunching] = useState(false);

  const stageRef = useRef(spaceportStage);
  stageRef.current = spaceportStage;
  const launchingRef = useRef(false);
  launchingRef.current = launching;
  const isTitleRef = useRef(isTitleMode);
  isTitleRef.current = isTitleMode;

  const sceneObjectsRef = useRef<{
    stage1Group?: THREE.Group;
    stage2Group?: THREE.Group;
    stage3Group?: THREE.Group;
    radarDish?: THREE.Object3D;
    shipHolder?: THREE.Group;
    shipMesh?: THREE.Group;
    exhaustGlow?: THREE.Mesh;
  }>({});

  // Инициализация WebGL-сцены космодрома (один раз на монтирование)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    // Тёплое сумеречно-небесное небо с переходом в космос (как на концепте 1)
    scene.background = new THREE.Color('#27476E');
    scene.fog = new THREE.Fog('#27476E', 38, 125);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      300,
    );
    camera.position.set(13.5, 8.2, 16.5);

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.2, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 8;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minPolarAngle = 0.25;
    controls.update();

    // Тёпло-холодное освещение (без тяжёлых динамических теней)
    const hemi = new THREE.HemisphereLight('#9EDBFF', '#2F5C44', 1.15);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFE7BD', 1.9);
    sun.position.set(18, 28, 14);
    scene.add(sun);

    const rim = new THREE.DirectionalLight('#48BFE3', 0.8);
    rim.position.set(-16, 12, -18);
    scene.add(rim);

    // Верхние звёзды в сумеречном небе
    const stars = createStarfieldPoints(700, 75, 160);
    stars.position.y = 22;
    scene.add(stars);

    // Окружающий ландшафт столицы (обширная земля + бирюзовый берег за горизонтом)
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#4DA663',
      roughness: 0.88,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(new THREE.CylinderGeometry(85, 85, 1, 48), groundMat);
    ground.position.y = -0.5;
    scene.add(ground);

    const plazaMat = new THREE.MeshStandardMaterial({
      color: '#5F7182',
      roughness: 0.72,
      metalness: 0.18,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 0.14, 36), plazaMat);
    plaza.position.y = 0.07;
    scene.add(plaza);

    // Перила по периметру смотровой площадки
    const railMat = new THREE.MeshStandardMaterial({
      color: '#34495C',
      roughness: 0.5,
      metalness: 0.5,
    });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 8), railMat);
      post.position.set(Math.cos(ang) * 11.1, 0.55, Math.sin(ang) * 11.1);
      scene.add(post);
    }
    const railRing = new THREE.Mesh(new THREE.TorusGeometry(11.1, 0.06, 8, 48), railMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 0.92;
    scene.add(railRing);

    // Стилизованные скруглённые деревья (InstancedMesh как в Игре 2 и концепте)
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.5, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7D5A3F', roughness: 0.85 });
    const crownGeo = new THREE.SphereGeometry(1.15, 12, 10);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#56B86C', roughness: 0.78 });

    const treeCount = 34;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const ang = (i / treeCount) * Math.PI * 2 + (i % 3) * 0.11;
      const dist = 14.5 + (i % 5) * 3.8;
      const s = 0.85 + (i % 4) * 0.14;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;

      dummy.position.set(x, 0.75 * s, z);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, ang, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 2.0 * s, z);
      dummy.scale.set(s * 1.05, s * 0.95, s * 1.05);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.36 + (i % 3) * 0.02, 0.45, 0.48 + (i % 4) * 0.04);
      crowns.setColorAt(i, tint);
    }
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);

    // Футуристические здания столицы в цветах вида (на заднем плане)
    const capitalPrimary = new THREE.MeshStandardMaterial({
      color: new THREE.Color(appearance.primaryColor || '#E87A30'),
      roughness: 0.48,
      metalness: 0.25,
    });
    const capitalSlate = new THREE.MeshStandardMaterial({
      color: '#2D4154',
      roughness: 0.45,
      metalness: 0.45,
    });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: '#48BFE3' });

    const bgPositions = [
      [-15, -13, 1.3],
      [-7, -18, 1.6],
      [6, -18, 1.4],
      [16, -12, 1.2],
    ];
    bgPositions.forEach(([bx, bz, bs]) => {
      const bld = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.2 * bs, 2.6 * bs, 3.2 * bs, 14), capitalSlate);
      base.position.y = 1.6 * bs;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.15 * bs, 16, 12), capitalPrimary);
      dome.scale.set(1, 0.7, 1);
      dome.position.y = 3.2 * bs;
      const band = new THREE.Mesh(new THREE.TorusGeometry(2.25 * bs, 0.14 * bs, 8, 24), cyanGlow);
      band.rotation.x = Math.PI / 2;
      band.position.y = 2.6 * bs;
      bld.add(base, dome, band);
      bld.position.set(bx, 0, bz);
      scene.add(bld);
    });

    // Существа отряда из Игры 2 стоят и смотрят на космодром!
    const spectators: THREE.Group[] = [];
    const spectatorCoords = [
      [-5.6, 7.6, 0.55],
      [-3.4, 8.6, 0.3],
      [3.6, 8.4, -0.35],
      [5.9, 7.2, -0.6],
    ];
    spectatorCoords.forEach(([sx, sz, rot], idx) => {
      const isCmd = Boolean(squad[idx]?.isCommander);
      const creature = buildStage2CreatureMesh(appearance, isCmd);
      creature.position.set(sx, 0.14, sz);
      creature.rotation.y = Math.PI + rot;
      creature.userData.phase = idx * 1.4;
      scene.add(creature);
      spectators.push(creature);
    });

    // Базовая голограмма стройплощадки (видна всегда на этапе 0)
    const blueprintRing = new THREE.Mesh(
      new THREE.RingGeometry(4.3, 4.65, 36),
      new THREE.MeshBasicMaterial({
        color: '#48BFE3',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      }),
    );
    blueprintRing.rotation.x = -Math.PI / 2;
    blueprintRing.position.y = 0.17;
    scene.add(blueprintRing);

    // =========================================================================
    // ЭТАП 1: Стартовый стол
    // =========================================================================
    const stage1Group = new THREE.Group();
    const padMetal = new THREE.MeshStandardMaterial({
      color: '#42596E',
      roughness: 0.42,
      metalness: 0.52,
    });
    const padGold = new THREE.MeshStandardMaterial({
      color: '#F5C242',
      roughness: 0.36,
      metalness: 0.45,
    });
    const padBase = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.4, 0.55, 24), padMetal);
    padBase.position.y = 0.36;
    const padTop = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.4, 0.22, 24), capitalSlate);
    padTop.position.y = 0.72;
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.12, 10, 36), cyanGlow);
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.85;

    stage1Group.add(padBase, padTop, padRing);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const clampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.48, 1.15), padGold);
      clampMesh.position.set(Math.cos(a) * 4.25, 0.72, Math.sin(a) * 4.25);
      clampMesh.rotation.y = -a + Math.PI / 2;
      stage1Group.add(clampMesh);
    }
    scene.add(stage1Group);

    // =========================================================================
    // ЭТАП 2: Башня связи, стартовая ферма и ангар
    // =========================================================================
    const stage2Group = new THREE.Group();
    // Стартовая ферма слева
    const gantry = new THREE.Group();
    for (const [gx, gz] of [
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 8.2, 8), padMetal);
      leg.position.set(gx, 4.1, gz);
      gantry.add(leg);
    }
    for (let y = 1.6; y <= 7.6; y += 2.0) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 1.15), padGold);
      brace.position.y = y;
      gantry.add(brace);
    }
    const bridgeArm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 0.45), capitalPrimary);
    bridgeArm.position.set(1.5, 5.4, 0);
    gantry.add(bridgeArm);
    gantry.position.set(-5.2, 0.14, -1.8);
    stage2Group.add(gantry);

    // Башня управления и связи справа
    const controlTower = new THREE.Group();
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 2.6, 14), capitalSlate);
    towerBase.position.y = 1.3;
    const towerDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 1.85, 0.9, 14), padMetal);
    towerDeck.position.y = 3.05;
    const towerGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(1.88, 1.88, 0.5, 16),
      new THREE.MeshBasicMaterial({ color: '#69D2F5' }),
    );
    towerGlass.position.y = 3.08;
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.1, 14), capitalPrimary);
    towerRoof.position.y = 4.05;

    const radarDish = new THREE.Group();
    radarDish.position.set(0, 4.85, 0);
    const dishBowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      padGold,
    );
    dishBowl.rotation.x = Math.PI * 0.65;
    radarDish.add(dishBowl);

    controlTower.add(towerBase, towerDeck, towerGlass, towerRoof, radarDish);
    controlTower.position.set(7.2, 0.14, -2.5);
    stage2Group.add(controlTower);

    // Купол ангара на левом фланге
    const hangar = new THREE.Group();
    const hangarBody = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 2.1, 16), capitalSlate);
    hangarBody.position.y = 1.05;
    const hangarDome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 16, 12), capitalPrimary);
    hangarDome.scale.set(1, 0.55, 1);
    hangarDome.position.y = 2.1;
    const hangarDoor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.5, 0.4), cyanGlow);
    hangarDoor.position.set(0, 0.85, 2.35);
    hangar.add(hangarBody, hangarDome, hangarDoor);
    hangar.position.set(-8.6, 0.14, 2.2);
    hangar.rotation.y = 0.7;
    stage2Group.add(hangar);

    scene.add(stage2Group);

    // =========================================================================
    // ЭТАП 3: Корабль на стартовом столе
    // =========================================================================
    const stage3Group = new THREE.Group();
    const shipHolder = new THREE.Group();
    shipHolder.position.set(0, 2.75, 0);
    // На стартовом столе ставим носом вверх, как ракету на концепте 1!
    shipHolder.rotation.x = -Math.PI / 2;

    const shipMesh = buildSpaceshipMesh(shipConfig);
    shipMesh.scale.setScalar(1.18);
    shipHolder.add(shipMesh);
    stage3Group.add(shipHolder);

    const exhaustGlow = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 3.2, 16),
      new THREE.MeshBasicMaterial({
        color: '#FFAE42',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    exhaustGlow.position.set(0, 1.25, 0);
    stage3Group.add(exhaustGlow);
    scene.add(stage3Group);

    sceneObjectsRef.current = {
      stage1Group,
      stage2Group,
      stage3Group,
      radarDish,
      shipHolder,
      shipMesh,
      exhaustGlow,
    };

    let launchTime = 0;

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
      const currentStage = stageRef.current;
      const showAllPreview = isTitleRef.current;
      stage1Group.visible = showAllPreview || currentStage >= 1;
      stage2Group.visible = showAllPreview || currentStage >= 2;
      stage3Group.visible = showAllPreview || currentStage >= 3;
      blueprintRing.visible = !showAllPreview && currentStage === 0;

      radarDish.rotation.y += dt * 0.9;

      // Лёгкое покачивание существ на площади
      for (const cr of spectators) {
        const phase = (cr.userData.phase as number) || 0;
        cr.position.y = 0.14 + Math.abs(Math.sin(elapsed * 2.4 + phase)) * 0.14;
      }

      if (sceneObjectsRef.current.shipMesh) {
        animateShipThrusters(
          sceneObjectsRef.current.shipMesh,
          elapsed,
          launchingRef.current ? 2.4 : 0.75,
        );
      }

      if (launchingRef.current) {
        launchTime += dt;
        shipHolder.position.y = 2.75 + launchTime * launchTime * 28;
        exhaustGlow.visible = true;
        exhaustGlow.position.y = shipHolder.position.y - 2.3;
        exhaustGlow.scale.set(1.25, 1.9 + Math.sin(elapsed * 35) * 0.3, 1.25);
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          Math.min(12, shipHolder.position.y),
          4,
          dt,
        );
      } else {
        launchTime = 0;
        shipHolder.position.y = 2.75 + Math.sin(elapsed * 1.9) * 0.14;
        exhaustGlow.visible = showAllPreview || currentStage >= 3;
        exhaustGlow.position.y = 1.25;
        exhaustGlow.scale.set(0.85, 0.75 + Math.sin(elapsed * 14) * 0.15, 0.85);
      }

      if (isTitleRef.current) {
        // Плавный кинематографический пролёт перед смотровой площадью (ракета и стая в центре кадра)
        const orbitAngle = Math.PI * 0.5 + Math.sin(elapsed * 0.22) * 0.34;
        camera.position.x = Math.cos(orbitAngle) * 19.5;
        camera.position.z = Math.sin(orbitAngle) * 19.5;
        camera.position.y = 7.6 + Math.sin(elapsed * 0.35) * 0.7;
        camera.lookAt(0, 3.0, -1.0);
      } else {
        controls.update();
      }

      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      disposeObject3D(scene);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Обновляем 3D-модель корабля на стартовом столе, если игрок изменил его в редакторе
  useEffect(() => {
    const holder = sceneObjectsRef.current.shipHolder;
    if (!holder) return;
    if (sceneObjectsRef.current.shipMesh) {
      holder.remove(sceneObjectsRef.current.shipMesh);
      disposeObject3D(sceneObjectsRef.current.shipMesh);
    }
    const nextShip = buildSpaceshipMesh(shipConfig);
    nextShip.scale.setScalar(1.18);
    holder.add(nextShip);
    sceneObjectsRef.current.shipMesh = nextShip;
  }, [shipConfig]);

  const nextStageDef = SPACEPORT_STAGES.find((s) => s.stage === spaceportStage + 1);
  const canAffordNext = nextStageDef ? credits >= nextStageDef.cost : false;

  const triggerLiftoff = () => {
    if (launching) return;
    spaceAudio.playWarp();
    setLaunching(true);
    window.setTimeout(() => {
      setLaunching(false);
      onLaunchToSpace();
    }, 850);
  };

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="spaceport-canvas"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {!isTitleMode && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex flex-col items-center gap-3 px-4">
          {/* Нижняя компактная панель космодрома */}
          <div className="pointer-events-auto hud-panel rounded-2xl px-5 py-3.5 max-w-3xl w-full flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#8ECAE6] font-medium">
                <span>Столица вида «{species}»</span>
                <span aria-hidden="true">·</span>
                <span>Космодром {spaceportStage}/3</span>
              </div>
              {nextStageDef ? (
                <div className="text-sm font-semibold text-[#EAF4FA] truncate">
                  Этап {nextStageDef.stage}: {nextStageDef.title} —{' '}
                  <span className="text-[#9AB4C7] font-normal">{nextStageDef.desc}</span>
                </div>
              ) : (
                <div className="text-sm font-semibold text-[#54B878] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Космодром готов к межзвёздным экспедициям!</span>
                </div>
              )}

              {/* Индикатор 3 этапов */}
              <div className="flex items-center gap-2 mt-1">
                {SPACEPORT_STAGES.map((st) => {
                  const done = spaceportStage >= st.stage;
                  const active = spaceportStage + 1 === st.stage;
                  return (
                    <div
                      key={st.stage}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${
                        done
                          ? 'bg-[#54B878]'
                          : active
                            ? 'bg-[#F5C242]'
                            : 'bg-[#293E52]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {nextStageDef ? (
                <button
                  type="button"
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onBuildNextStage();
                  }}
                  disabled={!canAffordNext}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-display font-bold text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    canAffordNext
                      ? 'bg-[#E87A30] hover:bg-[#F38C45] text-white shadow-lg'
                      : 'bg-[#263848] text-[#7E96AA] cursor-not-allowed'
                  }`}
                >
                  <Hammer className="w-4 h-4" />
                  <span>Построить</span>
                  <span className="hud-num text-[#F5C242] bg-[#13202B] px-2 py-0.5 rounded-md text-xs">
                    {nextStageDef.cost}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      spaceAudio.playClick();
                      onOpenShipBuilder();
                    }}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E3345] hover:bg-[#27435A] border border-[#48BFE3]/60 text-[#EAF4FA] font-display font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wrench className="w-4 h-4 text-[#48BFE3]" />
                    <span>Редактор корабля</span>
                  </button>
                  <button
                    type="button"
                    onClick={triggerLiftoff}
                    disabled={launching}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-sm shadow-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {launching ? (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Старт двигателей...</span>
                      </>
                    ) : (
                      <>
                        <Rocket className="w-4 h-4" />
                        <span>Взлёт в космос!</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
