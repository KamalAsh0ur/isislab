import { test as base, expect } from '@playwright/test'

// Shared E2E fixture.
//
// Two app behaviours otherwise block every spec before it starts:
// 1. The app defaults to Arabic (SRS §5) while the specs assert the
//    English labels, so seed the saved locale before any page script runs.
// 2. ActivationGate wraps the whole app and a fresh CI database has no
//    licence (NO_LICENSE), so the login form never renders. Mock only the
//    licence-status read as valid; login, navigation and the API calls
//    under test still hit the real backend. The gate itself is covered by
//    its unit test (src/test/ActivationGate.test.tsx).
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('isislab_locale', 'en')
      } catch {
        // Storage may be unavailable on the initial about:blank document.
      }
    })
    await page.route('**/api/v1/system/license', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          product: 'ISIS-LAB',
          status: 'VALID',
          is_valid: true,
          perpetual: true,
          edition: 'OPEN_SOURCE',
          features: [],
        }),
      }),
    )
    // Playwright's fixture callback, not a React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page)
  },
})

export { expect }
