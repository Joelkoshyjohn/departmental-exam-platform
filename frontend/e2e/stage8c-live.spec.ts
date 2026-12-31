import { expect as playwrightExpect, test, type Page } from "@playwright/test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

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
    const path = resolve(`../docs/screenshots/premium-redesign/after/${name}-${device}.png`);
    await mkdir(dirname(path), { recursive: true });
    await page.screenshot({ path, fullPage: true, animations: "disabled", caret: "initial" });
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
  test.setTimeout(480_000);
  const { testSchema } = load("./scripts/test-schema.cjs");
  const schema = await testSchema();
  const temporaryDirectory = await realpath(tmpdir());
  const storage = await realpath(await mkdtemp(join(temporaryDirectory, "dep-browser-import-")));
  Object.assign(process.env, {
    DATABASE_URL: schema.url, WEB_ORIGIN: web, FRONTEND_URL: web,
    ADMIN_MFA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_SECURE: "false", SMTP_USER: "", SMTP_PASSWORD: "",
    RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", RAZORPAY_WEBHOOK_SECRET: "", TRUST_PROXY_HOPS: "0",
    DOCUMENT_STORAGE_DIR: storage, DOCUMENT_SCANNER_HOST: "127.0.0.1", DOCUMENT_SCANNER_PORT: "3310",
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
      if (page === editor) {
        await capture(page, "admin-sign-in");
        await signIn(page, email, "incorrect-test-password");
        await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
      }
      await signIn(page, email, staffPassword);
      await expect(page).toHaveURL(/\/admin\/mfa\/enroll$/);
      expect((await browserRequest(page, "/admin/dashboard")).status).toBe(401);
      await page.getByRole("button", { name: "Set up authenticator" }).click();
      const qr = page.getByRole("img", { name: "Authenticator setup QR code" });
      await expect(qr).toBeVisible();
      await expect.poll(() => qr.evaluate(image => image instanceof HTMLImageElement ? image.naturalWidth : 0)).toBeGreaterThan(0);
      const setup = page.locator("code").first();
      await expect(setup).toBeVisible();
      const secret = (await setup.innerText()).trim();
      const counter = Math.floor(Date.now() / 30_000);
      await page.getByLabel("Authenticator code").fill(await generate({ secret }));
      await page.getByRole("button", { name: "Enable MFA" }).click();
      await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Continue to dashboard" }).click();
      await expect(page.getByRole("heading", { name: "Administrator overview" })).toBeVisible();
      return { secret, counter };
    }
    const enrollment = await enroll(editor, editorAccount.email);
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
    await editor.getByRole("navigation", { name: "Administrator navigation" }).getByRole("link", { name: "Examinations", exact: true }).click();
    await expect(editor.getByRole("heading", { name: "Examination management" })).toBeVisible();
    await editor.getByLabel("Category", { exact: true }).selectOption(category.id);
    await editor.getByPlaceholder("Unique code").fill("MOP-BROWSER");
    await editor.getByPlaceholder("Examination name").fill("Test study workspace");
    await editor.getByRole("button", { name: "Create examination", exact: true }).click();
    await expect(editor.getByText("Examination created.", { exact: true })).toBeVisible();
    const exam = await db.exam.findFirstOrThrow({ where: { code: "MOP-BROWSER" } });
    const subject = await write(editor, `/exams/${exam.id}/subjects`, { code: "GEN", name: "General" });
    const topic = await write(editor, `/subjects/${subject.id}/topics`, { code: "RECORDS", name: "Records" });
    await editor.goto(web + "/admin");
    await editor.getByRole("link", { name: "Upload question papers" }).click();
    await expect(editor).toHaveURL(/\/admin\/imports#upload-question-papers$/);
    await expect(editor.getByRole("heading", { name: "Question Paper Import Centre" })).toBeVisible();
    await capture(editor, "admin-imports");
    const { PDFDocument } = load("pdf-lib") as typeof import("../../backend/node_modules/pdf-lib");
    const fixture = JSON.parse(await readFile(resolve("../docs/examples/question-bank-import-v2.example.json"), "utf8"));
    Object.assign(fixture.exam, { category_code: "MOP", exam_code: exam.code, subject_code: "GEN", session: "June" });
    Object.assign(fixture.paper, { paper_code: "MOP-TRAINING", additional_booklet_codes: [] });
    Object.assign(fixture.questions[0], {
      original_language: "en", question_en: "Select the first option.", question_ml: "ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക.",
      explanation_en: "Option A comes first.", explanation_ml: "ഉത്തരം എ ആണ്.", topics: [topic.code],
      option_order: ["A", "B", "C", "D"], booklet_mappings: [{ booklet_code: "A", option_order: ["A", "B", "C", "D"], official_answer: "A", answer_key_source_page: 1 }],
    });
    for (const key of ["A", "B", "C", "D"]) fixture.questions[0].options[key] = { en: `Option ${key}`, ml: `ഉത്തരം ${key}` };
    async function pdf(name: string, label: string) {
      const doc = await PDFDocument.create();
      doc.addPage([300, 400]).drawText(label, { x: 30, y: 300, size: 11 });
      return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
    }
    await editor.getByLabel("Examination and level").selectOption(exam.id);
    await editor.getByLabel("Subject", { exact: true }).selectOption(subject.id);
    await editor.getByLabel("Paper year").fill("2025");
    await editor.getByLabel("Exam session").fill("June");
    await editor.getByLabel("Question paper PDF", { exact: true }).setInputFiles(await pdf("test-paper.pdf", "Disposable question paper: select the first option."));
    await editor.getByLabel("Question JSON manifest").setInputFiles({ name: "test-manifest.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fixture)) });
    const answerKeyUpload = editor.getByLabel("Separate answer key PDF");
    const cleanAnswerKey = await pdf("test-answer-key.pdf", "Disposable final answer key: 1 A.");
    await answerKeyUpload.setInputFiles(cleanAnswerKey);

    async function scanMustFail(status: number, message: string) {
      const response = editor.waitForResponse(response => response.url() === api + prefix + "/imports/preview" && response.request().method() === "POST");
      await editor.getByRole("button", { name: "Scan files and preview" }).click();
      expect((await response).status()).toBe(status);
      await expect(editor.getByRole("alert").filter({ hasText: message })).toBeVisible();
      await expect(editor.getByRole("button", { name: "Save imported drafts" })).toHaveCount(0);
      expect(await db.importBatch.count()).toBe(0);
      expect(await db.sourceDocument.count()).toBe(0);
    }

    delete process.env.DOCUMENT_SCANNER_HOST;
    try {
      await scanMustFail(503, "Document malware scanning is not configured.");
    } finally {
      process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
    }

    const antivirusTest = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
    await answerKeyUpload.setInputFiles({ name: "antivirus-test.pdf", mimeType: "application/pdf", buffer: antivirusTest });
    await scanMustFail(422, "Malware was detected in an uploaded file. The upload was rejected.");

    await answerKeyUpload.setInputFiles(cleanAnswerKey);
    await editor.getByRole("button", { name: "Scan files and preview" }).click();
    await expect(editor.getByText("File checks passed. Manifest validation passed.")).toBeVisible({ timeout: 45_000 });
    await editor.getByText("Question 1 · active", { exact: true }).click();
    await expect(editor.getByText("Select the first option.", { exact: true })).toBeVisible();
    expect(await db.importBatch.count()).toBe(0);
    await editor.getByRole("button", { name: "Save imported drafts" }).click();
    const batch = editor.getByRole("region", { name: "Selected import batch" });
    await expect(batch.getByText("Question 1 · draft", { exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(batch.getByText("Select the first option.", { exact: true })).toBeVisible();
    await batch.getByRole("button", { name: "Validate question" }).click();
    await batch.getByRole("button", { name: "Submit for independent review" }).click();
    await expect(batch.getByText("Question 1 · pending review", { exact: true })).toBeVisible();
    const imported = await db.question.findFirstOrThrow({ where: { importBatchId: { not: null } } });
    expect(await db.sourceDocument.count({ where: { importBatchId: imported.importBatchId, mimeType: "application/pdf" } })).toBe(2);
    const withheld = await customer.request.get(api + "/public/examinations/catalog");
    expect(await withheld.text()).not.toContain("MOP-TRAINING");
    console.log("Live journey: real ClamAV import, draft preview and review submission passed");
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
      const draft = index === 0 ? imported : await write(editor, `/papers/${paper.id}/questions`, {
        originalQuestionNumber: String(index + 1), questionText: index ? "Restricted test question" : "Select the first option.",
        questionTextMl: "ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക.", explanation: "Option A comes first.", explanationMl: "ഉത്തരം എ ആണ്.",
        correctOptionKey: "A", originalLanguage: "EN", sourceDocumentId: paperSource.id, sourcePage: 1,
        officialAnswerKeyRef: "Test key", officialAnswerKeyPage: 1, topicIds: [topic.id],
        options: ["A", "B", "C", "D"].map((key, i) => ({ key, originalOrder: i + 1, text: `Option ${key}`, textMl: `ഉത്തരം ${key}` })),
        bookletMappings: [{ paperBookletId: booklet.id, optionOrder: ["A", "B", "C", "D"], officialCorrectOptionKey: "A", answerKeyPage: 1 }],
      });
      const id = draft.id ?? draft.question?.id;
      if (index !== 0) {
        await editor.goto(web + "/admin/review");
        await editor.getByLabel("Select all papers", { exact: false }).check();
        await editor.getByRole("button", { name: "Validate", exact: true }).click();
        await editor.getByRole("button", { name: "Confirm validate" }).click();
        await expect(editor.getByText(/Finished: 2 of 2 papers/)).toBeVisible();
        await editor.getByRole("button", { name: "Submit for approval", exact: true }).click();
        await editor.getByRole("button", { name: "Confirm submit" }).click();
        await expect(editor.getByText(/Finished: 2 of 2 papers/)).toBeVisible();
      }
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
        await reviewer.goto(web + "/admin/review");
        await reviewer.getByLabel("Select all papers", { exact: false }).check();
        await expect(reviewer.getByRole("button", { name: "Review details" }).first()).toBeVisible();
        await capture(reviewer, "admin-review");
        await reviewer.getByRole("button", { name: "Approve independently", exact: true }).click();
        await reviewer.getByRole("button", { name: "Confirm approve" }).click();
        await expect(reviewer.getByText(/Finished: 2 of 2 papers/)).toBeVisible();
        await expect(reviewer.getByText("1 succeeded · 0 failed · 1 skipped")).toBeVisible();
        await reviewer.getByRole("button", { name: "Publish approved questions", exact: true }).click();
        await reviewer.getByLabel("Publication access").selectOption(tier);
        await reviewer.getByRole("button", { name: "Confirm publication" }).click();
        await expect(reviewer.getByText(/Finished: 2 of 2 papers/)).toBeVisible();
        expect((await db.questionVersion.findFirstOrThrow({ where: { questionId: id } })).lifecycle).toBe("PUBLISHED");
      }
    }
    console.log("Live journey: independent approval and publication passed");
    expect((await browserRequest(editor, "/auth/logout", {})).status).toBe(204);
    await editor.goto(web + "/admin/sign-in");
    await signIn(editor, editorAccount.email, staffPassword);
    await expect(editor).toHaveURL(/\/admin\/mfa\/verify$/);
    await capture(editor, "admin-mfa");
    while (Math.floor(Date.now() / 30_000) <= enrollment.counter) await new Promise(resolve => setTimeout(resolve, 500));
    await editor.getByLabel("Authenticator code").fill(await generate({ secret: enrollment.secret }));
    await editor.getByRole("button", { name: "Verify and continue" }).click();
    await expect(editor.getByRole("heading", { name: "Administrator overview" })).toBeVisible();
    await editor.getByRole("navigation", { name: "Administrator navigation" }).getByRole("link", { name: "Question bank", exact: true }).click();
    await expect(editor.getByRole("heading", { name: "Question bank", exact: false }).first()).toBeVisible();
    await capture(editor, "admin-question-bank");
    await editor.goto(web + "/admin/subscriptions");
    await expect(editor.getByRole("heading", { name: /plans|subscription/i }).first()).toBeVisible();
    await capture(editor, "admin-plans");
    await editor.goto(web + "/admin/payments");
    await expect(editor.getByRole("heading", { name: /payment/i }).first()).toBeVisible();
    await capture(editor, "admin-payments");

    const email = "customer@example.test";
    const password = randomBytes(6).toString("base64url");
    expect(password).toHaveLength(8);
    await customer.goto(web);
    await expect(customer.getByRole("heading", { name: "Know your paper. Own your progress." })).toBeVisible();
    await expect(customer.getByRole("heading", { name: /Account Test Higher/i })).toBeVisible();
    for (const width of [360, 390, 768, 1024, 1440]) {
      await customer.setViewportSize({ width, height: 900 });
      expect(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await capture(customer, "home");
    await customer.goto(web + "/register");
    await capture(customer, "register");
    await customer.getByLabel("Full name").fill("Test Learner");
    await customer.getByLabel("Email address").fill(email);
    await customer.getByLabel("Password", { exact: true }).fill(password);
    await customer.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(customer).toHaveURL(/\/login\?registered=1$/);
    await expect(customer.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    await capture(customer, "login");
    await signIn(customer, email, password);
    await expect(customer.getByRole("heading", { name: "Welcome, Test Learner" })).toBeVisible();
    await capture(customer, "dashboard");
    expect((await browserRequest(customer, "/auth/me")).body.user.emailVerifiedAt).toBeNull();
    expect((await browserRequest(customer, "/admin/dashboard")).status).toBe(403);
    await customer.goto(web + "/admin");
    await expect(customer).toHaveURL(/\/dashboard$/);
    console.log("Live journey: eight-character sign-in passed with unverified email");
    const plans = await browserRequest(customer, "/public/subscriptions/plans");
    expect(plans.body).toHaveLength(5);
    expect(Object.fromEntries(plans.body.map((plan: { package: { code: string }; regularPricePaise: number; offerPricePaise: number; accessDurationDays: number; trialDurationHours: number }) =>
      [plan.package.code, [plan.regularPricePaise, plan.offerPricePaise, plan.accessDurationDays, plan.trialDurationHours]]))).toEqual({
      MOP: [12900, 9900, 60, 24], ACCOUNT_TEST_HIGHER_LOWER: [24900, 19900, 60, 24],
      ATTENDERS_ELIGIBILITY: [14900, 11900, 60, 24], KER: [14900, 11900, 60, 24], EXECUTIVE: [14900, 11900, 60, 24],
    });
    const mop = plans.body.find((plan: { package: { code: string } }) => plan.package.code === "MOP");
    expect(mop).toMatchObject({ regularPricePaise: 12900, offerPricePaise: 9900, accessDurationDays: 60, trialDurationHours: 24, billingMethods: [] });
    expect((await browserRequest(customer, "/subscriptions/trial", { packageId: mop.package.id })).status).toBe(403);
    expect((await browserRequest(customer, "/subscriptions/purchase-intents", { planId: mop.id, billingMode: "ONE_TIME" })).status).toBe(403);
    await customer.goto(web + "/subscriptions");
    await expect(customer.getByText("Paid checkout is not currently enabled for this plan.").first()).toBeVisible();
    await capture(customer, "subscriptions");
    console.log("Live journey: plans, trial verification and checkout restrictions passed");
    await customer.goto(web + "/examinations");
    await expect(customer.getByRole("link", { name: "Open study workspace" })).toBeVisible();
    await capture(customer, "catalog");
    await customer.getByRole("link", { name: /Open Account Test Higher.*package/i }).click();
    await expect(customer.getByRole("heading", { name: "Account Test workspace" })).toBeVisible();
    await capture(customer, "account-test");
    await customer.getByRole("link", { name: "Open Kerala Service Rules workspace" }).click();
    await expect(customer).toHaveURL(/\/examinations\/workspaces\/KSR$/);
    await expect(customer.getByRole("heading", { name: "Kerala Service Rules", level: 1 })).toBeVisible();
    await capture(customer, "ksr");
    await customer.getByRole("link", { name: "Higher examination", exact: true }).click();
    await expect(customer.getByRole("heading", { name: "KSR Higher", exact: true })).toBeVisible();
    await customer.goto(web + "/dashboard");
    await customer.locator(".dashboard-package-link").filter({ hasText: "MOP" }).click();
    await customer.getByRole("link", { name: "Browse papers", exact: true }).click();
    await expect(customer.getByRole("heading", { name: "Test study workspace" })).toBeVisible();
    await customer.getByLabel("Search paper codes").fill("MOP-TRAINING");
    await expect(customer.getByRole("heading", { name: /2025 · MOP-TRAINING/ })).toBeVisible();
    await capture(customer, "paper-browser");
    customer.once("dialog", dialog => dialog.accept());
    await customer.getByRole("button", { name: "Start timed mock", exact: true }).click();
    await expect(customer.getByText("Timed mock examination", { exact: true })).toBeVisible();
    await expect(customer.getByText("Correct answer", { exact: true })).toHaveCount(0);
    const mockUrl = customer.url();
    await capture(customer, "mock");
    await customer.goBack();
    await expect(customer.getByRole("link", { name: "Resume attempt" })).toBeVisible();
    await customer.getByRole("button", { name: "Practice paper", exact: true }).click();
    await expect(customer.getByRole("heading", { name: "Select the first option." })).toBeVisible();
    await expect(customer.getByText("Restricted test question")).toHaveCount(0);
    await capture(customer, "practice");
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
    await capture(customer, "result");
    console.log("Live journey: practice, answer replay, question report and scored result passed");
    await editor.goto(web + "/admin/reports");
    await expect(editor.getByRole("button", { name: "Resolve", exact: true })).toBeVisible();
    editor.once("dialog", dialog => dialog.accept("Checked the disposable test source."));
    await editor.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(editor.getByText("RESOLVED", { exact: true })).toBeVisible();
    await customer.getByRole("navigation", { name: "Study navigation" }).getByRole("link", { name: "Bookmarks" }).click();
    await expect(customer.getByRole("heading", { name: "Select the first option." })).toBeVisible();
    await customer.getByRole("button", { name: "മലയാളം" }).click();
    await expect(customer.getByRole("heading", { name: "ആദ്യത്തെ ഉത്തരം തിരഞ്ഞെടുക്കുക." })).toBeVisible();
    await customer.getByRole("button", { name: "English" }).click();
    await customer.getByRole("button", { name: "Remove bookmark" }).click();
    await expect(customer.getByText(/No bookmarks yet/)).toBeVisible();
    await customer.getByRole("navigation", { name: "Study navigation" }).getByRole("link", { name: "Performance" }).click();
    await expect(customer.getByRole("link", { name: "Open result" })).toHaveAttribute("href", `/results/${attemptId}`);
    await customer.goto(mockUrl);
    await customer.getByRole("button", { name: /Option B$/ }).click();
    await expect(customer.getByRole("button", { name: /Option B$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(customer.getByText("Correct answer", { exact: true })).toHaveCount(0);
    customer.once("dialog", dialog => dialog.accept());
    await customer.getByRole("button", { name: "Submit mock exam", exact: true }).click();
    await expect(customer.getByRole("heading", { name: "Mock examination result", exact: true })).toBeVisible();
    await customer.goto(web + "/revision/mistakes");
    await expect(customer.getByRole("heading", { name: "Mistake practice", exact: true })).toBeVisible();
    await customer.getByRole("combobox", { name: "Examination", exact: true }).selectOption(exam.id);
    await customer.getByRole("combobox", { name: "Subject", exact: true }).selectOption(subject.id);
    await customer.getByRole("button", { name: "Retry this question", exact: true }).click();
    await customer.getByRole("button", { name: /Option A$/ }).click();
    await expect(customer.getByText("Correct answer", { exact: true })).toBeVisible();
    customer.once("dialog", dialog => dialog.accept());
    await customer.getByRole("button", { name: "Submit practice", exact: true }).click();
    await expect(customer.getByRole("heading", { name: "Practice result", exact: true })).toBeVisible();
    await customer.goto(web + "/revision/mistakes");
    await expect(customer.getByText(/Resolved/)).toBeVisible();
    await customer.getByRole("navigation", { name: "Main navigation" }).getByText("Account", { exact: true }).click();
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
      const deleteStorage = dirname(storage) === temporaryDirectory && /^dep-browser-import-[a-z0-9]+$/i.test(basename(storage));
      await Promise.all([schema.close(), deleteStorage ? rm(storage, { recursive: true, force: true }) : Promise.reject(new Error("Unexpected disposable document directory"))]);
    }
  }
});
