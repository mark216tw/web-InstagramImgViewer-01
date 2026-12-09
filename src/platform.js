(() => {
  'use strict';

  const ns = (globalThis.__IG_VIEWER__ = globalThis.__IG_VIEWER__ || {});

  const IS_FACEBOOK = /(^|\.)facebook\.com$/i.test(location.hostname);
  const IS_MESSENGER = /(^|\.)messenger\.com$/i.test(location.hostname);
  const IS_THREADS = /(^|\.)threads\.(com|net)$/i.test(location.hostname);
  const IS_X = /(^|\.)(x|twitter)\.com$/i.test(location.hostname);
  const MIN_IMAGE_WIDTH = IS_FACEBOOK || IS_MESSENGER || IS_X ? 100 : 200;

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

  const videoIds = new WeakMap();
  let nextVideoId = 1;

  function getVideoId(video) {
    let id = videoIds.get(video);
    if (!id) {
      id = nextVideoId++;
      videoIds.set(video, id);
    }
    return id;
  }

  function isCandidateImage(img, isViewerNode) {
    if (!img || img.tagName !== 'IMG') return false;
    if (isViewerNode && isViewerNode(img)) return false;
    if (img.closest('header, nav, [role="navigation"], [role="banner"]')) {
      return false;
    }
    if (IS_X && img.closest('[data-testid="Tweet-User-Avatar"]')) return false;

    const width = img.clientWidth > 0 ? img.clientWidth : img.naturalWidth || 0;
    return width >= MIN_IMAGE_WIDTH;
  }

  function isCandidateVideo(video, isViewerNode) {
    if (!video || video.tagName !== 'VIDEO') return false;
    if (isViewerNode && isViewerNode(video)) return false;
    if (video.closest('header, nav, [role="navigation"], [role="banner"]')) {
      return false;
    }

    const width =
      video.clientWidth > 0 ? video.clientWidth : video.videoWidth || 0;
    if (width < MIN_IMAGE_WIDTH) return false;

    const hasSource = !!(
      video.currentSrc ||
      video.src ||
      video.srcObject ||
      video.readyState > 0 ||
      video.querySelector('source[src]')
    );
    return hasSource;
  }

  function areaOf(el) {
    return (el.clientWidth || 0) * (el.clientHeight || 0);
  }

  function rectsOverlapClosely(a, b) {
    if (!a || !b || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) {
      return false;
    }
    const interW = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const interH = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const interArea = interW * interH;
    const minArea = Math.min(a.width * a.height, b.width * b.height);
    return minArea > 0 && interArea / minArea >= 0.7;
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
    if (IS_FACEBOOK && /^\/messages(\/|$)/i.test(location.pathname)) {
      return document.body;
    }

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

  function resolveMedia(target, x, y, context, isViewerNode) {
    if (!(target instanceof Element)) return null;
    if (!context) return null;

    const directVideo = target.closest('video');
    if (
      directVideo &&
      context.contains(directVideo) &&
      isCandidateVideo(directVideo, isViewerNode)
    ) {
      return directVideo;
    }

    const videos = Array.from(context.querySelectorAll('video')).filter((v) =>
      isCandidateVideo(v, isViewerNode)
    );
    const videosUnder = videos.filter((v) => pointInside(v, x, y));

    const directImg = target.closest('img');
    if (
      directImg &&
      context.contains(directImg) &&
      isCandidateImage(directImg, isViewerNode)
    ) {
      if (videosUnder.length) {
        const imgRect = directImg.getBoundingClientRect();
        const matchingVideo = videosUnder.find((v) =>
          rectsOverlapClosely(imgRect, v.getBoundingClientRect())
        );
        if (matchingVideo) return matchingVideo;
      }
      return directImg;
    }

    if (videosUnder.length) {
      videosUnder.sort((a, b) => areaOf(b) - areaOf(a));
      return videosUnder[0];
    }

    const imgs = Array.from(context.querySelectorAll('img')).filter((img) =>
      isCandidateImage(img, isViewerNode)
    );
    const imgsUnder = imgs.filter((img) => pointInside(img, x, y));
    if (!imgsUnder.length) return null;
    imgsUnder.sort((a, b) => areaOf(b) - areaOf(a));
    return imgsUnder[0];
  }

  function upgradeImageUrl(url) {
    if (!url) return url;
    try {
      const parsed = new URL(url, location.href);
      if (
        /(^|\.)pbs\.twimg\.com$/i.test(parsed.hostname) &&
        parsed.pathname.startsWith('/media/')
      ) {
        if (parsed.searchParams.has('name')) {
          parsed.searchParams.set('name', 'orig');
          return parsed.toString();
        }
        if (/:[a-z0-9]+$/i.test(parsed.pathname)) {
          parsed.pathname = parsed.pathname.replace(/:[a-z0-9]+$/i, ':orig');
          return parsed.toString();
        }
        parsed.searchParams.set('name', 'orig');
        return parsed.toString();
      }
    } catch (_) {
      /* ignore */
    }
    return url;
  }

  function pickBestImageItem(img) {
    const rawFallback = img.currentSrc || img.src || '';
    let bestRaw = rawFallback;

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
        if (candidates[0].url) {
          bestRaw = candidates[0].url;
        }
      }
    }

    if (!bestRaw) return null;
    const upgraded = upgradeImageUrl(bestRaw);
    const fallbackUrl =
      rawFallback && rawFallback !== upgraded
        ? rawFallback
        : bestRaw !== upgraded
          ? bestRaw
          : '';
    return { type: 'image', url: upgraded, fallbackUrl };
  }

  function isDirectHttpUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url);
  }

  function pickBestVideoItem(video) {
    if (!video || video.tagName !== 'VIDEO') return null;

    const candidates = [video.currentSrc, video.src];
    for (const source of video.querySelectorAll('source[src]')) {
      candidates.push(source.src);
    }

    const directUrl = candidates.find((u) => isDirectHttpUrl(u)) || '';
    const rawSrc = video.currentSrc || video.src || '';
    const isBlob = !directUrl;
    const url = directUrl || rawSrc || 'video-el:' + getVideoId(video);

    return {
      type: 'video',
      url,
      fallbackUrl: '',
      isBlob,
      videoEl: video,
      poster: video.poster || '',
    };
  }

  function pickBestMediaItem(el) {
    if (!el) return null;
    if (el.tagName === 'VIDEO') return pickBestVideoItem(el);
    if (el.tagName === 'IMG') return pickBestImageItem(el);
    return null;
  }

  function urlKey(url) {
    if (!url) return '';
    if (
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('video-el:')
    ) {
      return url;
    }
    try {
      const parsed = new URL(url, location.href);
      return parsed.origin + parsed.pathname;
    } catch (_) {
      return url.split('?')[0].split('#')[0];
    }
  }

  function findCarouselList(el) {
    const slide = el.closest('li');
    const list = slide && slide.parentElement;
    return list && list.tagName === 'UL' ? list : null;
  }

  function collectItemList(elements, isViewerNode) {
    const arr = Array.from(elements);
    const validVideos = arr.filter((el) =>
      el.tagName === 'VIDEO' && isCandidateVideo(el, isViewerNode)
    );
    const videoSlideSet = new Set();
    const videoRects = [];
    for (const v of validVideos) {
      const li = v.closest('li');
      if (li) videoSlideSet.add(li);
      const r = v.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) videoRects.push(r);
    }

    const items = [];
    const seen = new Set();
    for (const el of arr) {
      let item = null;
      if (el.tagName === 'VIDEO') {
        if (!isCandidateVideo(el, isViewerNode)) continue;
        item = pickBestVideoItem(el);
      } else if (el.tagName === 'IMG') {
        if (isViewerNode && isViewerNode(el)) continue;
        const li = el.closest('li');
        if (li && videoSlideSet.has(li)) continue;
        if (videoRects.length) {
          const imgRect = el.getBoundingClientRect();
          if (videoRects.some((vr) => rectsOverlapClosely(imgRect, vr))) {
            continue;
          }
        }
        item = pickBestImageItem(el);
      }
      if (!item || !item.url) continue;
      const key = urlKey(item.url);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
    return items;
  }

  function collectMediaItems(context, clickedEl, clickedItem, isViewerNode) {
    const list = findCarouselList(clickedEl);
    if (list) {
      const items = collectItemList(
        list.querySelectorAll('img, video'),
        isViewerNode
      );
      if (
        clickedItem &&
        clickedItem.url &&
        !items.some((it) => urlKey(it.url) === urlKey(clickedItem.url))
      ) {
        items.unshift(clickedItem);
      }
      if (items.length) return { items, list };
    }

    let items = [];
    if (context && context !== document.body) {
      const clickedArticle = IS_FACEBOOK
        ? clickedEl.closest('[role="article"]')
        : null;
      const clickedComplementary = IS_FACEBOOK
        ? clickedEl.closest('[role="complementary"]')
        : null;
      const mediaEls = Array.from(context.querySelectorAll('img, video')).filter(
        (el) => {
          if (el.tagName === 'VIDEO') {
            if (!isCandidateVideo(el, isViewerNode)) return false;
          } else if (!isCandidateImage(el, isViewerNode)) {
            return false;
          }
          if (IS_FACEBOOK) {
            if (el.closest('[role="article"]') !== clickedArticle) return false;
            if (!clickedComplementary && el.closest('[role="complementary"]')) {
              return false;
            }
          }
          return true;
        }
      );
      items = collectItemList(mediaEls, isViewerNode);
    }

    if (
      clickedItem &&
      clickedItem.url &&
      !items.some((it) => urlKey(it.url) === urlKey(clickedItem.url))
    ) {
      items.unshift(clickedItem);
    }

    return {
      items: items.length
        ? items
        : clickedItem && clickedItem.url
          ? [clickedItem]
          : [],
      list: null,
    };
  }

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

  function findThreadsNext(context) {
    if (!context || context === document.body) return null;
    if (!context.querySelectorAll) return null;
    return findByLabel(context, NEXT_LABELS);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clickAndWaitForNewSlide(list, button) {
    const before = list.querySelectorAll('img, video').length;

    return new Promise((resolve) => {
      let settled = false;
      const observer = new MutationObserver(() => {
        if (list.querySelectorAll('img, video').length > before) finish(true);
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

  async function restoreCarousel(context, mediaRect, steps, isActive) {
    let remaining = steps;
    let guard = 0;

    while (remaining > 0 && guard++ < 40) {
      if (!isActive()) return;
      const prev = findCarouselButton(context, mediaRect, -1);
      if (!prev) return;
      prev.click();
      remaining--;
      await delay(120);
    }
  }

  async function expandGallery({
    context,
    list,
    mediaRect,
    originalUrl,
    isActive,
    initialNext,
    onImages,
    isViewerNode,
  }) {
    const fallbackKey = urlKey(originalUrl);
    let guard = 0;
    let noGrowth = 0;
    let moves = 0;
    let next = initialNext && initialNext.isConnected ? initialNext : null;

    while (guard++ < 40) {
      if (!isActive()) return;
      if (!next || !next.isConnected) {
        next = findCarouselButton(context, mediaRect, 1);
      }
      if (!next) break;

      const grew = await clickAndWaitForNewSlide(list, next);
      moves++;
      if (!isActive()) return;
      if (!next.isConnected) next = null;

      if (grew) {
        noGrowth = 0;
        onImages(
          collectItemList(list.querySelectorAll('img, video'), isViewerNode),
          fallbackKey
        );
        await delay(150);
        if (!isActive()) return;
      } else {
        noGrowth++;
        if (noGrowth >= 3) break;
      }
    }

    if (!isActive()) return;

    onImages(
      collectItemList(list.querySelectorAll('img, video'), isViewerNode),
      fallbackKey
    );

    if (moves > 0) {
      await restoreCarousel(context, mediaRect, moves, isActive);
    }
  }

  async function expandThreadsGallery({
    context,
    mediaRect,
    originalUrl,
    isActive,
    initialNext,
    onImages,
    getImageCount,
    isViewerNode,
  }) {
    const fallbackKey = urlKey(originalUrl);
    let next =
      initialNext && initialNext.isConnected
        ? initialNext
        : findThreadsNext(context);
    if (!next) return;

    let guard = 0;
    let noGrowth = 0;
    let moves = 0;

    while (guard++ < 40) {
      if (!isActive()) return;
      if (!next || !next.isConnected) next = findThreadsNext(context);
      if (!next) break;

      const before = getImageCount();
      next.click();
      moves++;
      await delay(220);
      if (!isActive()) return;
      if (!next.isConnected) next = null;

      onImages(
        collectItemList(
          Array.from(context.querySelectorAll('img, video')).filter((el) =>
            el.tagName === 'VIDEO'
              ? isCandidateVideo(el, isViewerNode)
              : isCandidateImage(el, isViewerNode)
          ),
          isViewerNode
        ),
        fallbackKey
      );

      if (getImageCount() > before) {
        noGrowth = 0;
      } else {
        noGrowth++;
        if (noGrowth >= 3) break;
      }
    }

    if (moves > 0 && isActive()) {
      await restoreCarousel(context, mediaRect, moves, isActive);
    }
  }

  ns.platform = {
    IS_FACEBOOK,
    IS_MESSENGER,
    IS_THREADS,
    IS_X,
    urlKey,
    upgradeImageUrl,
    pickBestImageItem,
    pickBestVideoItem,
    pickBestMediaItem,
    resolvePostContext,
    resolveImage: resolveMedia,
    resolveMedia,
    collectImageItems: collectMediaItems,
    collectMediaItems,
    findCarouselButton,
    expandGallery,
    expandThreadsGallery,
  };
})();
