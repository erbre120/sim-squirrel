// A small forest clearing for the SIM squirrel viewer: everything is made in code, no textures to load.
//
//   const world = createWorld(renderer, scene, { winter: false });
//   ...each frame: world.update(dt, squirrelPosition);
//   world.setWinter(true);     // snow, pines, a decorated tree and presents
//
// Units are metres; the squirrel is about 1 m tall and stands at the origin.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const col = (hex) => new THREE.Color(hex);

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// smooth 3D value noise, for bumpy shapes and mottled colours
function hash(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash(i, j, k), hash(i + 1, j, k), u), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v),
    w,
  );
}

function paint(geo, fn) {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const q = fn(p.getX(i), p.getY(i), p.getZ(i), n.getY(i));
    c.set([q.r, q.g, q.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

// a sphere made of even triangles, with shared corners so it shades smoothly
function ball(r, detail) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  return mergeVertices(g, r * 1e-4);
}

const plain = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return g;
};

// the ground rises a little away from the clearing
export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const k = THREE.MathUtils.smoothstep(r, 3.2, 9);
  return k * (0.55 * noise(x * 0.35 + 9, 0, z * 0.35) + 0.25 * k);
}

const LOOK = {
  summer: {
    top: '#4f93cf', mid: '#a9d0e2', low: '#e6efd8', fog: '#cfe0c4', fogNear: 5, fogFar: 26,
    sun: '#ffe2b4', sunI: 3.3, sky: '#dcebff', earth: '#a08a68', hemiI: 1.2, rim: '#fff0d2', rimI: 2.6, env: 0.55,
  },
  winter: {
    top: '#31507f', mid: '#8fa9cf', low: '#f3cdb8', fog: '#b9c6de', fogNear: 5, fogFar: 22,
    sun: '#ffd9b4', sunI: 2.9, sky: '#dfe9ff', earth: '#c3bcc4', hemiI: 1.25, rim: '#ffe3c8', rimI: 2.8, env: 0.55,
  },
};

