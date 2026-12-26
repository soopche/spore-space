import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdventureToSpaceResult,
  BASE_SHIP_BUILD_BUDGET,
  SHIP_WEAPONS,
  Stage2ToSpacePayload,
  applyAdventureResultToSave,
  applyStage2PayloadToSave,
  computeCaptainBonuses,
  computeClimateRing,
  computePlanetTScore,
  computeShipStats,
  decodeBase64UrlUtf8,
  encodeBase64UrlUtf8,
  getShipBuildBudget,
  grantShipProgress,
} from './spaceContract';
import {
  calculateSystemDistance,
  calculateWarpEnergyCost,
  generateGalaxy,
} from './galaxyGenerator';
import {
  SPACE_FACTION_IDS,
  createDefaultFactionRelations,
  getFactionSystemCount,
  resetAllWarsToNeutral,
  setFactionRelation,
  syncGalaxyOwnersWithRelations,
} from './spaceFactions';
import {
  DNA_TO_MONEY_RATE,
  INITIAL_SPACE_MONEY,
  advanceGalaxyProduction,
  convertStage2DnaToMoney,
  getShipModuleUnlockCost,
  harvestPlanetStorage,
  spendCost,
} from './spaceEconomy';
import {
  applyDamageToPlayerVitals,
  getPlanetFlightProfile,
  segmentHitsSphere,
  spawnOrbitalShipsForPlanet,
  stepOrbitalShips,
  tickPlayerVitalsRegen,
} from './planetCombat';
import {
  STAGE2_URL,
  buildAdventureMission,
  buildHomeVisitMission,
  buildStage2MissionUrl,
  createDefaultTestSave,
  migrateSpaceSave,
  parseIncomingHash,
} from './missionBridge';
import {
  createInitialFlightState,
  normalToLatLon,
  stepSphericalFlight,
} from './flightPhysics';

test('UTF-8 Base64URL roundtrip preserves Russian species names and emojis', () => {
  const original = {
    species: 'Огненный Плавник ★',
    squad: [{ name: 'Полководец «Гром»', role: 'infantry' }],
    planet: 'Акватерра-1',
  };
  const encoded = encodeBase64UrlUtf8(original);
  assert.ok(!encoded.includes('+'), 'should not contain +');
  assert.ok(!encoded.includes('/'), 'should not contain /');
  assert.ok(!encoded.includes('='), 'should not contain =');
  const decoded = decodeBase64UrlUtf8<typeof original>(encoded);
  assert.deepEqual(decoded, original);
});

test('Galaxy generator produces 24 systems, 6 races, 2-5 planets with 0-2 populated, and 3 size classes', () => {
  const galaxy = generateGalaxy('Звёздный Плавник');
  assert.equal(galaxy.length, 24);
  assert.equal(galaxy[0].owner, 'player');
  assert.equal(galaxy[0].planets[0].isHomeworld, true);

  // Все 6 рас присутствуют; Крон контролирует 3-4 системы, остальные 1-2
  for (const factionId of SPACE_FACTION_IDS) {
    const count = getFactionSystemCount(galaxy, factionId);
    if (factionId === 'kron') {
      assert.ok(count >= 3 && count <= 4, `kron should have 3-4 systems, got ${count}`);
    } else {
      assert.ok(count >= 1 && count <= 2, `${factionId} should have 1-2 systems, got ${count}`);
    }
  }

  const seenSizes = new Set<string>();
  const seenResources = new Set<string>();

  for (const sys of galaxy) {
    assert.ok(sys.planets.length >= 2 && sys.planets.length <= 5);
    const populatedCount = sys.planets.filter(
      (p) => p.owner !== 'wild' && p.owner !== 'player',
    ).length;
    assert.ok(
      populatedCount <= 2,
      `system ${sys.name} must have 0-2 populated race planets, got ${populatedCount}`,
    );

    for (const pl of sys.planets) {
      assert.ok(pl.gravity >= 0.55 && pl.gravity <= 1.35);
      assert.ok(pl.difficulty >= 1 && pl.difficulty <= 5);
      seenSizes.add(pl.sizeClass);
      seenResources.add(pl.resourceType);
      if (pl.sizeClass === 'small') assert.equal(pl.flightRadius, 20);
      if (pl.sizeClass === 'medium') assert.equal(pl.flightRadius, 40);
      if (pl.sizeClass === 'giant') {
        assert.ok(pl.flightRadius >= 75 && pl.flightRadius <= 85);
      }
    }
  }

  assert.deepEqual([...seenSizes].sort(), ['giant', 'medium', 'small']);
  assert.deepEqual([...seenResources].sort(), ['blue', 'green', 'purple', 'red']);

  const dist = calculateSystemDistance(galaxy[0], galaxy[1]);
  assert.ok(dist > 0);
  assert.ok(calculateWarpEnergyCost(dist) >= 8);
});

