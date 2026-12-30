package io.github.parkerhiphop.hiroigo

import java.net.URI
import java.net.URLDecoder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SelectionLookupTest {
    private val origin = "https://example.test"

    private fun query(lookup: SelectionLookup?): String {
        val uri = URI(lookup!!.url)
        assertEquals("example.test", uri.host)
        assertEquals("/", uri.path)
        assertNull(uri.rawFragment)
        val (q, from) = uri.rawQuery.split("&").also { assertEquals(2, it.size) }
        assertEquals("from=select", from)
        return URLDecoder.decode(q.removePrefix("q="), "UTF-8")
    }

    @Test
    fun keepsSpecialCharacters() {
        for (text in listOf("振り替える", "A&B#1 100% a+b=c?", "一行目。\n二行目。", "👨‍👩‍👧だ", "@evil.test/")) {
            val lookup = selectionLookup(origin, text)
            assertEquals(text, query(lookup))
            assertFalse(lookup!!.truncated)
        }
    }

    @Test
    fun trimsAndIgnoresEmptySelections() {
        assertEquals("語", query(selectionLookup(origin, " 語\n")))
        assertNull(selectionLookup(origin, " \n"))
        assertNull(selectionLookup(origin, null))
    }

    @Test
    fun cutsAt500CharactersWithoutSplittingAnEmoji() {
        assertFalse(selectionLookup(origin, "字".repeat(500))!!.truncated)
        val lookup = selectionLookup(origin, "字".repeat(499) + "😀字")
        assertTrue(lookup!!.truncated)
        assertEquals("字".repeat(499) + "😀", query(lookup))
    }
}
