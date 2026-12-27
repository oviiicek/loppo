package cz.kseft.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Finds out that a newer build of the game is out and, once the player says so, downloads it and
 * has it installed over this one. The game needs none of it: the work runs in threads of its own,
 * what goes wrong there ends there, and there is always the old way, the APK in a browser.
 *
 * <p>none -> ready -> (permit ->) loading -> installing -> the app is replaced, or ready when the
 * player changed his mind, or failed. The page asks for state() itself, nothing here calls into it.
 */
public final class Updates {
  private static final String REPO = "https://api.github.com/repos/oviiicek/loppo/";
  /** the last build that went well; its number is the versionCode of the APK it made */
  private static final String BUILD =
      REPO + "actions/workflows/kseft-apk.yml/runs?branch=kseft&status=success&per_page=1";
  private static final String RELEASE = REPO + "releases/tags/kseft";
  private static final String APK =
      "https://github.com/oviiicek/loppo/releases/download/kseft/kseft.apk";
  private static final long SECOND = 1000, MINUTE = 60 * SECOND;

  /** what the page knows as window.kseftApp */
  final Page page = new Page();

  private final Activity activity;
  private String state = "none";
  private String news = "";
  private int latest, percent, told;
  private long size;
  /** when the page last asked during "installing" */
  private long toldAt;

  private volatile boolean visible, closed;
  /** when GitHub may be asked again, when the installer was last heard of */
  private volatile long askAgain, heard;
  private volatile BroadcastReceiver answers;
  /** what the system wants to ask the player as soon as the app is on the screen */
  private Intent question;
  /** the player has seen the question; before Android 14 a tap next to it is a no that nobody reports */
  private volatile boolean asked;

  Updates(Activity activity) {
    this.activity = activity;
  }

  /** Only these four can be called from the page. */
  public final class Page {
    @JavascriptInterface
    public int version() {
      try {
        return installed();
      } catch (Throwable e) {
        return 0;
      }
    }

    @JavascriptInterface
    public String state() {
      try {
        return describe();
      } catch (Throwable e) {
        return "{}";
      }
    }

    @JavascriptInterface
    public void update() {
      if (!begin()) return;
      try {
        new Work() {
          @Override
          void work() {
            install();
          }
        }.start();
      } catch (Throwable e) {
        become("failed");
      }
    }

    @JavascriptInterface
    public void browser() {
      show(new Intent(Intent.ACTION_VIEW, Uri.parse(APK)));
    }
  }

  // ---------- the life of the activity, on the main thread ----------

  /** on the screen, for the first time or again */
  void resume() {
    try {
      long now = SystemClock.elapsedRealtime();
      visible = true;
      heard = now;
      askPlayer();
      if (is("permit")) {
        new Work() {
          @Override
          void work() {
            if (allowed() && begin()) install();
          }
        }.start();
      } else if (now >= askAgain) {
        askAgain = now + MINUTE; // (half an hour once GitHub has answered, see open)
        new Work() {
          @Override
          void work() {
            check();
          }
        }.start();
      }
    } catch (Throwable e) {
      // the game goes on
    }
  }

  void pause() {
    visible = false;
  }

  /** whoever works in the background finds out and leaves nothing behind */
  void destroy() {
    closed = true;
    visible = false;
    hangUp();
  }

  // ---------- what the page is told ----------

  private synchronized String describe() throws JSONException {
    if (state.equals("installing")) {
      long now = SystemClock.elapsedRealtime();
      // only questions in a row count: who went to play in between has to get time to read again
      if (now - toldAt > 3 * SECOND) told = 0;
      toldAt = now;
      told++;
      // some phones have an installer of their own that never answers
      if (now - heard > (asked ? 20 * SECOND : 2 * MINUTE)) state = asked ? "ready" : "failed";
    }
    return new JSONObject()
        .put("state", state)
        .put("version", latest)
        .put("news", news)
        .put("percent", percent)
        .put("size", size)
        .toString();
  }

  private synchronized boolean is(String what) {
    return state.equals(what);
  }

  private synchronized void become(String what) {
    state = what;
  }

  private synchronized int told() {
    return told;
  }

  /** of two taps only the first gets through */
  private synchronized boolean begin() {
    if (state.equals("none") || state.equals("loading") || state.equals("installing")) return false;
    state = "loading";
    percent = 0;
    return true;
  }

  // ---------- in the background ----------