test('Stage 2 #dna= payload keeps Hero Level 18 & Squad while Ship starts at Level 1 with 400 build points', () => {
  const payload: Stage2ToSpacePayload = {
    source: 'evo_shore_stage2',
    version: 2,
    species: 'Береговой Дракон',
    diet: 'carnivore',
    appearance: {
      primaryColor: '#E87A30',
      secondaryColor: '#F5C242',
      patternColor: '#48BFE3',
      pattern: 'biolum',
    },
    heroLevel: 18,
    stats: {
      physique: 50,
      agility: 40,
      stamina: 35,
      health: 60,
      intellect: 44,
      leadership: 32,
    },
    dnaPoints: 2500,
    pearls: 40,
    eraIndex: 6,
    squad: [
      { id: 's1', name: 'Вожак', role: 'infantry', level: 20, maxHp: 2200, isCommander: true },
      { id: 's2', name: 'Крыло', role: 'flier', level: 12, maxHp: 400 },
    ],
  };

  const hash = `#dna=${encodeBase64UrlUtf8(payload)}`;
  const parsed = parseIncomingHash(hash);
  assert.equal(parsed.type, 'dna');

  const galaxy = generateGalaxy(payload.species);
  const save = applyStage2PayloadToSave(payload, galaxy, null);
  assert.equal(save.species, 'Береговой Дракон');
  assert.equal(save.heroLevel, 18);
  assert.equal(save.shipLevel, 1);
  assert.equal(save.money, INITIAL_SPACE_MONEY);
  assert.equal(save.stage2DnaReserve, 2500);
  assert.equal(getShipBuildBudget(save.shipLevel, save.shipBuildBonusPoints), BASE_SHIP_BUILD_BUDGET);
  assert.equal(save.squad[0].isCommander, true);
  assert.equal(save.squad[0].level, 20);

  const bonuses = computeCaptainBonuses(payload.stats);
  assert.ok(bonuses.warpRangeBonus >= 6);
  assert.ok(bonuses.armorBonus >= 25);
  assert.ok(bonuses.maxSquadSize >= 7);
});

