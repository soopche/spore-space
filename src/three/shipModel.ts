import * as THREE from 'three';
import {
  CreatureAppearance,
  ShipConfig,
  normalizeShipConfig,
} from '../core/spaceContract';
import type { ShipTechLevels } from '../core/spaceEconomy';

/**
 * Создаёт процедурную 3D-модель космического корабля в округлом стиле Spore
 * с поддержкой всех разновидностей деталей, индивидуального масштаба (0.7x .. 1.8x)
 * и синхронизацией визуальных баков, ракетных подов и термо/атмо-пушек с tech.
 * Перед корабля направлен по оси +Z.
 */
export function buildSpaceshipMesh(
  rawConfig: ShipConfig,
  tech?: Partial<ShipTechLevels>,
): THREE.Group {
  const config = normalizeShipConfig(rawConfig);
  const { scales } = config;
  const ship = new THREE.Group();
  const thrusters: THREE.Mesh[] = [];

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.primaryColor || '#E87A30'),
    roughness: 0.42,
    metalness: 0.22,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.secondaryColor || '#F5C242'),
    roughness: 0.36,
    metalness: 0.34,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor || '#48BFE3'),
    roughness: 0.32,
    metalness: 0.52,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#273B4B'),
    roughness: 0.55,
    metalness: 0.65,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.canopyColor || '#56CFE1'),
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    emissive: new THREE.Color('#1F7A99'),
    emissiveIntensity: 0.35,
  });

  const thrusterCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#7CE2FF'),
  });

  const thrusterFlameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FF9F43'),
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const crystalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7CE2FF'),
    emissive: new THREE.Color('#48BFE3'),
    emissiveIntensity: 0.85,
    roughness: 0.15,
    metalness: 0.3,
  });

  const sHull = scales.hull;
  // Подстройка опорных координат крепления под масштаб корпуса
  const hullHalfWidth =
    (config.hullId === 0 ? 0.52 : config.hullId === 3 ? 0.92 : config.hullId === 5 ? 1.04 : 0.72) *
    sHull;
  const hullTopY = (config.hullId === 0 ? 0.44 : config.hullId === 5 ? 0.68 : 0.54) * sHull;
  const hullRearZ =
    (config.hullId === 0 ? -1.05 : config.hullId === 2 ? -1.45 : config.hullId === 5 ? -1.65 : -1.32) *
    sHull;
  const hullFrontZ =
    (config.hullId === 0 ? 1.15 : config.hullId === 2 ? 1.75 : config.hullId === 5 ? 1.85 : 1.45) *
    sHull;

  // ==========================================================================
  // 1. КОРПУС (6 вариантов)
  // ==========================================================================
  const hullGroup = new THREE.Group();
  if (config.hullId === 0) {
    // 0: Мини-капсула «Искра» — компактный лёгкий шаттл
    const pts = [
      new THREE.Vector2(0.01, -1.15),
      new THREE.Vector2(0.45, -1.0),
      new THREE.Vector2(0.58, -0.25),
      new THREE.Vector2(0.54, 0.55),
      new THREE.Vector2(0.32, 1.05),
      new THREE.Vector2(0.01, 1.32),
    ];
    const hullGeo = new THREE.LatheGeometry(pts, 20);
    hullGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(hullGeo, primaryMat);
    body.scale.set(1.0, 0.86, 1.0);
    hullGroup.add(body);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.06, 8, 20), secondaryMat);
    band.position.z = 0.25;
    band.scale.set(1.0, 0.86, 1);
    hullGroup.add(band);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), accentMat);
    nose.position.z = 1.18;
    hullGroup.add(nose);
  } else if (config.hullId === 1) {
    // 1: Капсула «Звезда» — классическая округлая форма Spore
    const pts = [
      new THREE.Vector2(0.01, -1.55),
      new THREE.Vector2(0.56, -1.42),
      new THREE.Vector2(0.76, -0.75),
      new THREE.Vector2(0.82, 0.05),
      new THREE.Vector2(0.72, 0.85),
      new THREE.Vector2(0.45, 1.48),
      new THREE.Vector2(0.16, 1.82),
      new THREE.Vector2(0.01, 1.92),
    ];
    const hullGeo = new THREE.LatheGeometry(pts, 24);
    hullGeo.rotateX(Math.PI / 2);
    const mainHull = new THREE.Mesh(hullGeo, primaryMat);
    mainHull.scale.set(1.06, 0.86, 1.0);
    hullGroup.add(mainHull);

    const ringGeo = new THREE.TorusGeometry(0.76, 0.075, 10, 24);
    const ring1 = new THREE.Mesh(ringGeo, secondaryMat);
    ring1.position.z = 0.55;
    ring1.scale.set(1.03, 0.84, 1);
    const ring2 = new THREE.Mesh(ringGeo, secondaryMat);
    ring2.position.z = -0.58;
    ring2.scale.set(0.98, 0.8, 1);
    hullGroup.add(ring1, ring2);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), accentMat);
    nose.position.z = 1.72;
    nose.scale.set(1, 0.9, 1.25);
    hullGroup.add(nose);
  } else if (config.hullId === 2) {
    // 2: Стрела-Перехватчик — вытянутый скоростной корпус
    const pts = [
      new THREE.Vector2(0.01, -1.75),
      new THREE.Vector2(0.48, -1.55),
      new THREE.Vector2(0.64, -0.5),
      new THREE.Vector2(0.58, 0.7),
      new THREE.Vector2(0.32, 1.65),
      new THREE.Vector2(0.08, 2.25),
      new THREE.Vector2(0.01, 2.38),
    ];
    const hullGeo = new THREE.LatheGeometry(pts, 20);
    hullGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(hullGeo, primaryMat);
    body.scale.set(1.12, 0.68, 1.0);
    hullGroup.add(body);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 2.3), secondaryMat);
    spine.position.set(0, 0.25, -0.15);
    hullGroup.add(spine);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65, 14), accentMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 2.15;
    hullGroup.add(tip);
  } else if (config.hullId === 3) {
    // 3: Бастион-Крейсер — широкий бронированный корпус
    const pts = [
      new THREE.Vector2(0.01, -1.7),
      new THREE.Vector2(0.84, -1.45),
      new THREE.Vector2(1.02, -0.45),
      new THREE.Vector2(1.0, 0.65),
      new THREE.Vector2(0.75, 1.45),
      new THREE.Vector2(0.36, 1.8),
      new THREE.Vector2(0.01, 1.9),
    ];
    const hullGeo = new THREE.LatheGeometry(pts, 20);
    hullGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(hullGeo, primaryMat);
    body.scale.set(1.15, 0.78, 1.0);
    hullGroup.add(body);

    for (const side of [-1, 1]) {
      const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.6, 8, 14), secondaryMat);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.set(side * 0.96, -0.05, 0.15);
      hullGroup.add(bumper);
    }
    const frontShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.65, 0.25, 16),
      darkTrimMat,
    );
    frontShield.rotation.x = Math.PI / 2;
    frontShield.position.z = 1.65;
    hullGroup.add(frontShield);
  } else if (config.hullId === 4) {
    // 4: Био-Наутилус — дисковидный научный корпус с резонатором
    const saucer = new THREE.Mesh(new THREE.SphereGeometry(1.18, 24, 16), primaryMat);
    saucer.scale.set(1.15, 0.56, 1.28);
    hullGroup.add(saucer);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.11, 12, 32), secondaryMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.scale.set(1.06, 1.18, 1);
    hullGroup.add(outerRing);

    const frontSensor = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), accentMat);
    frontSensor.position.z = 1.42;
    hullGroup.add(frontSensor);
  } else {
    // 5: Титан-Дредноут — массивный двухъярусный флагман
    const coreHull = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.86, 3.15), primaryMat);
    hullGroup.add(coreHull);

    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.44, 2.35), secondaryMat);
    upperDeck.position.set(0, 0.5, -0.18);
    hullGroup.add(upperDeck);

    for (const side of [-1, 1]) {
      const prow = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2.1, 8, 14), primaryMat);
      prow.rotation.x = Math.PI / 2;
      prow.position.set(side * 0.88, -0.04, 0.28);
      hullGroup.add(prow);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 2.55), darkTrimMat);
      trim.position.set(side * 1.14, 0.04, -0.1);
      hullGroup.add(trim);
    }

    const bowRam = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.95, 6), accentMat);
    bowRam.rotation.x = Math.PI / 2;
    bowRam.position.set(0, -0.02, 1.98);
    hullGroup.add(bowRam);
  }

  // Бортовые иллюминаторы (масштабируются вместе с корпусом)
  const portX = config.hullId === 0 ? 0.52 : config.hullId === 5 ? 1.18 : 0.74;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), secondaryMat);
      frame.rotation.z = Math.PI / 2;
      frame.position.set(side * portX, 0.06, 0.1 - i * 0.45);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 12), canopyMat);
      glass.rotation.z = Math.PI / 2;
      glass.position.set(side * (portX + 0.01), 0.06, 0.1 - i * 0.45);
      hullGroup.add(frame, glass);
    }
  }

  // Верхний киль (прикреплён к корме корпуса)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.85, 0);
  finShape.lineTo(0.32, 0.82);
  finShape.lineTo(0.04, 0.82);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  finGeo.rotateY(Math.PI / 2);
  finGeo.translate(-0.06, 0.42, -0.45);
  const dorsalFin = new THREE.Mesh(finGeo, secondaryMat);
  hullGroup.add(dorsalFin);

  hullGroup.scale.setScalar(sHull);
  ship.add(hullGroup);

  // ==========================================================================
  // 2. КАБИНА (6 вариантов, масштабируется от scales.cockpit)
  // ==========================================================================
  const cockpitGroup = new THREE.Group();
  cockpitGroup.position.set(0, hullTopY, 0.38 * sHull);

  if (config.cockpitId === 0) {
    // 0: Малый купол
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), canopyMat);
    dome.scale.set(0.95, 0.8, 1.15);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 18), darkTrimMat);
    rim.rotation.x = Math.PI / 2;
    cockpitGroup.add(rim, dome);
  } else if (config.cockpitId === 1) {
    // 1: Панорамный купол (классический Spore)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.08, 10, 20), secondaryMat);
    rim.rotation.x = Math.PI / 2;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 14), canopyMat);
    dome.position.y = 0.06;
    dome.scale.set(0.95, 0.85, 1.25);
    cockpitGroup.add(rim, dome);
  } else if (config.cockpitId === 2) {
    // 2: Визор Пилота
    const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.72, 10, 16), canopyMat);
    visor.rotation.x = Math.PI / 2 - 0.18;
    visor.position.set(0, -0.02, 0.15);
    visor.scale.set(1.05, 0.65, 1.0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.9), darkTrimMat);
    frame.position.set(0, 0.16, 0.05);
    cockpitGroup.add(visor, frame);
  } else if (config.cockpitId === 3) {
    // 3: Мостик Адмирала
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.82), darkTrimMat);
    tower.position.set(0, 0.12, -0.1);
    const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.2), canopyMat);
    windowStrip.position.set(0, 0.15, 0.27);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 8), accentMat);
    mast.position.set(0, 0.52, -0.25);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), secondaryMat);
    dish.position.set(0, 0.76, -0.25);
    cockpitGroup.add(tower, windowStrip, mast, dish);
  } else if (config.cockpitId === 4) {
    // 4: Био-Сфера
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.54, 20, 16), canopyMat);
    orb.position.set(0, 0.16, -0.1);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 10, 24), accentMat);
    halo.rotation.x = Math.PI / 2.4;
    halo.position.set(0, 0.16, -0.1);
    cockpitGroup.add(orb, halo);
  } else {
    // 5: Квантовая Рубка (элитная цитадель)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.34, 8), darkTrimMat);
    base.position.set(0, 0.12, -0.05);
    const glassBand = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.16, 8), canopyMat);
    glassBand.position.set(0, 0.24, -0.05);
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), crystalMat);
    crown.position.set(0, 0.62, -0.05);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 22), secondaryMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.45, -0.05);
    cockpitGroup.add(base, glassBand, crown, halo);
  }
  cockpitGroup.scale.setScalar(scales.cockpit);
  ship.add(cockpitGroup);

  // ==========================================================================
  // 3. КРЫЛЬЯ С СИММЕТРИЕЙ (7 вариантов, масштабируются от scales.wings)
  // ==========================================================================
  const wingsGroup = new THREE.Group();
  const wingAttachX = hullHalfWidth * 0.72;

  if (config.wingsId === 0) {
    // 0: Короткие закрылки (экономичные)
    for (const side of [-1, 1]) {
      const stub = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.56), primaryMat);
      stub.position.set(side * (wingAttachX + 0.36 * scales.wings), -0.04, -0.15 * sHull);
      stub.rotation.y = -side * 0.22;
      stub.scale.setScalar(scales.wings);
      wingsGroup.add(stub);
    }
  } else if (config.wingsId === 1) {
    // 1: Стреловидные крылья с округлыми законцовками
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.55);
    wingShape.lineTo(1.65, -0.25);
    wingShape.lineTo(1.52, -0.68);
    wingShape.lineTo(0, -0.52);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    wingGeo.rotateX(Math.PI / 2);

    for (const side of [-1, 1]) {
      const wSide = new THREE.Group();
      const wing = new THREE.Mesh(wingGeo, primaryMat);
      wing.scale.x = side;
      wSide.add(wing);

      const tipPod = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.55, 8, 12), secondaryMat);
      tipPod.rotation.x = Math.PI / 2;
      tipPod.position.set(side * 1.63, -0.06, -0.4);
      wSide.add(tipPod);

      wSide.position.set(side * wingAttachX, -0.02, -0.1 * sHull);
      wSide.scale.setScalar(scales.wings);
      wingsGroup.add(wSide);
    }
  } else if (config.wingsId === 2) {
    // 2: Двойные X-плавники
    for (const side of [-1, 1]) {
      const xSide = new THREE.Group();
      for (const tilt of [-0.32, 0.32]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.62), primaryMat);
        blade.position.set(side * 0.72, tilt * 0.9, 0);
        blade.rotation.z = side * tilt;
        blade.rotation.y = -side * 0.25;
        xSide.add(blade);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.14), accentMat);
        stripe.position.set(side * 0.72, tilt * 0.9, 0.2);
        stripe.rotation.z = side * tilt;
        stripe.rotation.y = -side * 0.25;
        xSide.add(stripe);
      }
      xSide.position.set(side * wingAttachX, 0, -0.25 * sHull);
      xSide.scale.setScalar(scales.wings);
      wingsGroup.add(xSide);
    }
  } else if (config.wingsId === 3) {
    // 3: Кольцевой стабилизатор
    const ringWrap = new THREE.Group();
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 14, 36), secondaryMat);
    const innerGlow = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.05, 10, 32), accentMat);
    ringWrap.add(haloRing, innerGlow);

    for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 10), darkTrimMat);
      strut.position.set(Math.cos(angle) * 0.95, Math.sin(angle) * 0.95, 0);
      strut.rotation.z = angle + Math.PI / 2;
      ringWrap.add(strut);
    }
    ringWrap.position.set(0, 0, -0.45 * sHull);
    ringWrap.scale.setScalar(scales.wings * Math.max(0.9, sHull * 0.85));
    wingsGroup.add(ringWrap);
  } else if (config.wingsId === 4) {
    // 4: Грузовые пилоны
    for (const side of [-1, 1]) {
      const pSide = new THREE.Group();
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.85), darkTrimMat);
      pylon.position.set(side * 0.55, -0.06, 0);
      const cargoPod = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.15, 10, 14), secondaryMat);
      cargoPod.rotation.x = Math.PI / 2;
      cargoPod.position.set(side * 1.15, -0.1, 0);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.24, 14), accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(side * 1.15, -0.1, 0.22);
      pSide.add(pylon, cargoPod, band);
      pSide.position.set(side * wingAttachX, 0, -0.18 * sHull);
      pSide.scale.setScalar(scales.wings);
      wingsGroup.add(pSide);
    }
  } else if (config.wingsId === 5) {
    // 5: Солнечные паруса
    const panelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2081B8'),
      emissive: new THREE.Color('#134E73'),
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.72,
    });
    for (const side of [-1, 1]) {
      const sSide = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.35, 10), secondaryMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(side * 0.62, 0, 0);
      const sail = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.45), panelMat);
      sail.position.set(side * 1.28, 0, -0.05);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 0.12), secondaryMat);
      frame.position.set(side * 1.28, 0, 0.65);
      sSide.add(arm, sail, frame);
      sSide.position.set(side * wingAttachX, 0, -0.18 * sHull);
      sSide.scale.setScalar(scales.wings);
      wingsGroup.add(sSide);
    }
  } else {
    // 6: Крылья «Серафим» — трёхсекционные элитные крылья флагмана
    for (const side of [-1, 1]) {
      const seraph = new THREE.Group();
      const offsets = [
        { y: 0.36, z: -0.25, len: 2.05, tilt: 0.24 },
        { y: 0.0, z: 0.0, len: 1.75, tilt: 0.0 },
        { y: -0.34, z: -0.15, len: 1.45, tilt: -0.22 },
      ];
      for (const o of offsets) {
        const feather = new THREE.Mesh(new THREE.BoxGeometry(o.len, 0.09, 0.44), primaryMat);
        feather.position.set(side * (o.len * 0.5), o.y, o.z);
        feather.rotation.z = side * o.tilt;
        feather.rotation.y = -side * 0.22;
        const glowEdge = new THREE.Mesh(new THREE.BoxGeometry(o.len * 0.92, 0.05, 0.12), crystalMat);
        glowEdge.position.set(side * (o.len * 0.5), o.y + 0.04, o.z + 0.18);
        glowEdge.rotation.z = side * o.tilt;
        glowEdge.rotation.y = -side * 0.22;
        seraph.add(feather, glowEdge);
      }
      seraph.position.set(side * wingAttachX, 0, -0.15 * sHull);
      seraph.scale.setScalar(scales.wings);
      wingsGroup.add(seraph);
    }
  }
  ship.add(wingsGroup);

  // ==========================================================================
  // 4. ДВИГАТЕЛИ (6 вариантов, масштабируются от scales.engine)
  // ==========================================================================
  const engineGroup = new THREE.Group();
  engineGroup.position.set(0, 0, hullRearZ);

  const addThrusterPod = (x: number, y: number, z: number, radius = 0.28, len = 0.75) => {
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.85, radius, len, 16),
      darkTrimMat,
    );
    pod.rotation.x = Math.PI / 2;
    pod.position.set(x, y, z);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.96, 0.05, 8, 16),
      secondaryMat,
    );
    collar.position.set(x, y, z - len * 0.45);

    const core = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.76, 14), thrusterCoreMat);
    core.rotation.y = Math.PI;
    core.position.set(x, y, z - len * 0.51);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.74, len * 1.45, 12),
      thrusterFlameMat,
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(x, y, z - len * 1.15);
    flame.userData.baseZ = flame.position.z;
    thrusters.push(flame);

    engineGroup.add(pod, collar, core, flame);
  };

  if (config.engineId === 0) {
    // 0: Малый ионник
    addThrusterPod(0, 0, -0.1, 0.26, 0.62);
  } else if (config.engineId === 1) {
    // 1: Сдвоенная плазма
    addThrusterPod(-0.48, 0.04, -0.08, 0.28, 0.82);
    addThrusterPod(0.48, 0.04, -0.08, 0.28, 0.82);
  } else if (config.engineId === 2) {
    // 2: Квадро-Форсаж
    addThrusterPod(-0.52, 0.24, -0.08, 0.22, 0.85);
    addThrusterPod(0.52, 0.24, -0.08, 0.22, 0.85);
    addThrusterPod(-0.52, -0.22, -0.08, 0.22, 0.85);
    addThrusterPod(0.52, -0.22, -0.08, 0.22, 0.85);
  } else if (config.engineId === 3) {
    // 3: Квантовая турбина
    addThrusterPod(0, 0, -0.18, 0.44, 0.92);
    const qRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.07, 10, 24), accentMat);
    qRing.position.set(0, 0, -0.25);
    engineGroup.add(qRing);
  } else if (config.engineId === 4) {
    // 4: Грави-Ядро
    addThrusterPod(0, 0.32, -0.12, 0.25, 0.78);
    addThrusterPod(-0.46, -0.22, -0.12, 0.25, 0.78);
    addThrusterPod(0.46, -0.22, -0.12, 0.25, 0.78);
    const gravCore = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), accentMat);
    gravCore.position.set(0, 0, 0.06);
    engineGroup.add(gravCore);
  } else {
    // 5: Привод Антиматерии (элитный)
    addThrusterPod(0, 0, -0.22, 0.42, 1.0);
    addThrusterPod(-0.74, 0.06, -0.12, 0.25, 0.88);
    addThrusterPod(0.74, 0.06, -0.12, 0.25, 0.88);
    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), crystalMat);
    coreOrb.position.set(0, 0, 0.14);
    const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.06, 10, 28), secondaryMat);
    outerHalo.position.set(0, 0, -0.26);
    engineGroup.add(coreOrb, outerHalo);
  }
  engineGroup.scale.setScalar(scales.engine);
  ship.add(engineGroup);

  // ==========================================================================
  // 5. ПУШКИ И ЛУЧ ЗАХВАТА (6 вариантов, масштабируются от scales.weapon)
  // ==========================================================================
  // Нижний эмиттер луча захвата
  const tractorRadius = config.weaponId === 3 ? 0.44 : 0.28;
  const tractorGroup = new THREE.Group();
  tractorGroup.position.set(0, -0.54 * sHull, 0.22 * sHull);
  const tractorEmitter = new THREE.Mesh(
    new THREE.TorusGeometry(tractorRadius, 0.055, 10, 20),
    accentMat,
  );
  tractorEmitter.rotation.x = Math.PI / 2;
  const tractorLens = new THREE.Mesh(
    new THREE.SphereGeometry(tractorRadius * 0.55, 14, 10),
    thrusterCoreMat,
  );
  tractorGroup.add(tractorEmitter, tractorLens);
  tractorGroup.scale.setScalar(0.85 + (scales.weapon - 1) * 0.35);
  ship.add(tractorGroup);

  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, -0.28 * sHull, hullFrontZ * 0.82);

  if (config.weaponId === 0) {
    // 0: Базовый эмиттер
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.52, 10), darkTrimMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 0.24);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), accentMat);
    tip.position.set(0, 0, 0.5);
    weaponGroup.add(barrel, tip);
  } else if (config.weaponId === 1) {
    // 1: Импульсный лазер
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 0.78, 10), darkTrimMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 0.35);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), accentMat);
    muzzle.position.set(0, 0, 0.76);
    weaponGroup.add(barrel, muzzle);
  } else if (config.weaponId === 2) {
    // 2: Спаренные плазмаганы
    for (const side of [-1, 1]) {
      const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.78), darkTrimMat);
      gunBody.position.set(side * 0.65, 0, -0.05);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.8, 10), secondaryMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side * 0.65, 0, 0.52);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), thrusterFlameMat);
      tip.position.set(side * 0.65, 0, 0.92);
      weaponGroup.add(gunBody, barrel, tip);
    }
  } else if (config.weaponId === 3) {
    // 3: Грави-Захват МК-II
    for (const side of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.72, 8, 10), accentMat);
      prong.rotation.x = Math.PI / 2;
      prong.position.set(side * 0.45, -0.1, 0.25);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 14), secondaryMat);
      ring.position.set(side * 0.45, -0.1, 0.56);
      weaponGroup.add(prong, ring);
    }
  } else if (config.weaponId === 4) {
    // 4: Кристальная пушка
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), crystalMat);
    spire.scale.set(0.8, 0.8, 2.2);
    spire.position.set(0, 0.05, 0.58);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 16), secondaryMat);
    guard.position.set(0, 0.05, 0.22);
    weaponGroup.add(spire, guard);
  } else {
    // 5: Орбитальная «Нова» (тяжёлая рельсовая пушка дредноута)
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.95), darkTrimMat);
    housing.position.set(0, -0.02, 0.15);
    weaponGroup.add(housing);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.35), secondaryMat);
      rail.position.set(side * 0.24, -0.02, 0.72);
      weaponGroup.add(rail);
    }
    const plasmaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), thrusterFlameMat);
    plasmaOrb.position.set(0, -0.02, 1.05);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 18), crystalMat);
    coil.position.set(0, -0.02, 0.65);
    weaponGroup.add(plasmaOrb, coil);
  }
  weaponGroup.scale.setScalar(scales.weapon);
  ship.add(weaponGroup);

  // ==========================================================================
  // 6. ОБВЕС И ГЕНЕРАТОРЫ (6 вариантов, масштабируются от scales.accessory)
  // ==========================================================================
  if (config.accessoryId > 0) {
    const accGroup = new THREE.Group();
    accGroup.position.set(0, hullTopY * 0.82, -0.35 * sHull);

    if (config.accessoryId === 1) {
      // 1: Сенсорный шпиль
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.95, 10), darkTrimMat);
      mast.position.y = 0.45;
      const dish = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), secondaryMat);
      dish.rotation.x = Math.PI * 0.72;
      dish.position.set(0, 0.72, 0.14);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), crystalMat);
      beacon.position.y = 0.96;
      accGroup.add(mast, dish, beacon);
    } else if (config.accessoryId === 2) {
      // 2: Генератор щита (парные плечевые эмиттеры)
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.28, 12), darkTrimMat);
        pod.position.set(side * (0.58 * sHull), 0.02, 0);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), crystalMat);
        dome.position.set(side * (0.58 * sHull), 0.18, 0);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 18), accentMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * (0.58 * sHull), 0.16, 0);
        accGroup.add(pod, dome, ring);
      }
    } else if (config.accessoryId === 3) {
      // 3: Грузовые контейнеры по бортам
      for (const side of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.85, 8, 12), secondaryMat);
        tank.rotation.x = Math.PI / 2;
        tank.position.set(side * (0.72 * sHull), -0.45 * sHull, 0.22);
        const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 12), darkTrimMat);
        strap.rotation.x = Math.PI / 2;
        strap.position.set(side * (0.72 * sHull), -0.45 * sHull, 0.22);
        accGroup.add(tank, strap);
      }
    } else if (config.accessoryId === 4) {
      // 4: Плазменный реактор на спине
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.22, 0.86), darkTrimMat);
      cradle.position.y = 0.08;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.72, 14), crystalMat);
      core.rotation.x = Math.PI / 2;
      core.position.y = 0.26;
      const fin1 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 16), secondaryMat);
      fin1.position.set(0, 0.26, -0.2);
      const fin2 = fin1.clone();
      fin2.position.z = 0.2;
      accGroup.add(cradle, core, fin1, fin2);
    } else {
      // 5: Бортовые автоматические турели
      for (const side of [-1, 1]) {
        const mount = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), darkTrimMat);
        mount.position.set(side * (0.64 * sHull), 0.08, 0.1);
        const barrel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.75, 8), secondaryMat);
        barrel1.rotation.x = Math.PI / 2;
        barrel1.position.set(side * (0.64 * sHull) - 0.07, 0.12, 0.45);
        const barrel2 = barrel1.clone();
        barrel2.position.x = side * (0.64 * sHull) + 0.07;
        const glow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), thrusterFlameMat);
        glow.position.set(side * (0.64 * sHull), 0.12, 0.82);
        accGroup.add(mount, barrel1, barrel2, glow);
      }
    }

    accGroup.scale.setScalar(scales.accessory);
    ship.add(accGroup);
  }

  // ==========================================================================
  // 7. СПЕЦМОДУЛИ (Панель 4): ТОПЛИВНЫЕ БАКИ, РАКЕТНЫЕ ПОДЫ, ТЕРМО/АТМО-ПУШКИ
  // Синхронизируются и с Редактором, и с купленными уровнями tech!
  // ==========================================================================
  const fuelTankTier = Math.max(
    config.fuelTankId ?? 0,
    Math.max(0, Math.min(3, (tech?.fuelTankLevel ?? 1) - 1)),
  );
  const missileTier = Math.max(
    config.missilePodId ?? 0,
    Math.max(0, Math.min(3, (tech?.missileLevel ?? 1) - 1)),
  );
  const thermoLvl = Math.max(0, Math.min(4, tech?.thermoGunLevel ?? 0));
  const atmoLvl = Math.max(0, Math.min(4, tech?.atmoGunLevel ?? 0));
  const terraformTier = Math.max(config.terraformGunId ?? 0, thermoLvl > 0 || atmoLvl > 0 ? 1 : 0);

  // 7a. Топливные баки (светящиеся циановые/квантовые баллоны по бокам корпуса — Панель 4)
  const fuelGlassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(fuelTankTier >= 3 ? '#B57BFF' : fuelTankTier === 2 ? '#38BDF8' : '#48D1F5'),
    emissive: new THREE.Color(fuelTankTier >= 3 ? '#7E3AF2' : '#1A9BC4'),
    emissiveIntensity: 0.72 + fuelTankTier * 0.08,
    roughness: 0.2,
    metalness: 0.35,
  });
  const tankRadius = (0.21 + fuelTankTier * 0.04) * sHull;
  const tankLen = (0.72 + fuelTankTier * 0.2) * sHull;
  for (const side of [-1, 1]) {
    const tankX = side * (hullHalfWidth * 0.72 + 0.16 * sHull);
    const tankY = hullTopY * 0.72;
    const tankZ = -0.52 * sHull;
    const tankBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(tankRadius, tankLen, 8, 12),
      fuelGlassMat,
    );
    tankBody.rotation.x = Math.PI / 2;
    tankBody.position.set(tankX, tankY, tankZ);
    ship.add(tankBody);

    for (const ringZ of [-tankLen * 0.36, tankLen * 0.36]) {
      const capRing = new THREE.Mesh(
        new THREE.TorusGeometry(tankRadius * 1.08, 0.04 * sHull, 8, 14),
        darkTrimMat,
      );
      capRing.position.set(tankX, tankY, tankZ + ringZ);
      ship.add(capRing);
    }

    if (fuelTankTier >= 2) {
      const subTank = new THREE.Mesh(
        new THREE.CapsuleGeometry(tankRadius * 0.62, tankLen * 0.82, 6, 10),
        fuelGlassMat,
      );
      subTank.rotation.x = Math.PI / 2;
      subTank.position.set(tankX + side * tankRadius * 1.15, tankY - tankRadius * 0.35, tankZ - 0.05);
      ship.add(subTank);
    }
  }

  // 7b. Подкрыльевые ракетные поды (растут по уровню tech.missileLevel 1..4!)
  const missileBodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#E6F0F8'),
    roughness: 0.32,
    metalness: 0.45,
  });
  const missileTipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(missileTier >= 3 ? '#B57BFF' : '#EF4444'),
    emissive: new THREE.Color(missileTier >= 3 ? '#7E3AF2' : '#B91C1C'),
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const missilesPerWing = missileTier === 0 ? 1 : missileTier >= 3 ? 3 : 2;
  for (const side of [-1, 1]) {
    for (let m = 0; m < missilesPerWing; m++) {
      const mx = side * (wingAttachX + (0.48 + m * 0.36) * scales.wings);
      const my = -0.28 * sHull - (m === 1 ? 0.04 : 0);
      const mz = 0.08 * sHull - m * 0.1;

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.32), darkTrimMat);
      pylon.position.set(mx, my + 0.12, mz);
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08 + missileTier * 0.008, 0.088 + missileTier * 0.008, 0.78 + missileTier * 0.08, 10),
        missileBodyMat,
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.set(mx, my, mz);
      const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.088 + missileTier * 0.008, 0.26, 10), missileTipMat);
      noseCone.rotation.x = Math.PI / 2;
      noseCone.position.set(mx, my, mz + 0.52 + missileTier * 0.04);
      ship.add(pylon, tube, noseCone);
    }
  }

  // 7c. Носовые пушки: слева — Термо-пушка (оранжевый/голубой), справа — Атмо-пушка (зелёный/фиолетовый)
  const leftLevel = Math.max(thermoLvl, terraformTier);
  const rightLevel = Math.max(atmoLvl, terraformTier);
  const leftGlowMat = new THREE.MeshBasicMaterial({
    color: thermoLvl > 0 ? '#FF7D45' : '#F5C242',
  });
  const rightGlowMat = new THREE.MeshBasicMaterial({
    color: atmoLvl > 0 ? '#54B878' : '#48BFE3',
  });

  for (const side of [-1, 1]) {
    const isThermoSide = side === -1;
    const gunLvl = isThermoSide ? leftLevel : rightLevel;
    const gunPurchased = isThermoSide ? thermoLvl > 0 : atmoLvl > 0;
    const barrelLen = (0.68 + gunLvl * 0.18) * sHull;
    const gx = side * (0.34 * sHull);
    const gy = -0.18 * sHull;
    const gz = hullFrontZ * 0.84;

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072 + gunLvl * 0.008, 0.098 + gunLvl * 0.008, barrelLen, 10),
      darkTrimMat,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(gx, gy, gz + barrelLen * 0.38);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.085 + gunLvl * 0.01, 0.025, 8, 12),
      gunPurchased ? (isThermoSide ? secondaryMat : accentMat) : darkTrimMat,
    );
    collar.position.set(gx, gy, gz + barrelLen * 0.72);

    const tipGlow = new THREE.Mesh(
      new THREE.SphereGeometry(gunPurchased ? 0.082 : 0.055, 8, 8),
      isThermoSide ? leftGlowMat : rightGlowMat,
    );
    tipGlow.position.set(gx, gy, gz + barrelLen * 0.9);
    ship.add(barrel, collar, tipGlow);

    // Доп. энергетическое кольцо для улучшенных терраформ-пушек (Ур. 2..4)
    if (gunPurchased && gunLvl >= 2) {
      const boostRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.115, 0.022, 8, 14),
        isThermoSide ? leftGlowMat : rightGlowMat,
      );
      boostRing.position.set(gx, gy, gz + barrelLen * 0.45);
      ship.add(boostRing);
    }
  }

  // 7d. Боковые десантные капсулы (Десантный отсек Ур. 1..4 -> 3 / 4 / 5 / 6 бойцов)
  const crewBayLvl = Math.max(
    1,
    Math.min(4, Math.floor(tech?.crewBayLevel ?? config.crewBayLevel ?? 1)),
  );
  const crewPodGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(crewBayLvl >= 4 ? '#F5C242' : crewBayLvl >= 3 ? '#6EE7B7' : '#54B878'),
  });
  const podScale = 1 + (crewBayLvl - 1) * 0.18;
  const podRadius = 0.155 * podScale * sHull;
  const podLen = (0.42 + (crewBayLvl - 1) * 0.16) * sHull;
  const podsPerSide = crewBayLvl >= 3 ? 2 : 1;

  for (const side of [-1, 1]) {
    const basePodX = side * (hullHalfWidth * 0.96 + podRadius * 0.75);
    const basePodY = -0.24 * sHull;

    for (let p = 0; p < podsPerSide; p++) {
      const podZ = (podsPerSide === 2 ? (p === 0 ? 0.42 : -0.34) : 0.24) * sHull;
      const curRadius = p === 0 ? podRadius : podRadius * 0.86;
      const curLen = p === 0 ? podLen : podLen * 0.84;

      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(0.28 * sHull, 0.12 * sHull, curLen * 0.72),
        darkTrimMat,
      );
      strut.position.set(basePodX - side * curRadius * 0.7, basePodY + 0.06 * sHull, podZ);
      ship.add(strut);

      const capsule = new THREE.Mesh(
        new THREE.CapsuleGeometry(curRadius, curLen, 8, 12),
        secondaryMat,
      );
      capsule.rotation.x = Math.PI / 2;
      capsule.position.set(basePodX, basePodY, podZ);
      ship.add(capsule);

      const hatchBand = new THREE.Mesh(
        new THREE.CylinderGeometry(curRadius * 1.08, curRadius * 1.08, curLen * 0.34, 12),
        darkTrimMat,
      );
      hatchBand.rotation.x = Math.PI / 2;
      hatchBand.position.set(basePodX, basePodY, podZ + curLen * 0.08);
      ship.add(hatchBand);

      const viewport = new THREE.Mesh(
        new THREE.SphereGeometry(curRadius * 0.48, 10, 8),
        crewPodGlowMat,
      );
      viewport.position.set(basePodX + side * curRadius * 0.74, basePodY, podZ + curLen * 0.16);
      ship.add(viewport);

      const frontLens = new THREE.Mesh(
        new THREE.SphereGeometry(curRadius * 0.46, 10, 8),
        crewPodGlowMat,
      );
      frontLens.position.set(basePodX, basePodY, podZ + curLen * 0.56 + curRadius * 0.52);
      ship.add(frontLens);

      // На Ур.4 (6 бойцов) добавляем бронированные золотые ободы и нижний шлюзовой маяк
      if (crewBayLvl >= 4) {
        const heavyRing = new THREE.Mesh(
          new THREE.TorusGeometry(curRadius * 1.12, 0.032 * sHull, 8, 16),
          accentMat,
        );
        heavyRing.position.set(basePodX, basePodY, podZ - curLen * 0.25);
        ship.add(heavyRing);
      }
    }
  }

  ship.userData.thrusters = thrusters;
  return ship;
}

