package eat.tarte.muffin;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** 광고·팝업 네트워크 주소 목록과 "같은 사이트" 판별 */
final class AdBlock {

    private AdBlock() {}

    private static final String[] HOSTS = {
        // 구글 광고
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
        "pagead2.googlesyndication.com", "googletagservices.com", "imasdk.googleapis.com",
        // 일반 광고 네트워크
        "adnxs.com", "adsrvr.org", "advertising.com", "amazon-adsystem.com", "criteo.com", "criteo.net",
        "taboola.com", "outbrain.com", "revcontent.com", "mgid.com", "pubmatic.com", "openx.net", "rubiconproject.com",
        "smartadserver.com", "casalemedia.com", "contextweb.com", "yieldmo.com", "sharethrough.com", "teads.tv",
        "media.net", "moatads.com", "adform.net", "bidswitch.net", "33across.com", "indexww.com", "lijit.com",
        "sovrn.com", "spotxchange.com", "springserve.com", "tremorhub.com", "adcolony.com", "applovin.com",
        "unityads.unity3d.com", "inmobi.com", "vungle.com", "chartboost.com", "zedo.com", "adtech.de", "yieldlove.com",
        "adskeeper.com", "adskeeper.co.uk", "admaven.com", "ad-maven.com", "hilltopads.net", "hilltopads.com",
        // 팝업·팝언더·리다이렉트 광고
        "popads.net", "popcash.net", "propellerads.com", "propellerclick.com", "onclickads.net", "onclkds.com",
        "adsterra.com", "adsterratools.com", "exoclick.com", "exosrv.com", "exdynsrv.com", "juicyads.com",
        "trafficjunky.net", "trafficjunky.com", "trafficstars.com", "tsyndicate.com", "clickadu.com", "clickaine.com",
        "adcash.com", "richpush.co", "pushame.com", "monetag.com", "galaksion.com", "a-ads.com", "bidvertiser.com",
        "plugrush.com", "ero-advertising.com", "realsrv.com", "magsrv.com", "pemsrv.com", "highperformanceformat.com",
        "profitablecpmrate.com", "profitablegatecpm.com", "displayvertising.com", "cpmstar.com", "adxpansion.com",
        "twinrdsyn.com", "dolohen.com", "whos.amung.us", "popmyads.com", "popunder.net", "clicksgear.com",
        "clickadilla.com", "adspyglass.com", "crakmedia.com", "notifpush.com", "pushnami.com", "pushwhy.com",
        "shorte.st", "adf.ly", "ouo.io", "linkvertise.com", "bc.vc",
        // 국내
        "adpopcorn.com", "mobon.net", "dable.io", "adfit.kakao.com", "display.ad.daum.net", "realclick.co.kr",
        "tenping.kr", "adop.cc", "cauly.co.kr", "adlibr.com", "mediacategory.com", "interworksmedia.co.kr",
        // 추적
        "scorecardresearch.com", "quantserve.com", "hotjar.com", "mouseflow.com", "crazyegg.com",
    };

    private static final Set<String> SET = new HashSet<>();

    static {
        for (String h : HOSTS) SET.add(h);
    }

    /** host 나 그 상위 도메인이 목록에 있으면 광고 */
    static boolean isAd(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        while (true) {
            if (SET.contains(h)) return true;
            int i = h.indexOf('.');
            if (i < 0 || h.indexOf('.', i + 1) < 0) return false;
            h = h.substring(i + 1);
        }
    }

    /** 유튜브 계열 (광고 차단·UA 예외) */
    static boolean isYouTube(String host) {
        if (host == null) return false;
        String st = site(host);
        return st.equals("youtube.com") || st.equals("youtu.be") || st.equals("youtube-nocookie.com");
    }

    private static final Set<String> SLD = new HashSet<>();

    static {
        for (String s : new String[] { "co", "com", "net", "org", "ac", "go", "or", "ne", "gov", "edu", "re", "pe", "ltd", "plc" }) SLD.add(s);
    }

    /** example.co.kr, m.youtube.com → youtube.com 처럼 대략의 등록 도메인 */
    static String site(String host) {
        if (host == null) return "";
        String h = host.toLowerCase(Locale.ROOT);
        if (h.startsWith("www.")) h = h.substring(4);
        String[] p = h.split("\\.");
        if (p.length <= 2) return h;
        int n = p.length;
        boolean cc = p[n - 1].length() == 2 && SLD.contains(p[n - 2]);
        int keep = cc ? 3 : 2;
        StringBuilder b = new StringBuilder();
        for (int i = n - keep; i < n; i++) {
            if (b.length() > 0) b.append('.');
            b.append(p[i]);
        }
        return b.toString();
    }

    static boolean sameSite(String a, String b) {
        if (a == null || b == null) return false;
        String sa = site(a), sb = site(b);
        if (sa.equals(sb)) return true;
        // 유튜브 ↔ youtu.be, 구글 계정 등 자주 묶이는 것
        return family(sa) != null && family(sa).equals(family(sb));
    }

    private static String family(String s) {
        switch (s) {
            case "youtube.com":
            case "youtu.be":
            case "google.com":
            case "googlevideo.com":
                return "google";
            case "naver.com":
            case "naver.me":
                return "naver";
            case "kakao.com":
            case "daum.net":
                return "kakao";
            case "twitch.tv":
                return "twitch";
            case "x.com":
            case "twitter.com":
                return "x";
            default:
                return null;
        }
    }
}
