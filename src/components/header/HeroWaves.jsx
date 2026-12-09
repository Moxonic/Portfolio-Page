import React, { useEffect, useRef } from 'react';
import './heroWaves.css';

/*
  HeroWaves
  Three soft RGB light waves (CIE 1931 primaries 700 / 546.1 / 435.8 nm) travelling
  along the 3D diagonal k = (1,1,1)/√3, each polarised in its own plane 60° apart.
  Rendered with WebGL in one pass: every wave is a ribbon whose fragment shader draws
  a soft gaussian halo plus a thin sharp core, with depth of field and a slow focus pull.

  Performance:
  - pauses when the hero is off screen
  - holds still while the page scrolls, continues from the same frame afterwards
  - lowers resolution by itself if a machine drops frames
  - shows one still frame for prefers-reduced-motion
  - without WebGL the hero simply shows without the waves
*/

// Settings
const perf = { maxDpr: 1.5, minDpr: 0.75, fps: 60 };
const interactive = false;                                    // true = mouse turns the scene
const showReadout = true;                                     // wavelength / frequency readout
const C = 299792.458;                                         // speed of light, nm·THz
const base = { cycles: 1.6, speed: 0.0005, amp: 62 };         // red reference wave
const lw = 24, strength = 0.8;                                // halo width, centre brightness
const mod = { depth: 0.55, rate: 0.0002, along: 0.8 };        // amplitude modulation
const cam = { f: 600, D: 600, tilt: 0.38, spin: 0.00007, yaw0: -0.6 };
const dof = { amount: 3.2, maxBlur: 3.5, pull: 0.00012, range: 0.22 };
const S0 = 420, N = 280, AX = 200;
const pos = { x: 0.62, y: 0.46 };                             // beam centre, fraction of hero size
const BG = [8 / 255, 8 / 255, 8 / 255];                       // matches --bg #080808

const WAVES = [
  { n: 'R', nm: 700,   c: [200, 40, 48], core: [255, 120, 125], ph: 0,   mp: 0,   th: 0 },
  { n: 'G', nm: 546.1, c: [40, 160, 80], core: [120, 230, 150], ph: 2.1, mp: 2.3, th: Math.PI / 3 },
  { n: 'B', nm: 435.8, c: [50, 80, 210], core: [130, 160, 255], ph: 4.2, mp: 4.1, th: 2 * Math.PI / 3 },
];

const RIBBON_VS = `
attribute vec2 a_pos;attribute float a_ac;attribute vec3 a_col;attribute vec3 a_core;attribute vec3 a_p;
uniform vec2 u_res;
varying float v_ac;varying vec3 v_col;varying vec3 v_core;varying vec3 v_p;
void main(){v_ac=a_ac;v_col=a_col;v_core=a_core;v_p=a_p;
gl_Position=vec4(a_pos.x/u_res.x*2.0-1.0,1.0-a_pos.y/u_res.y*2.0,0.0,1.0);}`;
const RIBBON_FS = `
precision mediump float;
varying float v_ac;varying vec3 v_col;varying vec3 v_core;varying vec3 v_p;
void main(){float a=abs(v_ac);
float halo=exp(-a*a*4.0)*v_p.x;
float e=v_p.z;float core=(1.0-smoothstep(e*0.5,e*1.5,a))*v_p.y;
gl_FragColor=vec4(v_col*halo+v_core*core,1.0);}`;
const LINES_VS = `
attribute vec2 a_pos;attribute vec4 a_col;uniform vec2 u_res;varying vec4 v_col;
void main(){v_col=a_col;gl_Position=vec4(a_pos.x/u_res.x*2.0-1.0,1.0-a_pos.y/u_res.y*2.0,0.0,1.0);}`;
const LINES_FS = `precision mediump float;varying vec4 v_col;void main(){gl_FragColor=v_col;}`;

