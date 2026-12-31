import test from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultTestSave, migrateSpaceSave } from '../core/missionBridge';
import {
  buildCoopTopics,
  buildEcoPresenceTopic,
  electSpaceHost,
  COOP_STATE_SEND_INTERVAL_MS,
  COOP_ECO_PEER_TIMEOUT_MS,
} from './spaceCoop';
import {
  applySharedWorldEvent,
  applySharedWorldSnapshot,
  extractSharedWorldSnapshot,
  formatEcoLocationTag,
  packAllyShipState,
  parseAllyShipState,
  shouldBroadcastSnapshotToPeer,
  type SharedWorldSnapshot,
} from './spaceWorldSync';

test('eco presence topic and coop topics follow artur-spore-eco-v1 and space-coop-v1 standards', () => {
  assert.equal(buildEcoPresenceTopic('42'), 'artur-spore-eco-v1/room/42/presence');
  assert.deepEqual(buildCoopTopics('42'), {
    presence: 'artur-spore-space-coop-v1/room/42/presence',
    state: 'artur-spore-space-coop-v1/room/42/state',
    events: 'artur-spore-space-coop-v1/room/42/events',
    snapshot: 'artur-spore-space-coop-v1/room/42/snapshot',
    ecoPresence: 'artur-spore-eco-v1/room/42/presence',
  });
  assert.equal(COOP_STATE_SEND_INTERVAL_MS, 90);
  assert.equal(COOP_ECO_PEER_TIMEOUT_MS, 12000);
});

test('formatEcoLocationTag formats locations across Sites 2, 3, and 4', () => {
  assert.equal(formatEcoLocationTag('space', 'Акватерра'), 'Космос · Акватерра');
  assert.equal(formatEcoLocationTag('space', 'Галактика'), 'Космос · Галактика');
  assert.equal(formatEcoLocationTag('space', ''), 'Космос · Галактика');
  assert.equal(formatEcoLocationTag('home', 'Берег'), 'Родная планета');
  assert.equal(formatEcoLocationTag('stage2', ''), 'Родная планета');
  assert.equal(formatEcoLocationTag('quest', 'Лабиринт'), 'Квест · Лабиринт');
  assert.equal(formatEcoLocationTag('stage4', 'Глубины'), 'Квест · Глубины');
  assert.equal(formatEcoLocationTag('quest', ''), 'Квест');
});

test('packAllyShipState and parseAllyShipState roundtrip compact 11Hz state packets', () => {
  const packed = packAllyShipState({
    peerId: 'p_ally_1',
    playerName: 'Капитан Нова',
    color: '#FF7043',
    view: 'planet',
    systemId: 'sys-0',
    planetId: 'pl-0-1',
    pos: [12.3456, -45.6789, 88.1234],
    rot: [0.12345, 0.23456, 0.34567, 0.90123],
    hp: 82.6,
    maxHp: 120.2,
    activeTool: 'laser',
    targetPos: [1.1111, 2.2222, 3.3333],
    ts: 1700000000000,
  });

  assert.deepEqual(packed.pos, [12.35, -45.68, 88.12]);
  assert.deepEqual(packed.rot, [0.123, 0.235, 0.346, 0.901]);
  assert.equal(packed.hp, 83);
  assert.equal(packed.maxHp, 120);
  assert.equal(packed.activeTool, 'laser');
  assert.deepEqual(packed.targetPos, [1.11, 2.22, 3.33]);

  const parsed = parseAllyShipState(
    packed as unknown as Record<string, unknown>,
    'fallback_id',
    'Фоллбэк',
  );
  assert.ok(parsed);
  assert.equal(parsed.peerId, 'p_ally_1');
  assert.equal(parsed.playerName, 'Капитан Нова');
  assert.equal(parsed.activeTool, 'laser');
  assert.deepEqual(parsed.targetPos, [1.11, 2.22, 3.33]);

  const fallback = parseAllyShipState(
    { pos: [NaN, 1, 2], rot: 'bad', activeTool: 'invalid_tool' },
    'p_fallback',
    'Пилот 2',
  );
  assert.ok(fallback);
  assert.equal(fallback.peerId, 'p_fallback');
  assert.equal(fallback.playerName, 'Пилот 2');
  assert.deepEqual(fallback.pos, [0, 0, 0]);
  assert.deepEqual(fallback.rot, [0, 0, 0, 1]);
  assert.equal(fallback.activeTool, 'none');
  assert.equal(fallback.targetPos, null);
});

