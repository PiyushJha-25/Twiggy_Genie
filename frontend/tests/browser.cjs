const { chromium } = require("playwright-core");
const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({ viewport: { width: 1320, height: 920 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => {
    process.exitCode = 1;
    console.log("client error", e.name);
  });
  p.on("response", (res) => {
    if (res.status() >= 400) console.log(res.status(), new URL(res.url()).pathname);
  });
  const snap = async (name) => {
    await p.waitForTimeout(650);
    console.log(name, (await p.locator("body").innerText()).slice(0, 122));
    await p.screenshot({ path: "test-results/" + name + ".jpg", quality: 78 });
  };
  const go = async (url) => {
    await p.goto(base + url);
    await p.waitForTimeout(240);
  };
  try {
    if (!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(base)) throw Error("Use a loopback test server");
    const proof = await p.request.get(base + "/api/health");
    if (proof.headers()["x-genie-mode"] !== "isolated") throw Error("Use the isolated test server");
    for (const width of [1320, 768, 375]) {
      await p.setViewportSize({ width, height: 850 });
      await go("/");
      const hero = p.getByRole("img", { name: "Twiggy Genie food companion artwork" });
      await hero.waitFor();
      const geometry = await p.evaluate(() => ({
        overflow: document.body.scrollWidth > innerWidth + 2,
        hero: getComputedStyle(document.querySelector(".heroart > .art")).backgroundImage,
      }));
      if (geometry.overflow) throw Error("Landing overflow at " + width);
      if (!geometry.hero.includes("/art/12.webp")) throw Error("Clean landing hero artwork missing");
    }
    await p.setViewportSize({ width: 1320, height: 920 });
    await go("/signup?food=cuisine%3DBiryani");
    if (process.env.VIEWPORTS) await snap("signup");
    const password = require("node:crypto").randomBytes(16).toString("hex");
    let seed = Date.now() + "@example.org";
    let fill = async (k, v) => p.locator("[name=" + k + "]").fill(v);
    if (!process.env.QUICK) {
      await fill("name", "Genie Tester");
      await fill("email", seed);
      await fill("password", password);
      await fill("repeat", password);
      await p.locator("form button.btn").first().click();
      await p.waitForURL("**/onboarding/location", { timeout: 12000 });
      await p.locator("label:has-text('Bengaluru')").first().click();
      await fill("address", "Central market, test address");
      await p.locator("form button.btn").last().click();
      await p.locator('label:has-text("Vegetarian")').first().click();
      await p.locator("form button.btn").last().click();
      await p.getByText("None of these").click();
      await p.locator("form button.btn").last().click();
      await p.waitForURL("**/complete");
      await p.getByRole("button", { name: "Explore food" }).click();
      await p.waitForURL(/\/search\?cuisine=Biryani$/);
      await p.setViewportSize({ width: 1312, height: 870 });
    } else {
      const headers = { "Content-Type": "application/json", "X-Twiggy": "1" };
      for (const [url, method, data] of [
        ["auth/signup", "POST", { email: seed, password }],
        [
          "profile",
          "PATCH",
          {
            full_name: "Genie Tester",
            city: "Bengaluru",
            diet: "veg",
            allergens: [],
            budget: 300,
            address: "Central market",
          },
        ],
      ]) {
        const res = await p.request.fetch(base + "/api/" + url, { method, headers, data });
        if (!res.ok()) throw Error("setup " + res.status());
      }
    }
    await go("/home");
    await p.locator(".meal").first().waitFor({ timeout: 18000 });
    if (process.env.VIEWPORTS)
      for (const w of [1320, 768, 375]) {
        await p.setViewportSize({ width: w, height: 850 });
        for (const url of ["home", "search", "profile", "settings/assistants", "orders", "genie", "cart"]) {
          await go("/" + url);
          if (w === 1320 && url === "home") await p.waitForTimeout(2000);
          await p.locator("main, [role=alert]").first().waitFor();
          const info = await p.evaluate(() => [
            document.body.scrollWidth > innerWidth + 2,
            document.querySelector("[role=alert]")?.textContent.slice(0, 45),
          ]);
          if (info.some(Boolean)) throw Error("Geometry or error state " + w + " " + url);
          if ((w === 1320 && url === "genie") || (w === 375 && ["home", "genie"].includes(url)))
            await p.screenshot({ path: "test-results/" + url + w + ".jpg" });
        }
      }
    // A real profile cap forces a one-basket grant. Declining must keep cart empty.
    async function patchProfile(data) {
      const ok = await p.evaluate(
        async (value) =>
          (
            await fetch("/api/profile", {
              method: "PATCH",
              headers: { "Content-Type": "application/json", "X-Twiggy": "1" },
              body: JSON.stringify(value),
            })
          ).ok,
        data,
      );
      if (!ok) throw new Error("Profile edit failed");
    }
    if (!process.env.QUICK) {
      await patchProfile({ budget: 10 });
      await go("/search?sort=price");
      await p.locator(".meal .foot .btn").first().click();
      const btn = (s) => p.getByRole("button", { name: s }).first().click();
      const anchor = (s) => p.getByRole("link", { name: s }).first().click();
      await btn(/Add to cart/);
      const over = p.getByRole("button", { name: /just this once/ });
      await over.waitFor();
      if (await over.isVisible()) {
        await btn(/Keep my cart/);
        let empty = await p.evaluate(async () => !(await (await fetch("/api/cart")).json()).items.length);
        if (!empty) throw Error("Rejected edit mutated the basket");
        await p.locator(".meal .foot .btn").first().click();
        await btn(/Add to cart/);
        await over.click();
        await p
          .getByRole("status")
          .filter({ hasText: /Cart updated/ })
          .first()
          .waitFor();
      }
      await go("/cart");
      await p.locator("main .cartline").first().waitFor();
      await p.getByRole("button", { name: "Swap dish" }).first().click();
      await p.locator("dialog").getByRole("button", { name: "Close" }).click();
      await anchor(/Review order/);
      await btn(/Create order preview/);
      await btn(/Confirm and place/);
      await p.waitForURL("**/success", { timeout: 12000 });
      await anchor(/Track my order/);
      await btn(/Cancel order/);
      await btn(/Yes, cancel/);
      await p
        .getByText(/simulated order has been cancelled/i)
        .first()
        .waitFor();
      console.log("checkout PASS");
    }
    await patchProfile({ budget: 300 });
    const pressBtn = async (pat) => p.getByRole("button", { name: pat }).first().click();
    await go("/genie");
    const say = async (text) => {
      await p.locator(".composer .round:enabled").waitFor({ timeout: 14000 });
      await p.locator(".composer input").fill(text);
      await p.locator(".composer input").press("Enter");
    };
    await say("Find something under 300");
    await p.locator(".recs .meal").first().waitFor({ timeout: 15000 });
    await snap("recommendations");
    await say("Add the first option");
    await p.locator(".review").waitFor();
    await p.reload();
    await pressBtn(/Approve cart edit/);
    await p
      .locator(".turn")
      .last()
      .getByText(/cart total|cart ka total/i)
      .first()
      .waitFor();
    await say("Preview checkout");
    await pressBtn(/Approve checkout/);
    await p.locator('.turn a[href^="/orders/"]').first().waitFor();
    await p.locator(".composer .round:enabled").waitFor();
    console.log("SSE PASS");
    await say("Please cancel");
    await p.locator(".review").waitFor();
    await pressBtn(/Confirm cancellation/);
    await p.locator(".composer .round:enabled").waitFor();
    await p
      .locator(".turn")
      .last()
      .getByText(/simulated order: cancelled/i)
      .last()
      .waitFor();
    console.log("cancel review PASS");
    await p.reload();
    await p.locator(".composer input").first().waitFor();
    const historyButton = p.getByRole("button", { name: "Conversations", exact: true });
    if (await historyButton.isVisible()) await historyButton.click();
    const [reset] = await Promise.all([
      p.waitForResponse((r) => new URL(r.url()).pathname === "/api/genie/new", { timeout: 25000 }),
      p
        .getByRole("button", { name: /New chat/ })
        .first()
        .click({ timeout: 16000 }),
    ]);
    if (reset.status() !== 200) throw Error("New conversation " + reset.status());
    await p.locator(".greeting").waitFor({ timeout: 12000 });
    await p.setViewportSize({ width: 1320, height: 920 });
    await go("/settings/assistants");
    await p.locator("[name=password]").fill(password);
    await pressBtn(/Generate access token/);
    await p.getByRole("button", { name: /Copy private token/ }).waitFor();
    p.once("dialog", (d) => d.accept());
    await pressBtn(/Revoke access/);
    await p.getByRole("button", { name: /Copy private token/ }).waitFor({ state: "hidden" });
    await go("/profile");
    await pressBtn(/Sign out/);
    await p.waitForURL(base + "/");
    await go("/login?next=%2Forders");
    await fill("email", seed);
    await fill("password", password);
    await p.locator("form button.btn").first().click();
    await p.waitForURL("**/orders");
    await p.locator("main").first().waitFor();
    await go("/home");
    await p.locator(".meal").first().waitFor();
    console.log("history, assistants and login PASS");
    await patchProfile({ budget: 10000 });
    await go("/search?sort=price");
    await p.locator(".meal .foot .btn").first().click();
    for (let k = 0; k < 29; k++)
      await p.locator("dialog").getByRole("button", { name: "Increase quantity" }).click();
    await pressBtn(/Add to cart/);
    await p
      .getByRole("status")
      .filter({ hasText: /Cart updated/ })
      .first()
      .waitFor();
    await go("/checkout");
    await pressBtn(/Create order preview/);
    await pressBtn(/Approve preview/);
    await p
      .locator("dialog")
      .getByRole("button", { name: /Yes, place order/ })
      .waitFor();
    const before = await p.evaluate(async () => (await (await fetch("/api/orders")).json()).length);
    if (before !== (process.env.QUICK ? 1 : 2)) throw Error("High value review placed an order early");
    await pressBtn(/Yes, place order/);
    await p.waitForURL("**/success");
    console.log("high value PASS");
    await go("/search?mode=restaurant");
    await p.locator("a.store").first().click();
    await p.getByRole("button", { name: /Show restricted items/ }).click();
    await p.locator(".menu .meal .dishname").first().click();
    await p
      .locator("dialog")
      .getByText(/ETA|estimated|prep/i)
      .first()
      .waitFor();
    await p.keyboard.press("Escape");
    await go("/search?q=zzzzzzzzzzzzzzz");
    await p
      .getByText(/No matches/i)
      .first()
      .waitFor();
    await p.route("**/api/restaurants?*", (route) =>
      route.fulfill({ status: 503, json: { message: "Search temporarily unavailable" } }),
    );
    await p.locator("input[type=search]").last().fill("dosa");
    await p.locator("main .problem[role=alert]").first().waitFor();
    await p.unroute("**/api/restaurants?*");
    await p.getByRole("button", { name: "Refresh" }).first().click();
    await p.locator(".meal").first().waitFor();
    console.log("restaurant, dish detail, empty, and error recovery PASS");
  } catch (e) {
    process.exitCode = 1;
    console.log(e.message.slice(0, 190));
    await snap("issue");
  } finally {
    await browser.close();
  }
})();
