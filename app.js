import * as T from 'three';
import { createAvatar } from './model.js';
import { motion } from './motion.js';
import { makeGLB } from './export.js';
const $ = (q) => document.querySelector(q),
  all = (q) => [...document.querySelectorAll(q)];
const canvas = $('#view'),
  renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 900);
const avatar = createAvatar(),
  controller = motion(avatar);
scene.add(avatar.root);
const skeleton = new T.SkeletonHelper(avatar.root);
skeleton.material.vertexColors = false;
skeleton.material.color.setHex(0xffbb86);
skeleton.material.depthTest = false;
skeleton.renderOrder = 10;
scene.add(skeleton);
const marker = new T.InstancedMesh(
  new T.SphereGeometry(0.83, 10, 8),
  new T.MeshBasicMaterial({ color: 0xffce97, depthTest: false, transparent: true }),
  avatar.bones.length,
);
marker.renderOrder = 12;
marker.frustumCulled = false;
scene.add(marker);
const footShadow = new T.Mesh(
  new T.PlaneGeometry(90, 28),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 coord;void main(){vec2 p=coord*2.-1.;gl_FragColor=vec4(.26,.08,.19,.27*exp(-dot(p,p)*3.9)*max(0.,1.-length(p)));}',
  }),
);
footShadow.position.set(0, -132.98, -12);
scene.add(footShadow);
const next = {},
  curr = {},
  pointer = { x: 0, y: 0 };
let mode = -1,
  spin = false,
  play = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  timer;
function flash(msg, ms = 1800) {
  const out = $('output');
  out.textContent = msg;
  out.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (out.hidden = true), ms);
}
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
function frame() {
  const ratio = innerWidth / innerHeight,
    small = innerWidth < 751 && innerHeight > 560;
  next.span = mode ? Math.max(small ? 255 : 216, 72 / ratio) : Math.max(small ? 78 : 65, 43 / ratio);
  next.y = mode ? (small ? -64 : -63) : small ? 3 : 2;
  next.pitch = 0;
  next.yaw = mode ? -0.14 : -0.054;
}
function size() {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(4e6 / innerWidth / innerHeight)));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.left = -innerWidth / innerHeight;
  camera.right = -camera.left;
  frame();
}
function choose(n) {
  if (mode === 2 && n !== 2) clearPose();
  mode = n;
  document.body.classList.toggle('wide', !!mode);
  frame();
  all('nav button').forEach((el, i) => el.setAttribute('aria-pressed', i === mode));
  skeleton.visible = marker.visible = mode === 2;
  $('.hint').innerHTML =
    mode === 2 ? 'Тяни за суставы, чтобы изменить позу' : 'Тяни, чтобы повернуть <i></i> Колесо для зума';
  if (mode === 2 && innerWidth <= 750) flash('Тяни за суставы, чтобы изменить позу');

  for (let mesh of avatar.rigMeshes) {
    mesh.visible = mode !== 2 || !mesh.userData.outline;
    mesh.material.transparent = mode === 2 || mesh.name === 'Glass';
    mesh.material.opacity = mode === 2 ? 0.37 : mesh.name === 'Glass' ? 0.064 : 1;
    mesh.material.depthWrite = mesh.name !== 'Glass';
  }
}
size();
choose(0);
Object.assign(curr, next);
addEventListener('resize', size);
all('nav button').forEach((el, i) => (el.onclick = () => choose(i)));
all('aside button').forEach(
  (el, i) =>
    (el.onclick = () => {
      all('aside button').forEach((b, j) => b.setAttribute('aria-pressed', i === j));
      controller.setFace(i);
      if (!play) setPlay(true);
    }),
);
function setSpin(b) {
  spin = b;
  $('#turn').setAttribute('aria-pressed', b);
}
$('#turn').onclick = () => setSpin(!spin);
function setPlay(b) {
  play = b;
  const title = b ? 'Приостановить анимацию' : 'Продолжить анимацию';
  $('#play').title = title;
  $('#play').setAttribute('aria-label', title);
  $('#playPath').setAttribute('d', b ? 'M8 5v14M16 5v14' : 'M7 4v16l12-8z');
}
setPlay(play);
$('#play').onclick = () => setPlay(!play);
$('#reset').onclick = () => {
  clearPose();
  setSpin(false);
  frame();
  pointer.x = pointer.y = 0;
  controller.impulse(-4);
};
$('#screen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    flash('Браузер ограничил полноэкранный режим');
  }
};
if (!document.fullscreenEnabled) $('#screen').hidden = true;
$('#export').onclick = async () => {
  const b = $('#export');
  b.disabled = true;
  flash('Сохраняю GLB…', 60000);
  try {
    await new Promise((r) => setTimeout(r, 70));
    const data = await makeGLB();
    const link = document.createElement('a');
    link.download = 'Vesper.glb';
    link.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    flash('Vesper.glb · ' + (data.byteLength / 1e6).toFixed(1) + ' МБ');
  } catch (e) {
    console.error(e);
    flash('Ошибка сохранения GLB');
  } finally {
    b.disabled = false;
  }
};
// Rig view exposes constrained forward kinematics. Drag a wrist to rotate
// its forearm, or the tip of a forelock to rotate the preceding link.
const touches = new Map(),
  pose = new Map(),
  selection = new T.Vector3();
let selected = null,
  hover = null;
