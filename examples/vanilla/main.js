import { PanelStore, split, stack, workspace } from '@dexagonal/panels'
import { PanelWorkspace } from '@dexagonal/panels-dom'
import '@dexagonal/panels-dom/style.css'

const copy = {
  edit: 'Editor',
  count: 'Word count',
  preview: 'Preview',
  words: 'words',
  prompt: 'Start typing here. Drag a tab or title bar outside this window to open it separately.',
}
const tree = split('x', 0.52, stack('edit'), split('y', 0.65, stack('preview'), stack('count')))
const store = new PanelStore(workspace(tree), {
  edit: { split: true, clone: true },
  preview: { split: true },
  count: { clone: true },
})
let draft = ''
const readers = new Set()
const field = (title, tag, render) => ({
  title,
  mount: (container) => {
    const node = document.createElement(tag)
    node.className = 'pad'
    if (tag === 'textarea') {
      node.placeholder = copy.prompt
      node.setAttribute('aria-label', title)
      node.addEventListener('input', () => {
        draft = node.value
        for (const read of readers) read()
      })
    }
    container.append(node)
    const update = () => render(node)
    readers.add(update)
    update()
    return () => readers.delete(update)
  },
})
new PanelWorkspace(document.getElementById('desk'), store, {
  title: document.title,
  appearance: {
    background: 'linear-gradient(120deg, #167668, #708ccc)',
    defaults: {
      material: { type: 'glass', opacity: 0.88, blur: 10 },
      shape: { type: 'round', size: 10 },
      tabs: { style: 'underline' },
    },
    panels: {
      edit: { header: { font: 'ui-monospace,monospace' }, dragHandle: { position: 'right' } },
      count: { header: { position: 'bottom' }, shape: { type: 'chamfer', size: 10 } },
    },
    components: {
      dragHandle: ({ element }) => {
        element.textContent = '⠿'
      },
    },
  },
  panels: {
    edit: field(copy.edit, 'textarea', (node) => {
      if (node.value !== draft) node.value = draft
    }),
    preview: field(copy.preview, 'p', (node) => {
      node.textContent = draft
    }),
    count: field(copy.count, 'output', (node) => {
      node.textContent = draft.trim().split(/\s+/).filter(Boolean).length + ' ' + copy.words
    }),
  },
})
