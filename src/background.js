chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'IG_VIEWER_DOWNLOAD' || !message.url) {
    return undefined;
  }

  const url = message.url;
  const filename = buildFilename(url);

  downloadImage(url, filename)
    .then((downloadId) => sendResponse({ ok: true, downloadId }))
    .catch((error) => {
      const text = error && error.message ? error.message : String(error);
      console.error('[放大IG照片] 下載失敗:', text);
      sendResponse({ ok: false, error: text });
    });

  return true;
});

async function downloadImage(url, filename) {
  try {
    const dataUrl = await fetchAsDataUrl(url);
    return await saveUrl(dataUrl, filename);
  } catch (error) {
    console.warn(
      '[放大IG照片] 改用直接下載網址:',
      error && error.message ? error.message : error
    );
    return await saveUrl(url, filename);
  }
}

async function fetchAsDataUrl(url) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const blob = await response.blob();
  return await blobToDataUrl(blob);
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + base64;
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

function buildFilename(url) {
  try {
    const clean = url.split('?')[0].split('#')[0];
    let name = decodeURIComponent(clean.substring(clean.lastIndexOf('/') + 1)) || '';
    name = name.replace(/[\\/:*?"<>|]+/g, '_');
    if (!name) name = 'instagram-photo';
    if (!/\.[a-z0-9]+$/i.test(name)) name += '.jpg';
    return name;
  } catch (_) {
    return 'instagram-photo.jpg';
  }
}
