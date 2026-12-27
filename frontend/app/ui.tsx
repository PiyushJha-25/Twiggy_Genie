"use client";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChefHat,
  Clock3,
  ConciergeBell,
  Flame,
  House,
  LockKeyhole,
  MapPin,
  Menu,
  Mic,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { api, Cart, Dish, Profile, Store, cities, label, dietNames, money, useRead, message } from "./client";
import {
  ILLUSTRATIVE_COMPACT,
  ILLUSTRATIVE_NOTE,
  ILLUSTRATIVE_SHORT,
  dishArt,
  fallbackArt,
  restaurantArt,
} from "./art";
import { HeaderExtras } from "./header-extra";

export const categories = [
  ["Biryani", 4],
  ["Pizza", 16],
  ["Burgers", 2],
  ["South Indian", 9],
  ["Chinese", 7],
  ["North Indian", 5],
  ["Street Food", 6],
  ["Desserts", 3],
] as const;
export function Art({
  id,
  cls = "",
  alt = "",
  kind,
  illustrative = false,
  eager = false,
}: {
  id: string | number;
  cls?: string;
  alt?: string;
  kind?: "dish" | "restaurant" | "illustration";
  illustrative?: boolean;
  eager?: boolean;
}) {
  const src = typeof id === "number" ? "/art/" + id + ".webp" : id.startsWith("/") ? id : "/art/" + id + ".webp";
  const fallbackKind =
    kind ||
    (src.startsWith("/art/dishes/") ? "dish" : src.startsWith("/art/restaurants/") ? "restaurant" : "illustration");
  const fallback = fallbackArt(fallbackKind);
  const [stage, setStage] = useState<"ok" | "fallback" | "failed">("ok");
  useEffect(() => setStage("ok"), [src]);
  return (
    <span className={"art " + cls}>
      {stage === "failed" ? (
        <span className="art-failed" role={alt ? "img" : undefined} aria-label={alt || undefined}>
          Image unavailable
        </span>
      ) : (
        // Local WebP artwork is already sized and verified against the supplied manifest.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={stage === "ok" ? src : fallback}
          alt={alt}
          width={1200}
          height={900}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setStage((current) => (current === "ok" ? "fallback" : "failed"))}
        />
      )}
      {illustrative && (
        <span className="illus-tag" aria-hidden="true">
          <span className="illus-tag-full">{ILLUSTRATIVE_SHORT}</span>
          <span className="illus-tag-short">{ILLUSTRATIVE_COMPACT}</span>
        </span>
      )}
    </span>
  );
}
export function IllustrativeNote({ text = ILLUSTRATIVE_NOTE }: { text?: string }) {
  return <small className="illus-note">{text}</small>;
}
export function DishImage({
  name,
  cls = "",
  illustrative = true,
  eager = false,
}: {
  name: string;
  cls?: string;
  illustrative?: boolean;
  eager?: boolean;
}) {
  const art = dishArt(name);
  return <Art id={art.src} alt={art.alt} kind="dish" illustrative={illustrative} cls={cls} eager={eager} />;
}
export function StoreImage({
  store,
  cls = "",
  illustrative = true,
  eager = false,
}: {
  store: { id: string; cuisine: string; name?: string };
  cls?: string;
  illustrative?: boolean;
  eager?: boolean;
}) {
  const art = restaurantArt(store);
  return <Art id={art.src} alt={art.alt} kind="restaurant" illustrative={illustrative} cls={cls} eager={eager} />;
}
export function Brand({ home = "/" }: { home?: string }) {
  return (
    <Link className="brand" href={home}>
      <ConciergeBell strokeWidth={2.1} />
      Twiggy Genie
    </Link>
  );
}
export function BrandBar({ signedIn = false, home = "/" }: { signedIn?: boolean; home?: string }) {
  return (
    <header className="bar">
      <div className="wrap row between">
        <Brand home={signedIn ? home : "/"} />
        <Link href={signedIn ? home : "/login"}>
          {signedIn ? "Home" : "Sign in"} <ArrowRight />
        </Link>
      </div>
    </header>
  );
}
export function Busy({ text = "Finding your food…" }: { text?: string }) {
  return (
    <div className="loading" role="status">
      <Art id={11} />
      <b>{text}</b>
      <i />
    </div>
  );
}
export function Problem({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div className="problem" role="alert">
      {children}{" "}
      {retry && (
        <button className="soft" onClick={retry}>
          Refresh
        </button>
      )}
    </div>
  );
}
export function Blank({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="blank">
      <Art id={11} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Sheet({ children, close, title }: { children: ReactNode; close: () => void; title: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
      requestAnimationFrame(() => {
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className="stack">
        <div className="row between">
          <b>{title}</b>
          <button autoFocus aria-label="Close" onClick={close} className="round">
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

export type Action = () => Promise<void>;
export type Pick = Dish & { restaurant_id?: string; restaurant?: string };
export type Mutation = {
  path: string;
  body?: Record<string, unknown>;
  method?: string;
  description: string;
  confirmed?: boolean;
};
export type AppState = {
  profile: Profile;
  cart: Cart;
  email: string;
  signout: () => void;
  refresh: () => Promise<void>;
  choose: (dish: Pick, old?: string) => void;
  mutate: (change: Mutation) => void;
  saving: boolean;
  save: (data: Partial<Profile>, next?: string) => Promise<void>;
  notice: (text: string) => void;
};
export const Scope = createContext<AppState | null>(null);
export function useApp() {
  return useContext(Scope)!;
}
export const count = (cart: Cart) => cart.items.reduce((n, x) => n + x.quantity, 0);
type SavedAddress = { id: string; label: "Home" | "Work" | "Other"; city: string; address: string; selected: boolean };

function LocationPicker() {
  const { profile, cart, refresh } = useApp();
  const [open, show] = useState(false);
  const [query, search] = useState("");
  const [edit, setEdit] = useState<SavedAddress | null>(null);
  const [form, setForm] = useState({ label: "Home", city: profile.city || "Bengaluru", address: "" });
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [geo, setGeo] = useState("");
  const [confirm, setConfirm] = useState<(() => void) | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const addresses = useRead<SavedAddress[]>("addresses");
  const selected = addresses.value?.find((row) => row.selected);
  const address = selected?.address || profile.address;
  const city = selected?.city || profile.city;
  useEffect(() => {
    const openLocation = () => { setForm({label:"Home",city:profile.city || "Bengaluru",address:""}); show(true); };
    window.addEventListener("twiggy:open-location", openLocation);
    return () => window.removeEventListener("twiggy:open-location", openLocation);
  }, [profile.city]);
  function close() { show(false); setConfirm(null); setEdit(null); fail(""); trigger.current?.focus(); }
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  async function change(path: string, body?: object, method = "POST") {
    if (busy) return;
    setBusy(true); fail("");
    try {
      await api(path, body, method);
      await refresh();
      addresses.refresh();
      setEdit(null); setConfirm(null);
    } catch (cause) { fail(message(cause)); }
    finally { setBusy(false); }
  }
  function guarded(city: string, action: () => void) {
    if (city !== profile.city && cart.items.length) setConfirm(() => action);
    else action();
  }
  function locate() {
    if (!navigator.geolocation) { setGeo("Location is unavailable in this browser. Choose a city and enter your address."); return; }
    setGeo("Checking your location…");
    navigator.geolocation.getCurrentPosition(
      () => setGeo("Location detected. Choose the correct city and enter your address below. Coordinates cannot identify a street address here."),
      (cause) => setGeo(cause.code === 1 ? "Location permission denied. Choose a city and address manually." : "Location unavailable. Choose a city and address manually."),
      { timeout: 8000 });
  }
  return <>
    <button ref={trigger} type="button" className="where location-trigger" aria-haspopup="dialog"
      aria-expanded={open} onClick={() => window.dispatchEvent(new Event("twiggy:open-location"))}>
      <MapPin /><span className="location-text">Deliver to <b>{selected?.label || "Home"} · {address || "Choose address"}</b><small>{city || "Choose city"}</small></span><ChevronDown />
    </button>
    {open && createPortal(<div className="location-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={panel} tabIndex={-1} className="location-panel card stack" role="dialog" aria-modal="true" aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const focusable = [...(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, textarea") || [])];
          if (!focusable.length) { event.preventDefault(); return; }
          const active = document.activeElement;
          const inside = !!active && !!panel.current?.contains(active);
          if (event.shiftKey && (active === focusable[0] || active === panel.current || !inside)) { event.preventDefault(); focusable.at(-1)?.focus(); }
          else if (!event.shiftKey && (active === focusable.at(-1) || !inside)) { event.preventDefault(); focusable[0].focus(); }
        }}>
        <div className="row between"><h2 id={titleId}>Delivery location</h2><button type="button" className="round" aria-label="Close location" onClick={close}><X /></button></div>
        <button className="soft" onClick={locate} type="button"><MapPin /> Use current location</button>
        {geo && <small role="status">{geo}</small>}
        {addresses.error && <Problem retry={addresses.refresh}>{addresses.error}</Problem>}
        {!addresses.value && !addresses.error && <Busy text="Loading saved addresses…" />}
        {addresses.value && <div className="stack">
          <b>Saved addresses</b>
          {!addresses.value.length && <p>No saved addresses yet. Add one below.</p>}
          {addresses.value.map((row) => <div className={"saved-address " + (row.selected ? "selected" : "")} key={row.id}>
            <button type="button" disabled={busy} aria-current={row.selected ? "location" : undefined}
              onClick={() => guarded(row.city, () => void change("addresses/" + row.id + "/select", {confirm_cart: row.city !== profile.city}))}>
              <b>{row.label}{row.selected ? " · Selected" : ""}</b><span>{row.address}</span><small>{row.city}</small>
            </button>
            <div className="row"><button type="button" className="link" onClick={() => {setEdit(row);setForm({label:row.label,city:row.city,address:row.address});}}>Edit</button>
              <button type="button" className="link" disabled={busy} onClick={() => {
                if (row.selected && cart.items.length && addresses.value?.length === 1) { fail("Choose another delivery address before deleting this one while your cart has items."); return; }
                void change("addresses/" + row.id, undefined, "DELETE");
              }}>Delete</button></div>
          </div>)}
        </div>}
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const body = {label:form.label,city:form.city,address:form.address};
          const path = edit ? "addresses/" + edit.id : "addresses";
          guarded(edit?.selected ? form.city : profile.city, () => void change(path, {...body,confirm_cart:true}, edit ? "PATCH" : "POST"));
        }}>
          <b>{edit ? "Edit address" : "Add address"}</b>
          <label>Label<select value={form.label} onChange={(event) => setForm({...form,label:event.target.value})}>
            {["Home","Work","Other"].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Search city<input aria-label="Search supported cities" value={query} onChange={(event) => search(event.target.value)} placeholder="Search six cities" /></label>
          <div className="location-cities" role="group" aria-label="Supported cities">{cities.filter((value) => value.toLowerCase().includes(query.toLowerCase())).map((value) =>
            <button type="button" className={form.city === value ? "selected" : ""} aria-pressed={form.city === value}
              key={value} onClick={() => setForm({...form,city:value})}>{value}</button>)}</div>
          <label>Street address<textarea required minLength={1} maxLength={500} value={form.address}
            onChange={(event) => setForm({...form,address:event.target.value})} placeholder="Flat, building, street and landmark" /></label>
          <button className="btn" type="submit" disabled={busy || !form.address.trim()}>{busy ? "Saving…" : edit ? "Save address" : "Add address"}</button>
          {edit && <button className="soft" type="button" onClick={() => setEdit(null)}>Cancel edit</button>}
        </form>
        {confirm && <div className="lav stack" role="alertdialog" aria-label="Change delivery city">
          <b>Change delivery city?</b><p>Your cart will stay intact. Items may need editing before checkout in the new city.</p>
          <div className="row"><button type="button" className="btn" onClick={() => {const next = confirm;setConfirm(null);next();}}>Change city</button>
            <button type="button" className="soft" onClick={() => setConfirm(null)}>Keep current city</button></div>
        </div>}
        {error && <Problem>{error}</Problem>}
      </div>
    </div>, document.body)}
  </>;
}
function Tip({ children }: { children: ReactNode }) {
  return (
    <span className="tip" role="tooltip">
      {children}
    </span>
  );
}
export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((item, index) => (
        <span key={item.label + index}>
          {index > 0 && <ChevronRight aria-hidden="true" />}
          {item.href ? (
            <Link href={item.href}>{item.label}</Link>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
export function useLeaveGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (
        url.origin !== location.origin ||
        (url.pathname === location.pathname && url.search === location.search && url.hash === location.hash)
      )
        return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [active, message]);
}
export function useUnloadGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [active, message]);
}
export function Nav({ compact = false }: { compact?: boolean }) {
  const { cart } = useApp();
  const path = usePathname();
  const [open, toggle] = useState(false);
  const [cartOpen, showCart] = useState(false);
  const store = useRead<Store>(cart.restaurant_id ? "restaurants/" + cart.restaurant_id : undefined);
  return (<>
    <header className="bar">
      <div className="wrap row">
        <Brand home="/home" />
        <LocationPicker />
        {!compact && (
          <>
            <form className="searchbar" action="/search">
              <Search />
              <input
                type="search"
                placeholder="Search for dishes, restaurants or cuisines"
                name="q"
                aria-label="Search for food"
                maxLength={95}
              />
            </form>
          </>
        )}
        <div className="row end">
          {!compact && <Link className={"icon header-search " + (path === "/search" ? "active" : "")}
            href="/search" aria-label="Search food" aria-current={path === "/search" ? "page" : undefined}>
            <Search /><Tip>Search</Tip>
          </Link>}
          <Link className="btn ask" href="/genie">
            <Sparkles />
            Ask Genie
          </Link>
          <Link className={"icon " + (path === "/home" ? "active" : "")} href="/home" aria-label="Home" aria-current={path === "/home" ? "page" : undefined}>
            <House />
            <Tip>Home</Tip>
          </Link>
          <Link className={"icon " + (path.startsWith("/squad") ? "active" : "")} href="/squad" aria-label="Genie Squad" aria-current={path.startsWith("/squad") ? "page" : undefined}>
            <Users />
            <Tip>Genie Squad</Tip>
          </Link>
          <Link className={"icon orders-link " + (path.startsWith("/orders") ? "active" : "")} href="/orders" aria-label="My Orders" aria-current={path.startsWith("/orders") ? "page" : undefined}>
            <ReceiptText />
            <Tip>My Orders</Tip>
          </Link>
          <div className="cart-popover-wrap" onMouseEnter={() => showCart(true)} onMouseLeave={() => showCart(false)}
            onKeyDown={(event) => { if (event.key === "Escape") showCart(false); }}>
            <button type="button" className={"icon cart-trigger " + (path === "/cart" ? "active" : "")}
              aria-expanded={cartOpen} aria-controls="header-cart-preview"
              aria-label={"Cart preview, " + count(cart) + " portions, " + money(cart.total_paise)}
              onClick={() => showCart(!cartOpen)}>
              <ShoppingBag /><sup>{count(cart)}</sup><span className="cart-trigger-total">{money(cart.total_paise)}</span>
              <Tip>Cart preview</Tip>
            </button>
            {cartOpen && <div id="header-cart-preview" className="cart-popover card stack">
              <div className="row between"><b>Your cart</b><button className="link" onClick={() => showCart(false)} aria-label="Close cart preview"><X /></button></div>
              {cart.items.length ? <>
                <small>{store.value?.name || cart.restaurant_id}</small>
                <div className="cart-popover-items">{cart.items.map(line => <div className="row mini" key={line.dish_id}>
                  <DishImage name={line.name} cls="thumb" /><span className="grow">{line.name}<small>{line.quantity} × {money(line.price_paise)}</small></span>
                  <b>{money(line.subtotal_paise)}</b>
                </div>)}</div>
                <div className="row between"><b>Subtotal</b><strong>{money(cart.total_paise)}</strong></div>
              </> : <p>Your cart is waiting for a meal.</p>}
              <Link className="btn" href="/cart" onClick={() => showCart(false)}>View Cart</Link>
            </div>}
          </div>
          <HeaderExtras />
          <button
            aria-label="Navigation"
            aria-expanded={open}
            className="mobile"
            onClick={() => toggle(!open)}
          >
            <Menu />
            <Tip>Navigation</Tip>
          </button>
        </div>
      </div>
      {open && (
        <Sheet title="Menu" close={() => toggle(false)}>
          {[
            ["/home", "Home"],
            ["/search", "Explore food"],
            ["/genie", "Ask Genie"],
            ["/squad", "Genie Squad"],
            ["/cart", "Your Cart"],
            ["/orders", "My Orders"],
            ["/profile", "My Profile"],
            ["/settings/assistants", "AI assistants"],
          ].map(([href, t]) => (
            <Link onClick={() => toggle(false)} className="soft" href={href} key={href}
              aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>
              {t}
            </Link>
          ))}
        </Sheet>
      )}
    </header>
    {!compact && <nav className="mobile-bottom-nav" aria-label="Primary navigation">
      {[
        ["/home", "Home", <House key="home" />],
        ["/search", "Search", <Search key="search" />],
        ["/genie", "Genie", <Sparkles key="genie" />],
        ["/orders", "Orders", <ReceiptText key="orders" />],
        ["/profile", "Profile", <Users key="profile" />],
      ].map(([href, title, icon]) => <Link key={href as string} href={href as string}
        className={path === href || path.startsWith(href + "/") ? "active" : ""}
        aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>
        {icon}<span>{title}</span></Link>)}
    </nav>}
  </>);
}

