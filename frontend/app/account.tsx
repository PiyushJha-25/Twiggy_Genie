"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef, FormEvent } from "react";

import {
  MapPin,
  ShieldCheck,
  LockKeyhole,
  Leaf,
  Flame,
  Check,
  LogOut,
  Sparkles,
  ChevronRight,
  ArrowRight,
  Settings2,
  User,
  Copy,
  Eye,
  EyeOff,
  Bot,
  LocateFixed,
  Volume2,
} from "lucide-react";
import { api, Profile, label, allergens, cities, dietNames, message, safePath } from "./client";
import { Art, Brand, BrandBar, Rules, Problem, Back, useApp } from "./ui";
import { VoicePreferences } from "./voice";

const emailTypos: Record<string, string> = {
  "gmail.co": "gmail.com", "gmial.com": "gmail.com", "gmal.com": "gmail.com", "outlok.com": "outlook.com",
};
function emailHint(email: string) {
  const [local, domain] = email.trim().toLowerCase().split("@");
  return local && emailTypos[domain] ? `${local}@${emailTypos[domain]}` : "";
}
const passwordChecks = [
  ["At least 8 characters", (value: string) => value.length >= 8],
  ["Uppercase letter", (value: string) => /\p{Lu}/u.test(value)],
  ["Lowercase letter", (value: string) => /\p{Ll}/u.test(value)],
  ["Number", (value: string) => /\d/.test(value)],
  ["Special character", (value: string) => /[^\p{L}\p{N}]/u.test(value)],
] as const;