export function animateShipThrusters(ship: THREE.Object3D, elapsed: number, thrust = 1): void {
  const thrusters = ship.userData.thrusters as THREE.Mesh[] | undefined;
  if (!thrusters) return;
  for (let i = 0; i < thrusters.length; i++) {
    const flame = thrusters[i];
    const pulse = 0.82 + Math.sin(elapsed * 22 + i * 1.7) * 0.18;
    const scaleY = pulse * (0.75 + thrust * 0.55);
    flame.scale.set(0.95 + Math.sin(elapsed * 18 + i) * 0.08, scaleY, 0.95);
  }
}

/**
 * 3D-модель гигантского БОСС-КОРАБЛЯ (Флагман-дредноут космической расы, как на Панели 2).
 * Перед направлен по оси +Z.
 */
export function buildBossDreadnoughtMesh(
  primaryHex = '#8B3DFF',
  secondaryHex = '#F5C242',
  accentHex = '#FF595E',
): THREE.Group {
  const boss = new THREE.Group();
  const thrusters: THREE.Mesh[] = [];

  const armorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryHex),
    roughness: 0.36,
    metalness: 0.44,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#221B33'),
    roughness: 0.45,
    metalness: 0.68,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(secondaryHex),
    roughness: 0.3,
    metalness: 0.62,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
  });
  const glowEngineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FF9F43'),
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Центральный массивный ромбовидный корпус флагмана
  const mainBody = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 1), armorMat);
  mainBody.scale.set(1.35, 0.58, 1.85);
  boss.add(mainBody);

  // Верхняя командная цитадель с пылающим визором
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 0.95, 8), darkMat);
  bridge.position.set(0, 1.05, -0.2);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.32, 0.72), coreMat);
  visor.position.set(0, 1.12, 0.72);
  const crownSpire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.35, 6), trimMat);
  crownSpire.position.set(0, 2.05, -0.35);
  boss.add(bridge, visor, crownSpire);

  // Светящееся ядро на носу (главное орудие)
  const noseCore = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 12), coreMat);
  noseCore.position.set(0, 0.05, 3.25);
  const noseRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.14, 10, 20), trimMat);
  noseRing.position.set(0, 0.05, 2.95);
  boss.add(noseCore, noseRing);

  // Широкие бронированные крылья дредноута с тяжёлыми орудийными гондолами и ракетными пилонами
  for (const side of [-1, 1]) {
    const innerWing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 2.5), armorMat);
    innerWing.position.set(side * 2.8, 0.05, -0.25);
    innerWing.rotation.y = -side * 0.28;
    innerWing.rotation.z = side * 0.08;
    boss.add(innerWing);

    const outerBlade = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 1.45), darkMat);
    outerBlade.position.set(side * 4.9, 0.35, -0.85);
    outerBlade.rotation.y = -side * 0.42;
    outerBlade.rotation.z = side * 0.22;
    boss.add(outerBlade);

    const goldRib = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.35), trimMat);
    goldRib.position.set(side * 3.1, 0.3, 0.65);
    goldRib.rotation.y = -side * 0.28;
    boss.add(goldRib);

    // Крыльевые пушки
    const cannonPod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.2, 10), darkMat);
    cannonPod.rotation.x = Math.PI / 2;
    cannonPod.position.set(side * 3.6, -0.15, 1.35);
    const cannonTip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), coreMat);
    cannonTip.position.set(side * 3.6, -0.15, 2.5);
    boss.add(cannonPod, cannonTip);

    // Реактивные сопла на корме
    for (const offset of [1.1, 2.5]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.85, 12), darkMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side * offset, -0.05, -2.9);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.85, 10), glowEngineMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(side * offset, -0.05, -4.1);
      thrusters.push(flame);
      boss.add(nozzle, flame);
    }
  }

  // Силовое кольцо вокруг флагмана
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.09, 10, 40),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.42,
    }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  boss.add(shieldRing);

  boss.userData.thrusters = thrusters;
  return boss;
}

