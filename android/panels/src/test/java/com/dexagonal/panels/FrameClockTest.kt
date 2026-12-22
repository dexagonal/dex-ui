package com.dexagonal.panels

import org.junit.Assert.assertEquals
import org.junit.Test

class FrameClockTest {
    @Test fun followsRequestedRateAcrossDisplayRefreshRates() {
        for (hz in listOf(60, 90, 120)) {
            for (fps in listOf(1, 5, 24, 30, 60)) {
                val clock = FrameClock(fps, 0)
                val frames = (1..(hz * 2)).map { clock.elapsedNanos(it * 1_000_000_000L / hz) }
                assertEquals(fps * 2, frames.count { it > 0 })
                assertEquals(2_000_000_000L, frames.sum())
            }
        }
    }

    @Test fun skipsOverLongSuspensions() {
        val clock = FrameClock(24, 0)
        assertEquals(0L, clock.elapsedNanos(16_000_000))
        assertEquals(100_000_000L, clock.elapsedNanos(4_000_000_000))
        assertEquals(50_000_000L, clock.elapsedNanos(4_050_000_000))
    }
}
