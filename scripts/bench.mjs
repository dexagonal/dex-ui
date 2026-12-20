import { workspace, stack, split, project, hit } from '@dexagonal/panels'
const ids = Array.from({ length: 32 }, (_, i) => 'tile-' + i)
const c = Object.fromEntries(ids.map((id) => [id, {}]))
function tree(level, items) {
  if (!level) return stack(items[0])
  const half = items.length / 2
  return split(
    level % 2 ? 'x' : 'y',
    0.5,
    tree(level - 1, items.slice(0, half)),
    tree(level - 1, items.slice(half)),
  )
}
const layout = workspace(tree(5, ids))
function sample(i) {
  const p = project(layout, 'main', { width: 1920 + (i % 64), height: 1080, gap: 8 }, c)
  return p.groups.find((g) => hit(g.rect, 1750, 840))
}
const times = []
for (let i = -1000; i < 10000; i++) {
  const before = performance.now()
  sample(i)
  if (i >= 0) times.push((performance.now() - before) * 1000)
}
times.sort((a, b) => a - b)
console.log(process.version, '32 panels · 10,000 projections with hit test (µs)', {
  p50: times[5000],
  p95: times[9500],
  p99: times[9900],
})
if (times[9500] >= 2000) process.exitCode = 1