test('migrateSpaceSave defaults worldVersion to 0 for legacy saves and preserves non-zero values', () => {
  const legacy = createDefaultTestSave() as unknown as Record<string, unknown>;
  delete legacy.worldVersion;
  const migrated = migrateSpaceSave(legacy as unknown as ReturnType<typeof createDefaultTestSave>);
  assert.ok(migrated);
  assert.equal(migrated.worldVersion, 0);

  const withVersion = createDefaultTestSave();
  withVersion.worldVersion = 17;
  const migratedWithVer = migrateSpaceSave(withVersion);
  assert.ok(migratedWithVer);
  assert.equal(migratedWithVer.worldVersion, 17);
});

test('extractSharedWorldSnapshot strips 100% of personal player progress and planet timers', () => {
  const save = createDefaultTestSave();
  save.worldVersion = 5;
  save.money = 9999;
  save.credits = 9999;
  save.stage2DnaReserve = 4200;
  save.shipEnergy = 55;
  save.resources = { red: 10, blue: 20, green: 30, purple: 40 };
  save.relics = ['Крио-Сердце Ледника'];
  save.galaxy[0].planets[0].storedResources = 15;
  save.galaxy[0].planets[0].miningProgressSec = 9.5;
  save.galaxy[0].planets[0].lastCollectAt = 123456789;
  save.galaxy[0].planets[0].questCooldownUntil = Date.now() + 180000;
  save.galaxy[0].planets[0].clearCount = 4;

  const snapshot = extractSharedWorldSnapshot(save) as unknown as Record<string, unknown>;
  assert.equal(snapshot.worldVersion, 5);
  assert.equal('money' in snapshot, false);
  assert.equal('credits' in snapshot, false);
  assert.equal('stage2DnaReserve' in snapshot, false);
  assert.equal('resources' in snapshot, false);
  assert.equal('relics' in snapshot, false);
  assert.equal('shipEnergy' in snapshot, false);
  assert.equal('shipConfig' in snapshot, false);
  assert.equal('tech' in snapshot, false);

  const firstPlanet = ((snapshot.systems as Array<{ planets: Array<Record<string, unknown>> }>)[0])
    .planets[0];
  assert.equal('storedResources' in firstPlanet, false);
  assert.equal('miningProgressSec' in firstPlanet, false);
  assert.equal('lastCollectAt' in firstPlanet, false);
  assert.equal('questCooldownUntil' in firstPlanet, false);
  assert.equal('clearCount' in firstPlanet, false);
});

