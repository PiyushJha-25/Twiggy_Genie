import type { Dish, Order, Profile, Store } from "./client";
import { dishFamily } from "./art";

export type MealPeriodId = "breakfast" | "lunch" | "snacks" | "dinner" | "late-night";
export type MealPeriod = {
  id: MealPeriodId;
  label: string;
  greeting: string;
  headline: string;
  detail: string;
  art: string;
};
export type RankedDish = Dish & {
  restaurant_id: string;
  restaurant: string;
  reason: string;
  reasons: string[];
};
export type Taste = { dish_scores: Record<string, number>; restaurant_scores: Record<string, number> };
export type RecommendationContext = { orders?: Order[]; taste?: Taste };
export type GenieIdea = [headline: string, prompt: string, image: string];

const PERIODS: Record<MealPeriodId, MealPeriod> = {
  breakfast: {
    id: "breakfast",
    label: "Breakfast",
    greeting: "Good morning",
    headline: "What’s for breakfast?",
    detail: "Lighter morning picks, ranked with your saved rules, budget and spice preference.",
    art: "cat6",
  },
  lunch: {
    id: "lunch",
    label: "Lunch",
    greeting: "Good afternoon",
    headline: "What’s for lunch?",
    detail: "Midday meals from the live menu, ranked with your saved rules, budget and spice preference.",
    art: "cat0",
  },
  snacks: {
    id: "snacks",
    label: "Snacks",
    greeting: "Good afternoon",
    headline: "What’s for a snack?",
    detail: "Smaller cravings from the live menu, ranked with your saved rules, budget and spice preference.",
    art: "cat3",
  },
  dinner: {
    id: "dinner",
    label: "Dinner",
    greeting: "Good evening",
    headline: "What’s for dinner?",
    detail: "Evening meals from the live menu, ranked with your saved rules, budget and spice preference.",
    art: "cat4",
  },
  "late-night": {
    id: "late-night",
    label: "Late-night",
    greeting: "Up late",
    headline: "What’s for a late-night bite?",
    detail: "Late-night picks from the live menu, ranked with your saved rules, budget and spice preference.",
    art: "cat6",
  },
};

const PERIOD_HOURS: Record<MealPeriodId, string> = {
  breakfast: "6–11 am",
  lunch: "11 am–3 pm",
  snacks: "3–6 pm",
  dinner: "6–11 pm",
  "late-night": "11 pm–6 am",
};

const PERIOD_PATTERNS: Record<MealPeriodId, RegExp> = {
  breakfast: /\b(?:dosa|idli|upma|paratha|poha|uttapam|medu\s+vada|sambar)\b/i,
  lunch: /\b(?:thali|biryani|rice|dal|curry|khichdi|bowl|pulao|jeera|roti|naan)\b/i,
  snacks: /\b(?:chaat|pav|bhaji|roll|vada|puri|bhel|dabeli|manchurian|noodles?|hakka|tikka|salad)\b/i,
  dinner: /\b(?:biryani|paneer|curry|dal|thali|tikka|makhani|kadai|rogan|josh|prawn|fish|chicken|mutton|rice|khichdi)\b/i,
  "late-night": /\b(?:biryani|roll|noodles?|hakka|manchurian|fried|rice|chilli|pav|paneer|curry)\b/i,
};

export function mealPeriodAt(date: Date = new Date()): MealPeriod {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value || 0) % 24;
  const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
  const minutes = hour * 60 + minute;
  const id: MealPeriodId =
    minutes >= 360 && minutes < 660
      ? "breakfast"
      : minutes >= 660 && minutes < 900
        ? "lunch"
        : minutes >= 900 && minutes < 1080
          ? "snacks"
          : minutes >= 1080 && minutes < 1380
            ? "dinner"
            : "late-night";
  return { ...PERIODS[id], detail: `${PERIODS[id].detail} Indian time is used (${PERIOD_HOURS[id]} for this slot).` };
}

