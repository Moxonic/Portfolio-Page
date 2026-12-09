import React, { useEffect, useRef } from 'react';

/* ── Hero background: three light waves ────────────────────────
   Red, green and blue light drawn as transverse waves travelling
   along one diagonal beam in 3D, each in its own polarisation plane
   and with its true relative wavelength (the CIE 1931 primaries), so
   green and blue oscillate faster and smaller than red. A slow camera
   drift and a wandering depth of field keep it alive without asking
   for attention. It does not react to the pointer.

   Drawn with WebGL: each wave is one triangle strip, and the fragment
   shader paints a soft gaussian halo with a thin sharp core, blended
   additively. Not every browser has WebGL (Chrome without graphics
   acceleration has none), so if it is missing, breaks, or draws
   nothing, the same waves are drawn with the plain 2D canvas instead.

   Purely decorative. It sits behind the hero content and scrolls
   with it, holds still while the page is scrolling, stops when the
   hero is off screen, lowers its own resolution if frames run slow,
   and draws a single still frame for visitors who prefer reduced
   motion.                                                           */

const C = 299792.458;                                   // speed of light, nm·THz

const PERF = { maxDpr: 2, minDpr: 0.75, fps: 60 };
const BASE = { cycles: 1.6, speed: 0.0005, amp: 62 };   // the red reference wave
const GLOW = { width: 24, strength: 0.7 };              // halo width, brightness
const MOD  = { depth: 0.55, rate: 0.0002, along: 0.8 }; // slow amplitude swell
const CAM  = { f: 600, D: 600, tilt: 0.38, spin: 0.00007, yaw0: -0.6 };
const DOF  = { amount: 3.2, maxBlur: 3.5, pull: 0.00012, range: 0.22 };

/* Soft-glow settings for the 2D fallback: the halo is built from
   stacked translucent ribbons. Never drawn above 1:1 resolution: the
   picture is all soft glow, and not filling extra pixels is what keeps
   it smooth without a graphics card. */
const SOFT = { layers: 14, chunk: 14, maxDpr: 1, minDpr: 0.5 };

const HALF = 420;                    // beam half-length
const N    = 420;                    // points per wave
const BG   = [8 / 255, 8 / 255, 8 / 255];   // the page background (--bg)

/* Beam along the space diagonal (1,1,1)/√3, plus two vectors
   perpendicular to it that the waves swing in. */
const r2 = Math.sqrt(2), r3 = Math.sqrt(3), r6 = Math.sqrt(6);
const U  = [1 / r3, 1 / r3, 1 / r3];
const E1 = [1 / r2, -1 / r2, 0];
const E2 = [1 / r6, 1 / r6, -2 / r6];

const makeWaves = () => {
  const redThz = C / 700;
  return [
    { nm: 700,   glow: [200, 40, 48], core: [255, 120, 125], phase: 0,   modPhase: 0,   plane: 0 },
    { nm: 546.1, glow: [40, 160, 80], core: [120, 230, 150], phase: 2.1, modPhase: 2.3, plane: Math.PI / 3 },
    { nm: 435.8, glow: [50, 80, 210], core: [130, 160, 255], phase: 4.2, modPhase: 4.1, plane: (2 * Math.PI) / 3 },
  ].map((w) => {
    const k = (C / w.nm) / redThz;   // frequency relative to red
    return {
      cycles: BASE.cycles * k,
      speed: BASE.speed * k,
      amp: BASE.amp / k,
      phase: w.phase,
      modPhase: w.modPhase,
      modRate: MOD.rate * (0.7 + k * 0.4),
      cos: Math.cos(w.plane),
      sin: Math.sin(w.plane),
      glow: w.glow.map(v => v / 255),
      core: w.core.map(v => v / 255),
      pts: new Array(N + 1),
    };
  });
};

const RIBBON_VS = `
attribute vec2 a_pos; attribute float a_across; attribute vec3 a_glow; attribute vec3 a_core; attribute vec3 a_p;
uniform vec2 u_res;
varying float v_across; varying vec3 v_glow; varying vec3 v_core; varying vec3 v_p;
void main() {
  v_across = a_across; v_glow = a_glow; v_core = a_core; v_p = a_p;
  gl_Position = vec4(a_pos.x / u_res.x * 2.0 - 1.0, 1.0 - a_pos.y / u_res.y * 2.0, 0.0, 1.0);
}`;

