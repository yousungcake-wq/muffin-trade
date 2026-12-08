package eat.tarte.muffin;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.ComponentActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

/**
 * 앱 화면 위에 얹는 진짜 브라우저(WebView).
 *  full  : 앱이 정해 준 사각형(브라우저 화면의 본문 자리)에 꽉 차게
 *  pip   : 영상만 보이는 작은 창. 끌어서 이동(화면 밖으로 밀어 두기 가능), 두 손가락으로 크기 조절,
 *          한 번 누르면 조작 버튼, 두 번 누르면 브라우저 화면으로
 *  hidden: 안 보임 (페이지는 그대로 살아 있음)
 */
@SuppressLint({ "SetJavaScriptEnabled", "ClickableViewAccessibility" })
final class WebPanel {

    interface Emitter {
        void emit(String event, JSObject data);
    }

    private static final String PREFS = "webpanel";

    private final Activity act;
    private final View appView;
    private final Emitter out;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final float dp;
    private final String bridgeName;

    private final FrameLayout root;
    private FrameLayout box;
    private WebView web;
    private View shield;
    private FrameLayout controls;
    private ImageView playBtn;
    private TextView cover;
    private View customView;
    private WebChromeClient.CustomViewCallback customCb;
    private OnBackPressedCallback backCb;

    // 상태
    private String mode = "hidden";
    private int[] fullRect = null; // 앱 웹뷰 기준 CSS px: x, y, w, h
    private float pipX = Float.NaN, pipY = Float.NaN, pipW = 0;
    private float aspect = 16f / 9f;
    /** 마지막으로 꽉 찬 화면일 때 웹뷰 크기(px). 작은 창에서도 웹뷰는 이 크기 그대로 두고 줄여서 그리기만 한다 */
    private int keepW = 0, keepH = 0;
    /** 유튜브 영상의 화면 속 위치 (웹뷰 크기 대비 비율 x, y, w, h). 없으면 영상이 웹뷰 전체를 채운다고 본다 */
    private float[] vrect = null;
    private boolean loading = false;
    private int progress = 0;
    private boolean hasVideo = false;
    private boolean playing = false;
    private final AtomicInteger adsBlocked = new AtomicInteger();

    // 옵션
    private volatile boolean optAdblock = true;
    /** 지금 페이지의 호스트 (광고 차단 예외 판단용, 백그라운드 스레드에서도 읽음) */
    private volatile String pageHost = null;
    private String baseUa = null;
    private String spoofUa = null;
    private boolean optPopups = true, optHijack = true, optAutoNext = true, optMute = false;
    private double optVol = 1.0;

    // 프레임
    private final List<JavaScriptReplyProxy> frames = new ArrayList<>();
    private JavaScriptReplyProxy topFrame = null;
    private JavaScriptReplyProxy active = null;
    private boolean autoplayPending = false;
    private boolean autoplayFailed = false;

    // 링크 납치 판별
    private String lastTapHref = "";
    private long lastTapAt = 0;

    // 다음 영상
    private final LinkedHashSet<String> visited = new LinkedHashSet<>();
    private Runnable pendingNext = null;
    private boolean nextByUser = false;

    WebPanel(Activity act, View appView, Emitter out) {
        this.act = act;
        this.appView = appView;
        this.out = out;
        this.prefs = act.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.dp = act.getResources().getDisplayMetrics().density;
        this.root = act.findViewById(android.R.id.content);
        String b = prefs.getString("bridge", null);
        if (b == null) {
            b = "mx" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            prefs.edit().putString("bridge", b).apply();
        }
        this.bridgeName = b;
        pipX = prefs.getFloat("pipX", Float.NaN);
        pipY = prefs.getFloat("pipY", Float.NaN);
        pipW = prefs.getFloat("pipW", 0);
        for (String u : prefs.getString("visited", "").split("\n")) if (!u.isEmpty()) visited.add(u);
        root.addOnLayoutChangeListener((v, l, t, r, bt, ol, ot, or, ob) -> {
            if (r - l != or - ol || bt - t != ob - ot) ui.post(this::layout);
        });
    }

    // ------------------------------------------------------------------ 만들기

