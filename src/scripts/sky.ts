// Live animated sky: WebGL port of the old site's renderer. Off for reduced motion or without WebGL.
import { FRAGMENT_SHADER } from './sky-shader';
import type { SkyState, WeatherFx } from './sky-state';

export type SkyTarget = Partial<SkyState & WeatherFx>;
export interface SkyHandle { set(target: SkyTarget): void; running: boolean }
const KEYS = ['aqi', 'day', 'dusk', 'sx', 'sy', 'cloud', 'rain', 'snow', 'storm', 'fog'] as const;
const LEVEL_TINT = ['#2b6cb0', '#3b7bbf', '#8a8f6a', '#9a7350', '#7a4a45', '#4a2c2c'];

function staticSky(root: HTMLElement): SkyHandle {
  root.classList.add('sky-fallback');
  return {
    running: false,
    set(t) {
      const lvl = Math.max(0, Math.min(5, Math.round(t.aqi ?? 0)));
      const night = (t.day ?? 1) < 0.3;
      root.style.setProperty('--sky-top', night ? '#0b1026' : LEVEL_TINT[lvl]);
    },
  };
}

export function startSky(canvas: HTMLCanvasElement): SkyHandle {
  const root = canvas.parentElement ?? document.body;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return staticSky(root);
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return staticSky(root);

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return staticSky(root);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc);
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ['uRes', 'uTime', 'uAqi', 'uDay', 'uDusk', 'uSun', 'uCloud', 'uRain', 'uSnow', 'uStorm', 'uFog']) U[n] = gl.getUniformLocation(prog, n);

  const SCALE = 0.5; // half resolution; clouds are soft anyway
  const resize = () => {
    canvas.width = Math.max(2, innerWidth * SCALE);
    canvas.height = Math.max(2, innerHeight * SCALE);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  addEventListener('resize', resize);
  resize();

  const cur: Record<string, number> = { aqi: 1, day: 1, dusk: 0, sx: 0.5, sy: 0.8, cloud: 0, rain: 0, snow: 0, storm: 0, fog: 0 };
  let tgt: Record<string, number> = { ...cur };
  const t0 = performance.now();
  let last = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden || now - last < 1000 / 30) return; // cap at 30 fps
    last = now;
    for (const k of KEYS) cur[k] += ((tgt[k] ?? 0) - (cur[k] ?? 0)) * 0.04;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, (now - t0) / 1000 + 400);
    gl.uniform1f(U.uAqi, cur.aqi); gl.uniform1f(U.uDay, cur.day); gl.uniform1f(U.uDusk, cur.dusk);
    gl.uniform2f(U.uSun, cur.sx, cur.sy);
    gl.uniform1f(U.uCloud, cur.cloud); gl.uniform1f(U.uRain, cur.rain); gl.uniform1f(U.uSnow, cur.snow);
    gl.uniform1f(U.uStorm, cur.storm); gl.uniform1f(U.uFog, cur.fog);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.style.opacity = '1';
  };
  requestAnimationFrame(frame);
  canvas.dataset.running = 'true';
  return {
    running: true,
    set(t) {
      const next = { ...tgt };
      for (const k of KEYS) if (typeof t[k] === 'number') next[k] = t[k] as number;
      tgt = next;
    },
  };
}
