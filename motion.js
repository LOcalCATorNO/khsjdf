import * as T from 'three';
const { sin, cos, exp, PI } = Math;
export function motion(avatar) {
  const { springs, rigMeshes, joints: J } = avatar;
  let inertia = 0,
    tilt = 0,
    mood = [0, 0, 0],
    active = 0,
    clock = 0,
    dance = 0;
  function impulse(power) {
    inertia += power;
  }
  function setFace(n) {
    active = n;
    dance = 0.85;
    impulse(n === 2 ? 3 : -2);
  }
  function advance(dt, dx = 0, dy = 0, physics = true) {
    clock += dt;
    const t = clock;
    let k = 1 - exp(-dt * 9);
    dance *= exp(-dt * 3);
    mood.forEach((v, i) => {
      mood[i] += (+(active === i) - v) * k;
    });
    const joy = mood[1],
      wink = mood[2],
      pulse = sin(PI * (1 - dance)) * dance,
      breath = sin(t * 1.93);
    const phase = t % 4.8;
    const blink = Math.max(0, 1 - Math.abs(phase - 3.66) * 8, 1 - Math.abs((t % 14.4) - 3.94) * 11);
    for (const mesh of rigMeshes) {
      let a = mesh.morphTargetInfluences;
      if (a) {
        a[0] = blink * (1 - joy - wink);
        a[1] = joy;
        a[2] = wink;
      }
    }
    let roll = 0.108 + 0.022 * sin(1.33 * t) + wink * 0.106 - joy * 0.117 + 0.125 * pulse;
    let turn = 0.037 * sin(t * 0.97) + dx * 0.166 - 0.042 + joy * 0.12;
    J.head.rotation.set(0.022 + dy * 0.126 + 0.018 * breath + wink * 0.053 + 0.13 * pulse, turn, roll, 'YXZ');
    J.neck.rotation.set(0, turn * 0.17, roll * 0.22);
    J.chest.rotation.set(-0.012 + 0.012 * breath, 0.025 * sin(0.96 * t), -0.023 + 0.008 * cos(0.92 * t));
    J.lumbar.rotation.set(0.011 * sin(0.94 * t), 0.013, -0.012 + 0.005 * cos(t * 0.81));
    J.chest.position.y = 18 + 0.157 * breath;
    const target = turn + roll * 0.65;
    const accel = dt > 0 ? (target - tilt) / dt : 0;
    tilt = target;
    inertia *= exp(-3.9 * dt);
    for (let sp of springs) {
      const b = sp.b,
        d = Math.sign(b.center.x) || 1;
      let F = sp.gain * (inertia + Math.max(-2, Math.min(2, accel)) * 4 + sin(t * 1.65 + d) * 0.33);
      let N = Math.max(1, Math.ceil(dt * 120)),
        h = dt / N;
      for (let j = 0; j < N; j++) {
        sp.s += (F - sp.k * sp.x - sp.damp * sp.s) * h;
        sp.x = Math.max(-0.155, Math.min(0.155, sp.x + h * sp.s));
      }
      if (!physics) {
        sp.x = sp.s = 0;
      }
      b.rotation.z = sp.x;
      b.rotation.x =
        b.name.endsWith('end') || b.name.endsWith('curl') ? -0.052 - Math.abs(sp.x) * 0.51 : -0.24 * sp.x;
      b.rotation.y = sp.x * 0.2;
    }
    for (let s of [-1, 1]) {
      let f = s < 0 ? 'R' : 'L';
      J['arm_' + f].rotation.z = s * (0.038 + 0.013 * breath + 0.08 * joy + 0.085 * pulse);
      J['arm_' + f].rotation.x = -0.048 + s * 0.043 * cos(t * 0.97);
      J['forearm_' + f].rotation.x = -0.094 - 0.024 * sin(t * 1.5) - 0.115 * joy;
      J['hand_' + f].rotation.z = s * 0.07;
      J['thigh_' + f].rotation.z = s * 0.025;
      J['foot_' + f].rotation.y = s * 0.15;
      for (let i = 0; i < 5; i++) {
        J[f + '_joint_' + i].rotation.z = -s * (0.071 + 0.02 * i + 0.039 * sin(t * 1.45 + i));
        J[f + '_distal_' + i].rotation.z = -s * 0.12;
      }
    }
    avatar.root.updateMatrixWorld(true);
  }
  advance(0);
  return { advance, setFace, impulse };
}
// Sample an independent rig to bake a portable animation. The runtime keeps
// its interactive secondary motion and never depends on the exported clip.
export function clipFor(a) {
  const m = motion(a),
    ts = [],
    qs = a.bones.map(() => []),
    pos = [],
    lids = [];
  for (let i = 0; i <= 144; i++) {
    const t = i / 30;
    if (i === 41) m.setFace(2);
    if (i === 76) m.setFace(0);
    m.advance(1 / 30);
    ts.push(t);
    a.bones.forEach((b, j) => qs[j].push(...b.quaternion.toArray()));
    pos.push(...a.joints.chest.position.toArray());
    lids.push(...a.rigMeshes.find((r) => r.name === 'Iris').morphTargetInfluences);
  }
  // Blend the tail back into the starting pose.
  const close = (ar, n) => {
    for (let j = 0; j < 14; j++)
      for (let k = 0; k < n; k++) {
        const idx = ar.length - (14 - j) * n + k;
        ar[idx] += ((ar[k] - ar[idx]) * (j + 1)) / 14;
      }
  };
  qs.forEach((q) => close(q, 4));
  close(pos, 3);
  close(lids, 3);
  let tracks = a.bones.map((b, j) => new T.QuaternionKeyframeTrack(b.name + '.quaternion', ts, qs[j]));
  tracks.push(new T.VectorKeyframeTrack('chest.position', ts, pos));
  for (let mesh of a.rigMeshes)
    if (mesh.morphTargetInfluences)
      tracks.push(new T.NumberKeyframeTrack(mesh.name + '.morphTargetInfluences', ts, lids));
  return new T.AnimationClip('Idle_Wink', 4.8, tracks);
}
