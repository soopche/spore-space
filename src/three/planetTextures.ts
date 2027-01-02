import * as THREE from 'three';
import { PlanetBiome, PlanetData } from '../core/spaceContract';
import { BIOME_META, mulberry32 } from '../core/galaxyGenerator';
import {
  computePlanetClimateFactors,
  getPlanetSurfaceRadius,
  samplePlanetTerrain,
  type PlanetTerrainParams,
} from '../core/planetTerrain';

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function lerpColorHex(hexA: string, hexB: string, t: number): Rgb {
  return mixRgb(hexToRgb(hexA), hexToRgb(hexB), t);
}

function fastPixelHash(x: number, y: number, seed: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Генерирует чёткую процедурную equirectangular CanvasTexture планеты (до 1024×512),
 * математически синхронизированную 1-в-1 с 3D-рельефом сферы (`samplePlanetTerrain`).
 * Включает:
 *  - Контрастные биомы, глубокие океаны, бирюзовое мелководье, тонкую пену прибоя и песчаный берег;
 *  - Извилистые реки на суше при T1–T3;
 *  - Скальные пояса с псевдо-рельефной светотенью (hillshading), снежные пики и полярные шапки;
 *  - Чёткие кратеры и раскалённые лавовые трещины на T0 и вулканических мирах.
 */
export function createPlanetCanvasTexture(
  planet: Pick<PlanetData, 'seed' | 'biome' | 'tScore' | 'temperature' | 'atmosphere'> & {
    isHomeworld?: boolean;
    sizeClass?: PlanetData['sizeClass'];
  },
  width = 1024,
  height = 512,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;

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
  const meta = BIOME_META[planet.biome as PlanetBiome];
  const lushMeta = BIOME_META.lush;
  const isHome = Boolean(planet.isHomeworld);

  // Палитра с повышенной чёткостью, насыщенностью и природным контрастом
  let deepOceanRgb: Rgb = isHome
    ? [10, 74, 126]
    : lerpColorHex(meta.oceanColor, '#0E5D92', climate.lushLiveFactor * 0.85);
  let shallowOceanRgb: Rgb = isHome
    ? [24, 166, 194]
    : lerpColorHex(meta.oceanColor, '#22B6C4', Math.max(0.35, climate.lushLiveFactor));
  let landLowRgb: Rgb = isHome
    ? [62, 168, 86]
    : lerpColorHex(meta.landLow, '#46B26B', climate.lushLiveFactor);
  let landMidRgb: Rgb = isHome
    ? [42, 128, 68]
    : lerpColorHex(meta.landHigh, '#2F824D', climate.lushLiveFactor);
  let rockRgb: Rgb = isHome
    ? [104, 108, 106]
    : lerpColorHex(meta.mountainColor, '#6D7678', climate.lushLiveFactor * 0.45);
  let beachRgb: Rgb = isHome ? [228, 202, 140] : [220, 192, 132];

  if (!isHome) {
    if (climate.coldFactor > 0.01) {
      deepOceanRgb = mixRgb(deepOceanRgb, [36, 98, 142], climate.coldFactor * 0.72);
      shallowOceanRgb = mixRgb(shallowOceanRgb, [138, 204, 232], climate.coldFactor * 0.75);
      landLowRgb = mixRgb(landLowRgb, [186, 216, 234], climate.coldFactor * 0.72);
      landMidRgb = mixRgb(landMidRgb, [216, 234, 246], climate.coldFactor * 0.78);
      rockRgb = mixRgb(rockRgb, [142, 168, 188], climate.coldFactor * 0.7);
      beachRgb = mixRgb(beachRgb, [214, 234, 246], climate.coldFactor * 0.75);
    }
    if (climate.heatFactor > 0.01) {
      deepOceanRgb = mixRgb(deepOceanRgb, [120, 44, 24], climate.heatFactor * 0.8);
      shallowOceanRgb = mixRgb(shallowOceanRgb, [196, 86, 36], climate.heatFactor * 0.82);
      landLowRgb = mixRgb(landLowRgb, [184, 108, 56], climate.heatFactor * 0.72);
      landMidRgb = mixRgb(landMidRgb, [132, 64, 40], climate.heatFactor * 0.76);
      rockRgb = mixRgb(rockRgb, [64, 38, 34], climate.heatFactor * 0.72);
      beachRgb = mixRgb(beachRgb, [192, 124, 68], climate.heatFactor * 0.65);
    }
    if (climate.vacuumFactor > 0.01) {
      deepOceanRgb = mixRgb(deepOceanRgb, [66, 62, 60], climate.vacuumFactor * 0.85);
      shallowOceanRgb = mixRgb(shallowOceanRgb, [94, 88, 84], climate.vacuumFactor * 0.85);
      landLowRgb = mixRgb(landLowRgb, [128, 118, 110], climate.vacuumFactor * 0.62);
      landMidRgb = mixRgb(landMidRgb, [104, 96, 92], climate.vacuumFactor * 0.6);
      beachRgb = mixRgb(beachRgb, [132, 122, 114], climate.vacuumFactor * 0.78);
    }
    if (climate.denseAtmoFactor > 0.01 && climate.heatFactor < 0.5) {
      shallowOceanRgb = mixRgb(shallowOceanRgb, [42, 178, 204], climate.denseAtmoFactor * 0.45);
      landLowRgb = mixRgb(landLowRgb, [72, 164, 126], climate.denseAtmoFactor * 0.25);
    }
  }

  // Предвычисляем sin/cos для колонок (phi) и строк (theta) для высокой скорости (1024×512 за ~35мс)
  const cosPhi = new Float32Array(width);
  const sinPhi = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const phi = ((x + 0.5) / width) * Math.PI * 2;
    cosPhi[x] = Math.cos(phi);
    sinPhi[x] = Math.sin(phi);
  }

  const prevHeights = new Float32Array(width);
  const currHeights = new Float32Array(width);
  const seed = planet.seed | 0;

  for (let y = 0; y < height; y++) {
    const theta = ((y + 0.5) / height) * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    const ny = cosTheta;

    for (let x = 0; x < width; x++) {
      // Точное соответствие UV -> нормали Three.js SphereGeometry
      const nx = -cosPhi[x] * sinTheta;
      const nz = sinPhi[x] * sinTheta;

      const s = samplePlanetTerrain(nx, ny, nz, params, climate);
      currHeights[x] = s.height;

      // Псевдо-рельефная светотень (hillshade) для чётких хребтов, кратеров и берегов!
      const hLeft = x > 0 ? currHeights[x - 1] : s.height;
      const hUp = y > 0 ? prevHeights[x] : s.height;
      const slope = (s.height - hLeft) * 22 + (s.height - hUp) * 16;
      const hillShade = Math.max(0.7, Math.min(1.28, 1.0 + slope * 0.78));
      const microGrain = (fastPixelHash(x, y, seed) - 0.5) * 0.068;

      let rgb: Rgb;

      if (s.isPolarIce) {
        const snowShade = Math.max(0.86, Math.min(1.06, 0.96 + s.ridgeHeight * 0.1 + microGrain));
        rgb = [
          Math.min(255, Math.round(234 * snowShade)),
          Math.min(255, Math.round(246 * snowShade)),
          Math.min(255, Math.round(255 * snowShade)),
        ];
      } else if (s.isUnderwater) {
        if (s.riverFactor > 0.34) {
          // Извилистая река с глубоким бирюзово-сапфировым руслом
          const riverT = Math.min(1, (s.riverFactor - 0.34) * 2.2);
          rgb = mixRgb(shallowOceanRgb, deepOceanRgb, 0.42 + riverT * 0.35);
        } else {
          // Океан/озеро: глубина -> бирюзовое мелководье -> тонкая белая кромка пены у берега
          const distToShore = s.seaLevel - s.rawElevation;
          if (distToShore < 0.009 && climate.waterPresence > 0.35) {
            // Тонкая светлая прибойная пена вдоль береговой линии
            const foamK = 1 - distToShore / 0.009;
            rgb = mixRgb(shallowOceanRgb, [224, 246, 250], foamK * 0.55);
          } else if (distToShore < 0.06) {
            const shallowK = distToShore / 0.06;
            rgb = mixRgb(shallowOceanRgb, deepOceanRgb, shallowK * 0.72);
          } else {
            const deepK = Math.min(1, (distToShore - 0.06) / Math.max(0.08, s.seaLevel));
            rgb = mixRgb(deepOceanRgb, [6, 36, 68], deepK * 0.52);
          }
        }
      } else if (climate.waterPresence <= 0.08 && s.rawElevation < s.seaLevel) {
        // Сухая T0-планета: впадины, кратерные моря или раскалённые лавовые разломы (БЕЗ синей воды!)
        if (climate.magmaFactor > 0.14 || planet.biome === 'volcanic') {
          const lavaDepth = Math.min(1, (s.seaLevel - s.rawElevation) * 4.8);
          const lavaBoost = Math.max(climate.magmaFactor, planet.biome === 'volcanic' ? 0.62 : 0);
          const basalt: Rgb = [52, 34, 30];
          const magma: Rgb = [255, 118, 28];
          const core: Rgb = [255, 224, 96];
          rgb =
            lavaDepth > 0.55
              ? mixRgb(magma, core, (lavaDepth - 0.55) * 1.8 * lavaBoost)
              : mixRgb(basalt, magma, lavaDepth * 1.6 * lavaBoost);
        } else {
          // Сухое каменистое русло / пыльный каньон
          const dryFloor = mixRgb(rockRgb, landMidRgb, 0.35);
          const shade = (0.76 + (s.rawElevation / Math.max(0.05, s.seaLevel)) * 0.24) * hillShade;
          rgb = [
            Math.min(255, Math.max(0, Math.round(dryFloor[0] * shade))),
            Math.min(255, Math.max(0, Math.round(dryFloor[1] * shade))),
            Math.min(255, Math.max(0, Math.round(dryFloor[2] * shade))),
          ];
        }
      } else if (s.isBeach) {
        // Песчаный пляж или влажная кромка реки
        const beachTone =
          s.riverFactor > 0.12
            ? mixRgb(landLowRgb, beachRgb, 0.45)
            : beachRgb;
        const shade = (0.95 + microGrain) * (0.94 + (hillShade - 1) * 0.3);
        rgb = [
          Math.min(255, Math.max(0, Math.round(beachTone[0] * shade))),
          Math.min(255, Math.max(0, Math.round(beachTone[1] * shade))),
          Math.min(255, Math.max(0, Math.round(beachTone[2] * shade))),
        ];
      } else if (s.isMountain) {
        // Горные скальные пояса и заснеженные вершины
        const mT = Math.min(1, Math.max(0, (s.height - 0.3) / 0.45));
        let mCol = mixRgb(landMidRgb, rockRgb, Math.min(1, 0.45 + mT * 0.75));
        // Снежные шапки на высоких вершинах
        const snowLine = isHome ? 0.56 : climate.coldFactor > 0.3 ? 0.32 : 0.62;
        if (s.height > snowLine && climate.heatFactor < 0.35 && planet.biome !== 'volcanic') {
          const snowK = Math.min(1, (s.height - snowLine) / 0.18);
          mCol = mixRgb(mCol, [238, 246, 252], snowK * 0.92);
        } else if (planet.biome === 'volcanic' && s.ridgeHeight > 0.62) {
          mCol = mixRgb(mCol, [235, 92, 32], (s.ridgeHeight - 0.62) * 1.4);
        }
        const shade = hillShade + microGrain;
        rgb = [
          Math.min(255, Math.max(0, Math.round(mCol[0] * shade))),
          Math.min(255, Math.max(0, Math.round(mCol[1] * shade))),
          Math.min(255, Math.max(0, Math.round(mCol[2] * shade))),
        ];
      } else {
        // Равнины, зелёные долины, холмы и кратеры
        const landSpan = Math.max(0.08, 0.69 - s.seaLevel);
        const t = Math.min(1, Math.max(0, (s.rawElevation - s.seaLevel) / landSpan));
        let landCol = mixRgb(landLowRgb, landMidRgb, t);

        // В долине Акватерры добавляем живые солнечные луговые оттенки с тонкой текстурой травы
        if (isHome && s.isHomeClearing) {
          landCol = mixRgb(landCol, [84, 178, 92], 0.34);
        }
        // Затемняем дно кратеров и подсвечиваем их вал
        if (s.craterDepth > 0.02) {
          landCol = mixRgb(landCol, rockRgb, Math.min(0.85, s.craterDepth * 0.95));
        }

        const shade = (0.94 + (hillShade - 1) * 0.68) + microGrain;
        rgb = [
          Math.min(255, Math.max(0, Math.round(landCol[0] * shade))),
          Math.min(255, Math.max(0, Math.round(landCol[1] * shade))),
          Math.min(255, Math.max(0, Math.round(landCol[2] * shade))),
        ];
      }

      const idx = (y * width + x) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }

    prevHeights.set(currHeights);
  }

  ctx.putImageData(imgData, 0, 0);

  // Лёгкие полупрозрачные облака зависят от атмосферы (на Акватерре — деликатные, не перекрывают ландшафт)
  const atmoCloudFactor = Math.max(0, Math.min(1, (planet.atmosphere + 0.55) / 1.45));
  if (atmoCloudFactor > 0.14 || planet.tScore >= 1) {
    const rng = mulberry32(planet.seed + 551);
    const cloudCount = isHome
      ? 14
      : Math.round(6 + atmoCloudFactor * 20 + planet.tScore * 2);
    const cloudAlpha = isHome
      ? 0.14
      : Math.min(0.32, 0.05 + atmoCloudFactor * 0.2 + planet.tScore * 0.02);
    const cloudColor =
      climate.heatFactor > 0.45
        ? `rgba(255, 214, 176, ${cloudAlpha.toFixed(3)})`
        : climate.coldFactor > 0.45
          ? `rgba(220, 244, 255, ${cloudAlpha.toFixed(3)})`
          : `rgba(248, 253, 255, ${cloudAlpha.toFixed(3)})`;
    ctx.fillStyle = cloudColor;
    const scaleW = width / 512;
    const scaleH = height / 256;
    for (let i = 0; i < cloudCount; i++) {
      const cx = rng() * width;
      const cy = (24 + rng() * 208) * scaleH;
      const rx = (10 + rng() * (16 + atmoCloudFactor * 20)) * scaleW;
      const ry = (3 + rng() * (4.5 + atmoCloudFactor * 6)) * scaleH;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

let cachedMicroBump: THREE.CanvasTexture | null = null;

/**
 * Бесшовная тайловая микро-текстура рельефа (bumpMap) 256×256:
 * придаёт чёткую травянистую/каменистую фактуру поверхности вблизи при 60 FPS.
 */
export function createSurfaceMicroBumpTexture(): THREE.CanvasTexture {
  if (cachedMicroBump) return cachedMicroBump;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Бесшовный периодический шум (wrap-safe)
  const samplePeriodic = (x: number, y: number, period: number, seed: number): number => {
    const fx = (x / size) * period;
    const fy = (y / size) * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const ix0 = ((ix % period) + period) % period;
    const iy0 = ((iy % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;
    const a = fastPixelHash(ix0, iy0, seed);
    const b = fastPixelHash(ix1, iy0, seed);
    const c = fastPixelHash(ix0, iy1, seed);
    const e = fastPixelHash(ix1, iy1, seed);
    const x0 = a + (b - a) * ux;
    const x1 = c + (e - c) * ux;
    return x0 + (x1 - x0) * uy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = samplePeriodic(x, y, 8, 101);
      const n2 = samplePeriodic(x, y, 16, 211);
      const n3 = samplePeriodic(x, y, 32, 307);
      const n4 = fastPixelHash(x, y, 409);
      const v = Math.round((n1 * 0.42 + n2 * 0.3 + n3 * 0.18 + n4 * 0.1) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 14);
  tex.needsUpdate = true;
  cachedMicroBump = tex;
  return tex;
}

/**
 * Создаёт сферу планеты с настоящим 3D-рельефом вершин (впадины океанов/озёр/рек,
 * возвышенности материков, горные хребты и кратеры) — строго синхронизированную с текстурой!
 */
export function createDisplacedPlanetGeometry(
  planet: PlanetTerrainParams,
  baseRadius: number,
  segW = 72,
  segH = 48,
): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(baseRadius, segW, segH);
  updatePlanetGeometryRelief(geo, planet, baseRadius);
  return geo;
}

/**
 * Обновляет вершинный рельеф существующей сферы планеты на месте (без переаллокации буферов)
 * при плавном терраформировании T0 → T3.
 */
export function updatePlanetGeometryRelief(
  geo: THREE.SphereGeometry,
  planet: PlanetTerrainParams,
  baseRadius: number,
): void {
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const count = posAttr.count;
  const climate = computePlanetClimateFactors(planet);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    const sample = samplePlanetTerrain(nx, ny, nz, planet, climate);
    const r = getPlanetSurfaceRadius(baseRadius, sample, false);
    posAttr.setXYZ(i, nx * r, ny * r, nz * r);
  }

  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/**
 * Переводит сферические координаты (lat, lon) в 3D-точку на поверхности сферы радиуса R.
 */
export function latLonToVector3(
  lat: number,
  lon: number,
  radius: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const cosLat = Math.cos(lat);
  out.set(
    radius * cosLat * Math.cos(lon),
    radius * Math.sin(lat),
    radius * cosLat * Math.sin(lon),
  );
  return out;
}

/**
 * Ориентирует объект локальной осью +Y наружу по нормали сферы в данной точке.
 */
export function alignObjectToSphereNormal(obj: THREE.Object3D, surfacePoint: THREE.Vector3): void {
  const up = surfacePoint.clone().normalize();
  obj.position.copy(surfacePoint);
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
}
