import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { after, beforeEach, mock, test } from 'node:test'
import { build } from 'esbuild'
import nativeLock from '../src/install-pnpm/bootstrap/native-lock.json' with { type: 'json' }

const directory = await mkdtemp(join(fileURLToPath(new URL('.', import.meta.url)), '.install-pnpm-'))
const dest = join(directory, 'pnpm')
const packageJsonFile = basename(directory) + '.json'
after(() => rm(directory, { recursive: true, force: true }))

const exec = mock.fn(async () => 0)
mock.module('@actions/exec', { namedExports: { exec } })
mock.module('@actions/core', {
  namedExports: { addPath: () => {}, exportVariable: () => {} },
})

// Bundle local TypeScript and JSON imports as the action does, while keeping
// package imports available to the module mocks.
const outfile = join(directory, 'run.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('../src/install-pnpm/run.ts', import.meta.url))],
  outfile,
  bundle: true,
  packages: 'external',
  platform: 'node',
  target: 'node24',
  format: 'esm',
})
const { runSelfInstaller } = await import(pathToFileURL(outfile).href)

beforeEach(() => exec.mock.resetCalls())

for (const version of ['12', '^12.0.0']) {
  test(`resolves the requested pnpm range ${version} through self-update`, async () => {
    await runSelfInstaller({ version, dest, packageJsonFile })
    assert.deepEqual(exec.mock.calls.map(call => call.arguments[1]), [
      ['ci'],
      ['self-update', version],
    ])
  })
}

test('keeps the bootstrap when its exact version is requested', async () => {
  const version = nativeLock.packages['node_modules/pnpm'].version
  await runSelfInstaller({ version, dest, packageJsonFile })
  assert.deepEqual(exec.mock.calls.map(call => call.arguments[1]), [['ci']])
})
