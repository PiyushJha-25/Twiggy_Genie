export type DishArt = {
  src: string;
  alt: string;
  family: string;
  known: boolean;
  fallback: boolean;
};

export type RestaurantArt = {
  src: string;
  alt: string;
  cuisine: string;
  variant: number;
  known: boolean;
  fallback: boolean;
};

export const ILLUSTRATIVE_SHORT = "Illustrative";
export const ILLUSTRATIVE_COMPACT = "AI art";
export const ILLUSTRATIVE_NOTE =
  "Illustrative AI artwork — not actual restaurant or menu photography.";
export const DISH_FALLBACK = "/art/fallbacks/dish.svg";
export const RESTAURANT_FALLBACK = "/art/fallbacks/restaurant.svg";
export const ILLUSTRATION_FALLBACK = "/art/fallbacks/illustration.svg";

const families: Record<string, string> = {
  "Mysore Masala Dosa": "/art/dishes/mysore-masala-dosa.webp",
  "Chettinad Chicken": "/art/dishes/chettinad-chicken.webp",
  "Rava Upma": "/art/dishes/rava-upma.webp",
  "Idli Sambar": "/art/dishes/idli-sambar.webp",
  "Medu Vada": "/art/dishes/medu-vada.webp",
  "Masala Dosa": "/art/dishes/masala-dosa.webp",
  "Lemon Rice": "/art/dishes/lemon-rice.webp",
  "Veg Manchurian": "/art/dishes/veg-manchurian.webp",
  "Kung Pao Chicken": "/art/dishes/kung-pao-chicken.webp",
  "Chilli Paneer": "/art/dishes/chilli-paneer.webp",
  "Schezwan Fried Rice": "/art/0.webp",
  "Egg Fried Rice": "/art/dishes/egg-fried-rice.webp",
  "Veg Hakka Noodles": "/art/7.webp",
  "Paneer Biryani": "/art/dishes/paneer-biryani.webp",
  "Egg Biryani": "/art/dishes/egg-biryani.webp",
  "Veg Dum Biryani": "/art/dishes/veg-dum-biryani.webp",
  "Mutton Biryani": "/art/dishes/mutton-biryani.webp",
  "Hyderabadi Chicken Biryani": "/art/dishes/hyderabadi-chicken-biryani.webp",
  "Pav Bhaji": "/art/dishes/pav-bhaji.webp",
  "Vada Pav": "/art/dishes/vada-pav.webp",
  "Pani Puri": "/art/dishes/pani-puri.webp",
  "Dabeli": "/art/dishes/dabeli.webp",
  "Bhel Puri": "/art/dishes/bhel-puri.webp",
  "Chicken Kathi Roll": "/art/dishes/chicken-kathi-roll.webp",
  "Sprouts Chaat": "/art/dishes/sprouts-chaat.webp",
  "Paneer Tikka Salad": "/art/dishes/paneer-tikka-salad.webp",
  "Millet Khichdi": "/art/dishes/millet-khichdi.webp",
  "Grilled Chicken Bowl": "/art/dishes/grilled-chicken-bowl.webp",
  "Quinoa Salad": "/art/dishes/quinoa-salad.webp",
  "Rasmalai": "/art/dishes/rasmalai.webp",
  "Fruit Custard": "/art/dishes/fruit-custard.webp",
  "Peanut Chikki": "/art/dishes/peanut-chikki.webp",
  "Gulab Jamun": "/art/dishes/gulab-jamun.webp",
  "Chocolate Brownie": "/art/dishes/chocolate-brownie.webp",
  "Jeera Rice": "/art/dishes/jeera-rice.webp",
  "Chole Bhature": "/art/dishes/chole-bhature.webp",
  "Dal Makhani": "/art/dishes/dal-makhani.webp",
  "Aloo Paratha": "/art/dishes/aloo-paratha.webp",
  "Rogan Josh": "/art/dishes/rogan-josh.webp",
  "Butter Chicken": "/art/dishes/butter-chicken.webp",
  "Paneer Butter Masala": "/art/dishes/paneer-butter-masala.webp",
  "Kadai Paneer": "/art/3.webp",
  "Veg Thali (Coastal)": "/art/dishes/veg-thali-coastal.webp",
  "Fish Fry": "/art/dishes/fish-fry.webp",
  "Crab Masala": "/art/dishes/crab-masala.webp",
  "Prawn Curry": "/art/dishes/prawn-curry.webp",
};

