package eat.tarte.muffin;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.UserAgentMetadata;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * 음악: 스포티파이 웹 플레이어(open.spotify.com)를 앱 안의 WebView 에서 돌린다.
 *
 *  - 숨김: 앱 화면 뒤(Z 아래)에 깔려 계속 재생된다. 웹뷰를 떼거나 GONE 으로 두지 않는다 (재생이 멈출 수 있어서).
 *  - 보임: 앱 위에 꽉 차게 (로그인 · 곡 고르기). 위쪽 막대의 '돌아가기'로 다시 숨긴다.
 *  - 스포티파이 앱으로 넘어가지 않게: http(s) 가 아닌 주소(spotify: · intent: · market: …)는 전부 막고,
 *    새 창은 만들지 않으며(같은 웹뷰에서 열림), 어떤 경우에도 다른 앱을 실행하지 않는다.
 *  - 재생 중에는 MusicService(미디어 알림 · 포그라운드 서비스)가 앱을 살려 두어 화면을 나가도 이어진다.
 */
@SuppressLint({ "SetJavaScriptEnabled" })
final class MusicPanel {

    interface Emitter {
        void emit(String event, JSObject data);
    }

    static final String HOME = "https://open.spotify.com/";
    private static final String PREFS = "musicpanel";
    private static final Set<String> SCRIPT_ORIGINS = new HashSet<>(
        Arrays.asList("https://open.spotify.com", "https://accounts.spotify.com", "https://www.spotify.com")
    );

    /** 알림 버튼 · 미디어 키에서 부르려고 */
    static MusicPanel instance;

    private final Activity act;
    private final Emitter out;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final float dp;
    private final String bridgeName;
    private final FrameLayout root;

    private LinearLayout box;
    private TextView hint;
    private WebView web;
    private boolean shown = false;

    // 페이지가 알려 준 상태
    private boolean ready = false;
    private Boolean loggedIn = null;
    private boolean playing = false;
    private String title = "";
    private String artist = "";
    private double vol = 0.7;

    MusicPanel(Activity act, Emitter out) {
        this.act = act;
        this.out = out;
        this.dp = act.getResources().getDisplayMetrics().density;
        this.root = act.findViewById(android.R.id.content);
        SharedPreferences prefs = act.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String b = prefs.getString("bridge", null);
        if (b == null) {
            b = "mxm" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            prefs.edit().putString("bridge", b).apply();
        }
        this.bridgeName = b;
        instance = this;
    }

    // ------------------------------------------------------------------ 만들기

