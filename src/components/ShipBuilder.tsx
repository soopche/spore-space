import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  Box,
  Check,
  Compass,
  Crosshair,
  Dna,
  Flame,
  Fuel,
  Info,
  Minus,
  Palette,
  Plus,
  Rocket,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Users,
  Utensils,
  Wind,
  Zap,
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
  SHIP_STAT_MAX,
  SHIP_TERRAFORM_GUNS,
  SHIP_WINGS,
  SHIP_WEAPONS,
  ShipConfig,
  ShipModuleOption,
  ShipPartScales,
  clamp,
  computeShipStats,
  getShipXpToNextLevel,
} from '../core/spaceContract';
import {
  ShipModuleCategory,
  ShipTechLevels,
  SpaceInventory,
  getEffectiveCrewCapacity,
  getFuelTankCapacity,
  getShipFoodCharges,
  getShipPartBuyPrice,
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
import { ShipPartIcon } from './ShipPartIcon';

interface ShipBuilderProps {
  appearance: CreatureAppearance;
  heroStats: CoreStats;
  shipLevel: number;
  shipXp: number;
  shipConfig: ShipConfig;
  money: number;
  stage2DnaReserve: number;
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  squadCount: number;
  isCoopActive?: boolean;
  unlockedModules: string[];
  onChangeShipConfig: (next: ShipConfig) => void;
  onUnlockModule: (category: ShipModuleCategory, option: ShipModuleOption) => boolean;
  onOpenDnaConverter: () => void;
  onOpenShop: () => void;
  onLaunchToSpace: () => void;
}

type BuilderCategory =
  | 'hull'
  | 'cockpit'
  | 'wings'
  | 'engine'
  | 'weapon'
  | 'modules'
  | 'accessory'
  | 'paint';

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

const DEFAULT_CAM_POS = new THREE.Vector3(5.8, 3.35, 7.6);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.5, 0);

/** Короткая суть детали (4–7 слов) для нижней строки-подсказки */
const PART_SHORT_HINTS: Record<string, string> = {
  // Корпусы
  'hull:0': 'Лёгкий базовый корпус для быстрого старта',
  'hull:1': 'Сбалансированный корпус со щитом и манёвренностью',
  'hull:2': 'Скоростной корпус для перехвата и варпа',
  'hull:3': 'Усиленная броня и вместительный грузовой отсек',
  'hull:4': 'Научный корпус с запасом щита и энергии',
  'hull:5': 'Тяжёлый дредноут с максимальной бронёй корпуса',
  // Кабины
  'cockpit:0': 'Компактная стартовая обзорная кабина',
  'cockpit:1': 'Панорамный купол с ровным балансом систем',
  'cockpit:2': 'Боевой визор — скорость и точность огня',
  'cockpit:3': 'Бронированный мостик с усиленным щитом',
  'cockpit:4': 'Био-сфера усиливает энергию и дальность варпа',
  'cockpit:5': 'Элитная рубка для дальних перелётов и боя',
  // Крылья
  'wings:0': 'Короткие базовые стабилизаторы полёта',
  'wings:1': 'Стреловидные крылья для уверенного манёвра',
  'wings:2': 'Четыре плавника для резких боевых виражей',
  'wings:3': 'Силовое кольцо укрепляет щиты корабля',
  'wings:4': 'Широкие пилоны заметно расширяют трюм',
  'wings:5': 'Солнечные паруса питают энергию и варп',
  'wings:6': 'Элитные трёхсекционные крылья флагмана',
  // Двигатели
  'engine:0': 'Компактный базовый ионный ускоритель',
  'engine:1': 'Парные сопла с ровной крейсерской тягой',
  'engine:2': 'Четыре форсажных сопла для высокой скорости',
  'engine:3': 'Турбина открывает дальние гиперпрыжки',
  'engine:4': 'Грави-ядро усиливает щиты и трюм корабля',
  'engine:5': 'Предельная скорость и межгалактический варп',
  // Оружие
  'weapon:0': 'Базовый лазерный и захватный излучатель',
  'weapon:1': 'Надёжный импульсный лазер для орбиты',
  'weapon:2': 'Спаренные пушки с высоким уроном по базам',
  'weapon:3': 'Усиленный луч захвата и расширенный трюм',
  'weapon:4': 'Фокусированный кристальный луч с энергией',
  'weapon:5': 'Тяжёлая орбитальная пушка против боссов',
  // Обвес
  'accessory:0': 'Свободный слот без внешнего модуля',
  'accessory:1': 'Шпиль разведки увеличивает дальность варпа',
  'accessory:2': 'Генератор добавляет мощный силовой щит',
  'accessory:3': 'Подвесные отсеки для флоры и существ',
  'accessory:4': 'Дополнительный реактор питает все системы',
  'accessory:5': 'Бортовые турели усиливают огневую мощь',
  // Модули
  'fuelTank:0': 'Стандартные бортовые топливные баллоны',
  'fuelTank:1': '+25% запаса форсажа, энергии и варпа',
  'fuelTank:2': '+50% запаса форсажа и дальности прыжков',
  'fuelTank:3': '+85% запаса форсажа для дальних перелётов',
  'missilePod:0': 'Базовый подкрыльевой залп из 2 ракет',
  'missilePod:1': 'Залп из 3 самонаводящихся ракет по флоту',
  'missilePod:2': 'Сдвоенные кассеты — залп из 4 ракет',
  'missilePod:3': 'Элитный торпедный залп из 6 ракет',
  'terraformGun:0': 'Базовый излучатель климата и био-сканера',
  'terraformGun:1': '+35% силы климат-луча и экономия заряда',
  'terraformGun:2': '+75% силы терраформинга и шанс бесплатного луча',
};

