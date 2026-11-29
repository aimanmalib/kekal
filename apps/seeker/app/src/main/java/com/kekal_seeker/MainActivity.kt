package com.kekal_seeker

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.format.DateUtils
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.kekal_seeker.ui.theme.KekalSeekerTheme
import com.solanamobile.seekerconnect.compose.SeekerConnectButton
import com.solanamobile.seekerconnect.compose.SeekerConnectDialogs
import java.util.Locale

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            KekalSeekerTheme {
                val viewModel: MainViewModel = viewModel()
                val state by viewModel.uiState.collectAsStateWithLifecycle()
                val open: (String) -> Unit = { path -> startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(viewModel.siteUrl(path)))) }

                Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
                    ShopScreen(
                        state = state,
                        onConnect = { viewModel.connect(this) },
                        onSignIn = { viewModel.signIn(this) },
                        onRefresh = { viewModel.refreshShop() },
                        onDemoShop = { viewModel.loadDemoShop() },
                        demoOwner = viewModel.demoOwner,
                        onOpen = open,
                        onDisconnect = { viewModel.disconnect() },
                        modifier = Modifier.padding(innerPadding),
                    )
                }
                SeekerConnectDialogs(viewModel.dialogs)
            }
        }
    }
}

private fun short(address: String) = "${address.take(4)}…${address.takeLast(4)}"

private fun amount(base: Long, decimals: Int): String {
    var div = 1.0
    repeat(decimals) { div *= 10 }
    return String.format(Locale.ROOT, "%.2f", base / div)
}

@Composable
fun ShopScreen(
    state: WalletUiState,
    onConnect: () -> Unit,
    onSignIn: () -> Unit,
    onRefresh: () -> Unit,
    onOpen: (String) -> Unit,
    onDisconnect: () -> Unit,
    modifier: Modifier = Modifier,
    onDemoShop: () -> Unit = {},
    demoOwner: String = "",
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(stringResource(R.string.title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.tagline), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Text(stringResource(R.string.intro), style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)

        val address = state.address
        if (address == null) {
            SeekerConnectButton(onClick = onConnect, enabled = !state.isLoading)
            Text(stringResource(R.string.connect_note), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
        } else {
            Text(stringResource(R.string.connected, short(address)), style = MaterialTheme.typography.bodyLarge)
            if (state.signedInAs == null) {
                Button(onClick = onSignIn, enabled = !state.isLoading) { Text(stringResource(R.string.sign_in)) }
                Text(stringResource(R.string.sign_in_note), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            } else {
                Text(stringResource(R.string.signed_in, short(state.signedInAs)), style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            }
            state.shop?.let { ShopCard(it, address, onRefresh, onOpen, state.isLoading, R.string.shop_heading) }
            OutlinedButton(onClick = onDisconnect, enabled = !state.isLoading) { Text(stringResource(R.string.disconnect)) }
        }
        if (state.demoShop == null) {
            OutlinedButton(onClick = onDemoShop, enabled = !state.isLoading) { Text(stringResource(R.string.demo_shop)) }
        } else {
            ShopCard(state.demoShop, demoOwner, onDemoShop, onOpen, state.isLoading, R.string.demo_shop_heading)
            Text(stringResource(R.string.demo_shop_note), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
        }
        if (state.isLoading) CircularProgressIndicator()
        state.message?.let { Text(it, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center) }
        TextButton(onClick = { onOpen("/demo") }) { Text(stringResource(R.string.open_demo)) }
    }
}

@Composable
private fun ShopCard(shop: ShopBoard, owner: String, onRefresh: () -> Unit, onOpen: (String) -> Unit, busy: Boolean, heading: Int) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(stringResource(heading), style = MaterialTheme.typography.titleMedium)
            if (!shop.hasShop) {
                Text(stringResource(R.string.no_shop), style = MaterialTheme.typography.bodyMedium)
                return@Column
            }
            Text(stringResource(if (shop.dormant) R.string.shop_dormant else R.string.shop_active), style = MaterialTheme.typography.bodyMedium)
            Text(stringResource(R.string.reserve_locked, amount(shop.lockedBase, shop.decimals)))
            Text(stringResource(R.string.reserve_free, amount(shop.freeBase, shop.decimals)))
            Text(stringResource(R.string.live_warranties, shop.activeWarranties))
            Text(stringResource(R.string.open_claims, shop.openClaims))
            val now = if (shop.chainNow > 0) shop.chainNow * 1000 else System.currentTimeMillis()
            Text(stringResource(R.string.last_check_in, DateUtils.getRelativeTimeSpanString(shop.lastSeen * 1000, now, DateUtils.MINUTE_IN_MILLIS).toString()))
            if (!shop.dormant) Text(stringResource(R.string.silent_at, DateUtils.getRelativeTimeSpanString(shop.silentAt * 1000, now, DateUtils.MINUTE_IN_MILLIS).toString()))
            TextButton(onClick = { onOpen("/kedai/$owner") }) { Text(stringResource(R.string.open_shop_page)) }
            TextButton(onClick = onRefresh, enabled = !busy) { Text(stringResource(R.string.refresh)) }
        }
    }
}

@Preview(showBackground = true)
@Composable
fun ShopScreenDisconnectedPreview() {
    KekalSeekerTheme {
        ShopScreen(state = WalletUiState(), onConnect = {}, onSignIn = {}, onRefresh = {}, onOpen = {}, onDisconnect = {})
    }
}
