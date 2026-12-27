"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { ArrowRight, Check, Clock, MapPin, RotateCcw, Search, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import {
  api,
  Cart,
  Failure,
  Line,
  Order,
  Preview,
  ReorderPreview,
  Store,
  dietNames,
  label,
  message,
  money,
  query,
  useRead,
} from "./client";
import {
  Blank,
  Art,
  Back,
  Breadcrumbs,
  Busy,
  Budget,
  EmptyCart,
  Problem,
  Sheet,
  Quantity,
  Countdown,
  count,
  DishImage,
  StoreImage,
  useApp,
  useLeaveGuard,
  useUnloadGuard,
} from "./ui";
import { Swap } from "./discover";
import { FeedbackAction } from "./feedback";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const statusLabel = (status: string) =>
  status === "OUT_FOR_DELIVERY" ? "Out for delivery" : label(status);
const when = (at?: string) => {
  if (!at) return "Time unavailable";
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
};
const shortWhen = (at?: string) => {
  if (!at) return "";
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
};
const checkoutErrors: Record<string, string> = {
  ADDRESS_REQUIRED: "Add a valid saved delivery address before checkout.",
  PROFILE_INCOMPLETE: "Add your diet and Budget Lock before checkout.",
  CONFIRMATION_EXPIRED: "This approval expired. Review the latest total and create a new preview.",
  STALE_CONFIRMATION: "Prices, availability, address or preferences changed. Review the latest order again.",
  CONFIRMATION_USED: "This approval was already used. Check your orders before starting another checkout.",
  INVALID_CONFIRMATION: "This approval is no longer valid. Create a fresh preview.",
  RESTAURANT_CLOSED: "This restaurant is currently closed. Edit your cart or choose another open restaurant.",
  DELIVERY_CITY_MISMATCH: "This restaurant does not deliver to your saved city. Check your delivery address or cart.",
  DIET_CONFLICT: "A dish conflicts with your saved diet. Review your cart and preferences.",
  ALLERGEN_CONFLICT: "A dish conflicts with your saved allergen exclusions. Review your cart and preferences.",
  CATALOGUE_CONFLICT: "A catalogue item needs review before checkout.",
  BUDGET_EXCEEDED: "This total is above Budget Lock. Review your cart to approve this exact basket.",
  DISH_NOT_FOUND: "A dish is no longer available. Review your cart.",
  MIXED_CART: "Your cart has dishes from different restaurants. Review your cart.",
  INVALID_CHALLENGE: "The second approval is no longer valid. Review the order again.",
  UNEXPECTED_CHALLENGE: "Confirm the current preview.",
};
const checkoutMessage = (e: unknown) =>
  e instanceof Failure ? checkoutErrors[e.code] || e.message : message(e);
const checkoutAction = (code: string) =>
  ["ADDRESS_REQUIRED", "PROFILE_INCOMPLETE"].includes(code)
    ? { href: "/profile#address", label: "Edit address or preferences" }
    : [
          "RESTAURANT_CLOSED",
          "DELIVERY_CITY_MISMATCH",
          "DIET_CONFLICT",
          "ALLERGEN_CONFLICT",
          "CATALOGUE_CONFLICT",
          "BUDGET_EXCEEDED",
          "DISH_NOT_FOUND",
          "MIXED_CART",
        ].includes(code)
      ? { href: "/cart", label: "Edit cart and review restrictions" }
      : undefined;
const reorderProblems: Record<string, string> = {
  RESTAURANT_CLOSED: "The restaurant is currently closed.",
  DELIVERY_CITY_MISMATCH: "The restaurant does not deliver to your current saved city.",
  DISH_NOT_FOUND: "One or more dishes are no longer in the catalogue.",
  DIET_CONFLICT: "An item conflicts with your saved diet.",
  ALLERGEN_CONFLICT: "An item conflicts with your saved allergen exclusions.",
  CATALOGUE_CONFLICT: "An item needs a catalogue safety review.",
  PRICE_CHANGED: "Menu prices changed since this order.",
};