/**
 * 3D-модель тяжёлого КРЕЙСЕРА расы (в 2.2x крупнее истребителя, со щитовым контуром
 * и парными пусковыми установками тяжёлых ракет). Перед направлен по оси +Z.
 */
export function buildCruiserMesh(
  primaryHex = '#E87A30',
  secondaryHex = '#F5C242',
  accentHex = '#48BFE3',
): THREE.Group {
  const cruiser = new THREE.Group();
  const thrusters: THREE.Mesh[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryHex),
    roughness: 0.38,
    metalness: 0.42,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#233240'),
    roughness: 0.45,
    metalness: 0.65,
  });
  const secMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(secondaryHex),
    roughness: 0.32,
    metalness: 0.55,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accentHex) });
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#FF9F43',
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Массивный удлинённый корпус крейсера
  const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.92, 4.1), hullMat);
  cruiser.add(mainHull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.55, 6), secMat);
  bow.rotation.x = Math.PI / 2;
  bow.position.set(0, 0, 2.75);
  cruiser.add(bow);

  // Командная рубка
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.62, 1.45), trimMat);
  bridge.position.set(0, 0.72, -0.35);
  const bridgeWindow = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.25), glowMat);
  bridgeWindow.position.set(0, 0.76, 0.32);
  cruiser.add(bridge, bridgeWindow);

  // Бронированные бортовые гондолы с ракетными установками
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 2.15), hullMat);
    wing.position.set(side * 1.65, -0.05, -0.2);
    wing.rotation.y = -side * 0.2;
    cruiser.add(wing);

    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.25, 10), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 2.15, -0.08, 0.55);
    const launcherTip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowMat);
    launcherTip.position.set(side * 2.15, -0.08, 1.72);
    cruiser.add(pod, launcherTip);

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.72, 10), trimMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(side * 0.95, -0.04, -2.25);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 8), flameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * 0.95, -0.04, -3.25);
    thrusters.push(flame);
    cruiser.add(nozzle, flame);
  }

  // Центральный двигатель и энергоконтур щита
  const centerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.75, 10), flameMat);
  centerFlame.rotation.x = -Math.PI / 2;
  centerFlame.position.set(0, 0, -3.35);
  thrusters.push(centerFlame);
  cruiser.add(centerFlame);

  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.85, 0.06, 8, 28),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.38,
    }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  cruiser.userData.shieldRing = shieldRing;
  cruiser.add(shieldRing);

  cruiser.userData.thrusters = thrusters;
  return cruiser;
}

