package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.User
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.theme.LocalTexts

/** A page to fill in. It scrolls as a whole and keeps its fields above the keyboard. */
@Composable
fun ColumnScope.FormColumn(content: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.weight(1f).imePadding().verticalScroll(rememberScrollState()).padding(SIDE).navigationBarsPadding(),
    Arrangement.spacedBy(14.dp),
    content = content,
)

/** A page with somebody's own things. Without an account it says what would be here, and offers to
 *  sign in: a link can lead here, and a session can end. */
@Composable
fun OwnPage(
    title: String,
    onBack: () -> Unit,
    icon: ImageVector,
    hint: String,
    go: Go,
    content: @Composable ColumnScope.(User) -> Unit,
) {
    val t = LocalTexts.current
    val user = LocalShop.current.session.user
    Column(Modifier.fillMaxSize()) {
        TitleBar(title, onBack)
        if (user != null) {
            content(user)
        } else {
            EmptyState(icon, t("auth.panel.title"), hint = hint) {
                MainButton(t("auth.login.submit"), { go(Route.SignIn()) }, Modifier.fillMaxWidth())
            }
        }
    }
}