export function Back({ href = "/home", title = "Back" }: { href?: string; title?: string }) {
  return (
    <Link className="back" href={href}>
      <ChevronLeft />
      {title}
    </Link>
  );
}
export function Prompt({
  onSend,
  initial = "",
  disabled = false,
  busy = false,
  voice,
}: {
  onSend: (s: string) => void;
  initial?: string;
  disabled?: boolean;
  busy?: boolean;
  voice?: () => void;
}) {
  const [value, set] = useState(initial);
  return (
    <form
      className="prompt row"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && value.trim()) {
          onSend(value.trim());
          set("");
        }
      }}
    >
      <Sparkles />
      <input
        aria-label="Message Genie"
        placeholder="Something spicy under ₹300…"
        value={value}
        disabled={disabled}
        onChange={(e) => set(e.target.value)}
        maxLength={1000}
      />
      {voice && (
        <button type="button" aria-label="Voice and Hinglish" onClick={voice}>
          <Mic />
        </button>
      )}
      <button
        className="round"
        aria-label={busy ? "Sending request" : "Send request"}
        aria-busy={busy || undefined}
        disabled={disabled}
      >
        {busy ? <span className="spinner" aria-hidden="true" /> : voice ? <ArrowUp /> : <ArrowRight />}
      </button>
    </form>
  );
}
export function Budget({ cart }: { cart: Cart }) {
  const remaining = cart.remaining_paise;
  return (
    <div className="budget stack">
      <div className="row between">
        <span>
          <LockKeyhole /> Budget Lock
        </span>
        <strong>{cart.budget_paise ? money(cart.budget_paise) : "Unset"}</strong>
      </div>
      <meter value={Math.min(100, cart.usage_percent || 0)} max={100} aria-label="Budget used" />
      <div className="row between">
        <span>Cart {money(cart.total_paise)}</span>
        <b>
          {remaining == null
            ? "Set budget"
            : money(Math.abs(remaining)) + (remaining < 0 ? " over" : " left")}
        </b>
      </div>
    </div>
  );
}
export function Quantity({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <span className="quantity">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(value - 1)}
        aria-label={value === 1 ? "Remove dish" : "Decrease quantity"}
      >
        {value === 1 ? <Trash2 /> : <Minus />}
      </button>
      <b>{value}</b>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled || value >= 50}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </button>
    </span>
  );
}
export function Safety({ dish }: { dish: Dish }) {
  const labels = [...new Set([...dish.listed_allergens, ...dish.inferred_allergens])];
  return (
    <>
      <div className="chips">
        <span className="green">{dish.jain_friendly ? "Jain friendly" : label(dish.veg_type)}</span>
        <span>
          <Flame />
          Spice {dish.spice_level}/5
        </span>
        <span>
          <Clock3 />
          {dish.eta.minutes} min est.
        </span>
      </div>
      <p>
        Listed or inferred allergens: <b>{labels.map(label).join(", ") || "None recorded"}</b>. Confirm
        ingredients and cross-contact with the restaurant.
      </p>
    </>
  );
}

