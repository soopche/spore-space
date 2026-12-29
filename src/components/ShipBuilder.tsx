import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  Rocket,
  Shield,
  Zap,
  Compass,
  Crosshair,
  Package,
  Palette,
  RotateCcw,
  Sliders,
  AlertTriangle,
  Sparkles,
  Minus,
  Plus,
  Lock,
  Dna,
  Users,
  Utensils,
  CheckCircle2,
} from 'lucide-react';
import {
  CoreStats,
  CreatureAppearance,
  SHIP_ACCESSORIES,
  SHIP_COCKPITS,
  SHIP_ENGINES,
  SHIP_FUEL_TANKS,
  SHIP_HULLS,
  SHIP_MISSILE_PODS,
  SHIP_TERRAFORM_GUNS,
  SHIP_WINGS,
  SHIP_WEAPONS,
  ShipConfig,
  ShipModuleOption,
  ShipPartScales,
  clamp,
  computeCaptainBonuses,
  computeModuleCost,
  computeShipStats,
  createShipConfigFromAppearance,
  getShipBuildBudget,
  getShipXpToNextLevel,
} from '../core/spaceContract';
import {
  CREW_BAY_LEVELS,
  FOOD_BAY_LEVELS,
  RESOURCE_META,
  RESOURCE_TYPES,
  ResourceBag,
  ShipModuleCategory,
  ShipTechLevels,
  ShopConsumableId,
  SpaceInventory,
  canAffordCost,
  getFuelTankCapacity,
  getShipCrewCapacity,
  getShipFoodCharges,
  getShipModuleUnlockCost,
  makeModuleUnlockKey,
} from '../core/spaceEconomy';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  startPacedLoop,
} from '../three/webglUtils';
import { animateShipThrusters, buildSpaceshipMesh } from '../three/shipModel';
import { spaceAudio } from '../core/audioEngine';
import { EquipmentShopPanel } from './EquipmentShopPanel';

interface ShipBuilderProps {
  species: string;
  appearance: CreatureAppearance;
  heroLevel: number;
  heroStats: CoreStats;
  shipLevel: number;
  shipXp: number;
  shipBuildBonusPoints: number;
  shipConfig: ShipConfig;
  money: number;
  stage2DnaReserve: number;
  resources: ResourceBag;
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  squadCount: number;
  unlockedModules: string[];
  onChangeShipConfig: (next: ShipConfig) => void;
  onUnlockModule: (category: ShipModuleCategory, option: ShipModuleOption) => boolean;
  onBuyConsumable: (id: ShopConsumableId) => void;
  onUpgradeLaser: () => void;
  onUpgradeBooster: () => void;
  onUpgradeFuelTank: () => void;
  onUpgradeMissile: () => void;
  onUpgradeThermoGun: () => void;
  onUpgradeAtmoGun: () => void;
  onUpgradeCrewBay: () => void;
  onUpgradeFoodBay: () => void;
  onOpenDnaConverter: () => void;
  onLaunchToSpace: () => void;
}

type BuilderCategory =
  | 'hull'
  | 'cockpit'
  | 'wings'
  | 'engine'
  | 'weapon'
  | 'accessory'
  | 'modules'
  | 'paint'
  | 'equipment';

const PALETTE_SWATCHES = [
  '#E87A30',
  '#F5C242',
  '#48BFE3',
  '#54B878',
  '#D6495B',
  '#8C6DF0',
  '#F0F4F8',
  '#3A506B',
  '#FF6B35',
  '#2EC4B6',
];

function getPartHighlightTags(opt: ShipModuleOption): { label: string; color: string }[] {
  const tags: { label: string; score: number; color: string }[] = [];
  if (opt.speed >= 15) tags.push({ label: `Скорость +${opt.speed}`, score: opt.speed, color: '#48BFE3' });
  if (opt.shield >= 35) tags.push({ label: `Щит +${opt.shield}`, score: opt.shield * 0.4, color: '#54B878' });
  if (opt.energy >= 35) tags.push({ label: `Энергия +${opt.energy}`, score: opt.energy * 0.4, color: '#F5C242' });
  if (opt.warp >= 12) tags.push({ label: `Варп +${opt.warp}`, score: opt.warp * 1.3, color: '#88C8FF' });
  if (opt.weapon >= 18) tags.push({ label: `Урон +${opt.weapon}`, score: opt.weapon * 0.8, color: '#E87A30' });
  if (opt.cargo >= 8) tags.push({ label: `Трюм +${opt.cargo}`, score: opt.cargo * 1.9, color: '#B8D4E8' });
  tags.sort((a, b) => b.score - a.score);
  return tags.slice(0, 3).map(({ label, color }) => ({ label, color }));
}

