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
let isPasscodeDrawerOpen = false;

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

// 通信結果から最新の APP_DATA を取り出して反映するヘルパー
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
}

// =========================================================
// 【役割】画面全体の描画（ビュー切り替え・ドロワー表示・一覧出力）
// =========================================================
function renderApp() {
    const folderView = document.getElementById('folder-view');
    const contentsView = document.getElementById('folder-contents-view');
    const memoDetailPanel = document.getElementById('memo-detail-panel');

    renderBreadcrumb();

    // ビュー3：メモ詳細画面
    if (currentMemoId) {
        if (folderView) folderView.hidden = true;
        if (contentsView) contentsView.hidden = true;
        if (memoDetailPanel) memoDetailPanel.hidden = false;
        renderMemoDetailView();
        return;
    }

    // ビュー2：選択中フォルダの中身画面
    if (currentFolderId) {
        if (folderView) folderView.hidden = true;
        if (contentsView) contentsView.hidden = false;
        if (memoDetailPanel) memoDetailPanel.hidden = true;
        renderFolderContentsView();
        return;
    }

    // ビュー1：フォルダ一覧画面（ルート）
    if (folderView) folderView.hidden = false;
    if (contentsView) contentsView.hidden = true;
    if (memoDetailPanel) memoDetailPanel.hidden = true;
    renderRootFolderView();
}

// 【役割】階層パンくずリストの描画
function renderBreadcrumb() {
    const nav = document.getElementById('breadcrumb');
    if (!nav) return;

    const parts = [
        `<button class="crumb-btn" type="button" data-folder-id="">
            <i class="fa-solid fa-house"></i> フォルダ一覧
        </button>`
    ];

    if (currentFolderId) {
        const ancestors = getFolderAncestors(currentFolderId);
        ancestors.forEach(f => {
            parts.push(`<span>/</span>`);
            parts.push(
                `<button class="crumb-btn" type="button" data-folder-id="${escapeHtml(f.folderId)}">
                    ${escapeHtml(f.name)}
                </button>`
            );
        });
    }

    if (currentMemoId) {
        const memo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
        if (memo) {
            parts.push(`<span>/</span>`);
            parts.push(`<span class="crumb-btn">${escapeHtml(memo.title)}</span>`);
        }
    }

    nav.innerHTML = parts.join('');
}

// 【役割】ルートフォルダ一覧画面と追加ドロワーの描画
function renderRootFolderView() {
    const drawer = document.getElementById('root-folder-drawer');
    if (drawer) {
        drawer.hidden = !isFolderFormOpen;
    }

    const listEl = document.getElementById('folder-list');
    if (!listEl) return;

    const rootFolders = (APP_DATA.folders || []).filter(f => !f.parentId);
    if (!rootFolders.length) {
        listEl.innerHTML = `<div class="empty">フォルダがまだありません。「フォルダを追加する」から作ってみよう。</div>`;
        return;
    }

    listEl.innerHTML = rootFolders.map(folder => {
        const hasPass = Boolean(folder.passcode);
        return `
            <div class="flat-row" data-folder-id="${escapeHtml(folder.folderId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(folder.name)}</span>
                    ${hasPass ? `<i class="fa-solid fa-lock" style="font-size:12px; color:var(--muted);"></i>` : ''}
                </div>
                <div class="flat-row-meta">
                    <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${escapeHtml(folder.folderId)}" title="削除">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                    <i class="fa-solid fa-chevron-right"></i>
                </div>
            </div>
        `;
    }).join('');
}

