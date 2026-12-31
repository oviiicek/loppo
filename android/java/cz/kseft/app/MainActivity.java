package cz.kseft.app;

import android.app.Activity;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.Collections;
import java.util.Map;

/**
 * The whole game is assets/index.html. This gives it a full screen of its own, hands it its
 * recordings and opens it again when Android has taken it away.
 */
public class MainActivity extends Activity {
  /** back button: leave the pause screen, open it, or (from the title screen) quit */
  private static final String BACK =
      "(function(){var k=window.kseft;if(!k||k.state==='menu')return 'exit';"
          + "if(k.state==='play')k.pause();else k.resume();return 'ok'})()";
  /** the folder assets/ under an address the page can fetch from; it is nowhere on the internet */
  private static final String FILES = "https://appassets.androidplatform.net/";
  private static final long SECOND = 1000;

  /** null when it was lost in the background and the player is not back yet */
  private WebView web;
  private long opened;
  private boolean visible;
  /** null when they could not be had; the game plays without either */
  private Updates updates;
  private Progress progress;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setVolumeControlStream(AudioManager.STREAM_MUSIC);
    try {
      updates = new Updates(this);
    } catch (Throwable e) {
      updates = null;
    }
    try {
      progress = new Progress(this);
    } catch (Throwable e) {
      progress = null;
    }
    open();
  }

  // ---------- the page ----------

  /** the game comes up in its menu, where the player can go on from what was saved */
  private void open() {
    opened = SystemClock.elapsedRealtime();
    web = new WebView(this);
    web.setBackgroundColor(0xff15131a);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setUseWideViewPort(true);
    settings.setLoadWithOverviewMode(true);
    settings.setSupportZoom(false);
    settings.setTextZoom(100);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.setHapticFeedbackEnabled(false);
    web.setOnLongClickListener(
        new View.OnLongClickListener() {
          @Override
          public boolean onLongClick(View v) {
            return true;
          }
        });
    web.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if ("file".equals(url.getScheme())) return false;
            try {
              startActivity(new Intent(Intent.ACTION_VIEW, url));
            } catch (Throwable e) {
              // no browser, no internet page
            }
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(
              WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            return url.toString().startsWith(FILES) ? recording(url) : null;
          }

          /** (from Android 8 on; before that the page runs inside the app and takes it along) */
          @Override
          public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            return survive();
          }
        });
    setContentView(web);
    if (updates != null) lend(updates.page, "kseftApp");
    if (progress != null) lend(progress, "kseftProgress");
    web.loadUrl("file:///android_asset/index.html");
  }

  private void lend(Object ours, String name) {
    try {
      web.addJavascriptInterface(ours, name);
    } catch (Throwable e) {
      // the page looks first whether it is there
    }
  }

  private void close() {
    if (web == null) return;
    ViewGroup screen = (ViewGroup) web.getParent();
    if (screen != null) screen.removeView(web);
    web.destroy();
    web = null;
  }

  /** the page has crashed, or Android needed its memory; false means the app ends, too */
  private boolean survive() {
    // gone as soon as it came: the next one would be no better off, and so round and round
    if (SystemClock.elapsedRealtime() - opened < 20 * SECOND) return false;
    close();
    if (visible) open(); // (in the background it would only take up memory, so see onResume)
    return true;
  }

  /** (not on the main thread) */
  private WebResourceResponse recording(Uri url) {
    // the page comes from file://, so this is a foreign address, which has to let it read
    Map<String, String> anybody = Collections.singletonMap("Access-Control-Allow-Origin", "*");
    try {
      InputStream found = getAssets().open(url.getPath().substring(1));
      return new WebResourceResponse("audio/mpeg", null, 200, "OK", anybody, found);
    } catch (Throwable e) {
      InputStream nothing = new ByteArrayInputStream(new byte[0]);
      return new WebResourceResponse("audio/mpeg", null, 404, "Not Found", anybody, nothing);
    }
  }

  // ---------- the life of the activity ----------

  @Override
  public void onBackPressed() {
    if (web == null) {
      finish();
      return;
    }
    web.evaluateJavascript(
        BACK,
        new ValueCallback<String>() {
          @Override
          public void onReceiveValue(String value) {
            if (value == null || !value.contains("ok")) finish();
          }
        });
  }

  @Override
  protected void onPause() {
    visible = false;
    if (web != null) {
      web.evaluateJavascript("window.kseft&&window.kseft.pause()", null);
      web.onPause();
    }
    if (updates != null) updates.pause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    visible = true;
    if (web == null) open();
    web.onResume();
    immersive();
    if (updates != null) updates.resume();
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused) immersive();
  }

  @Override
  protected void onDestroy() {
    if (updates != null) updates.destroy();
    close();
    super.onDestroy();
  }

  private void immersive() {
    getWindow()
        .getDecorView()
        .setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
  }
}
