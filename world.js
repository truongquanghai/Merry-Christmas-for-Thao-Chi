/* world.js — the 3D world. Units are metres, gravity is 9.81 m/s². */
window.createWorld = function (canvas, opts) {
"use strict";
const T = window.THREE, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const TAU = Math.PI * 2, G = 9.81;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const mobileLike = matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const lowMemory = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
const lite = mobileLike || lowMemory || Math.min(innerWidth, innerHeight) < 700;
let reduced = opts.reduced;

/* ---------- renderer: linear light, filmic tone curve, soft shadows ---------- */
const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
let pixelRatio = Math.min(devicePixelRatio || 1, lite ? 0.72 : 0.9);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = false; // Real-time shadows are disproportionately expensive on mobile GPUs.
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
scene.fog = new T.FogExp2(0x0c1428, .026);
const camera = new T.PerspectiveCamera(55, 1, .1, 400);
const pmrem = new T.PMREMGenerator(renderer);
const envMap = pmrem.fromScene(new T.RoomEnvironment(), .04).texture;   // reflections for metal and satin

const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(2, 2, { type: T.UnsignedByteType, samples: 0 }));
composer.addPass(new T.RenderPass(scene, camera));
const bloom = new T.UnrealBloomPass(new T.Vector2(2, 2), lite ? .24 : .32, .45, .98);
const bloomSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSize(w / (lite ? 5 : 3), h / (lite ? 5 : 3));        // the glow is soft, half resolution is enough
composer.addPass(bloom);
composer.addPass(new T.OutputPass());

/* ---------- textures painted at run time ---------- */
function tex(w, h, paint, color = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  if (color) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const dot = tex(64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#fff"); r.addColorStop(.3, "rgba(255,255,255,.7)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
const needleTex = tex(512, 256, g => {
  g.lineCap = "round";
  const needles = (x, y, ang, len, n) => {
    for (let i = 0; i < n; i++) {
      const k = i / n, px = x + Math.cos(ang) * len * k, py = y + Math.sin(ang) * len * k;
      for (const s of [-1, 1]) {
        const a = ang + s * rand(.6, 1.1), l = rand(14, 30) * (1 - k * .45);
        g.strokeStyle = `hsl(${rand(150, 185)},${rand(22, 40)}%,${rand(12, 27)}%)`; g.lineWidth = rand(2, 3.6);
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke();
      }
    }
    g.strokeStyle = "#2a1c14"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  };
  for (let i = 0; i < 13; i++) {
    const x = 20 + i * 33, len = 115 * (1 - i / 16);
    for (const s of [-1, 1]) needles(x, 128, s * rand(.55, .85), len, 22);
  }
  needles(4, 128, 0, 490, 80);
});
const snowTex = tex(512, 256, g => {
  for (let i = 0; i < 300; i++) {
    const x = rand(30, 470), spread = 85 * (1 - x / 560), y = 128 + rand(-spread, spread) * rand(.2, 1), r = rand(6, 19) * (1 - x / 900);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, "rgba(244,248,255,.96)"); grd.addColorStop(.65, "rgba(228,236,252,.85)"); grd.addColorStop(1, "rgba(220,230,250,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
});
const grain = tex(256, 256, (g, w, h) => {
  const d = g.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) { const v = 100 + Math.random() * 110; d.data.set([v, v, v, 255], i); }
  g.putImageData(d, 0, 0);
}, false);
grain.wrapS = grain.wrapT = T.RepeatWrapping;

/* ---------- materials ---------- */
const std = o => new T.MeshStandardMaterial(o);
const needleMat = std({ map: needleTex, alphaTest: .45, side: T.DoubleSide, roughness: .85 });
const snowCardMat = std({ map: snowTex, alphaTest: .4, side: T.DoubleSide, roughness: .7, color: 0xcfdcf5 });
const barkMat = std({ color: 0x241710, roughness: 1 });
const goldMat = std({ color: 0xe3bd6e, metalness: 1, roughness: .24, envMap, envMapIntensity: 1.1 });
const wineMat = std({ color: 0x8c1f3f, metalness: .85, roughness: .2, envMap });
const pearlMat = std({ color: 0xdfe4ee, metalness: .9, roughness: .28, envMap });
const velvet = new T.MeshPhysicalMaterial({ color: 0x651b32, roughness: .62, sheen: 1, sheenColor: new T.Color(0xc4486c), sheenRoughness: .4, envMap, envMapIntensity: .35, bumpMap: grain, bumpScale: .4 });
const satin = new T.MeshPhysicalMaterial({ color: 0xd9b36a, metalness: .85, roughness: .3, envMap, clearcoat: .5, side: T.DoubleSide });

/* ---------- sky: gradient, aurora, moon, stars ---------- */
const uTime = { value: 0 };
const moonDir = V(-.42, .46, -.78).normalize();
const sky = new T.Mesh(new T.SphereGeometry(180, 48, 24), new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { uTime, uMoon: { value: moonDir }, uAurora: { value: .0 } },
  vertexShader: `varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float uTime,uAurora; uniform vec3 uMoon; varying vec3 d;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){
      vec3 v=normalize(d); float y=max(v.y,0.);
      vec3 c=mix(vec3(.0075,.0125,.033),vec3(.0006,.0012,.006),pow(y,.45));
      float a=atan(v.x,-v.z);
      float band=n(vec2(a*3.+uTime*.03,uTime*.05))*.22+.24;
      float curtain=smoothstep(.0,.05,y-band+.1)*exp(-max(y-band,0.)*7.);
      float folds=pow(n(vec2(a*16.+n(vec2(a*4.,uTime*.08))*5.,uTime*.12)),2.);
      c+=mix(vec3(.01,.16,.11),vec3(.05,.03,.14),smoothstep(band,band+.25,y))*curtain*folds*uAurora;
      float m=max(dot(v,uMoon),0.);
      float disc=smoothstep(.99955,.99972,m);
      c+=vec3(1.5,1.55,1.7)*disc*(.75+.25*n(v.xy*140.));
      c+=vec3(.12,.16,.28)*pow(m,220.)+vec3(.02,.03,.06)*pow(m,14.);
      gl_FragColor=vec4(c,1.);
    }`
}));
sky.renderOrder = -2; scene.add(sky);
const starMat = new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
  uniforms: { uTime, uShow: { value: 0 }, uPR: { value: pixelRatio } },
  vertexShader: `attribute vec3 k; uniform float uTime,uShow,uPR; varying float a;
    void main(){ a=(.55+.45*sin(uTime*k.y+k.z))*clamp(uShow-k.x*4.,0.,1.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=(1.2+k.x*k.x*3.4)*uPR; }`,
  fragmentShader: `varying float a; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.85,.9,1.)*a*smoothstep(.5,.0,r)*1.3,1.); }`
});
{
  const n = lite ? 650 : 1050, p = [], k = [];
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), y = Math.pow(Math.random(), .8), r = Math.sqrt(1 - y * y);
    p.push(Math.cos(a) * r * 170, y * 170 + 2, Math.sin(a) * r * 170); k.push(Math.random(), rand(.6, 3), rand(0, TAU));
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("k", new T.Float32BufferAttribute(k, 3));
  const s = new T.Points(g, starMat); s.renderOrder = -1; s.frustumCulled = false; scene.add(s);
}

/* ---------- light: one moon (casts the shadows), sky fill, warm local sources ---------- */
const hemi = new T.HemisphereLight(0x5d78b8, 0x1b1c2a, .85); scene.add(hemi);
const moon = new T.DirectionalLight(0xaac2ff, 1.7);
moon.castShadow = true;
moon.shadow.mapSize.setScalar(1024);
Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
moon.shadow.bias = -.0006; moon.shadow.normalBias = .03;
scene.add(moon, moon.target);
const point = (color, dist) => { const l = new T.PointLight(color, 0, dist, 2); scene.add(l); return l; };   // decay 2 = inverse-square law

