import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const notice = await readFile('LICENSE', 'utf8')
const folder = process.argv[2] ?? 'dist'
await mkdir(folder, { recursive: true })
for (const [file, source, entry] of [
  ['Signal Lab', 'web', 'src/main.tsx'],
  ['Scratchpad', 'vanilla', 'main.js'],
]) {
  const directory = path.join('examples', source)
  const { outputFiles } = await build({
    entryPoints: [path.join(directory, entry)],
    outdir: 'dist',
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    bundle: true,
    jsx: 'automatic',
    minify: true,
    legalComments: 'inline',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const code = (ext) => outputFiles.find((item) => item.path.endsWith(ext)).text
  const css = code('.css')
  const js = code('.js').replaceAll(/<\/script/gi, '<\\/script')
  const html = await readFile(path.join(directory, 'index.html'), 'utf8')
  const result = html
    .replace('</head>', () => '<!--\n' + notice + '-->\n</head>')
    .replace('</head>', () => '<style>' + css + '</style></head>')
    .replace(/<script type="module"[^>]+><\/script>/, () => '<script>' + js + '</script>')
  await writeFile(path.join(folder, file + '.html'), result)
  console.log(file, Buffer.byteLength(result), 'bytes')
  if (source === 'web') {
    const preview = result.replace(
      '<html lang="en">',
      '<html lang="en" data-preview="appearance=aurora&amp;edit">',
    )
    await writeFile(path.join(folder, 'Panel appearance.html'), preview)
  }
}
