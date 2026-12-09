// ==UserScript==
// @name         学习通考试 允许复制粘贴（v3 全量解除）
// @namespace    https://local.dsh/chaoxing-paste
// @version      3.0
// @homepageURL  https://github.com/fyhbauyg/chaoxing-paste-unblock
// @supportURL   https://github.com/fyhbauyg/chaoxing-paste-unblock/issues
// @downloadURL  https://raw.githubusercontent.com/fyhbauyg/chaoxing-paste-unblock/main/chaoxing-paste-unblock.user.js
// @updateURL    https://raw.githubusercontent.com/fyhbauyg/chaoxing-paste-unblock/main/chaoxing-paste-unblock.user.js
// @description  主页面 + UEditor iframe 每个 realm 都放行：丢弃站点的 paste/copy/cut/selectstart 监听，Ctrl+C/V/X 不被 keydown 拦截，强制文本可选中；粘贴被页面取消时自动补插文本。诊断看 window.__dshPasteDiag。
// @author       Little Code Sauce
// @match        *://*.chaoxing.com/*
// @match        *://*.chaoxing.net/*
// @match        *://*.xinghuo.com/*
// @grant        none
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ---------- 诊断计数器：控制台输入 __dshPasteDiag 查看 ----------
  var DIAG = { v: '3.0', realms: 0, frames: 0, dropped: 0, pasteAllowed: 0, repaired: 0, keyFellBack: 0 };
  try { window.__dshPasteDiag = DIAG; } catch (e) {}

  // 主 realm 的原始 addEventListener：注册我们自己的监听时用它，避免被自己的过滤器拦掉
  var RAW_ADD = EventTarget.prototype.addEventListener;
  var RAW_REMOVE = EventTarget.prototype.removeEventListener;

  // 这些事件类型对页面只用于封锁，直接丢弃页面的注册
  var DROP_TYPES = { paste: 1, copy: 1, cut: 1, selectstart: 1 };

  function isBlockedKey(e) {
    return !!(e && (e.ctrlKey || e.metaKey) && /^[cvx]$/i.test(String(e.key || '')));
  }
  function isPasteInput(e) { return !!(e && e.inputType === 'insertFromPaste'); }
  function norm(s) { return String(s || '').replace(/\s+/g, ''); }

  function editableOf(doc) {
    var ae = null;
    try { ae = doc.activeElement; } catch (e) { return null; }
    if (!ae) return null;
    if (ae.isContentEditable) return ae;
    var tag = String(ae.tagName || '');
    if (/^textarea$/i.test(tag)) return ae;
    if (/^input$/i.test(tag)) {
      var t = String(ae.type || 'text').toLowerCase();
      if (/^(text|search|url|email|password|number|tel|date|time|month|week|datetime-local)$/.test(t)) return ae;
    }
    return null;
  }

  function textOf(el) {
    if (!el) return '';
    if (/^(textarea|input)$/i.test(String(el.tagName || ''))) return el.value || '';
    return el.textContent || '';
  }

  // 绕过页面对 execCommand 的覆写，直接用原型方法插入文本
  function insertInto(doc, text) {
    var el = editableOf(doc);
    if (!el || !text) return false;
    try {
      var w = doc.defaultView;
      var proto = w && w.Document && w.Document.prototype;
      if (proto && proto.execCommand) return !!proto.execCommand.call(doc, 'insertText', false, text);
      return !!doc.execCommand('insertText', false, text);
    } catch (e) { return false; }
  }

  // 页面若用 input/延时清空来反粘贴：粘贴后 60ms/300ms 检查文本还在不在，不在就补插
  function repairPaste(doc, text) {
    var probe = norm(text).slice(0, 10);
    if (!probe) return;
    [60, 300].forEach(function (delay) {
      setTimeout(function () {
        try {
          var el = editableOf(doc);
          if (!el) return;
          if (norm(textOf(el)).indexOf(probe) === -1 && insertInto(doc, text)) DIAG.repaired++;
        } catch (e) {}
      }, delay);
    });
  }

  function clipboardFallback(win, doc) {
    try {
      if (win.navigator && win.navigator.clipboard && win.navigator.clipboard.readText) {
        win.navigator.clipboard.readText().then(function (t) {
          if (t && insertInto(doc, t)) DIAG.repaired++;
        }).catch(function () {});
      }
    } catch (e) {}
  }

  // ---------- 给一个 window realm（主页面或 iframe）装上全部防护 ----------
  function installRealm(win) {
    if (!win || win.__dshPasteV3) return;
    var doc = null;
    try { doc = win.document; } catch (e) { return; }
    if (!doc) return;
    win.__dshPasteV3 = true;
    DIAG.realms++;

    // A. 过滤该 realm 里【之后】注册的页面监听器
    try {
      var et = win.EventTarget.prototype;
      var rawAdd = et.addEventListener;
      var rawRemove = et.removeEventListener;
      var wrappers = new WeakMap();
      et.addEventListener = function (type, fn, opts) {
        var t = String(type).toLowerCase();
        if (DROP_TYPES[t]) { DIAG.dropped++; return undefined; }
        if ((t === 'keydown' || t === 'beforeinput') && typeof fn === 'function') {
          var gate = t === 'keydown' ? isBlockedKey : isPasteInput;
          var w = function (e) { if (gate(e)) { DIAG.dropped++; return; } return fn.apply(this, arguments); };
          wrappers.set(fn, w);
          return rawAdd.call(this, type, w, opts);
        }
        return rawAdd.call(this, type, fn, opts);
      };
      et.removeEventListener = function (type, fn, opts) {
        if (typeof fn === 'function' && wrappers.has(fn)) fn = wrappers.get(fn);
        return rawRemove.call(this, type, fn, opts);
      };
    } catch (e) {}

    // B. 安全网：window 捕获阶段、最先注册，页面后续任何监听都到不了
    //    （只 stopPropagation，不 preventDefault，浏览器默认复制/粘贴照常执行）
    try {
      rawAdd.call(win, 'paste', function (e) {
        var canceled = e.defaultPrevented;
        var text = '';
        try { text = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; } catch (err) {}
        e.stopImmediatePropagation();
        DIAG.pasteAllowed++;
        if (text) {
          if (canceled && insertInto(doc, text)) DIAG.repaired++;
          repairPaste(doc, text);
        }
      }, true);

      ['copy', 'cut', 'selectstart'].forEach(function (t) {
        rawAdd.call(win, t, function (e) { DIAG.dropped++; e.stopImmediatePropagation(); }, true);
      });

      // Ctrl+C/V/X：不阻止浏览器默认动作，只挡住页面在 keydown 上的拦截
      rawAdd.call(win, 'keydown', function (e) {
        if (!isBlockedKey(e)) return;
        if (e.defaultPrevented) { DIAG.keyFellBack++; clipboardFallback(win, doc); }
        else e.stopImmediatePropagation();
      }, true);

      // 页面若用 beforeinput(insertFromPaste) 拦截：挡住它的处理器，默认插入不受影响
      rawAdd.call(win, 'beforeinput', function (e) {
        if (isPasteInput(e)) { DIAG.dropped++; e.stopImmediatePropagation(); }
      }, true);
    } catch (e) {}

    // C. 强制可选中（很多站用 user-select:none 禁复制）
    injectStyle(win);
  }

  function injectStyle(win) {
    try {
      var d = win.document;
      if (!d || d.getElementById('__dsh_select_style')) return;
      var st = d.createElement('style');
      st.id = '__dsh_select_style';
      st.textContent = '*{-webkit-user-select:text!important;user-select:text!important;}';
      (d.head || d.documentElement).appendChild(st);
    } catch (e) {}
  }

  function stripInline(node) {
    if (!node || node.nodeType !== 1 || !node.hasAttribute) return;
    ['onpaste', 'oncopy', 'oncut', 'onselectstart'].forEach(function (a) {
      try { node.removeAttribute(a); } catch (e) {}
    });
    var list = node.querySelectorAll && node.querySelectorAll('[onpaste],[oncopy],[oncut],[onselectstart]');
    if (list) for (var i = 0; i < list.length; i++) {
      ['onpaste', 'oncopy', 'oncut', 'onselectstart'].forEach(function (a) {
        try { list[i].removeAttribute(a); } catch (e) {}
      });
    }
  }

  // ---------- 扫描所有 iframe（UEditor 答题框在 iframe 里，事件不经过主 window） ----------
  function hookFrames(win, depth) {
    if (!win || depth > 6) return;
    installRealm(win);
    var list = null;
    try { list = win.document.querySelectorAll('iframe,frame'); } catch (e) { return; }
    for (var i = 0; i < list.length; i++) {
      (function (f) {
        if (f.__dshHooked) return;
        f.__dshHooked = true;
        DIAG.frames++;
        try { if (f.contentWindow) hookFrames(f.contentWindow, depth + 1); } catch (e) {}
        try {
          RAW_ADD.call(f, 'load', function () {
            try { hookFrames(f.contentWindow, depth + 1); } catch (e) {}
          });
        } catch (e) {}
      })(list[i]);
    }
  }

  // ---------- 启动 ----------
  installRealm(window);

  function boot() {
    injectStyle(window);
    hookFrames(window, 0);
    stripInline(document.documentElement);
    if (window.MutationObserver) {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var nodes = muts[i].addedNodes;
          for (var j = 0; j < nodes.length; j++) {
            var n = nodes[j];
            if (n.nodeType !== 1) continue;
            if (/^(iframe|frame)$/i.test(n.tagName || '')) {
              try { if (n.contentWindow) hookFrames(n.contentWindow, 1); } catch (e) {}
              try { RAW_ADD.call(n, 'load', function () { try { hookFrames(this.contentWindow, 1); } catch (e) {} }); } catch (e) {}
            }
            stripInline(n);
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, true);
  } else {
    boot();
  }
  RAW_ADD.call(window, 'load', function () { hookFrames(window, 0); injectStyle(window); }, true);

  // 兜底轮询：编辑器 iframe 常是动态创建/换源的，1.5s 扫一次，已装的会跳过
  setInterval(function () { hookFrames(window, 0); }, 1500);

  try {
    console.info('%c[dsh-paste]%c v3 已安装，诊断：__dshPasteDiag', 'color:#2b8a3e;font-weight:bold', '');
  } catch (e) {}
})();