  /** a thread that takes its troubles with it; one left to itself would take the whole app */
  private abstract static class Work extends Thread {
    abstract void work();

    @Override
    public final void run() {
      try {
        work();
      } catch (Throwable e) {
        // the game goes on
      }
    }
  }

  private void check() {
    try {
      SystemClock.sleep(3 * SECOND);
      if (closed) return;
      JSONObject build = ask(BUILD).getJSONArray("workflow_runs").getJSONObject(0);
      int number = build.getInt("run_number");
      boolean newer = number > installed();
      long bytes = newer ? sizeInAdvance() : 0;
      synchronized (this) {
        if (state.equals("permit") || state.equals("loading") || state.equals("installing")) return;
        state = newer ? "ready" : "none";
        latest = number;
        news = build.optString("display_title");
        size = bytes;
      }
      // Android 11 ends the app the moment the player permits it to install: carry on for him
      long ago = System.currentTimeMillis() - memory().getLong("permit", 0);
      if (newer && ago < 10 * MINUTE && allowed() && begin()) install();
    } catch (Throwable e) {
      // no internet or no answer: nobody needs to know
    }
  }

  /** nice to know before the tap, but no reason to hide the offer */
  private long sizeInAdvance() {
    try {
      return apk().getLong("size");
    } catch (Throwable e) {
      return 0;
    }
  }

