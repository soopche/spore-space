import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlaceEntityOnPlanet,
  computePlanetClimateFactors,
  countActivePlanetEcosystem,
  generateBackgroundLandscape,
  getPlanetPlacementLimits,
  getPlanetSurfaceRadius,
  latLonToNormal,
  pickInteractiveFloraSpec,
  samplePlanetTerrain,
  type PlanetTerrainParams,
} from './planetTerrain';
import { generateGalaxy } from './galaxyGenerator';
import type { PlanetData, PlanetSurfaceEntity } from './spaceContract';

const HOMEWORLD_CAPITAL_LAT = 0.25;
const HOMEWORLD_CAPITAL_LON = 0.4;

test('Homeworld terrain has dry open Capital valley clearing and nearby turquoise bay', () => {
  const homeParams: PlanetTerrainParams = {
    seed: 123456,
    biome: 'lush',
    temperature: 0.04,
    atmosphere: 0.05,
    tScore: 3,
    isHomeworld: true,
    sizeClass: 'medium',
  };
  const climate = computePlanetClimateFactors(homeParams);
  assert.ok(climate.waterPresence > 0.75, 'Homeworld should have rich oceans/lakes');
  assert.ok(climate.lushLiveFactor > 0.8, 'Homeworld should have lush biosphere factor');

  const [cx, cy, cz] = latLonToNormal(HOMEWORLD_CAPITAL_LAT, HOMEWORLD_CAPITAL_LON);
  const capitalSample = samplePlanetTerrain(cx, cy, cz, homeParams, climate);
  assert.equal(capitalSample.isUnderwater, false, 'Capital valley must be dry land');
  assert.equal(capitalSample.isHomeClearing, true, 'Capital must lie in the open valley clearing');

  // Bay located near (lat=0.06, lon=0.16)
  const [bx, by, bz] = latLonToNormal(0.06, 0.16);
  const baySample = samplePlanetTerrain(bx, by, bz, homeParams, climate);
  assert.equal(baySample.isUnderwater, true, 'Nearby scenic bay should be underwater');

  // Determinism check
  const capitalRepeat = samplePlanetTerrain(cx, cy, cz, homeParams, climate);
  assert.equal(capitalSample.height, capitalRepeat.height);
});

test('Dry T0 worlds stay dry without blue water layer while T1-T3 and .5 phases gain water progressively', () => {
  const dryVolcanic: PlanetTerrainParams = {
    seed: 9001,
    biome: 'volcanic',
    temperature: 0.82,
    atmosphere: 0.45,
    tScore: 0,
  };
  const dryDesert: PlanetTerrainParams = {
    seed: 9002,
    biome: 'desert',
    temperature: 0.65,
    atmosphere: -0.6,
    tScore: 0,
  };
  const dryIce: PlanetTerrainParams = {
    seed: 9003,
    biome: 'ice',
    temperature: -0.85,
    atmosphere: -0.5,
    tScore: 0,
  };
  assert.ok(
    computePlanetClimateFactors(dryVolcanic).waterPresence <= 0.06,
    'Dry T0 volcanic should not render blue water sphere',
  );
  assert.ok(
    computePlanetClimateFactors(dryDesert).waterPresence <= 0.06,
    'Dry T0 desert should not render blue water sphere',
  );
  assert.ok(
    computePlanetClimateFactors(dryIce).waterPresence <= 0.06,
    'Dry T0 ice should not render blue water sphere',
  );

  // Terraforming intermediate (.5 phase) vs full T2/T3
  const midTerra: PlanetTerrainParams = {
    seed: 9002,
    biome: 'desert',
    temperature: 0.25,
    atmosphere: -0.15,
    tScore: 1,
  };
  const fullTerra: PlanetTerrainParams = {
    seed: 9002,
    biome: 'desert',
    temperature: 0.02,
    atmosphere: 0.03,
    tScore: 3,
  };
  const cMid = computePlanetClimateFactors(midTerra);
  const cFull = computePlanetClimateFactors(fullTerra);
  assert.ok(cMid.waterPresence > 0.25, 'Terraformed T1 world should develop water');
  assert.ok(cFull.waterPresence > cMid.waterPresence, 'T3 world should have fuller water than T1');
  assert.ok(cFull.lushLiveFactor > cMid.lushLiveFactor, 'Lush biosphere factor should grow from T1 to T3');
});

