import { cssToken } from '../theme/cssToken';
import { RoomLight } from './RoomLight';

/** The light of every 3D view (viewer, comparison), so a decor looks the same everywhere. */
export function StageLights({
  reach = 4,
}: {
  /** metres round the centre with shadows */ reach?: number;
}) {
  const rimLight = Number(cssToken('--rim-light', '0')) || 0;
  return (
    <>
      {/*
        Lighting for legibility on a light background: ONE directional key light (front-left,
        above) casting shadows into the carcass and door gaps, plus a soft hemisphere ambient
        (sky slightly brighter than ground) so faces facing away stay readable but darker.
        Founder 2026-12-05 ("soyalar juda qattiq"): soft-edged shadows (PCF soft) at half strength -
        the shelves' shadows inside the carcass read as shade, not black bands; the lit faces (and
        so the decor colours) are unchanged.
      */}
      {/*
        ADR-039 (founder 2026-12-17, "ba'zi materiallar juda qora"): no tone mapping, a soft room
        environment, and the hemisphere / key light lowered to match. Measured on a flat board
        (front face): white #f4f4f1 -> #efefed, oak #c69661 -> #c39666, Antratsit #3b3c3e ->
        #464748; the side away from the key light went from #1c1d1e to #29292b on Antratsit.
      */}
      <RoomLight intensity={0.25} />
      <hemisphereLight args={['#ffffff', '#b9bcc2', 0.7]} />
      <directionalLight
        position={[-2.2, 4.5, 4]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-intensity={0.5}
      />
      {/*
        Rim / back light (Dark theme only, --rim-light): from behind and above, no shadows. It
        lights top faces and the silhouette from behind, never the front faces the customer
        judges the decor on, so decor colours do not shift; it separates dark decors
        (Antratsit) from the graphite background.
      */}
      {rimLight > 0 && <directionalLight position={[1.8, 3.2, -4.5]} intensity={rimLight} />}
    </>
  );
}
