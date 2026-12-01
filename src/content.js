(() => {
  'use strict';

  const HOST_ID = 'ig-image-viewer-host';
  const MIN_SCALE = 1;
  const MAX_SCALE = 8;
  const WHEEL_FACTOR = 1.15;

  const IS_MESSENGER = /(^|\.)messenger\.com$/i.test(location.hostname);
  const IS_THREADS = /(^|\.)threads\.(com|net)$/i.test(location.hostname);
  const MIN_IMAGE_WIDTH = IS_MESSENGER ? 100 : 200;

  const OVERLAY_CSS = `
    * { box-sizing: border-box; }
    .backdrop {
      position: fixed; inset: 0; display: flex; align-items: center;
      justify-content: center; background: rgba(0, 0, 0, 0.92);
      overflow: hidden; cursor: zoom-out;
    }
    .viewer-img {
      max-width: 92vw; max-height: 88vh; transform-origin: center center;
      will-change: transform; user-select: none; -webkit-user-drag: none;
      box-shadow: 0 8px 40px rgba(0, 0, 0, 0.6); cursor: default;
    }
    .toolbar {
      position: fixed; top: 16px; right: 16px; display: flex;
      gap: 10px; z-index: 2;
    }
    .btn {
      display: flex; align-items: center; justify-content: center;
      width: 42px; height: 42px; padding: 0; border: none; border-radius: 50%;
      background: rgba(255, 255, 255, 0.14); color: #fff; cursor: pointer;
      transition: background 0.15s ease, transform 0.15s ease;
    }
    .btn:hover { background: rgba(255, 255, 255, 0.3); }
    .btn:active { transform: scale(0.94); }
    .btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .nav {
      position: fixed; top: 50%; margin-top: -24px;
      width: 48px; height: 48px; z-index: 2;
    }
    .nav-prev { left: 16px; }
    .nav-next { right: 16px; }
    .nav[hidden], .counter[hidden] { display: none; }
    .counter {
      position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
      padding: 4px 12px; border-radius: 999px; background: rgba(0, 0, 0, 0.55);
      color: #fff; font: 13px/1.4 system-ui, -apple-system, sans-serif;
      z-index: 2; pointer-events: none;
    }
  `;

  let host = null;
  let els = null;
  let galleryToken = 0;

  const state = {
    open: false,
    url: '',
    scale: 1,
    x: 0,
    y: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    pointerId: null,
    images: [],
    index: 0,
  };

  function isCandidateImage(img) {
    if (!img || img.tagName !== 'IMG') return false;
    if (host && img.getRootNode() === host.shadowRoot) return false;
    if (img.closest('header, nav, [role="navigation"]')) return false;

    const width = img.clientWidth > 0 ? img.clientWidth : img.naturalWidth || 0;
    return width >= MIN_IMAGE_WIDTH;
  }

  function areaOf(img) {
    return (img.clientWidth || 0) * (img.clientHeight || 0);
  }

  function pointInside(img, x, y) {
    const r = img.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      x >= r.left &&
      x <= r.right &&
      y >= r.top &&
      y <= r.bottom
    );
  }

  function resolvePostContext(target) {
    if (IS_MESSENGER) return document.body;

    const dialog = target.closest('[role="dialog"]');
    if (dialog) return dialog;

    const article = target.closest('article, [role="article"]');
    if (article) return article;

    if (IS_THREADS) {
      const post = target.closest('[data-pressable-container]');
      if (post) return post;
    }

    return document.body;
  }

  function resolveImage(target, x, y, context) {
    if (!(target instanceof Element)) return null;
    if (!context) return null;

    const direct = target.closest('img');
    if (direct && context.contains(direct) && isCandidateImage(direct)) {
      return direct;
    }

    const imgs = Array.from(context.querySelectorAll('img')).filter(
      isCandidateImage
    );
    const under = imgs.filter((img) => pointInside(img, x, y));
    if (!under.length) return null;
    under.sort((a, b) => areaOf(b) - areaOf(a));
    return under[0];
  }

  function pickBestUrl(img) {
    const srcset = img.getAttribute('srcset');
    if (srcset) {
      const candidates = srcset
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const segments = part.split(/\s+/);
          const url = segments[0];
          const descriptor = segments[1] || '';
          let width = 0;
          if (descriptor.endsWith('w')) {
            width = parseFloat(descriptor) || 0;
          } else if (descriptor.endsWith('x')) {
            width = (parseFloat(descriptor) || 0) * 1000;
          }
          return { url, width };
        })
        .filter((c) => c.url);

      if (candidates.length) {
        candidates.sort((a, b) => b.width - a.width);
        const best = candidates[0].url;
        if (best) return best;
      }
    }
    return img.currentSrc || img.src;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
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

    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';

    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'btn';
    downloadBtn.type = 'button';
    downloadBtn.title = '下載圖片';
    downloadBtn.setAttribute('aria-label', '下載圖片');
    downloadBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.type = 'button';
    closeBtn.title = '關閉 (Esc)';
    closeBtn.setAttribute('aria-label', '關閉');
    closeBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'btn nav nav-prev';
    prevBtn.type = 'button';
    prevBtn.title = '上一張 (←)';
    prevBtn.setAttribute('aria-label', '上一張');
    prevBtn.hidden = true;
    prevBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn nav nav-next';
    nextBtn.type = 'button';
    nextBtn.title = '下一張 (→)';
    nextBtn.setAttribute('aria-label', '下一張');
    nextBtn.hidden = true;
    nextBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

    const counter = document.createElement('div');
    counter.className = 'counter';
    counter.hidden = true;

    toolbar.append(downloadBtn, closeBtn);
    backdrop.append(img);
    shadow.append(backdrop, toolbar, prevBtn, nextBtn, counter);

    els = {
      shadow,
      backdrop,
      img,
      downloadBtn,
      closeBtn,
      prevBtn,
      nextBtn,
      counter,
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    closeBtn.addEventListener('click', close);
    downloadBtn.addEventListener('click', download);
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      step(-1);
    });
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      step(1);
    });
    img.addEventListener('dblclick', resetView);

    img.addEventListener('pointerdown', onPointerDown);
    img.addEventListener('pointermove', onPointerMove);
    img.addEventListener('pointerup', onPointerUp);
    img.addEventListener('pointercancel', onPointerUp);

    host.addEventListener('wheel', onWheel, { passive: false });

    (document.body || document.documentElement).appendChild(host);
  }

  function applyTransform() {
    els.img.style.transform =
      'translate(' + state.x + 'px, ' + state.y + 'px) scale(' + state.scale + ')';
    els.img.style.cursor =
      state.scale > MIN_SCALE ? (state.dragging ? 'grabbing' : 'grab') : 'default';
  }

  function clampPan() {
    const maxX = Math.max(
      0,
      (els.img.offsetWidth * state.scale - window.innerWidth) / 2
    );
    const maxY = Math.max(
      0,
      (els.img.offsetHeight * state.scale - window.innerHeight) / 2
    );
    state.x = clamp(state.x, -maxX, maxX);
    state.y = clamp(state.y, -maxY, maxY);
  }

  function onWheel(e) {
    if (!state.open) return;
    e.preventDefault();
    e.stopPropagation();

    const s0 = state.scale;
    const factor = e.deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR;
    const s1 = clamp(s0 * factor, MIN_SCALE, MAX_SCALE);
    if (s1 === s0) return;

    const k = s1 / s0;
    const dx = e.clientX - window.innerWidth / 2;
    const dy = e.clientY - window.innerHeight / 2;
    state.x = k * state.x + (1 - k) * dx;
    state.y = k * state.y + (1 - k) * dy;
    state.scale = s1;

    if (state.scale === MIN_SCALE) {
      state.x = 0;
      state.y = 0;
    }

    clampPan();
    applyTransform();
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
    applyTransform();
  }

  function onPointerMove(e) {
    if (!state.dragging || e.pointerId !== state.pointerId) return;
    e.preventDefault();
    state.x = e.clientX - state.dragStartX;
    state.y = e.clientY - state.dragStartY;
    clampPan();
    applyTransform();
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
    applyTransform();
  }

  function resetView() {
    state.scale = MIN_SCALE;
    state.x = 0;
    state.y = 0;
    clampPan();
    applyTransform();
  }

  function updateNav() {
    const total = state.images.length;
    const multi = total > 1;
    els.prevBtn.hidden = !multi;
    els.nextBtn.hidden = !multi;
    els.counter.hidden = !multi;
    els.counter.textContent = multi ? state.index + 1 + ' / ' + total : '';
  }

  function showImage(index) {
    const total = state.images.length;
    if (!total) return;

    state.index = ((index % total) + total) % total;
    state.url = state.images[state.index];
    state.scale = MIN_SCALE;
    state.x = 0;
    state.y = 0;
    state.dragging = false;
    state.pointerId = null;
    els.img.src = state.url;
    applyTransform();
    updateNav();
  }

  function step(delta) {
    if (state.images.length < 2) return;
    showImage(state.index + delta);
  }

  function urlKey(url) {
    try {
      const parsed = new URL(url, location.href);
      return parsed.origin + parsed.pathname;
    } catch (_) {
      return url.split('?')[0].split('#')[0];
    }
  }

  function findCarouselList(img) {
    const slide = img.closest('li');
    const list = slide && slide.parentElement;
    return list && list.tagName === 'UL' ? list : null;
  }

  function collectUrlList(elements) {
    const urls = [];
    const seen = new Set();
    for (const img of elements) {
      const url = pickBestUrl(img);
      if (!url) continue;
      const key = urlKey(url);
      if (seen.has(key)) continue;
      seen.add(key);
      urls.push(url);
    }
    return urls;
  }

  function collectImageUrls(context, clickedImg, clickedUrl) {
    const list = findCarouselList(clickedImg);
    if (list) {
      const urls = collectUrlList(list.querySelectorAll('img'));
      if (clickedUrl && !urls.some((u) => urlKey(u) === urlKey(clickedUrl))) {
        urls.unshift(clickedUrl);
      }
      if (urls.length) return { urls, list };
    }

    const urls = [];
    const seen = new Set();
    if (context && context !== document.body) {
      const imgs = Array.from(context.querySelectorAll('img')).filter(
        isCandidateImage
      );
      for (const img of imgs) {
        const url = pickBestUrl(img);
        if (!url) continue;
        const key = urlKey(url);
        if (seen.has(key)) continue;
        seen.add(key);
        urls.push(url);
      }
    }

    if (clickedUrl && !urls.some((u) => urlKey(u) === urlKey(clickedUrl))) {
      urls.unshift(clickedUrl);
    }

    return {
      urls: urls.length ? urls : clickedUrl ? [clickedUrl] : [],
      list: null,
    };
  }

  const NEXT_LABELS = [
    'next',
    'weiter',
    'suivant',
    'siguiente',
    'seguinte',
    'próximo',
    'proximo',
    'avanti',
    'volgende',
    '下一張',
    '下一张',
    '下一幅',
    '下一步',
    '下一',
    '次へ',
    '다음',
    'далее',
    'ileri',
  ];
  const PREV_LABELS = [
    'previous',
    'prev',
    'back',
    'zurück',
    'précédent',
    'precedent',
    'anterior',
    'voltar',
    'indietro',
    'vorige',
    '上一張',
    '上一张',
    '上一幅',
    '上一步',
    '上一',
    '前へ',
    '이전',
    'назад',
    'geri',
  ];

  function controlIsUsable(el) {
    return !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  }

  function findByLabel(root, labels) {
    for (const el of root.querySelectorAll(
      'button[aria-label], [role="button"][aria-label]'
    )) {
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      if (label && labels.some((item) => label.includes(item))) {
        if (controlIsUsable(el)) return el;
      }
    }
    return null;
  }

  function findByGeometry(root, mediaRect, direction) {
    if (!mediaRect || !mediaRect.width) return null;

    const midY = mediaRect.top + mediaRect.height / 2;
    const tolY = Math.min(80, mediaRect.height * 0.25);
    const edge = direction > 0 ? mediaRect.right : mediaRect.left;
    let best = null;
    let bestDist = Infinity;

    for (const el of root.querySelectorAll('button, [role="button"]')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width > 90 || rect.height > 90) continue;
      if (!controlIsUsable(el)) continue;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (Math.abs(cy - midY) > tolY) continue;
      if (direction > 0) {
        if (cx < mediaRect.left + mediaRect.width * 0.5) continue;
      } else if (cx > mediaRect.left + mediaRect.width * 0.5) {
        continue;
      }

      const dist = Math.abs(cx - edge);
      if (dist > 90) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = el;
      }
    }

    return best;
  }

  function findCarouselButton(context, mediaRect, direction) {
    const labels = direction > 0 ? NEXT_LABELS : PREV_LABELS;

    if (context && context.querySelectorAll) {
      const byLabel = findByLabel(context, labels);
      if (byLabel) return byLabel;

      const byGeometry = findByGeometry(context, mediaRect, direction);
      if (byGeometry) return byGeometry;
    }

    if (document.body && document.body !== context) {
      const byGeometry = findByGeometry(document.body, mediaRect, direction);
      if (byGeometry) return byGeometry;

      const byLabel = findByLabel(document.body, labels);
      if (byLabel) return byLabel;
    }

    return null;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clickAndWaitForNewSlide(list, button) {
    const before = list.querySelectorAll('img').length;

    return new Promise((resolve) => {
      let settled = false;
      const observer = new MutationObserver(() => {
        if (list.querySelectorAll('img').length > before) finish(true);
      });
      const timer = setTimeout(() => finish(false), 900);

      function finish(result) {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearTimeout(timer);
        resolve(result);
      }

      observer.observe(list, { childList: true, subtree: true });
      button.click();
    });
  }

  function applyImages(urls, fallbackKey) {
    if (!urls || !urls.length) return;

    const merged = [];
    const seen = new Set();
    for (const url of state.images.concat(urls)) {
      const key = urlKey(url);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(url);
    }
    if (merged.length === state.images.length) return;

    const currentKey = state.url ? urlKey(state.url) : '';
    state.images = merged;
    let index = state.images.findIndex((u) => urlKey(u) === currentKey);
    if (index < 0) {
      index = state.images.findIndex((u) => urlKey(u) === fallbackKey);
    }
    state.index = index >= 0 ? index : 0;
    updateNav();
  }

  async function restoreCarousel(context, mediaRect, steps, token) {
    let remaining = steps;
    let guard = 0;

    while (remaining > 0 && guard++ < 40) {
      if (token !== galleryToken) return;
      const prev = findCarouselButton(context, mediaRect, -1);
      if (!prev) return;
      prev.click();
      remaining--;
      await delay(120);
    }
  }

  async function expandGallery(
    context,
    list,
    mediaRect,
    originalUrl,
    token,
    initialNext
  ) {
    const fallbackKey = urlKey(originalUrl);
    let guard = 0;
    let noGrowth = 0;
    let moves = 0;
    let next = initialNext && initialNext.isConnected ? initialNext : null;

    while (guard++ < 40) {
      if (token !== galleryToken) return;
      if (!next || !next.isConnected) {
        next = findCarouselButton(context, mediaRect, 1);
      }
      if (!next) break;

      const grew = await clickAndWaitForNewSlide(list, next);
      moves++;
      if (token !== galleryToken) return;
      if (!next.isConnected) next = null;

      if (grew) {
        noGrowth = 0;
        applyImages(collectUrlList(list.querySelectorAll('img')), fallbackKey);
        await delay(150);
        if (token !== galleryToken) return;
      } else {
        noGrowth++;
        if (noGrowth >= 3) break;
      }
    }

    if (token !== galleryToken) return;

    applyImages(collectUrlList(list.querySelectorAll('img')), fallbackKey);

    if (moves > 0) {
      await restoreCarousel(context, mediaRect, moves, token);
    }
  }

  async function expandThreadsGallery(
    context,
    mediaRect,
    originalUrl,
    token,
    initialNext
  ) {
    const fallbackKey = urlKey(originalUrl);
    let next =
      initialNext && initialNext.isConnected ? initialNext : findThreadsNext(context);
    if (!next) return;

    let guard = 0;
    let noGrowth = 0;
    let moves = 0;

    while (guard++ < 40) {
      if (token !== galleryToken) return;
      if (!next || !next.isConnected) next = findThreadsNext(context);
      if (!next) break;

      const before = state.images.length;
      next.click();
      moves++;
      await delay(220);
      if (token !== galleryToken) return;
      if (!next.isConnected) next = null;

      applyImages(
        collectUrlList(
          Array.from(context.querySelectorAll('img')).filter(isCandidateImage)
        ),
        fallbackKey
      );

      if (state.images.length > before) {
        noGrowth = 0;
      } else {
        noGrowth++;
        if (noGrowth >= 3) break;
      }
    }

    if (moves > 0 && token === galleryToken) {
      await restoreCarousel(context, mediaRect, moves, token);
    }
  }

  function findThreadsNext(context) {
    if (!context || context === document.body) return null;
    if (!context.querySelectorAll) return null;
    return findByLabel(context, NEXT_LABELS);
  }

  function openGallery(images, index) {
    if (!host) buildOverlay();
    galleryToken++;
    state.images = images.filter(Boolean);
    if (!state.images.length) return 0;

    state.open = true;
    host.style.display = 'block';
    showImage(clamp(index, 0, state.images.length - 1));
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
    state.x = 0;
    state.y = 0;
    state.images = [];
    state.index = 0;
    els.img.removeAttribute('src');
    updateNav();
  }

  function download(e) {
    e.stopPropagation();
    if (!state.url) return;
    try {
      chrome.runtime.sendMessage(
        { type: 'IG_VIEWER_DOWNLOAD', url: state.url },
        (response) => {
          if (chrome.runtime.lastError) {
            console.warn(
              '[放大IG照片] 下載失敗，請重新整理頁面後再試：',
              chrome.runtime.lastError.message
            );
            return;
          }
          if (!response || !response.ok) {
            console.warn(
              '[放大IG照片] 下載失敗：',
              response && response.error ? response.error : '未知錯誤'
            );
          }
        }
      );
    } catch (err) {
      console.warn(
        '[放大IG照片] 下載失敗，請重新整理頁面後再試：',
        err && err.message ? err.message : err
      );
    }
  }

  function onDocumentClick(e) {
    if (e.button !== 0) return;
    if (state.open) return;

    const target = e.target;
    if (!(target instanceof Element)) return;

    const context = resolvePostContext(target);
    if (!context) return;

    const img = resolveImage(target, e.clientX, e.clientY, context);
    if (!img) return;

    const control = target.closest('button, [role="button"]');
    if (control && !control.contains(img)) return;

    const url = pickBestUrl(img);
    if (!url) return;

    const mediaRect = img.getBoundingClientRect();
    const collected = collectImageUrls(context, img, url);
    const index = collected.urls.findIndex(
      (item) => urlKey(item) === urlKey(url)
    );
    const initialNext = collected.list
      ? findCarouselButton(context, mediaRect, 1)
      : null;

    e.preventDefault();
    e.stopPropagation();

    const token = openGallery(collected.urls, index);
    if (!token) return;

    const onExpandError = (err) => {
      console.warn(
        '[放大IG照片] 讀取輪播照片失敗：',
        err && err.message ? err.message : err
      );
    };

    if (collected.list && collected.urls.length >= 2) {
      const list = collected.list;
      setTimeout(() => {
        expandGallery(
          context,
          list,
          mediaRect,
          url,
          token,
          initialNext
        ).catch(onExpandError);
      }, 0);
    } else if (IS_THREADS) {
      setTimeout(() => {
        expandThreadsGallery(
          context,
          mediaRect,
          url,
          token,
          initialNext
        ).catch(onExpandError);
      }, 0);
    }
  }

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
    }
  }

  window.addEventListener('click', onDocumentClick, true);
  window.addEventListener('keydown', onKeyDown, true);

  console.log('[放大IG照片] content script 已載入（Instagram／Threads／Messenger）');
})();
