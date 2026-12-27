import { useEffect, useState } from "react";

export type Profile = {
  confirm_cart?: boolean;
  city: string;
  address: string;
  full_name: string;
  diet: string;
  allergens: string[];
  budget: number;
  spice_level: number;
  language: string;
  version: number;
  latitude: number | null;
};
export type Dish = {
  dish_id: string;
  name: string;
  price_paise: number;
  rating: number;
  spice_level: number;
  veg_type: string;
  jain_friendly: boolean;
  listed_allergens: string[];
  inferred_allergens: string[];
  conflicts: string[];
  compatible: boolean;
  eligible: boolean;
  available: boolean;
  eta: { minutes: number; prep_minutes: number; travel_minutes: number };
  within_budget: boolean | null;
};
export type Store = {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  matching_dishes: Dish[];
};
export type Eta = {
  minutes: number;
  prep_minutes?: number;
  travel_minutes?: number;
  distance_km?: number;
  basis?: string;
  estimated?: boolean;
};
export type Line = Dish & { quantity: number; subtotal_paise: number };
export type Cart = {
  items: Line[];
  version: number;
  restaurant_id: string | null;
  problems: string[];
  total_paise: number;
  remaining_paise: number | null;
  budget_paise: number | null;
  destination: { address: string; city: string };
  eta: Eta | null;
  usage_percent: number | null;
  profile_version: number;
  excluded_allergens: string[];
  effective_diet: string;
};
export type Order = {
  order_id: string;
  restaurant_id: string;
  total_paise: number;
  status: string;
  can_cancel: boolean;
  items: { dish_id: string; name: string; quantity: number; unit_price_paise: number }[];
  destination: Cart["destination"];
  history: { status: string; at: string }[];
  eta: Eta | null;
};
export type ReorderPreview = {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_open: boolean;
  current_restaurant_id: string | null;
  cart_has_items: boolean;
  requires_switch: boolean;
  cart_version: number;
  previous_total_paise: number;
  current_total_paise: number | null;
  budget_paise: number | null;
  remaining_paise: number | null;
  budget_approval_required: boolean;
  price_changed: boolean;
  can_reorder: boolean;
  blocking_problems: string[];
  items: {
    dish_id: string;
    name: string;
    quantity: number;
    previous_unit_price_paise: number;
    current_unit_price_paise: number | null;
    price_changed: boolean;
    available: boolean;
    compatible: boolean;
    conflicts: string[];
    reasons: string[];
  }[];
};
export type Preview = {
  confirmation_id: string;
  expires_at: string;
  cart: Cart;
  requires_extra_approval: boolean;
  challenge_id?: string;
};
export type Details = {
  alternatives?: {
    dish_id: string;
    instead_of?: string;
    name?: string;
    quantity?: number;
    unit_price_paise?: number;
    proposed_total_paise?: number;
    restaurant_id?: string;
  }[];
  proposed_total_paise?: number;
  budget_paise?: number;
  excess_paise?: number;
  budget_approval?: string;
  squad_version?: number;
  restaurant_id?: string;
  current_restaurant_id?: string;
  affected_items?: number;
  member_id?: string;
  display_name?: string;
  not_ready?: string[];
  members?: string[];
};
export type SquadRestaurant = {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  price_band: number;
  is_open: boolean;
  open_hours: string;
};
export type SquadPreferences = {
  diet: string;
  allergens: string[];
  budget_paise: number;
  spice_level: number | null;
  saved_diet: string | null;
  saved_allergens: string[];
  saved_budget_paise: number | null;
  saved_spice_level: number | null;
  override_diet: string | null;
  extra_allergens: string[];
  override_budget_paise: number | null;
  override_spice_level: number | null;
};
export type SquadMember = {
  id: string;
  display_name: string;
  role: "host" | "member";
  is_you: boolean;
  ready: boolean;
  has_items: boolean;
  preferences: SquadPreferences;
  subtotal_paise: number;
  remaining_paise: number;
  over_budget: boolean;
  budget_approved: boolean;
};
export type SquadItem = Dish & {
  quantity: number;
  subtotal_paise: number;
  member_id: string;
  member_name: string;
  is_you: boolean;
};
export type SquadBillItem = {
  dish_id: string;
  name: string;
  unit_price_paise: number;
  quantity: number;
  subtotal_paise: number;
};
export type SquadBillMember = {
  member_id: string;
  display_name: string;
  is_you: boolean;
  items: SquadBillItem[];
  subtotal_paise: number;
  delivery_share_paise: number;
  share_paise: number;
  budget_paise: number;
  remaining_paise: number;
  over_budget: boolean;
  budget_approved: boolean;
};
export type SquadBill = {
  members: SquadBillMember[];
  total_paise: number;
  delivery_total_paise: number;
  billing_simulated: boolean;
};
export type SquadView = {
  id: string;
  name: string;
  status: "open" | "placed" | "closed";
  city: string;
  version: number;
  role: "host" | "member";
  is_host: boolean;
  checkout_stage: "collecting" | "reviewing" | "placed";
  restaurant: SquadRestaurant | null;
  members: SquadMember[];
  cart: {
    restaurant_id: string | null;
    destination_city: string;
    items: SquadItem[];
    total_paise: number;
    portions: number;
    eta: { minutes: number } | null;
    problems: string[];
  };
  bill: SquadBill;
  order_id: string | null;
  can_leave: boolean;
  can_close: boolean;
  can_checkout: boolean;
  allergen_notice: string;
};
export type SquadSummary = {
  id: string;
  name: string;
  status: "open" | "placed" | "closed";
  city: string;
  role: "host" | "member";
  is_host: boolean;
  member_count: number;
  ready_count: number;
  restaurant_id: string | null;
  restaurant_name: string | null;
  order_id: string | null;
  checkout_stage: "collecting" | "reviewing" | "placed";
  updated_at: string;
};
export type SquadInvitation = {
  id: string;
  expires_at: string;
  revoked_at: string | null;
  uses: number;
  max_uses: number;
  active: boolean;
  created_at: string;
  token?: string;
  path?: string;
};
export type SquadCreated = {
  squad: SquadView;
  invitation: SquadInvitation & { token: string; path: string };
};
export type SquadRecommendations = {
  restaurants: {
    restaurant: SquadRestaurant;
    why: string[];
    eta_minutes: number;
    variety_count: number;
    member_support: {
      member_id: string;
      display_name: string;
      is_you: boolean;
      eligible_count: number;
      budget_fit_count: number;
      top_dishes: Dish[];
    }[];
  }[];
  total: number;
  conflicts: {
    member_id: string;
    display_name: string;
    is_you: boolean;
    reasons: string[];
  }[];
  reason: string | null;
  allergen_notice: string;
};
export type SquadMenu = {
  restaurant: SquadRestaurant;
  dishes: Dish[];
  total: number;
  member_budget_paise: number;
  member_remaining_paise: number;
  allergen_notice: string;
};
export type SquadCheckoutPreview = {
  confirmation_id: string;
  expires_at: string;
  requires_extra_approval: boolean;
  squad_version: number;
  restaurant: SquadRestaurant;
  destination: { city: string; address: string | null };
  members: SquadBillMember[];
  total_paise: number;
  delivery_total_paise: number;
  eta: { minutes: number };
  billing_simulated: boolean;
  allergen_notice: string;
};
export type SquadOrder = {
  order_id: string;
  restaurant_id: string;
  restaurant: SquadRestaurant;
  status: string;
  destination: { city: string; address: string | null };
  total_paise: number;
  allocations: {
    member_id: string;
    display_name: string;
    is_you: boolean;
    items: SquadBillItem[];
    subtotal_paise: number;
    delivery_share_paise: number;
    share_paise: number;
    budget_paise: number;
  }[];
  history: { status: string; at: string }[];
  can_cancel: boolean;
  eta: { minutes: number } | null;
  billing_simulated: boolean;
  allergen_notice: string;
};
export type SquadCancelPreview = {
  confirmation_id: string;
  expires_at: string;
  order_id: string;
  status: string;
};
export class Failure extends Error {
  constructor(
    message: string,
    public code = "NETWORK",
    public details: Details = {},
  ) {
    super(message);
  }
}
export const money = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 }).format(
    v / 100,
  );
