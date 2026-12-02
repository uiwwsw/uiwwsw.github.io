import { seededRandom } from "./observatory.js";

// A small tileable regolith map, generated once: fine craters and grain as a
// tangent-plane normal (r, g) plus brightness (b). It replaces a photo of the
// whole Moon that was being repeated across the ground and showed its seams.
export function createLunarDetail(size = 512, seed = 1969) {
  const random = seededRandom(seed);
  const height = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  const wrap = (value) => ((value % size) + size) % size;
  const lattice = (cells) => {
    const values = Float32Array.from({ length: cells * cells }, random);
    return (x, y) => {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => values[((j + cells) % cells) * cells + ((i + cells) % cells)];
      return (
        (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) +
        (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy
      );
    };
  };
  const octaves = [8, 16, 32, 64, 128].map(lattice);
  const mottle = [4, 9].map(lattice);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let h = 0, amplitude = 1;
      for (const octave of octaves) {
        h += octave(x, y) * amplitude;
        amplitude *= 0.55;
      }
      height[y * size + x] = h * 5;
      tone[y * size + x] = mottle[0](x, y) * 0.65 + mottle[1](x, y) * 0.35;
    }
  // Many small bowls, few large ones: the size law of real impact fields.
  for (let i = 0; i < 520; i++) {
    const cx = random() * size, cy = random() * size;
    const radius = 2.5 + Math.pow(random(), 3.2) * 34;
    const depth = radius * (0.32 + random() * 0.16);
    const reach = Math.ceil(radius * 1.5);
    for (let y = -reach; y <= reach; y++)
      for (let x = -reach; x <= reach; x++) {
        const d = Math.hypot(x, y) / radius;
        if (d > 1.5) continue;
        const index = wrap(Math.round(cy) + y) * size + wrap(Math.round(cx) + x);
        const bowl = d < 1 ? (d * d - 1) * depth : 0;
        const rim = Math.exp(-Math.pow((d - 1) * 4.2, 2)) * depth * 0.3;
        height[index] += bowl + rim;
        if (d < 0.9) tone[index] -= 0.05 * (1 - d);
      }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = (i, j) => height[wrap(j) * size + wrap(i)];
      const dx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 0.5;
      const length = Math.hypot(dx, dy, 1);
      const offset = (y * size + x) * 4;
      data[offset] = Math.round((-dx / length) * 127.5 + 127.5);
      data[offset + 1] = Math.round((-dy / length) * 127.5 + 127.5);
      data[offset + 2] = Math.round(Math.min(1, Math.max(0, tone[y * size + x])) * 255);
      data[offset + 3] = 255;
    }
  return { size, data };
}
