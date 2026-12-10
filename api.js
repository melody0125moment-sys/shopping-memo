const DEFAULT_OWNER_ID = 'owner_main';

function getGasUrl() {
  return '';
}

function deepClone_(obj) {
  return JSON.parse(JSON.stringify(obj));
}

async function apiGet(params = {}) {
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

async function apiPost(action, payload = {}) {
  switch (action) {
    case 'createFolder': {
      const folderId = 'fld_' + Date.now();
      APP_DATA.folders.push({
        folderId,
        parentId: payload.parentId || '',
        ownerId: payload.ownerId || DEFAULT_OWNER_ID,
        name: payload.name,
        passcode: String(payload.passcode || '').trim(),
        sortOrder: APP_DATA.folders.length + 1
      });
      return deepClone_(APP_DATA);
    }

    case 'createMemo': {
      const createdMemoId = 'mem_' + Date.now();
      APP_DATA.memos.push({
        memoId: createdMemoId,
        folderId: payload.folderId || '',
        ownerId: payload.ownerId || DEFAULT_OWNER_ID,
        title: payload.title,
        note: payload.note || '',
        passcode: '',
        shareToken: '',
        isShared: false
      });
      return {
        createdMemoId,
        appData: deepClone_(APP_DATA)
      };
    }

    case 'saveShoppingItem': {
      const existingIndex = payload.itemId
        ? APP_DATA.items.findIndex(x => x.itemId === payload.itemId)
        : -1;
      const imageUrl = payload.newPhotoBase64 || payload.imageUrl || '';

      if (existingIndex >= 0) {
        const prev = APP_DATA.items[existingIndex];
        APP_DATA.items[existingIndex] = {
          ...prev,
          itemName: payload.itemName,
          priority: payload.priority || '中',
          buyPlace: payload.buyPlace || '',
          dueDate: payload.dueDate || '',
          productUrl: payload.productUrl || '',
          memo: payload.memo || '',
          imageUrl
        };
      } else {
        APP_DATA.items.push({
          itemId: 'itm_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          memoId: payload.memoId,
          ownerId: payload.ownerId || DEFAULT_OWNER_ID,
          itemName: payload.itemName,
          imageUrl,
          buyPlace: payload.buyPlace || '',
          dueDate: payload.dueDate || '',
          priority: payload.priority || '中',
          productUrl: payload.productUrl || '',
          memo: payload.memo || '',
          isBought: false
        });
      }
      return deepClone_(APP_DATA);
    }

    case 'toggleItemBought': {
      const target = APP_DATA.items.find(x => x.itemId === payload.itemId);
      if (target) target.isBought = Boolean(payload.isBought);
      return deepClone_(APP_DATA);
    }

    case 'toggleMemoShare': {
      const memo = APP_DATA.memos.find(m => m.memoId === payload.memoId);
      if (memo) {
        memo.isShared = Boolean(payload.enableShare);
        if (memo.isShared && !memo.shareToken) {
          memo.shareToken = 'tok_' + Date.now();
        }
      }
      return deepClone_(APP_DATA);
    }

    case 'saveMemoPasscode': {
      const memo = APP_DATA.memos.find(m => m.memoId === payload.memoId);
      if (memo) memo.passcode = payload.passcode || '';
      return deepClone_(APP_DATA);
    }

    case 'saveFolderPasscode': {
      const folder = APP_DATA.folders.find(f => f.folderId === payload.folderId);
      if (folder) folder.passcode = payload.passcode || '';
      return deepClone_(APP_DATA);
    }

    case 'deleteFolder': {
      const targetId = payload.folderId;
      const toDeleteFolderIds = new Set();
      const collectDescendants = (id) => {
        toDeleteFolderIds.add(id);
        APP_DATA.folders
          .filter(f => (f.parentId || '') === id)
          .forEach(child => collectDescendants(child.folderId));
      };
      collectDescendants(targetId);

      const memoIdsInDeletedFolders = new Set(
        APP_DATA.memos
          .filter(m => toDeleteFolderIds.has(m.folderId || ''))
          .map(m => m.memoId)
      );

      APP_DATA.folders = APP_DATA.folders.filter(f => !toDeleteFolderIds.has(f.folderId));
      APP_DATA.memos = APP_DATA.memos.filter(m => !toDeleteFolderIds.has(m.folderId || ''));
      APP_DATA.items = APP_DATA.items.filter(it => !memoIdsInDeletedFolders.has(it.memoId));
      return deepClone_(APP_DATA);
    }

    case 'deleteMemo': {
      const targetMemoId = payload.memoId;
      APP_DATA.memos = APP_DATA.memos.filter(m => m.memoId !== targetMemoId);
      APP_DATA.items = APP_DATA.items.filter(it => it.memoId !== targetMemoId);
      return deepClone_(APP_DATA);
    }

    default:
      throw new Error('未対応のアクションです: ' + action);
  }
  

  
}