test('Homeworld placement limits allow up to 120 flora and 60 creatures while blocking 121st/61st', () => {
  const galaxy = generateGalaxy('Терране', 202603);
  const home = galaxy[0].planets[0];
  assert.equal(home.isHomeworld, true);

  const limits = getPlanetPlacementLimits(home);
  assert.equal(limits.maxFlora, 120);
  assert.equal(limits.maxCreatures, 60);
  assert.equal(limits.maxNatives, 16);

  const makeEntity = (id: string, kind: 'flora' | 'creature', collected = false): PlanetSurfaceEntity => ({
    id,
    kind,
    name: id,
    lat: 0.2,
    lon: 0.3,
    color: '#54B878',
    collected,
    hp: 30,
    maxHp: 30,
  });

  // 119 active + 5 collected -> allowed (119/120)
  const nearCapHome: PlanetData = {
    ...home,
    surfaceEntities: [
      ...Array.from({ length: 119 }, (_, i) => makeEntity(`f-${i}`, 'flora', false)),
      ...Array.from({ length: 5 }, (_, i) => makeEntity(`fc-${i}`, 'flora', true)),
      ...Array.from({ length: 60 }, (_, i) => makeEntity(`c-${i}`, 'creature', false)),
    ],
  };

  const counts = countActivePlanetEcosystem(nearCapHome);
  assert.equal(counts.flora, 119);
  assert.equal(counts.creatures, 60);

  const floraCheck1 = canPlaceEntityOnPlanet(nearCapHome, 'flora');
  assert.equal(floraCheck1.allowed, true);
  assert.equal(floraCheck1.current, 119);
  assert.equal(floraCheck1.max, 120);

  const creatureCheck = canPlaceEntityOnPlanet(nearCapHome, 'creature');
  assert.equal(creatureCheck.allowed, false);
  assert.equal(creatureCheck.current, 60);
  assert.equal(creatureCheck.max, 60);

  const atCapHome: PlanetData = {
    ...nearCapHome,
    surfaceEntities: [...nearCapHome.surfaceEntities, makeEntity('f-120', 'flora', false)],
  };
  const floraCheck2 = canPlaceEntityOnPlanet(atCapHome, 'flora');
  assert.equal(floraCheck2.allowed, false);
  assert.equal(floraCheck2.current, 120);
});

test('Background landscape keeps Homeworld Capital valley open while placing mountains and groves around planet', () => {
  const homeParams: PlanetTerrainParams = {
    seed: 555777,
    biome: 'lush',
    temperature: 0.04,
    atmosphere: 0.05,
    tScore: 3,
    isHomeworld: true,
    sizeClass: 'medium',
  };
  const capNorm = latLonToNormal(HOMEWORLD_CAPITAL_LAT, HOMEWORLD_CAPITAL_LON);
  const plan = generateBackgroundLandscape(homeParams, 40, [capNorm]);

  assert.ok(plan.mountains.length >= 25, 'Should generate 3D mountains/rocks');
  assert.ok(plan.flora.length >= 30, 'Should generate scenic background groves');

  // Verify Capital inner clearing (dot > 0.985 => ~10 deg) is kept open for player decoration
  const clearingDot = Math.cos(0.17);
  for (const f of plan.flora) {
    const dot = f.nx * capNorm[0] + f.ny * capNorm[1] + f.nz * capNorm[2];
    assert.ok(dot < clearingDot, 'Background grove should not crowd the Homeworld Capital clearing');
  }
  for (const m of plan.mountains) {
    const dot = m.nx * capNorm[0] + m.ny * capNorm[1] + m.nz * capNorm[2];
    assert.ok(dot < clearingDot, 'Mountains/rocks should not spawn inside Homeworld Capital clearing');
  }
});

test('Generated galaxy Homeworld has multi-archetype interactive trees & bushes on dry land', () => {
  const galaxy = generateGalaxy('Акватерране', 202603);
  const home = galaxy[0].planets[0];
  const homeFlora = home.surfaceEntities.filter((e) => e.kind === 'flora' && !e.collected);
  assert.equal(homeFlora.length, 10);

  const uniqueArchetypes = new Set(homeFlora.map((e) => e.speciesType));
  assert.ok(uniqueArchetypes.size >= 4, 'Homeworld should showcase at least 4 distinct flora archetypes');

  const climate = computePlanetClimateFactors(home);
  for (const fl of homeFlora) {
    const [nx, ny, nz] = latLonToNormal(fl.lat, fl.lon);
    const sample = samplePlanetTerrain(nx, ny, nz, home, climate);
    assert.equal(sample.isUnderwater, false, `Flora ${fl.id} must be grounded on dry land`);
    const surfR = getPlanetSurfaceRadius(home.flightRadius, sample, true);
    assert.ok(surfR >= home.flightRadius - 0.1, 'Grounded surface radius must stay at or above base water plane');
  }

  // Verify every biome returns valid interactive flora specs
  for (const biome of ['lush', 'volcanic', 'ice', 'desert', 'toxic', 'crystal', 'ocean'] as const) {
    const spec = pickInteractiveFloraSpec(biome, 0);
    assert.ok(spec.name.length > 0);
    assert.ok(spec.archetype.length > 0);
  }
});
