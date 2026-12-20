import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actions, defaults, display, binding, keymap, validateBinding } from '@dexagonal/panels-dom'
test('key matches use physical codes across keyboard layouts and can be cleared or reassigned', () => {
  assert.equal(binding({ code: 'KeyM', key: 'Â', altKey: true, shiftKey: true }), defaults.move)
  assert.equal(binding({ code: 'KeyM' }), '')
  assert.equal(binding({ code: 'AltLeft', altKey: true }), '')
  assert.equal(keymap({ move: '', menu: defaults.move }).menu, defaults.move)
  assert.equal(actions.length, new Set(Object.values(defaults)).size)
})
test('key conflicts and plain editing keys are refused', () => {
  assert.equal(validateBinding(defaults, 'move', defaults.menu), 'conflict')
  assert.equal(validateBinding(defaults, 'move', 'Shift+KeyW'), 'modifier')
  assert.throws(() => keymap({ next: defaults.previous }), TypeError)
})

test('noncanonical bindings cannot bypass conflict detection or create unreachable keys', () => {
  for (const key of [
    'Shift+Alt+KeyK',
    'Control+Control+KeyA',
    'Control+ShiftLeft',
    'Alt+MetaRight',
    'Alt+Shift',
    'Control+Control',
    'Alt+Meta',
    'Meta+Escape',
    'Control+Unidentified',
    'Control+AltGraph',
  ]) {
    assert.throws(() => keymap({ move: key }), TypeError)
  }
  assert.equal(keymap({ move: 'Control+Alt+Shift+Meta+KeyB' }).move, 'Control+Alt+Shift+Meta+KeyB')
})

test('shortcut labels follow the host platform without changing the binding', () => {
  const combo = binding({ code: 'Space', ctrlKey: true, altKey: true, shiftKey: true })
  assert.equal(combo, 'Control+Alt+Shift+Space')
  assert.equal(display(combo, 'Win32'), 'Control + Alt + Shift + Space')
  assert.equal(display(combo, 'MacIntel'), '⌃⌥⇧Space')
  assert.equal(display('Alt+Shift+Meta+KeyK', 'iPad'), '⌥⇧⌘K')
  assert.equal(display('Meta+KeyK', 'Win32'), 'Win + K')
  assert.equal(display('Control+Shift+KeyK', 'Linux x86_64'), 'Ctrl + Shift + K')
  assert.equal(display(defaults.nextPane, 'MacIntel'), '⌥⇧↓')
  assert.equal(display(defaults.nextPane, 'Win32'), 'Alt + Shift + ↓')
  assert.equal(display('', 'MacIntel'), '')
})
