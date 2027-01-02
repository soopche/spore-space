import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { PlanetData, ShipConfig } from '../core/spaceContract';
import type { ShipTechLevels } from '../core/spaceEconomy';
import {
  createDisplacedPlanetGeometry,
  createPlanetCanvasTexture,
} from '../three/planetTextures';
import { PlanetWaterLayer } from '../three/planetTerrain3D';
import { animateShipThrusters, buildSpaceshipMesh } from '../three/shipModel';
import {
  createStarfieldPoints,
  createStudioRenderer,
  disposeObject3D,
  startPacedLoop,
} from '../three/webglUtils';

interface TitleOrbitSceneProps {
  planet: PlanetData;
  shipConfig: ShipConfig;
  tech: ShipTechLevels;
}

/**
 * Лёгкий 3D-фон титульного экрана: орбита родной планеты и вращающийся флагман игрока
 * (заменяет удалённую сцену Космодрома).
 */
export const TitleOrbitScene: React.FC<TitleOrbitSceneProps> = ({ planet, shipConfig, tech }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#09131E');

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      400,
    );
    camera.position.set(0, 3.8, 12.5);
    camera.lookAt(0, 0.4, 0);

    const bundle = createStudioRenderer(container, scene);
    const { renderer, isSoftwareGl } = bundle;

    const hemi = new THREE.HemisphereLight('#B8E5FF', '#1E2D3B', 1.1);
    const sun = new THREE.DirectionalLight('#FFF1D6', 1.9);
    sun.position.set(16, 12, 14);
    const rim = new THREE.DirectionalLight('#48BFE3', 0.9);
    rim.position.set(-12, 5, -10);
    scene.add(hemi, sun, rim);

    const stars = createStarfieldPoints(isSoftwareGl ? 650 : 1200, 60, 180);
    scene.add(stars);

    const planetTex = createPlanetCanvasTexture(planet, 512, 256, 4);
    const planetGroup = new THREE.Group();
    planetGroup.position.set(-4.5, -5.8, -6.5);
    scene.add(planetGroup);

    const planetMesh = new THREE.Mesh(
      createDisplacedPlanetGeometry(planet, 7.2, 48, 32),
      new THREE.MeshStandardMaterial({
        map: planetTex,
        roughness: 0.78,
        metalness: 0.06,
      }),
    );
    planetGroup.add(planetMesh);

    const waterLayer = new PlanetWaterLayer(planet, 7.2, 40, 28);
    planetGroup.add(waterLayer.mesh);

    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(7.65, 28, 20),
      new THREE.MeshBasicMaterial({
        color: '#48BFE3',
        transparent: true,
        opacity: 0.16,
        side: THREE.BackSide,
      }),
    );
    atmoMesh.position.copy(planetGroup.position);
    scene.add(atmoMesh);

    const ship = buildSpaceshipMesh(shipConfig, tech);
    ship.position.set(1.6, 0.8, 0.4);
    ship.scale.setScalar(1.25);
    scene.add(ship);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      planetGroup.rotation.y += dt * 0.06;
      waterLayer.tick(dt, elapsed);
      stars.rotation.y += dt * 0.008;
      ship.rotation.y = Math.PI * 0.28 + Math.sin(elapsed * 0.45) * 0.35;
      ship.rotation.z = Math.sin(elapsed * 0.7) * 0.08;
      ship.position.y = 0.8 + Math.sin(elapsed * 1.1) * 0.25;
      animateShipThrusters(ship, elapsed, 1.0);
      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      window.removeEventListener('resize', handleResize);
      waterLayer.dispose();
      planetTex.dispose();
      disposeObject3D(scene);
      bundle.dispose();
    };
  }, [planet.biome, planet.seed, planet.tScore, shipConfig, tech]);

  return <div ref={containerRef} className="w-full h-full" />;
};