const HeroWaves = () => {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const roRef = useRef(null);
  const axRefs = [useRef(null), useRef(null), useRef(null)];

  useEffect(() => {
    const wrap = wrapRef.current, cv = canvasRef.current, ro = roRef.current;
    const axEl = axRefs.map(r => r.current);
    const gl = cv.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) { wrap.style.display = 'none'; return undefined; }

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); return p; };
    const ribbon = prog(RIBBON_VS, RIBBON_FS);
    const lines = prog(LINES_VS, LINES_FS);

    const rb = gl.createBuffer(), lb = gl.createBuffer();
    const RS = 12;
    const rData = new Float32Array(3 * (N + 1) * 2 * RS);
    let lData = new Float32Array(6 * 2 * 1200);

    const R = { pos: gl.getAttribLocation(ribbon, 'a_pos'), ac: gl.getAttribLocation(ribbon, 'a_ac'), col: gl.getAttribLocation(ribbon, 'a_col'), core: gl.getAttribLocation(ribbon, 'a_core'), p: gl.getAttribLocation(ribbon, 'a_p'), res: gl.getUniformLocation(ribbon, 'u_res') };
    const G = { pos: gl.getAttribLocation(lines, 'a_pos'), col: gl.getAttribLocation(lines, 'a_col'), res: gl.getUniformLocation(lines, 'u_res') };

    let W = 0, H = 0, dpr = 1, dprCap = perf.maxDpr;
    const rs = () => {
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      W = wrap.clientWidth; H = wrap.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
    };
    rs();
    window.addEventListener('resize', rs);

    let mx = 0, tmx = 0;
    const hero = wrap.parentElement;
    const onMove = e => { const r = hero.getBoundingClientRect(); tmx = (e.clientX - r.left) / r.width - 0.5; };
    if (interactive) hero.addEventListener('mousemove', onMove);

    const r3 = Math.sqrt(3), r2 = Math.sqrt(2), r6 = Math.sqrt(6);
    const U = [1 / r3, 1 / r3, 1 / r3], E1 = [1 / r2, -1 / r2, 0], E2 = [1 / r6, 1 / r6, -2 / r6];
    const fR = C / 700;
    const L = WAVES.map(w => {
      const thz = C / w.nm, k = thz / fR;
      return { ...w, thz, k, cycles: base.cycles * k, speed: base.speed * k, amp: base.amp / k, mr: mod.rate * (0.7 + k * 0.4), env: 1, pts: new Array(N + 1), ct: Math.cos(w.th), st: Math.sin(w.th), cn: w.c.map(v => v / 255), coren: w.core.map(v => v / 255) };
    });

    let cx = 0, cy = 0, focus = 1, ca = 1, sa = 0;
    const axisPts = new Array(N + 1);
    const cb = Math.cos(cam.tilt), sb = Math.sin(cam.tilt);
    const proj = (X, Y, Z) => { const x1 = X * ca + Z * sa, z1 = -X * sa + Z * ca, y2 = Y * cb + z1 * sb, z2 = -Y * sb + z1 * cb, k = cam.f / (cam.D + z2); return [cx + x1 * k, cy - y2 * k, k]; };
    const pt = (t, a, b) => proj(U[0] * t + E1[0] * a + E2[0] * b, U[1] * t + E1[1] * a + E2[1] * b, U[2] * t + E1[2] * a + E2[2] * b);

    let li = 0;
    const seg = (a, b, al) => {
      if (li + 12 > lData.length) { const n = new Float32Array(lData.length * 2); n.set(lData); lData = n; }
      lData[li++] = a[0]; lData[li++] = a[1]; lData[li++] = 1; lData[li++] = 1; lData[li++] = 1; lData[li++] = al;
      lData[li++] = b[0]; lData[li++] = b[1]; lData[li++] = 1; lData[li++] = 1; lData[li++] = 1; lData[li++] = al;
    };
    const dashed = (f, n, al) => { for (let i = 0; i < n; i++) seg(f(i / n), f((i + 0.35) / n), al); };

    const guides = () => {
      li = 0;
      const ax = [[AX, 0, 0], [0, AX, 0], [0, 0, AX]];
      ax.forEach((a, i) => {
        dashed(t => { const m = -0.4 + t * 1.4; return proj(a[0] * m, a[1] * m, a[2] * m); }, 24, 0.14);
        const e = proj(a[0] * 1.08, a[1] * 1.08, a[2] * 1.08);
        axEl[i].style.transform = `translate(${e[0] - 3}px,${e[1] - 8}px)`;
      });
      for (let t = -S0; t <= S0; t += 84) {
        const ring = []; let k = 0;
        for (let i = 0; i <= 32; i++) { const q = i / 32 * Math.PI * 2, p = pt(t, Math.cos(q) * base.amp, Math.sin(q) * base.amp); k += p[2]; ring.push(p); }
        k /= 33;
        const bl = Math.min(1, Math.abs(k - focus) * dof.amount), al = 0.05 * (1 - bl * 0.7);
        for (let i = 0; i < 32; i++) seg(ring[i], ring[i + 1], al);
      }
      dashed(t => pt(-S0 * 1.4 + t * S0 * 2.8, 0, 0), 60, 0.1);
    };

    const build = (l, t) => {
      for (let i = 0; i <= N; i++) {
        const v = i / N, u = -S0 + v * 2 * S0;
        const env = 1 - mod.depth * (0.5 + 0.5 * Math.sin(t * l.mr + l.mp + v * Math.PI * mod.along));
        if (i === N / 2) l.env = env;
        const d = l.amp * env * Math.sin(v * l.cycles * Math.PI * 2 - t * l.speed + l.ph);
        l.pts[i] = pt(u, d * l.ct, d * l.st);
      }
    };

    const ribbonVerts = (l, off) => {
      let o = off * RS;
      for (let i = 0; i <= N; i++) {
        const p = l.pts[i], a = axisPts[Math.max(0, i - 1)], b = axisPts[Math.min(N, i + 1)], q = l.pts[Math.max(0, i - 1)], r = l.pts[Math.min(N, i + 1)];
        let tx = (b[0] - a[0]) * 0.5 + (r[0] - q[0]) * 0.5, ty = (b[1] - a[1]) * 0.5 + (r[1] - q[1]) * 0.5;
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = -ty, ny = tx, k = p[2];
        const bl = Math.min(1, Math.abs(k - focus) * dof.amount), spread = 1 + bl * dof.maxBlur;
        const v = i / N, ends = Math.min(1, Math.min(v, 1 - v) / 0.12), endFade = ends * ends * (3 - 2 * ends);
        const fade = Math.min(1, Math.max(0.3, (k - 0.55) * 1.6)) * endFade;
        const hw = lw * k * spread * 0.6;
        const haloA = strength * fade / Math.sqrt(spread);
        const coreA = 0.6 * fade * Math.pow(1 - bl, 2);
        const coreEdge = Math.max(0.6, k) * (1 + bl * 2) * 0.5 / hw;
        for (let side = -1; side <= 1; side += 2) {
          rData[o++] = p[0] + nx * hw * side; rData[o++] = p[1] + ny * hw * side; rData[o++] = side;
          rData[o++] = l.cn[0]; rData[o++] = l.cn[1]; rData[o++] = l.cn[2];
          rData[o++] = l.coren[0]; rData[o++] = l.coren[1]; rData[o++] = l.coren[2];
          rData[o++] = haloA; rData[o++] = coreA; rData[o++] = coreEdge;
        }
      }
    };

    let lastRo = 0;
    const frame = t => {
      mx += (tmx - mx) * 0.04;
      const rot = cam.yaw0 + Math.sin(t * cam.spin) * 0.5 + mx * 1.2;
      ca = Math.cos(rot); sa = Math.sin(rot);
      cx = W * pos.x; cy = H * pos.y; focus = 1 + Math.sin(t * dof.pull) * dof.range;

      gl.clearColor(BG[0], BG[1], BG[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);

      guides();
      gl.useProgram(lines); gl.uniform2f(G.res, W, H);
      gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, lData.subarray(0, li), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(G.pos); gl.vertexAttribPointer(G.pos, 2, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(G.col); gl.vertexAttribPointer(G.col, 4, gl.FLOAT, false, 24, 8);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.LINES, 0, li / 6);
      gl.disableVertexAttribArray(G.pos); gl.disableVertexAttribArray(G.col);

      for (let i = 0; i <= N; i++) axisPts[i] = pt(-S0 + i / N * 2 * S0, 0, 0);
      L.forEach((l, i) => { build(l, t); ribbonVerts(l, i * (N + 1) * 2); });
      gl.useProgram(ribbon); gl.uniform2f(R.res, W, H);
      gl.bindBuffer(gl.ARRAY_BUFFER, rb); gl.bufferData(gl.ARRAY_BUFFER, rData, gl.DYNAMIC_DRAW);
      const st = RS * 4;
      gl.enableVertexAttribArray(R.pos); gl.vertexAttribPointer(R.pos, 2, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(R.ac); gl.vertexAttribPointer(R.ac, 1, gl.FLOAT, false, st, 8);
      gl.enableVertexAttribArray(R.col); gl.vertexAttribPointer(R.col, 3, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(R.core); gl.vertexAttribPointer(R.core, 3, gl.FLOAT, false, st, 24);
      gl.enableVertexAttribArray(R.p); gl.vertexAttribPointer(R.p, 3, gl.FLOAT, false, st, 36);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = 0; i < 3; i++) gl.drawArrays(gl.TRIANGLE_STRIP, i * (N + 1) * 2, (N + 1) * 2);
      [R.pos, R.ac, R.col, R.core, R.p].forEach(a => gl.disableVertexAttribArray(a));

      if (showReadout && t - lastRo > 200) {
        lastRo = t;
        const fd = Math.round(cam.f / focus - cam.D);
        ro.innerHTML = L.map(l => `<span style="color:rgb(${l.core.join(',')})">${l.n}</span>  ${l.nm.toFixed(1)} nm   ${Math.round(l.thz)} THz   θ ${String(Math.round(l.th * 180 / Math.PI)).padStart(3)}°   A ${l.env.toFixed(2)}`).join('\n')
          + `\n\nk  (1, 1, 1) / √3\nfocus  z ${fd >= 0 ? '+' : ''}${fd}`;
      }
    };

    // Loop: own clock, pause off screen, hold still while scrolling, adapt resolution
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, lastDraw = 0, visible = true, slow = 0, simT = 4000, scrolling = false, scrollTimer = 0;
    const onScroll = () => { scrolling = true; clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { scrolling = false; }, 150); };
    window.addEventListener('scroll', onScroll, { passive: true });

    const loop = t => {
      if (!visible) { raf = 0; return; }
      raf = requestAnimationFrame(loop);
      if (t - lastDraw < 1000 / perf.fps - 2) return;
      const dt = t - lastDraw; lastDraw = t;
      if (scrolling) return;
      simT += Math.min(dt, 50);
      if (dt > 1000 / perf.fps * 1.5 && dt < 200) slow++; else slow = Math.max(0, slow - 1);
      if (slow > 40 && dprCap > perf.minDpr) { dprCap = Math.max(perf.minDpr, Math.min(dprCap, dpr) - 0.25); slow = 0; rs(); }
      frame(simT);
    };

    const io = new IntersectionObserver(e => {
      visible = e[0].isIntersecting;
      if (visible && !reduce && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(wrap);

    if (reduce) frame(simT); else raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      clearTimeout(scrollTimer);
      window.removeEventListener('resize', rs);
      window.removeEventListener('scroll', onScroll);
      if (interactive) hero.removeEventListener('mousemove', onMove);
      gl.deleteBuffer(rb); gl.deleteBuffer(lb); gl.deleteProgram(ribbon); gl.deleteProgram(lines);
    };
  }, []);

  return (
    <div className="hero-waves" ref={wrapRef} aria-hidden="true">
      <canvas ref={canvasRef} />
      <span className="hero-waves__ax" ref={axRefs[0]}>x</span>
      <span className="hero-waves__ax" ref={axRefs[1]}>y</span>
      <span className="hero-waves__ax" ref={axRefs[2]}>z</span>
      {showReadout && <div className="hero-waves__readout" ref={roRef} />}
    </div>
  );
};

export default HeroWaves;