/* ---------- terrain ---------- */
const TREE = V(0, 0, -30), BOX = V(0, 0, -25.6);
const pathX = z => Math.sin(z * .13) * 1.3 * smooth(clamp((z + 14) / 14));
function groundY(x, z) {
  const d = Math.abs(x - pathX(z)), bank = smooth(clamp((d - .9) / 3));
  let y = (Math.sin(x * .31 + 1.7) * Math.cos(z * .23) * .55 + Math.sin(x * .9 + z * .7) * .12) * bank;
  return y * smooth(clamp((Math.hypot(x, z - TREE.z) - 4) / 5));
}
{
  const g = new T.PlaneGeometry(220, 220, 260, 260).rotateX(-Math.PI / 2).translate(0, 0, -30), p = g.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.abs(x - pathX(z));
    p.setY(i, groundY(x, z) - (d < .9 ? .05 : 0) + Math.sin(x * 7.3) * Math.sin(z * 6.1) * (d < .9 ? .012 : 0));
    const trod = d < .95 ? .72 + .12 * Math.random() : 1;
    c.push(.78 * trod, .83 * trod, .95 * trod);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
  const bump = grain.clone(); bump.repeat.set(90, 90); bump.needsUpdate = true;
  const m = new T.Mesh(g, std({ vertexColors: true, roughness: .82, bumpMap: bump, bumpScale: 1.1 }));
  m.receiveShadow = true; scene.add(m);
}

/* ---------- conifers: every branch droops under its own snow load ---------- */
function pineGeometry(h, radius, whorls, per) {
  const needles = [], snow = [];
  const card = (len, wid, droop, yaw, y, lift) => {
    const g = new T.PlaneGeometry(1, 1, 5, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i) + .5, v = p.getY(i), x = s * len;
      const sag = -droop * len * Math.sin(Math.min(1, s * 1.15) * Math.PI * .62) + Math.pow(s, 4) * len * .12;
      p.setXYZ(i, x, sag + (v === 0 ? wid * .13 : -wid * .05) + lift, v * wid * (1 - s * .35));
    }
    g.rotateY(yaw); g.translate(0, y, 0); g.computeVertexNormals();
    return g;
  };
  for (let w = 0; w < whorls; w++) {
    const k = w / whorls, y = h * (.12 + .86 * k), len = radius * Math.pow(1 - k, .82) + .22;
    for (let b = 0; b < per; b++) {
      const yaw = b / per * TAU + w * 2.399 + rand(-.2, .2), l = len * rand(.8, 1.12), droop = .34 - k * .2 + rand(-.05, .08), dy = rand(-.12, .12);
      needles.push(card(l, l * .72, droop, yaw, y + dy, 0));
      if (Math.random() < .72) snow.push(card(l * .93, l * .6, droop, yaw, y + dy, .035));
    }
  }
  for (let i = 0; i < 4; i++) needles.push(new T.PlaneGeometry(radius * .3, h * .14).rotateY(i * Math.PI / 4).translate(0, h * .99, 0));
  return { needles: T.mergeGeometries(needles), snow: T.mergeGeometries(snow), trunk: new T.CylinderGeometry(.03, radius * .09, h * .95, 7).translate(0, h * .47, 0) };
}
const sway = { value: 0 };
for (const mat of [needleMat, snowCardMat]) mat.onBeforeCompile = s => {
  s.uniforms.uTime = uTime; s.uniforms.uSway = sway;
  s.vertexShader = "uniform float uTime,uSway;\n" + s.vertexShader.replace("#include <begin_vertex>",
    `#include <begin_vertex>
     float reach=length(position.xz);
     transformed.y+=sin(uTime*1.7+position.y*2.1+position.x*3.)*.012*reach*uSway;
     transformed.x+=sin(uTime*.9+position.y)*.006*position.y*uSway;`);
};

const forestSpots = [];
{
  const count = lite ? 24 : 52, variants = [pineGeometry(6, 1.9, 17, 6), pineGeometry(7.5, 2.1, 20, 6), pineGeometry(5, 1.7, 14, 6)];
  const spots = [[], [], []];
  let tries = 0, n = 0;
  while (n < count && tries++ < 6000) {
    const z = rand(-62, 16), x = rand(-30, 30), d = Math.abs(x - pathX(z));
    if (d < 3.4 || Math.hypot(x, z - TREE.z) < 8.5 || Math.hypot(x - 8.4, z + 17) < 5) continue;
    if (forestSpots.some(o => Math.hypot(o.x - x, o.z - z) < 2.3)) continue;
    const s = { x, z, v: n % 3, s: rand(.7, 1.25), r: rand(0, TAU) };
    forestSpots.push(s); spots[s.v].push(s); n++;
  }
  const dummy = new T.Object3D();
  variants.forEach((v, vi) => {
    for (const [geo, mat] of [[v.needles, needleMat], [v.snow, snowCardMat], [v.trunk, barkMat]]) {
      const m = new T.InstancedMesh(geo, mat, spots[vi].length);
      spots[vi].forEach((s, i) => {
        dummy.position.set(s.x, groundY(s.x, s.z) - .1, s.z); dummy.rotation.y = s.r; dummy.scale.setScalar(s.s); dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.receiveShadow = true; m.frustumCulled = false; scene.add(m);   // the forest casts no shadow: far too costly
    }
  });
}

/* ---------- distant mountains, a cabin, path lanterns ---------- */
{
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, g = new T.ConeGeometry(rand(22, 36), rand(14, 30), 9, 5), p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const k = Math.sin(j * 12.9898) * 43758.5453 % 1; p.setX(j, p.getX(j) + k * 3); p.setY(j, p.getY(j) + k * 2); }
    g.computeVertexNormals();
    const m = new T.Mesh(g, std({ color: 0x8ea2c8, roughness: 1, flatShading: true }));
    m.position.set(Math.cos(a) * 105, 4, -30 + Math.sin(a) * 105); scene.add(m);
  }
}
const cabinLight = point(0xffa648, 14);
{
  const cabin = new T.Group(), wood = std({ color: 0x3a2318, roughness: .95, bumpMap: grain, bumpScale: 2 }), snowM = std({ color: 0xdbe6fb, roughness: .8 });
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = m.receiveShadow = true; cabin.add(m); return m; };
  for (let i = 0; i < 9; i++) add(new T.CylinderGeometry(.14, .14, 3.4, 10).rotateZ(Math.PI / 2), wood, 0, .14 + i * .24, 1.2);
  add(new T.BoxGeometry(3.1, 2.2, 2.3), wood, 0, 1.1, 0);
  const gable = new T.Shape([new T.Vector2(-1.6, 0), new T.Vector2(1.6, 0), new T.Vector2(0, 1.2)]);
  add(new T.ExtrudeGeometry(gable, { depth: 2.3, bevelEnabled: false }), wood, 0, 2.2, -1.15);
  for (const s of [-1, 1]) add(new T.BoxGeometry(2.3, .2, 2.9), snowM, s * .9, 2.88, 0, -s * .645);
  add(new T.BoxGeometry(.36, 1, .36), wood, .8, 3.1, -.4);
  const glow = new T.MeshBasicMaterial({ color: new T.Color(3.2, 1.7, .55) });
  for (const x of [-.8, .8]) { add(new T.PlaneGeometry(.6, .6), glow, x, 1.25, 1.36); add(new T.BoxGeometry(.05, .6, .03), wood, x, 1.25, 1.37); add(new T.BoxGeometry(.6, .05, .03), wood, x, 1.25, 1.37); add(new T.BoxGeometry(.72, .08, .14), snowM, x, .9, 1.38); }
  cabin.position.set(8.4, groundY(8.4, -17) - .1, -17); cabin.rotation.y = -.75; scene.add(cabin);
  cabinLight.position.set(7.2, 1.3, -15.8); cabinLight.intensity = 9;
}
const lanterns = [], lanternLights = (lite ? [0, 1] : [0, 1, 2, 3]).map(() => point(0xffb35a, 9));
{
  const post = std({ color: 0x15100c, metalness: .7, roughness: .5 }), flame = new T.MeshBasicMaterial({ color: new T.Color(5, 2.7, .9) });
  for (let i = 0; i < 13; i++) {
    const z = 7 - i * 2.5, x = pathX(z) + (i % 2 ? 1.35 : -1.35), y = groundY(x, z);
    const stick = new T.Mesh(new T.CylinderGeometry(.025, .035, .7, 6), post); stick.position.set(x, y + .35, z);
    const bulb = new T.Mesh(new T.SphereGeometry(.07, 12, 8), flame); bulb.position.set(x, y + .76, z);
    const cap = new T.Mesh(new T.ConeGeometry(.14, .1, 8), post); cap.position.set(x, y + .87, z);
    stick.castShadow = true; scene.add(stick, bulb, cap); lanterns.push({ x, y: y + .76, z, p: rand(0, TAU) });
  }
  // fairy lights in the forest
  const nearTrees = forestSpots.filter(s => Math.abs(s.x) < 9 && s.z > -30).slice(0, 26);
  const m = new T.InstancedMesh(new T.SphereGeometry(.035, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4.5, 2.6, .8) }), nearTrees.length * 36);
  const d = new T.Object3D(); let i = 0;
  for (const s of nearTrees) for (let j = 0; j < 36; j++) {
    const k = j / 36, a = j * 1.9, r = (1.75 * (1 - k) + .15) * s.s * .9;
    d.position.set(s.x + Math.cos(a) * r, groundY(s.x, s.z) + (.9 + k * 4.4) * s.s, s.z + Math.sin(a) * r); d.updateMatrix(); m.setMatrixAt(i++, d.matrix);
  }
  scene.add(m);
}

