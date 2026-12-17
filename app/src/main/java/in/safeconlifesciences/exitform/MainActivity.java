package in.safeconlifesciences.exitform;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends Activity {
    WebView web;
    final ExecutorService pool = Executors.newFixedThreadPool(2);

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b4632);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return true; // only the bundled page may ever load
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.appResume && appResume()", null);
        Updater.check(this, false);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? appBack() : false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override
    protected void onDestroy() {
        pool.shutdown();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    void reply(final int id, final String json) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript("__reply(" + id + "," + JSONObject.quote(json) + ")", null);
            }
        });
    }

    SharedPreferences prefs() {
        return getSharedPreferences("app", MODE_PRIVATE);
    }

    String serverUrl() {
        String built = getString(R.string.server_url).trim();
        return built.isEmpty() ? prefs().getString("url", "") : built;
    }

    class Bridge {
        @JavascriptInterface
        public boolean hasUrl() {
            return !serverUrl().isEmpty();
        }

        @JavascriptInterface
        public void setUrl(String url) {
            prefs().edit().putString("url", url).apply();
        }

        @JavascriptInterface
        public String version() {
            return String.valueOf(Updater.installed(MainActivity.this));
        }

        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Updater.check(MainActivity.this, true);
                }
            });
        }

        @JavascriptInterface
        public void haptic() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (web != null) web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                }
            });
        }

        @JavascriptInterface
        public void call(final int id, final String body) {
            final String url = serverUrl();
            pool.execute(new Runnable() {
                @Override
                public void run() {
                    reply(id, Api.post(url, body));
                }
            });
        }
    }
}
