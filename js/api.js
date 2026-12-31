const DEFAULT_OWNER_ID = 'owner_main';
const GAS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbzoOgA9UPJqaxghh1aSVEX-KpoXV8FyUgoL3ENetK5oQoxD5-6ZRzOhV52SD0OXPjfe/exec'; // GAS URL

function getGasUrl() {
  return String(GAS_WEB_APP_URL || '').trim();
}

function deepClone_(obj) {
  return JSON.parse(JSON.stringify(obj));
}

async function apiGet(params = {}) {
  const url = getGasUrl();
  if (!url) {
    if (params && params.share) {
      const memo = APP_DATA.memos.find(m => m.shareToken === params.share && m.isShared);
      if (!memo) return { found: false };
      return {
        found: true,
        memo: { title: memo.title, note: memo.note || '' },
        items: APP_DATA.items.filter(it => it.memoId === memo.memoId)
      };
    }
    return deepClone_(APP_DATA);
  }

  const endpoint = new URL(url);
  if (params && params.share) {
    endpoint.searchParams.set('share', String(params.share));
  }
  if (params && params.folderShare) {
    endpoint.searchParams.set('folderShare', String(params.folderShare));
  }

  const res = await fetch(endpoint.toString(), {
    method: 'GET',
    // 外部（Recipe Book等）で追加された分が、ブラウザキャッシュの
    // 古い応答で隠れないよう、毎回取り直す
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error('通信に失敗しました（HTTP ' + res.status + '）');
  }

  const data = await res.json();
  if (data && data.error) {
    throw new Error(data.error);
  }
  return data;
}

async function apiPost(action, payload = {}) {
  const url = getGasUrl();
  if (!url) {
    throw new Error('GASのWebアプリURLが設定されていません。');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify({ action, payload })
  });

  if (!res.ok) {
    throw new Error('通信に失敗しました（HTTP ' + res.status + '）');
  }

  const data = await res.json();
  if (data && data.error) {
    throw new Error(data.error);
  }
  return data;
}