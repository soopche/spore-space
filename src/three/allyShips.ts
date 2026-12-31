/**
 * Лёгкий 3D-рендерер кораблей союзников для кооперативного режима (60 FPS):
 * - Переиспользует общие BufferGeometry на уровне модуля (один набор на всех союзников).
 * - Ноль castShadow и ноль дополнительных PointLight — без нагрузки на тени и шейдеры.
 * - Плавная экспоненциальная интерполяция позиции и кватерниона между 90-мс пакетами (~11 Гц).
 * - Визуализация активного инструмента союзника: лазер, ракетный залп, луч захвата/скана, терраформинг.
 */

import * as THREE from 'three';
import type { AllyActiveTool, AllyShipStatePacket } from '../multiplayer/spaceWorldSync';

interface SharedAllyGeometries {
  hull: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  wings: THREE.BufferGeometry;
  canopy: THREE.BufferGeometry;
  enginePod: THREE.BufferGeometry;
  flame: THREE.BufferGeometry;
  beamCylinder: THREE.BufferGeometry;
  coneBeam: THREE.BufferGeometry;
  missileBody: THREE.BufferGeometry;
}

let cachedGeos: SharedAllyGeometries | null = null;
let cachedTrimMat: THREE.MeshStandardMaterial | null = null;
let cachedCanopyMat: THREE.MeshStandardMaterial | null = null;
let cachedFlameMat: THREE.MeshBasicMaterial | null = null;
let cachedLaserMat: THREE.MeshBasicMaterial | null = null;
let cachedTractorMat: THREE.MeshBasicMaterial | null = null;
let cachedTerraformMat: THREE.MeshBasicMaterial | null = null;
let cachedMissileMat: THREE.MeshBasicMaterial | null = null;

function getSharedGeometries(): SharedAllyGeometries {
  if (cachedGeos) return cachedGeos;

  // 1. Обтекаемый фюзеляж (8-гранный конусовидный цилиндр вдоль оси Z)
  const hull = new THREE.CylinderGeometry(0.32, 0.56, 2.0, 8);
  hull.rotateX(Math.PI / 2);

  // 2. Носовой обтекатель
  const nose = new THREE.ConeGeometry(0.32, 0.95, 8);
  nose.rotateX(Math.PI / 2);

  // 3. Стреловидные крылья (единый треугольный меш)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.55);
  wingShape.lineTo(1.75, -0.58);
  wingShape.lineTo(1.45, -0.82);
  wingShape.lineTo(0.28, -0.45);
  wingShape.lineTo(-0.28, -0.45);
  wingShape.lineTo(-1.45, -0.82);
  wingShape.lineTo(-1.75, -0.58);
  wingShape.closePath();
  const wings = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.1,
    bevelEnabled: false,
  });
  wings.rotateX(Math.PI / 2);
  wings.translate(0, 0.05, 0);

  // 4. Панорамный купол кабины
  const canopy = new THREE.SphereGeometry(0.36, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  canopy.scale(0.88, 0.68, 1.45);

  // 5. Двигательные гондолы и факелы
  const enginePod = new THREE.CylinderGeometry(0.18, 0.22, 0.72, 7);
  enginePod.rotateX(Math.PI / 2);

  const flame = new THREE.ConeGeometry(0.16, 0.78, 7);
  flame.rotateX(-Math.PI / 2);

  // 6. Единичный луч вдоль +Y (от 0 до 1) для быстрого ориентирования через quaternion + scale.y
  const beamCylinder = new THREE.CylinderGeometry(0.08, 0.08, 1, 6, 1, true);
  beamCylinder.translate(0, 0.5, 0);

  const coneBeam = new THREE.CylinderGeometry(0.16, 0.85, 1, 10, 1, true);
  coneBeam.translate(0, 0.5, 0);

  const missileBody = new THREE.ConeGeometry(0.15, 0.7, 6);

  cachedGeos = {
    hull,
    nose,
    wings,
    canopy,
    enginePod,
    flame,
    beamCylinder,
    coneBeam,
    missileBody,
  };
  return cachedGeos;
}