test('Ship Lv.1 balanced build fits 400 pts at ~28-30% stats; specialized build hits ~50% while others stay <= 22%', () => {
  const save = createDefaultTestSave();
  assert.equal(save.shipLevel, 1);
  assert.equal(save.heroLevel, 15);
  assert.equal(getShipBuildBudget(save.shipLevel, save.shipBuildBonusPoints), 400);

  // 1. Стартовая сбалансированная сборка укладывается в 400 очков и держит характеристики около ~28-30%
  const balanced = computeShipStats(save.shipConfig, save.stats);
  assert.ok(balanced.buildCost <= 400, `starter cost ${balanced.buildCost} <= 400`);
  for (const [key, pct] of Object.entries(balanced.percents)) {
    assert.ok(pct >= 24 && pct <= 33, `balanced ${key} = ${pct}% should be ~28-30%`);
  }

  // 2. Специализация в Оружие в пределах 400 очков: уменьшаем остальные части до 0.7x и ставим Орбитальную «Нову» 1.2x
  const weaponFocusedConfig = {
    ...save.shipConfig,
    hullId: 0,
    cockpitId: 0,
    wingsId: 0,
    engineId: 0,
    weaponId: 5,
    accessoryId: 0,
    scales: {
      hull: 0.7,
      cockpit: 0.7,
      wings: 0.7,
      engine: 0.7,
      weapon: 1.2,
      accessory: 1.0,
    },
  };
  const focused = computeShipStats(weaponFocusedConfig, save.stats);
  assert.ok(focused.buildCost <= 400, `focused cost ${focused.buildCost} <= 400`);
  assert.ok(
    focused.percents.weaponPct >= 50,
    `weaponPct = ${focused.percents.weaponPct}% should reach >= 50%`,
  );
  assert.ok(focused.percents.speedPct <= 20, `speedPct = ${focused.percents.speedPct}% <= 20%`);
  assert.ok(focused.percents.shieldPct <= 21, `shieldPct = ${focused.percents.shieldPct}% <= 21%`);
  assert.ok(focused.percents.warpPct <= 20, `warpPct = ${focused.percents.warpPct}% <= 20%`);
  assert.ok(focused.percents.cargoPct <= 20, `cargoPct = ${focused.percents.cargoPct}% <= 20%`);

  // 3. Увеличение размера деталей напрямую растит и характеристики, и стоимость сборки
  const scaledUp = computeShipStats(
    {
      ...save.shipConfig,
      scales: { ...save.shipConfig.scales, hull: 1.5, weapon: 1.5 },
    },
    save.stats,
  );
  assert.ok(scaledUp.buildCost > balanced.buildCost);
  assert.ok(scaledUp.shield > balanced.shield);
  assert.ok(scaledUp.weaponPower > balanced.weaponPower);
});

test('Ship XP progression levels up ship and expands build budget without altering Hero Level or Squad', () => {
  const save = createDefaultTestSave();
  const initialBudget = getShipBuildBudget(save.shipLevel, save.shipBuildBonusPoints);
  const { nextSave, leveledUp } = grantShipProgress(save, 300, 40);

  assert.equal(leveledUp, true);
  assert.equal(nextSave.shipLevel, 2);
  assert.equal(nextSave.heroLevel, save.heroLevel);
  assert.deepEqual(nextSave.squad, save.squad);
  assert.ok(getShipBuildBudget(nextSave.shipLevel, nextSave.shipBuildBonusPoints) > initialBudget);
});

test('Adventure #result= awards loot once, grants ship progression, and guards against F5 duplicates', () => {
  const save = createDefaultTestSave();
  const targetPlanet = save.galaxy[1].planets[0];

  const result: AdventureToSpaceResult = {
    missionInstanceId: 'mis_unique_001',
    planetId: targetPlanet.id,
    status: 'victory',
    xpGained: 500,
    dnaLoot: 120,
    creditsLoot: 900,
    relics: ['Сфера Предтеч'],
    capturedCreatures: ['Кристальный Страж'],
    planetConquered: true,
    squadSurvivors: save.squad,
  };

  const first = applyAdventureResultToSave(save, result);
  assert.equal(first.applied, true);
  assert.equal(first.nextSave.credits, save.credits + 900);
  assert.equal(first.nextSave.currentPlanetId, targetPlanet.id);
  assert.equal(first.nextSave.galaxy[1].planets[0].owner, 'player');
  assert.ok(first.nextSave.relics.includes('Сфера Предтеч'));
  assert.ok(
    getShipBuildBudget(first.nextSave.shipLevel, first.nextSave.shipBuildBonusPoints) > 400,
    'victory should grow ship build budget',
  );

  // Повторное применение той же миссии (F5) не должно начислить награду повторно
  const second = applyAdventureResultToSave(first.nextSave, result);
  assert.equal(second.applied, false);
  assert.equal(second.nextSave.credits, first.nextSave.credits);
});

