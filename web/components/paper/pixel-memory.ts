// Adapted from the Taicu memory wordmark. Nine 24 x 45 cells sit in a
// padded grid so displaced pixels can travel beyond the letter bounds.
type Point = { x: number; y: number };
type Particle = Point & { w: number; h: number; dx: number; dy: number; delay: number };
// Each row is a bit mask. Coordinates stay independent of the rendered width.
const o = [252,510,903,903,903,903,903,903,510,252];
const bowl = [892,1022,903,903,903,903,903,903,1022,892];
const stem = [896,896,896,896];
// Ten bits per row. The p descends below the shared baseline.
const letters = [
  o,
  [...bowl, ...stem],
  [252,510,903,903,1023,1023,896,899,510,252],
  [892,1022,903,903,903,903,903,903,903,903],
  [...stem, ...bowl],
  o,
  o,
  [...stem,903,910,924,952,1008,1008,952,924,910,903],
  [254,511,896,896,508,254,7,7,1022,508],
];

// Keep the nine memory states distinct even where two share a brand colour.
const palette = [
  "--verified",
  "--mint-fill",
  "--verified",
  "--plum-fill",
  "--accent-2",
  "--plum-fill",
  "--verified",
  "--mint-fill",
  "--verified",
];
const offsets = [0, 27, 54, 81, 120, 147, 174, 201, 228];
const cols = 308,
  rows = 81,
  size = cols * rows,
  states = palette.length + 1;

// A stable scatter keeps the SVG, canvas and recovered letters identical.
function colorAt(x: number, y: number) {
  const seed = Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663);
  const hash = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0;
  const noise = hash / 4294967296;

  // Broad mint and plum fields with deeper ink only at the peaks.
  const patch =
    Math.sin(x * 0.12 + y * 0.16) +
    0.72 * Math.cos(x * 0.16 - y * 0.1) +
    0.28 * Math.sin(x * 0.08 - y * 0.23);
  const tone = patch + (noise - 0.5) * 0.78;
  const light = Math.abs(tone) < 1.12;
  if (tone < 0) return light ? (hash & 1 ? 4 : 6) : 5;
  if (light) return hash & 1 ? 2 : 8;
  return [1, 3, 7, 9][hash & 3]!;
}

function createGrid(shift = 0) {
  const grid = new Uint8Array(size);
  offsets.forEach((left, index) => {
    const source = (index + shift) % letters.length;
    const glyph = letters[source]!;
    for (let y = 0; y < 45; y++) {
      const row = Math.floor(y / 2.5);
      const mask = glyph[row - (glyph.length === 10 || source === 1 ? 4 : 0)] ?? 0;
      for (let x = 0; x < 24; x++) {
        const bit = 10 - 1 - Math.floor((x * 10) / 24);
        if (mask & (1 << bit)) grid[(y + 18) * cols + 28 + left + x] = colorAt(offsets[source]! + x, y);
      }
    }
  });
  return grid;
}

export const stillPaths = Array.from(new Set(palette), (fill) => ({ fill, d: "" }));
createGrid().forEach((color, index) => {
  if (!color) return;
  const x = index % cols,
    y = Math.floor(index / cols) - 18;
  const path = stillPaths.find((item) => item.fill === palette[color - 1])!;
  path.d += "M" + (x - 28) + " " + y + "H" + (x + 1 - 28) + "v1H" + (x - 28) + "Z";
});

