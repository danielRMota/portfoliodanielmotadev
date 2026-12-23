/* Project ring: the home page of each site on a solid 3D card, turning around each other, seen through a lens
   that stretches the neighbours at both sides. Drawn by one WebGL2 fragment shader (no library).
   createProjectRing returns null when WebGL2 is missing; script.js then keeps the plain list of screens. */
window.createProjectRing = (stage, cards, { onChange, onOpen }) => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;

  const total = Math.min(cards.length, 12);
  // one mood per card, all from the logo: yellow, orange, red and the warm white of the light
  const moods = [
    { base: "#1d0f00", a: "#ffc83d", b: "#ff8a1a", light: [1, 0.7, 0.16] },
    { base: "#1a0402", a: "#ed4938", b: "#ff7a1a", light: [1, 0.3, 0.1] },
    { base: "#1c0700", a: "#ff7a1a", b: "#ffb347", light: [1, 0.42, 0.06] },
    { base: "#140d06", a: "#f6dfba", b: "#ff9d3a", light: [1, 0.78, 0.5] }
  ];

  /* ---------- Shader ---------- */
  const vertex = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fragment = `#version 300 es
precision highp float;
uniform vec2 size;      // canvas, in pixels
uniform float unit;     // pixels per card height
uniform float pos, total, time;
uniform vec2 tilt;
uniform vec2 HALF;      // half the card, in card heights
uniform vec2 SCREEN;    // half the floating screen
uniform float RISE;     // how far the screen sits above the middle
uniform vec2 atlas;     // atlas size, in pixels
uniform vec3 light[12];
uniform sampler2D tex;
out vec4 color;

const float D = 3.2;                 // eye distance, in card heights
const float FAR = 1.58;              // how far back the neighbours stand
const float LIFT = .075, THICK = .045;

float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec4 cell(float id, float row, vec2 px, float lod) {
  vec2 at = vec2(mod(id, 3.) * 1240., (floor(id / 3.) * 2. + row) * 840.) + 20. + px;
  return textureLod(tex, at / atlas, lod);
}
void over(inout vec4 c, vec3 rgb, float a) { c = vec4(mix(c.rgb, rgb, a), c.a + a * (1. - c.a)); }

void card(inout vec4 acc, vec2 p, float px, float d, float id, float reach) {
  if (abs(d) > 1.9) return;
  float away = min(abs(d), 1.);
  float phi = 3.14159265 * d + tilt.x * (1. - away);
  float s = sin(phi), c = cos(phi), a = tilt.y * (1. - away);
  vec3 C = vec3(d * reach, 0., -FAR * away * away * (3. - 2. * away));
  vec3 u = vec3(c, 0., -s), n0 = vec3(s, 0., c), up = vec3(0., 1., 0.);
  vec3 n = n0 * cos(a) + up * sin(a), v = up * cos(a) - n0 * sin(a);
  vec3 E = vec3(0., 0., D), dir = vec3(p, -D);
  float slope = dot(dir, n);
  if (abs(slope) < .02) slope = slope < 0. ? -.02 : .02;
  bool front = slope < 0.;
  float grazing = D / abs(slope);
  vec3 glow = light[int(id)];
  // solid edge: slices from the far face to the near one
  for (int i = 0; i < 12; i++) {
    float k = float(i) / 11., h = front ? -THICK * (1. - k) : -THICK * k;
    float t = dot(C + n * h - E, n) / slope;
    if (t < .4 || t > 2.2) continue;   // the plane is behind the eye or lost on the horizon
    vec3 q = E + dir * t - C;
    float e = box(vec2(dot(q, u), dot(q, v)), HALF, .04), w = min(px * t * min(grazing, 5.), .012);
    over(acc, glow * (.2 + .75 * pow(k, 3.)) , smoothstep(w, -w, e));
  }
  // near face
  float t = dot(C + n * (front ? 0. : -THICK) - E, n) / slope;
  vec3 q = E + dir * t - C;
  vec2 f = vec2(dot(q, u), dot(q, v));
  float w = px * t, e = box(f, HALF, .04), ea = min(w * min(grazing, 5.), .012);
  float lod = max(0., log2(800. * w * min(grazing, 3.)));
  float mask = t < .4 || t > 2.2 ? 0. : smoothstep(ea, -ea, e);
  if (mask > 0.) {
    vec2 tx = vec2(HALF.x + f.x, HALF.y - f.y) * 800.;
    vec3 face = cell(id, 0., clamp(tx, vec2(1.), HALF * 1600. - 1.), lod).rgb;
    if (!front) {                    // from behind, the screen shows through the glass
      vec2 g = f - vec2(0., RISE);
      float m = smoothstep(w, -w, box(g, SCREEN, .022));
      face = mix(face, cell(id, 1., clamp(vec2(g.x + SCREEN.x, SCREEN.y - g.y) * 800., vec2(1.), SCREEN * 1600. - 1.), lod).rgb * mix(vec3(.9), glow * .9 + .16, .72), m);
      face *= .6;
    }
    float streak = f.x * .9 + f.y * .4 - s * 1.7;
    face += vec3(1., .93, .84) * exp(-streak * streak * 26.) * .34 * smoothstep(.02, .5, abs(s));
    face += mix(glow, vec3(1.), .6) * smoothstep(.007, 0., abs(e + .004)) * (.35 + .4 * smoothstep(-.4, .5, f.y));
    over(acc, face, mask);
  }
  if (front) {                       // the site itself floats above the card
    t = dot(C + n * LIFT - E, n) / slope;
    q = E + dir * t - C;
    f = vec2(dot(q, u), dot(q, v) - RISE);
    w = px * t; e = box(f, SCREEN, .022); ea = min(w * min(grazing, 5.), .012);
    mask = t < .4 || t > 2.2 ? 0. : smoothstep(ea, -ea, e);
    if (mask > 0.) {
      lod = max(0., log2(800. * w * min(grazing, 3.)));
      vec3 face = cell(id, 1., clamp(vec2(f.x + SCREEN.x, SCREEN.y - f.y) * 800., vec2(1.), SCREEN * 1600. - 1.), lod).rgb;
      float streak = f.x * .9 + f.y * .4 - s * 1.5 - .05;
      face += exp(-streak * streak * 30.) * .3 * smoothstep(.02, .5, abs(s));
      face += vec3(1., .9, .75) * smoothstep(.005, 0., abs(e + .003)) * .3;
      over(acc, face, mask);
    }
  }
}

vec4 scene(vec2 p, float px, float reach) {
  float i = floor(pos), f = pos - i;
  vec4 acc = vec4(0.);
  card(acc, p, px, -1. - f, mod(i - 1., total), reach);
  card(acc, p, px, 2. - f, mod(i + 2., total), reach);
  if (f > .5) { card(acc, p, px, -f, mod(i, total), reach); card(acc, p, px, 1. - f, mod(i + 1., total), reach); }
  else { card(acc, p, px, 1. - f, mod(i + 1., total), reach); card(acc, p, px, -f, mod(i, total), reach); }
  return acc;
}

void main() {
  vec2 p = (gl_FragCoord.xy - size * .5) / unit, hw = size * .5 / unit;
  float px = 1. / unit / D;          // one pixel, per unit of ray length
  px *= D;
  float back = D / (D + FAR);        // scale of a neighbour
  float inner = max(.47 * hw.x, HALF.x + .07), mid = inner + HALF.x * back;
  float reach = mid / back;
  // lens: starts beside the inner edge of the neighbours and pulls them out to the border
  float x0 = min(inner + .16, mix(inner, hw.x, .3));
  float edge = min(mid + HALF.x * back * .95, x0 + (hw.x - x0) * .72);
  float bend = (hw.x - x0) / (edge - x0);
  float ax = abs(p.x), l = clamp((ax - x0) / (hw.x - x0), 0., 1.);
  vec4 c;
  if (l <= 0.) c = scene(p, px, reach);
  else {
    vec4 part[3];
    for (int i = 0; i < 3; i++) {
      float m = l * (1. + (float(i) - 1.) * .05 * l);
      vec2 q = vec2(sign(p.x) * (x0 + (edge - x0) * (1. - pow(max(1. - m, 0.), bend))), p.y * (1. - .5 * m * m));
      part[i] = scene(q, px, reach);
    }
    c = vec4(part[0].r, part[1].g, part[2].b, max(part[0].a, max(part[1].a, part[2].a)));
    c.rgb *= 1. + .4 * l * l;
  }
  // pools of coloured light above and below, strongest when a card faces the front
  float i = floor(pos), f = pos - i;
  vec3 tint = mix(light[int(mod(i, total))], light[int(mod(i + 1., total))], smoothstep(.3, .7, f));
  float facing = abs(cos(3.14159265 * f));
  vec2 g = vec2(max(abs(p.x) - .22 * facing, 0.) / .15, (abs(p.y) - hw.y + .1) / .038);
  float pool = exp(-dot(g, g)) * (.25 + .75 * facing);
  float halo = exp(-dot(p, p) * 1.9) * .15 * (.4 + .6 * facing) * smoothstep(hw.y, hw.y * .55, abs(p.y));
  vec3 air = tint * (pool * .95 + halo) * (.94 + .06 * sin(time * 1.3));
  vec3 rgb = c.rgb * c.a + air * (1. - c.a);
  rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012 * step(.004, rgb.r);
  color = vec4(rgb, max(c.a, max(rgb.r, max(rgb.g, rgb.b))));
}`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return null; }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); return null; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "p"));
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(["size", "unit", "pos", "total", "time", "tilt", "atlas", "light", "HALF", "SCREEN", "RISE"].map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1f(at.total, total);
  gl.uniform3fv(at.light, cards.slice(0, 12).flatMap((_, i) => moods[i % moods.length].light));

  /* ---------- Card faces: drawn once on a 2D canvas that becomes the texture ---------- */
  const PIXELS = 800, CELL = { columns: 3, stepX: 1240, stepY: 840, pad: 20 };
  // measures in card heights: a wide card shows the computer version, a tall one the phone version
  const shapes = {
    desktop: { half: [0.72, 0.46], screen: [0.675, 0.3534], rise: 0.0616, name: 50, play: 32 },
    mobile: { half: [0.226, 0.5], screen: [0.196, 0.4242], rise: 0.0458, name: 27, play: 20 }
  };
  const small = matchMedia("(max-width: 900px)");
  let shape = shapes.desktop;
  const atlas = document.createElement("canvas");
  atlas.width = CELL.columns * CELL.stepX;
  atlas.height = Math.ceil(total / CELL.columns) * 2 * CELL.stepY;
  gl.uniform2f(at.atlas, atlas.width, atlas.height);
  const ctx = atlas.getContext("2d");
  const cellOrigin = (i, row) => [(i % CELL.columns) * CELL.stepX + CELL.pad, (Math.floor(i / CELL.columns) * 2 + row) * CELL.stepY + CELL.pad];

  function blob(x, y, radius, color, alpha, w, h) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, `${color}00`);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  function drawFace(i, image) {
    const { nome } = cards[i];
    const { half, screen, rise, name, play } = shape;
    const [w, h, sw, sh] = [...half, ...screen].map((value) => value * 2 * PIXELS);
    const left = (w - sw) / 2, top = (half[1] - rise - screen[1]) * PIXELS;
    const foot = (top + sh + h) / 2;       // middle of the strip under the screen
    const mood = moods[i % moods.length];
    const flip = i % 2 ? -1 : 1;
    const side = (x) => (flip < 0 ? w - x : x);
    ctx.save();
    ctx.translate(...cellOrigin(i, 0));
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.fillStyle = mood.base;
    ctx.fillRect(0, 0, w, h);
    const reach = Math.max(w, h) * 0.75;
    blob(side(w), h * 0.2, reach, mood.a, 1, w, h);
    blob(side(0), h * 0.85, reach * 0.9, mood.b, 0.95, w, h);
    // the name sits on a darker strip
    const shade = ctx.createLinearGradient(0, h * 0.7, 0, h);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,.62)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    // shadow the floating screen casts on the card
    ctx.shadowColor = "rgba(0,0,0,.75)";
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 26;
    ctx.fillStyle = "rgba(0,0,0,.6)";
    ctx.fillRect(left + 10, top + 10, sw - 20, sh - 20);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = `500 ${name}px "Manrope", sans-serif`;
    ctx.letterSpacing = `${-name * 0.03}px`;
    ctx.fillText(nome, left + 4, foot + 2, sw - play * 2 - 20);
    ctx.letterSpacing = "0px";
    // play sign
    const x = left + sw - play - 2;
    ctx.beginPath();
    ctx.arc(x, foot, play, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#120a03";
    ctx.beginPath();
    ctx.moveTo(x - play * 0.27, foot - play * 0.47);
    ctx.lineTo(x + play * 0.5, foot);
    ctx.lineTo(x - play * 0.27, foot + play * 0.47);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(...cellOrigin(i, 1));
    ctx.fillStyle = "#1a1512";
    ctx.fillRect(-4, -4, sw + 8, sh + 8);
    if (image) ctx.drawImage(image, -4, -4, sw + 8, sh + 8);
    ctx.restore();
  }

  const texture = gl.createTexture();
  function upload() {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  async function prepare() {
    const kind = small.matches ? "mobile" : "desktop";
    const loadImage = (src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = src;
    });
    const [images] = await Promise.all([
      Promise.all(cards.slice(0, total).map(({ inicio }) => loadImage(inicio[kind]))),
      document.fonts?.load('500 50px "Manrope"').catch(() => {})
    ]);
    if (kind !== (small.matches ? "mobile" : "desktop")) return;   // the size changed meanwhile
    shape = shapes[kind];
    gl.uniform2fv(at.HALF, shape.half);
    gl.uniform2fv(at.SCREEN, shape.screen);
    gl.uniform1f(at.RISE, shape.rise);
    ctx.clearRect(0, 0, atlas.width, atlas.height);
    images.forEach((image, i) => drawFace(i, image));
    upload();
    ready = true;
    stage.classList.add("is-ready");
    sync();
  }

  /* ---------- Movement ---------- */
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const wrap = (value) => ((value % total) + total) % total;
  let ready = false, visible = false, seen = still;
  let target = 0;
  let position = still ? 0 : -1;       // the first card swings in when the ring is first seen
  let frame = 0, last = 0, slow = 0, clock = 0;
  let scale = clamp(devicePixelRatio || 1, 1, 1.5);
  let unit = 1;
  let drag = null;
  const aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 };

  function render() {
    const width = stage.clientWidth, height = stage.clientHeight;
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    unit = Math.min(height * 0.74, (width * 0.62) / (shape.half[0] * 2));   // card height on screen
    gl.uniform2f(at.size, w, h);
    gl.uniform1f(at.unit, unit * scale);
    gl.uniform1f(at.pos, position);
    gl.uniform1f(at.time, clock);
    const sway = still ? 0 : 1;
    gl.uniform2f(at.tilt, lean.x + Math.sin(clock * 0.7) * 0.07 * sway, lean.y + Math.sin(clock * 0.53) * 0.03 * sway);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(time) {
    frame = requestAnimationFrame(loop);
    const gap = Math.min(time - last, 100);
    last = time;
    // step the resolution down by itself if the device cannot keep up
    slow = gap > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 40 && scale > 0.85) { scale = Math.max(0.85, scale * 0.85); slow = 0; }
    clock += gap / 1000;
    if (seen && !drag?.moving) position += (target - position) * (1 - Math.exp(-gap * 0.0052));
    lean.x += (aim.x - lean.x) * 0.08;
    lean.y += (aim.y - lean.y) * 0.08;
    render();
  }
  function sync() {
    if (!ready) return;
    const run = visible && !document.hidden && !still;
    if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
    if (still) { position = target; render(); }
  }
  function goTo(index) {
    target = index;
    onChange(wrap(target));
    sync();
  }

  /* Drag and swipe; vertical swipes still scroll the page (touch-action: pan-y) */
  const step = () => clamp(unit * shape.half[0] * 2, 200, 420);
  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { id: event.pointerId, startX: event.clientX, from: position, x: event.clientX, time: event.timeStamp, speed: 0, moving: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = event.clientX - drag.startX;
    if (!drag.moving) {
      if (Math.abs(moved) < 6) return;
      drag.moving = true;
      stage.setPointerCapture(drag.id);
      stage.classList.add("is-dragging");
      aim.x = aim.y = 0;
    }
    const elapsed = Math.max(event.timeStamp - drag.time, 1);
    drag.speed = drag.speed * 0.6 + ((event.clientX - drag.x) / elapsed) * 0.4;
    drag.x = event.clientX;
    drag.time = event.timeStamp;
    position = drag.from - moved / step();
    if (still) render();
  });
  const release = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moving, from, speed, time } = drag;
    drag = null;
    stage.classList.remove("is-dragging");
    if (moving) {
      const flick = event.timeStamp - time < 80 && Math.abs(speed) > 0.35;
      goTo(flick ? Math.round(from) + (speed < 0 ? 1 : -1) : Math.round(position));
      return;
    }
    if (event.type !== "pointerup") return;
    const x = event.clientX - stage.getBoundingClientRect().left - stage.clientWidth / 2;
    if (Math.abs(x) <= unit * shape.half[0] * 1.04) onOpen(wrap(target), front);
    else goTo(target + Math.sign(x));
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  if (canHover && !still) {
    stage.addEventListener("pointermove", (event) => {
      if (drag?.moving) return;
      const box = stage.getBoundingClientRect();
      aim.x = clamp((event.clientX - box.left - box.width / 2) / unit, -0.6, 0.6) * 0.5;
      aim.y = clamp((event.clientY - box.top - box.height / 2) / unit, -0.6, 0.6) * 0.3;
    });
    stage.addEventListener("pointerleave", () => { aim.x = aim.y = 0; });
  }

  // where the front card is on the page: the recording grows out of it
  const front = {
    getBoundingClientRect() {
      const box = stage.getBoundingClientRect();
      const [width, height] = shape.half.map((value) => value * 2 * unit);
      return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
    }
  };

  stage.appendChild(canvas);
  const near = new IntersectionObserver((entries) => {
    // several notices can arrive together
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    prepare();
    small.addEventListener("change", prepare);
  }, { rootMargin: "900px 0px" });
  near.observe(stage);
  new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    visible = entry.isIntersecting;
    if (entry.intersectionRatio > 0.45) seen = true;
    sync();
  }, { threshold: [0, 0.5] }).observe(stage);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", () => { if (still && ready) render(); });
  canvas.addEventListener("webglcontextlost", () => { ready = false; cancelAnimationFrame(frame); frame = 0; stage.dispatchEvent(new Event("ringlost")); });
  onChange(0);

  return {
    front,
    next: () => goTo(target + 1),
    previous: () => goTo(target - 1),
    // shortest way around the ring
    show(index) {
      let distance = wrap(index - target);
      if (distance > total / 2) distance -= total;
      goTo(target + distance);
    },
    get current() { return wrap(target); },
    get position() { return position; }
  };
};