/* ---------- the Christmas tree ---------- */
const treeSatin = satin.clone();
let glow = 1, dim = false;
const HERO_H = 7.4, HERO_R = 2.55;
const hero = new T.Group(); hero.position.copy(TREE); scene.add(hero);
const heroLights = [point(0xffb459, 14), point(0xffb459, 12), point(0xffc978, 10)];
heroLights[0].position.set(.9, 1.7, TREE.z + 2.7); heroLights[1].position.set(-.9, 3.7, TREE.z + 2.1); heroLights[2].position.set(0, HERO_H + .2, TREE.z + .7);
const ornaments = [], bulbs = [];
let bulbMesh, starMesh, lit = 0, litRate = 0;
{
  const geo = pineGeometry(HERO_H, HERO_R, lite ? 30 : 38, 9);
  for (const [g, m] of [[geo.needles, needleMat], [geo.snow, snowCardMat], [geo.trunk, barkMat]]) {
    const mesh = new T.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; hero.add(mesh);
  }
  const surface = (k, a, out = 1) => { const r = (HERO_R * Math.pow(1 - k, .82) + .18) * out; return V(Math.cos(a) * r, HERO_H * (.12 + .86 * k) - .28 * (1 - k), Math.sin(a) * r); };
  const ball = new T.SphereGeometry(1, 24, 16), cap = new T.CylinderGeometry(.32, .32, .3, 10).translate(0, 1.05, 0), string = new T.CylinderGeometry(.03, .03, 1, 4).translate(0, 1.7, 0);
  for (let i = 0; i < (lite ? 42 : 58); i++) {
    const k = .03 + .84 * ((i * .7548 + .1) % 1), a = i * 2.399, r = .15 - k * .07;
    const pivot = new T.Group(); pivot.position.copy(surface(k, a, .99)); pivot.position.y += r * 1.6;
    const o = new T.Group(); o.position.y = -r * 2.2; o.scale.setScalar(r);
    o.add(new T.Mesh(ball, i % 4 === 0 ? wineMat : i % 7 === 0 ? pearlMat : goldMat), new T.Mesh(cap, goldMat), new T.Mesh(string, goldMat));
    o.children[0].castShadow = true;
    pivot.add(o); hero.add(pivot);
    ornaments.push({ pivot, len: r * 2.6, ax: 0, az: 0, vx: rand(-.5, .5), vz: rand(-.5, .5) });
  }
  const pts = [];
  for (let i = 0; i <= 160; i++) { const k = i / 160 * .9; pts.push(surface(k, k * TAU * 4.2, 1.05 - .025 * Math.abs(Math.sin(i * .5)))); }
  const curve = new T.CatmullRomCurve3(pts);
  const rg = new T.TubeGeometry(curve, 420, .035, 6); const ribbon = new T.Mesh(rg, treeSatin); ribbon.castShadow = true; hero.add(ribbon);
  for (let i = 0; i < (lite ? 130 : 180); i++) { const k = i / 230, a = i * .61; bulbs.push({ p: surface(k * .97, a, 1.02 + rand(-.05, .02)), k, f: rand(0, TAU) }); }
  bulbMesh = new T.InstancedMesh(new T.SphereGeometry(.048, 8, 6), new T.MeshBasicMaterial(), bulbs.length);
  const d = new T.Object3D();
  bulbs.forEach((b, i) => { d.position.copy(b.p); d.updateMatrix(); bulbMesh.setMatrixAt(i, d.matrix); bulbMesh.setColorAt(i, new T.Color(.05, .04, .03)); });
  hero.add(bulbMesh);
  const s = new T.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .15 : .36; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  starMesh = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .07, bevelThickness: .04, bevelSize: .03, bevelSegments: 2 }).translate(0, 0, -.035),
    std({ color: 0xd6b875, metalness: 1, roughness: .2, envMap, emissive: 0xffc461, emissiveIntensity: 0 }));
  starMesh.position.set(0, HERO_H + .28, 0); hero.add(starMesh);
}

/* ---------- gift box: hollow body, rigid-body lid, cloth ribbon ---------- */
const BW = .92, BH = .62, LH = .2;
const gift = new T.Group(); gift.position.copy(BOX); gift.visible = false; scene.add(gift);
const mesh = (geo, mat, x, y, z, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
const body = new T.Group(); gift.add(body);
for (const s of [-1, 1]) {
  mesh(new T.RoundedBoxGeometry(BW, BH, .05, 3, .02), velvet, 0, BH / 2, s * (BW / 2 - .025), body);
  mesh(new T.RoundedBoxGeometry(.05, BH, BW, 3, .02), velvet, s * (BW / 2 - .025), BH / 2, 0, body);
}
mesh(new T.BoxGeometry(BW - .08, .04, BW - .08), velvet, 0, .03, 0, body);
const inner = mesh(new T.PlaneGeometry(BW - .1, BW - .1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x000000 }), 0, BH * .45, 0, body);
const lid = new T.Group(); gift.add(lid);
mesh(new T.RoundedBoxGeometry(BW + .07, LH, BW + .07, 4, .03), velvet, 0, 0, 0, lid);
mesh(new T.BoxGeometry(.15, .012, BW + .085), satin, 0, LH / 2, 0, lid);
mesh(new T.BoxGeometry(BW + .085, .012, .15), satin, 0, LH / 2 + .001, 0, lid);
for (const s of [-1, 1]) { mesh(new T.BoxGeometry(.15, LH, .012), satin, 0, 0, s * (BW / 2 + .038), lid); mesh(new T.BoxGeometry(.012, LH, .15), satin, s * (BW / 2 + .038), 0, 0, lid); }
const knot = mesh(new T.SphereGeometry(.085, 20, 14), satin, 0, BH + LH + .05, 0, gift); knot.scale.set(1.2, .8, 1);
const rest = () => { lid.position.set(0, BH + LH / 2 - .02, 0); lid.quaternion.identity(); };
const rb = { on: false, v: V(), w: V() };
function stepLid(h) {
  if (!rb.on) return;
  rb.v.y -= G * h; rb.v.multiplyScalar(1 - .12 * h); rb.w.multiplyScalar(1 - .15 * h);
  lid.position.addScaledVector(rb.v, h);
  const ang = rb.w.length();
  if (ang > 1e-5) lid.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(rb.w.clone().divideScalar(ang), ang * h));
  // impulse-based contact with the snow: each corner that sinks pushes back
  const hx = (BW + .07) / 2, hy = LH / 2, invI = V(3 / (hy * hy + hx * hx), 3 / (hx * hx * 2), 3 / (hy * hy + hx * hx));
  const qi = lid.quaternion.clone().invert(), inertia = u => u.applyQuaternion(qi).multiply(invI).applyQuaternion(lid.quaternion);
  let touching = 0, sink = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const r = V(sx * hx, sy * hy, sz * hx).applyQuaternion(lid.quaternion), depth = -(lid.position.y + r.y);
    if (depth <= 0) continue;
    touching++; sink = Math.max(sink, depth);
    const vc = rb.w.clone().cross(r).add(rb.v);
    const impulse = (dir, want) => {
      const k = 1 + inertia(r.clone().cross(dir)).cross(r).dot(dir), j = want / k;
      rb.v.addScaledVector(dir, j); rb.w.add(inertia(r.clone().cross(dir.clone().multiplyScalar(j))));
      return j;
    };
    if (vc.y < 0) {
      const j = impulse(V(0, 1, 0), -vc.y * (vc.y < -.8 ? 1.22 : 1));
      const t = V(vc.x, 0, vc.z), sp = t.length();
      if (sp > 1e-4) impulse(t.divideScalar(-sp), Math.min(sp, .55 * Math.abs(j)));
    }
  }
  if (sink) lid.position.y += sink;
  if (touching >= 3 && rb.v.length() < .15 && rb.w.length() < .4) rb.on = false;
}

