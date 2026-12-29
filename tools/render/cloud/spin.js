/* global window, ResizeObserver */
/**
 * The page's own 3D view of the furniture asked for: boards in their colours, turned with the mouse,
 * doors shut, open or taken away. It only finds the angle; the picture itself is drawn by Blender.
 * Bundled with three.js into dist/spin.js (geometry.mjs --bundle).
 */
import * as THREE from 'three';
/** the site's own search: a colour is found by its name in Cyrillic or in Latin letters */
export { finds } from '../../../apps/web/src/ui/find';

const RAD = Math.PI / 180;
const GAP = 220; // mm between two pieces, as in the studio (studio/rooms.py)
const LENS = 2 * Math.atan(9 / 80); // the studio's 80 mm lens on a 4:3 picture, top to bottom
const METAL = { black: '#26282b', steel: '#b9bdc4' };

export function spinner(canvas, onTurn) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(LENS / RAD, 4 / 3, 0.05, 200);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9b2a8', 1.9));
  const sun = new THREE.DirectionalLight('#ffffff', 1.9);
  scene.add(sun, sun.target);
  const row = new THREE.Group();
  scene.add(row);
  const line = new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28 });
  let view = { turn: -30, height: 13.5 },
    doors = 'closed',
    together = true,
    pieces = [];

  function part(shape, at, color, parent) {
    const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }
  function board(b, color, parent, from = [0, 0, 0]) {
    const size = b.max.map((v, i) => Math.max(0.5, v - b.min[i]));
    const at = b.max.map((v, i) => (v + b.min[i]) / 2 - from[i]);
    const mesh = part(new THREE.BoxGeometry(...size), at, color, parent);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), line));
  }
  function rod(r, color, parent) {
    const mesh = part(
      new THREE.CylinderGeometry(r.radius, r.radius, r.length, 20),
      r.at,
      color,
      parent,
    );
    if (r.axis === 'x') mesh.rotation.z = Math.PI / 2;
    if (r.axis === 'z') mesh.rotation.x = Math.PI / 2;
  }

  function clear() {
    row.traverse((o) => {
      o.geometry?.dispose();
      if (o.isMesh) o.material.dispose();
    });
    row.clear();
  }

  /** `list`: the pieces of /api/spin, each with `colour(box)` */
  function show(list) {
    clear();
    pieces = list.map((piece) => {
      const body = new THREE.Group(),
        leaves = [];
      const [w, , d] = piece.size;
      const inner = new THREE.Group();
      inner.position.set(-w / 2, 0, -d / 2);
      body.add(inner);
      for (const b of piece.boxes) {
        if (b.swing === undefined) {
          board(b, piece.colour(b), inner);
          continue;
        }
        // as studio/furniture.py hinge_of: about the front edge on the hinge side
        const right = b.hingeSide === 'right';
        const edge = [right ? b.max[0] : b.min[0], 0, b.max[2]];
        const leaf = new THREE.Group();
        leaf.position.set(...edge);
        board(b, piece.colour(b), leaf, edge);
        inner.add(leaf);
        leaves.push({ leaf, open: (right ? b.swing : -b.swing) * RAD });
      }
      for (const t of piece.metal ?? []) board(t, METAL.black, inner);
      for (const r of piece.rounds ?? []) rod(r, METAL[r.look], inner);
      for (const r of piece.rails ?? []) rod(r, METAL.steel, inner);
      row.add(body);
      return { body, leaves, size: piece.size };
    });
    draw();
  }

  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const turn = view.turn * RAD;
    const whole = pieces.reduce((sum, p) => sum + p.size[0], GAP * (pieces.length - 1));
    const deepest = Math.max(0, ...pieces.map((p) => p.size[2]));
    row.scale.setScalar(0.001);
    row.rotation.y = together ? turn : 0;
    let x = -whole / 2;
    for (const p of pieces) {
      // their fronts on one line; each in its own picture: each turns about itself
      p.body.position.set(x + p.size[0] / 2, 0, together ? (deepest - p.size[2]) / 2 : 0);
      p.body.rotation.y = together ? 0 : turn;
      x += p.size[0] + GAP;
      for (const { leaf, open } of p.leaves) {
        leaf.rotation.y = doors === 'open' ? open : 0;
        leaf.visible = doors !== 'hidden';
      }
    }
    row.updateMatrixWorld(true);
    // everything in the picture, some air round it, from wherever it is looked at
    const box = new THREE.Box3();
    const corner = new THREE.Vector3();
    const points = [];
    row.traverseVisible((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      const { min, max } = o.geometry.boundingBox;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
        points.push(corner.clone().applyMatrix4(o.matrixWorld));
        box.expandByPoint(points.at(-1));
      }
    });
    if (!points.length) return renderer.render(scene, camera);
    const middle = box.getCenter(new THREE.Vector3());
    const tilt = view.height * RAD;
    const back = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
    const up = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt));
    const tanY = Math.tan(LENS / 2) * 0.88;
    let away = 0;
    for (const p of points) {
      p.sub(middle);
      const near = p.dot(back);
      away = Math.max(
        away,
        near + Math.abs(p.dot(up)) / tanY,
        near + Math.abs(p.x) / (tanY * camera.aspect),
      );
    }
    camera.position.copy(middle).addScaledVector(back, away);
    camera.lookAt(middle);
    camera.updateProjectionMatrix();
    sun.position.copy(middle).add(new THREE.Vector3(-2, 2, 2.4));
    sun.target.position.copy(middle);
    sun.target.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  function turnTo(turn, height) {
    view = {
      turn: Math.round(((((turn + 180) % 360) + 360) % 360) - 180),
      height: Math.round(Math.min(45, Math.max(2, height)) * 2) / 2,
    };
    draw();
    onTurn(view);
  }
  let held = null;
  canvas.addEventListener('pointerdown', (e) => {
    held = { x: e.clientX, y: e.clientY, ...view };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (held)
      turnTo(held.turn + (e.clientX - held.x) * 0.5, held.height + (e.clientY - held.y) * 0.25);
  });
  for (const end of ['pointerup', 'pointercancel'])
    canvas.addEventListener(end, () => (held = null));
  canvas.addEventListener('keydown', (e) => {
    const [side, rise] =
      { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 2.5], ArrowDown: [0, -2.5] }[e.key] ??
      [];
    if (side === undefined) return;
    e.preventDefault();
    turnTo(view.turn + side, view.height + rise);
  });
  new ResizeObserver(draw).observe(canvas);

  return {
    show,
    turnTo,
    set(next) {
      ({ doors = doors, together = together } = next);
      draw();
    },
  };
}
