"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Search,
  Star,
  ArrowUpRight,
  X,
  ShoppingBag,
  Check,
  CircleAlert,
  Clock,
  History,
  Leaf,
  MessageCircle,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Truck,
  Wallet,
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
  const [pending, setPending] = useState<{ idea?: string } | null>(null);
  const navigating = useRef(false);
  const go = (s: string, idea?: string) => {
    if (navigating.current) return;
    navigating.current = true;
    setPending({ idea });
    sessionStorage.setItem("meal-draft", s);
    router.push(landing ? "/signup" : "/genie");
  };
  return (
    <div className="stack">
      <Prompt onSend={(s) => go(s)} disabled={!!pending} busy={!!pending} />
      <div className="chips" aria-busy={pending ? true : undefined}>
        {ideas.map((x) => (
          <button
            type="button"
            key={x}
            disabled={!!pending}
            aria-busy={pending?.idea === x || undefined}
            onClick={() => go(x, x)}
          >
            {pending?.idea === x ? <><span className="spinner" aria-hidden="true" />Opening…</> : x}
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
const landingPromptIdeas = [
  ["Under ₹300", "Something spicy and vegetarian under ₹300"],
  ["Ready in 30 mins", "Find something that arrives within 30 minutes"],
  ["Surprise me", "Surprise me with something comforting and peanut-free"],
] as const;

function LandingAsk() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const navigating = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const go = (text: string, idea?: string) => {
    if (navigating.current) return;
    navigating.current = true;
    setPending(idea || "send");
    sessionStorage.setItem("meal-draft", text);
    router.push("/signup");
  };
  return (
    <div className="lp-ask">
      <form
        className="lp-prompt"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending && value.trim()) go(value.trim());
        }}
      >
        <Sparkles aria-hidden="true" />
        <input
          ref={input}
          id="landing-prompt-input"
          aria-label="Ask Genie what you are craving"
          placeholder="Something spicy under ₹300..."
          value={value}
          disabled={!!pending}
          onChange={(e) => setValue(e.target.value)}
          maxLength={1000}
        />
        <button
          type="button"
          className="lp-mic"
          aria-label="Use a Hinglish voice prompt example"
          disabled={!!pending}
          onClick={() => {
            setValue("Bhai kuch spicy veg manga de, ₹300 ke andar.");
            input.current?.focus();
          }}
        >
          <Mic aria-hidden="true" />
        </button>
        <button
          type="submit"
          className="lp-send"
          aria-label={pending === "send" ? "Opening Genie" : "Send request to Genie"}
          aria-busy={pending === "send" || undefined}
          disabled={!!pending || !value.trim()}
        >
          {pending === "send" ? <span className="spinner" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
        </button>
      </form>
      <div className="lp-chips" aria-busy={pending && pending !== "send" ? true : undefined}>
        {landingPromptIdeas.map(([label, prompt]) => (
          <button
            type="button"
            key={label}
            disabled={!!pending}
            aria-busy={pending === label || undefined}
            onClick={() => go(prompt, label)}
          >
            {pending === label ? (
              <>
                <span className="spinner" aria-hidden="true" /> Opening…
              </>
            ) : (
              label
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

const landingDishes = [
  {
    store: "Royal Co 19",
    name: "Schezwan Fried Rice",
    price: "₹228",
    art: "plate0",
    reason: "Vegetarian · No peanut listed · ₹72 under ₹300",
  },
  {
    store: "Dosa Co 25",
    name: "Kadai Paneer",
    price: "₹272",
    art: "plate1",
    reason: "Vegetarian · Spice 4/5 · Dairy listed · ₹28 under ₹300",
  },
  {
    store: "Urban Junction 109",
    name: "Pav Bhaji Large",
    price: "₹92",
    art: "plate2",
    reason: "Vegetarian · Street food favourite · ₹208 under ₹300",
  },
  {
    store: "Chaat Hub 1",
    name: "Rava Upma Regular",
    price: "₹228",
    art: "plate3",
    reason: "Vegetarian · No peanut listed · ₹72 under ₹300",
  },
] as const;

function LandingDishCard({ dish }: { dish: (typeof landingDishes)[number] }) {
  const [reason, setReason] = useState(false);
  const [added, setAdded] = useState(false);
  return (
    <article className="lp-dish lp-reveal">
      <div className="lp-dish-art">
        <Art id={dish.art} alt={`${dish.name} — illustrative food preview`} />
      </div>
      <div className="lp-dish-body">
        <div className="lp-dish-meta">
          <span>{dish.store}</span>
          <span className="lp-veg" aria-label="Vegetarian preview">
            <Leaf aria-hidden="true" />
          </span>
        </div>
        <div className="lp-dish-title">
          <h3>{dish.name}</h3>
          <b>{dish.price}</b>
        </div>
        <div className="lp-dish-actions">
          <button type="button" aria-expanded={reason} onClick={() => setReason((v) => !v)}>
            Why this meal
          </button>
          <button type="button" className="lp-add" disabled={added} onClick={() => setAdded(true)}>
            {added ? "Added" : "Add"}
          </button>
        </div>
        {reason && <p className="lp-dish-reason">{dish.reason}</p>}
      </div>
    </article>
  );
}

export function Welcome() {
  const [confirmed, setConfirmed] = useState(false);
  const [budgetMode, setBudgetMode] = useState<"default" | "cheaper">("default");
  const [whyOpen, setWhyOpen] = useState(true);
  const [voicePlaying, setVoicePlaying] = useState(true);
  const [reordered, setReordered] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const heroStage = useRef<HTMLDivElement>(null);
  const budget = budgetMode === "cheaper" ? { total: 92, remaining: 208, used: 31 } : { total: 228, remaining: 72, used: 76 };
  const startChatting = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => document.getElementById("landing-prompt-input")?.focus(), 350);
  };

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: (() => void)[] = [];

    const reveal = Array.from(root.querySelectorAll<HTMLElement>(".lp-reveal"));
    if (reduce) {
      reveal.forEach((el) => el.classList.add("is-visible"));
    } else {
      root.classList.add("lp-motion");
      cleanups.push(() => root.classList.remove("lp-motion"));
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: "0px 0px -36px 0px" },
      );
      reveal.forEach((el) => observer.observe(el));
      cleanups.push(() => observer.disconnect());
    }

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!reduce && finePointer) {
      const stage = heroStage.current;
      if (stage) {
        const layers = Array.from(stage.querySelectorAll<HTMLElement>("[data-parallax-depth]"));
        let tx = 0;
        let ty = 0;
        let x = 0;
        let y = 0;
        let raf = 0;
        const paint = () => {
          x += (tx - x) * 0.1;
          y += (ty - y) * 0.1;
          layers.forEach((layer) => {
            const depth = Number(layer.dataset.parallaxDepth || 12);
            layer.style.setProperty("--parallax-x", `${(-x * depth * 0.42).toFixed(2)}px`);
            layer.style.setProperty("--parallax-y", `${(-y * depth * 0.42).toFixed(2)}px`);
          });
          if (Math.abs(tx - x) > 0.002 || Math.abs(ty - y) > 0.002) {
            raf = requestAnimationFrame(paint);
          } else {
            x = tx;
            y = ty;
            raf = 0;
          }
        };
        const kick = () => {
          if (!raf) raf = requestAnimationFrame(paint);
        };
        const onMove = (event: PointerEvent) => {
          const rect = stage.getBoundingClientRect();
          tx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
          ty = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
          kick();
        };
        const onLeave = () => {
          tx = 0;
          ty = 0;
          kick();
        };
        stage.addEventListener("pointermove", onMove);
        stage.addEventListener("pointerleave", onLeave);
        cleanups.push(() => {
          stage.removeEventListener("pointermove", onMove);
          stage.removeEventListener("pointerleave", onLeave);
          cancelAnimationFrame(raf);
          layers.forEach((layer) => {
            layer.style.removeProperty("--parallax-x");
            layer.style.removeProperty("--parallax-y");
          });
        });
      }

      root.querySelectorAll<HTMLElement>(".lp-tilt").forEach((card) => {
        let raf = 0;
        let rx = 0;
        let ry = 0;
        let sx = 50;
        let sy = 50;
        const paint = () => {
          raf = 0;
          card.style.setProperty("--tilt-x", `${rx.toFixed(2)}deg`);
          card.style.setProperty("--tilt-y", `${ry.toFixed(2)}deg`);
          card.style.setProperty("--spot-x", `${sx.toFixed(1)}%`);
          card.style.setProperty("--spot-y", `${sy.toFixed(1)}%`);
        };
        const onMove = (event: PointerEvent) => {
          const rect = card.getBoundingClientRect();
          const nx = (event.clientX - rect.left) / rect.width - 0.5;
          const ny = (event.clientY - rect.top) / rect.height - 0.5;
          rx = -ny * 5;
          ry = nx * 6;
          sx = (nx + 0.5) * 100;
          sy = (ny + 0.5) * 100;
          if (!raf) raf = requestAnimationFrame(paint);
        };
        const onLeave = () => {
          rx = 0;
          ry = 0;
          sx = 50;
          sy = 50;
          if (!raf) raf = requestAnimationFrame(paint);
        };
        card.addEventListener("pointermove", onMove);
        card.addEventListener("pointerleave", onLeave);
        cleanups.push(() => {
          card.removeEventListener("pointermove", onMove);
          card.removeEventListener("pointerleave", onLeave);
          cancelAnimationFrame(raf);
          ["--tilt-x", "--tilt-y", "--spot-x", "--spot-y"].forEach((prop) => card.style.removeProperty(prop));
        });
      });
    }

    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return (
    <div className="landing-page" ref={pageRef}>
      <div className="night landing">
        <header className="bar">
          <div className="wrap row between">
            <Brand />
            <nav className="row" aria-label="Main navigation">
              <a href="#food">Explore Food</a>
              <a href="#how">How It Works</a>
              <a href="#features">Features</a>
              <a href="#ai-assistants">For AI Assistants</a>
            </nav>
            <div className="row">
              <Link href="/login">Log In</Link>
              <Link className="btn lime" href="/signup">
                Get Started
              </Link>
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="wrap landinghero">
          <div className="stack lp-hero-copy">
            <span className="hello">
              <Sparkles aria-hidden="true" /> Meet your AI food companion
            </span>
            <h1>
              Craving
              <br />
              something?
              <br />
              <em>Just ask Genie.</em>
            </h1>
            <p>Tell Genie what you’re craving. Get food that fits your taste, your budget and your lifestyle.</p>
            <LandingAsk />
            <Link href="/search" className="explorelink">
              Or explore restaurants <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <div className="heroart lp-hero-art">
            <div className="lp-hero-stage" ref={heroStage}>
              <div className="lp-hero-layer lp-hero-glow" data-parallax-depth="8" aria-hidden="true">
                <span className="lp-radial-glow" />
                <StarSpark className="lp-spark s1" />
                <StarSpark className="lp-spark s2" />
                <i className="lp-mote m1" />
                <i className="lp-mote m2" />
              </div>
              <div className="lp-hero-layer lp-hero-main" data-parallax-depth="18">
                <Art
                  id="/art/landing-hero.jpg"
                  cls="lp-hero-image"
                  alt="Genie floating above a steaming bowl of biryani, pizza, noodles, chilli and mint leaves"
                  eager
                />
              </div>
              <div className="lp-hero-layer lp-hero-motes" data-parallax-depth="28" aria-hidden="true">
                <StarSpark className="lp-spark s3" />
                <StarSpark className="lp-spark s4" />
                <i className="lp-mote m3" />
              </div>
              <div className="lp-hero-layer lp-hero-cards" data-parallax-depth="38">
                <div className="lp-float-card lp-float-budget">
                  <div className="lp-fc-head">
                    <b>
                      <LockKeyhole aria-hidden="true" /> Budget Lock
                    </b>
                    <span>₹72 remaining</span>
                  </div>
                  <div className="lp-fc-bar">
                    <i />
                  </div>
                </div>
                <div className="lp-float-card lp-float-dish">
                  <div className="lp-fc-top">
                    <span className="lp-fc-veg">
                      <Leaf aria-hidden="true" /> Vegetarian
                    </span>
                    <em>Within budget</em>
                  </div>
                  <div className="lp-fc-dish">
                    <b>Schezwan Fried Rice</b>
                    <strong>₹228</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      <section id="food" className="lp-section lp-explore">
        <div className="lp-inner">
          <div className="lp-heading lp-reveal">
            <h2>What are you craving?</h2>
            <p>From everyday favourites to something completely new.</p>
          </div>
          <div className="lp-reveal">
            <Categories landing />
          </div>
        </div>
      </section>

      <section id="how" className="lp-section lp-how">
        <div className="lp-inner">
          <div className="lp-heading lp-reveal">
            <h2>From craving to checkout.</h2>
            <p>One natural message handles dietary checks, budget limits, and restaurant matching.</p>
            <small className="lp-demo-note">Illustrative product demo. No order is placed from this preview.</small>
          </div>
          <div className="lp-steps">
            <svg className="lp-connectors" viewBox="0 0 1200 112" fill="none" aria-hidden="true">
              <path className="lp-connector-line" d="M310 52 C 365 14, 405 92, 468 54" />
              <path className="lp-connector-arrow" d="M460 48 L470 54 L462 61" />
              <path className="lp-connector-line" d="M745 54 C 805 16, 845 92, 908 52" />
              <path className="lp-connector-arrow" d="M900 46 L910 52 L902 59" />
              <path className="lp-connector-spark" d="M390 42L392.4 48.6L399 51L392.4 53.4L390 60L387.6 53.4L381 51L387.6 48.6L390 42Z" />
              <path className="lp-connector-spark" d="M826 42L828.4 48.6L835 51L828.4 53.4L826 60L823.6 53.4L817 51L823.6 48.6L826 42Z" />
              <circle className="lp-connector-dot" cx="472" cy="54" r="4" />
              <circle className="lp-connector-dot" cx="912" cy="52" r="4" />
            </svg>
            <article className="lp-step lp-reveal">
              <div className="lp-demo-card lp-step-dark lp-tilt">
                <div className="lp-demo-top">
                  <span className="lp-pill">
                    <AudioLinesIcon /> Hinglish Voice
                  </span>
                  <small>Step 1</small>
                </div>
                <p className="lp-quote">“Bhai kuch spicy veg manga de, ₹300 ke andar.”</p>
                <div className="lp-wave" aria-hidden="true">
                  {[3, 5, 7, 4, 6, 3].map((h, i) => (
                    <i key={i} style={{ height: `${h * 4}px`, animationDelay: `${i * 110}ms` }} />
                  ))}
                  <span>Understood intent &amp; budget</span>
                </div>
              </div>
              <h3>Tell Genie what you want.</h3>
              <p>Type or speak in English or Hinglish—budget, spice, and cravings all at once.</p>
            </article>

            <article className="lp-step lp-reveal">
              <div className="lp-demo-card lp-step-lav lp-tilt">
                <div className="lp-match">
                  <Art id="plate0" alt="Schezwan Fried Rice — illustrative preview" />
                  <div>
                    <b>Schezwan Fried Rice</b>
                    <small>Royal Co 19 · ₹228</small>
                  </div>
                </div>
                <ul className="lp-checks">
                  <li>
                    <Check /> Vegetarian preference matched
                  </li>
                  <li>
                    <Check /> No peanut listed
                  </li>
                  <li>
                    <Check /> Within ₹300 budget
                  </li>
                  <li>
                    <Clock /> Arrives in 24 mins
                  </li>
                </ul>
              </div>
              <h3>Genie finds your perfect match.</h3>
              <p>Every dish is checked against your dietary rules, allergens, and spending limit.</p>
            </article>

            <article className="lp-step lp-reveal">
              <div className="lp-demo-card lp-step-cream lp-tilt">
                <div className="lp-order-preview">
                  <div>
                    <small>Order Preview</small>
                    <b>1 item · ₹228</b>
                  </div>
                  <Truck aria-hidden="true" />
                </div>
                <button
                  type="button"
                  className={confirmed ? "lp-confirm confirmed" : "lp-confirm"}
                  onClick={() => setConfirmed(true)}
                >
                  {confirmed ? (
                    <>
                      <Check aria-hidden="true" /> Order confirmed · Arriving in 24 mins
                    </>
                  ) : (
                    <>
                      <Sparkles aria-hidden="true" /> Confirm &amp; Track Order
                    </>
                  )}
                </button>
              </div>
              <h3>Review, confirm and relax.</h3>
              <p>One tap to place your order and follow live kitchen-to-door updates.</p>
            </article>
          </div>
        </div>
      </section>

      <section id="features" className="lp-section lp-budget">
        <div className="lp-inner lp-budget-grid">
          <div className="lp-budget-copy lp-reveal">
            <span className="lp-eyebrow">
              <LockKeyhole aria-hidden="true" /> Smart Budget Lock
            </span>
            <h2>Your budget is a promise.</h2>
            <p>Set your spending limit once. Genie keeps every recommendation and cart update within it.</p>
            <small className="lp-demo-note">Illustrative budget preview with sample values.</small>
            <div className="lp-benefits">
              <div>
                <span>
                  <ShieldCheck aria-hidden="true" />
                </span>
                <div>
                  <b>Hard cart protection</b>
                  <p>If adding an extra portion pushes you over, Genie pauses and keeps your cart safe.</p>
                </div>
              </div>
              <div>
                <span className="lav">
                  <RefreshCw aria-hidden="true" />
                </span>
                <div>
                  <b>Instant alternatives</b>
                  <p>Swap to a lighter portion or a smarter match without restarting your search.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-wallet-wrap lp-reveal">
            <div className="lp-wallet">
              <div className="lp-wallet-head">
                <div>
                  <span className="lp-lock-icon">
                    <LockKeyhole aria-hidden="true" />
                  </span>
                  <div>
                    <small>Active Guardrail</small>
                    <h3>Budget Lock</h3>
                  </div>
                </div>
                <span className="lp-pill green">Locked at ₹300</span>
              </div>
              <div className="lp-metrics">
                <div>
                  <small>Your Budget</small>
                  <b>₹300</b>
                </div>
                <div>
                  <small>Cart Total</small>
                  <b>₹{budget.total}</b>
                </div>
                <div>
                  <small>Remaining</small>
                  <b className="green">₹{budget.remaining}</b>
                </div>
              </div>
              <div className="lp-progress">
                <div className="lp-progress-track">
                  <i style={{ width: `${budget.used}%` }} />
                </div>
                <div className="lp-progress-label">
                  <span>Schezwan Fried Rice (1 portion)</span>
                  <b>{budget.used}% used</b>
                </div>
              </div>
            </div>

            <div className="lp-guardrail">
              <div className="lp-guardrail-top">
                <span>
                  <CircleAlert aria-hidden="true" /> Two portions: ₹456
                </span>
                <span className="lp-pill red">Exceeded by ₹156</span>
              </div>
              <p>“That’s over your limit. I’ve kept your cart unchanged.”</p>
              <div className="lp-guardrail-actions">
                <button type="button" className="lime" onClick={() => setBudgetMode("cheaper")}>
                  Find a cheaper option
                </button>
                <button type="button" onClick={() => setBudgetMode("default")}>
                  Keep one portion
                </button>
              </div>
              {budgetMode === "cheaper" && (
                <small className="lp-feedback" role="status">
                  Switched to Pav Bhaji Large (₹92) — ₹208 remaining in your sample budget.
                </small>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-gets">
        <div className="lp-inner">
          <div className="lp-heading lp-reveal">
            <h2>Food that gets you.</h2>
            <p>Transparent compatibility checks, natural voice ordering, and meal memory that adapts to your routine.</p>
            <small className="lp-demo-note">Illustrative previews. No cart changes or orders are made here.</small>
          </div>
          <div className="lp-gets-grid">
            <article className="lp-why lp-reveal">
              <div className="lp-why-head">
                <div>
                  <span className="lp-icon green">
                    <ShieldCheck aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Why this meal?</h3>
                    <small>Every recommendation explains itself</small>
                  </div>
                </div>
                <button type="button" aria-expanded={whyOpen} onClick={() => setWhyOpen((v) => !v)}>
                  {whyOpen ? "Hide check" : "Show check"}
                </button>
              </div>
              <div className="lp-why-dish">
                <Art id="plate1" alt="Kadai Paneer — illustrative preview" />
                <div>
                  <small>
                    <Leaf aria-hidden="true" /> Dosa Co 25 · <span>Dish ID: D0601</span>
                  </small>
                  <b>Kadai Paneer</b>
                </div>
                <strong>₹272</strong>
              </div>
              {whyOpen && (
                <div className="lp-why-list">
                  <div>
                    <span>Budget</span>
                    <b>₹300</b>
                  </div>
                  <div>
                    <span>Remaining budget</span>
                    <b className="green">
                      <Wallet aria-hidden="true" /> ₹28
                    </b>
                  </div>
                  <div>
                    <span>Spice level</span>
                    <b>4/5</b>
                  </div>
                  <div>
                    <span>Vegetarian</span>
                    <b className="green">
                      <Check aria-hidden="true" /> Yes
                    </b>
                  </div>
                  <div>
                    <span>Listed allergen</span>
                    <b>Dairy</b>
                  </div>
                  <div>
                    <span>Peanut</span>
                    <b className="green">
                      <Check aria-hidden="true" /> No peanut listed
                    </b>
                  </div>
                </div>
              )}
              <small className="lp-allergen">
                Allergen checks use listed restaurant information and cannot guarantee protection from cross-contact.
              </small>
            </article>

            <div className="lp-gets-side">
              <article className="lp-voice lp-reveal">
                <div className="lp-voice-art">
                  <Art id={12} alt="Genie speaking — illustrative preview" />
                </div>
                <div className="lp-voice-copy">
                  <div>
                    <h3>Talk naturally</h3>
                    <span className="lp-pill">Multilingual</span>
                  </div>
                  <p>“Bhai kuch tasty manga de, peanuts nahi hona chahiye.”</p>
                  <div className="lp-player">
                    <button
                      type="button"
                      aria-label={voicePlaying ? "Pause voice sample" : "Play voice sample"}
                      onClick={() => setVoicePlaying((v) => !v)}
                    >
                      {voicePlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    </button>
                    <div className={voicePlaying ? "lp-wave-live" : "lp-wave-live paused"} aria-hidden="true">
                      {[3, 5, 6, 4, 6, 3, 5, 4, 6, 3].map((h, i) => (
                        <i key={i} style={{ height: `${h * 4}px`, animationDelay: `${i * 120}ms` }} />
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-label="Try the prompt"
                      onClick={startChatting}
                      className={voicePlaying ? "lime lp-mic-live" : "lime"}
                    >
                      <Mic aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>

              <article className="lp-memory lp-reveal">
                <div>
                  <div>
                    <h3>Genie remembers</h3>
                    <p>Say “Order my usual dinner” and skip the scrolling.</p>
                  </div>
                  <span className="lp-icon peach">
                    <History aria-hidden="true" />
                  </span>
                </div>
                <div className="lp-memory-row">
                  <Art id="plate0" alt="Schezwan Fried Rice — illustrative preview" />
                  <div>
                    <small>Ordered 3 times this month</small>
                    <b>Schezwan Fried Rice</b>
                    <small>Royal Co 19 · ₹228</small>
                  </div>
                  <button type="button" disabled={reordered} onClick={() => setReordered(true)}>
                    {reordered ? "Added" : "Reorder"}
                  </button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section id="recommendations" className="lp-section lp-food">
        <div className="lp-inner">
          <div className="lp-heading lp-heading-row lp-reveal">
            <div>
              <h2>Good food. Great matches.</h2>
              <p>Curated dishes checked for your budget and dietary preferences.</p>
              <small className="lp-demo-note">Illustrative dish previews. “Add” is a demo action only.</small>
            </div>
            <Link href="/search">
              View all restaurants <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <div className="lp-dishes">
            {landingDishes.map((dish) => (
              <LandingDishCard dish={dish} key={dish.name} />
            ))}
          </div>
        </div>
      </section>

      <section id="ai-assistants" className="lp-section lp-mcp lp-mcp-section">
        <div className="lp-mcp-shell">
          <div className="lp-mcp-banner lp-reveal">
            <div className="lp-mcp-intro">
              <h2>Order wherever you chat.</h2>
              <p>
                Twiggy Genie connects food ordering, Budget Lock, and dietary safety to compatible external AI
                assistants through MCP.
              </p>
              <Link href="/settings/assistants">
                Explore MCP integration <ArrowUpRight aria-hidden="true" />
              </Link>
              <small className="lp-demo-note">Illustrative flow with sample messages and totals.</small>
            </div>
            <div className="lp-mcp-workflow" aria-label="Assistant to MCP to confirmed cart preview">
              <div>
                <span>
                  <MessageCircle aria-hidden="true" /> AI Assistant
                </span>
                <p>“Get spicy veg dinner under ₹300.”</p>
              </div>
              <div className="dark">
                <span>
                  <Sparkles aria-hidden="true" /> Twiggy Genie MCP
                </span>
                <p>Checks allergens &amp; locks ₹300 budget.</p>
              </div>
              <div>
                <span className="green">
                  <ShoppingBag aria-hidden="true" /> Confirmed Cart
                </span>
                <p>Schezwan Fried Rice · ₹228</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-final">
        <div className="lp-inner lp-final-grid">
          <div className="lp-reveal">
            <h2>Your next meal is one message away.</h2>
            <p>Your cravings. Your rules. Start a conversation with Genie and let dinner sort itself out.</p>
            <button type="button" className="lp-cta" onClick={startChatting}>
              Start chatting with Genie <ArrowRight aria-hidden="true" />
            </button>
          </div>
          <div className="lp-final-art lp-reveal" aria-hidden="true">
            <Art id={14} alt="" />
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-inner">
          <div className="lp-footer-top">
            <Brand />
            <nav aria-label="Footer navigation">
              <a href="#food">Explore Food</a>
              <a href="#how">How It Works</a>
              <a href="#features">Features</a>
              <Link href="/settings/assistants">MCP Integration</Link>
              <Link href="/login">Log In</Link>
              <Link href="/signup">Get Started</Link>
            </nav>
          </div>
          <div className="lp-footer-bottom">
            <p>Delivering in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.</p>
            <p>Your cravings. Your rules.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function AudioLinesIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 6v4M6 3v10M10 5v6M14 6.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function StarSpark({ className = "" }: { className?: string }) {
  return (
    <svg className={"lp-star " + className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2L13.9 9.1L21 11L13.9 12.9L12 20L10.1 12.9L3 11L10.1 9.1L12 2Z" />
    </svg>
  );
}

type Results = { restaurants: Store[]; total: number; matched_dishes?: number; matched_restaurants?: number; suggestions?: string[]; alternatives?: string[] };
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
      {mealSection("Budget-friendly meals", "Eligible dishes at ₹300 or less that fit your Budget Lock on their own. Your remaining cart balance is checked when adding.", budget, "/search?max=300")}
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
    <main id="main-content" tabIndex={-1} className="wrap stack home">
      <section className="night kitchen">
        <div className="stack">
          <strong className="eyebrow">
            {period.greeting}, {name}? · {period.label} in India
          </strong>
          <h1>{period.headline}</h1>
          <p>{period.detail}</p>
          <Ask profile={p} />
        </div>
        <div className="kitchen-visual">
          <Art id={6} />
          <div className="kitchen-badges">
            <Link className="herobudget" href="/profile#budget">
              <LockKeyhole />₹{p.budget} Budget Lock
            </Link>
            <div className="prefs">
              <Rules profile={p} />
            </div>
          </div>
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
  suggestions = [],
  alternatives = [],
  onSearch,
}: {
  query: string;
  matched: number;
  reset: () => void;
  clearOptional: () => void;
  pureVeg?: boolean;
  suggestions?: string[];
  alternatives?: string[];
  onSearch?: (value: string) => void;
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
  if (query) return <Blank title="No catalogue match">
    <p>No matching dish or restaurant is listed under your current city and safety filters. Try a food name or cuisine.</p>
    {!!suggestions.length && <div className="stack"><b>Did you mean?</b><div className="chips">{suggestions.map((name) => <button type="button" className="chip" key={name} onClick={() => onSearch?.(name)}>{name}</button>)}</div></div>}
    {!!alternatives.length && <div className="stack"><b>Other listed alternatives — not the requested dish</b><div className="chips">{alternatives.map((name) => <button type="button" className="chip" key={name} onClick={() => onSearch?.(name)}>{name}</button>)}</div></div>}
    <button type="button" className="btn" onClick={reset}>Clear search</button>
  </Blank>;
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
  onSearch,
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
  onSearch?: (value: string) => void;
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
        suggestions={value.suggestions}
        alternatives={value.alternatives}
        onSearch={onSearch}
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
    const clean = value.trim().replace(/\s+/g, " ").slice(0, 100);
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
    <main id="main-content" tabIndex={-1} className="wrap stack">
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
                onSearch={runSearch}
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
    <main id="main-content" tabIndex={-1} className="wrap stack">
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