export const lines = (items: { quantity: number; name: string }[]) => (
  <ul className="stack">
    {items.map((line, i) => (
      <li key={i}>
        {line.quantity} × {line.name}
      </li>
    ))}
  </ul>
);
export function Address({ cart }: { cart: Cart }) {
  return (
    <div className="row address-row">
      <MapPin />
      <div className="grow">
        <b>Delivery address</b>
        <p>
          {cart.destination?.address || "Add a delivery address"}
          {cart.destination?.city ? ", " + cart.destination.city : ""}
        </p>
      </div>
      <Link className="soft" href="/profile#address">
        Edit address
      </Link>
    </div>
  );
}
function Breakdown({ cart }: { cart: Cart }) {
  return (
    <div className="stack price-breakdown">
      <div className="row between">
        <span>Items ({count(cart)})</span>
        <strong>{money(cart.total_paise)}</strong>
      </div>
      <div className="row between">
        <span>Delivery charges</span>
        <span>{money(0)} · no added fees</span>
      </div>
      <div className="row between total">
        <b>Simulated payment total</b>
        <h2>{money(cart.total_paise)}</h2>
      </div>
      <small>Simulated payment only. No real payment credentials are collected.</small>
    </div>
  );
}
export function BasketSummary({ cart, editable = false }: { cart: Cart; editable?: boolean }) {
  const { mutate, saving } = useApp();
  return (
    <>
      <Address cart={cart} />
      <Budget cart={cart} />
      {cart.items.length ? (
        <>
          {cart.items.map((l) => (
            <div className="mini row" key={l.dish_id}>
              <DishImage name={l.name} />
              <div className="grow">
                <b>{l.name}</b>
                <small>
                  {l.quantity} × {money(l.price_paise)}
                </small>
                {editable && <LineQuantity line={l} />}
              </div>
              <b>{money(l.subtotal_paise)}</b>
            </div>
          ))}
          {cart.problems.length > 0 && <Problem>{cart.problems.map(label).join(" · ")}</Problem>}
          <div className="row between">
            <b>Total</b>
            <h3>{money(cart.total_paise)}</h3>
          </div>
          <Link className="btn" href="/cart">
            Review cart <ArrowRight />
          </Link>
          {editable && (
            <button
              disabled={saving}
              className="link"
              onClick={() => mutate({ path: "cart", method: "DELETE", description: "Empty the cart?" })}
            >
              Clear cart
            </button>
          )}
        </>
      ) : (
        <EmptyCart />
      )}
    </>
  );
}
function LineQuantity({ line }: { line: Line }) {
  const { mutate, cart, saving } = useApp();
  return (
    <Quantity
      value={line.quantity}
      disabled={saving}
      onChange={(quantity) =>
        mutate({
          path: "cart/items/" + line.dish_id,
          method: quantity ? "PATCH" : "DELETE",
          body: quantity ? { quantity, cart_version: cart.version } : undefined,
          description: quantity
            ? "Change " + line.name + " to " + quantity + (quantity === 1 ? " portion" : " portions")
            : "Remove " + line.name + "?",
        })
      }
    />
  );
}
function ReviewLines({ cart }: { cart: Cart }) {
  const store = useRead<Store>(cart.restaurant_id ? "restaurants/" + cart.restaurant_id : undefined);
  const info = store.value;
  const eta = cart.eta;
  return (
    <div className="card stack">
      <div className="row between">
        <div className="row">
          <StoreImage
            store={info || { id: cart.restaurant_id || "restaurant", cuisine: "" }}
            cls="thumb"
          />
          <div>
            <h3>{info?.name || cart.restaurant_id}</h3>
            <small>
              {info?.cuisine ? info.cuisine + " · " : ""}
              {info?.city || cart.destination?.city || "Delivery city"}
              {info?.rating ? ` · ${info.rating}/5 catalogue rating` : ""}
            </small>
          </div>
        </div>
        <span className={info && !info.is_open ? "bad" : "green"}>
          {info ? (info.is_open ? "Open now" : "Currently closed") : "Availability checked at preview"}
        </span>
      </div>
      {info?.open_hours && <small>Restaurant hours: {info.open_hours}</small>}
      <div className="row between">
        <b>Your items</b>
        <Link className="link" href="/cart">
          Edit cart
        </Link>
      </div>
      {cart.items.map((l) => (
        <div className="row mini review-line" key={l.dish_id}>
          <DishImage name={l.name} />
          <div className="grow">
            <b>{l.name}</b>
            <small>
              {l.quantity} × {money(l.price_paise)}
            </small>
            {!l.available && <small className="warn">Currently unavailable</small>}
            {l.conflicts.length > 0 && <Problem>{l.conflicts.map(label).join(", ")}</Problem>}
          </div>
          <b>{money(l.subtotal_paise)}</b>
        </div>
      ))}
      <div className="row between">
        <b>
          <Clock />
          Estimated arrival
        </b>
        <strong>{eta ? `${eta.minutes} min estimate` : "Unavailable"}</strong>
      </div>
      {eta && (
        <small>
          {eta.prep_minutes ?? 0} min prep + {eta.travel_minutes ?? 0} min travel ·{" "}
          {eta.basis === "saved_coordinates" ? "based on saved coordinates" : "estimated from city centre"} · not a
          delivery guarantee
        </small>
      )}
      <Breakdown cart={cart} />
    </div>
  );
}
export function Basket() {
  const { cart, profile, mutate } = useApp();
  const store = useRead<Store>(cart.restaurant_id ? "restaurants/" + cart.restaurant_id : undefined);
  const [swap, select] = useState<Line>();
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("swap");
    if (id) select(cart.items.find((i) => i.dish_id === id));
  }, [cart.items]);
  return (
    <main id="main-content" tabIndex={-1} className="wrap stack cartpage">
      <div className="row between">
        <h1>Your cart</h1>
        <Link className="soft" href="/orders">
          My orders
        </Link>
      </div>
      <Progress step={0} />
      {!cart.items.length ? (
        <EmptyCart />
      ) : (
        <div className="two mainleft">
          <div className="stack">
            <section className="card stack">
              <div className="row between">
                <div>
                  <h3>{store.value?.name || cart.restaurant_id}</h3>
                  <small>
                    {store.value?.cuisine} · {count(cart)} portions
                  </small>
                </div>
                <Link className="soft" href={"/restaurants/" + cart.restaurant_id}>
                  + Add more items
                </Link>
              </div>
              {cart.items.map((l) => (
                <div className="row cartline" key={l.dish_id}>
                  <DishImage name={l.name} />
                  <div className="grow">
                    <b>{l.name}</b>
                    <small>
                      {money(l.price_paise)} each · Spice {l.spice_level}/5
                    </small>
                    <button className="link" onClick={() => select(l)}>
                      Swap dish
                    </button>
                    {!!l.conflicts.length && <Problem>{l.conflicts.map(label).join(", ")}</Problem>}
                  </div>
                  <LineQuantity line={l} />
                  <strong>{money(l.subtotal_paise)}</strong>
                </div>
              ))}
              <div className="row between">
                <small>Listed allergens may be incomplete.</small>
                <button
                  className="link danger"
                  onClick={() => mutate({ path: "cart", method: "DELETE", description: "Clear all items?" })}
                >
                  <Trash2 />
                  Clear cart
                </button>
              </div>
            </section>
            <div className="lav row between">
              <b>
                <Sparkles />
                Want something cheaper or less spicy?
              </b>
              <Link className="btn" href="/genie?prompt=Find%20a%20cheaper%20alternative">
                Ask Genie
              </Link>
            </div>
            {cart.problems.length > 0 && (
              <Problem>
                {cart.problems.map(label).join(" · ")}. Remove or swap affected dishes before checkout.
              </Problem>
            )}
            <section className="card">
              <Address cart={cart} />
            </section>
          </div>
          <aside className="stack sticky">
            <Budget cart={cart} />
            <Link className="link" href="/profile#budget">
              Edit Budget Lock
            </Link>
            <div className="card stack">
              <h3>Price details</h3>
              <div className="row between">
                <span>Items ({count(cart)})</span>
                <strong>{money(cart.total_paise)}</strong>
              </div>
              <p>Catalogue pricing · No added fees</p>
              <div className="row between total">
                <h3>Final amount</h3>
                <h2>{money(cart.total_paise)}</h2>
              </div>
              {cart.problems.length ? (
                <Link href="/profile" className="btn">
                  Review restrictions
                </Link>
              ) : !profile.address ? (
                <Link className="btn" href="/profile#address">
                  Save delivery address
                </Link>
              ) : (
                <Link className="btn" href="/checkout">
                  Review order <ArrowRight />
                </Link>
              )}
              <small>
                <ShieldCheck />
                You’ll confirm before we place the order.
              </small>
            </div>
          </aside>
        </div>
      )}
      {swap && (
        <Sheet title="Swap this dish" close={() => select(undefined)}>
          <h2>{swap.name}</h2>
          <p>
            {money(swap.price_paise)} each · {swap.quantity} portions · Spice {swap.spice_level}/5
          </p>
          <Swap
            restaurant={cart.restaurant_id || undefined}
            except={swap}
            old={swap.dish_id}
            close={() => select(undefined)}
          />
        </Sheet>
      )}
    </main>
  );
}
function Progress({ step }: { step: number }) {
  return (
    <ol className="row progress">
      {["Cart", "Preview", "Confirm"].map((v, i) => (
        <li key={v} className={i <= step ? "active" : ""}>
          {i < step ? <Check /> : i + 1} {v}
        </li>
      ))}
    </ol>
  );
}