const cuisines: Record<string, { slug: string; label: string }> = {
  "South Indian": { slug: "south-indian", label: "South Indian cuisine spread" },
  Chinese: { slug: "chinese", label: "Indo-Chinese cuisine spread" },
  Biryani: { slug: "biryani", label: "Biryani spread" },
  "Street Food": { slug: "street-food", label: "Indian street food spread" },
  Healthy: { slug: "healthy", label: "Healthy bowls and salads" },
  Desserts: { slug: "desserts", label: "Indian desserts and sweets" },
  "North Indian": { slug: "north-indian", label: "North Indian cuisine spread" },
  Seafood: { slug: "seafood", label: "Seafood spread" },
};

const restaurantVariants: Record<string, number> = {
  R001: 0, R002: 1, R003: 0, R004: 0, R005: 0, R006: 0, R007: 0, R008: 1, R009: 0, R010: 2, R011: 1, R012: 1,
  R013: 2, R014: 1, R015: 0, R016: 1, R017: 1, R018: 0, R019: 2, R020: 2, R021: 0, R022: 2, R023: 1, R024: 0,
  R025: 2, R026: 1, R027: 0, R028: 0, R029: 2, R030: 2, R031: 2, R032: 1, R033: 0, R034: 0, R035: 1, R036: 1,
  R037: 1, R038: 0, R039: 0, R040: 2, R041: 1, R042: 1, R043: 2, R044: 2, R045: 2, R046: 1, R047: 1, R048: 0,
  R049: 0, R050: 0, R051: 2, R052: 0, R053: 1, R054: 2, R055: 2, R056: 1, R057: 0, R058: 2, R059: 0, R060: 1,
  R061: 2, R062: 1, R063: 0, R064: 0, R065: 1, R066: 1, R067: 1, R068: 2, R069: 0, R070: 2, R071: 2, R072: 2,
  R073: 2, R074: 0, R075: 2, R076: 0, R077: 1, R078: 0, R079: 1, R080: 0, R081: 1, R082: 1, R083: 0, R084: 1,
  R085: 2, R086: 0, R087: 2, R088: 1, R089: 2, R090: 0, R091: 1, R092: 2, R093: 2, R094: 1, R095: 0, R096: 2,
  R097: 0, R098: 1, R099: 0, R100: 2, R101: 0, R102: 2, R103: 1, R104: 1, R105: 1, R106: 0, R107: 0, R108: 0,
  R109: 1, R110: 1, R111: 2, R112: 2, R113: 2, R114: 2, R115: 1, R116: 1, R117: 2, R118: 2, R119: 0, R120: 2,
};

const suffix = /(?:\s*\((?:Regular|Large|Special|Combo)\))+\s*$/i;

export const dishFamilies = Object.keys(families);
export const cuisineArt = cuisines;

export function dishFamily(name: string): string | null {
  const base = name.trim().replace(/\s+/g, " ").replace(suffix, "").trim();
  return Object.prototype.hasOwnProperty.call(families, base) ? base : null;
}

export function dishArt(name: string): DishArt {
  const family = dishFamily(name);
  if (!family) {
    return {
      src: DISH_FALLBACK,
      alt: `${name.trim() || "Dish"} — illustrative artwork unavailable`,
      family: "",
      known: false,
      fallback: true,
    };
  }
  return {
    src: families[family],
    alt: `${family} — illustrative food artwork`,
    family,
    known: true,
    fallback: false,
  };
}

function stableVariant(id: string): number {
  const numeric = Number((id.match(/\d+/) || [])[0]);
  if (Number.isFinite(numeric) && numeric > 0) return (numeric - 1) % 3;
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 3;
}

export function restaurantVariant(id: string): number {
  return Object.prototype.hasOwnProperty.call(restaurantVariants, id)
    ? restaurantVariants[id]
    : stableVariant(id);
}

export function restaurantArt(store: { id: string; cuisine: string; name?: string }): RestaurantArt {
  const meta = cuisines[store.cuisine];
  if (!meta) {
    return {
      src: RESTAURANT_FALLBACK,
      alt: `${store.name || store.id} — illustrative restaurant artwork unavailable`,
      cuisine: store.cuisine,
      variant: 0,
      known: false,
      fallback: true,
    };
  }
  const variant = restaurantVariant(store.id) + 1;
  return {
    src: `/art/restaurants/${meta.slug}-${variant}.webp`,
    alt: `${store.name || store.id} — illustrative ${meta.label}`,
    cuisine: store.cuisine,
    variant,
    known: true,
    fallback: false,
  };
}

export function fallbackArt(kind?: "dish" | "restaurant" | "illustration"): string {
  if (kind === "dish") return DISH_FALLBACK;
  if (kind === "restaurant") return RESTAURANT_FALLBACK;
  return ILLUSTRATION_FALLBACK;
}
