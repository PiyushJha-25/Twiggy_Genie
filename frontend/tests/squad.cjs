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

async function makeUser(browser, label, diet, budget, allergens = []) {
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
    diet,
    allergens,
    budget,
    address: "Central market, test address",
  });
  return { context, page };
}

async function maybeApproveBudget(page) {
  const approval = page.getByRole("button", { name: /^Approve .* for this selection/ });
  try {
    await approval.waitFor({ timeout: 1600 });
    await approval.click();
  } catch {
    /* no approval needed */
  }
}

async function addFirstDish(page) {
  await page.getByRole("button", { name: "Add to my squad selection" }).first().click();
  await maybeApproveBudget(page);
  await page.locator(".squad-dish .quantity").first().waitFor();
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const { context: hostContext, page: host } = await makeUser(browser, "Host", "veg", 500);
  const { context: memberAContext, page: memberA } = await makeUser(browser, "MemberA", "veg", 300);
  const { context: memberBContext, page: memberB } = await makeUser(browser, "MemberB", "veg", 600);
  try {
    assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/);
    const health = await hostContext.request.get(base + "/api/health");
    assert.equal(health.headers()["x-genie-mode"], "isolated", "Use the isolated test server");

    await host.goto(base + "/squad");
    await host.getByRole("heading", { name: /One table/i }).waitFor();
    await host.locator("[name=squad_name]").fill("Friday Squad");
    await host.getByRole("button", { name: "Create squad" }).click();
    await host.getByText("Squad created").first().waitFor();
    const inviteLink = await host.getByLabel("Invitation link").first().inputValue();
    assert.match(inviteLink, /\/squad\/join#[A-Za-z0-9_-]{32,}$/);
    await host.getByRole("link", { name: /Open squad/ }).first().click();
    await host.waitForURL(/\/squad\/[0-9a-f-]{36}$/);
    const squadUrl = host.url();
    const squadPath = new URL(squadUrl).pathname;
    const squadId = squadUrl.split("/").pop();

    for (const [label, page] of [["MemberA", memberA], ["MemberB", memberB]]) {
      await page.goto(inviteLink);
      await page.waitForURL(/\/squad\/join/);
      await page.getByRole("heading", { name: "Join your squad" }).waitFor();
      await page.getByRole("button", { name: "Join squad" }).click();
      await page.waitForURL(new RegExp("/squad/" + squadId + "$"));
      await page.getByRole("heading", { name: "Friday Squad" }).waitFor();
    }

    await host.reload();
    await host.getByText("3 members").first().waitFor();
    await host.getByRole("button", { name: /^Choose / }).first().click();
    await host.getByRole("heading", { name: /menu$/i }).waitFor();
    await host.locator(".squad-dish").first().waitFor();
    await host.getByRole("navigation", { name: "Squad sections" }).waitFor();
    assert.ok(await host.getByRole("link", { name: "Shared cart" }).isVisible());
    assert.ok(await host.getByRole("link", { name: "Host checkout" }).isVisible());

    await addFirstDish(host);

    await memberA.reload();
    await memberA.getByRole("heading", { name: /menu$/i }).waitFor();
    await addFirstDish(memberA);

    await memberB.reload();
    await memberB.getByRole("heading", { name: /menu$/i }).waitFor();
    await addFirstDish(memberB);

    await memberA.reload();
    await memberA.getByRole("heading", { name: /menu$/i }).waitFor();
    await memberA.locator("[name=squad_budget]").fill("1");
    await memberA.getByRole("button", { name: "Save squad preferences" }).click();
    await memberA.getByText(/over/i).first().waitFor();
    await memberA.getByRole("button", { name: "Mark my selection ready" }).click();
    await maybeApproveBudget(memberA);
    await memberA.getByRole("button", { name: "Undo readiness" }).waitFor();

    await memberB.reload();
    await memberB.getByRole("heading", { name: /menu$/i }).waitFor();
    await memberB.getByRole("button", { name: "Mark my selection ready" }).click();
    await memberB.getByRole("button", { name: "Undo readiness" }).waitFor();

    await host.reload();
    await host.getByRole("heading", { name: /menu$/i }).waitFor();
    await host.locator(".squad-dish .quantity").first().waitFor();
    await host.getByRole("button", { name: "Mark my selection ready" }).click();
    await host.getByRole("button", { name: "Undo readiness" }).waitFor();

    await host.reload();
    await host.getByText("Simulated bill split").first().waitFor();
    assert.ok((await host.locator("body").innerText()).includes("No real payment collected"));
    const review = host.getByRole("button", { name: /Review group checkout/ });
    await review.click();
    const place = host.getByRole("button", { name: /Confirm and place group order/ });
    await place.waitFor();
    await place.click();
    await host.getByText("Simulated group order").first().waitFor();
    await host.getByText("Everyone's share").first().waitFor();

    await memberA.reload();
    await memberA.getByText("Simulated group order").first().waitFor();
    assert.equal(await memberA.getByRole("button", { name: "Cancel group order" }).count(), 0);

    await host.getByRole("button", { name: "Cancel group order" }).click();
    await host.getByRole("button", { name: "Yes, cancel group order" }).click();
    await host.getByRole("heading", { name: "Cancelled" }).waitFor();
    await host.getByText(/simulated group order has ended/i).waitFor();

    for (const width of [1320, 768, 375]) {
      await host.setViewportSize({ width, height: 880 });
      for (const url of ["/squad", squadPath]) {
        await host.goto(base + url);
        await host.locator("main").first().waitFor();
        const overflow = await host.evaluate(() => document.body.scrollWidth > innerWidth + 2);
        assert.equal(overflow, false, "Horizontal overflow at " + width + " on " + url);
      }
    }
    console.log("squad browser PASS");
  } catch (error) {
    process.exitCode = 1;
    console.log(error.message.slice(0, 240));
    await host.screenshot({ path: "test-results/squad-issue.jpg", quality: 78 }).catch(() => {});
  } finally {
    await Promise.all([hostContext.close(), memberAContext.close(), memberBContext.close()]);
    await browser.close();
  }
})();