function getSharedMaterials() {
  if (!cachedTrimMat) {
    cachedTrimMat = new THREE.MeshStandardMaterial({
      color: '#2B3A4E',
      roughness: 0.45,
      metalness: 0.55,
    });
  }
  if (!cachedCanopyMat) {
    cachedCanopyMat = new THREE.MeshStandardMaterial({
      color: '#7CE8FF',
      emissive: '#1E88B8',
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.25,
    });
  }
  if (!cachedFlameMat) {
    cachedFlameMat = new THREE.MeshBasicMaterial({
      color: '#6CE5FF',
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
  }
  if (!cachedLaserMat) {
    cachedLaserMat = new THREE.MeshBasicMaterial({
      color: '#FF5C77',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
  }
  if (!cachedTractorMat) {
    cachedTractorMat = new THREE.MeshBasicMaterial({
      color: '#48E5FF',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }
  if (!cachedTerraformMat) {
    cachedTerraformMat = new THREE.MeshBasicMaterial({
      color: '#54E08A',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }
  if (!cachedMissileMat) {
    cachedMissileMat = new THREE.MeshBasicMaterial({
      color: '#FFAA3B',
      transparent: true,
      opacity: 0.95,
    });
  }
  return {
    trim: cachedTrimMat,
    canopy: cachedCanopyMat,
    flame: cachedFlameMat,
    laser: cachedLaserMat,
    tractor: cachedTractorMat,
    terraform: cachedTerraformMat,
    missile: cachedMissileMat,
  };
}

// Предвыделенные временные векторы (ноль аллокаций в render loop)
const _vUp = new THREE.Vector3(0, 1, 0);
const _vStart = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _qAlign = new THREE.Quaternion();

export class AllyShipRenderRig {
  public readonly peerId: string;
  public readonly root: THREE.Group;
  public readonly shipGroup: THREE.Group;
  public playerName: string;
  public color: string;
  public hp: number;
  public maxHp: number;
  public activeTool: AllyActiveTool = 'none';
  public lastPacketAt: number;

  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly flameLeft: THREE.Mesh;
  private readonly flameRight: THREE.Mesh;
  private readonly laserMesh: THREE.Mesh;
  private readonly coneMesh: THREE.Mesh;
  private readonly missileMesh: THREE.Mesh;

  private readonly targetPos = new THREE.Vector3();
  private readonly targetQuat = new THREE.Quaternion();
  private readonly toolTargetPos = new THREE.Vector3();
  private hasToolTarget = false;
  private missilePhase = 0;

  constructor(initial: AllyShipStatePacket) {
    this.peerId = initial.peerId;
    this.playerName = initial.playerName;
    this.color = initial.color || '#48BFE3';
    this.hp = initial.hp;
    this.maxHp = initial.maxHp;
    this.lastPacketAt = Date.now();

    const geos = getSharedGeometries();
    const mats = getSharedMaterials();

    this.root = new THREE.Group();
    this.root.name = `ally-root-${initial.peerId}`;

    this.shipGroup = new THREE.Group();
    this.shipGroup.scale.setScalar(0.9);
    this.root.add(this.shipGroup);

    this.hullMat = new THREE.MeshStandardMaterial({
      color: this.color,
      emissive: this.color,
      emissiveIntensity: 0.16,
      roughness: 0.36,
      metalness: 0.32,
    });

    const hullMesh = new THREE.Mesh(geos.hull, this.hullMat);
    const noseMesh = new THREE.Mesh(geos.nose, this.hullMat);
    noseMesh.position.set(0, 0, 1.44);

    const wingsMesh = new THREE.Mesh(geos.wings, this.hullMat);
    wingsMesh.position.set(0, -0.04, -0.08);

    const canopyMesh = new THREE.Mesh(geos.canopy, mats.canopy);
    canopyMesh.position.set(0, 0.24, 0.36);

    const podLeft = new THREE.Mesh(geos.enginePod, mats.trim);
    podLeft.position.set(-0.56, -0.04, -0.78);
    const podRight = new THREE.Mesh(geos.enginePod, mats.trim);
    podRight.position.set(0.56, -0.04, -0.78);

    this.flameLeft = new THREE.Mesh(geos.flame, mats.flame);
    this.flameLeft.position.set(-0.56, -0.04, -1.46);
    this.flameRight = new THREE.Mesh(geos.flame, mats.flame);
    this.flameRight.position.set(0.56, -0.04, -1.46);

    this.shipGroup.add(
      hullMesh,
      noseMesh,
      wingsMesh,
      canopyMesh,
      podLeft,
      podRight,
      this.flameLeft,
      this.flameRight,
    );

    // Визуалы инструментов добавляются в root (в мировых координатах сцены планеты)
    this.laserMesh = new THREE.Mesh(geos.beamCylinder, mats.laser);
    this.laserMesh.visible = false;
    this.root.add(this.laserMesh);

    this.coneMesh = new THREE.Mesh(geos.coneBeam, mats.tractor);
    this.coneMesh.visible = false;
    this.root.add(this.coneMesh);

    this.missileMesh = new THREE.Mesh(geos.missileBody, mats.missile);
    this.missileMesh.visible = false;
    this.root.add(this.missileMesh);

    this.targetPos.set(initial.pos[0], initial.pos[1], initial.pos[2]);
    this.targetQuat.set(initial.rot[0], initial.rot[1], initial.rot[2], initial.rot[3]).normalize();
    this.shipGroup.position.copy(this.targetPos);
    this.shipGroup.quaternion.copy(this.targetQuat);
    this.applyPacket(initial);
  }

  public applyPacket(packet: AllyShipStatePacket): void {
    this.playerName = packet.playerName;
    this.hp = packet.hp;
    this.maxHp = Math.max(1, packet.maxHp);
    this.activeTool = packet.activeTool;
    this.lastPacketAt = Date.now();

    if (packet.color && packet.color !== this.color) {
      this.color = packet.color;
      this.hullMat.color.set(this.color);
      this.hullMat.emissive.set(this.color);
    }

    this.targetPos.set(packet.pos[0], packet.pos[1], packet.pos[2]);
    this.targetQuat.set(packet.rot[0], packet.rot[1], packet.rot[2], packet.rot[3]);
    if (this.targetQuat.lengthSq() > 0.0001) {
      this.targetQuat.normalize();
    } else {
      this.targetQuat.identity();
    }

    if (packet.targetPos) {
      this.toolTargetPos.set(packet.targetPos[0], packet.targetPos[1], packet.targetPos[2]);
      this.hasToolTarget = true;
    } else {
      this.hasToolTarget = false;
    }
  }

  public update(dt: number, elapsedSec: number): void {
    // Плавная интерполяция позиции и ориентации (11 Гц -> 60 FPS)
    const alpha = 1 - Math.exp(-14 * Math.min(0.1, dt));
    const distSq = this.shipGroup.position.distanceToSquared(this.targetPos);
    if (distSq > 900) {
      // Резкий телепорт при первом появлении или переходе
      this.shipGroup.position.copy(this.targetPos);
      this.shipGroup.quaternion.copy(this.targetQuat);
    } else {
      this.shipGroup.position.lerp(this.targetPos, alpha);
      this.shipGroup.quaternion.slerp(this.targetQuat, alpha);
    }

    // Пульсация двигателей
    const flamePulse = 0.85 + Math.sin(elapsedSec * 22 + this.peerId.length) * 0.22;
    this.flameLeft.scale.set(1, 1, flamePulse);
    this.flameRight.scale.set(1, 1, flamePulse);

    // Визуалы инструментов союзника
    const mats = getSharedMaterials();
    this.laserMesh.visible = false;
    this.coneMesh.visible = false;
    this.missileMesh.visible = false;

    if (this.activeTool !== 'none' && this.hasToolTarget) {
      _vStart.copy(this.shipGroup.position);
      _vEnd.copy(this.toolTargetPos);
      _vDir.subVectors(_vEnd, _vStart);
      const len = _vDir.length();

      if (len > 0.35 && len < 160) {
        _vDir.divideScalar(len);
        _qAlign.setFromUnitVectors(_vUp, _vDir);

        if (this.activeTool === 'laser') {
          this.laserMesh.visible = true;
          this.laserMesh.position.copy(_vStart);
          this.laserMesh.quaternion.copy(_qAlign);
          const pulseWidth = 0.85 + Math.sin(elapsedSec * 38) * 0.25;
          this.laserMesh.scale.set(pulseWidth, len, pulseWidth);
        } else if (this.activeTool === 'beam' || this.activeTool === 'terraform') {
          this.coneMesh.visible = true;
          this.coneMesh.material =
            this.activeTool === 'terraform' ? mats.terraform : mats.tractor;
          this.coneMesh.position.copy(_vStart);
          this.coneMesh.quaternion.copy(_qAlign);
          const wobble = 0.92 + Math.sin(elapsedSec * 10) * 0.1;
          this.coneMesh.scale.set(wobble, len, wobble);
        } else if (this.activeTool === 'missile') {
          this.missilePhase = (this.missilePhase + dt * 2.8) % 1;
          this.missileMesh.visible = true;
          this.missileMesh.position.lerpVectors(_vStart, _vEnd, this.missilePhase);
          this.missileMesh.quaternion.copy(_qAlign);
          // Короткий огненный след ракеты
          this.laserMesh.visible = true;
          this.laserMesh.position.copy(_vStart);
          this.laserMesh.quaternion.copy(_qAlign);
          this.laserMesh.scale.set(0.45, len * this.missilePhase, 0.45);
        }
      }
    }
  }

  public dispose(): void {
    this.hullMat.dispose();
  }
}
