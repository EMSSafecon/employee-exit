package in.safeconlifesciences.exitform;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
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
    ValueCallback<Uri[]> picking;
    Uri photo;
    static volatile boolean visible;
    volatile boolean openAlerts; // opened by tapping a notification
    final ExecutorService pool = Executors.newFixedThreadPool(2);

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        openAlerts = state == null && getIntent().getBooleanExtra("alerts", false);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b4632);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params) {
                return pickFile(result, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            }
        });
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

    /** Camera, gallery or PDF. */
    boolean pickFile(ValueCallback<Uri[]> result, boolean many) {
        finishPick(null);
        picking = result;
        Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"image/*", "application/pdf"})
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
        Intent chooser = Intent.createChooser(pick, "Attach photo or PDF");
        if (Build.VERSION.SDK_INT >= 29) {
            // From Android 10 a photo can be saved to the gallery without any permission
            try {
                ContentValues info = new ContentValues();
                info.put(MediaStore.Images.Media.DISPLAY_NAME, "exit-" + System.currentTimeMillis() + ".jpg");
                info.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, info);
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                camera.setClipData(ClipData.newRawUri("photo", photo));
                if (photo != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
            } catch (RuntimeException e) {
                photo = null;
            }
        }
        try {
            startActivityForResult(chooser, 7);
        } catch (RuntimeException e) {
            finishPick(null);
        }
        return true;
    }

    @Override
    protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        if (request != 7) return;
        Uri[] found = null;
        if (code == RESULT_OK) {
            ClipData clip = data == null ? null : data.getClipData();
            if (data != null && data.getData() != null) {
                found = new Uri[] {data.getData()};
            } else if (clip != null && clip.getItemCount() > 0) {
                found = new Uri[clip.getItemCount()];
                for (int i = 0; i < found.length; i++) found[i] = clip.getItemAt(i).getUri();
            } else if (photo != null) {
                found = new Uri[] {photo};
                photo = null; // keep it
            }
        }
        finishPick(found);
    }

    void finishPick(Uri[] found) {
        if (photo != null) {
            try {
                getContentResolver().delete(photo, null, null); // camera not used: remove the empty entry
            } catch (RuntimeException e) {
                // nothing to clean
            }
            photo = null;
        }
        if (picking != null) picking.onReceiveValue(found);
        picking = null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("alerts", false)) openAlerts = true;
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        AlertJob.clear(this);
        web.onResume();
        web.evaluateJavascript("window.appResume && appResume()", null);
        Updater.check(this, false);
    }

    @Override
    protected void onPause() {
        visible = false;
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

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("app", MODE_PRIVATE);
    }

    static String serverUrl(Context c) {
        String built = c.getString(R.string.server_url).trim();
        return built.isEmpty() ? prefs(c).getString("url", "") : built;
    }

    class Bridge {
        @JavascriptInterface
        public boolean hasUrl() {
            return !serverUrl(MainActivity.this).isEmpty();
        }

        @JavascriptInterface
        public void setUrl(String url) {
            prefs(MainActivity.this).edit().putString("url", url).apply();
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

        /** Admin login: token starts the phone notifications, empty stops them. */
        @JavascriptInterface
        public void setAdmin(final String token) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    AlertJob.set(MainActivity.this, token == null ? "" : token);
                    if (token != null && !token.isEmpty() && Build.VERSION.SDK_INT >= 33
                            && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 9);
                    }
                }
            });
        }

        /** True once after a notification was tapped. */
        @JavascriptInterface
        public boolean takeOpen() {
            boolean was = openAlerts;
            openAlerts = false;
            return was;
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
            final String url = serverUrl(MainActivity.this);
            pool.execute(new Runnable() {
                @Override
                public void run() {
                    reply(id, Api.post(url, body));
                }
            });
        }
    }
}
