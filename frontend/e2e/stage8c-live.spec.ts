import { expect as playwrightExpect, test, type Page } from "@playwright/test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const load = createRequire(resolve("../backend/package.json"));
const api = "http://127.0.0.1:4100";
const web = "http://127.0.0.1:3100";
const expect = playwrightExpect.configure({ timeout: 20_000 });

test.skip(process.env.DEP_STAGE8C_DB !== "true", "Opt in to isolated PostgreSQL browser verification");
test.use({ trace: "off", actionTimeout: 20_000, navigationTimeout: 30_000 });

async function capture(page: Page, name: string) {
  if (process.env.DEP_STAGE8C_SCREENSHOTS !== "true") return;
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  for (const [device, size] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(`../docs/screenshots/stage8c-${name}-${device}.png`), fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize(viewport);
}

async function browserRequest(page: Page, path: string, body?: object, method = body ? "POST" : "GET", csrf = true) {
  return page.evaluate(async ({ url, body, method, csrf }) => {
    const token = document.cookie.match(/(?:^|;\s*)dep_csrf=([^;]+)/)?.[1];
    const headers: Record<string, string> = {};
    if (body) headers["Content-Type"] = "application/json";
    if (token && csrf) headers["X-CSRF-Token"] = decodeURIComponent(token);
    const response = await fetch(url, { method, headers, credentials: "include", body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { url: api + path, body, method, csrf });
}

async function signIn(page: Page, email: string, password: string) {
  const form = page.getByRole("main").locator("form");
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Password", { exact: true }).fill(password);
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("administrator publication and unverified customer learning in a disposable database schema", async ({ browser }) => {
  test.setTimeout(300_000);
  const { testSchema } = load("./scripts/test-schema.cjs");
  const schema = await testSchema();
  Object.assign(process.env, {
    DATABASE_URL: schema.url, WEB_ORIGIN: web, FRONTEND_URL: web,
    ADMIN_MFA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_SECURE: "false", SMTP_USER: "", SMTP_PASSWORD: "",
    RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", RAZORPAY_WEBHOOK_SECRET: "", TRUST_PROXY_HOPS: "0",
  });
  const { createApplication } = load("./dist/application.js");
  const { PrismaService } = load("./dist/prisma/prisma.service.js");
  const { generate } = load("otplib") as { generate: (value: { secret: string }) => Promise<string> };
  const argon2 = load("argon2") as { hash: (password: string) => Promise<string> };
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  try {
    app = await createApplication();
    app.useLogger(["error", "warn"]);
    await app.listen(4100, "127.0.0.1");
    const db = app.get(PrismaService);
    const [customer, editor, reviewer] = await Promise.all(contexts.map(context => context.newPage()));
    const staffPassword = randomBytes(18).toString("base64url");
    const editorAccount = await db.user.create({ data: {
      name: "Test Content Author", email: "author@example.test", role: "ADMIN", passwordHash: await argon2.hash(staffPassword),
      emailVerifiedAt: new Date(), mfaEnrollmentAuthorizedAt: new Date(),
    } });
    const reviewerAccount = await db.user.create({ data: {
      name: "Test Approver", email: "reviewer@example.test", role: "SUPER_ADMIN", passwordHash: editorAccount.passwordHash,
      emailVerifiedAt: new Date(), mfaEnrollmentAuthorizedAt: new Date(),
    } });

    async function enroll(page: Page, email: string) {
      await page.goto(web + "/admin");
      await expect(page).toHaveURL(/\/admin\/sign-in$/);
      await signIn(page, email, staffPassword);
      await expect(page).toHaveURL(/\/admin\/mfa\/enroll$/);
      expect((await browserRequest(page, "/admin/dashboard")).status).toBe(401);
      await page.getByRole("button", { name: "Set up authenticator" }).click();
      const setup = page.locator("code").first();
      await expect(setup).toBeVisible();
      await page.getByLabel("Authenticator code").fill(await generate({ secret: (await setup.innerText()).trim() }));
      await page.getByRole("button", { name: "Enable MFA" }).click();
      await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Continue to dashboard" }).click();
      await expect(page.getByRole("heading", { name: "Administrator overview" })).toBeVisible();
    }
    await enroll(editor, editorAccount.email);
    await enroll(reviewer, reviewerAccount.email);
    await capture(editor, "admin");
    console.log("Live journey: both administrator sessions passed MFA");

    const prefix = "/admin/question-bank";
    const write = async (page: Page, route: string, body: object) => {
      const result = await browserRequest(page, prefix + route, body);
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      return result.body;
    };
    const category = await db.examCategory.findUniqueOrThrow({ where: { code: "MOP" } });
    expect((await browserRequest(editor, prefix + "/exams", { code: "BLOCKED", name: "Blocked", categoryId: category.id }, "POST", false)).status).toBe(403);
    await editor.getByRole("link", { name: "Examinations", exact: true }).last().click();
    await expect(editor.getByRole("heading", { name: "Examination management" })).toBeVisible();
    await editor.getByLabel("Category", { exact: true }).selectOption(category.id);
    await editor.getByPlaceholder("Unique code").fill("MOP-BROWSER");
    await editor.getByPlaceholder("Examination name").fill("Test study workspace");
    await editor.getByRole("button", { name: "Create examination", exact: true }).click();
    await expect(editor.getByText("Examination created.", { exact: true })).toBeVisible();
    const exam = await db.exam.findFirstOrThrow({ where: { code: "MOP-BROWSER" } });
    const subject = await write(editor, `/exams/${exam.id}/subjects`, { code: "GEN", name: "General" });
    const topic = await write(editor, `/subjects/${subject.id}/topics`, { code: "RECORDS", name: "Records" });
    const source = async (name: string) => db.sourceDocument.create({ data: {
      originalFileName: `${name}.pdf`, mimeType: "application/pdf", sha256: createHash("sha256").update(name).digest("hex"),
      storageReference: `${randomUUID()}.pdf`, pageCount: 1, provenance: "Isolated original test material",
      sourceOwner: "Test author", sourceReference: name, reproductionPermissionStatus: "CONFIRMED",
      permissionEvidenceRef: "Test fixture only", uploadedById: editorAccount.id,
    } });
    const [paperSource, answerSource] = await Promise.all([source("question"), source("answer")]);
    const paper = await write(editor, `/subjects/${subject.id}/papers`, {
      paperYear: 2025, session: "June", paperCode: "MOP-TEST", bookletCode: "A", answerKeyType: "FINAL",
      sourceDocumentId: paperSource.id, answerKeyDocumentId: answerSource.id, officialAnswerKeyRef: "Test key",
      scoringPolicy: { correctMarks: 1, incorrectMarks: 0, unansweredMarks: 0 },
    });
    const booklet = await db.paperBooklet.findFirstOrThrow({ where: { paperId: paper.id } });
    for (const [index, tier] of ["FREE_SAMPLE", "PREMIUM"].entries()) {
      const draft = await write(editor, `/papers/${paper.id}/questions`, {
        originalQuestionNumber: String(index + 1), questionText: index ? "Restricted test question" : "Select the first option.",
        questionTextMl: "ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക.", explanation: "Option A comes first.", explanationMl: "ഉത്തരം എ ആണ്.",
        correctOptionKey: "A", originalLanguage: "EN", sourceDocumentId: paperSource.id, sourcePage: 1,
        officialAnswerKeyRef: "Test key", officialAnswerKeyPage: 1, topicIds: [topic.id],
        options: ["A", "B", "C", "D"].map((key, i) => ({ key, originalOrder: i + 1, text: `Option ${key}`, textMl: `ഉത്തരം ${key}` })),
        bookletMappings: [{ paperBookletId: booklet.id, optionOrder: ["A", "B", "C", "D"], officialCorrectOptionKey: "A", answerKeyPage: 1 }],
      });
      const id = draft.id ?? draft.question?.id;
      await write(editor, `/questions/${id}/validate`, {});
      await write(editor, `/questions/${id}/submit-review`, {});
      expect((await browserRequest(editor, prefix + `/questions/${id}/approve`, {})).status).toBe(409);
      if (index === 0) {
        await reviewer.getByRole("link", { name: "Review & publishing" }).click();
        await reviewer.getByRole("button", { name: "Review details" }).click();
        await expect(reviewer.getByText("ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക.")).toBeVisible();
        await reviewer.getByLabel("Review note").fill("Checked the isolated test fixture.");
        const reviewAction = reviewer.getByRole("combobox", { name: "Action", exact: true });
        await reviewAction.selectOption("approve");
        const approval = reviewer.waitForResponse(response =>
          response.url() === api + prefix + `/questions/${id}/approve` && response.request().method() === "POST",
          { timeout: 30_000 },
        );
        await reviewer.getByRole("button", { name: "Save review action" }).click();
        const approved = await approval;
        expect(approved.status(), approved.ok() ? undefined : (await approved.json()).message).toBe(201);
        await expect(reviewer.getByText("APPROVED", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
        await reviewAction.selectOption("publish");
        reviewer.once("dialog", dialog => dialog.accept());
        const publication = reviewer.waitForResponse(response =>
          response.url() === api + prefix + `/questions/${id}/publish` && response.request().method() === "POST",
          { timeout: 30_000 },
        );
        await reviewer.getByRole("button", { name: "Save review action" }).click();
        const published = await publication;
        expect(published.status(), published.ok() ? undefined : (await published.json()).message).toBe(201);
        await expect(reviewer.getByText("PUBLISHED", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
      } else {
        await write(reviewer, `/questions/${id}/approve`, { comment: "Checked the isolated test fixture." });
        await write(editor, `/questions/${id}/publish`, { accessTier: tier });
      }
    }
    console.log("Live journey: independent approval and publication passed");

    const email = "customer@example.test";
    const password = randomBytes(6).toString("base64url");
    expect(password).toHaveLength(8);
    await customer.goto(web + "/register");
    await customer.getByLabel("Full name").fill("Test Learner");
    await customer.getByLabel("Email address").fill(email);
    await customer.getByLabel("Password", { exact: true }).fill(password);
    await customer.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(customer).toHaveURL(/\/login\?registered=1$/);
    await expect(customer.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    await signIn(customer, email, password);
    await expect(customer.getByRole("heading", { name: "Welcome, Test Learner" })).toBeVisible();
    await capture(customer, "dashboard");
    expect((await browserRequest(customer, "/auth/me")).body.user.emailVerifiedAt).toBeNull();
    expect((await browserRequest(customer, "/admin/dashboard")).status).toBe(403);
    console.log("Live journey: eight-character sign-in passed with unverified email");
    const plans = await browserRequest(customer, "/public/subscriptions/plans");
    expect(plans.body).toHaveLength(5);
    const mop = plans.body.find((plan: { package: { code: string } }) => plan.package.code === "MOP");
    expect(mop).toMatchObject({ regularPricePaise: 12900, offerPricePaise: 9900, accessDurationDays: 60, trialDurationHours: 24, billingMethods: [] });
    expect((await browserRequest(customer, "/subscriptions/trial", { packageId: mop.package.id })).status).toBe(403);
    expect((await browserRequest(customer, "/subscriptions/purchase-intents", { planId: mop.id, billingMode: "ONE_TIME" })).status).toBe(403);
    console.log("Live journey: plans, trial verification and checkout restrictions passed");
    await customer.getByRole("link", { name: "Browse examinations" }).click();
    await customer.getByRole("link", { name: "Open study workspace" }).click();
    await expect(customer.getByRole("heading", { name: "Test study workspace" })).toBeVisible();
    await customer.getByRole("button", { name: "Random practice" }).click();
    await expect(customer.getByRole("heading", { name: "Select the first option." })).toBeVisible();
    await expect(customer.getByText("Restricted test question")).toHaveCount(0);
    await customer.getByRole("button", { name: /Option A$/ }).click();
    await expect(customer.getByText("Correct answer", { exact: true })).toBeVisible();
    const attemptId = new URL(customer.url()).pathname.split("/").at(-1);
    const attempt = await browserRequest(customer, `/examination-attempts/${attemptId}`);
    expect((await browserRequest(customer, `/examination-attempts/${attemptId}/questions/${attempt.body.questions[0].id}/answer`, { optionKey: "A" }, "PUT")).status).toBe(200);
    await customer.getByRole("button", { name: "Bookmark", exact: true }).click();
    await expect(customer.getByText("Question bookmarked.")).toBeVisible();
    await customer.getByRole("button", { name: "Report question" }).click();
    await customer.getByRole("button", { name: "Submit report" }).click();
    await expect(customer.getByText("Thank you. Your report was submitted for review.")).toBeVisible();
    customer.once("dialog", dialog => dialog.accept());
    const submission = customer.waitForResponse(response =>
      response.url() === api + `/examination-attempts/${attemptId}/submit` && response.request().method() === "POST",
      { timeout: 30_000 },
    );
    await customer.getByRole("button", { name: "Submit practice" }).click();
    const submitted = await submission;
    expect(submitted.status(), submitted.ok() ? undefined : (await submitted.json()).message).toBe(201);
    await expect(customer).toHaveURL(/\/results\//);
    await expect(customer.getByText(/100%/).first()).toBeVisible();
    console.log("Live journey: practice, answer replay, question report and scored result passed");
    await customer.getByRole("navigation", { name: "Study navigation" }).getByRole("link", { name: "Bookmarks" }).click();
    await expect(customer.getByRole("heading", { name: "Select the first option." })).toBeVisible();
    await customer.getByRole("button", { name: "മലയാളം" }).click();
    await expect(customer.getByRole("heading", { name: "ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക." })).toBeVisible();
    await customer.getByRole("button", { name: "English" }).click();
    await customer.getByRole("button", { name: "Remove bookmark" }).click();
    await expect(customer.getByText(/No bookmarks yet/)).toBeVisible();
    await customer.getByRole("navigation", { name: "Study navigation" }).getByRole("link", { name: "Performance" }).click();
    await expect(customer.getByRole("link", { name: "Open result" })).toHaveAttribute("href", `/results/${attemptId}`);
    await customer.goto(web + "/account");
    const replacement = randomBytes(6).toString("base64url");
    await customer.getByLabel("Current password", { exact: true }).fill(password);
    await customer.getByLabel("New password", { exact: true }).fill(replacement);
    await customer.getByLabel("Confirm new password", { exact: true }).fill(replacement);
    await customer.getByRole("button", { name: "Change password" }).click();
    await expect(customer).toHaveURL(/\/login\?changed=1$/);
    expect((await browserRequest(customer, "/auth/me")).status).toBe(401);
    expect((await browserRequest(customer, "/auth/login", { email, password })).status).toBe(401);
    await signIn(customer, email, replacement);
    await expect(customer.getByRole("heading", { name: "Welcome, Test Learner" })).toBeVisible();
    const [guestCatalog, guestPlans] = await Promise.all([
      customer.waitForResponse(response => response.url() === api + "/public/examinations/catalog", { timeout: 30_000 }),
      customer.waitForResponse(response => response.url() === api + "/public/subscriptions/plans", { timeout: 30_000 }),
      customer.getByRole("button", { name: "Sign out" }).click(),
    ]);
    await expect(customer).toHaveURL(web + "/");
    expect(guestCatalog.ok()).toBe(true);
    expect(guestPlans.ok()).toBe(true);
    await Promise.all([guestCatalog.finished(), guestPlans.finished()]);
    expect((await browserRequest(customer, "/auth/me")).status).toBe(401);
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    try {
      app?.getHttpServer().closeAllConnections();
      await app?.close();
    } finally {
      await schema.close();
    }
  }
});
