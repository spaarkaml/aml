import { expect, test } from "@playwright/test";

const mod = process.platform === "darwin" ? "Meta" : "Control";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // These tests press shortcuts as their first action, so wait for the shell to have
  // mounted: the global key listener does not exist until it has.
  await expect(page.getByTestId("layout-toggle")).toBeVisible();
});

// WP-5.12: a new device starts on the Page (the Desk is a Project's, and there is none yet),
// with the Browser pinned as a new device always had it.
test("boots with wordmark, status info and pinned Browser (the Page)", async ({ page }) => {
  await expect(page.getByText("A meaningful life")).toBeVisible();
  await expect(page.getByTestId("app-info")).toContainText("0.0.0-browser");
  await expect(page.getByTestId("layout-toggle")).toHaveText("Page");
  await expect(page.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
});

// WP-5.12: the Layouts no longer differ by a preset for one pair of panels — each has its
// own. The Desk starts with both pinned, and the Page is as it was left on the way back.
test("layout shortcut switches Page → Desk, each with its own panels, and persists", async ({
  page,
}) => {
  // Arrange the Page: its Browser is put away.
  await page.keyboard.press(`${mod}+Shift+E`);
  await expect(page.getByTestId("panel-left")).toHaveCount(0);

  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(page.getByTestId("layout-toggle")).toHaveText("Desk");
  await expect(page.getByTestId("panel-left")).toHaveAttribute("data-pinned", "true");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-pinned", "true");
  await page.reload();
  await expect(page.getByTestId("layout-toggle")).toHaveText("Desk");
  await expect(page.getByTestId("panel-right")).toHaveAttribute("data-pinned", "true");

  await page.keyboard.press(`${mod}+Shift+L`);
  await expect(page.getByTestId("layout-toggle")).toHaveText("Page");
  await expect(page.getByTestId("panel-left")).toHaveCount(0);
  await expect(page.getByTestId("panel-right")).toHaveCount(0);
});

test("context panel opens as an overlay, Escape closes it, pin keeps it", async ({ page }) => {
  await page.keyboard.press(`${mod}+Shift+I`);
  const right = page.getByTestId("panel-right");
  await expect(right).toHaveAttribute("data-pinned", "false");
  await page.keyboard.press("Escape");
  await expect(right).toHaveCount(0);
  await page.keyboard.press(`${mod}+Shift+I`);
  await right.getByRole("button", { name: "Pin" }).click();
  await expect(right).toHaveAttribute("data-pinned", "true");
  await page.keyboard.press("Escape");
  await expect(right).toBeVisible();
});

test("command palette: open, fuzzy filter, run, close", async ({ page }) => {
  await page.keyboard.press(`${mod}+K`);
  const input = page.getByTestId("palette-input");
  await expect(input).toBeFocused();
  await input.fill("paper ink");
  await expect(page.getByRole("option")).toHaveCount(1);
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-mode", /paper|ink/);
});

test("appearance cycles Auto → Paper → Ink", async ({ page }) => {
  const btn = page.getByTitle(/Appearance/);
  await expect(btn).toHaveText("Auto");
  await btn.click();
  await expect(btn).toHaveText("Paper");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "paper");
  await btn.click();
  await expect(btn).toHaveText("Ink");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "ink");
});

test("every shell shortcut is bound", async ({ page }) => {
  await page.keyboard.press(`${mod}+Shift+E`);
  await expect(page.getByTestId("panel-left")).toHaveCount(0);
  await page.keyboard.press(`${mod}+Shift+E`);
  await expect(page.getByTestId("panel-left")).toBeVisible();
  await page.keyboard.press(`${mod}+Shift+M`);
  await expect(page.getByTitle(/Appearance/)).toHaveText("Paper");
});
