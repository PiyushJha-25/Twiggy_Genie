const assert = require("node:assert/strict");
let chromium;
try { ({ chromium } = require("playwright-core")); }
catch { ({ chromium } = require("../test-results/node_modules/playwright-core")); }

const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";
const id = "00000000-0000-4000-8000-000000000001";
const now = new Date().toISOString();
const order = {
  order_id: id, restaurant_id: "R001", total_paise: 19000,
  status: "DELIVERED", can_cancel: false,
  items: [{ dish_id: "D0001", name: "Masala Dosa", quantity: 1, unit_price_paise: 19000 }],
  destination: { city: "Bengaluru", address: "Test address" },
  history: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    .map((status) => ({ status, at: now })),
  eta: { minutes: 30, estimated: true },
};
const restaurant = { id: "R001", name: "Test South Indian Restaurant",
  cuisine: "South Indian", city: "Bengaluru", rating: 4.3, is_open: true,
  open_hours: "09:00-22:00", matching_dishes: [] };
const turn = (revision, message, events = []) => ({
  revision, message, text: "Genie response for this turn. ".repeat(9), events,
});
const response = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

(async () => {
  assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1320, height: 850 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  try {
    const proof = await context.request.get(base + "/api/health");
    assert.equal(proof.headers()["x-genie-mode"], "isolated", "Use isolated fixture only");
    const headers = { "Content-Type": "application/json", "X-Twiggy": "1" };
    const email = "final-fixes-" + Date.now() + "@example.org";
    assert.equal((await context.request.post(base + "/api/auth/signup", {
      headers, data: { email, password: "LocalTestPassword92842!" },
    })).status(), 200);
    assert.equal((await context.request.patch(base + "/api/profile", {
      headers, data: { full_name: "Final Check", city: "Bengaluru", address: "Test address",
        diet: "veg", allergens: ["peanut"], budget: 500 },
    })).status(), 200);
    await page.goto(base + "/home");
    await page.getByRole("button", { name: /^Notifications/ }).click();
    await page.getByText(/all caught up/).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Profile menu" }).click();
    await page.getByRole("dialog", { name: "Profile menu" }).getByRole("link", { name: "Dietary preferences" }).click();
    await page.waitForURL("**/profile#food");
    await page.goBack();
    console.log("PASS empty notifications and profile navigation");

    let thread = { revision: 0, history: [], busy: false, confirmation: null, filters: {} };
    await page.route("**/api/genie/history", (route) => route.fulfill(response(thread)));
    await page.route("**/api/orders/" + id, (route) => route.fulfill(response(order)));
    await page.route("**/api/restaurants/R001", (route) => route.fulfill(response(restaurant)));
    await page.goto(base + "/genie");
    await page.getByRole("textbox", { name: "Message Genie" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Jump to latest" }).count(), 0);

    thread = { revision: 16, busy: false, confirmation: null, filters: {},
      history: [
        turn(1, "Place order", [{ event: "order", data: { order_id: id, status: "PLACED" } }]),
        turn(2, "Track order", [{ event: "order", data: { order_id: id, status: "ACCEPTED" } }]),
        ...Array.from({ length: 14 }, (_, i) => turn(i + 3, "Find a meal " + i)),
      ] };
    await page.reload();
    await page.locator(".turn").last().waitFor();
    await page.locator(".turn").first().locator(".tracking").waitFor();
    assert.equal(await page.locator(".tracking").count(), 1, "one tracking card per order");
    assert.equal(await page.locator(".turn").last().locator(".tracking").count(), 0,
      "unrelated latest turn has no tracking card");
    const art = await page.locator(".tracking-scenes figure img").first().getAttribute("src");
    assert.match(art, /^\/art\/restaurants\//, "use restaurant cuisine artwork");

    const atBottom = () => page.locator(".feed").evaluate((el) =>
      el.scrollHeight - el.scrollTop - el.clientHeight < 8);
    await page.locator(".feed").evaluate((el) => { el.scrollTop = 0; });
    await page.getByRole("button", { name: "Jump to latest" }).waitFor();
    await page.getByRole("button", { name: "Jump to latest" }).click();
    assert.equal(await atBottom(), true, "jump reaches bottom");
    assert.equal(await page.getByRole("button", { name: "Jump to latest" }).count(), 0);
    let replyDelay = 0;
    let replyRevision = 17;
    await page.route("**/api/genie/stream", async (route) => {
      if (replyDelay) await new Promise((resolve) => setTimeout(resolve, replyDelay));
      const revision = replyRevision++;
      return route.fulfill({ status: 200, contentType: "text/event-stream",
        body: `event: text_delta\ndata: {"text":"Saved test response ${revision}."}\n\nevent: done\ndata: {"revision":${revision},"ok":true}\n\n` });
    });
    const input = page.getByRole("textbox", { name: "Message Genie" });
    await input.fill("First follow-up");
    await input.press("Enter");
    await page.getByText("Saved test response 17.").waitFor();
    assert.equal(await atBottom(), true, "new prompt follows response at bottom");
    replyDelay = 500;
    await input.fill("Second follow-up");
    await input.press("Enter");
    await page.locator(".feed").evaluate((el) => { el.scrollTop = 0; });
    await page.getByRole("button", { name: "Jump to latest" }).waitFor();
    await page.getByText("Saved test response 18.").waitFor();
    assert.equal(await atBottom(), false, "reading older turns pauses stream following");
    console.log("PASS tracking turn isolation, artwork, jump and stream scrolling");

    thread.confirmation = { kind: "edit", nonce: "test-nonce", deadline: Math.floor(Date.now() / 1000) + 300,
      summary: { selected: { name: "Masala Dosa", price_paise: 19000 },
        edit: { action: "add", dish_id: "D0001", quantity: 1 }, current: [],
        current_total_paise: 0, profile_version: 1 } };
    await page.setViewportSize({ width: 375, height: 780 });
    await page.reload();
    await page.getByRole("button", { name: "Jump to pending review" }).waitFor();
    await page.locator(".feed").evaluate((el) => { el.scrollTop = 0; });
    await page.getByRole("button", { name: "Jump to pending review" }).click();
    assert.equal(await atBottom(), true, "pending review jump reaches bottom on mobile");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true);
    console.log("PASS mobile pending-review navigation");

    let saved = null;
    await page.route("**/api/orders/" + id + "/feedback", async (route) => {
      if (route.request().method() === "GET") return route.fulfill(response(saved));
      const data = route.request().postDataJSON();
      saved = { order_id: id, ...data, created_at: now, updated_at: now };
      return route.fulfill(response(saved));
    });
    await page.goto(base + "/orders/" + id);
    await page.getByRole("button", { name: "Rate Order" }).click();
    const dialog = page.getByRole("dialog", { name: "Rate your order" });
    await dialog.waitFor();
    for (const name of ["Overall order", "Food quality", "Delivery experience", "Masala Dosa"])
      await dialog.getByRole("button", { name: name + ": 5 stars, Excellent" }).click();
    await dialog.getByRole("button", { name: "Submit review" }).click();
    await page.getByText("Your review was submitted. Thank you!").waitFor();
    assert.equal(await page.getByRole("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 2), true,
      "rating dialog has no horizontal overflow");
    await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: /Edit rating/ }).click();
    const edit = page.getByRole("dialog", { name: "Edit your review" });
    await edit.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Your review changes were saved.").waitFor();
    console.log("PASS feedback submission, editing, success and mobile width");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
