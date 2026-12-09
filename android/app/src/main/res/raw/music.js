/*
 * MuffinX 음악: 스포티파이 웹 플레이어(open.spotify.com) 안에서 도는 스크립트.
 * 문서 시작 때 들어가서
 *  - 데스크톱 크롬처럼 보이게 하고 (모바일이면 '앱에서 열기' 로 막힘)
 *  - 미디어 세션 핸들러 · 미디어 요소를 붙잡아 재생 상태와 곡 정보를 앱(__MXM__)에 알리고
 *  - 앱이 보내는 명령(재생 · 다음 · 이전 · 처음부터 · 시작)을 수행한다.
 * 스포티파이 앱 실행 링크(spotify: · intent:)는 네이티브가 막는다. 여기서는 그런 링크를 누르지 않는다.
 */
(function () {
  'use strict';
  if (window.__mxmLoaded) return;
  window.__mxmLoaded = true;
  var BRIDGE = window['__MXM__'];
  var host = location.hostname;

  // ── 데스크톱으로 보이게 (UA 는 네이티브가 바꾸고, JS 로 보이는 값만 맞춘다) ──
  try {
    Object.defineProperty(Navigator.prototype, 'platform', { get: function () { return 'Win32'; }, configurable: true });
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: function () { return 0; }, configurable: true });
    if (navigator.userAgentData) {
      var uad = navigator.userAgentData;
      var brands = uad.brands;
      var fake = {
        brands: brands,
        mobile: false,
        platform: 'Windows',
        getHighEntropyValues: function (hints) {
          return uad.getHighEntropyValues(hints).then(function (v) {
            v.mobile = false;
            v.platform = 'Windows';
            v.platformVersion = '10.0.0';
            v.model = '';
            return v;
          });
        },
        toJSON: function () { return { brands: brands, mobile: false, platform: 'Windows' }; },
      };
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: function () { return fake; }, configurable: true });
    }
  } catch (e) {}

  function post(o) {
    try {
      if (BRIDGE) BRIDGE.postMessage(JSON.stringify(o));
    } catch (e) {}
  }

  // 로그인 페이지 등 플레이어가 아닌 곳: 상태만 알린다
  if (host !== 'open.spotify.com') {
    var tell = function () { post({ t: 'state', ready: false, loggedIn: false, page: host }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tell);
    else tell();
    return;
  }

  // ── 미디어 세션: 사이트가 등록한 핸들러와 곡 정보를 가로챈다 ──
  var handlers = {};
  var meta = { title: '', artist: '' };
  try {
    var MS = window.MediaSession && MediaSession.prototype;
    if (MS) {
      var origSet = MS.setActionHandler;
      MS.setActionHandler = function (action, fn) {
        handlers[action] = fn;
        try { return origSet.call(this, action, fn); } catch (e) {}
      };
      var desc = Object.getOwnPropertyDescriptor(MS, 'metadata');
      if (desc && desc.set) {
        Object.defineProperty(MS, 'metadata', {
          configurable: true,
          get: function () { return desc.get.call(this); },
          set: function (m) {
            try {
              meta = { title: (m && m.title) || '', artist: (m && m.artist) || '' };
            } catch (e) {}
            desc.set.call(this, m);
            schedule();
          },
        });
      }
    }
  } catch (e) {}

  // ── 미디어 요소 (문서에 붙지 않은 것도 잡으려고 play 를 감싼다) ──
  var media = [];
  var wantVol = 0.7;
  function track(el) {
    if (media.indexOf(el) < 0) {
      media.push(el);
      ['play', 'playing', 'pause', 'ended', 'emptied'].forEach(function (ev) { el.addEventListener(ev, schedule); });
      el.addEventListener('error', function () {
        var err = el.error;
        // MEDIA_ERR_ENCRYPTED(5) / DRM 관련 실패
        if (err && (err.code === 5 || /drm|key|widevine|eme/i.test(err.message || ''))) post({ t: 'state', note: 'drm' });
      });
    }
    applyVol(el);
  }
  try {
    var origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      track(this);
      return origPlay.apply(this, arguments);
    };
    var vdesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
    // 사이트가 소리를 바꿔도 앱에서 정한 음악 소리 × 사이트 값으로 낸다
    if (vdesc && vdesc.set) {
      Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
        configurable: true,
        get: function () { return this.__mxSiteVol == null ? 1 : this.__mxSiteVol; },
        set: function (v) {
          this.__mxSiteVol = v;
          vdesc.set.call(this, Math.max(0, Math.min(1, v * wantVol)));
        },
      });
      var applyVolRaw = function (el) {
        var site = el.__mxSiteVol == null ? 1 : el.__mxSiteVol;
        try { vdesc.set.call(el, Math.max(0, Math.min(1, site * wantVol))); } catch (e) {}
      };
      window.__mxApplyVol = applyVolRaw;
    }
  } catch (e) {}
  function applyVol(el) {
    if (window.__mxApplyVol) window.__mxApplyVol(el);
  }
  function anyPlaying() {
    for (var i = 0; i < media.length; i++) {
      var m = media[i];
      if (!m.paused && !m.ended && m.readyState > 2) return true;
    }
    return false;
  }

  // ── 화면 요소 ──
  function q(sel) { return document.querySelector(sel); }
  function btn(id) { return q('[data-testid="' + id + '"]'); }
  function click(el) {
    if (!el || el.disabled) return false;
    el.click();
    return true;
  }
  function loggedIn() {
    if (btn('login-button') || btn('signup-button')) return false;
    if (btn('user-widget-link') || q('[data-testid="user-widget-name"]') || btn('user-widget-avatar')) return true;
    return null;
  }
  function domTitle() {
    var t = q('[data-testid="context-item-info-title"]') || q('[data-testid="now-playing-widget"] a[href*="/track/"]');
    var a = q('[data-testid="context-item-info-subtitles"]') || q('[data-testid="context-item-info-artist"]');
    return { title: t ? t.textContent.trim() : '', artist: a ? a.textContent.trim() : '' };
  }
  function playingDom() {
    var b = btn('control-button-playpause');
    if (!b) return false;
    // 일시정지 아이콘이 보이면 재생 중. 라벨은 언어마다 다르니 미디어 세션 상태를 먼저 본다
    try {
      if (navigator.mediaSession && navigator.mediaSession.playbackState === 'playing') return true;
      if (navigator.mediaSession && navigator.mediaSession.playbackState === 'paused') return false;
    } catch (e) {}
    var l = (b.getAttribute('aria-label') || '').toLowerCase();
    return /pause|일시정지|일시 정지/.test(l);
  }
  function position() {
    var p = btn('playback-position');
    if (!p) return -1;
    var parts = p.textContent.trim().split(':').map(Number);
    var s = 0;
    for (var i = 0; i < parts.length; i++) s = s * 60 + (parts[i] || 0);
    return s;
  }

  // ── 상태 알림 (바뀔 때만) ──
  var last = '';
  var timer = 0;
  function schedule() {
    if (timer) return;
    timer = setTimeout(function () {
      timer = 0;
      report();
    }, 150);
  }
  function report(extra) {
    var d = domTitle();
    var o = {
      t: 'state',
      ready: true,
      loggedIn: loggedIn(),
      playing: anyPlaying() || playingDom(),
      title: meta.title || d.title,
      artist: meta.artist || d.artist,
    };
    var k = JSON.stringify(o);
    if (k !== last || extra) {
      last = k;
      if (extra) o.note = extra;
      post(o);
    }
  }
  setInterval(report, 1000);

  // ── 이 브라우저에서 재생되게 (다른 기기에서 재생 중이면 이쪽으로 가져온다) ──
  function bringHere() {
    var bar = q('[data-testid="now-playing-bar"]');
    var txt = bar ? bar.textContent : '';
    if (!/(에서 재생 중|Playing on|Listening on)/i.test(txt)) return false;
    var dev = btn('control-button-npv') || q('[data-testid="devices-button"]') || q('button[aria-label*="기기"]') || q('button[aria-label*="evice"]');
    if (!dev) return false;
    dev.click();
    setTimeout(function () {
      var items = document.querySelectorAll('[role="dialog"] button, [data-testid*="device"] button, [data-testid*="device-picker"] li');
      for (var i = 0; i < items.length; i++) {
        if (/(이 웹 브라우저|This web browser|웹 브라우저|Web Player)/i.test(items[i].textContent)) {
          items[i].click();
          return;
        }
      }
    }, 700);
    return true;
  }

  // 반복 재생을 '전체 반복'으로 (목록이 끝나도 계속). 스포티파이 자동 재생도 켜져 있으면 비슷한 곡이 이어진다
  function ensureRepeat() {
    var r = btn('control-button-repeat');
    if (r && r.getAttribute('aria-checked') === 'false') r.click();
  }

  function waitFor(fn, ms, done) {
    var t0 = Date.now();
    (function loop() {
      var v = fn();
      if (v) return done(v);
      if (Date.now() - t0 > ms) return done(null);
      setTimeout(loop, 250);
    })();
  }

  var starting = false;
  function start() {
    if (starting) return;
    starting = true;
    var finish = function (ok) {
      starting = false;
      if (ok) ensureRepeat();
      report(ok ? 'started' : 'start-failed');
    };
    waitFor(function () { return btn('control-button-playpause'); }, 15000, function (pp) {
      if (!pp) return finish(false);
      if (bringHere()) return setTimeout(function () { playNow(finish); }, 2000);
      playNow(finish);
    });
  }
  function playNow(finish) {
    if (anyPlaying()) return finish(true);
    var pp = btn('control-button-playpause');
    // 지난번 곡이 걸려 있으면 그대로 이어서
    var hasTrack = !!(domTitle().title || meta.title);
    if (pp && !pp.disabled && hasTrack) {
      pp.click();
      return waitFor(anyPlaying, 6000, function (ok) {
        if (ok) return finish(true);
        playLiked(finish);
      });
    }
    playLiked(finish);
  }
  // 좋아요 표시한 곡 → 없으면 인기 차트 플레이리스트
  function playLiked(finish) {
    goPath('/collection/tracks', function () {
      waitFor(function () { return q('[data-testid="action-bar-row"] [data-testid="play-button"]'); }, 8000, function (b) {
        var empty = q('[data-testid="empty-state"]') || !q('[data-testid="tracklist-row"]');
        if (b && !empty) {
          b.click();
          var sh = btn('control-button-shuffle');
          if (sh && sh.getAttribute('aria-checked') === 'false') sh.click();
          return waitFor(anyPlaying, 8000, function (ok) { ok ? finish(true) : playChart(finish); });
        }
        playChart(finish);
      });
    });
  }
  function playChart(finish) {
    goPath('/playlist/37i9dQZF1DXcBWIGoYBM5M', function () {
      waitFor(function () { return q('[data-testid="action-bar-row"] [data-testid="play-button"]'); }, 8000, function (b) {
        if (!b) return finish(false);
        b.click();
        waitFor(anyPlaying, 8000, function (ok) { finish(!!ok); });
      });
    });
  }
  // 새로고침 없이 이동 (재생이 끊기지 않게): 사이트의 라우터가 잡는 링크를 눌러 보고, 안 되면 history API
  function goPath(path, cb) {
    if (location.pathname === path) return cb();
    var a = q('a[href="' + path + '"]');
    if (a) a.click();
    else {
      history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    setTimeout(cb, 600);
  }

  function prev() {
    var b = btn('control-button-skip-back');
    // 스포티파이: 3초가 지났으면 '이전' 이 처음부터 → 한 번 더 눌러야 이전 곡
    if (position() > 3) {
      click(b) || (handlers.previoustrack && handlers.previoustrack({ action: 'previoustrack' }));
      setTimeout(function () {
        click(btn('control-button-skip-back')) || (handlers.previoustrack && handlers.previoustrack({ action: 'previoustrack' }));
      }, 350);
    } else click(b) || (handlers.previoustrack && handlers.previoustrack({ action: 'previoustrack' }));
  }
  function restart() {
    if (handlers.seekto) {
      try {
        handlers.seekto({ action: 'seekto', seekTime: 0 });
        return;
      } catch (e) {}
    }
    // 3초 이상 지났을 때 '이전' 은 처음부터
    if (position() > 3) click(btn('control-button-skip-back'));
  }
  function logout() {
    var u = btn('user-widget-link');
    if (u) {
      u.click();
      setTimeout(function () {
        var o = q('[data-testid="user-widget-dropdown-logout"]');
        if (o) o.click();
        else location.href = 'https://www.spotify.com/logout/';
      }, 500);
    } else location.href = 'https://www.spotify.com/logout/';
  }

  window['__MXM__c'] = function (c, arg) {
    switch (c) {
      case 'play':
        if (!anyPlaying()) click(btn('control-button-playpause')) || (handlers.play && handlers.play({ action: 'play' }));
        break;
      case 'pause':
        if (anyPlaying() || playingDom()) click(btn('control-button-playpause')) || (handlers.pause && handlers.pause({ action: 'pause' }));
        break;
      case 'toggle':
        if (!btn('control-button-playpause') || (!domTitle().title && !meta.title)) start();
        else click(btn('control-button-playpause'));
        break;
      case 'next':
        click(btn('control-button-skip-forward')) || (handlers.nexttrack && handlers.nexttrack({ action: 'nexttrack' }));
        break;
      case 'prev':
        prev();
        break;
      case 'restart':
        restart();
        break;
      case 'start':
        start();
        break;
      case 'login':
        var lb = btn('login-button');
        if (lb) lb.click();
        else location.href = 'https://accounts.spotify.com/login?continue=' + encodeURIComponent('https://open.spotify.com/');
        break;
      case 'logout':
        logout();
        break;
      case 'vol':
        wantVol = Math.max(0, Math.min(1, Number(arg)));
        media.forEach(applyVol);
        break;
    }
    setTimeout(report, 400);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { report(); });
  else report();
})();
