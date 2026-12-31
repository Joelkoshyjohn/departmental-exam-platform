import { expect, test } from "@playwright/test";

test("paper selection confirms bulk operations, exposes partial failures and supports mobile reduced motion", async ({ page }) => {
  const actions: unknown[] = [];
  await page.route("http://127.0.0.1:3100/**", async route => {
    if (route.request().isNavigationRequest()) return route.continue();
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    const user = { id: "reviewer", name: "Test Reviewer", role: "ADMIN", emailVerifiedAt: "2026-01-01" };
    if (path === "/auth/me" || path === "/admin/profile") return json({ user });
    if (path === "/admin/question-bank/review/queue") return json({ items: [], total: 0 });
    if (path === "/admin/question-bank/review/papers") return json({ total: 2, items: [1, 2].map(n => ({ id: String(n), paperCode: `KSR-${n}`, paperYear: 2025, session: "June", examName: "Account Test Higher", subjectName: "Kerala Service Rules", total: 100, draft: 95, validated: 0, pending: 0, approved: 0, published: 0, deleted: 2, unresolved: 5 })) });
    if (path.endsWith("/review-action") || path.endsWith("/review-action-stream")) {
      actions.push(route.request().postDataJSON());
      if (path.endsWith("/review-action-stream")) {
        const paperId = path.split("/")[4];
        const events = [
          { type: "start", paperId, total: 100 },
          { type: "result", paperId, result: { questionId: "failed", number: "7", status: "failed", reason: "Answer-key evidence is incomplete" }, done: 100, total: 100 },
          { type: "complete", paperId, success: 94, failed: 1, skipped: 5, results: [{ questionId: "failed", number: "7", status: "failed", reason: "Answer-key evidence is incomplete" }] },
        ];
        return route.fulfill({ contentType: "application/x-ndjson", body: events.map(event => JSON.stringify(event)).join("\n") + "\n" });
      }
      return json({ paperId: path.split("/")[4], success: 94, failed: 1, skipped: 5, results: [{ questionId: "failed", number: "7", status: "failed", reason: "Answer-key evidence is incomplete" }] });
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/review");
  await expect(page.getByRole("button", { name: "Validate", exact: true })).toBeDisabled();
  await page.getByLabel("Select all papers", { exact: false }).check();
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(actions).toEqual([]);
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await page.getByRole("button", { name: "Confirm validate" }).click();
  await expect(page.getByText("188 succeeded · 2 failed · 10 skipped")).toBeVisible();
  expect(actions).toEqual([{ action: "validate" }, { action: "validate" }]);
  await page.locator(".review-outcome summary").first().click();
  await expect(page.getByText(/Question 7: failed/).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
});

test("plans retry a failed request and use regular price when an offer is inactive", async ({ page }) => {
  let available = false;
  await page.route("**/public/subscriptions/plans", route => {
    return !available ? route.fulfill({ status: 503, json: { message: "Unavailable" } }) : route.fulfill({ json: [{ id: "plan", package: { code: "KSR", name: "KSR test access" }, regularPricePaise: 12900, offerPricePaise: 9900, offerAvailable: false, accessDurationDays: 60, trialAvailable: false, trialDurationHours: 24, billingMethods: [], categories: [], exams: [] }] });
  });
  await page.goto("/subscriptions");
  await expect(page.getByRole("button", { name: "Retry loading plans" })).toBeVisible();
  available = true;
  await page.getByRole("button", { name: "Retry loading plans" }).click();
  await expect(page.getByText("₹129", { exact: true })).toBeVisible();
  await expect(page.getByText("₹99", { exact: true })).toHaveCount(0);
});

test("review details remain available when source comparison fails", async ({ page }) => {
  await page.route("http://127.0.0.1:3100/**", route => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === "/auth/me" || path === "/admin/profile") return json({ user: { id: "reviewer", name: "Reviewer", role: "ADMIN", emailVerifiedAt: "2026-01-01" } });
    if (path === "/admin/question-bank/review/papers") return json({ total: 0, items: [] });
    if (path === "/admin/question-bank/review/queue") return json({ total: 1, items: [{ id: "question-test", originalQuestionNumber: "4", paper: { paperCode: "TEST-PAPER" } }] });
    if (path === "/admin/question-bank/questions/question-test/review") return json({ id: "question-test", originalQuestionNumber: "4", currentVersion: { lifecycle: "PENDING_REVIEW", questionText: "Synthetic question", options: [], correctOptionKey: "A", sourcePage: 1, officialAnswerKeyPage: 1 } });
    if (path === "/admin/question-bank/questions/question-test/source-comparison") return json({ message: "Source unavailable" }, 503);
    return route.continue();
  });
  await page.goto("/admin/review");
  await page.getByRole("button", { name: "Review details" }).click();
  await expect(page.getByRole("heading", { name: "Question 4" })).toBeVisible();
  await expect(page.getByText("Synthetic question")).toBeVisible();
  await expect(page.getByText(/Source comparison could not be loaded/)).toBeVisible();
  await page.getByRole("combobox", { name: "Action" }).selectOption("approve");
  await page.getByRole("button", { name: "Save review action" }).click();
  await expect(page.getByText(/Load the source comparison before approving/)).toBeVisible();
});

test("existing source evidence requires a reference and uses the audited update route", async ({ page }) => {
  let evidenceRef: string | null = null;
  const updates: unknown[] = [];
  await page.route("http://127.0.0.1:3100/**", route => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === "/auth/me" || path === "/admin/profile") return json({ user: { id: "reviewer", name: "Reviewer", role: "ADMIN", emailVerifiedAt: "2026-01-01" } });
    if (path === "/admin/question-bank/review/papers") return json({ total: 0, items: [] });
    if (path === "/admin/question-bank/review/queue") return json({ total: 1, items: [{ id: "question-test", originalQuestionNumber: "4", paper: { paperCode: "TEST-PAPER" } }] });
    if (path === "/admin/question-bank/questions/question-test/review") return json({ id: "question-test", originalQuestionNumber: "4", currentVersion: { lifecycle: "DRAFT", questionText: "Synthetic question", options: [], correctOptionKey: "A", sourcePage: 1, officialAnswerKeyPage: 1 } });
    if (path === "/admin/question-bank/questions/question-test/source-comparison") return json({ sourceDocuments: { question: { id: "source-test", provenance: "Synthetic paper", sourceOwner: "Fixture owner", reproductionPermissionStatus: evidenceRef ? "CONFIRMED" : "UNKNOWN", permissionEvidenceRef: evidenceRef }, answerKey: null }, authorizedDownloadRoutes: [] });
    if (path === "/admin/question-bank/documents/source-test/permission-evidence") {
      const body = route.request().postDataJSON(); updates.push(body); evidenceRef = body.permissionEvidenceRef;
      return json({ id: "source-test", ...body });
    }
    return route.continue();
  });
  await page.goto("/admin/review");
  await page.getByRole("button", { name: "Review details" }).click();
  await page.getByText("Edit source evidence").click();
  const form = page.getByRole("button", { name: "Save source evidence" }).locator("xpath=ancestor::form");
  await form.getByRole("combobox", { name: "Reproduction permission" }).selectOption("CONFIRMED");
  await form.getByRole("button", { name: "Save source evidence" }).click();
  await expect(page.getByText(/Enter a permission evidence reference/)).toBeVisible();
  expect(updates).toHaveLength(0);
  await form.getByRole("textbox", { name: "Permission evidence reference" }).fill("https://example.test/permission");
  await form.getByRole("button", { name: "Save source evidence" }).click();
  await expect(page.getByText(/Source evidence saved in the audit log/)).toBeVisible();
  expect(updates).toEqual([{ provenance: "Synthetic paper", sourceOwner: "Fixture owner", reproductionPermissionStatus: "CONFIRMED", permissionEvidenceRef: "https://example.test/permission" }]);
});