test('applySharedWorldSnapshot reconciles by worldVersion and preserves local personal progress', () => {
  const localSave = createDefaultTestSave();
  localSave.worldVersion = 3;
  localSave.money = 1234;
  localSave.stage2DnaReserve = 777;
  localSave.resources = { red: 5, blue: 6, green: 7, purple: 8 };
  localSave.shipEnergy = 42;
  const targetPlanet = localSave.galaxy[0].planets[0];
  targetPlanet.storedResources = 12;
  targetPlanet.miningProgressSec = 6.2;
  targetPlanet.lastCollectAt = 987654;
  targetPlanet.questCooldownUntil = 55555555;
  targetPlanet.clearCount = 2;

  // Reject older or equal worldVersion
  const staleSnap: SharedWorldSnapshot = {
    ...extractSharedWorldSnapshot(localSave),
    worldVersion: 3,
  };
  assert.equal(shouldBroadcastSnapshotToPeer(5, 3), true);
  assert.equal(shouldBroadcastSnapshotToPeer(3, 3), false);
  const rejected = applySharedWorldSnapshot(localSave, staleSnap);
  assert.equal(rejected.applied, false);
  assert.equal(rejected.nextSave, localSave);

  // Accept strictly higher worldVersion
  const remoteSave = createDefaultTestSave();
  remoteSave.worldVersion = 8;
  remoteSave.money = 1; // Must NOT leak into localSave
  remoteSave.factionRelations = {
    ...remoteSave.factionRelations,
    kron: 'allied',
  };
  remoteSave.galaxy[0].planets[0].colonyLevel = 3;
  remoteSave.galaxy[0].planets[0].storageCap = 30;
  remoteSave.galaxy[0].planets[0].temperature = 0.05;
  remoteSave.galaxy[0].planets[0].atmosphere = -0.02;
  remoteSave.galaxy[0].planets[0].tScore = 3;

  const incomingSnap = extractSharedWorldSnapshot(remoteSave);
  const merged = applySharedWorldSnapshot(localSave, incomingSnap);
  assert.equal(merged.applied, true);
  assert.equal(merged.nextSave.worldVersion, 8);
  assert.equal(merged.nextSave.factionRelations.kron, 'allied');

  // Shared planet fields updated
  const mergedPl = merged.nextSave.galaxy[0].planets[0];
  assert.equal(mergedPl.colonyLevel, 3);
  assert.equal(mergedPl.storageCap, 30);
  assert.equal(mergedPl.tScore, 3);

  // Personal fields untouched
  assert.equal(merged.nextSave.money, 1234);
  assert.equal(merged.nextSave.stage2DnaReserve, 777);
  assert.deepEqual(merged.nextSave.resources, { red: 5, blue: 6, green: 7, purple: 8 });
  assert.equal(merged.nextSave.shipEnergy, 42);
  assert.equal(mergedPl.storedResources, 12);
  assert.equal(mergedPl.miningProgressSec, 6.2);
  assert.equal(mergedPl.lastCollectAt, 987654);
  assert.equal(mergedPl.questCooldownUntil, 55555555);
  assert.equal(mergedPl.clearCount, 2);
});

