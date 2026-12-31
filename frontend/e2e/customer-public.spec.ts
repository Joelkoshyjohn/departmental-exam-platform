import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("landing page is responsive, independently branded and keyboard accessible", async ({ page }) => {
  await page.route("http://127.0.0.1:3100/public/examinations/catalog", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "MOP", code: "MOP", name: "MOP", exams: [{ id: "exam-fixture", code: "MOP", name: "Manual of Office Procedure", subjects: [] }] }]) }));
  await page.route("http://127.0.0.1:3100/public/subscriptions/plans", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "plan-fixture", package: { id: "package-fixture", code: "MOP", name: "MOP access" }, regularPricePaise: 12900, offerPricePaise: 9900, offerAvailable: true, accessDurationDays: 60, trialAvailable: true, trialDurationHours: 24, billingMethods: ["ONE_TIME"], categories: [], exams: [] }]) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Know your paper. Own your progress." })).toBeVisible();
  await expect(page.getByText(/Not affiliated with, endorsed by, or operated by any government examination authority/i)).toBeVisible();
  await expect(page.getByText(/Kerala PSC/i)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Start with the examination you are preparing for." })).toBeVisible();
  await expect(page.getByRole("link", { name: /Manual of Office Procedure/ }).first()).toHaveAttribute("href", "/examinations/exam-fixture");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const selector of [".premium-hero__title", ".premium-hero__copy", ".premium-hero__actions a"]) {
      expect(await page.locator(selector).first().evaluate(element => element.getBoundingClientRect().right <= innerWidth + 1), `${selector} must fit at ${width}px`).toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "മലയാളം" }).click();
  await expect(page.getByRole("link", { name: "പരീക്ഷകൾ" })).toBeVisible();

  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(accessibility.violations).toEqual([]);
});

test("subscription page uses configured values and explains the trial", async ({ page }) => {
  await page.route("http://127.0.0.1:3100/public/subscriptions/plans", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "plan-fixture", package: { id: "package-fixture", code: "MOP", name: "MOP access", description: "Configured MOP package" }, regularPricePaise: 12900, offerPricePaise: 9900, offerAvailable: true, accessDurationDays: 60, trialAvailable: true, trialDurationHours: 24, billingMethods: ["ONE_TIME", "AUTO_RENEW"], categories: [{ id: "cat", code: "MOP", name: "MOP" }], exams: [] }]) }));
  await page.goto("/subscriptions");
  await expect(page.getByRole("heading", { name: "Choose the examination access that fits your goals." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "MOP access" })).toBeVisible();
  await expect(page.getByText(/Save ₹30 · 23% off/)).toBeVisible();
  await expect(page.getByText(/24-hour free trial/).first()).toBeVisible();
  await expect(page.getByText(/without converting to paid access automatically/i)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("subscription page displays current backend plans", async ({ page }) => {
  test.skip(process.env.DEP_E2E_REAL_API !== "true", "Run with DEP_E2E_REAL_API=true and a reachable local API to verify live configured plans.");
  await page.route("http://127.0.0.1:3100/public/subscriptions/plans", async route => {
    const response = await route.fetch({ url: "http://127.0.0.1:4000/public/subscriptions/plans" });
    await route.fulfill({ response });
  });
  await page.goto("/subscriptions");
  for (const name of ["MOP", "Account Test Higher & Lower", "Attenders Eligibility Test", "KER", "Executive"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByText("₹99", { exact: true })).toBeVisible();
  await expect(page.getByText("₹129", { exact: true })).toBeVisible();
  await expect(page.getByText(/60 days/).first()).toBeVisible();
  await expect(page.getByText(/24-hour free trial/).first()).toBeVisible();
  await expect(page.getByText(/checkout is not currently enabled/i).first()).toBeVisible();
});

test("registration checks the eight-character minimum and provides a password visibility control", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Browser Test User");
  await page.getByLabel("Email address").fill("browser-test@example.invalid");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("7chars!");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Use at least 8 characters for your password.");
  await expect(page.getByLabel("Confirm password")).toHaveCount(0);
});

test("policy routes clearly remain pending owner approval", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy information" })).toBeVisible();
  await expect(page.getByText(/owner and legal review required before publication/i)).toBeVisible();
  await page.goto("/refund-cancellation");
  await expect(page.getByRole("heading", { name: "Refund and cancellation" })).toBeVisible();
  await expect(page.getByText(/does not establish a customer refund policy/i)).toBeVisible();
  await page.goto("/refund-policy");
  await expect(page.getByRole("heading", { name: "Refund policy" })).toBeVisible();
  await page.goto("/cancellation-policy");
  await expect(page.getByRole("heading", { name: "Cancellation policy" })).toBeVisible();
});

