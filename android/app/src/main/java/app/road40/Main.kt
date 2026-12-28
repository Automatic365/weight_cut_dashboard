package app.road40

import android.os.Bundle
import android.net.Uri
import android.widget.FrameLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.*
import org.json.JSONArray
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

// MacroFactor can timestamp a date-only weigh-in at midnight. Food still rolls over at 4 AM.
internal fun weightWindow(date: LocalDate, now: ZonedDateTime): Pair<Instant, Instant> =
    date.atStartOfDay(now.zone).toInstant() to
        minOf(now.toInstant(), date.plusDays(1).atStartOfDay(now.zone).toInstant())

class Privacy : ComponentActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(TextView(this).apply {
            setPadding(60,120,60,60)
            text = "Road to 40 reads MacroFactor nutrition and weight during preview or an enabled foreground refresh. Backups go only to the location you choose. No uploads. Revoke access in Health Connect. Clearing app storage removes your local journal."
        })
    }
}

class Main : ComponentActivity() {
    private val origin = "https://appassets.androidplatform.net"
    private val nutrition = HealthPermission.getReadPermission(NutritionRecord::class)
    private val weight = HealthPermission.getReadPermission(WeightRecord::class)
    private var pending: JavaScriptReplyProxy? = null
    private var task: Job? = null
    private lateinit var view: WebView
    private var fileReply: JavaScriptReplyProxy? = null
    private var exportText: String? = null
    private val create = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { transfer(it, true) }
    private val open = registerForActivityResult(ActivityResultContracts.OpenDocument()) { transfer(it, false) }

    private fun transfer(uri: Uri?, writing: Boolean) {
        val reply = fileReply ?: return
        lifecycleScope.launch {
            val result = JSONObject()
            try {
                if (uri == null) result.put("cancel", true)
                else withContext(Dispatchers.IO) {
                    if (writing) {
                        val bytes = requireNotNull(exportText).toByteArray()
                        requireNotNull(contentResolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
                        result.put("saved", true)
                    } else {
                        val text = requireNotNull(contentResolver.openInputStream(uri)).bufferedReader().use { reader ->
                            val out = StringBuilder()
                            val buf = CharArray(8192)
                            while (true) {
                                val n = reader.read(buf)
                                if (n < 0) break
                                require(out.length + n <= 8000000)
                                out.append(buf, 0, n)
                            }
                            out.toString()
                        }
                        result.put("text", text)
                    }
                }
            } catch (_: Exception) { result.put("error", "File operation failed. Check file size and access.") }
            fileReply = null
            exportText = null
            reply.postMessage(result.toString())
        }
    }

    private val request = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        if (pending != null) read(false)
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
        view = WebView(this)
        val frame = FrameLayout(this)
        frame.addView(view)
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(frame)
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
                if (main && msg.data in listOf("preview", "refresh")) {
                    if (pending == null) {
                        pending = reply
                        read(msg.data == "preview")
                    }
                }
            }
            WebViewCompat.addWebMessageListener(view, "RoadFiles", setOf(origin)) { _, msg, _, main, reply ->
                if (main && fileReply == null) {
                    fileReply = reply
                    try {
                        val body = JSONObject(msg.data ?: "{}")
                        if (body.has("text")) {
                            exportText = body.getString("text")
                            require(exportText!!.length <= 8000000)
                            create.launch("road40-" + LocalDate.now() + ".json")
                        } else open.launch(arrayOf("application/json", "text/plain", "application/octet-stream"))
                    } catch (_: Exception) {
                        fileReply = null
                        exportText = null
                        reply.postMessage(JSONObject().put("error", "Cannot open file picker or file too large.").toString())
                    }
                }
            }
        }
        view.loadUrl("$origin/weight_cut_dashboard/index.html")
    }

    override fun onResume() {
        super.onResume()
        if (::view.isInitialized && pending == null && fileReply == null)
            view.evaluateJavascript("window.dispatchEvent(new Event('roadResume'))", null)
    }

    private fun read(prompt: Boolean) {
        task = lifecycleScope.launch {
            try {
                withTimeout(15000) {
                    check(HealthConnectClient.getSdkStatus(this@Main) == HealthConnectClient.SDK_AVAILABLE)
                    val client = HealthConnectClient.getOrCreate(this@Main)
                    val allowed = client.permissionController.getGrantedPermissions()
                    if (nutrition !in allowed) {
                        if (prompt) request.launch(setOf(nutrition, weight))
                        else finishRead("Nutrition access needed. Tap Preview MacroFactor.")
                        return@withTimeout
                    }
                    val now = ZonedDateTime.now(ZoneId.of("America/Chicago"))
                    val day = if (now.hour < 4) now.toLocalDate().minusDays(1) else now.toLocalDate()
                    val days = JSONArray()
                    for (date in listOf(day, day.minusDays(1))) {
                        val start = date.atTime(4,0).atZone(now.zone).toInstant()
                        val end = minOf(now.toInstant(), date.plusDays(1).atTime(4,0).atZone(now.zone).toInstant())
                        if (start >= end) continue
                        days.put(snapshot(client, date, TimeRangeFilter.between(start,end), start, end, if (weight in allowed) weightWindow(date, now) else null))
                    }
                    finishRead(null, JSONObject().put("days", days).put("weightAllowed", weight in allowed))
                }
            } catch (_: Exception) {
                finishRead("Health Connect unavailable. Saved values kept. Try again.")
            }
        }
    }

    private suspend fun snapshot(client: HealthConnectClient, day: LocalDate, range: TimeRangeFilter,
        start: Instant, end: Instant, weightTimes: Pair<Instant, Instant>?): JSONObject {
        val source = setOf(DataOrigin("com.sbs.diet"))
        val entries = mutableMapOf<String, NutritionRecord>()
        var token: String? = null
        do {
            val page = client.readRecords(ReadRecordsRequest(NutritionRecord::class,
                range, dataOriginFilter = source, pageToken = token))
            page.records.filter { it.startTime >= start && it.startTime < end }
                .forEach { entries[it.metadata.id] = it }
            token = page.pageToken
        } while (token != null)
        val weight = weightTimes?.let { (from, until) ->
            client.readRecords(ReadRecordsRequest(WeightRecord::class, TimeRangeFilter.between(from, until),
            dataOriginFilter = source, ascendingOrder = false, pageSize = 1)).records.firstOrNull()
        }
        val foods = entries.values
        val out = JSONObject().put("date", day.toString()).put("count", foods.size)
        if (foods.isNotEmpty() && foods.all { it.energy != null }) {
            out.put("kcal", foods.sumOf { it.energy!!.inKilocalories })
            if (foods.all { it.protein != null }) out.put("protein", foods.sumOf { it.protein!!.inGrams })
        }
        weight?.let { out.put("weight", it.weight.inPounds) }
        return out
    }
}
