// =========================================================
// 【役割】アプリ全体の状態管理（画面遷移・ドロワー開閉・データ保持）
// =========================================================
const MAX_FOLDER_DEPTH = 4;
const APP_OWNER_ID = typeof DEFAULT_OWNER_ID !== 'undefined' ? DEFAULT_OWNER_ID : 'default_user';

let APP_DATA = {
    folders: [],
    memos: [],
    items: []
};

let currentFolderId = '';
let currentMemoId = '';

// ドロワー・フォーム開閉状態
let isFolderFormOpen = false;
let isSubfolderDrawerOpen = false;
let isDirectMemoDrawerOpen = false;
let isItemFormOpen = false;
let isShareBoxOpen = false;
let isFolderPasscodeDrawerOpen = false;
let isPasscodeDrawerOpen = false;

// 【役割】メモ編集時に開いている対象メモID（空文字なら新規作成）
let editingMemoId = '';

// 編集・ロック解除・画像プレビュー用状態
let editingItemId = '';
const unlockedFolderIds = new Set();
const unlockedMemoIds = new Set();

let directMemoPhotoBase64 = '';
let pendingPhotoBase64 = '';

let toastTimer = null;

// =========================================================
// 【役割】ユーティリティ（エスケープ・トースト・階層計算・データ反映）
// =========================================================
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.style.display = 'none';
    }, 2400);
}

// フォルダの深さ（ルート直下 = 1）を算出
function getFolderDepth(folderId) {
    let depth = 0;
    let curId = folderId;
    const guard = new Set();
    while (curId && !guard.has(curId)) {
        guard.add(curId);
        const f = (APP_DATA.folders || []).find(item => item.folderId === curId);
        if (!f) break;
        depth += 1;
        curId = f.parentId || '';
    }
    return depth;
}

// パンくず用の祖先フォルダ配列（ルート→現在）を取得
function getFolderAncestors(folderId) {
    const chain = [];
    let curId = folderId;
    const guard = new Set();
    while (curId && !guard.has(curId)) {
        guard.add(curId);
        const f = (APP_DATA.folders || []).find(item => item.folderId === curId);
        if (!f) break;
        chain.unshift(f);
        curId = f.parentId || '';
    }
    return chain;
}

// フォルダにパスコードが設定されているか判定
function isFolderLocked(folder) {
    if (!folder || !folder.passcode) return false;
    return !unlockedFolderIds.has(folder.folderId);
}

// メモにパスコードが設定されているか判定
function isMemoLocked(memo) {
    if (!memo || !memo.passcode) return false;
    return !unlockedMemoIds.has(memo.memoId);
}

// 【役割】直近の APP_DATA キャッシュ保存キー
const CACHE_STORAGE_KEY = 'shopping_memo_app_data_cache_v1';

// 【役割】キャッシュされた APP_DATA を読み込む（破損時は無視して null を返す）
function loadCachedAppData() {
    try {
        const raw = localStorage.getItem(CACHE_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.folders)) {
            return {
                folders: parsed.folders || [],
                memos: parsed.memos || [],
                items: parsed.items || []
            };
        }
    } catch (_) { }
    return null;
}

// 【役割】最新の APP_DATA を localStorage に保存する
function saveCachedAppData(data) {
    try {
        localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({
            folders: data.folders || [],
            memos: data.memos || [],
            items: data.items || []
        }));
    } catch (_) { }
}

// 【役割】通信結果から最新の APP_DATA を取り出して反映し、キャッシュも更新する
function applyAppDataResponse(res) {
    if (!res) return;
    if (res.appData) {
        APP_DATA = res.appData;
    } else if (Array.isArray(res.folders)) {
        APP_DATA = {
            folders: res.folders || [],
            memos: res.memos || [],
            items: res.items || []
        };
    }
    saveCachedAppData(APP_DATA);
}

// =========================================================
// 【役割】画面遷移ヘルパー
// =========================================================
function selectFolder(folderId) {
    const targetFolderId = folderId || '';
    const prevFolderId = currentFolderId;
    if (prevFolderId && prevFolderId !== targetFolderId && typeof releaseFolderUnlock_ === 'function') {
        releaseFolderUnlock_(prevFolderId);
    }

    currentFolderId = targetFolderId;
    currentMemoId = '';
    isSubfolderDrawerOpen = false;
    isDirectMemoDrawerOpen = false;
    if (typeof closeFolderShareBox_ === 'function') {
        closeFolderShareBox_();
    }
    if (typeof resetItemFormState === 'function') {
        resetItemFormState();
    }
    renderApp();
}

function selectMemo(memoId) {
    currentMemoId = memoId || '';
    isShareBoxOpen = false;
    isPasscodeDrawerOpen = false;
    if (typeof resetItemFormState === 'function') {
        resetItemFormState();
    }
    renderApp();
}