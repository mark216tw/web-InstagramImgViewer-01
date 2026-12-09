(() => {
  'use strict';

  const ns = globalThis.__IG_VIEWER__;
  if (!ns || !ns.platform || !ns.viewer) return;

  const { platform, viewer } = ns;
  let lastContextClick = null;

  function onContextMenu(e) {
    if (viewer.isOpen()) return;
    const target =
      e.target instanceof Element
        ? e.target
        : e.target && e.target.parentElement
          ? e.target.parentElement
          : null;
    lastContextClick = {
      target,
      clientX: e.clientX,
      clientY: e.clientY,
    };
  }

  function openFromContext(fallbackSrcUrl, fallbackMediaType) {
    if (viewer.isOpen()) return;

    const click = lastContextClick;
    lastContextClick = null;

    let context = null;
    let mediaEl = null;

    if (click) {
      const target =
        click.target && click.target.isConnected
          ? click.target
          : document.elementFromPoint(click.clientX, click.clientY);
      if (target instanceof Element) {
        context = platform.resolvePostContext(target);
        if (context) {
          mediaEl = platform.resolveMedia(
            target,
            click.clientX,
            click.clientY,
            context,
            viewer.isViewerNode
          );
        }
      }
    }

    if (!mediaEl && fallbackSrcUrl) {
      const fallbackKey = platform.urlKey(fallbackSrcUrl);
      if (fallbackMediaType === 'video') {
        const allVideos = Array.from(document.querySelectorAll('video')).filter(
          (el) => !viewer.isViewerNode(el)
        );
        mediaEl =
          allVideos.find((el) => {
            const best = platform.pickBestVideoItem(el);
            return (
              (best && best.url && platform.urlKey(best.url) === fallbackKey) ||
              (el.currentSrc && platform.urlKey(el.currentSrc) === fallbackKey) ||
              (el.src && platform.urlKey(el.src) === fallbackKey)
            );
          }) || null;
      }

      if (!mediaEl) {
        const allImgs = Array.from(document.querySelectorAll('img')).filter(
          (el) => !viewer.isViewerNode(el)
        );
        mediaEl =
          allImgs.find((el) => {
            const best = platform.pickBestImageItem(el);
            return (
              (best && best.url && platform.urlKey(best.url) === fallbackKey) ||
              (el.currentSrc && platform.urlKey(el.currentSrc) === fallbackKey) ||
              (el.src && platform.urlKey(el.src) === fallbackKey)
            );
          }) || null;
      }

      if (mediaEl) {
        context = platform.resolvePostContext(mediaEl);
      }
    }

    if (!mediaEl) {
      if (fallbackSrcUrl) {
        if (fallbackMediaType === 'video') {
          viewer.openGallery(
            [
              {
                type: 'video',
                url: fallbackSrcUrl,
                isBlob: !/^https?:\/\//i.test(fallbackSrcUrl),
                fallbackUrl: '',
              },
            ],
            0
          );
        } else {
          const upgraded = platform.upgradeImageUrl(fallbackSrcUrl);
          viewer.openGallery(
            [
              {
                type: 'image',
                url: upgraded,
                fallbackUrl: upgraded !== fallbackSrcUrl ? fallbackSrcUrl : '',
              },
            ],
            0
          );
        }
      }
      return;
    }

    const picked = platform.pickBestMediaItem(mediaEl);
    const fallbackUpgraded =
      fallbackSrcUrl && fallbackMediaType !== 'video'
        ? platform.upgradeImageUrl(fallbackSrcUrl)
        : fallbackSrcUrl || '';
    const primaryItem =
      picked && picked.url
        ? picked
        : fallbackUpgraded
          ? fallbackMediaType === 'video'
            ? {
                type: 'video',
                url: fallbackUpgraded,
                isBlob: !/^https?:\/\//i.test(fallbackUpgraded),
                fallbackUrl: '',
              }
            : {
                type: 'image',
                url: fallbackUpgraded,
                fallbackUrl:
                  fallbackUpgraded !== fallbackSrcUrl ? fallbackSrcUrl : '',
              }
          : null;
    if (!primaryItem) return;

    const mediaRect = mediaEl.getBoundingClientRect();
    const collected = platform.collectMediaItems(
      context,
      mediaEl,
      primaryItem,
      viewer.isViewerNode
    );
    const index = collected.items.findIndex(
      (item) => platform.urlKey(item.url) === platform.urlKey(primaryItem.url)
    );
    const initialNext = collected.list
      ? platform.findCarouselButton(context, mediaRect, 1)
      : null;

    const token = viewer.openGallery(collected.items, index);
    if (!token) return;

    const isActive = () => viewer.getCurrentToken() === token;
    const onExpandError = (err) => {
      console.warn(
        '[放大IG照片] 讀取輪播媒體失敗：',
        err && err.message ? err.message : err
      );
    };

    if (collected.list && (collected.items.length >= 2 || initialNext)) {
      const list = collected.list;
      setTimeout(() => {
        platform
          .expandGallery({
            context,
            list,
            mediaRect,
            originalUrl: primaryItem.url,
            isActive,
            initialNext,
            onImages: viewer.applyItems,
            isViewerNode: viewer.isViewerNode,
          })
          .catch(onExpandError);
      }, 0);
    } else if (platform.IS_THREADS) {
      setTimeout(() => {
        platform
          .expandThreadsGallery({
            context,
            mediaRect,
            originalUrl: primaryItem.url,
            isActive,
            initialNext,
            onImages: viewer.applyItems,
            getImageCount: viewer.getImageCount,
            isViewerNode: viewer.isViewerNode,
          })
          .catch(onExpandError);
      }, 0);
    }
  }

  window.addEventListener('contextmenu', onContextMenu, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'IG_VIEWER_OPEN_CONTEXT') return;
    openFromContext(message.srcUrl || '', message.mediaType || '');
  });
})();
