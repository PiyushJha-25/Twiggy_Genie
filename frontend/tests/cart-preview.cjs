const assert = require("node:assert/strict");
let chromium;
try { ({ chromium } = require("playwright-core")); }
catch { ({ chromium } = require("../test-results/node_modules/playwright-core")); }
const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1320, height: 920 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    const proof = await context.request.get(base + "/api/health");
    assert.equal(proof.headers()["x-genie-mode"], "isolated");
    const headers = { "Content-Type": "application/json", "X-Twiggy": "1" };
    const email = "cart-preview-" + Date.now() + "@example.org";
    assert.equal((await context.request.post(base + "/api/auth/signup", {
      headers, data: { email, password: "TestOnlyPassword92842!" }
    })).status(), 200);
    assert.equal((await context.request.patch(base + "/api/profile", {
      headers, data: { full_name: "Cart Tester", city: "Bengaluru", address: "Test delivery address",
        diet: "veg", allergens: [], budget: 400 }
    })).status(), 200);
    const cart = async () => (await (await context.request.get(base + "/api/cart")).json());
    await page.goto(base + "/search?sort=price");
    await page.locator(".meal .foot .btn").first().waitFor();
    await page.getByRole("button", { name: /Cart preview/ }).click();
    await page.getByText("Your cart is waiting for a meal.").waitFor();
    await page.getByRole("button", { name: "Close cart preview" }).click();
    const dish = await page.locator(".meal .dishname").first().innerText();
    await page.locator(".meal .foot .btn").first().click();
    await page.locator("dialog").getByRole("button", { name: /Add to cart/ }).click();
    await page.getByRole("status").getByText("Cart updated · Added " + dish).waitFor();
    await page.locator(".cart-bar").waitFor();
    let value = await cart();
    assert.equal(value.items.length, 1);
    assert.equal(value.items[0].quantity, 1);
    assert.ok((await page.locator(".cart-bar").innerText()).includes(String(value.remaining_paise / 100)));
    await page.getByRole("button", { name: /Cart preview/ }).click();
    await page.locator(".cart-popover").getByText(dish).waitFor();
    assert.ok((await page.locator(".cart-popover").innerText()).includes(String(value.total_paise / 100)));
    await page.getByRole("button", { name: "Close cart preview" }).click();
    await page.locator(".meal .quantity").first().getByRole("button", { name: "Increase quantity" }).click();
    await page.waitForFunction(() => document.querySelector(".cart-bar")?.textContent?.includes("2 items"));
    value = await cart();
    assert.equal(value.items[0].quantity, 2);
    await page.goto(base + "/restaurants/" + value.restaurant_id);
    await page.locator(".cart-bar").waitFor();
    await page.reload();
    await page.locator(".cart-bar").waitFor();
    await page.goto(base + "/cart");
    assert.equal(await page.locator(".cart-bar").count(), 0);
    await page.goto(base + "/checkout");
    assert.equal(await page.locator(".cart-bar").count(), 0);
    await page.goto(base + "/search?sort=price");
    await page.locator(".meal .quantity").first().getByRole("button", { name: "Decrease quantity" }).click();
    await page.waitForFunction(() => document.querySelector(".cart-bar")?.textContent?.includes("1 item"));
    await page.locator(".meal .quantity").first().getByRole("button", { name: "Remove dish" }).click();
    await page.getByRole("button", { name: "Confirm edit" }).click();
    await page.locator(".cart-bar").waitFor({ state: "hidden" });
    assert.equal((await cart()).items.length, 0);
    assert.equal((await context.request.patch(base + "/api/profile", {
      headers, data: { budget: 1 }
    })).status(), 200);
    await page.goto(base + "/search?sort=price");
    await page.locator(".meal .foot .btn").first().click();
    await page.locator("dialog").getByRole("button", { name: /Add to cart/ }).click();
    await page.getByRole("dialog", { name: "Budget Lock" }).waitFor();
    await page.getByRole("button", { name: "Keep my cart" }).click();
    assert.equal((await cart()).items.length, 0);
    assert.equal((await context.request.patch(base + "/api/profile", {
      headers, data: { budget: 400 }
    })).status(), 200);
    await page.goto(base + "/search?sort=price");
    await page.locator(".meal .foot .btn").first().click();
    await page.locator("dialog").getByRole("button", { name: /Add to cart/ }).click();
    await page.locator(".cart-bar").waitFor();
    const original = await cart();
    const response = await context.request.get(base + "/api/restaurants?limit=50&is_open=true");
    const stores = (await response.json()).restaurants;
    const other = stores.find((store) => store.id !== original.restaurant_id && store.matching_dishes?.length);
    assert.ok(other, "second open restaurant required");
    await page.goto(base + "/restaurants/" + other.id);
    await page.locator(".menu .meal .foot .btn").first().click();
    await page.locator("dialog").getByRole("button", { name: /Add to cart/ }).click();
    await page.getByRole("dialog", { name: "Change restaurant?" }).waitFor();
    assert.equal((await cart()).restaurant_id, original.restaurant_id);
    await page.getByRole("button", { name: "Keep my cart" }).click();
    await page.locator(".menu .meal .foot .btn").first().click();
    await page.locator("dialog").getByRole("button", { name: /Add to cart/ }).click();
    await page.getByRole("button", { name: "Replace my cart" }).click();
    await page.waitForFunction((id) => document.querySelector(".cart-bar")?.textContent?.includes("item"), other.id);
    assert.equal((await cart()).restaurant_id, other.id);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(base + "/search?sort=price");
    await page.getByRole("button", { name: /Cart preview/ }).click();
    await page.locator(".cart-popover").getByText(other.name).waitFor();
    assert.ok(await page.locator(".cart-bar").isVisible());
    const geometry = await page.evaluate(() => ({
      width: innerWidth, scroll: document.body.scrollWidth,
      overflow: [...document.querySelectorAll("body *")].filter((el) =>
        el.getBoundingClientRect().right > innerWidth + 2).slice(0, 5).map((el) => el.className)
    }));
    assert.ok(geometry.scroll <= geometry.width + 2, JSON.stringify(geometry));
    console.log("cart preview and sticky bar PASS");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