/* cloth ribbon: Verlet particles joined by distance constraints */
const ribbons = [];
class Ribbon {
  constructor(points, width, side, stiff) {
    this.home = points; this.width = width; this.side = side; this.stiff = stiff; this.n = points.length;
    this.p = points.map(p => p.clone()); this.q = points.map(p => p.clone()); this.pin = new Array(this.n).fill(true);
    this.links = [];
    for (let i = 0; i < this.n - 1; i++) this.links.push([i, i + 1, points[i].distanceTo(points[i + 1]), 1]);
    for (let i = 0; i < this.n - 2; i++) this.links.push([i, i + 2, points[i].distanceTo(points[i + 2]), stiff]);
    const g = new T.BufferGeometry(), idx = [];
    for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(this.n * 6), 3)); g.setIndex(idx);
    this.mesh = new T.Mesh(g, satin); this.mesh.castShadow = true; this.mesh.frustumCulled = false; gift.add(this.mesh);
    this.age = 0; this.h = 1 / 60; ribbons.push(this); this.draw();
  }
  reset() { this.p.forEach((p, i) => { p.copy(this.home[i]); this.q[i].copy(this.home[i]); }); this.pin.fill(true); this.age = 0; this.h = 1 / 60; this.draw(); }
  release(i) { this.pin[i] = false; }
  step(h, closed) {
    if (this.pin.every(Boolean)) return;
    this.age += h;
    const carry = h / this.h * Math.pow(.985, h * 60); this.h = h;    // time-corrected Verlet
    const half = BW / 2 + .045, top = BH + LH + .012;
    for (let i = 0; i < this.n; i++) {
      if (this.pin[i]) continue;
      const p = this.p[i], q = this.q[i], vx = (p.x - q.x) * carry, vy = (p.y - q.y) * carry, vz = (p.z - q.z) * carry;
      q.copy(p); p.x += vx; p.y += vy - G * h * h; p.z += vz;
    }
    const bend = Math.max(.02, this.stiff * Math.exp(-this.age * 2.2));
    for (let it = 0; it < 4; it++) for (const [a, b, len, k] of this.links) {
      const pa = this.p[a], pb = this.p[b], d = pa.distanceTo(pb) || 1e-6, wa = this.pin[a] ? 0 : 1, wb = this.pin[b] ? 0 : 1;
      if (!(wa + wb)) continue;
      const f = (d - len) / d / (wa + wb) * (k === 1 ? 1 : bend), dx = (pb.x - pa.x) * f, dy = (pb.y - pa.y) * f, dz = (pb.z - pa.z) * f;
      pa.x += dx * wa; pa.y += dy * wa; pa.z += dz * wa; pb.x -= dx * wb; pb.y -= dy * wb; pb.z -= dz * wb;
    }
    const limit = closed ? top : BH;
    for (let i = 0; i < this.n; i++) {
      if (this.pin[i]) continue;
      const p = this.p[i];
      if (Math.abs(p.x) < half && Math.abs(p.z) < half && p.y < limit) {        // stay outside the box
        const px = half - Math.abs(p.x), pz = half - Math.abs(p.z), py = limit - p.y;
        if (py < Math.min(px, pz)) p.y = limit;
        else if (px < pz) p.x = Math.sign(p.x || 1) * half; else p.z = Math.sign(p.z || 1) * half;
      }
      if (p.y < .012) { p.y = .012; this.q[i].x += (p.x - this.q[i].x) * .6; this.q[i].z += (p.z - this.q[i].z) * .6; }   // friction on snow
    }
  }
  draw() {
    const a = this.mesh.geometry.attributes.position, s = this.side;
    this.p.forEach((p, i) => {
      a.setXYZ(i * 2, p.x - s.x * this.width / 2, p.y - s.y * this.width / 2, p.z - s.z * this.width / 2);
      a.setXYZ(i * 2 + 1, p.x + s.x * this.width / 2, p.y + s.y * this.width / 2, p.z + s.z * this.width / 2);
    });
    a.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
}
const KY = BH + LH + .045;
const straps = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, z]) => {
  const e = BW / 2 + .05, path = [V(0, KY - .02, 0), V(x * e * .5, KY - .022, z * e * .5), V(x * e, KY - .04, z * e)];
  for (let i = 1; i <= 7; i++) path.push(V(x * e, (KY - .04) * (1 - i / 7) + .02, z * e));
  return new Ribbon(path, .15, V(Math.abs(z), 0, Math.abs(x)), .3);
});
const loops = [-1, 1].map(s => new Ribbon(Array.from({ length: 22 }, (_, i) => {
  const u = i / 21 * Math.PI;
  return V(s * Math.sin(u) * .38, KY + .02 + Math.pow(Math.sin(u), .8) * .1 + Math.sin(u * 2) * .13, Math.sin(u * 2) * .03 * s);
}), .12, V(0, .12, 1).normalize(), .6));
const tails = [-1, 1].map(s => new Ribbon(Array.from({ length: 11 }, (_, i) => {
  const k = i / 10;
  return V(s * (.03 + k * .42), KY + Math.sin(k * Math.PI) * .07 - k * k * .1, .05 + k * .46);
}), .11, V(1, 0, -s * .8).normalize(), .4));

/* ---------- the present falls out of the sky ---------- */
const DROP_DELAY = .5;     // seconds after the tree appears
const DROP_PULL = 14;        // softer than real gravity, so the eye can follow it
const DROP_SPEED = 10;       // fastest fall, m/s
const DUST = 420, dustPts = glowPoints(DUST, .085);
let drop = null, dust = [];
function startDrop() {
  // start just above the top edge of the final shot, whatever the screen shape
  const dist = cam.goalPos.z - BOX.z, k = dist / (cam.goalPos.z - cam.goalLook.z);
  const top = cam.goalPos.y + (cam.goalLook.y - cam.goalPos.y) * k + dist * tanHalf();
  drop = { t: 0, y: top + .8, top: top + .8, v: 0, hit: false, landed: false };
  gift.position.y = drop.y; gift.visible = false;
}
function endDrop() {
  if (!drop) return;
  drop = null; gift.visible = true; gift.position.y = 0; gift.rotation.set(0, 0, 0);
}
function speck(p, v, life, pull, col) { if (dust.length < DUST) dust.push({ p, v, life, pull, col, t: 0 }); }
function impact() {
  kick = .035;
  rock.vx += 1.3; rock.vz -= .9;
  for (let i = 0; i < 180; i++) {                       // ring of powder snow
    const a = rand(0, TAU), c = Math.cos(a), s = Math.sin(a), sp = rand(.6, 3.2);
    speck(V(BOX.x + c * BW * .55, .05, BOX.z + s * BW * .55), V(c * sp, rand(.2, 1.7), s * sp), rand(.6, 1.5), 2.6, [.55, .65, .85]);
  }
  opts.onLand?.();
}
function stepDrop(h) {
  if (!drop) return;
  drop.t += h;
  if (drop.t < DROP_DELAY) return;
  gift.visible = true;
  if (!drop.landed) {
    drop.v += DROP_PULL * (1 - drop.v * Math.abs(drop.v) / (DROP_SPEED * DROP_SPEED)) * h;
    drop.y -= drop.v * h;
    if (drop.y <= 0) {
      drop.y = 0;
      if (!drop.hit) { drop.hit = true; impact(); }
      if (drop.v > .6) drop.v *= -.24; else drop.landed = true;       // small bounces, then stillness
    }
    if (!drop.hit) for (let i = 0; i < 2; i++)                        // golden trail
      speck(V(BOX.x + rand(-.4, .4), drop.y + rand(.3, BH + .3), BOX.z + rand(-.4, .4)), V(rand(-.15, .15), rand(-.1, .4), rand(-.15, .15)), rand(.5, 1.2), .3, [1.8, 1.25, .5]);
  }
  if (drop.landed && drop.t > DROP_DELAY + 6) drop = null;
}
function stepDust(h) {
  let n = 0;
  dust = dust.filter(s => (s.t += h) < s.life);
  for (const s of dust) {
    s.v.multiplyScalar(1 - 1.8 * h); s.v.y -= s.pull * h; s.p.addScaledVector(s.v, h);
    if (s.p.y < .02) { s.p.y = .02; s.v.set(0, 0, 0); }
    const fade = 1 - (s.t / s.life) ** 2;
    dustPts.pos.set([s.p.x, s.p.y, s.p.z], n * 3); dustPts.col.set(s.col.map(c => c * fade), n * 3);
    n++;
  }
  dustPts.flush(n);
}

