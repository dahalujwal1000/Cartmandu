package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import com.cartmandu.shop.question
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Questions about a product. */
class QuestionTest : ScreenTest() {
    private val questions get() = fake.questions.all

    @Test
    fun `the first questions stand on the product's page, the others one tap away`() {
        questions += question("q-1", "Do they run small?", answer = "Take your usual size.")
        questions += (2..7).map { question("q-$it", "Question number $it") }
        start("/products/goldstar-032")
        scrollTo("Do they run small?")
        sees("Take your usual size.")
        sees("Answered by Asha Store")
        scrollTo("More questions")
        sees("Question number 3")
        seesNot("Question number 4")
        tap("More questions")
        sees("Question number 4")
        scrollTo("Question number 7")
        sees("Not answered yet.")
        scrollTo("About Goldstar 032 Shoes")
        tap("About Goldstar 032 Shoes")
        sees("Add to cart")
    }

    @Test
    fun `a buyer asks, and sees the question in the list`() {
        signedIn()
        start("/products/goldstar-032")
        scrollTo("No questions yet.")
        scrollTo("Ask about this product")
        tap("Ask about this product")
        sees("Do not share phone numbers or addresses.")
        type("Your question", " Hm? ")
        screen.onNode(hasText("Ask") and hasClickAction()).assertIsNotEnabled()
        type("Your question", " Are they waterproof? ")
        tap("Ask")
        sees("Question posted. We will tell you when it is answered.")
        scrollTo("Are they waterproof?")
        seesNot("No questions yet.")
        assertEquals("Are they waterproof?", questions.single().body)
    }

    @Test
    fun `it says when there were too many, and what was typed stays`() {
        signedIn()
        start("/products/goldstar-032")
        scrollTo("Ask about this product")
        tap("Ask about this product")
        type("Your question", "Are they waterproof?")
        fake.instead["/products/goldstar-032/questions"] = { refusal(429, "rate_limited") }
        tap("Ask")
        sees("You have asked 5 questions in the last hour.")
        sees("Are they waterproof?")
    }

    @Test
    fun `a visitor signs in first`() {
        start("/products/goldstar-032")
        scrollTo("Sign in to ask a question")
        tap("Sign in to ask a question")
        sees("Email address")
        assertTrue(questions.isEmpty())
    }
}
