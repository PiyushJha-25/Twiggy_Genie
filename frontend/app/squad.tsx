"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock3,
  Copy,
  Crown,
  LockKeyhole,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import {
  allergens,
  api,
  dietNames,
  Failure,
  label,
  message,
  money,
  SquadCancelPreview,
  SquadCheckoutPreview,
  SquadCreated,
  SquadInvitation,
  SquadMenu,
  SquadOrder,
  SquadRecommendations,
  SquadSummary,
  SquadView,
  useRead,
} from "./client";
import {
  Art,
  Back,
  Breadcrumbs,
  Busy,
  Countdown,
  DishImage,
  Problem,
  Quantity,
  Sheet,
  useApp,
  useLeaveGuard,
  useUnloadGuard,
} from "./ui";

type PendingSquad = {
  kind: "budget" | "switch";
  description: string;
  details: Failure["details"];
  retry: (extra?: { budget_approval?: string; approve_switch?: boolean }) => void;
};
type ConfirmAction = { title: string; body: string; label: string; run: () => void };
type SquadChallenge = {
  code: "EXTRA_APPROVAL_REQUIRED";
  confirmation_id: string;
  challenge_id: string;
  amount_paise: number;
  expires_at: string;
  message: string;
};

function inviteToken(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  const tail = value.includes("#") ? value.slice(value.lastIndexOf("#") + 1) : value.split("/").pop() || "";
  return tail.trim();
}

function inviteLink(path: string) {
  return (typeof window === "undefined" ? "" : window.location.origin) + path;
}

async function copyText(text: string, notice: (value: string) => void) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      notice("Invitation link copied.");
      return;
    }
  } catch {
    /* fall through to legacy copy */
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  notice(copied ? "Invitation link copied." : "Select the invitation link and copy it manually.");
}

