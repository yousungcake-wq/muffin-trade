package eat.tarte.muffin;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 인앱 브라우저를 웹(앱 화면)에서 다루는 통로. 실제 일은 WebPanel 이 한다. */
@CapacitorPlugin(name = "WebPanel")
public class WebPanelPlugin extends Plugin {

    private WebPanel panel;

    private WebPanel panel() {
        if (panel == null) panel = new WebPanel(getActivity(), getBridge().getWebView(), this::notifyListeners);
        return panel;
    }

    private void onMain(PluginCall call, Runnable r) {
        getBridge()
            .executeOnMainThread(() -> {
                try {
                    r.run();
                    call.resolve();
                } catch (Exception e) {
                    call.reject(e.getMessage());
                }
            });
    }

    /** PNG(base64)를 갤러리(Pictures/MuffinX)에 저장한다. 안드로이드 10 미만은 거절 → 웹에서 공유로 대신 */
    @PluginMethod
    public void saveImage(PluginCall call) {
        String name = call.getString("name", "image.png").replaceAll("[^A-Za-z0-9._-]", "_");
        String data = call.getString("data", "");
        if (android.os.Build.VERSION.SDK_INT < 29) {
            call.reject("unsupported");
            return;
        }
        try {
            byte[] bytes = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "image/png");
            v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/MuffinX");
            android.content.ContentResolver r = getContext().getContentResolver();
            android.net.Uri uri = r.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("insert failed");
            try (java.io.OutputStream out = r.openOutputStream(uri)) {
                if (out == null) throw new Exception("open failed");
                out.write(bytes);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** PNG(base64)를 캐시에 쓰고 공유 시트를 연다 */
    @PluginMethod
    public void shareImage(PluginCall call) {
        String name = call.getString("name", "image.png").replaceAll("[^A-Za-z0-9._-]", "_");
        String data = call.getString("data", "");
        try {
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "share");
            dir.mkdirs();
            java.io.File f = new java.io.File(dir, name);
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) {
                out.write(android.util.Base64.decode(data, android.util.Base64.DEFAULT));
            }
            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(android.content.Intent.EXTRA_STREAM, uri);
            send.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            android.content.Intent chooser = android.content.Intent.createChooser(send, "수익 공유");
            chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** 텍스트 파일을 캐시에 쓰고 공유 시트를 연다 (기록 내보내기) */
    @PluginMethod
    public void shareFile(PluginCall call) {
        String name = call.getString("name", "log.txt").replaceAll("[^A-Za-z0-9._-]", "_");
        String text = call.getString("text", "");
        try {
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "share");
            dir.mkdirs();
            java.io.File f = new java.io.File(dir, name);
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) {
                out.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(android.content.Intent.EXTRA_STREAM, uri);
            send.putExtra(android.content.Intent.EXTRA_SUBJECT, name);
            send.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            android.content.Intent chooser = android.content.Intent.createChooser(send, "기록 공유");
            chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            call.reject("bad url");
            return;
        }
        onMain(call, () -> panel().open(url));
    }

    @PluginMethod
    public void setMode(PluginCall call) {
        String mode = call.getString("mode", "hidden");
        JSObject r = call.getObject("rect");
        int[] rect = null;
        if (r != null) rect = new int[] { r.optInt("x"), r.optInt("y"), r.optInt("w"), r.optInt("h") };
        final int[] fr = rect;
        onMain(call, () -> panel().setMode(mode, fr));
    }

    @PluginMethod
    public void nav(PluginCall call) {
        String a = call.getString("a", "");
        onMain(call, () -> panel().nav(a));
    }

    @PluginMethod
    public void media(PluginCall call) {
        String c = call.getString("c", "toggle");
        onMain(call, () -> panel().media(c));
    }

    @PluginMethod
    public void setOptions(PluginCall call) {
        Boolean adblock = call.getBoolean("adblock");
        Boolean popups = call.getBoolean("popups");
        Boolean hijack = call.getBoolean("hijack");
        Boolean autoNext = call.getBoolean("autoNext");
        Double vol = call.getDouble("vol");
        Boolean mute = call.getBoolean("mute");
        onMain(call, () -> panel().setOptions(adblock, popups, hijack, autoNext, vol, mute));
    }

    @PluginMethod
    public void getState(PluginCall call) {
        getBridge().executeOnMainThread(() -> call.resolve(panel().state()));
    }

    // ---------------------------------------------------------------- 파일 (피드 영상 저장)

    private boolean allFilesGranted() {
        if (android.os.Build.VERSION.SDK_INT >= 30) return android.os.Environment.isExternalStorageManager();
        return androidx.core.content.ContextCompat.checkSelfPermission(getContext(), android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    /** 모든 파일 접근 권한이 있는지 */
    @PluginMethod
    public void hasAllFiles(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", allFilesGranted());
        call.resolve(r);
    }

    /** 모든 파일 접근 권한 요청: 안드로이드 11+ 는 설정 화면, 그 아래는 저장소 권한 팝업 */
    @PluginMethod
    public void requestAllFiles(PluginCall call) {
        try {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                i.setData(android.net.Uri.parse("package:" + getContext().getPackageName()));
                try {
                    getActivity().startActivity(i);
                } catch (Exception e) {
                    getActivity().startActivity(new android.content.Intent(android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                }
            } else {
                androidx.core.app.ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[] { android.Manifest.permission.WRITE_EXTERNAL_STORAGE, android.Manifest.permission.READ_EXTERNAL_STORAGE },
                    7301
                );
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** 주소의 파일을 다운로드/MuffinX 폴더로 받는다 (시스템 다운로드 관리자 · 알림 표시) */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String name = call.getString("name", "download.bin").replaceAll("[^A-Za-z0-9._-]", "_");
        String mime = call.getString("mime", "application/octet-stream");
        String folder = call.getString("folder", "").replaceAll("[^A-Za-z0-9._-]", "_");
        if (!url.startsWith("https://")) {
            call.reject("bad url");
            return;
        }
        try {
            android.app.DownloadManager dm = (android.app.DownloadManager) getContext().getSystemService(android.content.Context.DOWNLOAD_SERVICE);
            android.app.DownloadManager.Request req = new android.app.DownloadManager.Request(android.net.Uri.parse(url));
            req.setTitle(name);
            req.setMimeType(mime);
            req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, "MuffinX/" + (folder.isEmpty() ? "" : folder + "/") + name);
            long id = dm.enqueue(req);
            JSObject r = new JSObject();
            r.put("id", id);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (panel != null) panel.destroy();
    }
}