let untying = -1, shaking = -1, shakeNext = 0;
const rock = { x: 0, z: 0, vx: 0, vz: 0 };
function stepGift(h) {
  if (shaking >= 0) {                                  // something inside is knocking: impulses + gravity
    shaking += h;
    if (shaking > shakeNext) { const s = (.35 + shaking * .45); rock.vx += rand(-1, 1) * s; rock.vz += rand(-1, 1) * s; shakeNext = shaking + Math.max(.09, .34 - shaking * .09); }
  }
  for (const a of ["x", "z"]) { const v = "v" + a; rock[v] += (-rock[a] * 260 - rock[v] * 9) * h; rock[a] += rock[v] * h; }
  stepDrop(h);
  const rx = rock.x * .5, rz = rock.z * .5;
  const lift = (Math.abs(Math.sin(rx)) + Math.abs(Math.sin(rz))) * BW / 2;    // pivots on its edge, never sinks
  const air = drop ? clamp(drop.y / 2) : 0;           // sway and spin die away near the ground
  gift.rotation.set(rx + Math.sin(uTime.value * 2.7) * .1 * air, drop ? 2.6 * drop.y / drop.top : 0, rz + Math.cos(uTime.value * 2.1) * .13 * air);
  gift.position.y = lift + (drop ? drop.y : 0);
  if (untying >= 0) {
    untying += h;
    if (untying < .5) tails.forEach((t, i) => { for (let j = 1; j < t.n; j++) { t.release(j); if (j === t.n - 1) { t.p[j].x += (i ? 1 : -1) * .22 * h; t.p[j].z += .1 * h; } } });
    loops.forEach(l => { for (let j = 1; j < l.n; j++) if (untying > .25 + (l.n - j) * .018) l.release(j); if (untying > .9) l.release(0); });
    if (untying > 1) { tails.forEach(t => t.release(0)); knot.visible = false; }
    straps.forEach(s => { for (let j = 0; j < s.n - 1; j++) if (untying > 1.1 + j * .03) s.release(j); if (untying > 1.55) s.release(s.n - 1); });
  }
  const closed = !rb.on && lid.position.y > BH * .8 && Math.abs(lid.position.x) < .05;
  for (const r of ribbons) if (!r.pin.every(Boolean)) { r.step(h, closed); r.draw(); }
  stepLid(h);
}
const giftLight = point(0xffd089, 24); giftLight.position.set(BOX.x, BH * .9, BOX.z);
const spot = point(0xffdfae, 9);                       // soft key light on the present
const beam = new T.Mesh(new T.CylinderGeometry(1.5, .32, 4.5, 48, 1, true).translate(0, 2.25, 0), new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
  uniforms: { uTime, uPower: { value: 0 } },
  vertexShader: `varying vec2 u; varying vec3 n,e; void main(){ u=uv; n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); e=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform float uTime,uPower; varying vec2 u; varying vec3 n,e;
    void main(){ float edge=pow(abs(dot(normalize(n),normalize(e))),2.2);
      float rays=.55+.25*sin(u.x*62.8+uTime*.7)+.2*sin(u.x*144.5-uTime*1.1);
      gl_FragColor=vec4(vec3(1.,.72,.34)*uPower*edge*rays*pow(max(0.,1.-u.y),1.7),1.); }`
}));
beam.position.set(BOX.x, BH * .5, BOX.z); beam.frustumCulled = false; scene.add(beam);

/* ---------- snow: terminal velocity, shared wind gusts, flutter, lit by nearby lamps ---------- */
const snowU = { uTime, uCam: { value: V() }, uDrift: { value: V() }, uScale: { value: 500 }, uMap: { value: dot },
  uL1: { value: V(0, 1, BOX.z) }, uI1: { value: 0 }, uL2: { value: V(TREE.x, 3, TREE.z + 2) }, uI2: { value: 0 }, uBlast: { value: -1 } };
{
  const n = lite ? 520 : 1500, p = [], k = [];
  for (let i = 0; i < n; i++) { p.push(rand(0, 34), rand(0, 18), rand(0, 34)); k.push(Math.pow(Math.random(), 2.2), rand(0, TAU), rand(.7, 1.3)); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("k", new T.Float32BufferAttribute(k, 3));
  const snow = new T.Points(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: snowU,
    vertexShader: `attribute vec3 k; uniform float uTime,uScale,uI1,uI2,uBlast; uniform vec3 uCam,uDrift,uL1,uL2; varying vec3 col; varying float a;
      void main(){
        float size=.016+k.x*.04;
        float vt=(.45+k.x*1.1)*k.z;                       // heavier flakes reach a higher terminal speed
        vec3 q=position;
        q.y-=uTime*vt; q.xz+=uDrift.xz*(1.3-k.x*.6);
        q.x+=sin(uTime*(1.1+k.z)+k.y)*.22*(1.-k.x); q.z+=cos(uTime*(.8+k.z)+k.y*2.)*.18*(1.-k.x);
        vec3 box=vec3(34.,18.,34.), origin=vec3(uCam.x-17.,0.,uCam.z-26.);
        q=origin+mod(q-origin,box);
        if(uBlast>=0.){ vec3 d=q-uL1; float r=length(d); float front=uBlast*7.; q+=d/(r+.01)*exp(-pow((r-front)*.8,2.))*1.6*exp(-uBlast*1.4)/(1.+r*.25); }
        vec4 mv=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*mv;
        float dist=-mv.z; gl_PointSize=min(size*uScale/dist,46.);
        float d1=distance(q,uL1), d2=distance(q,uL2);
        col=vec3(.42,.5,.72)+vec3(1.,.66,.3)*(uI1/(1.+d1*d1)+uI2/(1.+d2*d2));    // inverse-square
        a=smoothstep(.3,3.,dist)*(1.-smoothstep(18.,30.,dist))*(dist<2.5?.4:.9);
      }`,
    fragmentShader: `uniform sampler2D uMap; varying vec3 col; varying float a; void main(){ gl_FragColor=vec4(col,texture2D(uMap,gl_PointCoord).a*a); }`
  }));
  snow.frustumCulled = false; scene.add(snow);
}

