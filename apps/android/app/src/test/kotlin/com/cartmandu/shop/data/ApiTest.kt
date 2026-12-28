package com.cartmandu.shop.data

import java.io.IOException
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.builtins.serializer
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test

class ApiTest {
    private val server = MockWebServer()
    private lateinit var catalogue: Catalogue
    private lateinit var api: Api

    @Before
    fun start() {
        server.start()
        api = Api(OkHttpClient(), server.url("/").toString().trimEnd('/'))
        catalogue = Catalogue(api)
    }

    @After
    fun stop() = server.close()

    private fun answer(body: String, code: Int = 200) {
        server.enqueue(MockResponse.Builder().code(code).body(body).build())
    }

    @Test
    fun `asks for products with the filters that are set, and only those`() = runBlocking {
        answer("""{"items": [], "next_cursor": null, "news": "fields the app does not know"}""")
        catalogue.products(ProductQuery(q = "juta & boots", brands = listOf("Goldstar", "Caliber"), minPricePaisa = 50000))
        val asked = server.takeRequest().url
        assertEquals("/api/v1/products", asked.encodedPath)
        assertEquals("juta & boots", asked.queryParameter("q"))
        assertEquals(listOf("Goldstar", "Caliber"), asked.queryParameterValues("brand"))
        assertEquals("50000", asked.queryParameter("min_price"))
        assertNull(asked.queryParameter("max_price"))
        assertNull(asked.queryParameter("category"))
        assertNull(asked.queryParameter("cursor"))
    }

    @Test
    fun `reads a product of the server`() = runBlocking {
        answer(
            """{"id": "1", "slug": "lamp", "name_en": "Lamp", "name_ne": null, "category":
            {"slug": "home", "name_en": "Home", "name_ne": "घर"}, "images": [], "lowest_in_30_days": true,
            "variants": [{"id": "v", "sku": "L-1", "attributes": {"size": "EU 41"}, "offers": []}]}""",
        )
        val product = catalogue.product("lamp")
        assertEquals("घर", product.category.nameNe)
        assertEquals(true, product.lowestIn30Days)
        assertEquals("EU 41", product.variants.single().attributes.getValue("size").content)
    }

    @Test
    fun `tells a missing product, a busy server and no connection apart`() {
        answer("""{"detail": "Not found"}""", 404)
        assertEquals(404, refused { catalogue.product("gone") }.status)
        answer("<html>bad gateway</html>", 502)
        assertEquals(502, refused { catalogue.product("lamp") }.status)
        server.close()
        assertThrows(IOException::class.java) { runBlocking { catalogue.product("lamp") } }
    }

    @Test
    fun `an answer that makes no sense is an error, not a crash`() {
        answer("<html>sign in to the hotel's Wi-Fi</html>")
        assertThrows(IOException::class.java) { runBlocking { catalogue.product("lamp") } }
    }

    @Test
    fun `done, and nothing to say, is no error`() = runBlocking {
        for (answer in listOf(MockResponse(code = 204), MockResponse(body = "null"))) {
            server.enqueue(answer)
            api.change(Unit.serializer(), "POST", "/chat/messages/m-1/report")
        }
    }

    @Test
    fun `asks for the categories once`() = runBlocking {
        answer("""[{"id": "1", "slug": "home", "name_en": "Home", "name_ne": null, "children": []}]""")
        catalogue.categories()
        assertEquals("home", catalogue.categories().single().slug)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun `photos on the shop's own address and elsewhere`() {
        assertEquals("${api.shop}/catalogue/a.webp", api.address("/catalogue/a.webp"))
        assertEquals("https://images.unsplash.com/x", api.address("https://images.unsplash.com/x"))
    }

    private fun refused(ask: suspend () -> Any): Refused =
        runCatching { runBlocking { ask() } }.exceptionOrNull() as Refused
}