    private void ensure() {
        if (web != null) return;
        box = new FrameLayout(act);
        box.setBackgroundColor(Color.BLACK);
        box.setVisibility(View.GONE);
        box.setElevation(12 * dp);
        box.setOutlineProvider(
            new ViewOutlineProvider() {
                @Override
                public void getOutline(View view, Outline outline) {
                    float r = "pip".equals(mode) ? 12 * dp : 0;
                    outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), r);
                }
            }
        );
        box.setClipToOutline(true);

        web = new WebView(act);
        setupWeb(web);
        box.addView(web, new FrameLayout.LayoutParams(-1, -1));

        cover = new TextView(act);
        cover.setBackgroundColor(Color.BLACK);
        cover.setTextColor(0xB3FFFFFF);
        cover.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        cover.setGravity(Gravity.CENTER);
        cover.setText("영상을 불러오는 중…");
        cover.setVisibility(View.GONE);
        box.addView(cover, new FrameLayout.LayoutParams(-1, -1));

        shield = new View(act);
        shield.setVisibility(View.GONE);
        box.addView(shield, new FrameLayout.LayoutParams(-1, -1));
        setupGestures();

        controls = buildControls();
        controls.setVisibility(View.GONE);
        box.addView(controls, new FrameLayout.LayoutParams(-1, -1));

        root.addView(box, new FrameLayout.LayoutParams(1, 1));

        if (act instanceof ComponentActivity) {
            backCb = new OnBackPressedCallback(false) {
                @Override
                public void handleOnBackPressed() {
                    if (customView != null && customCb != null) customCb.onCustomViewHidden();
                }
            };
            ((ComponentActivity) act).getOnBackPressedDispatcher().addCallback(backCb);
        }
    }

    private void setupWeb(WebView w) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        // "wv" 표시를 빼서 일반 모바일 크롬처럼 보이게 (웹뷰라고 막는 사이트 대비).
        // 단 유튜브는 원래 웹뷰 UA 그대로 (가짜 크롬 UA 와 웹뷰 Client Hints 가 어긋나면 재생이 바로 멈춘다)
        baseUa = s.getUserAgentString();
        spoofUa = baseUa.replace("; wv", "").replaceAll("Version/\\S+ ", "");
        s.setUserAgentString(spoofUa);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
        w.setBackgroundColor(Color.WHITE);

        String js = readScript();
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, bridgeName, Collections.singleton("*"), this::onMessage);
        }
        boolean docStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (docStart) WebViewCompat.addDocumentStartJavaScript(w, js, Collections.singleton("*"));

        w.setWebViewClient(
            new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                    // 유튜브는 광고 요청을 막으면 플레이어가 멈춘다 → 유튜브 페이지에선 막지 않는다
                    if (optAdblock && !AdBlock.isYouTube(pageHost) && AdBlock.isAd(req.getUrl().getHost())) {
                        if (adsBlocked.incrementAndGet() % 5 == 1) ui.post(WebPanel.this::emitState);
                        return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", null, new ByteArrayInputStream(new byte[0]));
                    }
                    return null;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                    return onNavigate(view, req);
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    vrect = null;
                    // 프레임 목록은 비우지 않는다: 새 문서의 hello 가 이 콜백보다 먼저 올 수도 있어서.
                    // (지난 문서의 통로로 보내는 메시지는 그냥 버려진다)
                    pageHost = Uri.parse(url).getHost();
                    active = null;
                    hasVideo = false;
                    playing = false;
                    loading = true;
                    cancelNext();
                    if (!docStart) view.evaluateJavascript(js, null);
                    updateCover();
                    emitState();
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    loading = false;
                    emitState();
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    // 무거운 페이지로 렌더러가 죽어도 앱은 살린다: 웹뷰만 새로 만든다
                    ui.post(() -> recreateWeb(view));
                    return true;
                }

                @Override
                public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                    remember(url);
                    cancelNext();
                    emitState();
                }
            }
        );

        w.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int p) {
                    progress = p;
                    emitState();
                }

                @Override
                public void onReceivedTitle(WebView view, String title) {
                    emitState();
                }

                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    // 새 창은 열지 않는다. 주소만 알아낸 뒤 판단해서 지금 창에 열거나 막는다
                    WebView tmp = new WebView(act);
                    final boolean[] done = { false };
                    tmp.setWebViewClient(
                        new WebViewClient() {
                            @Override
                            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                                take(v, r.getUrl().toString());
                                return true;
                            }

                            @Override
                            public void onPageStarted(WebView v, String url, Bitmap favicon) {
                                if (url != null && !url.startsWith("about:")) {
                                    v.stopLoading();
                                    take(v, url);
                                }
                            }

                            @Override
                            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                                done[0] = true;
                                ui.post(v::destroy);
                                return true;
                            }

                            private void take(WebView v, String url) {
                                if (done[0]) return;
                                done[0] = true;
                                onPopup(url, isUserGesture);
                                ui.post(v::destroy);
                            }
                        }
                    );
                    ui.postDelayed(
                        () -> {
                            if (!done[0]) {
                                done[0] = true;
                                tmp.destroy();
                            }
                        },
                        4000
                    );
                    WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
                    t.setWebView(tmp);
                    resultMsg.sendToTarget();
                    return true;
                }

                @Override
                public void onShowCustomView(View view, CustomViewCallback cb) {
                    showCustom(view, cb);
                }

                @Override
                public void onHideCustomView() {
                    hideCustom();
                }

                @Override
                public void onPermissionRequest(PermissionRequest request) {
                    request.deny();
                }

                @Override
                public Bitmap getDefaultVideoPoster() {
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                }
            }
        );

        w.setDownloadListener((url, ua, cd, mime, len) -> openOutside(url));
    }

    private void recreateWeb(WebView dead) {
        if (box == null || dead != web) return;
        box.removeView(dead);
        dead.destroy();
        frames.clear();
        topFrame = null;
        active = null;
        hasVideo = false;
        playing = false;
        loading = false;
        web = new WebView(act);
        setupWeb(web);
        box.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        out.emit("crashed", new JSObject());
        emitState();
    }

    private String readScript() {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(act.getResources().openRawResource(R.raw.webpanel), "UTF-8"))) {
            StringBuilder b = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) b.append(line).append('\n');
            return b.toString().replace("__MXB__", bridgeName);
        } catch (Exception e) {
            return "";
        }
    }

    // ------------------------------------------------------------------ 탐색 규칙

    /** 유튜브면 원래 웹뷰 UA, 다른 사이트는 크롬처럼 보이는 UA. 바뀌면 true */
    private boolean applyUa(String url) {
        if (web == null || baseUa == null) return false;
        String want = AdBlock.isYouTube(Uri.parse(url).getHost()) ? baseUa : spoofUa;
        WebSettings ws = web.getSettings();
        if (want.equals(ws.getUserAgentString())) return false;
        ws.setUserAgentString(want);
        return true;
    }

    private boolean onNavigate(WebView view, WebResourceRequest req) {
        if (!req.isForMainFrame()) return false;
        Uri u = req.getUrl();
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        String url = u.toString();
        if (!scheme.equals("http") && !scheme.equals("https")) {
            if (scheme.equals("about") || scheme.equals("data") || scheme.equals("blob") || scheme.equals("javascript")) return false;
            // intent:// 에 웹 주소가 함께 있으면 그걸로 연다 (앱 실행·스토어 이동은 막음)
            if (scheme.equals("intent")) {
                try {
                    Intent it = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                    String fb = it.getStringExtra("browser_fallback_url");
                    if (fb != null && fb.startsWith("http")) {
                        applyUa(fb);
                        view.loadUrl(fb);
                        return true;
                    }
                } catch (URISyntaxException ignored) {}
            }
            blocked("app", url);
            return true;
        }
        if (optAdblock && AdBlock.isAd(u.getHost())) {
            blocked("ad", url);
            return true;
        }
        if (optHijack && !req.isRedirect()) {
            String cur = view.getUrl();
            String curHost = cur == null ? null : Uri.parse(cur).getHost();
            if (curHost != null && !AdBlock.sameSite(curHost, u.getHost()) && !tappedTo(url)) {
                blocked("redirect", url);
                return true;
            }
        }
        // 유튜브 ↔ 다른 사이트로 넘어갈 때 UA 를 바꿔서 다시 연다 (GET 이동만)
        if ("GET".equalsIgnoreCase(req.getMethod()) && applyUa(url)) {
            view.loadUrl(url);
            return true;
        }
        return false;
    }

    /** 방금(2초 안) 사용자가 누른 링크가 이 주소(같은 사이트)를 가리키는지 */
    private boolean tappedTo(String url) {
        if (System.currentTimeMillis() - lastTapAt > 2000 || lastTapHref.isEmpty()) return false;
        String a = Uri.parse(lastTapHref).getHost();
        String b = Uri.parse(url).getHost();
        return a != null && b != null && AdBlock.sameSite(a, b);
    }

    private void onPopup(String url, boolean gesture) {
        if (url == null || url.isEmpty() || url.startsWith("about:")) return;
        if (!url.startsWith("http")) {
            blocked("app", url);
            return;
        }
        Uri u = Uri.parse(url);
        if (optAdblock && AdBlock.isAd(u.getHost())) {
            blocked("ad", url);
            return;
        }
        String cur = web.getUrl();
        String curHost = cur == null ? null : Uri.parse(cur).getHost();
        boolean same = curHost != null && AdBlock.sameSite(curHost, u.getHost());
        if (!optPopups || (gesture && (same || tappedTo(url)))) {
            applyUa(url);
            web.loadUrl(url);
            return;
        }
        blocked("popup", url);
    }

    private void blocked(String kind, String url) {
        JSObject o = new JSObject();
        o.put("kind", kind);
        o.put("url", url);
        out.emit("blocked", o);
    }

    private void openOutside(String url) {
        try {
            act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException ignored) {}
    }

    // ------------------------------------------------------------------ 프레임 메시지

    private void onMessage(WebView view, WebMessageCompat msg, Uri origin, boolean isMainFrame, JavaScriptReplyProxy proxy) {
        JSONObject m;
        try {
            m = new JSONObject(msg.getData());
        } catch (Exception e) {
            return;
        }
        switch (m.optString("t")) {
            case "hello":
                if (!frames.contains(proxy)) frames.add(proxy);
                while (frames.size() > 40) frames.remove(0);
                if (isMainFrame) topFrame = proxy;
                post(proxy, optMsg());
                break;
            case "tap":
                lastTapHref = m.optString("href");
                lastTapAt = System.currentTimeMillis();
                break;
            case "popup":
                onPopup(m.optString("url"), m.optBoolean("gesture"));
                break;
            case "video":
                onVideo(proxy, m);
                break;
            case "rect":
                // 유튜브(최상위 문서): 페이지는 건드리지 않고 영상 위치만 받아서 그 부분을 작은 창에 맞춘다
                if (isMainFrame) {
                    if (m.optBoolean("off")) vrect = null;
                    else {
                        float vw = (float) m.optDouble("vw", 0), vh = (float) m.optDouble("vh", 0);
                        if (vw > 0 && vh > 0 && m.optDouble("w", 0) > 1 && m.optDouble("h", 0) > 1)
                            vrect = new float[] { (float) m.optDouble("x") / vw, (float) m.optDouble("y") / vh, (float) m.optDouble("w") / vw, (float) m.optDouble("h") / vh };
                    }
                    if ("pip".equals(mode)) layout();
                }
                break;
            case "autoplay":
                if (!m.optBoolean("ok")) {
                    autoplayPending = false;
                    autoplayFailed = true;
                    updateCover();
                    emitState();
                }
                break;
            case "next":
                String next = m.optString("url");
                if (next.isEmpty() && m.optBoolean("clicked")) {
                    // 사이트의 다음 버튼을 눌렀음: 같은 페이지 안에서 바뀌므로 자동 재생만 다시 켜 둔다
                    autoplayPending = true;
                    broadcast(optMsg());
                } else if (next.isEmpty()) {
                    JSObject o = new JSObject();
                    o.put("byUser", nextByUser);
                    out.emit("nonext", o);
                } else {
                    autoplayPending = true;
                    autoplayFailed = false;
                    applyUa(next);
                    web.loadUrl(next);
                }
                break;
            default:
                break;
        }
    }

    private void onVideo(JavaScriptReplyProxy proxy, JSONObject m) {
        String ev = m.optString("ev");
        boolean isPlaying = m.optBoolean("playing");
        int w = m.optInt("w"), h = m.optInt("h");
        if (isPlaying || active == null) {
            if (active != null && active != proxy && "pip".equals(mode)) post(active, pipMsg(false));
            active = proxy;
        }
        if (proxy != active) return;
        hasVideo = true;
        playing = isPlaying;
        if (isPlaying) {
            autoplayPending = false;
            autoplayFailed = false;
        }
        if (w > 0 && h > 0) {
            float a = Math.max(0.5f, Math.min(2.4f, (float) w / h));
            if (Math.abs(a - aspect) > 0.01f) {
                aspect = a;
                if ("pip".equals(mode)) layout();
            }
        }
        // 작은 창에서는 멈춰 있어도 영상만 보이게 (재생 버튼을 누를 수 있도록)
        if ("pip".equals(mode)) post(active, pipMsg(true));
        if (m.optBoolean("ended") && "ended".equals(ev) && optAutoNext) scheduleNext(false);
        updateCover();
        emitState();
    }

    private void scheduleNext(boolean byUser) {
        cancelNext();
        final String at = web.getUrl();
        pendingNext = () -> {
            pendingNext = null;
            // 그 사이 사이트가 알아서 다음 영상으로 넘어갔으면 건드리지 않음
            if (at != null && !at.equals(web.getUrl())) return;
            requestNext(byUser);
        };
        ui.postDelayed(pendingNext, byUser ? 0 : 1500);
    }

    private void cancelNext() {
        if (pendingNext != null) ui.removeCallbacks(pendingNext);
        pendingNext = null;
    }

    private void requestNext(boolean byUser) {
        if (topFrame == null) return;
        nextByUser = byUser;
        try {
            JSONObject o = new JSONObject();
            o.put("t", "next");
            org.json.JSONArray arr = new org.json.JSONArray();
            int skip = Math.max(0, visited.size() - 300), i = 0;
            for (String u : visited) if (i++ >= skip) arr.put(u);
            o.put("visited", arr);
            post(topFrame, o.toString());
        } catch (Exception ignored) {}
    }

    private void remember(String url) {
        if (url == null || !url.startsWith("http")) return;
        String u = url.split("#")[0];
        visited.remove(u);
        visited.add(u);
        while (visited.size() > 500) visited.remove(visited.iterator().next());
        StringBuilder b = new StringBuilder();
        for (String s : visited) b.append(s).append('\n');
        prefs.edit().putString("visited", b.toString()).apply();
    }

    private String optMsg() {
        try {
            JSONObject o = new JSONObject();
            o.put("adblock", optAdblock);
            o.put("popups", optPopups);
            o.put("autoplay", autoplayPending);
            o.put("vol", optVol);
            o.put("mute", optMute);
            JSONObject m = new JSONObject();
            m.put("t", "opt");
            m.put("o", o);
            return m.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private static String pipMsg(boolean on) {
        return "{\"t\":\"pip\",\"on\":" + on + "}";
    }

    private void post(JavaScriptReplyProxy p, String s) {
        try {
            p.postMessage(s);
        } catch (Exception ignored) {}
    }

    private void broadcast(String s) {
        for (JavaScriptReplyProxy p : new ArrayList<>(frames)) post(p, s);
    }

    // ------------------------------------------------------------------ 배치

    private void layout() {
        if (box == null) return;
        int W = root.getWidth(), H = root.getHeight();
        if (W == 0 || H == 0) return;
        ViewGroup.LayoutParams lp = box.getLayoutParams();
        if ("full".equals(mode) && fullRect != null) {
            int[] off = new int[2], rootOff = new int[2];
            appView.getLocationInWindow(off);
            root.getLocationInWindow(rootOff);
            int x = Math.round(fullRect[0] * dp) + off[0] - rootOff[0];
            int y = Math.round(fullRect[1] * dp) + off[1] - rootOff[1];
            lp.width = Math.max(1, Math.round(fullRect[2] * dp));
            lp.height = Math.max(1, Math.round(fullRect[3] * dp));
            box.setLayoutParams(lp);
            box.setX(x);
            box.setY(y);
            keepW = lp.width;
            keepH = lp.height;
            placeWeb(false, 0, 0);
        } else if ("pip".equals(mode)) {
            if (pipW <= 0) pipW = Math.min(W * 0.62f, 420 * dp);
            pipW = Math.max(minPipW(), Math.min(W, pipW));
            float h = pipW / aspect;
            if (Float.isNaN(pipX) || Float.isNaN(pipY)) {
                pipX = W - pipW - 12 * dp;
                pipY = H - h - 150 * dp;
            }
            lp.width = Math.round(pipW);
            lp.height = Math.round(h);
            box.setLayoutParams(lp);
            clampPip();
            box.setX(pipX);
            box.setY(pipY);
            placeWeb(true, pipW, h);
        }
        box.invalidateOutline();
    }

    /**
     * 작은 창: 웹뷰 크기를 바꾸면 페이지가 창 크기 변화(가로 화면 판정, 쇼츠 현재 영상 다시 계산)를 보고
     * 유튜브 플레이어가 재생하자마자 멈춘다. 그래서 웹뷰는 꽉 찬 화면 크기 그대로 두고,
     * 영상이 그려지는 부분(가득 채운 영상의 contain 영역)만 창에 맞게 줄여서 보여 준다.
     */
    private void placeWeb(boolean pip, float boxW, float boxH) {
        if (web == null) return;
        FrameLayout.LayoutParams wl = (FrameLayout.LayoutParams) web.getLayoutParams();
        if (!pip) {
            if (wl.width != -1 || wl.height != -1) {
                wl.width = -1;
                wl.height = -1;
                web.setLayoutParams(wl);
            }
            web.setPivotX(0);
            web.setPivotY(0);
            web.setScaleX(1);
            web.setScaleY(1);
            web.setTranslationX(0);
            web.setTranslationY(0);
            return;
        }
        int vw = keepW > 0 ? keepW : root.getWidth();
        int vh = keepH > 0 ? keepH : root.getHeight();
        if (wl.width != vw || wl.height != vh) {
            wl.width = vw;
            wl.height = vh;
            web.setLayoutParams(wl);
        }
        float dw, dh, dx, dy;
        if (vrect != null) {
            dx = vrect[0] * vw;
            dy = vrect[1] * vh;
            dw = vrect[2] * vw;
            dh = vrect[3] * vh;
        } else {
            // 영상은 웹뷰 전체에 object-fit: contain 으로 그려진다 → 실제 영상 영역
            if ((float) vw / vh > aspect) {
                dh = vh;
                dw = vh * aspect;
            } else {
                dw = vw;
                dh = vw / aspect;
            }
            dx = (vw - dw) / 2;
            dy = (vh - dh) / 2;
        }
        float sc = Math.max(boxW / dw, boxH / dh);
        web.setPivotX(0);
        web.setPivotY(0);
        web.setScaleX(sc);
        web.setScaleY(sc);
        web.setTranslationX(-dx * sc + (boxW - dw * sc) / 2);
        web.setTranslationY(-dy * sc + (boxH - dh * sc) / 2);
    }

    /** 화면 밖으로 밀어 둘 수 있지만 가장자리에 손잡이(48dp)는 남긴다 */
    private void clampPip() {
        int W = root.getWidth(), H = root.getHeight();
        float h = pipW / aspect, keep = 48 * dp;
        pipX = Math.max(keep - pipW, Math.min(W - keep, pipX));
        pipY = Math.max(keep - h, Math.min(H - keep, pipY));
    }

    private void savePip() {
        prefs.edit().putFloat("pipX", pipX).putFloat("pipY", pipY).putFloat("pipW", pipW).apply();
    }

    private boolean coverWanted() {
        return "pip".equals(mode) && !(hasVideo && playing) && (loading || autoplayPending || !hasVideo);
    }

    private void updateCover() {
        if (cover == null) return;
        if (coverWanted()) {
            cover.setText(autoplayPending || loading ? "영상을 불러오는 중…" : autoplayFailed ? "탭해서 재생" : "영상이 없어요\n두 번 탭하면 크게");
            cover.setVisibility(View.VISIBLE);
        } else if (cover.getVisibility() == View.VISIBLE) {
            // 페이지 쪽 "영상만 보이기" 스타일이 적용될 틈을 준다
            ui.postDelayed(
                () -> {
                    if (!coverWanted()) cover.setVisibility(View.GONE);
                },
                250
            );
        }
    }

    // ------------------------------------------------------------------ 작은 창 조작

    private float minPipW() {
        return 120 * dp;
    }

    /**
     * 끌기 + 두 손가락 크기 조절. 안드로이드 기본 ScaleGestureDetector 는 두 손가락이 약 27mm 보다 가까우면
     * 반응하지 않아 작은 창을 더 줄이기 어렵다 → 손가락 사이 거리로 직접 계산.
     */
    private void setupGestures() {
        final GestureDetector tap = new GestureDetector(
            act,
            new GestureDetector.SimpleOnGestureListener() {
                @Override
                public boolean onSingleTapConfirmed(MotionEvent e) {
                    if (autoplayFailed && !playing) {
                        media("play");
                        return true;
                    }
                    showControls(controls.getVisibility() != View.VISIBLE);
                    return true;
                }

                @Override
                public boolean onDoubleTap(MotionEvent e) {
                    out.emit("expand", new JSObject());
                    return true;
                }
            }
        );
        final float[] last = new float[2];
        final float[] pinch = new float[4]; // 시작 거리, 시작 폭, 시작 중심 x, y
        final boolean[] state = { false, false }; // dragging, pinching
        shield.setOnTouchListener((v, e) -> {
            if (!state[1]) tap.onTouchEvent(e);
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    last[0] = e.getRawX();
                    last[1] = e.getRawY();
                    state[0] = false;
                    state[1] = false;
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    if (e.getPointerCount() == 2) {
                        state[1] = true;
                        pinch[0] = Math.max(1f, span(e));
                        pinch[1] = pipW;
                        pinch[2] = pipX + pipW / 2;
                        pinch[3] = pipY + pipW / aspect / 2;
                        MotionEvent c = MotionEvent.obtain(e);
                        c.setAction(MotionEvent.ACTION_CANCEL);
                        tap.onTouchEvent(c);
                        c.recycle();
                    }
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (state[1] && e.getPointerCount() >= 2) {
                        pipW = Math.max(minPipW(), Math.min(root.getWidth(), pinch[1] * span(e) / pinch[0]));
                        pipX = pinch[2] - pipW / 2;
                        pipY = pinch[3] - pipW / aspect / 2;
                        layout();
                    } else if (!state[1] && e.getPointerCount() == 1) {
                        float dx = e.getRawX() - last[0], dy = e.getRawY() - last[1];
                        if (state[0] || Math.hypot(dx, dy) > 6 * dp) {
                            state[0] = true;
                            pipX += dx;
                            pipY += dy;
                            last[0] = e.getRawX();
                            last[1] = e.getRawY();
                            clampPip();
                            box.setX(pipX);
                            box.setY(pipY);
                        }
                    }
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    state[0] = false;
                    state[1] = false;
                    savePip();
                    break;
                default:
                    break;
            }
            return true;
        });
    }

    private static float span(MotionEvent e) {
        return (float) Math.hypot(e.getX(0) - e.getX(1), e.getY(0) - e.getY(1));
    }

    private final Runnable hideControls = () -> showControls(false);

    private void showControls(boolean on) {
        ui.removeCallbacks(hideControls);
        controls.setVisibility(on ? View.VISIBLE : View.GONE);
        if (on) {
            playBtn.setImageResource(playing ? R.drawable.wp_pause : R.drawable.wp_play);
            ui.postDelayed(hideControls, 3500);
        }
    }

    /** 위: 크게 · 닫기 / 영상 안 아래쪽: 10초 뒤로 · 재생/일시정지 · 10초 앞으로 · 다음 영상 */
    private FrameLayout buildControls() {
        FrameLayout f = new FrameLayout(act);
        f.setBackgroundResource(R.drawable.wp_scrim);
        f.setOnClickListener(v -> showControls(false));

        f.addView(icon(R.drawable.wp_expand, "크게", false, v -> out.emit("expand", new JSObject())), corner(Gravity.TOP | Gravity.START));
        f.addView(
            icon(R.drawable.wp_close, "닫기", false, v -> {
                media("pause");
                showControls(false);
                out.emit("closed", new JSObject());
            }),
            corner(Gravity.TOP | Gravity.END)
        );

        LinearLayout row = new LinearLayout(act);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);
        int pad = Math.round(4 * dp);
        row.setPadding(pad, 0, pad, pad);
        row.addView(seek(false), weight());
        playBtn = icon(R.drawable.wp_play, "재생", false, v -> {
            media("toggle");
            playBtn.setImageResource(playing ? R.drawable.wp_play : R.drawable.wp_pause);
        });
        row.addView(playBtn, weight());
        row.addView(seek(true), weight());
        row.addView(icon(R.drawable.wp_next, "다음 영상", false, v -> next()), weight());
        f.addView(row, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        return f;
    }

    private FrameLayout.LayoutParams corner(int gravity) {
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(40 * dp), Math.round(40 * dp), gravity);
        int m = Math.round(2 * dp);
        lp.setMargins(m, m, m, m);
        return lp;
    }

    private LinearLayout.LayoutParams weight() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, Math.round(40 * dp), 1f);
        return lp;
    }

    private ImageView icon(int res, String desc, boolean mirror, View.OnClickListener l) {
        ImageView b = new ImageView(act);
        b.setImageResource(res);
        b.setContentDescription(desc);
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int p = Math.round(8 * dp);
        b.setPadding(p, p, p, p);
        if (mirror) b.setScaleX(-1f);
        b.setOnClickListener(v -> {
            l.onClick(v);
            if (controls != null && controls.getVisibility() == View.VISIBLE) {
                ui.removeCallbacks(hideControls);
                ui.postDelayed(hideControls, 3500);
            }
        });
        return b;
    }

    /** 원형 화살표 아이콘 + 가운데 작은 "10" */
    private View seek(boolean forward) {
        FrameLayout f = new FrameLayout(act);
        ImageView ic = icon(R.drawable.wp_replay, forward ? "10초 앞으로" : "10초 뒤로", forward, v -> media(forward ? "fwd" : "rew"));
        f.addView(ic, new FrameLayout.LayoutParams(-1, -1));
        TextView t = new TextView(act);
        t.setText("10");
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f);
        t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, Math.round(2 * dp), 0, 0);
        t.setClickable(false);
        f.addView(t, new FrameLayout.LayoutParams(-1, -1));
        return f;
    }

    // ------------------------------------------------------------------ 전체화면 영상 (사이트의 전체화면 버튼)

    private void showCustom(View view, WebChromeClient.CustomViewCallback cb) {
        if (customView != null) {
            cb.onCustomViewHidden();
            return;
        }
        customView = view;
        customCb = cb;
        view.setBackgroundColor(Color.BLACK);
        root.addView(view, new FrameLayout.LayoutParams(-1, -1));
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(act.getWindow(), act.getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (aspect > 1.05f) act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        if (backCb != null) backCb.setEnabled(true);
    }

    private void hideCustom() {
        if (customView == null) return;
        root.removeView(customView);
        customView = null;
        customCb = null;
        WindowCompat.getInsetsController(act.getWindow(), act.getWindow().getDecorView()).show(WindowInsetsCompat.Type.systemBars());
        act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (backCb != null) backCb.setEnabled(false);
    }

    // ------------------------------------------------------------------ 앱에서 부르는 것

    void open(String url) {
        ensure();
        autoplayPending = false;
        autoplayFailed = false;
        applyUa(url);
        web.loadUrl(url);
        emitState();
    }

    void setMode(String m, int[] rect) {
        ensure();
        if (rect != null) fullRect = rect;
        boolean wasPip = "pip".equals(mode);
        mode = m;
        boolean pip = "pip".equals(m);
        if (pip != wasPip) {
            if (pip) {
                if (active != null) post(active, pipMsg(true));
            } else broadcast(pipMsg(false));
        }
        shield.setVisibility(pip ? View.VISIBLE : View.GONE);
        web.setVerticalScrollBarEnabled(!pip);
        web.setHorizontalScrollBarEnabled(!pip);
        if (pip && !wasPip) {
            // 확대해 둔 페이지면 작은 창에 확대된 일부만 보여 영상이 잘린다 → 원래 배율로
            for (int i = 0; i < 12 && web.zoomOut(); i++) {}
        }
        if (!pip) showControls(false);
        box.setElevation(pip ? 12 * dp : 0);
        if ("hidden".equals(m)) {
            box.setVisibility(View.GONE);
        } else {
            box.setVisibility(View.VISIBLE);
            box.bringToFront();
            if (customView != null) customView.bringToFront();
            layout();
        }
        updateCover();
        emitState();
    }

    void nav(String a) {
        if (web == null) return;
        switch (a) {
            case "back":
                if (web.canGoBack()) web.goBack();
                break;
            case "forward":
                if (web.canGoForward()) web.goForward();
                break;
            case "reload":
                web.reload();
                break;
            case "stop":
                web.stopLoading();
                break;
            default:
                break;
        }
    }

    void media(String c) {
        if ("next".equals(c)) {
            next();
            return;
        }
        if (active != null) post(active, "{\"t\":\"media\",\"c\":\"" + c + "\"}");
    }

    void next() {
        scheduleNext(true);
    }

    void setOptions(Boolean adblock, Boolean popups, Boolean hijack, Boolean autoNext, Double vol, Boolean mute) {
        if (vol != null) optVol = Math.max(0, Math.min(1, vol));
        if (mute != null) optMute = mute;
        if (adblock != null) optAdblock = adblock;
        if (popups != null) optPopups = popups;
        if (hijack != null) optHijack = hijack;
        if (autoNext != null) optAutoNext = autoNext;
        if (web != null) broadcast(optMsg());
    }

    void destroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
    }

    JSObject state() {
        JSObject o = new JSObject();
        o.put("mode", mode);
        o.put("url", web == null ? "" : nz(web.getUrl()));
        o.put("title", web == null ? "" : nz(web.getTitle()));
        o.put("canBack", web != null && web.canGoBack());
        o.put("canForward", web != null && web.canGoForward());
        o.put("loading", loading);
        o.put("progress", progress);
        o.put("hasVideo", hasVideo);
        o.put("playing", playing);
        o.put("ads", adsBlocked.get());
        return o;
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private void emitState() {
        out.emit("state", state());
    }
}
