const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");
const Module = require("node:module");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app/art.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const artwork = new Module("art", module);
artwork._compile(js, path.join(root, "app/art.js"));
const art = artwork.exports;
const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/art/asset-manifest.json"), "utf8"));
assert.equal(manifest.files.length, 67);
for (const entry of manifest.files) {
  const file = path.join(root, "public/art", entry.path);
  const data = fs.readFileSync(file);
  assert.equal(data.length, entry.bytes, entry.path);
  assert.equal(crypto.createHash("sha256").update(data).digest("hex"), entry.sha256, entry.path);
  assert.ok(entry.width > 0 && entry.height > 0, entry.path);
}
const dishes = JSON.parse(fs.readFileSync(path.join(root, "../data/twiggy_genie_v1/dishes.json"), "utf8"));
const restaurants = JSON.parse(fs.readFileSync(path.join(root, "../data/twiggy_genie_v1/restaurants.json"), "utf8"));
assert.equal(dishes.length, 3000);
assert.equal(restaurants.length, 120);
for (const dish of dishes) {
  const mapped = art.dishArt(dish.name);
  assert.equal(mapped.known, true, dish.name);
  assert.ok(fs.existsSync(path.join(root, "public", mapped.src)), mapped.src);
}
const counts = {};
for (const restaurant of restaurants) {
  const mapped = art.restaurantArt(restaurant);
  assert.equal(mapped.known, true, restaurant.cuisine);
  assert.ok(fs.existsSync(path.join(root, "public", mapped.src)), mapped.src);
  counts[restaurant.cuisine] ??= new Set();
  counts[restaurant.cuisine].add(mapped.variant);
  assert.equal(art.restaurantArt(restaurant).src, mapped.src);
}
for (const variants of Object.values(counts)) assert.equal(variants.size, 3);
for (const kind of ["dish", "restaurant", "illustration"])
  assert.ok(fs.existsSync(path.join(root, "public", art.fallbackArt(kind))));
assert.equal(art.dishArt("Unknown dish").fallback, true);
console.log("Artwork PASS: 67 verified files, 3000 mapped dishes, 120 mapped restaurants, all cuisine variants");
