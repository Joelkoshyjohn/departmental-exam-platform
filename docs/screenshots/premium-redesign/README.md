# Redesign screenshots

The previous verified interface is in [`../premium-refresh/after-live`](../premium-refresh/after-live). It is the comparison baseline for this pass. The current captures are in [`after/`](after). Protected pages use a disposable PostgreSQL schema, synthetic accounts and synthetic papers. Public captures use the configured read-only catalog and prices. No real draft paper was published. Captures are 1440px desktop and 390px mobile, and exclude MFA secrets and private source documents.

| Page | Previous desktop | Current desktop | Current mobile |
| --- | --- | --- | --- |
| Home | [Previous](../premium-refresh/after-live/home-desktop.png) | [Current](after/home-public-desktop.png) | [Mobile](after/home-public-mobile.png) |
| Sign in | [Previous](../premium-refresh/after-live/login-desktop.png) | [Current](after/login-public-desktop.png) | [Mobile](after/login-public-mobile.png) |
| Student dashboard | [Previous](../premium-refresh/after-live/dashboard-desktop.png) | [Current](after/dashboard-desktop.png) | [Mobile](after/dashboard-mobile.png) |
| Examination catalog | [Previous](../premium-refresh/after-live/catalog-desktop.png) | [Current](after/catalog-public-desktop.png) | [Mobile](after/catalog-public-mobile.png) |
| KSR workspace | [Previous](../workspace-refresh/ksr-desktop.webp) | [Current](after/ksr-public-desktop.png) | [Mobile](after/ksr-public-mobile.png) |
| Practice | [Previous](../premium-refresh/after-live/practice-desktop.png) | [Current](after/practice-desktop.png) | [Mobile](after/practice-mobile.png) |
| Timed mock | [Previous](../premium-refresh/after-live/mock-desktop.png) | [Current](after/mock-desktop.png) | [Mobile](after/mock-mobile.png) |
| Result | [Previous](../premium-refresh/after-live/result-desktop.png) | [Current](after/result-desktop.png) | [Mobile](after/result-mobile.png) |
| Pricing | [Previous](../premium-refresh/after-live/subscriptions-desktop.png) | [Current](after/pricing-public-desktop.png) | [Mobile](after/pricing-public-mobile.png) |
| Admin dashboard | [Previous](../premium-refresh/after-live/admin-desktop.png) | [Current](after/admin-desktop.png) | [Mobile](after/admin-mobile.png) |
| Import Centre | [Previous](../premium-refresh/after-live/admin-imports-desktop.png) | [Current](after/admin-imports-desktop.png) | [Mobile](after/admin-imports-mobile.png) |
| Bulk paper review | [Previous](../premium-refresh/after-live/admin-review-desktop.png) | [Current](after/admin-review-desktop.png) | [Mobile](after/admin-review-mobile.png) |

Additional current captures cover registration, About, password recovery, Account Test, paper browsing, administrator MFA, question bank, payments and plans. The public capture script is `frontend/scripts/capture-public.cjs`; the disposable browser journey is `frontend/e2e/stage8c-live.spec.ts`.
