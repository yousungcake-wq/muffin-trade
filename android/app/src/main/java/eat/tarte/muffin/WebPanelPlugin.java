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

    @Override
    protected void handleOnDestroy() {
        if (panel != null) panel.destroy();
    }
}