/* ---------- glowing particles: sparks, heart, motes ---------- */
function glowPoints(max, size) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3));
  const m = new T.Points(g, new T.PointsMaterial({ map: dot, size, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  m.frustumCulled = false; scene.add(m);
  return { pos, col, g, m, flush(n) { g.setDrawRange(0, n); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; } };
}
const SPARKS = lite ? 180 : 420, sparkPts = glowPoints(SPARKS, .075);
const streakPos = new Float32Array(SPARKS * 6), streakCol = new Float32Array(SPARKS * 6), streakGeo = new T.BufferGeometry();
streakGeo.setAttribute("position", new T.BufferAttribute(streakPos, 3)); streakGeo.setAttribute("color", new T.BufferAttribute(streakCol, 3));
const streaks = new T.LineSegments(streakGeo, new T.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
streaks.frustumCulled = false; scene.add(streaks);
let sparks = [];
function burst() {
  const o = V(BOX.x, BH + .05, BOX.z);
  sparks = Array.from({ length: reduced ? 200 : SPARKS }, () => {
    const a = rand(0, TAU), c = Math.pow(Math.random(), .6), el = Math.PI / 2 - c * 1.15, sp = rand(2.5, 10.5);
    return { p: o.clone().add(V(rand(-.25, .25), 0, rand(-.25, .25))), v: V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(sp), t: 0, life: rand(1.6, 5) };
  });
}
function stepSparks(h) {
  let n = 0;
  for (const s of sparks) {
    s.t += h; if (s.t > s.life) continue;
    const sp = s.v.length(), drag = .22 * sp + .35;                       // air resistance grows with speed
    s.v.x -= s.v.x * drag * h; s.v.z -= s.v.z * drag * h; s.v.y -= (s.v.y * drag + G * .32) * h;
    s.p.addScaledVector(s.v, h);
    const floor = s.p.distanceTo(BOX) < .6 ? BH : .02;
    if (s.p.y < floor && s.v.y < 0) { s.p.y = floor; s.v.y *= -.35; s.v.x *= .6; s.v.z *= .6; }
    const k = s.t / s.life, fade = 1 - k * k, r = 3 * fade, gr = r * (.82 - k * .55), b = r * Math.max(0, .55 - k);   // cools white → gold → ember
    sparkPts.pos.set([s.p.x, s.p.y, s.p.z], n * 3); sparkPts.col.set([r * .7, gr * .7, b * .7], n * 3);
    streakPos.set([s.p.x, s.p.y, s.p.z, s.p.x - s.v.x * .045, s.p.y - s.v.y * .045, s.p.z - s.v.z * .045], n * 6);
    streakCol.set([r * .6, gr * .6, b * .6, 0, 0, 0], n * 6);             // motion blur
    n++;
  }
  sparkPts.flush(n); streakGeo.setDrawRange(0, n * 2); streakGeo.attributes.position.needsUpdate = streakGeo.attributes.color.needsUpdate = true;
}
const HEART = 900, heartPts = glowPoints(HEART, .07), motes = glowPoints(420, .06);
let heart = null, heartAge = 0, gather = null, gatherAge = 0;

/* ---------- the name, cast in gold ---------- */
const nameGroup = new T.Group(); scene.add(nameGroup); nameGroup.visible = false;
const nameGold = std({ color: 0xf0c36d, metalness: 1, roughness: .2, envMap, envMapIntensity: 1.25, emissive: 0x5a3a0c, emissiveIntensity: .45 });
const letters = window.NAME_GLYPHS.letters.map(l => {
  const path = new T.ShapePath();
  for (const [c, ...a] of l.c) {
    if (c === "M") path.moveTo(a[0], -a[1]);
    else if (c === "L") path.lineTo(a[0], -a[1]);
    else if (c === "Q") path.quadraticCurveTo(a[0], -a[1], a[2], -a[3]);
    else if (c === "C") path.bezierCurveTo(a[0], -a[1], a[2], -a[3], a[4], -a[5]);
  }
  const geo = new T.ExtrudeGeometry(path.toShapes(false), { depth: .1, bevelThickness: .025, bevelSize: .012, bevelSegments: 3, curveSegments: 10 });
  geo.translate(-l.w / 2, -.32, -.05);
  const m = new T.Mesh(geo, nameGold); nameGroup.add(m);
  return { m, home: V(l.x + l.w / 2 - window.NAME_GLYPHS.width / 2, 0, 0), v: V(), spin: 0, vs: 0 };
});
const shimmer = point(0xfff1d0, 7);
let nameAge = -1;

/* ---------- finale: a star that crystallises into a snowflake ---------- */
const emblem = new T.Group(); emblem.visible = false; scene.add(emblem);
const flake = new T.Group(), ice = new T.MeshPhysicalMaterial({ color: 0xdfeaff, metalness: .3, roughness: .08, envMap, envMapIntensity: 1.6, emissive: 0xffe2a8, emissiveIntensity: .8 });
for (let i = 0; i < 6; i++) {
  const arm = new T.Group(); arm.rotation.z = i * Math.PI / 3; flake.add(arm);
  const bar = (len, x, y, a) => { const m = new T.Mesh(new T.CylinderGeometry(.008, .014, len, 6), ice); m.position.set(x - Math.sin(a) * len / 2, y + Math.cos(a) * len / 2, 0); m.rotation.z = a; arm.add(m); };
  bar(.5, 0, 0, 0);
  for (const [y, len] of [[.16, .17], [.29, .13], [.4, .08]]) for (const s of [-1, 1]) bar(len, 0, y, s * Math.PI / 3);
}
const star3d = new T.Mesh(new T.OctahedronGeometry(.13), new T.MeshBasicMaterial({ color: new T.Color(6, 4.4, 2) }));
const halo = new T.Sprite(new T.SpriteMaterial({ map: dot, color: 0xffcf7a, transparent: true, opacity: .35, depthWrite: false, blending: T.AdditiveBlending }));
emblem.add(flake, star3d, halo);
const emblemLight = point(0xffd9a0, 12);
let emblemAge = -1;

/* ---------- camera: a damped spring, so every move eases like a real dolly ---------- */
const cam = { pos: V(0, 2, 9), look: V(0, 14, -20), vp: V(), vl: V(), goalPos: V(0, 2, 9), goalLook: V(0, 14, -20), softPos: V(0, 2, 9), softLook: V(0, 14, -20), k: 2.2 };
let mode = "night", modeAge = 0, W = 1, H = 1, drift = V(), kick = 0, blast = -1, power = 0;
const tanHalf = () => Math.tan(camera.fov * Math.PI / 360);
function shot(pos, look, k = 2.2, cut = false) {
  cam.goalPos.copy(pos); cam.goalLook.copy(look); cam.k = k;
  if (cut || reduced) { cam.pos.copy(pos); cam.look.copy(look); cam.softPos.copy(pos); cam.softLook.copy(look); cam.vp.set(0, 0, 0); cam.vl.set(0, 0, 0); }
}
function spring(p, v, goal, k, h) { const c = 2 * Math.sqrt(k); v.x += ((goal.x - p.x) * k - v.x * c) * h; v.y += ((goal.y - p.y) * k - v.y * c) * h; v.z += ((goal.z - p.z) * k - v.z * c) * h; p.addScaledVector(v, h); }
let walkT = -1;
function frameTree(cut) {
  const d = Math.max(13.6, (HERO_R + .35) / (tanHalf() * camera.aspect));
  shot(V(0, 2.6, TREE.z + d), V(0, 3.0, TREE.z), 2.8, cut);
}
function frameGift() { shot(V(0, 2.15, BOX.z + 4.3), V(0, 1.45, BOX.z), 3.5); }

/* place name and heart so they always fit the screen */
function nameLayout() {
  const d = 4.1, visH = 2 * d * tanHalf(), visW = visH * camera.aspect;
  return { d, visH, visW, scale: Math.min(visW * .8 / window.NAME_GLYPHS.width, visH * .2) };
}
function frameReveal() {
  const { d } = nameLayout();
  shot(V(0, 2.5, BOX.z + d + .2), V(0, 2.25, BOX.z + .2), 3);
}

/* ---------- fixed-step simulation ---------- */
function tick(h) {
  uTime.value += h; modeAge += h;
  const t = uTime.value;
  const wind = reduced ? V() : V(.28 + Math.sin(t * .21) * .35 + Math.max(0, Math.sin(t * .63)) * Math.sin(t * .17) * .5, 0, Math.sin(t * .13) * .2);
  drift.addScaledVector(wind, h);
  sway.value = reduced ? 0 : 1 + wind.x * 2;

  if (mode === "night") starMat.uniforms.uShow.value += h * 1.25;
  if (walkT >= 0) {
    walkT += h;
    const k = clamp(walkT / 8), e = smooth(k), z = 8.5 + (TREE.z + 15 - 8.5) * e;
    const step = Math.sin(walkT * 8) * .025 * Math.sin(k * Math.PI);          // footsteps
    cam.goalPos.set(pathX(z), 1.85 + step, z); cam.goalLook.set(pathX(z - 7) * .7, 2.35 + smooth(clamp((k - .6) / .4)) * .65, z - 9);
    cam.k = 9;
  }
  const ease = 1 - Math.exp(-5 * h);
  cam.softPos.lerp(cam.goalPos, ease); cam.softLook.lerp(cam.goalLook, ease);
  spring(cam.pos, cam.vp, cam.softPos, cam.k, h); spring(cam.look, cam.vl, cam.softLook, cam.k, h);
  kick *= Math.exp(-3 * h);

  // tree lights climb, ornaments swing as damped pendulums
  lit += litRate * h;
  const c = new T.Color();
  bulbs.forEach((b, i) => {
    const on = clamp((lit - b.k) * 9), f = on * (.9 + .1 * Math.sin(t * 2.3 + b.f));
    bulbMesh.setColorAt(i, c.setRGB(.05 + 3.2 * f * glow, .04 + 1.75 * f * glow, .03 + .52 * f * glow));
  });
  bulbMesh.instanceColor.needsUpdate = true;
  const starOn = clamp((lit - 1) * 3);
  starMesh.material.emissiveIntensity = starOn * 1.8 * glow;
  treeSatin.envMapIntensity = (.12 + .5 * clamp(lit)) * glow;
  glow += ((nameAge >= 0 ? .18 : dim ? .34 : 1) - glow) * h * 1.2;
  moon.intensity = 1.7 * (.45 + .55 * glow); hemi.intensity = .85 * (.45 + .55 * glow); starMesh.rotation.y = Math.sin(t * .5) * .35;
  heroLights[0].intensity = 6 * clamp(lit * 2) * glow; heroLights[1].intensity = 4.5 * clamp(lit * 2 - .6) * glow; heroLights[2].intensity = 4 * starOn * glow;
  for (const o of ornaments) {
    const w2 = G / o.len;
    o.vx += (-w2 * Math.sin(o.ax) - .7 * o.vx + wind.z * 1.8 + rand(-.4, .4)) * h; o.vz += (-w2 * Math.sin(o.az) - .7 * o.vz + wind.x * 1.8) * h;
    o.ax += o.vx * h; o.az += o.vz * h; o.pivot.rotation.set(o.ax, 0, o.az);
  }

  stepGift(h);
  stepDust(h);
  stepSparks(h);

  // light from the box: a flash that decays exponentially to a steady glow
  if (blast >= 0) blast += h;
  power = blast < 0 ? 0 : (20 * Math.exp(-blast * 1.6) + 2.2) * clamp(blast * 12);
  const leak = gift.visible && blast < 0 ? (shaking >= 0 ? .7 + Math.min(4, shaking * 2.4) * (.7 + .3 * Math.sin(t * 23)) : .5) : 0;
  const giftOn = gift.visible && mode !== "quiet" && mode !== "finale" && mode !== "night";
  giftLight.intensity = giftOn ? power + leak : 0;
  giftLight.position.y = gift.position.y + BH + (blast < 0 ? .12 : .55);       // the glow travels with the box
  inner.material.color.setRGB(blast < 0 ? 0 : 1 + 3 * Math.exp(-blast), blast < 0 ? 0 : .65 + 2 * Math.exp(-blast), blast < 0 ? 0 : .25 + Math.exp(-blast));
  beam.material.uniforms.uPower.value = giftOn && blast >= 0 ? (.7 * Math.exp(-blast * .7) + .06 * Math.exp(-blast * .08)) * clamp(blast * 8) * (nameAge >= 0 ? .25 : 1) : 0;
  beam.visible = beam.material.uniforms.uPower.value > .002;
  spot.position.set(BOX.x - .9, 2.1 + gift.position.y, BOX.z + 1.6);
  spot.intensity = giftOn ? 3.2 : 0;
  snowU.uI1.value = giftLight.intensity * .09; snowU.uI2.value = lit > 0 ? 3 * clamp(lit) : 0; snowU.uBlast.value = blast;

  if (heart) {
    heartAge += h;
    heart.forEach((p, i) => {
      if (heartAge > p.delay) {
        p.v.x += ((p.to.x - p.p.x) * 22 - p.v.x * 6.5) * h; p.v.y += ((p.to.y - p.p.y) * 22 - p.v.y * 6.5) * h; p.v.z += ((p.to.z - p.p.z) * 22 - p.v.z * 6.5) * h;
        p.p.addScaledVector(p.v, h);
      }
      const f = heartAge > p.delay ? (.8 + .9 * Math.max(0, Math.sin(t * 2.6 + i * .37))) * (p.dim || 1) : 0;
      heartPts.pos.set([p.p.x + Math.sin(t + i) * .008, p.p.y + Math.cos(t * .8 + i) * .008, p.p.z], i * 3);
      heartPts.col.set([f, f * .66, f * .25], i * 3);
    });
    heartPts.flush(heart.length);
  } else heartPts.flush(0);

  if (nameAge >= 0) {
    nameAge += h;
    const { scale } = nameLayout();
    letters.forEach((l, i) => {
      if (nameAge < i * .16) { l.m.visible = false; return; }
      l.m.visible = true;
      const m = l.m.position;                                               // under-damped spring: a slight overshoot
      l.v.x += ((l.home.x - m.x) * 16 - l.v.x * 5.2) * h; l.v.y += ((l.home.y - m.y) * 16 - l.v.y * 5.2) * h; m.addScaledVector(l.v, h);
      l.vs += (-l.spin * 14 - l.vs * 4.2) * h; l.spin += l.vs * h;
      l.m.rotation.y = l.spin + Math.sin(t * .7 + i * .5) * .09;
      l.m.scale.setScalar(Math.min(1, l.m.scale.x + h * 1.3));
    });
    nameGroup.scale.setScalar(scale);
    shimmer.position.set(Math.sin(t * .9) * 2.2, nameGroup.position.y + .5, BOX.z + 1.4);
    shimmer.intensity = 5 * clamp(nameAge - .5);
  } else shimmer.intensity = 0;

  if (emblemAge >= 0) {
    emblemAge += h;
    const born = smooth(clamp(emblemAge / 1.6)), morph = smooth(clamp((emblemAge - 3.2) / 2));
    const lift = smooth(clamp((emblemAge - 3) / 2));
    const d = 4, visH = 2 * d * tanHalf();
    emblem.position.set(cam.look.x, cam.look.y + visH * .33 * lift, cam.look.z);
    star3d.scale.setScalar(born * (1 - morph) * (1 + .12 * Math.sin(emblemAge * 3.1))); star3d.rotation.y = emblemAge * 1.4;
    flake.scale.setScalar(Math.max(.001, morph) * Math.min(.7, visH * camera.aspect / 2.4)); flake.visible = morph > 0;
    flake.rotation.set(Math.sin(emblemAge * .7) * .35, Math.sin(emblemAge * .45) * .6, emblemAge * .22);
    halo.scale.setScalar(born * (.9 + .1 * Math.sin(emblemAge * 3.1)));
    emblemLight.position.copy(emblem.position).z += .6; emblemLight.intensity = 3 * born;
  } else emblemLight.intensity = 0;

  if (gather) {
    gatherAge += h;
    gather.forEach((m, i) => {
      const a = m.a + gatherAge * .09 * m.dir, tx = cam.look.x + Math.cos(a) * m.rx, ty = cam.look.y - .25 + Math.sin(a) * m.ry, tz = cam.look.z - .3 + m.z;
      if (gatherAge > m.delay) {
        m.v.x += ((tx - m.p.x) * 2.4 - m.v.x * 2.3) * h; m.v.y += ((ty - m.p.y) * 2.4 - m.v.y * 2.3) * h; m.v.z += ((tz - m.p.z) * 2.4 - m.v.z * 2.3) * h;
        m.p.addScaledVector(m.v, h);
      }
      const f = clamp(gatherAge - m.delay) * (.7 + .6 * Math.sin(t * 2 + i));
      motes.pos.set([m.p.x, m.p.y, m.p.z], i * 3); motes.col.set([f, f * .68, f * .28], i * 3);
    });
    motes.flush(gather.length);
  } else motes.flush(0);
}

const flicker = i => 1 + .09 * Math.sin(uTime.value * 9.3 + i * 4) + .06 * Math.sin(uTime.value * 23 + i);
let slow = 0, fast = 0;
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
function frame(dt) {
  const span = Math.min(.08, dt), steps = Math.ceil(span * 60 - .05);    // follows the screen's refresh rate
  for (let i = 0; i < steps; i++) tick(span / steps);
  mouse.sx += ((reduced ? 0 : mouse.x) - mouse.sx) * .04; mouse.sy += ((reduced ? 0 : mouse.y) - mouse.sy) * .04;
  camera.position.copy(cam.pos);
  camera.position.x += mouse.sx * .35 + rand(-1, 1) * kick; camera.position.y += -mouse.sy * .18 + rand(-1, 1) * kick;
  camera.lookAt(cam.look);
  sky.position.copy(camera.position); snowU.uCam.value.copy(camera.position); snowU.uDrift.value.copy(drift);
  moon.position.copy(cam.look).addScaledVector(moonDir, 40); moon.target.position.copy(cam.look);
  // the four lamp lights follow the four lanterns closest to the viewer
  const near = lanterns.filter(l => l.z < cam.pos.z + 1).slice(0, lanternLights.length);
  lanternLights.forEach((l, i) => { const s = near[i]; if (s) { l.position.set(s.x, s.y + .1, s.z); l.intensity = 3.2 * flicker(i); } else l.intensity = 0; });
  composer.render();
  // Adapt render resolution gradually instead of allowing sustained frame drops.
  if (dt > (lite ? .040 : .030)) { slow++; fast = 0; }
  else if (dt < .019) { fast++; slow = Math.max(0, slow - 1); }
  else { slow = Math.max(0, slow - 1); fast = 0; }
  const floor = lite ? .48 : .58;
  if (slow >= 12 && pixelRatio > floor) {
    pixelRatio = Math.max(floor, pixelRatio * .88); slow = 0; resize(W, H);
  } else if (fast > 600 && pixelRatio < (lite ? .72 : .9)) {
    pixelRatio = Math.min(lite ? .72 : .9, pixelRatio * 1.05); fast = 0; resize(W, H);
  }
}
function resize(w, h) {
  W = w; H = h;
  camera.aspect = w / h; camera.fov = w < h ? 60 : 50; camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
  composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
  starMat.uniforms.uPR.value = pixelRatio; snowU.uScale.value = h * pixelRatio / (2 * tanHalf());
  if (mode === "tree") frameTree(false);
}

/* draw everything once behind the loading screen, so no shader compiles mid-story */
function warmup() {
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  composer.render();
  hidden.forEach(o => (o.visible = false));
}

/* copy the current picture, for dissolving from one shot into the next */
function snapshot(target) {
  composer.render();
  target.width = canvas.width; target.height = canvas.height;
  target.getContext("2d").drawImage(canvas, 0, 0);
}

/* where the mouth of the gift box is on screen */
function boxScreen() {
  const v = V(BOX.x, BH + .25, BOX.z).project(camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}

/* ---------- story cues ---------- */
function reset() {
  mode = "night"; modeAge = 0; walkT = -1; lit = litRate = 0; blast = -1; kick = 0; untying = shaking = -1; shakeNext = 0;
  Object.assign(rock, { x: 0, z: 0, vx: 0, vz: 0 });
  rb.on = false; rest(); knot.visible = true; ribbons.forEach(r => r.reset()); gift.visible = false;
  drop = null; dust = []; gift.position.y = 0; gift.rotation.set(0, 0, 0);
  sparks = []; heart = gather = null; nameAge = emblemAge = -1; nameGroup.visible = emblem.visible = false;
  starMat.uniforms.uShow.value = 0; sky.material.uniforms.uAurora.value = .9;
  renderer.toneMappingExposure = 1.05; dim = false; glow = 1;
  shot(V(0, 2, 9), V(0, 13, -20), 1, true);
}
return {
  resize, frame, reset, warmup, boxScreen, snapshot,
  setReduced(v) { reduced = v; },
  pointer(x, y) { mouse.x = x; mouse.y = y; },
  walk() { mode = "forest"; walkT = 0; if (reduced) { walkT = 15; cam.pos.set(0, 2.6, TREE.z + 15); cam.look.set(0, 3, TREE.z); } },
  tree() { mode = "tree"; walkT = -1; litRate = .24; if (reduced) { lit = 1.4; } frameTree(false); if (reduced) gift.visible = true; else startDrop(); },
  focus() { endDrop(); mode = "gift"; dim = true; frameGift(); },
  shake() { if (!reduced) shaking = 0; },
  untie() { untying = 0; },
  open() {
    shaking = -1; blast = 0; kick = reduced ? 0 : .05;
    rb.on = true; rb.v.set(-1.5, 5.4, -1.1); rb.w.set(-4.2, 1.6, 3.4);
    burst();
    // the blast throws the loose ribbon clear of the box
    ribbons.forEach(r => {
      const v = V(rand(-2.6, 2.6), rand(2.5, 4.5), rand(-1, 2.6));
      r.pin.fill(false); r.h = 1 / 60; r.p.forEach((p, i) => r.q[i].copy(p).addScaledVector(v, -1 / 60));
    });
    knot.visible = false;
    for (const o of ornaments) { o.vz += rand(1, 3); o.vx -= rand(1, 3); }
  },
  heart() {
    frameReveal();
    const { visW, visH } = nameLayout(), s = Math.min(visW * .94 / 34, visH * .66 / 30);
    heartAge = 0;
    heart = Array.from({ length: HEART }, (_, i) => {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2) / (HEART / 2), u = side * Math.PI * (1 - k), j = () => rand(-.025, .025);
      return { p: V(BOX.x, BH + .2, BOX.z), v: V(rand(-1, 1), rand(1, 4), rand(-1, 1)), delay: k * 2.2,
        to: V(16 * Math.pow(Math.sin(u), 3) * s + j(), 2.3 + (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) * s + j(), BOX.z - .15 + j()) };
    });
  },
  name() {
    nameAge = 0; nameGroup.visible = true;
    nameGroup.position.set(0, 2.5, BOX.z + .2);
    const { scale } = nameLayout();
    letters.forEach(l => {
      l.m.position.set(l.home.x * .15 + rand(-.3, .3), (BH - 2.5) / scale, 0); l.m.scale.setScalar(.05);
      l.v.set(0, 0, 0); l.spin = rand(-2.5, 2.5); l.vs = 0; l.m.visible = false;
    });
    if (heart) heart.forEach(p => (p.dim = .6));
  },
  quiet() {
    drop = null; dust = []; mode = "quiet"; dim = false; heart = null; sparks = []; nameAge = -1; nameGroup.visible = false; gift.visible = false;
    shot(V(-3.6, 2.3, TREE.z + 12), V(-1.9, 3.3, TREE.z), 1, true);
    cam.goalPos.set(-1.2, 2.1, TREE.z + 10); cam.k = .025;
  },
  finale() {
    mode = "finale"; sky.material.uniforms.uAurora.value = .25; renderer.toneMappingExposure = .9;
    shot(V(0, 13, TREE.z + 16), V(0, 14.5, TREE.z + 12), 1, true);
    emblem.position.copy(cam.look);
  },
  emblem() { emblemAge = 0; emblem.visible = true; },
  gather() {
    gatherAge = 0;
    const d = 4, visH = 2 * d * tanHalf(), visW = visH * camera.aspect;
    gather = Array.from({ length: 420 }, () => ({ p: V(cam.look.x + rand(-5, 5), cam.look.y + rand(-4, 4), cam.look.z + rand(-3, 1)), v: V(), a: rand(0, TAU),
      rx: Math.min(visW * .46, 2.4) * rand(.85, 1.15), ry: visH * .27 * rand(.8, 1.25), z: rand(-.5, .3), dir: Math.random() < .5 ? -1 : 1, delay: rand(0, 2) }));
  }
};
};
