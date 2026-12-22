/* Hero mark: the D from the logo as a solid black, polished object, with light burning inside its cut.
   Drawn by one WebGL fragment shader (no library). Without WebGL the flat SVG logo stays in its place. */
(() => {
  const mark = document.querySelector(".orbit-mark");
  const canvas = mark?.querySelector(".mark-3d");
  const gl = canvas?.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return;

  const vertex = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fragment = `
precision highp float;
uniform vec2 size; uniform float time; uniform vec2 turn;
const float H = .36, R = .04;              // half thickness, edge rounding
const vec2 ORBIT = vec2(-.708, 1.333);     // centre of the circle that cuts the D

float cutDist(vec2 p) { return abs(length(p - ORBIT) - 1.74); }
float shapeD(vec2 p) {
  vec2 q = p - vec2(-.125, 0.); q.x = max(q.x, 0.);
  return max(length(q) - 1., -.833 - p.x);
}
float body(vec3 p) {
  vec2 w = vec2(max(shapeD(p.xy), .135 - cutDist(p.xy)) + R, abs(p.z) - H + R);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - R;
}
float core(vec3 p) {                       // the sheet of light inside the cut
  vec2 w = vec2(max(cutDist(p.xy) - .012, shapeD(p.xy) + .1), abs(p.z) - H + .1);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.));
}
mat3 rotation(vec2 a) {
  float cy = cos(a.x), sy = sin(a.x), cx = cos(a.y), sx = sin(a.y);
  return mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx) * mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy);
}
// a studio light: a soft-edged rectangle seen in the reflection
float panel(vec3 d, vec3 c, vec3 up, vec2 half_, float soft) {
  c = normalize(c); float k = dot(d, c); if (k <= .02) return 0.;
  vec3 u = normalize(cross(up, c)), v = cross(c, u);
  vec2 q = abs(vec2(dot(d, u), dot(d, v)) / k) - half_;
  return smoothstep(soft, -soft, q.x) * smoothstep(soft, -soft, q.y);
}
vec3 studio(vec3 d) {
  vec3 c = vec3(0.);
  c += vec3(1., .97, .93) * 5.5 * panel(d, vec3(.15, 1., .25), vec3(0., 0., 1.), vec2(1.3, .16), .1);
  c += vec3(1., .97, .93) * 1.5 * panel(d, vec3(-.55, .6, 1.), vec3(0., 1., 0.), vec2(.34, .5), .42);
  c += vec3(1., .55, .2) * 4.2 * panel(d, vec3(1., -.1, .12), vec3(0., 1., 0.), vec2(.12, .9), .1);
  c += vec3(.9, .92, 1.) * 2.4 * panel(d, vec3(-1., .1, .05), vec3(0., 1., 0.), vec2(.07, .8), .07);
  return c;
}
vec3 fire(vec2 p) {                        // orange to yellow, with a bright point travelling through the cut
  vec2 q = p - ORBIT; float a = atan(-q.y, q.x);
  float at = mix(2.1, .1, fract(time / 6.));
  float spot = exp(-pow((a - at) * 7., 2.));
  return mix(vec3(1., .3, .05), vec3(1., .62, .14), smoothstep(1.7, .6, a)) * (.85 + 3.2 * spot) + vec3(1., .85, .6) * spot * 1.4;
}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - size) / min(size.x, size.y);
  mat3 m = rotation(turn);                 // object -> world
  vec3 eye = vec3(0., 0., 5.4), ray = normalize(vec3(uv * 1.52, -5.4));
  vec3 ro = eye * m, rd = ray * m;         // world -> object
  float b = dot(ro, rd), disc = b * b - dot(ro, ro) + 1.95;
  vec3 col = vec3(0.); float alpha = 0., haze = 0.;
  if (disc > 0.) {
    float t = -b - sqrt(disc), end = -b + sqrt(disc); int hit = 0;
    for (int i = 0; i < 80; i++) {
      vec3 p = ro + rd * t; float d1 = body(p), d2 = core(p), d = min(d1, d2);
      haze += exp(-d2 * 15.) * min(d, .05);
      if (d < .0012) { hit = d2 < d1 ? 2 : 1; break; }
      t += d * .92; if (t > end) break;
    }
    vec3 p = ro + rd * t;
    if (hit == 2) { col = fire(p.xy) * 1.5; alpha = 1.; }
    if (hit == 1) {
      vec2 e = vec2(.0015, -.0015);
      vec3 n = normalize(e.xyy * body(p + e.xyy) + e.yyx * body(p + e.yyx) + e.yxy * body(p + e.yxy) + e.xxx * body(p + e.xxx));
      vec3 wn = m * n, wr = reflect(ray, wn);
      float f = .055 + .945 * pow(1. - max(dot(-ray, wn), 0.), 5.);
      col = studio(wr) * f + vec3(.0035);
      vec2 out_ = normalize(p.xy - ORBIT);
      float s = cutDist(p.xy), wall = abs(dot(n.xy, out_));
      col += fire(p.xy) * vec3(1., .72, .42) * exp(-max(s - .13, 0.) * 16.) * (.42 * wall + .05);
      alpha = 1.;
    }
    col += vec3(1., .42, .1) * haze * .55;
  }
  col = pow(1. - exp(-col * 1.35), vec3(.4545));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012 * alpha;
  gl_FragColor = vec4(col, max(alpha, max(col.r, max(col.g, col.b))));
}`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return; }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "p"));
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const [uSize, uTime, uTurn] = [uniform("size"), uniform("time"), uniform("turn")];

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  // draw above screen resolution for clean edges; step down by itself if the device cannot keep up
  let scale = Math.min(2, Math.max(1.5, devicePixelRatio || 1));
  const resize = () => {
    const side = Math.max(1, Math.round(canvas.clientWidth * scale));
    if (canvas.width === side) return;
    canvas.width = canvas.height = side;
    gl.viewport(0, 0, side, side);
  };

  const aim = { x: 0, y: 0 }; // where the pointer asks the object to look
  const now = { x: 0, y: 0 };
  const render = (seconds) => {
    resize();
    gl.uniform2f(uSize, canvas.width, canvas.height);
    gl.uniform1f(uTime, seconds);
    gl.uniform2f(uTurn, -0.5 + Math.sin(seconds * 0.42) * 0.3 + now.x, 0.24 + Math.sin(seconds * 0.31) * 0.09 + now.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let frame = 0, last = 0, slow = 0, clock = 1.5;
  const loop = (time) => {
    frame = requestAnimationFrame(loop);
    const gap = Math.min(time - last, 100);
    last = time;
    slow = gap > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 25 && scale > 0.8) { scale *= 0.8; slow = 0; }
    clock += gap / 1000;
    now.x += (aim.x - now.x) * 0.06;
    now.y += (aim.y - now.y) * 0.06;
    render(clock);
  };
  let visible = true;
  const sync = () => {
    const run = visible && !document.hidden && !still;
    if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  };

  mark.classList.add("is-3d");
  render(clock);
  sync();
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(mark);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", () => { if (still) render(clock); });
  if (finePointer) {
    window.addEventListener("pointermove", (event) => {
      aim.x = (event.clientX / innerWidth - 0.5) * 0.9;
      aim.y = (event.clientY / innerHeight - 0.5) * 0.5;
    }, { passive: true });
  }
  canvas.addEventListener("webglcontextlost", () => { mark.classList.remove("is-3d"); visible = false; sync(); });
})();