function getPartShortHint(category: ShipModuleCategory, opt: ShipModuleOption): string {
  const key = `${category}:${opt.id}`;
  return PART_SHORT_HINTS[key] ?? opt.desc;
}

function getReadablePartStats(opt: ShipModuleOption): { label: string; color: string }[] {
  const tags: { label: string; score: number; color: string }[] = [];
  if (opt.speed >= 8) {
    tags.push({ label: `⚡ Скор. +${opt.speed}`, score: opt.speed * 1.15, color: '#38BDF8' });
  }
  if (opt.shield >= 12) {
    tags.push({ label: `🛡 Щит +${opt.shield}`, score: opt.shield * 0.48, color: '#4ADE80' });
  }
  if (opt.weapon >= 10) {
    tags.push({ label: `🔥 Урон +${opt.weapon}`, score: opt.weapon * 0.95, color: '#FB923C' });
  }
  if (opt.warp >= 6) {
    tags.push({ label: `✨ Варп +${opt.warp}`, score: opt.warp * 1.45, color: '#93C5FD' });
  }
  if (opt.energy >= 24) {
    tags.push({ label: `⛽ Топл. +${opt.energy}`, score: opt.energy * 0.36, color: '#F5C242' });
  }
  if (opt.cargo >= 6) {
    tags.push({ label: `📦 Трюм +${opt.cargo}`, score: opt.cargo * 1.6, color: '#CBD5E1' });
  }
  tags.sort((a, b) => b.score - a.score);
  return tags.slice(0, 2).map(({ label, color }) => ({ label, color }));
}

function tierBadgeClass(tier: 1 | 2 | 3): string {
  if (tier === 3) return 'bg-[#3A214B] text-[#D8B4FE] border-[#C084FC]/60';
  if (tier === 2) return 'bg-[#1D3549] text-[#7CE2FF] border-[#38BDF8]/55';
  return 'bg-[#172834] text-[#9AB6CA] border-[#48BFE3]/25';
}