test('Terraforming climate ring and T-score calculations respond properly', () => {
  assert.equal(computeClimateRing(0.95, 0.9), 0);
  assert.equal(computeClimateRing(0.7, 0.1), 1);
  assert.equal(computeClimateRing(0.4, 0.2), 2);
  assert.equal(computeClimateRing(0.1, 0.08), 3);

  assert.equal(computePlanetTScore(0.05, 0.05, 2, 2), 3);
  assert.equal(computePlanetTScore(0.05, 0.05, 0, 0), 1);
});

test('Spherical flight physics moves strictly along nose direction across poles without stalling', () => {
  let state = createInitialFlightState(1.2, 0.4, 5.0);
  const startNormal = { ...state.normal };

  // Летим вперёд прямо через Северный полюс в течение 3 секунд
  let maxY = state.normal.y;
  for (let i = 0; i < 120; i++) {
    const prev = state;
    state = stepSphericalFlight(state, {
      throttle: 1,
      turn: 0,
      altDelta: 0,
      maxAngularSpeed: 0.6,
      maxTurnSpeed: 2.0,
      dt: 0.025,
    });
    if (state.normal.y > maxY) maxY = state.normal.y;

    // Проверяем, что вектор перемещения сонаправлен с prev.forward
    const dx = state.normal.x - prev.normal.x;
    const dy = state.normal.y - prev.normal.y;
    const dz = state.normal.z - prev.normal.z;
    const stepDotForward = dx * prev.forward.x + dy * prev.forward.y + dz * prev.forward.z;
    assert.ok(stepDotForward > 0, `frame ${i}: movement must strictly align with forward nose`);

    // Проверяем ортонормированность (|n| = 1, |f| = 1, n·f = 0)
    const nLen = Math.hypot(state.normal.x, state.normal.y, state.normal.z);
    const fLen = Math.hypot(state.forward.x, state.forward.y, state.forward.z);
    const nDotF =
      state.normal.x * state.forward.x +
      state.normal.y * state.forward.y +
      state.normal.z * state.forward.z;
    assert.ok(Math.abs(nLen - 1) < 1e-5);
    assert.ok(Math.abs(fLen - 1) < 1e-5);
    assert.ok(Math.abs(nDotF) < 1e-5);
  }

  // Корабль успешно прошёл через полюс (y ~ 1) и продолжил полёт по обратной стороне сферы
  assert.ok(maxY > 0.99, `should cross North Pole smoothly (maxY=${maxY})`);
  assert.ok(
    Math.hypot(
      state.normal.x - startNormal.x,
      state.normal.y - startNormal.y,
      state.normal.z - startNormal.z,
    ) > 0.8,
  );

  // Проверяем обратную конвертацию в координаты (lat, lon)
  const coords = normalToLatLon(state.normal);
  assert.ok(Number.isFinite(coords.lat) && Number.isFinite(coords.lon));
});

test('Mission bridge builds valid Stage 2 launch URL with encoded mission payload', () => {
  const save = createDefaultTestSave();
  const planet = save.galaxy[2].planets[0];
  const mission = buildAdventureMission(save, planet, 'https://example.app');
  const url = buildStage2MissionUrl(mission, 'https://example.app');

  assert.ok(url.startsWith(`${STAGE2_URL}/?from=https%3A%2F%2Fexample.app#mission=`));
  const encodedPart = url.split('#mission=')[1];
  const decoded = decodeBase64UrlUtf8<typeof mission>(encodedPart);
  assert.equal(decoded.mode, 'adventure');
  assert.equal(decoded.planetId, planet.id);
  assert.equal(decoded.hero.species, save.species);
  assert.equal(decoded.hero.heroLevel, 15);
});

