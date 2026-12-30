// Optional local check. Use a clean profile and deterministic built-in scenes.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const dir = process.argv[2] || "build/screens";
fs.mkdirSync(dir, { recursive: true });
async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    chromiumSandbox: true,
    args: [
      "--renderer-process-limit=1",
      "--disable-background-networking",
      "--disable-extensions",
      "--js-flags=--max-old-space-size=192",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    const url = "http://127.0.0.1:12000";
    const page = await browser.newPage({ hasTouch: true });
    page.setDefaultTimeout(6000);
    let calculations = 0;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    page.on("request", (r) => {
      if (r.url().endsWith("/coverage")) calculations++;
    });
    await page.addInitScript(() => {
      window.writes = 0;
      const proto = CanvasRenderingContext2D.prototype,
        put = proto.putImageData;
      proto.putImageData = function (...args) {
        window.writes++;
        return put.apply(this, args);
      };
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const settle = () =>
      page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
    const snap = async (name) => {
      await settle();
      await page.screenshot({ path: dir + "/" + name + ".png" });
    };
    const ready = () => page.getByText("Calculated", { exact: true }).waitFor();
    await page.goto(url);
    await ready();
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 700],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.activeElement.blur();
      });
      await snap("workspace-" + width);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      if (width === 390 || width === 320) {
        await click("More tools");
        await page.getByRole("button", { name: "Room", exact: true }).waitFor();
        await click("Fewer tools");
        await settle();
      }
      console.log(
        width,
        await page.evaluate(() => {
          const c = document.querySelector(".drawing canvas"),
            r = c.getBoundingClientRect();
          return [
            document.documentElement.scrollWidth,
            Math.round(r.top),
            Math.round(r.bottom),
            c.width,
            c.height,
            Array.from(
              document.querySelectorAll("button,input,select,summary"),
            ).filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
              .length,
          ];
        }),
      );
      for (const name of ["Projects", "Quick guide"]) {
        await click(name);
        const dialog = page.locator("dialog[open]");
        if (width === 320 || width === 1440) await snap(name + "-" + width);
        assert.ok(
          await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
        );
        await page.keyboard.press("Escape");
      }
    }
    await page.setViewportSize({ width: 1440, height: 1020 });
    await settle();
    await page.evaluate(() => {
      document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    await snap("workspace");
    const count = calculations;
    for (const name of [
      "Zoom in",
      "Zoom out",
      "Fit / reset",
      "Grid",
      "Grid",
      "Heatmap",
      "Heatmap",
    ]) {
      await click(name);
      await settle();
    }
    await page.getByLabel("Listener x in metres").fill("9");
    await page.keyboard.press("Enter");
    await settle();
    await click("↶ Undo");
    await page.waitForTimeout(500);
    console.log(
      "presentation writes incl startup",
      await page.evaluate(() => window.writes),
      "extra coverage",
      calculations - count,
    );
    assert.equal(calculations, count);
    assert.equal(await page.evaluate(() => window.writes), 1);
    const legend = page.getByLabel("Min dB");
    await legend.fill("65");
    await settle();
    assert.equal(await page.evaluate(() => window.writes), 2);
    assert.equal(calculations, count);
    const load = async (name) => {
      await click("Projects");
      const response = page.waitForResponse(
        (r) => r.url().endsWith("/coverage") && r.ok(),
      );
      await click(name);
      await response;
      await ready();
      await settle();
      await page.evaluate(() => window.scrollTo(0, 0));
    };
    const plan = await page.locator(".drawing canvas").boundingBox();
    const x = plan.x + 45 + (plan.width - 67) / 4;
    const y = plan.y + 24 + (plan.height - 56) / 6;
    const moved = page.waitForResponse(
      (r) => r.url().endsWith("/coverage") && r.ok(),
    );
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 35, y + 10, { steps: 5 });
    await page.mouse.up();
    await moved;
    assert.ok(Number(await page.locator("#x-0").inputValue()) > 5);
    await page.mouse.move(4, 4);
    await load("Directional pair");
    await click("Select speaker A");
    assert.equal((await page.locator(".coords").textContent()).trim(), "");
    await snap("directional-coverage");
    await load("L-shaped room");
    await snap("irregular-room");
    await load("Reflections");
    await click("Select speaker A");
    const trace = page.waitForResponse(
      (r) => r.url().endsWith("/paths") && r.ok(),
    );
    await click("Paths");
    console.log("bounces", (await (await trace).json()).bounces.length);
    await snap("reflections");
    await load("Directional pair");
    const before = calculations;
    await page.mouse.move(5, 5);
    for (let step = 0; step < 3; step++) {
      await click("View 3D");
      await page.locator("app-view3d canvas, .alert").first().waitFor();
      await page.waitForTimeout(350);
      if (!(await page.locator("app-view3d canvas").count())) {
        console.log("no WebGL");
        break;
      }
      const canvas = page.locator("app-view3d canvas");
      const bounds = await canvas.boundingBox();
      await page.mouse.move(bounds.x + 100, bounds.y + 100);
      await page.mouse.down();
      await page.mouse.move(bounds.x + 155, bounds.y + 140, { steps: 4 });
      await page.mouse.up();
      await click("Zoom camera in");
      await click("Reset camera");
      if (!step) await snap("visualization-3d");
      await click("Back to 2D");
      await settle();
    }
    assert.equal(calculations, before);
    await page.locator(".drawing canvas").tap({ position: { x: 350, y: 250 } });
    await settle();
    await click("Save");
    await page.getByText("Saved locally", { exact: true }).first().waitFor();
    await load("Standard hall");
    await click("Projects");
    const saved = page
      .locator("dialog[open]")
      .getByRole("button", { name: "Directional pair", exact: true });
    assert.equal(await saved.count(), 2);
    await saved.first().click();
    await page.waitForTimeout(550);
    assert.equal(
      await page.getByLabel("Project name").inputValue(),
      "Directional pair",
    );
    const listener = await page.getByLabel("Listener x in metres").inputValue();
    await click("Projects");
    const downloaded = page.waitForEvent("download");
    await click("Export JSON");
    const download = await downloaded;
    const file = await download.path();
    const original = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(original.version, 1);
    await page.keyboard.press("Escape");
    await load("Standard hall");
    await click("Projects");
    const imported = page.waitForResponse(
      (r) => r.url().endsWith("/coverage") && r.ok(),
    );
    await page.locator("app-project-bar input[type=file]").setInputFiles(file);
    await imported;
    await ready();
    assert.equal(
      await page.getByLabel("Listener x in metres").inputValue(),
      listener,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("footer").scrollIntoViewIfNeeded();
    await snap("footer");
    await page.close();
    const fallback = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
    });
    await fallback.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === "webgl" ? null : get.call(this, kind, ...options);
      };
    });
    await fallback.goto(url);
    await fallback.getByText("Calculated", { exact: true }).waitFor();
    await fallback.getByText("View 3D", { exact: true }).click();
    await fallback.getByText(/WebGL unavailable/).waitFor({ timeout: 5000 });
    await fallback.locator(".drawing canvas").waitFor();
    assert.ok(
      await fallback
        .locator(".drawing canvas")
        .evaluate((c) => c.width <= 2 * c.clientWidth + 2 && c.width > 0),
    );
    assert.deepEqual(errors, []);
    console.log("IndexedDB, touch, DPR cap, fallback OK");
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