export function Login({ signup }: { signup: boolean }) {
  const [error, fail] = useState(""),
    [show, toggle] = useState(false),
    [showRepeat, toggleRepeat] = useState(false),
    [nameInput, setNameInput] = useState(""),
    [emailInput, setEmailInput] = useState(""),
    [passwordInput, setPasswordInput] = useState(""),
    [repeatInput, setRepeatInput] = useState(""),
    [pending, set] = useState(false),
    [next, setNext] = useState(""),
    [food, setFood] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safePath(params.get("next"), ""));
    setFood(params.get("food") || "");
  }, []);
  const linkQuery = new URLSearchParams();
  if (next) linkQuery.set("next", next);
  if (food) linkQuery.set("food", food);
  const linkSuffix = linkQuery.toString() ? "?" + linkQuery.toString() : "";
  const nameInvalid = !!nameInput.trim() && (nameInput.trim().length < 2 || !/\p{L}/u.test(nameInput));
  const emailInvalid = !!emailInput.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailInput.trim());
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") || "");
    const email = String(form.get("email") || "").trim().toLowerCase();
    const fullName = String(form.get("name") || "").trim().replace(/\s+/g, " ");
    fail("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      fail("Enter a valid email address.");
      return;
    }
    if (signup && (fullName.length < 2 || fullName.length > 100 || !/\p{L}/u.test(fullName))) {
      fail("Enter a name with 2–100 characters and at least one letter.");
      return;
    }
    if (signup && passwordChecks.some(([, check]) => !check(password))) {
      fail("Use a password with at least 8 characters, uppercase, lowercase, number and special character.");
      return;
    }
    if (signup && password !== form.get("repeat")) {
      fail("The two passwords don’t match.");
      return;
    }
    lock.current = true;
    set(true);
    try {
      await api(signup ? "auth/signup" : "auth/login", {
        email, password, ...(signup ? { full_name: fullName } : {}),
      });
      if (signup) {
        if (next && !next.startsWith("/onboarding")) sessionStorage.setItem("onboarding-return", next);
        else sessionStorage.removeItem("onboarding-return");
      }
      const params = new URLSearchParams(location.search);
      const topic = params.get("food") || food;
      if (topic) sessionStorage.setItem("browse-food", topic);
      location.replace(signup ? "/onboarding/location" : next || "/home");
    } catch (e) {
      fail(message(e));
    } finally {
      lock.current = false;
      set(false);
    }
  }
  return (
    <main id="main-content" tabIndex={-1} className="auth">
      <div className="authart night">
        <Brand />
        <Art id={signup ? 1 : 10} />
        <div>
          <h1>{signup ? "Great food starts here." : "Good food missed you."}</h1>
          <p>
            {signup
              ? "Tell us what you love. Genie takes care of the rest."
              : "Your favourites, preferences and next craving are waiting."}
          </p>
          {signup &&
            ["Personalised recommendations", "Smarter spending", "Food that fits your preferences"].map(
              (x) => (
                <p key={x}>
                  <Check />
                  {x}
                </p>
              ),
            )}
        </div>
      </div>
      <div className="authright">
        <form className="stack" onSubmit={submit}>
          <Back href="/" title="Back to home" />
          <h1>{signup ? "Meet your Genie" : "Welcome back"}</h1>
          <p>{signup ? "Create your account to get started." : "Sign in and let’s find your next meal."}</p>
          {signup && (
            <label>
              Full name
              <input
                autoComplete="name"
                required
                maxLength={100}
                name="name"
                pattern=".*\S.*"
                placeholder="Your full name"
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                aria-describedby="signup-name-help"
                aria-invalid={nameInvalid}
              />
              <small id="signup-name-help" role="status">{nameInvalid
                ? "Enter at least two characters, including a letter." : "Use 2–100 characters and at least one letter."}</small>
            </label>
          )}
          <label>
            Email address
            <input type="email" required autoComplete="email" name="email" placeholder="you@example.com"
              value={emailInput} onChange={(event) => setEmailInput(event.target.value)}
              aria-invalid={emailInvalid}
              aria-describedby={emailInvalid ? "email-format" : emailHint(emailInput) ? "email-suggestion" : undefined} />
            {emailInvalid && <small id="email-format" role="status">Enter a valid email address.</small>}
            {emailHint(emailInput) && <small id="email-suggestion" role="status">
              Did you mean {emailHint(emailInput)}? Edit your email if needed; it will not be changed automatically.
            </small>}
          </label>
          <label>
            Password
            <div className="field">
              <input
                required
                minLength={8}
                maxLength={128}
                name="password"
                type={show ? "text" : "password"}
                autoComplete={signup ? "new-password" : "current-password"}
                placeholder="At least 8 characters"
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                aria-describedby={signup ? "password-requirements" : undefined}
              />
              <button
                type="button"
                onClick={() => toggle(!show)}
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {signup && <div id="password-requirements" className="stack" aria-label="Password requirements">
            {passwordChecks.map(([text, check]) => <small key={text}>
              {check(passwordInput) ? "✓" : "○"} {text}
            </small>)}
          </div>}
          {signup && (
            <label>
              Confirm password
              <div className="field"><input required type={showRepeat ? "text" : "password"}
                name="repeat" autoComplete="new-password" placeholder="Re-enter your password"
                value={repeatInput} onChange={(event) => setRepeatInput(event.target.value)}
                aria-invalid={!!repeatInput && repeatInput !== passwordInput}
                aria-describedby="password-match" />
                <button type="button" onClick={() => toggleRepeat(!showRepeat)}
                  aria-label={showRepeat ? "Hide confirmation password" : "Show confirmation password"}>
                  {showRepeat ? <EyeOff /> : <Eye />}
                </button></div>
              <small id="password-match" role="status">{repeatInput && repeatInput !== passwordInput
                ? "Passwords do not match." : repeatInput ? "Passwords match." : "Re-enter the same password."}</small>
            </label>
          )}
          <small>
            <ShieldCheck /> Food ordering and delivery are simulated for this demo.
          </small>
          {error && <Problem>{error}</Problem>}
          <button className="btn" disabled={pending}>
            {pending ? "Checking…" : signup ? "Create my account" : "Sign in"} <ArrowRight />
          </button>
          <p className="centre">
            {signup ? "Already have an account?" : "New to Twiggy Genie?"}{" "}
            <Link className="link" href={(signup ? "/login" : "/signup") + linkSuffix}>
              {signup ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}

function Fields({ what }: { what: string }) {
  const { profile: p } = useApp();
  const [diet, setDiet] = useState(p.diet || ""),
    [spice, setSpice] = useState(p.spice_level ?? 2);
  const [avoid, exclude] = useState<string[]>(p.allergens),
    [checked, confirm] = useState(!!p.budget),
    [budget, cap] = useState(String(p.budget || 300));
  const [coords, pin] = useState<[number, number] | null>(null),
    [geo, explain] = useState("");
  function locate() {
    if (!navigator.geolocation) {
      explain("Enter your address manually.");
      return;
    }
    explain("Getting coordinates…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        pin([pos.coords.latitude, pos.coords.longitude]);
        explain("Saved pin for ETA. Confirm your city and street address below.");
      },
      () => explain("Location unavailable. Enter your address below."),
      { timeout: 8000 },
    );
  }
  return (
    <>
      {(what === "all" || what === "location") && (
        <section id="address" className="card stack">
          <div className="row between">
            <b>
              <MapPin /> Delivery address
            </b>
            <button type="button" onClick={locate} className="soft">
              <LocateFixed />
              Use my location
            </button>
          </div>
          <small role="status">
            {geo || "Choose your city. Without a pin we use its centre for estimates."}
          </small>
          <div className="choices cities">
            {cities.map((c) => (
              <label key={c}>
                <input type="radio" required name="city" defaultChecked={c === p.city} value={c} />
                <MapPin />
                {c}
              </label>
            ))}
          </div>
          <label>
            Home, street, neighbourhood and PIN code
            <textarea
              name="address"
              required
              rows={3}
              maxLength={500}
              placeholder="Flat, building, street, landmark and PIN"
              defaultValue={p.address || ""}
            />
          </label>
          {coords && (
            <>
              <input type="hidden" name="latitude" value={coords[0]} />
              <input type="hidden" name="longitude" value={coords[1]} />
            </>
          )}
        </section>
      )}
      {(what === "all" || what === "diet") && (
        <>
          <section id="food" className="stack">
            <div className="choices diets">
              {Object.entries(dietNames).map(([k, title], index) => (
                <label key={k}>
                  <input
                    type="radio"
                    required
                    name="diet"
                    checked={diet === k}
                    value={k}
                    onChange={() => setDiet(k)}
                  />
                  <Art id={["cat6", 3, 9, "cat2"][index]} />
                  <b>{title}</b>
                  <small>
                    {
                      [
                        "Vegetarian meals, including dairy",
                        "All dietary categories",
                        "Vegetarian and marked Jain friendly",
                        "Vegetarian meals and eggs",
                      ][index]
                    }
                  </small>
                </label>
              ))}
            </div>
            <div className="card stack">
              <b>
                <Flame /> How spicy do you like it?
              </b>
              <div className="row spread">
                {["None", "Light", "Mild", "Medium", "Spicy", "Fiery"].map((v, i) => (
                  <button
                    type="button"
                    aria-pressed={spice === i}
                    className="soft"
                    key={i}
                    onClick={() => setSpice(i)}
                  >
                    {i} · {v}
                  </button>
                ))}
              </div>
              <input type="hidden" name="spice_level" value={spice} />
            </div>
          </section>
        </>
      )}
      {(what === "all" || what === "safety") && (
        <>
          <section id="allergens" className="card stack">
            <h3>Anything to avoid?</h3>
            <p>
              Genie checks listed and inferred allergens. Confirm ingredients and cross-contact with the
              kitchen.
            </p>
            <div className="chips">
              {allergens.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={avoid.includes(a)}
                  onClick={() => {
                    confirm(false);
                    exclude(avoid.includes(a) ? avoid.filter((v) => v !== a) : [...avoid, a]);
                  }}
                >
                  {label(a)}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={!avoid.length && checked}
                onClick={() => {
                  exclude([]);
                  confirm(true);
                }}
              >
                None of these
              </button>
            </div>
            {avoid.map((a) => (
              <input key={a} type="hidden" name="allergen" value={a} />
            ))}
            {avoid.length > 0 ? (
              <small>Avoiding {avoid.map(label).join(", ")}</small>
            ) : (
              <label className="row">
                <input
                  type="checkbox"
                  required
                  checked={checked}
                  onChange={(e) => confirm(e.target.checked)}
                />
                I have no listed exclusions
              </label>
            )}
          </section>
          <section className="night stack" id="budget">
            <span className="eyebrow">
              <LockKeyhole /> Budget Lock
            </span>
            <div className="row between">
              <h3>What’s your usual meal budget?</h3>
              <label className="rupees">
                ₹
                <input
                  name="budget"
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={budget}
                  aria-label="Budget in rupees"
                  onChange={(e) => cap(e.target.value)}
                />
              </label>
            </div>
            <input
              aria-label="Budget slider"
              type="range"
              min={50}
              max={2500}
              step={25}
              value={Number(budget)}
              onChange={(e) => cap(e.target.value)}
            />
            <div className="chips">
              {[150, 300, 500, 800, 1200, 2000].map((x) => (
                <button
                  type="button"
                  aria-pressed={Number(budget) === x}
                  key={x}
                  onClick={() => cap(String(x))}
                >
                  ₹{x}
                </button>
              ))}
            </div>
            <small>We’ll ask before increasing the limit for a specific basket.</small>
          </section>
        </>
      )}
    </>
  );
}

function PrefForm({ section, next }: { section: string; next?: string }) {
  const { profile: p, cart, save, saving } = useApp();
  const [error, set] = useState("");
  const lock = useRef(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    const data = new FormData(e.currentTarget);
    const value: Partial<Profile> = {};
    for (const [k, v] of data.entries()) {
      if (k === "allergen") continue;
      if (k === "address" && p.address === v && p.city === data.get("city")) continue;
      if (k === "city" && p.city === v) continue;
      Object.assign(value, {
        [k]: ["latitude", "longitude", "budget", "spice_level"].includes(k) ? Number(v) : String(v).trim(),
      });
    }
    if (data.has("budget")) value.allergens = data.getAll("allergen").map(String);
    if (value.city && value.city !== p.city && cart.items.length) {
      if (!window.confirm("Change delivery city? Your cart will stay intact, but you may need to edit it before checkout.")) {
        lock.current = false;
        return;
      }
      value.confirm_cart = true;
    }
    try {
      set("");
      if (Object.keys(value).length) await save(value, next);
      else if (next) location.assign(next);
    } catch (e) {
      set(message(e));
    } finally {
      lock.current = false;
    }
  }
  return (
    <form className="stack" onSubmit={submit} aria-busy={saving}>
      {section === "all" && (
        <div className="card stack">
          <h3>Profile &amp; Preferences</h3>
          <label>
            Full name
            <input name="full_name" required defaultValue={p.full_name || ""} maxLength={100} />
          </label>
          <label>
            Language
            <select name="language" defaultValue={p.language}>
              <option value="en">English</option>
              <option value="hi-IN">Hindi &amp; Hinglish</option>
            </select>
          </label>
        </div>
      )}
      <Fields what={section} />
      {error && <Problem>{error}</Problem>}
      <div className="row between">
        {next && (
          <Back
            href={
              section === "location"
                ? "/"
                : section === "diet"
                  ? "/onboarding/location"
                  : "/onboarding/diet"
            }
          />
        )}
        <button className="btn" disabled={saving}>
          {saving ? "Saving…" : next ? "Continue" : "Save preferences"}
          <ArrowRight />
        </button>
      </div>
    </form>
  );
}
export function Setup({ step }: { step: string }) {
  const { profile } = useApp();
  const [returnTo, setReturnTo] = useState("");
  const index = ["location", "diet", "safety", "complete"].indexOf(step);
  const next = ["diet", "safety", "complete"][index];
  useEffect(() => {
    setReturnTo(safePath(sessionStorage.getItem("onboarding-return"), ""));
  }, []);
  return (
    <>
      <BrandBar signedIn home="/home" />
      {index === 3 ? (
        <main id="main-content" tabIndex={-1} className="narrow centre stack">
          <Art id={14} cls="mascot" />
          <h1>All set, {profile.full_name?.split(" ")[0] || "foodie"}!</h1>
          <p>Genie will use these rules when you order.</p>
          <section className="card stack">
            <h3>Your personalised rules</h3>
            <b>
              {profile.city} · {dietNames[profile.diet]} · ₹{profile.budget}
            </b>
            <Rules profile={profile} />
            <Link className="link" href="/profile">
              Edit preferences
            </Link>
          </section>
          <section className="lav stack">
            <h2>Ready to find something delicious?</h2>
            <div className="row centre">
              {returnTo && (
                <button
                  className="btn lime"
                  onClick={() => {
                    sessionStorage.removeItem("onboarding-return");
                    location.assign(returnTo);
                  }}
                >
                  Continue <ArrowRight />
                </button>
              )}
              <Link className="btn lime" href="/genie" onClick={() => sessionStorage.removeItem("onboarding-return")}>
                Ask Genie <Sparkles />
              </Link>
              <button
                className="btn white"
                onClick={() => {
                  const filter = sessionStorage.getItem("browse-food");
                  sessionStorage.removeItem("browse-food");
                  sessionStorage.removeItem("onboarding-return");
                  location.assign(filter && /^(cuisine|q)=/.test(filter) ? "/search?" + filter : "/home");
                }}
              >
                Explore food
              </button>
            </div>
          </section>
        </main>
      ) : (
        <main id="main-content" tabIndex={-1} className="setup wrap">
          <div className="row between" role="list" aria-label="Onboarding progress">
            {["01 Location", "02 Food preferences", "03 Safety & budget"].map((item, n) => (
              <span
                role="listitem"
                aria-current={n === index ? "step" : undefined}
                className={n <= index ? "passed" : ""}
                key={item}
              >
                {item}
              </span>
            ))}
          </div>
          <div className="setupinner">
            <aside className="card stack">
              <Art id={[2, 5, 4][index] || 2} />
              <b>{profile.city || "Delivery city"}</b>
              <Rules profile={profile} />
            </aside>
            <div className="stack">
              <small>Step {index + 1} of 3</small>
              <h1>
                {
                  ["Where should we deliver?", "What’s your food personality?", "Your food, your rules."][
                    index
                  ]
                }
              </h1>
              <PrefForm section={step} next={"/onboarding/" + next} />
            </div>
          </div>
        </main>
      )}
    </>
  );
}

export function Account({ assistant }: { assistant: boolean }) {
  const { profile, signout, email, cart } = useApp();
  const pathname = usePathname();
  return (
    <main id="main-content" tabIndex={-1} className="wrap two profile">
      <aside className="card stack sticky">
        <span className="avatar">{email?.slice(0, 1).toUpperCase()}</span>
        <strong>{profile.full_name || "Your account"}</strong>
        <small>{email}</small>
        <Link href="/profile#address">
          <User />
          Account &amp; address
        </Link>
        <Link href="/profile#food">
          <Leaf />
          Food &amp; spice
        </Link>
        <Link href="/profile#allergens">
          <ShieldCheck />
          Allergens &amp; safety
        </Link>
        <Link href="/profile#budget">
          <LockKeyhole />
          Budget Lock
        </Link>
        <Link href="/profile#voice">
          <Volume2 />
          Voice &amp; speech
        </Link>
        <Link href="/settings/assistants" aria-current={pathname === "/settings/assistants" ? "page" : undefined}>
          <Sparkles />
          Connected assistants
        </Link>
        <Link href="/genie?prompt=reset%20preferences">
          <Settings2 />
          Reset chat preferences
        </Link>
        <button className="danger" onClick={signout}>
          <LogOut />
          Sign out
        </button>
      </aside>
      <div className="stack">
        {assistant ? (
          <Assistants />
        ) : (
          <>
            {cart.problems.length > 0 && (
              <Problem>
                Your current basket needs attention. <Link href="/cart">Review cart</Link>
              </Problem>
            )}
            <PrefForm section="all" key={profile.version} />
            <VoicePreferences />
            <Link className="card row" href="/settings/assistants">
              <Sparkles />
              MCP configuration <ChevronRight />
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

function publicMcpUrl() {
  const explicit = process.env.NEXT_PUBLIC_MCP_URL?.trim();
  if (explicit) return explicit;
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (base) return base.replace(/\/+$/, "") + "/mcp";
  return process.env.NODE_ENV === "development" ? "http://127.0.0.1:8010/mcp" : "";
}

function Assistants() {
  const { email, notice, refresh } = useApp();
  const [access, token] = useState(""),
    [url] = useState(publicMcpUrl),
    [guide, guideFor] = useState(""),
    [pending, busy] = useState(false);
  const localUrl = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(url);
  async function update(password?: string) {
    busy(true);
    token("");
    try {
      if (password) {
        const ans = await api<{ access: string; minutes: number }>("profile/assistant", { email, password });
        token(ans.access);
        notice("Generated for " + ans.minutes + " minutes. Keep it private.");
      } else {
        await api("profile/assistant", undefined, "DELETE");
        await refresh();
        notice("Assistant access revoked.");
      }
    } catch (e) {
      notice(message(e));
    } finally {
      busy(false);
    }
  }
  const copy = (s: string) =>
    navigator.clipboard
      .writeText(s)
      .then(() => notice("Copied"))
      .catch(() => notice("Clipboard unavailable. Try a secure browser."));
  return (
    <>
      <section className="night row">
        <div>
          <span className="eyebrow">MCP integration</span>
          <h1>Order food from your favourite AI.</h1>
          <p>Connect Genie to an assistant with Streamable HTTP.</p>
        </div>
        <Art id={15} cls="mascot" />
      </section>
      <section className="grid3">
        {["Claude", "Cursor", "MCP Inspector"].map((n, i) => (
          <div className="card stack" key={n}>
            <Bot />
            <h3>{n}</h3>
            <button type="button" className="soft" onClick={() => guideFor(n)}>
              View setup guide <ArrowRight />
            </button>
            {guide === n && (
              <p>
                {
                  [
                    "Open your connector settings and choose a custom remote connector.",
                    "Open MCP settings and add a remote server.",
                    "Select Streamable HTTP in the inspector.",
                  ][i]
                }                {" "}
                Use the URL below and a private Authorization header with the Bearer scheme. Your client must
                support custom headers.{localUrl ? " Localhost is accessible only on this computer." : ""}
              </p>
            )}
          </div>
        ))}
      </section>
      <section className="card stack">
        <h2>MCP configuration</h2>
        <label>
          Server URL
          <input
            value={url}
            readOnly
            placeholder="Not configured for this deployment"
            aria-describedby={!url ? "mcp-url-missing" : undefined}
          />
        </label>
        {!url && (
          <p className="warn" id="mcp-url-missing" role="status">
            Assistant access is not configured for this deployment. Set NEXT_PUBLIC_MCP_URL or
            NEXT_PUBLIC_API_BASE_URL to the public backend address, then rebuild the frontend.
          </p>
        )}
        {localUrl && (
          <small>This localhost URL works only in a browser on this computer.</small>
        )}
        <button type="button" className="soft" disabled={!url} onClick={() => copy(url)}>
          <Copy />
          Copy URL
        </button>
        <b>Streamable HTTP · Bearer token</b>
        <p className="warn">
          A connected client can access your basket and order on your behalf. Only use trusted clients. Saving
          your profile or revoking access invalidates assistant credentials and active previews.
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            update(String(new FormData(form).get("password")));
            form.reset();
          }}
        >
          <label>
            Re-enter password
            <input type="password" name="password" autoComplete="current-password" minLength={8} required />
          </label>
          <div className="row">
            <button disabled={pending} className="btn">
              Generate access token
            </button>
            <button
              className="soft danger"
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm("Revoke all assistant credentials and invalidate previews?")) update();
              }}
            >
              Revoke access
            </button>
          </div>
        </form>
        {access && (
          <div className="row">
            <button type="button" className="soft" onClick={() => copy(access)}>
              Copy private token
            </button>
            <button type="button" onClick={() => token("")}>Dismiss</button>
          </div>
        )}
        <details>
          <summary>Available tools</summary>Search restaurants, read menus, view and edit carts, preview,
          place, track and cancel simulated orders.
        </details>
      </section>
    </>
  );
}
