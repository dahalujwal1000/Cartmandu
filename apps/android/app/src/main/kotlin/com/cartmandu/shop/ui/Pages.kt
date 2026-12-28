package com.cartmandu.shop.ui

import androidx.activity.compose.BackHandler
import androidx.annotation.VisibleForTesting
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.EnterExitState.Visible
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MonotonicFrameClock
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A page is as good as in its place. */
const val ARRIVE_MS = 300

/** How fast pages move: larger is quicker. Nine tenths of the way take a fifth of a second. */
const val STIFFNESS = 420f

/** Of the way: what is left when a page has as good as arrived, and when it is over. */
private const val ARRIVED = 0.02f
private const val LEAST = 0.002f

/** The navigation keeps two pages until they are in their places. It would let go after this time, which
 *  has to be long enough for a phone that is busy: the movement waits for late pictures, the clock doesn't. */
private const val HOLD_MS = 5000

/** A swipe over the whole screen. What is left of one that is taken back runs as fast. */
private const val SWIPE_MS = 1000

/** A picture that comes late moves the pages no further than two that are in time. */
private const val LONGEST_STEP_NS = 32_000_000L

/** All pages. Usually one is there, and two while they change places. */
@Stable
class Pages(private val last: MutableIntState) {
    /** The ticket of what is being tapped: the page that opens now grows out of it. */
    var tapped: String? = null

    /** What can be tapped on the pages that are there. */
    val openings = HashMap<String, Opening>()

    /** The page that the buyer wants to see, and how to close it. */
    var wanted by mutableStateOf<String?>(null)
    var close: () -> Unit = {}

    /** The pages fade or shrink as a whole. Otherwise only what is below their bars moves (Page.kt). */
    var whole by mutableStateOf(false)
        private set

    /** The finger moves them. */
    var swiped by mutableStateOf(false)
        private set

    /** Everything is in its place. */
    var still by mutableStateOf(true)
        private set
    private var changes by mutableIntStateOf(0)

    val shown = mutableStateListOf<OnePage>()

    /** The page that is just coming, or is being sent back in the middle of that. There must still be one
     *  below, or it would go back to nothing: then it is the navigation's turn. */
    val coming by derivedStateOf {
        shown.lastOrNull { it.turning || (it.away > 0f && !it.leaving) }.takeIf { shown.size > 1 }
    }

    /** A test makes it short, to see what happens when it isn't long enough after all. */
    @VisibleForTesting
    var holdMs = HOLD_MS

    fun nextNumber() = ++last.intValue

    fun begin(whole: Boolean, swiped: Boolean = false) {
        this.whole = whole
        this.swiped = swiped
        still = false
        changes++
    }

    @Composable
    fun Settle() = LaunchedEffect(changes) {
        withFrameNanos {} // the page that comes is there by then
        snapshotFlow { shown.none { it.busy } }.first { it }
        still = true
    }
}

/** One page. It has a larger [number] than the ones below it, and the [ticket] of what it was opened with. */
@Stable
class OnePage(
    val pages: Pages,
    val number: Int,
    val ticket: String?,
    private val id: String,
    private val transition: Transition<EnterExitState>,
) {
    /** It is new, on top of another one. */
    private val opens = !pages.whole && pages.shown.isNotEmpty() && pages.shown.all { it.number < number }
    private val way = Animatable(if (opens) 1f else 0f, LEAST)

    /** 0 in its place, 1 where it comes from or goes to. */
    val away get() = way.value

    /** How far the finger has pulled it away. */
    var pull by mutableStateOf<State<Float>?>(null)

    /** Back was pressed while it was still coming. */
    var turning by mutableStateOf(false)
        private set

    /** The place below its bar, what moves in there, and the photo on it that doesn't fade. */
    var body: LayoutCoordinates? = null
    var sheet: LayoutCoordinates? = null
    var photo: LayoutCoordinates? = null

    /** What is written in its bar, and how far from the left. */
    var title by mutableStateOf<Pair<String, Float>?>(null)

    val leaving get() = transition.targetState != Visible
    private val pulled get() = pages.swiped && !pages.whole && leaving && pages.wanted == id
    val busy get() = pulled || (turning && pages.wanted == id) || way.isRunning || away != goal

    /** It has gone back to where it came from: nothing of it is left to see or to tap. */
    val gone get() = goal == 1f && away > 1f - ARRIVED / 2
    val arrived get() = away < ARRIVED

    /** It doesn't take taps any more. */
    val deaf get() = turning || (leaving && above?.turning != true)

    /** The page that lies on this one, as long as they change places. */
    val above get() = if (pages.whole) null else pages.shown.lastOrNull { it.number > number }

    /** What it was opened with, in its body, if that is still there. */
    val card: Rect?
        get() {
            val ground = body?.takeIf { it.isAttached } ?: return null
            return pages.openings[ticket]?.placeIn(ground)
        }

    private val goal: Float
        get() {
            if (turning) return 1f
            if (!leaving || pages.whole) return 0f
            val next = pages.shown.firstOrNull { !it.leaving } ?: return way.targetValue
            return if (next.number < number) 1f else way.targetValue
        }

    fun turn() {
        turning = true
    }

    suspend fun move() = coroutineScope {
        val clock = SteadyClock(checkNotNull(coroutineContext[MonotonicFrameClock]))
        snapshotFlow { if (pulled) pull?.value to true else goal to false }.collect { (to, byFinger) ->
            val there = to == away && !way.isRunning
            if (to == null || there) return@collect
            if (byFinger) {
                way.snapTo(to)
            } else {
                // Not one after the other: what changes its mind on the way keeps its speed.
                launch {
                    withContext(clock) {
                        way.animateTo(to, spring(stiffness = STIFFNESS, visibilityThreshold = LEAST))
                    }
                    if (turning) pages.close()
                }
            }
        }
    }
}

/** Building a page can take as long as several pictures. The movement waits for that and doesn't leap. */
private class SteadyClock(private val real: MonotonicFrameClock) : MonotonicFrameClock {
    private var before = 0L
    private var time = 0L

    override suspend fun <R> withFrameNanos(onFrame: (frameTimeNanos: Long) -> R): R = real.withFrameNanos { now ->
        if (before != 0L) time += (now - before).coerceAtMost(LONGEST_STEP_NS)
        before = now
        onFrame(time)
    }
}

val LocalPages = staticCompositionLocalOf<Pages?> { null }

/** The page that something is on. */
val LocalPage = compositionLocalOf<OnePage?> { null }

@Composable
fun rememberPages(): Pages {
    val last = rememberSaveable { mutableIntStateOf(0) }
    return remember { Pages(last) }
}

/** The navigation goes back only when a page has arrived. Before that the page itself turns round. */
@Composable
fun BackWhileComing(pages: Pages) = BackHandler(enabled = pages.coming != null) { pages.coming?.turn() }

@Composable
fun AnimatedVisibilityScope.InPages(id: String, ticket: String?, content: @Composable (OnePage) -> Unit) {
    val pages = checkNotNull(LocalPages.current)
    val number = rememberSaveable { pages.nextNumber() }
    val page = remember(this, pages) { OnePage(pages, number, ticket, id, transition) }
    page.pull = if (pages.still) {
        null
    } else {
        val time = if (pages.swiped) SWIPE_MS else pages.holdMs
        transition.animateFloat({ tween(time, easing = LinearEasing) }, "pull") { if (it == Visible) 0f else 1f }
    }
    DisposableEffect(page) {
        pages.shown += page
        onDispose { pages.shown -= page }
    }
    LaunchedEffect(page) { page.move() }
    CompositionLocalProvider(LocalPage provides page) { content(page) }
}
