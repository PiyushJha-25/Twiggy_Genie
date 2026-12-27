"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import { api, Cart, Profile, Failure, message, money } from "./client";
import { Art, DishImage, Back, Busy, IllustrativeNote, Mutation, Nav, Pick, Problem, Quantity, Safety, Scope, Sheet, useApp, count } from "./ui";
import { Welcome, Explore, Menu, Swap } from "./discover";
import { Account, Login, Setup } from "./account";
import { Basket, Checkout, Orders, StatusPage, lines } from "./purchase";
import { Conversation } from "./conversation";
import { SquadJoin, SquadList, SquadRoom } from "./squad";

type Review = {
  kind: "budget" | "switch" | "blocked" | "remove";
  change: Mutation;
  reason: string;
  fields: Failure["details"];
};
type Session = { profile: Profile; cart: Cart; email: string };
async function loadSession(): Promise<Session> {
  const account = await api<{ email: string }>("auth/me");
  const [profile, cart] = await Promise.all([api<Profile>("profile"), api<Cart>("cart")]);
  return { profile, cart, email: account.email };
}
export default function Site() {
  const path = usePathname(),
    router = useRouter();
  const [state, set] = useState<Session>(),
    [loading, setLoading] = useState(true),
    [failure, failed] = useState(""),
    [note, notice] = useState("");
  const [saving, lock] = useState(false),
    [selected, select] = useState<{ dish: Pick; old?: string }>(),
    [review, ask] = useState<Review>(),
    [dismissedCart, dismissCart] = useState("");
  const active = useRef(false),
    generation = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++generation.current;
    const data = await loadSession();
    if (n === generation.current) {
      set(data);
      failed("");
      if (location.hash)
        requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    }
  }, []);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const publicPage = path === "/" || path === "/login" || path === "/signup";
  useEffect(() => {
    if (publicPage) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    refresh()
      .catch((e) => {
        if (live) failed(message(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      invalidate();
    };
  }, [path, refresh, publicPage, invalidate]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => notice(""), 5000);
    return () => clearTimeout(t);
  }, [note]);
  function navigate(next: string) {
    router.push(next);
  }
  const signout = async () => {
    try {
      await api("auth/logout", {});
      sessionStorage.removeItem("meal-draft");
      sessionStorage.removeItem("browse-food");
      location.replace("/");
    } catch (e) {
      notice(message(e));
    }
  };
  async function save(data: Partial<Profile>, next?: string) {
    if (active.current) return;
    active.current = true;
    lock(true);
    try {
      await api("profile", data, "PATCH");
      await refresh();
      if (next) navigate(next);
      else notice("Preferences saved. Your cart has been checked again.");
    } finally {
      active.current = false;
      lock(false);
    }
  }
  async function alternative(option: NonNullable<Failure["details"]["alternatives"]>[number]) {
    if (!state || active.current) return;
    const current = state.cart.items.find((row) => row.dish_id === (option.instead_of || option.dish_id));
    if (option.quantity && current) {
      ask({
        kind: "remove",
        reason: "Review this smaller quantity before updating the basket.",
        change: {
          path: "cart/items/" + current.dish_id,
          method: "PATCH",
          body: { quantity: option.quantity, cart_version: state.cart.version },
          description: current.name + " ? " + option.quantity,
        },
        fields: {},
      });
      return;
    }
    if (!option.restaurant_id) {
      ask(undefined);
      navigate("/cart");
      return;
    }
    active.current = true;
    lock(true);
    try {
      const menu = await api<{ restaurant: { name: string }; dishes: Pick[] }>(
        "restaurants/" + option.restaurant_id + "/menu?limit=100",
      );
      const row = menu.dishes.find((x) => x.dish_id === option.dish_id);
      if (!row) throw new Failure("This alternative is no longer available. Review the current menu.");
      ask(undefined);
      select({
        dish: { ...row, restaurant: menu.restaurant.name, restaurant_id: option.restaurant_id },
        old: current?.dish_id,
      });
    } catch (e) {
      ask(undefined);
      notice(message(e));
    } finally {
      lock(false);
      active.current = false;
    }
  }
  async function write(change: Mutation) {
    if (active.current || !state) return;
    const { path: uri, body, method, description } = change;
    active.current = true;
    lock(true);
    ask(undefined);
    select(undefined);
    try {
      const cart = await api<Cart>(uri, body, method);
      generation.current++;
      set({ ...state, cart });
      if (uri.endsWith("/reorder") || uri === "cart/replace") navigate("/cart");
      const added = uri === "cart/items" && body?.dish_id
        ? cart.items.find((line) => line.dish_id === body.dish_id) : undefined;
      notice(added ? "Cart updated · Added " + added.name : cart.items.length
        ? "Cart updated · " + money(cart.total_paise) : "Your cart is empty.");
    } catch (e) {
      if (e instanceof Failure && e.code === "CART_REPLACEMENT_REQUIRED") {
        ask({
          kind: "switch",
          reason: "Only one restaurant can serve a cart.",
          fields: e.details,
          change: { ...change, body: { ...body, approve_switch: true } },
        });
      } else if (e instanceof Failure && e.code === "BUDGET_EXCEEDED" && e.details.budget_approval) {
        ask({
          kind: "budget",
          reason: e.message,
          fields: e.details,
          change: { ...change, body: { ...body, budget_approval: e.details.budget_approval } },
        });
      } else {
        ask({
          kind: "blocked",
          reason: message(e),
          fields: e instanceof Failure ? e.details : {},
          change: { path: uri, description },
        });
        await refresh().catch(() => notice("Check your connection and refresh before another edit."));
      }
    } finally {
      lock(false);
      active.current = false;
    }
  }
  function mutate(change: Mutation) {
    if (active.current) return;
    if (change.method === "DELETE" || (change.path.endsWith("/reorder") && !change.confirmed)) {
      ask({
        change,
        kind: "remove",
        fields: {},
        reason:
          change.method === "DELETE"
            ? "Review this removal."
            : "Recheck menu prices and replace the current basket with this order?",
      });
      return;
    }
    void write(change);
  }
  if (path === "/") return <Welcome />;
  if (publicPage) return <Login signup={path === "/signup"} />;
  if (loading) return <Busy text="Opening your kitchen…" />;
  if (!state || failure)
    return (
      <main id="main-content" tabIndex={-1} className="narrow">
        <Problem retry={() => location.reload()}>{failure || "Sign in to continue."}</Problem>
        <Back href="/login" title="Sign in" />
      </main>
    );
  const { profile, cart } = state;
  const [, route, id, step] = path.split("/");
  const cartKey =
    cart.items
      .map((item) => `${item.dish_id}:${item.quantity}:${item.price_paise}:${item.subtotal_paise}`)
      .join("|") + `:${cart.version}`;
  const showCartBar =
    cart.items.length > 0 &&
    (route === "home" || route === "search" || route === "restaurants") &&
    dismissedCart !== cartKey;
  const choose = (dish: Pick, old?: string) => select({ dish, old });
  const incomplete = !profile.city ? "location" : !profile.diet ? "diet" : !profile.budget ? "safety" : "";
  const account = route === "settings" || route === "profile";
  const screen =
    route === "onboarding" ? (
      <Setup step={id} />
    ) : account ? (
      <Account assistant={route === "settings"} />
    ) : incomplete ? (
      <main id="main-content" tabIndex={-1} className="narrow card stack">
        <Art id={14} cls="mascot" />
        <h1>Finish setting up</h1>
        <p>Save your location, diet and spending limit first.</p>
        <Link className="btn" href={"/onboarding/" + incomplete}>
          Continue setup
        </Link>
      </main>
    ) : route === "home" || route === "search" ? (
      <Explore home={route === "home"} />
    ) : route === "restaurants" && /^R\d{3}$/.test(id) ? (
      <Menu id={id} />
    ) : route === "genie" ? (
      <Conversation />
    ) : route === "squad" ? (
      id === "join" ? (
        <SquadJoin />
      ) : id && /^[0-9a-f-]{36}$/.test(id) ? (
        <SquadRoom id={id} />
      ) : (
        <SquadList />
      )
    ) : route === "cart" ? (
      <Basket />
    ) : route === "checkout" ? (
      <Checkout />
    ) : route === "orders" ? (
      id && /^[0-9a-f-]{36}$/.test(id) ? (
        <StatusPage id={id} success={step === "success"} />
      ) : (
        <Orders />
      )
    ) : (
      <main id="main-content" tabIndex={-1} className="narrow">
        <h1>Page unavailable</h1>
        <Back />
      </main>
    );
  return (
    <Scope.Provider value={{ ...state, saving, save, refresh, signout, notice, choose, mutate }}>
      {route !== "genie" && route !== "onboarding" && <Nav compact={route === "checkout"} />}
      {note && <div className="toast row between" role="status">
        <span>{note}</span>
        {note.includes("Added ") && <Link href="/cart" onClick={() => notice("")}>View Cart</Link>}
        <button type="button" onClick={() => notice("")} aria-label="Dismiss notification"><span aria-hidden="true">×</span></button>
      </div>}
      {incomplete && account && (
        <Link className="btn" href={"/onboarding/" + incomplete}>
          Finish setup
        </Link>
      )}
      {showCartBar ? <div className="cart-bar-content">{screen}</div> : screen}
      {showCartBar && (
        <div className="cart-bar" role="complementary" aria-label="Current cart">
          <div className="wrap row between">
            <span><b>{count(cart)} {count(cart) === 1 ? "item" : "items"} · {money(cart.total_paise)}</b>
              <small>{cart.remaining_paise == null ? "Budget Lock off" : cart.remaining_paise >= 0
                ? money(cart.remaining_paise) + " left in Budget Lock" : money(-cart.remaining_paise) + " over Budget Lock"}</small></span>
            <div className="cart-bar-actions">
              <Link className="btn lime" href="/cart">View Cart</Link>
              <button
                type="button"
                className="cart-bar-close"
                aria-label="Dismiss cart bar"
                onClick={() => dismissCart(cartKey)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
      {selected && <DishSheet {...selected} close={() => select(undefined)} />}
      {review && (
        <Sheet
          close={() => ask(undefined)}
          title={
            review.kind === "budget"
              ? "Budget Lock"
              : review.kind === "switch"
                ? "Change restaurant?"
                : "Review cart edit"
          }
        >
          <h2>
            {review.kind === "budget"
              ? "Over by " + money(review.fields.excess_paise || 0)
              : review.kind === "blocked"
                ? "We couldn’t make that edit"
                : review.change.description}
          </h2>
          {review.kind === "budget" && (
            <>
              <b>{review.change.description}</b>
              <div className="budget">
                <p>
                  Limit {money(review.fields.budget_paise || 0)} · proposed total{" "}
                  {money(review.fields.proposed_total_paise || 0)}
                </p>
                Only this basket can exceed your limit. Checkout needs separate approval.
              </div>
            </>
          )}
          {review.kind === "switch" && (
            <>
              <p>{review.reason} Your current items will be removed.</p>
              {lines(cart.items)}
            </>
          )}
          {review.kind === "blocked" && <Problem>{review.reason}</Problem>}
          {review.kind === "remove" && <p>{review.reason}</p>}
          {review.fields.alternatives?.map((x) => (
            <button className="soft" key={x.dish_id} onClick={() => alternative(x)}>
              {x.name || "Try " + x.quantity + (x.quantity === 1 ? " portion" : " portions")} · Review alternatives
            </button>
          ))}
          {review.kind !== "blocked" && (
            <button className="btn" disabled={saving} onClick={() => write(review.change)}>
              {review.kind === "budget"
                ? "Approve " + money(review.fields.proposed_total_paise || 0) + " just this once"
                : review.kind === "switch"
                  ? "Replace my cart"
                  : "Confirm edit"}
            </button>
          )}
          <button className="soft" onClick={() => ask(undefined)}>
            Keep my cart
          </button>
          <Link href="/cart" className="link" onClick={() => ask(undefined)}>
            Edit quantities or swap
          </Link>
        </Sheet>
      )}
    </Scope.Provider>
  );
}

function DishSheet({ dish: d, old, close }: { dish: Pick; old?: string; close: () => void }) {
  const { cart, mutate, saving } = useApp();
  const [quantity, change] = useState(cart.items.find((l) => l.dish_id === old)?.quantity || 1);
  const blocked = !d.eligible;
  const why =
    d.conflicts.map((x) => x.replaceAll("_", " ").toLowerCase()).join(", ") ||
    (!d.available ? "Restaurant closed" : "Outside your delivery city");
  return (
    <Sheet title={blocked ? "Review your restrictions" : d.restaurant || "Dish details"} close={close}>
      <DishImage name={d.name} cls="detailphoto" />
      <IllustrativeNote />
      <div className="row between">
        <h2>{d.name}</h2>
        <strong>{money(d.price_paise)}</strong>
      </div>
      {blocked && <Problem>{why}. This item can’t be added with your current settings.</Problem>}
      <Safety dish={d} />
      <div className="lav stack">
        <b>Why this meal?</b>
        <p>
          {d.compatible ? "Matches your saved food rules." : "Review dietary conflicts before choosing."}{" "}
          Rated {d.rating}/5 · {d.eta.prep_minutes} min prep + {d.eta.travel_minutes} min travel.
        </p>
        {cart.remaining_paise != null && (
          <p>
            {cart.budget_paise != null && (
              <>
                {money(d.price_paise)} for this dish alone is{" "}
                {d.price_paise <= cart.budget_paise ? "within" : "above"} your{" "}
                {money(cart.budget_paise)} Budget Lock.{" "}
              </>
            )}
            {cart.remaining_paise >= 0
              ? `Your cart has ${money(cart.remaining_paise)} remaining; adding ${quantity} (${money(
                  d.price_paise * quantity,
                )}) is checked against that balance and may need approval.`
              : `Your cart is ${money(-cart.remaining_paise)} over your Budget Lock; adding ${quantity} (${money(
                  d.price_paise * quantity,
                )}) needs separate approval.`}
          </p>
        )}
      </div>
      {blocked ? (
        <>
          <Swap restaurant={d.restaurant_id} except={d} close={close} />
          <Link className="btn" href="/search" onClick={close}>
            Find eligible alternatives
          </Link>
        </>
      ) : (
        <div className="row">
          <Quantity value={quantity} onChange={(v) => (v ? change(v) : close())} />
          <button
            className="btn grow"
            disabled={saving}
            onClick={() =>
              mutate({
                path: old ? "cart/replace" : "cart/items",
                body: {
                  dish_id: d.dish_id,
                  quantity,
                  cart_version: cart.version,
                  ...(old ? { old_dish_id: old } : {}),
                },
                description: (old ? "Swap to " : "Add ") + quantity + " × " + d.name,
              })
            }
          >
            {old ? "Swap" : "Add to cart"} · {money(d.price_paise * quantity)}
          </button>
        </div>
      )}
    </Sheet>
  );
}

