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
  // 유튜브: 광고 숨김·차단을 하면 플레이어가 멈추므로 끄고, 대신 '건너뛰기' 버튼을 자동으로 누른다
  var YT = /(^|\.)youtube\.com$/.test(location.hostname) || /(^|\.)youtube-nocookie\.com$/.test(location.hostname);
  var opt = { pip: false, adblock: true, popups: true, autoplay: false, vol: 1, mute: false };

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
    if (opt.adblock && !YT && !adStyle) {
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
  if (YT)
    setInterval(function () {
      var sk = document.querySelector('.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button,button[class*="skip-button" i],[id^="skip-button"] button');
      if (sk && sk.getBoundingClientRect().width > 0) {
        try {
          sk.click();
        } catch (e) {}
      }
    }, 700);

  /* ---------- 음량 (앱 상단 소리 메뉴의 '브라우저 소리') ---------- */
  function applyVol(el) {
    try {
      if (Math.abs(el.volume - opt.vol) > 0.001) el.volume = opt.vol;
      if (opt.mute && !el.muted) el.muted = true;
      else if (!opt.mute && el.__mxMuted) el.muted = false;
      el.__mxMuted = opt.mute;
    } catch (e) {}
  }
  function applyVolAll() {
    var ms = document.querySelectorAll('video,audio');
    for (var i = 0; i < ms.length; i++) applyVol(ms[i]);
  }
  ['play', 'loadedmetadata'].forEach(function (n) {
    document.addEventListener(
      n,
      function (e) {
        if (e.target instanceof HTMLMediaElement) applyVol(e.target);
      },
      true
    );
  });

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
  /** 화면 안에 보이는 넓이 (쇼츠처럼 영상이 세로로 여러 개 쌓인 페이지에서 지금 보이는 것을 고르기 위해) */
  function vis(el) {
    var r = el.getBoundingClientRect();
    var w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    var h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h;
  }
  function pick() {
    var vs = document.querySelectorAll('video');
    var best = null;
    var bs = -1;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      var s = (v === marked ? area(v) : vis(v)) + area(v) / 1e4 + (!v.paused && !v.ended ? 1e8 : 0) + (v.readyState > 0 ? 1e7 : 0);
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
  // 반복 재생(쇼츠 등)이나 끝 직전에 멈추는 플레이어는 ended 가 안 온다 → 직접 판단
  var lastT = 0;
  var endedSent = null;
  function sendEnded(v) {
    var id = (v.currentSrc || v.src || '') + '|' + location.href;
    if (endedSent === id) return;
    endedSent = id;
    send({ t: 'video', ev: 'ended', playing: false, ended: true, dur: v.duration || 0, time: v.currentTime || 0, w: v.videoWidth || 0, h: v.videoHeight || 0 });
  }
  document.addEventListener(
    'timeupdate',
    function (e) {
      var v = e.target;
      if (!(v instanceof HTMLVideoElement) || v !== cur) return;
      var d = v.duration;
      if (isFinite(d) && d > 3) {
        if (lastT > d - 1.2 && v.currentTime < 1) sendEnded(v); // 처음으로 되감김 = 한 바퀴 끝
        else if (v.paused && v.currentTime >= d - 0.4) sendEnded(v);
      }
      lastT = v.currentTime;
    },
    true
  );
  document.addEventListener(
    'emptied',
    function (e) {
      if (e.target === cur) {
        endedSent = null;
        lastT = 0;
      }
    },
    true
  );

  var lastPlayEv = 0;
  ['play', 'playing', 'waiting', 'seeking'].forEach(function (n) {
    document.addEventListener(
      n,
      function (e) {
        if (e.target instanceof HTMLVideoElement) lastPlayEv = Date.now();
      },
      true
    );
  });
  ['play', 'playing', 'pause', 'ended', 'loadedmetadata', 'resize'].forEach(function (n) {
    document.addEventListener(
      n,
      function (e) {
        var v = e.target;
        if (!(v instanceof HTMLVideoElement)) return;
        // 너무 작은 영상(광고 썸네일 등)은 무시
        if (area(v) < 120 * 68 && v !== cur && !(marked && marked === v)) return;
        if (n === 'play' || n === 'playing' || !cur || !cur.isConnected) cur = v;
        if (v !== cur) return;
        if (n === 'ended') return sendEnded(v);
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
  /* 유튜브(최상위 문서)는 페이지를 전혀 건드리지 않는다. CSS 로 영상을 띄우면 플레이어가
   * 화면 배치가 바뀐 것을 보고 바로 멈춘다(쇼츠는 '지금 영상'이 바뀐 것으로 본다).
   * 대신 영상의 위치만 앱에 알려 주고, 앱이 웹뷰를 그 부분만 보이게 줄여서 그린다. */
  var RECT_MODE = YT && isTop;
  var rectTimer = 0;
  var lastRect = '';
  function sendRect() {
    var v = cur && cur.isConnected && area(cur) > 0 ? cur : pick();
    if (!v) return;
    var r = v.getBoundingClientRect();
    var k = [r.left, r.top, r.width, r.height, innerWidth, innerHeight].map(Math.round).join(',');
    if (k === lastRect) return;
    lastRect = k;
    send({ t: 'rect', x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight });
  }
  function rectWatch(on) {
    clearInterval(rectTimer);
    lastRect = '';
    if (!on) return send({ t: 'rect', off: true });
    sendRect();
    rectTimer = setInterval(sendRect, 400);
  }
  function focus(on) {
    if (RECT_MODE) return rectWatch(on);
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

  /* ---------- 유튜브 전용 ----------
   * 유튜브는 자체 플레이어가 재생을 관리한다. 바깥에서 재생 버튼을 누르거나 play()·음소거를 건드리면
   * 시작하자마자 멈추는 일이 생겨서, 유튜브 플레이어 API(playVideo·nextVideo)만 쓴다.
   * 쇼츠는 링크가 아니라 아래로 넘기는 방식이라 '다음'은 다음 쇼츠로 스크롤한다. */
  function ytShorts() {
    return YT && /^\/shorts\//.test(location.pathname);
  }
  function ytPlayerOf(v) {
    for (var p = v && v.parentElement; p; p = p.parentElement) if (typeof p.playVideo === 'function') return p;
    var mp = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
    return mp && typeof mp.playVideo === 'function' ? mp : null;
  }
  function ytPlay(v) {
    var mp = ytPlayerOf(v);
    if (mp) {
      try {
        mp.playVideo();
        return;
      } catch (e) {}
    }
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }
  function ytNext() {
    if (ytShorts()) {
      // 영상만 띄운 상태(작은 창)면 잠시 풀어야 쇼츠 목록이 제대로 넘어간다. 새 쇼츠가 재생되면 다시 잡힌다
      var wasPip = opt.pip;
      if (wasPip && !RECT_MODE) unmark();
      var b = document.querySelector(
        '#navigation-button-down button,button[aria-label="다음 동영상"],button[aria-label*="Next video" i],ytm-shorts-player-controls [aria-label*="다음"],[class*="navigation-button-down"] button'
      );
      var done = false;
      if (b && area(b) > 0) {
        try {
          b.click();
          done = true;
        } catch (e) {}
      }
      if (!done) {
        var v = cur && cur.isConnected ? cur : pick();
        for (var p = v && v.parentElement; p && p !== document.documentElement; p = p.parentElement) {
          var oy = getComputedStyle(p).overflowY;
          if (p.scrollHeight > p.clientHeight + 40 && /(auto|scroll)/.test(oy)) {
            p.scrollBy({ top: p.clientHeight, behavior: 'smooth' });
            done = true;
            break;
          }
        }
      }
      if (!done) {
        var se = document.scrollingElement || document.documentElement;
        if (se.scrollHeight > innerHeight + 40) {
          window.scrollBy({ top: innerHeight, behavior: 'smooth' });
          done = true;
        }
      }
      // 데스크톱 쇼츠는 아래 화살표 키로도 넘어간다
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40, bubbles: true }));
      } catch (e) {}
      if (wasPip)
        setTimeout(function () {
          if (opt.pip) focus(true);
        }, 900);
      return true;
    }
    var mp = ytPlayerOf(cur);
    if (mp && typeof mp.nextVideo === 'function') {
      try {
        mp.nextVideo();
        return true;
      } catch (e) {}
    }
    return false;
  }

  function play(v) {
    if (YT) return ytPlay(v);
    var p = v.play();
    if (p && p.catch)
      p.catch(function () {
        // 소리 있는 자동 재생이 막히면 음소거로 시작한 뒤 소리를 켠다
        if (v.muted) return;
        v.muted = true;
        var q = v.play();
        var unmute = function () {
          v.removeEventListener('playing', unmute);
          setTimeout(function () {
            v.muted = opt.mute;
          }, 300);
        };
        v.addEventListener('playing', unmute);
        if (q && q.catch) q.catch(function () {});
      });
  }
  function tryAutoplay() {
    var t0 = Date.now();
    var clicks = 0;
    var tries = 0;
    clearInterval(autoTimer);
    autoTimer = setInterval(function () {
      var v = pick();
      if (v && !v.paused && !v.ended) return clearInterval(autoTimer);
      if (Date.now() - t0 > 30000) {
        clearInterval(autoTimer);
        if (isTop) send({ t: 'autoplay', ok: false });
        return;
      }
      // 방금 재생·버퍼링 신호가 있었으면 플레이어가 스스로 시작하는 중 — 건드리지 않는다
      if (Date.now() - lastPlayEv < 2500) return;
      if (YT) {
        // 유튜브: 1.8초마다 한 번만 플레이어 API 로 재생 요청 (버튼 클릭 없음)
        if (v && Date.now() - t0 > 1200 + tries * 1800) {
          tries++;
          ytPlay(v);
        }
        return;
      }
      if (v && area(v) >= 160 * 90) play(v);
      // 플레이어가 재생 버튼을 눌러야 영상을 불러오는 경우
      if (clicks < 3 && Date.now() - t0 > 1500 + clicks * 4000) {
        var b = document.querySelector(PLAY_BTN);
        if (b && area(b) > 0) {
          clicks++;
          try {
            b.click();
          } catch (e) {}
        }
      }
    }, 600);
  }

  function media(c) {
    var v = cur && cur.isConnected ? cur : pick();
    if (!v) return;
    if (c === 'toggle') c = v.paused || v.ended ? 'play' : 'pause';
    if (c === 'play') play(v);
    else if (c === 'pause') v.pause();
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
        applyVolAll();
        if (opt.autoplay) tryAutoplay();
        if (cur && cur.isConnected) report(cur, 'sync');
      } else if (m.t === 'pip') {
        opt.pip = !!m.on;
        focus(opt.pip);
      } else if (m.t === 'media') {
        media(m.c);
      } else if (m.t === 'next') {
        if (YT && ytNext()) {
          send({ t: 'next', url: '', clicked: true });
          return;
        }
        var u = findNext(m.visited);
        if (!u) {
          // 링크가 없으면 사이트의 '다음' 버튼을 눌러 본다
          var nb = document.querySelector('.ytp-next-button,[aria-label*="다음 동영상"],[aria-label*="Next video" i],[aria-label="다음"],[aria-label="Next" i],[class*="next-video" i],[class*="btn-next" i]');
          if (nb && area(nb) > 0) {
            try {
              nb.click();
              send({ t: 'next', url: '', clicked: true });
              return;
            } catch (e) {}
          }
        }
        send({ t: 'next', url: u });
      }
    };
  send({ t: 'hello', top: isTop });
})();
