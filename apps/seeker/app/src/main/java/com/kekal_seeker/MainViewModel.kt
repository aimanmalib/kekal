package com.kekal_seeker

import android.app.Application
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewModelScope
import com.solanamobile.seekerconnect.DappIdentity
import com.solanamobile.seekerconnect.SeekerConnect
import com.solanamobile.seekerconnect.SeekerConnectConfig
import com.solanamobile.seekerconnect.SeekerConnectException
import com.solanamobile.seekerconnect.android.MwaSeekerLink
import com.solanamobile.seekerconnect.android.SharedPreferencesAuthorizationCache
import com.solanamobile.seekerconnect.compose.SeekerConnectDialogState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

data class WalletUiState(
    val address: String? = null,
    val isLoading: Boolean = false,
    val message: String? = null,
    /** The wallet the Kekal server verified after the signed challenge, or null. */
    val signedInAs: String? = null,
    val shop: ShopBoard? = null,
    /** A real shop on devnet shown read-only, so the board can be seen without owning a shop. */
    val demoShop: ShopBoard? = null,
)

private const val SIGNATURE_BYTES = 64

class MainViewModel(application: Application) : AndroidViewModel(application) {

    val dialogs = SeekerConnectDialogState()

    private val res = application.resources
    private val site = res.getString(R.string.kekal_site_url)
    private val api = KekalApi(site, res.getString(R.string.kekal_user_agent))

    // The wallet shows this name, site and icon when the app asks to connect.
    private val seekerConnect = SeekerConnect(
        SeekerConnectConfig(
            identity = DappIdentity(res.getString(R.string.kekal_identity_name), site, res.getString(R.string.kekal_identity_icon)),
            chain = res.getString(R.string.kekal_chain),
        ),
        MwaSeekerLink(application),
        SharedPreferencesAuthorizationCache(application),
        dialogs,
    )

    private val _uiState = MutableStateFlow(WalletUiState())
    val uiState: StateFlow<WalletUiState> = _uiState.asStateFlow()

    init {
        seekerConnect.authorization
            .onEach { authorization ->
                val address = authorization?.accounts?.first()?.address
                _uiState.update { if (it.address == address) it else WalletUiState(address = address, isLoading = it.isLoading) }
            }
            .launchIn(viewModelScope)
        viewModelScope.launch { seekerConnect.restore() }
    }

    fun connect(host: ComponentActivity) = host.lifecycleScope.launch {
        perform { seekerConnect.connect(host); null }
    }

    /**
     * Wallet sign-in, the same one the website's shop board uses: the server issues a challenge naming its own domain and
     * this wallet, the wallet signs it through Mobile Wallet Adapter (Seeker Connect), and the server checks the signature.
     * Then the shop board of this wallet is read.
     */
    fun signIn(host: ComponentActivity) = host.lifecycleScope.launch {
        perform {
            val address = checkNotNull(_uiState.value.address)
            val challenge = withContext(Dispatchers.IO) { api.challenge(address, lang()) }
            val signed = seekerConnect.signMessages(host, listOf(address), listOf(challenge.message.encodeToByteArray())).single()
            // MWA returns the signed payload (message followed by the signature); keep the last 64 bytes either way.
            val signature = if (signed.size > SIGNATURE_BYTES) signed.copyOfRange(signed.size - SIGNATURE_BYTES, signed.size) else signed
            val who = withContext(Dispatchers.IO) { api.signIn(address, challenge.nonce, Base64.encodeToString(signature, Base64.NO_WRAP)) }
            val shop = withContext(Dispatchers.IO) { api.shop(address) }
            _uiState.update { it.copy(signedInAs = who, shop = shop) }
            null
        }
    }

    fun refreshShop() = viewModelScope.launch {
        perform {
            val address = checkNotNull(_uiState.value.address)
            val shop = withContext(Dispatchers.IO) { api.shop(address) }
            _uiState.update { it.copy(shop = shop) }
            null
        }
    }

    fun disconnect() = viewModelScope.launch {
        perform { seekerConnect.disconnect(); _uiState.update { WalletUiState() }; null }
    }

    fun loadDemoShop() = viewModelScope.launch {
        perform {
            val board = withContext(Dispatchers.IO) { api.shop(demoOwner) }
            _uiState.update { it.copy(demoShop = board) }
            null
        }
    }

    val demoOwner: String = res.getString(R.string.kekal_demo_shop_owner)

    fun siteUrl(path: String): String = site + path

    private fun lang(): String = if (Locale.getDefault().language == "ms") "ms" else "en"

    private suspend fun perform(action: suspend () -> String?) {
        _uiState.update { it.copy(isLoading = true, message = null) }
        try {
            val message = action()
            _uiState.update { it.copy(message = message) }
        } catch (e: SeekerConnectException) {
            _uiState.update { it.copy(message = res.getString(R.string.error_wallet, e.code.toString())) }
        } catch (e: ApiException) {
            _uiState.update { it.copy(message = res.getString(R.string.error_server, e.error)) }
        } catch (e: java.io.IOException) {
            _uiState.update { it.copy(message = res.getString(R.string.error_network)) }
        } finally {
            _uiState.update { it.copy(isLoading = false) }
        }
    }
}
