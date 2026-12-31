package cz.kseft.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

/**
 * Remembers how far the player has got and how he likes the game set. The page could do it itself,
 * but what it writes gets to the disk seconds later, and whoever throws the app away before that
 * has lost it. The page knows this as window.kseftProgress (src/core/store.ts).
 */
public final class Progress {
  /** progress.xml, the only thing the phone backs up (res/xml) */
  private final SharedPreferences memory;

  Progress(Context context) {
    memory = context.getSharedPreferences("progress", Context.MODE_PRIVATE);
  }

  /** null for what was never saved; the page sees undefined */
  @JavascriptInterface
  public String load(String key) {
    return memory.getString(key, null);
  }

  /** the game stands still until this returns, so the disk has to wait */
  @JavascriptInterface
  public void save(String key, String text) {
    memory.edit().putString(key, text).apply();
  }
}