test('Homeworld landing builds mode=home_visit ticket with surviving squad and accumulated DNA bonus', () => {
  const save = createDefaultTestSave();
  save.stage2DnaReserve = 2450;
  save.dnaPoints = 2450;
  const homeworld = save.galaxy[0].planets[0];
  assert.equal(homeworld.isHomeworld, true);

  const mission = buildHomeVisitMission(save, homeworld, 'https://space.example.app/');
  const autoMission = buildAdventureMission(save, homeworld, 'https://space.example.app/');
  assert.equal(mission.mode, 'home_visit');
  assert.equal(autoMission.mode, 'home_visit');
  assert.equal(mission.returnUrl, 'https://space.example.app/');
  assert.equal(mission.dnaBonus, 2450);
  assert.equal(mission.dnaPoints, 2450);
  assert.equal(mission.squad.length, save.squad.length);
  assert.ok(mission.missionInstanceId.startsWith('home_'));

  const url = buildStage2MissionUrl(mission, 'https://space.example.app');
  const decoded = decodeBase64UrlUtf8<typeof mission>(url.split('#mission=')[1]);
  assert.equal(decoded.mode, 'home_visit');
  assert.equal(decoded.dnaBonus, 2450);
  assert.equal(decoded.squad.length, save.squad.length);
});

test('home_resupply #result= updates squad & hero without altering galaxy conquest status and returns to homeworld orbit', () => {
  const save = createDefaultTestSave();
  const homeworld = save.galaxy[0].planets[0];
  const remoteSystem = save.galaxy[3];
  const remotePlanet = remoteSystem.planets[0];
  // Симулируем, что игрок ранее был в далёкой системе, а одна из планет уже захвачена
  save.currentSystemId = remoteSystem.id;
  save.currentPlanetId = remotePlanet.id;
  save.galaxy[1].planets[0].conquered = true;
  save.galaxy[1].planets[0].owner = 'player';
  const galaxySnapshotBefore = JSON.stringify(save.galaxy);

  const resupplyResult: AdventureToSpaceResult = {
    missionInstanceId: 'home_resupply_001',
    planetId: remotePlanet.id,
    status: 'home_resupply',
    xpGained: 0,
    dnaLoot: 0,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: true, // Даже если придёт true, home_resupply НЕ должен менять захват планет!
    squadSurvivors: [
      {
        id: 'cmd-1',
        name: 'Полководец',
        role: 'infantry',
        level: 22,
        maxHp: 2800,
        isCommander: true,
        upgradeTier: 3,
      },
      {
        id: 'sq-new',
        name: 'Новый Гвардеец',
        role: 'guardian',
        level: 14,
        maxHp: 950,
        upgradeTier: 2,
      },
    ],
    hero: {
      species: 'Огненный Плавник II',
      heroLevel: 19,
      appearance: {
        primaryColor: '#48BFE3',
        secondaryColor: '#F5C242',
        patternColor: '#E87A30',
        pattern: 'biolum',
      },
      stats: {
        physique: 48,
        agility: 44,
        stamina: 38,
        health: 52,
        intellect: 46,
        leadership: 40,
      },
      dnaPoints: 890,
    },
  };

  const first = applyAdventureResultToSave(save, resupplyResult);
  assert.equal(first.applied, true);
  // Галактика и статус захвата планет остались нетронутыми
  assert.equal(JSON.stringify(first.nextSave.galaxy), galaxySnapshotBefore);
  assert.equal(first.nextSave.galaxy[3].planets[0].conquered, remotePlanet.conquered);
  // Корабль вернулся на орбиту родной планеты
  assert.equal(first.nextSave.currentSystemId, save.galaxy[0].id);
  assert.equal(first.nextSave.currentPlanetId, homeworld.id);
  assert.equal(first.nextSave.lastMode, 'planet_flight');
  // Обновлены отряд и капитан
  assert.equal(first.nextSave.squad.length, 2);
  assert.equal(first.nextSave.squad[1].name, 'Новый Гвардеец');
  assert.equal(first.nextSave.species, 'Огненный Плавник II');
  assert.equal(first.nextSave.heroLevel, 19);
  assert.equal(first.nextSave.appearance.primaryColor, '#48BFE3');
  assert.equal(first.nextSave.stats.intellect, 46);
  assert.equal(first.nextSave.dnaPoints, 890);

  // Повторная обработка (F5) игнорируется
  const second = applyAdventureResultToSave(first.nextSave, resupplyResult);
  assert.equal(second.applied, false);
});

