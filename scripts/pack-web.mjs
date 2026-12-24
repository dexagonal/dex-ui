import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'esbuild'

const output = path.resolve(process.argv[2] ?? 'dist/packages')
await mkdir(output, { recursive: true })
const app = JSON.parse(await readFile('package.json', 'utf8'))
const npm = (args, cwd = process.cwd()) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, encoding: 'utf8' })
const archives = JSON.parse(
  npm([
    'pack',
    '--ignore-scripts',
    '--json',
    '--pack-destination',
    output,
    '-w',
    'packages/core',
    '-w',
    'packages/dom',
    '-w',
    'packages/react',
  ]),
)
assert.equal(archives.length, 3)
const license = await readFile('LICENSE', 'utf8')
const packages = {}
for (const archive of archives) {
  assert(archive.files.some((f) => f.path === 'LICENSE'))
  assert(archive.files.some((f) => f.path === 'dist/index.d.ts'))
  for (const { path: file } of archive.files) {
    assert(
      /^(?:dist\/[a-z-]+\.(?:d\.ts|js)|LICENSE|package\.json|src\/style\.css|README\.md)$/.test(file),
      file,
    )
  }
  console.log(archive.filename, archive.size, 'bytes')
  packages[archive.name] = 'file:' + path.join(output, archive.filename)
}
const consumer = await mkdtemp(path.join(tmpdir(), 'dex-web-consumer-'))
try {
  for (const id of ['react', 'react-dom', '@types/react', '@types/react-dom']) {
    packages[id] = app.devDependencies[id]
  }
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({
      name: 'local-panel-consumer',
      private: true,
      type: 'module',
      dependencies: packages,
    }),
  )
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], consumer)
  for (const { name } of archives) {
    const directory = path.join(consumer, 'node_modules', name)
    assert.equal(await readFile(path.join(directory, 'LICENSE'), 'utf8'), license)
    assert.equal(JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8')).license, 'MIT')
  }
  const entry = path.join(consumer, 'main.tsx')
  await writeFile(
    entry,
    `
import {PanelStore, workspace, stack, split} from '@dexagonal/panels'
import {PanelWorkspace,type Appearance,type HeaderSeparator} from '@dexagonal/panels-dom'
import {panelBackground, shaderBackground} from '@dexagonal/panels-dom/materials'
import '@dexagonal/panels-dom/style.css'
import {Panels} from '@dexagonal/panels-react'
import {createRoot} from 'react-dom/client'
const layout = workspace(split('x', 0.6, stack('first'), stack('second')))
const store = new PanelStore(layout, {first: {split: true, clone: true}, second: {transfer: false}})
const right = store.split('first', 'x')
const tab = store.clone(right)
store.closeCopy(tab)
store.collapse(right)
store.expand(right, true)
const names = {first: {title: 'First'}, second: {title: 'Second'}}
const options = {panels: names, allowWindows: false}
const separator:HeaderSeparator={visible:true,thickness:2,color:'#cceeff'}
const appearance:Appearance={
  background:panelBackground(shaderBackground()),
  defaults:{material:{type:'glass'},shape:{type:'continuous'},collapse:{tabs:'icons',click:'overlay'}},
  panels:{second:{header:{position:'bottom',separator}}}
}
const handle = {current:null as PanelWorkspace | null}
createRoot(document.body).render(
  <Panels ref={handle} options={options} store={store} appearance={appearance} components={{Tab:({label})=><strong>{label}</strong>}}>{(source, id) => <p data-view={id}>{source}</p>}</Panels>
)`,
  )
  execFileSync(
    process.execPath,
    [
      path.resolve('node_modules/typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--target',
      'ES2022',
      '--jsx',
      'react-jsx',
      '--module',
      'NodeNext',
      'main.tsx',
    ],
    { cwd: consumer, stdio: 'inherit' },
  )
  const result = await build({
    entryPoints: [entry],
    outdir: 'out',
    write: false,
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    format: 'esm',
  })
  assert(result.outputFiles.some((f) => f.path.endsWith('.css')))
  assert(result.outputFiles.some((f) => f.path.endsWith('.js')))
  console.log('Isolated React and TypeScript consumer compiled with all three local tarballs.')
} finally {
  await rm(consumer, { recursive: true, force: true })
}