export const ShipBuilder: React.FC<ShipBuilderProps> = ({
  species,
  appearance,
  heroLevel,
  heroStats,
  shipLevel,
  shipXp,
  shipBuildBonusPoints,
  shipConfig,
  money,
  stage2DnaReserve,
  resources,
  inventory,
  tech,
  squadCount,
  unlockedModules,
  onChangeShipConfig,
  onUnlockModule,
  onBuyConsumable,
  onUpgradeLaser,
  onUpgradeBooster,
  onUpgradeFuelTank,
  onUpgradeMissile,
  onUpgradeThermoGun,
  onUpgradeAtmoGun,
  onUpgradeCrewBay,
  onUpgradeFoodBay,
  onOpenDnaConverter,
  onLaunchToSpace,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [category, setCategory] = useState<BuilderCategory>('hull');

  const shipHolderRef = useRef<THREE.Group | null>(null);
  const shipMeshRef = useRef<THREE.Group | null>(null);

  const computedStats = useMemo(
    () => computeShipStats(shipConfig, heroStats),
    [shipConfig, heroStats],
  );
  const captainBonuses = useMemo(() => computeCaptainBonuses(heroStats), [heroStats]);
  const buildBudget = useMemo(
    () => getShipBuildBudget(shipLevel, shipBuildBonusPoints),
    [shipLevel, shipBuildBonusPoints],
  );
  const xpToNext = useMemo(() => getShipXpToNextLevel(shipLevel), [shipLevel]);
  const budgetRemaining = buildBudget - computedStats.buildCost;
  const isOverBudget = budgetRemaining < 0;
  const budgetUsagePct = Math.min(
    100,
    Math.round((computedStats.buildCost / Math.max(1, buildBudget)) * 100),
  );

  // Инициализация 3D-ангара один раз (корабль строго по центру между левой и правой панелями)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#13212E');
    scene.fog = new THREE.Fog('#13212E', 22, 65);

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      200,
    );
    camera.position.set(5.8, 3.35, 7.6);

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 14.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    scene.add(new THREE.HemisphereLight('#A8DCFA', '#1A2D3D', 1.15));
    const keyLight = new THREE.DirectionalLight('#FFF0D4', 1.9);
    keyLight.position.set(6, 9, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#48BFE3', 1.15);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    const deckMat = new THREE.MeshStandardMaterial({
      color: '#253746',
      roughness: 0.55,
      metalness: 0.48,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#3A5164',
      roughness: 0.38,
      metalness: 0.62,
    });
    const armMat = new THREE.MeshStandardMaterial({
      color: '#D99B38',
      roughness: 0.42,
      metalness: 0.45,
    });
    const cyanLightMat = new THREE.MeshBasicMaterial({ color: '#48BFE3' });

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 0.3, 36), deckMat);
    floor.position.y = -0.15;
    scene.add(floor);

    const podiumBase = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.85, 0.28, 32), steelMat);
    podiumBase.position.y = 0.14;
    scene.add(podiumBase);

    const podiumGlowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.05, 32),
      new THREE.MeshBasicMaterial({
        color: '#2B8FB5',
        transparent: true,
        opacity: 0.35,
      }),
    );
    podiumGlowDisc.rotation.x = -Math.PI / 2;
    podiumGlowDisc.position.y = 0.295;
    scene.add(podiumGlowDisc);

    const podiumRing = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.08, 10, 48), cyanLightMat);
    podiumRing.rotation.x = Math.PI / 2;
    podiumRing.position.y = 0.31;
    scene.add(podiumRing);

    for (const zPos of [-4.8, -1.6, 1.6]) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(7.8, 0.32, 10, 32, Math.PI),
        steelMat,
      );
      arch.position.set(0, 0, zPos);
      scene.add(arch);
    }

    const windowFrame = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.35, 10, 32), steelMat);
    windowFrame.position.set(0, 3.4, -7.2);
    scene.add(windowFrame);

    const stars = createStarfieldPoints(600, 18, 45);
    stars.position.set(0, 3.5, -18);
    scene.add(stars);

    const arms: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.55, 14), steelMat);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.85, 12), armMat);
      upper.position.set(-side * 0.32, -0.92, 0.25);
      upper.rotation.z = -side * 0.34;
      upper.rotation.x = 0.26;
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), steelMat);
      elbow.position.set(-side * 0.64, -1.78, 0.48);
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.45, 12), armMat);
      forearm.position.set(-side * 1.1, -2.25, 0.78);
      forearm.rotation.z = -side * 0.72;
      forearm.rotation.x = 0.32;
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.25, 10), steelMat);
      wrist.position.set(-side * 1.54, -2.68, 1.05);
      const clawL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.12), cyanLightMat);
      clawL.position.set(-side * 1.66, -2.88, 1.12);
      const clawR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.12), cyanLightMat);
      clawR.position.set(-side * 1.44, -2.88, 1.12);
      arm.add(shoulder, upper, elbow, forearm, wrist, clawL, clawR);
      arm.position.set(side * 4.3, 5.25, -1.4);
      arm.userData.side = side;
      scene.add(arm);
      arms.push(arm);
    }

    const shipHolder = new THREE.Group();
    shipHolder.position.set(0, 1.65, 0);
    scene.add(shipHolder);
    shipHolderRef.current = shipHolder;

    const initialShip = buildSpaceshipMesh(shipConfig, tech);
    shipHolder.add(initialShip);
    shipMeshRef.current = initialShip;

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (_dt, elapsed) => {
      shipHolder.position.y = 1.65 + Math.sin(elapsed * 1.8) * 0.1;
      shipHolder.rotation.y = Math.sin(elapsed * 0.35) * 0.14;
      if (shipMeshRef.current) {
        animateShipThrusters(shipMeshRef.current, elapsed, 0.72);
      }
      arms.forEach((a, idx) => {
        const side = (a.userData.side as number) || 1;
        a.rotation.z = side * (0.08 + Math.sin(elapsed * 1.1 + idx * 2) * 0.06);
      });
      controls.update();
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

  useEffect(() => {
    const holder = shipHolderRef.current;
    if (!holder) return;
    if (shipMeshRef.current) {
      holder.remove(shipMeshRef.current);
      disposeObject3D(shipMeshRef.current);
    }
    const nextShip = buildSpaceshipMesh(shipConfig, tech);
    holder.add(nextShip);
    shipMeshRef.current = nextShip;
  }, [shipConfig, tech]);

  const activeCategoryMeta: {
    catKey: 'hull' | 'cockpit' | 'wings' | 'engine' | 'weapon' | 'accessory';
    idKey: keyof Pick<
      ShipConfig,
      'hullId' | 'cockpitId' | 'wingsId' | 'engineId' | 'weaponId' | 'accessoryId'
    >;
    scaleKey: keyof ShipPartScales;
    title: string;
    items: ShipModuleOption[];
  } | null = useMemo(() => {
    switch (category) {
      case 'hull':
        return { catKey: 'hull', idKey: 'hullId', scaleKey: 'hull', title: 'Корпус', items: SHIP_HULLS };
      case 'cockpit':
        return { catKey: 'cockpit', idKey: 'cockpitId', scaleKey: 'cockpit', title: 'Кабина', items: SHIP_COCKPITS };
      case 'wings':
        return { catKey: 'wings', idKey: 'wingsId', scaleKey: 'wings', title: 'Крылья', items: SHIP_WINGS };
      case 'engine':
        return { catKey: 'engine', idKey: 'engineId', scaleKey: 'engine', title: 'Двигатели', items: SHIP_ENGINES };
      case 'weapon':
        return { catKey: 'weapon', idKey: 'weaponId', scaleKey: 'weapon', title: 'Оружие', items: SHIP_WEAPONS };
      case 'accessory':
        return {
          catKey: 'accessory',
          idKey: 'accessoryId',
          scaleKey: 'accessory',
          title: 'Обвес',
          items: SHIP_ACCESSORIES,
        };
      default:
        return null;
    }
  }, [category]);

  const currentScale = activeCategoryMeta ? shipConfig.scales[activeCategoryMeta.scaleKey] : 1.0;
  const currentOption = activeCategoryMeta
    ? activeCategoryMeta.items[shipConfig[activeCategoryMeta.idKey]] ?? activeCategoryMeta.items[0]
    : null;
  const currentPartCost = currentOption ? computeModuleCost(currentOption, currentScale) : 0;

  const updatePartScale = (nextScaleRaw: number) => {
    if (!activeCategoryMeta) return;
    const nextScale = Number(clamp(nextScaleRaw, 0.7, 1.8).toFixed(2));
    onChangeShipConfig({
      ...shipConfig,
      scales: {
        ...shipConfig.scales,
        [activeCategoryMeta.scaleKey]: nextScale,
      },
    });
  };

  const applySpeciesColors = () => {
    spaceAudio.playClick();
    onChangeShipConfig({
      ...shipConfig,
      primaryColor: appearance.primaryColor || '#E87A30',
      secondaryColor: appearance.secondaryColor || '#F5C242',
      accentColor: appearance.patternColor || '#48BFE3',
      canopyColor: '#56CFE1',
    });
  };

  const resetBalancedBuild = () => {
    spaceAudio.playClick();
    const balanced = createShipConfigFromAppearance(appearance);
    onChangeShipConfig({
      ...balanced,
      primaryColor: shipConfig.primaryColor,
      secondaryColor: shipConfig.secondaryColor,
      accentColor: shipConfig.accentColor,
      canopyColor: shipConfig.canopyColor,
    });
  };

  const tabs: { id: BuilderCategory; label: string }[] = [
    { id: 'hull', label: 'Корпус' },
    { id: 'cockpit', label: 'Кабина' },
    { id: 'wings', label: 'Крылья' },
    { id: 'engine', label: 'Двигатели' },
    { id: 'weapon', label: 'Оружие' },
    { id: 'modules', label: 'Баки·Ракеты' },
    { id: 'accessory', label: 'Обвес' },
    { id: 'paint', label: 'Окраска' },
    { id: 'equipment', label: 'Снаряж.' },
  ];

  const statRows = [
    {
      label: 'Скорость',
      value: computedStats.speed,
      pct: computedStats.percents.speedPct,
      color: '#48BFE3',
      icon: Rocket,
      suffix: '',
    },
    {
      label: 'Щит / Броня',
      value: computedStats.shield,
      pct: computedStats.percents.shieldPct,
      color: '#54B878',
      icon: Shield,
      suffix: '',
    },
    {
      label: 'Энергия',
      value: computedStats.maxEnergy,
      pct: computedStats.percents.energyPct,
      color: '#F5C242',
      icon: Zap,
      suffix: '',
    },
    {
      label: 'Дальность варпа',
      value: computedStats.warpRange,
      pct: computedStats.percents.warpPct,
      color: '#88C8FF',
      icon: Compass,
      suffix: ' пк',
    },
    {
      label: 'Оружие',
      value: computedStats.weaponPower,
      pct: computedStats.percents.weaponPct,
      color: '#E87A30',
      icon: Crosshair,
      suffix: '',
    },
    {
      label: 'Трюм',
      value: computedStats.cargoCapacity,
      pct: computedStats.percents.cargoPct,
      color: '#B8D4E8',
      icon: Package,
      suffix: ' сл.',
    },
  ];

  const tierStyle = (tier: 1 | 2 | 3) => {
    if (tier === 3) return 'bg-[#3B2016] text-[#F5A342] border-[#E87A30]/60';
    if (tier === 2) return 'bg-[#292A19] text-[#F5C242] border-[#F5C242]/50';
    return 'bg-[#142B3A] text-[#7CE2FF] border-[#48BFE3]/40';
  };

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="shipbuilder-canvas"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* ЛЕВАЯ ПАНЕЛЬ: ДЕТАЛИ КОРАБЛЯ, РАЗМЕРЫ, ОКРАСКА И СНАРЯЖЕНИЕ */}
      <aside
        data-testid="builder-parts-panel"
        className="fixed left-4 top-[78px] bottom-20 z-20 w-[348px] max-w-[45vw] hud-panel rounded-2xl p-3.5 flex flex-col gap-2.5 overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#48BFE3]/25 pb-2">
          <div>
            <h2 className="font-display font-bold text-base text-[#EAF4FA] leading-tight">
              {category === 'equipment'
                ? 'Снаряжение и Модули'
                : category === 'modules'
                  ? 'Баки, Ракеты и Пушки'
                  : 'Детали корабля'}
            </h2>
            <p className="text-[11px] text-[#8FAEC4]">
              Флагман «{species}» · вращайте 3D-модель
            </p>
          </div>
          <button
            type="button"
            onClick={applySpeciesColors}
            title="Применить цвета вида из Этапа 2"
            aria-label="Применить цвета вида"
            className="p-1.5 rounded-lg bg-[#1A2F40] hover:bg-[#244158] border border-[#48BFE3]/40 text-[#48BFE3] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* 9 вкладок (3x3) */}
        <div className="grid grid-cols-3 gap-1">
          {tabs.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`builder-tab-${tab.id}`}
                onClick={() => {
                  spaceAudio.playClick();
                  setCategory(tab.id);
                }}
                className={`px-1.5 py-1.5 rounded-lg text-[11px] font-display font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                  active
                    ? tab.id === 'equipment'
                      ? 'bg-[#E87A30] text-white'
                      : tab.id === 'modules'
                        ? 'bg-[#48BFE3] text-[#0B1722]'
                        : 'bg-[#F5C242] text-[#111E28]'
                    : 'bg-[#192A38] text-[#B8D0E0] hover:bg-[#22384A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Регулятор размера выбранной детали (0.7x .. 1.8x) */}
        {activeCategoryMeta && (
          <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/35 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-display font-semibold text-[#CBE2F2]">
                <Sliders className="w-3.5 h-3.5 text-[#48BFE3]" />
                <span>Размер: {activeCategoryMeta.title}</span>
              </span>
              <span className="hud-num font-bold text-[#F5C242]">
                {currentScale.toFixed(2)}× · {currentPartCost} очк.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Уменьшить деталь"
                disabled={currentOption?.baseCost === 0 || currentScale <= 0.7}
                onClick={() => {
                  spaceAudio.playClick();
                  updatePartScale(currentScale - 0.1);
                }}
                className="p-1 rounded-md bg-[#1B3142] hover:bg-[#25445C] disabled:opacity-40 text-[#CFE4F2] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                aria-label={`Размер детали: ${activeCategoryMeta.title}`}
                data-testid="part-scale-slider"
                min={0.7}
                max={1.8}
                step={0.05}
                disabled={currentOption?.baseCost === 0}
                value={currentScale}
                onChange={(e) => updatePartScale(Number(e.target.value))}
                className="flex-1 accent-[#F5C242] cursor-pointer h-1.5 bg-[#1C3244] rounded-lg"
              />

              <button
                type="button"
                aria-label="Увеличить деталь"
                disabled={currentOption?.baseCost === 0 || currentScale >= 1.8}
                onClick={() => {
                  spaceAudio.playClick();
                  updatePartScale(currentScale + 0.1);
                }}
                className="p-1 rounded-md bg-[#1B3142] hover:bg-[#25445C] disabled:opacity-40 text-[#CFE4F2] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex justify-between text-[10px] text-[#7F9EB4]">
              <span>0.7× (эконом)</span>
              <span>1.0× (норма)</span>
              <span>1.8× (гигант)</span>
            </div>
          </div>
        )}

        {/* Список деталей / Баков-Ракет-Пушек / окраски / магазина снаряжения */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-1.5">
          {category === 'equipment' ? (
            <EquipmentShopPanel
              compact
              money={money}
              resources={resources}
              inventory={inventory}
              tech={tech}
              onBuyConsumable={onBuyConsumable}
              onUpgradeLaser={onUpgradeLaser}
              onUpgradeBooster={onUpgradeBooster}
              onUpgradeFuelTank={onUpgradeFuelTank}
              onUpgradeMissile={onUpgradeMissile}
              onUpgradeThermoGun={onUpgradeThermoGun}
              onUpgradeAtmoGun={onUpgradeAtmoGun}
              onUpgradeCrewBay={onUpgradeCrewBay}
              onUpgradeFoodBay={onUpgradeFoodBay}
            />
          ) : category === 'modules' ? (
            <div className="space-y-3" data-testid="builder-special-modules">
              {(
                [
                  {
                    sectionTitle: 'ТОПЛИВНЫЕ БАКИ (БАКИ)',
                    accent: '#48BFE3',
                    catKey: 'fuelTank' as const,
                    idKey: 'fuelTankId' as const,
                    items: SHIP_FUEL_TANKS,
                  },
                  {
                    sectionTitle: 'РАКЕТНЫЕ ПОДЫ (РАКЕТЫ [8])',
                    accent: '#E87A30',
                    catKey: 'missilePod' as const,
                    idKey: 'missilePodId' as const,
                    items: SHIP_MISSILE_PODS,
                  },
                  {
                    sectionTitle: 'ТЕРРАФОРМ-ПУШКИ (ПУШКИ)',
                    accent: '#54B878',
                    catKey: 'terraformGun' as const,
                    idKey: 'terraformGunId' as const,
                    items: SHIP_TERRAFORM_GUNS,
                  },
                ] as const
              ).map((sec) => {
                const selectedId = shipConfig[sec.idKey] ?? 0;
                return (
                  <div key={sec.catKey} className="space-y-1.5">
                    <div
                      className="text-[10px] font-display font-extrabold tracking-wider uppercase px-1"
                      style={{ color: sec.accent }}
                    >
                      {sec.sectionTitle}
                    </div>
                    {sec.items.map((opt) => {
                      const selected = selectedId === opt.id;
                      const unlockCost = getShipModuleUnlockCost(sec.catKey, opt);
                      const unlockKey = makeModuleUnlockKey(sec.catKey, opt.id);
                      const isUnlocked =
                        !unlockCost || selected || unlockedModules.includes(unlockKey);
                      const canUnlock = unlockCost
                        ? canAffordCost(money, resources, unlockCost)
                        : true;

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (!isUnlocked) {
                              const ok = onUnlockModule(sec.catKey, opt);
                              if (ok) {
                                spaceAudio.playVictory();
                                onChangeShipConfig({
                                  ...shipConfig,
                                  [sec.idKey]: opt.id,
                                });
                              }
                              return;
                            }
                            spaceAudio.playClick();
                            onChangeShipConfig({
                              ...shipConfig,
                              [sec.idKey]: opt.id,
                            });
                          }}
                          className={`w-full text-left p-2 rounded-xl border transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#213B4F] border-[#F5C242] shadow-md'
                              : isUnlocked
                                ? 'bg-[#142330] border-[#48BFE3]/25 hover:border-[#48BFE3]/65'
                                : 'bg-[#111C27] border-[#E87A30]/35 hover:border-[#F5C242]/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`text-[9px] font-display font-bold px-1.5 py-0.5 rounded border shrink-0 ${tierStyle(opt.tier)}`}
                              >
                                Т{opt.tier}
                              </span>
                              {!isUnlocked && <Lock className="w-3 h-3 text-[#F5C242] shrink-0" />}
                              <span className="font-display font-semibold text-xs text-[#EAF4FA] truncate">
                                {opt.name}
                              </span>
                            </div>
                            <span
                              className={`hud-num text-[11px] font-bold shrink-0 ${
                                selected ? 'text-[#F5C242]' : 'text-[#8ECAE6]'
                              }`}
                            >
                              {opt.baseCost} очк.
                            </span>
                          </div>
                          <p className="text-[10px] text-[#90ACC0] mt-0.5 leading-snug">{opt.desc}</p>

                          {!isUnlocked && unlockCost && (
                            <div className="mt-1.5 pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-1">
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`hud-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                    money >= unlockCost.money
                                      ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
                                      : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
                                  }`}
                                >
                                  {unlockCost.money} Д.
                                </span>
                                {RESOURCE_TYPES.map((rk) => {
                                  const req = unlockCost.resources[rk] || 0;
                                  if (req <= 0) return null;
                                  const rMeta = RESOURCE_META[rk];
                                  const enough = (resources[rk] || 0) >= req;
                                  return (
                                    <span
                                      key={rk}
                                      className="hud-num text-[10px] font-semibold px-1.5 py-0.5 rounded border"
                                      style={{
                                        backgroundColor: enough
                                          ? rMeta.bgColor
                                          : 'rgba(120, 32, 32, 0.35)',
                                        borderColor: enough ? `${rMeta.color}88` : '#F05D5E',
                                        color: enough ? rMeta.color : '#FF9496',
                                      }}
                                    >
                                      {rMeta.shortName} {req}
                                    </span>
                                  );
                                })}
                              </div>
                              <span
                                className={`text-[10px] font-display font-bold ${
                                  canUnlock ? 'text-[#54B878]' : 'text-[#FF8D8E]'
                                }`}
                              >
                                {canUnlock ? 'Открыть' : 'Нужны ресурсы'}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ) : activeCategoryMeta ? (
            activeCategoryMeta.items.map((opt) => {
              const selected = shipConfig[activeCategoryMeta.idKey] === opt.id;
              const costAtScale = computeModuleCost(opt, currentScale);
              const tags = getPartHighlightTags(opt);
              const unlockCost = getShipModuleUnlockCost(activeCategoryMeta.catKey, opt);
              const unlockKey = makeModuleUnlockKey(activeCategoryMeta.catKey, opt.id);
              const isUnlocked =
                !unlockCost || selected || unlockedModules.includes(unlockKey);
              const canUnlock = unlockCost ? canAffordCost(money, resources, unlockCost) : true;

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (!isUnlocked) {
                      const ok = onUnlockModule(activeCategoryMeta.catKey, opt);
                      if (ok) {
                        spaceAudio.playVictory();
                        onChangeShipConfig({
                          ...shipConfig,
                          [activeCategoryMeta.idKey]: opt.id,
                        });
                      }
                      return;
                    }
                    spaceAudio.playClick();
                    onChangeShipConfig({
                      ...shipConfig,
                      [activeCategoryMeta.idKey]: opt.id,
                    });
                  }}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#213B4F] border-[#F5C242] shadow-md'
                      : isUnlocked
                        ? 'bg-[#142330] border-[#48BFE3]/25 hover:border-[#48BFE3]/65'
                        : 'bg-[#111C27] border-[#E87A30]/35 hover:border-[#F5C242]/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[9px] font-display font-bold px-1.5 py-0.5 rounded border shrink-0 ${tierStyle(opt.tier)}`}
                      >
                        Т{opt.tier}
                      </span>
                      {!isUnlocked && <Lock className="w-3 h-3 text-[#F5C242] shrink-0" />}
                      <span className="font-display font-semibold text-xs text-[#EAF4FA] truncate">
                        {opt.name}
                      </span>
                    </div>
                    <span
                      className={`hud-num text-[11px] font-bold shrink-0 ${
                        selected ? 'text-[#F5C242]' : 'text-[#8ECAE6]'
                      }`}
                    >
                      {costAtScale} очк.
                    </span>
                  </div>
                  <p className="text-[11px] text-[#90ACC0] mt-0.5 leading-snug">{opt.desc}</p>

                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {tags.map((t) => (
                        <span
                          key={t.label}
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#0F1B26] border border-white/10"
                          style={{ color: t.color }}
                        >
                          {t.label}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Цена разблокировки продвинутых деталей (Tier 2 / Tier 3) в Деньгах + ресурсах */}
                  {!isUnlocked && unlockCost && (
                    <div className="mt-2 pt-1.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-1">
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`hud-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            money >= unlockCost.money
                              ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
                              : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
                          }`}
                        >
                          {unlockCost.money} Д.
                        </span>
                        {RESOURCE_TYPES.map((rk) => {
                          const req = unlockCost.resources[rk] || 0;
                          if (req <= 0) return null;
                          const rMeta = RESOURCE_META[rk];
                          const enough = (resources[rk] || 0) >= req;
                          return (
                            <span
                              key={rk}
                              className="hud-num text-[10px] font-semibold px-1.5 py-0.5 rounded border"
                              style={{
                                backgroundColor: enough
                                  ? rMeta.bgColor
                                  : 'rgba(120, 32, 32, 0.35)',
                                borderColor: enough ? `${rMeta.color}88` : '#F05D5E',
                                color: enough ? rMeta.color : '#FF9496',
                              }}
                            >
                              {rMeta.shortName} {req}
                            </span>
                          );
                        })}
                      </div>
                      <span
                        className={`text-[10px] font-display font-bold ${
                          canUnlock ? 'text-[#54B878]' : 'text-[#FF8D8E]'
                        }`}
                      >
                        {canUnlock ? 'Открыть' : 'Нужны ресурсы'}
                      </span>
                    </div>
                  )}
                </button>
              );
            })
          ) : (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={applySpeciesColors}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-[#1F3A4D] hover:bg-[#294C64] border border-[#48BFE3]/50 text-xs font-semibold text-[#EAF4FA] cursor-pointer"
              >
                <Palette className="w-4 h-4 text-[#F5C242]" />
                <span>Автоподбор цветов вида (Этап 2)</span>
              </button>

              {(
                [
                  { label: 'Основной корпус', key: 'primaryColor' },
                  { label: 'Вторичная броня', key: 'secondaryColor' },
                  { label: 'Акцентные полосы', key: 'accentColor' },
                  { label: 'Стекло кабины', key: 'canopyColor' },
                ] as const
              ).map(({ label, key }) => (
                <div key={key} className="space-y-1.5">
                  <div className="text-xs text-[#9AB6CA] font-medium">{label}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PALETTE_SWATCHES.map((hex) => {
                      const active = shipConfig[key].toLowerCase() === hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`${label}: ${hex}`}
                          onClick={() => {
                            spaceAudio.playClick();
                            onChangeShipConfig({ ...shipConfig, [key]: hex });
                          }}
                          className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                            active
                              ? 'border-white scale-110'
                              : 'border-[#101C26] hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* ПРАВАЯ ПАНЕЛЬ: УРОВЕНЬ КОРАБЛЯ, ОЧКИ СБОРКИ, ХАРАКТЕРИСТИКИ И ОБМЕН ДНК */}
      <aside
        data-testid="builder-stats-panel"
        className="fixed right-4 top-[78px] bottom-20 z-20 w-[298px] max-w-[42vw] hud-panel rounded-2xl p-3.5 flex flex-col gap-3 overflow-y-auto"
      >
        <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/35 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-sm text-[#EAF4FA] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#F5C242]" />
              <span>Корабль Ур.{shipLevel}</span>
            </span>
            <span className="hud-num text-[11px] font-semibold text-[#48BFE3]">
              {shipXp}/{xpToNext} XP
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#0A141D] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#48BFE3] transition-all"
              style={{ width: `${Math.min(100, Math.round((shipXp / Math.max(1, xpToNext)) * 100))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#83A4BA]">
            <span>Лазер МК-{tech.laserLevel} · Форсаж МК-{tech.boosterLevel}</span>
            <button
              type="button"
              onClick={() => {
                spaceAudio.playClick();
                onOpenDnaConverter();
              }}
              className="flex items-center gap-1 text-[#54B878] hover:text-[#89F0B0] font-semibold cursor-pointer"
            >
              <Dna className="w-3 h-3" />
              <span>Обмен ДНК ({stage2DnaReserve})</span>
            </button>
          </div>
        </div>

        <div
          className={`rounded-xl p-3 border space-y-2 ${
            isOverBudget
              ? 'bg-[#2E191B] border-[#E87A30]'
              : 'bg-[#122230] border-[#54B878]/45'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-xs uppercase tracking-wide text-[#B4D0E2]">
              Очки сборки
            </span>
            <span
              data-testid="builder-budget-readout"
              className={`hud-num font-extrabold text-sm ${
                isOverBudget ? 'text-[#FF7D59]' : 'text-[#F5C242]'
              }`}
            >
              {computedStats.buildCost} / {buildBudget}
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-[#0A141D] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${budgetUsagePct}%`,
                backgroundColor: isOverBudget ? '#E85D3F' : budgetUsagePct > 88 ? '#F5C242' : '#54B878',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px]">
            {isOverBudget ? (
              <span className="text-[#FF8D70] font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Превышение: +{Math.abs(budgetRemaining)} очк.
              </span>
            ) : (
              <span className="text-[#69D18F] font-semibold">
                Свободно: {budgetRemaining} очк.
              </span>
            )}
            <button
              type="button"
              onClick={resetBalancedBuild}
              className="text-[10px] text-[#8ECAE6] hover:text-white underline cursor-pointer"
            >
              Сброс в баланс
            </button>
          </div>
        </div>

        <div className="space-y-2 flex-1">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-xs uppercase tracking-wide text-[#8ECAE6]">
              Характеристики
            </span>
            <span className="text-[10px] text-[#7E9DB3]">% от макс. класса</span>
          </div>

          {statRows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.label} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-[#B4CEE0]">
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: row.color }} />
                    <span>{row.label}</span>
                  </span>
                  <span className="hud-num font-bold text-[#EAF4FA]">
                    {row.value}
                    {row.suffix}{' '}
                    <span className="text-[10px] font-semibold" style={{ color: row.color }}>
                      ({row.pct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#0E1A24] overflow-hidden relative">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/20"
                    style={{ left: '30%' }}
                    aria-hidden="true"
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/20"
                    style={{ left: '50%' }}
                    aria-hidden="true"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Карточка прокачки «Десантный отсек (X/6 мест)» */}
        {(() => {
          const crewLvl = Math.max(1, Math.min(4, tech.crewBayLevel ?? 1));
          const crewCap = getShipCrewCapacity(crewLvl);
          const nextCrew = crewLvl < 4 ? CREW_BAY_LEVELS[crewLvl + 1] : null;
          const canUpgradeCrew = nextCrew?.upgradeCost
            ? canAffordCost(money, resources, nextCrew.upgradeCost)
            : false;
          const aliveReady = Math.min(squadCount, crewCap);
          return (
            <div
              data-testid="builder-crew-bay-card"
              className="rounded-xl bg-[#11202D] border border-[#54B878]/45 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Users className="w-3.5 h-3.5 text-[#54B878] shrink-0" />
                  <span className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                    Десантный отсек ({crewCap}/6 мест)
                  </span>
                </div>
                <span className="hud-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#142D24] text-[#54B878] border border-[#54B878]/50 shrink-0">
                  Ур.{crewLvl}/4
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#9BB9CE]">На борту:</span>
                <span
                  data-testid="builder-crew-readout"
                  className={`hud-num font-bold ${
                    aliveReady < crewCap ? 'text-[#F5C242]' : 'text-[#54B878]'
                  }`}
                >
                  Десант: {aliveReady}/{crewCap}
                </span>
              </div>

              {aliveReady < crewCap && (
                <div className="text-[10px] text-[#F5C242] leading-snug">
                  Слетайте на родную планету, чтобы добрать бойцов
                </div>
              )}

              {nextCrew && nextCrew.upgradeCost ? (
                <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] text-[#A8C4D8]">
                      Ур.{nextCrew.level}: до {nextCrew.capacity} бойцов
                    </span>
                    <button
                      type="button"
                      data-testid="builder-upgrade-crew-bay-btn"
                      disabled={!canUpgradeCrew}
                      onClick={() => {
                        spaceAudio.playVictory();
                        onUpgradeCrewBay();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[10px] shrink-0 cursor-pointer"
                    >
                      Улучшить
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span
                      className={`hud-num text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                        money >= nextCrew.upgradeCost.money
                          ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
                          : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
                      }`}
                    >
                      {nextCrew.upgradeCost.money} Д.
                    </span>
                    {RESOURCE_TYPES.map((rk) => {
                      const req = nextCrew.upgradeCost?.resources[rk] || 0;
                      if (req <= 0) return null;
                      const meta = RESOURCE_META[rk];
                      const enough = (resources[rk] || 0) >= req;
                      return (
                        <span
                          key={rk}
                          className="hud-num text-[9px] font-semibold px-1 py-0.5 rounded border"
                          style={{
                            backgroundColor: enough ? meta.bgColor : 'rgba(120, 32, 32, 0.35)',
                            borderColor: enough ? `${meta.color}88` : '#F05D5E',
                            color: enough ? meta.color : '#FF9496',
                          }}
                        >
                          {meta.shortName} {req}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[10px] text-[#54B878] font-semibold pt-0.5">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Максимум: 6 бойцов в отряде</span>
                </div>
              )}
            </div>
          );
        })()}

        {/* Карточка прокачки «Припасы десанта: X/3 еды» */}
        {(() => {
          const foodLvl = Math.max(1, Math.min(3, tech.foodBayLevel ?? 1));
          const foodCharges = getShipFoodCharges(foodLvl);
          const nextFood = foodLvl < 3 ? FOOD_BAY_LEVELS[foodLvl + 1] : null;
          const canUpgradeFood = nextFood?.upgradeCost
            ? canAffordCost(money, resources, nextFood.upgradeCost)
            : false;
          return (
            <div
              data-testid="builder-food-bay-card"
              className="rounded-xl bg-[#11202D] border border-[#F5C242]/45 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Utensils className="w-3.5 h-3.5 text-[#F5C242] shrink-0" />
                  <span
                    data-testid="builder-food-readout"
                    className="font-display font-bold text-xs text-[#EAF4FA] truncate"
                  >
                    Припасы десанта: {foodCharges}/3 еды
                  </span>
                </div>
                <span className="hud-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#2A2212] text-[#F5C242] border border-[#F5C242]/50 shrink-0">
                  Ур.{foodLvl}/3
                </span>
              </div>

              <div className="text-[10px] text-[#9BB9CE] leading-snug">
                Полевой паёк на наземную высадку: {foodCharges}{' '}
                {foodCharges === 1 ? 'порция' : 'порции'}
              </div>

              {nextFood && nextFood.upgradeCost ? (
                <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] text-[#A8C4D8]">
                      Ур.{nextFood.level}: {nextFood.charges} порции еды
                    </span>
                    <button
                      type="button"
                      data-testid="builder-upgrade-food-bay-btn"
                      disabled={!canUpgradeFood}
                      onClick={() => {
                        spaceAudio.playVictory();
                        onUpgradeFoodBay();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[10px] shrink-0 cursor-pointer"
                    >
                      Улучшить
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span
                      className={`hud-num text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                        money >= nextFood.upgradeCost.money
                          ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
                          : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
                      }`}
                    >
                      {nextFood.upgradeCost.money} Д.
                    </span>
                    {RESOURCE_TYPES.map((rk) => {
                      const req = nextFood.upgradeCost?.resources[rk] || 0;
                      if (req <= 0) return null;
                      const meta = RESOURCE_META[rk];
                      const enough = (resources[rk] || 0) >= req;
                      return (
                        <span
                          key={rk}
                          className="hud-num text-[9px] font-semibold px-1 py-0.5 rounded border"
                          style={{
                            backgroundColor: enough ? meta.bgColor : 'rgba(120, 32, 32, 0.35)',
                            borderColor: enough ? `${meta.color}88` : '#F05D5E',
                            color: enough ? meta.color : '#FF9496',
                          }}
                        >
                          {meta.shortName} {req}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[10px] text-[#54B878] font-semibold pt-0.5">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Максимум: 3 порции еды на высадку</span>
                </div>
              )}
            </div>
          );
        })()}

        {/* Сводка спецмодулей: Запас топлива, Ракеты [4]/[R] и Терраформ-пушки */}
        <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/25 p-2.5 grid grid-cols-3 gap-1.5 text-center">
          <div>
            <div className="text-[9px] text-[#7E9DB3] uppercase">Бак Ур.{tech.fuelTankLevel}</div>
            <div className="hud-num text-xs font-bold text-[#48BFE3]">
              {getFuelTankCapacity(tech.fuelTankLevel)} ед.
            </div>
          </div>
          <div>
            <div className="text-[9px] text-[#7E9DB3] uppercase">Ракеты [4]</div>
            <div className="hud-num text-xs font-bold text-[#E87A30]">
              {inventory.missilesCount} шт
            </div>
          </div>
          <div>
            <div className="text-[9px] text-[#7E9DB3] uppercase">Т/А пушки</div>
            <div className="hud-num text-xs font-bold text-[#54B878]">
              Ур.{tech.thermoGunLevel}/{tech.atmoGunLevel}
            </div>
          </div>
        </div>

        <div className="border-t border-[#48BFE3]/25 pt-2 text-[10px] text-[#83A2B8] space-y-0.5 leading-snug">
          <div className="text-[#C4DCEB] font-semibold">
            Капитан Ур.{heroLevel} (из Этапа 2) · Десант:{' '}
            {Math.min(squadCount, getShipCrewCapacity(tech.crewBayLevel))}/
            {getShipCrewCapacity(tech.crewBayLevel)}
          </div>
          <div>
            Пассивные бонусы: +{captainBonuses.warpRangeBonus} пк варп · +{captainBonuses.armorBonus}{' '}
            броня · ×{captainBonuses.terraformingSpeedMult} терраформ.
          </div>
        </div>
      </aside>

      {/* Нижняя панель действий ангара (без возврата на космодром) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
        <div className="pointer-events-auto hud-panel rounded-2xl px-4 py-2.5 flex items-center gap-3">
          <button
            type="button"
            disabled={isOverBudget}
            onClick={() => {
              if (isOverBudget) return;
              spaceAudio.playWarp();
              onLaunchToSpace();
            }}
            className={`flex items-center gap-2 px-5 py-2 rounded-xl border text-sm font-display font-bold whitespace-nowrap shadow-lg transition-all ${
              isOverBudget
                ? 'bg-[#3A2220] border-[#E87A30]/50 text-[#F29C78] cursor-not-allowed'
                : 'bg-[#E87A30] hover:bg-[#F38C45] border-[#F5C242] text-white cursor-pointer'
            }`}
          >
            <Rocket className="w-4 h-4" />
            <span>
              {isOverBudget
                ? `Уменьшите детали (−${Math.abs(budgetRemaining)} очк.)`
                : 'Взлёт в космос!'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
