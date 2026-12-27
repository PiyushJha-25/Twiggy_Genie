"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Search,
  Star,
  ArrowUpRight,
  X,
  ShoppingBag,
} from "lucide-react";
import { Dish, Store, Profile, query, useRead, money, dietNames, allergens, label, cities } from "./client";
import { ILLUSTRATIVE_NOTE } from "./art";
import {
  Art,
  StoreImage,
  Back,
  Blank,
  Brand,
  Breadcrumbs,
  Busy,
  Card,
  IllustrativeNote,
  Rules,
  Status,
  Problem,
  Prompt,
  useApp,
  categories,
} from "./ui";
import { BasketSummary } from "./purchase";
import { FeedbackReminder, RestaurantReviews } from "./feedback";
import { homeIdeas, mealPeriodAt, periodIdeaHint, rankDishes, Taste } from "./recommend";
import type { Order } from "./client";

const landingIdeas = ["Under ₹300", "Ready in 30 mins", "Surprise me"];
function Ask({ landing = false, profile }: { landing?: boolean; profile?: Profile }) {
  const router = useRouter();
  const ideas = profile ? homeIdeas(mealPeriodAt(), profile) : landingIdeas;
  const go = (s: string) => {
    sessionStorage.setItem("meal-draft", s);
    router.push(landing ? "/signup" : "/genie");
  };
  return (
    <div className="stack">
      <Prompt onSend={go} />
      <div className="chips">
        {ideas.map((x) => (
          <button key={x} onClick={() => go(x)}>
            {x}
          </button>
        ))}
      </div>
    </div>
  );
}
function Categories({ landing = false }: { landing?: boolean }) {
  return (
    <div className="categories">
      {categories.map(([n], i) => (
        <Link
          href={
            (landing ? "/signup?food=" : "/search?") +
            (["Biryani", "Chinese", "North Indian", "South Indian", "Street Food", "Desserts"].includes(n)
              ? "cuisine="
              : "q=") +
            encodeURIComponent(n)
          }
          key={n}
        >
          <Art id={"cat" + i} />
          {n}
        </Link>
      ))}
    </div>
  );
}
export function Welcome() {
  return (
    <>
      <div className="night landing">
        <header className="bar">
          <div className="wrap row between">
            <Brand />
            <nav className="row">
              <a href="#food">Explore Food</a>
              <a href="#how">How It Works</a>
              <a href="#features">Features</a>
              <a href="#connect">For AI Assistants</a>
            </nav>
            <div className="row">
              <Link href="/login">Log In</Link>
              <Link className="btn lime" href="/signup">
                Get Started
              </Link>
            </div>
          </div>
        </header>
        <main className="wrap landinghero">
          <div className="stack">
            <span className="hello">
              <Sparkles /> Meet your AI food companion
            </span>
            <h1>
              Craving
              <br />
              something?
              <br />
              <em>Just ask Genie.</em>
            </h1>
            <p>
              Tell Genie what you’re craving. Get food that fits your taste, your budget and your lifestyle.
            </p>
            <Ask landing />
            <Link href="/search" className="explorelink">
              Or explore restaurants <ArrowRight />
            </Link>
          </div>
          <div className="heroart">
            <Art id={12} alt="Twiggy Genie food companion artwork" />
            <div className="herobudget">
              <b>
                <LockKeyhole /> Budget Lock
              </b>
              <strong>On your terms</strong>
              <div />
            </div>
            <div className="floatmeal">
              <div className="row between">
                <small>
                  <Sparkles />
                  Genie picks
                </small>
                <span>For you</span>
              </div>
              <b>
                Meals that match
                <br />
                your preferences
              </b>
            </div>
          </div>
        </main>
      </div>
      <section className="wrap pad" id="food">
        <h2>What are you craving?</h2>
        <p>From everyday favourites to something completely new.</p>
        <Categories landing />
      </section>
      <section className="paper" id="how">
        <div className="wrap pad stack">
          <h2>
            From craving
            <br />
            to checkout.
          </h2>
          <div className="grid3">
            {[
              ["Tell Genie", "Type in English or Hinglish. Include your budget, diet and delivery time.", 5],
              [
                "Compare meals",
                "See matching portions, estimated arrival and listed allergens at a glance.",
                6,
              ],
              ["Confirm your cart", "Review every item and the final total before a simulated order.", 14],
            ].map(([t, b, img]) => (
              <article className="stack card" key={t}>
                <Art id={img} cls="scene" />
                <h3>{t}</h3>
                <p>{b}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="wrap pad stack" id="features">
        <h2>Your cravings. Your rules.</h2>
        <div className="grid2">
          <article className="night stack">
            <LockKeyhole />
            <h2>Stay within budget.</h2>
            <p>Budget Lock checks the whole basket and asks before you go over.</p>
            <Art id={4} cls="scene" />
          </article>
          <div className="lav stack">
            <ShieldCheck />
            <h2>Your food preferences travel with you.</h2>
            <p>
              Tell Genie what to avoid. Every checkout checks your saved diet, exclusions and the latest menu.
            </p>
            <Link className="btn" href="/signup">
              Set preferences <ChevronRight />
            </Link>
            <Art id={5} cls="scene" />
          </div>
        </div>
      </section>
      <section className="wrap night row between" id="connect">
        <div className="stack">
          <span className="eyebrow">MCP integration</span>
          <h2>Order food from your favourite AI.</h2>
          <p>Connect an assistant and use the same menu, cart and Budget Lock.</p>
          <Link className="btn lime" href="/settings/assistants">
            Connect an assistant <ArrowUpRight />
          </Link>
        </div>
        <Art id={15} cls="scene" />
      </section>
      <section className="narrow stack">
        <h2>Questions? Ask away.</h2>
        {[
          ["Can I order in Hinglish?", "Yes. Try “Bhai, ₹300 ke andar spicy veg chahiye.”"],
          [
            "Can Genie place an order on its own?",
            "Genie needs your explicit checkout approval. Orders above ₹2,000 require a second decision.",
          ],
          [
            "How does the simulation work?",
            "Your orders are recorded and move through simulated preparation and delivery. No charge or physical delivery takes place.",
          ],
          [
            "Does Genie check allergens?",
            "Genie checks catalogue labels and known conflicts. Always ask the restaurant about ingredients and cross-contamination.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <footer className="night">
        <div className="wrap row between">
          <Brand />
          <Link href="/signup" className="btn lime">
            Get Started <ArrowRight />
          </Link>
          <Link href="/settings/assistants">MCP setup</Link>
        </div>
      </footer>
    </>
  );
}

type Results = { restaurants: Store[]; total: number; matched_dishes?: number; matched_restaurants?: number };
type MenuData = { restaurant: Store; dishes: Dish[]; total: number };
type SearchMode = "all" | "dishes" | "restaurants";
type Suggestion = { label: string; sub: string; kind: "restaurant" | "dish" | "cuisine"; key: string };
function HomeDiscovery({ period }: { period: ReturnType<typeof mealPeriodAt> }) {
  const { profile } = useApp();
  const path = "restaurants?" + query({ limit: 20, city: profile.city, is_open: true, max_price_paise: profile.budget > 0 ? Math.round(profile.budget * 100) : undefined });
  const { value, error, refresh } = useRead<Results>(path);
  const version = useRef(profile.version);
  useEffect(() => { if (version.current !== profile.version) { version.current = profile.version; refresh(); } }, [profile.version, refresh]);
  const history = useRead<Order[]>("orders?scope=past&limit=20");
  const taste = useRead<Taste>("feedback/taste");
  useEffect(() => {
    const update = () => taste.refresh();
    window.addEventListener("twiggy:feedback-changed", update);
    return () => window.removeEventListener("twiggy:feedback-changed", update);
  }, [taste]);
  const completedOrders = (history.value || []).filter((order) => order.status === "DELIVERED");
  const all = value ? rankDishes(value.restaurants, profile, period, 500, { orders: completedOrders, taste: taste.value }) : [];
  const used = new Set<string>();
  const take = (pool: typeof all, count = 4) => {
    const selected = pool.filter((dish) => !used.has(dish.dish_id)).slice(0, count);
    selected.forEach((dish) => used.add(dish.dish_id));
    return selected;
  };
  const picks = take(all);
  const budget = take(all.filter((dish) => dish.price_paise <= Math.min(profile.budget > 0 ? profile.budget : 300, 300) * 100));
  const quick = take([...all].sort((a, b) => a.eta.minutes - b.eta.minutes || a.dish_id.localeCompare(b.dish_id)).filter((dish) => dish.eta.minutes <= 35));
  const ordered = new Set(completedOrders.flatMap((order) => order.items.map((item) => item.dish_id)));
  const familiar = take(all.filter((dish) => ordered.has(dish.dish_id)));
  const fresh = take(all.filter((dish) => !ordered.has(dish.dish_id)));
  const ratedStores = [...(value?.restaurants || [])].sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id)).slice(0, 4);
  const mealSection = (title: string, subtitle: string, dishes: typeof all, link: string) => dishes.length ? (
    <section className="stack" key={title}>
      <div className="row between"><div><h2>{title}</h2><p>{subtitle}</p></div><Link className="link" href={link}>See more <ArrowRight /></Link></div>
      <div className="grid4">{dishes.map((dish) => <Card key={dish.dish_id} dish={dish} reason={dish.reason} reasonChips={dish.reasons} />)}</div>
    </section>
  ) : null;
  return !value && !error ? (
    <Busy />
  ) : error ? (
    <Problem retry={refresh}>{error}</Problem>
  ) : !picks.length ? (
    <Blank title="No meals match your saved rules"><p>Try another city or update your preferences. Dietary and listed allergen restrictions remain in force.</p><Link className="soft" href="/profile#food">Review preferences</Link></Blank>
  ) : (
    <div className="stack home-discovery">
      {mealSection("Genie picks for you", `${period.label} ideas ranked by your saved rules, budget, time estimate and real ratings. ${ILLUSTRATIVE_NOTE}`, picks, "/search")}
      {mealSection("Budget-friendly meals", "Eligible dishes at ₹300 or less and within your Budget Lock.", budget, "/search?max=300")}
      {mealSection("Shorter estimated arrivals", "City-centre or saved-coordinate estimates; no live traffic data.", quick, "/search?max_eta_minutes=35&sort=eta")}
      <section className="stack"><div className="row between"><div><h2>Highly rated restaurants</h2><p>Based on catalogue ratings, not Twiggy customer reviews.</p></div><Link href="/search?mode=restaurants&sort=rating" className="link">See all <ArrowRight /></Link></div>
        <div className="grid4">{ratedStores.map((store) => <Link key={store.id} className="card store stack" href={`/restaurants/${store.id}`}><StoreImage store={store} /><h3>{store.name}</h3><p>{store.cuisine} · {store.city}</p><b><Star /> {store.rating} catalogue rating</b></Link>)}</div>
      </section>
      {mealSection("Recently ordered", "Current prices and eligibility checked against your past orders.", familiar, "/orders")}
      {mealSection("Discover something new", "Eligible dishes you have not ordered in your recent history.", fresh, "/search")}
    </div>
  );
}

export function Explore({ home }: { home: boolean }) {
  const { profile: p } = useApp();
  if (!home) return <Find />;
  const name = p.full_name?.split(" ")[0] || "foodie";
  const period = mealPeriodAt();
  return (
    <main className="wrap stack home">
      <section className="night kitchen">
        <div className="stack">
          <strong className="eyebrow">
            {period.greeting}, {name}? · {period.label} in India
          </strong>
          <h1>{period.headline}</h1>
          <p>{period.detail}</p>
          <Ask profile={p} />
        </div>
        <Art id={6} />
        <Link className="herobudget" href="/profile#budget">
          <LockKeyhole />₹{p.budget} Budget Lock
        </Link>
        <div className="prefs">
          <Rules profile={p} />
        </div>
      </section>
      <FeedbackReminder />
      <section>
        <h2>What’s on your mind?</h2>
        <Categories />
      </section>
      <div className="row between"><p>{periodIdeaHint(period)}</p><Link className="soft" href="/profile#food"><SlidersHorizontal /> Edit preferences</Link></div>
      <HomeDiscovery period={period} />
      <Link href="/search" className="btn">
        Explore all restaurants <ArrowRight />
      </Link>
    </main>
  );
}
function storeDishes(s: Store) {
  return s.matching_dishes.map((row) => ({ ...row, restaurant: s.name, restaurant_id: s.id }));
}
function ResultStatus({
  query,
  matched,
  reset,
  clearOptional,
  pureVeg,
}: {
  query: string;
  matched: number;
  reset: () => void;
  clearOptional: () => void;
  pureVeg?: boolean;
}) {
  if (pureVeg) return <Blank title="No purely vegetarian restaurants listed">
    <p>No restaurant in this city has an entirely vegetarian listed menu. You can still find eligible vegetarian dishes by removing this optional filter; your saved diet and allergen rules remain active.</p>
    <button className="btn" onClick={clearOptional}>Show eligible dishes</button>
  </Blank>;
  if (query && matched > 0)
    return (
      <Blank title="No eligible matches">
        <p>
          {matched} matching restaurant{matched === 1 ? "" : "s"} found, but none has dishes eligible under
          your current filters. Your saved diet and allergen rules are still applied.
        </p>
        <button className="btn" onClick={clearOptional}>
          Clear optional filters
        </button>
      </Blank>
    );
  return <Status retry={reset} />;
}
function ResultsGrid({
  path,
  stores,
  view,
  reset,
  move,
  offset = 0,
  limit = 8,
  query = "",
  onClearOptional,
  onMore,
  pureVeg,
}: {
  path: string;
  stores?: boolean;
  view?: SearchMode;
  reset: () => void;
  move?: (i: number) => void;
  offset?: number;
  limit?: number;
  query?: string;
  onClearOptional?: () => void;
  onMore?: () => void;
  pureVeg?: boolean;
}) {
  const { value, error, refresh } = useRead<Results>(path);
  const mode: SearchMode = view || (stores ? "restaurants" : "dishes");
  if (!value && !error) return <Busy />;
  if (error) return <Problem retry={refresh}>{error}</Problem>;
  if (!value) return <Busy />;
  if (!value.total)
    return (
      <ResultStatus
        query={query}
        matched={value.matched_restaurants || 0}
        reset={reset}
        clearOptional={onClearOptional || reset}
        pureVeg={pureVeg}
      />
    );
  const rows = value.restaurants.flatMap(storeDishes);
  const shownDishes = mode === "all" ? rows.slice(0, 8) : rows;
  const saveReturn = () => {
    if (location.pathname === "/search")
      sessionStorage.setItem("search-return", location.pathname + location.search);
  };
  return (
    <div className="stack">
      <div className="row between">
        <b>
          {value.total} matching restaurant{value.total === 1 ? "" : "s"}
        </b>
        <small>
          {value.restaurants.length} restaurant{value.restaurants.length === 1 ? "" : "s"} on this page
          {mode === "restaurants" ? "" : " · " + (value.matched_dishes ?? rows.length) + " matching dishes total"}
        </small>
      </div>
      <IllustrativeNote />
      {mode !== "dishes" && (
        <div className="grid3">
          {value.restaurants.map((s) => (
            <Link
              key={s.id}
              href={"/restaurants/" + s.id}
              className="card store stack"
              onClick={saveReturn}
            >
              <StoreImage store={s} />
              <div className="row between">
                <h3>{s.name}</h3>
                <b>
                  <Star />
                  {s.rating} <small>catalogue</small>
                </b>
              </div>
              <p>
                {s.cuisine} · {s.city}
              </p>
              <div className="row between">
                <span>{s.is_open ? s.matching_dishes[0].eta.minutes + " min est." : "Closed"}</span>
                <strong>From {money(Math.min(...s.matching_dishes.map((d) => d.price_paise)))}</strong>
              </div>
            </Link>
          ))}
        </div>
      )}
      {mode !== "restaurants" && (
        <div className="dishgrid">
          {shownDishes.map((d) => (
            <Card key={d.dish_id} dish={d} />
          ))}
        </div>
      )}
      {mode === "all" && rows.length > shownDishes.length && onMore && (
        <button className="soft" onClick={onMore}>
          View all {rows.length} dishes on this page
        </button>
      )}
      {move && (
        <div className="row centre">
          <button className="soft" onClick={() => move(offset - limit)} disabled={!offset}>
            Previous
          </button>{" "}
          {Math.floor(offset / limit) + 1} of {Math.ceil(value.total / limit)}
          <button
            className="soft"
            onClick={() => move(offset + limit)}
            disabled={offset + limit >= value.total}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
type MapFilters = Record<string, string>;
function Filters({
  filters,
  set,
  clear,
  menu = false,
}: {
  filters: MapFilters;
  set: (k: string, v: string) => void;
  clear: () => void;
  menu?: boolean;
}) {
  const { profile } = useApp();
  const [more, open] = useState(false);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!more) return;
    const trigger = filterTrigger.current;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") open(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); trigger?.focus(); };
  }, [more]);
  const active = Object.entries(filters).filter(([key, value]) => value && key !== "term" &&
    !(key === "is_open" && value === "true") &&
    !(key === "min_dish_rating" && value === "4" && filters.min_rating === "4"));
  const names: Record<string, string> = {
    min: "From ₹", max: "Under ₹", min_rating: "Restaurant rating", min_dish_rating: "Dish rating",
    max_eta_minutes: "ETA", min_spice_level: "Spicy", pure_veg: "Pure veg restaurant", sort: "Sort",
  };
  const quick = (title: string, selected: boolean, action: () => void) => <button type="button" key={title}
    aria-pressed={selected} onClick={action}>{title}</button>;
  const select = (key: string, title: string, items: Record<string, string>) => (
    <label>
      {title}
      <select value={filters[key] || ""} onChange={(e) => set(key, e.target.value)}>
        <option value="">Any</option>
        {Object.entries(items).map(([v, t]) => (
          <option value={v} key={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  const number = (key: string, name: string, hi: number) => (
    <label>
      {name}
      <input
        type="number"
        min={key.includes("minutes") ? 1 : 0}
        max={hi}
        step={hi === 5 ? 0.1 : 1}
        value={filters[key] || ""}
        onChange={(e) => set(key, e.target.value)}
        placeholder={"Up to " + hi}
      />
    </label>
  );
  return <>
    {more && <button type="button" className="filter-backdrop" aria-label="Close filters" onClick={() => open(false)} />}
    <aside className={"card filters " + (more ? "mobile-open" : "")} onKeyDown={(event) => {
      if (!more || event.key !== "Tab" || window.innerWidth > 900) return;
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)")];
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
    }}>
      <div className="row between">
        <button ref={filterTrigger} type="button" onClick={() => open(!more)} className="row" aria-expanded={more} aria-controls="advanced-filters">
          <SlidersHorizontal />
          Filters {active.length ? `(${active.length})` : ""}
        </button>
        <button
          className="link"
          onClick={clear}
          title="Clear optional filters; saved diet and allergen rules stay active"
        >
          Clear all
        </button>
      </div>
      <small className="filter-note">Saved diet and allergen rules always apply. Clear filters keeps them.</small>
      <div className="chips filter-quick" role="group" aria-label="Quick filters">
        {quick("Under ₹300", filters.max === "300" && !filters.min, () => { set("min", ""); set("max", filters.max === "300" ? "" : "300"); })}
        {quick("₹300–₹500", filters.min === "300" && filters.max === "500", () => { set("min", filters.min === "300" ? "" : "300"); set("max", filters.max === "500" ? "" : "500"); })}
        {quick("Rating 4+", filters.min_rating === "4" && filters.min_dish_rating === "4", () => {
          const next = filters.min_rating === "4" && filters.min_dish_rating === "4" ? "" : "4";
          set("min_rating", next); set("min_dish_rating", next);
        })}
        {quick("Fast delivery", filters.max_eta_minutes === "30", () => set("max_eta_minutes", filters.max_eta_minutes === "30" ? "" : "30"))}
        {!menu && quick("Pure veg restaurants", filters.pure_veg === "true", () => set("pure_veg", filters.pure_veg === "true" ? "" : "true"))}
        {quick("Available", filters.is_open === "true", () => set("is_open", "true"))}
        {quick("Spicy", filters.min_spice_level === "4", () => set("min_spice_level", filters.min_spice_level === "4" ? "" : "4"))}
      </div>
      {!!active.length && <div className="chips active-filters" aria-label="Active filters">{active.map(([key, value]) =>
        <button type="button" key={key} aria-label={`Remove ${names[key] || key} filter`} onClick={() => {
          set(key, ""); if (key === "min_rating" && filters.min_dish_rating === "4" && value === "4") set("min_dish_rating", "");
        }}>{names[key] || label(key)} {value} <X /></button>)}</div>}
      <div id="advanced-filters" className={"stack " + (more ? "expanded" : "")}>
        <label>
          Sort by
          <select value={filters.sort || "relevance"} onChange={(e) => set("sort", e.target.value)}>
            <option value="relevance">Relevance</option>
            <option value="price">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="rating">Highest catalogue rating</option>
            <option value="eta">Fastest arrival</option>
          </select>
        </label>
        {!menu && (
          <>
            {select("city", "City", Object.fromEntries(cities.map((c) => [c, c])))}
            {select(
              "cuisine",
              "Cuisine",
              Object.fromEntries(
                [
                  "Biryani",
                  "Chinese",
                  "Desserts",
                  "Healthy",
                  "North Indian",
                  "Seafood",
                  "South Indian",
                  "Street Food",
                ].map((c) => [c, c]),
              ),
            )}
          </>
        )}
        {select("diet", "Diet", dietNames)}
        {!menu && <label className="row"><input type="checkbox" checked={filters.pure_veg === "true"} onChange={(e) => set("pure_veg", e.target.checked ? "true" : "")} />Pure vegetarian restaurants</label>}
        {select("is_open", "Availability", { true: "Open", false: "Closed" })}
        {number("min", "Min ₹", 9999)}
        {number("max", "Max ₹", 9999)}
        {number(menu ? "min_dish_rating" : "min_rating", "Minimum rating", 5)}
        {number("max_eta_minutes", "Delivery within (min)", 300)}
        {number("max_prep_minutes", "Preparation within (min)", 300)}
        {select("spice_level", "Spice level", {
          "0": "0 · None",
          "1": "1",
          "2": "2",
          "3": "3",
          "4": "4",
          "5": "5 · Hot",
        })}
        <b>Exclude allergens</b>
        {allergens.map((a) => (
          <label className="row" key={a}>
            <input
              type="checkbox"
              checked={profile.allergens.includes(a) || !!filters[a]}
              disabled={profile.allergens.includes(a)}
              onChange={(e) => set(a, e.target.checked ? "yes" : "")}
            />
            {label(a)}
          </label>
        ))}
        <button type="button" className="soft mobile" onClick={() => open(false)}>
          View results
        </button>
      </div>
    </aside>
  </>;
}
function params(f: MapFilters, menu = false) {
  const term = f.term?.trim();
  return {
    ...Object.fromEntries(
      Object.entries(f).filter(
        ([k]) => !allergens.includes(k) && !["min", "max", "term", "field", "mode", "q"].includes(k),
      ),
    ),
    ...(term ? { [menu ? "dish_name" : "q"]: term } : {}),
    max_price_paise: f.max ? Number(f.max) * 100 : undefined,
    min_price_paise: f.min ? Number(f.min) * 100 : undefined,
    allergens: allergens.filter((k) => f[k]),
  };
}
function useFilters() {
  const [filters, change] = useState<MapFilters>({ is_open: "true" });
  const [offset, move] = useState(0);
  function set(key: string, v: string) {
    change((current) => ({ ...current, [key]: v }));
    move(0);
  }
  function clear() {
    change({ is_open: "true" });
    move(0);
  }
  function clearOptional() {
    change((current) => ({ is_open: "true", ...(current.term ? { term: current.term } : {}) }));
    move(0);
  }
  function replace(next: MapFilters) {
    change(next);
    move(0);
  }
  return { filters, set, clear, clearOptional, replace, offset, move };
}
function normalizeMode(value: string | null): SearchMode {
  if (value === "restaurant" || value === "restaurants") return "restaurants";
  if (value === "dishes" || value === "dish") return "dishes";
  return "all";
}
function recentKey(email: string) {
  return "twiggy-recent-searches:" + email.toLowerCase();
}
function readRecent(email: string) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(recentKey(email)) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}
function catalogueSuggestions(value: Results | undefined, term: string) {
  if (!value || !term) return [];
  const query = term.toLowerCase();
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  const add = (item: Suggestion) => {
    if (seen.has(item.key)) return;
    seen.add(item.key);
    out.push(item);
  };
  for (const store of value.restaurants) {
    if (store.name.toLowerCase().includes(query))
      add({
        key: "restaurant:" + store.id,
        kind: "restaurant",
        label: store.name,
        sub: store.cuisine + " · " + store.city,
      });
    if (store.cuisine.toLowerCase().includes(query))
      add({
        key: "cuisine:" + store.cuisine.toLowerCase(),
        kind: "cuisine",
        label: store.cuisine,
        sub: "Cuisine",
      });
    for (const dish of store.matching_dishes) {
      if (dish.name.toLowerCase().includes(query))
        add({
          key: "dish:" + dish.dish_id,
          kind: "dish",
          label: dish.name,
          sub: store.name + " · " + money(dish.price_paise),
        });
    }
  }
  return out.slice(0, 6);
}
export function Find() {
  const { profile, email } = useApp();
  const form = useFilters();
  const { filters: f, set, offset, move } = form;
  const [mode, setMode] = useState<SearchMode>("all");
  const [ready, start] = useState(false);
  const [stable, apply] = useState(f);
  const [focused, setFocused] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [recent, remember] = useState<string[]>([]);
  const [lookup, setLookup] = useState("");
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const term = f.term?.trim() || "";
  const savedStable = stable.term?.trim() || "";
  useEffect(() => {
    remember(readRecent(email));
  }, [email]);
  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    [],
  );
  useEffect(() => {
    const restore = () => {
    const q = new URLSearchParams(location.search);
    const initial: MapFilters = { is_open: "true" };
    for (const key of [
      "min",
      "max",
      "cuisine",
      "restaurant_name",
      "sort",
      "max_eta_minutes",
      "min_spice_level",
      "pure_veg",
      "min_rating",
      "min_dish_rating",
      "max_prep_minutes",
      "spice_level",
      "city",
      "diet",
      "is_open",
    ]) {
      if (q.has(key)) initial[key] = q.get(key)!.slice(0, 100);
    }
    for (const allergen of allergens) if (q.has(allergen)) initial[allergen] = q.get(allergen)!;
    setMode(normalizeMode(q.get("mode")));
    if (q.has("q")) initial.term = q.get("q")!.slice(0, 100);
    if (q.has("term")) initial.term = q.get("term")!.slice(0, 100);
    form.replace(initial);
    apply(initial);
    start(true);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
    // Read URL state on entry and browser navigation without resetting saved safety rules.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const t = setTimeout(() => apply(f), 260);
    return () => clearTimeout(t);
  }, [f]);
  useEffect(() => {
    const t = setTimeout(() => setLookup(term), 250);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => {
    if (!ready) return;
    const url = new URLSearchParams();
    if (term) url.set("q", term);
    if (mode !== "all") url.set("mode", mode);
    for (const key of [
      "city",
      "cuisine",
      "sort",
      "min",
      "max",
      "max_eta_minutes",
      "min_spice_level",
      "pure_veg",
      "min_rating",
      "min_dish_rating",
      "max_prep_minutes",
      "spice_level",
      "diet",
      "is_open",
      "restaurant_name",
    ]) {
      const value = stable[key];
      if (value && !(key === "is_open" && value === "true")) url.set(key, value);
    }
    for (const allergen of allergens) if (stable[allergen]) url.set(allergen, stable[allergen]);
    const next = "/search" + (url.toString() ? "?" + url.toString() : "");
    if (location.pathname + location.search !== next)
      window.history.replaceState(window.history.state, "", next);
  }, [ready, stable, mode, term]);
  const suggestionPath =
    lookup.length >= 2
      ? "restaurants?" + query({ ...params({ ...f, term: lookup }), city: f.city || profile.city, limit: 12, offset: 0 })
      : undefined;
  const suggestionResult = useRead<Results>(suggestionPath);
  const suggestions =
    lookup.length >= 2 && lookup === term ? catalogueSuggestions(suggestionResult.value, lookup) : [];
  const recentOptions: Suggestion[] = recent.map((value) => ({
    key: "recent:" + value.toLowerCase(),
    kind: "restaurant",
    label: value,
    sub: "Recent search",
  }));
  const options = term.length < 2 ? recentOptions : suggestions;
  const panelOpen =
    focused &&
    (term.length < 2
      ? recentOptions.length > 0
      : !!suggestionResult.error || (lookup === term && (!!suggestions.length || !suggestionResult.value)));
  function saveRecent(value: string) {
    const clean = value.trim().slice(0, 100);
    if (!clean) return;
    const next = [clean, ...recent.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    remember(next);
    try {
      localStorage.setItem(recentKey(email), JSON.stringify(next));
    } catch {
      /* Storage can be unavailable in private contexts; search still works. */
    }
  }
  function clearRecent() {
    remember([]);
    try {
      localStorage.removeItem(recentKey(email));
    } catch {
      /* Ignore storage failures. */
    }
  }
  function runSearch(value = term) {
    const clean = value.trim().slice(0, 100);
    const next = { ...f, term: clean };
    apply(next);
    set("term", clean);
    if (clean) saveRecent(clean);
    setFocused(false);
    setCursor(-1);
  }
  function selectOption(option: Suggestion) {
    if (term.length < 2 && option.sub === "Recent search") {
      runSearch(option.label);
      return;
    }
    runSearch(option.label);
  }
  const path = "restaurants?" + query({ ...params(stable), city: stable.city || profile.city, limit: 8, offset });
  return (
    <main className="wrap stack">
      <form className="row between searchcontrols" role="search" onSubmit={(e) => { e.preventDefault(); runSearch(); }}>
        <div className="searchwrap grow">
          <div className="field">
            <Search />
            <input
              type="search"
              value={f.term || ""}
              maxLength={100}
              role="combobox"
              aria-label="Search dishes, restaurants or cuisines"
              aria-autocomplete="list"
              aria-expanded={panelOpen}
              aria-controls="search-suggestions"
              aria-activedescendant={cursor >= 0 && options[cursor] ? "suggestion-" + cursor : undefined}
              placeholder="Search dishes, restaurants or cuisines"
              onFocus={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocused(true);
              }}
              onBlur={() => {
                blurTimer.current = setTimeout(() => setFocused(false), 120);
              }}
              onChange={(e) => {
                set("term", e.target.value);
                setCursor(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (options.length) setCursor((current) => (current + 1) % options.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  if (options.length) setCursor((current) => (current <= 0 ? options.length - 1 : current - 1));
                } else if (e.key === "Enter" && panelOpen && cursor >= 0 && options[cursor]) {
                  e.preventDefault();
                  selectOption(options[cursor]);
                } else if (e.key === "Escape") {
                  setFocused(false);
                  setCursor(-1);
                }
              }}
            />
            {term && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  runSearch("");
                  setFocused(true);
                }}
              >
                <X />
              </button>
            )}
          </div>
          {panelOpen && (
            <div className="suggestions" id="search-suggestions" role="listbox" aria-label="Search suggestions">
              {term.length >= 2 && lookup !== term && (
                <p className="suggestion-empty">Checking the catalogue…</p>
              )}
              {term.length >= 2 && suggestionResult.error && (
                <p className="suggestion-empty">Suggestions are temporarily unavailable. Press Enter to search.</p>
              )}
              {options.map((option, index) => (
                <button
                  type="button"
                  role="option"
                  id={"suggestion-" + index}
                  aria-selected={cursor === index}
                  key={option.key}
                  className="suggestion"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setCursor(index)}
                  onClick={() => selectOption(option)}
                >
                  <span>
                    <b>{option.label}</b>
                    <small>{option.sub}</small>
                  </span>
                  <span className="suggestion-kind">
                    {term.length < 2 && option.sub === "Recent search" ? "Recent" : option.kind}
                  </span>
                </button>
              ))}
              {term.length < 2 && recentOptions.length > 0 && (
                <button type="button" className="link suggestion-clear" onClick={clearRecent}>
                  Clear recent searches
                </button>
              )}
            </div>
          )}
        </div>
        <div className="chips searchmodes" role="group" aria-label="Result view">
          {(
            [
              ["all", "All"],
              ["dishes", "Dishes"],
              ["restaurants", "Restaurants"],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                move(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </form>
      <Rules profile={profile} />
      <div className="lav row">
        <Art id={1} cls="avatar" />
        <div className="grow">
          <b>Your preferences and listed allergen exclusions apply.</b>
          <p>Prices are per dish. Budget Lock checks your entire basket.</p>
        </div>
        <Link className="soft" href="/profile">
          Saved rules
        </Link>
      </div>
      <div className="searchgrid">
        <Filters filters={form.filters} set={form.set} clear={form.clearOptional} />
        <div className="stack">
          <h2>{savedStable ? "Matches for “" + savedStable + "”" : "Explore " + (f.city || profile.city)}</h2>
          {ready && (
            <ResultsGrid
              key={profile.version}
              path={path}
              view={mode}
              move={move}
              offset={offset}
              reset={form.clear}
              query={savedStable}
              onClearOptional={form.clearOptional}
              onMore={() => setMode("dishes")}
              pureVeg={f.pure_veg === "true"}
            />
          )}
        </div>
      </div>
    </main>
  );
}
export function Menu({ id }: { id: string }) {
  const form = useFilters();
  const { filters: f, set } = form;
  const [all, show] = useState(false);
  const [backHref, setBack] = useState("/search");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("search-return");
      if (saved && saved.startsWith("/") && !saved.startsWith("//")) setBack(saved);
    } catch {
      /* Fall back to the search page. */
    }
  }, []);
  const { cart } = useApp();
  const result = useRead<MenuData>(
    "restaurants/" +
      id +
      "/menu?" +
      query({ ...params(f, true), is_open: undefined, limit: 60, include_incompatible: all }),
  );
  const { profile } = useApp();
  const version = useRef(profile.version);
  useEffect(() => { if (version.current !== profile.version) { version.current = profile.version; result.refresh(); } }, [profile.version, result]);
  const r = result.value?.restaurant;
  return (
    <main className="wrap stack">
      {r && (
        <article className="card store stack">
          <StoreImage store={r} />
          <div className="row between">
            <div>
              <Back href={backHref} title="Back to exploration" />
              <Breadcrumbs
                items={[
                  { href: "/home", label: "Home" },
                  { href: backHref, label: "Search" },
                  { label: r.name },
                ]}
              />
              <h1>{r.name}</h1>
              <p>
                {r.cuisine} · {r.city} · {r.open_hours}
              </p>
            </div>
            <span className="soft">
              <Star />
              {r.rating} · {r.is_open ? "Open" : "Closed"}
            </span>
          </div>
          <IllustrativeNote />
        </article>
      )}
      <div className="lav row">
        <Sparkles />
        Need help choosing?{" "}
        <Link href={"/genie?prompt=" + encodeURIComponent("Show menu at " + id)} className="btn end">
          Ask Genie
        </Link>
      </div>
      <div className="searchgrid menu">
        <Filters filters={form.filters} set={form.set} clear={form.clear} menu />
        <div className="stack">
          <div className="field">
            <Search />
            <input
              type="search"
              aria-label="Search within menu"
              placeholder="Search this menu"
              maxLength={100}
              value={f.term || ""}
              onChange={(e) => set("term", e.target.value)}
            />
            {f.term && (
              <button type="button" aria-label="Clear menu search" onClick={() => set("term", "")}>
                <X />
              </button>
            )}
          </div>
          <div className="row between">
            <h2>{f.term?.trim() ? "Matches for “" + f.term.trim() + "”" : "Recommended"}</h2>
            <button className="soft" aria-pressed={all} onClick={() => show(!all)}>
              Show restricted items too
            </button>
          </div>
          {result.error ? (
            <Problem retry={result.refresh}>{result.error}</Problem>
          ) : !result.value ? (
            <Busy />
          ) : !result.value.dishes.length ? (
            <Status retry={form.clear} />
          ) : (
            result.value.dishes.map((d) => (
              <Card key={d.dish_id} dish={{ ...d, restaurant: r?.name, restaurant_id: id }} />
            ))
          )}
        </div>
        <div className="card sticky stack">
          <h3>
            <ShoppingBag /> Your cart
          </h3>
          <BasketSummary cart={cart} />
        </div>
      </div>
      {r && <RestaurantReviews restaurantId={id} catalogueRating={r.rating} />}
    </main>
  );
}
export function Swap({
  restaurant,
  except,
  close,
  old,
}: {
  restaurant?: string;
  except: Dish;
  close: () => void;
  old?: string;
}) {
  const { choose, cart } = useApp();
  const [by, sort] = useState("price");
  const row = cart.items.find((l) => l.dish_id === except.dish_id);
  const spare = cart.remaining_paise;
  const cap = spare != null && row ? Math.floor((spare + row.subtotal_paise) / row.quantity) : undefined;
  const list = useRead<MenuData>(
    restaurant
      ? "restaurants/" +
          restaurant +
          "/menu?" +
          query({
            sort: "price",
            is_open: true,
            limit: 60,
            max_price_paise: cap === undefined ? undefined : Math.max(0, cap),
          })
      : undefined,
  );
  const options = list.value?.dishes.filter(
    (d) =>
      d.dish_id !== except.dish_id &&
      d.eligible &&
      (by === "price" ? d.price_paise < except.price_paise : d.spice_level < except.spice_level),
  );
  if (!restaurant) return null;
  return (
    <div className="lav stack">
      <h3>Compatible alternatives</h3>
      <div className="chips">
        {["price", "spice"].map((k) => (
          <button key={k} aria-pressed={by === k} onClick={() => sort(k)}>
            {k === "price" ? "Cheaper" : "Less spicy"}
          </button>
        ))}
      </div>
      {list.error ? (
        <Problem retry={list.refresh}>{list.error}</Problem>
      ) : !options ? (
        <Busy />
      ) : !options.length ? (
        <p>No exact match. Try a different dish or ask Genie.</p>
      ) : (
        options.slice(0, 4).map((d) => (
          <button
            className="row between white soft"
            key={d.dish_id}
            onClick={() => {
              close();
              choose({ ...d, restaurant_id: restaurant, restaurant: list.value?.restaurant.name }, old);
            }}
          >
            {d.name} · Spice {d.spice_level}/5 · {money(d.price_paise)} <ArrowRight />
          </button>
        ))
      )}
    </div>
  );
}