test('DNA converter strictly exchanges 1 Stage 2 DNA = 50 Space Money with safe clamping', () => {
  assert.equal(DNA_TO_MONEY_RATE, 50);
  const step1 = convertStage2DnaToMoney(100, INITIAL_SPACE_MONEY, 10);
  assert.equal(step1.convertedDna, 10);
  assert.equal(step1.moneyGained, 500);
  assert.equal(step1.nextDnaReserve, 90);
  assert.equal(step1.nextMoney, 2000);

  const step2 = convertStage2DnaToMoney(step1.nextDnaReserve, step1.nextMoney, 50);
  assert.equal(step2.convertedDna, 50);
  assert.equal(step2.moneyGained, 2500);
  assert.equal(step2.nextDnaReserve, 40);
  assert.equal(step2.nextMoney, 4500);

  // Попытка обменять больше остатка безопасно ограничивается остатком
  const stepAll = convertStage2DnaToMoney(step2.nextDnaReserve, step2.nextMoney, 999);
  assert.equal(stepAll.convertedDna, 40);
  assert.equal(stepAll.nextDnaReserve, 0);
  assert.equal(stepAll.nextMoney, 6500);
});

test('Race-wide diplomacy syncs all systems and planets of a race simultaneously', () => {
  const galaxy = generateGalaxy('Огненный Плавник');
  let relations = createDefaultFactionRelations();
  assert.equal(relations.zark, 'war');
  assert.equal(relations.kron, 'neutral');

  // Объявляем войну Крону — все 3-4 системы Крона и их населённые планеты становятся hostile
  relations = setFactionRelation(relations, 'kron', 'war');
  const warGalaxy = syncGalaxyOwnersWithRelations(galaxy, relations);
  const kronSystems = warGalaxy.filter((s) => s.factionId === 'kron');
  assert.ok(kronSystems.length >= 3);
  for (const sys of kronSystems) {
    assert.equal(sys.owner, 'hostile');
    for (const pl of sys.planets) {
      if (pl.factionId === 'kron') {
        assert.equal(pl.owner, 'hostile');
      }
    }
  }

  // Сброс всех войн переводит Крон и Зарк в нейтралитет
  const peaceful = resetAllWarsToNeutral(relations);
  assert.equal(peaceful.kron, 'neutral');
  assert.equal(peaceful.zark, 'neutral');
  const peaceGalaxy = syncGalaxyOwnersWithRelations(warGalaxy, peaceful);
  for (const sys of peaceGalaxy) {
    if (sys.factionId === 'kron' || sys.factionId === 'zark') {
      assert.equal(sys.owner, 'neutral');
    }
  }
});

