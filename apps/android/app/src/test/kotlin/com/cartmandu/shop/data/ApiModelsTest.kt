package com.cartmandu.shop.data

import com.cartmandu.shop.Project
import com.cartmandu.shop.part
import com.cartmandu.shop.rules.OrderStatus
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.StructureKind
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

/** The app's data classes against the server's own description (docs/api/openapi.json): a renamed
 *  or removed field, or one that can suddenly be empty, fails here and not on a buyer's phone. */
class ApiModelsTest {
    private val schemas = Project.json("docs/api/openapi.json").part("components").part("schemas")
    private val problems = mutableListOf<String>()

    /** Which answer of the server each class reads. Classes inside them are found from there. */
    private val answers: Map<String, KSerializer<*>> = mapOf(
        "CategoryResponse" to Category.serializer(),
        "ProductPage" to ProductPage.serializer(),
        "ProductDetail" to ProductDetail.serializer(),
        "SuggestResponse" to Suggestions.serializer(),
        "RecommendationList" to Recommendations.serializer(),
        "DealPage" to DealPage.serializer(),
        "CurrentSaleOut" to SaleEvent.serializer(),
        "SalePageOut" to SalePage.serializer(),
        "DeliveryEstimateResponse" to DeliveryEstimates.serializer(),
        "LocationsResponse" to Locations.serializer(),
        "ShopResponse" to SellerShop.serializer(),
        "ThreadList" to TalkList.serializer(),
        "ThreadDetail" to TalkPage.serializer(),
        "MyReviewState" to MyReview.serializer(),
        "HelpfulOut" to Helpful.serializer(),
        "ReviewPage" to ReviewPage.serializer(),
        "QuestionPage" to QuestionPage.serializer(),
        "CompanionList" to GoesWithList.serializer(),
        "CartResponse" to Cart.serializer(),
        "AddressResponse" to Address.serializer(),
        "PickupPointList" to PickupPoints.serializer(),
        "CheckoutQuote" to Quote.serializer(),
        "PlaceOrderResponse" to PlacedOrder.serializer(),
        "UserResponse" to User.serializer(),
        "LoginCodeSent" to CodeSent.serializer(),
        "PhoneSignInResponse" to CodeSignedIn.serializer(),
        "GoogleConfig" to GoogleConfig.serializer(),
        "GoogleSignInResponse" to GoogleSignedIn.serializer(),
        "Policies" to Policies.serializer(),
        "OrderList" to OrderList.serializer(),
        "OrderDetail" to OrderDetail.serializer(),
        "DeliveryCode" to DeliveryCode.serializer(),
        "TrackedOrder" to TrackedOrder.serializer(),
        "BuyAgainResult" to BuyAgainResult.serializer(),
        "WishlistOut" to Wishlist.serializer(),
        "NotificationPage" to NewsPage.serializer(),
        "UnreadCount" to Unread.serializer(),
        "MediaOut" to Media.serializer(),
        "NotificationSettings" to NewsSettings.serializer(),
    )

    /** What the app sends. The server refuses what it does not know or misses. */
    private val questions: Map<String, KSerializer<*>> = mapOf(
        "AddItemRequest" to AddItem.serializer(),
        "UpdateItemRequest" to ChangeItem.serializer(),
        "SaveAddressRequest" to AddressInput.serializer(),
        "QuoteRequest" to QuoteRequest.serializer(),
        "PlaceOrderRequest" to OrderRequest.serializer(),
        "LoginRequest" to EmailSignIn.serializer(),
        "WishlistChanges" to WishlistChange.serializer(),
        "ProfileUpdate" to DetailsChange.serializer(),
        "PasswordChange" to NewPassword.serializer(),
        "NotificationSettingsUpdate" to NewsSettingsChange.serializer(),
        "PhoneRegistration" to PhoneRegistration.serializer(),
        "RegisterRequest" to NewAccount.serializer(),
        "GoogleSignInRequest" to GoogleSignIn.serializer(),
        "LoginCodeRequest" to CodeRequest.serializer(),
        "LoginCodeVerify" to CodeSignIn.serializer(),
        "DoorProblemRequest" to DoorProblemReport.serializer(),
        "CancelRequest" to CancelOrder.serializer(),
        "IssueRequest" to IssueReport.serializer(),
        "ReviewIn" to ReviewInput.serializer(),
        "ReviewChanges" to ReviewInput.serializer(),
        "StartThread" to StartTalk.serializer(),
        "MessageIn" to NewMessage.serializer(),
        "QuestionIn" to NewQuestion.serializer(),
        "ReportIn" to ChatReport.serializer(),
        "OrderLookup" to OrderLookup.serializer(),
    )

