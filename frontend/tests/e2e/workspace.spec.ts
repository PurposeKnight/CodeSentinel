import { expect, test } from "@playwright/test";

test("the landing page explains the product and opens the workspace", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /Good code/ })).toBeVisible();
  await page.screenshot({ path: "test-results/login.png", fullPage: true });
  await page.getByRole("link", { name: "Explore the demo workspace" }).click();
  await expect(
    page.getByRole("heading", { name: /Welcome back/ }),
  ).toBeVisible();
  await expect(
    page.getByText("PurposeKnight/CodeSentinel", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/overview.png", fullPage: true });
  await page.getByRole("link", { name: "Reviews", exact: true }).click();
  await page
    .getByRole("button", { name: "Needs attention", exact: true })
    .click();
  await expect(page.getByRole("table")).toContainText("pallets/flask");
  await expect(page.getByRole("table")).not.toContainText(
    "PurposeKnight/CodeSentinel",
  );
});

test("policies, manual reviews, report exports and logout work", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Explore the demo workspace" }).click();
  await page.getByRole("link", { name: "Repositories", exact: true }).click();
  await page
    .getByRole("button", { name: "Settings for PurposeKnight/CodeSentinel" })
    .click();
  await page.getByLabel("Minimum security score").fill("99");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status")).toContainText("Settings saved");
  const repo = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "CodeSentinel", exact: true }),
  });
  await repo.getByRole("button", { name: "Review a PR" }).click();
  await page.getByLabel("Pull request number").fill("42");
  await page.getByRole("button", { name: "Start review", exact: true }).click();
  await expect(page).toHaveURL(/\/reviews\/[0-9a-f-]+/);
  await expect(
    page.getByRole("heading", { name: "A few things need your attention" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Release gate/ }).click();
  await expect(
    page.getByRole("heading", { name: "Release check blocked" }),
  ).toBeVisible();
  await expect(
    page.getByText(/below the threshold of 99/).last(),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export report" }).click();
  expect((await downloadEvent).suggestedFilename()).toContain("pr-42.json");
  await page.screenshot({ path: "test-results/report.png", fullPage: true });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("mobile navigation, repository controls and diagnostics are usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("link", { name: "Explore the demo workspace" }).click();
  await expect(
    page.getByRole("heading", { name: /Welcome back/ }),
  ).toBeVisible();
  const layout = await page.evaluate(() => ({
    width: window.innerWidth,
    scroll: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("body *")]
      .filter((node) => node.getBoundingClientRect().right > window.innerWidth)
      .slice(0, 12)
      .map((node) => `${node.tagName}.${node.className}`),
  }));
  expect(layout.scroll, JSON.stringify(layout)).toBeLessThanOrEqual(
    layout.width,
  );
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await page.getByRole("link", { name: "Repositories", exact: true }).click();
  const repo = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "requests", exact: true }),
  });
  await repo.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(repo.getByText("Automatic reviews on")).toBeVisible();
  await repo.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(repo.getByText("Not connected", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "System health", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "You’re exploring a demo workspace" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
