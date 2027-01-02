/**
 * Лёгкий 60 FPS 3D-рендерер рельефного ландшафта планет на базе THREE.InstancedMesh:
 * 1) Отдельный полупрозрачный слой воды (океаны, озёра и реки с мягким бликом),
 *    который плавно поднимается/появляется при терраформинге T0 → T3 и скрыт на сухих T0-мирах.
 * 2) Фоновый 3D-ландшафт (НЕ захватываемый лучом): горы, скальные хребты, кратеры/вулканы,
 *    валуны и фоновые рощи деревьев/кустов — общие low-poly BufferGeometry, castShadow = false.
 * 3) Интерактивная 3D-флора (деревья и кусты разных архетипов из planet.surfaceEntities),
 *    объединённая в InstancedMesh — поддерживает до 120+ деревьев и кустов на Родной планете
 *    в считанных draw call'ах при стабильных 60 FPS!
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  FloraArchetype,
  PlanetBiome,
  PlanetData,
  PlanetSurfaceEntity,
} from '../core/spaceContract';
import {
  computePlanetClimateFactors,
  generateBackgroundLandscape,
  getPlanetSurfaceRadius,
  getPlanetWaterRadius,
  latLonToNormal,
  pickInteractiveFloraSpec,
  samplePlanetTerrain,
  type BackgroundFloraInstance,
  type PlanetTerrainParams,
} from '../core/planetTerrain';

// ============================================================================
// Общий кэш объединённых low-poly геометрий (userData.shared = true)
// ============================================================================

const sharedGeoCache = new Map<string, THREE.BufferGeometry>();

function getSharedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const existing = sharedGeoCache.get(key);
  if (existing) return existing;
  const created = factory();
  created.userData.shared = true;
  sharedGeoCache.set(key, created);
  return created;
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    // Удаляем лишние атрибуты, если отличаются, оставляя position и normal
    if (!clean.attributes.normal) clean.computeVertexNormals();
    if (clean.attributes.uv) clean.deleteAttribute('uv');
    return clean;
  });
  const merged = mergeGeometries(nonIndexed, false);
  for (const g of nonIndexed) g.dispose();
  for (const g of parts) g.dispose();
  if (!merged) {
    const fallback = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    fallback.userData.shared = true;
    return fallback;
  }
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
}

// ============================================================================
// Геометрии гор, скал, вулканов, кратеров
// ============================================================================

function getMountainBodyGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-mountain-body', () => {
    // Скульптурный многовершинный горный массив с широким основанием (без «картонного» острого конуса)
    const main = new THREE.ConeGeometry(1.38, 1.52, 7);
    main.scale(1.12, 1.0, 0.92);
    main.translate(0, 0.72, 0);
    const side1 = new THREE.ConeGeometry(0.95, 1.12, 6);
    side1.translate(0.76, 0.5, 0.28);
    side1.rotateZ(-0.14);
    const side2 = new THREE.ConeGeometry(0.88, 0.98, 6);
    side2.translate(-0.72, 0.44, -0.32);
    side2.rotateZ(0.16);
    const spur = new THREE.DodecahedronGeometry(0.68, 0);
    spur.scale(1.35, 0.65, 1.1);
    spur.translate(0.14, 0.28, -0.62);
    return mergeNormalized([main, side1, side2, spur]);
  });
}

function getMountainSnowGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-mountain-snow', () => {
    const cap1 = new THREE.ConeGeometry(0.56, 0.58, 7);
    cap1.scale(1.12, 1.0, 0.92);
    cap1.translate(0, 1.24, 0);
    const cap2 = new THREE.ConeGeometry(0.32, 0.34, 6);
    cap2.translate(0.76, 0.92, 0.28);
    return mergeNormalized([cap1, cap2]);
  });
}

function getVolcanoBodyGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-volcano-body', () => {
    const cone = new THREE.CylinderGeometry(0.42, 1.32, 1.68, 7);
    cone.translate(0, 0.8, 0);
    const rim = new THREE.TorusGeometry(0.42, 0.12, 5, 7);
    rim.rotateX(Math.PI / 2);
    rim.translate(0, 1.62, 0);
    return mergeNormalized([cone, rim]);
  });
}

function getVolcanoLavaGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-volcano-lava', () => {
    const pool = new THREE.CylinderGeometry(0.36, 0.32, 0.14, 7);
    pool.translate(0, 1.58, 0);
    return mergeNormalized([pool]);
  });
}

function getCraterRimGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-crater-rim', () => {
    const ring = new THREE.TorusGeometry(1.18, 0.26, 5, 10);
    ring.rotateX(Math.PI / 2);
    ring.scale(1, 0.65, 1);
    ring.translate(0, 0.14, 0);
    return mergeNormalized([ring]);
  });
}

function getRockGeo(): THREE.BufferGeometry {
  return getSharedGeo('bg-rock-outcrop', () => {
    const r1 = new THREE.DodecahedronGeometry(0.68, 0);
    r1.scale(1.15, 0.78, 0.95);
    r1.translate(0, 0.36, 0);
    const r2 = new THREE.DodecahedronGeometry(0.42, 0);
    r2.translate(0.46, 0.22, 0.2);
    return mergeNormalized([r1, r2]);
  });
}

// ============================================================================
// Композитные 3D-геометрии 8 архетипов деревьев и кустов (ствол + крона)
// ============================================================================

interface FloraGeoPair {
  trunk: THREE.BufferGeometry | null;
  crown: THREE.BufferGeometry;
  trunkColor: string;
  emissiveCrown?: boolean;
  crownRoughness: number;
  crownMetalness: number;
}

const FLORA_ARCHETYPES: FloraArchetype[] = [
  'pine',
  'broadleaf',
  'palm',
  'bio_tree',
  'crystal_spire',
  'coral_tree',
  'fern_bush',
  'bush',
];

function getFloraGeoPair(archetype: FloraArchetype): FloraGeoPair {
  switch (archetype) {
    case 'pine':
      return {
        trunk: getSharedGeo('fl-pine-trunk', () => {
          const t = new THREE.CylinderGeometry(0.09, 0.15, 0.62, 6);
          t.translate(0, 0.31, 0);
          return mergeNormalized([t]);
        }),
        crown: getSharedGeo('fl-pine-crown', () => {
          const tier1 = new THREE.ConeGeometry(0.56, 0.72, 7);
          tier1.translate(0, 0.78, 0);
          const tier2 = new THREE.ConeGeometry(0.44, 0.66, 7);
          tier2.translate(0, 1.16, 0);
          const tier3 = new THREE.ConeGeometry(0.28, 0.56, 7);
          tier3.translate(0, 1.52, 0);
          return mergeNormalized([tier1, tier2, tier3]);
        }),
        trunkColor: '#69462E',
        crownRoughness: 0.72,
        crownMetalness: 0.04,
      };

    case 'broadleaf':
      return {
        trunk: getSharedGeo('fl-broad-trunk', () => {
          const main = new THREE.CylinderGeometry(0.11, 0.19, 0.86, 6);
          main.translate(0, 0.43, 0);
          const b1 = new THREE.CylinderGeometry(0.055, 0.085, 0.42, 5);
          b1.rotateZ(0.55);
          b1.translate(-0.18, 0.78, 0.06);
          const b2 = new THREE.CylinderGeometry(0.055, 0.085, 0.38, 5);
          b2.rotateZ(-0.5);
          b2.translate(0.16, 0.8, -0.05);
          return mergeNormalized([main, b1, b2]);
        }),
        crown: getSharedGeo('fl-broad-crown', () => {
          const c0 = new THREE.DodecahedronGeometry(0.48, 0);
          c0.scale(1.12, 0.92, 1.08);
          c0.translate(0, 1.24, 0);
          const c1 = new THREE.DodecahedronGeometry(0.36, 0);
          c1.translate(-0.34, 1.04, 0.16);
          const c2 = new THREE.DodecahedronGeometry(0.34, 0);
          c2.translate(0.33, 1.06, -0.14);
          const c3 = new THREE.DodecahedronGeometry(0.3, 0);
          c3.translate(0.05, 1.46, 0.12);
          return mergeNormalized([c0, c1, c2, c3]);
        }),
        trunkColor: '#724C34',
        crownRoughness: 0.7,
        crownMetalness: 0.03,
      };

    case 'palm':
      return {
        trunk: getSharedGeo('fl-palm-trunk', () => {
          const s1 = new THREE.CylinderGeometry(0.1, 0.16, 0.56, 6);
          s1.rotateZ(0.1);
          s1.translate(-0.03, 0.28, 0);
          const s2 = new THREE.CylinderGeometry(0.085, 0.1, 0.56, 6);
          s2.rotateZ(0.22);
          s2.translate(-0.11, 0.78, 0.03);
          const s3 = new THREE.CylinderGeometry(0.07, 0.085, 0.44, 6);
          s3.rotateZ(0.14);
          s3.translate(-0.19, 1.22, 0.05);
          return mergeNormalized([s1, s2, s3]);
        }),
        crown: getSharedGeo('fl-palm-crown', () => {
          const fronds: THREE.BufferGeometry[] = [];
          const count = 5;
          for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2;
            const frond = new THREE.ConeGeometry(0.18, 0.78, 4);
            frond.scale(1.1, 1, 0.32);
            frond.rotateX(Math.PI * 0.62);
            frond.translate(0, 0, 0.36);
            frond.rotateY(ang);
            frond.translate(-0.22, 1.38, 0.06);
            fronds.push(frond);
          }
          const core = new THREE.DodecahedronGeometry(0.18, 0);
          core.translate(-0.22, 1.42, 0.06);
          fronds.push(core);
          return mergeNormalized(fronds);
        }),
        trunkColor: '#8B623D',
        crownRoughness: 0.62,
        crownMetalness: 0.04,
      };

    case 'bio_tree':
      return {
        trunk: getSharedGeo('fl-bio-trunk', () => {
          const stem = new THREE.CylinderGeometry(0.1, 0.18, 0.92, 6);
          stem.translate(0, 0.46, 0);
          const side = new THREE.CylinderGeometry(0.06, 0.1, 0.46, 5);
          side.rotateZ(-0.45);
          side.translate(0.18, 0.54, 0.06);
          return mergeNormalized([stem, side]);
        }),
        crown: getSharedGeo('fl-bio-crown', () => {
          const cap = new THREE.SphereGeometry(0.54, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
          cap.translate(0, 0.86, 0);
          const subCap = new THREE.SphereGeometry(0.28, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
          subCap.translate(0.32, 0.7, 0.08);
          return mergeNormalized([cap, subCap]);
        }),
        trunkColor: '#A9B89B',
        emissiveCrown: true,
        crownRoughness: 0.44,
        crownMetalness: 0.1,
      };

    case 'crystal_spire':
      return {
        trunk: null,
        crown: getSharedGeo('fl-crystal-crown', () => {
          const c1 = new THREE.ConeGeometry(0.26, 1.48, 5);
          c1.translate(0, 0.74, 0);
          const c2 = new THREE.ConeGeometry(0.18, 1.02, 5);
          c2.rotateZ(-0.34);
          c2.translate(0.26, 0.48, 0.1);
          const c3 = new THREE.ConeGeometry(0.16, 0.88, 5);
          c3.rotateZ(0.38);
          c3.rotateX(0.22);
          c3.translate(-0.24, 0.42, -0.12);
          return mergeNormalized([c1, c2, c3]);
        }),
        trunkColor: '#6E72B8',
        emissiveCrown: true,
        crownRoughness: 0.2,
        crownMetalness: 0.38,
      };

    case 'coral_tree':
      return {
        trunk: getSharedGeo('fl-coral-trunk', () => {
          const base = new THREE.CylinderGeometry(0.13, 0.22, 0.46, 6);
          base.translate(0, 0.23, 0);
          return mergeNormalized([base]);
        }),
        crown: getSharedGeo('fl-coral-crown', () => {
          const b1 = new THREE.CapsuleGeometry(0.11, 0.52, 4, 6);
          b1.rotateZ(0.42);
          b1.translate(-0.22, 0.68, 0.06);
          const b2 = new THREE.CapsuleGeometry(0.11, 0.58, 4, 6);
          b2.rotateZ(-0.38);
          b2.translate(0.22, 0.74, -0.04);
          const b3 = new THREE.CapsuleGeometry(0.1, 0.44, 4, 6);
          b3.rotateX(0.35);
          b3.translate(0.02, 0.78, 0.18);
          return mergeNormalized([b1, b2, b3]);
        }),
        trunkColor: '#D6A48B',
        emissiveCrown: true,
        crownRoughness: 0.42,
        crownMetalness: 0.08,
      };

    case 'fern_bush':
      return {
        trunk: null,
        crown: getSharedGeo('fl-fern-crown', () => {
          const leaves: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 5; i++) {
            const ang = (i / 5) * Math.PI * 2;
            const leaf = new THREE.ConeGeometry(0.16, 0.64, 4);
            leaf.scale(1.1, 1, 0.35);
            leaf.rotateX(Math.PI * 0.42);
            leaf.translate(0, 0.22, 0.24);
            leaf.rotateY(ang);
            leaves.push(leaf);
          }
          const heart = new THREE.DodecahedronGeometry(0.2, 0);
          heart.translate(0, 0.18, 0);
          leaves.push(heart);
          return mergeNormalized(leaves);
        }),
        trunkColor: '#4A6B3A',
        crownRoughness: 0.68,
        crownMetalness: 0.03,
      };

    case 'bush':
    default:
      return {
        trunk: null,
        crown: getSharedGeo('fl-bush-crown', () => {
          const m1 = new THREE.DodecahedronGeometry(0.34, 0);
          m1.scale(1.18, 0.82, 1.12);
          m1.translate(0, 0.26, 0);
          const m2 = new THREE.DodecahedronGeometry(0.24, 0);
          m2.translate(0.26, 0.18, 0.12);
          const m3 = new THREE.DodecahedronGeometry(0.22, 0);
          m3.translate(-0.24, 0.17, -0.1);
          return mergeNormalized([m1, m2, m3]);
        }),
        trunkColor: '#5C4430',
        crownRoughness: 0.72,
        crownMetalness: 0.03,
      };
  }
}

export function resolveEntityFloraArchetype(
  entity: Pick<PlanetSurfaceEntity, 'speciesType' | 'name' | 'id'>,
  biome: PlanetBiome,
  index: number,
): FloraArchetype {
  if (
    entity.speciesType &&
    FLORA_ARCHETYPES.includes(entity.speciesType as FloraArchetype)
  ) {
    return entity.speciesType as FloraArchetype;
  }
  // Мягкая миграция старых сохранений без speciesType у флоры по названию/биому
  const lower = (entity.name || '').toLowerCase();
  if (lower.includes('ель') || lower.includes('хвой') || lower.includes('сосн')) return 'pine';
  if (lower.includes('пальм')) return 'palm';
  if (lower.includes('куст') || lower.includes('лишайн') || lower.includes('мох')) return 'bush';
  if (lower.includes('папорот') || lower.includes('кельп') || lower.includes('лиан')) return 'fern_bush';
  if (lower.includes('крист') || lower.includes('кварц') || lower.includes('шпиль')) return 'crystal_spire';
  if (lower.includes('корал') || lower.includes('риф')) return 'coral_tree';
  if (lower.includes('гриб') || lower.includes('спор') || lower.includes('кактус') || lower.includes('агав')) return 'bio_tree';
  return pickInteractiveFloraSpec(biome, index).archetype;
}

// ============================================================================
// Вспомогательные scratch-объекты (ZERO GC)
// ============================================================================

const _up = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _norm = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _col = new THREE.Color();

function composeSurfaceMatrix(
  nx: number,
  ny: number,
  nz: number,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
  yaw: number,
  outMat: THREE.Matrix4,
): void {
  _norm.set(nx, ny, nz).normalize();
  _pos.copy(_norm).multiplyScalar(radius);
  _quat.setFromUnitVectors(_up, _norm);
  _yawQuat.setFromAxisAngle(_up, yaw);
  _quat.multiply(_yawQuat);
  _scale.set(sx, sy, sz);
  outMat.compose(_pos, _quat, _scale);
}

// ============================================================================
// 1. Отдельный полупрозрачный слой воды (океаны, озёра и реки)
// ============================================================================

export class PlanetWaterLayer {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshPhongMaterial;
  private readonly baseRadius: number;
  private currentWaterRadius: number;
  private targetWaterRadius: number;
  private currentOpacity: number;
  private targetOpacity: number;

  constructor(planet: PlanetTerrainParams, baseRadius: number, segW = 56, segH = 38) {
    this.baseRadius = baseRadius;
    const climate = computePlanetClimateFactors(planet);
    this.currentWaterRadius = getPlanetWaterRadius(baseRadius, climate.waterPresence);
    this.targetWaterRadius = this.currentWaterRadius;
    this.currentOpacity = climate.waterPresence > 0.06 ? 0.34 + climate.waterPresence * 0.28 : 0;
    this.targetOpacity = this.currentOpacity;

    const geo = new THREE.SphereGeometry(1, segW, segH);
    this.material = new THREE.MeshPhongMaterial({
      color: this.computeWaterColor(planet, climate.coldFactor, climate.heatFactor),
      emissive: new THREE.Color('#052B44'),
      emissiveIntensity: 0.24,
      specular: new THREE.Color('#C4F4FF'),
      shininess: 96,
      transparent: true,
      opacity: this.currentOpacity,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 2;
    this.mesh.scale.setScalar(this.currentWaterRadius);
    this.mesh.visible = climate.waterPresence > 0.06;
  }

  private computeWaterColor(
    planet: PlanetTerrainParams,
    coldFactor: number,
    heatFactor: number,
  ): THREE.Color {
    if (planet.isHomeworld) {
      return new THREE.Color('#0E8CB8');
    }
    if (planet.biome === 'ocean') {
      return new THREE.Color('#0B79A8');
    }
    if (planet.biome === 'toxic' && planet.tScore < 2) {
      return new THREE.Color('#4B8C32');
    }
    if (planet.biome === 'crystal' && planet.tScore < 2) {
      return new THREE.Color('#354EB8');
    }
    const base = new THREE.Color('#107CA8');
    if (coldFactor > 0.2) base.lerp(new THREE.Color('#66B8DF'), coldFactor * 0.6);
    if (heatFactor > 0.2) base.lerp(new THREE.Color('#237A8E'), heatFactor * 0.35);
    return base;
  }

  public syncClimate(planet: PlanetTerrainParams, immediate = false): void {
    const climate = computePlanetClimateFactors(planet);
    this.targetWaterRadius = getPlanetWaterRadius(this.baseRadius, climate.waterPresence);
    this.targetOpacity =
      climate.waterPresence > 0.06
        ? Math.min(0.64, 0.28 + climate.waterPresence * 0.34)
        : 0;
    const targetCol = this.computeWaterColor(planet, climate.coldFactor, climate.heatFactor);
    if (immediate) {
      this.currentWaterRadius = this.targetWaterRadius;
      this.currentOpacity = this.targetOpacity;
      this.material.color.copy(targetCol);
      this.material.opacity = this.currentOpacity;
      this.mesh.scale.setScalar(this.currentWaterRadius);
      this.mesh.visible = this.currentOpacity > 0.03;
    } else {
      this.material.color.lerp(targetCol, 0.22);
    }
  }

  public tick(dt: number, elapsed: number): void {
    const k = 1 - Math.exp(-4.5 * dt);
    this.currentWaterRadius += (this.targetWaterRadius - this.currentWaterRadius) * k;
    this.currentOpacity += (this.targetOpacity - this.currentOpacity) * k;
    const visible = this.currentOpacity > 0.03;
    this.mesh.visible = visible;
    if (visible) {
      // Очень мягкое дыхание прилива/блика (без лишней нагрузки)
      const tide = Math.sin(elapsed * 0.85) * 0.008;
      this.mesh.scale.setScalar(this.currentWaterRadius + tide);
      this.material.opacity = this.currentOpacity;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

// ============================================================================
// 2. Фоновый 3D-ландшафт (горы, скалы, кратеры/вулканы, фоновые рощи)
//    НЕ участвует в рейкасте луча захвата [2]
// ============================================================================

interface BgFloraBucket {
  archetype: FloraArchetype;
  instances: BackgroundFloraInstance[];
  trunkMesh: THREE.InstancedMesh | null;
  crownMesh: THREE.InstancedMesh;
}

export class PlanetBackgroundLandscape {
  public readonly group = new THREE.Group();
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly floraBuckets: BgFloraBucket[] = [];
  private lastGrowthFactor = -1;

  constructor(
    planet: PlanetData,
    baseRadius: number,
  ) {
    this.group.name = 'planet-background-landscape';

    // Собираем нормали баз/колоний/сущностей, чтобы горы и фоновые рощи их не перекрывали
    const avoidNormals: Array<[number, number, number]> = [];
    for (const poi of planet.pois) {
      avoidNormals.push(latLonToNormal(poi.lat, poi.lon));
    }
    for (const ent of planet.surfaceEntities) {
      if (ent.kind === 'turret' || ent.kind === 'relic') {
        avoidNormals.push(latLonToNormal(ent.lat, ent.lon));
      }
    }

    const params: PlanetTerrainParams = {
      seed: planet.seed,
      biome: planet.biome,
      tScore: planet.tScore,
      temperature: planet.temperature,
      atmosphere: planet.atmosphere,
      isHomeworld: planet.isHomeworld,
      sizeClass: planet.sizeClass,
    };

    const plan = generateBackgroundLandscape(params, baseRadius, avoidNormals);

    // 1. Горы, вулканы, кратеры, скалы через InstancedMesh
    const mountainList = plan.mountains.filter((m) => m.kind === 'mountain');
    const snowMountains = mountainList.filter((m) => m.snowCap);
    const volcanoList = plan.mountains.filter((m) => m.kind === 'volcano');
    const craterList = plan.mountains.filter((m) => m.kind === 'crater');
    const rockList = plan.mountains.filter((m) => m.kind === 'rock');

    if (mountainList.length > 0) {
      const mMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      });
      this.ownedMaterials.push(mMat);
      const im = new THREE.InstancedMesh(getMountainBodyGeo(), mMat, mountainList.length);
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      for (let i = 0; i < mountainList.length; i++) {
        const m = mountainList[i];
        composeSurfaceMatrix(m.nx, m.ny, m.nz, m.surfaceRadius, m.scaleX, m.scaleY, m.scaleZ, m.yaw, _mat);
        im.setMatrixAt(i, _mat);
        _col.set(m.colorHex);
        const tint = 0.88 + ((i * 37) % 100) / 400;
        _col.multiplyScalar(tint);
        im.setColorAt(i, _col);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.group.add(im);
    }

    if (snowMountains.length > 0) {
      const snowMat = new THREE.MeshStandardMaterial({
        color: '#ECF6FF',
        roughness: 0.62,
        metalness: 0.04,
        flatShading: true,
      });
      this.ownedMaterials.push(snowMat);
      const im = new THREE.InstancedMesh(getMountainSnowGeo(), snowMat, snowMountains.length);
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      for (let i = 0; i < snowMountains.length; i++) {
        const m = snowMountains[i];
        composeSurfaceMatrix(m.nx, m.ny, m.nz, m.surfaceRadius, m.scaleX, m.scaleY, m.scaleZ, m.yaw, _mat);
        im.setMatrixAt(i, _mat);
      }
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }

    if (volcanoList.length > 0) {
      const vMat = new THREE.MeshStandardMaterial({
        color: '#3B2825',
        roughness: 0.9,
        metalness: 0.06,
        flatShading: true,
      });
      const lavaMat = new THREE.MeshBasicMaterial({ color: '#FF6B24' });
      this.ownedMaterials.push(vMat, lavaMat);
      const bodyIm = new THREE.InstancedMesh(getVolcanoBodyGeo(), vMat, volcanoList.length);
      const lavaIm = new THREE.InstancedMesh(getVolcanoLavaGeo(), lavaMat, volcanoList.length);
      bodyIm.castShadow = false;
      bodyIm.receiveShadow = false;
      bodyIm.frustumCulled = false;
      lavaIm.castShadow = false;
      lavaIm.receiveShadow = false;
      lavaIm.frustumCulled = false;
      for (let i = 0; i < volcanoList.length; i++) {
        const v = volcanoList[i];
        composeSurfaceMatrix(v.nx, v.ny, v.nz, v.surfaceRadius, v.scaleX, v.scaleY, v.scaleZ, v.yaw, _mat);
        bodyIm.setMatrixAt(i, _mat);
        lavaIm.setMatrixAt(i, _mat);
      }
      bodyIm.instanceMatrix.needsUpdate = true;
      lavaIm.instanceMatrix.needsUpdate = true;
      this.group.add(bodyIm, lavaIm);
    }

    if (craterList.length > 0) {
      const cMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.02,
        flatShading: true,
      });
      this.ownedMaterials.push(cMat);
      const im = new THREE.InstancedMesh(getCraterRimGeo(), cMat, craterList.length);
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      for (let i = 0; i < craterList.length; i++) {
        const c = craterList[i];
        composeSurfaceMatrix(c.nx, c.ny, c.nz, c.surfaceRadius, c.scaleX, c.scaleY, c.scaleZ, c.yaw, _mat);
        im.setMatrixAt(i, _mat);
        _col.set(c.colorHex);
        im.setColorAt(i, _col);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.group.add(im);
    }

    if (rockList.length > 0) {
      const rMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.05,
        flatShading: true,
      });
      this.ownedMaterials.push(rMat);
      const im = new THREE.InstancedMesh(getRockGeo(), rMat, rockList.length);
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      for (let i = 0; i < rockList.length; i++) {
        const r = rockList[i];
        composeSurfaceMatrix(r.nx, r.ny, r.nz, r.surfaceRadius, r.scaleX, r.scaleY, r.scaleZ, r.yaw, _mat);
        im.setMatrixAt(i, _mat);
        _col.set(r.colorHex);
        im.setColorAt(i, _col);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.group.add(im);
    }

    // 2. Фоновые рощи (группировка по архетипам через InstancedMesh)
    const byArchetype = new Map<FloraArchetype, BackgroundFloraInstance[]>();
    for (const item of plan.flora) {
      const arr = byArchetype.get(item.archetype);
      if (arr) arr.push(item);
      else byArchetype.set(item.archetype, [item]);
    }

    for (const [archetype, list] of byArchetype.entries()) {
      const pair = getFloraGeoPair(archetype);
      let trunkMesh: THREE.InstancedMesh | null = null;
      if (pair.trunk) {
        const tMat = new THREE.MeshStandardMaterial({
          color: pair.trunkColor,
          roughness: 0.88,
          metalness: 0.02,
        });
        this.ownedMaterials.push(tMat);
        trunkMesh = new THREE.InstancedMesh(pair.trunk, tMat, list.length);
        trunkMesh.castShadow = false;
        trunkMesh.receiveShadow = false;
        trunkMesh.frustumCulled = false;
        this.group.add(trunkMesh);
      }

      const cMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: pair.emissiveCrown ? new THREE.Color('#1B6D6A') : new THREE.Color('#000000'),
        emissiveIntensity: pair.emissiveCrown ? 0.34 : 0,
        roughness: pair.crownRoughness,
        metalness: pair.crownMetalness,
        flatShading: archetype === 'crystal_spire' || archetype === 'broadleaf',
      });
      this.ownedMaterials.push(cMat);
      const crownMesh = new THREE.InstancedMesh(pair.crown, cMat, list.length);
      crownMesh.castShadow = false;
      crownMesh.receiveShadow = false;
      crownMesh.frustumCulled = false;

      for (let i = 0; i < list.length; i++) {
        _col.set(list[i].colorHex);
        const shade = 0.86 + ((i * 53) % 100) / 360;
        _col.multiplyScalar(shade);
        crownMesh.setColorAt(i, _col);
      }
      if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
      this.group.add(crownMesh);

      this.floraBuckets.push({
        archetype,
        instances: list,
        trunkMesh,
        crownMesh,
      });
    }

    // Применяем стартовую степень озеленения (T0 = 0 на мёртвых планетах, T3 = 1 на цветущих)
    this.updateFloraGrowth(params);
  }

  /**
   * Плавно обновляет видимость/рост фоновых 3D-рощ при терраформировании (T0 → T3 и .5 фазы).
   */
  public updateFloraGrowth(params: PlanetTerrainParams): void {
    const climate = computePlanetClimateFactors(params);
    // На T0 без жизни фоновых деревьев почти нет (кроме кристаллов/океана); с ростом T1..T3 рощи оживают!
    const rawGrowth = params.isHomeworld
      ? 1.0
      : params.biome === 'crystal' || params.biome === 'ocean'
        ? Math.max(0.32, climate.lushLiveFactor)
        : params.tScore === 0
          ? Math.max(0, (climate.lushLiveFactor - 0.35) * 1.1)
          : Math.min(1, 0.32 + climate.lushLiveFactor * 0.72);

    const quantized = Math.round(rawGrowth * 20) / 20;
    if (quantized === this.lastGrowthFactor) return;
    this.lastGrowthFactor = quantized;

    for (const bucket of this.floraBuckets) {
      let visibleCount = 0;
      for (let i = 0; i < bucket.instances.length; i++) {
        const inst = bucket.instances[i];
        const grow = Math.max(0, Math.min(1, (rawGrowth - inst.appearThreshold) / 0.25));
        const s = grow > 0.02 ? inst.scale * (0.35 + grow * 0.65) : 0;
        if (s > 0) visibleCount += 1;
        composeSurfaceMatrix(
          inst.nx,
          inst.ny,
          inst.nz,
          inst.surfaceRadius,
          s,
          s,
          s,
          inst.yaw,
          _mat,
        );
        bucket.crownMesh.setMatrixAt(i, _mat);
        bucket.trunkMesh?.setMatrixAt(i, _mat);
      }
      bucket.crownMesh.visible = visibleCount > 0;
      bucket.crownMesh.instanceMatrix.needsUpdate = true;
      if (bucket.trunkMesh) {
        bucket.trunkMesh.visible = visibleCount > 0;
        bucket.trunkMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    for (const ch of [...this.group.children]) {
      this.group.remove(ch);
      // Геометрии общие (shared), поэтому не вызываем geometry.dispose()
      if ((ch as THREE.InstancedMesh).isInstancedMesh) {
        (ch as THREE.InstancedMesh).dispose();
      }
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
  }
}

// ============================================================================
// 3. Батчинг интерактивной 3D-флоры (до 120+ захватываемых/высаживаемых деревьев и кустов!)
// ============================================================================

export class InteractiveFloraBatcher {
  public readonly group = new THREE.Group();
  private readonly ownedMaterials: THREE.Material[] = [];

  constructor() {
    this.group.name = 'interactive-flora-batcher';
  }

  public rebuild(planet: PlanetData, baseRadius: number, propScale: number): void {
    this.clear();

    const activeFlora = planet.surfaceEntities.filter((e) => !e.collected && e.kind === 'flora');
    if (activeFlora.length === 0) return;

    const params: PlanetTerrainParams = {
      seed: planet.seed,
      biome: planet.biome,
      tScore: planet.tScore,
      temperature: planet.temperature,
      atmosphere: planet.atmosphere,
      isHomeworld: planet.isHomeworld,
      sizeClass: planet.sizeClass,
    };
    const climate = computePlanetClimateFactors(params);

    const buckets = new Map<
      FloraArchetype,
      Array<{
        ent: PlanetSurfaceEntity;
        nx: number;
        ny: number;
        nz: number;
        surfaceRadius: number;
        scale: number;
        yaw: number;
      }>
    >();

    for (let idx = 0; idx < activeFlora.length; idx++) {
      const ent = activeFlora[idx];
      const archetype = resolveEntityFloraArchetype(ent, planet.biome, idx);
      const [nx, ny, nz] = latLonToNormal(ent.lat, ent.lon);
      const sample = samplePlanetTerrain(nx, ny, nz, params, climate);
      const surfaceRadius = getPlanetSurfaceRadius(baseRadius, sample, true) - 0.05;
      const scale = propScale * (ent.sizeScale ?? 1.0);
      // Детерминированный поворот вокруг оси по id
      let hash = idx * 31;
      for (let c = 0; c < ent.id.length; c++) {
        hash = (hash * 31 + ent.id.charCodeAt(c)) | 0;
      }
      const yaw = ((hash >>> 0) % 628) / 100;

      const list = buckets.get(archetype);
      const entry = { ent, nx, ny, nz, surfaceRadius, scale, yaw };
      if (list) list.push(entry);
      else buckets.set(archetype, [entry]);
    }

    for (const [archetype, list] of buckets.entries()) {
      const pair = getFloraGeoPair(archetype);
      let trunkMesh: THREE.InstancedMesh | null = null;
      if (pair.trunk) {
        const tMat = new THREE.MeshStandardMaterial({
          color: pair.trunkColor,
          roughness: 0.85,
          metalness: 0.04,
        });
        this.ownedMaterials.push(tMat);
        trunkMesh = new THREE.InstancedMesh(pair.trunk, tMat, list.length);
        trunkMesh.castShadow = false;
        trunkMesh.receiveShadow = false;
        trunkMesh.frustumCulled = false;
      }

      const cMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: pair.emissiveCrown ? new THREE.Color('#227E8C') : new THREE.Color('#000000'),
        emissiveIntensity: pair.emissiveCrown ? 0.36 : 0,
        roughness: pair.crownRoughness,
        metalness: pair.crownMetalness,
        flatShading: archetype === 'crystal_spire' || archetype === 'broadleaf',
      });
      this.ownedMaterials.push(cMat);
      const crownMesh = new THREE.InstancedMesh(pair.crown, cMat, list.length);
      crownMesh.castShadow = false;
      crownMesh.receiveShadow = false;
      crownMesh.frustumCulled = false;

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        composeSurfaceMatrix(
          item.nx,
          item.ny,
          item.nz,
          item.surfaceRadius,
          item.scale,
          item.scale,
          item.scale,
          item.yaw,
          _mat,
        );
        crownMesh.setMatrixAt(i, _mat);
        trunkMesh?.setMatrixAt(i, _mat);
        _col.set(item.ent.color || '#54B878');
        crownMesh.setColorAt(i, _col);
      }

      crownMesh.instanceMatrix.needsUpdate = true;
      if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
      if (trunkMesh) {
        trunkMesh.instanceMatrix.needsUpdate = true;
        this.group.add(trunkMesh);
      }
      this.group.add(crownMesh);
    }
  }

  public clear(): void {
    for (const ch of [...this.group.children]) {
      this.group.remove(ch);
      if ((ch as THREE.InstancedMesh).isInstancedMesh) {
        (ch as THREE.InstancedMesh).dispose();
      }
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
  }

  public dispose(): void {
    this.clear();
  }
}