test('Passive colony mining respects storageCap, harvests cleanly, and enforces Tier 2/3 module unlock costs', () => {
  const save = createDefaultTestSave();
  const home = save.galaxy[0].planets[0];
  home.storedResources = 0;

  // Прокручиваем 120 секунд добычи
  const advanced = advanceGalaxyProduction(save.galaxy, 120);
  const minedHome = advanced[0].planets[0];
  assert.ok(minedHome.storedResources > 0, 'colony should passively mine resources');
  assert.ok(minedHome.storedResources <= minedHome.storageCap);

  // Долгое ожидание не превышает склад storageCap
  const capped = advanceGalaxyProduction(advanced, 10_000);
  assert.equal(capped[0].planets[0].storedResources, capped[0].planets[0].storageCap);

  // Сбор со склада
  const harvested = harvestPlanetStorage(capped[0].planets[0]);
  assert.equal(harvested.amount, capped[0].planets[0].storageCap);
  assert.equal(Math.floor(harvested.nextPlanet.storedResources), 0);

  // Разблокировка Tier 1 бесплатна, Tier 2 и Tier 3 стоят Деньги + ресурсы
  const tier1Weapon = SHIP_WEAPONS.find((w) => w.tier === 1)!;
  const tier2Weapon = SHIP_WEAPONS.find((w) => w.tier === 2)!;
  assert.equal(getShipModuleUnlockCost('weapon', tier1Weapon), null);
  const t2Cost = getShipModuleUnlockCost('weapon', tier2Weapon);
  assert.ok(t2Cost && t2Cost.money > 0 && (t2Cost.resources.red || 0) > 0);
  assert.equal(spendCost(100, { red: 0, blue: 0, green: 0, purple: 0 }, t2Cost!), null);
  const paid = spendCost(2000, { red: 10, blue: 10, green: 10, purple: 10 }, t2Cost!);
  assert.ok(paid && paid.nextMoney === 2000 - t2Cost!.money);
});

