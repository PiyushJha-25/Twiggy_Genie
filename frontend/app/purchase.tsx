"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { ArrowRight, Check, Clock, MapPin, RotateCcw, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { api, Cart, Failure, Line, Order, Preview, Store, label, message, money, useRead } from "./client";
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
  useApp,
  useLeaveGuard,
  useUnloadGuard,
} from "./ui";
import { Swap } from "./discover";
import { FeedbackAction } from "./feedback";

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
    <div className="row">
      <MapPin />
      <div className="grow">
        <b>Deliver to home</b>
        <p>
          {cart.destination?.address || "Add a delivery address"}, {cart.destination?.city}
        </p>
      </div>
      <Link className="soft" href="/profile#address">
        Edit
      </Link>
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
            ? "Change " + line.name + " to " + quantity + " portions"
            : "Remove " + line.name + "?",
        })
      }
    />
  );
}
function ReviewLines({ cart }: { cart: Cart }) {
  const store = useRead<Store>(cart.restaurant_id ? "restaurants/" + cart.restaurant_id : undefined);
  return (
    <div className="card stack">
      <div className="row between">
        <h3>{store.value?.name || cart.restaurant_id}</h3>
        <span className="green">Single restaurant</span>
      </div>
      {cart.items.map((l) => (
        <div className="row mini" key={l.dish_id}>
          <DishImage name={l.name} />
          <div className="grow">
            <b>{l.name}</b>
            <small>
              {l.quantity} × {money(l.price_paise)}
            </small>
          </div>
          <b>{money(l.subtotal_paise)}</b>
        </div>
      ))}
      <div className="row between">
        <b>
          <Clock />
          Estimated arrival
        </b>
        <strong>{cart.eta?.minutes} min</strong>
      </div>
      <div className="row between">
        <b>Final amount</b>
        <h2>{money(cart.total_paise)}</h2>
      </div>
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
    <main className="wrap stack cartpage">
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
    [uncertain, check] = useState(false);
  const [attempt, key] = useState("");
  const lock = useRef(false),
    router = useRouter();
  const pending = data?.challenge_id;
  const [expired, expire] = useState(false);
  const changed =
    !!data && (cart.version !== data.cart.version || cart.profile_version !== data.cart.profile_version);
  const summary = data?.cart || cart;
  async function run(place = false) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    fail("");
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
      fail(message(e));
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
    <main className="wrap stack cartpage">
      <Back title="Edit cart" href="/cart" />
      <h1>Review your order</h1>
      <p>Check your items, dietary compatibility and amount. Orders are simulated.</p>
      <Progress step={data ? 2 : 1} />
      <div className="two mainleft">
        <div className="stack">
          <div className="lav">
            <Address cart={summary} />
          </div>
          <ReviewLines cart={summary} />
          <div className="card stack">
            <h3>
              <ShieldCheck />
              Compatibility summary
            </h3>
            {summary.items.map((l) => (
              <div key={l.dish_id}>
                <b>{l.name}</b>
                <p>
                  Listed or inferred allergens:{" "}
                  {[...l.listed_allergens, ...l.inferred_allergens].map(label).join(", ") || "None recorded"}
                </p>
              </div>
            ))}
            <p>Confirm ingredients directly with the restaurant. Cross-contact is possible.</p>
          </div>
        </div>
        <aside className="stack sticky">
          <Budget cart={summary} />
          <section className="card stack">
            <div className="row between">
              <h3>Final amount</h3>
              <h2>{money(summary.total_paise)}</h2>
            </div>
            {error && <Problem>{error}</Problem>}
            {uncertain ? (
              <>
                <p>
                  The placement response was interrupted. Check your orders before starting a fresh checkout.
                </p>
                <Link className="btn" href="/orders">
                  Check orders
                </Link>
              </>
            ) : !data || expired || changed ? (
              <>
                {(expired || changed) && (
                  <Problem>Preview expired or changed. Please review it again.</Problem>
                )}
                <button className="btn" onClick={() => run()} disabled={busy || !!cart.problems.length}>
                  {busy ? "Checking…" : "Create order preview"} <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <Countdown end={Date.parse(data.expires_at)} />
                {data.requires_extra_approval && (
                  <p className="warn">Above ₹2,000. A second decision will be required.</p>
                )}
                <button className="btn" disabled={busy || !!pending} onClick={() => run(true)}>
                  {busy
                    ? "Submitting…"
                    : data.requires_extra_approval
                      ? "Approve preview"
                      : "Confirm and place order"}{" "}
                  · {money(summary.total_paise)}
                </button>
              </>
            )}
            <small>Approval is valid for this exact preview for up to five minutes.</small>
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
          <p>Your total is above ₹2,000. This step places the order.</p>
          <section className="stack">
            {lines(summary.items)}
            <p>
              {summary.destination.address} · {summary.destination.city}
            </p>
            <div className="row between">
              <b>Final amount</b>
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
export function Live({ order }: { order: Order }) {
  const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  return (
    <article className="stack">
      <div className="night tracking">
        <Art id={13} />
        <div className="row between">
          <div>
            <small>Simulated delivery</small>
            <h2>{label(order.status)}</h2>
          </div>
          {order.eta && !terminal(order) && <strong>{order.eta.minutes} min estimate</strong>}
        </div>
      </div>
      <div className="lav">
        <Sparkles />{" "}
        {order.can_cancel
          ? "You can cancel until preparation begins."
          : order.status === "CANCELLED"
            ? "This simulated order has been cancelled."
            : "Updates are based on the order simulator."}
      </div>
      <div className="card stack">
        <h3>Delivery timeline</h3>
        <div className="stack" role="list" aria-label="Delivery timeline">
          {(order.status === "CANCELLED" ? order.history.map((e) => e.status) : steps).map((state, i) => {
            const e = order.history.find((t) => t.status === state);
            const current = state === order.status;
            return (
              <div
                key={state}
                role="listitem"
                aria-current={current ? "step" : undefined}
                className={"milestone row " + (e ? "completed " : "") + (current ? "active" : "")}
              >
                <span>{e ? <Check /> : i + 1}</span>
                <b>{label(state)}</b>
                <small className="end">{e ? new Date(e.at).toLocaleTimeString("en-IN") : "Pending"}</small>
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
  const order = fresh?.order_id === id ? fresh : value;
  const watching = order && !terminal(order);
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
    refresh: () => {
      set(undefined);
      refresh();
    },
    set,
  };
}
export function StatusPage({ id, success }: { id: string; success: boolean }) {
  const { order: o, error, refresh, offline, set } = useTracking(id);
  const [review, confirm] = useState(false),
    [busy, lock] = useState(false);
  const { notice } = useApp();
  const { value: store } = useRead<Store>(o ? "restaurants/" + o.restaurant_id : undefined);
  if (error)
    return (
      <main className="narrow">
        <Problem retry={refresh}>{error}</Problem>
      </main>
    );
  if (!o) return <Busy text="Checking order…" />;
  async function cancel() {
    lock(true);
    try {
      set(await api<Order>("orders/" + id + "/cancel", {}));
    } catch (e) {
      notice(message(e));
      refresh();
    } finally {
      lock(false);
      confirm(false);
    }
  }
  const href = "/orders/" + id;
  const summary = (
    <section className="card stack">
      <div className="row between">
        <h3>Order details</h3>
        <small>#{id.slice(0, 8)}</small>
      </div>
      <strong>{store?.name || o.restaurant_id}</strong>
      {o.items.map((i) => (
        <div className="row" key={i.dish_id}>
          <DishImage name={i.name} cls="thumb" />
          <b className="grow">
            {i.quantity} × {i.name}
          </b>
          <strong>{money(i.quantity * i.unit_price_paise)}</strong>
        </div>
      ))}
      <div className="row between">
        <b>Amount</b>
        <h3>{money(o.total_paise)}</h3>
      </div>
      <p>
        <MapPin />
        {o.destination.address} · {o.destination.city}
      </p>
      <span>{label(o.status)} · Simulated delivery</span>
    </section>
  );
  return success && o.status !== "CANCELLED" ? (
    <main className="success centre stack narrow">
      <Art id={14} cls="mascot" />
      <h1>Your order is in!</h1>
      <p>Budget checked. We’ll keep you updated.</p>
      {summary}
      <Link className="btn" href={href}>
        Track my order <ArrowRight />
      </Link>
      <Link className="soft" href="/home">
        Continue exploring
      </Link>
    </main>
  ) : (
    <main className="wrap stack">
      <Back title="All orders" href="/orders" />
      <Breadcrumbs
        items={[
          { href: "/home", label: "Home" },
          { href: "/orders", label: "My Orders" },
          { label: "Order #" + id.slice(0, 8) },
        ]}
      />
      {offline && <Problem retry={refresh}>Tracking paused. Showing the last known status.</Problem>}
      <div className="two mainleft">
        <Live order={o} />
        <aside className="stack sticky">
          {summary}
          {o.can_cancel ? (
            <button className="soft danger" disabled={busy} onClick={() => confirm(true)}>
              Cancel order
            </button>
          ) : (
            <p>Cancellation is unavailable after preparation starts or once an order has ended.</p>
          )}
          <Link className="lav" href={"/genie?prompt=" + encodeURIComponent("Track order " + id)}>
            Track with Genie <Sparkles />
          </Link>
          <FeedbackAction order={o} />
        </aside>
      </div>
      {review && (
        <Sheet close={() => confirm(false)} title="Cancel this order?">
          {lines(o.items)}
          <b>
            {money(o.total_paise)} · {label(o.status)}
          </b>
          <button className="btn dangerbtn" disabled={busy} onClick={cancel}>
            Yes, cancel order
          </button>
          <button className="soft" onClick={() => confirm(false)}>
            Keep order
          </button>
        </Sheet>
      )}
    </main>
  );
}
function PurchaseRow({ o }: { o: Order }) {
  const { cart, mutate } = useApp();
  const store = useRead<Store>("restaurants/" + o.restaurant_id);
  return (
    <article className="row card orderrow">
      <DishImage name={o.items[0].name} cls="thumb" />
      <div className="grow">
        <b>{store.value?.name || o.restaurant_id}</b>
        <p>{o.items.map((i) => i.quantity + " × " + i.name).join(", ")}</p>
        <small>{new Date(o.history[0].at).toLocaleString("en-IN")}</small>
      </div>
      <b>{money(o.total_paise)}</b>
      <span className="soft">{label(o.status)}</span>
      <Link className="soft" href={"/orders/" + o.order_id}>
        {terminal(o) ? "View details" : "Track order"}
      </Link>
      {o.status === "DELIVERED" && (
        <FeedbackAction order={o} />
      )}
      {o.status === "DELIVERED" && (
        <button
          className="btn"
          onClick={() =>
            mutate({
              path: "orders/" + o.order_id + "/reorder",
              body: { cart_version: cart.version },
              description: "Reorder " + o.items.map((i) => i.name).join(", ") + "?",
            })
          }
        >
          <RotateCcw />
          Reorder
        </button>
      )}
    </article>
  );
}
export function Orders() {
  const [scope, choose] = useState("all"),
    [offset, next] = useState(0);
  const { value, error, refresh } = useRead<Order[]>("orders?scope=" + scope + "&limit=10&offset=" + offset);
  const past = useRead<Order[]>("orders?scope=past&limit=100");
  const favourite = past.value?.find((o) => o.status === "DELIVERED");
  return (
    <main className="wrap orderpage stack">
      <div className="row between">
        <h1>My orders</h1>
        <div className="chips">
          {["all", "current", "past"].map((key) => (
            <button
              aria-pressed={scope === key}
              key={key}
              onClick={() => {
                choose(key);
                next(0);
              }}
            >
              {label(key)}
            </button>
          ))}
        </div>
      </div>
      <p>Track simulated deliveries and revisit your past meals.</p>
      {favourite && scope !== "current" && (
        <section className="night row memory">
          <Art id={14} cls="mascot" />
          <div className="grow">
            <strong className="eyebrow">Meal memory</strong>
            <h2>Fancy your usual?</h2>
            <p>Based on your most recent delivered order.</p>
          </div>
          <PurchaseRow o={favourite} />
        </section>
      )}
      {error ? (
        <Problem retry={refresh}>{error}</Problem>
      ) : !value ? (
        <Busy />
      ) : !value.length ? (
        <Blank title="No orders here yet">
          <Link className="btn" href="/home">
            Explore food
          </Link>
        </Blank>
      ) : (
        value.map((o) => <PurchaseRow key={o.order_id} o={o} />)
      )}
      <div className="row centre">
        {offset > 0 && (
          <button className="soft" onClick={() => next(offset - 10)}>
            Previous
          </button>
        )}
        {value?.length === 10 && (
          <button className="soft" onClick={() => next(offset + 10)}>
            More orders
          </button>
        )}
      </div>
    </main>
  );
}