// 【役割】選択中フォルダの中身画面・ドロワー・サブフォルダ/メモ一覧の描画
function renderFolderContentsView() {
    const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!folder) {
        currentFolderId = '';
        renderApp();
        return;
    }

    const heading = document.getElementById('current-folder-heading');
    if (heading) heading.textContent = folder.name;

    const lockedBox = document.getElementById('folder-locked-box');
    const unlockedWrap = document.getElementById('folder-unlocked-content');
    const locked = isFolderLocked(folder);

    if (lockedBox) lockedBox.hidden = !locked;
    if (unlockedWrap) unlockedWrap.hidden = locked;

    // サブフォルダ作成ドロワーの表示状態
    const subDrawer = document.getElementById('subfolder-drawer');
    if (getFolderDepth(folder.folderId) >= MAX_FOLDER_DEPTH) {
        isSubfolderDrawerOpen = false;
    }
    if (subDrawer) {
        subDrawer.hidden = locked || !isSubfolderDrawerOpen;
    }

    // 直接メモ作成ドロワーの表示状態
    const directMemoDrawer = document.getElementById('direct-memo-drawer');
    if (directMemoDrawer) {
        directMemoDrawer.hidden = locked || !isDirectMemoDrawerOpen;
    }

    if (locked) return;

    const listEl = document.getElementById('folder-contents-list');
    if (!listEl) return;

    const childFolders = (APP_DATA.folders || []).filter(f => (f.parentId || '') === folder.folderId);
    const childMemos = (APP_DATA.memos || []).filter(m => (m.folderId || '') === folder.folderId);

    const folderRows = childFolders.map(sub => `
        <div class="flat-row" data-folder-id="${escapeHtml(sub.folderId)}">
            <div class="flat-row-main">
                <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                <span class="flat-row-title">${escapeHtml(sub.name)}</span>
                ${sub.passcode ? `<i class="fa-solid fa-lock" style="font-size:12px; color:var(--muted);"></i>` : ''}
            </div>
            <div class="flat-row-meta">
                <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${escapeHtml(sub.folderId)}" title="削除">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
                <i class="fa-solid fa-chevron-right"></i>
            </div>
        </div>
    `).join('');

    const memoRows = childMemos.map(memo => {
        const count = (APP_DATA.items || []).filter(it => it.memoId === memo.memoId).length;
        return `
            <div class="flat-row" data-memo-id="${escapeHtml(memo.memoId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-note-sticky" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(memo.title)}</span>
                    ${memo.passcode ? `<i class="fa-solid fa-lock" style="font-size:12px; color:var(--muted);"></i>` : ''}
                </div>
                <div class="flat-row-meta">
                    <span>${count}件</span>
                    <button class="row-delete-btn js-delete-memo" type="button" data-memo-id="${escapeHtml(memo.memoId)}" title="削除">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                    <i class="fa-solid fa-chevron-right"></i>
                </div>
            </div>
        `;
    }).join('');

    if (!folderRows && !memoRows) {
        listEl.innerHTML = `<div class="empty">まだ中身がありません。「フォルダ作成」または「メモ作成」から追加しよう。</div>`;
        return;
    }

    listEl.innerHTML = `
        ${folderRows ? `<div class="sub-block"><div class="sub-block-label">サブフォルダ</div>${folderRows}</div>` : ''}
        ${memoRows ? `<div class="sub-block"><div class="sub-block-label">メモ</div>${memoRows}</div>` : ''}
    `;
}

