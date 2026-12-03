(() => {
  'use strict';

  const ns = (globalThis.__IG_VIEWER__ = globalThis.__IG_VIEWER__ || {});
  const { urlKey } = ns.platform;

  const HOST_ID = 'ig-image-viewer-host';
  const MIN_SCALE = 1;
  const MAX_SCALE = 8;
  const WHEEL_FACTOR = 1.15;
  const DBLCLICK_SCALE = 2;

  const OVERLAY_CSS = `
    * { box-sizing: border-box; }
    .backdrop {
      position: fixed; inset: 0; display: flex; align-items: center;
      justify-content: center; background: rgba(0, 0, 0, 0.92);
      overflow: hidden; cursor: zoom-out;
    }
    .viewer-img {
      flex-shrink: 0;
      max-width: 92vw; max-height: 88vh; transform-origin: center center;
      user-select: none; -webkit-user-drag: none;
      box-shadow: 0 8px 40px rgba(0, 0, 0, 0.6); cursor: default;
      will-change: transform;
      transition: opacity 0.12s ease;
    }
    .viewer-img.loading {
      opacity: 0;
    }
    .spinner {
      position: fixed; top: 50%; left: 50%;
      width: 36px; height: 36px; margin: -18px 0 0 -18px;
      border: 3px solid rgba(255, 255, 255, 0.22);
      border-top-color: #fff; border-radius: 50%;
      animation: igv-spin 0.75s linear infinite;
      pointer-events: none; z-index: 2;
    }
    .spinner[hidden] { display: none; }
    @keyframes igv-spin {
      to { transform: rotate(360deg); }
    }
    .toolbar {
      position: fixed; top: 16px; right: 16px; display: flex;
      gap: 10px; z-index: 3;
    }
    .btn {
      display: flex; align-items: center; justify-content: center;
      width: 42px; height: 42px; padding: 0; border: none; border-radius: 50%;
      background: rgba(255, 255, 255, 0.14); color: #fff; cursor: pointer;
      transition: background 0.15s ease, transform 0.15s ease, opacity 0.15s ease;
    }
    .btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.3); }
    .btn:active:not(:disabled) { transform: scale(0.94); }
    .btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .btn:disabled { opacity: 0.48; cursor: wait; }
    .btn.success { background: rgba(46, 160, 67, 0.8); }
    .nav {
      position: fixed; top: 50%; margin-top: -24px;
      width: 48px; height: 48px; z-index: 3;
    }
    .nav-prev { left: 16px; }
    .nav-next { right: 16px; }
    .nav[hidden], .status-pill[hidden] { display: none; }
    .status-pill {
      position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
      padding: 5px 14px; border-radius: 999px; background: rgba(0, 0, 0, 0.6);
      color: #fff; font: 13px/1.4 system-ui, -apple-system, sans-serif;
      z-index: 3; pointer-events: none; letter-spacing: 0.02em;
    }
    .toast {
      position: fixed; top: 70px; right: 16px;
      padding: 8px 14px; border-radius: 8px;
      background: rgba(24, 24, 28, 0.9); color: #fff;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
      z-index: 4; pointer-events: none;
      opacity: 0; transform: translateY(-6px);
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .toast.visible { opacity: 1; transform: translateY(0); }
    .toast.error { background: rgba(185, 28, 28, 0.92); }
  `;

  const ICONS = {
    rotate:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    copy:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    download:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    close:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    prev:
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    next:
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  };

  let host = null;
  let els = null;
  let galleryToken = 0;
  let toastTimer = null;
  let cachedBase = null;
  const preloadedUrls = new Set();

  const state = {
    open: false,
    url: '',
    scale: MIN_SCALE,
    rotation: 0,
    x: 0,
    y: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    pointerId: null,
    items: [],
    index: 0,
    usedFallback: false,
    downloading: false,
    copying: false,
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function isViewerNode(node) {
    return !!(host && node && node.getRootNode() === host.shadowRoot);
  }

  function showToast(message, isError) {
    if (!els) return;
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.toggle('error', !!isError);
    els.toast.classList.add('visible');
    toastTimer = setTimeout(() => {
      if (els) els.toast.classList.remove('visible');
    }, 2000);
  }

  function flashButtonSuccess(btn, originalIcon) {
    btn.classList.add('success');
    btn.innerHTML = ICONS.check;
    setTimeout(() => {
      if (!btn.isConnected) return;
      btn.classList.remove('success');
      btn.innerHTML = originalIcon;
    }, 1200);
  }

  function buildOverlay() {
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:none;';

    const shadow = host.attachShadow({ mode: 'open' });

    const sheet = new CSSStyleSheet();
    sheet.replaceSync(OVERLAY_CSS);
    shadow.adoptedStyleSheets = [sheet];

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';

    const img = document.createElement('img');
    img.className = 'viewer-img';
    img.alt = '';
    img.draggable = false;

    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    spinner.hidden = true;

    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';

    const rotateBtn = document.createElement('button');
    rotateBtn.className = 'btn';
    rotateBtn.type = 'button';
    rotateBtn.title = '旋轉 90° (R)';
    rotateBtn.setAttribute('aria-label', '旋轉 90°');
    rotateBtn.innerHTML = ICONS.rotate;

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn';
    copyBtn.type = 'button';
    copyBtn.title = '複製圖片 (C)';
    copyBtn.setAttribute('aria-label', '複製圖片');
    copyBtn.innerHTML = ICONS.copy;

    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'btn';
    downloadBtn.type = 'button';
    downloadBtn.title = '下載圖片 (D)';
    downloadBtn.setAttribute('aria-label', '下載圖片');
    downloadBtn.innerHTML = ICONS.download;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.type = 'button';
    closeBtn.title = '關閉 (Esc)';
    closeBtn.setAttribute('aria-label', '關閉');
    closeBtn.innerHTML = ICONS.close;

    const prevBtn = document.createElement('button');
    prevBtn.className = 'btn nav nav-prev';
    prevBtn.type = 'button';
    prevBtn.title = '上一張 (←)';
    prevBtn.setAttribute('aria-label', '上一張');
    prevBtn.hidden = true;
    prevBtn.innerHTML = ICONS.prev;

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn nav nav-next';
    nextBtn.type = 'button';
    nextBtn.title = '下一張 (→)';
    nextBtn.setAttribute('aria-label', '下一張');
    nextBtn.hidden = true;
    nextBtn.innerHTML = ICONS.next;

    const statusPill = document.createElement('div');
    statusPill.className = 'status-pill';
    statusPill.hidden = true;

    const toast = document.createElement('div');
    toast.className = 'toast';

    toolbar.append(rotateBtn, copyBtn, downloadBtn, closeBtn);
    backdrop.append(img);
    shadow.append(backdrop, spinner, toolbar, prevBtn, nextBtn, statusPill, toast);

    els = {
      shadow,
      backdrop,
      img,
      spinner,
      rotateBtn,
      copyBtn,
      downloadBtn,
      closeBtn,
      prevBtn,
      nextBtn,
      statusPill,
      toast,
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    rotateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      rotate();
    });
    copyBtn.addEventListener('click', copyImage);
    downloadBtn.addEventListener('click', download);
    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      step(-1);
    });
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      step(1);
    });
    img.addEventListener('dblclick', onDoubleClick);
    img.addEventListener('load', onImageLoad);
    img.addEventListener('error', onImageError);

    img.addEventListener('pointerdown', onPointerDown);
    img.addEventListener('pointermove', onPointerMove);
    img.addEventListener('pointerup', onPointerUp);
    img.addEventListener('pointercancel', onPointerUp);

    host.addEventListener('wheel', onWheel, { passive: false });

    (document.body || document.documentElement).appendChild(host);
  }

  function computeBaseSize() {
    const nw = els.img.naturalWidth;
    const nh = els.img.naturalHeight;
    if (!nw || !nh) return null;
    const swapped = state.rotation % 180 !== 0;
    const visualNw = swapped ? nh : nw;
    const visualNh = swapped ? nw : nh;
    const maxW = window.innerWidth * 0.92;
    const maxH = window.innerHeight * 0.88;
    const fit = Math.min(1, maxW / visualNw, maxH / visualNh);
    return {
      width: nw * fit,
      height: nh * fit,
      visualWidth: visualNw * fit,
      visualHeight: visualNh * fit,
    };
  }

  function refreshCachedBase() {
    cachedBase = computeBaseSize();
    return cachedBase;
  }

  function buildTransformString() {
    const parts = [];
    if (state.x !== 0 || state.y !== 0 || state.scale > MIN_SCALE) {
      parts.push(
        'translate3d(' + Math.round(state.x) + 'px, ' + Math.round(state.y) + 'px, 0)'
      );
    }
    if (state.rotation !== 0) {
      parts.push('rotate(' + state.rotation + 'deg)');
    }
    if (!cachedBase && state.scale > MIN_SCALE) {
      parts.push('scale(' + state.scale + ')');
    }
    return parts.join(' ');
  }

  function applyPanTransform() {
    els.img.style.transform = buildTransformString();
  }

  function applyLayoutAndTransform() {
    const base = refreshCachedBase();
    if (state.scale <= MIN_SCALE && state.rotation === 0) {
      els.img.style.maxWidth = '92vw';
      els.img.style.maxHeight = '88vh';
      els.img.style.width = '';
      els.img.style.height = '';
      els.img.style.transform = '';
    } else if (base) {
      els.img.style.maxWidth = 'none';
      els.img.style.maxHeight = 'none';
      els.img.style.width = Math.round(base.width * state.scale) + 'px';
      els.img.style.height = Math.round(base.height * state.scale) + 'px';
      els.img.style.transform = buildTransformString();
    } else {
      els.img.style.transform = buildTransformString();
    }

    updateCursor();
    updateStatusPill();
  }

  function updateCursor() {
    if (!els) return;
    els.img.style.cursor =
      state.scale > MIN_SCALE
        ? state.dragging
          ? 'grabbing'
          : 'grab'
        : 'zoom-in';
  }

  function clampPan() {
    const base = cachedBase || refreshCachedBase();
    const renderedWidth = base
      ? base.visualWidth * state.scale
      : els.img.offsetWidth * state.scale;
    const renderedHeight = base
      ? base.visualHeight * state.scale
      : els.img.offsetHeight * state.scale;
    const maxX = Math.max(0, (renderedWidth - window.innerWidth) / 2);
    const maxY = Math.max(0, (renderedHeight - window.innerHeight) / 2);
    state.x = clamp(state.x, -maxX, maxX);
    state.y = clamp(state.y, -maxY, maxY);
  }

  function zoomTo(targetScale, clientX, clientY) {
    const s0 = state.scale;
    const s1 = clamp(targetScale, MIN_SCALE, MAX_SCALE);
    if (s1 === s0) return;

    const k = s1 / s0;
    const cx = typeof clientX === 'number' ? clientX : window.innerWidth / 2;
    const cy = typeof clientY === 'number' ? clientY : window.innerHeight / 2;
    const dx = cx - window.innerWidth / 2;
    const dy = cy - window.innerHeight / 2;
    state.x = k * state.x + (1 - k) * dx;
    state.y = k * state.y + (1 - k) * dy;
    state.scale = s1;

    if (state.scale === MIN_SCALE) {
      state.x = 0;
      state.y = 0;
    }

    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  }

  function onWheel(e) {
    if (!state.open) return;
    e.preventDefault();
    e.stopPropagation();

    const factor = e.deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR;
    zoomTo(state.scale * factor, e.clientX, e.clientY);
  }

  function onDoubleClick(e) {
    if (!state.open) return;
    e.preventDefault();
    if (state.scale <= MIN_SCALE) {
      zoomTo(DBLCLICK_SCALE, e.clientX, e.clientY);
    } else {
      resetZoom();
    }
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    if (state.scale <= MIN_SCALE) return;
    e.preventDefault();
    state.dragging = true;
    state.pointerId = e.pointerId;
    state.dragStartX = e.clientX - state.x;
    state.dragStartY = e.clientY - state.y;
    els.img.setPointerCapture(e.pointerId);
    updateCursor();
  }

  function onPointerMove(e) {
    if (!state.dragging || e.pointerId !== state.pointerId) return;
    e.preventDefault();
    state.x = e.clientX - state.dragStartX;
    state.y = e.clientY - state.dragStartY;
    clampPan();
    applyPanTransform();
  }

  function onPointerUp(e) {
    if (!state.dragging || e.pointerId !== state.pointerId) return;
    state.dragging = false;
    state.pointerId = null;
    try {
      els.img.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }
    updateCursor();
  }

  function onImageLoad() {
    if (!state.open) return;
    els.spinner.hidden = true;
    els.img.classList.remove('loading');
    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  }

  function onImageError() {
    if (!state.open) return;
    const currentItem = state.items[state.index];
    if (
      currentItem &&
      currentItem.fallbackUrl &&
      !state.usedFallback &&
      currentItem.fallbackUrl !== state.url
    ) {
      state.usedFallback = true;
      state.url = currentItem.fallbackUrl;
      currentItem.url = currentItem.fallbackUrl;
      els.img.src = state.url;
      return;
    }
    els.spinner.hidden = true;
    els.img.classList.remove('loading');
    showToast('圖片載入失敗', true);
  }

  function resetZoom() {
    state.scale = MIN_SCALE;
    state.x = 0;
    state.y = 0;
    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  }

  function resetView() {
    state.scale = MIN_SCALE;
    state.rotation = 0;
    state.x = 0;
    state.y = 0;
    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  }

  function rotate() {
    if (!state.open) return;
    state.rotation = (state.rotation + 90) % 360;
    state.x = 0;
    state.y = 0;
    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  }

  function updateStatusPill() {
    if (!els) return;
    const total = state.items.length;
    const parts = [];
    if (total > 1) {
      parts.push(state.index + 1 + ' / ' + total);
    }
    if (state.scale > MIN_SCALE) {
      parts.push(Math.round(state.scale * 100) + '%');
    }
    if (state.rotation !== 0) {
      parts.push(state.rotation + '°');
    }
    els.statusPill.hidden = parts.length === 0;
    els.statusPill.textContent = parts.join(' · ');
  }

  function updateNav() {
    if (!els) return;
    const multi = state.items.length > 1;
    els.prevBtn.hidden = !multi;
    els.nextBtn.hidden = !multi;
    updateStatusPill();
  }

  function preloadAdjacent() {
    const total = state.items.length;
    if (total < 2) return;
    const indices = [
      (state.index + 1) % total,
      (state.index - 1 + total) % total,
    ];
    for (const idx of indices) {
      const item = state.items[idx];
      if (!item || !item.url || preloadedUrls.has(item.url)) continue;
      preloadedUrls.add(item.url);
      const preloader = new Image();
      preloader.src = item.url;
    }
  }

  function showImage(index) {
    const total = state.items.length;
    if (!total) return;

    state.index = ((index % total) + total) % total;
    const item = state.items[state.index];
    state.url = item.url;
    state.usedFallback = false;
    state.scale = MIN_SCALE;
    state.rotation = 0;
    state.x = 0;
    state.y = 0;
    state.dragging = false;
    state.pointerId = null;
    cachedBase = null;

    els.img.classList.add('loading');
    els.spinner.hidden = false;
    els.img.src = state.url;

    if (els.img.complete && els.img.naturalWidth > 0) {
      onImageLoad();
    } else {
      applyLayoutAndTransform();
    }

    updateNav();
    preloadAdjacent();
  }

  function step(delta) {
    if (state.items.length < 2) return;
    showImage(state.index + delta);
  }

  function applyItems(items, fallbackKey) {
    if (!items || !items.length) return;

    const merged = [];
    const seen = new Set();
    for (const item of state.items.concat(items)) {
      if (!item || !item.url) continue;
      const key = urlKey(item.url);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    if (merged.length === state.items.length) return;

    const currentKey = state.url ? urlKey(state.url) : '';
    state.items = merged;
    let index = state.items.findIndex((it) => urlKey(it.url) === currentKey);
    if (index < 0 && fallbackKey) {
      index = state.items.findIndex((it) => urlKey(it.url) === fallbackKey);
    }
    state.index = index >= 0 ? index : 0;
    updateNav();
    preloadAdjacent();
  }

  function openGallery(items, index) {
    if (!host) buildOverlay();
    galleryToken++;
    state.items = (items || []).filter((it) => it && it.url);
    if (!state.items.length) return 0;

    state.open = true;
    host.style.display = 'block';
    showImage(clamp(index, 0, state.items.length - 1));
    return galleryToken;
  }

  function close() {
    if (!host) return;
    galleryToken++;
    host.style.display = 'none';
    state.open = false;
    state.dragging = false;
    state.pointerId = null;
    state.scale = MIN_SCALE;
    state.rotation = 0;
    state.x = 0;
    state.y = 0;
    state.items = [];
    state.index = 0;
    state.usedFallback = false;
    cachedBase = null;
    els.spinner.hidden = true;
    els.img.classList.remove('loading');
    els.img.removeAttribute('src');
    updateNav();
  }

  function download(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (!state.url || state.downloading) return;

    state.downloading = true;
    els.downloadBtn.disabled = true;

    const finish = (ok, errText) => {
      state.downloading = false;
      if (els) els.downloadBtn.disabled = false;
      if (ok) {
        flashButtonSuccess(els.downloadBtn, ICONS.download);
        showToast('已開始下載');
      } else {
        showToast('下載失敗：' + (errText || '請重新整理頁面後再試'), true);
      }
    };

    try {
      chrome.runtime.sendMessage(
        { type: 'IG_VIEWER_DOWNLOAD', url: state.url },
        (response) => {
          if (chrome.runtime.lastError) {
            finish(false, chrome.runtime.lastError.message);
            return;
          }
          if (!response || !response.ok) {
            finish(false, response && response.error ? response.error : '未知錯誤');
            return;
          }
          finish(true);
        }
      );
    } catch (err) {
      finish(false, err && err.message ? err.message : String(err));
    }
  }

  function dataUrlToPngBlob(dataUrl) {
    return new Promise((resolve, reject) => {
      const temp = new Image();
      temp.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = temp.naturalWidth;
        canvas.height = temp.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('無法建立畫布'));
          return;
        }
        ctx.drawImage(temp, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('圖片轉檔失敗'));
        }, 'image/png');
      };
      temp.onerror = () => reject(new Error('圖片解碼失敗'));
      temp.src = dataUrl;
    });
  }

  function copyImage(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (!state.url || state.copying) return;

    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      showToast('瀏覽器不支援複製圖片', true);
      return;
    }

    state.copying = true;
    els.copyBtn.disabled = true;

    const finish = (ok, errText) => {
      state.copying = false;
      if (els) els.copyBtn.disabled = false;
      if (ok) {
        flashButtonSuccess(els.copyBtn, ICONS.copy);
        showToast('已複製圖片到剪貼簿');
      } else {
        showToast('複製失敗：' + (errText || '未知錯誤'), true);
      }
    };

    try {
      chrome.runtime.sendMessage(
        { type: 'IG_VIEWER_FETCH_DATA_URL', url: state.url },
        (response) => {
          if (chrome.runtime.lastError) {
            finish(false, chrome.runtime.lastError.message);
            return;
          }
          if (!response || !response.ok || !response.dataUrl) {
            finish(false, response && response.error ? response.error : '無法讀取圖片');
            return;
          }

          dataUrlToPngBlob(response.dataUrl)
            .then((pngBlob) =>
              navigator.clipboard.write([
                new ClipboardItem({ 'image/png': pngBlob }),
              ])
            )
            .then(() => finish(true))
            .catch((err) =>
              finish(false, err && err.message ? err.message : String(err))
            );
        }
      );
    } catch (err) {
      finish(false, err && err.message ? err.message : String(err));
    }
  }

  const SCROLL_KEYS = new Set([
    ' ',
    'PageUp',
    'PageDown',
    'Home',
    'End',
    'ArrowUp',
    'ArrowDown',
  ]);

  function onKeyDown(e) {
    if (!state.open) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      step(-1);
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      step(1);
      return;
    }

    if (SCROLL_KEYS.has(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (e.altKey) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      e.stopPropagation();
      copyImage();
      return;
    }

    if (e.ctrlKey || e.metaKey) return;

    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      e.stopPropagation();
      zoomTo(state.scale * WHEEL_FACTOR);
      return;
    }

    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      e.stopPropagation();
      zoomTo(state.scale / WHEEL_FACTOR);
      return;
    }

    if (e.key === '0') {
      e.preventDefault();
      e.stopPropagation();
      resetView();
      return;
    }

    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      e.stopPropagation();
      rotate();
      return;
    }

    if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      e.stopPropagation();
      download();
      return;
    }

    if (e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      e.stopPropagation();
      copyImage();
    }
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('resize', () => {
    if (!state.open) return;
    refreshCachedBase();
    clampPan();
    applyLayoutAndTransform();
  });

  ns.viewer = {
    isOpen: () => state.open,
    isViewerNode,
    getCurrentToken: () => galleryToken,
    getImageCount: () => state.items.length,
    openGallery,
    applyItems,
    close,
  };
})();
