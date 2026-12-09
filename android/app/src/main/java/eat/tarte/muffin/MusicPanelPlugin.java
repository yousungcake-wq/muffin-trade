package eat.tarte.muffin;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 음악(스포티파이 웹 플레이어)을 웹(앱 화면)에서 다루는 통로. 실제 일은 MusicPanel 이 한다. */
@CapacitorPlugin(name = "MusicPanel")
public class MusicPanelPlugin extends Plugin {

    private MusicPanel panel;

    private MusicPanel panel() {
        if (panel == null) panel = new MusicPanel(getActivity(), this::notifyListeners);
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

    @PluginMethod
    public void start(PluginCall call) {
        double vol = call.getDouble("vol", 70.0) / 100.0;
        askNotifications();
        onMain(call, () -> panel().start(vol));
    }

    /** 재생 알림(잠금화면 조작)을 보이려면 안드로이드 13+ 에서 알림 권한이 필요하다. 한 번만 묻는다 */
    private void askNotifications() {
        if (Build.VERSION.SDK_INT < 33) return;
        Context ctx = getContext();
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences p = ctx.getSharedPreferences("musicpanel", Context.MODE_PRIVATE);
        if (p.getBoolean("askedNotif", false)) return;
        p.edit().putBoolean("askedNotif", true).apply();
        ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7302);
    }

    @PluginMethod
    public void show(PluginCall call) {
        onMain(call, () -> panel().show());
    }

    @PluginMethod
    public void hide(PluginCall call) {
        onMain(call, () -> panel().hide());
    }

    @PluginMethod
    public void cmd(PluginCall call) {
        String c = call.getString("c", "");
        if (!c.matches("play|pause|toggle|next|prev|restart|start|login|logout")) {
            call.reject("bad cmd");
            return;
        }
        onMain(call, () -> panel().cmd(c));
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        double vol = Math.max(0, Math.min(100, call.getDouble("vol", 70.0))) / 100.0;
        onMain(call, () -> panel().setVolume(vol));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(call, () -> panel().stop());
    }

    @PluginMethod
    public void getState(PluginCall call) {
        getBridge().executeOnMainThread(() -> call.resolve(panel().state()));
    }

    @Override
    protected void handleOnDestroy() {
        if (panel != null) panel.destroy();
    }
}
