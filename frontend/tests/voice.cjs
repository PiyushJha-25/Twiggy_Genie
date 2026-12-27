const assert = require("node:assert/strict");
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  ({ chromium } = require("../test-results/node_modules/playwright-core"));
}

const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3100";

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1320, height: 920 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  let streamRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/genie/stream") streamRequests += 1;
  });
  page.on("pageerror", (error) => {
    process.exitCode = 1;
    console.log("client error", error.name, error.message.slice(0, 160));
  });

  await page.addInitScript(() => {
    class MockUtterance {
      constructor(text) {
        this.text = text;
        this.lang = "";
        this.rate = 1;
        this.pitch = 1;
        this.voice = null;
        this.onstart = null;
        this.onend = null;
        this.onerror = null;
      }
    }
    const speech = {
      spoken: [],
      cancelled: 0,
      current: null,
      voices: [
        { name: "Mock English", lang: "en-IN", voiceURI: "mock-en", localService: true, default: true },
        { name: "Mock Hindi", lang: "hi-IN", voiceURI: "mock-hi", localService: true, default: false },
      ],
    };
    window.__speech = speech;
    const synth = {
      getVoices: () => speech.voices,
      addEventListener: () => {},
      removeEventListener: () => {},
      speak: (utterance) => {
        speech.spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate });
        speech.current = utterance;
        setTimeout(() => {
          if (speech.current === utterance) utterance.onstart?.();
        }, 0);
      },
      cancel: () => {
        speech.cancelled += 1;
        const current = speech.current;
        speech.current = null;
        if (current) current.onend?.();
      },
    };
    const define = (key, value) => {
      try {
        Object.defineProperty(window, key, { configurable: true, writable: true, value });
      } catch {
        window[key] = value;
      }
    };
    define("SpeechSynthesisUtterance", MockUtterance);
    define("speechSynthesis", synth);

    const recognition = { instances: [], mode: "ok" };
    window.__recognition = recognition;
    class MockRecognition {
      constructor() {
        this.lang = "";
        this.continuous = false;
        this.interimResults = false;
        this.maxAlternatives = 1;
        this.onstart = null;
        this.onresult = null;
        this.onerror = null;
        this.onend = null;
        this.active = false;
        recognition.instances.push(this);
      }
      start() {
        this.active = true;
        const inst = this;
        setTimeout(() => {
          if (!inst.active) return;
          if (recognition.mode === "denied") {
            inst.onerror?.({ error: "not-allowed" });
            inst.onend?.();
            return;
          }
          if (recognition.mode === "network") {
            inst.onerror?.({ error: "network" });
            inst.onend?.();
            return;
          }
          if (recognition.mode === "no-speech") {
            inst.onerror?.({ error: "no-speech" });
            inst.onend?.();
            return;
          }
          inst.onstart?.();
        }, 0);
      }
      stop() {
        this.active = false;
        const inst = this;
        setTimeout(() => inst.onend?.(), 0);
      }
      abort() {
        this.active = false;
      }
    }
    define("SpeechRecognition", MockRecognition);
    define("webkitSpeechRecognition", MockRecognition);
  });

  async function emitSpeech(finalText, interimText = "") {
    await page.evaluate(
      ({ finalText: finalPart, interimText: interimPart }) => {
        const instances = window.__recognition.instances;
        const instance = instances[instances.length - 1];
        const results = [];
        if (interimPart) {
          results.push({
            isFinal: false,
            length: 1,
            0: { transcript: interimPart, confidence: 0.55 },
          });
        }
        if (finalPart) {
          results.push({
            isFinal: true,
            length: 1,
            0: { transcript: finalPart, confidence: 0.94 },
          });
        }
        instance?.onresult?.({ resultIndex: 0, results });
      },
      { finalText, interimText },
    );
  }

  const go = async (url) => {
    await page.goto(base + url);
    await page.waitForTimeout(240);
  };

  try {
    if (!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(base)) {
      throw Error("Use a loopback test server");
    }
    const health = await page.request.get(base + "/api/health");
    if (health.headers()["x-genie-mode"] !== "isolated") {
      throw Error("Use the isolated test server");
    }
    const password = require("node:crypto").randomBytes(16).toString("hex");
    const email = Date.now() + "@example.org";
    const headers = { "Content-Type": "application/json", "X-Twiggy": "1" };
    const signup = await page.request.fetch(base + "/api/auth/signup", {
      method: "POST",
      headers,
      data: { email, password },
    });
    if (!signup.ok()) throw Error("signup " + signup.status());
    const saved = await page.request.fetch(base + "/api/profile", {
      method: "PATCH",
      headers,
      data: {
        full_name: "Voice Tester",
        city: "Bengaluru",
        diet: "veg",
        allergens: [],
        budget: 300,
        address: "Central market, test address",
      },
    });
    if (!saved.ok()) throw Error("profile " + saved.status());

    await go("/genie");
    await page.locator(".composer input").first().waitFor({ timeout: 18000 });
    await page.getByRole("button", { name: "Voice and Hinglish" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Speak naturally in English or Hinglish/);

    await dialog.getByRole("button", { name: "Start speaking" }).click();
    await dialog.getByRole("button", { name: "Stop recording" }).waitFor();
    await emitSpeech("", "something spicy");
    await page.waitForFunction(
      () => document.querySelector(".voice-transcript textarea")?.value === "something spicy",
    );
    await emitSpeech("something spicy under 300");
    await page.waitForFunction(
      () => document.querySelector(".voice-transcript textarea")?.value === "something spicy under 300",
    );
    assert.equal(streamRequests, 0, "Recognized speech must never auto-submit");
    assert.equal(await page.locator(".turn").count(), 0);
    assert.equal(await dialog.locator(".voice-transcript textarea").getAttribute("readonly"), "");

    await dialog.getByRole("button", { name: "Stop recording" }).click();
    await dialog.getByText(/Recording stopped\. Review or edit the transcript/).waitFor();
    await dialog.locator(".voice-transcript textarea").fill("Bhai, something spicy under 300, no peanuts");
    assert.equal(streamRequests, 0);
    const beforeSend = streamRequests;
    await dialog.getByRole("button", { name: "Send transcript" }).click();
    await page.locator(".voice-panel").waitFor({ state: "detached" });
    await page.locator(".turn .user").last().waitFor({ timeout: 15000 });
    assert.match(
      await page.locator(".turn .user").last().innerText(),
      /Bhai, something spicy under 300, no peanuts/,
    );
    assert.equal(streamRequests, beforeSend + 1);
    await page.locator(".recs .meal").first().waitFor({ timeout: 15000 });
    await page.locator(".composer .round:enabled").waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), 0, "Auto-read defaults off");

    const readButton = page
      .locator(".turn")
      .last()
      .getByRole("button", { name: "Read this reply aloud" });
    await readButton.waitFor({ timeout: 15000 });
    const replyText = (await page.locator(".turn").last().locator("p.bubble").last().innerText()).trim();
    assert.ok(replyText.length > 0);
    await readButton.click();
    const stopButton = page
      .locator(".turn")
      .last()
      .getByRole("button", { name: "Stop reading this reply" });
    await stopButton.waitFor();
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), 1);
    assert.deepEqual(
      await page.evaluate(() => window.__speech.spoken[0]),
      { text: replyText, lang: "en-IN", rate: 1 },
    );
    await stopButton.click();
    await readButton.waitFor();
    assert.ok((await page.evaluate(() => window.__speech.cancelled)) > 0);
    await readButton.click();
    await stopButton.waitFor();
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), 2);
    await stopButton.click();
    await readButton.waitFor();

    await page.getByRole("button", { name: "Voice and Hinglish" }).click();
    await dialog.waitFor();
    await page.evaluate(() => {
      window.__recognition.mode = "denied";
    });
    await dialog.getByRole("button", { name: "Start speaking" }).click();
    await dialog.locator(".voice-message[role=alert]").waitFor();
    assert.match(await dialog.locator(".voice-message").innerText(), /Microphone permission was blocked/);
    assert.equal(streamRequests, beforeSend + 1);
    const retry = dialog.getByRole("button", { name: "Retry" });
    await retry.waitFor();
    await page.evaluate(() => {
      window.__recognition.mode = "network";
    });
    await retry.click();
    await dialog.getByText(/could not reach the browser speech service/).waitFor();
    await page.evaluate(() => {
      window.__recognition.mode = "no-speech";
    });
    await dialog.getByRole("button", { name: "Retry" }).click();
    await dialog.getByText(/No speech was detected/).waitFor();
    await page.evaluate(() => {
      window.__recognition.mode = "ok";
    });
    await dialog.getByRole("button", { name: "Retry" }).click();
    await dialog.getByRole("button", { name: "Stop recording" }).waitFor();
    await dialog.getByRole("button", { name: "Stop recording" }).click();
    await dialog.getByText(/Recording stopped\. Review or edit/).waitFor();
    await dialog.locator(".voice-transcript textarea").fill("Keep this draft");
    await dialog.getByRole("button", { name: "Switch to typing" }).click();
    await page.locator(".voice-panel").waitFor({ state: "detached" });
    assert.equal(await page.locator(".composer input").inputValue(), "Keep this draft");
    await page.locator(".composer input").fill("");

    await go("/profile");
    const voiceCard = page.locator("#voice");
    await voiceCard.waitFor({ timeout: 15000 });
    const autoRead = voiceCard.getByLabel("Read completed Genie replies aloud automatically");
    assert.equal(await autoRead.isChecked(), false);
    await voiceCard.getByLabel("Voice language").selectOption("hi-IN");
    await voiceCard.getByLabel("Speech speed").selectOption("1.1");
    const preferred = voiceCard.getByLabel("Preferred speaking voice");
    await preferred.locator('option[value="mock-hi"]').waitFor({ state: "attached" });
    await preferred.selectOption("mock-hi");
    await autoRead.check();
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem("twiggy-voice-prefs") || "null")),
      { language: "hi-IN", autoRead: true, rate: 1.1, voiceURI: "mock-hi" },
    );
    await page.reload();
    await page.locator("#voice").waitFor({ timeout: 15000 });
    assert.equal(await page.locator("#voice").getByLabel("Voice language").inputValue(), "hi-IN");
    assert.equal(await page.locator("#voice").getByLabel("Speech speed").inputValue(), "1.1");
    assert.equal(
      await page.locator("#voice").getByLabel("Preferred speaking voice").inputValue(),
      "mock-hi",
    );
    assert.equal(
      await page.locator("#voice").getByLabel("Read completed Genie replies aloud automatically").isChecked(),
      true,
    );

    await go("/genie");
    await page.locator(".composer input").first().waitFor({ timeout: 18000 });
    await page.getByRole("button", { name: "Voice and Hinglish" }).click();
    await dialog.waitFor();
    assert.equal(
      await dialog.getByRole("button", { name: "Hindi + Hinglish" }).getAttribute("aria-pressed"),
      "true",
    );
    assert.match(await dialog.locator(".voice-lang").innerText(), /Hindi \+ Hinglish/);
    await dialog.getByRole("button", { name: "Switch to typing" }).click();
    await page.locator(".voice-panel").waitFor({ state: "detached" });

    const beforeAutoRead = await page.evaluate(() => window.__speech.spoken.length);
    await page.locator(".composer input").fill("Find a mild dinner under 300");
    await page.locator(".composer input").press("Enter");
    await page.locator(".recs .meal").first().waitFor({ timeout: 15000 });
    await page.locator(".composer .round:enabled").waitFor({ timeout: 15000 });
    await page.waitForFunction(
      (count) => window.__speech.spoken.length > count,
      beforeAutoRead,
      { timeout: 12000 },
    );
    const autoCall = await page.evaluate(() => window.__speech.spoken.at(-1));
    assert.equal(autoCall.lang, "hi-IN");
    assert.equal(autoCall.rate, 1.1);
    assert.ok(autoCall.text.length > 0);
    const stopAuto = page
      .locator(".turn")
      .last()
      .getByRole("button", { name: "Stop reading this reply" });
    if (await stopAuto.count()) await stopAuto.click();

    const beforeReview = streamRequests;
    await page.locator(".composer input").fill("Add the first option to my cart");
    await page.locator(".composer input").press("Enter");
    await page.locator(".review").waitFor({ timeout: 15000 });
    await page.evaluate(() => {
      window.__speech.current?.onend?.();
      window.__speech.current = null;
    });
    await page.locator(".composer .link").click();
    await dialog.waitFor();
    await dialog.locator(".voice-note").waitFor();
    assert.match(await dialog.locator(".voice-note").innerText(), /A review is waiting in chat/);
    assert.equal(await dialog.getByRole("button", { name: "Start speaking" }).isDisabled(), true);
    await dialog.locator(".voice-transcript textarea").fill("Approve this order");
    assert.equal(await dialog.getByRole("button", { name: "Send transcript" }).isDisabled(), true);
    assert.equal(await dialog.getByRole("button", { name: /Approve/ }).count(), 0);
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.locator(".voice-panel").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Decline" }).click();
    await page.locator(".review").waitFor({ state: "detached" });
    await page.locator(".composer .round:enabled").waitFor({ timeout: 15000 });
    assert.equal(await page.locator(".composer input").inputValue(), "Approve this order");
    await page.locator(".composer input").fill("");
    assert.equal(streamRequests, beforeReview + 2, "One stream for the add request and one for the decline");


    await go("/profile");
    await page.locator("#voice").waitFor({ timeout: 15000 });
    await page.evaluate(() => {
      Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: undefined });
      Object.defineProperty(window, "webkitSpeechRecognition", { configurable: true, value: undefined });
      Object.defineProperty(window, "speechSynthesis", { configurable: true, value: undefined });
      Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: undefined });
    });
    await page.locator('a[href="/genie"]').first().click();
    await page.locator(".composer input").first().waitFor({ timeout: 18000 });
    await page.getByRole("button", { name: "Voice and Hinglish" }).click();
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Voice unavailable/);
    assert.match(await dialog.innerText(), /Voice input is unavailable in this browser/);
    assert.equal(await dialog.getByRole("button", { name: "Start speaking" }).isDisabled(), true);
    await dialog.locator(".voice-transcript textarea").fill("Typed fallback request under 300");
    assert.equal(await dialog.getByRole("button", { name: "Send transcript" }).isEnabled(), true);
    const beforeFallback = streamRequests;
    await dialog.getByRole("button", { name: "Send transcript" }).click();
    await page.locator(".voice-panel").waitFor({ state: "detached" });
    await page.locator(".turn .user").last().waitFor({ timeout: 15000 });
    assert.match(await page.locator(".turn .user").last().innerText(), /Typed fallback request under 300/);
    await page.locator(".recs .meal").first().waitFor({ timeout: 15000 });
    await page.locator(".composer .round:enabled").waitFor({ timeout: 15000 });
    assert.equal(streamRequests, beforeFallback + 1);
    assert.equal(
      await page.locator(".turn").last().getByRole("button", { name: "Read this reply aloud" }).count(),
      0,
    );

    for (const width of [1320, 768, 375]) {
      await page.setViewportSize({ width, height: 850 });
      await page.getByRole("button", { name: "Voice and Hinglish" }).click();
      await dialog.waitFor();
      const overflow = await page.evaluate(() => {
        const panel = document.querySelector("dialog[open]");
        const box = panel?.getBoundingClientRect();
        return {
          body: document.body.scrollWidth > innerWidth + 2,
          dialog: !!box && (box.left < -1 || box.right > innerWidth + 1),
        };
      });
      if (overflow.body || overflow.dialog) throw Error("Voice panel overflow at " + width);
      await dialog.getByRole("button", { name: "Switch to typing" }).click();
      await page.locator(".voice-panel").waitFor({ state: "detached" });
    }

    console.log("voice browser checks PASS");
  } catch (error) {
    process.exitCode = 1;
    console.log(error.message.slice(0, 240));
    try {
      await page.screenshot({ path: "test-results/voice-issue.jpg", quality: 78 });
    } catch {}
  } finally {
    await context.close();
    await browser.close();
  }
})();