    void start(double v) {
        vol = v;
        if (web != null) return;
        box = new LinearLayout(act);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(0xFF0E1822);
        box.setClickable(true);

        LinearLayout bar = new LinearLayout(act);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(px(6), 0, px(12), 0);
        bar.setBackgroundColor(0xFF15222F);

        TextView back = new TextView(act);
        back.setText("‹  MuffinX로 돌아가기");
        back.setTextColor(0xFFA6E43C);
        back.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        back.setTypeface(Typeface.DEFAULT_BOLD);
        back.setPadding(px(10), px(14), px(14), px(14));
        back.setOnClickListener(v1 -> hide());
        bar.addView(back, new LinearLayout.LayoutParams(-2, -2));

        hint = new TextView(act);
        hint.setTextColor(0xB3FFFFFF);
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        hint.setGravity(Gravity.END);
        hint.setSingleLine(false);
        hint.setMaxLines(2);
        bar.addView(hint, new LinearLayout.LayoutParams(0, -2, 1f));
        box.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        web = new WebView(act);
        setupWeb(web);
        box.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));

        ViewCompat.setOnApplyWindowInsetsListener(box, (v2, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v2.setPadding(i.left, i.top, i.right, Math.max(i.bottom, ime.bottom));
            return insets;
        });

        // 앱 화면 뒤에 깐다 (Z 가 낮으면 그리기 · 터치 모두 앱 아래)
        root.addView(box, new FrameLayout.LayoutParams(-1, -1));
        applyShown();
        ViewCompat.requestApplyInsets(box);
        web.loadUrl(HOME);
        emit(null);
    }

    private void setupWeb(WebView w) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // 새 창(로그인 팝업 등)은 만들지 않고 같은 웹뷰에서 연다
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // 스포티파이 웹 플레이어는 모바일 브라우저에선 '앱에서 열기'로 막는다 → 데스크톱 크롬처럼
        String base = s.getUserAgentString();
        String ver = "130.0.0.0";
        Matcher m = Pattern.compile("Chrome/([\\d.]+)").matcher(base);
        if (m.find()) ver = m.group(1);
        String major = ver.split("\\.")[0];
        s.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Safari/537.36");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            try {
                UserAgentMetadata md = new UserAgentMetadata.Builder()
                    .setPlatform("Windows")
                    .setPlatformVersion("10.0.0")
                    .setMobile(false)
                    .setModel("")
                    .setArchitecture("x86")
                    .setBitness(64)
                    .setFullVersion(ver)
                    .setBrandVersionList(
                        Arrays.asList(
                            new UserAgentMetadata.BrandVersion.Builder().setBrand("Chromium").setMajorVersion(major).setFullVersion(ver).build(),
                            new UserAgentMetadata.BrandVersion.Builder().setBrand("Google Chrome").setMajorVersion(major).setFullVersion(ver).build(),
                            new UserAgentMetadata.BrandVersion.Builder().setBrand("Not?A_Brand").setMajorVersion("99").setFullVersion("99.0.0.0").build()
                        )
                    )
                    .build();
                WebSettingsCompat.setUserAgentMetadata(s, md);
            } catch (Exception ignored) {}
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.setBackgroundColor(Color.BLACK);
        // 앱이 뒤로 가도 렌더러를 중요하게 유지 (재생 중 렌더러가 먼저 정리되지 않게)
        w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);

        String js = readScript();
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, bridgeName, SCRIPT_ORIGINS, this::onMessage);
        }
        boolean docStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (docStart) WebViewCompat.addDocumentStartJavaScript(w, js, SCRIPT_ORIGINS);

        w.setWebViewClient(
            new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                    return block(req.getUrl());
                }

                @SuppressWarnings("deprecation")
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    return block(Uri.parse(url));
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    if (!docStart && url != null && isSpotify(Uri.parse(url).getHost())) view.evaluateJavascript(js, null);
                    updateHint(url);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    updateHint(url);
                    // 소리 크기 다시 맞추기 (새 문서)
                    send("vol", String.valueOf(vol));
                    CookieManager.getInstance().flush();
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    ui.post(() -> recreate(view));
                    return true;
                }
            }
        );
        w.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onPermissionRequest(PermissionRequest request) {
                    // 스포티파이의 DRM(Widevine) 재생 허용만. 카메라 · 마이크 등은 거절
                    Uri o = request.getOrigin();
                    if (o != null && isSpotify(o.getHost()) && Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID)) {
                        request.grant(new String[] { PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID });
                    } else request.deny();
                }

                @Override
                public Bitmap getDefaultVideoPoster() {
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                }
            }
        );
        // 다운로드 · 외부 앱 열기 없음
        w.setDownloadListener((url, ua, cd, mime, len) -> {});
    }

    /** 앱 실행 링크 차단: 웹 주소만 이 웹뷰 안에서 연다. 그 밖(spotify: · intent: · market: …)은 전부 막는다 */
    private boolean block(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        if (scheme.equals("http") || scheme.equals("https")) return false;
        if (scheme.equals("about") || scheme.equals("data") || scheme.equals("blob") || scheme.equals("javascript")) return false;
        return true;
    }

    static boolean isSpotify(String host) {
        if (host == null) return false;
        host = host.toLowerCase(Locale.ROOT);
        return host.equals("spotify.com") || host.endsWith(".spotify.com");
    }

    private void recreate(WebView dead) {
        if (box == null || dead != web) return;
        box.removeView(dead);
        dead.destroy();
        ready = false;
        playing = false;
        web = new WebView(act);
        setupWeb(web);
        box.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
        web.loadUrl(HOME);
        MusicService.update(act, title, artist, false);
        emit(null);
    }

    private String readScript() {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(act.getResources().openRawResource(R.raw.music), "UTF-8"))) {
            StringBuilder b = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) b.append(line).append('\n');
            return b.toString().replace("__MXM__", bridgeName);
        } catch (Exception e) {
            return "";
        }
    }

    private int px(float d) {
        return Math.round(d * dp);
    }

    private void updateHint(String url) {
        if (hint == null) return;
        String h = url == null ? "" : String.valueOf(Uri.parse(url).getHost());
        if (!h.equals("open.spotify.com")) hint.setText("로그인하면 저절로 돌아가서 재생해요");
        else if (Boolean.TRUE.equals(loggedIn)) hint.setText("곡을 고르고 돌아가도 계속 재생돼요");
        else hint.setText("스포티파이 웹에 로그인해 주세요");
    }

    // ------------------------------------------------------------------ 보이기

    void show() {
        if (box == null) return;
        shown = true;
        applyShown();
        emit(null);
    }

    void hide() {
        if (box == null) return;
        shown = false;
        applyShown();
        // 키보드가 떠 있으면 내린다
        android.view.inputmethod.InputMethodManager imm = (android.view.inputmethod.InputMethodManager) act.getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(box.getWindowToken(), 0);
        emit(null);
    }

    private void applyShown() {
        if (box == null) return;
        // 숨길 때도 VISIBLE 그대로 두고 앱 화면 뒤로 보낸다 (안 보이는 웹뷰는 재생을 멈추는 기기가 있어서)
        box.setTranslationZ(shown ? 40 * dp : -40 * dp);
        box.setElevation(shown ? 40 * dp : 0);
        box.setFocusable(shown);
        box.setDescendantFocusability(shown ? android.view.ViewGroup.FOCUS_AFTER_DESCENDANTS : android.view.ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        if (!shown && web != null) web.clearFocus();
        if (shown) box.bringToFront();
    }

    // ------------------------------------------------------------------ 명령

    void cmd(String c) {
        if (web == null) return;
        if ("login".equals(c)) {
            String cur = web.getUrl();
            String h = cur == null ? "" : String.valueOf(Uri.parse(cur).getHost());
            if (!h.equals("open.spotify.com")) return;
        }
        send(c, null);
    }

    void setVolume(double v) {
        vol = v;
        send("vol", String.valueOf(v));
    }

    private void send(String c, String arg) {
        if (web == null) return;
        String js = "window['" + bridgeName + "c'] && window['" + bridgeName + "c'](" + JSONObject.quote(c) + (arg == null ? "" : "," + arg) + ")";
        web.evaluateJavascript(js, null);
    }

    void stop() {
        MusicService.stop(act);
        if (box != null) {
            root.removeView(box);
            if (web != null) {
                web.stopLoading();
                web.loadUrl("about:blank");
                web.destroy();
            }
        }
        CookieManager.getInstance().flush();
        box = null;
        web = null;
        hint = null;
        shown = false;
        ready = false;
        playing = false;
        title = "";
        artist = "";
        emit(null);
    }

    void destroy() {
        stop();
        if (instance == this) instance = null;
    }

    // ------------------------------------------------------------------ 페이지 → 앱

    private void onMessage(WebView view, WebMessageCompat msg, Uri origin, boolean isMainFrame, JavaScriptReplyProxy proxy) {
        if (!isMainFrame || view != web) return;
        JSONObject m;
        try {
            m = new JSONObject(msg.getData());
        } catch (Exception e) {
            return;
        }
        if (!"state".equals(m.optString("t"))) return;
        if (m.has("ready")) ready = m.optBoolean("ready");
        if (m.has("loggedIn")) loggedIn = m.isNull("loggedIn") ? loggedIn : Boolean.valueOf(m.optBoolean("loggedIn"));
        if (m.has("playing")) playing = m.optBoolean("playing");
        if (m.has("title")) title = m.optString("title");
        if (m.has("artist")) artist = m.optString("artist");
        updateHint(web.getUrl());
        // 처음 재생될 때 미디어 알림(포그라운드 서비스)을 띄운다. 이미 떠 있으면 내용만 바꾼다
        if (playing && !MusicService.running()) MusicService.start(act, title, artist);
        else MusicService.update(act, title, artist, playing);
        emit(m.optString("note", null));
    }

    JSObject state() {
        JSObject o = new JSObject();
        o.put("ready", ready);
        o.put("loggedIn", loggedIn == null ? JSONObject.NULL : loggedIn);
        o.put("playing", playing);
        o.put("title", title);
        o.put("artist", artist);
        o.put("shown", shown);
        return o;
    }

    private void emit(String note) {
        JSObject o = state();
        if (note != null && !note.isEmpty()) o.put("note", note);
        out.emit("state", o);
    }

    // ------------------------------------------------------------------ 알림 버튼 · 미디어 키

    static void fromSystem(String c) {
        MusicPanel p = instance;
        if (p == null) return;
        p.ui.post(() -> p.cmd(c));
    }

    boolean isPlaying() {
        return playing;
    }

    static Intent launchIntent(Context ctx) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i == null) i = new Intent(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        return i;
    }

    static boolean atLeast(int api) {
        return Build.VERSION.SDK_INT >= api;
    }
}