// 【役割】メモ詳細＆アイテム一覧画面の描画
function renderMemoDetailView() {
    const memo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
    if (!memo) {
        currentMemoId = '';
        renderApp();
        return;
    }

    const titleEl = document.getElementById('active-memo-title');
    if (titleEl) titleEl.textContent = memo.title;

    const passDrawer = document.getElementById('passcode-drawer');
    if (passDrawer) passDrawer.hidden = !isPasscodeDrawerOpen;

    const lockedBox = document.getElementById('memo-locked-box');
    const unlockedWrap = document.getElementById('memo-unlocked-content');
    const locked = isMemoLocked(memo);

    if (lockedBox) lockedBox.hidden = !locked;
    if (unlockedWrap) unlockedWrap.hidden = locked;
    if (locked) return;

    const shareBox = document.getElementById('share-box');
    if (shareBox) {
        shareBox.hidden = !isShareBoxOpen;
        if (isShareBoxOpen) {
            const shareInput = document.getElementById('share-url-input');
            if (shareInput) {
                const url = new URL(window.location.href);
                url.searchParams.set('share', memo.shareToken || memo.memoId);
                shareInput.value = url.toString();
            }
        }
    }

    const formDrawer = document.getElementById('item-form-drawer');
    if (formDrawer) formDrawer.hidden = !isItemFormOpen;

    const formTitle = document.getElementById('item-form-title');
    if (formTitle) {
        formTitle.textContent = editingItemId ? 'アイテムを編集' : '新しいアイテムを追加';
    }

    const listEl = document.getElementById('item-list');
    if (!listEl) return;

    const items = (APP_DATA.items || []).filter(it => it.memoId === memo.memoId);
    if (!items.length) {
        listEl.innerHTML = `<div class="empty">アイテムはまだありません。「追加」から登録してみよう。</div>`;
        return;
    }

    listEl.innerHTML = items.map(item => {
        const boughtClass = item.isBought ? 'bought' : '';
        const prioClass = item.priority === '高' ? 'badge badge-high' : 'badge';
        const thumbHtml = item.photoUrl
            ? `<img src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" />`
            : `<span>画像なし</span>`;

        return `
            <div class="item-card ${boughtClass}">
                <div class="item-thumb">${thumbHtml}</div>
                <div>
                    <div class="item-head">
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                            <input type="checkbox" class="js-toggle-bought" data-item-id="${escapeHtml(item.itemId)}" ${item.isBought ? 'checked' : ''} />
                            <span class="item-title">${escapeHtml(item.name)}</span>
                        </label>
                        <button class="btn btn-sm js-edit-item" type="button" data-item-id="${escapeHtml(item.itemId)}">編集</button>
                    </div>
                    <div class="badges">
                        ${item.priority ? `<span class="${prioClass}">重要度: ${escapeHtml(item.priority)}</span>` : ''}
                        ${item.buyPlace ? `<span class="badge">${escapeHtml(item.buyPlace)}</span>` : ''}
                        ${item.dueDate ? `<span class="badge">期限: ${escapeHtml(item.dueDate)}</span>` : ''}
                    </div>
                    ${item.productUrl ? `<div class="item-link-wrap"><a class="item-link" href="${escapeHtml(item.productUrl)}" target="_blank" rel="noopener noreferrer">商品ページを開く</a></div>` : ''}
                    ${item.memo ? `<div class="item-memo">${escapeHtml(item.memo)}</div>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

// 【役割】検索結果の描画
function renderSearchResults() {
    const input = document.getElementById('search-all-input');
    const card = document.getElementById('search-results-card');
    const listEl = document.getElementById('search-results-list');
    if (!input || !card || !listEl) return;

    const q = input.value.trim().toLowerCase();
    if (!q) {
        card.hidden = true;
        listEl.innerHTML = '';
        return;
    }

    const matchedFolders = (APP_DATA.folders || []).filter(f =>
        String(f.name || '').toLowerCase().includes(q)
    );
    const matchedMemos = (APP_DATA.memos || []).filter(m =>
        String(m.title || '').toLowerCase().includes(q) || String(m.note || '').toLowerCase().includes(q)
    );
    const matchedItems = (APP_DATA.items || []).filter(it =>
        String(it.name || '').toLowerCase().includes(q) ||
        String(it.buyPlace || '').toLowerCase().includes(q) ||
        String(it.memo || '').toLowerCase().includes(q)
    );

    const rows = [];

    matchedFolders.forEach(f => {
        rows.push(`
            <div class="flat-row js-open-search-folder" data-folder-id="${escapeHtml(f.folderId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder"></i>
                    <span class="flat-row-title">${escapeHtml(f.name)}</span>
                </div>
                <div class="flat-row-meta"><span>フォルダ</span></div>
            </div>
        `);
    });

    matchedMemos.forEach(m => {
        rows.push(`
            <div class="flat-row js-open-search-memo" data-folder-id="${escapeHtml(m.folderId || '')}" data-memo-id="${escapeHtml(m.memoId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-note-sticky"></i>
                    <span class="flat-row-title">${escapeHtml(m.title)}</span>
                </div>
                <div class="flat-row-meta"><span>メモ</span></div>
            </div>
        `);
    });

    matchedItems.forEach(it => {
        const parentMemo = (APP_DATA.memos || []).find(m => m.memoId === it.memoId);
        rows.push(`
            <div class="flat-row js-open-search-memo" data-folder-id="${escapeHtml(parentMemo ? (parentMemo.folderId || '') : '')}" data-memo-id="${escapeHtml(it.memoId)}">
                <div class="flat-row-main">
                    <i class="fa-solid fa-cart-shopping"></i>
                    <div>
                        <div class="flat-row-title">${escapeHtml(it.name)}</div>
                        <div class="search-snippet">${escapeHtml(parentMemo ? parentMemo.title : '')}</div>
                    </div>
                </div>
                <div class="flat-row-meta"><span>アイテム</span></div>
            </div>
        `);
    });

    card.hidden = false;
    listEl.innerHTML = rows.length ? rows.join('') : `<div class="empty">一致する項目が見つかりませんでした。</div>`;
}

// 【役割】共有専用ビューの描画
function renderSharedView(sharedData) {
    const sharedView = document.getElementById('shared-view');
    const appRoot = document.getElementById('app-root');
    if (!sharedView) return;

    if (appRoot) {
        Array.from(appRoot.children).forEach(child => {
            if (child.id !== 'shared-view') child.hidden = true;
        });
    }
    sharedView.hidden = false;

    const titleEl = document.getElementById('shared-title');
    const noteEl = document.getElementById('shared-note');
    const itemsEl = document.getElementById('shared-items');

    if (!sharedData || sharedData.found === false) {
        if (titleEl) titleEl.textContent = '共有リンクが見つかりません';
        if (itemsEl) itemsEl.innerHTML = `<div class="empty">リンクが無効か、共有が解除されています。</div>`;
        return;
    }

    const memo = sharedData.memo || {};
    const items = sharedData.items || [];
    if (titleEl) titleEl.textContent = memo.title || '共有メモ';
    if (noteEl) {
        noteEl.textContent = memo.note || '';
        noteEl.hidden = !memo.note;
    }
    if (itemsEl) {
        itemsEl.innerHTML = items.length
            ? items.map(it => `
                <div class="item-card ${it.isBought ? 'bought' : ''}">
                    <div class="item-thumb">${it.photoUrl ? `<img src="${escapeHtml(it.photoUrl)}" alt="${escapeHtml(it.name)}" />` : `<span>画像なし</span>`}</div>
                    <div>
                        <div class="item-title">${escapeHtml(it.name)}</div>
                        ${it.memo ? `<div class="item-memo">${escapeHtml(it.memo)}</div>` : ''}
                    </div>
                </div>
            `).join('')
            : `<div class="empty">登録されているアイテムはありません。</div>`;
    }
}

// =========================================================
// 【役割】画面遷移・フォームリセット・データ操作アクション
// =========================================================
function selectFolder(folderId) {
    currentFolderId = folderId || '';
    currentMemoId = '';
    isSubfolderDrawerOpen = false;
    isDirectMemoDrawerOpen = false;
    resetItemFormState();
    renderApp();
}

function selectMemo(memoId) {
    currentMemoId = memoId || '';
    isShareBoxOpen = false;
    isPasscodeDrawerOpen = false;
    resetItemFormState();
    renderApp();
}

function resetDirectMemoForm() {
    isDirectMemoDrawerOpen = false;
    directMemoPhotoBase64 = '';
    const ids = ['dm-item-name', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const prio = document.getElementById('dm-priority');
    if (prio) prio.value = '中';
    const wrap = document.getElementById('dm-photo-preview-wrap');
    if (wrap) wrap.hidden = true;
}

function resetItemFormState() {
    editingItemId = '';
    isItemFormOpen = false;
    pendingPhotoBase64 = '';
    const ids = ['f-item-name', 'f-buy-place', 'f-due-date', 'f-product-url', 'f-photo-file', 'f-memo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const prio = document.getElementById('f-priority');
    if (prio) prio.value = '中';
    const wrap = document.getElementById('photo-preview-wrap');
    if (wrap) wrap.hidden = true;
}

function fillItemFormForEdit(itemId) {
    const item = (APP_DATA.items || []).find(it => it.itemId === itemId);
    if (!item) return;
    editingItemId = item.itemId;
    isItemFormOpen = true;
    pendingPhotoBase64 = '';

    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v || '';
    };
    setVal('f-item-name', item.name);
    setVal('f-priority', item.priority || '中');
    setVal('f-buy-place', item.buyPlace);
    setVal('f-due-date', item.dueDate);
    setVal('f-product-url', item.productUrl);
    setVal('f-memo', item.memo);

    const wrap = document.getElementById('photo-preview-wrap');
    const img = document.getElementById('photo-preview-img');
    if (item.photoUrl && wrap && img) {
        img.src = item.photoUrl;
        wrap.hidden = false;
    } else if (wrap) {
        wrap.hidden = true;
    }
    renderApp();
}

async function createFolderWithName(name, parentId, passcode) {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
        showToast('フォルダ名を入力してね');
        return false;
    }
    if (parentId && getFolderDepth(parentId) >= MAX_FOLDER_DEPTH) {
        showToast('これ以上深い階層には作成できません');
        return false;
    }

    try {
        showToast('フォルダ作成中…');
        const res = await apiPost('createFolder', {
            name: trimmed,
            parentId: parentId || '',
            passcode: String(passcode || '').trim(),
            ownerId: APP_OWNER_ID
        });
        applyAppDataResponse(res);
        renderApp();
        renderSearchResults();
        showToast('フォルダを追加しました');
        return true;
    } catch (err) {
        showToast('エラー: ' + err.message);
        return false;
    }
}

async function handleSaveDirectMemo() {
    const nameEl = document.getElementById('dm-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    const priority = (document.getElementById('dm-priority') || {}).value || '中';
    const buyPlace = ((document.getElementById('dm-buy-place') || {}).value || '').trim();
    const dueDate = ((document.getElementById('dm-due-date') || {}).value || '').trim();
    const productUrl = ((document.getElementById('dm-product-url') || {}).value || '').trim();
    const memoText = ((document.getElementById('dm-memo') || {}).value || '').trim();

    try {
        showToast('メモとアイテムを登録中…');
        const memoRes = await apiPost('createMemo', {
            folderId: currentFolderId || '',
            title: itemName,
            note: '',
            ownerId: APP_OWNER_ID
        });
        applyAppDataResponse(memoRes);

        const createdMemo =
            (memoRes && memoRes.memo) ||
            (APP_DATA.memos || []).slice().reverse().find(m => m.title === itemName && (m.folderId || '') === (currentFolderId || ''));

        if (createdMemo) {
            const itemRes = await apiPost('saveItem', {
                memoId: createdMemo.memoId,
                name: itemName,
                priority,
                buyPlace,
                dueDate,
                productUrl,
                photoBase64: directMemoPhotoBase64 || '',
                memo: memoText,
                ownerId: APP_OWNER_ID
            });
            applyAppDataResponse(itemRes);
        }

        resetDirectMemoForm();
        renderApp();
        renderSearchResults();
        showToast('メモを登録しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

async function handleSaveItem() {
    const nameEl = document.getElementById('f-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    const priority = (document.getElementById('f-priority') || {}).value || '中';
    const buyPlace = ((document.getElementById('f-buy-place') || {}).value || '').trim();
    const dueDate = ((document.getElementById('f-due-date') || {}).value || '').trim();
    const productUrl = ((document.getElementById('f-product-url') || {}).value || '').trim();
    const memoText = ((document.getElementById('f-memo') || {}).value || '').trim();

    try {
        showToast(editingItemId ? '更新中…' : '登録中…');
        const payload = {
            memoId: currentMemoId,
            name: itemName,
            priority,
            buyPlace,
            dueDate,
            productUrl,
            photoBase64: pendingPhotoBase64 || '',
            memo: memoText,
            ownerId: APP_OWNER_ID
        };
        if (editingItemId) {
            payload.itemId = editingItemId;
        }
        const res = await apiPost('saveItem', payload);
        applyAppDataResponse(res);
        resetItemFormState();
        renderApp();
        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

async function handleSaveMemoPasscode(newCode) {
    const activeMemo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const code = String(newCode || '').trim();
    try {
        const res = await apiPost('saveMemoPasscode', {
            memoId: activeMemo.memoId,
            passcode: code
        });
        applyAppDataResponse(res);
        if (code) unlockedMemoIds.add(activeMemo.memoId);
        else unlockedMemoIds.delete(activeMemo.memoId);
        isPasscodeDrawerOpen = false;
        renderApp();
        showToast(code ? 'パスコードを設定しました' : 'パスコードを解除しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

function handleUnlockFolder() {
    const activeFolder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const input = document.getElementById('unlock-folder-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeFolder.passcode || '')) {
        unlockedFolderIds.add(activeFolder.folderId);
        if (input) input.value = '';
        renderApp();
        showToast('ロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

function handleUnlockMemo() {
    const activeMemo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const input = document.getElementById('unlock-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeMemo.passcode || '')) {
        unlockedMemoIds.add(activeMemo.memoId);
        if (input) input.value = '';
        renderApp();
        showToast('ロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

async function handleDeleteFolder(folderId) {
    const target = (APP_DATA.folders || []).find(f => f.folderId === folderId);
    if (!target) return;
    if (!window.confirm(`フォルダ「${target.name}」を削除しますか？（中身も一緒に削除されます）`)) return;
    try {
        const res = await apiPost('deleteFolder', { folderId });
        applyAppDataResponse(res);
        unlockedFolderIds.delete(folderId);
        if (currentFolderId === folderId) {
            currentFolderId = target.parentId || '';
            currentMemoId = '';
        }
        renderApp();
        renderSearchResults();
        showToast('フォルダを削除しました');
    } catch (err) {
        showToast('削除エラー: ' + err.message);
    }
}

async function handleDeleteMemo(memoId) {
    const target = (APP_DATA.memos || []).find(m => m.memoId === memoId);
    if (!target) return;
    if (!window.confirm(`メモ「${target.title}」を削除しますか？`)) return;
    try {
        const res = await apiPost('deleteMemo', { memoId });
        applyAppDataResponse(res);
        if (currentMemoId === memoId) {
            currentMemoId = '';
        }
        renderApp();
        renderSearchResults();
        showToast('メモを削除しました');
    } catch (err) {
        showToast('削除エラー: ' + err.message);
    }
}

function copyShareUrl() {
    const input = document.getElementById('share-url-input');
    if (!input || !input.value) return;
    navigator.clipboard?.writeText(input.value).catch(() => {});
    input.select();
    showToast('共有リンクをコピーしました');
}

// =========================================================
// 【役割】イベント登録（重複しないよう単一のリスナーで管理）
// =========================================================
function bindEvents() {
    // 検索入力・クリア
    const searchInput = document.getElementById('search-all-input');
    if (searchInput) {
        searchInput.addEventListener('input', renderSearchResults);
    }
    const clearSearchBtn = document.getElementById('btn-clear-search');
    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            renderSearchResults();
        });
    }

    // ルートフォルダ追加ボタン（#btn-create-root-folder）
    const createRootBtn = document.getElementById('btn-create-root-folder');
    if (createRootBtn) {
        createRootBtn.addEventListener('click', async () => {
            const nameInput = document.getElementById('root-folder-name');
            const passInput = document.getElementById('root-folder-passcode');
            const ok = await createFolderWithName(
                nameInput ? nameInput.value : '',
                '',
                passInput ? passInput.value : ''
            );
            if (ok) {
                if (nameInput) nameInput.value = '';
                if (passInput) passInput.value = '';
                isFolderFormOpen = false;
                renderApp();
            }
        });
    }

    // サブフォルダ作成ボタン（#btn-create-subfolder）
    const createSubBtn = document.getElementById('btn-create-subfolder');
    if (createSubBtn) {
        createSubBtn.addEventListener('click', async () => {
            const nameInput = document.getElementById('subfolder-name');
            const passInput = document.getElementById('subfolder-passcode');
            const ok = await createFolderWithName(
                nameInput ? nameInput.value : '',
                currentFolderId,
                passInput ? passInput.value : ''
            );
            if (ok) {
                if (nameInput) nameInput.value = '';
                if (passInput) passInput.value = '';
                isSubfolderDrawerOpen = false;
                renderApp();
            }
        });
    }

    // 直接メモ作成・アイテム登録・画像プレビュー
    const saveDirectMemoBtn = document.getElementById('btn-save-direct-memo');
    if (saveDirectMemoBtn) {
        saveDirectMemoBtn.addEventListener('click', handleSaveDirectMemo);
    }

    const closeDirectMemoBtn = document.getElementById('btn-close-direct-memo');
    if (closeDirectMemoBtn) {
        closeDirectMemoBtn.addEventListener('click', () => {
            resetDirectMemoForm();
            renderApp();
        });
    }

    const dmPhotoFile = document.getElementById('dm-photo-file');
    if (dmPhotoFile) {
        dmPhotoFile.addEventListener('change', event => {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                directMemoPhotoBase64 = e.target.result;
                const wrap = document.getElementById('dm-photo-preview-wrap');
                const img = document.getElementById('dm-photo-preview-img');
                if (img) img.src = directMemoPhotoBase64;
                if (wrap) wrap.hidden = false;
            };
            reader.readAsDataURL(file);
        });
    }

    const itemPhotoFile = document.getElementById('f-photo-file');
    if (itemPhotoFile) {
        itemPhotoFile.addEventListener('change', event => {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                pendingPhotoBase64 = e.target.result;
                const wrap = document.getElementById('photo-preview-wrap');
                const img = document.getElementById('photo-preview-img');
                if (img) img.src = pendingPhotoBase64;
                if (wrap) wrap.hidden = false;
            };
            reader.readAsDataURL(file);
        });
    }

    const saveItemBtn = document.getElementById('btn-save-item');
    if (saveItemBtn) {
        saveItemBtn.addEventListener('click', handleSaveItem);
    }

    const closeFormBtn = document.getElementById('btn-close-form');
    if (closeFormBtn) {
        closeFormBtn.addEventListener('click', () => {
            resetItemFormState();
            renderApp();
        });
    }

    // パスコード・共有・ロック解除
    const savePassBtn = document.getElementById('btn-save-passcode');
    if (savePassBtn) {
        savePassBtn.addEventListener('click', () => {
            const input = document.getElementById('f-passcode-input');
            handleSaveMemoPasscode(input ? input.value : '');
        });
    }

    const clearPassBtn = document.getElementById('btn-clear-passcode');
    if (clearPassBtn) {
        clearPassBtn.addEventListener('click', () => handleSaveMemoPasscode(''));
    }

    const unlockFolderBtn = document.getElementById('btn-unlock-folder');
    if (unlockFolderBtn) {
        unlockFolderBtn.addEventListener('click', handleUnlockFolder);
    }

    const unlockMemoBtn = document.getElementById('btn-unlock-memo');
    if (unlockMemoBtn) {
        unlockMemoBtn.addEventListener('click', handleUnlockMemo);
    }

    const copyShareBtn = document.getElementById('btn-copy-share');
    if (copyShareBtn) {
        copyShareBtn.addEventListener('click', copyShareUrl);
    }

    // 画面全体のクリックイベント委譲（ドロワー開閉・画面遷移・削除・検索結果）
    document.addEventListener('click', async e => {
        // 検索結果クリック
        const searchFolderRow = e.target.closest('.js-open-search-folder');
        if (searchFolderRow) {
            if (searchInput) searchInput.value = '';
            renderSearchResults();
            selectFolder(searchFolderRow.getAttribute('data-folder-id'));
            return;
        }
        const searchMemoRow = e.target.closest('.js-open-search-memo');
        if (searchMemoRow) {
            if (searchInput) searchInput.value = '';
            renderSearchResults();
            currentFolderId = searchMemoRow.getAttribute('data-folder-id') || '';
            currentMemoId = searchMemoRow.getAttribute('data-memo-id') || '';
            isSubfolderDrawerOpen = false;
            isDirectMemoDrawerOpen = false;
            resetItemFormState();
            renderApp();
            return;
        }

        // ルートフォルダ追加ドロワー開閉
        if (e.target.closest('#btn-open-folder-form')) {
            isFolderFormOpen = !isFolderFormOpen;
            renderApp();
            return;
        }

        // サブフォルダ作成ドロワー開閉
        if (e.target.closest('#btn-toggle-subfolder-drawer')) {
            if (getFolderDepth(currentFolderId) >= MAX_FOLDER_DEPTH) {
                isSubfolderDrawerOpen = false;
                showToast('これ以上深い階層には作成できません');
                renderApp();
                return;
            }
            isSubfolderDrawerOpen = !isSubfolderDrawerOpen;
            if (isSubfolderDrawerOpen) isDirectMemoDrawerOpen = false;
            renderApp();
            return;
        }

        // 直接メモ作成ドロワー開閉
        if (e.target.closest('#btn-toggle-direct-memo-drawer')) {
            isDirectMemoDrawerOpen = !isDirectMemoDrawerOpen;
            if (isDirectMemoDrawerOpen) isSubfolderDrawerOpen = false;
            renderApp();
            return;
        }

        // メモ詳細：アイテム追加フォーム開閉・共有ボックス開閉
        if (e.target.closest('#btn-toggle-form')) {
            editingItemId = '';
            isItemFormOpen = !isItemFormOpen;
            renderApp();
            return;
        }
        if (e.target.closest('#btn-toggle-share')) {
            isShareBoxOpen = !isShareBoxOpen;
            renderApp();
            return;
        }

        // 戻るボタン
        if (e.target.closest('#btn-back-to-folders')) {
            const cur = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
            selectFolder(cur ? (cur.parentId || '') : '');
            return;
        }
        if (e.target.closest('#btn-back-to-contents')) {
            currentMemoId = '';
            resetItemFormState();
            renderApp();
            return;
        }

        // パンくずクリック
        const crumbBtn = e.target.closest('#breadcrumb [data-folder-id]');
        if (crumbBtn) {
            selectFolder(crumbBtn.getAttribute('data-folder-id'));
            return;
        }

        // 削除ボタン（フォルダ・メモ）
        const delFolderBtn = e.target.closest('.js-delete-folder');
        if (delFolderBtn) {
            e.stopPropagation();
            const targetId = delFolderBtn.getAttribute('data-folder-id') || currentFolderId;
            if (targetId) await handleDeleteFolder(targetId);
            return;
        }
        const delMemoBtn = e.target.closest('.js-delete-memo');
        if (delMemoBtn) {
            e.stopPropagation();
            const targetId = delMemoBtn.getAttribute('data-memo-id') || currentMemoId;
            if (targetId) await handleDeleteMemo(targetId);
            return;
        }

        // アイテム編集ボタン
        const editItemBtn = e.target.closest('.js-edit-item');
        if (editItemBtn) {
            fillItemFormForEdit(editItemBtn.getAttribute('data-item-id'));
            return;
        }

        // フォルダ行・メモ行クリック
        const folderRow = e.target.closest('[data-folder-id]');
        if (folderRow) {
            selectFolder(folderRow.getAttribute('data-folder-id'));
            return;
        }
        const memoRow = e.target.closest('[data-memo-id]');
        if (memoRow) {
            selectMemo(memoRow.getAttribute('data-memo-id'));
        }
    });

    // 購入済みチェックボックス変更
    document.addEventListener('change', async e => {
        const chk = e.target.closest('.js-toggle-bought');
        if (!chk) return;
        const itemId = chk.getAttribute('data-item-id');
        const isBought = chk.checked;
        try {
            const res = await apiPost('toggleItemBought', { itemId, isBought });
            applyAppDataResponse(res);
            renderApp();
        } catch (err) {
            showToast('エラー: ' + err.message);
        }
    });
}

// =========================================================
// 【役割】初期起動処理（イベント登録・初回描画・GASデータ取得）
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderApp();

    if (typeof getGasUrl === 'function' && !getGasUrl()) return;

    const params = new URLSearchParams(window.location.search);
    const shareToken = (params.get('share') || '').trim();

    try {
        if (shareToken) {
            const sharedData = await apiGet({ share: shareToken });
            renderSharedView(sharedData);
        } else {
            const data = await apiGet();
            applyAppDataResponse(data);
            renderApp();
        }
    } catch (err) {
        if (shareToken) {
            renderSharedView({ found: false });
        } else {
            showToast('読み込みエラー: ' + err.message);
        }
    }
});