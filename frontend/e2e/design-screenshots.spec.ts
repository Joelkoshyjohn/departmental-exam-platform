import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

test("desktop and mobile design captures using explicitly synthetic data", async ({ page }) => {
  test.skip(process.env.DEP_DESIGN_SCREENSHOTS !== "true", "Opt in to visual artifact capture");
  test.setTimeout(90_000);
  let admin = false;
  await page.route("http://127.0.0.1:3100/**", async route => {
    if (route.request().isNavigationRequest()) return route.continue();
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === "/auth/me" || path === "/admin/profile") return admin ? json({ user: { id: "fixture-admin", name: "Design Reviewer", role: "ADMIN", emailVerifiedAt: "2026-01-01" } }) : route.fulfill({ status: 401, json: { message: "Please sign in" } });
    if (path === "/public/examinations/catalog") return json(["KSR", "MOP", "KER"].map(code => ({ id: code, code, name: code === "KSR" ? "Kerala Service Rules" : code === "MOP" ? "Manual of Office Procedure" : "Kerala Education Rules", exams: [{ id: code, code, name: code, subjects: [] }] })));
    if (path === "/public/subscriptions/plans") return json([]);
    if (path === "/admin/question-bank/review/queue") return json({ items: [], total: 0 });
    if (path === "/admin/question-bank/review/papers") return json({ total: 7, items: Array.from({ length: 7 }, (_, n) => ({ id: String(n), paperCode: `TEST-KSR-${n + 1}`, paperYear: 2025 - Math.floor(n / 2), session: n % 2 ? "December" : "June", examName: n % 2 ? "Account Test Lower" : "Account Test Higher", subjectName: "Kerala Service Rules", total: 100, draft: 95, validated: 0, pending: 0, approved: 0, published: 0, deleted: 2, unresolved: 5 })) });
    return route.continue();
  });
  for (const [name, path] of [["home", "/"], ["login", "/login"], ["register", "/register"], ["catalog", "/examinations"], ["admin-review", "/admin/review"]]) {
    admin = name === "admin-review";
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (admin) await expect(page.getByLabel("Select all papers", { exact: false })).toBeVisible();
    if (name === "home") await expect(page.getByText("There are no active plans to display right now.")).toBeVisible();
    for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(`../docs/screenshots/premium-refresh/after/${name}-${device}.png`), fullPage: true, animations: "disabled" });
    }
  }
});
