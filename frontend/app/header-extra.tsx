"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { Bell, BellOff, Check, ChevronRight, Clock3, LockKeyhole, MapPin, ReceiptText,
  ShieldCheck, Sparkles, Star, Users, X } from "lucide-react";
import { Order, SquadSummary, useRead } from "./client";
import { Busy, Problem, useApp } from "./ui";

type Notice = { id: string; category: "order" | "feedback" | "squad"; title: string;
  detail: string; at: string; href: string };
const keyFor = (email: string) => "twiggy-notification-read:" + email.toLowerCase();

export function HeaderExtras() {
  const path = usePathname();
  const { email, profile, signout } = useApp();
  const orders = useRead<Order[]>("orders?scope=all&limit=30");
  const reminder = useRead<{ order: Order | null }>("feedback/reminder");
  const squads = useRead<SquadSummary[]>("squads");
  const [menu, setMenu] = useState<"notifications" | "profile" | null>(null);
  const [read, setRead] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const notificationsId = useId();
  const profileId = useId();
  const reload = useRef(() => {});
  reload.current = () => { orders.refresh(); reminder.refresh(); squads.refresh(); };
  useEffect(() => {
    try { setRead(JSON.parse(localStorage.getItem(keyFor(email)) || "[]")); }
    catch { setRead([]); }
    setReady(true);
  }, [email]);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") reload.current(); }, 30000);
    const focus = () => reload.current();
    window.addEventListener("focus", focus);
    window.addEventListener("twiggy:feedback-changed", focus);
    return () => { clearInterval(timer); window.removeEventListener("focus", focus);
      window.removeEventListener("twiggy:feedback-changed", focus); };
  }, []);
  useEffect(() => {
    if (!menu) return;
    panel.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenu(null); trigger.current?.focus(); }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [menu]);
  function mark(ids: string[]) {
    const next = [...new Set([...read, ...ids])];
    setRead(next);
    try { localStorage.setItem(keyFor(email), JSON.stringify(next.slice(-500))); } catch { /* private mode */ }
  }
  const notices: Notice[] = [];
  for (const order of orders.value || []) {
    for (const event of order.history) {
      if (event.status === "PLACED") continue;
      notices.push({ id: "order:" + order.order_id + ":" + event.status, category: "order",
        title: "Order " + event.status.toLowerCase().replaceAll("_", " "),
        detail: "Order #" + order.order_id.slice(0, 8), at: event.at, href: "/orders/" + order.order_id });
    }
  }
  const unrated = reminder.value?.order;
  if (unrated) notices.push({ id: "feedback:" + unrated.order_id, category: "feedback",
    title: "How was your delivered order?", detail: "Rate order #" + unrated.order_id.slice(0, 8),
    at: unrated.history.at(-1)?.at || "", href: "/orders/" + unrated.order_id + "#feedback" });
  for (const squad of squads.value || []) {
    if (squad.status === "placed") notices.push({ id: "squad:" + squad.id + ":placed", category: "squad",
      title: "Squad order placed", detail: squad.name, at: squad.updated_at, href: "/squad/" + squad.id });
    else if (squad.checkout_stage === "reviewing") notices.push({ id: "squad:" + squad.id + ":reviewing", category: "squad",
      title: "Squad ready for review", detail: squad.name, at: squad.updated_at, href: "/squad/" + squad.id });
  }
  const unique = [...new Map(notices.map(item => [item.id, item])).values()]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 50);
  const unread = ready ? unique.filter(item => !read.includes(item.id)).length : 0;
  const close = () => { setMenu(null); trigger.current?.focus(); };
  const open = (kind: "notifications" | "profile", button: HTMLButtonElement) => {
    if (menu === kind) { close(); return; }
    trigger.current = button; setMenu(kind); reload.current();
  };
  const loading = !orders.value && !orders.error || !reminder.value && !reminder.error ||
    !squads.value && !squads.error;
  const error = orders.error || reminder.error || squads.error;
  const content = menu === "notifications" ? <>
    <div className="row between"><h2>Notifications</h2><button type="button" className="round" onClick={close} aria-label="Close notifications"><X /></button></div>
    <div className="row between"><small aria-live="polite">{unread} unread</small>
      <button type="button" className="link" disabled={!unread} onClick={() => mark(unique.map(item => item.id))}>Mark all read</button></div>
    {error ? <Problem retry={() => reload.current()}>{error}</Problem> :
      loading ? <Busy text="Checking updates…" /> :
      !unique.length ? <div className="header-empty"><BellOff /><b>You’re all caught up</b><p>Order and Squad updates will appear here.</p></div> :
      <div className="header-notice-list">{unique.map(item => <div className={"header-notice " + (!read.includes(item.id) ? "unread" : "")} key={item.id}>
        <span className="header-notice-icon">{item.category === "order" ? <ReceiptText /> : item.category === "feedback" ? <Star /> : <Users />}</span>
        <Link href={item.href} onClick={() => { mark([item.id]); close(); }}>
          <b>{item.title}</b><span>{item.detail}</span><small><Clock3 /> {new Date(item.at).toLocaleString("en-IN")}</small>
        </Link>
        {!read.includes(item.id) && <button type="button" aria-label={"Mark " + item.title + " read"} className="round" onClick={() => mark([item.id])}><Check /></button>}
      </div>)}</div>}
  </> : <>
    <div className="row between"><h2>My account</h2><button type="button" className="round" onClick={close} aria-label="Close profile menu"><X /></button></div>
    <div className="profile-menu-person"><span className="avatar">{profile.full_name?.slice(0, 1).toUpperCase() || "TG"}</span>
      <span><b>{profile.full_name || "Twiggy customer"}</b><small>{email}</small>
        <small>{profile.city || "Choose city"} · {profile.diet || "Set diet"} · ₹{profile.budget || 0} Budget Lock</small></span></div>
    {[
      ["/profile", "Profile", <ChevronRight key="a" />],
      ["/orders", "Orders and feedback", <ReceiptText key="b" />],
      ["/profile#food", "Dietary preferences", <ShieldCheck key="d" />],
      ["/profile#budget", "Budget Lock", <LockKeyhole key="e" />],
      ["/settings/assistants", "Connected assistants", <Sparkles key="f" />],
    ].map(([href, title, icon]) => <Link className="profile-menu-link" href={href as string} onClick={close} key={href as string}>
      {icon}<span>{title}</span></Link>)}
    <button type="button" className="profile-menu-link" onClick={() => { close(); window.dispatchEvent(new Event("twiggy:open-location")); }}>
      <MapPin /><span>Saved addresses</span></button>
    <button type="button" className="profile-menu-link danger" onClick={() => {close(); signout();}}>Sign out</button>
  </>;
  return <>
    <button type="button" className={"icon header-action " + (menu === "notifications" ? "active" : "")}
      aria-label={"Notifications" + (unread ? ", " + unread + " unread" : "")}
      aria-expanded={menu === "notifications"} aria-haspopup="dialog" aria-controls={notificationsId}
      onClick={event => open("notifications", event.currentTarget)}>
      <Bell /><span className="tip" role="tooltip">Notifications</span>{unread > 0 && <sup aria-hidden="true">{unread > 9 ? "9+" : unread}</sup>}
    </button>
    <button type="button" className={"avatar header-action " + (menu === "profile" || path.startsWith("/profile") ? "active" : "")}
      aria-label="Profile menu" aria-haspopup="dialog" aria-expanded={menu === "profile"} aria-controls={profileId}
      onClick={event => open("profile", event.currentTarget)}>
      {profile.full_name?.slice(0, 1).toUpperCase() || "TG"}<span className="tip" role="tooltip">Profile</span>
    </button>
    {menu && createPortal(<div className="header-menu-shade" onMouseDown={event => {if(event.target === event.currentTarget)close();}}>
      <div ref={panel} id={menu === "notifications" ? notificationsId : profileId} tabIndex={-1} role="dialog" aria-modal="true"
        aria-label={menu === "notifications" ? "Notifications" : "Profile menu"} className="header-menu-panel card stack"
        onKeyDown={event => {
          if(event.key !== "Tab")return;
          const buttons = [...(panel.current?.querySelectorAll<HTMLElement>("a,button:not(:disabled)") || [])];
          if(!buttons.length){event.preventDefault();return;}
          const active = document.activeElement;
          const inside = !!active && !!panel.current?.contains(active);
          if(event.shiftKey && (active === buttons[0] || active === panel.current || !inside)){event.preventDefault();buttons.at(-1)?.focus();}
          else if(!event.shiftKey && (active === buttons.at(-1) || !inside)){event.preventDefault();buttons[0].focus();}
        }}>{content}</div>
    </div>, document.body)}
  </>;
}