export const label = (s: string) =>
  s
    ?.replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (x) => x.toUpperCase());
export const dietNames: Record<string, string> = {
  veg: "Vegetarian",
  nonveg: "Non-vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
};
export const allergens = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];
export const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const message = (e: unknown) =>
  e instanceof Failure ? e.message : "Connection interrupted. Refresh to check your latest cart and orders.";
export function safePath(value: string | null | undefined, fallback = "/home") {
  const next = value?.trim() || "";
  if (
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    next === "/login" ||
    next.startsWith("/login?") ||
    next === "/signup" ||
    next.startsWith("/signup?")
  )
    return fallback;
  return next;
}
export async function request(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
  signal?: AbortSignal,
) {
  const response = await fetch("/api/" + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    signal,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "X-Twiggy": "1",
      Accept: path === "genie/stream" ? "text/event-stream" : "application/json",
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    if (response.status === 401 && !path.startsWith("auth/")) {
      const here = window.location.pathname + window.location.search + window.location.hash;
      window.location.replace("/login?next=" + encodeURIComponent(safePath(here)));
    }
    const detail = typeof problem.detail === "string" ? problem.detail : undefined;
    throw new Failure(
      problem.message || detail || "Please check the request and try again.",
      problem.code || String(response.status),
      problem.details,
    );
  }
  return response;
}
export async function api<T>(path: string, body?: object, method?: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, body, method, signal);
  return response.status === 204 ? (undefined as T) : response.json();
}

export function useRead<T>(path: string | undefined) {
  const [data, set] = useState<{ path: string; value?: T; error?: string }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api<T>(path, undefined, "GET", ctrl.signal)
      .then((value) => {
        if (!ctrl.signal.aborted) set({ value, path });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) set({ error: message(e), path });
      });
    return () => ctrl.abort();
  }, [path, attempt]);
  const active = data?.path === path ? data : undefined;
  return {
    value: active?.value,
    error: active?.error,
    refresh: () => {
      set(undefined);
      retry((i) => i + 1);
    },
  };
}

export function useClock(interval = 1000) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

export function query(values: Record<string, string | number | boolean | undefined | string[]>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values))
    if (v !== undefined && v !== "") {
      for (const item of Array.isArray(v) ? v : [v]) q.append(k, String(item));
    }
  return q.toString();
}
