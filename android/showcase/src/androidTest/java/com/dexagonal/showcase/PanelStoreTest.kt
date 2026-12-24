package com.dexagonal.showcase

import com.dexagonal.panels.*
import org.junit.Assert.*
import org.junit.Test

class PanelStoreTest {
    @Test fun collapsePreservesSelectionAndSizes() {
        val panels = listOf(Panel("a", "A", PanelPolicy(split = true)), Panel("b", "B"))
        val source = """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        for (axis in PanelAxis.entries) {
            val store = PanelStore(panels, source)
            assertEquals(PanelChord("h"), store.bindings.values[PanelAction.ToggleGroup])
            assertEquals("a.2", store.split("a", axis))
            assertTrue(store.resize("", 0.63))
            val order = store.order
            assertTrue(store.collapse("b"))
            assertEquals("a", store.focus)
            val loaded = PanelStore(panels, store.snapshot())
            assertTrue(loaded.expand("b"))
            assertEquals("a", loaded.focus)
            assertTrue(loaded.layout().contains("\"ratio\":0.63"))
            loaded.undo()
            assertTrue(loaded.layout().contains("\"collapsed\":\"first\""))
            loaded.redo()
            assertFalse(loaded.layout().contains("\"collapsed\""))
            loaded.undo()
            assertTrue(loaded.expand("b", select = true))
            assertEquals("b", loaded.focus)
            assertEquals(order, loaded.order)
        }
    }

    @Test fun copiesShareSourceAndPermissionsAcrossHistoryAndReload() {
        val rules = PanelPolicy(split = true, clone = true)
        val panels = listOf(Panel("a", "A", rules), Panel("b", "B"))
        val source = """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        val store = PanelStore(panels, source)
        assertNull(store.clone("b"))
        assertEquals("cloneDisabled", store.lastError)
        assertEquals("a.2", store.split("a", PanelAxis.X))
        assertEquals("a.3", store.split("a.2", PanelAxis.Y))
        assertEquals("a.4", store.clone("a.3"))
        assertEquals(listOf("a", "a.2", "a.3", "a.4", "b"), store.order)
        assertEquals("A · 4", store.panel("a.4").title)
        assertEquals("a", store.source("a.4"))
        assertEquals(2, store.policies.size)
        val snapshot = store.snapshot()
        val loaded = PanelStore(panels, snapshot)
        assertEquals(store.order, loaded.order)
        assertEquals("a.4", loaded.focus)
        assertTrue(loaded.closeCopy("a.4"))
        assertEquals("a.3", loaded.focus)
        loaded.undo()
        assertEquals("a", loaded.source("a.4"))
        loaded.redo()
        assertEquals(listOf("a", "a.2", "a.3", "b"), loaded.order)
        assertTrue(loaded.restore(source))
        assertEquals(2, loaded.panels.size)
        assertTrue(loaded.restore(snapshot))
        assertEquals(store.order, loaded.order)
        loaded.configure(mapOf("a" to rules.copy(clone = false)))
        assertNull(loaded.clone("a.4"))
        assertEquals("cloneDisabled", loaded.lastError)
        assertEquals("a.5", loaded.split("a.4", PanelAxis.X))
        loaded.configure(mapOf("a" to rules.copy(split = false)))
        assertNull(loaded.split("a.5", PanelAxis.Y))
        assertEquals("splitDisabled", loaded.lastError)
        assertNotNull(loaded.clone("a.5"))
        assertTrue(runCatching { PanelStore(loaded.registered, snapshot) }.isFailure)
    }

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
