package app.road40

import java.time.*
import org.junit.Assert.assertEquals
import org.junit.Test

class WeightWindowTest {
    @Test fun midnightBelongsToNewDateEvenOnClockChanges() {
        val zone = ZoneId.of("America/Chicago")
        for (iso in listOf("2026-12-28", "2027-03-14", "2027-11-07")) {
            val date = LocalDate.parse(iso)
            val now = date.atTime(14, 13).atZone(zone)
            val midnight = date.atStartOfDay(zone).toInstant()
            assertEquals(midnight, weightWindow(date.minusDays(1), now).second)
            assertEquals(midnight to now.toInstant(), weightWindow(date, now))
            val next = now.plusDays(1)
            assertEquals(date.plusDays(1).atStartOfDay(zone).toInstant(), weightWindow(date, next).second)
        }
    }
}
