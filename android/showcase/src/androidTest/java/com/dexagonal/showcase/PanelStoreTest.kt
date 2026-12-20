package com.dexagonal.showcase

import com.dexagonal.panels.*
import org.junit.Assert.*
import org.junit.Test

class PanelStoreTest {
    @Test fun nativeLayoutAndPolicy() {
        val panels = listOf(Panel("a","A",PanelPolicy(drag=false)), Panel("b","B"))
        val source = """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        val store = PanelStore(panels, source)
        assertFalse(store.move("a","b",Edge.Top,true))
        assertEquals("dragDisabled",store.lastError)
        assertTrue(store.move("a","b",Edge.Top))
        assertTrue(store.resize("",0.63))
        store.reorder("b",0)
        val restored = PanelStore(panels,store.snapshot())
        assertEquals(listOf("b","a"),restored.order)
        assertEquals(store.layout(),restored.layout())
        store.undo()
        assertEquals(listOf("a","b"),store.order)
    }

    @Test fun historyShortcutsAndFloats() {
        val panels = listOf(Panel("a","A"), Panel("b","B"))
        val source = """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        val store = PanelStore(panels, source)
        assertTrue(store.float("b"))
        val next = PanelFrame(0.13,0.12,0.57,0.52)
        assertTrue(store.setFrame("b",next,drag=true))
        assertTrue(store.dock("b"))
        store.undo()
        assertEquals(next,store.floating("b"))
        store.redo()
        assertNull(store.floating("b"))
        store.undo()
        store.configure(mapOf("b" to PanelPolicy(resize=false)))
        assertFalse(store.canUndo || store.canRedo)
        assertFalse(store.setFrame("b",next.copy(width=0.46)))
        assertEquals("resizeDisabled",store.lastError)
        assertEquals(store.policies,PanelPolicy.decode(PanelPolicy.encode(store.policies)))
        val keys = PanelBindings(mapOf(PanelAction.Next to PanelChord("n",Modifiers.CtrlAlt)))
        store.bind(PanelBindings.decode(keys.encode()))
        assertEquals(keys,store.bindings)
        val duplicate = PanelBindings(keys.values + (PanelAction.Redo to PanelChord("n",Modifiers.CtrlAlt)))
        assertTrue(runCatching { store.bind(duplicate) }.isFailure)
        assertEquals(keys,store.bindings)
    }
}