export function istClock(date: Date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function periodMatches(name: string, cuisine: string, id: MealPeriodId) {
  return PERIOD_PATTERNS[id].test(`${name} ${cuisine}`);
}

function dietCompatible(dish: Dish, diet: string) {
  const type = dish.veg_type.toLowerCase();
  if (diet === "veg") return type === "veg";
  if (diet === "jain") return type === "veg" && dish.jain_friendly;
  if (diet === "eggetarian") return type === "veg" || type === "egg" || type === "eggetarian";
  return true;
}

function allergenSafe(dish: Dish, excluded: string[]) {
  if (!excluded.length) return true;
  const labels = new Set([...dish.listed_allergens, ...dish.inferred_allergens]);
  return !excluded.some((allergen) => labels.has(allergen));
}

export function rupees(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function dishLabel(value: string) {
  const names: Record<string, string> = {
    veg: "Vegetarian",
    nonveg: "Non-vegetarian",
    egg: "Egg",
    eggetarian: "Eggetarian",
    jain: "Jain",
  };
  return names[value] || value.replaceAll("_", " ").toLowerCase();
}

function explainPick(
  dish: Dish,
  store: Store,
  profile: Profile,
  period: MealPeriod,
  budgetPaise: number | undefined,
  matched: boolean,
) {
  const spice = profile.spice_level ?? 2;
  const spiceNote =
    dish.spice_level === spice
      ? "matches your saved spice preference"
      : dish.spice_level < spice
        ? "milder than your saved spice preference"
        : "spicier than your saved spice preference";
  const facts = [
    matched ? `a ${period.label.toLowerCase()} pick` : "an eligible fallback outside the soft time picks",
    store.is_open ? "open now" : "closed",
    dish.eta.minutes + " min estimated arrival",
    budgetPaise
      ? `${rupees(dish.price_paise)} within your ${rupees(budgetPaise)} budget for this dish alone; adding it depends on your remaining cart budget`
      : `${rupees(dish.price_paise)} for this dish alone; adding it depends on your remaining cart budget`,
    `spice ${dish.spice_level}/5, ${spiceNote}`,
    `${dishLabel(dish.veg_type)} and compatible with your saved food rules`,
    dish.rating + "/5 rating",
  ];
  if (profile.diet === "jain" && dish.jain_friendly) facts.push("Jain-friendly");
  return `${dish.name} at ${store.name}: ${facts.join(" · ")}.`;
}

export function rankDishes(
  stores: Store[],
  profile: Profile,
  period: MealPeriod,
  limit = 4,
  context: RecommendationContext = {},
): RankedDish[] {
  const budgetPaise = profile.budget > 0 ? Math.round(profile.budget * 100) : undefined;
  const spice = profile.spice_level ?? 2;
  const ranked: { pick: RankedDish; score: number; matched: boolean; family: string; cuisine: string }[] = [];
  const ordered = new Set((context.orders || []).flatMap((order) => order.items.map((item) => item.dish_id)));
  for (const store of stores) {
    if (profile.city && store.city !== profile.city) continue;
    if (!store.is_open) continue;
    for (const dish of store.matching_dishes) {
      if (!dish.eligible || !dish.available || !dish.compatible) continue;
      if (dish.conflicts?.length) continue;
      if (!dietCompatible(dish, profile.diet) || !allergenSafe(dish, profile.allergens || [])) continue;
      if (budgetPaise != null && (dish.price_paise > budgetPaise || dish.within_budget === false)) continue;
      const matched = periodMatches(dish.name, store.cuisine, period.id);
      let score = matched ? 50 : 0;
      score += dish.rating * 4;
      score += Math.max(0, 15 - Math.abs(dish.spice_level - spice) * 4);
      score += dish.eta.minutes <= 25 ? 6 : dish.eta.minutes <= 40 ? 3 : 0;
      if (budgetPaise != null) {
        const ratio = dish.price_paise / budgetPaise;
        score += 10 + Math.min(4, Math.max(0, (1 - ratio) * 4));
      }
      if (profile.diet === "jain" && dish.jain_friendly) score += 8;
      if (ordered.has(dish.dish_id)) score += 5;
      const ownDishScore = context.taste?.dish_scores[dish.dish_id];
      const ownStoreScore = context.taste?.restaurant_scores[store.id];
      if (ownDishScore) score += (ownDishScore - 3) * 5;
      if (ownStoreScore) score += (ownStoreScore - 3) * 2;
      const reasons = [
        matched ? `${period.label} idea` : `${dish.rating}/5 catalogue rating`,
        `${dish.eta.minutes} min estimated`,
        budgetPaise
          ? `${rupees(dish.price_paise)} standalone, within ${rupees(budgetPaise)} Budget Lock; cart balance checked on Add`
          : `${rupees(dish.price_paise)} standalone; cart balance checked on Add`,
      ];
      if (ownDishScore && ownDishScore >= 4) reasons[0] = `You rated this ${ownDishScore}/5`;
      ranked.push({
        matched,
        score,
        family: dishFamily(dish.name) || dish.name.replace(/\s*\([^)]*\)\s*$/, "").toLowerCase(),
        cuisine: store.cuisine,
        pick: {
          ...dish,
          restaurant: store.name,
          restaurant_id: store.id,
          reason: explainPick(dish, store, profile, period, budgetPaise, matched),
          reasons,
        },
      });
    }
  }
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.matched) - Number(a.matched) ||
      b.pick.rating - a.pick.rating ||
      a.pick.eta.minutes - b.pick.eta.minutes ||
      a.pick.price_paise - b.pick.price_paise ||
      a.pick.dish_id.localeCompare(b.pick.dish_id),
  );
  const selected: typeof ranked = [];
  const usedFamilies = new Set<string>();
  const usedStores = new Set<string>();
  const usedCuisines = new Set<string>();
  // Diversity is a soft ranking step after hard safety and budget checks.
  for (const accept of [
    (row: typeof ranked[number]) => !usedFamilies.has(row.family) && !usedStores.has(row.pick.restaurant_id) && !usedCuisines.has(row.cuisine),
    (row: typeof ranked[number]) => !usedFamilies.has(row.family) && !usedStores.has(row.pick.restaurant_id),
    (row: typeof ranked[number]) => !usedFamilies.has(row.family),
    () => true,
  ]) {
    for (const row of ranked) {
      if (selected.length >= limit) break;
      if (selected.includes(row) || !accept(row)) continue;
      selected.push(row);
      usedFamilies.add(row.family);
      usedStores.add(row.pick.restaurant_id);
      usedCuisines.add(row.cuisine);
    }
  }
  return selected.map((row) => row.pick);
}

