import * as T from 'three';
const { sin, cos, PI, sqrt, exp, abs, max, min, pow } = Math,
  tau = 2 * PI;
const v = (x, y, z) => new T.Vector3(x, y, z),
  clamp = (x) => max(0, min(1, x)),
  mix = (x, y, t) => x * (1 - t) + y * t;
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x)),
  bell = (x, a, b) => exp(-(((x - a) / b) ** 2));
const colors = new Map(),
  col = (c) => {
    if (typeof c !== 'string') return c;
    if (!colors.has(c)) colors.set(c, new T.Color('#' + c));
    return colors.get(c);
  };
const blend = (a, b, k) => col(a).clone().lerp(col(b), clamp(k));
const ink = '302032',
  wine = '581b33',
  snow = 'ebe6ef',
  skin = 'ffece6',
  silver = 'd1bdc7',
  black = '241b2a';
const sides = [-1, 1];
function spline(P, t) {
  let f = clamp(t) * (P.length - 1),
    i = min(P.length - 2, Math.floor(f)),
    a = P[max(i - 1, 0)],
    b = P[i],
    c = P[i + 1],
    d = P[min(i + 2, P.length - 1)];
  f -= i;
  return b.map(
    (x, j) =>
      x +
      0.5 * f * (c[j] - a[j] + f * (2 * a[j] - 5 * x + 4 * c[j] - d[j] + f * (3 * (x - c[j]) + d[j] - a[j]))),
  );
}
function at(P, y) {
  let i = 0;
  while (i < P.length - 2 && P[i + 1][0] < y) i++;
  return spline(P, (i + clamp((y - P[i][0]) / (P[i + 1][0] - P[i][0]))) / (P.length - 1));
}
export function createAvatar() {
  const root = new T.Group();
  root.name = 'Vesper';
  const bones = [],
    joints = {},
    springs = [];
  function bone(name, parent, x, y, z) {
    const b = new T.Bone();
    b.name = name;
    b.center = v(x, y, z);
    b.position.copy(b.center);
    if (parent) b.position.sub(parent.center);
    (parent || root).add(b);
    bones.push(b);
    b.idn = bones.length - 1;
    joints[name] = b;
    return b;
  }
  const hip = bone('pelvis', null, 0, -61, 0),
    spine = bone('lumbar', hip, 0, -48, 0),
    chest = bone('chest', spine, 0, -30, 0),
    neck = bone('neck', chest, 0, -6, 0),
    head = bone('head', neck, 0, 3, -1);
  const blendBone = (a, b, w) => [a, b, smooth(w)];
  function spring(name, parent, x, y, z, k, damp, gain) {
    let b = bone(name, parent, x, y, z);
    springs.push({ b, k, damp, gain, x: 0, s: 0 });
    return b;
  }
  const layers = {},
    rigMeshes = [];
  let group, bind;
  function part(name, B, mode = 'paint', outline = 0.036) {
    bind = B;
    group = layers[name] ??= {
      name,
      mode,
      outline,
      p: [],
      n: [],
      c: [],
      i: [],
      w: [],
      idx: [],
      m: [],
      m2: [],
      m3: [],
    };
  }
  // A surface is sampled on a regular domain. Normals are shared at the seam.
  function surface(N, M, fn, paint, loop = true, flip = false) {
    const { p, n, c, i, w, idx, m, m2, m3 } = group,
      base = p.length / 3,
      cols = loop ? M : M + 1;
    for (let a = 0; a <= N; a++) {
      for (let b = 0; b < cols; b++) {
        let t = a / N,
          q = b / M,
          h = q * tau,
          P = fn(t, q, h);
        let C = col(typeof paint === 'function' ? paint(t, q, h, P) : paint);
        p.push(P.x, P.y, P.z);
        n.push(0, 0, 0);
        c.push(C.r, C.g, C.b);
        for (const [ar, key] of [
          [m, 'blink'],
          [m2, 'joy'],
          [m3, 'wink'],
        ]) {
          let f = P[key];
          ar.push(f?.x || 0, f?.y || 0, f?.z || 0);
        }
        let B = typeof bind === 'function' ? bind(P, t, q) : bind;
        let [A, D, F] = Array.isArray(B) ? B : [B, B, 0];
        i.push(A.idn, D.idn, 0, 0);
        w.push(1 - F, F, 0, 0);
        if (a > 0 && b < M) {
          let j = base + a * cols + b,
            r = base + a * cols + ((b + 1) % cols);
          if (flip) idx.push(j - cols, j, r - cols, r - cols, j, r);
          else idx.push(j - cols, r - cols, j, r - cols, r, j);
        }
      }
    }
  }
  function orb(C, R, color, N = 20, M = 12, rot = 0) {
    surface(
      M,
      N,
      (t, q, h) => {
        let a = (t - 0.5) * 3.1414,
          x = R[0] * sin(h) * cos(a),
          y = R[1] * sin(a);
        return v(
          C[0] + x * cos(rot) - y * sin(rot),
          C[1] + x * sin(rot) + y * cos(rot),
          C[2] + R[2] * cos(h) * cos(a),
        );
      },
      color,
    );
  }
  function tube(P, r, c, N = 0, M = 7, deform = null) {
    const pts = P.map((u) => v(...u)),
      curve = new T.CatmullRomCurve3(pts),
      L = N || max(8, (P.length - 1) * 5),
      fr = curve.computeFrenetFrames(L, false);
    surface(
      L,
      M,
      (t, q, h) => {
        let j = Math.round(L * t),
          R = typeof r === 'function' ? r(t) : r,
          U = curve
            .getPointAt(t)
            .addScaledVector(fr.normals[j], R * sin(h))
            .addScaledVector(fr.binormals[j], R * cos(h));
        return deform ? deform(U, t) : U;
      },
      c,
      true,
      true,
    );
  }
  function loft(rows, paint, M = 40, N = 40, warp = null) {
    surface(
      N,
      M,
      (t, q, h) => {
        let [y, rx, rz, x, z] = spline(rows, t),
          V = v(x + sin(h) * rx, y, z + cos(h) * rz);
        return warp ? warp(V, t, h) : V;
      },
      paint,
    );
  }
  // Anime face. Horizontal profiles carry the jaw, temples and occiput.
  let face = [
    [0, 0.08, 0.08, 7.0],
    [0.5, 1.8, 2.4, 5.25],
    [1.5, 4.35, 5.8, 2.5],
    [3.3, 7.45, 8.52, 0.62],
    [5.3, 9.45, 9.94, -0.23],
    [7.6, 10.55, 10.63, -0.7],
    [10, 10.95, 10.98, -0.84],
    [13, 11.38, 11.37, -1.13],
    [16, 11.55, 11.6, -1.28],
    [19, 11.22, 11.5, -1.3],
    [22, 10.1, 10.6, -1.34],
    [25, 7.5, 8.36, -1.39],
    [27, 4.32, 5.2, -1.54],
    [28, 0.05, 0.05, -1.6],
  ];
  function facial(x, y) {
    return (
      1.02 * bell(x, 0, 0.81) * bell(y, 5.94, 0.88) +
      0.48 * bell(x, 0, 1.22) * bell(y, 6.65, 2.3) +
      0.32 * bell(x, 0, 2.62) * bell(y, 3.54, 0.8) -
      0.25 * bell(abs(x), 4.6, 2.9) * bell(y, 8.4, 1.65)
    );
  }
  const front = (x, y) => {
    let [, rx, rz, z] = at(face, y);
    return z + rz * pow(max(0, 1 - (x / rx) ** 2), 0.425) + facial(x, y);
  };
  part('Porcelain', head, 'skin', 0.048);
  surface(
    88,
    112,
    (t, q, h) => {
      let y = t * 28,
        [, rx, rz, z] = at(face, y),
        x = rx * sin(h);
      return v(x, y, cos(h) >= 0 ? front(x, y) : z + rz * cos(h));
    },
    (t, q, h, P) => {
      let x = abs(P.x),
        y = P.y,
        k = clamp(cos(h) * 2);
      let C = blend('ffefe9', 'e9b5b9', 0.22 * bell(y, 2, 1.9) + 0.25 * (1 - k));
      C = blend(C, 'f08499', 0.45 * k * bell(x, 5.45, 3.1) * bell(y, 6.23, 1.55));
      C = blend(C, 'b7758f', k * bell(y, 9.85, 2.2) * 0.4);
      C = blend(C, 'f48e93', 0.39 * k * bell(y, 5.95, 0.7) * bell(x, 0, 0.85));
      return blend(C, 'ce8f9e', k * bell(y, 3.0, 0.48) * bell(x, 0, 1.42) * 0.33);
    },
  );
  for (const s of sides) {
    part('Pointed ears', head, 'skin', 0.035);
    surface(
      32,
      22,
      (t, q, h) => {
        const [x, y, z, a, b] = spline(
          [
            [8.1, 6.9, -0.6, 2.12, 1.25],
            [10.8, 6.9, -0.55, 2.02, 0.92],
            [12.2, 7.32, -0.1, 1.36, 0.62],
            [15.9, 7.62, 0.45, 0.65, 0.32],
            [18, 7.57, 0.72, 0.025, 0.02],
          ],
          t,
        );
        return v(
          s * x,
          y + a * sin(h),
          z + 7.61 + b * cos(h) - 0.55 * bell(sin(h), 0.12, 0.52) * sin(PI * t) * max(0, cos(h)),
        );
      },
      (t, q, h) => blend('ffeae3', 'ad626e', cos(h) > 0 ? bell(sin(h), 0.02, 0.6) * sin(t * PI) : 0),
      true,
      s === 1,
    );
    part('Ink', head, 'flat', 0);
    tube(
      [
        [10.9, 6.4, 0.4],
        [12.1, 7.3, 0.52],
        [13.3, 7.6, 0.57],
        [15.9, 7.65, 0.83],
      ].map(([x, y, z]) => [x * s, y, z + 7.61]),
      (t) => 0.09 * sin(PI * t),
      'b97a83',
    );
  }
  // Eye surfaces are conformal to the face. Both lids have corrective morphs.
  for (const s of sides) {
    const x0 = 4.56;
    function eye(u, b, lift = 0.0) {
      let x = (x0 + u * 3.12) * s,
        arch = max(0, 1 - u * u),
        mid = 7.92 - u * 0.12,
        top = mid + 1.5 * pow(arch, 0.75),
        bottom = mid - 1.26 * pow(arch, 0.86);
      let y = mix(bottom, top, b),
        z = front(x, y) + 0.095 + 0.37 * arch * 4 * b * (1 - b) + lift,
        U = v(x, y, z);
      let cy = mid - 0.43 * arch;
      U.blink = v(0, cy - y, front(x, cy) + 0.11 + lift - z);
      if (s < 0) U.wink = U.blink;
      let jy = mid + 0.62 * arch;
      U.joy = v(0, jy - y, front(x, jy) + 0.12 + lift - z);
      return U;
    }
    part('Iris', head, 'flat', 0);
    surface(
      44,
      100,
      (t, q) => eye(q * 2 - 1, t),
      (t, q, h, P) => {
        let x = (s * P.x - x0 + 0.18) / 1.69,
          y = (P.y - 8.27) / 1.83,
          R = Math.hypot(x, y),
          H = Math.atan2(y, x);
        let C = blend('fff9ef', 'dabdca', smooth((t - 0.55) * 2.5) * 0.8);
        if (R < 1.012) {
          let a = blend('19162c', '495887', smooth(0.36 - y * 0.76));
          a = blend(a, 'acaacf', bell(y, -0.72, 0.24) * 0.87);
          a = blend(
            a,
            'c2ddff',
            bell(R, 0.72, 0.18) * (0.1 + 0.09 * sin(H * 27) + 0.05 * cos(H * 61)) * clamp(-y + 0.36),
          );
          a = blend(a, '201932', smooth((R - 0.82) * 6));
          a = blend(a, '151226', 1 - smooth((Math.hypot(x * 1.35, (y - 0.09) * 0.89) - 0.32) * 14));
          C = blend(C, a, smooth((1.014 - R) * 21));
        }
        return C;
      },
      false,
    );
    for (let [u, b, r] of [
      [-s * 0.27, 0.73, 0.208],
      [-s * 0.16, 0.79, 0.07],
      [s * 0.31, 0.26, 0.085],
      [s * 0.36, 0.31, 0.05],
    ]) {
      let p = eye(u, b, 0.055);
      surface(
        6,
        12,
        (t, q, h) => {
          let a = (t - 0.5) * 3.14,
            U = v(p.x + r * sin(h) * cos(a), p.y + r * sin(a) * 0.84, p.z + r * 0.65 * cos(h) * cos(a));
          U.blink = p.blink.clone().add(p).sub(U);
          U.joy = p.joy.clone().add(p).sub(U);
          if (s < 0) U.wink = U.blink;
          return U;
        },
        'fffbf2',
      );
    }
    function lid(b, r, color, off) {
      surface(
        8,
        54,
        (t, q) => {
          let u = q * 2 - 1,
            U = eye(u, b, 0.085),
            d = (t - 0.4) * r * pow(sin(PI * q), 0.5) * (1 + 0.5 * u);
          U.y += d + off;
          U.z += 0.05;
          return U;
        },
        color,
        false,
      );
    }
    lid(1, 0.5, '271a2c', 0.06);
    lid(0, 0.068, '713e50', 0);
    part('Ink', head, 'flat', 0);
    function stroke(A, r, c, depth = 0.16) {
      tube(
        A.map(([a, b]) => [s * a, b, front(a, b) + depth]),
        (t) => r * pow(sin(PI * t), 0.63),
        c,
      );
    }
    stroke(
      [
        [1.65, 8.93],
        [3.06, 9.82],
        [5.08, 9.98],
        [6.68, 9.37],
        [7.39, 8.57],
      ],
      0.035,
      'a16678',
    );
    stroke(
      [
        [1.85, 11.6],
        [3.45, 12.05],
        [5.18, 12.05],
        [7.03, 11.48],
      ],
      0.104,
      '6a3d50',
    );
    stroke(
      [
        [6.4, 9],
        [7.08, 8.38],
        [7.73, 7.89],
        [8.46, 7.99],
      ],
      0.19,
      '27192a',
      0.26,
    );
    for (let k = 0; k < 3; k++)
      stroke(
        [
          [7.0 + k * 0.2, 8.38 - k * 0.21],
          [7.55 + k * 0.16, 8.38 - k * 0.17],
          [7.8 + k * 0.24, 8.65 - k * 0.18],
        ],
        0.044,
        '392035',
        0.29,
      );
    for (let k = 0; k < 5; k++)
      stroke(
        [
          [4.72 + 0.29 * k, 6.18],
          [4.92 + 0.29 * k, 6.47],
        ],
        0.023,
        'e999a5',
        0.065,
      );
  }
  part('Lip', head, 'flat', 0);
  let lips = Array.from({ length: 15 }, (_, j) => {
    let x = (j - 7) * 0.208,
      y = 3.24 + 0.17 * x * x + 0.044 * x;
    return [x, y, front(x, y) + 0.061];
  });
  tube(
    lips,
    (t) => 0.055 * pow(sin(PI * t), 0.33),
    '802f46',
    42,
    9,
    (P, t) => {
      P.joy = v(0, 0.17 - 0.27 * sin(t * PI), 0);
      return P;
    },
  );
  tube(
    [
      [0.0, 6.02, 0],
      [0.14, 5.89, 0],
      [0.015, 5.71, 0],
    ].map(([x, y]) => [x, y, front(x, y) + 0.07]),
    (t) => 0.041 * sin(PI * t),
    'bc737d',
  );
  // Wire frames with individual rims, lenses, pads, hinges and temples.
  for (let s of sides) {
    let lens = (a, r) => {
      let x = s * (4.78 + 3.46 * r * cos(a)),
        y = 7.64 + 2.99 * r * sin(a) + 0.21 * r * sin(2 * a);
      return [x, y, 11.86 - 0.041 * x * x + 0.016 * (y - 7.64)];
    };
    part('Eyewear', head, 'paint', 0.012);
    tube(
      Array.from({ length: 49 }, (_, i) => lens((i * tau) / 48, 1)),
      0.052,
      '412537',
      112,
      8,
    );
    tube(
      [
        [8.16 * s, 7.66, 9.12],
        [8.95 * s, 7.62, 8.65],
        [10.49 * s, 7.84, 5.51],
        [10.68 * s, 8.29, 0.43],
        [10.7 * s, 7.18, -2],
      ],
      0.084,
      '3c2533',
    );
    orb([s * 8.34, 7.63, 9.04], [0.28, 0.119, 0.122], silver);
    orb([s * 1.48, 7.25, 11.52], [0.17, 0.38, 0.09], 'dfc1c6', 16, 10, s * 0.32);
    part('Glass', head, 'glass', 0);
    surface(8, 56, (t, q, h) => v(...lens(h, t)), 'fbeafe');
    part('Eyewear', head, 'paint', 0.012);
    tube(
      Array.from({ length: 9 }, (_, j) => lens(1.63 + j * 0.104, 0.97)),
      (t) => 0.024 * sin(PI * t),
      'fff7ef',
    );
  }
  tube(
    [
      [-1.28, 7.86, 11.79],
      [-0.64, 8.28, 11.94],
      [0, 8.41, 12],
      [0.64, 8.28, 11.94],
      [1.28, 7.86, 11.79],
    ],
    0.065,
    '412537',
  );
  // Hair locks are closed, tapered, curved sections with painted longitudinal accents.
  function pigment(s, y, u, a, id, back = 0) {
    let bright = s < 0,
      root = bright ? 'c6bdcf' : '2c1022',
      body = bright ? 'f8f4fc' : '671e36',
      shade = bright ? 'a198b1' : '321022';
    let b = blend(root, body, 0.52 + 0.47 * cos((y - 19) * 0.18));
    b = blend(
      b,
      shade,
      0.33 * back + 0.39 * abs(u) ** 3 + 0.16 * (1 - cos(a)) + 0.09 * sin(id * 3) + 0.14 * bell(u, 0.47, 0.12),
    );
    let H = bright ? 'fffefc' : 'bc5168',
      line = bell(y, 20.7 + 1.6 * sin(id * 0.43 + u * 0.44), 1.92);
    b = blend(
      b,
      H,
      line * (bright ? 0.96 : 0.63) * (0.65 + 0.35 * cos(u * 3.1)) + 0.15 * bell(y, 1 + sin(id), 2.1),
    );
    b = blend(b, H, (0.12 + 0.32 * line) * bell(u, -0.58 + 0.14 * sin(y * 0.16), 0.09));
    return blend(b, bright ? 'ffffff' : 'e88b94', bell(u, -0.31, 0.067) * (0.14 + 0.54 * line));
  }
  function lock(P, s, id, thick = 0.42, dir = [1, 0, 0], N = 36, M = 18) {
    let last = -1,
      center,
      X,
      Z,
      r;
    surface(
      N,
      M,
      (t, q, h) => {
        if (t !== last) {
          last = t;
          const row = spline(P, t);
          center = v(...row);
          r = max(0.002, row[3]);
          let Tn = v(...spline(P, min(t + 0.002, 1)))
            .sub(v(...spline(P, max(0, t - 0.002))))
            .normalize();
          let guide = v(...dir);
          Z = Tn.clone().cross(guide).normalize();
          X = Z.clone().cross(Tn).normalize();
        }
        return center
          .clone()
          .addScaledVector(X, r * sin(h))
          .addScaledVector(Z, min(r * 0.65, thick) * cos(h));
      },
      (t, q, h, p) => pigment(s, p.y, sin(h), h, id),
      true,
      true,
    );
  }
  for (const s of sides) {
    const tag = s < 0 ? 'Pearl' : 'Mulberry',
      mirror = (P) => P.map(([x, ...p]) => [x * s, ...p]);
    const backA = spring(tag + '_bob', head, 8 * s, 14, -4, 54, 10, 0.64);
    const backB = spring(tag + '_tip', backA, 10 * s, 6, -6, 37, 8, 0.95);
    const wback = (P) =>
      P.y > 8 ? blendBone(head, backA, (15 - P.y) / 7) : blendBone(backA, backB, (8 - P.y) / 7);
    part(tag + ' cap', wback, 'paint', 0.052);
    // Split cap closed at the crown, jaw-length bob in back.
    surface(
      52,
      68,
      (t, q) => {
        let angle = q * PI,
          limit = 1.35 + 0.74 * smooth((q - 0.1) / 0.32),
          a = t * limit,
          extra = max(0, a - 1.6);
        let y = 14.1 + 15.35 * cos(a) - extra * 6.4,
          rad = sin(min(a, 1.56)) * (1 - 0.075 * extra * extra);
        return v(s * 13.53 * sin(angle) * rad, y, 14.01 * cos(angle) * rad - 1.32);
      },
      (t, q, h, p) => pigment(s, p.y, 0.1, 0, 4, 0.72),
      false,
      s === 1,
    );
    for (let j = 0; j < 14; j++) {
      const angle = 1.03 + j * 0.15,
        xx = sin(angle),
        zz = cos(angle);
      const point = (r, y, w, d = 0) => [s * (r * xx + zz * d), y, r * zz - 1.27 - xx * d, w];
      let end = -3.3 + 2.1 * sin(3.62 * j + s);
      part(tag + ' locks', wback, 'paint', 0.027);
      lock(
        [
          point(0.32, 29.24, 0.16),
          point(5.6, 28.52, 1.12),
          point(10.98, 24.3, 1.78),
          point(13.82, 17.4, 1.91),
          point(14.03, 9.66, 1.81, 0.5),
          point(13.83, end + 4.4, 1.59, 0.43),
          point(13.93 + 0.97 * cos(j), end + 1.32, 0.82, 0.22),
          point(14.4 + sin(j * 3), end, 0.008, -1.13),
        ],
        s,
        j,
        0.82,
        [zz, 0, -s * xx],
        45,
        14,
      );
    }
    // Curtain lock with a two-joint spring chain.
    const a = spring(tag + '_temple', head, s * 9, 13, 9, 58, 11, 1.1),
      b = spring(tag + '_curl', a, s * 7, 1, 11, 36, 8.7, 1.52),
      c = spring(tag + '_end', b, s * 6, -10, 12, 25, 7, 2.1);
    let hairBind = (p) =>
      p.y > 4
        ? blendBone(head, a, (14 - p.y) / 10)
        : p.y > -6
          ? blendBone(a, b, (4 - p.y) / 10)
          : blendBone(b, c, (-p.y - 6) / 11);
    part(tag + ' curl', hairBind, 'paint', 0.035);
    lock(
      mirror([
        [0.04, 27, 6, 0.22],
        [4.92, 25, 8.3, 2],
        [8.33, 20, 9.66, 2.43],
        [9.09, 13.42, 9.65, 2.14],
        [9.14, 7.45, 9.86, 1.56],
        [8.51, 2.76, 9.23, 1.37],
        [6.68, -2.61, 9.14, 1.33],
        [5.49, -8.7, 13.54, 1.18],
        [5.31, -14.53, 14.31, 0.84],
        [3.64, -21.76, 14.52, 0.02],
      ]),
      s,
      4,
      0.84,
      [1, 0, 0],
      72,
      24,
    );
    lock(
      mirror([
        [8.2, 18.3, 10, 0.3],
        [9.9, 11.9, 9.46, 0.86],
        [9.81, 5.3, 9.19, 0.71],
        [8.85, 0.64, 9.82, 0.69],
        [6.55, -4.65, 11.18, 0.38],
        [5.96, -11.2, 14.02, 0.01],
      ]),
      s,
      2,
      0.29,
    );
    for (let j = 0; j < 3; j++) {
      let C = s < 0 ? 'a79cb5' : '371326';
      tube(
        mirror([
          [9.46, 15, 10.12],
          [10.69 + 0.22 * j, 8, 9.97],
          [9.24 + j * 0.42, 1.4, 9.42],
          [6.4 + j * 0.44, -6, 10.45],
          [5.8 + j * 0.36, -12, 11.6],
          [3.3 + j * 1.44, -20 - j, 12.1],
        ]),
        (t) => 0.032 * sin(t * PI),
        C,
        48,
        5,
      );
    }
    part(tag + ' fringe', head, 'paint', 0.031);
    lock(
      mirror([
        [0, 27.23, 6, 0.1],
        [5, 26.8, 6.6, 2.55],
        [9.3, 23, 6.9, 3.04],
        [11.54, 17.3, 6.89, 2.31],
        [12.32, 12.22, 6.82, 1.38],
        [14.72, 8.92, 6.1, 0.008],
      ]),
      s,
      1,
      0.75,
    );
    lock(
      mirror([
        [0.1, 26.65, 7.42, 0.09],
        [3, 25.22, 9.55, 1.56],
        [6.1, 21, 11.32, 2.08],
        [7.98, 16, 11.16, 1.84],
        [9.46, 12.05, 10.74, 1.07],
        [10.21, 6.22, 10, 0.008],
      ]),
      s,
      2,
      0.61,
    );
    // Wild flyaways, bundled but individually drawn.
    part(tag + ' linework', wback, 'paint', 0);
    for (let j = 0; j < 4; j++)
      tube(
        mirror([
          [9, 23, 4],
          [12 + j * 0.35, 19, 4.2],
          [14 + j * 0.48, 13, 3.75],
          [14.9 + 0.65 * sin(4 * j), 7, 3.21],
          [15.1 + 0.73 * j, 2.23 - j, 3],
          [16.4 + j * 0.7, 1 - j * 1.1, 3.8],
        ]),
        (t) => 0.044 * pow(sin(PI * t), 0.6),
        s < 0 ? '796e84' : '39132a',
        52,
        6,
      );
    // Tufted round buns.
    part(tag + ' pompoms', head, 'paint', 0.038);
    const pom = [11.5 * s, 23.73, -1.64];
    orb(pom, [3.65, 3.67, 3.7], snow, 36, 25);
    for (let j = 0; j < 78; j++) {
      let y = 1 - (j + 0.5) / 39,
        rad = sqrt(1 - y * y),
        x = rad * sin(j * 2.399),
        z = rad * cos(j * 2.399);
      let C = [pom[0] + x * 3.15, pom[1] + y * 3.13, pom[2] + z * 3.2];
      orb(
        C,
        [0.68 + 0.19 * sin(j), 1.02 + 0.11 * cos(j), 0.78],
        blend('d6cede', 'fffbfe', 0.49 + 0.52 * y + 0.16 * cos(j * 54)),
        10,
        7,
        -0.6 * x,
      );
    }
  }
  part('Pearl fringe', head, 'paint', 0.031);
  lock(
    [
      [0, 26.91, 7.24, 0.13],
      [-2.8, 24.23, 10.53, 1.98],
      [-5.25, 19.5, 12.02, 2.32],
      [-6.93, 13.92, 11.85, 1.7],
      [-7.43, 8.7, 10.83, 0.012],
    ],
    -1,
    4,
    0.63,
  );
  lock(
    [
      [0, 26.6, 7.8, 0.04],
      [-1.52, 22.72, 11.89, 0.96],
      [-2.32, 18, 12.26, 1.14],
      [-1.26, 13.95, 12.01, 0.82],
      [0.8, 9.39, 11.64, 0.01],
    ],
    -1,
    12,
    0.46,
  );
  lock(
    [
      [-0.05, 26.31, 7.93, 0.03],
      [-0.9, 21.13, 12.09, 0.73],
      [-0.81, 15.77, 12.4, 0.42],
      [0.4, 11.14, 12.1, 0.01],
    ],
    -1,
    10,
    0.26,
  );
  part('Mulberry fringe', head, 'paint', 0.031);
  lock(
    [
      [0, 26.59, 7.1, 0.1],
      [1.27, 23.6, 10.42, 1.83],
      [2.33, 19.13, 12.16, 2.84],
      [4.66, 14.23, 12.18, 2.59],
      [7.46, 11.22, 11.14, 1.05],
      [8.5, 9.2, 10.1, 0.02],
    ],
    1,
    11,
    0.83,
  );
  lock(
    [
      [0, 26.45, 7.7, 0.1],
      [0.22, 22.34, 11.91, 1.02],
      [0.68, 16.91, 12.64, 1.02],
      [1.28, 12.3, 12.12, 0.54],
      [2.13, 9.44, 11.51, 0.01],
    ],
    1,
    8,
    0.39,
  );
  lock(
    [
      [0.11, 26.85, 7.5, 0.04],
      [4.17, 24.34, 10.5, 1.93],
      [7.19, 19.33, 11.56, 2.78],
      [10.29, 14.35, 10.46, 1.91],
      [13.2, 10.22, 8, 0.94],
      [16.26, 9.34, 7.31, 0.01],
    ],
    1,
    3,
    0.68,
  );
  for (let s of sides) {
    let tuft = spring('Wisp' + s, head, 0, 27, 5, 43, 6, 2.7);
    part('Silk' + s, (p, t) => blendBone(head, tuft, t * 3), 'paint', 0.029);
    lock(
      s < 0
        ? [
            [0, 26.78, 6, 0.15],
            [-3.72, 30.77, 7.1, 1.09],
            [-7.79, 31.42, 7.55, 1.51],
            [-11.47, 29.73, 7.26, 1.32],
            [-13.43, 26.39, 6.84, 0.01],
          ]
        : [
            [0, 26.84, 5, 0.25],
            [0.52, 30.86, 5.88, 0.69],
            [2.98, 32.89, 5.83, 0.53],
            [6.06, 32.22, 5.66, 0.35],
            [7.81, 29.72, 5.27, 0.01],
          ],
      s,
      2,
      0.38,
      [0, 1, 0.33],
      42,
      14,
    );
  }
  // Hair pins conform to each side's depth.
  part('Barrettes', head, 'paint', 0.018);
  function pin(a, b, C, r = 0.144) {
    tube([a, b], r, C, 12, 10);
    for (let i of [a, b]) orb(i, [r, r, r], C, 12, 8);
  }
  pin([-8.39, 17.7, 12.56], [-4.82, 16.86, 12.97], black);
  pin([-8.21, 15.8, 12.36], [-5.45, 12.95, 12.78], black);
  pin([-8.41, 13.59, 12.21], [-4.9, 14.99, 13.12], black);
  pin([3.77, 13.23, 13.29], [6.06, 17.18, 13.1], 'f9f0fd');
  pin([6.33, 12.04, 12.49], [8.26, 15.58, 12.82], 'f9f0fd');
  orb([-7.96, 17.67, 12.77], [0.99, 0.98, 0.44], 'fff4eb', 28, 18);
  orb([-7.96, 16.99, 12.76], [0.64, 0.49, 0.39], 'fff4eb');
  for (let s of sides) orb([-7.96 + s * 0.42, 17.62, 13.16], [0.208, 0.214, 0.086], black);
  orb([-7.96, 17.32, 13.18], [0.078, 0.1, 0.047], ink);
  for (let j = 0; j < 5; j++)
    orb(
      [7.03 + 0.49 * cos((tau * j) / 5), 21.1 + 0.49 * sin((tau * j) / 5), 12.22],
      [0.48, 0.46, 0.237],
      '3e2639',
    );
  orb([7.03, 21.1, 12.43], [0.38, 0.38, 0.11], '533146');
  // Neck, collar, straps and clasp
  part('Neck', (p) => (p.y < -8 ? chest : blendBone(chest, neck, (p.y + 8) / 8)), 'skin', 0.03);
  loft(
    [
      [-21, 12, 6, 0, 0],
      [-13, 14.4, 6.91, 0, 0],
      [-9, 15.72, 6.25, 0, -0.8],
      [-6.56, 12.3, 5.46, 0, -1.2],
      [-5, 6.78, 4.36, 0, -1.2],
      [-3, 4.28, 4.09, 0, -0.79],
      [2.28, 4.21, 4.04, 0, -0.43],
      [5.3, 5, 4.21, 0, -0.28],
    ],
    (t, q, h, p) => blend(skin, 'c58896', 0.68 * bell(p.y, 0, 5) + 0.22 * bell(p.x, 0, 8)),
  );
  part('Choker', neck, 'paint', 0.045);
  loft(
    [
      [-4.34, 4.88, 4.42, 0, -0.7],
      [-4.13, 4.85, 4.6, 0, -0.7],
      [-3, 4.62, 4.55, 0, -0.7],
      [-1.28, 4.52, 4.37, 0, -0.7],
      [-1.18, 4.37, 4.18, 0, -0.7],
    ],
    black,
    56,
    10,
  );
  loft(
    [
      [-3.94, 4.94, 4.66, 0, -0.7],
      [-1.58, 4.69, 4.57, 0, -0.7],
    ],
    (t, q, h) =>
      blend('524657', 'f3e2e8', 0.24 + 0.56 * bell(abs(sin(h)), 0.53, 0.2) + 0.18 * pow(cos(h * 12), 8)),
    56,
    5,
  );
  tube(
    [
      [-1.24, -3.93, 4.21],
      [-1.21, -1.68, 4.26],
      [-1, -1.5, 4.26],
      [1, -1.5, 4.26],
      [1.23, -1.69, 4.23],
      [1.18, -4.13, 4.23],
      [0.98, -4.33, 4.26],
      [-1, -4.32, 4.26],
      [-1.22, -4.15, 4.25],
      [-1.24, -3.93, 4.21],
    ],
    0.175,
    silver,
    65,
    10,
  );
  pin([-1.14, -2.89, 4.19], [1.14, -2.89, 4.19], silver, 0.13);
  pin([0, -2.62, 4.54], [0, -4.51, 4.55], 'ebdce6', 0.18);
  part('Harness', chest, 'paint', 0.026);
  for (let s of sides) {
    tube(
      [
        [s * 1, -4.28, 4.13],
        [s * 0.9, -5.24, 4.02],
        [0, -6.1, 4.66 + s * 0.19],
        [-s * 3, -8.51, 5.7],
        [-s * 5.7, -10.71, 6.11],
      ],
      0.19,
      black,
    );
    tube(
      [
        [s * 6.82, -14, 6.45],
        [s * 7.31, -9.6, 6.31],
        [s * 7.75, -7.2, 4.68],
        [s * 7.82, -6, 3],
        [s * 7.32, -5.32, -1],
        [s * 7.41, -6, -5.28],
        [s * 7, -12, -6.32],
      ],
      0.38,
      black,
    );
  }
  const trunk = (p) =>
    p.y < -42 ? blendBone(hip, spine, (p.y + 57) / 15) : blendBone(spine, chest, (p.y + 42) / 17);
  part('Knit', trunk, 'paint', 0.04);
  loft(
    [
      [-61, 14, 9, 0, 0],
      [-54, 12, 8, 0, 0],
      [-42, 10.88, 7.2, 0, 0],
      [-35, 11.02, 7.92, 0, 0],
      [-24, 13.69, 9.97, 0, 0.62],
      [-19.2, 14.23, 9.82, 0, 0.93],
      [-13, 14.53, 7.88, 0, 0.16],
      [-8.26, 14.51, 6.82, 0, 0],
    ],
    (t, q, h) => blend('1e1927', '453145', 0.49 + 0.26 * cos(2 * h) + 0.16 * cos(58 * h)),
    80,
    50,
    (P, t, h) => {
      P.y -= 3 * pow(max(0, cos(h)), 5) * t ** 6;
      return P;
    },
  );
  tube(
    [
      [-10, -8.4, 5.21],
      [-6, -10, 6.83],
      [0, -11.22, 7.61],
      [6, -10, 6.83],
      [10, -8.4, 5.21],
    ],
    0.25,
    black,
  );
  const hem = [
    [-61.6, 18.55, 12.86, 0.02],
    [-59, 18.21, 12.27, 0.02],
    [-55.21, 17.95, 11.38, 0.04],
    [-53.36, 18.93, 12.27, 0.28],
    [-49, 18.52, 12.26, 0.51],
    [-39, 16.18, 10.91, 1],
    [-28, 16.2, 12.06, 2.1],
    [-20, 17.25, 12.61, 4.1],
    [-13, 17.9, 10.3, 7.9],
    [-8, 17.31, 9.24, 11.5],
  ];
  function coat(t, u, s) {
    let [y, rx, rz, gap] = spline(hem, t),
      a = mix(Math.asin(gap / rx), PI, u);
    let dr =
      (0.22 * sin(8 * a + 7 * t) + 0.21 * cos(14 * a - 4 * t) + 0.24 * sin(4 * a + 35 * t)) * smooth(u * 7);
    return v(
      s * (rx + dr) * sin(a),
      y + 0.32 * sin(4 * a + 3 * t),
      cos(a) * (rz + dr) + 0.71 * bell(y, -21, 8),
    );
  }
  for (let s of sides) {
    part('Parka', trunk, 'paint', 0.052);
    surface(
      55,
      56,
      (t, u) => coat(t, u, s),
      (t, q) =>
        blend(
          '301828',
          '64263e',
          0.38 + 0.16 * sin(19 * q + 3 * t) + 0.23 * sin(5 * q + 3 * t) + 0.14 * bell(t, 0.34, 0.1),
        ),
      false,
      s < 0,
    );
    const edge = (u, d) =>
      Array.from({ length: 36 }, (_, j) => {
        let p = coat(j / 35, u, s);
        return [p.x, p.y, p.z + d];
      });
    tube(edge(0.002, 0), 0.34, '301925', 72, 9);
    tube(edge(0.024, 0.09), 0.06, '8d4451', 74, 6);
    tube(edge(0.19, 0.04), 0.084, '361625', 70, 6);
    for (let j = 0; j < 90; j++) {
      const p = coat((j + 0.2) / 90, 0.003, s);
      orb([p.x, p.y, p.z + 0.22], [0.34, 0.082, 0.14], j % 4 === 0 ? 'ac889a' : 'dbbdc2', 8, 5, 0.14 * s);
    }
  }
  part('Fastener', trunk, 'paint', 0.02);
  orb([0, -55, 11.73], [0.72, 1.08, 0.46], silver);
  tube(
    [
      [0, -55, 12],
      [0, -55.76, 12.61],
      [0.64, -56.14, 12.56],
      [0.46, -58.63, 12.39],
      [-0.42, -58.63, 12.39],
      [-0.55, -56.16, 12.54],
      [0, -55.76, 12.61],
    ],
    0.175,
    silver,
  );
  // Fur mantle with layered tapering guard hairs that follow each shoulder.
  for (let s of sides) {
    part('Foxglove', chest, 'paint', 0.039);
    const collar = (u, h) => {
      const [x, y, z, rx, ry] = spline(
        [
          [3.71, -22.5, 11, 0.05, 0.05],
          [7.81, -15.08, 11.44, 3.22, 2.54],
          [14.34, -11.2, 9.12, 4.62, 4.06],
          [18.81, -10.13, 3.47, 4.88, 4.36],
          [17.31, -8.56, -4.58, 4.27, 4.01],
          [12, -5.52, -9, 4.14, 4.29],
          [6, -4.81, -10.45, 3.86, 4.46],
          [0, -4.8, -11.02, 4, 4.41],
        ],
        u,
      );
      const a = PI * u;
      return v(s * (x + rx * cos(a) * sin(h)), y + ry * cos(h), z + rx * sin(a) * sin(h));
    };
    surface(
      56,
      24,
      (t, q, h) => collar(t, h),
      (t, q, h) => blend('b8a9bf', 'f8f2f9', 0.57 + 0.41 * cos(h)),
      true,
      s > 0,
    );
    let seed = 501;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    part('Ermine', chest, 'paint', 0.012);
    for (let j = 0; j < 300; j++) {
      const t = 0.075 + 0.92 * rnd(),
        h = rnd() * tau,
        P = collar(t, h),
        dx = s * (0.76 * pow(sin(PI * t), 0.8) + 0.53 * cos(t * PI) * sin(h)),
        dz = sin(h) * sin(PI * t),
        dy = cos(h);
      const L = 1.06 + rnd() * 1.47,
        R = 0.51 + rnd() * 0.59;
      let C = blend('d7cde0', 'fffafd', 0.39 + 0.31 * dy + 0.21 * rnd());
      const point = (k, w) => [P.x + dx * k, P.y + (0.46 * dy - 0.42) * k - 0.13 * k * k, P.z + dz * k, w];
      const A = point(-0.85, R * 0.24),
        B = point(0.25, R),
        D = point(L, 0.006);
      const tangent = v(...D)
          .sub(v(...A))
          .normalize(),
        X = v(tangent.y, -tangent.x, 0.01).normalize(),
        Z = X.clone().cross(tangent);
      surface(
        5,
        6,
        (t, q, h) => {
          let row = spline([A, B, D], t);
          return v(...row)
            .addScaledVector(X, row[3] * sin(h))
            .addScaledVector(Z, row[3] * cos(h) * 0.73);
        },
        (t) => blend('bdb2ca', C, 0.36 + t),
      );
    }
  }
  // Relaxed arms and articulated fingers. Y is vertical, +Z is forward.
  for (let s of sides) {
    let tag = s < 0 ? 'R' : 'L',
      shoulder = bone('clavicle_' + tag, chest, 7 * s, -7, -1),
      arm = bone('arm_' + tag, shoulder, s * 15, -10, 0),
      elbow = bone('forearm_' + tag, arm, s * 20, -34, 1),
      hand = bone('hand_' + tag, elbow, 21.5 * s, -57, 4.12);
    let armWeight = (p) =>
      p.y < -28 ? blendBone(elbow, arm, (p.y + 40) / 12) : blendBone(arm, chest, (p.y + 15) / 7);
    part('Sleeve', armWeight, 'paint', 0.053);
    let sleeve = [
      [-57, 4, 4, 21.5 * s, 4.2],
      [-54, 4.57, 4.5, 21.3 * s, 4.1],
      [-53.37, 5.87, 5.66, 21.39 * s, 3.96],
      [-50.19, 6.74, 6.69, 21.64 * s, 3.82],
      [-43, 6.9, 6.92, 20.87 * s, 2.13],
      [-38, 6.04, 6.28, 20.97 * s, 1.65],
      [-36.15, 6.34, 6.83, 20.64 * s, 1.3],
      [-34.82, 5.74, 6.18, 20.42 * s, 1.18],
      [-32, 6.47, 6.56, 20.06 * s, 0.85],
      [-24, 6.22, 6.54, 18.79 * s, 0.39],
      [-17, 6.43, 6.51, 17.74 * s, 0.25],
      [-12, 6.75, 6.6, 16.35 * s, 0],
      [-10, 5.57, 5.29, 15.31 * s, 0],
      [-8, 2, 2, 15 * s, 0],
    ];
    function wrinkle(P, t, h) {
      let k =
        (0.22 * sin(4 * h + 23 * t) + 0.18 * cos(9 * h + 15 * t) + 0.13 * sin(52 * t + 2 * h)) * smooth(t * 7);
      P.x += k * sin(h);
      P.z += k * cos(h);
      P.y += sin(2 * h + t * 20) * (0.28 + 0.7 * bell(t, 0.49, 0.09));
      return P;
    }
    loft(
      sleeve,
      (t, q, h) =>
        blend('3b182a', '753249', 0.37 + 0.18 * sin(5 * h + 13 * t) + 0.27 * cos(3 * h) + 0.16 * sin(t * 24)),
      46,
      88,
      wrinkle,
    );
    for (let a of [s * 1.54, s * 2.85]) {
      tube(
        Array.from({ length: 44 }, (_, j) => {
          let t = 0.14 + j * 0.016,
            [y, rx, rz, x, z] = spline(sleeve, t);
          return wrinkle(v(x + (rx + 0.03) * sin(a), y, z + (rz + 0.03) * cos(a)), t, a).toArray();
        }),
        0.064,
        '411e31',
        68,
        6,
      );
    }
    part('Cuff', elbow, 'paint', 0.045);
    loft(
      [
        [-58, 3.84, 4.12, s * 21.55, 4.14],
        [-57.64, 4, 4.17, s * 21.55, 4.12],
        [-53.95, 4.54, 4.72, s * 21.32, 4.08],
        [-53.52, 4.41, 4.48, 21.27 * s, 4.09],
      ],
      (t, q, h) => blend('261729', '532a39', 0.37 + 0.33 * cos(36 * h)),
      88,
      7,
    );
    part('Hands', hand, 'skin', 0.025);
    const hx = s * 21.51;
    loft(
      [
        [-63.51, 0.91, 2.36, hx, 4.31],
        [-62.41, 1.42, 2.89, hx, 4.52],
        [-60.03, 1.65, 2.97, hx, 4.72],
        [-56.14, 1.82, 2.33, hx, 4.12],
      ],
      skin,
      24,
      16,
    );
    for (let j = 0; j < 5; j++) {
      const thumb = j === 4,
        Z = thumb ? 6.32 : 6.62 - j * 1.41,
        Y = thumb ? -59 : -62.31 - 0.53 * sin(j * 0.91),
        X = hx - (thumb ? 0.55 * s : 0),
        len = [5.62, 6.24, 5.73, 4.48, 4.39][j],
        r = thumb ? 0.87 : 0.702 - j * 0.04;
      const A = bone(tag + '_digit_' + j, hand, X, Y, Z),
        B = bone(tag + '_joint_' + j, A, X, Y - 0.47 * len, Z),
        D = bone(tag + '_distal_' + j, B, X - s * 0.44, Y - 0.73 * len, Z);
      part(
        'Digits',
        (p, t) => (t > 0.43 ? blendBone(A, B, (0.72 - t) / 0.29) : blendBone(B, D, (0.43 - t) / 0.26)),
        'skin',
        0.019,
      );
      let rows = [0, 0.28, 0.48, 0.68, 0.86, 0.96, 1].map((t, f) => [
        Y - t * len,
        r * [1, 0.94, 0.93, 0.8, 0.74, 0.54, 0.04][f],
        r * [1, 0.94, 0.93, 0.8, 0.74, 0.54, 0.04][f],
        X - s * (thumb ? t * 1.11 : 1.55 * t * t),
        Z + (thumb ? 1.9 * sin(t * 1.93) : (0.23 - j * 0.17) * t),
      ]);
      loft(rows.reverse(), skin, 12, 16);
    }
  }
  // Knife pleats, opaque tights and platform boots.
  part('Pleats', hip, 'paint', 0.032);
  surface(
    22,
    192,
    (t, q, h) => {
      let k = (0.5 + 0.5 * sin(24 * h + 0.16)) * 1.13 * (1 - 0.82 * t),
        scale = 1 - 0.33 * t;
      return v(
        (21 * scale + k) * sin(h),
        -73 + 18 * t + 0.27 * sin(9 * h) + 0.36 * cos(3 * h),
        (14 * scale + k) * cos(h),
      );
    },
    (t, q, h) =>
      t > 0.088 && t < 0.127
        ? '98647c'
        : blend('181425', '443046', 0.48 + 0.38 * sin(h * 24) + 0.12 * sin(4 * h)),
  );
  for (let s of sides) {
    let tag = s === 1 ? 'L' : 'R',
      leg = bone('thigh_' + tag, hip, s * 7, -61, 0),
      knee = bone('shin_' + tag, leg, s * 7.86, -91, 1.08),
      foot = bone('foot_' + tag, knee, s * 8.15, -121, 0),
      toe = bone('toe_' + tag, foot, s * 8.15, -128, 6);
    part('Tights', (p) => blendBone(knee, leg, (p.y + 96) / 10), 'paint', 0.04);
    loft(
      [
        [-124, 2.94, 3.14, 8.15 * s, 0],
        [-114, 2.86, 3.16, 8.13 * s, -1.16],
        [-103, 4.14, 4.28, s * 8.21, -0.96],
        [-99, 4.03, 4.09, 8.08 * s, -0.65],
        [-94, 3.29, 3.76, s * 7.88, 0.41],
        [-91, 3.66, 3.85, s * 7.86, 1.08],
        [-87, 4.04, 4.22, s * 7.72, 0.92],
        [-78, 5.62, 6.06, s * 7.36, 0.62],
        [-68, 6.79, 7.36, s * 7.12, 0.19],
        [-59, 6.38, 7.39, s * 7, 0],
      ],
      (t, q, h, p) => blend('211927', '574456', 0.23 + 0.21 * cos(h) + 0.21 * bell(p.y, -90, 8)),
      32,
      52,
    );
    let x = s * 8.15;
    part('Boots', foot, 'paint', 0.044);
    loft(
      [
        [-130, 4.31, 9.23, x, 3.94],
        [-128.14, 4.56, 9.42, x, 3.96],
        [-126.34, 4.43, 8.94, x, 3.96],
        [-125.06, 4.19, 7.05, x, 2.41],
        [-122, 3.96, 4.96, x, 0.09],
        [-119, 3.92, 4.43, x, -0.16],
        [-114.36, 4.62, 4.88, x, -0.61],
        [-113, 4.82, 4.89, x, -0.69],
        [-112.56, 4.26, 4.33, x, -0.76],
        [-113.62, 3.32, 3.36, x, -0.74],
      ],
      (t, q, h) => blend('211b28', '503348', 0.35 + 0.19 * cos(h * 3) + 0.19 * sin(t * 27)),
      38,
      32,
    );
    loft(
      [
        [-132, 4.69, 9.55, x, 4],
        [-131.52, 4.88, 9.8, x, 4],
        [-129.36, 4.88, 9.8, x, 4],
        [-128.81, 4.74, 9.65, x, 4],
      ],
      (t, q, h) => (t > 0.68 && t < 0.85 ? '9b6373' : '231b28'),
      48,
      12,
    );
    for (let j = 0; j < 6; j++) {
      let y = -123.27 + j * 1.62,
        z = 4.26 + 2.55 * exp(-j);
      for (let f of sides) {
        orb([x + f * 1.63, y, z - 0.2], [0.34, 0.33, 0.24], silver, 10, 7);
        tube(
          [
            [x + f * 1.64, y, z],
            [x, y + 0.56, z + 0.28],
            [x - f * 1.61, y + 1.23, 4.33 + 1.15 * exp(-j)],
          ],
          0.145,
          'ad6c7d',
          9,
          6,
        );
      }
    }
  }
  // Welt pockets with diagonally cut trim, sleeve ruching and double stitching
  for (const s of sides) {
    part('Seams', trunk, 'paint', 0.018);
    for (let offset of [0, 0.015]) {
      let route = Array.from({ length: 24 }, (_, j) => {
        let t = j / 23,
          P = coat(0.257 + t * 0.187, 0.129 + offset + 0.136 * t, s);
        P.z += 0.14;
        return P.toArray();
      });
      tube(route, offset ? 0.115 : 0.39, offset ? '8d4857' : '30192b', 38, 8);
    }
    for (let k = 0; k < 2; k++) {
      let route = Array.from({ length: 30 }, (_, j) => {
        let P = coat(0.024 + k * 0.018, 0.008 + (0.97 * j) / 29, s);
        P.z += 0.1 * cos((PI * j) / 29);
        P.x += s * 0.1 * sin((PI * j) / 29);
        return P.toArray();
      });
      tube(route, 0.068, '794154', 58, 6);
    }
    let tag = s < 0 ? 'R' : 'L';
    part('Sleeve trim', joints['arm_' + tag], 'paint', 0.014);
    // Embroidered five-petal patch on the upper sleeve.
    let center = v(23.44 * s, -20.4, 4.62),
      X = v(0.61, 0, -s * 0.79),
      normal = v(s * 0.79, 0, 0.61);
    function point(x, y, z) {
      return center
        .clone()
        .addScaledVector(X, x)
        .add(v(0, y, 0))
        .addScaledVector(normal, z - 0.07 * y);
    }
    surface(6, 54, (t, q, h) => point(3 * t * sin(h), 3 * t * cos(h), 0.21 - 0.56 * t * t), '331827');
    for (let i = 0; i < 2; i++)
      tube(
        Array.from({ length: 45 }, (_, j) =>
          point(
            (2.89 - i * 0.24) * sin((j * PI) / 22),
            (2.89 - i * 0.24) * cos((j * PI) / 22),
            -0.23 + i * 0.11,
          ).toArray(),
        ),
        0.06,
        'b38289',
        62,
        5,
      );
    for (let j = 0; j < 5; j++) {
      surface(
        8,
        14,
        (t, q, h) => {
          let a = (tau * j) / 5,
            r = 1.09 + 0.92 * cos(h) * t,
            u = 0.65 * sin(h) * t;
          return point(cos(a) * r - sin(a) * u, sin(a) * r + cos(a) * u, 0.36 - 0.04 * r * r);
        },
        s === 1 ? 'c499a7' : 'eee6ec',
      );
    }
    orb(point(0, 0, 0.45).toArray(), [0.46, 0.46, 0.46], '6c354a');
  }
  // The zipper tab and small ring hang from a spring joint.
  const charm = spring('zip_pull', hip, 0, -57, 12.41, 66, 7, 3.8);
  part('Pendant', charm, 'paint', 0.025);
  tube(
    [
      [0, -57.93, 12.61],
      [0, -58.56, 13.04],
      [0, -59.54, 13.2],
    ],
    0.084,
    silver,
  );
  orb([0, -60.28, 13.24], [0.95, 0.89, 0.45], silver);
  orb([0, -60.96, 13.24], [0.66, 0.47, 0.35], silver);
  for (let s of sides) orb([s * 0.39, -60.27, 13.64], [0.18, 0.21, 0.091], black);
  // Adjust the garment proportions independently of the face.
  function tailor(P) {
    const k = smooth((-P.y - 4) / 8);
    P.x *= 1 - k * 0.095;
    P.y -= 2.14 * (1 - k);
    return P;
  }
  for (let g of Object.values(layers)) {
    for (let i = 0; i < g.p.length; i += 3) {
      let P = tailor(v().fromArray(g.p, i));
      P.toArray(g.p, i);
    }
  }
  for (let b of bones) {
    tailor(b.center);
    b.position.copy(b.center);
    if (b.parent.isBone) b.position.sub(b.parent.center);
  }
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  function shade(mode, outline) {
    let mat = new T.MeshBasicMaterial({ vertexColors: true, side: outline ? T.BackSide : T.DoubleSide });
    if (mode === 'glass') {
      mat.transparent = true;
      mat.opacity = 0.064;
      mat.depthWrite = false;
    }
    mat.customProgramCacheKey = () => mode + outline;
    if (mode === 'flat' || mode === 'glass') return mat;
    mat.onBeforeCompile = (shader) => {
      let skin = mode === 'skin';
      shader.vertexShader =
        'varying vec3 viewN;\n' +
        shader.vertexShader.replace(
          '#include <skinning_vertex>',
          `
 #include <skinning_vertex>
 mat4 bm=skinWeight.x*boneMatX+skinWeight.y*boneMatY;
 vec3 nSkin=normalize(mat3(bindMatrixInverse*bm*bindMatrix)*normal);
 viewN=normalMatrix*nSkin;
 transformed+=nSkin*${outline.toFixed(5)};
 `,
        );
      shader.fragmentShader =
        'varying vec3 viewN;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
 #include <color_fragment>
 vec3 N=normalize(viewN)*(gl_FrontFacing?1.:-1.);
 float d=dot(N,normalize(vec3(-.44,.68,.67)));
 float k=.45*smoothstep(-.45,.89,d)+.55*smoothstep(.04,.245,d);
 vec3 shadow=${skin ? 'vec3(.94,.78,.81)' : 'vec3(.57,.48,.67)'};
 diffuseColor.rgb*=mix(shadow,vec3(1.055,1.016,1.02),k);
 float rim=smoothstep(.63,.98,1.-abs(N.z))*smoothstep(-.2,.9,N.y+.46*N.x);
 diffuseColor.rgb+=rim*(vec3(.048,.031,.047)+.4*diffuseColor.rgb);
 ${outline ? 'diffuseColor.rgb=vec3(.018,.007,.018)+vColor.rgb*.068;' : ''}
 `,
        );
    };
    return mat;
  }
  for (const { name, mode, outline, p, c, i, w, idx, m, m2, m3 } of Object.values(layers)) {
    let g = new T.BufferGeometry();
    for (let [key, data, size] of [
      ['position', p, 3],
      ['color', c, 3],
      ['skinIndex', i, 4],
      ['skinWeight', w, 4],
    ])
      g.setAttribute(
        key,
        key === 'skinIndex'
          ? new T.Uint16BufferAttribute(data, size)
          : new T.Float32BufferAttribute(data, size),
      );
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    if (m.some(Boolean) || m2.some(Boolean)) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = [m, m2, m3].map((a, i) => {
        let t = new T.Float32BufferAttribute(a, 3);
        t.name = ['Blink', 'Smile', 'Wink'][i];
        return t;
      });
    }
    for (const o of outline ? [0, outline] : [0]) {
      let mesh = new T.SkinnedMesh(g, shade(mode, o));
      mesh.frustumCulled = false;
      mesh.name = name + (o ? ' contour' : '');
      mesh.userData.outline = !!o;
      mesh.bind(skeleton, new T.Matrix4());
      root.add(mesh);
      rigMeshes.push(mesh);
    }
  }
  return { root, skeleton, bones, joints, springs, rigMeshes };
}