  private void install() {
    PackageInstaller.Session session = null;
    try {
      if (!allowed()) {
        become("permit");
        memory().edit().putLong("permit", System.currentTimeMillis()).commit();
        Uri us = Uri.parse("package:" + activity.getPackageName());
        show(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, us));
        return;
      }
      memory().edit().remove("permit").commit();
      hangUp(); // an earlier try has nothing more to say

      JSONObject apk = apk();
      long bytes = apk.getLong("size");
      synchronized (this) {
        size = bytes;
      }
      session = newSession(bytes);
      download(session, bytes, apk.getString("digest"));

      // Installing ends the app, on newer phones without a word. So never in the middle of a game,
      // and not before the player could read about it: the page asks once a second and only while
      // the menu is on the screen.
      synchronized (this) {
        heard = SystemClock.elapsedRealtime();
        asked = false;
        state = "installing";
        told = 0;
      }
      do {
        heard = SystemClock.elapsedRealtime();
        SystemClock.sleep(SECOND / 2);
      } while (!closed && told() < 4);
      if (closed) throw new IOException("the app was closed");
      session.commit(answerTo().getIntentSender());
    } catch (Throwable e) {
      become("failed");
      try {
        if (session != null) session.abandon();
      } catch (Throwable gone) {
        // then there is nothing to throw away
      }
    } finally {
      try {
        if (session != null) session.close();
      } catch (Throwable e) {
        // it is closed
      }
    }
  }

  private PackageInstaller.Session newSession(long bytes) throws IOException {
    PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
    try {
      // what is left of a download during which the app was closed
      for (PackageInstaller.SessionInfo old : installer.getMySessions()) {
        installer.abandonSession(old.getSessionId());
      }
    } catch (Throwable e) {
      // the system clears them away in a few days
    }
    PackageInstaller.SessionParams params =
        new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
    params.setAppPackageName(activity.getPackageName());
    params.setSize(bytes);
    if (Build.VERSION.SDK_INT >= 31) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
    }
    return installer.openSession(installer.createSession(params));
  }

  /** straight into the session; what is not exactly the file GitHub has does not get through */
  private void download(PackageInstaller.Session session, long bytes, String digest)
      throws Exception {
    MessageDigest sum = MessageDigest.getInstance("SHA-256");
    byte[] part = new byte[65536];
    long done = 0;
    try (OutputStream out = session.openWrite("kseft.apk", 0, bytes)) {
      for (int tries = 0; done < bytes; tries++) {
        if (closed || tries > 5) throw new IOException("closed, or no connection");
        boolean writing = false;
        try (InputStream in = open(APK, done)) {
          for (int n; !closed && done < bytes && (n = in.read(part)) > 0; done += n) {
            writing = true;
            out.write(part, 0, n);
            writing = false;
            sum.update(part, 0, n);
            synchronized (this) {
              percent = (int) (done * 100 / bytes);
            }
          }
        } catch (IOException e) {
          if (writing) throw e; // the phone is full
          // a phone loses its connection all the time, and an app that nobody looks at always:
          // go on from the same place once the player is back
          do {
            SystemClock.sleep(2 * SECOND);
          } while (!visible && !closed);
        }
      }
      session.fsync(out);
    }
    StringBuilder name = new StringBuilder("sha256:");
    for (byte b : sum.digest()) name.append(String.format("%02x", b));
    if (done != bytes || !name.toString().equals(digest)) {
      throw new IOException("not the file GitHub has");
    }
  }

  private JSONObject apk() throws Exception {
    JSONArray assets = ask(RELEASE).getJSONArray("assets");
    for (int i = 0; i < assets.length(); i++) {
      JSONObject asset = assets.getJSONObject(i);
      if (asset.getString("name").equals("kseft.apk")) return asset;
    }
    throw new IOException("no kseft.apk there");
  }

  private JSONObject ask(String address) throws Exception {
    try (InputStream in = open(address, 0)) {
      ByteArrayOutputStream all = new ByteArrayOutputStream();
      byte[] part = new byte[8192];
      for (int n; (n = in.read(part)) > 0; ) all.write(part, 0, n);
      return new JSONObject(all.toString("UTF-8"));
    }
  }

  private InputStream open(String address, long from) throws IOException {
    HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
    connection.setConnectTimeout((int) (15 * SECOND));
    connection.setReadTimeout((int) (20 * SECOND));
    connection.setRequestProperty("User-Agent", "kseft-android");
    if (from > 0) connection.setRequestProperty("Range", "bytes=" + from + "-");
    int code = connection.getResponseCode();
    askAgain = SystemClock.elapsedRealtime() + 30 * MINUTE;
    if (code == (from > 0 ? 206 : 200)) return connection.getInputStream();
    connection.disconnect();
    throw new IOException("HTTP " + code);
  }

  // ---------- the system ----------

  private int installed() throws Exception {
    String us = activity.getPackageName();
    return activity.getPackageManager().getPackageInfo(us, 0).versionCode;
  }

  /** before Android 8 there is one switch for the whole phone and the installer asks for it */
  private boolean allowed() {
    return Build.VERSION.SDK_INT < 26 || activity.getPackageManager().canRequestPackageInstalls();
  }

  private SharedPreferences memory() {
    return activity.getSharedPreferences("updates", Context.MODE_PRIVATE);
  }

  /** where the installer reports to */
  private PendingIntent answerTo() {
    // nobody else knows the name, so nobody else can answer in its place
    String name = activity.getPackageName() + "." + UUID.randomUUID();
    BroadcastReceiver receiver =
        new BroadcastReceiver() {
          @Override
          public void onReceive(Context context, Intent answer) {
            try {
              hear(answer);
            } catch (Throwable e) {
              become("failed");
            }
          }
        };
    if (Build.VERSION.SDK_INT >= 33) {
      activity.registerReceiver(receiver, new IntentFilter(name), Context.RECEIVER_NOT_EXPORTED);
    } else {
      activity.registerReceiver(receiver, new IntentFilter(name));
    }
    answers = receiver;
    // (mutable, because the system writes the answer into it)
    int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
    Intent answer = new Intent(name).setPackage(activity.getPackageName());
    return PendingIntent.getBroadcast(activity, 0, answer, flags);
  }

  private void hangUp() {
    try {
      BroadcastReceiver receiver = answers;
      answers = null;
      if (receiver != null) activity.unregisterReceiver(receiver);
    } catch (Throwable e) {
      // nobody was listening
    }
  }

  /** on the main thread */
  private void hear(Intent answer) {
    int status =
        answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      asked = true;
      question = answer.getParcelableExtra(Intent.EXTRA_INTENT);
      if (question == null) become("failed");
      if (visible) askPlayer();
      return;
    }
    hangUp();
    // a scanner or Xiaomi that will not let it in reports the same number as a player who said no
    String why = String.valueOf(answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    boolean no = status == PackageInstaller.STATUS_FAILURE_ABORTED && why.contains("User rejected");
    become(status == PackageInstaller.STATUS_SUCCESS ? "none" : no ? "ready" : "failed");
  }

  private void askPlayer() {
    Intent now = question;
    question = null;
    if (now != null) show(now);
  }

  /** another screen of the phone; without it only the browser is left */
  private void show(final Intent screen) {
    try {
      activity.runOnUiThread(
          new Runnable() {
            @Override
            public void run() {
              try {
                if (!closed) activity.startActivity(screen);
              } catch (Throwable e) {
                become("failed");
              }
            }
          });
    } catch (Throwable e) {
      become("failed");
    }
  }
}