/** 3D-модель самонаводящейся ракеты игрока */
/** Яркая визуально отличимая ионно-плазменная ракета игрока (цианово-золотая с Х-крыльями и кольцом оглушения!) */
export function buildMissileMesh(colorHex = '#38E8FF', isPlayer = true): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(isPlayer ? 0.18 : 0.14, isPlayer ? 0.22 : 0.16, isPlayer ? 1.45 : 1.05, 10),
    new THREE.MeshStandardMaterial({
      color: isPlayer ? '#F0FAFF' : '#E2EDF5',
      roughness: 0.25,
      metalness: 0.65,
    }),
  );
  body.rotation.x = Math.PI / 2;

  const warhead = new THREE.Mesh(
    new THREE.ConeGeometry(isPlayer ? 0.21 : 0.15, isPlayer ? 0.52 : 0.38, 10),
    new THREE.MeshBasicMaterial({ color: isPlayer ? '#7CEBFF' : colorHex }),
  );
  warhead.rotation.x = Math.PI / 2;
  warhead.position.z = isPlayer ? 0.96 : 0.7;

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(isPlayer ? 0.28 : 0.2, isPlayer ? 1.85 : 0.95, 8),
    new THREE.MeshBasicMaterial({
      color: isPlayer ? '#38E8FF' : '#F5C242',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = isPlayer ? -1.55 : -0.95;

  g.add(body, warhead, flame);

  if (isPlayer) {
    // 4 золотых Х-стабилизатора и сияющее импульсное кольцо оглушения
    const finMat = new THREE.MeshBasicMaterial({ color: '#F5C242' });
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.36), finMat);
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      fin.position.set(Math.cos(ang) * 0.22, Math.sin(ang) * 0.22, -0.45);
      fin.rotation.z = ang + Math.PI / 2;
      g.add(fin);
    }

    const shockRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.055, 8, 16),
      new THREE.MeshBasicMaterial({
        color: '#38E8FF',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    shockRing.position.z = 0.25;
    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 1.35, 8),
      new THREE.MeshBasicMaterial({
        color: '#FFF7C2',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    innerFlame.rotation.x = -Math.PI / 2;
    innerFlame.position.z = -1.25;
    g.add(shockRing, innerFlame);
  }

  return g;
}

/** Крупная яркая ТЯЖЁЛАЯ РАКЕТА крейсеров и босса (отлично видна для уклонения!) */
export function buildHeavyRocketMesh(colorHex = '#FF4D2E'): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.3, 1.75, 10),
    new THREE.MeshStandardMaterial({ color: '#2B3A4A', roughness: 0.35, metalness: 0.65 }),
  );
  body.rotation.x = Math.PI / 2;

  const warhead = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.65, 10),
    new THREE.MeshBasicMaterial({ color: colorHex }),
  );
  warhead.rotation.x = Math.PI / 2;
  warhead.position.z = 1.15;

  const dangerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.06, 6, 14),
    new THREE.MeshBasicMaterial({ color: '#F5C242' }),
  );
  dangerRing.position.z = 0.35;

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 1.75, 8),
    new THREE.MeshBasicMaterial({
      color: '#FF9F1C',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -1.65;

  g.add(body, warhead, dangerRing, flame);
  return g;
}

/**
 * Стилизованное существо из Игры 2 (скруглённое, с крыльями, ранцем и визором,
 * как на прикреплённых скриншотах 1 и 3). Опора строго на y = 0.
 */
export function buildStage2CreatureMesh(
  appearance: CreatureAppearance,
  isCommander = false,
): THREE.Group {
  const group = new THREE.Group();
  const primary = isCommander ? '#F3F7FB' : appearance.primaryColor || '#E87A30';
  const secondary = isCommander ? '#F5C242' : appearance.secondaryColor || '#F5C242';
  const accent = isCommander ? '#48BFE3' : appearance.patternColor || '#C9445B';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primary),
    roughness: 0.55,
    metalness: 0.08,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(secondary),
    roughness: 0.48,
    metalness: 0.12,
  });
  const crestMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accent),
    roughness: 0.45,
    metalness: 0.15,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1A2633'),
    roughness: 0.25,
    metalness: 0.5,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8BA4B8'),
    roughness: 0.35,
    metalness: 0.55,
  });

  // Ножки (стоят на y = 0)
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.24, 6, 10), bodyMat);
    leg.position.set(side * 0.19, 0.22, 0);
    group.add(leg);
  }

  // Округлое туловище
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), bodyMat);
  torso.scale.set(0.95, 1.18, 0.88);
  torso.position.set(0, 0.68, 0);
  group.add(torso);

  // Голова
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), bodyMat);
  head.scale.set(1.05, 0.92, 1.0);
  head.position.set(0, 1.18, 0.06);
  group.add(head);

  // Ушки / гребни
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 10), crestMat);
    ear.position.set(side * 0.22, 1.48, 0.02);
    ear.rotation.z = -side * 0.28;
    group.add(ear);
  }

  // Тёмные очки / визор как на скриншоте 1
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.12), darkMat);
  visor.position.set(0, 1.24, 0.32);
  group.add(visor);

  // Крылья за спиной
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.78, 8), wingMat);
    wing.scale.set(1.0, 1.0, 0.24);
    wing.position.set(side * 0.52, 0.95, -0.2);
    wing.rotation.z = -side * 0.95;
    wing.rotation.y = side * 0.25;
    group.add(wing);
  }

  // Реактивный ранец
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.18), packMat);
  jetpack.position.set(0, 0.82, -0.34);
  group.add(jetpack);

  // Командная звезда / корона для Полководца
  if (isCommander) {
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: '#F5C242' }),
    );
    crown.position.set(0, 1.72, 0.05);
    group.add(crown);
    group.scale.setScalar(1.22);
  }

  return group;
}
