// Run compiled Node tests and browser tests, then map both V8 profiles to TypeScript.
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CoverageReport } from 'monocart-coverage-reports'

const root = resolve('coverage')
await mkdir(root, { recursive: true })
const work = await mkdtemp(join(root, 'run-'))
const compiled = join(work, 'compiled')
const profiles = join(work, 'node')
const browser = join(work, 'browser')
await mkdir(browser)
function run(command, args, extra = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...extra } })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(command + ' failed with status ' + result.status)
}
try {
  run('tsc', ['--noEmit','false','--outDir',compiled,'--rootDir','.','--sourceMap','--inlineSources'])
  const suites = []
  for (const group of ['unit','integration']) {
    const dir = join(compiled,'tests',group)
    for (const file of await readdir(dir)) if (file.endsWith('.test.js')) suites.push(join(dir,file))
  }
  run(process.execPath, ['--test','--test-concurrency=1',...suites], { NODE_V8_COVERAGE: profiles })
  run('playwright', ['test'], { BROWSER_COVERAGE_DIR: browser })
  const report = new CoverageReport({
    name: 'Guandan', outputDir: root, reports: ['console-summary','json-summary'],
    entryFilter: e => e.url.includes('/compiled/src/') || e.url.endsWith('/dist/app.js'),
    sourceFilter: path => /(^|\/)src\/.*\.tsx?$/.test(path) && !path.includes('node_modules')
  })
  await report.addFromDir(profiles)
  for (const file of await readdir(browser)) {
    const entries = JSON.parse(await readFile(join(browser,file),'utf8'))
    for (const entry of entries) entry.url = pathToFileURL(resolve('dist/app.js')).href
    await report.add(entries)
  }
  await report.generate()
  const summary = JSON.parse(await readFile(join(root,'coverage-summary.json'),'utf8'))
  if (summary.total.lines.pct < 80) throw Error('Line coverage below 80%')
} finally {
  await rm(work,{recursive:true,force:true})
}
