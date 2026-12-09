package eat.tarte.muffin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * 음악 재생 중 미디어 알림 + 포그라운드 서비스.
 * 앱을 나가거나 화면이 꺼져도 프로세스(와 음악 웹뷰)가 살아 있게 하고,
 * 알림 · 잠금화면 · 이어폰 버튼으로 이전 / 재생·일시정지 / 다음을 할 수 있게 한다.
 * 버튼은 MusicPanel 로 그대로 넘긴다 (스포티파이 앱은 건드리지 않음).
 */
public class MusicService extends Service {

    private static final String CHANNEL = "music";
    private static final int NOTIF_ID = 7301;
    private static final String EXTRA_TITLE = "title";
    private static final String EXTRA_ARTIST = "artist";

    private static MusicService self;

    private MediaSession session;
    private PowerManager.WakeLock wake;
    private String title = "";
    private String artist = "";
    private boolean playing = true;

    static boolean running() {
        return self != null;
    }

    /** 앱이 앞에 있을 때(사용자가 재생을 시작했을 때)만 부른다: 백그라운드에서 포그라운드 서비스를 새로 띄울 수 없어서 */
    static void start(Context ctx, String title, String artist) {
        Intent i = new Intent(ctx, MusicService.class);
        i.putExtra(EXTRA_TITLE, title);
        i.putExtra(EXTRA_ARTIST, artist);
        try {
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Exception ignored) {
            // 백그라운드 시작 제한 등: 알림 없이도 앱이 앞에 있는 동안은 재생된다
        }
    }

    /** 떠 있는 서비스의 알림만 바꾼다 (서비스를 새로 띄우지 않음) */
    static void update(Context ctx, String title, String artist, boolean playing) {
        MusicService s = self;
        if (s == null) return;
        s.title = title == null ? "" : title;
        s.artist = artist == null ? "" : artist;
        s.playing = playing;
        s.refresh();
    }

    static void stop(Context ctx) {
        MusicService s = self;
        if (s != null) s.stopSelf();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        self = this;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "음악", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("MuffinX 에서 재생 중인 음악");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        session = new MediaSession(this, "MuffinXMusic");
        session.setCallback(
            new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    MusicPanel.fromSystem("play");
                }

                @Override
                public void onPause() {
                    MusicPanel.fromSystem("pause");
                }

                @Override
                public void onSkipToNext() {
                    MusicPanel.fromSystem("next");
                }

                @Override
                public void onSkipToPrevious() {
                    MusicPanel.fromSystem("prev");
                }

                @Override
                public void onStop() {
                    MusicPanel.fromSystem("pause");
                }
            }
        );
        session.setActive(true);
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null) {
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MuffinX:music");
            wake.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent == null ? null : intent.getAction();
        if (a != null) {
            // 알림 버튼
            switch (a) {
                case "prev":
                case "next":
                    MusicPanel.fromSystem(a);
                    break;
                case "toggle":
                    MusicPanel.fromSystem(playing ? "pause" : "play");
                    break;
            }
            return START_NOT_STICKY;
        }
        if (intent != null) {
            title = str(intent.getStringExtra(EXTRA_TITLE));
            artist = str(intent.getStringExtra(EXTRA_ARTIST));
        }
        playing = true;
        Notification n = build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIF_ID, n);
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        refresh();
        return START_NOT_STICKY;
    }

    private static String str(String s) {
        return s == null ? "" : s;
    }

    private void refresh() {
        if (session == null) return;
        session.setMetadata(
            new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title.isEmpty() ? "MuffinX 음악" : title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .build()
        );
        session.setPlaybackState(
            new PlaybackState.Builder()
                .setActions(
                    PlaybackState.ACTION_PLAY |
                    PlaybackState.ACTION_PAUSE |
                    PlaybackState.ACTION_PLAY_PAUSE |
                    PlaybackState.ACTION_SKIP_TO_NEXT |
                    PlaybackState.ACTION_SKIP_TO_PREVIOUS
                )
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f)
                .build()
        );
        if (wake != null) {
            if (playing && !wake.isHeld()) wake.acquire(6 * 60 * 60 * 1000L);
            else if (!playing && wake.isHeld()) wake.release();
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            try {
                nm.notify(NOTIF_ID, build());
            } catch (Exception ignored) {}
        }
    }

    private PendingIntent action(String a, int code) {
        Intent i = new Intent(this, MusicService.class).setAction(a);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @SuppressWarnings("deprecation")
    private Notification build() {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        PendingIntent open = PendingIntent.getActivity(this, 1, MusicPanel.launchIntent(this), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        b.setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title.isEmpty() ? "MuffinX 음악" : title)
            .setContentText(artist.isEmpty() ? "Spotify" : artist)
            .setContentIntent(open)
            .setOngoing(playing)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "이전", action("prev", 2)).build())
            .addAction(
                new Notification.Action.Builder(
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                    playing ? "일시정지" : "재생",
                    action("toggle", 3)
                ).build()
            )
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "다음", action("next", 4)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // 앱을 최근 목록에서 지우면 음악도 끝 (웹뷰가 액티비티와 함께 사라진다)
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (wake != null && wake.isHeld()) wake.release();
        if (session != null) {
            session.setActive(false);
            session.release();
        }
        stopForeground(true);
        self = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
