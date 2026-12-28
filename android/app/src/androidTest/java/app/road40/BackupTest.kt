package app.road40

import android.app.Activity
import android.app.Instrumentation.ActivityResult
import android.content.*
import android.provider.MediaStore
import android.view.*
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.espresso.intent.Intents
import androidx.test.espresso.intent.matcher.IntentMatchers.hasAction
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.*
import org.junit.runner.RunWith
import java.util.concurrent.*

@RunWith(AndroidJUnit4::class)
class BackupTest {
    private fun find(v: View): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) find(v.getChildAt(i))?.let { return it }
        return null
    }
    @Test fun nativeRoundTrip() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val resolver = context.contentResolver
        val uri = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "road40-synthetic.json")
            put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
        }))
        Intents.init()
        try {
            // Stub only the external picker. Activity results, content streams, WebView and ledger are real.
            for (action in listOf(Intent.ACTION_CREATE_DOCUMENT, Intent.ACTION_OPEN_DOCUMENT))
                Intents.intending(hasAction(action)).respondWith(ActivityResult(Activity.RESULT_OK, Intent().setData(uri)))
            ActivityScenario.launch(Main::class.java).use { scenario ->
                fun js(code: String): String {
                    val result = CompletableFuture<String>()
                    scenario.onActivity { a ->
                        requireNotNull(find(a.window.decorView)).evaluateJavascript(code) { result.complete(it) }
                    }
                    return result.get(10, TimeUnit.SECONDS)
                }
                fun waitFor(condition: String) {
                    repeat(100) {
                        if (js("Boolean($condition)") == "true") return
                        Thread.sleep(150)
                    }
                    error(condition + " failed: " + js("document.body?.innerText"))
                }
                fun click(label: String) {
                    val selector = "Array.from(document.querySelectorAll('button,summary')).find(x=>x.textContent.trim()==='$label')"
                    waitFor(selector)
                    js("$selector.click()")
                }
                fun backups() {
                    click("Intel")
                    click("Backups and previous logs")
                }
                waitFor("document.querySelector('main') && window.RoadFiles")
                js("""localStorage.setItem('road40:v22:batch:fixture',JSON.stringify([{id:'synthetic',date:'2027-01-05',at:'2027-01-05T16:00:00Z',type:'total',source:'dashboard',confirmed:true,kcal:1500,protein:100}]))""")
                scenario.recreate()
                backups()
                click("Export private backup")
                waitFor("document.body.innerText.includes('Backup saved')")
                Assert.assertTrue(resolver.openInputStream(uri)!!.bufferedReader().use { it.readText() }.contains("synthetic"))
                js("localStorage.removeItem('road40:v22:batch:fixture')")
                scenario.recreate()
                backups()
                click("Restore backup")
                click("Merge 1 records")
                waitFor("document.body.innerText.includes('Backup merged locally')")
                waitFor("Object.values(localStorage).some(v=>v.includes('synthetic') && v.includes('1500'))")
            }
        } finally {
            Intents.release()
            resolver.delete(uri, null, null)
        }
    }
}
