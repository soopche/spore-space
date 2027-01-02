import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdventureToSpaceResult,
  BASE_SHIP_BUILD_BUDGET,
  ESC_HOLD_EXIT_MS,
  PlanetTemplateId,
  QUEST_COOLDOWN_MS,
  SHIP_FUEL_TANKS,
  SHIP_MISSILE_PODS,
  SHIP_TERRAFORM_GUNS,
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
  formatCooldownShort,
  formatPlanetClearBadge,
  getPlanetQuestCooldownRemainingSec,
  getShipBuildBudget,
  grantShipProgress,
  isNativeBrowserFullscreen,
} from './spaceContract';
import {
  PLANET_TEMPLATE_META,
  calculateSystemDistance,
  calculateWarpEnergyCost,
  generateGalaxy,
  resolvePlanetTemplateId,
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
  CREW_BAY_LEVELS,
  DNA_PER_MONEY,
  FOOD_BAY_LEVELS,
  INITIAL_SPACE_MONEY,
  MISSILE_LEVELS,
  advanceGalaxyProduction,
  convertStage2DnaToMoney,
  getColonyMiningIntervalSec,
  getEcosystemMiningBonusSec,
  getEffectiveCrewCapacity,
  getFuelTankCapacity,
  getRelicSellPrice,
  getRefuelCost,
  getShipCrewCapacity,
  getShipFoodCharges,
  getShipModuleUnlockCost,
  getShipPartBuyPrice,
  groupRelics,
  harvestPlanetStorage,
  sellAllRelics,
  sellDuplicateRelics,
  sellOneRelic,
  spendCost,
} from './spaceEconomy';
import {
  applyDamageToEnemyShip,
  applyDamageToPlayerVitals,
  computeCityBaseDamageMultiplier,
  computeLeadInterceptPoint,
  createNeutralTowerVolley,
  createPlayerMissileProjectile,
  createSurfaceAAProjectile,
  getPlanetFlightProfile,
  getTotalWavesForPlanet,
  getWaveShipCount,
  segmentHitsSphere,
  spawnOrbitalShipsForPlanet,
  spawnWaveShipsForPlanet,
  stepHomingVelocity,
  stepOrbitalShips,
  tickPlayerVitalsRegen,
} from './planetCombat';
import { applySharedWorldEvent } from '../multiplayer/spaceWorldSync';
import {
  STAGE2_HOME_URL,
  STAGE4_QUESTS_URL,
  bootstrapSpaceState,
  buildAdventureMission,
  buildHomeVisitMission,
  buildStage2MissionUrl,
  createDefaultTestSave,
  migrateSpaceSave,
  parseCoopParamsFromUrl,
  parseIncomingHash,
  resetBootstrapCacheForTests,
} from './missionBridge';
import {
  COOP_BROKER_FALLBACK_TIMEOUT_MS,
  COOP_MAX_PLAYERS,
  COOP_PEER_TIMEOUT_MS,
  buildCoopTopics,
  electSpaceHost,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  pruneStalePeers,
} from '../multiplayer/spaceCoop';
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
  const warpCost = calculateWarpEnergyCost(dist);
  assert.equal(warpCost, Math.round(35 + dist * 2.2));
  assert.ok(warpCost >= 35);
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

test('Mission bridge routes alien adventure missions to STAGE4_QUESTS_URL with origin returnUrl', () => {
  const save = createDefaultTestSave();
  const planet = save.galaxy[2].planets[0];
  const origin = 'https://spore-space.vercel.app';
  const mission = buildAdventureMission(save, planet, origin);
  const url = buildStage2MissionUrl(mission, origin);

  assert.equal(STAGE4_QUESTS_URL, 'https://spore-quests.vercel.app');
  assert.ok(url.startsWith(`${STAGE4_QUESTS_URL}/?from=${encodeURIComponent(origin)}#mission=`));
  const encodedPart = url.split('#mission=')[1];
  const decoded = decodeBase64UrlUtf8<typeof mission>(encodedPart);
  assert.equal(decoded.mode, 'adventure');
  assert.equal(decoded.returnUrl, origin);
  assert.equal(decoded.planetId, planet.id);
  assert.equal(decoded.hero.species, save.species);
  assert.equal(decoded.hero.heroLevel, 15);
});

test('Homeworld landing routes mode=home_visit to STAGE2_HOME_URL with absoluteDna/stage2DnaReserve only (no bonus fields)', () => {
  const save = createDefaultTestSave();
  save.stage2DnaReserve = 2450;
  save.dnaPoints = 2450;
  const homeworld = save.galaxy[0].planets[0];
  assert.equal(homeworld.isHomeworld, true);

  const origin = 'https://spore-space.vercel.app';
  const mission = buildHomeVisitMission(save, homeworld, origin);
  const autoMission = buildAdventureMission(save, homeworld, origin);
  assert.equal(mission.mode, 'home_visit');
  assert.equal(autoMission.mode, 'home_visit');
  assert.equal(mission.returnUrl, origin);
  assert.equal(mission.absoluteDna, 2450);
  assert.equal(mission.stage2DnaReserve, 2450);
  assert.equal('dnaBonus' in mission, false);
  assert.equal('dnaPoints' in mission, false);
  assert.equal(mission.squad.length, save.squad.length);
  assert.ok(mission.missionInstanceId.startsWith('home_'));

  const url = buildStage2MissionUrl(mission, origin);
  assert.equal(STAGE2_HOME_URL, 'https://spore-man.vercel.app');
  assert.ok(url.startsWith(`${STAGE2_HOME_URL}/?from=${encodeURIComponent(origin)}#mission=`));
  const decoded = decodeBase64UrlUtf8<typeof mission>(url.split('#mission=')[1]);
  assert.equal(decoded.mode, 'home_visit');
  assert.equal(decoded.returnUrl, origin);
  assert.equal(decoded.absoluteDna, 2450);
  assert.equal(decoded.stage2DnaReserve, 2450);
  assert.equal('dnaBonus' in decoded, false);
  assert.equal(decoded.squad.length, save.squad.length);
});

