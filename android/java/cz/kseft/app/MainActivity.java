package cz.kseft.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** The whole game is assets/index.html; this only gives it a full screen of its own. */
public class MainActivity extends Activity {
  /** back button: leave the pause screen, open it, or (from the title screen) quit */
  private static final String BACK =
      "(function(){var k=window.kseft;if(!k||k.state==='menu')return 'exit';"
          + "if(k.state==='play')k.pause();else k.resume();return 'ok'})()";

  private WebView web;
  /** null when it could not be had; the game plays without it */
  private Updates updates;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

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
        });
    setContentView(web);
    try {
      updates = new Updates(this);
      web.addJavascriptInterface(updates.page, "kseftApp");
    } catch (Throwable e) {
      updates = null;
    }
    web.loadUrl("file:///android_asset/index.html");
  }

  @Override
  public void onBackPressed() {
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
    web.evaluateJavascript("window.kseft&&window.kseft.pause()", null);
    web.onPause();
    if (updates != null) updates.pause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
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
    web.destroy();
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
