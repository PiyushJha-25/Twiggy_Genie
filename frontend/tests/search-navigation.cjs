const assert = require("node:assert/strict");
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  ({ chromium } = require("../test-results/node_modules/playwright-core"));
}

const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";
const password = require("node:crypto").randomBytes(16).toString("hex");

async function setProfile(context, data) {
  const response = await context.request.patch(base + "/api/profile", {
    headers: { "Content-Type": "application/json", "X-Twiggy": "1" },
    data,
  });
  assert.equal(response.status(), 200, "profile setup failed");
}

async function makeUser(browser, label, profile) {
  const context = await browser.newContext({ viewport: { width: 1320, height: 920 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => {
    process.exitCode = 1;
    console.log(label + " client error", error.name, error.message.slice(0, 140));
  });
  const email = label.toLowerCase() + "-" + Date.now() + "-" + Math.random().toString(16).slice(2) + "@example.org";
  const signup = await context.request.post(base + "/api/auth/signup", {
    headers: { "Content-Type": "application/json", "X-Twiggy": "1" },
    data: { email, password },
  });
  assert.equal(signup.status(), 200, label + " signup failed");
  await setProfile(context, {
    full_name: label + " Tester",
    city: "Bengaluru",
    address: "Central market, test address",
    ...profile,
  });
  return { context, page, email };
}

async function noOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 2, `${label} has ${overflow}px horizontal overflow`);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  let a;
  let b;
  try {
    a = await makeUser(browser, "search-nav", { diet: "veg", allergens: ["peanut"], budget: 2000 });
    const { page, context, email } = a;

    await page.goto(base + "/search");
    const box = page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" });
    await box.waitFor();
    assert.equal(await page.getByLabel("Search field").count(), 0, "contradictory field selector is gone");
    for (const tab of ["All", "Dishes", "Restaurants"])
      assert.equal(
        await page.getByRole("button", { name: tab, exact: true }).getAttribute("aria-pressed"),
        tab === "All" ? "true" : "false",
      );

    await box.fill("tadka cafe");
    const restaurantsTab = page.getByRole("button", { name: "Restaurants", exact: true });
    await restaurantsTab.click();
    await page.waitForFunction(() => location.search.includes("mode=restaurants"));
    assert.equal(await restaurantsTab.getAttribute("aria-pressed"), "true");
    assert.equal(await box.inputValue(), "tadka cafe");
    const tadka = page.getByRole("link", { name: /Tadka Cafe 73/ }).first();
    await tadka.waitFor();
    assert.equal(await page.getByText("Tadka Cafe 56").count(), 0, "other-city restaurant is excluded");

    await tadka.click();
    await page.waitForURL(/\/restaurants\/R073$/);
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await crumbs.waitFor();
    assert.ok((await crumbs.innerText()).includes("Tadka Cafe 73"));
    const menuSearch = page.getByRole("searchbox", { name: "Search within menu" });
    await menuSearch.waitFor();
    await menuSearch.fill("Paneer");
    await page.waitForFunction(() => {
      const names = [...document.querySelectorAll(".menu .meal .dishname")].map((n) => n.textContent || "");
      return names.length > 0 && names.every((n) => n.toLowerCase().includes("paneer"));
    });
    assert.equal(await page.getByRole("button", { name: "Clear menu search" }).count(), 1);
    const back = page.getByRole("link", { name: "Back to exploration" });
    const backHref = await back.getAttribute("href");
    assert.ok(backHref && backHref.includes("q=tadka+cafe") && backHref.includes("mode=restaurants"));
    await back.click();
    await page.waitForURL(/\/search\?/);
    await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).waitFor();
    assert.equal(
      await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).inputValue(),
      "tadka cafe",
    );
    assert.equal(await restaurantsTab.getAttribute("aria-pressed"), "true");

    await tadka.click();
    await page.waitForURL(/\/restaurants\/R073$/);
    const menuBox = page.getByRole("searchbox", { name: "Search within menu" });
    await menuBox.fill("Paneer");
    await page.waitForFunction(() => {
      const names = [...document.querySelectorAll(".menu .meal .dishname")].map((n) => n.textContent || "");
      return names.length > 0 && names.every((n) => n.toLowerCase().includes("paneer"));
    });
    await page.getByRole("button", { name: "Clear menu search" }).click();
    assert.equal(await menuBox.inputValue(), "");
    await page.getByRole("heading", { name: "Recommended" }).waitFor();
    await menuBox.fill("zzzzzz");
    await page.getByRole("heading", { name: "No matches" }).waitFor();
    await page.getByRole("button", { name: "Clear menu search" }).click();
    await page.getByRole("heading", { name: "Recommended" }).waitFor();

    await page.goto(base + "/search");
    const mainBox = page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" });
    await mainBox.click();
    const suggestionList = page.getByRole("listbox", { name: "Search suggestions" });
    await mainBox.fill("Tad");
    await suggestionList.getByRole("option", { name: /Tadka Cafe 73/ }).waitFor();
    await mainBox.press("ArrowDown");
    await mainBox.press("Enter");
    assert.equal(await mainBox.inputValue(), "Tadka Cafe 73");
    await page.getByRole("link", { name: /Tadka Cafe 73/ }).first().waitFor();
    assert.equal(await page.locator(".field button[aria-label='Clear search']").count(), 1);
    const stored = await page.evaluate((key) => localStorage.getItem(key), "twiggy-recent-searches:" + email);
    assert.ok(stored && stored.includes("Tadka Cafe 73"), "recent search is stored for the signed-in user");

    await page.getByRole("button", { name: "Clear search" }).click();
    const recent = suggestionList.getByRole("option", { name: /Tadka Cafe 73/ });
    await recent.waitFor();
    assert.ok((await recent.innerText()).includes("Recent search"));
    await page.getByRole("button", { name: "Clear recent searches" }).click();
    assert.equal(await page.getByRole("button", { name: "Clear recent searches" }).count(), 0);
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), "twiggy-recent-searches:" + email),
      null,
    );

    await mainBox.fill("South");
    const cuisine = suggestionList.getByRole("option", { name: /South Indian/ });
    await cuisine.waitFor();
    assert.ok((await cuisine.innerText()).toLowerCase().includes("cuisine"));
    await cuisine.click();
    assert.equal(await mainBox.inputValue(), "South Indian");
    await page.getByRole("link", { name: /Chaat Hub 1/ }).first().waitFor();

    b = await makeUser(browser, "search-nav-other", { diet: "nonveg", allergens: [], budget: 2000 });
    await b.page.goto(base + "/search");
    await b.page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).click();
    assert.equal(await b.page.getByRole("button", { name: "Clear recent searches" }).count(), 0);
    assert.equal(
      await b.page.evaluate((key) => localStorage.getItem(key), "twiggy-recent-searches:" + b.email),
      null,
    );

    await page.goto(base + "/search?q=" + encodeURIComponent("MaSaLa DoSa"));
    await page.getByRole("button", { name: "Dishes", exact: true }).click();
    await page.waitForFunction(() => {
      const names = [...document.querySelectorAll(".meal .dishname")].map((n) => n.textContent || "");
      return names.length > 0 && names.every((n) => n.toLowerCase().includes("masala dosa"));
    });
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll(".meal .art img")];
      return images.length > 0 && images.every((img) => {
        const box = img.getBoundingClientRect();
        return img.currentSrc.includes("/art/") && box.width > 0 &&
          (box.top >= innerHeight || box.bottom <= 0 || (img.complete && img.naturalWidth > 0));
      });
    });
    assert.equal(await page.getByRole("button", { name: "Dishes", exact: true }).getAttribute("aria-pressed"), "true");

    await page.goto(base + "/search?q=south%20indian&mode=restaurants");
    await page.getByRole("link", { name: /Chaat Hub 1/ }).first().waitFor();
    const stores = await page.locator("a.store").allInnerTexts();
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll("a.store > .art img")];
      return images.length > 0 && images.every((img) => {
        const box = img.getBoundingClientRect();
        return img.currentSrc.includes("/art/restaurants/") && box.width > 0 &&
          (box.top >= innerHeight || box.bottom <= 0 || (img.complete && img.naturalWidth > 0));
      });
    });
    assert.equal(await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).inputValue(), "south indian");
    assert.equal(
      await page.getByRole("button", { name: "Restaurants", exact: true }).getAttribute("aria-pressed"),
      "true",
    );

    await page.goto(base + "/search?q=" + encodeURIComponent("Tadka Cafe 73") + "&max=1");
    const noEligible = page.getByRole("heading", { name: "No eligible matches" });
    await noEligible.waitFor();
    assert.ok((await page.locator(".blank").innerText()).includes("1 matching restaurant found"));
    assert.equal(await page.locator("a.store").count(), 0, "no ineligible restaurant card is shown");
    assert.equal(await page.locator(".meal").count(), 0, "no restricted dish card is shown");
    await page.getByRole("button", { name: "Clear optional filters" }).click();
    await page.getByRole("link", { name: /Tadka Cafe 73/ }).first().waitFor();
    assert.equal(await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).inputValue(), "Tadka Cafe 73");

    await page.goto(base + "/search?q=zzzzzzzzzzzzzzz");
    await page.getByRole("heading", { name: "No matches" }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "No eligible matches" }).count(), 0);

    await page.goto(base + "/search?q=chicken&max=500");
    await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).waitFor();
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    const carried = (await page.locator("main").innerText()).toLowerCase();
    assert.ok(carried.includes("vegetarian"), "saved vegetarian rule remains");
    assert.ok(carried.includes("avoiding peanut"), "saved allergen rule remains");
    assert.equal(await page.getByRole("combobox", { name: "Search dishes, restaurants or cuisines" }).inputValue(), "chicken");

    await page.goto(base + "/search?q=tadka%20cafe&mode=restaurants");
    await page.getByRole("link", { name: /Tadka Cafe 73/ }).first().waitFor();
    const brand = page.getByRole("link", { name: "Twiggy Genie" });
    assert.equal(await brand.getAttribute("href"), "/home");
    const home = page.getByRole("link", { name: "Home", exact: true });
    assert.equal(await home.getAttribute("href"), "/home");
    for (const name of ["Genie Squad", "My Orders"]) {
      const link = page.getByRole("link", { name, exact: true });
      const href = await link.getAttribute("href");
      assert.ok(href);
      await link.hover();
      await link.getByRole("tooltip").waitFor({ state: "visible" });
    }
    assert.equal(
      await page.getByRole("link", { name: "Your Cart, 0 portions", exact: true }).getAttribute("href"),
      "/cart",
    );
    assert.equal(await page.getByRole("link", { name: "My Profile", exact: true }).getAttribute("href"), "/profile");

    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    let focusedOrders = false;
    for (let i = 0; i < 18; i++) {
      await page.keyboard.press("Tab");
      if (
        (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "My Orders"
      ) {
        focusedOrders = true;
        break;
      }
    }
    assert.ok(focusedOrders, "keyboard can focus My Orders");
    await page
      .getByRole("link", { name: "My Orders", exact: true })
      .getByRole("tooltip")
      .waitFor({ state: "visible" });

    await page.goto(base + "/search");
    await page.getByRole("link", { name: "Twiggy Genie" }).click();
    await page.waitForURL(/\/home$/);
    await page.goto(base + "/search");
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForURL(/\/home$/);

    for (const width of [375, 768, 1320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + "/search?q=tadka%20cafe&mode=restaurants");
      await page.getByRole("link", { name: /Tadka Cafe 73/ }).first().waitFor();
      await noOverflow(page, `${width}px search`);
      await page.goto(base + "/restaurants/R073");
      await page.getByRole("heading", { name: "Tadka Cafe 73" }).waitFor();
      await noOverflow(page, `${width}px menu`);
      await page.goto(base + "/home");
      await page.getByRole("link", { name: "Home", exact: true }).waitFor();
      await noOverflow(page, `${width}px home`);
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(base + "/search?q=tadka%20cafe&mode=restaurants");
    await page.getByRole("button", { name: "Navigation" }).click();
    for (const label of [
      "Explore food",
      "Ask Genie",
      "Genie Squad",
      "Your Cart",
      "My Orders",
      "My Profile",
      "AI assistants",
    ])
      assert.equal(await page.getByRole("link", { name: label, exact: true }).last().isVisible(), true);
    await page.getByRole("button", { name: "Close", exact: true }).click();

    const cart = await (await context.request.get(base + "/api/cart")).json();
    const add = await context.request.post(base + "/api/cart/items", {
      headers: { "Content-Type": "application/json", "X-Twiggy": "1" },
      data: { dish_id: "D2707", quantity: 1, cart_version: cart.version },
    });
    assert.equal(add.status(), 200, "eligible item added for checkout guard test");
    await page.setViewportSize({ width: 1320, height: 920 });
    await page.goto(base + "/checkout");
    await page.getByRole("button", { name: /Create order preview/i }).click();
    const confirm = page.getByRole("button", { name: /Confirm and place order/i });
    await confirm.waitFor();
    let guarded = "";
    page.once("dialog", async (dialog) => {
      guarded = dialog.message();
      await dialog.dismiss();
    });
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForTimeout(250);
    assert.ok(guarded.includes("preview is still pending"), "pending preview warns before leaving");
    assert.equal(new URL(page.url()).pathname, "/checkout");
    await confirm.waitFor();

    const guest = await browser.newContext({ viewport: { width: 1320, height: 920 } });
    const gp = await guest.newPage();
    await gp.goto(base + "/");
    assert.equal(await gp.locator("a.brand").first().getAttribute("href"), "/");
    await gp.goto(base + "/login");
    assert.equal(await gp.locator("a.brand").first().getAttribute("href"), "/");
    await guest.close();
    console.log("search and navigation PASS");
  } finally {
    if (a) await a.context.close();
    if (b) await b.context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
