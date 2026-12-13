import { test as base, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
export { expect }
export const test = base.extend({
  page: async ({ page }, use) => {
    const dir = process.env.BROWSER_COVERAGE_DIR
    if (dir) await page.coverage.startJSCoverage({ resetOnNavigation: false })
    await use(page)
    if (dir) {
      const entries = await page.coverage.stopJSCoverage()
      await writeFile(join(dir, randomUUID() + '.json'), JSON.stringify(entries.filter(e => e.url.endsWith('/app.js'))))
    }
  }
})
