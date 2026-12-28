package app.road40

import android.os.Bundle
import android.webkit.*
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.lifecycleScope
import androidx.webkit.*
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.*

class Privacy : ComponentActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(TextView(this).apply {
            setPadding(60,120,60,60)
            text = "Road to 40 reads MacroFactor nutrition and weight when you request a preview. Only approved totals are saved on this device. No uploads. Revoke access in Health Connect. Clearing app storage removes your local journal."
        })
    }
}

class Main : ComponentActivity() {
    private val origin = "https://appassets.androidplatform.net"
    private val permissions = setOf(HealthPermission.getReadPermission(NutritionRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class))
    private var pending: JavaScriptReplyProxy? = null
    private val request = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        if (it.containsAll(permissions)) read(false) else finishRead("Allow nutrition and weight to preview both.")
    }

    private fun finishRead(error: String?, result: JSONObject = JSONObject()) {
        if (error != null) result.put("error", error)
        pending?.postMessage(result.toString())
        pending = null
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/weight_cut_dashboard/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val view = WebView(this)
        setContentView(view)
        view.setOnApplyWindowInsetsListener { v, inset ->
            v.setPadding(inset.systemWindowInsetLeft, inset.systemWindowInsetTop,
                inset.systemWindowInsetRight, inset.systemWindowInsetBottom)
            inset
        }
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) =
                loader.shouldInterceptRequest(r.url) ?: WebResourceResponse("text/plain", "UTF-8", null)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(view, "RoadHealth", setOf(origin)) { _, msg, _, main, reply ->
                if (main && msg.data == "preview" && pending == null) {
                    pending = reply
                    read(true)
                }
            }
        }
        view.loadUrl("$origin/weight_cut_dashboard/index.html")
    }

    private fun read(prompt: Boolean) {
        lifecycleScope.launch {
            try {
                if (HealthConnectClient.getSdkStatus(this@Main) != HealthConnectClient.SDK_AVAILABLE) {
                    finishRead("Install or update Health Connect first.")
                    return@launch
                }
                val client = HealthConnectClient.getOrCreate(this@Main)
                if (!client.permissionController.getGrantedPermissions().containsAll(permissions)) {
                    if (prompt) request.launch(permissions) else finishRead("Access unavailable.")
                    return@launch
                }
                val now = ZonedDateTime.now(ZoneId.of("America/Chicago"))
                val day = if (now.hour < 4) now.toLocalDate().minusDays(1) else now.toLocalDate()
                val start = day.atTime(4,0).atZone(now.zone).toInstant()
                val source = setOf(DataOrigin("com.sbs.diet"))
                val range = TimeRangeFilter.between(start, now.toInstant())
                val entries = mutableMapOf<String, NutritionRecord>()
                var token: String? = null
                do {
                    val page = client.readRecords(ReadRecordsRequest(NutritionRecord::class,
                        range, dataOriginFilter = source, pageToken = token))
                    page.records.filter { it.startTime >= start && it.startTime < now.toInstant() }
                        .forEach { entries[it.metadata.id] = it }
                    token = page.pageToken
                } while (token != null)
                val weight = client.readRecords(ReadRecordsRequest(WeightRecord::class, range,
                    dataOriginFilter = source, ascendingOrder = false, pageSize = 1)).records.firstOrNull()
                val foods = entries.values
                val out = JSONObject().put("date", day.toString()).put("count", foods.size)
                if (foods.isNotEmpty() && foods.all { it.energy != null && it.protein != null }) {
                    out.put("kcal", foods.sumOf { it.energy!!.inKilocalories })
                    out.put("protein", foods.sumOf { it.protein!!.inGrams })
                }
                weight?.let { out.put("weight", it.weight.inPounds) }
                finishRead(null, out)
            } catch (_: Exception) {
                finishRead("Unable to read Health Connect. Check permissions and retry.")
            }
        }
    }
}