export function Checkout() {
  const { cart, refresh } = useApp();
  const [data, set] = useState<Preview>(),
    [busy, working] = useState(false),
    [error, fail] = useState(""),
    [errorCode, failCode] = useState(""),
    [uncertain, check] = useState(false);
  const [attempt, key] = useState("");
  const lock = useRef(false),
    router = useRouter();
  const pending = data?.challenge_id;
  const [expired, expire] = useState(false);
  const changes = data
    ? [
        cart.version !== data.cart.version ? "cart items" : "",
        cart.total_paise !== data.cart.total_paise ? "menu prices" : "",
        cart.destination?.address !== data.cart.destination?.address ||
        cart.destination?.city !== data.cart.destination?.city
          ? "delivery address"
          : "",
        cart.profile_version !== data.cart.profile_version ? "food preferences" : "",
      ].filter(Boolean)
    : [];
  const changed = changes.length > 0;
  const summary = data && !changed ? data.cart : cart;
  const summaryAvailable =
    summary.items.every((item) => item.available) &&
    !summary.problems.includes("RESTAURANT_CLOSED") &&
    !summary.problems.includes("DELIVERY_CITY_MISMATCH");
  const action = checkoutAction(errorCode);
  async function run(place = false) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    fail("");
    failCode("");
    try {
      if (!place) {
        const res = await api<Preview>("orders/preview", {});
        set(res);
        expire(false);
        key(crypto.randomUUID());
        await refresh();
      } else if (data && !expired && !changed) {
        const result = await api<Order | { challenge_id: string; expires_at: string }>("orders/place", {
          confirmation_id: data.confirmation_id,
          idempotency_key: attempt,
          challenge_id: pending,
        });
        if ("challenge_id" in result) {
          set({ ...data, challenge_id: result.challenge_id, expires_at: result.expires_at });
          return;
        }
        set(undefined);
        router.replace("/orders/" + result.order_id + "/success");
      }
    } catch (e) {
      if (place && (!(e instanceof Failure) || ["503", "502", "504", "500", "NETWORK"].includes(e.code)))
        check(true);
      failCode(e instanceof Failure ? e.code : "NETWORK");
      fail(checkoutMessage(e));
      set(undefined);
      await refresh().catch(() => check(true));
    } finally {
      working(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    if (!data) return;
    const time = Date.parse(data.expires_at) - Date.now();
    const t = setTimeout(() => expire(true), Math.max(0, time));
    return () => clearTimeout(t);
  }, [data]);
  const approvalPending = !!data && !expired && !changed && !uncertain;
  useLeaveGuard(approvalPending, "Your order preview is still pending. Leave and discard it?");
  useUnloadGuard(approvalPending, "Your order preview is still pending.");
  if (!summary.items.length && !uncertain) return <EmptyCart />;
  return (
    <main id="main-content" tabIndex={-1} className="wrap stack cartpage checkoutpage">
      <Back title="Edit cart" href="/cart" />
      <h1>Review your order</h1>
      <p>Check delivery, items, dietary compatibility and total. This is a simulated order and payment.</p>
      <Progress step={data ? 2 : 1} />
      <div className="two mainleft">
        <div className="stack">
          <div className="lav stack">
            <Address cart={summary} />
            {!summary.destination?.address && (
              <Problem>
                Add a saved delivery address before confirming.{" "}
                <Link className="link" href="/profile#address">
                  Add address
                </Link>
              </Problem>
            )}
          </div>
          <ReviewLines cart={summary} />
          {summary.problems.length > 0 && (
            <Problem>
              {summary.problems.map(label).join(" · ")}. Edit your cart or preferences before checkout.
            </Problem>
          )}
          {!summaryAvailable && (
            <Problem>
              Availability or delivery restrictions changed. Review your cart and delivery address before
              continuing. No order has been placed.
            </Problem>
          )}
          <div className="card stack">
            <h3>
              <ShieldCheck />
              Dietary restrictions &amp; allergens
            </h3>
            <div className="chips">
              <span className="green">
                {summary.effective_diet ? dietNames[summary.effective_diet] || label(summary.effective_diet) : "No diet set"}
              </span>
              {summary.excluded_allergens.length ? (
                summary.excluded_allergens.map((allergen) => (
                  <span key={allergen}>
                    <ShieldCheck /> Avoiding {label(allergen)}
                  </span>
                ))
              ) : (
                <span>No saved allergen exclusions</span>
              )}
            </div>
            {summary.items.map((l) => (
              <div key={l.dish_id}>
                <b>{l.name}</b>
                <p>
                  Listed or inferred allergens:{" "}
                  {[...l.listed_allergens, ...l.inferred_allergens].map(label).join(", ") || "None recorded"}
                </p>
              </div>
            ))}
            <p>
              Allergen labels may be incomplete. Confirm ingredients and cross-contact directly with the restaurant.
              No allergen-free guarantee is made.
            </p>
          </div>
          {expired && (
            <Problem>This preview expired. Create a fresh preview to see current prices and availability.</Problem>
          )}
          {changed && (
            <Problem>
              Your preview changed ({changes.join(", ")}). No order was placed. Review the latest details and create a
              new preview.
            </Problem>
          )}
        </div>
        <aside className="stack sticky checkout-actions">
          <Budget cart={summary} />
          <section className="card stack">
            <h3>Price breakdown</h3>
            <Breakdown cart={summary} />
            {error && (
              <Problem>
                {error}
                {action && (
                  <>
                    {" "}
                    <Link className="link" href={action.href}>
                      {action.label}
                    </Link>
                  </>
                )}
              </Problem>
            )}
            {uncertain ? (
              <>
                <p>
                  The placement response was interrupted. It may have been placed. Check your orders before starting a
                  fresh checkout so you do not place a duplicate.
                </p>
                <Link className="btn" href="/orders">
                  Check orders
                </Link>
              </>
            ) : !data || expired || changed ? (
              <>
                {summary.problems.length > 0 && (
                  <Link className="soft" href="/cart">
                    Review items and restrictions
                  </Link>
                )}
                <button className="btn" onClick={() => run()} disabled={busy || !!cart.problems.length}>
                  {busy ? "Checking…" : "Create order preview"} <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <Countdown end={Date.parse(data.expires_at)} />
                {data.requires_extra_approval && (
                  <p className="warn">Above ₹2,000. A separate second approval will be required.</p>
                )}
                <button
                  className="btn"
                  disabled={busy || !!pending || !summaryAvailable}
                  onClick={() => run(true)}
                >
                  {busy
                    ? "Placing order…"
                    : data.requires_extra_approval
                      ? "Approve preview"
                      : "Confirm and place order"}{" "}
                  · {money(summary.total_paise)}
                </button>
                <small>Simulated order · no real payment is collected.</small>
              </>
            )}
            <small>Approval is bound to this exact preview and expires within five minutes.</small>
          </section>
        </aside>
      </div>
      {pending && !expired && !changed && (
        <Sheet
          title="High-value order confirmation"
          close={() => {
            if (!busy) set(undefined);
          }}
        >
          <Art id={4} cls="avatar" />
          <h2>Please confirm once more</h2>
          <p>Your total is above ₹2,000. This separate decision places the simulated order.</p>
          <section className="stack">
            {lines(summary.items)}
            <p>
              {summary.destination?.address || "No address on file"} · {summary.destination?.city || "No city"}
            </p>
            <div className="row between">
              <b>Simulated payment total</b>
              <h2>{money(summary.total_paise)}</h2>
            </div>
            <Countdown end={Date.parse(data.expires_at)} />
          </section>
          <button disabled={busy} className="btn" onClick={() => run(true)}>
            Yes, place order · {money(summary.total_paise)}
          </button>
          <button className="soft" disabled={busy} onClick={() => set(undefined)}>
            Decline and review again
          </button>
        </Sheet>
      )}
    </main>
  );
}
export const terminal = (o: Order) => ["DELIVERED", "CANCELLED"].includes(o.status);
export function Live({ order, store }: { order: Order; store?: Store }) {
  const events = new Map(order.history.map((event) => [event.status, event]));
  const cancelled = order.status === "CANCELLED";
  const reached = STEPS.filter((state) => events.has(state));
  const unreached = STEPS.filter((state) => !events.has(state));
  const rows = cancelled
    ? [
        ...reached.map((state) => ({ state, event: events.get(state), skipped: false })),
        { state: "CANCELLED", event: events.get("CANCELLED"), skipped: false },
        ...unreached.map((state) => ({ state, event: undefined, skipped: true })),
      ]
    : STEPS.map((state) => ({ state, event: events.get(state), skipped: false }));
  const lastEvent = order.history.at(-1);
  return (
    <article className="stack">
      <div className="night tracking">
        <div className="tracking-scenes">
          <figure>
            <StoreImage
              store={store || { id: order.restaurant_id, cuisine: "", name: "Restaurant" }}
            />
            <figcaption>
              <b>Preparation</b>
              <small>Illustrative kitchen artwork · simulated</small>
            </figcaption>
          </figure>
          <figure>
            <Art id={13} alt="Illustrative simulated delivery scene" />
            <figcaption>
              <b>Delivery</b>
              <small>Simulated tracking · no live GPS or courier details</small>
            </figcaption>
          </figure>
        </div>
        <div className="row between">
          <div>
            <small>Simulated order tracking</small>
            <h2>{statusLabel(order.status)}</h2>
            {lastEvent && <small>Status updated {when(lastEvent.at)}</small>}
          </div>
          {order.eta && !terminal(order) && <strong>{order.eta.minutes} min estimate</strong>}
        </div>
      </div>
      <div className="lav">
        <Sparkles />{" "}
        {order.status === "CANCELLED"
          ? "This simulated order has been cancelled. Tracking has stopped."
          : order.status === "DELIVERED"
            ? "This simulated order is delivered. Tracking has stopped."
            : order.can_cancel
              ? "You can cancel until preparation begins. Status updates come from the order simulator."
              : "Preparation is underway. Cancellation is no longer available. Updates come from the order simulator."}
      </div>
      <div className="card stack">
        <div className="row between">
          <h3>Delivery timeline</h3>
          <small>Illustrative estimated timing, not a guarantee</small>
        </div>
        <div className="stack" role="list" aria-label="Delivery timeline">
          {rows.map(({ state, event, skipped }) => {
            const current = state === order.status;
            const completed = !!event && (!current || state === "DELIVERED");
            return (
              <div
                key={state}
                role="listitem"
                aria-current={current ? "step" : undefined}
                className={
                  "milestone row" +
                  (completed ? " completed" : "") +
                  (current ? " active" : "") +
                  (current && state === "CANCELLED" ? " cancelled" : "") +
                  (skipped ? " skipped" : "")
                }
              >
                <span>{event ? completed ? <Check /> : <Clock /> : skipped ? "–" : STEPS.indexOf(state) + 1}</span>
                <div className="grow">
                  <b>{state === "CANCELLED" ? "Cancelled" : statusLabel(state)}</b>
                  {event && <small className="milestone-time">{when(event.at)}</small>}
                </div>
                <small className="end">
                  {event ? shortWhen(event.at) : skipped ? "Not reached" : "Pending"}
                </small>
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}
export function useTracking(id?: string) {
  const { value, error, refresh } = useRead<Order>(id ? "orders/" + id : undefined);
  const [fresh, set] = useState<Order>();
  const [offline, alert] = useState(false);
  const [updatedAt, stamp] = useState<number>();
  const order = fresh?.order_id === id ? fresh : value;
  const watching = order && !terminal(order);
  useEffect(() => {
    if (order?.order_id === id) stamp(Date.now());
  }, [id, order?.order_id, order?.status]);
  useEffect(() => {
    if (!watching) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (live && !document.hidden) timer = setTimeout(poll, delay);
    };
    async function poll() {
      if (!live || inFlight || document.hidden) return;
      inFlight = true;
      try {
        const update = await api<Order>("orders/" + id);
        if (!live) return;
        set(update);
        stamp(Date.now());
        alert(false);
        if (terminal(update)) return;
      } catch {
        if (live) alert(true);
      } finally {
        inFlight = false;
      }
      if (live) schedule(8000);
    }
    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer);
      else if (live && !inFlight) schedule(0);
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) schedule(5000);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [id, watching]);
  return {
    order,
    error,
    offline,
    updatedAt,
    refresh: () => {
      set(undefined);
      alert(false);
      refresh();
    },
    set,
  };
}
export function StatusPage({ id, success }: { id: string; success: boolean }) {
  const { order: o, error, refresh, offline, updatedAt, set } = useTracking(id);
  const [review, confirm] = useState(false),
    [busy, lock] = useState(false),
    [outcome, report] = useState("");
  const cancelLock = useRef(false);
  const { value: store } = useRead<Store>(o ? "restaurants/" + o.restaurant_id : undefined);
  if (error)
    return (
      <main id="main-content" tabIndex={-1} className="narrow">
        <Problem retry={refresh}>{error}</Problem>
      </main>
    );
  if (!o) return <Busy text="Checking order…" />;
  async function cancel() {
    if (cancelLock.current) return;
    cancelLock.current = true;
    lock(true);
    report("");
    try {
      const updated = await api<Order>("orders/" + id + "/cancel", {});
      set(updated);
      report(
        updated.status === "CANCELLED"
          ? "Order cancelled at " + when(updated.history.at(-1)?.at) + ". Tracking and order history now show the cancelled state."
          : "Order status updated to " + statusLabel(updated.status) + ".",
      );
      confirm(false);
    } catch (e) {
      report("Cancellation was not completed: " + message(e));
      confirm(false);
      refresh();
    } finally {
      lock(false);
      cancelLock.current = false;
    }
  }
  const href = "/orders/" + id;
  const summary = (
    <section id="details" className="card stack order-detail-card">
      <div className="row between">
        <h3>Order details</h3>
        <span className={"status-pill " + o.status.toLowerCase()}>{statusLabel(o.status)}</span>
      </div>
      <small className="order-id">Order ID: {o.order_id}</small>
      <div className="row">
        <StoreImage
          store={store || { id: o.restaurant_id, cuisine: "", name: o.restaurant_id }}
          cls="thumb"
        />
        <div className="grow">
          <b>{store?.name || o.restaurant_id}</b>
          <small>
            {store?.cuisine ? store.cuisine + " · " : ""}
            {store?.city || o.destination?.city}
          </small>
        </div>
      </div>
      {o.items.map((i) => (
        <div className="row mini" key={i.dish_id}>
          <DishImage name={i.name} />
          <div className="grow">
            <b>{i.name}</b>
            <small>{i.quantity} × {money(i.unit_price_paise)}</small>
          </div>
          <strong>{money(i.quantity * i.unit_price_paise)}</strong>
        </div>
      ))}
      <div className="row between total">
        <b>Simulated payment total</b>
        <h3>{money(o.total_paise)}</h3>
      </div>
      <p>
        <MapPin />
        {o.destination?.address || "No delivery address"} · {o.destination?.city || "No city"}
      </p>
      <p>
        <Clock />
        {o.eta
          ? `Estimated delivery ${o.eta.minutes} min from placement (simulated estimate)`
          : "Delivery estimate unavailable"}
      </p>
      <small>Simulated order and payment. No real payment credentials were collected.</small>
    </section>
  );
  return success && o.status !== "CANCELLED" ? (
    <main id="main-content" tabIndex={-1} className="success centre stack narrow">
      <div className="celebrate" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <Art id={14} cls="mascot" />
      <span className="eyebrow">Simulated order placed</span>
      <h1>Your order is in!</h1>
      <p>Budget checked. We’ll keep you updated. This order is simulated — no real payment was collected.</p>
      {summary}
      <Link className="btn" href={href}>
        Track my order <ArrowRight />
      </Link>
      <Link className="soft" href={href + "#details"}>
        View Order Details
      </Link>
      <Link className="soft" href="/home">
        Continue Exploring
      </Link>
    </main>
  ) : (
    <main id="main-content" tabIndex={-1} className="wrap stack">
      <Back title="All orders" href="/orders" />
      <Breadcrumbs
        items={[
          { href: "/home", label: "Home" },
          { href: "/orders", label: "My Orders" },
          { label: "Order #" + id.slice(0, 8) },
        ]}
      />
      {offline && (
        <Problem retry={refresh}>
          Tracking paused. Last checked {updatedAt ? when(new Date(updatedAt).toISOString()) : "earlier"}; showing the
          last known status. Polling will resume when reconnected.
        </Problem>
      )}
      {outcome && (
        <div className="lav stack" role="status" aria-live="polite">
          <b>{outcome}</b>
        </div>
      )}
      <div className="two mainleft">
        <Live order={o} store={store} />
        <aside className="stack sticky order-detail-actions">
          {summary}
          {o.can_cancel ? (
            <>
              <button className="soft danger" disabled={busy} onClick={() => confirm(true)}>
                Cancel order
              </button>
              <small>Cancellation is available until preparation begins.</small>
            </>
          ) : (
            <p>
              {o.status === "CANCELLED"
                ? "This simulated order is cancelled. No real payment or refunds are processed."
                : o.status === "DELIVERED"
                  ? "Delivered. Cancellation is no longer available."
                  : "Cancellation is unavailable because preparation has started or the order has ended."}
            </p>
          )}
          <Link className="lav" href={"/genie?prompt=" + encodeURIComponent("Track order " + id)}>
            Track with Genie <Sparkles />
          </Link>
          <FeedbackAction order={o} />
        </aside>
      </div>
      {review && (
        <Sheet
          close={() => {
            if (!busy) confirm(false);
          }}
          title="Cancel this simulated order?"
        >
          <h2>Cancel this order?</h2>
          <p>This stops the simulated order before preparation begins. It cannot be undone.</p>
          {lines(o.items)}
          <b>
            {store?.name || o.restaurant_id} · {money(o.total_paise)} · {statusLabel(o.status)}
          </b>
          <p>
            <MapPin />
            {o.destination?.address || "No delivery address"} · {o.destination?.city || "No city"}
          </p>
          <p>Cancellation is eligible only while the order is Placed or Accepted.</p>
          <small>Simulated order only. No real payment or refunds are processed.</small>
          <button className="btn dangerbtn" disabled={busy} onClick={cancel}>
            {busy ? "Cancelling…" : "Yes, cancel order"}
          </button>
          <button className="soft" disabled={busy} onClick={() => confirm(false)}>
            Keep order
          </button>
        </Sheet>
      )}
    </main>
  );
}
const orderStores: Record<string, Store> = {};
function PurchaseRow({ o, store }: { o: Order; store?: Store }) {
  const { mutate } = useApp();
  const remote = useRead<Store>(store ? undefined : "restaurants/" + o.restaurant_id);
  const info = store || remote.value;
  const [ordering, setOrdering] = useState(false);
  const first = o.history[0]?.at;
  return (
    <article className="card orderrow">
      <div className="row orderrow-main">
        <DishImage name={o.items[0]?.name || "Dish"} cls="thumb" />
        <div className="grow">
          <div className="row between">
            <b>{info?.name || o.restaurant_id}</b>
            <span className={"status-pill " + o.status.toLowerCase()}>{statusLabel(o.status)}</span>
          </div>
          <p>{o.items.map((i) => i.quantity + " × " + i.name).join(", ")}</p>
          <small>
            Order #{o.order_id.slice(0, 8)} · {when(first)} · {money(o.total_paise)}
          </small>
        </div>
      </div>
      <div className="row order-actions">
        <Link className="soft" href={"/orders/" + o.order_id}>
          View Details
        </Link>
        {!terminal(o) && (
          <Link className="btn" href={"/orders/" + o.order_id}>
            Track Order
          </Link>
        )}
        {terminal(o) && (
          <button className="btn" onClick={() => setOrdering(true)}>
            <RotateCcw /> Reorder
          </button>
        )}
        {o.status === "DELIVERED" && <FeedbackAction order={o} />}
      </div>
      {ordering && (
        <ReorderSheet order={o} close={() => setOrdering(false)} mutate={mutate} />
      )}
    </article>
  );
}
function ReorderSheet({
  order,
  close,
  mutate,
}: {
  order: Order;
  close: () => void;
  mutate: ReturnType<typeof useApp>["mutate"];
}) {
  const { value, error, refresh } = useRead<ReorderPreview>(
    "orders/" + order.order_id + "/reorder-preview",
  );
  function confirm() {
    if (!value?.can_reorder) return;
    mutate({
      path: "orders/" + order.order_id + "/reorder",
      body: {
        cart_version: value.cart_version,
        ...(value.cart_has_items ? { approve_switch: true } : {}),
      },
      description: "Reorder " + order.items.map((i) => i.quantity + " × " + i.name).join(", ") + "?",
      confirmed: true,
    });
    close();
  }
  return (
    <Sheet title="Smart reorder" close={close}>
      <h2>Reorder from {value?.restaurant_name || order.restaurant_id}</h2>
      <p>Current prices, availability, your saved rules and Budget Lock are checked before anything changes.</p>
      {error ? (
        <Problem retry={refresh}>{error}</Problem>
      ) : !value ? (
        <Busy text="Checking current menu…" />
      ) : (
        <>
          {!value.restaurant_open && (
            <Problem>{reorderProblems.RESTAURANT_CLOSED} Your cart is unchanged.</Problem>
          )}
          {value.blocking_problems.length > 0 && (
            <Problem>
              {value.blocking_problems.map((code) => reorderProblems[code] || label(code)).join(" ")} Your cart is
              unchanged and no dishes were substituted.
            </Problem>
          )}
          {value.cart_has_items && (
            <div className="lav stack">
              <b>
                {value.requires_switch
                  ? "Restaurant conflict: your cart has items from another restaurant."
                  : "Your current cart will be replaced."}
              </b>
              <p>
                Confirming reorder replaces your current cart with these previous items. Nothing changes until you
                confirm.
              </p>
            </div>
          )}
          <div className="stack reorder-items">
            {value.items.map((item) => (
              <div className="row mini" key={item.dish_id}>
                <DishImage name={item.name} cls="thumb" />
                <div className="grow">
                  <b>
                    {item.quantity} × {item.name}
                  </b>
                  {item.current_unit_price_paise == null ? (
                    <small className="warn">No longer available in the catalogue</small>
                  ) : item.price_changed ? (
                    <small className="warn">
                      Price changed: <s>{money(item.previous_unit_price_paise)}</s> →{" "}
                      {money(item.current_unit_price_paise)}
                    </small>
                  ) : (
                    <small>{money(item.current_unit_price_paise)} each · same price</small>
                  )}
                  {item.reasons
                    .filter((reason) => reason !== "PRICE_CHANGED")
                    .map((reason) => (
                      <small className="warn" key={reason}>
                        {reorderProblems[reason] || label(reason)}
                      </small>
                    ))}
                </div>
                {item.current_unit_price_paise != null && (
                  <b>{money(item.current_unit_price_paise * item.quantity)}</b>
                )}
              </div>
            ))}
          </div>
          <div className="row between total">
            <b>Previous total</b>
            <span>{money(value.previous_total_paise)}</span>
          </div>
          {value.current_total_paise != null && (
            <div className="row between">
              <b>Current menu total</b>
              <strong>{money(value.current_total_paise)}</strong>
            </div>
          )}
          {value.remaining_paise != null && (
            <div className={`lav stack ${value.budget_approval_required ? "budget-warning" : ""}`}>
              <b>
                {value.budget_approval_required
                  ? "Over Budget Lock by " + money(-value.remaining_paise)
                  : "Budget Lock remaining after reorder: " + money(value.remaining_paise)}
              </b>
              <small>
                {value.budget_approval_required
                  ? "You will be asked to approve this exact reordered total before it is added."
                  : "Budget Lock checked against your saved spending limit."}
              </small>
            </div>
          )}
          {value.budget_approval_required && (
            <small>Existing Budget Lock approval flow will ask for explicit approval for this exact total.</small>
          )}
          {value.can_reorder ? (
            <button className="btn" onClick={confirm}>
              {value.cart_has_items ? "Replace cart & reorder" : "Add items to cart"} ·{" "}
              {value.current_total_paise != null ? money(value.current_total_paise) : ""}
            </button>
          ) : (
            <>
              <Link className="btn" href={"/restaurants/" + value.restaurant_id}>
                View current menu
              </Link>
              <Link className="soft" href="/search">
                Find eligible alternatives
              </Link>
            </>
          )}
          <button className="soft" onClick={close}>
            Keep my cart
          </button>
          {!value.can_reorder && <small>No items were silently substituted or removed.</small>}
        </>
      )}
    </Sheet>
  );
}
export function Orders() {
  const [tab, chooseTab] = useState<"all" | "active" | "delivered" | "cancelled">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "total-high" | "total-low">("newest");
  const [page, setPage] = useState(0);
  const [stores, setStores] = useState<Record<string, Store>>({});
  const scope = tab === "active" ? "current" : tab === "all" ? "all" : "past";
  const status = tab === "delivered" ? "DELIVERED" : tab === "cancelled" ? "CANCELLED" : undefined;
  const { value, error, refresh } = useRead<Order[]>(
    "orders?" + query({ scope, status, limit: 100 }),
  );
  const past = useRead<Order[]>("orders?scope=past&limit=100");
  const favourite = past.value?.find((o) => o.status === "DELIVERED");
  const ids = value ? Array.from(new Set(value.map((o) => o.restaurant_id))).sort().join(",") : "";
  useEffect(() => {
    if (!ids) return;
    let active = true;
    const missing = ids.split(",").filter((id) => !orderStores[id]);
    if (!missing.length) {
      setStores({ ...orderStores });
      return;
    }
    Promise.all(
      missing.map((storeId) =>
        api<Store>("restaurants/" + storeId)
          .then((fetched) => {
            orderStores[storeId] = fetched;
          })
          .catch(() => undefined),
      ),
    ).then(() => {
      if (active) setStores({ ...orderStores });
    });
    return () => {
      active = false;
    };
  }, [ids]);
  useEffect(() => setPage(0), [tab, search, sort]);
  const term = search.trim().toLowerCase();
  const rows = (value || [])
    .filter((o) => {
      if (!term) return true;
      return [
        o.order_id,
        o.restaurant_id,
        stores[o.restaurant_id]?.name || "",
        ...o.items.map((i) => i.name),
        label(o.status),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term);
    })
    .map((o) => ({ o, at: Date.parse(o.history[0]?.at || "") || 0 }))
    .sort((a, b) => {
      if (sort === "oldest") return a.at - b.at || a.o.order_id.localeCompare(b.o.order_id);
      if (sort === "total-high") return b.o.total_paise - a.o.total_paise || b.at - a.at;
      if (sort === "total-low") return a.o.total_paise - b.o.total_paise || b.at - a.at;
      return b.at - a.at || b.o.order_id.localeCompare(a.o.order_id);
    })
    .map(({ o }) => o);
  const pageRows = rows.slice(page * 10, page * 10 + 10);
  const pages = Math.max(1, Math.ceil(rows.length / 10));
  return (
    <main id="main-content" tabIndex={-1} className="wrap orderpage stack">
      <div className="row between orders-head">
        <div>
          <h1>My orders</h1>
          <p>Track simulated deliveries and revisit your past meals.</p>
        </div>
        <div className="chips" role="group" aria-label="Filter orders">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["delivered", "Delivered"],
              ["cancelled", "Cancelled"],
            ] as const
          ).map(([key, title]) => (
            <button
              aria-pressed={tab === key}
              key={key}
              onClick={() => chooseTab(key)}
            >
              {title}
            </button>
          ))}
        </div>
      </div>
      <div className="order-tools row">
        <label className="field grow">
          <Search />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by restaurant, dish, order ID"
            aria-label="Search orders"
            maxLength={100}
          />
        </label>
        <label className="order-sort">
          <span>Sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="total-high">Total: high to low</option>
            <option value="total-low">Total: low to high</option>
          </select>
        </label>
      </div>
      {favourite && tab !== "active" && (
        <section className="night row memory">
          <Art id={14} cls="mascot" />
          <div className="grow">
            <strong className="eyebrow">Meal memory</strong>
            <h2>Fancy your usual?</h2>
            <p>Based on your most recent delivered order.</p>
          </div>
          <PurchaseRow
            o={favourite}
            store={stores[favourite.restaurant_id] || orderStores[favourite.restaurant_id]}
          />
        </section>
      )}
      {error ? (
        <Problem retry={refresh}>{error}</Problem>
      ) : !value ? (
        <Busy text="Loading your orders…" />
      ) : !rows.length ? (
        <Blank title={term || tab !== "all" ? "No matching orders" : "No orders here yet"}>
          {tab === "active" && <p>No active simulated orders.</p>}
          <div className="row">
            {(term || tab !== "all") && (
              <button
                className="soft"
                onClick={() => {
                  setSearch("");
                  chooseTab("all");
                }}
              >
                Clear filters
              </button>
            )}
            <Link className="btn" href="/home">
              Explore food
            </Link>
          </div>
        </Blank>
      ) : (
        pageRows.map((o) => <PurchaseRow key={o.order_id} o={o} store={stores[o.restaurant_id]} />)
      )}
      {rows.length > 10 && (
        <div className="row centre order-pagination">
          <button className="soft" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <small>
            Page {page + 1} of {pages}
          </small>
          <button className="soft" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            More orders
          </button>
        </div>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {value ? `${rows.length} ${rows.length === 1 ? "order" : "orders"} shown` : "Loading orders"}
      </span>
    </main>
  );
}
