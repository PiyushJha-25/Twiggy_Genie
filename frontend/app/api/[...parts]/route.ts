import { NextRequest, NextResponse } from "next/server";

const server = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8010";
const cookie = "twiggy_session";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (
    !/^\/api\/(?:health|auth\/(login|signup|me|logout)|profile(?:\/assistant)?|addresses(?:\/[a-f0-9-]{36}(?:\/select)?)?|restaurants(?:\/R\d{3}(?:\/(?:menu|reviews))?)?|cart(?:\/(?:items(?:\/D\d{4})?|replace))?|orders(?:\/(?:preview|place|[a-f0-9-]{36}(?:\/(?:cancel|history|reorder(?:-preview)?|feedback(?:\/dismiss)?))?))?|feedback\/reminder|squads(?:\/(?:join|[a-f0-9-]{36}(?:\/(?:preferences|ready|leave|close|restaurant|recommendations|menu|invitations(?:\/[a-f0-9-]{36}\/revoke)?|members\/[a-f0-9-]{36}\/remove|cart\/items(?:\/D\d{4})?|checkout\/(?:preview|place)|order(?:\/cancel(?:\/preview)?)?))?))?|genie\/(history|stream|new))$/.test(
      pathname,
    )
  )
    return new Response(null, { status: 404 });
  if (
    req.method !== "GET" &&
    (req.headers.get("sec-fetch-site") === "cross-site" ||
      (req.headers.get("origin") && new URL(req.headers.get("origin")!).host !== req.headers.get("host")) ||
      req.headers.get("x-twiggy") !== "1")
  )
    return new Response(null, { status: 403 });
  const key = req.cookies.get(cookie)?.value;
  const login = /^\/api\/auth\/(signup|login)$/.test(pathname);
  const logout = pathname === "/api/auth/logout";
  if (pathname !== "/api/health" && !login && !logout && !key)
    return NextResponse.json({ message: "Sign in to continue." }, { status: 401, headers });
  try {
    const upstream = logout
      ? null
      : await fetch(server.replace(/\/$/, "") + pathname + search, {
          method: req.method,
          cache: "no-store",
          redirect: "error",
          signal: req.signal,
          headers: {
            "Content-Type": "application/json",
            Accept: req.headers.get("accept") || "application/json",
            ...(!login && key ? { Authorization: "Bearer " + key } : {}),
          },
          body: req.method === "GET" ? undefined : (await req.text()) || undefined,
        });
    const ok = login && upstream?.ok;
    const reply =
      ok || logout
        ? NextResponse.json({ ok: true }, { headers })
        : new NextResponse(upstream!.body, {
            status: upstream!.status,
            headers: {
              ...headers,
              "Content-Type": upstream!.headers.get("content-type") || "application/json",
              "X-Accel-Buffering": "no",
            },
          });
    if (pathname === "/api/health" && upstream?.headers.get("x-genie-mode") === "isolated") {
      reply.headers.set("x-genie-mode", "isolated");
    }
    if (ok || logout || upstream?.status === 401) {
      const value = ok ? (await upstream!.json()).token : "";
      reply.cookies.set(cookie, value, {
        path: "/",
        sameSite: "lax",
        httpOnly: true,
        secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
        ...(value ? {} : { maxAge: 0 }),
      });
    }
    return reply;
  } catch {
    return NextResponse.json(
      { message: "The kitchen is offline. Check the API connection." },
      { status: 503, headers },
    );
  }
}
export { proxy as GET, proxy as POST, proxy as DELETE, proxy as PATCH, proxy as PUT };
