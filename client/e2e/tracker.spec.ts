import { expect, test } from "@playwright/test";

test.describe("Man Dan FC Streak Tracker", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("renders the heading and updates the streak counter when W/L buttons are clicked", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1, name: /Man Dan FC — Streak Tracker/i })).toBeVisible();

    const streak = page.getByTestId("losing-streak");
    await expect(streak).toHaveText("4");

    // A simulated win cuts the losing streak to 0.
    await page.getByTestId("append-win").click();
    await expect(streak).toHaveText("0");
    await expect(page.getByTestId("streak-status")).toContainText("đã bị cắt");

    // Consecutive losses grow the streak again.
    await page.getByTestId("append-loss").click();
    await expect(streak).toHaveText("1");

    await page.getByTestId("append-loss").click();
    await expect(streak).toHaveText("2");

    // A draw also ends the run.
    await page.getByTestId("append-draw").click();
    await expect(streak).toHaveText("0");
  });

  test("shows the relegation 2nd-from-bottom row and its rank delta", async ({ page }) => {
    const row = page.getByTestId("man-dan-row");
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("data-rank", "7");
    await expect(row).toHaveAttribute("data-relegation", "true");
    await expect(row).toContainText("Man Dan FC");
    await expect(row).toContainText("Áp chót");
    await expect(row).toContainText("-1");

    const delta = page.getByTestId("relegation-delta");
    await expect(delta).toBeVisible();
    await expect(delta).toContainText("áp chót (hạng 7/8)");
    await expect(delta).toContainText("rơi 1 bậc");
    await expect(delta).toHaveAttribute("data-movement", "down");
  });

  test("renders fan reaction stories and simulates a matchday RUM spike", async ({ page }) => {
    await expect(page.getByTestId("fan-story")).toHaveCount(5);

    const lcp = page.getByTestId("vital-lcp");
    await page.getByTestId("simulate-spike").click();

    await expect(lcp).toHaveText("4.26 s");
    await expect(lcp).toHaveAttribute("data-rating", "poor");
    await expect(page.getByTestId("vital-inp")).toHaveAttribute("data-rating", "poor");
    await expect(page.getByTestId("vital-cls")).toHaveAttribute("data-rating", "poor");
    await expect(page.getByTestId("spike-status")).toContainText("12.000 CĐV");
  });
});
