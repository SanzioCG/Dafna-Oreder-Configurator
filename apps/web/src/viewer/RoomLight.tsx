import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * ADR-039: a soft, neutral "room" around the product (three's built-in RoomEnvironment, made
 * on the device, nothing downloaded). It lights the faces turned away from the key light and the
 * inside of the carcass, so dark decors (Antratsit, Eman Thermo) keep their colour there
 * instead of going black, and decor photos get a faint, realistic sheen. Low intensity: the
 * front faces the customer judges the decor on stay close to the catalogue colour.
 */
export function RoomLight({ intensity }: { intensity: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = intensity;
    return () => {
      if (scene.environment === env) scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, intensity]);
  return null;
}
