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
  const headers = { "Content-Type": "application/json", "X-Twiggy": "1" };
  try {
    assert.equal((await context.request.get(base + "/api/health")).headers()["x-genie-mode"], "isolated");
    const email = "location-" + Date.now() + "@example.org";
    assert.equal((await context.request.post(base + "/api/auth/signup", {
      headers, data: { email, password: "TestOnlyPassword92842!" }
    })).status(), 200);
    assert.equal((await context.request.patch(base + "/api/profile", {
      headers, data: { full_name: "Location Tester", city: "Bengaluru",
        address: "Central market, test address", diet: "veg", allergens: [], budget: 500 }
    })).status(), 200);
    const addresses = async () => (await (await context.request.get(base + "/api/addresses")).json());
    await page.goto(base + "/home");
    await page.getByRole("button", { name: /Deliver to/ }).click();
    await page.getByRole("dialog", { name: "Delivery location" }).waitFor();
    await page.getByRole("button", { name: "Use current location" }).click();
    await page.getByText(/permission denied|unavailable/i).first().waitFor();
    await page.getByLabel("Search supported cities").fill("Mum");
    await page.getByRole("button", { name: "Mumbai", exact: true }).click();
    await page.getByRole("textbox", { name: "Street address" }).fill("Office, Mumbai test address");
    await page.getByRole("button", { name: "Add address" }).click();
    await page.getByText("Office, Mumbai test address").waitFor();
    await page.getByRole("button", { name: "Add address" }).waitFor();
    let saved = await addresses();
    assert.equal(saved.length, 2);
    assert.equal(saved.filter((row) => row.selected).length, 1);
    await page.getByRole("button", { name: "Edit", exact: true }).last().click();
    await page.getByRole("textbox", { name: "Street address" }).fill("Workplace, Mumbai test address");
    await page.getByRole("button", { name: "Save address" }).click();
    saved = await addresses();
    assert.ok(saved.some((row) => row.address === "Workplace, Mumbai test address"));
    await page.getByRole("button", { name: "Add address" }).waitFor();
    const work = saved.find((row) => row.city === "Mumbai");
    await page.getByRole("button", { name: /Workplace, Mumbai test address/ }).click();
    await page.waitForFunction(async () => (await (await fetch("/api/profile")).json()).city === "Mumbai");
    assert.equal((await (await context.request.get(base + "/api/profile")).json()).city, "Mumbai");
    await page.reload();
    await page.getByRole("button", { name: /Workplace, Mumbai test address/ }).waitFor();
    const restaurants = (await (await context.request.get(base + "/api/restaurants?city=Mumbai&is_open=true&limit=8")).json()).restaurants;
    const dish = restaurants.flatMap((store) => store.matching_dishes).find((row) => row.eligible && row.price_paise <= 50000);
    assert.ok(dish);
    const before = await (await context.request.get(base + "/api/cart")).json();
    assert.equal((await context.request.post(base + "/api/cart/items", {
      headers, data: {dish_id:dish.dish_id, quantity:1, cart_version:before.version}
    })).status(), 200);
    await page.reload();
    await page.getByRole("button", { name: /Deliver to/ }).click();
    await page.locator(".saved-address").filter({hasText:"Central market"}).locator("button").first().click();
    await page.getByRole("alertdialog", { name: "Change delivery city" }).waitFor();
    await page.getByRole("button", { name: "Keep current city" }).click();
    assert.equal((await (await context.request.get(base + "/api/profile")).json()).city, "Mumbai");
    await page.locator(".saved-address").filter({hasText:"Central market"}).locator("button").first().click();
    await page.getByRole("button", { name: "Change city" }).click();
    await page.waitForFunction(async () => (await (await fetch("/api/profile")).json()).city === "Bengaluru");
    assert.equal((await (await context.request.get(base + "/api/cart")).json()).items.length, 1);
    await page.getByRole("button", { name: "Delete", exact: true }).last().click();
    assert.equal((await addresses()).length, 1);
    await page.getByRole("button", { name: "Close location" }).click();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole("button", { name: /Deliver to/ }).click();
    const rect = await page.getByRole("dialog", { name: "Delivery location" }).boundingBox();
    assert.ok(rect && rect.y > 50 && rect.width <= 375);
    await page.getByRole("dialog", { name: "Delivery location" }).getByText("Central market, test address").waitFor();
    const otherContext = await browser.newContext();
    const second = await otherContext.request.post(base + "/api/auth/signup", {
      headers, data: {email:"location-other-" + Date.now() + "@example.org", password:"TestOnlyPassword92842!"}
    });
    assert.equal(second.status(), 200);
    assert.deepEqual(await (await otherContext.request.get(base + "/api/addresses")).json(), []);
    assert.equal((await otherContext.request.post(base + "/api/addresses/" + work.id + "/select", {
      headers, data: {confirm_cart:true}
    })).status(), 404);
    await otherContext.close();
    console.log("location selection PASS");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