export function homeIdeas(period: MealPeriod, profile: Profile) {
  const hi = profile.language === "hi-IN";
  const budget = profile.budget ? ` under ₹${profile.budget}` : "";
  const budgetHi = profile.budget ? ` ₹${profile.budget} ke andar` : "";
  const first = hi ? `${period.label} ideas${budgetHi}` : `${period.label} ideas${budget}`;
  const second = hi
    ? period.id === "breakfast"
      ? "Nashte mein kuch light"
      : period.id === "late-night"
        ? "Late night kuch spicy"
        : `${period.label} mein kuch spicy`
    : period.id === "breakfast"
      ? "Something light for breakfast"
      : period.id === "late-night"
        ? "Something spicy late at night"
        : `Something spicy for ${period.label.toLowerCase()}`;
  return [first, second, hi ? "Surprise me" : "Surprise me"];
}

export function genieIdeas(period: MealPeriod, profile: Profile): GenieIdea[] {
  const hi = profile.language === "hi-IN";
  const budget = profile.budget ? ` under ₹${profile.budget}` : "";
  const budgetHi = profile.budget ? ` ₹${profile.budget} ke andar` : "";
  const label = period.label.toLowerCase();
  const firstPrompt = hi ? `${period.label} ideas${budgetHi}` : `${period.label} ideas${budget}`;
  const secondPrompt = "Show meals that arrive within 30 minutes";
  const thirdPrompt = hi
    ? `${period.label} ke liye mild meal${budgetHi}`
    : `Recommend a mild ${label} meal${budget}`;
  const fourthPrompt = hi
    ? `Meri saved preferences se ek ${period.label.toLowerCase()} meal suggest karo`
    : `Find a ${label} meal using my saved preferences`;
  return [
    [`${period.label} picks`, firstPrompt, period.art],
    ["In a hurry?", secondPrompt, "cat3"],
    ["Make it lighter", thirdPrompt, "cat0"],
    ["Surprise me", fourthPrompt, "cat6"],
  ];
}

export function periodIdeaHint(period: MealPeriod) {
  return `${period.label} suggestions are a soft time signal (${PERIOD_HOURS[period.id]} IST). Ask for anything else and your request wins.`;
}