test('Orbital enemy ships spawn and dogfight above planet surface in front of player; shields absorb damage & regen', () => {
  const save = createDefaultTestSave();
  const zarkSys = save.galaxy.find((s) => s.factionId === 'zark');
  assert.ok(zarkSys, 'Zark faction system should exist');
  const zarkPlanet = zarkSys!.planets.find((p) => p.factionId === 'zark');
  assert.ok(zarkPlanet, 'Zark populated planet should exist');

  const profile = getPlanetFlightProfile(zarkPlanet!.sizeClass, zarkPlanet!.flightRadius);
  const playerNormal = { x: 0, y: 1, z: 0 };
  const playerForward = { x: 0, y: 0, z: 1 };
  const playerAlt = profile.defaultAlt;

  let ships = spawnOrbitalShipsForPlanet(zarkPlanet!, playerNormal, playerForward, playerAlt, 'Зарк');
  assert.ok(ships.length >= 1, 'populated race planet should spawn orbital ships');

  for (let i = 0; i < 40; i++) {
    const stepped = stepOrbitalShips(
      ships,
      playerNormal,
      playerForward,
      playerAlt,
      profile,
      true,
      i * 0.05,
      0.05,
    );
    ships = stepped.nextShips;
    for (const s of ships) {
      const r = Math.hypot(s.pos.x, s.pos.y, s.pos.z);
      assert.ok(
        r >= profile.flightRadius + profile.minAlt,
        `ship orbital radius ${r} must never clip below surface+minAlt`,
      );
    }
  }

  // После сближения корабли находятся перед носом игрока (z > 0 при forward=(0,0,1))
  assert.ok(ships.some((s) => s.pos.z > 0), 'hostile ships should engage in front of player');

  // Проверка урона по щиту и корпусу + регенерация щита после 4.5с
  let vitals = { shield: 100, maxShield: 100, hullHp: 120, maxHullHp: 120, timeSinceHit: 0 };
  const hit1 = applyDamageToPlayerVitals(vitals, 60);
  assert.equal(hit1.nextVitals.shield, 40);
  assert.equal(hit1.nextVitals.hullHp, 120);
  assert.equal(hit1.destroyed, false);

  const hit2 = applyDamageToPlayerVitals(hit1.nextVitals, 70);
  assert.equal(hit2.nextVitals.shield, 0);
  assert.equal(hit2.nextVitals.hullHp, 90);

  // До 4.5с регена нет
  vitals = tickPlayerVitalsRegen(hit2.nextVitals, 3.0);
  assert.equal(vitals.shield, 0);
  // После 4.5с щит начинает восстанавливаться
  vitals = tickPlayerVitalsRegen(vitals, 2.5);
  assert.ok(vitals.shield > 0, 'shield should regenerate after 4.5s out of combat');

  // Хитбокс-проверка сегмента
  assert.equal(segmentHitsSphere({ x: -5, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, { x: 0, y: 0.4, z: 0 }, 1.0), true);
  assert.equal(segmentHitsSphere({ x: -5, y: 3, z: 0 }, { x: 5, y: 3, z: 0 }, { x: 0, y: 0, z: 0 }, 1.0), false);
});

test('Spherical flight supports A/D strafe, Space/Z safe altitude limits, and Shift boost', () => {
  const base = createInitialFlightState(0, 0, 7.0);
  const boosted = stepSphericalFlight(base, {
    throttle: 1,
    strafe: 0,
    turn: 0,
    altDelta: 1,
    minAltitude: 3.4,
    maxAltitude: 18.0,
    boostMultiplier: 2.0,
    maxAngularSpeed: 0.35,
    maxTurnSpeed: 1.5,
    dt: 0.05,
  });
  const normalMove = stepSphericalFlight(base, {
    throttle: 1,
    strafe: 0,
    turn: 0,
    altDelta: -1,
    minAltitude: 3.4,
    maxAltitude: 18.0,
    boostMultiplier: 1.0,
    maxAngularSpeed: 0.35,
    maxTurnSpeed: 1.5,
    dt: 0.05,
  });
  assert.ok(boosted.altitude > base.altitude, 'Space should raise altitude');
  assert.ok(normalMove.altitude < base.altitude, 'Z should lower altitude');
  assert.ok(boosted.speed > normalMove.speed, 'Shift boost should move faster');

  // Проверка нижнего безопасного предела высоты
  let low = base;
  for (let i = 0; i < 120; i++) {
    low = stepSphericalFlight(low, {
      throttle: 0,
      strafe: 1,
      turn: 0,
      altDelta: -1,
      minAltitude: 3.4,
      maxAltitude: 18.0,
      maxAngularSpeed: 0.35,
      maxTurnSpeed: 1.5,
      dt: 0.05,
    });
  }
  assert.ok(low.altitude >= 3.4, 'altitude must never drop below minAltitude');
});

test('Legacy evo_space_save_v1 without new patch fields migrates cleanly without crashing', () => {
  const fresh = createDefaultTestSave();
  // Имитируем старое сохранение v1 без новых полей ресурсов, инвентаря, дипломатии и размеров
  const legacyRaw = {
    version: 1,
    species: 'Древний Левиафан',
    diet: 'carnivore',
    appearance: fresh.appearance,
    heroLevel: 14,
    stats: fresh.stats,
    credits: 3400,
    dnaPoints: 220,
    spaceportStage: 3,
    squad: fresh.squad,
    galaxy: fresh.galaxy.slice(0, 6).map((sys) => {
      const { factionId: _fid, factionColor: _fc, ...legacySys } = sys;
      return {
        ...legacySys,
        planets: sys.planets.map((p) => {
          const {
            sizeClass: _sc,
            flightRadius: _fr,
            resourceType: _rt,
            storedResources: _sr,
            storageCap: _cap,
            factionId: _pfid,
            ...legacyPlanet
          } = p;
          return legacyPlanet;
        }),
      };
    }),
    currentSystemId: fresh.galaxy[0].id,
    currentPlanetId: fresh.galaxy[0].planets[0].id,
  };

  const migrated = migrateSpaceSave(legacyRaw);
  assert.ok(migrated, 'legacy save should migrate cleanly');
  assert.equal(migrated!.version, 3);
  assert.equal(migrated!.money, 3400);
  assert.equal(migrated!.stage2DnaReserve, 220);
  assert.equal(migrated!.tech.laserLevel, 1);
  assert.equal(migrated!.tech.boosterLevel, 1);
  assert.ok(migrated!.inventory.terraCharges >= 1);
  assert.equal(migrated!.factionRelations.zark, 'war');
  assert.ok(migrated!.galaxy[0].planets[0].flightRadius >= 20);
  assert.ok(migrated!.galaxy[0].planets[0].storageCap > 0);
});
