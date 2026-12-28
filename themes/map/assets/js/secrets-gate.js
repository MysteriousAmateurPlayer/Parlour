/* ==========================================================================
   另一个维度 · 页面门禁（含加密层）
   --------------------------------------------------------------------------
   两层：
     1) 仪式层：window.MapSecrets 里的解锁状态（答对星星题 → 钥匙 → 点灯）
     2) 加密层：若页面里存在 #secrets-sealed 密文，则内容本身是 AES-256-GCM 加密的，
        必须输入密码、由浏览器本地解密后才渲染。密码不落盘、不上传。

   为什么要有第二层：仪式层只是把内容加个 hidden 藏起来，正文仍在 HTML 里，
   会按 F12 的人直接就能读到。加密之后页面里只有密文，没有密码在数学上解不开。

   「重新上锁」：清掉钥匙、解锁标记与会话里的密码，回到最初的入口。
   ========================================================================== */
(function () {
  'use strict';

  var S = window.MapSecrets;
  var root = document.querySelector('[data-secrets-gate]');
  if (!S || !root) return;

  var lock = root.querySelector('[data-secrets-lock]');
  var content = root.querySelector('[data-secrets-content]');
  var home = root.getAttribute('data-home') || '/';

  /* ---------- 密文读取 ---------- */
  var blob = null;
  var sealedEl = document.getElementById('secrets-sealed');
  if (sealedEl) {
    try { blob = JSON.parse(sealedEl.textContent); } catch (e) { blob = null; }
  }
  var unsealed = false;
  var sealBox = null;
  var PASS_KEY = 'map-secrets-pass';

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function unseal(pass) {
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.reject(new Error('这个浏览器不支持 Web Crypto（需要 https 或 localhost）'));
    }
    var enc = new TextEncoder();
    return window.crypto.subtle
      .importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return window.crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: b64ToBytes(blob.salt), iterations: blob.iter || 210000, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      })
      .then(function (key) {
        var ct = b64ToBytes(blob.ct);
        var tag = b64ToBytes(blob.tag);
        var data = new Uint8Array(ct.length + tag.length);
        data.set(ct, 0);
        data.set(tag, ct.length);
        return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(blob.iv) }, key, data);
      })
      .then(function (buf) { return new TextDecoder().decode(buf); });
  }

  /* ---------- 密码层 UI ---------- */
  function buildSealUI() {
    var box = document.createElement('div');
    box.className = 'seal';
    box.innerHTML =
      '<p class="seal__kicker">Sealed</p>' +
      '<h2 class="seal__title">这一层是封着的</h2>' +
      '<p class="seal__hint">内容用 AES-256-GCM 加密过，要到密码才解得开。' +
      '密码只在你这台机器上参与解密，不会被发到任何地方。</p>' +
      '<div class="seal__row">' +
      '<input class="seal__input" type="password" autocomplete="current-password" ' +
      'placeholder="输入密码" aria-label="密码">' +
      '<button class="btn btn--primary seal__go" type="button">解开</button>' +
      '</div>' +
      '<p class="seal__msg" role="status"></p>';
    return box;
  }

  function applyPlain(html) {
    content.innerHTML = html;
    unsealed = true;
    sealBox = null;
  }

  function attempt(pass, ui) {
    var msg = ui ? ui.querySelector('.seal__msg') : null;
    if (msg) msg.textContent = '正在解开…';
    return unseal(pass)
      .then(function (html) {
        try { sessionStorage.setItem(PASS_KEY, pass); } catch (e) {}
        applyPlain(html);
      })
      .catch(function (err) {
        try { sessionStorage.removeItem(PASS_KEY); } catch (e) {}
        if (msg) {
          msg.textContent = /Web Crypto/.test(String(err && err.message))
            ? String(err.message)
            : '密码不对，或者内容被改过。';
        }
      });
  }

  function showSeal() {
    if (sealBox || unsealed) return;
    sealBox = buildSealUI();
    content.appendChild(sealBox);

    var input = sealBox.querySelector('.seal__input');
    var go = sealBox.querySelector('.seal__go');
    function submit() { attempt(input.value || '', sealBox); }
    go.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    input.focus();

    // 同一次会话里已经解开过，就自动再来一次，省得反复敲
    var saved = null;
    try { saved = sessionStorage.getItem(PASS_KEY); } catch (e) {}
    if (saved) { input.value = saved; attempt(saved, sealBox); }
  }

  /* ---------- 门禁状态 ---------- */
  function paint() {
    var on = S.isUnlocked();
    if (lock) lock.hidden = on;
    if (content) content.hidden = !on;
    if (on && blob && !unsealed) showSeal();
    S.paintHeaderEntries();
  }

  var relock = root.querySelector('[data-secrets-relock]');
  if (relock) {
    relock.addEventListener('click', function () {
      try { sessionStorage.removeItem(PASS_KEY); } catch (e) {}
      S.putOn();
      paint();
      window.location.href = home;      // 回到首页，从头找那颗星星
    });
  }

  paint();
  // 弹窗里解锁后会整页跳转过来，这里再兜一次（比如从别的标签页解锁）
  window.addEventListener('pageshow', paint);
})();
