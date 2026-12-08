/*
 * MuffinX 인앱 브라우저: 모든 프레임에 문서 시작 시 들어가는 스크립트.
 *  - 영상 상태를 앱으로 알림 (재생/일시정지/끝남/크기)
 *  - 작은 창(PIP) 모드: 영상 하나만 화면 가득 보이게 (iframe 안 영상이면 바깥 문서는 그 iframe 을 가득 채움)
 *  - 팝업(window.open) 가로채기, 링크 클릭 기록(링크 납치 판별용), 광고 자리 숨김
 *  - 다음 영상 찾기 (최상위 문서)
 * __MXB__ 는 앱이 설치마다 정하는 브리지 이름으로 바뀐다.
 */
(function () {
  'use strict';
  var KEY = '__MXB__';
  if (window[KEY + '_on']) return;
  window[KEY + '_on'] = 1;
  var B = window[KEY];
  var isTop = window === window.top;
  var opt = { pip: false, adblock: true, popups: true, autoplay: false };

  function send(o) {
    try {
      if (B) B.postMessage(JSON.stringify(o));
    } catch (e) {}
  }

  // 문서 시작 시점엔 <html> 이 아직 없을 수 있다
  function whenRoot(fn) {
    if (document.documentElement) return fn();
    var mo = new MutationObserver(function () {
      if (document.documentElement) {
        mo.disconnect();
        fn();
      }
    });
    mo.observe(document, { childList: true });
  }

  /* ---------- 팝업 ---------- */
  var realOpen = window.open;
  window.open = function (u) {
    if (!opt.popups) return realOpen.apply(window, arguments);
    var url = '';
    try {
      url = u ? String(new URL(u, location.href)) : '';
    } catch (e) {}
    send({ t: 'popup', url: url, gesture: !!(navigator.userActivation && navigator.userActivation.isActive) });
    return null;
  };

  /* ---------- 클릭한 링크 기록 (가장 먼저 등록되는 캡처 리스너) ---------- */
  window.addEventListener(
    'click',
    function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      send({ t: 'tap', href: a ? a.href : '' });
    },
    true
  );

  /* ---------- 광고 자리 숨김 ---------- */
  var AD_CSS =
    'ins.adsbygoogle,.adsbygoogle,[id^="div-gpt-ad"],[id^="google_ads_iframe"],iframe[src*="doubleclick.net"],iframe[src*="googlesyndication"],' +
    'iframe[src*="exoclick"],iframe[src*="juicyads"],iframe[src*="adsterra"],iframe[src*="popads"],iframe[src*="trafficjunky"],' +
    '[data-ad-slot],[data-ad-unit],[data-google-query-id],amp-ad,amp-embed[type="ad"],.ad-banner,.ad_banner,.ad-slot,.ad-container,.ads-container,' +
    '.advertisement,.adsbox,.ad-wrapper,#ad-banner,#ad_banner{display:none!important}';
  var adStyle = null;
  function applyAd() {
    if (opt.adblock && !adStyle) {
      adStyle = document.createElement('style');
      adStyle.textContent = AD_CSS;
      whenRoot(function () {
        if (adStyle) (document.head || document.documentElement).appendChild(adStyle);
      });
    } else if (!opt.adblock && adStyle) {
      adStyle.remove();
      adStyle = null;
    }
  }
  applyAd();

  /* ---------- 영상 ---------- */
  var PIP_CSS =
    'html.mxpip,html.mxpip body{background:#000!important;overflow:hidden!important}' +
    'html.mxpip body{visibility:hidden!important}' +
    'html.mxpip .mxanc{transform:none!important;filter:none!important;contain:none!important;will-change:auto!important;' +
    'clip-path:none!important;opacity:1!important;visibility:hidden!important;animation:none!important}' +
    'html.mxpip .mxv{visibility:visible!important;position:fixed!important;left:0!important;top:0!important;right:auto!important;bottom:auto!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;' +
    'margin:0!important;padding:0!important;border:0!important;z-index:2147483647!important;object-fit:contain!important;background:#000!important;' +
    'transform:none!important;opacity:1!important;display:block!important;clip-path:none!important}';
  var pipStyle = null;
  var cur = null;
  var marked = null;
  var anc = [];

  function area(el) {
    var r = el.getBoundingClientRect();
    return r.width * r.height;
  }
  function pick() {
    var vs = document.querySelectorAll('video');
    var best = null;
    var bs = -1;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      var s = area(v) + (!v.paused && !v.ended ? 1e8 : 0) + (v.readyState > 0 ? 1e7 : 0);
      if (s > bs) {
        bs = s;
        best = v;
      }
    }
    return best;
  }
  function report(v, ev) {
    send({
      t: 'video',
      ev: ev,
      playing: !v.paused && !v.ended,
      ended: !!v.ended,
      dur: isFinite(v.duration) ? v.duration : 0,
      time: v.currentTime || 0,
      w: v.videoWidth || 0,
      h: v.videoHeight || 0,
    });
  }
  ['play', 'playing', 'pause', 'ended', 'loadedmetadata'].forEach(function (n) {
    document.addEventListener(
      n,
      function (e) {
        var v = e.target;
        if (!(v instanceof HTMLVideoElement)) return;
        // 너무 작은 영상(광고 썸네일 등)은 무시
        if (area(v) < 120 * 68 && v !== cur && !(marked && marked === v)) return;
        if (n === 'play' || n === 'playing' || !cur || !cur.isConnected) cur = v;
        if (v !== cur) return;
        report(v, n);
        if (opt.pip && (n === 'play' || n === 'playing')) focus(true);
      },
      true
    );
  });

  function mark(el) {
    if (marked === el) return;
    unmark();
    if (!pipStyle) {
      pipStyle = document.createElement('style');
      pipStyle.textContent = PIP_CSS;
      (document.head || document.documentElement).appendChild(pipStyle);
    }
    marked = el;
    el.classList.add('mxv');
    for (var p = el.parentElement; p; p = p.parentElement) {
      p.classList.add('mxanc');
      anc.push(p);
    }
    document.documentElement.classList.add('mxpip');
  }
  function unmark() {
    if (marked) marked.classList.remove('mxv');
    for (var i = 0; i < anc.length; i++) anc[i].classList.remove('mxanc');
    anc = [];
    marked = null;
    document.documentElement.classList.remove('mxpip');
  }
  function up(on) {
    if (isTop) return;
    try {
      window.parent.postMessage({ __mxf: KEY, on: on }, '*');
    } catch (e) {}
  }
  function focus(on) {
    if (!on) {
      unmark();
      up(false);
      return;
    }
    var v = cur && cur.isConnected ? cur : pick();
    if (v) {
      mark(v);
      up(true);
    }
  }
  // 안쪽 프레임이 "내 영상을 띄워 줘" 하면 그 iframe 을 가득 채운다
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.__mxf !== KEY) return;
    var frs = document.querySelectorAll('iframe,frame');
    var fr = null;
    for (var i = 0; i < frs.length; i++)
      if (frs[i].contentWindow === e.source) {
        fr = frs[i];
        break;
      }
    if (!fr) return;
    if (d.on) {
      if (!(marked && marked.tagName === 'VIDEO' && !marked.paused)) mark(fr);
      up(true);
    } else if (marked === fr) {
      unmark();
      up(false);
    }
  });

  /* ---------- 자동 재생 (다음 영상으로 넘어왔을 때) ---------- */
  var PLAY_BTN =
    '.ytp-large-play-button,.vjs-big-play-button,.jw-display-icon-display,.plyr__control--overlaid,.mejs__overlay-button,' +
    '.fp-play,.dplayer-mobile-play,.art-control-play,[aria-label="Play"],[aria-label="재생"],[aria-label*="play" i][role="button"],button[class*="play" i]';
  var autoTimer = 0;
  function tryAutoplay() {
    var t0 = Date.now();
    var clicked = false;
    clearInterval(autoTimer);
    autoTimer = setInterval(function () {
      var v = pick();
      if (v && !v.paused && !v.ended) return clearInterval(autoTimer);
      if (Date.now() - t0 > 12000) return clearInterval(autoTimer);
      if (v && area(v) >= 160 * 90) {
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      }
      if (!clicked && Date.now() - t0 > 1500) {
        var b = document.querySelector(PLAY_BTN);
        if (b && area(b) > 0) {
          clicked = true;
          try {
            b.click();
          } catch (e) {}
        }
      }
    }, 500);
  }

  function media(c) {
    var v = cur && cur.isConnected ? cur : pick();
    if (!v) return;
    if (c === 'toggle') c = v.paused || v.ended ? 'play' : 'pause';
    if (c === 'play') {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } else if (c === 'pause') v.pause();
    else if (c === 'fwd') v.currentTime = Math.min((v.duration || 1e9) - 0.2, v.currentTime + 10);
    else if (c === 'rew') v.currentTime = Math.max(0, v.currentTime - 10);
  }

  /* ---------- 다음 영상 찾기 (최상위 문서) ---------- */
  function clean(u) {
    return String(u).split('#')[0];
  }
  var IDQ = ['v', 'id', 'vid', 'no', 'idx', 'wr_id', 'video', 'viewkey'];
  function shape(u) {
    var x;
    try {
      x = new URL(u, location.href);
    } catch (e) {
      return null;
    }
    if (x.host !== location.host || !/^https?:$/.test(x.protocol)) return null;
    var segs = x.pathname
      .split('/')
      .filter(Boolean)
      .slice(0, 3)
      .map(function (s) {
        return /\d/.test(s) || s.length >= 8 ? '*' : s.toLowerCase();
      });
    var q = IDQ.filter(function (k) {
      return x.searchParams.has(k);
    }).join(',');
    return segs.length + ':' + segs.join('/') + '?' + q;
  }
  var NEXT_RE = /(^|\b)(next|up ?next|다음)(\b|$)/i;
  var REL_RE = /related|recommend|suggest|next|playlist|watch-?list|sidebar|추천|관련|다음/i;
  function inRelated(a) {
    for (var p = a, i = 0; p && i < 8; p = p.parentElement, i++) {
      var s = (p.id || '') + ' ' + (typeof p.className === 'string' ? p.className : '');
      if (REL_RE.test(s)) return true;
    }
    return false;
  }
  function findNext(visited) {
    var here = clean(location.href);
    var seen = {};
    (visited || []).forEach(function (u) {
      seen[clean(u)] = 1;
    });
    seen[here] = 1;
    var want = shape(here);
    if (!want) return '';
    var as = document.querySelectorAll('a[href]');
    var best = '';
    var bs = -1;
    for (var i = 0; i < as.length; i++) {
      var a = as[i];
      var href = clean(a.href);
      if (seen[href] || shape(href) !== want) continue;
      var r = a.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      var label = (a.getAttribute('aria-label') || '') + ' ' + (a.title || '') + ' ' + (a.textContent || '').slice(0, 60);
      var s = 1000 - Math.min(i, 999) / 1000; // 같으면 문서 앞쪽
      if (NEXT_RE.test(label) || a.rel === 'next') s += 5000;
      if (a.querySelector('img,picture,video,[style*="background-image"]')) s += 2000;
      if (inRelated(a)) s += 3000;
      if (s > bs) {
        bs = s;
        best = href;
      }
    }
    return best;
  }

  /* ---------- 앱 → 프레임 ---------- */
  if (B)
    B.onmessage = function (ev) {
      var m;
      try {
        m = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (m.t === 'opt') {
        for (var k in m.o) opt[k] = m.o[k];
        applyAd();
        if (opt.autoplay) tryAutoplay();
        if (cur && cur.isConnected) report(cur, 'sync');
      } else if (m.t === 'pip') {
        opt.pip = !!m.on;
        focus(opt.pip);
      } else if (m.t === 'media') {
        media(m.c);
      } else if (m.t === 'next') {
        send({ t: 'next', url: findNext(m.visited) });
      }
    };
  send({ t: 'hello', top: isTop });
})();