test('home_resupply #result= overwrites DNA strictly, ignores old missionInstanceId & dnaLoot, and dedupes via resupplyId', () => {
  const save = createDefaultTestSave();
  save.stage2DnaReserve = 2450;
  save.dnaPoints = 2450;
  // Симулируем, что этот missionInstanceId уже был в processedMissionIds ранее — home_resupply НЕ должен блокироваться им!
  save.processedMissionIds.push('home_mission_reused_01');
  const homeworld = save.galaxy[0].planets[0];
  const remoteSystem = save.galaxy[3];
  const remotePlanet = remoteSystem.planets[0];
  save.currentSystemId = remoteSystem.id;
  save.currentPlanetId = remotePlanet.id;
  save.galaxy[1].planets[0].conquered = true;
  save.galaxy[1].planets[0].owner = 'player';
  const galaxySnapshotBefore = JSON.stringify(save.galaxy);

  const resupplyResult: AdventureToSpaceResult = {
    missionInstanceId: 'home_mission_reused_01',
    resupplyId: 'resupply_001',
    planetId: remotePlanet.id,
    status: 'home_resupply',
    xpGained: 0,
    dnaLoot: 9999, // MUST be strictly ignored for home_resupply!
    absoluteDna: 890,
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
  // Обновлены отряд, капитан и ДНК (строго перезаписано 890, без суммирования с 2450 или dnaLoot 9999)
  assert.equal(first.nextSave.squad.length, 2);
  assert.equal(first.nextSave.squad[1].name, 'Новый Гвардеец');
  assert.equal(first.nextSave.species, 'Огненный Плавник II');
  assert.equal(first.nextSave.heroLevel, 19);
  assert.equal(first.nextSave.appearance.primaryColor, '#48BFE3');
  assert.equal(first.nextSave.stats.intellect, 46);
  assert.equal(first.nextSave.stage2DnaReserve, 890);
  assert.equal(first.nextSave.dnaPoints, 890);
  assert.ok(first.nextSave.processedMissionIds.includes('resupply_001'));

  // Повторная обработка того же resupplyId (F5) игнорируется
  const second = applyAdventureResultToSave(first.nextSave, resupplyResult);
  assert.equal(second.applied, false);

  // Новый resupplyId с тем же missionInstanceId и absoluteDna: 0 (потратил всё ДНК в Игре 2) снова применяется!
  const spentAll = applyAdventureResultToSave(first.nextSave, {
    ...resupplyResult,
    resupplyId: 'resupply_002',
    absoluteDna: 0,
    dnaLoot: 777,
  });
  assert.equal(spentAll.applied, true);
  assert.equal(spentAll.nextSave.stage2DnaReserve, 0);

  // Повторный #dna= из Игры 2 при существующем save также строго перезаписывает stage2DnaReserve (НЕ +=)
  const relaunched = applyStage2PayloadToSave(
    {
      source: 'evo_shore_stage2',
      version: 2,
      species: save.species,
      diet: save.diet,
      appearance: save.appearance,
      heroLevel: 20,
      stats: save.stats,
      dnaPoints: 120,
      absoluteDna: 345,
      eraIndex: 6,
      squad: save.squad,
    },
    save.galaxy,
    first.nextSave,
  );
  assert.equal(relaunched.stage2DnaReserve, 345);
});

test('DNA converter strictly exchanges 10 Stage 2 DNA = 1 Space Money with remainder preserved', () => {
  assert.equal(DNA_PER_MONEY, 10);
  const step1 = convertStage2DnaToMoney(175, INITIAL_SPACE_MONEY, 175);
  assert.equal(step1.convertedDna, 170);
  assert.equal(step1.moneyGained, 17);
  assert.equal(step1.nextDnaReserve, 5);
  assert.equal(step1.nextMoney, INITIAL_SPACE_MONEY + 17);

  // Меньше 10 ДНК не обменивается
  const tooSmall = convertStage2DnaToMoney(7, step1.nextMoney, 7);
  assert.equal(tooSmall.convertedDna, 0);
  assert.equal(tooSmall.moneyGained, 0);
  assert.equal(tooSmall.nextDnaReserve, 7);

  const stepBig = convertStage2DnaToMoney(1500, 1000, 500);
  assert.equal(stepBig.convertedDna, 500);
  assert.equal(stepBig.moneyGained, 50);
  assert.equal(stepBig.nextDnaReserve, 1000);
  assert.equal(stepBig.nextMoney, 1050);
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

test('Faster colony mining (6 min -> 3 min with biosphere bonus), storageCap, refuel costs, and Tier 2/3 unlock costs', () => {
  assert.equal(getColonyMiningIntervalSec(0, 1, 0, 0, 0), 360);
  assert.equal(getColonyMiningIntervalSec(3, 4, 3, 3, 2), 180);
  // Добавление растений, животных и местных жителей ускоряет цикл добычи!
  const bareT2 = getColonyMiningIntervalSec(2, 2, 0, 0, 0);
  const lushT2 = getColonyMiningIntervalSec(2, 2, 3, 3, 2);
  assert.ok(lushT2 < bareT2, `ecosystem should speed up mining (${lushT2}s < ${bareT2}s)`);
  assert.equal(getEcosystemMiningBonusSec(3, 3, 2), 48);

  assert.equal(getFuelTankCapacity(1), 100);
  assert.equal(getFuelTankCapacity(2), 180);
  assert.equal(getFuelTankCapacity(3), 280);
  assert.equal(getFuelTankCapacity(4), 420);

  assert.equal(getRefuelCost(50, 'player'), 0);
  const alliedCost = getRefuelCost(50, 'allied')!;
  const neutralCost = getRefuelCost(50, 'neutral')!;
  assert.ok(alliedCost > 0 && neutralCost > alliedCost);
  assert.equal(getRefuelCost(50, 'war'), null);

  const save = createDefaultTestSave();
  const home = save.galaxy[0].planets[0];
  home.storedResources = 0;
  home.miningProgressSec = 0;

  // Прокручиваем 360 секунд (6 минут) — должно добыться >= 1 единицы ресурса
  const advanced = advanceGalaxyProduction(save.galaxy, 360);
  const minedHome = advanced[0].planets[0];
  assert.ok(minedHome.storedResources >= 1, 'colony should passively mine at least 1 unit after 360s');
  assert.ok(minedHome.storedResources <= minedHome.storageCap);

  // Долгое ожидание не превышает склад storageCap
  const capped = advanceGalaxyProduction(advanced, 100_000);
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
    lastMode: 'spaceport',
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
            colonyLevel: _cl,
            lastCollectAt: _lca,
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
  assert.equal(migrated!.version, 4);
  assert.equal(migrated!.lastMode, 'planet_flight', 'legacy spaceport mode must migrate to planet_flight');
  assert.equal(migrated!.money, 3400);
  assert.equal(migrated!.stage2DnaReserve, 220);
  assert.equal(migrated!.tech.laserLevel, 1);
  assert.equal(migrated!.tech.boosterLevel, 1);
  assert.equal(migrated!.tech.fuelTankLevel, 1);
  assert.equal(migrated!.tech.missileLevel, 1);
  assert.equal(migrated!.tech.thermoGunLevel, 0);
  assert.equal(migrated!.tech.atmoGunLevel, 0);
  assert.equal(migrated!.tech.crewBayLevel, 1);
  assert.equal(migrated!.shipConfig.crewBayLevel, 1);
  assert.equal(migrated!.inventory.missilesCount, 5);
  assert.equal(migrated!.factionRelations.zark, 'war');
  assert.ok(migrated!.galaxy[0].planets[0].flightRadius >= 20);
  assert.ok(migrated!.galaxy[0].planets[0].storageCap > 0);
  assert.equal(migrated!.galaxy[0].planets[0].colonyLevel, 1);
});

test('Fuel tanks, missile pods, and terraform guns scale stats cleanly without breaking Lv.1 400-pt budget', () => {
  const save = createDefaultTestSave();
  assert.ok(SHIP_FUEL_TANKS.length >= 4);
  assert.ok(SHIP_MISSILE_PODS.length >= 4);
  assert.ok(SHIP_TERRAFORM_GUNS.length >= 3);

  const starter = computeShipStats(save.shipConfig, save.stats);
  assert.ok(starter.buildCost <= 400);
  assert.equal(starter.missileSalvoCount, 2);
  assert.equal(starter.fuelBonusPct, 0);
  assert.equal(starter.terraSaveChance, 0);

  const upgraded = computeShipStats(
    {
      ...save.shipConfig,
      fuelTankId: 3,
      missilePodId: 3,
      terraformGunId: 2,
    },
    save.stats,
  );
  assert.equal(upgraded.missileSalvoCount, 6);
  assert.ok(upgraded.missileDamage > starter.missileDamage);
  assert.equal(upgraded.fuelBonusPct, 85);
  assert.equal(upgraded.terraSaveChance, 0.45);
  assert.ok(upgraded.warpRange > starter.warpRange);
  assert.ok(upgraded.weaponPower > starter.weaponPower);
});

test('Escalating waves (2..6 ships), Cruisers on Wave 2+, Boss Dreadnought, shield absorption, and Citadel AA shield', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((w) => getWaveShipCount(w)),
    [2, 3, 4, 5, 6],
  );
  assert.equal(computeCityBaseDamageMultiplier(4), 0.15);
  assert.equal(computeCityBaseDamageMultiplier(0), 1.0);

  const save = createDefaultTestSave();
  const zarkSys = save.galaxy.find((s) => s.factionId === 'zark')!;
  const zarkPlanet = zarkSys.planets.find((p) => p.factionId === 'zark')!;
  const profile = getPlanetFlightProfile(zarkPlanet.sizeClass, zarkPlanet.flightRadius);
  const totalWaves = getTotalWavesForPlanet(zarkPlanet);
  assert.ok(totalWaves >= 2 && totalWaves <= 5);

  const wave1 = spawnWaveShipsForPlanet(
    zarkPlanet,
    1,
    totalWaves,
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    profile.defaultAlt,
    'Зарк',
    { forceBoss: false },
  );
  assert.equal(wave1.length, 2);
  assert.equal(wave1.some((s) => s.shipClass === 'boss'), false);

  const wave2 = spawnWaveShipsForPlanet(
    zarkPlanet,
    2,
    totalWaves,
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    profile.defaultAlt,
    'Зарк',
    { forceBoss: false },
  );
  assert.equal(wave2.length, 3);
  assert.ok(wave2.some((s) => s.shipClass === 'cruiser'), 'Wave 2 should include a Cruiser');

  const finalWave = spawnWaveShipsForPlanet(
    zarkPlanet,
    totalWaves,
    totalWaves,
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    profile.defaultAlt,
    'Зарк',
    { forceBoss: true },
  );
  const boss = finalWave.find((s) => s.shipClass === 'boss');
  assert.ok(boss, 'Final wave must spawn a Boss Dreadnought');
  assert.ok(boss!.maxHp >= 750, 'Boss should have high HP pool');
  assert.ok(boss!.maxShield > 0, 'Boss should have energy shields');

  // Проверка поглощения урона щитом Босса
  const afterHit = applyDamageToEnemyShip(boss!, 100);
  assert.equal(afterHit.nextShip.shield, boss!.shield - 100);
  assert.equal(afterHit.nextShip.hp, boss!.hp);

  // Homing missile steers toward moving target
  const missile = createPlayerMissileProjectile(
    'm1',
    { x: 0, y: 50, z: 0 },
    { x: 10, y: 50, z: 10 },
    2,
    boss!.id,
    true,
  );
  assert.equal(missile.isMissile, true);
  assert.ok((missile.blastRadius ?? 0) > 0);
  const steered = stepHomingVelocity(missile.pos, missile.vel, { x: -20, y: 50, z: 15 }, 6.8, 0.1);
  assert.ok(steered.x < missile.vel.x, 'homing missile should curve left toward target at x=-20');
});

test('Biosphere boosts terraforming T-score, missiles hit harder & stun 1s, neutral elite towers fire dodgeable volleys, and natives spawn only on habitable worlds', () => {
  // 1. Флора, животные и местные жители реально дают профит к терраформингу (T-уровень растёт)
  assert.equal(computePlanetTScore(0.4, 0.2, 0, 0, 0), 1);
  assert.equal(computePlanetTScore(0.4, 0.2, 2, 1, 0), 2);
  assert.equal(computePlanetTScore(0.4, 0.2, 3, 2, 1), 3);

  // 2. Ракеты игрока бьют сильно (220..680) и оглушают врага на 1.0с (обездвиживают и запрещают стрельбу)
  assert.ok(MISSILE_LEVELS[1].damage >= 220);
  assert.equal(MISSILE_LEVELS[1].stunDurationSec, 1.0);

  const save = createDefaultTestSave();
  const zarkSys = save.galaxy.find((s) => s.factionId === 'zark')!;
  const zarkPlanet = zarkSys.planets.find((p) => p.factionId === 'zark')!;
  const profile = getPlanetFlightProfile(zarkPlanet.sizeClass, zarkPlanet.flightRadius);
  const wave = spawnWaveShipsForPlanet(
    zarkPlanet,
    2,
    3,
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    profile.defaultAlt,
    'Зарк',
    { forceBoss: false },
  );
  const missile = createPlayerMissileProjectile(
    'pm_stun_test',
    { x: 0, y: 50, z: 0 },
    wave[0].pos,
    1,
    wave[0].id,
    true,
  );
  assert.equal(missile.stunDurationSec, 1.0);
  assert.ok(missile.damage >= 220);

  const stunnedRes = applyDamageToEnemyShip(wave[0], 50, 1.0);
  assert.equal(stunnedRes.nextShip.stunTimer, 1.0);
  const forcedFireShip = { ...stunnedRes.nextShip, fireCooldown: 0, rocketCooldown: 0 };
  const steppedStun = stepOrbitalShips(
    [forcedFireShip],
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    profile.defaultAlt,
    profile,
    true,
    1.0,
    0.2,
  );
  assert.equal(steppedStun.newProjectiles.length, 0, 'stunned enemy ship must not fire');
  assert.ok((steppedStun.nextShips[0].stunTimer ?? 0) < 1.0 && (steppedStun.nextShips[0].stunTimer ?? 0) > 0.7);

  // 3. Нейтральные заброшенные вышки (×5 здоровья + крупные опасные энерго-шары с прямым выстрелом + упреждением!)
  const origin = { x: 0, y: 40, z: 0 };
  const playerPos = { x: 0, y: 52, z: 10 };
  const toPlayer = {
    x: playerPos.x - origin.x,
    y: playerPos.y - origin.y,
    z: playerPos.z - origin.z,
  };
  const toPlayerLen = Math.hypot(toPlayer.x, toPlayer.y, toPlayer.z);
  const directDir = {
    x: toPlayer.x / toPlayerLen,
    y: toPlayer.y / toPlayerLen,
    z: toPlayer.z / toPlayerLen,
  };

  // Залп ×2: 1-й энерго-шар летит СТРОГО по прямой в стоящего игрока, 2-й — под углом вбок (чередуя стороны!)
  const volley2A = createNeutralTowerVolley('nt_2a', origin, playerPos, 2, true, null, 0);
  const volley2B = createNeutralTowerVolley('nt_2b', origin, playerPos, 2, true, null, 1);
  assert.equal(volley2A.length, 2);
  assert.equal(volley2B.length, 2);
  const normVel = (v: { x: number; y: number; z: number }) => {
    const l = Math.hypot(v.x, v.y, v.z);
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    a.x * b.x + a.y * b.y + a.z * b.z;

  assert.ok(
    dot(normVel(volley2A[0].vel), directDir) > 0.9999,
    '2-orb volley shot #0 must fly dead-center straight at stationary player',
  );
  assert.ok(
    dot(normVel(volley2A[1].vel), directDir) < 0.995,
    '2-orb volley shot #1 must angle to the flank',
  );
  assert.ok(
    volley2A[1].vel.x * volley2B[1].vel.x < 0,
    '2-orb volley flank side should alternate across volleyIndex 0 vs 1',
  );

  // Залп ×3 и ×4: все энерго-шары крупные (radius >= 1.2), быстрые и включают прямой выстрел по центру
  for (const cnt of [1, 3, 4]) {
    const v = createNeutralTowerVolley(`nt_${cnt}`, origin, playerPos, cnt, true);
    assert.equal(v.length, cnt);
    assert.ok(
      dot(normVel(v[0].vel), directDir) > 0.9999,
      `${cnt}-orb volley shot #0 must fly dead-center straight at stationary player`,
    );
    for (const shot of v) {
      assert.equal(shot.isNeutralTowerShot, true);
      assert.equal(shot.isEliteOrb, true);
      assert.ok(shot.radius >= 1.2, `elite orb radius ${shot.radius} should be large (>= 1.2)`);
      const speed = Math.hypot(shot.vel.x, shot.vel.y, shot.vel.z);
      assert.ok(speed >= 23 && speed <= 26, `elite orb speed ${speed} should be fast and dangerous`);
    }
  }

  // Упреждение по вектору скорости корабля (playerVel)
  const leadPt = computeLeadInterceptPoint(origin, playerPos, { x: 14, y: 0, z: 0 }, 24.5);
  assert.ok(leadPt.x > playerPos.x + 2, 'lead targeting must shift aim ahead of moving player');
  const leadVolley = createNeutralTowerVolley('nt_lead', origin, playerPos, 2, false, { x: 14, y: 0, z: 0 }, 0);
  assert.ok(leadVolley[0].vel.x > 3, 'lead-targeted orb must aim ahead in +X');
  assert.ok(leadVolley[0].radius >= 1.0, 'standard neutral orb radius should be >= 1.0');

  const aaOrb = createSurfaceAAProjectile('aa_lead', origin, playerPos, 14, '#FF9F1C', { x: 12, y: 0, z: 0 });
  assert.ok(aaOrb.radius >= 0.8, 'surface AA orb radius should be enlarged');
  assert.ok(aaOrb.vel.x > 2, 'surface AA orb should lead moving player');

  // 4. Разнообразные архетипы животных, размеры, ×5 здоровья нейтральных башен и местные жители только на лучших планетах
  const galaxy = generateGalaxy('Огненный Плавник');
  const seenArchetypes = new Set<string>();
  const seenNativeRaces = new Set<string>();
  let largeAnimalFound = false;
  let wildTowerCount = 0;
  let eliteWildTowerCount = 0;
  let sampleWildPlanetId = '';
  let sampleWildSystemId = '';
  let sampleWildTurretId = '';
  let sampleWildTurretMaxHp = 0;

  for (const sys of galaxy) {
    for (const pl of sys.planets) {
      const natives = pl.surfaceEntities.filter((e) => e.kind === 'native');
      if (pl.tScore === 0 && !pl.isHomeworld && pl.biome !== 'lush') {
        assert.equal(
          natives.length,
          0,
          `barren T0 planet ${pl.name} must NOT spawn local natives`,
        );
      }
      for (const ent of pl.surfaceEntities) {
        if (ent.kind === 'creature') {
          if (ent.speciesType) seenArchetypes.add(ent.speciesType);
          if ((ent.sizeScale ?? 1) >= 1.45) largeAnimalFound = true;
        }
        if (ent.kind === 'native' && ent.speciesType) {
          seenNativeRaces.add(ent.speciesType);
        }
        if (ent.kind === 'turret' && pl.owner === 'wild') {
          wildTowerCount += 1;
          // ×5 здоровья относительно базовых 290..380 (>= 1450) и элитных 650..900 (>= 3250)!
          assert.ok(ent.maxHp >= 1450, `wild abandoned tower must have 5x HP (${ent.maxHp} >= 1450)`);
          assert.equal(ent.hp, ent.maxHp, 'wild tower starts at full 5x HP');
          assert.equal(ent.provoked, false, 'wild tower starts passive until hit');
          if (!sampleWildTurretId) {
            sampleWildSystemId = sys.id;
            sampleWildPlanetId = pl.id;
            sampleWildTurretId = ent.id;
            sampleWildTurretMaxHp = ent.maxHp;
          }
          if (ent.isEliteTower) {
            eliteWildTowerCount += 1;
            assert.ok(ent.maxHp >= 3250, `elite tower 5x HP ${ent.maxHp} >= 3250`);
            assert.ok((ent.salvoCount ?? 1) >= 2 && (ent.salvoCount ?? 1) <= 4);
          }
        }
      }
    }
  }

  // 5. Проверка MQTT-синхронизации урона по усиленной 5x башне (частичный урон <40% HP + уничтожение)
  const testSave = createDefaultTestSave();
  testSave.galaxy = galaxy;
  const hitTo35Pct = Math.round(sampleWildTurretMaxHp * 0.65);
  const partialRes = applySharedWorldEvent(testSave, {
    kind: 'turret_damage',
    systemId: sampleWildSystemId,
    planetId: sampleWildPlanetId,
    entityId: sampleWildTurretId,
    damage: hitTo35Pct,
    provoked: true,
    stunDurationSec: 1.0,
  });
  assert.equal(partialRes.changed, true);
  const damagedEnt = partialRes.nextSave.galaxy
    .flatMap((s) => s.planets)
    .find((p) => p.id === sampleWildPlanetId)
    ?.surfaceEntities.find((e) => e.id === sampleWildTurretId);
  assert.ok(damagedEnt, 'damaged wild turret must exist');
  assert.equal(damagedEnt!.provoked, true, 'synced turret damage must mark provoked=true');
  assert.equal(damagedEnt!.collected, false, 'partially damaged 5x turret must remain alive');
  assert.ok(
    damagedEnt!.hp / damagedEnt!.maxHp < 0.4,
    'synced partial damage should cross <40% HP threshold for smoke/sparks state',
  );

  const killRes = applySharedWorldEvent(partialRes.nextSave, {
    kind: 'turret_damage',
    systemId: sampleWildSystemId,
    planetId: sampleWildPlanetId,
    entityId: sampleWildTurretId,
    damage: sampleWildTurretMaxHp,
    provoked: true,
  });
  const deadEnt = killRes.nextSave.galaxy
    .flatMap((s) => s.planets)
    .find((p) => p.id === sampleWildPlanetId)
    ?.surfaceEntities.find((e) => e.id === sampleWildTurretId);
  assert.equal(deadEnt?.hp, 0);
  assert.equal(deadEnt?.collected, true, 'destroyed turret must sync collected=true across co-op peers');

  const homeNatives = galaxy[0].planets[0].surfaceEntities.filter((e) => e.kind === 'native');
  assert.ok(homeNatives.length >= 2, 'homeworld should have local inhabitants');
  assert.ok(seenArchetypes.size >= 5, `should spawn diverse animal archetypes, got ${[...seenArchetypes].join(',')}`);
  assert.ok(seenNativeRaces.size >= 3, `should spawn multiple colorful native races, got ${[...seenNativeRaces].join(',')}`);
  assert.ok(largeAnimalFound, 'should spawn noticeably larger animals (e.g. mammoth/large deer)');
  assert.ok(wildTowerCount >= 4, 'wild planets should have abandoned guard towers');
  assert.ok(eliteWildTowerCount >= 1, 'galaxy should include at least one elite multi-shot guard tower');
});

test('Crew Bay progression (3->4->5->6), Stage 2 mission bridge shipCrewCapacity, and strict defeat safeguard', () => {
  // 1. Формула вместимости отряда: 1->3, 2->4, 3->5, 4->6 (с безопасными границами)
  assert.equal(getShipCrewCapacity(0), 3);
  assert.equal(getShipCrewCapacity(1), 3);
  assert.equal(getShipCrewCapacity(2), 4);
  assert.equal(getShipCrewCapacity(3), 5);
  assert.equal(getShipCrewCapacity(4), 6);
  assert.equal(getShipCrewCapacity(9), 6);

  // Цены уровней 2..4 требуют Деньги и все 4 ресурса и строго растут
  for (const lvl of [2, 3, 4]) {
    const spec = CREW_BAY_LEVELS[lvl];
    assert.ok(spec.upgradeCost, `crew bay Lv.${lvl} must have upgradeCost`);
    assert.ok(spec.upgradeCost!.money > 0);
    assert.ok((spec.upgradeCost!.resources.red ?? 0) > 0);
    assert.ok((spec.upgradeCost!.resources.blue ?? 0) > 0);
    assert.ok((spec.upgradeCost!.resources.green ?? 0) > 0);
    assert.ok((spec.upgradeCost!.resources.purple ?? 0) > 0);
  }
  assert.ok(CREW_BAY_LEVELS[3].upgradeCost!.money > CREW_BAY_LEVELS[2].upgradeCost!.money);
  assert.ok(CREW_BAY_LEVELS[4].upgradeCost!.money > CREW_BAY_LEVELS[3].upgradeCost!.money);

  // 2. Передача shipCrewCapacity в #mission= при home_visit и обрезка отряда при adventure
  const save = createDefaultTestSave();
  // Имитируем старое сохранение, где в отряде 6 бойцов, а отсек ещё Ур.1 (лимит 3)
  save.squad = [
    { id: 'c1', name: 'Капитан', role: 'infantry', level: 20, maxHp: 2000, isCommander: true },
    { id: 'u2', name: 'Боец 2', role: 'infantry', level: 10, maxHp: 700 },
    { id: 'u3', name: 'Боец 3', role: 'flier', level: 9, maxHp: 400 },
    { id: 'u4', name: 'Боец 4', role: 'archer', level: 9, maxHp: 450 },
    { id: 'u5', name: 'Боец 5', role: 'guardian', level: 9, maxHp: 800 },
    { id: 'u6', name: 'Боец 6', role: 'gatherer', level: 8, maxHp: 500 },
  ];
  save.tech.crewBayLevel = 1;
  save.shipConfig.crewBayLevel = 1;

  const homeworld = save.galaxy[0].planets[0];
  const questPlanet = save.galaxy[2].planets[0];

  const homeMission = buildHomeVisitMission(save, homeworld, 'https://space.app/');
  assert.equal(homeMission.mode, 'home_visit');
  assert.equal(homeMission.shipCrewCapacity, 3);

  const advMissionLv1 = buildAdventureMission(save, questPlanet, 'https://space.app/');
  assert.equal(advMissionLv1.mode, 'adventure');
  assert.equal(advMissionLv1.shipCrewCapacity, 3);
  assert.equal(advMissionLv1.squad.length, 3, 'adventure mission must trim squad strictly to shipCrewCapacity (3)');

  // После прокачки отсека до Ур.3 (лимит 5)
  save.tech.crewBayLevel = 3;
  save.shipConfig.crewBayLevel = 3;
  const homeMissionLv3 = buildHomeVisitMission(save, homeworld, 'https://space.app/');
  assert.equal(homeMissionLv3.shipCrewCapacity, 5);
  const advMissionLv3 = buildAdventureMission(save, questPlanet, 'https://space.app/');
  assert.equal(advMissionLv3.shipCrewCapacity, 5);
  assert.equal(advMissionLv3.squad.length, 5);

  // Возврат home_resupply также обрезает пришедший отряд не выше shipCrewCapacity (5)
  const resupplyOver = applyAdventureResultToSave(save, {
    missionInstanceId: 'home_cap_check_001',
    planetId: homeworld.id,
    status: 'home_resupply',
    xpGained: 0,
    dnaLoot: 0,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: save.squad, // 6 бойцов
  });
  assert.equal(resupplyOver.applied, true);
  assert.equal(resupplyOver.nextSave.squad.length, 5, 'home_resupply must cap squad to shipCrewCapacity');

  // 3. СТРАХОВКА ПРИ ПОРАЖЕНИИ (status === 'defeat'):
  // Начисляется ТОЛЬКО xpGained и обновляется squadSurvivors; деньги, ДНК, реликвии, существа и захват полностью игнорируются!
  const beforeDefeat = resupplyOver.nextSave;
  const targetPlanet = beforeDefeat.galaxy[2].planets[0];
  const galaxyBefore = JSON.stringify(beforeDefeat.galaxy);
  const defeatRes: AdventureToSpaceResult = {
    missionInstanceId: 'mis_defeat_safeguard_001',
    planetId: targetPlanet.id,
    status: 'defeat',
    xpGained: 275,
    dnaLoot: 999,
    creditsLoot: 5000,
    relics: ['Поддельная Реликвия'],
    capturedCreatures: ['Запрещённый Тролль'],
    planetConquered: true,
    squadSurvivors: [beforeDefeat.squad[0], beforeDefeat.squad[1]],
  };

  const afterDefeat = applyAdventureResultToSave(beforeDefeat, defeatRes);
  assert.equal(afterDefeat.applied, true);
  // Опыт начислен, отряд обновлён до выживших
  assert.equal(afterDefeat.nextSave.heroXp, (beforeDefeat.heroXp + 275) % 1000);
  assert.equal(afterDefeat.nextSave.squad.length, 2);
  // Деньги, ДНК, реликвии, трюм, уровень корабля и статус захвата планет не изменились (0 ресурсов!)
  assert.equal(afterDefeat.nextSave.money, beforeDefeat.money);
  assert.equal(afterDefeat.nextSave.credits, beforeDefeat.credits);
  assert.equal(afterDefeat.nextSave.stage2DnaReserve, beforeDefeat.stage2DnaReserve);
  assert.equal(afterDefeat.nextSave.dnaPoints, beforeDefeat.dnaPoints);
  assert.deepEqual(afterDefeat.nextSave.relics, beforeDefeat.relics);
  assert.deepEqual(afterDefeat.nextSave.cargo, beforeDefeat.cargo);
  assert.equal(afterDefeat.nextSave.shipXp, beforeDefeat.shipXp);
  assert.equal(afterDefeat.nextSave.shipBuildBonusPoints, beforeDefeat.shipBuildBonusPoints);
  // Единственное изменение галактики при поражении — 5-минутный КД на целевую планету; захват и владелец не меняются!
  const defeatTargetAfter = afterDefeat.nextSave.galaxy[2].planets[0];
  assert.ok(
    typeof defeatTargetAfter.questCooldownUntil === 'number' &&
      defeatTargetAfter.questCooldownUntil > Date.now(),
    'defeat must set 5-min questCooldownUntil on target planet',
  );
  const galaxyWithoutCooldown = afterDefeat.nextSave.galaxy.map((sys) => ({
    ...sys,
    planets: sys.planets.map((pl) =>
      pl.id === targetPlanet.id ? { ...pl, questCooldownUntil: targetPlanet.questCooldownUntil } : pl,
    ),
  }));
  assert.equal(JSON.stringify(galaxyWithoutCooldown), galaxyBefore);
  assert.equal(defeatTargetAfter.conquered, targetPlanet.conquered);
});

test('bootstrapSpaceState() parses #dna=/#result= from hash & search synchronously, skips title screen, caches once, and surfaces parse errors', () => {
  resetBootstrapCacheForTests();
  const existing = createDefaultTestSave();
  existing.stage2DnaReserve = 8; // Симулируем баг со старыми 8 ДНК в localStorage
  existing.dnaPoints = 8;
  existing.tech.crewBayLevel = 2; // 4 слота десанта
  existing.shipConfig.crewBayLevel = 2;
  existing.processedMissionIds = ['old_home_mission_1'];

  // 1. #dna= в hash: пропускает стартовый экран, безусловно перезаписывает 8 -> 1420 (не +=), тост с ДНК и десантом
  const dnaEncoded = encodeBase64UrlUtf8({
    source: 'evo_shore_stage2',
    version: 2,
    species: existing.species,
    diet: existing.diet,
    appearance: existing.appearance,
    heroLevel: 21,
    stats: existing.stats,
    stage2DnaReserve: 1420,
    eraIndex: 6,
    squad: existing.squad,
  });
  const bootDna = bootstrapSpaceState({
    hash: `#dna=${dnaEncoded}`,
    search: '',
    existingSave: existing,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootDna.initialScreen, 'playing');
  assert.equal(bootDna.initialMode, 'planet_flight');
  assert.equal(bootDna.save.stage2DnaReserve, 1420);
  assert.equal(bootDna.initialToast?.tone, 'info');
  assert.equal(
    bootDna.initialToast?.message,
    'Синхронизация с родной планетой: ДНК = 1420, Десант = 3/4',
  );
  assert.equal(bootDna.initialToast?.durationMs, 4000);

  // 2. ?result= в search со status: 'home_resupply', пустым planetId и уже встречавшимся missionInstanceId
  const resupplyEncoded = encodeBase64UrlUtf8({
    missionInstanceId: 'old_home_mission_1',
    planetId: '',
    status: 'home_resupply',
    xpGained: 0,
    dnaLoot: 5000,
    absoluteDna: 675,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: [
      ...existing.squad,
      { id: 'sq-4', name: 'Гвардеец #4', role: 'guardian', level: 12, maxHp: 900 },
    ],
  });
  const bootResupply = bootstrapSpaceState({
    hash: '',
    search: `?from=https%3A%2F%2Fspore-man.vercel.app&result=${resupplyEncoded}`,
    existingSave: existing,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootResupply.initialScreen, 'playing');
  assert.equal(bootResupply.initialMode, 'planet_flight');
  assert.equal(bootResupply.save.stage2DnaReserve, 675);
  assert.equal(bootResupply.save.squad.length, 4);
  assert.equal(bootResupply.save.currentPlanetId, existing.galaxy[0].planets[0].id);
  assert.equal(
    bootResupply.initialToast?.message,
    'Синхронизация с родной планетой: ДНК = 675, Десант = 4/4',
  );

  // 3. Битый #result= возвращает красный error-тост вместо тихого сбоя
  const bootErr = bootstrapSpaceState({
    hash: '#result=!!!not-valid-base64!!!',
    search: '',
    existingSave: existing,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootErr.source, 'error');
  assert.equal(bootErr.initialToast?.tone, 'error');
  assert.ok((bootErr.initialToast?.message || '').includes('Ошибка'));

  // 4. Кэширование дефолтного вызова (защита от двойного запуска в StrictMode)
  const cachedA = bootstrapSpaceState();
  const cachedB = bootstrapSpaceState();
  assert.strictEqual(cachedA, cachedB);
  resetBootstrapCacheForTests();
});

test('5-min planet quest cooldown, Ocean biome (~20%), and all 12 Stage 4 planet templates', () => {
  const save = createDefaultTestSave();
  const homeworld = save.galaxy[0].planets[0];
  const allPlanets = save.galaxy.flatMap((s) => s.planets);

  // 1. Океанский биом присутствует (~15..28% галактики), даёт синюю плазму и корректный шаблон
  const oceanPlanets = allPlanets.filter((p) => p.biome === 'ocean');
  const oceanRatio = oceanPlanets.length / allPlanets.length;
  assert.ok(
    oceanRatio >= 0.14 && oceanRatio <= 0.30,
    `Expected ~20% ocean worlds, got ${(oceanRatio * 100).toFixed(1)}% (${oceanPlanets.length}/${allPlanets.length})`,
  );
  for (const op of oceanPlanets) {
    assert.equal(op.resourceType, 'blue', 'Ocean planet must produce blue plasma');
    assert.ok(
      op.planetTemplateId === 'p07_abyss_reef' || op.planetTemplateId === 'p09_sunken_citadel',
      `Unexpected ocean template ${op.planetTemplateId}`,
    );
  }

  // 2. Все 12 шаблонов 4-го сайта описаны и детерминированно достижимы через resolvePlanetTemplateId
  const all12Ids: PlanetTemplateId[] = [
    'p01_lava_labyrinth',
    'p02_ice_boss_arena',
    'p03_crystal_ruins_puzzle',
    'p04_toxic_fortress',
    'p05_desert_safari',
    'p06_sky_islands_wings',
    'p07_abyss_reef',
    'p08_magma_caldera',
    'p09_sunken_citadel',
    'p10_shadow_catacombs',
    'p11_aether_spires',
    'p12_twin_colosseum',
  ];
  for (const id of all12Ids) {
    assert.ok(PLANET_TEMPLATE_META[id]?.name.length > 0, `Missing template meta for ${id}`);
  }
  const resolvedSet = new Set<PlanetTemplateId>([
    resolvePlanetTemplateId({ biome: 'volcanic', owner: 'wild', factionId: null, difficulty: 2, seed: 1 }),
    resolvePlanetTemplateId({ biome: 'volcanic', owner: 'wild', factionId: null, difficulty: 4, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'ice', owner: 'wild', factionId: null, difficulty: 2, seed: 1 }),
    resolvePlanetTemplateId({ biome: 'crystal', owner: 'wild', factionId: null, difficulty: 2, seed: 3 }),
    resolvePlanetTemplateId({ biome: 'crystal', owner: 'wild', factionId: null, difficulty: 2, seed: 4 }),
    resolvePlanetTemplateId({ biome: 'crystal', owner: 'wild', factionId: null, difficulty: 2, seed: 5 }),
    resolvePlanetTemplateId({ biome: 'toxic', owner: 'wild', factionId: null, difficulty: 2, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'desert', owner: 'wild', factionId: null, difficulty: 2, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'desert', owner: 'wild', factionId: null, difficulty: 4, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'lush', owner: 'wild', factionId: null, difficulty: 2, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'ocean', owner: 'wild', factionId: null, difficulty: 2, seed: 2 }),
    resolvePlanetTemplateId({ biome: 'ocean', owner: 'hostile', factionId: 'zark', difficulty: 3, seed: 2 }),
  ]);
  for (const id of all12Ids) {
    assert.ok(resolvedSet.has(id), `Template ${id} must be reachable via resolvePlanetTemplateId`);
  }

  // 3. Миграция старых сохранений без planetTemplateId аккуратно проставляет шаблоны
  const legacyClone = JSON.parse(JSON.stringify(save)) as typeof save;
  for (const sys of legacyClone.galaxy) {
    for (const pl of sys.planets) {
      delete pl.planetTemplateId;
    }
  }
  const migrated = migrateSpaceSave(legacyClone);
  assert.ok(migrated);
  assert.ok(migrated.galaxy.flatMap((s) => s.planets).every((p) => Boolean(p.planetTemplateId)));

  // 4. Билет #mission= на чужую океанскую планету содержит planetTemplateId
  const oceanTarget = oceanPlanets[0];
  const mission = buildAdventureMission(save, oceanTarget, 'https://spore-space.vercel.app');
  assert.equal(mission.planetTemplateId, oceanTarget.planetTemplateId);
  assert.equal(mission.biome, 'ocean');

  // 5. КД 5 минут вешается на victory, defeat, evacuated (через bootstrapSpaceState) и НИКОГДА на home_resupply / homeworld
  const t0 = 1_700_000_000_000;
  const targetA = save.galaxy[0].planets[1];
  const targetB = save.galaxy[0].planets[2];
  const targetC = save.galaxy[1].planets[0];

  const afterWin = applyAdventureResultToSave(
    save,
    {
      missionInstanceId: 'cd_win_1',
      planetId: targetA.id,
      status: 'victory',
      xpGained: 100,
      dnaLoot: 20,
      creditsLoot: 200,
      relics: [],
      capturedCreatures: [],
      planetConquered: false,
      squadSurvivors: save.squad,
    },
    t0,
  );
  const plA = afterWin.nextSave.galaxy[0].planets[1];
  assert.equal(plA.questCooldownUntil, t0 + QUEST_COOLDOWN_MS);
  assert.equal(getPlanetQuestCooldownRemainingSec(plA, t0 + 7000), 293);
  assert.equal(formatCooldownShort(293), '4:53');
  assert.equal(getPlanetQuestCooldownRemainingSec(plA, t0 + QUEST_COOLDOWN_MS + 1), 0);

  const afterEvac = applyAdventureResultToSave(
    afterWin.nextSave,
    {
      missionInstanceId: 'cd_evac_1',
      planetId: targetB.id,
      status: 'evacuated',
      xpGained: 40,
      dnaLoot: 0,
      creditsLoot: 0,
      relics: [],
      capturedCreatures: [],
      planetConquered: false,
      squadSurvivors: save.squad,
    },
    t0,
  );
  assert.equal(afterEvac.nextSave.galaxy[0].planets[2].questCooldownUntil, t0 + QUEST_COOLDOWN_MS);

  const afterDef = applyAdventureResultToSave(
    afterEvac.nextSave,
    {
      missionInstanceId: 'cd_def_1',
      planetId: targetC.id,
      status: 'defeat',
      xpGained: 50,
      dnaLoot: 500,
      creditsLoot: 500,
      relics: ['Fake'],
      capturedCreatures: [],
      planetConquered: true,
      squadSurvivors: save.squad,
    },
    t0,
  );
  assert.equal(afterDef.nextSave.galaxy[1].planets[0].questCooldownUntil, t0 + QUEST_COOLDOWN_MS);

  // home_resupply НИКОГДА не вешает КД на родную планету
  const afterHome = applyAdventureResultToSave(
    afterDef.nextSave,
    {
      missionInstanceId: 'cd_home_1',
      planetId: homeworld.id,
      status: 'home_resupply',
      xpGained: 0,
      dnaLoot: 0,
      creditsLoot: 0,
      relics: [],
      capturedCreatures: [],
      planetConquered: false,
      squadSurvivors: save.squad,
    },
    t0,
  );
  assert.equal(afterHome.nextSave.galaxy[0].planets[0].questCooldownUntil, undefined);
  assert.equal(getPlanetQuestCooldownRemainingSec(afterHome.nextSave.galaxy[0].planets[0], t0), 0);

  // Проверка через bootstrapSpaceState (#result= от 4-го сайта)
  resetBootstrapCacheForTests();
  const bootEvac = bootstrapSpaceState({
    hash: `#result=${encodeBase64UrlUtf8({
      missionInstanceId: 'boot_cd_check_1',
      planetId: oceanTarget.id,
      status: 'evacuated',
      xpGained: 30,
      dnaLoot: 0,
      creditsLoot: 0,
      relics: [],
      capturedCreatures: [],
      planetConquered: false,
    })}`,
    search: '',
    existingSave: save,
    skipBrowserSideEffects: true,
  });
  const bootOceanPl = bootEvac.save.galaxy
    .flatMap((s) => s.planets)
    .find((p) => p.id === oceanTarget.id);
  assert.ok(bootOceanPl && getPlanetQuestCooldownRemainingSec(bootOceanPl) > 290);
});

test('Food Bay progression (1..3), planet clearCount on fresh victory only, legacy migration, and Stage 4 #mission= foodCharges & clearCount', () => {
  // 1. Характеристики и цены Отсека припасов (Ур. 1 -> 2 -> 3)
  assert.equal(getShipFoodCharges(1), 1);
  assert.equal(getShipFoodCharges(2), 2);
  assert.equal(getShipFoodCharges(3), 3);
  assert.equal(getShipFoodCharges(99), 3);
  assert.equal(getShipFoodCharges(0), 1);

  assert.equal(FOOD_BAY_LEVELS[1].charges, 1);
  assert.equal(FOOD_BAY_LEVELS[1].upgradeCost, null);
  assert.ok(FOOD_BAY_LEVELS[2].upgradeCost && FOOD_BAY_LEVELS[2].upgradeCost.money > 0);
  assert.ok((FOOD_BAY_LEVELS[2].upgradeCost!.resources.green ?? 0) > 0, 'Lv2 must require Green Bionectar');
  assert.ok(
    FOOD_BAY_LEVELS[3].upgradeCost!.money > FOOD_BAY_LEVELS[2].upgradeCost!.money,
    'Lv3 must cost more money than Lv2',
  );
  assert.ok(
    (FOOD_BAY_LEVELS[3].upgradeCost!.resources.green ?? 0) >
      (FOOD_BAY_LEVELS[2].upgradeCost!.resources.green ?? 0),
    'Lv3 must cost more Green Bionectar than Lv2',
  );

  // 2. Миграция старых сохранений без foodBayLevel и clearCount ставит дефолты 1 и 0
  const fresh = createDefaultTestSave();
  const legacyRaw = JSON.parse(JSON.stringify(fresh)) as Record<string, unknown>;
  delete (legacyRaw.tech as Record<string, unknown>).foodBayLevel;
  delete (legacyRaw.shipConfig as Record<string, unknown>).foodBayLevel;
  for (const sys of legacyRaw.galaxy as Array<{ planets: Array<Record<string, unknown>> }>) {
    for (const pl of sys.planets) {
      delete pl.clearCount;
    }
  }
  const migrated = migrateSpaceSave(legacyRaw);
  assert.ok(migrated);
  assert.equal(migrated.tech.foodBayLevel, 1);
  assert.equal(migrated.shipConfig.foodBayLevel, 1);
  assert.ok(migrated.galaxy.flatMap((s) => s.planets).every((p) => p.clearCount === 0));

  // 3. Форматирование бейджа прохождений планеты
  assert.equal(formatPlanetClearBadge(0), null);
  assert.equal(formatPlanetClearBadge(undefined), null);
  assert.equal(formatPlanetClearBadge(1), 'Пройдено: 1 раз • Усиленная охрана');
  assert.equal(formatPlanetClearBadge(2), 'Пройдено: 2 раза • Усиленная охрана');
  assert.equal(formatPlanetClearBadge(5), 'Пройдено: 5 раз • Усиленная охрана');

  // 4. clearCount увеличивается СТРОГО на свежей победе (status === 'victory'), никогда при дубле / поражении / эвакуации / home_resupply
  const targetPlanet = migrated.galaxy[0].planets[2];
  const win1 = applyAdventureResultToSave(migrated, {
    missionInstanceId: 'clear_win_001',
    planetId: targetPlanet.id,
    status: 'victory',
    xpGained: 150,
    dnaLoot: 40,
    creditsLoot: 300,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: migrated.squad,
  });
  assert.equal(win1.applied, true);
  assert.equal(win1.nextSave.galaxy[0].planets[2].clearCount, 1);

  // Дубликат того же missionInstanceId не увеличивает clearCount
  const dupWin1 = applyAdventureResultToSave(win1.nextSave, {
    missionInstanceId: 'clear_win_001',
    planetId: targetPlanet.id,
    status: 'victory',
    xpGained: 150,
    dnaLoot: 40,
    creditsLoot: 300,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: migrated.squad,
  });
  assert.equal(dupWin1.applied, false);
  assert.equal(dupWin1.nextSave.galaxy[0].planets[2].clearCount, 1);

  // Поражение и эвакуация не увеличивают clearCount
  const afterDefeat = applyAdventureResultToSave(win1.nextSave, {
    missionInstanceId: 'clear_def_002',
    planetId: targetPlanet.id,
    status: 'defeat',
    xpGained: 50,
    dnaLoot: 0,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: migrated.squad,
  });
  assert.equal(afterDefeat.nextSave.galaxy[0].planets[2].clearCount, 1);

  const afterEvac = applyAdventureResultToSave(afterDefeat.nextSave, {
    missionInstanceId: 'clear_evac_003',
    planetId: targetPlanet.id,
    status: 'evacuated',
    xpGained: 30,
    dnaLoot: 0,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: migrated.squad,
  });
  assert.equal(afterEvac.nextSave.galaxy[0].planets[2].clearCount, 1);

  // Вторая победа через bootstrapSpaceState() увеличивает clearCount 1 -> 2
  resetBootstrapCacheForTests();
  const bootWin2 = bootstrapSpaceState({
    hash: `#result=${encodeBase64UrlUtf8({
      missionInstanceId: 'clear_win_004',
      planetId: targetPlanet.id,
      status: 'victory',
      xpGained: 200,
      dnaLoot: 60,
      creditsLoot: 450,
      relics: [],
      capturedCreatures: [],
      planetConquered: true,
      squadSurvivors: afterEvac.nextSave.squad,
    })}`,
    search: '',
    existingSave: afterEvac.nextSave,
    skipBrowserSideEffects: true,
  });
  const clearedTwicePlanet = bootWin2.save.galaxy[0].planets[2];
  assert.equal(clearedTwicePlanet.clearCount, 2);

  // 5. Билет #mission= (mode: 'adventure') передаёт foodCharges (1..3) и clearCount
  const upgradedSave = {
    ...bootWin2.save,
    tech: { ...bootWin2.save.tech, foodBayLevel: 3 },
    shipConfig: { ...bootWin2.save.shipConfig, foodBayLevel: 3 },
  };
  const advMission = buildAdventureMission(
    upgradedSave,
    clearedTwicePlanet,
    'https://spore-space.vercel.app',
  );
  assert.equal(advMission.mode, 'adventure');
  assert.equal(advMission.foodCharges, 3);
  assert.equal(advMission.clearCount, 2);
  assert.equal(advMission.planetTemplateId, clearedTwicePlanet.planetTemplateId);
});

test('Exact Stage 4 reward accounting (1 modal, no hidden bonuses, F5 dedupe), Food Bay 1..3 ticket, and native F11 check', () => {
  const base = createDefaultTestSave();
  const targetPlanet = base.galaxy[0].planets[2];
  const survivors = base.squad.slice(0, 2);

  // 1. Строго точное начисление без скрытых множителей и бонусов + 1 модалка (initialToast === null)
  resetBootstrapCacheForTests();
  const exactPayload: AdventureToSpaceResult = {
    missionInstanceId: 'exact_stage4_001',
    planetId: targetPlanet.id,
    status: 'victory',
    xpGained: 185,
    dnaLoot: 77,
    creditsLoot: 345,
    relics: ['Осколок Коралла'],
    capturedCreatures: [],
    planetConquered: false,
    enemiesKilled: 14,
    squadSurvivors: survivors,
  };
  const boot1 = bootstrapSpaceState({
    hash: `#result=${encodeBase64UrlUtf8(exactPayload)}`,
    search: '',
    existingSave: base,
    skipBrowserSideEffects: true,
  });

  assert.equal(boot1.source, 'quest_result');
  assert.equal(boot1.initialToast, null, 'only the single mission-result modal should appear');
  assert.ok(boot1.initialMissionResultModal, 'mission-result modal must open on fresh result');
  assert.equal(boot1.initialMissionResultModal!.result.enemiesKilled, 14);
  assert.equal(boot1.initialMissionResultModal!.result.squadSurvivors.length, 2);
  assert.equal(boot1.save.money, base.money + 345, 'money must increase by exact creditsLoot only');
  assert.equal(
    boot1.save.stage2DnaReserve,
    base.stage2DnaReserve + 77,
    'stage2DnaReserve must increase by exact dnaLoot only',
  );
  assert.equal(boot1.save.heroXp, base.heroXp + 185, 'heroXp must increase by exact xpGained only');
  assert.deepEqual(boot1.save.relics, [...base.relics, 'Осколок Коралла']);
  assert.ok(boot1.save.processedMissionIds.includes('exact_stage4_001'));

  // 2. Повторный разбор (F5 с тем же #result=) НЕ дублирует награды и НЕ открывает повторную модалку
  resetBootstrapCacheForTests();
  const bootDup = bootstrapSpaceState({
    hash: `#result=${encodeBase64UrlUtf8(exactPayload)}`,
    search: '',
    existingSave: boot1.save,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootDup.save.money, boot1.save.money);
  assert.equal(bootDup.save.stage2DnaReserve, boot1.save.stage2DnaReserve);
  assert.equal(bootDup.save.heroXp, boot1.save.heroXp);
  assert.equal(bootDup.save.relics.length, boot1.save.relics.length);
  assert.equal(bootDup.initialMissionResultModal, null);

  // 3. Даже без missionInstanceId fallback-ID защищает от дублирования
  const noIdResult: AdventureToSpaceResult = {
    missionInstanceId: '',
    planetId: targetPlanet.id,
    status: 'evacuated',
    xpGained: 40,
    dnaLoot: 12,
    creditsLoot: 50,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: survivors,
  };
  const firstNoId = applyAdventureResultToSave(boot1.save, noIdResult);
  assert.equal(firstNoId.applied, true);
  assert.equal(firstNoId.nextSave.money, boot1.save.money + 50);
  const secondNoId = applyAdventureResultToSave(firstNoId.nextSave, noIdResult);
  assert.equal(secondNoId.applied, false);
  assert.equal(secondNoId.nextSave.money, firstNoId.nextSave.money);

  // 4. Поражение: строго 0 денег, 0 ДНК и 0 реликвий, только точный xpGained
  const defeatRes = applyAdventureResultToSave(firstNoId.nextSave, {
    missionInstanceId: 'exact_defeat_002',
    planetId: targetPlanet.id,
    status: 'defeat',
    xpGained: 65,
    dnaLoot: 999,
    creditsLoot: 9999,
    relics: ['Нельзя Получить'],
    capturedCreatures: ['Нельзя'],
    planetConquered: true,
    enemiesKilled: 5,
    squadSurvivors: [],
  });
  assert.equal(defeatRes.applied, true);
  assert.equal(defeatRes.nextSave.money, firstNoId.nextSave.money);
  assert.equal(defeatRes.nextSave.stage2DnaReserve, firstNoId.nextSave.stage2DnaReserve);
  assert.equal(defeatRes.nextSave.relics.length, firstNoId.nextSave.relics.length);
  assert.equal(defeatRes.nextSave.heroXp, firstNoId.nextSave.heroXp + 65);

  // 5. Проверка foodCharges = 1, 2, 3 в ссылке #mission= на STAGE4_QUESTS_URL
  for (const lvl of [1, 2, 3] as const) {
    const withFood = {
      ...base,
      tech: { ...base.tech, foodBayLevel: lvl },
      shipConfig: { ...base.shipConfig, foodBayLevel: lvl },
    };
    const mission = buildAdventureMission(withFood, targetPlanet, 'https://spore-space.vercel.app');
    assert.equal(mission.foodCharges, lvl);
    const url = buildStage2MissionUrl(mission, 'https://spore-space.vercel.app');
    assert.ok(url.startsWith(`${STAGE4_QUESTS_URL}/`), 'adventure must route to Stage 4 site');
    const hashPart = url.split('#mission=')[1];
    const decoded = decodeBase64UrlUtf8<{ foodCharges: number }>(hashPart);
    assert.equal(decoded.foodCharges, lvl);
  }

  // 6. Нативный F11 check (< 8px допуск) и время удержания Esc = 1000мс
  assert.equal(ESC_HOLD_EXIT_MS, 1000);
  assert.equal(isNativeBrowserFullscreen(1920, 1080, 1920, 1080), true);
  assert.equal(isNativeBrowserFullscreen(1916, 1076, 1920, 1080), true);
  assert.equal(isNativeBrowserFullscreen(1920, 1000, 1920, 1080), false);
  assert.equal(isNativeBrowserFullscreen(1440, 900, 1920, 1080), false);
});

test('Relic deterministic pricing (60 or 100), stacking, and selling one / duplicates / all', () => {
  const sampleRelics = [
    'Крио-Сердце Ледника',
    'Крио-Сердце Ледника',
    'Крио-Сердце Ледника',
    'Осколок Коралла',
    'Осколок Коралла',
    'Древний Кристалл',
  ];

  // 1. Детерминированная цена: строго 60 или 100 и одинакова при повторном вызове
  for (const name of sampleRelics) {
    const p1 = getRelicSellPrice(name);
    const p2 = getRelicSellPrice(name);
    assert.equal(p1, p2);
    assert.ok(p1 === 60 || p1 === 100, `relic price must be 60 or 100, got ${p1}`);
  }

  // 2. Группировка в стаки с подсчётом дублей и стоимости
  const stacks = groupRelics(sampleRelics);
  assert.equal(stacks.length, 3);
  assert.equal(stacks[0].name, 'Крио-Сердце Ледника');
  assert.equal(stacks[0].count, 3);
  assert.equal(stacks[0].duplicateCount, 2);
  assert.equal(stacks[0].duplicateValue, 2 * stacks[0].unitPrice);
  assert.equal(stacks[1].name, 'Осколок Коралла');
  assert.equal(stacks[1].count, 2);
  assert.equal(stacks[2].name, 'Древний Кристалл');
  assert.equal(stacks[2].count, 1);
  assert.equal(stacks[2].duplicateCount, 0);

  // 3. Продажа 1 экземпляра уменьшает стак на 1 и начисляет ровно unitPrice
  const soldOne = sellOneRelic(sampleRelics, 'Крио-Сердце Ледника');
  assert.equal(soldOne.soldCount, 1);
  assert.equal(soldOne.moneyGained, stacks[0].unitPrice);
  assert.equal(soldOne.nextRelics.length, 5);
  assert.equal(groupRelics(soldOne.nextRelics)[0].count, 2);

  // 4. Продажа дублей оставляет строго по 1 экземпляру каждого вида для коллекции
  const soldDups = sellDuplicateRelics(sampleRelics);
  assert.equal(soldDups.soldCount, 3);
  assert.deepEqual(soldDups.nextRelics, [
    'Крио-Сердце Ледника',
    'Осколок Коралла',
    'Древний Кристалл',
  ]);
  assert.equal(
    soldDups.moneyGained,
    stacks[0].duplicateValue + stacks[1].duplicateValue + stacks[2].duplicateValue,
  );

  // Повторная продажа дублей при уникальной коллекции ничего не меняет
  const soldDupsAgain = sellDuplicateRelics(soldDups.nextRelics);
  assert.equal(soldDupsAgain.soldCount, 0);
  assert.equal(soldDupsAgain.moneyGained, 0);
  assert.equal(soldDupsAgain.nextRelics.length, 3);

  // 5. Продажа всех реликвий очищает коллекцию и начисляет полную сумму
  const soldAll = sellAllRelics(sampleRelics);
  assert.equal(soldAll.soldCount, 6);
  assert.equal(soldAll.nextRelics.length, 0);
  assert.equal(
    soldAll.moneyGained,
    stacks.reduce((acc, s) => acc + s.totalValue, 0),
  );
});

test('ShipBuilder one-time Money-only part purchase pricing (Tier 1 free, Tier 2/3 Money only)', () => {
  const tier1Weapon = SHIP_WEAPONS.find((w) => w.tier === 1)!;
  const tier2Weapon = SHIP_WEAPONS.find((w) => w.tier === 2)!;
  const tier3Weapon = SHIP_WEAPONS.find((w) => w.tier === 3)!;

  assert.equal(getShipPartBuyPrice('weapon', tier1Weapon), 0);
  assert.ok(getShipPartBuyPrice('weapon', tier2Weapon) > 0);
  assert.ok(getShipPartBuyPrice('weapon', tier3Weapon) > getShipPartBuyPrice('weapon', tier2Weapon));

  const tier1Tank = SHIP_FUEL_TANKS.find((t) => t.tier === 1)!;
  const tier2Tank = SHIP_FUEL_TANKS.find((t) => t.tier === 2)!;
  const tier3Gun = SHIP_TERRAFORM_GUNS.find((g) => g.tier === 3)!;
  assert.equal(getShipPartBuyPrice('fuelTank', tier1Tank), 0);
  assert.ok(getShipPartBuyPrice('fuelTank', tier2Tank) > 0);
  assert.ok(getShipPartBuyPrice('terraformGun', tier3Gun) > 0);
});

test('Co-op Stage 2 alignment: 10-99 room codes, artur-spore-space-coop-v1 topics, electSpaceHost, crew cap 1..3, and JSON bridge', () => {
  // 1. Эффективный лимит отряда: соло 3..6, кооп 1..3
  assert.equal(getEffectiveCrewCapacity(1, false), 3);
  assert.equal(getEffectiveCrewCapacity(2, false), 4);
  assert.equal(getEffectiveCrewCapacity(3, false), 5);
  assert.equal(getEffectiveCrewCapacity(4, false), 6);

  assert.equal(getEffectiveCrewCapacity(1, true), 1);
  assert.equal(getEffectiveCrewCapacity(2, true), 2);
  assert.equal(getEffectiveCrewCapacity(3, true), 3);
  assert.equal(getEffectiveCrewCapacity(4, true), 3);

  // 2. Коды комнат строго 10–99, максимум 4 игрока, таймаут фоллбэка брокера 5 сек, топики Сайта 2
  assert.equal(COOP_MAX_PLAYERS, 4);
  assert.equal(COOP_BROKER_FALLBACK_TIMEOUT_MS, 5000);
  for (let i = 0; i < 40; i++) {
    const code = generateRoomCode();
    assert.match(code, /^[1-9][0-9]$/);
    assert.equal(isValidRoomCode(code), true);
  }
  assert.equal(normalizeRoomCode(' #42ab '), '42');
  assert.equal(isValidRoomCode('10'), true);
  assert.equal(isValidRoomCode('99'), true);
  assert.equal(isValidRoomCode('09'), false);
  assert.equal(isValidRoomCode('00'), false);
  assert.equal(isValidRoomCode('5'), false);
  assert.equal(isValidRoomCode('ABCD'), false);

  const topics = buildCoopTopics('42');
  assert.deepEqual(topics, {
    presence: 'artur-spore-space-coop-v1/room/42/presence',
    state: 'artur-spore-space-coop-v1/room/42/state',
    events: 'artur-spore-space-coop-v1/room/42/events',
    snapshot: 'artur-spore-space-coop-v1/room/42/snapshot',
    ecoPresence: 'artur-spore-eco-v1/room/42/presence',
  });

  // 3. Динамический выбор хоста (electSpaceHost): preferHost -> min joinedAt -> peerId
  const peerHost = { peerId: 'p_host', joinedAt: 2000, preferHost: true };
  const peerEarlyClient = { peerId: 'p_a', joinedAt: 1000, preferHost: false };
  const peerLaterClient = { peerId: 'p_b', joinedAt: 1500, preferHost: false };
  const peerTieJoinedA = { peerId: 'p_c', joinedAt: 1500, preferHost: false };

  // preferHost побеждает даже при более позднем joinedAt
  assert.equal(electSpaceHost([peerEarlyClient, peerHost, peerLaterClient]), 'p_host');
  // Если хост улетел на Сайт 2/4 или вышел — мгновенно выбирается самый ранний оставшийся игрок
  assert.equal(electSpaceHost([peerLaterClient, peerEarlyClient]), 'p_a');
  // При равном preferHost и joinedAt побеждает меньший peerId
  assert.equal(electSpaceHost([peerTieJoinedA, peerLaterClient]), 'p_b');
  assert.equal(electSpaceHost([]), null);

  // 4. Таймаут отключения пиров (8 секунд)
  const now = 1_700_000_020_000;
  const peers = {
    self: {
      peerId: 'self',
      playerName: 'Капитан',
      joinedAt: 1000,
      preferHost: true,
      role: 'host' as const,
      location: 'Орбита',
      mode: 'planet_flight' as const,
      lastSeen: now - 30_000,
      isSelf: true,
    },
    fresh: {
      peerId: 'fresh',
      playerName: 'Штурман',
      joinedAt: 2000,
      preferHost: false,
      role: 'client' as const,
      location: 'Орбита',
      mode: 'planet_flight' as const,
      lastSeen: now - 4000,
      isSelf: false,
    },
    stale: {
      peerId: 'stale',
      playerName: 'Отключённый',
      joinedAt: 3000,
      preferHost: false,
      role: 'client' as const,
      location: 'Орбита',
      mode: 'planet_flight' as const,
      lastSeen: now - COOP_PEER_TIMEOUT_MS - 100,
      isSelf: false,
    },
  };
  const pruned = pruneStalePeers(peers, now);
  assert.ok(pruned.self, 'self peer must never be pruned');
  assert.ok(pruned.fresh, 'fresh peer (<8s) must stay');
  assert.equal(pruned.stale, undefined, 'stale peer (>=8s) must be pruned');

  // 5. Точная стыковка Base64Url-JSON #dna= из Сайта 2 (room: '42', isHost: true, playerName: 'Артур')
  const existing = createDefaultTestSave();
  existing.stage2DnaReserve = 42;
  existing.tech.crewBayLevel = 4; // В соло 6 мест, в коопе должно показываться 3
  existing.shipConfig.crewBayLevel = 4;

  const stage2Payload: Stage2ToSpacePayload = {
    source: 'evo_shore_stage2',
    version: 1,
    species: existing.species,
    diet: existing.diet,
    appearance: existing.appearance,
    heroLevel: 15,
    stats: existing.stats,
    dnaPoints: 1500,
    absoluteDna: 1500,
    eraIndex: 6,
    squad: existing.squad,
    room: '42',
    isHost: true,
    playerName: 'Артур',
  };
  const bootStage2Json = bootstrapSpaceState({
    hash: `#dna=${encodeBase64UrlUtf8(stage2Payload)}`,
    search: '',
    existingSave: existing,
    existingCoopSession: null,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootStage2Json.initialScreen, 'playing');
  assert.equal(bootStage2Json.save.stage2DnaReserve, 1500);
  assert.deepEqual(bootStage2Json.initialCoopSession, {
    roomCode: '42',
    role: 'host',
    playerName: 'Артур',
  });
  // Сохранение личного уровня отсека (4) не портится, а в тосте указан кооп-лимит 3
  assert.equal(bootStage2Json.save.tech.crewBayLevel, 4);
  assert.ok(bootStage2Json.initialToast?.message.includes('/3'));

  // 6. Возврат #result= с полями Сайта 2 (room: '77', isHost: false, playerName: 'Штурман')
  const resultEncoded = encodeBase64UrlUtf8({
    missionInstanceId: 'home_coop_1',
    planetId: '',
    status: 'home_resupply',
    xpGained: 0,
    dnaLoot: 0,
    absoluteDna: 980,
    creditsLoot: 0,
    relics: [],
    capturedCreatures: [],
    planetConquered: false,
    squadSurvivors: existing.squad,
    room: '77',
    isHost: false,
    playerName: 'Штурман',
  });
  const bootFromResult = bootstrapSpaceState({
    hash: `#result=${resultEncoded}`,
    search: '',
    existingSave: existing,
    existingCoopSession: null,
    skipBrowserSideEffects: true,
  });
  assert.equal(bootFromResult.save.stage2DnaReserve, 980);
  assert.deepEqual(bootFromResult.initialCoopSession, {
    roomCode: '77',
    role: 'client',
    playerName: 'Штурман',
  });

  // Восстановление из sessionStorage и парсер query/hash coopRoom с 2-значным кодом
  const parsedCoop = parseCoopParamsFromUrl('#dna=1500&coopRoom=88&coopRole=host&coopName=%D0%9F%D0%B8%D0%BB%D0%BE%D1%82');
  assert.deepEqual(parsedCoop, { roomCode: '88', role: 'host', playerName: 'Пилот' });

  const bootFromSession = bootstrapSpaceState({
    hash: '',
    search: '?autostart=1',
    existingSave: existing,
    existingCoopSession: { roomCode: '55', role: 'host', playerName: 'Командир' },
    skipBrowserSideEffects: true,
  });
  assert.deepEqual(bootFromSession.initialCoopSession, {
    roomCode: '55',
    role: 'host',
    playerName: 'Командир',
  });

  // 7. Исходящий #mission= (home_visit на Сайт 2 и adventure на Сайт 4): room/isHost/playerName + shipCrewCapacity
  const homePlanet = existing.galaxy[0].planets[0];
  const foreignPlanet = existing.galaxy[0].planets[1];

  // Соло-вылет всегда шлёт room: null, isHost: false и соло-вместимость 6
  existing.room = '99'; // Даже если в старом сейве лежала комната, в соло она НЕ протекает!
  existing.isHost = true;
  const soloHomeMission = buildHomeVisitMission(
    existing,
    homePlanet,
    'https://spore-space.vercel.app',
  );
  assert.equal(soloHomeMission.shipCrewCapacity, 6);
  assert.equal(soloHomeMission.room, null);
  assert.equal(soloHomeMission.isHost, false);
  assert.equal(soloHomeMission.coop, undefined);

  const coopSession = { roomCode: '42', role: 'host' as const, playerName: 'Артур' };
  const coopHomeMission = buildHomeVisitMission(
    existing,
    homePlanet,
    'https://spore-space.vercel.app',
    coopSession,
  );
  assert.equal(coopHomeMission.shipCrewCapacity, 3);
  assert.equal(coopHomeMission.room, '42');
  assert.equal(coopHomeMission.isHost, true);
  assert.equal(coopHomeMission.playerName, 'Артур');

  // С уровнем отсека 1 в коопе на Сайт 4 передаётся shipCrewCapacity: 1 и room: '42'
  existing.tech.crewBayLevel = 1;
  existing.shipConfig.crewBayLevel = 1;
  const coopAdvMissionLvl1 = buildAdventureMission(
    existing,
    foreignPlanet,
    'https://spore-space.vercel.app',
    coopSession,
  );
  assert.equal(coopAdvMissionLvl1.shipCrewCapacity, 1);
  assert.equal(coopAdvMissionLvl1.squad.length, 1);
  assert.equal(coopAdvMissionLvl1.room, '42');
  assert.equal(coopAdvMissionLvl1.isHost, true);
  assert.equal(coopAdvMissionLvl1.playerName, 'Артур');
});





