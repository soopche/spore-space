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
 * Плавные промежуточные визуальные стадии реагируют как на температуру, так и на атмосферу
 * (дополнительные циклы изменений рельефа, льда, океанов, лавы, озеленения и облачности).
 */
export function createPlanetCanvasTexture(
  planet: Pick<PlanetData, 'seed' | 'biome' | 'tScore' | 'temperature' | 'atmosphere'>,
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

  const temp = Math.max(-1, Math.min(1, planet.temperature ?? 0));
  const atmo = Math.max(-1, Math.min(1, planet.atmosphere ?? 0));

  // Непрерывная близость к зоне жизни (0..1) — даёт плавные промежуточные стадии ДО смены T-индекса!
  const climateDist = Math.hypot(temp, atmo);
  const climateHabitability = Math.max(0, Math.min(1, 1 - climateDist / 1.18));

  // Факторы экстремумов температуры (0..1)
  const coldFactor = Math.max(0, Math.min(1, (-temp - 0.12) / 0.88));
  const heatFactor = Math.max(0, Math.min(1, (temp - 0.16) / 0.84));
  const magmaFactor = Math.max(0, Math.min(1, (temp - 0.52) / 0.48));

  // Факторы атмосферы: вакуум (сухая корка) и плотная атмосфера (океаны и облака)
  const vacuumFactor = Math.max(0, Math.min(1, (-atmo - 0.18) / 0.82));
  const denseAtmoFactor = Math.max(0, Math.min(1, (atmo - 0.18) / 0.82));

  // Коэффициент озеленения: плавно складывается из T-индекса И текущего климата (temp + atmo)
  const tScoreBlend =
    planet.biome === 'lush'
      ? Math.max(0.25, planet.tScore / 3)
      : planet.tScore === 0
        ? 0
        : planet.tScore === 1
          ? 0.34
          : planet.tScore === 2
            ? 0.68
            : 0.94;
  const lushLiveFactor = Math.max(
    tScoreBlend,
    climateHabitability * 0.84 * (1 - vacuumFactor * 0.65) * (1 - heatFactor * 0.6) * (1 - coldFactor * 0.6),
  );

  // Базовые цвета с плавным смешиванием к цветущему биома
  let oceanRgb = lerpColorHex(meta.oceanColor, lushMeta.oceanColor, lushLiveFactor);
  let landLowRgb = lerpColorHex(meta.landLow, lushMeta.landLow, lushLiveFactor);
  let landHighRgb = lerpColorHex(meta.landHigh, lushMeta.landHigh, lushLiveFactor);
  let mountainRgb = lerpColorHex(meta.mountainColor, '#8FA3A8', lushLiveFactor * 0.55);

  const mixRgb = (
    a: [number, number, number],
    b: [number, number, number],
    k: number,
  ): [number, number, number] => {
    const t = Math.max(0, Math.min(1, k));
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  };

  // Температурные переходы (лёд/иней на холоде, выжженные пески и базальт в жаре)
  if (coldFactor > 0.01) {
    oceanRgb = mixRgb(oceanRgb, [152, 206, 236], coldFactor * 0.72);
    landLowRgb = mixRgb(landLowRgb, [186, 218, 236], coldFactor * 0.68);
    landHighRgb = mixRgb(landHighRgb, [224, 240, 250], coldFactor * 0.78);
    mountainRgb = mixRgb(mountainRgb, [238, 248, 255], coldFactor * 0.85);
  }
  if (heatFactor > 0.01) {
    oceanRgb = mixRgb(oceanRgb, [186, 86, 36], heatFactor * 0.78);
    landLowRgb = mixRgb(landLowRgb, [196, 114, 58], heatFactor * 0.72);
    landHighRgb = mixRgb(landHighRgb, [146, 72, 44], heatFactor * 0.76);
    mountainRgb = mixRgb(mountainRgb, [78, 42, 36], heatFactor * 0.72);
  }
  // Вакуум подсушивает и делает поверхность пыльно-каменистой; плотная атмосфера даёт сине-изумрудный тон
  if (vacuumFactor > 0.01) {
    oceanRgb = mixRgb(oceanRgb, [92, 86, 82], vacuumFactor * 0.72);
    landLowRgb = mixRgb(landLowRgb, [132, 122, 114], vacuumFactor * 0.55);
    landHighRgb = mixRgb(landHighRgb, [112, 102, 96], vacuumFactor * 0.5);
  }
  if (denseAtmoFactor > 0.01) {
    oceanRgb = mixRgb(oceanRgb, [44, 152, 188], denseAtmoFactor * 0.42);
    landLowRgb = mixRgb(landLowRgb, [74, 156, 134], denseAtmoFactor * 0.28 * (1 - heatFactor));
  }

  const isOceanWorld = planet.biome === 'ocean';
  // Уровень моря плавно растёт при появлении атмосферы и пересыхает в вакууме/жаре;
  // для океанического мира ~75% планеты покрыто глубоким сине-бирюзовым океаном с архипелагами островов!
  const seaLevel = isOceanWorld
    ? Math.max(0.54, Math.min(0.66, 0.59 + atmo * 0.05 - vacuumFactor * 0.1 - heatFactor * 0.06))
    : Math.max(
        0.14,
        Math.min(0.46, 0.35 + atmo * 0.09 - vacuumFactor * 0.09 - heatFactor * 0.06 + lushLiveFactor * 0.03),
      );
  // Полярные шапки плавно сползают к экватору при охлаждении и тают при нагреве
  const iceThreshold = Math.max(0.24, Math.min(1.08, 0.86 - coldFactor * 0.56 + heatFactor * 0.25));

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

      if (poleFactor > iceThreshold - n * 0.14) {
        // Полярные шапки и ледники
        const iceShade = 0.92 + n * 0.1;
        r = Math.min(255, Math.round(226 * iceShade));
        g = Math.min(255, Math.round(242 * iceShade));
        b = Math.min(255, Math.round(252 * iceShade));
      } else if (n < seaLevel - 0.04) {
        if (magmaFactor > 0.12 && n < seaLevel - 0.08 + magmaFactor * 0.05) {
          // Раскалённые магмовые трещины на перегретых планетах
          const glow = Math.min(1, (seaLevel - n) * 4.2) * magmaFactor;
          r = Math.min(255, Math.round(oceanRgb[0] * (1 - glow) + 255 * glow));
          g = Math.min(255, Math.round(oceanRgb[1] * (1 - glow) + 128 * glow));
          b = Math.min(255, Math.round(oceanRgb[2] * (1 - glow) + 32 * glow));
        } else {
          const depth = n / Math.max(0.01, seaLevel);
          const shade = 0.68 + depth * 0.38;
          r = Math.min(255, Math.round(oceanRgb[0] * shade));
          g = Math.min(255, Math.round(oceanRgb[1] * shade));
          b = Math.min(255, Math.round(oceanRgb[2] * shade));
        }
      } else if (n < seaLevel) {
        // Бирюзовое мелководье у берега (или растрескавшийся берег в вакууме)
        const coastBoost = 1 - vacuumFactor * 0.65;
        r = Math.min(255, Math.round(oceanRgb[0] * (1 + 0.12 * coastBoost) + 18 * coastBoost));
        g = Math.min(255, Math.round(oceanRgb[1] * (1 + 0.18 * coastBoost) + 26 * coastBoost));
        b = Math.min(255, Math.round(oceanRgb[2] * (1 + 0.1 * coastBoost) + 18 * coastBoost));
      } else if (n < seaLevel + 0.032) {
        // Береговая кромка: песок в умеренном климате, иней на холоде, пыль в вакууме
        const beachBase: [number, number, number] = [226, 202, 142];
        const beach =
          coldFactor > 0.25
            ? mixRgb(beachBase, [214, 234, 246], coldFactor * 0.75)
            : vacuumFactor > 0.3
              ? mixRgb(beachBase, [138, 128, 118], vacuumFactor * 0.7)
              : beachBase;
        r = beach[0];
        g = beach[1];
        b = beach[2];
      } else if (n < 0.68) {
        const t = (n - seaLevel) / Math.max(0.05, 0.68 - seaLevel);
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

  // Плавная облачность зависит от атмосферы (0 в вакууме → лёгкие полосы → плотный циклонный покров)
  const atmoCloudFactor = Math.max(0, Math.min(1, (atmo + 0.55) / 1.45));
  if (atmoCloudFactor > 0.08 || planet.tScore >= 1) {
    const rng = mulberry32(planet.seed + 551);
    const cloudCount = Math.round(6 + atmoCloudFactor * 26 + planet.tScore * 3);
    const cloudAlpha = Math.min(0.42, 0.06 + atmoCloudFactor * 0.26 + planet.tScore * 0.025);
    const cloudColor =
      heatFactor > 0.45
        ? `rgba(255, 214, 176, ${cloudAlpha.toFixed(3)})`
        : coldFactor > 0.45
          ? `rgba(220, 244, 255, ${cloudAlpha.toFixed(3)})`
          : `rgba(248, 253, 255, ${cloudAlpha.toFixed(3)})`;
    ctx.fillStyle = cloudColor;
    for (let i = 0; i < cloudCount; i++) {
      const cx = rng() * width;
      const cy = 28 + rng() * (height - 56);
      const rx = 10 + rng() * (18 + atmoCloudFactor * 24);
      const ry = 3.5 + rng() * (5 + atmoCloudFactor * 8);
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
