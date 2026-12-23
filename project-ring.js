/* Project ring: the home page of each site on a solid 3D card, turning around each other, seen through a lens
   that stretches the neighbours at both sides. Drawn with WebGL2 (no library): each card
   is a fine mesh, bent by the lens in the vertex shader, so the graphics card has very little to do.
   createProjectRing returns null when WebGL2 is missing; script.js then keeps the plain list of screens. */
window.createProjectRing = (stage, cards, { onChange, onOpen }) => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;

  const total = Math.min(cards.length, 12);
  // phones and tablets: simpler lens, thinner edge, and nothing is drawn while the ring is at rest
  const lite = matchMedia("(hover: none), (pointer: coarse), (max-width: 900px)").matches;
  // one mood per card, all from the logo: yellow, orange, red and the warm white of the light
  const moods = [
    { base: "#1d0f00", a: "#ffc83d", b: "#ff8a1a", light: [1, 0.7, 0.16] },
    { base: "#1a0402", a: "#ed4938", b: "#ff7a1a", light: [1, 0.3, 0.1] },
    { base: "#1c0700", a: "#ff7a1a", b: "#ffb347", light: [1, 0.42, 0.06] },
    { base: "#140d06", a: "#f6dfba", b: "#ff9d3a", light: [1, 0.78, 0.5] }
  ];

  /* ---------- Shaders ---------- */
  const EYE = 3.2;                     // eye distance, in card heights
  const FAR = 1.58;                    // how far back the neighbours stand
  const LIFT = 0.075, THICK = 0.045;   // height of the floating screen, thickness of the card
  const SLICES = lite ? 5 : 12;        // layers that make the solid edge

  // cards: places the mesh in space, projects it and bends it at both sides
  const cardVertex = `#version 300 es
in vec2 p;
uniform vec2 half_, view, turn, tiltTurn;   // size, half the stage, sine and cosine of the two angles
uniform vec3 centre;
uniform vec4 lens;                          // start, end in the scene, power, colour offset
uniform float depth, rise;
out vec2 f;
out float bent;
void main() {
  f = p * (half_ + .02);
  float s = turn.x, c = turn.y;
  vec3 u = vec3(c, 0., -s), n0 = vec3(s, 0., c), up = vec3(0., 1., 0.);
  vec3 n = n0 * tiltTurn.y + up * tiltTurn.x, v = up * tiltTurn.y - n0 * tiltTurn.x;
  vec3 at = centre + n * depth + u * f.x + v * (f.y + rise);
  float w = 1. - at.z / ${EYE.toFixed(1)};
  vec2 q = at.xy / w;
  float t = (abs(q.x) - lens.x) / (lens.y - lens.x);
  bent = 0.;
  if (t > 0.) {
    float m = t < 1. ? 1. - pow(1. - t, 1. / lens.z) : t;
    if (lens.w != 0.) m = (sqrt(max(1. + 4. * lens.w * m, 0.)) - 1.) / (2. * lens.w);
    q = vec2(sign(q.x) * (lens.x + (view.x - lens.x) * m), q.y / (1. - .5 * min(m * m, 1.)));
    bent = min(m, 1.);
  }
  gl_Position = vec4(q / view * w, 0., w);
}`;
  const cardFragment = `#version 300 es
precision highp float;
in vec2 f;
in float bent;
uniform sampler2D tex;
uniform vec2 half_, screen, atlas, face, picture;   // sizes, and where the two pictures start in the atlas
uniform vec3 glow;
uniform float part, shade, sine, risen;             // part: 0 edge, 1 card, 2 floating screen
uniform bool front;
out vec4 color;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 read(vec2 start, vec2 p, vec2 size) {
  vec2 at = clamp(vec2(size.x + p.x, size.y - p.y) * 800., vec2(1.), size * 1600. - 1.);
  return texture(tex, (start + at) / atlas).rgb;
}
void main() {
  float e = box(f, half_, part > 1.5 ? .022 : .04), w = max(fwidth(e), 1e-4) * .75;
  float mask = smoothstep(w, -w, e);
  vec3 c = glow * shade;
  if (part > 1.5) {
    c = read(picture, f, screen);
    float streak = f.x * .9 + (f.y + risen) * .4 - sine * 1.5 - .05;
    c += exp(-streak * streak * 30.) * .3 * smoothstep(.02, .5, abs(sine));
    c += vec3(1., .9, .75) * smoothstep(.005, 0., abs(e + .003)) * .3;
  } else if (part > .5) {
    c = read(face, f, half_);
    if (!front) {                      // from behind, the screen shows through the glass
      vec2 g = f - vec2(0., risen);
      float d = box(g, screen, .022), k = max(fwidth(d), 1e-4);
      c = mix(c, read(picture, g, screen) * mix(vec3(.9), glow * .9 + .16, .72), smoothstep(k, -k, d)) * .6;
    }
    float streak = f.x * .9 + f.y * .4 - sine * 1.7;
    c += vec3(1., .93, .84) * exp(-streak * streak * 26.) * .34 * smoothstep(.02, .5, abs(sine));
    c += mix(glow, vec3(1.), .6) * smoothstep(.007, 0., abs(e + .004)) * (.35 + .4 * smoothstep(-.4, .5, f.y));
  }
  color = vec4(min(c * (1. + .4 * bent * bent), 1.) * mask, mask);
}`;
  // air: pools of coloured light above and below, strongest when a card faces the front
  const airVertex = "#version 300 es\nin vec2 p;uniform vec2 view;out vec2 q;void main(){q=p*view;gl_Position=vec4(p,0.,1.);}";
  const airFragment = `#version 300 es
precision highp float;
in vec2 q;
uniform vec2 view;
uniform vec3 glow;
uniform float facing, time;
out vec4 color;
void main() {
  vec2 g = vec2(max(abs(q.x) - .22 * facing, 0.) / .15, (abs(q.y) - view.y + .1) / .038);
  float pool = exp(-dot(g, g)) * (.25 + .75 * facing);
  float halo = exp(-dot(q, q) * 1.9) * .15 * (.4 + .6 * facing) * smoothstep(view.y, view.y * .55, abs(q.y));
  vec3 c = glow * (pool * .95 + halo) * (.94 + .06 * sin(time * 1.3));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012 * step(.004, c.r);
  color = vec4(c, max(c.r, max(c.g, c.b)));
}`;

  function build(vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return null; }
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); return null; }
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i += 1) {
      const { name } = gl.getActiveUniform(program, i);
      at[name] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  }
  const card = build(cardVertex, cardFragment), air = build(airVertex, airFragment);
  if (!card || !air) return null;

  // one sheet for everything: many columns because the lens bends it sideways
  const COLUMNS = 80, ROWS = 4, points = [], corners = [];
  for (let y = 0; y <= ROWS; y += 1) for (let x = 0; x <= COLUMNS; x += 1) points.push((x / COLUMNS) * 2 - 1, (y / ROWS) * 2 - 1);
  for (let y = 0; y < ROWS; y += 1) for (let x = 0; x < COLUMNS; x += 1) {
    const i = y * (COLUMNS + 1) + x, j = i + COLUMNS + 1;
    corners.push(i, i + 1, j, j, i + 1, j + 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const sheet = () => gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0);

  /* ---------- Card faces: drawn once on a 2D canvas that becomes the texture ---------- */
  const PIXELS = 800, CELL = { columns: 3, stepX: 0, stepY: 840, pad: 20 };
  // measures in card heights: a wide card shows the computer version, a tall one the phone version
  const shapes = {
    desktop: { half: [0.72, 0.46], screen: [0.675, 0.3534], rise: 0.0616, name: 50, play: 32 },
    mobile: { half: [0.226, 0.5], screen: [0.196, 0.4242], rise: 0.0458, name: 27, play: 20 }
  };
  const small = matchMedia("(max-width: 900px)");
  let shape = shapes.desktop;
  let atlasSize = [1, 1];
  const atlas = document.createElement("canvas");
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
      image.src = src;
      image.decode().then(() => resolve(image), () => resolve(null));   // decoded off the main thread
    });
    const [images] = await Promise.all([
      Promise.all(cards.slice(0, total).map(({ inicio }) => loadImage(inicio[kind]))),
      document.fonts?.load('500 50px "Manrope"').catch(() => {})
    ]);
    if (kind !== (small.matches ? "mobile" : "desktop")) return;   // the size changed meanwhile
    shape = shapes[kind];
    // the atlas is only as large as these cards need
    CELL.columns = Math.min(total, 3);
    CELL.stepX = Math.ceil(shape.half[0] * 2 * PIXELS) + CELL.pad * 2;
    atlas.width = CELL.columns * CELL.stepX;
    atlas.height = Math.ceil(total / CELL.columns) * 2 * CELL.stepY;
    images.forEach((image, i) => drawFace(i, image));
    upload();
    atlasSize = [atlas.width, atlas.height];
    atlas.width = atlas.height = 0;    // the copy in the texture is enough: give the memory back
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
  let position = still || lite ? 0 : -1;       // the first card swings in when the ring is first seen
  let frame = 0, last = 0, slow = 0, clock = 0;
  const sharp = clamp(devicePixelRatio || 1, 1, 1.5);
  let scale = sharp, moving = sharp;   // pixels per CSS pixel: now, and while the ring moves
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
    const view = [width / 2 / unit, height / 2 / unit];
    const sway = still || lite ? 0 : 1;
    const tilt = [lean.x + Math.sin(clock * 0.7) * 0.07 * sway, lean.y + Math.sin(clock * 0.53) * 0.03 * sway];
    const base = Math.floor(position), part = position - base;
    const mood = (index) => moods[wrap(index) % moods.length].light;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(air.program);
    const mix = clamp((part - 0.3) / 0.4, 0, 1), blend = mix * mix * (3 - 2 * mix);
    gl.uniform2fv(air.at.view, view);
    gl.uniform3fv(air.at.glow, mood(base).map((value, i) => value + (mood(base + 1)[i] - value) * blend));
    gl.uniform1f(air.at.facing, Math.abs(Math.cos(Math.PI * part)));
    gl.uniform1f(air.at.time, clock);
    sheet();

    // the lens starts beside the inner edge of the neighbours and pulls them out to the border
    const [halfWidth] = shape.half, back = EYE / (EYE + FAR);
    const inner = Math.max(0.47 * view[0], halfWidth + 0.07), middle = inner + halfWidth * back;
    const from = Math.min(inner + 0.16, inner + (view[0] - inner) * 0.3);
    const to = Math.min(middle + halfWidth * back * 0.95, from + (view[0] - from) * 0.72);
    const power = (view[0] - from) / (to - from);
    gl.useProgram(card.program);
    gl.uniform2fv(card.at.view, view);
    gl.uniform2fv(card.at.screen, shape.screen);
    gl.uniform2fv(card.at.atlas, atlasSize);
    gl.uniform1f(card.at.risen, shape.rise);
    const order = part > 0.5 ? [-1, 2, 0, 1] : [-1, 2, 1, 0];       // back to front
    // red, green and blue pass through the lens a little apart; phones draw them together
    const passes = lite ? [[0, true, true, true, true]] : [[-0.05, true, false, false, false], [0, false, true, false, true], [0.05, false, false, true, false]];
    passes.forEach(([offset, ...channels]) => {
      gl.colorMask(...channels);
      gl.uniform4f(card.at.lens, from, to, power, offset);
      order.forEach((step) => drawCard(base + step, step - part, middle / back, tilt));
    });
    gl.colorMask(true, true, true, true);
  }

  function drawCard(index, distance, reach, tilt) {
    if (Math.abs(distance) > 1.9) return;
    const { at } = card, id = wrap(index);
    const away = Math.min(Math.abs(distance), 1);
    const angle = Math.PI * distance + tilt[0] * (1 - away), lift = tilt[1] * (1 - away);
    const sine = Math.sin(angle), cosine = Math.cos(angle);
    const centre = [distance * reach, 0, -FAR * away * away * (3 - 2 * away)];
    // which side looks at the eye
    const front = centre[0] * sine * Math.cos(lift) + (centre[2] - EYE) * cosine * Math.cos(lift) < 0;
    gl.uniform3fv(at.centre, centre);
    gl.uniform2f(at.turn, sine, cosine);
    gl.uniform2f(at.tiltTurn, Math.sin(lift), Math.cos(lift));
    gl.uniform3fv(at.glow, moods[id % moods.length].light);
    gl.uniform2fv(at.face, cellOrigin(id, 0));
    gl.uniform2fv(at.picture, cellOrigin(id, 1));
    gl.uniform1f(at.sine, sine);
    gl.uniform1i(at.front, front ? 1 : 0);
    gl.uniform2fv(at.half_, shape.half);
    gl.uniform1f(at.rise, 0);
    gl.uniform1f(at.part, 0);
    for (let i = 0; i < SLICES; i += 1) {   // solid edge, from the far face to the near one
      const k = i / (SLICES - 1);
      gl.uniform1f(at.depth, front ? -THICK * (1 - k) : -THICK * k);
      gl.uniform1f(at.shade, 0.2 + 0.75 * k ** 3);
      sheet();
    }
    gl.uniform1f(at.part, 1);
    gl.uniform1f(at.depth, front ? 0 : -THICK);
    sheet();
    if (!front) return;
    gl.uniform1f(at.part, 2);               // the site itself floats above the card
    gl.uniform1f(at.depth, LIFT);
    gl.uniform1f(at.rise, shape.rise);
    gl.uniform2fv(at.half_, shape.screen);
    sheet();
  }

  function loop(time) {
    frame = requestAnimationFrame(loop);
    const gap = Math.min(time - last, 100);
    last = time;
    // step the resolution down by itself if the device cannot keep up
    slow = gap > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > (lite ? 6 : 40) && moving > 0.85) { moving = Math.max(0.85, moving * 0.8); slow = 0; }
    scale = moving;
    clock += gap / 1000;
    if (seen && !drag?.moving) position += (target - position) * (1 - Math.exp(-gap * 0.0052));
    lean.x += (aim.x - lean.x) * 0.08;
    lean.y += (aim.y - lean.y) * 0.08;
    if (lite && !drag?.moving && Math.abs(target - position) < 0.0008) {   // arrived: one sharp picture, then rest
      position = target;
      scale = sharp;
      cancelAnimationFrame(frame);
      frame = 0;
    }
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
      sync();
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
  window.addEventListener("resize", () => { if ((still || lite) && ready && !frame) render(); });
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