test('applySharedWorldEvent handles colony, terraform, diplomacy, capture, and combat events', () => {
  let save = createDefaultTestSave();
  save.worldVersion = 1;
  const sys0 = save.galaxy[0];
  const pl0 = sys0.planets[0];
  pl0.storedResources = 9;

  // 1. colony_found
  const foundRes = applySharedWorldEvent(save, {
    kind: 'colony_found',
    systemId: sys0.id,
    planetId: pl0.id,
    colonyCount: 2,
    poi: {
      id: 'poi-coop-col-1',
      kind: 'colony',
      name: 'Аванпост Альфа',
      lat: 0.2,
      lon: 0.5,
      hp: 100,
      maxHp: 100,
      cleared: false,
    },
  });
  assert.equal(foundRes.changed, true);
  assert.equal(foundRes.nextSave.worldVersion, 2);
  assert.equal(foundRes.nextSave.galaxy[0].planets[0].colonyCount, 2);
  assert.ok(foundRes.nextSave.galaxy[0].planets[0].pois.some((p) => p.id === 'poi-coop-col-1'));
  save = foundRes.nextSave;

  // 2. colony_upgrade preserves personal storedResources
  const upgRes = applySharedWorldEvent(save, {
    kind: 'colony_upgrade',
    systemId: sys0.id,
    planetId: pl0.id,
    colonyLevel: 3,
    storageCap: 35,
  });
  assert.equal(upgRes.changed, true);
  assert.equal(upgRes.nextSave.worldVersion, 3);
  assert.equal(upgRes.nextSave.galaxy[0].planets[0].colonyLevel, 3);
  assert.equal(upgRes.nextSave.galaxy[0].planets[0].storageCap, 35);
  assert.equal(upgRes.nextSave.galaxy[0].planets[0].storedResources, 9);
  save = upgRes.nextSave;

  // 3. planet_terraform
  const tfRes = applySharedWorldEvent(save, {
    kind: 'planet_terraform',
    systemId: sys0.id,
    planetId: pl0.id,
    temperature: 0.0,
    atmosphere: 0.0,
    floraSlots: 2,
    creatureSlots: 2,
    nativeSlots: 1,
    addedEntity: {
      id: 'ent-coop-flora-1',
      kind: 'flora',
      name: 'Солнечный лотос',
      lat: 0.1,
      lon: -0.3,
      color: '#4CAF50',
      hp: 30,
      maxHp: 30,
      collected: false,
    },
  });
  assert.equal(tfRes.changed, true);
  assert.equal(tfRes.nextSave.worldVersion, 4);
  assert.equal(tfRes.nextSave.galaxy[0].planets[0].tScore, 3);
  assert.ok(
    tfRes.nextSave.galaxy[0].planets[0].surfaceEntities.some((e) => e.id === 'ent-coop-flora-1'),
  );
  save = tfRes.nextSave;

  // 4. diplomacy_change (war)
  const dipRes = applySharedWorldEvent(save, {
    kind: 'diplomacy_change',
    factionId: 'vela',
    relation: 'war',
  });
  assert.equal(dipRes.changed, true);
  assert.equal(dipRes.nextSave.worldVersion, 5);
  assert.equal(dipRes.nextSave.factionRelations.vela, 'war');
  save = dipRes.nextSave;

  // 5. turret_damage and base_damage on a hostile planet (before resetAllWars)
  const hostileSys = save.galaxy.find((s) =>
    s.planets.some((p) => p.owner === 'hostile'),
  );
  assert.ok(hostileSys);
  const hostilePl = hostileSys.planets.find((p) => p.owner === 'hostile')!;
  const turret = hostilePl.surfaceEntities.find((e) => e.kind === 'turret' && !e.collected);
  if (turret) {
    const tDmg = applySharedWorldEvent(save, {
      kind: 'turret_damage',
      systemId: hostileSys.id,
      planetId: hostilePl.id,
      entityId: turret.id,
      damage: turret.hp + 10,
      provoked: true,
    });
    assert.equal(tDmg.changed, true);
    const updatedPl = tDmg.nextSave.galaxy
      .find((s) => s.id === hostileSys.id)!
      .planets.find((p) => p.id === hostilePl.id)!;
    const updatedTurret = updatedPl.surfaceEntities.find((e) => e.id === turret.id)!;
    assert.equal(updatedTurret.hp, 0);
    assert.equal(updatedTurret.collected, true);
    save = tDmg.nextSave;
  }

  const basePoi = hostilePl.pois.find((p) => p.kind === 'enemy_base' && !p.cleared);
  if (basePoi) {
    const bDmg = applySharedWorldEvent(save, {
      kind: 'base_damage',
      systemId: hostileSys.id,
      planetId: hostilePl.id,
      poiId: basePoi.id,
      damage: basePoi.hp + 5,
    });
    assert.equal(bDmg.changed, true);
    const updatedPl = bDmg.nextSave.galaxy
      .find((s) => s.id === hostileSys.id)!
      .planets.find((p) => p.id === hostilePl.id)!;
    const updatedBase = updatedPl.pois.find((p) => p.id === basePoi.id)!;
    assert.equal(updatedBase.hp, 0);
    assert.equal(updatedBase.cleared, true);
    save = bDmg.nextSave;
  }

  // 6. planet_capture
  const capRes = applySharedWorldEvent(save, {
    kind: 'planet_capture',
    systemId: hostileSys.id,
    planetId: hostilePl.id,
    empireName: 'Империя Союзников',
  });
  assert.equal(capRes.changed, true);
  const capturedPl = capRes.nextSave.galaxy
    .find((s) => s.id === hostileSys.id)!
    .planets.find((p) => p.id === hostilePl.id)!;
  assert.equal(capturedPl.owner, 'player');
  assert.equal(capturedPl.conquered, true);
  save = capRes.nextSave;

  // 7. diplomacy_change (resetAllWars)
  const peaceRes = applySharedWorldEvent(save, {
    kind: 'diplomacy_change',
    resetAllWars: true,
  });
  assert.equal(peaceRes.changed, true);
  assert.notEqual(peaceRes.nextSave.factionRelations.vela, 'war');
});

test('electSpaceHost selects strictly among active Stage 3 peers', () => {
  const hostId = electSpaceHost([
    { peerId: 'p_b', joinedAt: 200, preferHost: false },
    { peerId: 'p_a', joinedAt: 100, preferHost: false },
  ]);
  assert.equal(hostId, 'p_a');

  const preferred = electSpaceHost([
    { peerId: 'p_a', joinedAt: 100, preferHost: false },
    { peerId: 'p_c', joinedAt: 300, preferHost: true },
  ]);
  assert.equal(preferred, 'p_c');
});
