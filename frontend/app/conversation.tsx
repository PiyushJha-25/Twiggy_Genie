"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowDown,
  CheckCircle,
  Clock,
  Globe,
  Home,
  PanelLeft,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api, Cart, Details, Failure, Order, Store, money, message, request, label, useClock, useRead } from "./client";
import {
  Art,
  Brand,
  Budget,
  Busy,
  Card,
  Countdown,
  Prompt,
  Problem,
  Rules,
  Sheet,
  Pick,
  useApp,
  useLeaveGuard,
  count,
  DishImage,
} from "./ui";
import { BasketSummary, Live, lines, useTracking } from "./purchase";
import { genieIdeas, mealPeriodAt } from "./recommend";
import { useSpeechOutput, useVoicePrefs, VoicePanel, voiceLanguageLabel } from "./voice";

type Turn = { message: string; text: string; revision: number; events: Frame[]; boundary?: boolean };
type Note = {
  name: string;
  index: number;
  ok?: boolean;
  code?: string;
  mode?: string;
  position: number;
  dish: Pick;
  order_id: string;
  text: string;
  revision: number;
  summary?: Record<string, unknown>;
  filters?: Record<string, string | number | string[]>;
  intent?: string;
};
type Frame = { event: string; data: Note };
type Summary = Details &
  Partial<Order> & {
    selected?: Pick;
    edit?: { action: string; dish_id: string; quantity: number; old_dish_id?: string };
    current?: Cart["items"];
    current_total_paise?: number;
    cart?: Cart;
    amount_paise?: number;
    expires_at?: string;
  };
type Review = { kind: string; nonce: string; deadline: number; summary: Summary };
type Thread = { revision: number; history: Turn[]; busy: boolean; confirmation?: Review; filters?: Record<string, string | number | string[]> };
const approvalNames: Record<string, string> = {
  budget: "Approve this exact budget exception",
  edit: "Approve cart edit",
  switch: "Replace my restaurant cart",
  cancel: "Confirm cancellation",
  checkout: "Approve checkout",
  high_value: "Yes, place this high-value order",
};