function disturbGrid(grid: Uint8Array, point: Point, previous?: Point) {
  const dx = previous ? point.x - previous.x : 0,
    dy = previous ? point.y - previous.y : 0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
  // Interpolate fast strokes. A fresh press displaces a wider patch.
  for (let step = 1; step <= steps; step++) {
    const x = 28 + point.x - (dx * (steps - step)) / steps;
    const y = 18 + point.y - (dy * (steps - step)) / steps;
    for (let j = 0; j < (previous ? 48 : 260); j++) {
      const angle = Math.random() * 2 * Math.PI;
      const radius = Math.random() * (previous ? 8 : 12);
      const u = Math.floor(x + radius * Math.cos(angle)),
        v = Math.floor(y + radius * Math.sin(angle));
      const jump = Math.random() < 0.42 ? Math.sign(Math.random() - 0.5) * (16 + Math.random() * 12) : 0;
      const destX = u + Math.round(jump - (2 * dx) / steps + (Math.random() - 0.5) * 10);
      const destY = v + Math.round((-2 * dy) / steps + (Math.random() - 0.5) * (jump ? 30 : 14));
      if (
        u < 0 ||
        u >= cols ||
        v < 0 ||
        v >= rows ||
        destX < 0 ||
        destX >= cols ||
        destY < 0 ||
        destY >= rows
      )
        continue;
      if ((u + 2 * v) % 5 === 0 || (destX + 2 * destY) % 5 === 0) continue;
      const a = v * cols + u,
        b = destY * cols + destX;
      if ((!grid[a] || !grid[b]) && Math.random() < 0.55) continue;
      [grid[a], grid[b]] = [grid[b]!, grid[a]!];
    }
  }
}

function dotProduct(left: Float64Array, right: Float64Array) {
  let sum = 0;
  for (let j = 0; j < left.length; j++) sum += left[j]! * right[j]!;
  return sum;
}

// Orthogonalize the nine cyclic permutations. During recall, update one
// random cell at a time, yielding after each changed cell to pace the redraw.
function createPatterns() {
  const basis: Float64Array[] = [];
  for (let shift = 0; shift < letters.length; shift++) {
    const pattern = new Float64Array(size * states);
    createGrid(shift).forEach((value, index) => {
      pattern[index * states + value] = 1;
    });
    for (const previous of basis) {
      const projection = dotProduct(previous, pattern);
      for (let j = 0; j < pattern.length; j++) pattern[j] = pattern[j]! - projection * previous[j]!;
    }
    const norm = Math.sqrt(dotProduct(pattern, pattern));
    basis.push(pattern.map((v) => v / norm));
  }
  return function* recall(grid: Uint8Array) {
    const scores = basis.map((pattern) =>
      grid.reduce((sum, value, i) => sum + pattern[i * states + value]!, 0),
    );
    const order = Array.from(grid.keys()),
      weights = new Float64Array(states);
    let changed;
    do {
      changed = false;
      for (let remaining = size; remaining > 0; remaining--) {
        const pick = Math.floor(Math.random() * remaining),
          cell = order[pick]!;
        [order[pick], order[remaining - 1]] = [order[remaining - 1]!, cell];
        const base = cell * states,
          old = grid[cell]!;
        weights.fill(0);
        for (let j = 0; j < basis.length; j++) {
          const pattern = basis[j]!,
            score = scores[j]! - pattern[base + old]!;
          for (let k = 0; k < states; k++) weights[k] = weights[k]! + pattern[base + k]! * score;
        }
        let best = old;
        for (let k = 0; k < states; k++) if (weights[k]! > weights[best]! + 1e-9) best = k;
        if (best === old) continue;
        grid[cell] = best;
        for (let j = 0; j < basis.length; j++) scores[j] = scores[j]! + basis[j]![base + best]! - basis[j]![base + old]!;
        changed = true;
        yield cell;
      }
    } while (changed);
  };
}

