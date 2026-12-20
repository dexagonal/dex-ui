import { PanelStore, split, stack, workspace } from '@dexagonal/panels'
import { PanelWorkspace } from '@dexagonal/panels-dom'
import '@dexagonal/panels-dom/style.css'

const copy = {
  edit: 'Editor',
  count: 'Word count',
  preview: 'Preview',
  words: 'words',
  prompt: 'Start typing here. Move Preview into a new window to watch your edits.',
}
const tree = split('x', 0.52, stack('edit'), split('y', 0.65, stack('preview'), stack('count')))
const store = new PanelStore(workspace(tree), { edit: { transfer: false }, preview: {}, count: {} })
const input = document.createElement('textarea')
input.placeholder = copy.prompt
input.setAttribute('aria-label', copy.edit)
const preview = document.createElement('p'),
  count = document.createElement('output')
const field = (title, node) => ({
  title,
  mount: (container) => {
    node.className = 'pad'
    container.append(node)
  },
})
new PanelWorkspace(document.getElementById('desk'), store, {
  title: document.title,
  panels: {
    edit: field(copy.edit, input),
    preview: field(copy.preview, preview),
    count: field(copy.count, count),
  },
})
function update() {
  preview.textContent = input.value
  const words = input.value.trim().split(/\s+/).filter(Boolean)
  count.textContent = words.length + ' ' + copy.words
}
input.addEventListener('input', update)
update()