export async function readEvents(response: Response, receive: (name: string, payload: Note) => void) {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream"))
    throw Error("Invalid response");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    done = false;
  try {
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) throw Error("Stream ended without completion");
      buffer += chunk.value;
      buffer = buffer.replace(/\r\n/g, "\n");
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const rows = block.split("\n");
        const event = rows
          .find((x) => x.startsWith("event:"))
          ?.slice(6)
          .trim();
        const data = rows
          .filter((x) => x.startsWith("data:"))
          .map((x) => x.slice(5))
          .join("\n");
        if (event && data) {
          receive(event, JSON.parse(data));
          if (event === "done") {
            done = true;
            break;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
function ReviewCard({
  review: r,
  act,
  disabled,
}: {
  review: Review;
  act: (decision: "approve" | "decline") => void;
  disabled: boolean;
}) {
  const now = useClock();
  const { summary: s, kind } = r,
    cart = s.cart;
  const deadline = Math.min(r.deadline * 1000, s.expires_at ? Date.parse(s.expires_at) : Infinity);
  const total = s.proposed_total_paise ?? s.amount_paise ?? cart?.total_paise ?? s.total_paise;
  const button = approvalNames[kind];
  if (!button || now >= deadline)
    return <Problem>Review expired or unavailable. Ask Genie for a new review.</Problem>;
  return (
    <article className={"review card stack " + (kind === "budget" ? "over" : "")}>
      <strong className="eyebrow">
        <ShieldCheck />
        Explicit approval · {label(kind)}
      </strong>
      <h2>
        {kind === "budget"
          ? "That’s " + money(s.excess_paise || 0) + " over your budget"
          : kind === "high_value"
            ? "Please confirm once more"
            : kind === "cancel"
              ? "Cancel this order?"
              : kind === "switch"
                ? "Replace everything in this cart?"
                : kind === "edit"
                  ? "Review this edit"
                  : "Review your order"}
      </h2>
      {s.selected && s.edit && (
        <>
          <div className="row">
            <strong>
              {label(s.edit.action)} {s.edit.quantity} × {s.selected.name}
            </strong>
            <span>{money(s.selected.price_paise)} each</span>
          </div>
          {s.selected.restaurant && <b>{s.selected.restaurant}</b>}
          {!!s.current?.length && (
            <>
              <b>Current basket · {money(s.current_total_paise || 0)}</b>
              {lines(s.current)}
            </>
          )}
          {s.edit.old_dish_id && (
            <p>Replaces {s.current?.find((i) => i.dish_id === s.edit?.old_dish_id)?.name}</p>
          )}
        </>
      )}
      {kind === "switch" && <Problem>The current restaurant and all its items will be replaced.</Problem>}
      {kind === "budget" && (
        <>
          <p>
            Budget Lock {money(s.budget_paise || 0)}. Your saved budget stays the same. No order will be
            placed here.
          </p>
          {s.alternatives?.map((a) => (
            <p key={a.dish_id}>
              {a.name || "Reduce to " + a.quantity + (a.quantity === 1 ? " portion" : " portions")} ·{" "}
              {money(a.unit_price_paise || a.proposed_total_paise || 0)}
            </p>
          ))}
        </>
      )}
      {cart && (
        <>
          <div className="row between">
            <b>
              {cart.destination.address} · {cart.destination.city}
            </b>
            <span>{cart.eta?.minutes} min est.</span>
          </div>
          {cart.items.map((i) => (
            <div className="row between" key={i.dish_id}>
              <strong>
                {i.quantity} × {i.name}
              </strong>
              <b>{money(i.subtotal_paise)}</b>
            </div>
          ))}
          <Budget cart={cart} />
          <p>
            {label(cart.effective_diet)} · Excluded allergens:{" "}
            {cart.excluded_allergens.map(label).join(", ") || "None"}. Check ingredients directly with the
            kitchen.
          </p>
          {kind === "high_value" ? (
            <Problem>This separate approval places the simulated order above ₹2,000.</Problem>
          ) : (
            <small>This preview is for a simulated order. Check all items before you approve.</small>
          )}
        </>
      )}
      {s.order_id && (
        <>
          <b>
            #{s.order_id} · {label(s.status || "")}
          </b>
          {lines(s.items || [])}
        </>
      )}
      {total != null && <h3>Amount · {money(total)}</h3>}
      <Countdown end={deadline} />
      <div className="row">
        <button className={kind === "cancel" ? "btn dangerbtn" : "btn"} disabled={disabled} onClick={() => act("approve")}>
          {button}
        </button>
        <button disabled={disabled} className="soft" onClick={() => act("decline")}>
          Decline
        </button>
      </div>
      <Link className="link" href="/cart">
        Review cart and alternatives
      </Link>
    </article>
  );
}
const friendly: Record<string, string> = {
  MODEL_UNAVAILABLE: "The model is unavailable. Try again later or explore the menu.",
  QUOTA_LIMIT: "The free AI quota is exhausted. Browse dishes directly.",
  MODEL_UNCONFIGURED: "The chat provider is not configured on this server.",
  STALE_CART: "Your basket changed. Please request another review.",
  STALE_CONFIRMATION: "Cart, profile, destination or price changed. Request a fresh checkout preview.",
  INVALID_PLAN: "Please try a shorter request with one clear action.",
  CONFIRMATION_EXPIRED: "Checkout expired. Request a new preview.",
  CONFIRMATION_USED: "That checkout confirmation was already used. Check your orders before trying again.",
  EMPTY_CART: "Your cart is empty. Choose a dish first.",
  ALLERGEN_CONFLICT: "This conflicts with a saved allergen. Ask for another meal.",
  DIET_CONFLICT: "This conflicts with your diet. Ask for compatible options.",
  BUDGET_EXCEEDED: "This exceeds Budget Lock. Review a cheaper option or request a new budget review.",
  RESTAURANT_UNAVAILABLE: "This restaurant is unavailable. Search open restaurants for another meal.",
  RESTAURANT_CLOSED: "This restaurant is currently marked closed. Choose an open restaurant.",
  CART_REPLACEMENT_REQUIRED: "Switching restaurants needs a fresh explicit cart review.",
  MIXED_CART: "Your cart can contain one restaurant at a time. Review a restaurant switch first.",
  INVALID_BUDGET_APPROVAL: "That budget approval is invalid. Request a new budget review.",
  STALE_BUDGET_APPROVAL: "Your basket changed after the budget review. Ask for a fresh review.",
  ADDRESS_REQUIRED: "Add or select a delivery address before checkout.",
  TOO_LATE_TO_CANCEL: "Preparation has begun, so this simulated order can no longer be cancelled.",
  NO_MATCHES: "No eligible dishes match those filters. Change an optional preference to search again.",
  CONFIRMATION_REQUIRED: "Checkout needs a fresh preview and explicit approval.",
  CONFIRMATION_CONSUMED: "That checkout review was already used. Check your orders before trying again.",
  MODEL_REJECTED: "The AI provider could not plan this request. Try one shorter instruction.",
  TURN_INTERRUPTED: "The request stopped. Refresh the conversation and check cart or orders before continuing.",
  INVALID_ARGUMENTS: "Genie could not validate that request. Please clarify the dish or quantity.",
};
const activity: Record<string, string> = {
  view_cart: "Checking cart and saved rules…",
  search_restaurants: "Searching real menus…",
  get_menu: "Checking restaurant menu…",
  add_to_cart: "Updating your cart…",
  preview_order: "Preparing order review…",
  place_order: "Placing simulated order…",
  track_order: "Checking order status…",
  cancel_order: "Cancelling simulated order…",
};
function Transcript({
  turn,
  send,
  active,
  showOrderCard,
  slow = false,
  last,
  speaking = false,
  speechSupported = false,
  onRead,
  onStop,
}: {
  turn: Turn;
  send: (s: string) => void;
  active: boolean;
  showOrderCard: boolean;
  slow?: boolean;
  last: boolean;
  speaking?: boolean;
  speechSupported?: boolean;
  onRead?: () => void;
  onStop?: () => void;
}) {
  const { cart } = useApp();
  const calls = turn.events.filter((e) => e.event === "tool_call");
  const options = turn.events.filter((e) => e.event === "recommendation");
  const order = turn.events.find((e) => e.event === "order")?.data;
  const cartSnapshot = turn.events.find((e) => e.event === "cart")?.data as unknown as Cart | undefined;
  const error = turn.events.find((e) => e.event === "error")?.data.code;
  const planned = turn.events.find((e) => e.event === "planned");
  const planning = turn.events.some((e) => e.event === "planning");
  const runningCall = active
    ? calls.find(
        ({ data: t }) =>
          !turn.events.some((e) => e.event === "tool_result" && e.data.index === t.index),
      )
    : undefined;
  return (
    <article id={"turn-" + turn.revision} className="turn stack">
      <div className="bubble user">{turn.message}</div>
      <div className="row">
        <Art id={14} cls="genie-avatar" />
        <b>Twiggy Genie</b>
        {active && (
          <span className="shimmer" role="status">
            {runningCall ? activity[runningCall.data.name] || "Checking request…" :
              planned?.data.intent === "preview_order" ? "Preparing order review…" :
              planning ? (slow ? "Still understanding your request…" : "Understanding preferences…") : "Finishing response…"}
          </span>
        )}
      </div>
      {!!calls.length && (
        <details className="lav" open={active}>
          <summary>Finding your meal · {calls.length} tool calls</summary>
          {calls.map(({ data: t }, i) => {
            const result = turn.events.find(
              (e) => e.event === "tool_result" && e.data.index === t.index,
            )?.data;
            return (
              <div className="trace" key={i}>
                {result?.ok ? <CheckCircle /> : <Clock />}
                <b>{t.name}</b>
                <small>
                  {result?.code ||
                    (!result
                      ? active
                        ? "Running…"
                        : "Interrupted"
                      : Object.entries(result.summary || {})
                          .map(
                            ([k, v]) => label(k) + " " + (k.includes("paise") ? money(Number(v)) : String(v)),
                          )
                          .join(" · ") || "Complete")}
                </small>
              </div>
            );
          })}
        </details>
      )}
      {turn.text && <p className="bubble">{turn.text}</p>}
      {cartSnapshot && <div className="lav row between chat-cart-result" role="status">
        <span><ShoppingBag /> {count(cartSnapshot)} items · {money(cartSnapshot.total_paise)}
          {cartSnapshot.remaining_paise != null && ` · ${money(cartSnapshot.remaining_paise)} Budget Lock remaining`}</span>
        <Link href="/cart" className="link">View cart <ArrowRight /></Link>
      </div>}
      {turn.text && !active && speechSupported && onRead && (
        <div className="row turnvoice">
          <button
            type="button"
            className="soft"
            aria-label={speaking ? "Stop reading this reply" : "Read this reply aloud"}
            onClick={speaking ? onStop : onRead}
          >
            {speaking ? <VolumeX /> : <Volume2 />}
            {speaking ? "Stop reading" : "Read aloud"}
          </button>
        </div>
      )}
      {error && (
        <Problem>
          {friendly[error] ||
            "We couldn’t finish that request. Your saved cart and orders are unchanged unless a confirmation appears. Try again or check your orders."}{" "}
          <Link href="/orders">Check orders</Link>
        </Problem>
      )}
      {!!options.length && (
        <div className="recs">
          {options.map(({ data }) => (
            <Card
              key={data.position}
              dish={data.dish}
              position={data.position}
              readOnly={!last}
              reasonChips={[
                "Diet checked at suggestion",
                data.dish.available ? "Open at suggestion" : "Unavailable at suggestion",
                `${data.dish.eta.minutes} min estimated`,
              ]}
              reason={`Catalogue price at the time of this suggestion: ${money(data.dish.price_paise)} at ${data.dish.restaurant || "this restaurant"}. ${data.dish.eta.minutes} minutes was an estimate. The backend checked your saved diet and listed allergens; confirm ingredients and cross-contact with the restaurant.`}
              select={
                last
                  ? () => send("Add option " + data.position + " to my cart")
                  : undefined
              }
            />
          ))}
        </div>
      )}
      {last && !!options.length && <div className="chips chat-followups" role="group" aria-label="Follow-up ideas">
        <button onClick={() => send("Show cheaper options")}>Show cheaper options</button>
        <button onClick={() => send("Show alternatives")}>Show alternatives</button>
        {!!cart.items.length && <button onClick={() => send("Review my order")}>Review checkout</button>}
      </div>}
      {last && planned?.data && "intent" in planned.data && planned.data.intent === "clarify" && (
        <div className="chips">
          {["Something spicy", "Something light", "Comfort food", "Something sweet"].map((d) => (
            <button onClick={() => send(d)} key={d}>
              {d}
            </button>
          ))}
        </div>
      )}
      {order?.order_id && !active && (showOrderCard
        ? <CurrentOrder id={order.order_id} send={send} disabled={!last} />
        : <Link href={"/orders/" + order.order_id} className="lav">View simulated order <ArrowRight /></Link>)}
    </article>
  );
}
function CurrentOrder({ id, send, disabled }: { id: string; send: (message: string) => void; disabled: boolean }) {
  const { order, error, offline, refresh } = useTracking(id);
  const { value: store } = useRead<Store>(order ? "restaurants/" + order.restaurant_id : undefined);
  return error || offline ? (
    <Problem retry={refresh}>{error || "Status paused. Showing the last known order status."}</Problem>
  ) : !order ? (
    <Busy />
  ) : (
    <section className="stack">
      <div className="row between">
        <Link href={"/orders/" + id} className="link">
          Order #{id.slice(0, 8)} · Details
        </Link>
        {order.can_cancel && (
          <button className="soft danger" disabled={disabled} onClick={() => send("Cancel my current order")}>
            Ask Genie to cancel
          </button>
        )}
      </div>
      <Live order={order} store={store} />
    </section>
  );
}

export function Conversation() {
  const { profile, cart, refresh, notice } = useApp();
  const [thread, update] = useState<Thread>(),
    [error, fail] = useState(""),
    [draft, set] = useState<Turn>(),
    [running, lock] = useState(false);
  const [filter, find] = useState(""),
    [pane, open] = useState(""),
    [bottom, follow] = useState(true),
    [start, begin] = useState(0);
  const [draftText, prefill] = useState(""),
    [voiceDraft, setVoiceDraft] = useState(""),
    [speakingRevision, setSpeakingRevision] = useState<number | null>(null),
    [slow, setSlow] = useState(false);
  const past = useRead<Order[]>("orders?scope=past&limit=5");
  const usual = past.value?.find((o) => o.status === "DELIVERED");
  const { prefs: voicePrefs, save: saveVoicePrefs } = useVoicePrefs(profile.language);
  const {
    supported: speechSupported,
    speak: speakText,
    stop: stopSpeaking,
  } = useSpeechOutput(voicePrefs);
  const live = useRef<AbortController | null>(null),
    feed = useRef<HTMLDivElement>(null),
    processing = useRef(false);
  const voicePrefsRef = useRef(voicePrefs);
  const speakTextRef = useRef(speakText);
  voicePrefsRef.current = voicePrefs;
  speakTextRef.current = speakText;
  useEffect(() => {
    stopSpeaking();
    setSpeakingRevision(null);
  }, [voicePrefs.language, voicePrefs.rate, voicePrefs.voiceURI, stopSpeaking]);
  const read = useCallback(async (signal?: AbortSignal) => {
    const state = await api<Thread>("genie/history", undefined, "GET", signal);
    update(state);
    set(undefined);
    fail("");
    return state;
  }, []);
  useEffect(() => {
    const seed = new URLSearchParams(location.search).get("prompt") || sessionStorage.getItem("meal-draft");
    if (seed) {
      prefill(seed.slice(0, 1000));
      sessionStorage.removeItem("meal-draft");
      window.history.replaceState(window.history.state, "", "/genie");
    }
    const controller = new AbortController();
    read(controller.signal).catch((e) => {
      if (!controller.signal.aborted) fail(message(e));
    });
    return () => {
      controller.abort();
      live.current?.abort();
    };
  }, [read]);
  useEffect(() => {
    if (!thread?.busy || running) return;
    const t = setTimeout(
      () =>
        read()
          .then(() => refresh())
          .catch((e) => fail(message(e))),
      3000,
    );
    return () => clearTimeout(t);
  }, [thread, running, read, refresh]);
  const records = thread?.history || [];
  const current = records.reduce((n, t, i) => (t.boundary ? i + 1 : n), 0);
  const offset = start < 0 ? -start - 1 : current;
  const turns = records.slice(offset);
  const trackedOrders = new Set<string>();
  const trackingTurns = new Set<number>();
  for (const turn of turns) {
    const id = turn.events.find((event) => event.event === "order")?.data.order_id;
    if (id && !trackedOrders.has(id)) {
      trackedOrders.add(id);
      trackingTurns.add(turn.revision);
    }
  }
  const hasMessages = turns.some((t) => !t.boundary) || !!draft;
  const jumpLatest = useCallback(() => {
    follow(true);
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, []);
  useEffect(() => {
    if (bottom && hasMessages && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [thread, draft, bottom, hasMessages, start]);
  useEffect(() => {
    if (!running) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [running]);
  async function reconcile() {
    try {
      await read();
      await refresh();
    } catch (e) {
      fail(message(e));
    }
  }
  const blocked = running || !!thread?.busy || !!error;
  function stopReading() {
    stopSpeaking();
    setSpeakingRevision(null);
  }
  function readReply(text: string, revision: number) {
    const clean = text.trim();
    if (!clean || !speechSupported) return;
    const started = speakText(clean, {
      onStart: () => setSpeakingRevision(revision),
      onEnd: () => setSpeakingRevision((current) => (current === revision ? null : current)),
    });
    setSpeakingRevision(started ? revision : null);
  }
  function toggleReply(text: string, revision: number) {
    if (speakingRevision === revision) stopReading();
    else readReply(text, revision);
  }
  async function submit(body: { message: string } | { decision: "approve" | "decline"; nonce: string }) {
    if (processing.current || blocked || !thread) return;
    stopReading();
    processing.current = true;
    const controller = (live.current = new AbortController());
    const buffer: Turn = {
      revision: thread.revision + 1,
      message: "message" in body ? body.message : body.decision,
      text: "",
      events: [],
    };
    let ok = false,
      finished = false,
      replacement: Review | undefined;
    begin(0);
    open("");
    lock(true);
    follow(true);
    set(buffer);
    try {
      const response = await request(
        "genie/stream",
        { revision: thread.revision, ...body },
        "POST",
        controller.signal,
      );
      await readEvents(response, (event, data) => {
        if (event === "text_delta") buffer.text += data.text;
        else if (event === "confirmation") replacement = data as unknown as Review;
        else if (event === "done") {
          finished = true;
          ok = !!data.ok;
          update({
            ...thread,
            history: [...thread.history, buffer],
            confirmation: ok ? replacement : undefined,
            filters: [...buffer.events].reverse().find((row) => row.event === "constraints")?.data.filters || thread.filters,
            revision: data.revision,
          });
        } else buffer.events = [...buffer.events, { event, data }];
        if (!finished) set({ ...buffer });
      });
      set(undefined);
      const reply = buffer.text.trim();
      if (ok && reply && voicePrefsRef.current.autoRead) {
        const started = speakTextRef.current(reply, {
          onStart: () => setSpeakingRevision(buffer.revision),
          onEnd: () => setSpeakingRevision((current) => (current === buffer.revision ? null : current)),
        });
        setSpeakingRevision(started ? buffer.revision : null);
      }
      await refresh();
      if (!ok) await read();
    } catch (cause) {
      if (controller.signal.aborted) {
        set(undefined);
        await reconcile();
        notice("Stream stopped. Showing the latest saved state.");
      } else {
        fail(cause instanceof Failure && cause.code === "401"
          ? "Your session expired. Sign in again, then review the latest cart and orders."
          : cause instanceof Failure && cause.code === "409"
            ? "Another turn or review changed this conversation. Refresh its saved state before continuing."
            : "Connection interrupted. Refresh history, cart and orders before continuing. Your action may already have completed.");
        await Promise.allSettled([refresh(), api("orders?scope=current")]);
      }
    } finally {
      processing.current = false;
      live.current = null;
      lock(false);
    }
  }
  const send = (text: string) => {
    if (thread?.confirmation) {
      notice("Approve or decline your review first.");
      return;
    }
    void submit({ message: text });
  };
  function openVoice() {
    if (draftText.trim() && !voiceDraft.trim()) {
      setVoiceDraft(draftText.trim().slice(0, 1000));
      prefill("");
    }
    open("voice");
  }
  function closeVoice() {
    if (voiceDraft.trim()) {
      prefill((current) =>
        (current.trim() ? current + " " + voiceDraft.trim() : voiceDraft.trim()).slice(0, 1000),
      );
      setVoiceDraft("");
    }
    open("");
  }
  function sendVoice(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setVoiceDraft("");
    open("");
    send(clean);
  }
  async function newThread() {
    if (!thread || blocked || processing.current) return;
    stopReading();
    setVoiceDraft("");
    processing.current = true;
    lock(true);
    try {
      update(await api<Thread>("genie/new", { revision: thread.revision }));
      begin(0);
      prefill("");
      open("");
    } catch (e) {
      fail(message(e));
    } finally {
      processing.current = false;
      lock(false);
    }
  }
  const rail = (
    <div className="stack">
      <div className="row between">
        <Brand home="/home" />
        <Link aria-label="Home" href="/home">
          <Home />
        </Link>
      </div>
      <button className="btn" onClick={newThread} disabled={!thread || blocked || !!thread.confirmation}>
        <Plus /> New chat
      </button>
      <div className="field">
        <Search />
        <input
          placeholder="Search conversations"
          aria-label="Search conversation history"
          value={filter}
          onChange={(e) => find(e.target.value)}
        />
      </div>
      <small>Recent conversations</small>
      <div className="railitems">
        {records
          .map((t, i) => ({ t, i }))
          .filter(({ t }) => !t.boundary && t.message.toLowerCase().includes(filter.toLowerCase()))
          .reverse()
          .map(({ t, i }) => (
            <button
              className="truncate"
              key={t.revision}
              onClick={() => {
                open("");
                follow(false);
                begin(-1 - i);
                setTimeout(() => document.getElementById("turn-" + t.revision)?.scrollIntoView(), 50);
              }}
            >
              {t.message}
            </button>
          ))}
      </div>
      <div className="stack base">
        <Link href="/orders">
          <ReceiptText />
          My Orders
        </Link>
        <Link href="/profile">
          <ShieldCheck />
          Food Preferences
        </Link>
        <Link href="/settings/assistants">
          <Settings />
          Connected assistants
        </Link>
        <Link href="/profile" className="row">
          <span className="avatar">{profile.full_name?.[0]}</span>
          {profile.full_name}
          <Settings />
        </Link>
      </div>
    </div>
  );
  const tray = (
    <div className="stack">
      <div className="row between">
        <h3>
          <ShoppingBag /> Your cart
        </h3>
        <b>{count(cart)}</b>
      </div>
      <BasketSummary cart={cart} editable />
    </div>
  );
  const activeReview = thread?.confirmation;
  const filters = [...(draft?.events || [])].reverse().find((row) => row.event === "constraints")?.data.filters || thread?.filters || {};
  const exclusions = [...new Set([...profile.allergens, ...(Array.isArray(filters.allergens) ? filters.allergens : [])])];
  const extraCap = Number(filters.max_price_paise);
  const activeConstraints = [
    `Delivery: ${profile.city}`,
    filters.city && filters.city !== profile.city ? `Searching: ${filters.city}` : "",
    `${label(String(filters.diet || profile.diet))} diet`,
    exclusions.length ? `Avoid listed: ${exclusions.map(label).join(", ")}` : "",
    `Budget Lock: ${money(profile.budget * 100)}`,
    Number.isFinite(extraCap) && extraCap > 0 && extraCap < profile.budget * 100 ? `Chat cap: ${money(extraCap)}` : "",
    filters.cuisine ? `${filters.cuisine} cuisine` : "",
    filters.spice_level != null ? `Spice ${filters.spice_level}/5` : "",
    filters.max_eta_minutes ? `ETA ≤${filters.max_eta_minutes} min est.` : "",
  ].filter(Boolean);
  const period = mealPeriodAt();
  const greetingName = profile.full_name?.split(" ")[0] || "foodie";
  const latestReplyTurn = [...records].reverse().find((t) => t.text.trim());
  useLeaveGuard(!!activeReview, "Your Genie review is still pending. Leave and discard it?");
  useEffect(() => {
    if (!activeReview || running) return;
    const end = Math.min(
      activeReview.deadline * 1000,
      activeReview.summary.expires_at ? Date.parse(activeReview.summary.expires_at) : Infinity,
    );
    const timer = setTimeout(
      () => {
        update((prev) =>
          prev?.confirmation?.nonce === activeReview.nonce ? { ...prev, confirmation: undefined } : prev,
        );
        fail("The review expired. Refresh your chat and ask for a new preview.");
      },
      Math.max(100, end - Date.now() + 500),
    );
    return () => clearTimeout(timer);
  }, [activeReview, running, read]);
  return (
    <main id="main-content" tabIndex={-1} className="workspace">
      <aside className="rail">{rail}</aside>
      <section className="chat">
        <div className="chatbar row between">
          <button aria-label="Conversations" onClick={() => open("history")}>
            <PanelLeft />
          </button>
          <Brand home="/home" />
          <button onClick={() => open("cart")}>
            <ShoppingBag />
            {count(cart)}
          </button>
        </div>
        <div className="chat-constraints chips" aria-label="Active food and delivery constraints">
          {activeConstraints.map((constraint) => <span key={constraint}>{constraint}</span>)}
        </div>
        <div
          className="feed"
          ref={feed}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow(!hasMessages || el.scrollHeight - el.scrollTop - el.clientHeight < 100);
          }}
        >
          {start < 0 && (
            <button
              className="soft"
              onClick={() => {
                begin(0);
                requestAnimationFrame(jumpLatest);
              }}
            >
              Return to current chat
            </button>
          )}
          {!thread && !error ? (
            <Busy />
          ) : !turns.length && !draft ? (
            <div className="greeting stack">
              <Art id={14} cls="mascot" />
              <h1>
                {period.greeting},
                <br />
                {greetingName}?
              </h1>
              <p>{period.detail} Tell me your cravings, budget or dietary needs.</p>
              <div className="grid2">
                {genieIdeas(period, profile).map(([headline, prompt, img]) => (
                  <button key={headline} className="card row" onClick={() => send(prompt)}>
                    <Art id={img} />
                    <div>
                      <h3>{headline}</h3>
                      <small>{prompt}</small>
                    </div>
                  </button>
                ))}
              </div>
              {usual && (
                <section className="lav memory-chat row">
                  <DishImage name={usual.items[0]?.name || "meal"} cls="thumb" />
                  <div className="grow">
                    <small>
                      <Sparkles /> Meal memory
                    </small>
                    <b>{usual.items.map((i) => i.name).join(", ")}</b>
                    <p>Your most recent delivered order.</p>
                  </div>
                  <button
                    className="btn small"
                    onClick={() => send("Find " + usual.items.map((i) => i.name).join(" and "))}
                  >
                    Find it again
                  </button>
                </section>
              )}
              <div className="row centre">
                <Rules profile={profile} />
                <Link href="/profile" className="link">
                  Edit preferences
                </Link>
              </div>
            </div>
          ) : (
            turns.map((t) =>
              t.boundary ? (
                <hr key={t.revision} />
              ) : (
                <Transcript
                  key={t.revision}
                  turn={t}
                  send={send}
                  last={t.revision === thread?.revision && !blocked && !activeReview}
                  active={false}
                  showOrderCard={trackingTurns.has(t.revision)}
                  speaking={speakingRevision === t.revision}
                  speechSupported={speechSupported}
                  onRead={() => toggleReply(t.text, t.revision)}
                  onStop={stopReading}
                />
              ),
            )
          )}
          {draft && <Transcript turn={draft} send={send} last={false} active={running} showOrderCard={false} slow={slow} />}
          {thread?.busy && !running && (
            <p role="status">Finishing a previous request… Checking again shortly.</p>
          )}
          {activeReview && !running && !error && (
            <ReviewCard
              review={activeReview}
              disabled={blocked}
              act={(decision) => submit({ decision, nonce: activeReview.nonce })}
            />
          )}
          {error && (
            <Problem retry={reconcile}>
              {error} <Link href="/orders">My orders</Link>
            </Problem>
          )}
        </div>
        <footer className="composer stack">
          <div className="row between">
            {!bottom && hasMessages && (
              <button className="soft" onClick={jumpLatest}>
                <ArrowDown />
                Jump to latest
              </button>
            )}
            <button className="mobile soft" onClick={() => open("cart")}>
              Cart · {money(cart.total_paise)} · {count(cart)} {count(cart) === 1 ? "portion" : "portions"}
            </button>
            {running && (
              <button className="soft" onClick={() => live.current?.abort()}>
                <Square />
                Stop stream
              </button>
            )}
          </div>
          {activeReview ? (
            <button className="btn" disabled={blocked} onClick={jumpLatest}>
              Jump to pending review
            </button>
          ) : (
            <Prompt
              initial={draftText}
              key={draftText}
              onSend={send}
              disabled={blocked || !thread}
              voice={openVoice}
            />
          )}
          <div className="row centre">
            <small>Genie checks your rules before ordering.</small>
            <button className="link" onClick={openVoice}>
              <Globe />
              {voiceLanguageLabel(voicePrefs.language)}
            </button>
          </div>
        </footer>
      </section>
      <aside className="tray">{tray}</aside>
      {pane && (
        <Sheet
          title={pane === "voice" ? "Voice & Hinglish" : label(pane)}
          close={() => (pane === "voice" ? closeVoice() : open(""))}
        >
          {pane === "history" ? (
            rail
          ) : pane === "cart" ? (
            tray
          ) : (
            <VoicePanel
              prefs={voicePrefs}
              savePrefs={saveVoicePrefs}
              transcript={voiceDraft}
              setTranscript={setVoiceDraft}
              onSend={sendVoice}
              onClose={closeVoice}
              onStartListening={stopReading}
              disabled={blocked || !thread}
              busy={running}
              speaking={speakingRevision !== null}
              speechSupported={speechSupported}
              replyText={latestReplyTurn?.text || ""}
              reviewPending={!!activeReview}
              onReadReply={() =>
                latestReplyTurn && readReply(latestReplyTurn.text, latestReplyTurn.revision)
              }
              onStopSpeaking={stopReading}
            />
          )}
        </Sheet>
      )}
    </main>
  );
}
