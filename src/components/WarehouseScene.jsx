// FILE: src/components/WarehouseScene.jsx
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import { getZoneDimensions, CORRIDOR_SPACING, RACK_D, AISLE_W } from '../utils/layout';
import ZoneView3D from './ZoneView3D';
import PR01View3D from './PR01View3D';

export default function WarehouseScene({ zoneData, flatLocs, onSelectLocation, selectedId, demoPickSeq }) {
  const isPR01 = zoneData?.id === 'PR01';
  const dims = useMemo(() => getZoneDimensions(flatLocs), [flatLocs]);

  const camX   = dims.centerX;
  const camY   = dims.maxY * 2.2 + 6;
  const camZ   = dims.maxZ + dims.maxX * 0.55 + 10;
  const targetY = dims.maxY * 0.4;

  const numAisles = zoneData?.aisles?.length || 0;
  const corridorLights = useMemo(() => {
    const lights = [];
    const numLights = Math.max(3, Math.ceil(dims.maxX / 6));
    for (let ai = 0; ai < numAisles; ai++) {
      const corrCentZ = ai * CORRIDOR_SPACING + RACK_D + AISLE_W / 2;
      for (let i = 0; i < numLights; i++) {
        lights.push({
          key: `pl-${ai}-${i}`,
          x: (i + 0.5) * (dims.maxX / numLights),
          y: dims.maxY + 3,
          z: corrCentZ,
        });
      }
    }
    return lights;
  }, [numAisles, dims]);

  if (!zoneData) return null;

  return (
    <Canvas
      camera={{ position: [camX, camY, camZ], fov: 50 }}
      gl={{ antialias: true }}
      shadows
      style={{ background: '#060d1a', width: '100%', height: '100%' }}
    >
      <fog attach="fog" args={['#060d1a', 30, 120]} />
      <ambientLight intensity={0.7} />
      <directionalLight
        position={[20, 40, 20]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-far={200}
        shadow-camera-left={-50}
        shadow-camera-right={50}
        shadow-camera-top={50}
        shadow-camera-bottom={-50}
      />
      <directionalLight position={[-10, 20, -10]} intensity={0.4} color="#3b82f6" />

      {corridorLights.map((pl) => (
        <pointLight
          key={pl.key}
          position={[pl.x, pl.y, pl.z]}
          intensity={0.9}
          distance={18}
          decay={2}
          color="#d4e8ff"
        />
      ))}

      <Grid
        position={[dims.centerX, -0.01, dims.maxZ / 2]}
        args={[200, 200]}
        cellSize={1.3}
        cellThickness={0.4}
        cellColor="#0a1628"
        sectionSize={6.5}
        sectionThickness={0.8}
        sectionColor="#0f1f3a"
        fadeDistance={80}
        fadeStrength={1.5}
        infiniteGrid
      />

      {isPR01 ? (
        <PR01View3D
          zoneData={zoneData}
          flatLocs={flatLocs}
          onSelectLocation={onSelectLocation}
          selectedId={selectedId}
          demoPickSeq={demoPickSeq}
        />
      ) : (
        <ZoneView3D
          zoneData={zoneData}
          flatLocs={flatLocs}
          onSelectLocation={onSelectLocation}
          selectedId={selectedId}
          demoPickSeq={demoPickSeq}
        />
      )}

      <OrbitControls
        enablePan
        enableZoom
        enableRotate
        minPolarAngle={0.05}
        maxPolarAngle={Math.PI / 2 - 0.03}
        minDistance={4}
        maxDistance={160}
        target={[dims.centerX, targetY, dims.maxZ / 2]}
      />
    </Canvas>
  );
}