test("administrator dashboard and customer list render backend-shaped data without sensitive fields", async ({ page }) => {
  await page.route("http://127.0.0.1:3100/**", async route => {
    if (route.request().isNavigationRequest()) return route.continue();
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/auth/me") return json({ user: { id: "admin-test", name: "Admin Test", email: "admin@example.invalid", role: "ADMIN", emailVerifiedAt: "2026-01-01T00:00:00.000Z" } });
    if (url.pathname === "/admin/profile") return json({ user: { id: "admin-test", name: "Admin Test", email: "admin@example.invalid", role: "ADMIN" } });
    if (url.pathname === "/admin/dashboard") return json({ generatedAt: "2026-01-01T00:00:00.000Z", customers: { total: 12, verified: 10, unverified: 2 }, subscriptions: { active: 3, freeTrials: 1 }, catalog: { examinations: 2, papers: 4 }, questions: { total: 20, drafts: 5, published: 10, awaitingReview: 2 }, customerReports: { awaitingReview: 1 }, imports: { IMPORTED: 2, FAILED: 0 }, payments: { successful: 2, failed: 0, pending: 1, grossPaise: 29800, refundsPaise: 0, netPaise: 29800 } });
    if (url.pathname === "/admin/customers") return json({ items: [{ id: "customer-test", name: "Synthetic customer", email: "customer@example.invalid", emailVerifiedAt: "2026-01-01T00:00:00.000Z", mobileVerified: true, createdAt: "2026-01-01T00:00:00.000Z", _count: { examAttempts: 2, subscriptions: 1 } }], page: 1, pageSize: 25, total: 1, pageCount: 1 });
    if (url.pathname === "/admin/customers/customer-test") return json({ id: "customer-test", name: "Synthetic customer", email: "customer@example.invalid", emailVerifiedAt: "2026-01-01T00:00:00.000Z", mobileVerified: true, subscriptions: [], examAttempts: [], _count: { examAttempts: 2, questionReports: 0 } });
    return route.continue();
  });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Administrator overview" })).toBeVisible();
  await expect(page.getByText("12", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Customers" }).click();
  await expect(page.getByRole("heading", { name: "Customer management" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Synthetic customer" })).toBeVisible();
  await page.getByRole("button", { name: "Synthetic customer" }).click();
  await expect(page.getByText("Mobile: verified")).toBeVisible();
});

test("Account Test links KSR Higher and Lower to their respective subject-filtered paper lists", async ({ page }) => {
  const levels = ["HIGHER", "LOWER"].map((level, index) => {
    const id = `10000000-0000-4000-8000-00000000020${index + 1}`;
    const name = level === "HIGHER" ? "Higher" : "Lower";
    const category = { code: `ACCOUNTS_TEST_${level}`, name: `Account Test ${name}` };
    const subjects = [
      { id: `ksr-${level}`, code: "KSR", name: "Kerala Service Rules", topics: [], papers: [] },
      { id: `kfc-${level}`, code: "KFC", name: "Kerala Financial Code", topics: [], papers: [] },
    ];
    const exam = { id, code: `AT_${level}`, name: category.name, categoryCode: category.code, subjects };
    const papers = subjects.map(subject => ({ id: subject.id, paperCode: `TEST-${subject.id}`, paperYear: 2026,
      session: "January", subject, questionCount: 4, mockDurationMinutes: 10 }));
    return { category, exam, papers, name };
  });
  const catalog = [
    { code: "KSR", name: "Kerala Service Rules", categories: levels.map(({ name }) => ({ code: `KSR_${name.toUpperCase()}`, name: `KSR ${name}` })), exams: [] },
    ...levels.map(({ category, exam }) => ({ ...category, categories: [category], exams: [exam] })),
  ];
  await page.route("http://127.0.0.1:3100/**", route => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (["/public/examinations/catalog", "/examinations/catalog"].includes(pathname)) return json(catalog);
    if (pathname === "/public/subscriptions/plans") return json([{ package: { code: "ACCOUNT_TEST_HIGHER_LOWER" },
      regularPricePaise: 24900, accessDurationDays: 60, exams: [], categories: levels.map(({ category }) => category) }]);
    for (const { exam, papers } of levels) {
      if (pathname === `/examinations/${exam.id}/workspace`) return json({ exam, stats: {} });
      if (pathname === `/examinations/${exam.id}/papers`) return json(papers);
      if (pathname === `/examinations/${exam.id}/topics/performance`) return json([]);
    }
    return route.continue();
  });
  for (const { name, exam } of levels) {
    await page.goto("/examinations/packages/ACCOUNT_TEST_HIGHER_LOWER");
    await page.getByRole("link", { name: "Open Kerala Service Rules workspace" }).click();
    await page.getByRole("link", { name: `${name} examination` }).click();
    await expect(page.getByRole("heading", { name: `KSR ${name}`, exact: true, level: 1 })).toBeVisible();
    const browse = page.getByRole("link", { name: "Browse papers" });
    await expect(browse).toHaveAttribute("href", `/examinations/${exam.id}?subjectId=${exam.subjects[0].id}#papers`);
    await browse.click();
    await expect(page.getByRole("heading", { name: `2026 · TEST-${exam.subjects[0].id}` })).toBeVisible();
    await expect(page.getByRole("heading", { name: `2026 · TEST-${exam.subjects[1].id}` })).toHaveCount(0);
  }
});

test("customer can complete practice, report a question, and review a server result", async ({ page }) => {
  const examId = "10000000-0000-4000-8000-000000000101";
  const paperId = "10000000-0000-4000-8000-000000000102";
  const topicId = "10000000-0000-4000-8000-000000000103";
  const questionId = "10000000-0000-4000-8000-000000000104";
  const attemptQuestionId = "10000000-0000-4000-8000-000000000105";
  const attemptId = "10000000-0000-4000-8000-000000000106";
  const mockAttemptId = "10000000-0000-4000-8000-000000000107";
  let activeAttemptId = attemptId;
  let activeMode: "PRACTICE" | "MOCK" = "PRACTICE";
  let activeLanguage: "EN" | "ML" = "EN";
  let selectedOptionKey: string | null = null;
  let markedForReview = false;
  let submitted = false;

  await page.route("http://127.0.0.1:3100/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (request.isNavigationRequest()) return route.continue();
    if (!["/auth/", "/examinations/", "/examination-attempts", "/subscriptions/", "/public/", "/question-bank/", "/revision/"].some(prefix => url.pathname.startsWith(prefix))) return route.continue();
    if (url.pathname === "/auth/login" && request.method() === "POST") return json({ user: { id: "customer-test", name: "Test Customer", role: "CUSTOMER" } });
    if (url.pathname === "/auth/me") return json({ user: { id: "customer-test", name: "Test Customer", email: "browser-test@example.invalid", role: "CUSTOMER", emailVerifiedAt: "2026-01-01T00:00:00.000Z" } });
    if (url.pathname === "/public/subscriptions/plans") return json([]);
    if (["/examinations/catalog", "/public/examinations/catalog"].includes(url.pathname)) return json([{ id: "KSR", code: "KSR", name: "KSR", exams: [{ id: examId, code: "MOP", name: "Manual of Office Procedure", subjects: [{ id: "subject", name: "General", topics: [{ id: topicId, name: "Office procedure" }], papers: [{ id: paperId, year: 2025, session: "Main", paperCode: "P1", questionCount: 1 }] }] }] }]);
    if (url.pathname === "/examination-attempts" && request.method() === "GET") return json({ items: [], page: 1, pageSize: 10, total: 0 });
    if (url.pathname === "/subscriptions/me") return json({ subscriptions: [], entitlements: [], trial: null, mobileVerifiedAt: null });
    if (url.pathname === "/subscriptions/notifications") return json({ items: [], page: 1, pageSize: 5, total: 0 });
    if (url.pathname === "/examinations/" + examId + "/workspace") return json({ exam: { id: examId, code: "MOP", name: "Manual of Office Procedure" }, stats: { availablePapers: 1, availableQuestions: 1, completedPapers: 0, totalAttempts: 0, completedAttempts: 0, unfinishedAttempts: 0, answeredQuestions: 0, questionsAttempted: 0, correctAnswers: 0, incorrectAnswers: 0, accuracyPercent: null, completionPercent: 0, savedBookmarks: 0, unresolvedMistakes: 0, recentActivity: [] } });
    if (url.pathname === `/examinations/${examId}/papers`) return json([{ id: paperId, paperYear: 2025, session: "Main", paperCode: "P1", questionCount: 1, subject: { name: "General" }, sourceAttribution: { owner: "Fixture owner" } }]);
    if (url.pathname === `/examinations/${examId}/practice` && request.method() === "POST") return json({ id: attemptId }, 201);
    if (url.pathname === `/examinations/${examId}/mock-exams` && request.method() === "POST") { activeAttemptId = mockAttemptId; activeMode = "MOCK"; selectedOptionKey = null; markedForReview = false; submitted = false; return json({ id: mockAttemptId }, 201); }
    if (url.pathname === `/examination-attempts/${activeAttemptId}` && request.method() === "GET") return json({ id: activeAttemptId, examId, mode: activeMode, status: "IN_PROGRESS", language: activeLanguage, startedAt: "2026-01-01T00:00:00.000Z", ...(activeMode === "MOCK" ? { deadlineAt: new Date(Date.now() + 15 * 60_000).toISOString() } : {}), questions: [{ id: attemptQuestionId, questionId, questionVersionId: "version-test", position: 1, questionText: activeLanguage === "ML" ? "ഈ ചോദ്യം മലയാളത്തിലാണ്." : "Which option is correct?", options: [{ key: "A", text: activeLanguage === "ML" ? "ആദ്യ ഉത്തരം" : "First option" }, { key: "B", text: activeLanguage === "ML" ? "രണ്ടാമത്തെ ഉത്തരം" : "Second option" }], selectedOptionKey, markedForReview, ...(activeMode === "PRACTICE" && selectedOptionKey ? { correctOptionKey: "B", isCorrect: selectedOptionKey === "B", explanation: "Test fixture explanation" } : {}) }] });
    if (url.pathname === `/examination-attempts/${activeAttemptId}/language` && request.method() === "PATCH") { activeLanguage = (JSON.parse(request.postData() ?? "{}") as { language: "EN" | "ML" }).language; return json({ id: activeAttemptId, examId, mode: activeMode, status: "IN_PROGRESS", language: activeLanguage, questions: [{ id: attemptQuestionId, questionId, questionVersionId: "version-test", position: 1, questionText: activeLanguage === "ML" ? "ഈ ചോദ്യം മലയാളത്തിലാണ്." : "Which option is correct?", options: [{ key: "A", text: activeLanguage === "ML" ? "ആദ്യ ഉത്തരം" : "First option" }, { key: "B", text: activeLanguage === "ML" ? "രണ്ടാമത്തെ ഉത്തരം" : "Second option" }], selectedOptionKey, markedForReview }] }); }
    if (url.pathname === `/examination-attempts/${activeAttemptId}/questions/${attemptQuestionId}/answer` && request.method() === "PUT") { selectedOptionKey = (JSON.parse(request.postData() ?? "{}") as { optionKey?: string | null }).optionKey ?? null; const question = { id: attemptQuestionId, questionId, questionVersionId: "version-test", position: 1, questionText: "Which option is correct?", options: [{ key: "A", text: "First option" }, { key: "B", text: "Second option" }], selectedOptionKey, markedForReview, ...(activeMode === "PRACTICE" ? { correctOptionKey: "B", isCorrect: selectedOptionKey === "B", explanation: "Test fixture explanation" } : {}) }; return json({ question, ...(activeMode === "PRACTICE" ? { feedback: { correctOptionKey: "B", isCorrect: selectedOptionKey === "B", explanation: "Test fixture explanation" } } : {}) }); }
    if (url.pathname === `/examination-attempts/${activeAttemptId}/questions/${attemptQuestionId}/mark-review` && request.method() === "PATCH") { markedForReview = !markedForReview; return json({ id: attemptQuestionId, markedForReview }); }
    if (url.pathname === `/question-bank/reports/questions/${questionId}` && request.method() === "POST") return json({ id: "report-test", status: "OPEN" }, 201);
    if (url.pathname === "/revision/bookmarks" && request.method() === "POST") return json({ id: "bookmark-test" }, 201);
    if (url.pathname === `/examination-attempts/${activeAttemptId}/submit` && request.method() === "POST") { submitted = true; return json({ id: activeAttemptId, status: "COMPLETED" }, 201); }
    if (url.pathname === `/examination-attempts/${activeAttemptId}/result`) return json({ id: activeAttemptId, examId, mode: activeMode, status: submitted ? "COMPLETED" : "IN_PROGRESS", completedAt: "2026-01-01T00:10:00.000Z", paper: { paperCode: "P1", paperYear: 2025, session: "Main", sourceAttribution: { owner: "Fixture owner", questionPaperUrl: "https://example.test/question.pdf", finalKeyUrl: "https://example.test/final-key.pdf" } }, result: { totalScore: "1.000", maximumScore: "1.000", correctCount: 1, incorrectCount: 0, skippedCount: 0, deletedCount: 0, accuracyPercent: "100.000", durationSeconds: 600 }, questions: [{ id: attemptQuestionId, questionText: "Which option is correct?", selectedOptionKey, correctOptionKey: "B", isCorrect: selectedOptionKey === "B", explanation: "Test fixture explanation", options: [{ key: "A", text: "First option" }, { key: "B", text: "Second option" }] }] });
    if (url.pathname === `/examinations/${examId}/topics/performance`) return json([{ topicId, topicName: "Office procedure", eligibleQuestions: 1, correctAnswers: 1, incorrectAnswers: 0, accuracyPercent: 100 }]);
    return json({ message: "Not found" }, 404);
  });

  await page.goto("/login");
  await page.getByLabel("Email address").fill("browser-test@example.invalid");
  await page.getByLabel("Password").fill("synthetic-browser-test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole("link", { name: "Browse examinations" }).click();
  await page.getByRole("link", { name: "Open study workspace" }).click();
  await expect(page.getByText("Source: Fixture owner")).toBeVisible();
  await page.getByRole("button", { name: "Random practice" }).click();
  await expect(page.getByRole("heading", { name: "Question 1 of 1" })).toBeVisible();
  await page.getByLabel("Question language").selectOption("ML");
  await expect(page.getByText("ഈ ചോദ്യം മലയാളത്തിലാണ്.")).toBeVisible();
  await page.getByLabel("Question language").selectOption("EN");
  await page.getByRole("button", { name: /Second option/ }).click();
  await expect(page.getByText("Correct answer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Bookmark" }).click();
  await expect(page.getByRole("status")).toContainText("bookmarked");
  await page.getByRole("button", { name: "Report question" }).click();
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByRole("status")).toContainText("submitted for review");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Submit practice" }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${attemptId}$`));
  await expect(page.getByRole("heading", { name: "Practice result" })).toBeVisible();
  await expect(page.getByText("1.000 / 1.000")).toBeVisible();
  await expect(page.getByRole("link", { name: "Official final key" })).toHaveAttribute("href", "https://example.test/final-key.pdf");
  await page.getByRole("link", { name: "Study this examination" }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Timed mock exam" }).click();
  await expect(page.getByText(/\d{2}:\d{2}/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Question 1, unanswered/ })).toBeVisible();
  await page.getByRole("button", { name: "Mark for review" }).click();
  await expect(page.getByRole("button", { name: "✓ Marked for review" })).toBeVisible();
  await page.getByRole("button", { name: /First option/ }).click();
  await expect(page.getByText("Correct answer", { exact: true })).toHaveCount(0);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Submit mock exam" }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${mockAttemptId}$`));
  await expect(page.getByRole("heading", { name: "Mock examination result" })).toBeVisible();
});