function rigHit(x, y) {
  if (mode !== 2) return null;
  let best = canvas.clientWidth < 600 ? 16 : 12,
    hit = null;
  for (const b of avatar.bones) {
    if (!b.parent.isBone || b.name.includes('digit') || b.name.includes('joint') || b.name.includes('distal'))
      continue;
    const u = b.getWorldPosition(selection).project(camera);
    let d = Math.hypot(((u.x + 1) * innerWidth) / 2 - x, ((1 - u.y) * innerHeight) / 2 - y);
    if (d < best) {
      best = d;
      hit = b;
    }
  }
  return hit;
}
function poseDrag(x, y) {
  const { bone, sx, sy, rx, rz } = selected;
  const c = bone.name;
  const limit = c.includes('arm')
    ? 0.82
    : c === 'head'
      ? 0.24
      : c.includes('thigh') || c.includes('shin')
        ? 0.46
        : 0.18;
  const dz = clamp(rz + (x - sx) * 0.011, -limit, limit),
    dx = clamp(rx + (y - sy) * 0.011, -limit, limit);
  pose.set(bone, { dx, dz, base: pose.get(bone)?.base || bone.rotation.clone() });
}
function clearPose() {
  for (const [b, r] of pose) b.rotation.copy(r.base);
  pose.clear();
  selected = hover = null;
}

const pinch = () => {
  let [a, b] = [...touches.values()];
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
};
function zoom(fraction, y = 0.5) {
  let prev = next.span;
  next.span = clamp(prev * fraction, 18, 310);
  next.y = clamp(next.y + (0.5 - y) * (prev - next.span), -132, 34);
}
canvas.onpointerdown = (e) => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  setSpin(false);
  let b = rigHit(e.clientX, e.clientY);
  if (touches.size === 1 && b) {
    const bone = b.parent,
      r = pose.get(bone);
    selected = { id: e.pointerId, bone, sx: e.clientX, sy: e.clientY, rx: r?.dx || 0, rz: r?.dz || 0 };
    hover = b;
  } else selected = null;
};
canvas.onpointermove = (e) => {
  const x = e.clientX,
    y = e.clientY,
    a = touches.get(e.pointerId);
  if (selected && selected.id === e.pointerId) {
    poseDrag(x, y);
    return;
  }
  if (!a) {
    hover = rigHit(x, y);
    canvas.style.cursor = hover ? 'move' : '';
    if (e.pointerType === 'mouse') {
      pointer.x = (2 * x) / innerWidth - 1;
      pointer.y = (2 * y) / innerHeight - 1;
    }
    return;
  }
  const dx = x - a.x,
    dy = y - a.y,
    prev = touches.size === 2 ? pinch() : 0;
  touches.set(e.pointerId, { x, y });
  if (prev) zoom(prev / pinch(), y / innerHeight);
  if (prev || e.shiftKey || e.buttons === 2) next.y = clamp(next.y + (dy * next.span) / innerHeight, -132, 34);
  else {
    next.yaw -= dx * 0.008;
    next.pitch = clamp(next.pitch + dy * 0.005, -0.69, 0.75);
    controller.impulse(clamp(dx * 0.024, -1.7, 1.7));
  }
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onlostpointercapture =
  canvas.onpointercancel =
  canvas.onpointerup =
    (e) => {
      touches.delete(e.pointerId);
      selected = null;
      hover = null;
    };
canvas.onpointerleave = () => {
  pointer.x = pointer.y = 0;
};
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(clamp(e.deltaY, -150, 150) * 0.00165), e.clientY / innerHeight);
};
canvas.ondblclick = () => $('#reset').click();
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key;
  if (key === 'ArrowLeft' || key === 'ArrowRight') next.yaw += key === 'ArrowLeft' ? -0.21 : 0.21;
  if (key === 'ArrowUp' || key === 'ArrowDown') next.y = clamp(next.y + (key === 'ArrowUp' ? 4 : -4), -132, 34);
  if (key === '+' || key === '=') zoom(0.88);
  if (key === '-') zoom(1.13);
  if (key === '0') $('#reset').click();
  if ('123'.includes(key)) choose(Number(key) - 1);
});
let last = performance.now(),
  mx = 0,
  my = 0;
const point = new T.Vector3(),
  mat = new T.Matrix4();
function tick(now) {
  const dt = clamp((now - last) * 0.001, 0.001, 0.067);
  last = now;
  if (spin) next.yaw += dt * 0.47;
  for (let k in next) curr[k] += (next[k] - curr[k]) * (1 - Math.exp(-dt * 11));
  let { span, y, yaw, pitch } = curr;
  camera.zoom = 2 / span;
  camera.updateProjectionMatrix();
  camera.position.set(
    300 * Math.sin(yaw) * Math.cos(pitch),
    y + 300 * Math.sin(pitch),
    300 * Math.cos(yaw) * Math.cos(pitch),
  );
  camera.lookAt(0, y, 0);
  footShadow.quaternion.copy(camera.quaternion);
  footShadow.position.set(-11 * Math.sin(yaw), -132, -11 * Math.cos(yaw));
  mx += (pointer.x - mx) * (1 - Math.exp(-dt * 4.4));
  my += (pointer.y - my) * (1 - Math.exp(-dt * 4.4));
  for (const [b, r] of pose) b.rotation.copy(r.base);
  if (play) controller.advance(dt, mx, my);
  for (const [b, r] of pose) {
    r.base.copy(b.rotation);
    b.rotation.x += r.dx;
    b.rotation.z += r.dz;
  }

  if (marker.visible) {
    avatar.bones.forEach((b, i) => {
      const s =
        b === hover
          ? 1.8
          : b.name.includes('digit') || b.name.includes('joint') || b.name.includes('distal')
            ? 0.46
            : 1;
      marker.setMatrixAt(i, mat.makeScale(s, s, s).setPosition(b.getWorldPosition(point)));
    });
    marker.instanceMatrix.needsUpdate = true;
  }
  renderer.render(scene, camera);
  $('#loading').hidden = true;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