// `light`: the same place with fewer blades, leaves and hidden triangles, for phones and small computers
export function createWorld(renderer, scene, { winter = false, light: lite = false } = {}) {
  const world = new THREE.Group();
  scene.add(world);

  // ---------------------------------------------------------------- sky and light
  const skyU = { top: { value: col('#fff') }, mid: { value: col('#fff') }, low: { value: col('#fff') }, sunDir: { value: new THREE.Vector3(-0.5, 0.62, 0.6).normalize() }, sunCol: { value: col('#fff') } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      toneMapped: false,
      fragmentShader: `uniform vec3 top, mid, low, sunDir, sunCol; varying vec3 vD;
        void main(){ vec3 d = normalize(vD); float h = d.y;
          vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h)); c = mix(c, top, smoothstep(0.18, 0.85, h));
          c += sunCol * (0.30 * pow(max(dot(d, sunDir), 0.0), 12.0) + 0.06 * pow(max(dot(d, sunDir), 0.0), 3.0));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  scene.fog = new THREE.Fog('#fff', 6, 24);

  const rig = new THREE.Group(); // follows the squirrel, so its shadow stays sharp
  scene.add(rig);
  const aim = new THREE.Object3D();
  aim.position.set(0, 0.45, 0);
  rig.add(aim);
  const sun = new THREE.DirectionalLight('#fff', 3);
  sun.position.set(-2.4, 3.6, 2.9);
  sun.target = aim;
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 0.5, far: 10 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = lite ? 3 : 5;
  rig.add(sun);
  const back = new THREE.Group(); // turns with the camera: outlines the fur from behind, wherever you look from
  rig.add(back);
  const rim = new THREE.DirectionalLight('#fff', 2);
  rim.position.set(1.4, 2.2, -2.8);
  rim.target = aim;
  back.add(rim);
  const hemi = new THREE.HemisphereLight('#fff', '#888', 1);
  scene.add(hemi);

  // ---------------------------------------------------------------- ground
  const groundGeo = new THREE.CircleGeometry(26, 96, 0, Math.PI * 2);
  // more rings near the middle: rebuild as a polar grid
  const ring = [];
  const idx = [];
  const SEG = 96;
  const RINGS = 60;
  for (let i = 0; i <= RINGS; i++) {
    const r = 26 * (i / RINGS) ** 1.7;
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      ring.push(x, groundHeight(x, z), z);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * SEG + j, b = i * SEG + ((j + 1) % SEG);
      idx.push(a, b, a + SEG, b, b + SEG, a + SEG);
    }
  }
  groundGeo.dispose();
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
  gg.setIndex(idx);
  gg.computeVertexNormals();
  const groundU = { uSnow: { value: 0 } };
  const groundMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97 });
  groundMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, groundU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vW; uniform float uSnow;
float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return 0.5 * n2(p) + 0.27 * n2(p * 2.1 + 7.0) + 0.15 * n2(p * 4.3 + 3.0) + 0.08 * n2(p * 9.1); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float r = length(vW.xz);
  float a = fbm(vW.xz * 1.6 + 40.0), b = fbm(vW.xz * 7.0 + 80.0), fine = n2(vW.xz * 90.0 + 200.0) * 0.6 + n2(vW.xz * 210.0 + 100.0) * 0.4;
  vec3 moss = mix(vec3(0.115, 0.175, 0.045), vec3(0.235, 0.300, 0.080), b);
  vec3 soil = mix(vec3(0.200, 0.128, 0.072), vec3(0.330, 0.225, 0.130), b);
  float bare = smoothstep(0.50, 0.68, a + 0.22 * (1.0 - smoothstep(0.0, 2.6, r)) + 0.10 * (fine - 0.5));
  vec3 g = mix(moss, soil, bare * 0.85) * (0.72 + 0.56 * fine);
  vec3 snow = mix(vec3(0.70, 0.77, 0.90), vec3(0.93, 0.95, 0.99), smoothstep(0.25, 0.75, b * 0.5 + a * 0.5)) * (0.96 + 0.06 * fine);
  diffuseColor.rgb = mix(g, snow, uSnow);
}`)
      .replace('#include <normal_fragment_maps>', lite ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
{ // small bumps, from the slope of the same noise
  float e = 0.004; vec2 q = vW.xz; float k = mix(26.0, 7.0, uSnow);
  float h0 = fbm(q * k), hx = fbm((q + vec2(e, 0.0)) * k), hz = fbm((q + vec2(0.0, e)) * k);
  vec3 bump = vec3(h0 - hx, 0.0, h0 - hz) / e * mix(0.012, 0.016, uSnow);
  normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * (1.0 - smoothstep(4.0, 14.0, length(vViewPosition))));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float s = h2(floor(vW.xz * 260.0)); totalEmissiveRadiance += uSnow * step(0.9965, s) * vec3(0.55, 0.6, 0.7) * (1.0 - smoothstep(2.0, 7.0, length(vViewPosition))); }`);
  };
  const ground = new THREE.Mesh(gg, groundMat);
  ground.receiveShadow = true;
  world.add(ground);

  // ---------------------------------------------------------------- grass
  const grassU = { uTime: { value: 0 }, uFeet: { value: new THREE.Vector3(0, 0, 0) }, uSnow: groundU.uSnow };
  const blade = new THREE.BufferGeometry();
  {
    const P = [], C = [], N = [], I = [];
    const H = 4;
    for (let i = 0; i <= H; i++) {
      const t = i / H, w = 0.5 * (1 - t) ** 0.7;
      for (const s of i === H ? [0] : [-1, 1]) {
        P.push(s * w, t, 0.18 * t * t);
        N.push(s * 0.35, 1, 0.25);
        C.push(t, t, t);
      }
    }
    for (let i = 0; i < H - 1; i++) I.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    I.push(2 * H - 2, 2 * H - 1, 2 * H);
    blade.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    blade.setAttribute('aT', new THREE.Float32BufferAttribute(C, 3));
    blade.setIndex(I);
  }
  const grassMat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, grassU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aT; varying float vT; uniform float uTime; uniform vec3 uFeet; uniform float uSnow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vT = aT.x;`)
      .replace('#include <project_vertex>', `vec4 wp = instanceMatrix * vec4(transformed, 1.0);
vec3 rootP = instanceMatrix[3].xyz;
float bendy = aT.x * aT.x * length(instanceMatrix[1].xyz);
float gust = sin(uTime * 1.1 + rootP.x * 0.9 + rootP.z * 0.7) * 0.5 + 0.5;
wp.xz += bendy * (0.25 + 0.55 * gust) * vec2(sin(uTime * 2.3 + rootP.x * 3.0 + rootP.z * 5.0) * 0.35 + 0.35, cos(uTime * 1.9 + rootP.z * 4.0) * 0.25);
vec2 away = rootP.xz - uFeet.xz; float dF = length(away);
float press = 1.0 - smoothstep(0.10, 0.34, dF);           // blades part around the squirrel's feet
wp.xz += normalize(away + 1e-4) * press * bendy * 1.3; wp.y = mix(wp.y, rootP.y + (wp.y - rootP.y) * 0.25, press);
wp.y -= uSnow * 0.035;
vec4 mvPosition = viewMatrix * modelMatrix * wp;
gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vT; uniform float uSnow;')
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(0.42, 1.25, vT); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.97), uSnow * smoothstep(0.35, 0.95, vT) * 0.85);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vT * 0.10 * (1.0 - uSnow);');
  };
  const GRASS = lite ? 11000 : 26000;
  const grass = new THREE.InstancedMesh(blade, grassMat, GRASS);
  {
    const R = rng(11);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    const dark = col('#5d7a2a'), light = col('#a5b94a'), dry = col('#c9b061');
    let n = 0;
    while (n < GRASS) {
      const r = 0.25 + 11.5 * R() ** 0.62, a = R() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      const tuft = noise(x * 1.7 + 50, 0, z * 1.7);
      const open = THREE.MathUtils.smoothstep(r, 0.6, 3.6); // short and thin where the squirrel plays
      if (R() > 0.10 + 0.9 * open * (0.35 + tuft)) continue;
      const h = (0.022 + 0.030 * R()) * (1 - open) + open * (0.05 + 0.13 * R() * (0.5 + tuft));
      p.set(x, groundHeight(x, z) - 0.004, z);
      q.setFromEuler(e.set((R() - 0.5) * 0.7, R() * Math.PI * 2, (R() - 0.5) * 0.7));
      s.set((0.007 + 0.007 * R() + 0.004 * open) * (lite ? 1.4 : 1), h, h * 1.6);
      grass.setMatrixAt(n, m.compose(p, q, s));
      grass.setColorAt(n, c.copy(dark).lerp(light, 0.25 + 0.75 * R() * (0.4 + tuft)).lerp(dry, R() < 0.12 ? 0.7 : 0));
      n++;
    }
  }
  grass.receiveShadow = true;
  grass.frustumCulled = false;
  world.add(grass);

  // ---------------------------------------------------------------- things that stand around
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const summer = new THREE.Group();
  const wintry = new THREE.Group();
  world.add(summer, wintry);
  const place = (geo, group, x, z, s = 1, ry = 0, mat = solid) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, groundHeight(x, z), z);
    mesh.rotation.y = ry;
    mesh.scale.setScalar(s);
    group.add(mesh);
    return mesh;
  };

  const dim = (c) => `#${col(c).multiplyScalar(0.42).getHexString()}`; // the shade inside a crown
  function trunk(h, r0, r1, seed) {
    const g = new THREE.CylinderGeometry(r1, r0, h, 18, 14, true).translate(0, h / 2, 0);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const flare = 1 + 0.9 * Math.exp(-y / 0.28) * (0.6 + 0.4 * Math.sin(5 * a + seed));
      const bark = 1 + 0.10 * Math.sin(11 * a + 3 * noise(x * 3, y * 2, z * 3 + seed));
      const lean = 0.10 * Math.sin(y * 0.9 + seed) * (y / h);
      p.setXYZ(i, x * flare * bark + lean, y, z * flare * bark);
    }
    g.computeVertexNormals();
    return plain(paint(g, (x, y, z) => col('#6b4a33').lerp(col('#a08163'), noise(x * 14 + seed, y * 3, z * 14) * 0.8).lerp(col('#6f7d3a'), Math.max(0, 0.45 - y * 0.35))));
  }
  function blob(r, seed, c0, c1) {
    const g = ball(r, lite ? 5 : 11);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
      const k = 0.80 + 0.34 * noise(x * 2.2 + seed, y * 2.2, z * 2.2) + 0.13 * noise(x * 7 + seed, y * 7, z * 7) + 0.09 * noise(x * 17, y * 17 + seed, z * 17);
      p.setXYZ(i, x * r * k, y * r * k * 0.86, z * r * k);
    }
    g.computeVertexNormals();
    return paint(g, (x, y, z) => col(c0).lerp(col(c1), THREE.MathUtils.clamp(0.42 + (0.5 * y) / r + 0.5 * (noise(x * 9, y * 9, z * 9 + seed) - 0.5), 0, 1)));
  }
  // leaves: little cards with a painted sprig, scattered over the crowns and bushes and shaded by them
  const sprig = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const Q = rng(31);
    for (let i = 0; i < 34; i++) {
      const a = Q() * 6.283, d = 98 * Math.sqrt(Q()), v = 150 + 105 * (i / 34);
      g.save();
      g.translate(128 + d * Math.cos(a), 128 + d * Math.sin(a));
      g.rotate(a + (Q() - 0.5) * 1.6);
      const l = 26 + 16 * Q(), w = l * 0.42;
      g.fillStyle = `rgb(${v},${v},${v * 0.92})`;
      g.beginPath();
      g.moveTo(-l * 0.6, 0);
      g.quadraticCurveTo(-l * 0.05, -w, l * 0.75, 0);
      g.quadraticCurveTo(-l * 0.05, w, -l * 0.6, 0);
      g.fill();
      g.strokeStyle = `rgba(${v * 0.62},${v * 0.62},${v * 0.55},0.8)`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-l * 0.6, 0);
      g.lineTo(l * 0.6, 0);
      g.stroke();
      g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  })();
  const cards = []; // { p, n, size, color }
  // remember where the crowns are; `leaf` turns them into cards once a plant has its place
  function leaf(crowns, x, z, s, ry, c0, c1, density) {
    const Q = rng(Math.floor(Math.abs(x * 71 + z * 37) * 10) + 3);
    const rot = new THREE.Matrix4().makeRotationY(ry).setPosition(x, groundHeight(x, z), z);
    const a0 = col(c0), a1 = col(c1);
    for (const [cx, cy, cz, r] of crowns) {
      const n = Math.round(density * r * r * s * (lite ? 0.55 : 1));
      for (let i = 0; i < n; i++) {
        const u = Q() * 2 - 1, a = Q() * 6.283, k = Math.sqrt(1 - u * u);
        const dir = new THREE.Vector3(k * Math.cos(a), u, k * Math.sin(a));
        const p = new THREE.Vector3(cx + dir.x * r * 0.93, cy + dir.y * r * 0.80, cz + dir.z * r * 0.93).multiplyScalar(s).applyMatrix4(rot);
        if (p.y < 0.02) continue;
        dir.transformDirection(rot);
        const lit = THREE.MathUtils.clamp(0.46 + 0.42 * dir.y + 0.45 * (Q() - 0.5), 0, 1);
        cards.push({ p, n: dir, size: (0.30 + 0.16 * Q()) * Math.sqrt(s) * (lite ? 1.3 : 1), color: a0.clone().lerp(a1, lit) });
      }
    }
  }
  function leafTree(seed, c0, c1) {
    const R = rng(seed);
    const parts = [trunk(2.3, 0.17, 0.09, seed)];
    const crowns = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + R(), d = i === 0 ? 0 : 0.75 + 0.35 * R();
      const r = 0.72 + 0.30 * R(), c = [d * Math.cos(a), 1.75 + 1.05 * R() + (i === 0 ? 0.9 : 0), d * Math.sin(a), r];
      parts.push(plain(blob(r * 0.64, seed + i * 3, dim(c0), dim(c1)).translate(c[0], c[1], c[2])));
      crowns.push(c);
    }
    return { geo: mergeGeometries(parts), crowns, c0, c1 };
  }
  // pine boughs: cards with a painted twig, pointing out and down along the tiers
  const twig = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const Q = rng(91);
    const needles = (x0, y0, x1, y1, len) => {
      g.strokeStyle = 'rgb(120,96,70)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      const n = Math.hypot(x1 - x0, y1 - y0) / 2.1, a = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        for (const s of [-1, 1]) {
          const b = a + s * (0.55 + 0.5 * Q()), l = len * (0.75 + 0.4 * Q()) * (1 - 0.45 * t), v = 135 + 120 * Q();
          g.strokeStyle = `rgb(${v * 0.92},${v},${v * 0.92})`;
          g.lineWidth = 2.6;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + l * Math.cos(b), y + l * Math.sin(b));
          g.stroke();
        }
      }
    };
    needles(128, 250, 128, 22, 36);
    for (const [y, l] of [[205, 92], [160, 84], [112, 66], [70, 44]]) for (const s of [-1, 1]) needles(128, y, 128 + s * l * 0.86, y - l * 0.62, 27);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  })();
  const boughs = [];
  function branch(x, z, s, ry, seed, snow) {
    const Q = rng(seed + 5), y0 = groundHeight(x, z), TIERS = 8;
    for (let i = 0; i < TIERS; i++) {
      const t = i / (TIERS - 1), r = 1.12 * (1 - t) ** 0.85 + 0.12, y = 0.72 + i * 0.36, n = Math.round(46 * r + 9);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + i + 0.25 * Q() + ry, d = (k % 2 ? 0.80 : 0.52) * r;
        const out = new THREE.Vector3(Math.cos(a), -0.42 - 0.18 * Q(), Math.sin(a)).normalize();
        const p = new THREE.Vector3(x + s * d * Math.cos(a), y0 + s * (y - 0.10 - 0.24 * (d / r) + 0.05 * Q()), z + s * d * Math.sin(a));
        const c = col('#1f4a36').lerp(col('#4f8557'), Q());
        const w = snow ? THREE.MathUtils.clamp(0.25 + 0.95 * Q(), 0, 0.92) : 0;
        boughs.push({ p, out, size: s * (0.36 + 0.22 * r) * (0.9 + 0.3 * Q()), color: c.lerp(col('#f4f8ff'), w), roll: (Q() - 0.5) * 0.9 });
      }
    }
  }
  function pine(seed, snow) {
    const parts = [trunk(0.9, 0.17, 0.12, seed)];
    const TIERS = 8;
    for (let i = 0; i < TIERS; i++) {
      const t = i / (TIERS - 1), r = 0.80 * (1.12 * (1 - t) ** 0.85 + 0.12), h = 0.62 - 0.18 * t;
      const g = new THREE.ConeGeometry(r, h, 44, 5, true);
      const p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), a = Math.atan2(z, x), out = Math.hypot(x, z) / r;
        const jag = 1 + out * (0.10 * Math.sin(11 * a + seed + i * 2) + 0.12 * (hash(k, i, seed) - 0.5));
        p.setXYZ(k, x * jag, y - 0.17 * out * out + 0.05 * out * Math.sin(11 * a + seed + i * 2), z * jag);
      }
      g.translate(0, 0.72 + i * 0.36, 0);
      g.computeVertexNormals();
      parts.push(plain(paint(g, (x, y, z, ny) => {
        const c = col('#16372a').lerp(col('#3c6b45'), noise(x * 8 + seed, y * 8, z * 8));
        const lay = THREE.MathUtils.smoothstep(noise(x * 3.2 + seed, y * 3, z * 3.2) + 0.35 * ny, 0.52, 0.78);
        return snow ? c.lerp(col('#dfe8f7'), 0.7 * lay) : c.multiplyScalar(0.55);
      })));
    }
    return mergeGeometries(parts);
  }
  const treeSpots = [[-4.6, -5.4, 1.15], [-7.6, -3.2, 1.3], [-2.0, -8.6, 1.35], [2.4, -7.4, 1.1], [5.6, -5.8, 1.3], [8.4, -2.4, 1.2], [-9.0, 1.8, 1.25], [9.2, 2.6, 1.35],
    [-6.4, 6.4, 1.3], [0.4, 9.6, 1.35], [6.6, 6.8, 1.2], [-11.5, -7.5, 1.5], [10.5, -8.5, 1.5], [0.6, -12.6, 1.6], [-5.8, -11.5, 1.5], [6.0, -11.4, 1.5]];
  const leafy = [leafTree(3, '#3e5d1f', '#a9b83f'), leafTree(8, '#7a4a17', '#f0a63a'), leafTree(14, '#46661f', '#c8c04a')];
  const pines = [pine(2, true), pine(6, true)];
  treeSpots.forEach(([x, z, s], i) => {
    const T = leafy[(i * 2 + (i % 5 === 0 ? 1 : 0)) % 3];
    place(T.geo, summer, x, z, s, i * 1.7);
    leaf(T.crowns, x, z, s, i * 1.7, T.c0, T.c1, 88);
    place(pines[i % 2], wintry, x, z, s * 1.12, i * 1.3);
    branch(x, z, s * 1.12, i * 1.3, i + 2, true);
  });

  const bush = (seed, c0, c1, leafyOnes = true) => {
    const Q = rng(seed), parts = [], crowns = [];
    for (let i = 0; i < 5; i++) {
      const c = [(i - 2) * 0.48 + 0.2 * Q(), 0.24 + 0.22 * Q(), 0.35 * (Q() - 0.5), 0.42 + 0.30 * Q()];
      parts.push(plain(blob(leafyOnes ? c[3] * 0.64 : c[3], seed + i, leafyOnes ? dim(c0) : c0, leafyOnes ? dim(c1) : c1).translate(c[0], c[1], c[2])));
      crowns.push(c);
    }
    return { geo: mergeGeometries(parts), crowns, c0, c1 };
  };
  const bushes = [bush(4, '#35541c', '#8faa3c'), bush(17, '#4a5f1e', '#b9b548'), bush(29, '#6e4a18', '#e0a040')];
  const snowy = [bush(4, '#2c4a3a', '#eef3fc', false), bush(17, '#3a5344', '#f4f7ff', false)];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.13 * Math.sin(i * 7), r = 5.6 + 2.4 * hash(i, 3, 1) + (i % 2) * 1.2;
    const x = r * Math.sin(a), z = -r * Math.cos(a), s = 0.75 + 0.75 * hash(i, 8, 2);
    const b = bushes[i % 7 === 3 ? 2 : i % 2], ry = -a + 0.4 * Math.sin(i * 3);
    place(b.geo, summer, x, z, s, ry);
    leaf(b.crowns, x, z, s, ry, b.c0, b.c1, 230);
    if (i % 2) place(snowy[(i >> 1) % 2].geo, wintry, x, z, s * 0.8, -a);
  }
  {
    const mat = new THREE.MeshStandardMaterial({ map: sprig, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = grassU.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 at = instanceMatrix[3].xyz; // leaves stir in the breeze
transformed.z += 0.10 * position.y * sin(uTime * 1.6 + at.x * 2.0 + at.y * 3.0); transformed.x += 0.05 * sin(uTime * 2.1 + at.z * 3.0 + at.y * 2.0);`);
      // lit as part of the round crown, from both sides
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.10;');
    };
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, cards.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), Q = rng(63);
    cards.forEach((c, i) => {
      const n = c.n.clone().add(new THREE.Vector3((Q() - 0.5) * 0.9, (Q() - 0.5) * 0.9 + 0.2, (Q() - 0.5) * 0.9)).normalize();
      q.setFromUnitVectors(Z, n).multiply(roll.setFromAxisAngle(Z, Q() * 6.283));
      mesh.setMatrixAt(i, m.compose(c.p, q, new THREE.Vector3().setScalar(c.size)));
      mesh.setColorAt(i, c.color);
    });
    mesh.frustumCulled = false;
    summer.add(mesh);
  }

  // rocks, mushrooms, flowers, acorns
  const R = rng(5);
  const rocks = [1, 2, 3].map((k) => {
    const g = ball(0.2, 9);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 0.72 + 0.5 * noise(x * 7 + k * 5, y * 7, z * 7) + 0.10 * noise(x * 30, y * 30, z * 30 + k);
      p.setXYZ(i, x * d * 1.3, Math.max(y * d * 0.8, -0.03), z * d);
    }
    g.computeVertexNormals();
    const tint = (snow) => paint(g.clone(), (x, y, z, ny) => col('#7b7a74').lerp(col('#a9a59b'), noise(x * 25, y * 25, z * 25))
      .lerp(snow ? col('#f3f7ff') : col('#7c8a3c'), THREE.MathUtils.smoothstep(ny + 0.5 * noise(x * 12, 0, z * 12), 0.75, 1.15) * (snow ? 1 : 0.7)));
    return [tint(false), tint(true)];
  });
  for (const [x, z, s, k] of [[-1.75, -1.35, 1.5, 0], [-2.05, -1.05, 0.9, 1], [2.3, -1.9, 1.7, 2], [2.75, -1.45, 0.8, 0], [-3.2, 1.6, 1.4, 2], [3.4, 1.5, 1.1, 1], [0.9, -3.4, 1.2, 1]]) {
    for (const [group, g] of [[summer, rocks[k][0]], [wintry, rocks[k][1]]]) {
      const m = place(g, group, x, z, s, x * 3);
      m.castShadow = m.receiveShadow = true;
    }
  }
  const mushroom = mergeGeometries([
    plain(paint(new THREE.CylinderGeometry(0.014, 0.020, 0.075, 12).translate(0, 0.035, 0), () => col('#efe4cf'))),
    plain(paint(new THREE.SphereGeometry(0.048, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 0.82, 1).translate(0, 0.062, 0), (x, y, z) => {
      const a = Math.atan2(z, x), q = Math.hypot(x, z) / 0.048;
      const dot = Math.sin(a * 5 + (q > 0.55 ? 0 : 1.2)) > 0.72 && Math.abs(q - (q > 0.55 ? 0.78 : 0.34)) < 0.13;
      return col(dot ? '#fbf1df' : '#c23a22');
    })),
  ]);
  for (const [x, z, s] of [[-1.5, -1.05, 1.25], [-1.42, -1.16, 0.8], [2.02, -1.55, 1.1], [2.1, -1.42, 0.7], [-2.9, 1.25, 1.2]]) place(mushroom, summer, x, z, s, x).castShadow = true;
  const flowerGeo = (c) => {
    const parts = [plain(paint(new THREE.CylinderGeometry(0.0022, 0.003, 0.11, 5).translate(0, 0.055, 0), () => col('#6c8a35')))];
    for (let i = 0; i < 6; i++) {
      parts.push(plain(paint(new THREE.SphereGeometry(0.0105, 8, 6).scale(1.5, 0.35, 0.8).translate(0.015, 0, 0).rotateY((i * Math.PI) / 3).translate(0, 0.112, 0), () => col(c))));
    }
    parts.push(plain(paint(new THREE.SphereGeometry(0.0085, 8, 6).translate(0, 0.114, 0), () => col('#f3b431'))));
    return mergeGeometries(parts);
  };
  for (const [c, seed] of [['#fdf6ea', 21], ['#f4c6d6', 33], ['#cfd6ff', 45]]) {
    const n = lite ? 20 : 46, f = new THREE.InstancedMesh(flowerGeo(c), solid, n), Q = rng(seed), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const cx = [-2.6, 2.6, -1.4, 3.3, 0.4][i % 5], cz = [-2.2, -2.9, 2.9, 0.2, -4.2][i % 5];
      const x = cx + (Q() - 0.5) * 1.9, z = cz + (Q() - 0.5) * 1.6;
      m.compose(new THREE.Vector3(x, groundHeight(x, z), z), q.setFromEuler(new THREE.Euler((Q() - 0.5) * 0.4, Q() * 6, (Q() - 0.5) * 0.4)), new THREE.Vector3().setScalar(0.8 + 0.7 * Q()));
      f.setMatrixAt(i, m);
    }
    f.frustumCulled = false;
    summer.add(f);
  }
  const acorn = mergeGeometries([
    plain(paint(new THREE.SphereGeometry(0.017, 16, 12).scale(1, 1.55, 1), (x, y) => col('#a8702f').lerp(col('#dca95c'), THREE.MathUtils.clamp(0.5 + y * 30, 0, 1)))),
    plain(paint(new THREE.SphereGeometry(0.0188, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.48).translate(0, 0.010, 0), () => col('#5f4024'))),
    plain(paint(new THREE.CylinderGeometry(0.002, 0.003, 0.014, 6).translate(0, 0.028, 0), () => col('#5f4024'))),
  ]);
  for (let i = 0; i < 9; i++) {
    const a = R() * 6.28, r = 0.75 + 1.3 * R();
    const m = place(acorn, summer, r * Math.cos(a), r * Math.sin(a), 1.1, a);
    m.position.y += 0.014;
    m.rotation.z = 1.35 + 0.3 * R();
    m.castShadow = true;
  }

  // ---- Christmas: a decorated tree, presents, lights strung between the pines
  const bulbs = [];
  {
    const tree = new THREE.Group();
    tree.position.set(-1.75, groundHeight(-1.75, -2.35), -2.35);
    tree.scale.setScalar(0.86);
    branch(-1.75, -2.35, 0.86, 0, 9, false);
    const body = new THREE.Mesh(pine(9, false), solid);
    body.castShadow = true;
    tree.add(body);
    const Q = rng(77);
    const ballGeo = new THREE.SphereGeometry(0.045, 20, 14);
    const ballMats = ['#c8202c', '#e4b04a', '#2f7a53', '#e9edf5'].map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, metalness: 0.55, clearcoat: 1 }));
    const TIERS = 8;
    for (let i = 0; i < 40; i++) {
      const tier = Math.floor(Q() ** 1.2 * (TIERS - 1)), t = tier / (TIERS - 1), a = i * 2.399;
      const r = (1.12 * (1 - t) ** 0.85 + 0.12) * 1.02, y = 0.72 + tier * 0.36 - 0.36;
      const b = new THREE.Mesh(ballGeo, ballMats[i % 4]);
      b.position.set(r * Math.cos(a), y + 0.03, r * Math.sin(a));
      tree.add(b);
    }
    for (let i = 0; i < 130; i++) {
      const u = i / 130, y = 0.42 + 2.75 * u, r = 1.13 * (1 - u) ** 0.9 + 0.06, a = u * Math.PI * 2 * 7;
      bulbs.push([tree.position.x + 0.86 * r * Math.cos(a), tree.position.y + 0.86 * y, tree.position.z + 0.86 * r * Math.sin(a), i]);
    }
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.062 : 0.15, a = Math.PI / 2 + (i * Math.PI) / 5;
      starShape[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
    }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.03, bevelSize: 0.012, bevelThickness: 0.012 }), new THREE.MeshStandardMaterial({ color: '#ffd56b', emissive: '#ffb638', emissiveIntensity: 1.4, roughness: 0.35, metalness: 0.4 }));
    star.position.set(0, 3.62, 0);
    tree.add(star);
    wintry.add(tree);
    const present = (w, h, d, paper, ribbon, x, z, ry) => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: paper, roughness: 0.55 }));
      const rib = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.3, metalness: 0.25 });
      g.add(box, new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 1.015, d * 1.015).translate(0, h / 2, 0), rib), new THREE.Mesh(new THREE.BoxGeometry(w * 1.015, h * 1.015, d * 0.16).translate(0, h / 2, 0), rib));
      for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.TorusGeometry(w * 0.13, w * 0.035, 8, 20).scale(1.4, 0.9, 1).rotateZ(s * 0.5).translate(s * w * 0.15, h + w * 0.10, 0), rib));
      g.position.set(x, groundHeight(x, z), z);
      g.rotation.y = ry;
      g.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
      wintry.add(g);
    };
    present(0.34, 0.24, 0.28, '#b3202b', '#f0c867', -1.05, -1.50, 0.4);
    present(0.24, 0.32, 0.24, '#24583f', '#f6efe2', -1.45, -1.28, -0.3);
    present(0.20, 0.15, 0.20, '#f2ece0', '#b3202b', -0.86, -1.22, 0.9);
    present(0.28, 0.20, 0.36, '#2f4a7d', '#e9edf5', -2.45, -1.45, 0.2);
    // garlands of warm lights through the trees behind
    const poles = [[-4.6, 2.9, -5.2], [-1.2, 3.3, -6.6], [2.4, 2.9, -6.6], [5.4, 3.2, -5.2], [7.8, 2.8, -2.2]];
    for (let k = 0; k < poles.length - 1; k++) {
      for (let i = 0; i < 26; i++) {
        const t = i / 26, a = poles[k], b = poles[k + 1];
        bulbs.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.75 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t, i]);
      }
    }
  }

  {
    const mat = new THREE.MeshStandardMaterial({ map: twig, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.85 });
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.2, 0), mat, boughs.length);
    const m = new THREE.Matrix4(), b = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    boughs.forEach((c, i) => {
      const side = new THREE.Vector3().crossVectors(c.out, up).normalize(), n = new THREE.Vector3().crossVectors(side, c.out).normalize();
      q.setFromRotationMatrix(b.makeBasis(side, c.out, n)).premultiply(new THREE.Quaternion().setFromAxisAngle(c.out, c.roll));
      mesh.setMatrixAt(i, m.compose(c.p, q, new THREE.Vector3().setScalar(c.size)));
      mesh.setColorAt(i, c.color);
    });
    mesh.frustumCulled = false;
    wintry.add(mesh);
  }

  // ---------------------------------------------------------------- glowing and floating points
  const pointsU = { uTime: grassU.uTime, uPx: { value: 1 }, uCentre: { value: new THREE.Vector3() } };
  function points(n, fill, { vertex, fragment, blending = THREE.NormalBlending }) {
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3), S = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) fill(i, P, S);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(S, 4));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: pointsU, transparent: true, depthWrite: false, blending,
      vertexShader: `attribute vec4 seed; uniform float uTime, uPx; uniform vec3 uCentre; varying vec4 vS; varying float vA; void main(){ vS = seed; vec3 p = position; float size; ${vertex}
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = clamp(size * uPx / -mv.z, 1.0, 90.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vS; varying float vA; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; ${fragment} }`,
    }));
    pts.frustumCulled = false;
    pts.renderOrder = 60; // after the fur
    return pts;
  }
  const Rp = rng(99);
  const box = (i, P, S) => { P.set([Rp() * 9 - 4.5, Rp() * 5, Rp() * 9 - 4.5], i * 3); S.set([Rp(), Rp(), Rp(), Rp()], i * 4); };
  const wrap = 'p.xz = mod(p.xz - uCentre.xz + 4.5, 9.0) - 4.5 + uCentre.xz;'; // a box of weather that travels with the squirrel
  const snow = points(900, box, {
    vertex: `p.y = mod(p.y - uTime * (0.32 + 0.30 * seed.x), 5.0); p.x += 0.35 * sin(uTime * 0.6 + seed.y * 20.0) + 0.12 * uTime; p.z += 0.25 * cos(uTime * 0.5 + seed.z * 20.0); ${wrap}
      size = 0.010 + 0.016 * seed.w; vA = smoothstep(0.0, 0.3, p.y) * smoothstep(5.0, 4.2, p.y);`,
    fragment: 'gl_FragColor = vec4(1.0, 1.0, 1.0, 0.9 * vA * (1.0 - d * d));',
  });
  wintry.add(snow);
  const motes = points(70, box, {
    vertex: `p.y = 0.15 + mod(p.y * 0.5 + 0.03 * uTime * (0.4 + seed.x), 2.4); p.x += 0.4 * sin(uTime * 0.23 + seed.y * 20.0); p.z += 0.4 * cos(uTime * 0.19 + seed.z * 20.0); ${wrap}
      size = 0.012 + 0.014 * seed.w; vA = 0.35 + 0.65 * sin(uTime * (0.6 + seed.x) + seed.y * 30.0);`,
    fragment: 'gl_FragColor = vec4(1.0, 0.92, 0.66, 0.55 * max(vA, 0.0) * (1.0 - d) * (1.0 - d));',
    blending: THREE.AdditiveBlending,
  });
  const leaves = points(26, box, {
    vertex: `p.y = mod(p.y - uTime * (0.16 + 0.16 * seed.x), 5.0); p.x += 0.6 * sin(uTime * 0.7 + seed.y * 20.0); p.z += 0.4 * cos(uTime * 0.6 + seed.z * 20.0); ${wrap}
      size = 0.055 + 0.030 * seed.w; vA = uTime * (1.0 + 2.0 * seed.x) + seed.y * 30.0;`,
    fragment: `float c = cos(vA), s = sin(vA); vec2 r = mat2(c, -s, s, c) * q; r.y /= 0.35 + 0.65 * abs(sin(vA * 0.7));
      if (abs(r.y) > 0.42 * (1.0 - r.x * r.x)) discard; vec3 k = mix(vec3(0.80, 0.33, 0.06), vec3(0.93, 0.66, 0.16), vS.z); gl_FragColor = vec4(k * (0.75 + 0.35 * step(0.0, r.y)), 1.0);
      #include <colorspace_fragment>`,
  });
  summer.add(motes, leaves);
  const lights = points(bulbs.length, (i, P, S) => { P.set(bulbs[i].slice(0, 3), i * 3); S.set([Rp(), Rp(), Rp(), bulbs[i][3] % 4], i * 4); }, {
    vertex: 'size = 0.17; vA = 0.62 + 0.38 * sin(uTime * (1.2 + 2.0 * seed.x) + seed.y * 30.0);',
    fragment: `vec3 k = vS.w < 0.5 ? vec3(1.0, 0.62, 0.22) : vS.w < 1.5 ? vec3(1.0, 0.24, 0.16) : vS.w < 2.5 ? vec3(1.0, 0.78, 0.36) : vec3(0.40, 0.85, 0.42);
      float core = smoothstep(0.045, 0.0, d); float halo = pow(1.0 - d, 5.0) * 0.55; gl_FragColor = vec4((k * halo + mix(k, vec3(1.0), 0.75) * core) * vA, 1.0);`,
    blending: THREE.AdditiveBlending,
  });
  wintry.add(lights);
  const glow = new THREE.PointLight('#ffb56b', 0, 4.5, 1.6); // the tree lights warm the snow around it
  glow.position.set(-1.5, 1.0, -1.7);
  world.add(glow);

  for (const g of [summer, wintry]) g.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); } });

  // ---------------------------------------------------------------- seasons
  const pmrem = new THREE.PMREMGenerator(renderer);
  let env = null;
  let isWinter = null;
  function setWinter(on) {
    if (on === isWinter) return;
    isWinter = on;
    const L = on ? LOOK.winter : LOOK.summer;
    skyU.top.value.set(L.top);
    skyU.mid.value.set(L.mid);
    skyU.low.value.set(L.low);
    skyU.sunCol.value.set(L.sun);
    scene.fog.color.set(L.fog);
    scene.fog.near = L.fogNear;
    scene.fog.far = L.fogFar;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    rim.color.set(L.rim);
    rim.intensity = L.rimI;
    hemi.color.set(L.sky);
    hemi.groundColor.set(L.earth);
    hemi.intensity = L.hemiI;
    glow.intensity = on ? 2.2 : 0;
    groundU.uSnow.value = on ? 1 : 0;
    summer.visible = !on;
    wintry.visible = on;
    grass.count = on ? GRASS / 5 : GRASS;
    // reflections and soft fill come from the same sky, plus two window-like panels that give the eyes a catch-light
    const s = new THREE.Scene();
    const dome = sky.clone();
    s.add(dome);
    const lowHalf = new THREE.Mesh(new THREE.CircleGeometry(30, 24).rotateX(-Math.PI / 2).translate(0, -1.2, 0), new THREE.MeshBasicMaterial({ color: on ? '#c3cde0' : '#6d7544' }));
    s.add(lowHalf);
    for (const [x, y, z, w, h, k] of [[-5, 6, 6, 4.5, 4.5, 5], [6, 4, 4, 1.6, 4, 2.2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(L.sun).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0.6, 0);
      s.add(m);
    }
    if (env) env.dispose();
    env = pmrem.fromScene(s, 0.02);
    scene.environment = env.texture;
    scene.environmentIntensity = L.env;
  }
  setWinter(winter);

  const lookDir = new THREE.Vector3();
  return {
    ground,
    sun,
    rim,
    setWinter,
    get winter() {
      return isWinter;
    },
    update(dt, focus, camera) {
      grassU.uTime.value += dt;
      grassU.uFeet.value.copy(focus);
      pointsU.uCentre.value.copy(focus);
      pointsU.uPx.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      rig.position.copy(focus);
      camera.getWorldDirection(lookDir);
      back.rotation.y = Math.atan2(-lookDir.x, -lookDir.z);
      sky.position.set(camera.position.x, 0, camera.position.z);
    },
  };
}
