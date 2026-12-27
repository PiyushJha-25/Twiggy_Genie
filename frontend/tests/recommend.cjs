const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "app", "recommend.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleRoot = { exports: {} };
const artSource = fs.readFileSync(path.join(__dirname, "..", "app", "art.ts"), "utf8");
const artOutput = ts.transpileModule(artSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const artModule = { exports: {} };
new Function("exports", "module", artOutput)(artModule.exports, artModule);
new Function("exports", "module", "require", output)(moduleRoot.exports, moduleRoot, (name) => {
  assert.equal(name, "./art");
  return artModule.exports;
});
const {
  mealPeriodAt,
  istClock,
  rankDishes,
  homeIdeas,
  genieIdeas,
  periodIdeaHint,
  rupees,
} = moduleRoot.exports;

const profile = {
  full_name: "Test Foodie",
  city: "Bengaluru",
  diet: "veg",
  allergens: [],
  budget: 300,
  spice_level: 2,
  language: "en",
};
const dish = (overrides = {}) => ({
  dish_id: "D0001",
  name: "Masala Dosa",
  price_paise: 15000,
  spice_level: 2,
  veg_type: "veg",
  jain_friendly: false,
  eta: { minutes: 25, based_on: "city_center" },
  rating: 4.6,
  listed_allergens: [],
  inferred_allergens: [],
  conflicts: [],
  eligible: true,
  available: true,
  compatible: true,
  within_budget: true,
  ...overrides,
});
const store = (overrides = {}) => ({
  id: "R001",
  name: "Dosa Corner",
  city: "Bengaluru",
  cuisine: "South Indian",
  rating: 4.5,
  is_open: true,
  matching_dishes: [dish()],
  ...overrides,
});

const at = (iso) => new Date(iso);
const periodChecks = [
  ["2026-01-01T00:29:59Z", "late-night"],
  ["2026-01-01T00:30:00Z", "breakfast"],
  ["2026-01-01T05:29:59Z", "breakfast"],
  ["2026-01-01T05:30:00Z", "lunch"],
  ["2026-01-01T09:29:59Z", "lunch"],
  ["2026-01-01T09:30:00Z", "snacks"],
  ["2026-01-01T12:29:59Z", "snacks"],
  ["2026-01-01T12:30:00Z", "dinner"],
  ["2026-01-01T17:29:59Z", "dinner"],
  ["2026-01-01T17:30:00Z", "late-night"],
  ["2026-01-01T18:29:59Z", "late-night"],
];
for (const [iso, expected] of periodChecks) {
  assert.equal(mealPeriodAt(at(iso)).id, expected, iso);
}
assert.equal(istClock(at("2026-01-01T00:30:00Z")), "06:00");
assert.equal(mealPeriodAt(at("2026-01-01T00:30:00Z")).label, "Breakfast");

const filteredStores = [
  store({
    matching_dishes: [
      dish({ dish_id: "D-OK", name: "Masala Dosa" }),
      dish({ dish_id: "D-OVER", name: "Paneer Dosa", price_paise: 45000, within_budget: false }),
      dish({ dish_id: "D-INELIGIBLE", name: "Egg Dosa", eligible: false }),
      dish({ dish_id: "D-UNAVAILABLE", name: "Idli", available: false }),
      dish({ dish_id: "D-INCOMPATIBLE", name: "Vada", compatible: false }),
    ],
  }),
  store({
    id: "R-CLOSED",
    name: "Closed Dosa",
    is_open: false,
    matching_dishes: [dish({ dish_id: "D-CLOSED", name: "Closed Dosa" })],
  }),
  store({
    id: "R-CITY",
    name: "Mysuru Dosa",
    city: "Mysuru",
    matching_dishes: [dish({ dish_id: "D-CITY", name: "Mysuru Dosa" })],
  }),
  store({
    id: "R-FALLBACK",
    name: "Paneer House",
    cuisine: "North Indian",
    matching_dishes: [
      dish({
        dish_id: "D-FALLBACK",
        name: "Paneer Tikka",
        rating: 4.9,
        spice_level: 2,
        eta: { minutes: 20, based_on: "city_center" },
      }),
    ],
  }),
];
const picks = rankDishes(filteredStores, profile, mealPeriodAt(at("2026-01-01T00:30:00Z")));
assert.deepEqual(
  picks.map((pick) => pick.dish_id).sort(),
  ["D-FALLBACK", "D-OK"],
);
assert.equal(picks[0].dish_id, "D-OK", "Period match should outrank a higher-rated fallback");
assert.equal(picks[1].dish_id, "D-FALLBACK");
assert.match(picks[0].reason, /Dosa Corner/);
assert.match(picks[0].reason, /breakfast pick/);
assert.match(picks[0].reason, /₹150 within your ₹300 budget/);
assert.match(picks[0].reason, /25 min estimated arrival/);
assert.match(picks[0].reason, /matches your saved spice preference/);
assert.match(picks[0].reason, /compatible with your saved food rules/);
assert.match(picks[1].reason, /eligible fallback/);
assert.doesNotMatch(picks[0].reason, /allergen[- ]free/i);

const jainPicks = rankDishes(
  [store({ matching_dishes: [dish({ jain_friendly: true, name: "Jain Dosa" })] })],
  { ...profile, diet: "jain" },
  mealPeriodAt(at("2026-01-01T00:30:00Z")),
);
assert.match(jainPicks[0].reason, /Jain-friendly/);

const allergenPicks = rankDishes(
  [
    store({
      matching_dishes: [
        dish({ dish_id: "D-PEANUT", name: "Peanut Dosa", listed_allergens: ["peanut"], inferred_allergens: [] }),
        dish({ dish_id: "D-CLEAN", name: "Plain Dosa" }),
      ],
    }),
  ],
  { ...profile, allergens: ["peanut"] },
  mealPeriodAt(at("2026-01-01T00:30:00Z")),
);
assert.deepEqual(
  allergenPicks.map((pick) => pick.dish_id),
  ["D-CLEAN"],
  "Profile exclusions must filter even if a response flag is stale",
);
assert.equal(
  rankDishes(
    [store({ matching_dishes: [dish({ dish_id: "D-EGG", name: "Egg Dosa", veg_type: "egg" })] })],
    profile,
    mealPeriodAt(at("2026-01-01T00:30:00Z")),
  ).length,
  0,
  "Vegetarian profiles must reject egg dishes in code",
);
assert.equal(
  rankDishes(
    [store({ matching_dishes: [dish({ dish_id: "D-CONFLICT", name: "Dosa", conflicts: ["peanut"] })] })],
    profile,
    mealPeriodAt(at("2026-01-01T00:30:00Z")),
  ).length,
  0,
  "Reported conflicts must be rejected",
);

const tieStores = [
  store({
    matching_dishes: [
      dish({ dish_id: "D-B", name: "Dosa B" }),
      dish({ dish_id: "D-A", name: "Dosa A" }),
    ],
  }),
];
assert.deepEqual(
  rankDishes(tieStores, profile, mealPeriodAt(at("2026-01-01T00:30:00Z"))).map((p) => p.dish_id),
  ["D-A", "D-B"],
  "Stable dish ID tie-break",
);
assert.equal(rankDishes(filteredStores, profile, mealPeriodAt(at("2026-01-01T00:30:00Z")), 1).length, 1);
assert.equal(
  rankDishes([store({ matching_dishes: [dish({ price_paise: 40000, within_budget: true })] })], profile, mealPeriodAt())[0],
  undefined,
  "DB price over cap must be rejected even if a flag says otherwise",
);

const breakfast = mealPeriodAt(at("2026-01-01T00:30:00Z"));
const ideas = homeIdeas(breakfast, profile);
assert.equal(ideas.length, 3);
assert.match(ideas[0], /Breakfast ideas under ₹300/);
assert.match(ideas[1], /light for breakfast/);
const hindiIdeas = homeIdeas(breakfast, { ...profile, language: "hi-IN" });
assert.match(hindiIdeas[0], /Breakfast ideas ₹300 ke andar/);
assert.match(hindiIdeas[1], /Nashte mein/);
const genie = genieIdeas(breakfast, profile);
assert.equal(genie.length, 4);
assert.equal(new Set(genie.map((row) => row[0])).size, 4);
for (const [headline, prompt, image] of genie) {
  assert.ok(headline && prompt && image);
}
assert.match(genie[0][1], /Breakfast ideas under ₹300/);
assert.match(genie[2][1], /mild breakfast meal under ₹300/);
assert.match(periodIdeaHint(breakfast), /soft time signal/);
assert.match(periodIdeaHint(breakfast), /6–11 am IST/);
assert.equal(rupees(15000), "₹150");

const diverse = rankDishes([store({ matching_dishes: [
  dish({ dish_id: "D-REG", name: "Masala Dosa (Regular)" }),
  dish({ dish_id: "D-LARGE", name: "Masala Dosa (Large)", rating: 4.9 }),
  dish({ dish_id: "D-IDLI", name: "Idli Sambar", rating: 4.1 }),
] }), store({ id: "R002", cuisine: "North Indian", matching_dishes: [dish({ dish_id: "D-PANEER", name: "Paneer Tikka" })] })], profile, breakfast, 3);
assert.equal(new Set(diverse.map((row) => artModule.exports.dishFamily(row.name))).size, 3,
  "Initial picks should use distinct families when eligible alternatives exist");
assert.ok(diverse.every((row) => row.reasons.length >= 2 && row.reasons.length <= 3));
const rated = rankDishes([store({ matching_dishes: [dish({ dish_id: "D-RATED", name: "Masala Dosa" })] })],
  profile, breakfast, 1, { taste: { dish_scores: { "D-RATED": 5 }, restaurant_scores: {} } });
assert.match(rated[0].reasons[0], /You rated this 5\/5/);

console.log("recommendation checks PASS (" + periodChecks.length + " IST boundary checks included)");