export function SquadList() {
  const router = useRouter();
  const { notice } = useApp();
  const { value, error, refresh } = useRead<SquadSummary[]>("squads");
  const [name, setName] = useState("");
  const [joinValue, setJoinValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [created, setCreated] = useState<SquadCreated>();
  const lock = useRef(false);

  async function createSquad(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const clean = name.trim();
    if (!clean) {
      setCreateError("Name this squad first.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setCreateError("");
    try {
      const result = await api<SquadCreated>("squads", { name: clean });
      setCreated(result);
      setName("");
      notice("Squad created. Share the private invitation link.");
      refresh();
    } catch (cause) {
      setCreateError(message(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function joinSquad(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const token = inviteToken(joinValue);
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
      setJoinError("Paste a valid invitation link or private token.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setJoinError("");
    try {
      const joined = await api<SquadView>("squads/join", { token });
      router.push("/squad/" + joined.id);
    } catch (cause) {
      setJoinError(message(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="wrap stack squadpage">
      <div className="row between">
        <div className="stack">
          <span className="eyebrow">Genie Squad</span>
          <h1>One table. One bill. Everyone&apos;s rules respected.</h1>
          <p>
            Start a shared squad, invite people with an expiring private link, and choose dishes together. Each
            person keeps their own diet, allergen and budget checks.
          </p>
        </div>
        <Link className="soft" href="/home">
          Back home
        </Link>
      </div>

      {created && (
        <section className="night stack squad-created">
          <div className="row between">
            <div>
              <span className="eyebrow">Squad created</span>
              <h2>{created.squad.name}</h2>
            </div>
            <Link className="btn lime" href={"/squad/" + created.squad.id}>
              Open squad <ArrowRight />
            </Link>
          </div>
          <p>
            This private invitation link is shown once. Anyone with it can join until it expires, is revoked, or
            the squad fills.
          </p>
          <label>
            Invitation link
            <div className="field">
              <input
                aria-label="Invitation link"
                readOnly
                value={inviteLink(created.invitation.path)}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className="soft small"
                onClick={() => copyText(inviteLink(created.invitation.path), notice)}
              >
                <Copy /> Copy invite link
              </button>
            </div>
          </label>
          <div className="chips">
            <span>{label(created.squad.status)}</span>
            <span>{label(created.squad.city)}</span>
            <span>Expires {new Date(created.invitation.expires_at).toLocaleString("en-IN")}</span>
          </div>
        </section>
      )}

      <div className="two mainleft">
        <div className="stack">
          <section className="card stack">
            <div className="row between">
              <h2>Create a squad</h2>
              <Users />
            </div>
            <p>We use your saved city, diet, allergens and spending limit. You can tighten your squad rules later.</p>
            <form className="stack" onSubmit={createSquad}>
              <label>
                Squad name
                <input
                  name="squad_name"
                  value={name}
                  maxLength={80}
                  placeholder="Friday lunch"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button className="btn" disabled={busy}>
                {busy ? "Creating…" : "Create squad"} <Plus />
              </button>
            </form>
            {createError && <Problem>{createError}</Problem>}
          </section>

          <section className="card stack">
            <div className="row between">
              <h2>Join with an invitation</h2>
              <UserPlus />
            </div>
            <p>Paste the invitation link or the private token after the # sign. Invitations expire and can be revoked.</p>
            <form className="stack" onSubmit={joinSquad}>
              <label>
                Invitation link or token
                <input
                  name="invitation"
                  value={joinValue}
                  placeholder="/squad/join#private-token"
                  autoComplete="off"
                  onChange={(e) => setJoinValue(e.target.value)}
                />
              </label>
              <button className="soft" disabled={busy}>
                {busy ? "Joining…" : "Join squad"} <ArrowRight />
              </button>
            </form>
            {joinError && <Problem>{joinError}</Problem>}
          </section>

          <section className="lav stack">
            <b>
              <ShieldCheck /> How Genie Squad keeps it safe
            </b>
            <p>
              Only the host can place or cancel the group order. Every member edits only their own dishes, and
              any member edit invalidates an approved checkout preview.
            </p>
            <p>
              Allergen checks use catalogue labels and egg classification. Cross-contact and unlisted ingredients
              are possible; confirm with the restaurant.
            </p>
          </section>
        </div>

        <aside className="stack sticky">
          <section className="card stack">
            <div className="row between">
              <h2>Your squads</h2>
              <button className="soft small" aria-label="Refresh squads" onClick={refresh}>
                <RefreshCw /> Refresh
              </button>
            </div>
            {error ? (
              <Problem retry={refresh}>{error}</Problem>
            ) : !value ? (
              <Busy text="Loading your squads…" />
            ) : !value.length ? (
              <div className="blank">
                <Art id={11} />
                <h3>No squads yet</h3>
                <p>Create one for your next shared meal or join with an invitation.</p>
              </div>
            ) : (
              value.map((squad) => (
                <article className="squad-row" key={squad.id}>
                  <div className="row between">
                    <b>{squad.name}</b>
                    <span className={"chips " + (squad.status === "open" ? "green" : "")}>
                      <span>{label(squad.status)}</span>
                    </span>
                  </div>
                  <small>
                    {label(squad.role)} · {squad.city} · {squad.member_count}{" "}
                    {squad.member_count === 1 ? "member" : "members"} · {squad.ready_count} ready
                  </small>
                  {squad.restaurant_name && <p>{squad.restaurant_name}</p>}
                  <div className="row between">
                    <small>Updated {new Date(squad.updated_at).toLocaleString("en-IN")}</small>
                    <Link className="soft small" href={"/squad/" + squad.id}>
                      Open squad <ArrowRight />
                    </Link>
                  </div>
                </article>
              ))
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}

export function SquadJoin() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const raw = location.hash.slice(1);
    let fromHash = raw;
    try {
      fromHash = decodeURIComponent(raw);
    } catch {
      fromHash = raw;
    }
    if (fromHash.trim()) setToken(fromHash.trim());
  }, []);
  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const clean = inviteToken(token);
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(clean)) {
      setError("This invitation link is incomplete.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const joined = await api<SquadView>("squads/join", { token: clean });
      router.push("/squad/" + joined.id);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main id="main-content" tabIndex={-1} className="narrow stack">
      <Back href="/squad" title="Genie Squad" />
      <section className="card stack">
        <span className="eyebrow">Private invitation</span>
        <h1>Join your squad</h1>
        <p>
          Your own saved diet, allergens and spending limit still apply. You will only edit your own dishes, and
          the host confirms the final group order.
        </p>
        <form className="stack" onSubmit={join}>
          <label>
            Invitation token
            <input
              name="invitation_token"
              value={token}
              autoComplete="off"
              placeholder="Paste the invitation token or open the full link"
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          {error && <Problem>{error}</Problem>}
          <button className="btn" disabled={busy || !token}>
            {busy ? "Joining…" : "Join squad"} <ArrowRight />
          </button>
        </form>
      </section>
    </main>
  );
}

const squadOrderEnded = (status: string) => ["DELIVERED", "CANCELLED"].includes(status);

function useSquad(id: string) {
  const [state, setState] = useState<{ view?: SquadView; error?: string; offline?: boolean }>({});
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const load = useCallback(async () => {
    const n = ++generation.current;
    try {
      const view = await api<SquadView>("squads/" + id);
      if (n === generation.current) setState({ view });
    } catch (cause) {
      if (n !== generation.current) return;
      if (cause instanceof Failure && (cause.code === "404" || cause.code === "403"))
        setState({ error: message(cause) });
      else
        setState((previous) =>
          previous.view ? { ...previous, offline: true } : { error: message(cause) },
        );
    }
  }, [id]);
  useEffect(() => {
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
        await load();
      } finally {
        inFlight = false;
      }
      if (live) schedule(7000);
    }
    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer);
      else if (live && !inFlight) schedule(0);
    };
    document.addEventListener("visibilitychange", onVisibility);
    void load();
    schedule(7000);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      invalidate();
    };
  }, [load, invalidate]);
  const setView = useCallback(
    (view: SquadView) => {
      invalidate();
      setState({ view });
    },
    [invalidate],
  );
  return {
    ...state,
    setView,
    refresh: load,
  };
}

function useSquadOrder(squadId: string, orderId?: string | null) {
  const [order, setOrder] = useState<SquadOrder>();
  const [error, setError] = useState("");
  const [attempt, retryAttempt] = useState(0);
  const ended = useRef(false);
  ended.current = !!order && squadOrderEnded(order.status);
  useEffect(() => {
    if (!orderId) {
      setOrder(undefined);
      setError("");
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (live && !document.hidden && !ended.current) timer = setTimeout(load, delay);
    };
    async function load() {
      if (!live || inFlight || document.hidden || ended.current) return;
      inFlight = true;
      try {
        const next = await api<SquadOrder>("squads/" + squadId + "/order");
        if (!live) return;
        setOrder(next);
        setError("");
        if (squadOrderEnded(next.status)) {
          clearTimeout(timer);
          return;
        }
      } catch (cause) {
        if (live) setError(message(cause));
      } finally {
        inFlight = false;
      }
      if (live) schedule(5000);
    }
    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer);
      else if (live && !inFlight) schedule(0);
    };
    setOrder((previous) => (previous?.order_id === orderId ? previous : undefined));
    setError("");
    document.addEventListener("visibilitychange", onVisibility);
    schedule(0);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [squadId, orderId, attempt]);
  return {
    order,
    error,
    setOrder,
    retry: () => {
      setError("");
      retryAttempt((value) => value + 1);
    },
  };
}

export function SquadRoom({ id }: { id: string }) {
  const router = useRouter();
  const { notice } = useApp();
  const { view, error, offline, setView, refresh } = useSquad(id);
  const recs = useRead<SquadRecommendations>("squads/" + id + "/recommendations");
  const menu = useRead<SquadMenu>(view?.restaurant ? "squads/" + id + "/menu" : undefined);
  const invites = useRead<SquadInvitation[]>(view?.is_host ? "squads/" + id + "/invitations" : undefined);
  const { order, error: orderError, setOrder } = useSquadOrder(id, view?.order_id);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [actionError, setActionError] = useState("");
  const [pending, setPending] = useState<PendingSquad>();
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>();
  const [createdInvite, setCreatedInvite] = useState<SquadInvitation & { token: string; path: string }>();
  const [preview, setPreview] = useState<SquadCheckoutPreview>();
  const [challenge, setChallenge] = useState<SquadChallenge>();
  const [previewExpired, setPreviewExpired] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelPreview, setCancelPreview] = useState<SquadCancelPreview>();
  const [cancelError, setCancelError] = useState("");
  const [changeRestaurant, setChangeRestaurant] = useState(false);
  const attemptKey = useRef("");

  const open = view?.status === "open";
  const changed = !!preview && !!view && preview.squad_version !== view.version;
  useEffect(() => {
    setChangeRestaurant(false);
  }, [view?.restaurant?.id]);
  const approvalPending = (!!preview && !previewExpired && !changed) || !!challenge || !!cancelPreview;
  useLeaveGuard(approvalPending, "A squad approval is still pending. Leave and discard it?");
  useUnloadGuard(approvalPending, "A squad approval is still pending.");

  async function submit(
    path: string,
    method: string,
    body: Record<string, unknown>,
    description: string,
    after?: (result: SquadView) => void,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError("");
    try {
      const result = await api<SquadView>(path, body, method);
      setView(result);
      after?.(result);
    } catch (cause) {
      if (cause instanceof Failure && cause.code === "BUDGET_EXCEEDED" && cause.details.budget_approval) {
        setPending({
          kind: "budget",
          description,
          details: cause.details,
          retry: (extra) =>
            submit(path, method, { ...body, budget_approval: extra?.budget_approval }, description, after),
        });
      } else if (cause instanceof Failure && cause.code === "SQUAD_SWITCH_REQUIRED") {
        setPending({
          kind: "switch",
          description,
          details: cause.details,
          retry: () =>
            submit(
              path,
              method,
              {
                ...body,
                approve_switch: true,
                squad_version: cause.details.squad_version ?? body.squad_version,
              },
              description,
              after,
            ),
        });
      } else {
        const text = message(cause);
        setActionError(text);
        if (cause instanceof Failure && ["STALE_SQUAD", "STALE_CONFIRMATION"].includes(cause.code)) {
          setPreview(undefined);
          setChallenge(undefined);
          await refresh();
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function chooseRestaurant(restaurantId: string, name?: string) {
    if (!view) return;
    await submit(
      "squads/" + id + "/restaurant",
      "PUT",
      { restaurant_id: restaurantId, approve_switch: false, squad_version: view.version },
      (view.restaurant ? "Switch to " : "Choose ") + (name || restaurantId) + " for the squad?",
      () => {
        setPreview(undefined);
        setPreviewExpired(false);
        setChangeRestaurant(false);
        recs.refresh();
        menu.refresh();
      },
    );
  }

  async function makeInvitation() {
    if (!view || busy || lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError("");
    try {
      const invite = await api<SquadInvitation & { token: string; path: string }>(
        "squads/" + id + "/invitations",
        {},
        "POST",
      );
      setCreatedInvite(invite);
      invites.refresh();
      notice("Invitation created. Share the private link.");
    } catch (cause) {
      setActionError(message(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function revokeInvitation(invitationId: string) {
    if (busy || lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError("");
    try {
      await api<SquadInvitation>("squads/" + id + "/invitations/" + invitationId + "/revoke", {}, "POST");
      if (createdInvite?.id === invitationId) setCreatedInvite(undefined);
      invites.refresh();
      notice("Invitation revoked.");
    } catch (cause) {
      setActionError(message(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function createPreview() {
    if (busy || lock.current || !view) return;
    lock.current = true;
    setBusy(true);
    setActionError("");
    try {
      const result = await api<SquadCheckoutPreview>("squads/" + id + "/checkout/preview", {}, "POST");
      setPreview(result);
      setChallenge(undefined);
      setPreviewExpired(false);
      attemptKey.current = crypto.randomUUID();
      await refresh();
    } catch (cause) {
      setActionError(message(cause));
      setPreview(undefined);
      await refresh();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function placeGroup(challengeId?: string) {
    if (!preview || !view || placing || previewExpired || changed) return;
    if (!attemptKey.current) attemptKey.current = crypto.randomUUID();
    setPlacing(true);
    setActionError("");
    try {
      const result = await api<SquadOrder | SquadChallenge>(
        "squads/" + id + "/checkout/place",
        {
          confirmation_id: preview.confirmation_id,
          idempotency_key: attemptKey.current,
          ...(challengeId ? { challenge_id: challengeId } : {}),
        },
        "POST",
      );
      if ("challenge_id" in result) {
        setChallenge(result);
        return;
      }
      setChallenge(undefined);
      setPreview(undefined);
      setPreviewExpired(false);
      await refresh();
      notice("Group order placed. Billing and delivery remain simulated.");
    } catch (cause) {
      const text = message(cause);
      setActionError(text);
      if (
        cause instanceof Failure &&
        ["STALE_CONFIRMATION", "STALE_SQUAD", "CONFIRMATION_EXPIRED", "SQUAD_ALREADY_PLACED"].includes(cause.code)
      ) {
        setPreview(undefined);
        setChallenge(undefined);
        await refresh();
      }
    } finally {
      setPlacing(false);
    }
  }

  async function previewCancel() {
    if (cancelBusy || placing) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      const result = await api<SquadCancelPreview>("squads/" + id + "/order/cancel/preview", {}, "POST");
      setCancelPreview(result);
    } catch (cause) {
      setCancelError(message(cause));
    } finally {
      setCancelBusy(false);
    }
  }

  async function confirmCancel() {
    if (!cancelPreview || placing) return;
    setPlacing(true);
    setCancelError("");
    try {
      const result = await api<SquadOrder>(
        "squads/" + id + "/order/cancel",
        { confirmation_id: cancelPreview.confirmation_id },
        "POST",
      );
      setOrder(result);
      setCancelPreview(undefined);
      setCancelError("");
      notice("Simulated group order cancelled.");
      await refresh();
    } catch (cause) {
      setCancelError(message(cause));
    } finally {
      setPlacing(false);
    }
  }

  if (error && !view)
    return (
      <main id="main-content" tabIndex={-1} className="narrow stack">
        <Back href="/squad" title="All squads" />
        <Problem retry={refresh}>{error}</Problem>
      </main>
    );
  if (!view) return <Busy text="Opening your squad…" />;

  const me = view.members.find((member) => member.is_you);
  const notReady = view.members.filter((member) => !member.ready).map((member) => member.display_name);
  const missing = view.members.filter((member) => !member.has_items).map((member) => member.display_name);
  const invite = createdInvite ? inviteLink(createdInvite.path) : "";
  const readyBlock =
    !view.restaurant
      ? "Choose one restaurant first."
      : notReady.length
        ? "Waiting for " + notReady.join(", ") + " to mark ready."
        : missing.length
          ? "Waiting for a dish from " + missing.join(", ") + "."
          : view.cart.problems.length
            ? "Resolve the cart checks before checkout."
            : "";

  return (
    <main id="main-content" tabIndex={-1} className="wrap stack squadpage">
      <div className="row between">
        <div className="stack">
          <Back href="/squad" title="All squads" />
          <Breadcrumbs
            items={[
              { href: "/home", label: "Home" },
              { href: "/squad", label: "Genie Squad" },
              { label: view.name },
            ]}
          />
          <span className="eyebrow">Genie Squad · {label(view.role)}</span>
          <h1>{view.name}</h1>
          <p>
            {view.city} · {view.members.length} {view.members.length === 1 ? "member" : "members"} ·{" "}
            {view.restaurant?.name || "No restaurant chosen yet"}
          </p>
        </div>
        <div className="chips">
          <span className={view.status === "open" ? "green" : ""}>{label(view.status)}</span>
          <span>{label(view.checkout_stage)}</span>
        </div>
      </div>

      {offline && <Problem retry={refresh}>Live updates paused. Showing the last known squad state.</Problem>}
      {actionError && <Problem>{actionError}</Problem>}
      {view.status === "closed" && (
        <section className="lav stack">
          <b>
            <LockKeyhole /> This squad is closed
          </b>
          <p>Invitations were revoked and no more edits or checkouts are allowed.</p>
        </section>
      )}
      {open && !order && !view.order_id && (
        <nav className="chips squad-nav" aria-label="Squad sections">
          <a href="#squad-restaurant">Restaurant</a>
          {view.restaurant && <a href="#squad-menu">Menu</a>}
          <a href="#squad-cart">Shared cart</a>
          <a href="#squad-members">Members</a>
          {view.is_host && <a href="#squad-checkout">Host checkout</a>}
        </nav>
      )}

      {order || view.order_id ? (
        <SquadOrderPanel
          order={order}
          error={orderError}
          canCancel={!!order?.can_cancel}
          busy={placing || cancelBusy}
          cancelPreview={cancelPreview}
          cancelError={cancelError}
          onPreviewCancel={previewCancel}
          onConfirmCancel={confirmCancel}
          onCloseCancelSheet={() => {
            setCancelPreview(undefined);
            setCancelError("");
          }}
          onRefresh={refresh}
        />
      ) : (
        <div className="two mainleft">
          <div className="stack">
            {open && (!view.restaurant || changeRestaurant) && (
              <section className="card stack" id="squad-restaurant">
                <div className="row between">
                  <div>
                    <h2>{view.restaurant ? "Change restaurant" : "Choose a restaurant"}</h2>
                    <small>Recommendations only include choices that fit every member&apos;s rules and budget.</small>
                  </div>
                  <div className="row">
                    {view.restaurant && (
                      <button className="soft small" onClick={() => setChangeRestaurant(false)}>
                        Keep current restaurant
                      </button>
                    )}
                    <button className="soft small" aria-label="Refresh matches" onClick={recs.refresh}>
                      <RefreshCw /> Refresh matches
                    </button>
                  </div>
                </div>
                {recs.error ? (
                  <Problem retry={recs.refresh}>{recs.error}</Problem>
                ) : !recs.value ? (
                  <Busy text="Finding a shared table…" />
                ) : !recs.value.restaurants.length ? (
                  <div className="stack">
                    <Problem>{recs.value.reason || "No restaurant fits every member right now."}</Problem>
                    {recs.value.conflicts.map((conflict) => (
                      <p key={conflict.member_id}>
                        <b>{conflict.display_name}</b>
                        {conflict.is_you ? " (you)" : ""}:{" "}
                        {conflict.reasons.map((reason) => label(reason)).join(" · ")}
                      </p>
                    ))}
                  </div>
                ) : (
                  <div className="stack">
                    {view.restaurant && (
                      <div className="pale row between">
                        <div>
                          <b>Current: {view.restaurant.name}</b>
                          <small>
                            {view.restaurant.cuisine} · {view.restaurant.city} · open {view.restaurant.open_hours}
                          </small>
                        </div>
                        <span className="green">Current restaurant</span>
                      </div>
                    )}
                    {recs.value.restaurants.slice(0, 6).map((option) => {
                      const selected = view.restaurant?.id === option.restaurant.id;
                      return (
                        <article className="squad-rec" key={option.restaurant.id}>
                          <div className="row between">
                            <div>
                              <b>{option.restaurant.name}</b>
                              <small>
                                {option.restaurant.cuisine} · {option.restaurant.city} ·{" "}
                                {option.restaurant.open_hours}
                              </small>
                            </div>
                            <div className="chips">
                              <span>
                                <Star /> {option.restaurant.rating}
                              </span>
                              <span>{option.eta_minutes} min est.</span>
                              <span>{option.variety_count} choices</span>
                            </div>
                          </div>
                          <p>{option.why.join(" · ")}</p>
                          <div className="chips">
                            {option.member_support.map((support) => (
                              <span key={support.member_id}>
                                {support.display_name}
                                {support.is_you ? " (you)" : ""}: {support.budget_fit_count} fit
                              </span>
                            ))}
                          </div>
                          {view.is_host ? (
                            <button
                              className={selected ? "soft" : "btn small"}
                              disabled={busy || selected}
                              onClick={() => chooseRestaurant(option.restaurant.id, option.restaurant.name)}
                            >
                              {selected ? "Chosen" : "Choose " + option.restaurant.name}
                            </button>
                          ) : (
                            <small>The host chooses the single restaurant.</small>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {open && view.restaurant && !changeRestaurant && (
              <section className="card stack" id="squad-restaurant">
                <div className="row between">
                  <div>
                    <span className="eyebrow">Shared restaurant</span>
                    <h2>{view.restaurant.name}</h2>
                    <small>
                      {view.restaurant.cuisine} · {view.restaurant.city} · open {view.restaurant.open_hours} ·
                      rated {view.restaurant.rating}
                    </small>
                  </div>
                  <span className="chips">
                    <span className="green">Selected</span>
                  </span>
                </div>
                {view.is_host ? (
                  <div className="row between">
                    <small>
                      Changing restaurant clears all squad dishes and ready states for everyone.
                    </small>
                    <button className="soft small" onClick={() => setChangeRestaurant(true)}>
                      Change restaurant
                    </button>
                  </div>
                ) : (
                  <small>The host chose this restaurant. Add your dishes from its menu below.</small>
                )}
              </section>
            )}

            {view.restaurant && (
              <section className="card stack" id="squad-menu">
                <div className="row between">
                  <div>
                    <h2>{view.restaurant.name} menu</h2>
                    <small>
                      Your remaining squad budget: {me ? money(me.remaining_paise) : "—"}
                    </small>
                  </div>
                  <Link className="soft small" href={"/restaurants/" + view.restaurant.id}>
                    Restaurant info
                  </Link>
                </div>
                {menu.error ? (
                  <Problem retry={menu.refresh}>{menu.error}</Problem>
                ) : !menu.value ? (
                  <Busy text="Checking the menu…" />
                ) : !menu.value.dishes.length ? (
                  <p>No dishes are listed for this restaurant.</p>
                ) : (
                  <div className="stack">
                    {open && (
                      <div className="lav">
                        <b>
                          <ShieldCheck /> Menu safety
                        </b>
                        <p>{menu.value.allergen_notice}</p>
                      </div>
                    )}
                    {menu.value.dishes.map((dish) => {
                      const own = view.cart.items.find(
                        (item) => item.is_you && item.dish_id === dish.dish_id,
                      );
                      const conflicts = dish.conflicts.map((conflict) => label(conflict)).join(" · ");
                      return (
                        <article className="squad-dish" key={dish.dish_id}>
                          <DishImage name={dish.name} cls="thumb" />
                          <div className="grow stack">
                            <div className="row between">
                              <b>{dish.name}</b>
                              <strong>{money(dish.price_paise)}</strong>
                            </div>
                            <div className="chips">
                              <span className={dish.jain_friendly ? "green" : ""}>
                                {dish.jain_friendly ? "Jain friendly" : label(dish.veg_type)}
                              </span>
                              <span>Spice {dish.spice_level}/5</span>
                              {dish.within_budget === false && <span className="bad">Over budget</span>}
                              {!dish.available && <span className="bad">Unavailable</span>}
                            </div>
                            {!!dish.conflicts.length && <small>Conflicts: {conflicts}</small>}
                            <small>
                              Listed or inferred allergens:{" "}
                              {[...dish.listed_allergens, ...dish.inferred_allergens].map(label).join(", ") ||
                                "None recorded"}
                            </small>
                            {own ? (
                              <div className="row between">
                                <Quantity
                                  value={own.quantity}
                                  disabled={busy || !open}
                                  onChange={(quantity) => {
                                    if (!view) return;
                                    if (quantity < 1)
                                      submit(
                                        "squads/" + id + "/cart/items/" + dish.dish_id,
                                        "DELETE",
                                        { squad_version: view.version },
                                        "Remove " + dish.name + "?",
                                      );
                                    else
                                      submit(
                                        "squads/" + id + "/cart/items/" + dish.dish_id,
                                        "PATCH",
                                        { quantity, squad_version: view.version },
                                        "Change " + dish.name + " to " + quantity + " portions",
                                      );
                                  }}
                                />
                                <small>In your squad selection</small>
                              </div>
                            ) : (
                              <button
                                className="btn small"
                                disabled={busy || !open || !dish.eligible}
                                onClick={() =>
                                  submit(
                                    "squads/" + id + "/cart/items",
                                    "POST",
                                    { dish_id: dish.dish_id, quantity: 1, squad_version: view.version },
                                    "Add " + dish.name + " to your squad selection?",
                                  )
                                }
                              >
                                {!dish.eligible
                                  ? "Restricted by your rules"
                                  : open
                                    ? "Add to my squad selection"
                                    : "Squad not open"}
                                {dish.eligible && open && <Plus />}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {!view.restaurant && (
              <section className="lav stack">
                <b>
                  <Clock3 /> Waiting for a shared restaurant
                </b>
                <p>
                  The host will choose one restaurant that has eligible choices for everyone. You can still update
                  your squad preferences below.
                </p>
              </section>
            )}

            <SquadBillCard
              view={view}
              busy={busy}
              onQuantity={(item, quantity) => {
                if (!view) return;
                if (quantity < 1)
                  submit(
                    "squads/" + id + "/cart/items/" + item.dish_id,
                    "DELETE",
                    { squad_version: view.version },
                    "Remove " + item.name + "?",
                  );
                else
                  submit(
                    "squads/" + id + "/cart/items/" + item.dish_id,
                    "PATCH",
                    { quantity, squad_version: view.version },
                    "Change " + item.name + " to " + quantity + " portions",
                  );
              }}
            />

            <section className="card stack" id="squad-members">
              <div className="row between">
                <h2>Members</h2>
                <span className="chips">
                  <span>{view.members.filter((member) => member.ready).length} ready</span>
                </span>
              </div>
              {view.members.map((member) => {
                const prefs = member.preferences;
                return (
                  <article className="squad-member" key={member.id}>
                    <div className="row between">
                      <div>
                        <b>
                          {member.display_name}
                          {member.is_you ? " (you)" : ""}
                        </b>
                        <small>
                          {member.role === "host" ? "Host" : "Member"} ·{" "}
                          {member.has_items ? "dishes chosen" : "no dishes yet"}
                        </small>
                      </div>
                      <div className="chips">
                        {member.role === "host" && (
                          <span>
                            <Crown /> Host
                          </span>
                        )}
                        <span className={member.ready ? "green" : ""}>{member.ready ? "Ready" : "Choosing"}</span>
                      </div>
                    </div>
                    <div className="chips">
                      <span>{dietNames[prefs.diet] || prefs.diet}</span>
                      <span>
                        {prefs.allergens.length
                          ? "Avoids " + prefs.allergens.map(label).join(", ")
                          : "No listed allergens"}
                      </span>
                      <span>
                        <LockKeyhole /> Budget {money(prefs.budget_paise)}
                      </span>
                      {prefs.spice_level != null && <span>Spice {prefs.spice_level}/5</span>}
                    </div>
                    <div className="row between">
                      <small>
                        Share {money(member.subtotal_paise)} ·{" "}
                        {member.remaining_paise < 0
                          ? money(Math.abs(member.remaining_paise)) + " over budget"
                          : money(member.remaining_paise) + " left"}
                        {member.over_budget && member.budget_approved ? " · share approved" : ""}
                      </small>
                    </div>
                    {view.is_host && open && !member.is_you && (
                      <button
                        className="link danger"
                        disabled={busy}
                        onClick={() =>
                          setConfirmAction({
                            title: "Remove " + member.display_name + "?",
                            body: "Their squad dishes are removed and their invitation access is revoked for this squad.",
                            label: "Remove member",
                            run: () =>
                              submit(
                                "squads/" + id + "/members/" + member.id + "/remove",
                                "POST",
                                { squad_version: view.version },
                                "Remove " + member.display_name + "?",
                              ),
                          })
                        }
                      >
                        <Trash2 /> Remove from squad
                      </button>
                    )}
                  </article>
                );
              })}
              {me && open && (
                <PreferencesForm
                  key={me.id}
                  view={view}
                  member={me}
                  busy={busy}
                  onSave={(body) =>
                    submit("squads/" + id + "/preferences", "PATCH", body, "Update your squad preferences?", () => {
                      recs.refresh();
                      menu.refresh();
                    })
                  }
                />
              )}
            </section>
          </div>

          <aside className="stack sticky">
            {me && open && (
              <section className="budget stack">
                <div className="row between">
                  <span>
                    <LockKeyhole /> Your squad share
                  </span>
                  <strong>{money(me.subtotal_paise)}</strong>
                </div>
                <div className="row between">
                  <span>Budget {money(me.preferences.budget_paise)}</span>
                  <b>
                    {me.remaining_paise < 0
                      ? money(Math.abs(me.remaining_paise)) + " over"
                      : money(me.remaining_paise) + " left"}
                  </b>
                </div>
                {me.over_budget && (
                  <p>
                    {me.budget_approved
                      ? "You approved this exact over-budget share."
                      : "Approve this exact share or choose a smaller quantity."}
                  </p>
                )}
                {me.ready ? (
                  <div className="stack">
                    <span className="green squad-ready-status" role="status">
                      <Check /> You&apos;re ready
                    </span>
                    <button
                      className="soft"
                      disabled={busy}
                      onClick={() => {
                        if (!view) return;
                        submit(
                          "squads/" + id + "/ready",
                          "POST",
                          { ready: false, squad_version: view.version },
                          "Undo your ready status?",
                        );
                      }}
                    >
                      Undo readiness
                    </button>
                  </div>
                ) : (
                  <button
                    className="btn lime"
                    disabled={busy || !me.has_items}
                    onClick={() => {
                      if (!view) return;
                      submit(
                        "squads/" + id + "/ready",
                        "POST",
                        { ready: true, squad_version: view.version },
                        "Mark your squad selection ready?",
                      );
                    }}
                  >
                    Mark my selection ready <Check />
                  </button>
                )}
                {!me.has_items && <small>Choose at least one dish before marking ready.</small>}
              </section>
            )}

            {open && view.is_host && (
              <section className="card stack" id="squad-checkout">
                <h3>Host checkout</h3>
                <div className="lav stack">
                  <b>
                    <ShieldCheck /> Host approval required
                  </b>
                  <p>
                    Only you can place or cancel the group order. By confirming, you approve the whole reviewed
                    order for every member. Any member edit, restaurant change or profile change requires a fresh
                    preview.
                  </p>
                </div>
                {preview && !previewExpired && !changed ? (
                  <>
                    <div className="row between">
                      <b>Total</b>
                      <h2>{money(preview.total_paise)}</h2>
                    </div>
                    <small>
                      Deliver to {preview.destination.address || "saved address"}, {preview.destination.city} ·{" "}
                      {preview.eta.minutes} min est.
                    </small>
                    <div className="stack">
                      {preview.members.map((member) => (
                        <div className="row between" key={member.member_id}>
                          <span>
                            {member.display_name}
                            {member.is_you ? " (you)" : ""}
                          </span>
                          <b>{money(member.share_paise)}</b>
                        </div>
                      ))}
                    </div>
                    <Countdown end={Date.parse(preview.expires_at)} expire={() => setPreviewExpired(true)} />
                    {preview.requires_extra_approval && (
                      <p className="warn">Above ₹2,000. A second explicit approval will be required.</p>
                    )}
                    <button
                      className="btn"
                      disabled={placing || busy || !!challenge}
                      onClick={() => placeGroup()}
                    >
                      {placing
                        ? "Submitting…"
                        : preview.requires_extra_approval
                          ? "Approve preview · " + money(preview.total_paise)
                          : "Confirm and place group order · " + money(preview.total_paise)}
                    </button>
                    <button className="link" disabled={placing} onClick={() => setPreview(undefined)}>
                      Edit before confirming
                    </button>
                  </>
                ) : (
                  <>
                    {changed && (
                      <Problem>Squad selections changed since that preview. Review the group order again.</Problem>
                    )}
                    {previewExpired && <Problem>That preview expired. Create a fresh group preview.</Problem>}
                    {readyBlock && <p>{readyBlock}</p>}
                    <button
                      className="btn"
                      disabled={busy || !view.can_checkout}
                      onClick={createPreview}
                    >
                      Review group checkout <ArrowRight />
                    </button>
                  </>
                )}
              </section>
            )}

            {open && view.is_host && (
              <section className="card stack">
                <div className="row between">
                  <h3>Invite people</h3>
                  <UserPlus />
                </div>
                <p>
                  New links are shown once, expire automatically and can be revoked. Closed or placed squads
                  invalidate outstanding invitations.
                </p>
                <button className="btn" disabled={busy} onClick={makeInvitation}>
                  <Plus /> Create invitation
                </button>
                {createdInvite && (
                  <div className="lav stack">
                    <b>New private invitation</b>
                    <label>
                      Invitation link
                      <div className="field">
                        <input
                          aria-label="New invitation link"
                          readOnly
                          value={invite}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                          type="button"
                          className="soft small"
                          onClick={() => copyText(invite, notice)}
                        >
                          <Copy /> Copy
                        </button>
                      </div>
                    </label>
                    <small>
                      Uses {createdInvite.uses}/{createdInvite.max_uses} · expires{" "}
                      {new Date(createdInvite.expires_at).toLocaleString("en-IN")}
                    </small>
                    <button className="soft small" onClick={() => setCreatedInvite(undefined)}>
                      Hide link
                    </button>
                  </div>
                )}
                {invites.error ? (
                  <Problem retry={invites.refresh}>{invites.error}</Problem>
                ) : invites.value?.length ? (
                  <div className="stack">
                    {invites.value.map((invitation) => (
                      <div className="squad-invite row between" key={invitation.id}>
                        <div>
                          <b>{invitation.active ? "Active invitation" : "Inactive invitation"}</b>
                          <small>
                            Uses {invitation.uses}/{invitation.max_uses} · expires{" "}
                            {new Date(invitation.expires_at).toLocaleString("en-IN")}
                          </small>
                        </div>
                        {invitation.active && (
                          <button
                            className="soft small danger"
                            disabled={busy}
                            onClick={() => revokeInvitation(invitation.id)}
                          >
                            <XCircle /> Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <small>No invitations created yet.</small>
                )}
              </section>
            )}

            {view.can_close && (
              <button
                className="soft danger"
                disabled={busy}
                onClick={() =>
                  setConfirmAction({
                    title: "Close this squad?",
                    body: "Outstanding invitations are revoked and no further edits or checkout are allowed.",
                    label: "Close squad",
                    run: () => {
                      if (!view) return;
                      submit(
                        "squads/" + id + "/close",
                        "POST",
                        { squad_version: view.version },
                        "Close this squad?",
                      );
                    },
                  })
                }
              >
                <LockKeyhole /> Close squad
              </button>
            )}
            {view.can_leave && (
              <button
                className="soft danger"
                disabled={busy}
                onClick={() =>
                  setConfirmAction({
                    title: "Leave this squad?",
                    body: "Your squad dishes are removed and you will need a fresh invitation to rejoin.",
                    label: "Leave squad",
                    run: async () => {
                      if (!view || lock.current) return;
                      lock.current = true;
                      setBusy(true);
                      setActionError("");
                      try {
                        await api<{ left: boolean }>(
                          "squads/" + id + "/leave",
                          { squad_version: view.version },
                          "POST",
                        );
                        router.push("/squad");
                      } catch (cause) {
                        setActionError(message(cause));
                      } finally {
                        lock.current = false;
                        setBusy(false);
                      }
                    },
                  })
                }
              >
                <LogOut /> Leave squad
              </button>
            )}
          </aside>
        </div>
      )}

      {challenge && preview && !previewExpired && !changed && (
        <Sheet
          title="High-value group confirmation"
          close={() => {
            if (!placing) setChallenge(undefined);
          }}
        >
          <AlertTriangle />
          <h2>Please confirm once more</h2>
          <p>
            This group total is above ₹2,000. This second explicit approval places the simulated group order.
          </p>
          <div className="row between">
            <b>Final group amount</b>
            <h2>{money(preview.total_paise)}</h2>
          </div>
          <Countdown end={Date.parse(challenge.expires_at)} expire={() => setPreviewExpired(true)} />
          <button className="btn" disabled={placing} onClick={() => placeGroup(challenge.challenge_id)}>
            Yes, approve and place · {money(preview.total_paise)}
          </button>
          <button className="soft" disabled={placing} onClick={() => setChallenge(undefined)}>
            Decline and review again
          </button>
        </Sheet>
      )}

      {pending && (
        <Sheet
          title={pending.kind === "budget" ? "Budget approval" : "Change restaurant?"}
          close={() => setPending(undefined)}
        >
          {pending.kind === "budget" ? (
            <>
              <h2>Over by {money(pending.details.excess_paise || 0)}</h2>
              <p>
                Limit {money(pending.details.budget_paise || 0)} · proposed share{" "}
                {money(pending.details.proposed_total_paise || 0)}
              </p>
              <div className="budget">
                <p>
                  Only this exact squad selection can exceed your limit. The approval is bound to this amount, dish
                  list, restaurant and squad version.
                </p>
              </div>
              <button
                className="btn"
                onClick={() => {
                  const action = pending;
                  setPending(undefined);
                  action.retry({ budget_approval: action.details.budget_approval });
                }}
              >
                Approve {money(pending.details.proposed_total_paise || 0)} for this selection
              </button>
              <button className="soft" onClick={() => setPending(undefined)}>
                Keep my current selection
              </button>
            </>
          ) : (
            <>
              <h2>{pending.description}</h2>
              <p>
                Changing restaurant removes all existing squad dishes and clears everyone&apos;s ready state.
                {pending.details.affected_items
                  ? " " + pending.details.affected_items + " affected portion(s)."
                  : ""}
              </p>
              <button
                className="btn"
                onClick={() => {
                  const action = pending;
                  setPending(undefined);
                  action.retry({ approve_switch: true });
                }}
              >
                Replace squad selections
              </button>
              <button className="soft" onClick={() => setPending(undefined)}>
                Keep current restaurant
              </button>
            </>
          )}
        </Sheet>
      )}

      {confirmAction && (
        <Sheet title={confirmAction.title} close={() => setConfirmAction(undefined)}>
          <h2>{confirmAction.title}</h2>
          <p>{confirmAction.body}</p>
          <button
            className="btn dangerbtn"
            disabled={busy}
            onClick={() => {
              const action = confirmAction;
              setConfirmAction(undefined);
              action.run();
            }}
          >
            {confirmAction.label}
          </button>
          <button className="soft" onClick={() => setConfirmAction(undefined)}>
            Cancel
          </button>
        </Sheet>
      )}
    </main>
  );
}

function PreferencesForm({
  view,
  member,
  busy,
  onSave,
}: {
  view: SquadView;
  member: SquadView["members"][number];
  busy: boolean;
  onSave: (body: Record<string, unknown>) => void;
}) {
  const prefs = member.preferences;
  const [diet, setDiet] = useState(prefs.override_diet || "");
  const [extra, setExtra] = useState<string[]>(prefs.extra_allergens || []);
  const [budget, setBudget] = useState(
    prefs.override_budget_paise ? String(prefs.override_budget_paise / 100) : "",
  );
  const [spice, setSpice] = useState(
    prefs.override_spice_level == null ? "" : String(prefs.override_spice_level),
  );
  const [localError, setLocalError] = useState("");
  const savedAllergens = prefs.saved_allergens || [];
  function toggleAllergen(value: string) {
    setExtra((current) =>
      current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value],
    );
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    let rupees: number | null = null;
    if (budget.trim()) {
      rupees = Number(budget);
      if (!Number.isFinite(rupees) || rupees <= 0) {
        setLocalError("Enter a positive budget amount in rupees.");
        return;
      }
    }
    setLocalError("");
    onSave({
      squad_version: view.version,
      diet: diet || null,
      extra_allergens: extra,
      budget: rupees,
      spice_level: spice === "" ? null : Number(spice),
    });
  }
  return (
    <form className="lav stack" onSubmit={submit}>
      <b>
        <Sparkles /> Your squad preferences
      </b>
      <p>
        Your saved diet, allergens and budget always apply. You can only make your diet stricter or lower your
        budget; extra allergens add to your saved exclusions. Other members see only the effective group rules,
        never your saved profile values.
      </p>
      <div className="grid2">
        <label>
          Squad diet override
          <select value={diet} onChange={(e) => setDiet(e.target.value)}>
            <option value="">Use saved ({dietNames[prefs.saved_diet || ""] || "saved"})</option>
            {Object.entries(dietNames).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Budget override (₹, optional)
          <input
            name="squad_budget"
            type="number"
            min="1"
            step="1"
            value={budget}
            placeholder={
              prefs.saved_budget_paise ? "Saved " + prefs.saved_budget_paise / 100 : "Use saved"
            }
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        <label>
          Spice preference override
          <select value={spice} onChange={(e) => setSpice(e.target.value)}>
            <option value="">
              Use saved{prefs.saved_spice_level != null ? " (" + prefs.saved_spice_level + "/5)" : ""}
            </option>
            {[0, 1, 2, 3, 4, 5].map((level) => (
              <option key={level} value={String(level)}>
                {level}/5
              </option>
            ))}
          </select>
        </label>
        <div className="stack">
          <small>Saved exclusions: {savedAllergens.length ? savedAllergens.map(label).join(", ") : "none"}</small>
          <small>Effective allergens: {prefs.allergens.length ? prefs.allergens.map(label).join(", ") : "none"}</small>
        </div>
      </div>
      <fieldset className="squad-fieldset">
        <legend>Extra allergens to avoid in this squad</legend>
        <div className="chips">
          {allergens.map((allergen) => (
            <label key={allergen} className="squad-check">
              <input
                type="checkbox"
                checked={extra.includes(allergen)}
                onChange={() => toggleAllergen(allergen)}
              />
              {label(allergen)}
            </label>
          ))}
        </div>
      </fieldset>
      {localError && <Problem>{localError}</Problem>}
      <button className="btn" disabled={busy || view.status !== "open"}>
        Save squad preferences
      </button>
    </form>
  );
}

function SquadBillCard({
  view,
  busy,
  onQuantity,
}: {
  view: SquadView;
  busy: boolean;
  onQuantity: (item: SquadView["cart"]["items"][number], quantity: number) => void;
}) {
  return (
    <section className="card stack" id="squad-cart">
      <div className="row between">
        <div>
          <h2>Shared cart &amp; bill</h2>
          <small>
            {view.cart.portions} {view.cart.portions === 1 ? "portion" : "portions"} · one restaurant
          </small>
        </div>
        {view.restaurant && (
          <span className="chips">
            <span>{view.restaurant.name}</span>
          </span>
        )}
      </div>
      {!view.cart.items.length ? (
        <div className="blank">
          <Art id={11} />
          <h3>No dishes selected yet</h3>
          <p>Everyone adds their own dishes once a restaurant is chosen.</p>
        </div>
      ) : (
        <div className="stack">
          {view.cart.items.map((item) => (
            <div className="mini row" key={item.member_id + ":" + item.dish_id}>
              <DishImage name={item.name} />
              <div className="grow">
                <b>{item.name}</b>
                <small>
                  {item.member_name}
                  {item.is_you ? " (you)" : ""} · {item.quantity} × {money(item.price_paise)}
                </small>
                {item.is_you && view.status === "open" && (
                  <small>Only you can change this dish from your menu selection.</small>
                )}
              </div>
              {item.is_you && view.status === "open" && (
                <Quantity
                  value={item.quantity}
                  disabled={busy}
                  onChange={(quantity) => onQuantity(item, quantity)}
                />
              )}
              <strong>{money(item.subtotal_paise)}</strong>
            </div>
          ))}
        </div>
      )}
      {!!view.cart.problems.length && (
        <Problem>{view.cart.problems.map((problem) => label(problem)).join(" · ")}</Problem>
      )}
      <div className="total" />
      <div className="row between">
        <b>Simulated bill split</b>
        <span className="chips">
          <span className="green">No real payment collected</span>
        </span>
      </div>
      {view.bill.members.map((member) => (
        <div className="squad-billrow" key={member.member_id}>
          <div className="row between">
            <b>
              {member.display_name}
              {member.is_you ? " (you)" : ""}
            </b>
            <strong>{money(member.share_paise)}</strong>
          </div>
          <small>
            {member.items.map((item) => item.quantity + " × " + item.name).join(", ") || "No dishes"} · budget{" "}
            {money(member.budget_paise)} ·{" "}
            {member.remaining_paise < 0
              ? money(Math.abs(member.remaining_paise)) + " over"
              : money(member.remaining_paise) + " left"}
          </small>
          {member.over_budget && (
            <span className={"chips " + (member.budget_approved ? "green" : "bad")}>
              <span>{member.budget_approved ? "Share approved" : "Over budget"}</span>
            </span>
          )}
        </div>
      ))}
      <div className="row between total">
        <div>
          <b>Group total</b>
          <small>
            Delivery {money(view.bill.delivery_total_paise)} · simulated billing only, no wallet, UPI or payment
            gateway
          </small>
        </div>
        <h2>{money(view.bill.total_paise)}</h2>
      </div>
    </section>
  );
}

function SquadOrderPanel({
  order,
  error,
  canCancel,
  busy,
  cancelPreview,
  cancelError,
  onPreviewCancel,
  onConfirmCancel,
  onCloseCancelSheet,
  onRefresh,
}: {
  order?: SquadOrder;
  error: string;
  canCancel: boolean;
  busy: boolean;
  cancelPreview?: SquadCancelPreview;
  cancelError: string;
  onPreviewCancel: () => void;
  onConfirmCancel: () => void;
  onCloseCancelSheet: () => void;
  onRefresh: () => void;
}) {
  const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  if (error && !order) {
    return (
      <section className="card stack">
        <Problem retry={onRefresh}>{error}</Problem>
      </section>
    );
  }
  if (!order) return <Busy text="Opening group order…" />;
  const terminal = ["DELIVERED", "CANCELLED"].includes(order.status);
  return (
    <div className="stack">
      <section className="night stack">
        <div className="row between">
          <div>
            <span className="eyebrow">Simulated group order</span>
            <h2>{label(order.status)}</h2>
            <p>
              {order.restaurant.name} · {order.destination.address || "Saved delivery address"},{" "}
              {order.destination.city}
            </p>
          </div>
          <div className="chips">
            <span className="green">{money(order.total_paise)}</span>
            {order.eta && !terminal && <span>{order.eta.minutes} min est.</span>}
          </div>
        </div>
        <p>
          Billing, payment and delivery are simulated. No real payment was collected.{" "}
          {order.allergen_notice}
        </p>
      </section>
      <div className="two mainleft">
        <div className="stack">
          <section className="card stack">
            <h3>Delivery timeline</h3>
            <div className="stack" role="list" aria-label="Delivery timeline">
              {(order.status === "CANCELLED" ? order.history.map((entry) => entry.status) : steps).map(
                (state, i) => {
                  const event = order.history.find((entry) => entry.status === state);
                  const current = state === order.status;
                  return (
                    <div
                      key={state}
                      role="listitem"
                      aria-current={current ? "step" : undefined}
                      className={"milestone row " + (event ? "completed " : "") + (current ? "active" : "")}
                    >
                      <span>{event ? <Check /> : i + 1}</span>
                      <b>{label(state)}</b>
                      <small className="end">
                        {event ? new Date(event.at).toLocaleTimeString("en-IN") : "Pending"}
                      </small>
                    </div>
                  );
                },
              )}
            </div>
          </section>
          <section className="card stack">
            <h3>Everyone&apos;s share</h3>
            {order.allocations.map((allocation) => (
              <article className="squad-member" key={allocation.member_id}>
                <div className="row between">
                  <b>
                    {allocation.display_name}
                    {allocation.is_you ? " (you)" : ""}
                  </b>
                  <strong>{money(allocation.share_paise)}</strong>
                </div>
                {allocation.items.map((item) => (
                  <div className="row between" key={item.dish_id}>
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <small>{money(item.subtotal_paise)}</small>
                  </div>
                ))}
                <small>
                  Subtotal {money(allocation.subtotal_paise)} · delivery share{" "}
                  {money(allocation.delivery_share_paise)} · budget {money(allocation.budget_paise)}
                </small>
              </article>
            ))}
          </section>
        </div>
        <aside className="stack sticky">
          <section className="card stack">
            <h3>Order summary</h3>
            <div className="row between">
              <span>Simulated total</span>
              <h2>{money(order.total_paise)}</h2>
            </div>
            <p>
              <MapPin /> {order.destination.city}
              {order.destination.address ? " · " + order.destination.address : ""}
            </p>
            <small>Simulated billing and delivery · no real payment collected.</small>
          </section>
          {error && <Problem retry={onRefresh}>{error}</Problem>}
          {cancelError && !cancelPreview && (
            <Problem retry={onPreviewCancel}>{cancelError}</Problem>
          )}
          {canCancel && (
            <button className="soft danger" disabled={busy} onClick={onPreviewCancel}>
              {busy ? "Checking…" : "Cancel group order"}
            </button>
          )}
          {!canCancel && !terminal && (
            <p>Only the host can cancel this group order, and only before preparation begins.</p>
          )}
          {!canCancel && terminal && (
            <p>This simulated group order has ended. No further cancellation is available.</p>
          )}
        </aside>
      </div>
      {cancelPreview && (
        <Sheet title="Cancel this group order?" close={onCloseCancelSheet}>
          <h2>{money(order.total_paise)} · {label(order.status)}</h2>
          <p>This cancels the whole simulated group order for every member. This cannot be undone.</p>
          <Countdown end={Date.parse(cancelPreview.expires_at)} />
          {cancelError && <Problem>{cancelError}</Problem>}
          <button className="btn dangerbtn" disabled={busy} onClick={onConfirmCancel}>
            Yes, cancel group order
          </button>
          <button className="soft" disabled={busy} onClick={onCloseCancelSheet}>
            Keep group order
          </button>
        </Sheet>
      )}
    </div>
  );
}