    @Test
    fun `everything that the app sends is what the server takes`() {
        for ((name, serializer) in questions) {
            val ours = serializer.descriptor
            val fields = (0 until ours.elementsCount).map {
                JsonNamingStrategy.SnakeCase.serialNameForJson(ours, it, ours.getElementName(it))
            }
            val schema = schemas.part(name)
            val required = schema["required"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
            assertEquals("$name knows", emptyList<String>(), fields - schema.part("properties").keys)
            assertEquals("$name needs", emptyList<String>(), required - fields.toSet())
            fields.forEachIndexed { i, field ->
                val theirs = schema.part("properties").part(field)
                compareType(ours.getElementDescriptor(i), theirs, "$name.$field", mutableSetOf("AddressInput"))
            }
        }
        assertEquals("", problems.joinToString("\n"))
    }

    @Test
    fun `every field that the app reads is what the server sends`() {
        for ((name, serializer) in answers) compare(serializer.descriptor, name, mutableSetOf())
        assertEquals("", problems.joinToString("\n"))
    }

    @Test
    fun `the app knows every status that an order can have`() {
        val theirs = schemas.part("OrderStatus").getValue("enum").jsonArray.map { it.jsonPrimitive.content }
        assertEquals(theirs, OrderStatus.ALL)
    }

    private fun compare(ours: SerialDescriptor, name: String, seen: MutableSet<String>) {
        if (!seen.add(name)) return
        val schema = schemas.part(name)
        val theirs = schema.part("properties")
        val required = schema["required"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
        for (i in 0 until ours.elementsCount) {
            val field = JsonNamingStrategy.SnakeCase
                .serialNameForJson(ours, i, ours.getElementName(i))
            val described = theirs[field]?.jsonObject
            if (described == null) {
                problems += "$name.$field: the server does not send it"
                continue
            }
            val element = ours.getElementDescriptor(i)
            if (field !in required && !ours.isElementOptional(i)) {
                problems += "$name.$field: can be missing, and the app has no value for that"
            }
            if (canBeNull(described) && !element.isNullable) {
                problems += "$name.$field: can be null"
            }
            compareType(element, described, "$name.$field", seen)
        }
    }

    private fun compareType(ours: SerialDescriptor, said: JsonObject, at: String, seen: MutableSet<String>) {
        val theirs = withoutNull(said)
        val reference = theirs["\$ref"]?.jsonPrimitive?.content?.substringAfterLast('/')
        if (reference != null) {
            if (ours.kind == StructureKind.CLASS) {
                compare(ours, reference, seen)
            } else if ("enum" !in schemas.part(reference)) {
                problems += "$at: is a $reference"
            }
            return
        }
        val type = theirs["type"]?.jsonPrimitive?.content
        val fits = when (ours.kind) {
            PrimitiveKind.STRING -> type == "string"
            PrimitiveKind.INT, PrimitiveKind.LONG -> type == "integer"
            PrimitiveKind.DOUBLE -> type == "number"
            PrimitiveKind.BOOLEAN -> type == "boolean"
            StructureKind.LIST -> type == "array"
            StructureKind.MAP -> type == "object"
            else -> false
        }
        if (!fits) problems += "$at: is a $type and not a ${ours.kind}"
        if ("paisa" in at && ours.kind != PrimitiveKind.LONG) problems += "$at: money must be a Long"
        if (ours.kind == StructureKind.LIST && type == "array") {
            compareType(ours.getElementDescriptor(0), theirs.part("items"), "$at[]", seen)
        }
    }

    private fun options(said: JsonObject) = said["anyOf"]?.jsonArray?.map { it.jsonObject }.orEmpty()
    private fun isNull(said: JsonObject) = said["type"]?.jsonPrimitive?.content == "null"
    private fun canBeNull(said: JsonObject) = options(said).any(::isNull)
    private fun withoutNull(said: JsonObject) = options(said).firstOrNull { !isNull(it) } ?: said
}
