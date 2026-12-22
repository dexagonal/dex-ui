package com.dexagonal.panels

/** Keep fractional rates aligned to the requested cadence instead of the last display tick. */
internal class FrameClock(fps: Int, start: Long) {
    private val interval = 1_000_000_000L / fps.coerceIn(1, 60)
    private var last = start
    private var due = start + interval

    fun elapsedNanos(now: Long): Long {
        val lateness = now + 500_000L - due
        if (lateness < 0) return 0
        val elapsed = now - last
        last = now
        due = if (elapsed > interval * 2) now + interval else due + (1 + lateness / interval) * interval
        return elapsed.coerceIn(0L, maxOf(100_000_000L, interval * 2))
    }
}