export function mountWordmark(button: HTMLButtonElement) {
  const canvas = button.querySelector("canvas")!;
  const context = canvas.getContext("2d");
  if (!context) return;
  // Canvas does not resolve CSS var() expressions like the SVG fallback does.
  const styles = getComputedStyle(button);
  const colors = palette.map((token) => styles.getPropertyValue(token).trim());
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const recall = createPatterns(),
    grid = createGrid();
  let previous: Point | undefined,
    timer = 0,
    frame = 0,
    scale = 1;
  let entrance: FrameRequestCallback | undefined;
  const px = (x: number) => Math.round(canvas.width / 2 + (x - 126) * scale);
  const py = (y: number) => Math.round(canvas.height / 2 + (y - 22.5) * scale);
  const draw = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    grid.forEach((color, index) => {
      if (!color) return;
      const x = index % cols,
        y = Math.floor(index / cols);
      const left = px(x - 28),
        top = py(y - 18);
      context.fillStyle = colors[color - 1]!;
      context.fillRect(left, top, px(x + 1 - 28) - left, py(y + 1 - 18) - top);
    });
  };
  const intro = () => {
    const particles = palette.map(() => [] as Particle[]);
    grid.forEach((color, index) => {
      if (!color) return;
      const col = index % cols,
        row = Math.floor(index / cols);
      const w = 0.5,
        h = 0.5;
      for (let j = 0; j < 4; j++) {
        const x = (col - 28) + (j % 2) * w,
          y = (row - 18) + Math.floor(j / 2) * h;
        const random = Math.random;
        particles[color - 1]!.push({
          x,
          y,
          w,
          h,
          dx: (126 - x) * 0.26 + (random() + random() - 1) * 62,
          dy: 22.5 - y + 4 * Math.sin(x / 13) + (random() + random() + random() - 1.5) * 16,
          delay: 55 + (190 * x) / 252 + random() * 365,
        });
      }
    });
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = now - start;
      if (motion.matches || elapsed > 1460) {
        entrance = undefined;
        draw();
        return;
      }
      const fade = Math.max(0, (elapsed - 1180) / 280);
      if (fade) draw();
      else context.clearRect(0, 0, canvas.width, canvas.height);
      context.globalAlpha = 1 - fade;
      particles.forEach((group, index) => {
        context.fillStyle = colors[index]!;
        for (const p of group) {
          const t = Math.max(0, (elapsed - p.delay) / 85),
            progress = (1 + t) * Math.exp(-t);
          const shrink = 1 - 0.42 * progress,
            x = p.x + p.dx * progress,
            y = p.y + p.dy * progress;
          context.fillRect(
            px(x),
            py(y),
            Math.max(1, px(x + p.w * shrink) - px(x)),
            Math.max(1, py(y + p.h * shrink) - py(y)),
          );
        }
      });
      context.globalAlpha = 1;
      frame = requestAnimationFrame(animate);
    };
    entrance = animate;
    animate(start);
  };
  const resize = () => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const density = Math.max(2, Math.min(3, devicePixelRatio));
    const width = Math.round(box.width * density),
      height = Math.round(box.height * density);
    const nextScale = ((width / box.width) * button.getBoundingClientRect().width) / 252;
    if (width === canvas.width && height === canvas.height && scale === nextScale) return;
    canvas.width = width;
    canvas.height = height;
    scale = nextScale;
    if (!entrance) draw();
  };
  function scatter(point?: Point, press = false) {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    entrance = undefined;
    if (point) disturbGrid(grid, point, press ? undefined : previous);
    else disturbGrid(grid, { x: 252, y: 18 }, { x: 0, y: 18 });
    previous = point;
    draw();
    timer = window.setTimeout(() => {
      previous = undefined;
      const changes = recall(grid),
        start = performance.now();
      let restored = 0;
      const heal = (now: number) => {
        const target = motion.matches ? Infinity : (now - start) * 1.4;
        while (restored < target) {
          if (changes.next().done) {
            draw();
            return;
          }
          restored++;
        }
        draw();
        frame = requestAnimationFrame(heal);
      };
      frame = requestAnimationFrame(heal);
    }, 250);
  }
  function pointer(e: PointerEvent) {
    if (!e.isPrimary || e.button > 0) return;
    const press = e.type === "pointerdown";
    if (!press && (entrance || motion.matches || (e.pointerType === "touch" && !e.buttons))) return;
    const box = button.getBoundingClientRect();
    const x = ((e.clientX - box.left) * 252) / box.width;
    const y = ((e.clientY - box.top) * 45) / box.height;
    if (press || !previous || Math.hypot(x - previous.x, y - previous.y) >= 1.5) scatter({ x, y }, press);
  }
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  resize();
  if (!motion.matches) intro();
  button.classList.add("ready");
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  button.addEventListener("pointerdown", pointer, options);
  button.addEventListener("pointermove", pointer, options);
  button.addEventListener(
    "pointerleave",
    () => {
      previous = undefined;
    },
    options,
  );
  button.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0) scatter();
    },
    options,
  );
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    observer.disconnect();
    listeners.abort();
    button.classList.remove("ready");
  };
}
