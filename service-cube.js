/* Service cube: eight blocks form a cube that turns between the heading and the text. When the list
   shows up it opens, light comes out of the middle and the names of the services are thrown to their rows.
   Clicking pulls the names back in and throws them again. Plain 2D canvas with its own perspective. */
(() => {
  const button = document.querySelector("[data-service-cube]");
  const list = document.querySelector(".service-list");
  const ctx = button?.querySelector("canvas")?.getContext("2d");
  if (!ctx || !list) return;

  const canvas = ctx.canvas;
  const names = [...list.querySelectorAll(".service-row > h3")];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EYE = 7;                       // distance of the eye, in half cubes
  const blocks = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) blocks.push([x, y, z]);

  let size = 0, unit = 0;              // canvas side and half cube, in CSS pixels
  let turn = 0.6, spin = 0;            // angle and extra speed after each throw
  let open = 0.05, push = 0;           // how far apart the blocks are, and the speed of that
  let flash = 0, wide = false, hover = false;
  let sparks = [];
  let frame = 0, last = 0, clock = 0, seen = false;

  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    size = canvas.clientWidth;
    unit = size * 0.125;
    canvas.width = canvas.height = Math.round(size * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /* ---------- Drawing ---------- */
  function draw() {
    const cy = Math.cos(turn), sy = Math.sin(turn);
    const lean = 0.52 + Math.sin(clock * 0.5) * 0.12, cx = Math.cos(lean), sx = Math.sin(lean);
    const rotate = ([x, y, z]) => {
      const a = x * cy + z * sy, b = z * cy - x * sy;
      return [a, y * cx - b * sx, y * sx + b * cx];
    };
    const project = ([x, y, z]) => {
      const k = (unit * EYE) / (EYE - z);
      return [size / 2 + x * k, size / 2 - y * k];
    };
    const heat = Math.min(1, 0.3 + open * 0.75 + flash * 0.5);
    ctx.clearRect(0, 0, size, size);
    halo(unit * (3 + flash), 0.1 + heat * 0.16);

    const apart = 0.5 + open * 0.42;
    const sorted = blocks.map((side) => ({ side, z: rotate(side)[2] })).sort((a, b) => a.z - b.z);
    sorted.forEach(({ side }, order) => {
      if (order === 4) halo(unit * (0.7 + open * 1.1 + flash * 0.7), Math.min(1, open * 1.3 + flash * 0.5), true);
      const center = side.map((value) => value * apart);
      for (let axis = 0; axis < 3; axis += 1) for (const dir of [-1, 1]) face(side, center, axis, dir, heat, rotate, project);
    });

    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    sparks.forEach((spark) => {
      ctx.globalAlpha = Math.max(0, spark.life) * 0.9;
      ctx.strokeStyle = spark.color;
      ctx.lineWidth = spark.width;
      ctx.beginPath();
      ctx.moveTo(spark.x, spark.y);
      ctx.lineTo(spark.x - spark.vx * 0.035, spark.y - spark.vy * 0.035);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function halo(radius, alpha, hot = false) {
    const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, radius);
    if (hot) glow.addColorStop(0, `rgba(255, 246, 214, ${alpha})`);
    glow.addColorStop(hot ? 0.3 : 0, `rgba(255, 200, 61, ${alpha})`);
    glow.addColorStop(0.6, `rgba(255, 122, 26, ${alpha * 0.4})`);
    glow.addColorStop(1, "rgba(237, 73, 56, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }

  function face(side, center, axis, dir, heat, rotate, project) {
    const half = 0.49;
    const middle = [...center];
    middle[axis] += dir * half;
    const normal = [0, 0, 0];
    normal[axis] = dir;
    const n = rotate(normal), m = rotate(middle);
    if (n[0] * -m[0] + n[1] * -m[1] + n[2] * (EYE - m[2]) <= 0) return;   // turned away from the eye

    // the first corner is the one nearest the middle of the cube, the third the farthest
    const [u, v] = [0, 1, 2].filter((other) => other !== axis);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const point = [...middle];
      point[u] += a * side[u] * half;
      point[v] += b * side[v] * half;
      return project(rotate(point));
    });
    const fill = ctx.createLinearGradient(...corners[0], ...corners[2]);
    if (dir === side[axis]) {          // outside: graphite, lit from above and from the left
      const light = Math.max(0, n[0] * -0.45 + n[1] * 0.75 + n[2] * 0.48);
      const tone = Math.round(12 + light * 46);
      fill.addColorStop(0, `rgb(${tone + Math.round(heat * 46)}, ${tone + Math.round(heat * 20)}, ${tone})`);
      fill.addColorStop(0.55, `rgb(${tone}, ${tone}, ${tone})`);
      fill.addColorStop(1, `rgb(${tone + 12}, ${tone + 12}, ${tone + 12})`);
    } else {                           // inside: lit by the core
      fill.addColorStop(0, `rgb(255, ${Math.round(190 + heat * 45)}, ${Math.round(70 + heat * 80)})`);
      fill.addColorStop(0.45, "rgb(255, 128, 28)");
      fill.addColorStop(1, "rgb(120, 32, 12)");
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    corners.forEach((corner, i) => (i ? ctx.lineTo(...corner) : ctx.moveTo(...corner)));
    ctx.closePath();
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, .2)";
    ctx.beginPath();
    ctx.moveTo(...corners[1]);
    ctx.lineTo(...corners[2]);
    ctx.lineTo(...corners[3]);
    ctx.stroke();
    // the seams between the blocks leak the light of the core
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = `rgba(255, 176, 60, ${0.35 + heat * 0.6})`;
    ctx.beginPath();
    ctx.moveTo(...corners[1]);
    ctx.lineTo(...corners[0]);
    ctx.lineTo(...corners[3]);
    ctx.stroke();
  }

  /* ---------- Movement ---------- */
  function loop(time) {
    frame = requestAnimationFrame(loop);
    const gap = Math.min(time - last, 50) / 1000;
    last = time;
    clock += gap;
    const breath = 0.09 + Math.max(0, Math.sin(clock * 1.1)) * 0.16;
    const goal = wide ? 0.95 : hover ? 0.42 : breath;
    push += ((goal - open) * 90 - push * 11) * gap;
    open = Math.max(0, open + push * gap);
    spin *= Math.exp(-gap * 1.8);
    flash *= Math.exp(-gap * 4.5);
    turn += (0.55 + spin) * gap;
    sparks.forEach((spark) => {
      spark.x += spark.vx * gap;
      spark.y += spark.vy * gap;
      spark.vy += 260 * gap;
      spark.life -= gap * spark.fade;
    });
    sparks = sparks.filter((spark) => spark.life > 0);
    draw();
  }
  function sync() {
    const run = seen && !document.hidden && !still;
    if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  /* ---------- Throwing the names ---------- */
  const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
  const bends = [[-200, -110], [-40, -170], [150, -90]];
  let busy = false;

  // the way from the cube to the row, as a curve
  function path(name, index) {
    const from = button.getBoundingClientRect(), to = name.getBoundingClientRect();
    const x = from.left + from.width / 2 - to.left, y = from.top + from.height / 2 - (to.top + to.height / 2);
    const reach = Math.min(1, innerWidth / 1100);
    const bendX = x + bends[index % 3][0] * reach, bendY = y + bends[index % 3][1] * reach;
    return Array.from({ length: 17 }, (_, i) => {
      const t = i / 16, rest = 1 - t;
      return {
        transform: `translate(${rest * rest * x + 2 * rest * t * bendX}px, ${rest * rest * y + 2 * rest * t * bendY}px) rotate(${rest * rest * (index % 2 ? -24 : 24)}deg) scale(${0.12 + 0.88 * Math.sqrt(t)})`,
        color: t < 0.55 ? "#ffc83d" : t < 0.8 ? "#ffe3a1" : "#ffffff",
        opacity: Math.min(1, t * 8)
      };
    });
  }

  function burst(name) {
    flash = 1;
    push += 3.2;
    spin = 3.4;
    const from = button.getBoundingClientRect(), to = name.getBoundingClientRect();
    const aim = Math.atan2(to.top - from.top, to.left - from.left);
    for (let i = 0; i < 26; i += 1) {
      const angle = i < 14 ? aim + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2;
      const speed = (90 + Math.random() * 300) * (size / 420);
      sparks.push({
        x: size / 2, y: size / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 60,
        life: 1, fade: 1 + Math.random() * 1.2, width: 0.8 + Math.random() * 1.6,
        color: ["#ffd24a", "#ff9128", "#ed4938", "#fff1cf"][i % 4]
      });
    }
  }

  async function launch() {
    if (busy) return;
    busy = true;
    const back = names.filter((name) => !name.classList.contains("is-inside"));
    if (back.length) {                 // pull them in before throwing again
      wide = true;
      await Promise.all(back.map((name) => {
        const index = names.indexOf(name);
        return name.animate(path(name, index).reverse(), { duration: 520, delay: index * 70, easing: "ease-in", fill: "forwards" }).finished
          .then((animation) => { name.classList.add("is-inside"); animation.cancel(); });
      }));
      wide = false;
      await wait(420);
    }
    wide = true;
    await wait(480);
    for (const [index, name] of names.entries()) {
      burst(name);
      name.classList.remove("is-inside");
      name.animate(path(name, index), { duration: 1500, easing: "cubic-bezier(.3, .45, .3, 1)" });
      await wait(560);
    }
    await wait(350);
    wide = false;
    await wait(400);
    busy = false;
  }

  /* ---------- Start ---------- */
  measure();
  list.classList.add("has-cube");      // script.js leaves the names to the cube
  if (still) {
    open = 0.45;
    button.disabled = true;
    draw();
    addEventListener("resize", () => { measure(); draw(); });
    return;
  }
  addEventListener("resize", () => { if (canvas.clientWidth !== size) measure(); });
  names.forEach((name) => name.classList.add("is-inside"));
  button.addEventListener("click", launch);
  button.addEventListener("pointerenter", (event) => { hover = event.pointerType === "mouse"; });
  button.addEventListener("pointerleave", () => { hover = false; });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(canvas);
  // the names wait inside until the list is well in view
  new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting) && names.some((name) => name.classList.contains("is-inside"))) launch();
  }, { rootMargin: innerWidth > 760 ? "0px 0px -36% 0px" : "0px 0px -27% 0px" }).observe(list);
  // back above the section: put them in the cube again for the next visit
  new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!busy && !entry.isIntersecting && entry.boundingClientRect.top > innerHeight) names.forEach((name) => name.classList.add("is-inside"));
  }).observe(list);
})();
