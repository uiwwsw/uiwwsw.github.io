import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const size = (path) => statSync(new URL(`../public${path}`, import.meta.url)).size;

test("the first screen preloads only the small font file", () => {
  const first = "/fonts/writing-sans-first.woff2";
  assert.ok(read("src/index.html").includes(`href="${first}"`));
  assert.ok(read("public/sw.js").includes(first));
  assert.ok(!read("src/index.html").includes("SUITE-Variable.woff2"));
  assert.ok(size(first) < 200000);
  assert.ok(size(first) + size("/fonts/writing-sans-more.woff2") < 260000);
});

test("both stylesheets declare the same four files, smallest last", () => {
  const faces = (css) =>
    [...css.matchAll(/@font-face \{[^}]*url\("([^"]+)"\)[^}]*\}/g)].map((m) => m[0]);
  const app = faces(read("src/index.css"));
  assert.deepEqual(app, faces(read("public/reading.css")));
  assert.deepEqual(
    app.map((face) => face.match(/url\("([^"]+)"\)/)[1]),
    [
      "/fonts/SUITE-Variable.woff2",
      "/fonts/writing-sans-common.woff2",
      "/fonts/writing-sans-more.woff2",
      "/fonts/writing-sans-first.woff2",
    ],
  );
  for (const face of app) {
    assert.match(face, /font-family: "Writing Sans"/);
    assert.match(face, /unicode-range:/, "an unbounded face would be fetched for any missing glyph");
    assert.match(face, /font-display: swap/);
  }
  assert.match(app[3], /U\+20-7E/);
  assert.doesNotMatch(app[0] + app[1], /U\+20-7E/, "only Hangul falls back to the large files");
});
