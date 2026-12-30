package com.cartmandu.shop.ui.theme

import androidx.compose.ui.graphics.vector.VectorPath
import com.cartmandu.shop.Project
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

private const val FILE = "apps/web/src/features/catalog/categoryIcons.json"

/** The website's icons of the categories, drawn by the app. */
class CategoryIconsTest {
    private val icons = CategoryIcons(Project.file(FILE).readText())

    private fun drawing(slug: String, main: String = slug) = (icons.of(slug, main).root.single() as VectorPath).pathData

    @Test
    fun `every icon of the website can be drawn, with the lines of the other icons`() {
        val slugs = Project.json(FILE).keys
        assertTrue("${slugs.size}", slugs.size > 60)
        for (slug in slugs) {
            val lines = icons.of(slug, slug).root.single() as VectorPath
            assertTrue(slug, lines.pathData.size > 2)
            assertEquals(slug, 1.75f, lines.strokeLineWidth)
        }
    }

    @Test
    fun `a subcategory without an icon has the one of its main category`() {
        assertEquals(drawing("health-beauty"), drawing("health-beauty-nail-care", main = "health-beauty"))
        assertNotEquals(drawing("health-beauty"), drawing("health-beauty-oral-care", main = "health-beauty"))
    }

    @Test
    fun `a main category without an icon has a box`() {
        assertSame(Icons.box, icons.of("garden", "garden"))
        assertSame(Icons.box, icons.of("garden-seeds", "garden"))
    }

    @Test
    fun `an icon is drawn once`() {
        assertSame(icons.of("mens-fashion", "mens-fashion"), icons.of("mens-fashion", "mens-fashion"))
    }
}