export const ShipBuilder: React.FC<ShipBuilderProps> = ({
  appearance,
  heroStats,
  shipLevel,
  shipXp,
  shipConfig,
  money,
  stage2DnaReserve,
  inventory,
  tech,
  squadCount,
  unlockedModules,
  onChangeShipConfig,
  onUnlockModule,
  onOpenDnaConverter,
  onOpenShop,
  onLaunchToSpace,
  isCoopActive = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [category, setCategory] = useState<BuilderCategory>('hull');
  const [hoveredPart, setHoveredPart] = useState<{
    category: ShipModuleCategory;
    option: ShipModuleOption;
  } | null>(null);

  const shipHolderRef = useRef<THREE.Group | null>(null);
  const shipMeshRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const computedStats = useMemo(
    () => computeShipStats(shipConfig, heroStats),
    [shipConfig, heroStats],
  );
  const xpToNext = useMemo(() => getShipXpToNextLevel(shipLevel), [shipLevel]);
  const maxFuel = getFuelTankCapacity(tech.fuelTankLevel);
  const crewCap = getEffectiveCrewCapacity(tech.crewBayLevel ?? 1, isCoopActive);
  const foodCharges = getShipFoodCharges(tech.foodBayLevel ?? 1);
  const activeCrew = Math.min(squadCount, crewCap);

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
    camera.position.copy(DEFAULT_CAM_POS);
    cameraRef.current = camera;

    const { renderer, isSoftwareGl, dispose } = createStudioRenderer(container, scene);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 14.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
    controlsRef.current = controls;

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
      controlsRef.current = null;
      cameraRef.current = null;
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
    items: ShipModuleOption[];
  } | null = useMemo(() => {
    switch (category) {
      case 'hull':
        return { catKey: 'hull', idKey: 'hullId', scaleKey: 'hull', items: SHIP_HULLS };
      case 'cockpit':
        return { catKey: 'cockpit', idKey: 'cockpitId', scaleKey: 'cockpit', items: SHIP_COCKPITS };
      case 'wings':
        return { catKey: 'wings', idKey: 'wingsId', scaleKey: 'wings', items: SHIP_WINGS };
      case 'engine':
        return { catKey: 'engine', idKey: 'engineId', scaleKey: 'engine', items: SHIP_ENGINES };
      case 'weapon':
        return { catKey: 'weapon', idKey: 'weaponId', scaleKey: 'weapon', items: SHIP_WEAPONS };
      case 'accessory':
        return {
          catKey: 'accessory',
          idKey: 'accessoryId',
          scaleKey: 'accessory',
          items: SHIP_ACCESSORIES,
        };
      default:
        return null;
    }
  }, [category]);

  const currentScale = activeCategoryMeta ? shipConfig.scales[activeCategoryMeta.scaleKey] : 1.0;

  // Подсказка внизу левой панели: наведённая или выбранная деталь текущей категории
  const activeHintText = useMemo(() => {
    if (hoveredPart) {
      return getPartShortHint(hoveredPart.category, hoveredPart.option);
    }
    if (activeCategoryMeta) {
      const selectedOpt =
        activeCategoryMeta.items.find((o) => o.id === shipConfig[activeCategoryMeta.idKey]) ??
        activeCategoryMeta.items[0];
      if (selectedOpt) return getPartShortHint(activeCategoryMeta.catKey, selectedOpt);
    }
    if (category === 'modules') {
      const selectedTank =
        SHIP_FUEL_TANKS.find((o) => o.id === shipConfig.fuelTankId) ?? SHIP_FUEL_TANKS[0];
      return getPartShortHint('fuelTank', selectedTank);
    }
    return 'Выберите цвета корпуса, брони и кабины';
  }, [hoveredPart, activeCategoryMeta, category, shipConfig]);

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

  const resetCameraView = () => {
    spaceAudio.playClick();
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.copy(DEFAULT_CAM_POS);
      controlsRef.current.target.copy(DEFAULT_CAM_TARGET);
      controlsRef.current.update();
    }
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

  const tabs: { id: BuilderCategory; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'hull', label: 'Корпус', icon: Box },
    { id: 'cockpit', label: 'Кабина', icon: Compass },
    { id: 'wings', label: 'Крылья', icon: Wind },
    { id: 'engine', label: 'Двигатели', icon: Flame },
    { id: 'weapon', label: 'Оружие', icon: Crosshair },
    { id: 'modules', label: 'Модули', icon: Fuel },
    { id: 'accessory', label: 'Обвес', icon: Sparkles },
    { id: 'paint', label: 'Окраска', icon: Palette },
  ];

  const moduleSections: {
    title: string;
    accent: string;
    catKey: 'fuelTank' | 'missilePod' | 'terraformGun';
    idKey: 'fuelTankId' | 'missilePodId' | 'terraformGunId';
    items: ShipModuleOption[];
  }[] = [
    {
      title: 'Топливные баки',
      accent: '#F5C242',
      catKey: 'fuelTank',
      idKey: 'fuelTankId',
      items: SHIP_FUEL_TANKS,
    },
    {
      title: 'Ракетные поды',
      accent: '#FF7D45',
      catKey: 'missilePod',
      idKey: 'missilePodId',
      items: SHIP_MISSILE_PODS,
    },
    {
      title: 'Терраформ-пушки',
      accent: '#4ADE80',
      catKey: 'terraformGun',
      idKey: 'terraformGunId',
      items: SHIP_TERRAFORM_GUNS,
    },
  ];

  const statRows = [
    {
      label: 'Скорость',
      value: computedStats.speed,
      max: SHIP_STAT_MAX.speed,
      color: '#38BDF8',
      icon: Zap,
    },
    {
      label: 'Щит',
      value: computedStats.shield,
      max: SHIP_STAT_MAX.shield,
      color: '#4ADE80',
      icon: Shield,
    },
    {
      label: 'Топливо',
      value: maxFuel,
      max: 420,
      color: '#F5C242',
      icon: Fuel,
    },
    {
      label: 'Варп',
      value: computedStats.warpRange,
      max: SHIP_STAT_MAX.warp,
      color: '#88C8FF',
      icon: Sparkles,
    },
  ];

  const renderPartCard = (
    catKey: ShipModuleCategory,
    idKey: keyof Pick<
      ShipConfig,
      | 'hullId'
      | 'cockpitId'
      | 'wingsId'
      | 'engineId'
      | 'weaponId'
      | 'accessoryId'
      | 'fuelTankId'
      | 'missilePodId'
      | 'terraformGunId'
    >,
    opt: ShipModuleOption,
  ) => {
    const selected = shipConfig[idKey] === opt.id;
    const buyPrice = getShipPartBuyPrice(catKey, opt);
    const unlockKey = makeModuleUnlockKey(catKey, opt.id);
    const isOwned = buyPrice <= 0 || selected || unlockedModules.includes(unlockKey);
    const canAfford = money >= buyPrice;
    const tags = getReadablePartStats(opt);

    return (
      <button
        key={opt.id}
        type="button"
        data-testid={`builder-part-${catKey}-${opt.id}`}
        onMouseEnter={() => setHoveredPart({ category: catKey, option: opt })}
        onMouseLeave={() => setHoveredPart(null)}
        onFocus={() => setHoveredPart({ category: catKey, option: opt })}
        onClick={() => {
          if (!isOwned) {
            const ok = onUnlockModule(catKey, opt);
            if (ok) {
              spaceAudio.playVictory();
              onChangeShipConfig({
                ...shipConfig,
                [idKey]: opt.id,
              });
            }
            return;
          }
          spaceAudio.playClick();
          onChangeShipConfig({
            ...shipConfig,
            [idKey]: opt.id,
          });
        }}
        className={`text-left p-2 rounded-xl border transition-all flex flex-col justify-between gap-1.5 min-h-[76px] cursor-pointer ${
          selected
            ? 'bg-[#213B4F] border-[#F5C242] shadow-md'
            : isOwned
              ? 'bg-[#142330] border-[#48BFE3]/25 hover:border-[#48BFE3]/70'
              : canAfford
                ? 'bg-[#131F2C] border-[#F5C242]/40 hover:border-[#F5C242]'
                : 'bg-[#121922] border-[#EF4444]/35 opacity-80 hover:opacity-100'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          {/* Стилизованный SVG-силуэт детали */}
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              selected
                ? 'bg-[#152836] border-[#F5C242]/60'
                : 'bg-[#0C1722] border-[#48BFE3]/25'
            }`}
          >
            <ShipPartIcon category={catKey} partId={opt.id} selected={selected} className="w-7 h-7" />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-[9px] font-display font-bold px-1 py-0.5 rounded border leading-none ${tierBadgeClass(opt.tier)}`}
              >
                Т{opt.tier}
              </span>
              {isOwned ? (
                <span
                  className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${
                    selected ? 'bg-[#F5C242]/20 text-[#F5C242]' : 'bg-[#4ADE80]/15 text-[#4ADE80]'
                  }`}
                  title="Куплено"
                >
                  <Check className="w-3 h-3 stroke-[2.75]" />
                </span>
              ) : (
                <span
                  className={`hud-num text-[10px] font-extrabold leading-none ${
                    canAfford ? 'text-[#F5C242]' : 'text-[#FCA5A5]'
                  }`}
                >
                  ✦ {buyPrice}
                </span>
              )}
            </div>

            <div
              title={opt.name}
              className="font-display font-bold text-[11px] text-[#EAF4FA] leading-tight line-clamp-1"
            >
              {opt.name}
            </div>
          </div>
        </div>

        {/* Читаемые статы: иконка + короткое слово + значение (или База) */}
        <div className="flex flex-wrap items-center gap-1">
          {tags.length > 0 ? (
            tags.map((tag) => (
              <span
                key={tag.label}
                className="hud-num text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#0C1722] leading-none whitespace-nowrap"
                style={{ color: tag.color }}
              >
                {tag.label}
              </span>
            ))
          ) : (
            <span className="text-[9.5px] font-display font-bold px-1.5 py-0.5 rounded bg-[#0C1722] text-[#8DAAC0] leading-none">
              База
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="relative w-full h-full select-none">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* ЛЕВАЯ ПАНЕЛЬ: КАТЕГОРИИ, РАЗМЕР В 1 СТРОКУ, СЕТКА ДЕТАЛЕЙ С СИЛУЭТАМИ И СТРОКА-ПОДСКАЗКА */}
      <aside
        data-testid="builder-parts-panel"
        className="fixed left-4 top-[74px] bottom-[56px] z-20 w-[356px] max-w-[46vw] hud-panel rounded-2xl p-3 flex flex-col gap-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-sm text-[#EAF4FA]">Детали</h2>
          <button
            type="button"
            title="Сбросить ракурс 3D-модели"
            onClick={resetCameraView}
            className="p-1.5 rounded-lg bg-[#162735] hover:bg-[#223B4F] text-[#9AB6CA] hover:text-[#EAF4FA] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Компактная 2-рядная сетка 8 категорий (иконка + 1 слово) */}
        <div className="grid grid-cols-4 gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`builder-tab-${tab.id}`}
                onClick={() => {
                  spaceAudio.playClick();
                  setHoveredPart(null);
                  setCategory(tab.id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-display font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#F5C242] text-[#0E1924] shadow-sm'
                    : 'bg-[#142330] text-[#9CB8CC] hover:bg-[#1E3548] hover:text-[#EAF4FA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-full leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Однострочный бесплатный ползунок размера детали */}
        {activeCategoryMeta && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#101D28] border border-[#48BFE3]/25">
            <span className="text-[11px] font-display font-semibold text-[#8ECAE6] shrink-0">
              Размер
            </span>
            <button
              type="button"
              aria-label="Уменьшить размер"
              onClick={() => {
                spaceAudio.playClick();
                updatePartScale(currentScale - 0.1);
              }}
              className="w-5 h-5 rounded bg-[#182B3B] hover:bg-[#234056] flex items-center justify-center text-[#CFE4F2] cursor-pointer shrink-0"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="range"
              aria-label="Размер детали"
              min={0.7}
              max={1.8}
              step={0.05}
              value={currentScale}
              onChange={(e) => updatePartScale(Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#F5C242] cursor-pointer"
            />
            <button
              type="button"
              aria-label="Увеличить размер"
              onClick={() => {
                spaceAudio.playClick();
                updatePartScale(currentScale + 0.1);
              }}
              className="w-5 h-5 rounded bg-[#182B3B] hover:bg-[#234056] flex items-center justify-center text-[#CFE4F2] cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
            </button>
            <span className="hud-num text-[11px] font-extrabold text-[#F5C242] w-8 text-right shrink-0">
              {currentScale.toFixed(1)}×
            </span>
          </div>
        )}

        {/* Сетка деталей / Модулей / Окраски */}
        <div className="flex-1 overflow-y-auto pr-0.5">
          {category === 'modules' ? (
            <div className="space-y-2.5">
              {moduleSections.map((sec) => (
                <div key={sec.catKey} className="space-y-1">
                  <div
                    className="text-[10px] font-display font-extrabold uppercase tracking-wider px-0.5"
                    style={{ color: sec.accent }}
                  >
                    {sec.title}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {sec.items.map((opt) => renderPartCard(sec.catKey, sec.idKey, opt))}
                  </div>
                </div>
              ))}
            </div>
          ) : activeCategoryMeta ? (
            <div className="grid grid-cols-2 gap-1.5">
              {activeCategoryMeta.items.map((opt) =>
                renderPartCard(activeCategoryMeta.catKey, activeCategoryMeta.idKey, opt),
              )}
            </div>
          ) : (
            <div className="space-y-2.5 pt-0.5">
              <button
                type="button"
                onClick={applySpeciesColors}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1F3A4D] hover:bg-[#294C64] border border-[#48BFE3]/50 text-xs font-display font-bold text-[#EAF4FA] cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5 text-[#F5C242]" />
                <span>Цвета вида</span>
              </button>

              {(
                [
                  { label: 'Корпус', key: 'primaryColor' },
                  { label: 'Броня', key: 'secondaryColor' },
                  { label: 'Акцент', key: 'accentColor' },
                  { label: 'Кабина', key: 'canopyColor' },
                ] as const
              ).map(({ label, key }) => (
                <div key={key} className="space-y-1">
                  <div className="text-[11px] font-display font-semibold text-[#9AB6CA]">
                    {label}
                  </div>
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

        {/* Компактная нижняя строка-подсказка (36px) для выбранной/наведённой детали */}
        <div
          data-testid="builder-part-hint"
          className="h-[36px] shrink-0 rounded-xl bg-[#0D1A25] border border-[#48BFE3]/25 px-2.5 flex items-center gap-2 text-[11px] text-[#9EC0D6]"
        >
          <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="truncate leading-tight">{activeHintText}</span>
        </div>
      </aside>

      {/* ПРАВАЯ ПАНЕЛЬ: КОМПАКТНАЯ СТАТИСТИКА БЕЗ СКРОЛЛА */}
      <aside
        data-testid="builder-stats-panel"
        className="fixed right-4 top-[74px] z-20 w-[270px] max-w-[40vw] hud-panel rounded-2xl p-3 flex flex-col gap-2.5"
      >
        {/* Верх: Уровень корабля + полоска XP + кнопка обмена ДНК */}
        <div className="rounded-xl bg-[#101E2B] border border-[#48BFE3]/30 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span
                data-testid="builder-ship-level"
                className="font-display font-extrabold text-sm text-[#F5C242]"
              >
                Ур. {shipLevel}
              </span>
              <span className="hud-num text-[10px] text-[#8DAAC0]">
                {shipXp}/{xpToNext} XP
              </span>
            </div>
            <button
              type="button"
              data-testid="builder-dna-btn"
              title={`Обмен ДНК (${stage2DnaReserve} ДНК)`}
              onClick={() => {
                spaceAudio.playClick();
                onOpenDnaConverter();
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#16312D] hover:bg-[#1E443E] border border-[#4ADE80]/50 text-[10px] font-display font-bold text-[#89F0B0] cursor-pointer"
            >
              <Dna className="w-3 h-3 shrink-0" />
              <span>ДНК → ✦</span>
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-[#0A141D] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#38BDF8] to-[#F5C242] transition-all"
              style={{
                width: `${Math.min(100, Math.round((shipXp / Math.max(1, xpToNext)) * 100))}%`,
              }}
            />
          </div>
        </div>

        {/* Центр: 4 компактные полоски статов */}
        <div className="space-y-2">
          {statRows.map((row) => {
            const Icon = row.icon;
            const pct = Math.max(8, Math.min(100, Math.round((row.value / row.max) * 100)));
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-display font-semibold text-[#CFE4F2]">
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: row.color }} />
                    <span>{row.label}</span>
                  </span>
                  <span className="hud-num font-extrabold text-[#EAF4FA]">{row.value}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#0C1720] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${pct}%`, backgroundColor: row.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Низ: 2×2 сетка установленных систем + кнопка Снаряжение и апгрейды */}
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-lg bg-[#101D28] border border-[#F5C242]/30 px-2 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[#9AB6CA] font-medium">
              <Fuel className="w-3 h-3 text-[#F5C242] shrink-0" />
              <span>Бак</span>
            </span>
            <span className="hud-num font-bold text-[#F5C242]">Ур.{tech.fuelTankLevel}</span>
          </div>
          <div className="rounded-lg bg-[#101D28] border border-[#FF7D45]/30 px-2 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[#9AB6CA] font-medium">
              <Crosshair className="w-3 h-3 text-[#FF7D45] shrink-0" />
              <span>Ракеты</span>
            </span>
            <span className="hud-num font-bold text-[#FF9B6A]">{inventory.missilesCount}</span>
          </div>
          <div className="rounded-lg bg-[#101D28] border border-[#4ADE80]/30 px-2 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[#9AB6CA] font-medium">
              <Users className="w-3 h-3 text-[#4ADE80] shrink-0" />
              <span>Десант</span>
            </span>
            <span className="hud-num font-bold text-[#89F0B0]">
              {activeCrew}/{crewCap}
            </span>
          </div>
          <div className="rounded-lg bg-[#101D28] border border-[#38BDF8]/30 px-2 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[#9AB6CA] font-medium">
              <Utensils className="w-3 h-3 text-[#F5C242] shrink-0" />
              <span>Еда</span>
            </span>
            <span className="hud-num font-bold text-[#F5C242]">{foodCharges}/3</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="builder-open-shop-btn"
          onClick={() => {
            spaceAudio.playClick();
            onOpenShop();
          }}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#1A3347] hover:bg-[#234560] border border-[#48BFE3]/55 hover:border-[#F5C242] text-[#EAF4FA] font-display font-bold text-xs transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#F5C242] shrink-0" />
          <span>Снаряжение и апгрейды</span>
        </button>
      </aside>

      {/* НИЖНЯЯ КНОПКА ЗАПУСКА В КОСМОС */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center">
        <button
          type="button"
          data-testid="launch-space-btn"
          onClick={() => {
            spaceAudio.playWarp();
            onLaunchToSpace();
          }}
          className="pointer-events-auto flex items-center gap-2.5 px-7 py-3 rounded-2xl bg-[#E87A30] hover:bg-[#F38C45] border-2 border-[#F5C242] text-white font-display font-extrabold text-sm shadow-2xl transition-transform hover:scale-[1.03] cursor-pointer"
        >
          <Rocket className="w-4 h-4" />
          <span>Взлёт в космос!</span>
        </button>
      </div>
    </div>
  );
};
