/* ==========================================================================
   光影工具箱 · 应用外壳与工具注册表
   ========================================================================== */
(function (root) {
  'use strict';

  var STORAGE_KEY_THEME = 'phototoolbox.theme.v1';
  var tools = [];
  var activeToolId = null;
  var activeCleanup = null;
  var toastTimer = null;
  var audioCtx = null;

  function registerTool(def) {
    if (!def || !def.id || typeof def.render !== 'function') {
      throw new Error('Invalid tool definition: id and render() are required.');
    }
    tools.push(def);
  }

  function getStoredTheme() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {}
    return 'dark';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f4f6' : '#0c0e11');

    var icon = document.getElementById('themeIcon');
    var label = document.getElementById('themeLabel');
    if (icon && label) {
      if (theme === 'light') {
        icon.textContent = '☾';
        label.textContent = '暗房模式';
      } else {
        icon.textContent = '☀';
        label.textContent = '强光模式';
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch (e) {}
  }

  function showToast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg || '已复制到剪贴板');
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || '已复制到剪贴板');
    } catch (e) {
      showToast('复制失败，请手动选择文字');
    }
    document.body.removeChild(ta);
  }

  function playTone(freq, durationMs, gainLevel) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq || 880;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(gainLevel || 0.08, audioCtx.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (durationMs || 120) / 1000);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (durationMs || 120) / 1000 + 0.02);
    } catch (e) {}
  }

  function playChime() {
    playTone(660, 140, 0.09);
    setTimeout(function () { playTone(880, 180, 0.1); }, 150);
    setTimeout(function () { playTone(1174, 300, 0.1); }, 320);
  }

  function setDrawerOpen(open) {
    document.body.classList.toggle('drawer-open', !!open);
    var btn = document.getElementById('mobileMenuBtn');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderNav() {
    var homeEl = document.getElementById('homeNav');
    var readyEl = document.getElementById('readyToolsNav');
    if (!homeEl || !readyEl) return;

    homeEl.innerHTML = '';
    readyEl.innerHTML = '';

    var readyCount = 0;
    tools.forEach(function (tool) {
      if (tool.group !== 'home') readyCount++;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-item' + (tool.id === activeToolId ? ' active' : '');
      btn.setAttribute('data-tool-id', tool.id);
      btn.innerHTML =
        '<span class="nav-item-icon" aria-hidden="true">' + (tool.icon || '◆') + '</span>' +
        '<span class="nav-item-text">' +
          '<span class="nav-item-name">' + tool.name + '</span>' +
          '<span class="nav-item-desc">' + (tool.shortDesc || '') + '</span>' +
        '</span>';

      btn.addEventListener('click', function () {
        setDrawerOpen(false);
        if (tool.externalUrl) {
          window.open(tool.externalUrl, '_blank', 'noopener,noreferrer');
          return;
        }
        activateTool(tool.id, true);
      });

      if (tool.group === 'home') {
        homeEl.appendChild(btn);
      } else {
        readyEl.appendChild(btn);
      }
    });

    var readyLabel = document.getElementById('readyToolsLabel');
    if (readyLabel) readyLabel.textContent = '摄影工具 (' + readyCount + ')';
  }

  function activateTool(id, updateHash) {
    var found = tools.find(function (t) { return t.id === id; }) || tools[0];
    if (!found) return;
    if (found.externalUrl) {
      window.open(found.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (typeof activeCleanup === 'function') {
      try { activeCleanup(); } catch (e) {}
      activeCleanup = null;
    }

    activeToolId = found.id;
    if (updateHash) {
      var targetHash = '#/' + found.id;
      if (location.hash !== targetHash) {
        location.hash = targetHash;
      }
    }

    var badge = document.getElementById('activeToolBadge');
    if (badge) badge.textContent = found.name;

    renderNav();

    var mount = document.getElementById('toolMount');
    if (mount) {
      mount.innerHTML = '';
      var cleanup = found.render(mount, {
        toast: showToast,
        copy: copyText,
        playTone: playTone,
        playChime: playChime,
        navigate: function (toolId) { activateTool(toolId, true); }
      });
      if (typeof cleanup === 'function') {
        activeCleanup = cleanup;
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function parseHashToolId() {
    var h = (location.hash || '').replace(/^#\/?/, '').trim();
    return h || null;
  }

  function boot() {
    applyTheme(getStoredTheme());

    var toggle = document.getElementById('themeToggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        var current = document.documentElement.getAttribute('data-theme');
        applyTheme(current === 'light' ? 'dark' : 'light');
      });
    }

    var brandHomeBtn = document.getElementById('brandHomeBtn');
    if (brandHomeBtn) {
      brandHomeBtn.addEventListener('click', function () {
        setDrawerOpen(false);
        activateTool('home', true);
      });
    }

    var mobileMenuBtn = document.getElementById('mobileMenuBtn');
    var mobileMenuClose = document.getElementById('mobileMenuClose');
    var navBackdrop = document.getElementById('navBackdrop');
    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', function () {
        setDrawerOpen(!document.body.classList.contains('drawer-open'));
      });
    }
    if (mobileMenuClose) {
      mobileMenuClose.addEventListener('click', function () {
        setDrawerOpen(false);
      });
    }
    if (navBackdrop) {
      navBackdrop.addEventListener('click', function () {
        setDrawerOpen(false);
      });
    }
    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && document.body.classList.contains('drawer-open')) {
        setDrawerOpen(false);
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 980 && document.body.classList.contains('drawer-open')) {
        setDrawerOpen(false);
      }
    });

    window.addEventListener('hashchange', function () {
      var hid = parseHashToolId();
      if (hid && hid !== activeToolId) {
        activateTool(hid, false);
      }
    });

    var initial = parseHashToolId() || 'home';
    activateTool(initial, false);
  }

  root.PhotoToolbox = {
    registerTool: registerTool,
    activateTool: activateTool,
    boot: boot,
    getTools: function () { return tools.slice(); }
  };
})(window);
