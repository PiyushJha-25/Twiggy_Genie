"use client";
import { useEffect, useRef, useState } from "react";
import { Star, X } from "lucide-react";
import { api, Order, Store, message, useRead } from "./client";
import { Busy, DishImage, Problem, Sheet, useApp } from "./ui";

type Feedback = {
  order_id: string; overall: number; food: number; delivery: number;
  dish_ratings: Record<string, number>; tags: string[]; review: string;
  created_at: string; updated_at: string;
};
type ReviewResults = {
  count: number; average: number | null; distribution: Record<string, number>;
  dish_ratings: Record<string, { name: string; average: number; count: number }>;
  reviews: (Omit<Feedback, "order_id" | "updated_at">)[];
};
const positive = ["Great Taste", "Good Packaging", "Value for Money"];
const negative = ["Late Delivery", "Cold Food", "Poor Packaging"];
const starLabels = ["", "Very poor", "Poor", "Okay", "Good", "Excellent"];

function Stars({ value, onChange, title }: { value: number; onChange?: (rating: number) => void; title: string }) {
  return <div className="rating-stars" role={onChange ? "group" : undefined} aria-label={title}>
    {[1, 2, 3, 4, 5].map(score => onChange
      ? <button type="button" key={score} aria-label={title + ": " + score + " stars, " + starLabels[score]}
          aria-pressed={value === score} onClick={() => onChange(score)}>
          <Star fill={score <= value ? "currentColor" : "none"} />
        </button>
      : <Star key={score} aria-hidden="true" fill={score <= value ? "currentColor" : "none"} />)}
    <small>{value ? starLabels[value] : "Choose a rating"}</small>
  </div>;
}

