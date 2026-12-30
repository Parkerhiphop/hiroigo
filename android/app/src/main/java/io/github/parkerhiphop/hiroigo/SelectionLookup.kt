package io.github.parkerhiphop.hiroigo

import java.net.URLEncoder

/** Maximum characters (code points) sent in the URL. */
const val MAX_SELECTION = 500

data class SelectionLookup(val url: String, val truncated: Boolean)

/** Builds the home page URL that looks up [selected]. Null when nothing was selected. */
fun selectionLookup(origin: String, selected: CharSequence?): SelectionLookup? {
    val text = selected?.toString()?.trim().orEmpty()
    if (text.isEmpty()) return null
    val truncated = text.codePointCount(0, text.length) > MAX_SELECTION
    val query = if (truncated) text.substring(0, text.offsetByCodePoints(0, MAX_SELECTION)) else text
    // URLEncoder is form encoding: a space becomes "+", and a literal "+" is already "%2B".
    val encoded = URLEncoder.encode(query, "UTF-8").replace("+", "%20")
    return SelectionLookup("$origin/?q=$encoded&from=select", truncated)
}