export function Card({
  dish,
  position,
  select,
  swap,
  reason,
  reasonChips,
  readOnly = false,
}: {
  dish: Pick;
  position?: number;
  select?: () => void;
  swap?: () => void;
  reason?: string;
  reasonChips?: string[];
  readOnly?: boolean;
}) {
  const { choose, mutate, cart, saving } = useApp();
  const [why, explain] = useState(false);
  const whyId = useId();
  const detail = () => choose(dish);
  const blocked = !dish.eligible;
  const inCart = !readOnly && !select && !swap && cart.items.find((line) => line.dish_id === dish.dish_id);
  return (
    <article className="card meal">
      <button type="button" className="picture" onClick={detail} aria-label={"View " + dish.name}>
        <DishImage name={dish.name} />
        {position && <b>{position}</b>}
      </button>
      <div className="mealbody stack">
        <div className="row between meta">
          <span className="truncate">{dish.restaurant || label(dish.veg_type)}</span>
          <span>
            <Star />
            {dish.rating} · {dish.eta.minutes} min
          </span>
        </div>
        <div className="row between">
          <button type="button" className="dishname" onClick={detail}>
            {dish.name}
          </button>
          <strong>{money(dish.price_paise)}</strong>
        </div>
        <div className="chips">
          <span>
            <Flame />
            Spice {dish.spice_level}/5
          </span>
          <span className={blocked ? "bad" : "green"}>
            {blocked ? "Restricted" : dish.jain_friendly ? "Jain" : label(dish.veg_type)}
          </span>
        </div>
        {reasonChips?.length ? <div className="chips pickchips" aria-label="Why this meal">
          {reasonChips.slice(0, 3).map((chip) => <span key={chip}>{chip}</span>)}
        </div> : reason && <p className="pickreason">{reason}</p>}
        {why && (
          <div className="why" id={whyId}>
            {reason && <p>{reason}</p>}
            <Safety dish={dish} />
            {cart.remaining_paise != null && (
              <p>
                {cart.remaining_paise - dish.price_paise >= 0
                  ? `After one portion: ${money(cart.remaining_paise - dish.price_paise)} left on this budget, before any restaurant switch.`
                  : `After one portion: ${money(dish.price_paise - cart.remaining_paise)} over this budget, before any restaurant switch.`}
              </p>
            )}
          </div>
        )}
        <div className="row between foot">
          <button type="button" className="link" aria-expanded={why} aria-controls={why ? whyId : undefined} onClick={() => explain(!why)}>
            Why this meal?
          </button>
          {swap && (
            <button type="button" onClick={swap} className="link">
              Swap
            </button>
          )}
          {!readOnly && (inCart && !blocked ? <Quantity value={inCart.quantity} disabled={saving} onChange={(quantity) =>
            mutate({path:"cart/items/" + dish.dish_id, method: quantity ? "PATCH" : "DELETE",
              body: quantity ? {quantity, cart_version:cart.version} : undefined,
              description: quantity ? "Change " + dish.name + " to " + quantity + " portions" : "Remove " + dish.name + "?"})} /> :
          <button type="button" className="btn small" disabled={saving} onClick={blocked ? detail : select || detail}>
            {blocked ? "Review" : select ? "Choose" : "Add"}
            {!blocked && <Plus />}
          </button>)}
        </div>
      </div>
    </article>
  );
}
export function Status({
  title = "No matches",
  error,
  retry,
}: {
  title?: string;
  error?: string;
  retry: () => void;
}) {
  return error ? (
    <Problem retry={retry}>{error}</Problem>
  ) : (
    <Blank title={title}>
      <p>Try another cuisine or delivery time. Your safety preferences still apply.</p>
      <button className="btn" onClick={retry}>
        Clear filters
      </button>
    </Blank>
  );
}
export function Rules({ profile }: { profile: Profile }) {
  return (
    <div className="chips">
      {profile.diet && (
        <span className="green">
          <Check />
          {dietNames[profile.diet]}
        </span>
      )}
      {profile.allergens.map((a) => (
        <span key={a}>
          <ShieldCheck />
          Avoiding {label(a)}
        </span>
      ))}
      {profile.budget && (
        <span>
          <LockKeyhole />₹{profile.budget} Budget Lock
        </span>
      )}
    </div>
  );
}
export function EmptyCart() {
  return (
    <Blank title="Your cart is waiting">
      <p>Find the right dish and bring it here.</p>
      <Link className="btn" href="/home">
        <House />
        Explore food
      </Link>
    </Blank>
  );
}
export function Countdown({ end, expire }: { end: number; expire?: () => void }) {
  const [left, set] = useState(() => Math.max(0, Math.ceil((end - Date.now()) / 1000)));
  useEffect(() => {
    const tick = () => {
      const next = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      set(next);
      if (!next) expire?.();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [end, expire]);
  return (
    <span>
      {left
        ? "Valid for " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")
        : "Review expired"}
    </span>
  );
}
export function Mark() {
  return <ChefHat />;
}

