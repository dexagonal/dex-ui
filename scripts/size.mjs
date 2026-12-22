import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
const sizes = {}
for (const [name, entry] of Object.entries({
  core: '@dexagonal/panels',
  dom: '@dexagonal/panels-dom',
  react: '@dexagonal/panels-react',
  styles: '@dexagonal/panels-dom/style.css',
  optionalBackgrounds: '@dexagonal/panels-dom/materials',
})) {
  const output = await build({
    entryPoints: [entry],
    platform: 'browser',
    format: 'esm',
    bundle: true,
    minify: true,
    write: false,
    external: ['react', 'react-dom'],
  })
  const { contents } = output.outputFiles[0]
  sizes[name] = gzipSync(contents).length
  console.log(name, contents.length, 'bytes minified,', sizes[name], 'bytes gzip')
}
const combined = sizes.react + sizes.styles
console.log('Complete React binding including DOM, engine and separate CSS', combined, 'bytes gzip')
if (combined > 30 * 1024) process.exitCode = 1
