package com.dexagonal.panels

import org.junit.Assert.assertEquals
import org.junit.Test

class AlignmentTest {
    @Test fun nearestStopHonoursBothMinimumSizes() {
        val stops = listOf(303f, 300f, 198f, 502f)
        fun snap(value: Float) = snappedOffset(value, 200f, 500f, stops)
        assertEquals(303f, snap(302f))
        assertEquals(300f, snap(296f))
        assertEquals(294f, snap(294f))
        assertEquals(200f, snap(155f))
        assertEquals(500f, snap(530f))
    }
}
