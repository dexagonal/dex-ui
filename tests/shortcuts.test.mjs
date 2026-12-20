import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actions, defaults, binding, keymap, validateBinding } from '@dexagonal/panels-dom'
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
  for (const key of ['Shift+Alt+KeyK', 'Ctrl+Ctrl+KeyA', 'Ctrl+ShiftLeft', 'Alt+MetaRight']) {
    assert.throws(() => keymap({ move: key }), TypeError)
  }
  assert.equal(keymap({ move: 'Ctrl+Alt+Shift+Meta+KeyB' }).move, 'Ctrl+Alt+Shift+Meta+KeyB')
})
