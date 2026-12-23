/* Project carousel: each site is a scene with a computer window and a phone in front of it.
   The scenes stand one beside the other in depth; drag, arrows and keyboard bring the next one to the front.
   Only transform and opacity are changed here, so the browser can move everything on the graphics card. */
window.createProjectCarousel = (stage, projects, { onChange, onOpen }) => {
  const total = projects.length;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const wrap = (value, size) => ((value % size) + size) % size;

  // with few sites the scenes repeat, so there is always one at each side
  const scenes = [];
  while (scenes.length < 4) scenes.push(...projects.map((_, i) => i));
  const count = scenes.length;
  stage.innerHTML = scenes.map((i) => {
    const { inicio, url } = projects[i];
    const image = (src, width, height) => `<img src="${escapar(src)}" width="${width}" height="${height}" alt="" draggable="false" decoding="async">`;
    return `
      <div class="scene scene-${(i % 3) + 1}">
        <span class="scene-glow"></span>
        <div class="scene-window">
          <span class="scene-bar">${escapar(new URL(url).hostname)}</span>
          ${image(inicio.desktop, 1440, 754)}
        </div>
        <span class="scene-play"></span>
        <div class="scene-phone">${image(inicio.mobile, 780, 1688)}</div>
      </div>`;
  }).join("");
  const elements = [...stage.children];
  const parts = elements.map((scene) => [...scene.children]);   // glow, window, play sign, phone

  let target = 0;                      // the scene that should be in front
  let position = 0;                    // where the row is now (0.5 = between two scenes)
  let frame = 0, last = 0;
  let drag = null;
  const aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 };

  const gap = () => elements[0].offsetWidth * (innerWidth > 900 ? 0.74 : 0.9);   // distance between scenes

  function draw() {
    const distance = gap();
    elements.forEach((scene, i) => {
      let d = wrap(i - position, count);
      if (d > count / 2) d -= count;
      const away = Math.abs(d), near = Math.min(away, 1);
      const hidden = away > 1.7;
      scene.style.visibility = hidden ? "hidden" : "visible";
      if (hidden) return;
      const turn = clamp(d, -1.2, 1.2) * -34 + lean.x * (1 - near);
      scene.style.transform = `translate3d(${d * distance}px, 0, ${-near * 300 - Math.max(away - 1, 0) * 200}px) rotateY(${turn}deg) rotateX(${lean.y * (1 - near)}deg)`;
      scene.style.zIndex = String(100 - Math.round(away * 20));
      // over the black page, transparent means darker: the sides stay in the shade
      const [glow, computer, play, phone] = parts[i];
      const seen = clamp((1.7 - away) / 0.6, 0, 1) * (1 - clamp(near * 2 - 1, 0, 1) * 0.7);   // solid until the other one takes the front
      glow.style.opacity = 1 - near;
      play.style.opacity = clamp(1 - near * 4, 0, 1);
      computer.style.opacity = phone.style.opacity = seen;
      // the phone is closer to the eye: it moves further than the window
      phone.style.transform = `translate3d(${d * 46}px, 0, 70px)`;
    });
  }

  function loop(time) {
    const seconds = Math.min(time - last, 50) / 1000;
    last = time;
    if (!drag?.moving) position += (target - position) * (1 - Math.exp(-seconds * 6.5));
    lean.x += (aim.x - lean.x) * (1 - Math.exp(-seconds * 6));
    lean.y += (aim.y - lean.y) * (1 - Math.exp(-seconds * 6));
    const resting = !drag?.moving && Math.abs(target - position) < 0.0005 && Math.abs(aim.x - lean.x) + Math.abs(aim.y - lean.y) < 0.01;
    if (resting) position = target;
    draw();
    frame = resting ? 0 : requestAnimationFrame(loop);   // nothing runs while the carousel is at rest
  }
  function wake() {
    if (still) { if (!drag?.moving) position = target; draw(); return; }
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
  }
  function goTo(index) {
    target = index;
    elements.forEach((scene, i) => scene.classList.toggle("is-front", i === wrap(target, count)));
    onChange(scenes[wrap(target, count)]);
    wake();
  }
  const front = () => parts[wrap(target, count)][1];

  /* Drag and swipe; vertical swipes still scroll the page (touch-action: pan-y) */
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
    position = drag.from - moved / gap();
    wake();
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
    const box = front().getBoundingClientRect();
    if (event.clientX < box.left) goTo(target - 1);
    else if (event.clientX > box.right + box.width * 0.1) goTo(target + 1);
    else onOpen(scenes[wrap(target, count)], front());
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  if (canHover && !still) {
    stage.addEventListener("pointermove", (event) => {
      if (drag?.moving) return;
      const box = stage.getBoundingClientRect();
      aim.x = ((event.clientX - box.left) / box.width - 0.5) * 16;
      aim.y = ((event.clientY - box.top) / box.height - 0.5) * -9;
      wake();
    });
    stage.addEventListener("pointerleave", () => { aim.x = aim.y = 0; wake(); });
  }

  // the phone floats only while the carousel is on the screen
  new IntersectionObserver((entries) => stage.classList.toggle("is-visible", entries[entries.length - 1].isIntersecting)).observe(stage);
  window.addEventListener("resize", draw);
  goTo(0);
  draw();

  return {
    get front() { return front(); },
    next: () => goTo(target + 1),
    previous: () => goTo(target - 1),
    // shortest way to the chosen site
    show(index) {
      let distance = wrap(index - scenes[wrap(target, count)], total);
      if (distance > total / 2) distance -= total;
      goTo(target + distance);
    }
  };
};