export function FeedbackAction({ order, onSaved }: { order: Order; onSaved?: () => void }) {
  const { notice } = useApp();
  const { value, error, refresh } = useRead<Feedback | null>("orders/" + order.order_id + "/feedback");
  const [open, show] = useState(false);
  const [done, complete] = useState(false);
  const [overall, setOverall] = useState(0);
  const [food, setFood] = useState(0);
  const [delivery, setDelivery] = useState(0);
  const [dishes, setDishes] = useState<Record<string, number>>({});
  const [tags, setTags] = useState<string[]>([]);
  const [review, setReview] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [failure, fail] = useState("");
  const store = useRead<Store>(open ? "restaurants/" + order.restaurant_id : undefined);
  useEffect(() => {
    if (!open) return;
    setOverall(value?.overall || 0); setFood(value?.food || 0); setDelivery(value?.delivery || 0);
    setDishes(value?.dish_ratings || {}); setTags(value?.tags || []); setReview(value?.review || "");
  }, [open, value]);
  useEffect(() => {
    if (order.status !== "DELIVERED") return;
    const fromReminder = () => { if (location.hash === "#feedback") show(true); };
    fromReminder();
    window.addEventListener("hashchange", fromReminder);
    return () => window.removeEventListener("hashchange", fromReminder);
  }, [order.status]);
  if (order.status !== "DELIVERED") return null;
  const close = () => { show(false); complete(false); fail(""); };
  const allowed = overall <= 2 ? negative : positive;
  async function submit() {
    if (saving.current) return;
    if (!overall || !food || !delivery || order.items.some(item => !dishes[item.dish_id])) {
      fail("Rate the order, food, delivery and every dish."); return;
    }
    saving.current = true; setBusy(true); fail("");
    try {
      await api("orders/" + order.order_id + "/feedback",
        {overall, food, delivery, dish_ratings:dishes, tags:tags.filter(tag => allowed.includes(tag)), review},
        value?.overall ? "PATCH" : "POST");
      complete(true); notice(value?.overall ? "Your review changes were saved." : "Your review was submitted. Thank you!");
      refresh(); onSaved?.();
      window.dispatchEvent(new Event("twiggy:feedback-changed"));
    } catch (error) { fail(message(error)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <>
    {error ? <Problem retry={refresh}>{error}</Problem> :
      <button className={value?.overall ? "soft" : "btn"} onClick={() => show(true)}>
        <Star /> {value?.overall ? "Edit rating · " + value.overall + "/5" : "Rate Order"}
      </button>}
    {value?.overall && <small className="feedback-summary">Your review · {value.overall}/5 · {value.tags.join(", ") || "No tags"}
      {value.review && <span>{value.review}</span>}</small>}
    {open && <Sheet title={done ? "Thank you for your feedback" : value?.overall ? "Edit your review" : "Rate your order"} close={close}>
      <div className="feedback-sheet stack">
        {done ? <><div className="feedback-thanks"><Star fill="currentColor" /><h2>Thank you for rating your order!</h2>
          <p>Your feedback is saved and helps other customers choose.</p></div>
          <button className="btn" onClick={close}>Done</button></> :
          <><p>{store.value?.name || order.restaurant_id} · Delivered {new Date(order.history.at(-1)?.at || "").toLocaleDateString("en-IN")}</p>
            <label>Overall order<Stars title="Overall order" value={overall} onChange={setOverall} /></label>
            <label>Food quality<Stars title="Food quality" value={food} onChange={setFood} /></label>
            <label>Delivery experience<Stars title="Delivery experience" value={delivery} onChange={setDelivery} /></label>
            <b>Rate each dish</b>
            {order.items.map(item => <div className="row rating-dish" key={item.dish_id}>
              <DishImage name={item.name} cls="thumb" /><div><b>{item.name}</b>
                <Stars title={item.name} value={dishes[item.dish_id] || 0}
                  onChange={rating => setDishes({...dishes,[item.dish_id]:rating})} /></div></div>)}
            <b>What stood out?</b>
            <div className="chips">{allowed.map(tag => <button type="button" key={tag} aria-pressed={tags.includes(tag)}
              onClick={() => setTags(tags.includes(tag) ? tags.filter(x => x !== tag) : [...tags,tag])}>{tag}</button>)}</div>
            <label>Written review (optional)<textarea maxLength={1000} rows={3} value={review}
              onChange={event => setReview(event.target.value)} placeholder="Tell us about your order" /></label>
            {failure && <Problem>{failure}</Problem>}
            <button className="btn" disabled={busy} onClick={submit}>{busy ? "Saving…" : value?.overall ? "Save changes" : "Submit review"}</button>
          </>}
      </div>
    </Sheet>}
  </>;
}

export function FeedbackReminder() {
  const {value, error, refresh} = useRead<{order:Order | null}>("feedback/reminder");
  const order = value?.order;
  const store = useRead<Store>(order ? "restaurants/" + order.restaurant_id : undefined);
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState("");
  if (error || !order) return null;
  async function dismiss() {
    if (!order || busy) return;
    setBusy(true);
    try { await api("orders/" + order.order_id + "/feedback/dismiss", {}); refresh();
      window.dispatchEvent(new Event("twiggy:feedback-changed")); }
    catch (cause) { fail(message(cause)); }
    finally { setBusy(false); }
  }
  return <section className="card feedback-reminder">
    <DishImage name={order.items[0].name} />
    <div className="stack"><span className="eyebrow">Delivered order</span><h2>How was your last order?</h2>
      <b>{store.value?.name || order.restaurant_id}</b>
      <p>{order.items.map(item => item.quantity + " × " + item.name).join(", ")}</p>
      <small>Delivered {new Date(order.history.at(-1)?.at || "").toLocaleDateString("en-IN")}</small>
      <FeedbackAction order={order} onSaved={refresh} /></div>
    <button className="round" aria-label="Dismiss rating reminder" disabled={busy} onClick={dismiss}><X /></button>
    {failure && <Problem>{failure}</Problem>}
  </section>;
}

export function RestaurantReviews({ restaurantId, catalogueRating }: { restaurantId: string; catalogueRating: number }) {
  const [sort, setSort] = useState<"recent"|"highest"|"lowest">("recent");
  const [offset, setOffset] = useState(0);
  const {value, error, refresh} = useRead<ReviewResults>(
    "restaurants/" + restaurantId + "/reviews?sort=" + sort + "&limit=10&offset=" + offset);
  return <section className="card stack restaurant-reviews">
    <h2>Customer ratings &amp; reviews</h2>
    <p>Catalogue rating {catalogueRating}/5 · Twiggy customer ratings are based only on submitted delivered-order feedback.</p>
    {error ? <Problem retry={refresh}>{error}</Problem> : !value ? <Busy text="Loading reviews…" /> :
      !value.count ? <p>No customer reviews yet. Delivered customers can share their experience here.</p> :
      <><div className="row"><strong>{value.average}/5</strong><span>{value.count} verified order {value.count === 1 ? "review" : "reviews"}</span></div>
        <div className="rating-distribution">{[5,4,3,2,1].map(score => <div className="row" key={score}>
          <span>{score} ★</span><meter min={0} max={value.count} value={value.distribution[String(score)]} />
          <small>{value.distribution[String(score)]}</small></div>)}</div>
        <label>Sort reviews<select value={sort} onChange={event => {setSort(event.target.value as typeof sort);setOffset(0);}}>
          <option value="recent">Recent</option><option value="highest">Highest</option><option value="lowest">Lowest</option></select></label>
        {value.reviews.map((review,index) => <article className="review-item stack" key={review.created_at + index}>
          <div className="row between"><b>{review.overall}/5 · Delivered customer</b><small>{new Date(review.created_at).toLocaleDateString("en-IN")}</small></div>
          <small>Food {review.food}/5 · Delivery {review.delivery}/5</small>
          {review.tags.length > 0 && <div className="chips">{review.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}
          {review.review && <p>{review.review}</p>}
        </article>)}
        <div className="row">{offset > 0 && <button className="soft" onClick={() => setOffset(offset - 10)}>Previous</button>}
          {offset + 10 < value.count && <button className="soft" onClick={() => setOffset(offset + 10)}>Next</button>}</div>
        <div className="stack"><b>Dish ratings from delivered orders</b>
          {Object.entries(value.dish_ratings).map(([id,score]) => <p key={id}>{score.name} · {score.average}/5 from {score.count} ratings</p>)}</div>
      </>}
  </section>;
}