/* v_p = (halo strength, core strength, core edge). */
const RIBBON_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying float v_across; varying vec3 v_glow; varying vec3 v_core; varying vec3 v_p;
void main() {
  float a = abs(v_across);
  /* Gaussian, shifted so it reaches exactly zero at the ribbon's edge
     (otherwise the edge shows as a faint hard line). */
  float halo = max(exp(-a * a * 4.0) - 0.0183, 0.0) / 0.9817 * v_p.x;
  float core = (1.0 - smoothstep(v_p.z * 0.5, v_p.z * 1.5, a)) * v_p.y;
  gl_FragColor = vec4(v_glow * halo + v_core * core, 1.0);
}`;

const LINE_VS = `
attribute vec2 a_pos; attribute float a_alpha; uniform vec2 u_res; varying float v_alpha;
void main() {
  v_alpha = a_alpha;
  gl_Position = vec4(a_pos.x / u_res.x * 2.0 - 1.0, 1.0 - a_pos.y / u_res.y * 2.0, 0.0, 1.0);
}`;

const LINE_FS = `
precision mediump float; varying float v_alpha;
void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, v_alpha); }`;

const program = (gl, vs, fs) => {
  const p = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  });
  gl.linkProgram(p);
  return p;
};

const STRIDE = 12;        // floats per ribbon vertex
const AXIS_DASHES = 60;   // dashes in the faint line along the beam

const rgb = (v) => v.map(x => Math.round(x * 255)).join(',');

const HeroWaves = () => {
  const wrapRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const host = wrap.parentElement;

    const newCanvas = () => {
      wrap.textContent = '';
      const el = document.createElement('canvas');
      wrap.appendChild(el);
      return el;
    };

    let canvas = newCanvas();
    let gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      powerPreference: 'low-power',
    });
    let ctx2d = null;   // set when the 2D fallback is in use

    const waves  = makeWaves();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ribbon = gl && program(gl, RIBBON_VS, RIBBON_FS);
    const lines  = gl && program(gl, LINE_VS, LINE_FS);
    const ribbonBuf = gl && gl.createBuffer();
    const lineBuf   = gl && gl.createBuffer();
    const ribbonData = new Float32Array(3 * (N + 1) * 2 * STRIDE);
    const lineData   = new Float32Array(AXIS_DASHES * 2 * 3);
    const axisPts    = new Array(N + 1);

    /* Per-point scratch values for the 2D fallback. */
    const side      = new Float32Array((N + 1) * 2);
    const halfWidth = new Float32Array(N + 1);
    const fadeAt    = new Float32Array(N + 1);
    const blurAt    = new Float32Array(N + 1);
    const glowAt    = new Float32Array(N + 1);

    const R = gl && {
      pos:    gl.getAttribLocation(ribbon, 'a_pos'),
      across: gl.getAttribLocation(ribbon, 'a_across'),
      glow:   gl.getAttribLocation(ribbon, 'a_glow'),
      core:   gl.getAttribLocation(ribbon, 'a_core'),
      p:      gl.getAttribLocation(ribbon, 'a_p'),
      res:    gl.getUniformLocation(ribbon, 'u_res'),
    };
    const G = gl && {
      pos:   gl.getAttribLocation(lines, 'a_pos'),
      alpha: gl.getAttribLocation(lines, 'a_alpha'),
      res:   gl.getUniformLocation(lines, 'u_res'),
    };

    let W = 0, H = 0, dpr = 1, dprCap = PERF.maxDpr;
    let zoom = 1, cx = 0, cy = 0;
    let focus = 1, ca = 1, sa = 0;
    const cb = Math.cos(CAM.tilt), sb = Math.sin(CAM.tilt);

    let frameId = 0, visible = true;
    let lastDraw = 0, simTime = 0, slow = 0;
    let scrolling = false, scrollTimer = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width  = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
      else ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

      /* Keep the beam in proportion on small screens, and centre it
         there; on wide screens it sits a little right of centre. */
      zoom = Math.min(1.15, Math.max(0.55, W / 1200));
      cx = W * (W < 900 ? 0.5 : 0.6);
      cy = H * 0.46;
    };

    const project = (X, Y, Z) => {
      const x1 = X * ca + Z * sa;
      const z1 = -X * sa + Z * ca;
      const y2 = Y * cb + z1 * sb;
      const z2 = -Y * sb + z1 * cb;
      const k  = CAM.f / (CAM.D + z2);
      return [cx + x1 * k * zoom, cy - y2 * k * zoom, k];
    };

    /* A point `s` along the beam, displaced (a, b) across it. */
    const beamPoint = (s, a, b) => project(
      U[0] * s + E1[0] * a + E2[0] * b,
      U[1] * s + E1[1] * a + E2[1] * b,
      U[2] * s + E1[2] * a + E2[2] * b
    );

    /* Point the camera and set the focal plane for time `t`. */
    const aim = (t) => {
      const rot = CAM.yaw0 + Math.sin(t * CAM.spin) * 0.5;
      ca = Math.cos(rot);
      sa = Math.sin(rot);
      focus = 1 + Math.sin(t * DOF.pull) * DOF.range;
    };

    const buildAxisPoints = () => {
      for (let i = 0; i <= N; i++) axisPts[i] = beamPoint(-HALF + (i / N) * 2 * HALF, 0, 0);
    };

    const buildWave = (w, t) => {
      for (let i = 0; i <= N; i++) {
        const v = i / N;
        const swell = 1 - MOD.depth * (0.5 + 0.5 * Math.sin(t * w.modRate + w.modPhase + v * Math.PI * MOD.along));
        const d = w.amp * swell * Math.sin(v * w.cycles * Math.PI * 2 - t * w.speed + w.phase);
        w.pts[i] = beamPoint(-HALF + v * 2 * HALF, d * w.cos, d * w.sin);
      }
    };

    /* Unit vector across the wave at point i, written to `side`. */
    const acrossAt = (w, i) => {
      const a = axisPts[Math.max(0, i - 1)], b = axisPts[Math.min(N, i + 1)];
      const q = w.pts[Math.max(0, i - 1)],   r = w.pts[Math.min(N, i + 1)];
      const tx = (b[0] - a[0]) * 0.5 + (r[0] - q[0]) * 0.5;
      const ty = (b[1] - a[1]) * 0.5 + (r[1] - q[1]) * 0.5;
      const len = Math.hypot(tx, ty) || 1;
      side[i * 2]     = -ty / len;
      side[i * 2 + 1] =  tx / len;
    };

    /* Soft fade at both ends of the beam, 0 → 1 → 0 along it. */
    const endFade = (i) => {
      const v = i / N;
      const e = Math.min(1, Math.min(v, 1 - v) / 0.12);
      return e * e * (3 - 2 * e);
    };

    /* ── WebGL ──────────────────────────────────────────────── */

    const buildAxisDashes = () => {
      let o = 0;
      for (let i = 0; i < AXIS_DASHES; i++) {
        [i / AXIS_DASHES, (i + 0.35) / AXIS_DASHES].forEach((t) => {
          const p = beamPoint(-HALF * 1.4 + t * HALF * 2.8, 0, 0);
          lineData[o++] = p[0];
          lineData[o++] = p[1];
          lineData[o++] = 0.08;
        });
      }
    };

    /* Two vertices per point, pushed out either side of the wave. Each
       carries its own blur, from its distance to the focal plane. */
    const buildRibbon = (w, firstVertex) => {
      let o = firstVertex * STRIDE;
      for (let i = 0; i <= N; i++) {
        const p = w.pts[i];
        acrossAt(w, i);

        const depth  = p[2];
        const blur   = Math.min(1, Math.abs(depth - focus) * DOF.amount);
        const spread = 1 + blur * DOF.maxBlur;
        const fade   = Math.min(1, Math.max(0.3, (depth - 0.55) * 1.6)) * endFade(i);

        const half  = GLOW.width * zoom * depth * spread * 0.6;
        const haloA = GLOW.strength * fade / Math.sqrt(spread);
        const coreA = 0.6 * fade * Math.pow(1 - blur, 2);
        const coreEdge = Math.max(0.6, depth) * (1 + blur * 2) * 0.5 / half;

        for (let s = -1; s <= 1; s += 2) {
          ribbonData[o++] = p[0] + side[i * 2] * half * s;
          ribbonData[o++] = p[1] + side[i * 2 + 1] * half * s;
          ribbonData[o++] = s;
          ribbonData[o++] = w.glow[0]; ribbonData[o++] = w.glow[1]; ribbonData[o++] = w.glow[2];
          ribbonData[o++] = w.core[0]; ribbonData[o++] = w.core[1]; ribbonData[o++] = w.core[2];
          ribbonData[o++] = haloA; ribbonData[o++] = coreA; ribbonData[o++] = coreEdge;
        }
      }
    };

    const drawGL = (t) => {
      aim(t);

      gl.clearColor(BG[0], BG[1], BG[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);

      /* The faint dashed line along the beam. */
      buildAxisDashes();
      gl.useProgram(lines);
      gl.uniform2f(G.res, W, H);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, lineData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(G.pos);
      gl.vertexAttribPointer(G.pos, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(G.alpha);
      gl.vertexAttribPointer(G.alpha, 1, gl.FLOAT, false, 12, 8);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.LINES, 0, AXIS_DASHES * 2);
      gl.disableVertexAttribArray(G.pos);
      gl.disableVertexAttribArray(G.alpha);

      /* The three waves, additive. */
      buildAxisPoints();
      waves.forEach((w, i) => {
        buildWave(w, t);
        buildRibbon(w, i * (N + 1) * 2);
      });

      const stride = STRIDE * 4;
      gl.useProgram(ribbon);
      gl.uniform2f(R.res, W, H);
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
      gl.bufferData(gl.ARRAY_BUFFER, ribbonData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(R.pos);    gl.vertexAttribPointer(R.pos,    2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(R.across); gl.vertexAttribPointer(R.across, 1, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(R.glow);   gl.vertexAttribPointer(R.glow,   3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(R.core);   gl.vertexAttribPointer(R.core,   3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(R.p);      gl.vertexAttribPointer(R.p,      3, gl.FLOAT, false, stride, 36);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = 0; i < waves.length; i++) {
        gl.drawArrays(gl.TRIANGLE_STRIP, i * (N + 1) * 2, (N + 1) * 2);
      }
      [R.pos, R.across, R.glow, R.core, R.p].forEach(a => gl.disableVertexAttribArray(a));
    };

    /* True if the frame just drawn has anything in it but background. */
    const drewSomething = () => {
      const w = canvas.width, h = canvas.height;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const floor = Math.round(BG[0] * 255) + 12;
      for (let i = 0; i < px.length; i += 4 * 7) {
        if (px[i] > floor || px[i + 1] > floor || px[i + 2] > floor) return true;
      }
      return false;
    };

    /* ── 2D fallback: the same picture ──────────────────────── */

    const draw2d = (t) => {
      const c = ctx2d;
      aim(t);

      c.globalCompositeOperation = 'source-over';
      c.fillStyle = `rgb(${rgb(BG)})`;
      c.fillRect(0, 0, W, H);

      const a = beamPoint(-HALF * 1.4, 0, 0), b = beamPoint(HALF * 1.4, 0, 0);
      c.lineWidth = 1;
      c.setLineDash([2, 6]);
      c.strokeStyle = 'rgba(255,255,255,0.08)';
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.stroke();
      c.setLineDash([]);

      c.lineJoin = 'round';
      c.lineCap  = 'round';
      c.globalCompositeOperation = 'lighter';

      buildAxisPoints();

      waves.forEach((w) => {
        buildWave(w, t);
        const glow = rgb(w.glow), core = rgb(w.core);

        /* Per point: which way is "across" the wave, how wide the glow
           is there (wider the further it is from the focal plane) and
           how bright. */
        for (let i = 0; i <= N; i++) {
          const depth  = w.pts[i][2];
          const blur   = Math.min(1, Math.abs(depth - focus) * DOF.amount);
          const spread = 1 + blur * DOF.maxBlur;

          acrossAt(w, i);
          halfWidth[i] = GLOW.width * zoom * depth * spread * 0.5;
          fadeAt[i]    = Math.min(1, Math.max(0.3, (depth - 0.55) * 1.6)) * endFade(i);
          blurAt[i]    = blur;
          glowAt[i]    = fadeAt[i] / Math.sqrt(spread);
        }

        /* The glow: nested ribbons, each one continuous outline along
           the whole wave, so there are no joints to show. One flat
           colour per wave: browsers dither gradients, and stacked up
           that reads as grain. The ends taper to a point instead. */
        let level = 0;
        for (let i = 0; i <= N; i++) {
          level += glowAt[i] / (N + 1);
          halfWidth[i] *= endFade(i);
        }
        c.fillStyle = `rgba(${glow},${(GLOW.strength * 1.2 / SOFT.layers) * level})`;
        for (let layer = 1; layer <= SOFT.layers; layer++) {
          const f = layer / SOFT.layers;
          c.beginPath();
          for (let i = 0; i <= N; i++) {
            const p = w.pts[i], h = halfWidth[i] * f;
            const x = p[0] + side[i * 2] * h, y = p[1] + side[i * 2 + 1] * h;
            if (i === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          }
          for (let i = N; i >= 0; i--) {
            const p = w.pts[i], h = halfWidth[i] * f;
            c.lineTo(p[0] - side[i * 2] * h, p[1] - side[i * 2 + 1] * h);
          }
          c.closePath();
          c.fill();
        }

        /* The thin sharp core, in short segments so it can fade out
           where the wave leaves the focal plane. */
        for (let start = 0; start < N; start += SOFT.chunk) {
          const mid   = start + SOFT.chunk / 2;
          const coreA = 0.75 * fadeAt[mid] * Math.pow(1 - blurAt[mid], 2);
          if (coreA <= 0.01) continue;

          c.beginPath();
          for (let i = start; i <= start + SOFT.chunk; i++) {
            const p = w.pts[i];
            if (i === start) c.moveTo(p[0], p[1]);
            else c.lineTo(p[0], p[1]);
          }
          c.lineCap = 'butt';      // round caps would bead at every joint
          c.strokeStyle = `rgba(${core},${coreA})`;
          c.lineWidth = Math.max(0.6, w.pts[mid][2]) * (1 + blurAt[mid] * 2);
          c.stroke();
        }
      });
    };

    const draw = (t) => (gl ? drawGL(t) : draw2d(t));

    /* ── Running it ─────────────────────────────────────────── */

    const sizeWatcher = new ResizeObserver(() => {
      resize();
      draw(reduce ? 4000 : simTime);
    });

    /* Leave WebGL for the 2D canvas. A canvas keeps the first kind of
       context it was given, so this needs a fresh one. */
    const fallBack = () => {
      if (ctx2d) return;
      gl = null;
      dprCap = Math.min(dprCap, SOFT.maxDpr);   // 2D fills are costly per pixel
      canvas = newCanvas();
      ctx2d = canvas.getContext('2d');
      resize();
      draw(reduce ? 4000 : simTime);
      sizeWatcher.disconnect();
      sizeWatcher.observe(canvas);
    };

    const loop = (now) => {
      frameId = 0;
      if (!visible) return;
      frameId = requestAnimationFrame(loop);

      if (now - lastDraw < 1000 / PERF.fps - 2) return;
      const dt = now - lastDraw;
      lastDraw = now;
      if (scrolling) return;                 // hold still while the page scrolls
      simTime += Math.min(dt, 50);           // own clock, so it never jumps after a pause

      /* Frames running slow for a while: drop the resolution a notch. */
      const floor = gl ? PERF.minDpr : SOFT.minDpr;
      if (dt > (1000 / PERF.fps) * 1.5 && dt < 200) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 40 && dprCap > floor) {
        dprCap = Math.max(floor, Math.min(dprCap, dpr) - 0.25);
        slow = 0;
        resize();
      }

      draw(simTime);
    };

    const start = () => {
      if (!reduce && visible && !frameId) frameId = requestAnimationFrame(loop);
    };

    const onScroll = () => {
      scrolling = true;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => { scrolling = false; }, 150);
    };

    const onContextLost = (e) => {
      e.preventDefault();
      fallBack();
    };

    const viewWatcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      start();
    });

    if (gl) {
      canvas.addEventListener('webglcontextlost', onContextLost);
      const linked = gl.getProgramParameter(ribbon, gl.LINK_STATUS)
                  && gl.getProgramParameter(lines, gl.LINK_STATUS);
      resize();
      if (linked) draw(4000);
      if (!linked || !drewSomething()) fallBack();
    } else {
      fallBack();
    }

    draw(reduce ? 4000 : 0);
    sizeWatcher.observe(canvas);
    viewWatcher.observe(host);
    window.addEventListener('scroll', onScroll, { passive: true });
    start();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(scrollTimer);
      sizeWatcher.disconnect();
      viewWatcher.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return <div ref={wrapRef} className="hero__waves" aria-hidden="true" />;
};

export default HeroWaves;
