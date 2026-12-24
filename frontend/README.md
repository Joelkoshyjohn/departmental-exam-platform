# Departmental Exam Preparation Platform — frontend

Next.js frontend for the independent Departmental Exam Preparation Platform.

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

The development server runs at `http://localhost:3000`.

Set `NEXT_PUBLIC_AUTH_API_URL` to the browser-visible NestJS API origin before production builds. Do not put secrets in this variable or in frontend environment files.

Run `npm run lint`, `npm run build`, and `npm run test:e2e`. The Playwright suite runs Chromium against a separate development server on port `3100` so it does not replace an existing port 3000 process. It checks both the landing and subscription pages, responsive navigation, live-plan presentation with test fixtures, WCAG 2.1 AA accessibility, registration validation, policy notices and the synthetic practice/mock customer journey. Authenticated API flows against a real backend require a separate non-production seeded account.

Public pages, navigation and metadata use independent branding. Describe original practice questions as based on previous-year examination patterns, and label reproduced previous-year papers separately. Keep source references and permission evidence in the private content management system. Do not publish reproduced source material without confirmed reproduction rights. The shared footer and About page explain that the platform is not affiliated with a government examination authority. Do not add government names, logos, emblems or branding to public-facing UI.
