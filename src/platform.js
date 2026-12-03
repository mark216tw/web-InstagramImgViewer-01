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

  function resolveImage(target, x, y, context, isViewerNode) {
    if (!(target instanceof Element)) return null;
    if (!context) return null;

    const direct = target.closest('img');
    if (
      direct &&
      context.contains(direct) &&
      isCandidateImage(direct, isViewerNode)
    ) {
      return direct;
    }

    const imgs = Array.from(context.querySelectorAll('img')).filter((img) =>
      isCandidateImage(img, isViewerNode)
    );
    const under = imgs.filter((img) => pointInside(img, x, y));
    if (!under.length) return null;
    under.sort((a, b) => areaOf(b) - areaOf(a));
    return under[0];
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
    return { url: upgraded, fallbackUrl };
  }

  function urlKey(url) {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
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

  function collectItemList(elements) {
    const items = [];
    const seen = new Set();
    for (const img of elements) {
      const item = pickBestImageItem(img);
      if (!item || !item.url) continue;
      const key = urlKey(item.url);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
    return items;
  }

  function collectImageItems(context, clickedImg, clickedItem, isViewerNode) {
    const list = findCarouselList(clickedImg);
    if (list) {
      const items = collectItemList(list.querySelectorAll('img'));
      if (
        clickedItem &&
        clickedItem.url &&
        !items.some((it) => urlKey(it.url) === urlKey(clickedItem.url))
      ) {
        items.unshift(clickedItem);
      }
      if (items.length) return { items, list };
    }

    const items = [];
    const seen = new Set();
    if (context && context !== document.body) {
      const clickedArticle = IS_FACEBOOK
        ? clickedImg.closest('[role="article"]')
        : null;
      const clickedComplementary = IS_FACEBOOK
        ? clickedImg.closest('[role="complementary"]')
        : null;
      const imgs = Array.from(context.querySelectorAll('img')).filter((img) => {
        if (!isCandidateImage(img, isViewerNode)) return false;
        if (IS_FACEBOOK) {
          if (img.closest('[role="article"]') !== clickedArticle) return false;
          if (!clickedComplementary && img.closest('[role="complementary"]')) {
            return false;
          }
        }
        return true;
      });
      for (const img of imgs) {
        const item = pickBestImageItem(img);
        if (!item || !item.url) continue;
        const key = urlKey(item.url);
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(item);
      }
    }

    if (
      clickedItem &&
      clickedItem.url &&
      !items.some((it) => urlKey(it.url) === urlKey(clickedItem.url))
    ) {
      items.unshift(clickedItem);
    }

    return {
      items: items.length ? items : clickedItem && clickedItem.url ? [clickedItem] : [],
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
        onImages(collectItemList(list.querySelectorAll('img')), fallbackKey);
        await delay(150);
        if (!isActive()) return;
      } else {
        noGrowth++;
        if (noGrowth >= 3) break;
      }
    }

    if (!isActive()) return;

    onImages(collectItemList(list.querySelectorAll('img')), fallbackKey);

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
          Array.from(context.querySelectorAll('img')).filter((img) =>
            isCandidateImage(img, isViewerNode)
          )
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
    resolvePostContext,
    resolveImage,
    collectImageItems,
    findCarouselButton,
    expandGallery,
    expandThreadsGallery,
  };
})();
