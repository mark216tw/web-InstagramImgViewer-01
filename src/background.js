const CONTEXT_MENU_ID = 'ig-viewer-open';
const TARGET_URL_PATTERNS = [
  'https://www.instagram.com/*',
  'https://www.facebook.com/*',
  'https://web.facebook.com/*',
  'https://www.threads.com/*',
  'https://www.threads.net/*',
  'https://www.messenger.com/*',
  'https://x.com/*',
  'https://twitter.com/*',
];

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
};

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: '放大檢視照片／影片',
        contexts: ['image', 'video', 'page', 'link'],
        documentUrlPatterns: TARGET_URL_PATTERNS,
      },
      () => {
        if (chrome.runtime.lastError) {
          console.warn(
            '[放大IG照片] 建立右鍵選單失敗：',
            chrome.runtime.lastError.message
          );
        }
      }
    );
  });
}

chrome.runtime.onInstalled.addListener(setupContextMenu);
chrome.runtime.onStartup.addListener(setupContextMenu);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  if (!tab || typeof tab.id !== 'number') return;

  const options =
    typeof info.frameId === 'number' ? { frameId: info.frameId } : undefined;

  chrome.tabs.sendMessage(
    tab.id,
    {
      type: 'IG_VIEWER_OPEN_CONTEXT',
      srcUrl: info.srcUrl || '',
      mediaType: info.mediaType || '',
    },
    options,
    () => {
      if (chrome.runtime.lastError) {
        console.warn(
          '[放大IG照片] 無法開啟檢視器，請重新整理頁面後再試：',
          chrome.runtime.lastError.message
        );
      }
    }
  );
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.url) return undefined;

  if (message.type === 'IG_VIEWER_DOWNLOAD') {
    downloadMedia(message.url, message.mediaType, message.filename)
      .then((downloadId) => sendResponse({ ok: true, downloadId }))
      .catch((error) => {
        const text = error && error.message ? error.message : String(error);
        console.error('[放大IG照片] 下載失敗:', text);
        sendResponse({ ok: false, error: text });
      });
    return true;
  }

  if (message.type === 'IG_VIEWER_FETCH_DATA_URL') {
    fetchImagePayload(message.url)
      .then(({ dataUrl, mimeType }) =>
        sendResponse({ ok: true, dataUrl, mimeType })
      )
      .catch((error) => {
        const text = error && error.message ? error.message : String(error);
        sendResponse({ ok: false, error: text });
      });
    return true;
  }

  return undefined;
});

async function downloadMedia(url, mediaType, customFilename) {
  if (url.startsWith('data:')) {
    const mimeMatch = url.match(/^data:([^;,]+)/i);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png';
    const filename = customFilename || buildFilename('frame', mimeType, 'image');
    return await saveUrl(url, filename);
  }

  if (mediaType === 'video') {
    const filename = customFilename || buildFilename(url, '', 'video');
    return await saveUrl(url, filename);
  }

  try {
    const { dataUrl, mimeType } = await fetchImagePayload(url);
    const filename = customFilename || buildFilename(url, mimeType, 'image');
    return await saveUrl(dataUrl, filename);
  } catch (error) {
    console.warn(
      '[放大IG照片] 改用直接下載網址:',
      error && error.message ? error.message : error
    );
    const filename = customFilename || buildFilename(url, '', 'image');
    return await saveUrl(url, filename);
  }
}

async function fetchImagePayload(url) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const blob = await response.blob();
  const mimeType = (blob.type || '').split(';')[0].trim().toLowerCase();
  const dataUrl = await blobToDataUrl(blob, mimeType);
  return { dataUrl, mimeType };
}

async function blobToDataUrl(blob, mimeType) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  return 'data:' + (mimeType || 'image/jpeg') + ';base64,' + base64;
}

function saveUrl(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      { url, filename, saveAs: false },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (typeof downloadId === 'undefined') {
          reject(new Error('下載未建立'));
        } else {
          resolve(downloadId);
        }
      }
    );
  });
}

function buildFilename(url, mimeType, mediaType) {
  const isVideo = mediaType === 'video' || (mimeType && mimeType.startsWith('video/'));
  const defaultBase = isVideo ? 'video' : 'photo';
  const defaultExt = isVideo ? 'mp4' : 'jpg';
  const mimeExt = MIME_TO_EXT[mimeType] || '';
  try {
    const parsed = new URL(url);
    let name =
      decodeURIComponent(
        parsed.pathname.substring(parsed.pathname.lastIndexOf('/') + 1)
      ) || '';
    name = name.replace(/:[a-z0-9]+$/i, '');
    name = name.replace(/[\\/:*?"<>|]+/g, '_');
    if (!name) name = defaultBase;

    const extMatch = name.match(/\.([a-z0-9]+)$/i);
    if (extMatch) {
      const currentExt = extMatch[1].toLowerCase();
      if (mimeExt && currentExt !== mimeExt && !(currentExt === 'jpeg' && mimeExt === 'jpg')) {
        name = name.slice(0, -extMatch[0].length) + '.' + mimeExt;
      }
    } else {
      const format = (parsed.searchParams.get('format') || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      name += '.' + (mimeExt || format || defaultExt);
    }
    return name;
  } catch (_) {
    return defaultBase + '.' + (mimeExt || defaultExt);
  }
}
