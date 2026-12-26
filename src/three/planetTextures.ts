import * as THREE from 'three';
import { PlanetBiome, PlanetData } from '../core/spaceContract';
import { BIOME_META, mulberry32 } from '../core/galaxyGenerator';

function lerpColorHex(hexA: string, hexB: string, t: number): [number, number, number] {
  const a = parseInt(hexA.replace('#', ''), 16);
  const b = parseInt(hexB.replace('#', ''), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(ar + (br - ar) * k),
    Math.round(ag + (bg - ag) * k),
    Math.round(ab + (bb - ab) * k),
  ];
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n =
    (Math.imul(ix | 0, 374761393) +
      Math.imul(iy | 0, 668265263) +
      Math.imul(seed | 0, 1442695041)) |
    0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, periodX: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = iy;
  const y1 = iy + 1;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}

function fbm(u: number, v: number, seed: number): number {
  let val = 0;
  let amp = 0.52;
  let freqX = 6;
  let freqY = 3;
  for (let o = 0; o < 4; o++) {
    val += amp * smoothNoise(u * freqX, v * freqY, freqX, seed + o * 97);
    freqX *= 2;
    freqY *= 2;
    amp *= 0.48;
  }
  return val;
}

/**
 * Генерирует процедурную equirectangular CanvasTexture планеты.
 * При повышении tScore (T0 -> T3) текстура плавно оживает:
 * появляются чистые океаны, сочные зелёные материки и лёгкие облака!
 */
export function createPlanetCanvasTexture(
  planet: Pick<PlanetData, 'seed' | 'biome' | 'tScore' | 'temperature'>,
  width = 512,
  height = 256,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;

  const meta = BIOME_META[planet.biome as PlanetBiome];
  const lushMeta = BIOME_META.lush;

  // Коэффициент озеленения от терраформинга (0 для T0, 0.35 для T1, 0.7 для T2, 0.92 для T3)
  const terraBlend =
    planet.biome === 'lush'
      ? Math.max(0.25, planet.tScore / 3)
      : planet.tScore === 0
        ? 0
        : planet.tScore === 1
          ? 0.32
          : planet.tScore === 2
            ? 0.65
            : 0.9;

  const oceanRgb = lerpColorHex(meta.oceanColor, lushMeta.oceanColor, terraBlend);
  const landLowRgb = lerpColorHex(meta.landLow, lushMeta.landLow, terraBlend);
  const landHighRgb = lerpColorHex(meta.landHigh, lushMeta.landHigh, terraBlend);
  const mountainRgb = lerpColorHex(meta.mountainColor, '#9BA5A8', terraBlend * 0.5);

  const seaLevel = 0.37 - terraBlend * 0.03;
  const iceThreshold = planet.temperature < -0.25 ? 0.65 : 0.86;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const poleFactor = Math.abs(v - 0.5) * 2; // 0 на экваторе, 1 на полюсах

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const n = fbm(u, v, planet.seed);
      const idx = (y * width + x) * 4;

      let r: number;
      let g: number;
      let b: number;

      if (poleFactor > iceThreshold - n * 0.12) {
        // Полярные шапки
        r = 228;
        g = 242;
        b = 250;
      } else if (n < seaLevel - 0.04) {
        const depth = n / Math.max(0.01, seaLevel);
        const shade = 0.68 + depth * 0.38;
        r = Math.min(255, Math.round(oceanRgb[0] * shade));
        g = Math.min(255, Math.round(oceanRgb[1] * shade));
        b = Math.min(255, Math.round(oceanRgb[2] * shade));
      } else if (n < seaLevel) {
        // Бирюзовое мелководье у берега
        r = Math.min(255, Math.round(oceanRgb[0] * 1.12 + 18));
        g = Math.min(255, Math.round(oceanRgb[1] * 1.18 + 26));
        b = Math.min(255, Math.round(oceanRgb[2] * 1.1 + 18));
      } else if (n < seaLevel + 0.035) {
        // Береговая песчаная кромка (стиль Spore)
        r = 228;
        g = 204;
        b = 142;
      } else if (n < 0.68) {
        const t = (n - seaLevel) / (0.68 - seaLevel);
        r = Math.round(landLowRgb[0] + (landHighRgb[0] - landLowRgb[0]) * t);
        g = Math.round(landLowRgb[1] + (landHighRgb[1] - landLowRgb[1]) * t);
        b = Math.round(landLowRgb[2] + (landHighRgb[2] - landLowRgb[2]) * t);
      } else {
        const t = Math.min(1, (n - 0.68) / 0.24);
        r = Math.round(landHighRgb[0] + (mountainRgb[0] - landHighRgb[0]) * t);
        g = Math.round(landHighRgb[1] + (mountainRgb[1] - landHighRgb[1]) * t);
        b = Math.round(landHighRgb[2] + (mountainRgb[2] - landHighRgb[2]) * t);
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Деликатные стилизованные облачка при наличии атмосферы (T1+)
  if (planet.tScore >= 1) {
    const rng = mulberry32(planet.seed + 551);
    const cloudCount = 8 + planet.tScore * 5;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.12 + planet.tScore * 0.04})`;
    for (let i = 0; i < cloudCount; i++) {
      const cx = rng() * width;
      const cy = 34 + rng() * (height - 68);
      const rx = 12 + rng() * 20;
      const ry = 4 + rng() * 7;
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
