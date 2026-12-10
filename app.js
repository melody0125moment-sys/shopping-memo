let APP_DATA = {
    folders: [],
    memos: [],
    items: [],
    webAppUrl: ''
};

let currentFolderId = '';
let currentMemoId = '';
let editingItemId = '';
let isItemFormOpen = false;
let isFolderFormOpen = false;
let isSubfolderDrawerOpen = false;
let isDirectMemoDrawerOpen = false;
let directMemoPhotoBase64 = '';
let isPasscodeDrawerOpen = false;
let pendingPhotoBase64 = '';
let pendingPhotoPreviewUrl = '';
let isFolderPasscodeDrawerOpen = false;
const unlockedMemoIds = new Set();
const unlockedFolderIds = new Set();

function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => {
        el.style.display = 'none';
    }, 2400);
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return '';
}

function isFolderLocked(folder) {
    if (!folder || !folder.passcode) return false;
    return !unlockedFolderIds.has(folder.folderId);
}

function isMemoLocked(memo) {
    const folder = memo && memo.folderId
        ? APP_DATA.folders.find(f => f.folderId === memo.folderId)
        : null;
    return folder ? isFolderLocked(folder) : false;
}

function renderSharedView(data) {
    document.getElementById('main-view').hidden = true;
    document.getElementById('shared-view').hidden = false;
    document.getElementById('header-right').textContent = '共有ビュー（このメモのみ表示中）';

    const titleEl = document.getElementById('shared-title');
    const noteEl = document.getElementById('shared-note');
    const itemsEl = document.getElementById('shared-items');

    if (!data || !data.found || !data.memo) {
        titleEl.textContent = '共有メモが見つかりません';
        noteEl.hidden = true;
        itemsEl.innerHTML = '<div class="empty">共有がオフになっているか、リンクが無効です。</div>';
        return;
    }

    titleEl.textContent = data.memo.title || '共有された買い物メモ';
    if (data.memo.note) {
        noteEl.textContent = data.memo.note;
        noteEl.hidden = false;
    } else {
        noteEl.hidden = true;
    }

    if (!data.items || !data.items.length) {
        itemsEl.innerHTML = '<div class="empty">このメモにはまだアイテムがありません。</div>';
        return;
    }

    itemsEl.innerHTML = data.items.map(it => {
        const safeUrl = sanitizeUrl(it.productUrl);
        const statusIcon = it.isBought
            ? '<i class="fa-solid fa-square-check"></i>'
            : '<i class="fa-regular fa-square"></i>';
        return `
      <div class="item-card ${it.isBought ? 'bought' : ''}">
        <div class="item-thumb">
          ${it.imageUrl ? `<img src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.itemName)}" />` : '写真なし'}
        </div>
        <div>
          <div class="item-title">
            ${statusIcon} ${escapeHtml(it.itemName)}
          </div>
          <div class="badges">
            <span class="badge ${it.priority === '高' ? 'badge-high' : ''}">重要度: ${escapeHtml(it.priority || '中')}</span>
            ${it.buyPlace ? `<span class="badge">場所・サイト: ${escapeHtml(it.buyPlace)}</span>` : ''}
            ${it.dueDate ? `<span class="badge">期限: ${escapeHtml(it.dueDate)}</span>` : ''}
          </div>
          ${safeUrl ? `
            <div class="item-link-wrap">
              <a class="item-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> 商品URLを開く
              </a>
            </div>
          ` : ''}
          ${it.memo ? `<div class="item-memo">${escapeHtml(it.memo)}</div>` : ''}
        </div>
      </div>
    `;
    }).join('');
}

function getFolderPath(folderId) {
    const path = [];
    let cur = folderId;
    const visited = new Set();
    while (cur && !visited.has(cur)) {
        visited.add(cur);
        const f = APP_DATA.folders.find(x => x.folderId === cur);
        if (!f) break;
        path.unshift(f);
        cur = f.parentId;
    }
    return path;
}

const MAX_FOLDER_DEPTH = 4;

function getFolderDepth(folderId) {
    if (!folderId) return 0;
    return getFolderPath(folderId).length;
}

function resetItemFormState() {
    editingItemId = '';
    isItemFormOpen = false;
    pendingPhotoBase64 = '';
    pendingPhotoPreviewUrl = '';
    const fileInput = document.getElementById('f-photo-file');
    if (fileInput) fileInput.value = '';
}

function resetDirectMemoForm() {
    isDirectMemoDrawerOpen = false;
    directMemoPhotoBase64 = '';
    const nameEl = document.getElementById('dm-item-name');
    if (nameEl) nameEl.value = '';
    const prioEl = document.getElementById('dm-priority');
    if (prioEl) prioEl.value = '中';
    const placeEl = document.getElementById('dm-buy-place');
    if (placeEl) placeEl.value = '';
    const dueEl = document.getElementById('dm-due-date');
    if (dueEl) dueEl.value = '';
    const urlEl = document.getElementById('dm-product-url');
    if (urlEl) urlEl.value = '';
    const fileEl = document.getElementById('dm-photo-file');
    if (fileEl) fileEl.value = '';
    const memoEl = document.getElementById('dm-memo');
    if (memoEl) memoEl.value = '';
    const wrap = document.getElementById('dm-photo-preview-wrap');
    if (wrap) wrap.hidden = true;
    const img = document.getElementById('dm-photo-preview-img');
    if (img) img.removeAttribute('src');
}

function renderSearchResults() {
    const inputEl = document.getElementById('search-all-input');
    const rawQuery = (inputEl && inputEl.value || '').trim();
    const query = rawQuery.toLowerCase();
    const card = document.getElementById('search-results-card');
    const titleEl = document.getElementById('search-results-title');
    const listEl = document.getElementById('search-results-list');

    if (!query) {
        if (card) card.hidden = true;
        if (listEl) listEl.innerHTML = '';
        return;
    }

    if (card) card.hidden = false;
    if (titleEl) titleEl.textContent = `検索結果：「${rawQuery}」`;

    const matchedFolders = APP_DATA.folders.filter(f =>
        String(f.name || '').toLowerCase().includes(query)
    );

    const matchedMemos = APP_DATA.memos.filter(m => {
        const titleHit = String(m.title || '').toLowerCase().includes(query);
        const noteHit = String(m.note || '').toLowerCase().includes(query);
        const relatedItems = APP_DATA.items.filter(it => it.memoId === m.memoId);
        const bodyHit = relatedItems.some(it =>
            String(it.itemName || '').toLowerCase().includes(query) ||
            String(it.buyPlace || '').toLowerCase().includes(query) ||
            String(it.memo || '').toLowerCase().includes(query)
        );
        return titleHit || noteHit || bodyHit;
    });

    const folderHtml = matchedFolders.map(f => {
        const locked = isFolderLocked(f);
        return `
          <button class="flat-row js-open-search-folder" type="button" data-folder-id="${escapeHtml(f.folderId)}">
            <span class="flat-row-main">
              <i class="fa-regular ${locked ? 'fa-lock' : 'fa-folder'}"></i>
              <span>
                <span class="flat-row-title">${escapeHtml(f.name)}</span>
                <div class="search-snippet">フォルダ</div>
              </span>
            </span>
            <span class="flat-row-meta"><i class="fa-solid fa-chevron-right"></i></span>
          </button>
        `;
    }).join('');

    const memoHtml = matchedMemos.map(m => {
        const locked = isMemoLocked(m);
        let snippet = 'メモ';
        if (locked) {
            snippet = 'メモ（パスコードロック中）';
        } else {
            const hitItem = APP_DATA.items.find(it =>
                it.memoId === m.memoId && (
                    String(it.itemName || '').toLowerCase().includes(query) ||
                    String(it.buyPlace || '').toLowerCase().includes(query) ||
                    String(it.memo || '').toLowerCase().includes(query)
                )
            );
            if (hitItem) {
                snippet = `メモ：${hitItem.itemName || hitItem.memo || ''}`;
            } else if (m.note) {
                snippet = `メモ：${m.note}`;
            }
        }
        const icon = locked
            ? '<i class="fa-solid fa-lock"></i>'
            : (m.isShared ? '<i class="fa-solid fa-link"></i>' : '<i class="fa-regular fa-note-sticky"></i>');
        return `
          <button class="flat-row js-open-search-memo" type="button" data-memo-id="${escapeHtml(m.memoId)}" data-folder-id="${escapeHtml(m.folderId || '')}">
            <span class="flat-row-main">
              ${icon}
              <span>
                <span class="flat-row-title">${escapeHtml(m.title)}</span>
                <div class="search-snippet">${escapeHtml(snippet)}</div>
              </span>
            </span>
            <span class="flat-row-meta"><i class="fa-solid fa-chevron-right"></i></span>
          </button>
        `;
    }).join('');

    const combined = folderHtml + memoHtml;
    if (listEl) {
        listEl.innerHTML = combined
            ? combined
            : '<div class="empty">該当する結果は見つかりませんでした。</div>';
    }
}

function renderApp() {
    const sharedViewEl = document.getElementById('shared-view');
    if (sharedViewEl) sharedViewEl.hidden = true;
    const mainViewEl = document.getElementById('main-view');
    if (mainViewEl) mainViewEl.hidden = false;
    const headerRightEl = document.getElementById('header-right');
    if (headerRightEl) headerRightEl.textContent = 'マイ買い物メモ';

    const folderView = document.getElementById('folder-view');
    const contentsView = document.getElementById('folder-contents-view');
    const detailPanel = document.getElementById('memo-detail-panel');

    const folderPath = getFolderPath(currentFolderId);
    const crumbs = folderPath.length
        ? [
            `<button class="crumb-btn" type="button" data-folder-id=""><i class="fa-solid fa-house"></i> フォルダ一覧</button>`,
            ...folderPath.map(f =>
                `<button class="crumb-btn" type="button" data-folder-id="${escapeHtml(f.folderId)}"><i class="fa-regular fa-folder"></i> ${escapeHtml(f.name)}</button>`
            )
        ].join('<span class="header-sub"><i class="fa-solid fa-chevron-right"></i></span>')
        : '';
    document.getElementById('breadcrumb').innerHTML = crumbs;

    if (currentMemoId) {
        const activeMemo = APP_DATA.memos.find(m => m.memoId === currentMemoId) || null;
        if (activeMemo) {
            if (folderView) folderView.hidden = true;
            if (contentsView) contentsView.hidden = true;
            if (detailPanel) detailPanel.hidden = false;

            const locked = isMemoLocked(activeMemo);
            document.getElementById('active-memo-title').textContent = activeMemo.title;
            const passcodeDrawerEl = document.getElementById('passcode-drawer');
            if (passcodeDrawerEl) passcodeDrawerEl.hidden = !isPasscodeDrawerOpen;
            // メモのパスコード入力欄（既存値を自動入力しない）
            const memoPassInput = document.getElementById('f-passcode-input');
            if (memoPassInput) memoPassInput.value = '';
            const memoLockedBoxEl = document.getElementById('memo-locked-box');
            if (memoLockedBoxEl) memoLockedBoxEl.hidden = !locked;
            const memoUnlockedContentEl = document.getElementById('memo-unlocked-content');
            if (memoUnlockedContentEl) memoUnlockedContentEl.hidden = locked;

            const shareBtn = document.getElementById('btn-toggle-share');
            shareBtn.innerHTML = activeMemo.isShared
                ? '<i class="fa-solid fa-link"></i> 共有中'
                : '<i class="fa-solid fa-lock"></i> 共有';
            shareBtn.className = `btn btn-sm ${activeMemo.isShared ? 'btn-primary' : ''}`;

            const shareBox = document.getElementById('share-box');
            const shareInput = document.getElementById('share-url-input');
            if (!locked && activeMemo.isShared && activeMemo.shareToken) {
                const baseUrl = APP_DATA.webAppUrl || getGasUrl() || (window.location.origin + window.location.pathname);
                if (shareInput) shareInput.value = `${baseUrl}?share=${encodeURIComponent(activeMemo.shareToken)}`;
                if (shareBox) shareBox.hidden = false;
            } else {
                if (shareInput) shareInput.value = '';
                if (shareBox) shareBox.hidden = true;
            }

            const memoItems = APP_DATA.items.filter(it => it.memoId === activeMemo.memoId);
            const itemListEl = document.getElementById('item-list');
            itemListEl.innerHTML = memoItems.length
                ? memoItems.map(it => {
                    const safeUrl = sanitizeUrl(it.productUrl);
                    return `
              <div class="item-card ${it.isBought ? 'bought' : ''}">
                <div class="item-thumb">
                  ${it.imageUrl ? `<img src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.itemName)}" />` : '写真なし'}
                </div>
                <div>
                  <div class="item-head">
                    <div class="item-title">
                      <label style="cursor:pointer;">
                        <input type="checkbox" class="js-toggle-bought" data-item-id="${escapeHtml(it.itemId)}" ${it.isBought ? 'checked' : ''} />
                        ${escapeHtml(it.itemName)}
                      </label>
                    </div>
                    <button class="btn btn-sm js-edit-item" type="button" data-item-id="${escapeHtml(it.itemId)}">
                      <i class="fa-solid fa-pen"></i> 編集
                    </button>
                  </div>
                  <div class="badges">
                    <span class="badge ${it.priority === '高' ? 'badge-high' : ''}">重要度: ${escapeHtml(it.priority || '中')}</span>
                    ${it.buyPlace ? `<span class="badge">場所・サイト: ${escapeHtml(it.buyPlace)}</span>` : ''}
                    ${it.dueDate ? `<span class="badge">期限: ${escapeHtml(it.dueDate)}</span>` : ''}
                  </div>
                  ${safeUrl ? `
                    <div class="item-link-wrap">
                      <a class="item-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> 商品URLを開く
                      </a>
                    </div>
                  ` : ''}
                  ${it.memo ? `<div class="item-memo">${escapeHtml(it.memo)}</div>` : ''}
                </div>
              </div>
            `;
                }).join('')
                : '<div class="empty">まだアイテムはありません。右上の「＋ 追加」から登録できるよ。</div>';

            const editingItem = editingItemId
                ? APP_DATA.items.find(it => it.itemId === editingItemId) || null
                : null;
            const showDrawer = !locked && Boolean(editingItem || isItemFormOpen);
            const itemFormDrawer = document.getElementById('item-form-drawer');
            if (itemFormDrawer) itemFormDrawer.hidden = !showDrawer;
            document.getElementById('item-form-title').innerHTML = editingItem
                ? '<i class="fa-solid fa-pen"></i> アイテムを編集'
                : '<i class="fa-solid fa-plus"></i> 新しいアイテムを追加';
            document.getElementById('btn-save-item').innerHTML = editingItem
                ? '<i class="fa-solid fa-check"></i> 変更を保存する'
                : '<i class="fa-solid fa-check"></i> アイテムを登録する';

            document.getElementById('f-item-name').value = editingItem ? editingItem.itemName : '';
            document.getElementById('f-priority').value = editingItem ? (editingItem.priority || '中') : '中';
            document.getElementById('f-buy-place').value = editingItem ? editingItem.buyPlace : '';
            document.getElementById('f-due-date').value = editingItem ? editingItem.dueDate : '';
            document.getElementById('f-product-url').value = editingItem ? editingItem.productUrl : '';
            document.getElementById('f-memo').value = editingItem ? editingItem.memo : '';

           const previewWrap = document.getElementById('photo-preview-wrap');
            const previewImg = document.getElementById('photo-preview-img');
            const previewSrc = pendingPhotoPreviewUrl || (editingItem && editingItem.imageUrl) || '';
            if (previewSrc) {
                if (previewImg) previewImg.src = previewSrc;
                if (previewWrap) previewWrap.hidden = false;
            } else {
                if (previewImg) previewImg.removeAttribute('src');
                if (previewWrap) previewWrap.hidden = true;
            }
            return;
        }
        currentMemoId = '';
    }

    if (currentFolderId) {
        const currentFolder = APP_DATA.folders.find(f => f.folderId === currentFolderId);
        if (!currentFolder) {
            currentFolderId = '';
        } else {
            if (folderView) folderView.hidden = true;
            if (contentsView) contentsView.hidden = false;
            if (detailPanel) detailPanel.hidden = true;

            const locked = isFolderLocked(currentFolder);
            const headingEl = document.getElementById('current-folder-heading');
            if (headingEl) headingEl.textContent = currentFolder.name || 'フォルダ';

            const passDrawer = document.getElementById('folder-passcode-drawer');
            if (passDrawer) passDrawer.hidden = !isFolderPasscodeDrawerOpen;
            // フォルダのパスコード入力欄（既存値を自動入力しない）
            const passInput = document.getElementById('f-folder-passcode-input');
            if (passInput) passInput.value = '';

            const lockedBox = document.getElementById('folder-locked-box');
            if (lockedBox) lockedBox.hidden = !locked;
            const unlockedWrap = document.getElementById('folder-unlocked-content');
            if (unlockedWrap) unlockedWrap.hidden = locked;

            const subDrawer =
                document.getElementById('sub-folder-drawer') ||
                document.getElementById('subfolder-drawer');
            if (subDrawer) {
                subDrawer.hidden = locked || !isSubfolderDrawerOpen;
                subDrawer.style.display = '';
            }
            const dmDrawer = document.getElementById('direct-memo-drawer');
            if (dmDrawer) dmDrawer.hidden = locked || !isDirectMemoDrawerOpen;

            const isMaxDepth = getFolderDepth(currentFolderId) >= MAX_FOLDER_DEPTH;
            const subBtn = document.getElementById('btn-toggle-subfolder-drawer');
            if (subBtn) {
                subBtn.hidden = isMaxDepth;
                subBtn.style.display = isMaxDepth ? 'none' : '';
                subBtn.className = `btn btn-sm ${isSubfolderDrawerOpen ? 'btn-primary' : ''}`;
            }
            const fallbackSubBtn = Array.from(
                document.querySelectorAll('#folder-contents-view button')
            ).find(b => b.textContent.replace(/\s+/g, '').includes('フォルダ作成'));
            if (fallbackSubBtn) {
                fallbackSubBtn.hidden = isMaxDepth;
                fallbackSubBtn.style.display = isMaxDepth ? 'none' : '';
            }
            if (isMaxDepth) {
                isSubfolderDrawerOpen = false;
                if (subDrawer) {
                    subDrawer.hidden = true;
                    subDrawer.style.display = 'none';
                }
            }
            const childFolders = APP_DATA.folders.filter(f => (f.parentId || '') === currentFolderId);
            const folderMemos = APP_DATA.memos.filter(m => (m.folderId || '') === currentFolderId);
            const listEl = document.getElementById('folder-contents-list');

            const folderRowsHtml = childFolders.map(f => {
                const subLocked = f.passcode && !unlockedFolderIds.has(f.folderId);
                return `
          <div class="flat-row" data-folder-id="${escapeHtml(f.folderId)}" style="cursor:pointer;">
            <span class="flat-row-main">
              <i class="fa-regular ${subLocked ? 'fa-lock' : 'fa-folder'}"></i>
              <span class="flat-row-title">${escapeHtml(f.name)}</span>
            </span>
            <span class="flat-row-meta">
              <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${escapeHtml(f.folderId)}" title="フォルダを削除">
                <i class="fa-solid fa-trash-can"></i>
              </button>
              <i class="fa-solid fa-chevron-right"></i>
            </span>
          </div>
        `;
            }).join('');

            const memoRowsHtml = folderMemos.map(m => {
                const icon = m.isShared ? '<i class="fa-solid fa-link"></i>' : '<i class="fa-regular fa-note-sticky"></i>';
                return `
          <div class="flat-row" data-memo-id="${escapeHtml(m.memoId)}" style="cursor:pointer;">
            <span class="flat-row-main">
              ${icon}
              <span class="flat-row-title">${escapeHtml(m.title)}</span>
            </span>
            <span class="flat-row-meta">
              <button class="row-delete-btn js-delete-memo" type="button" data-memo-id="${escapeHtml(m.memoId)}" title="メモを削除">
                <i class="fa-solid fa-trash-can"></i>
              </button>
              <i class="fa-solid fa-chevron-right"></i>
            </span>
          </div>
        `;
            }).join('');

            const combinedHtml = folderRowsHtml + memoRowsHtml;
            const isCreatingInFolder = Boolean(isSubfolderDrawerOpen || isDirectMemoDrawerOpen);
            if (listEl) {
                listEl.innerHTML = combinedHtml
                    ? combinedHtml
                    : (isCreatingInFolder ? '' : '<div class="empty">まだ中身はありません。</div>');
            }
            return;
        }
    }

    if (folderView) folderView.hidden = false;
    if (contentsView) contentsView.hidden = true;
    if (detailPanel) detailPanel.hidden = true;
    const folderAddDrawer = document.getElementById('folder-add-drawer');
    if (folderAddDrawer) folderAddDrawer.hidden = !isFolderFormOpen;

    const rootFolders = APP_DATA.folders.filter(f => !f.parentId);
    const folderListEl = document.getElementById('folder-list');
    if (folderListEl) {
        folderListEl.innerHTML = rootFolders.length
            ? rootFolders.map(f => {
                const locked = f.passcode && !unlockedFolderIds.has(f.folderId);
                return `
            <div class="flat-row" data-folder-id="${escapeHtml(f.folderId)}" style="cursor:pointer;">
              <span class="flat-row-main">
                <i class="fa-regular ${locked ? 'fa-lock' : 'fa-folder'}"></i>
                <span class="flat-row-title">${escapeHtml(f.name)}</span>
              </span>
              <span class="flat-row-meta">
                <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${escapeHtml(f.folderId)}" title="フォルダを削除">
                  <i class="fa-solid fa-trash-can"></i>
                </button>
                <i class="fa-solid fa-chevron-right"></i>
              </span>
            </div>
          `;
            }).join('')
            : '<div class="empty">フォルダがまだありません。「フォルダを追加する」から作ってみよう。</div>';
    }
}

function clearSearchState() {
    const fInput = document.getElementById('search-folder-input');
    const mInput = document.getElementById('search-memo-input');
    if (fInput) fInput.value = '';
    if (mInput) mInput.value = '';
    renderSearchResults();
}

function selectFolder(folderId) {
    currentFolderId = folderId || '';
    currentMemoId = '';
    isSubfolderDrawerOpen = false;
    isDirectMemoDrawerOpen = false;
    isPasscodeDrawerOpen = false;
    resetItemFormState();
    clearSearchState();
    renderApp();
}
function selectMemo(memoId) {
    currentMemoId = memoId || '';
    isPasscodeDrawerOpen = false;
    resetItemFormState();
    clearSearchState();
    renderApp();
}
async function createFolderWithName(name, parentId = '', passcode = '') {
    const trimmedName = String(name || '').trim();
    const trimmedCode = String(passcode || '').trim();
    if (!trimmedName) return showToast('フォルダ名を入力してね');

    if (parentId) {
        const parentDepth = getFolderDepth(parentId);
        if (parentDepth >= MAX_FOLDER_DEPTH) {
            return showToast(`フォルダは${MAX_FOLDER_DEPTH}階層まで作成できます`);
        }
    }

    const prevFolders = Array.isArray(APP_DATA.folders) ? [...APP_DATA.folders] : [];
    const tempId = 'temp_folder_' + Date.now();
    const tempFolder = {
        folderId: tempId,
        name: trimmedName,
        parentId: parentId || '',
        passcode: trimmedCode,
        ownerId: DEFAULT_OWNER_ID
    };

    APP_DATA = {
        ...APP_DATA,
        folders: [...prevFolders, tempFolder]
    };
    if (trimmedCode) {
        unlockedFolderIds.add(tempId);
    }
    if (parentId) {
        isSubfolderDrawerOpen = false;
    } else {
        isFolderFormOpen = false;
    }
    renderApp();
    renderSearchResults();

    try {
        const updated = await apiPost('createFolder', {
            name: trimmedName,
            parentId: parentId || '',
            passcode: trimmedCode,
            ownerId: DEFAULT_OWNER_ID
        });
        const nextData = (updated && updated.appData) ? updated.appData : updated;
        if (nextData && Array.isArray(nextData.folders)) {
            APP_DATA = nextData;
        }
        renderApp();
        renderSearchResults();
    } catch (err) {
        APP_DATA = {
            ...APP_DATA,
            folders: prevFolders
        };
        unlockedFolderIds.delete(tempId);
        renderApp();
        renderSearchResults();
        showToast('エラー: ' + err.message);
    }
}

async function handleSaveDirectMemo() {
    const itemName = document.getElementById('dm-item-name').value.trim();
    if (!itemName) return showToast('アイテム名を入力してね');

    const itemPayload = {
        itemId: '',
        memoId: '',
        ownerId: DEFAULT_OWNER_ID,
        itemName: itemName,
        priority: document.getElementById('dm-priority').value,
        buyPlace: document.getElementById('dm-buy-place').value.trim(),
        dueDate: document.getElementById('dm-due-date').value,
        productUrl: document.getElementById('dm-product-url').value.trim(),
        memo: document.getElementById('dm-memo').value.trim(),
        imageUrl: '',
        newPhotoBase64: directMemoPhotoBase64 || ''
    };

    try {
        showToast('作成中…');
        const memoRes = await apiPost('createMemo', {
            folderId: currentFolderId || '',
            title: itemName,
            note: '',
            ownerId: DEFAULT_OWNER_ID
        });
        if (memoRes && memoRes.appData) {
            APP_DATA = memoRes.appData;
        }
        const createdMemoId = memoRes.createdMemoId || (memoRes.data && memoRes.data.createdMemoId) || '';
        itemPayload.memoId = createdMemoId;

        const updatedData = await apiPost('saveShoppingItem', itemPayload);
        APP_DATA = updatedData.appData || updatedData;
        resetDirectMemoForm();
        renderApp();
        renderSearchResults();
        showToast('メモを作成してアイテムを登録しました');
    } catch (err) {
        showToast('作成エラー: ' + err.message);
    }
}

async function handleToggleShare() {
    const activeMemo = APP_DATA.memos.find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const enableShare = !activeMemo.isShared;
    try {
        showToast(enableShare ? '共有リンクを発行中…' : '共有を停止中…');
        APP_DATA = await apiPost('toggleMemoShare', {
            memoId: activeMemo.memoId,
            enableShare
        });
        renderApp();
        showToast(enableShare ? '共有リンクを発行しました' : '共有を停止しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

async function handleSavePasscode(newCode) {
    const activeMemo = APP_DATA.memos.find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const code = String(newCode || '').trim();
    try {
        const data = await apiPost('saveMemoPasscode', {
            memoId: activeMemo.memoId,
            passcode: code
        });
        if (data && data.memos) APP_DATA = data;
        else activeMemo.passcode = code;

        if (code) unlockedMemoIds.add(activeMemo.memoId);
        else unlockedMemoIds.delete(activeMemo.memoId);
        isPasscodeDrawerOpen = false;
        renderApp();
        showToast(code ? 'パスコードを設定しました' : 'パスコードを解除しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

function handleUnlockMemo() {
    const activeMemo = APP_DATA.memos.find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const input = document.getElementById('unlock-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeMemo.passcode || '')) {
        unlockedMemoIds.add(activeMemo.memoId);
        input.value = '';
        renderApp();
        showToast('ロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

function copyShareUrl() {
    const input = document.getElementById('share-url-input');
    if (!input || !input.value) return;
    input.select();
    navigator.clipboard?.writeText(input.value).catch(() => { });
    showToast('共有URLをコピーしました');
}

function handlePhotoSelected(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        pendingPhotoBase64 = e.target.result;
        pendingPhotoPreviewUrl = e.target.result;
        const previewWrap = document.getElementById('photo-preview-wrap');
        const previewImg = document.getElementById('photo-preview-img');
        previewImg.src = pendingPhotoPreviewUrl;
        previewWrap.hidden = false;
    };
    reader.readAsDataURL(file);
}

async function handleSaveItem() {
    const itemName = document.getElementById('f-item-name').value.trim();
    if (!itemName) return showToast('アイテム名を入力してね');

    const existing = editingItemId ? APP_DATA.items.find(x => x.itemId === editingItemId) : null;
    const payload = {
        itemId: editingItemId || '',
        memoId: currentMemoId,
        ownerId: existing ? (existing.ownerId || DEFAULT_OWNER_ID) : DEFAULT_OWNER_ID,
        itemName: itemName,
        priority: document.getElementById('f-priority').value,
        buyPlace: document.getElementById('f-buy-place').value.trim(),
        dueDate: document.getElementById('f-due-date').value,
        productUrl: document.getElementById('f-product-url').value.trim(),
        memo: document.getElementById('f-memo').value.trim(),
        imageUrl: existing ? existing.imageUrl : '',
        newPhotoBase64: pendingPhotoBase64 || ''
    };

    try {
        showToast('保存中…');
        APP_DATA = await apiPost('saveShoppingItem', payload);
        resetItemFormState();
        renderApp();
        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        showToast('保存エラー: ' + err.message);
    }
}

function on_(id, eventName, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(eventName, handler);
}

function bindEvents() {
    on_('search-all-input', 'input', renderSearchResults);
    on_('btn-search-all', 'click', renderSearchResults);
    on_('btn-clear-search', 'click', () => {
        forceClearSearchInputs();
    });

    on_('search-results-list', 'click', (e) => {
        const folderBtn = e.target.closest('.js-open-search-folder');
        if (folderBtn) {
            selectFolder(folderBtn.getAttribute('data-folder-id'));
            return;
        }
        const memoBtn = e.target.closest('.js-open-search-memo');
        if (memoBtn) {
            currentFolderId = memoBtn.getAttribute('data-folder-id') || '';
            currentMemoId = memoBtn.getAttribute('data-memo-id') || '';
            isFolderPasscodeDrawerOpen = false;
            resetItemFormState();
            renderApp();
        }
    });

    // 【役割】ルートフォルダ追加ドロワーの開閉トグル
    on_('btn-open-folder-form', 'click', () => {
        forceClearSearchInputs();
        isFolderFormOpen = !isFolderFormOpen;
        renderApp();
    });

    // 【役割】ルートフォルダ作成フォームの「作成」ボタン押下時のフォルダ作成処理
    on_('btn-create-folder', 'click', () => {
        const nameInput = document.getElementById('new-folder-name');
        const passInput = document.getElementById('new-folder-passcode');
        createFolderWithName(
            nameInput ? nameInput.value : '',
            '',
            passInput ? passInput.value : ''
        );
        if (nameInput) nameInput.value = '';
        if (passInput) passInput.value = '';
    });

    // 【役割】サブフォルダ作成は画面全体クリックリスナー（isCreateSubBtn）に一本化済み

    on_('btn-back-to-folders', 'click', () => {
        const cur = APP_DATA.folders.find(f => f.folderId === currentFolderId);
        selectFolder(cur ? (cur.parentId || '') : '');
    });

    on_('btn-toggle-folder-passcode', 'click', () => {
        isFolderPasscodeDrawerOpen = !isFolderPasscodeDrawerOpen;
        renderApp();
    });

    on_('btn-save-folder-passcode', 'click', () => {
        const input = document.getElementById('f-folder-passcode-input');
        handleSaveFolderPasscode(input ? input.value : '');
    });

    on_('btn-clear-folder-passcode', 'click', () => {
        handleSaveFolderPasscode('');
    });

    on_('btn-unlock-folder', 'click', handleUnlockFolder);

    on_('btn-delete-current-folder', 'click', () => {
        if (currentFolderId) handleDeleteFolder(currentFolderId);
    });

    on_('btn-delete-current-memo', 'click', () => {
        if (currentMemoId) handleDeleteMemo(currentMemoId);
    });


    on_('btn-toggle-direct-memo-drawer', 'click', () => {
        isDirectMemoDrawerOpen = !isDirectMemoDrawerOpen;
        if (isDirectMemoDrawerOpen) isSubfolderDrawerOpen = false;
        renderApp();
    });

    on_('btn-close-direct-memo', 'click', () => {
        resetDirectMemoForm();
        renderApp();
    });

    on_('dm-photo-file', 'change', (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            directMemoPhotoBase64 = e.target.result;
            const wrap = document.getElementById('dm-photo-preview-wrap');
            const img = document.getElementById('dm-photo-preview-img');
            if (img) img.src = directMemoPhotoBase64;
            if (wrap) wrap.hidden = false;
        };
        reader.readAsDataURL(file);
    });

    on_('btn-save-direct-memo', 'click', handleSaveDirectMemo);

    // 【役割】サブフォルダ作成ドロワーの開閉トグル（IDあり・IDなし「フォルダ作成」ボタン両対応）
    const isToggleSubDrawerBtn =
        btn.id === 'btn-toggle-subfolder-drawer' ||
        (contentsView && contentsView.contains(btn) && label.includes('フォルダ作成'));

    if (isToggleSubDrawerBtn) {
        // 最大階層に達している場合は開かずに閉じた状態へ戻す
        if (getFolderDepth(currentFolderId) >= MAX_FOLDER_DEPTH) {
            isSubfolderDrawerOpen = false;
            renderApp();
            return;
        }

        // サブフォルダ作成ドロワーの開閉状態を反転し、直接メモ作成ドロワーと排他制御する
        isSubfolderDrawerOpen = !isSubfolderDrawerOpen;
        if (isSubfolderDrawerOpen) isDirectMemoDrawerOpen = false;
        renderApp();

        // 描画後のドロワー要素の hidden 状態を確認できるようログ出力
        const targetDrawer =
            document.getElementById('sub-folder-drawer') ||
            document.getElementById('subfolder-drawer');
        console.log('toggleSubDrawer:', {
            isSubfolderDrawerOpen,
            drawerFound: Boolean(targetDrawer),
            drawerHidden: targetDrawer ? targetDrawer.hidden : null
        });
        return;
    }

    on_('btn-create-memo', 'click', () => {
        const input = document.getElementById('new-memo-title');
        createMemoWithTitle(input && input.value);
        if (input) input.value = '';
    });

    on_('btn-back-to-contents', 'click', () => {
        currentMemoId = '';
        resetItemFormState();
        renderApp();
    });

    on_('btn-toggle-share', 'click', handleToggleShare);
    on_('btn-copy-share', 'click', copyShareUrl);
    on_('f-photo-file', 'change', handlePhotoSelected);
    on_('btn-save-item', 'click', handleSaveItem);

    on_('btn-toggle-form', 'click', () => {
        editingItemId = '';
        isItemFormOpen = !isItemFormOpen;
        pendingPhotoBase64 = '';
        pendingPhotoPreviewUrl = '';
        const fileInput = document.getElementById('f-photo-file');
        if (fileInput) fileInput.value = '';
        renderApp();
    });

    on_('btn-close-form', 'click', () => {
        resetItemFormState();
        renderApp();
    });

    on_('breadcrumb', 'click', (e) => {
        const btn = e.target.closest('[data-folder-id]');
        if (btn) selectFolder(btn.getAttribute('data-folder-id'));
    });

    on_('folder-list', 'click', (e) => {
        const delBtn = e.target.closest('.js-delete-folder');
        if (delBtn) {
            e.stopPropagation();
            handleDeleteFolder(delBtn.getAttribute('data-folder-id'));
            return;
        }
        const row = e.target.closest('[data-folder-id]');
        if (row) selectFolder(row.getAttribute('data-folder-id'));
    });

    on_('folder-contents-list', 'click', (e) => {
        const delFolderBtn = e.target.closest('.js-delete-folder');
        if (delFolderBtn) {
            e.stopPropagation();
            handleDeleteFolder(delFolderBtn.getAttribute('data-folder-id'));
            return;
        }
        const delMemoBtn = e.target.closest('.js-delete-memo');
        if (delMemoBtn) {
            e.stopPropagation();
            handleDeleteMemo(delMemoBtn.getAttribute('data-memo-id'));
            return;
        }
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

    on_('item-list', 'click', (e) => {
        const editBtn = e.target.closest('.js-edit-item');
        if (editBtn) {
            editingItemId = editBtn.getAttribute('data-item-id');
            isItemFormOpen = true;
            pendingPhotoBase64 = '';
            pendingPhotoPreviewUrl = '';
            renderApp();
        }
    });

    on_('item-list', 'change', async (e) => {
        const chk = e.target.closest('.js-toggle-bought');
        if (!chk) return;
        const itemId = chk.getAttribute('data-item-id');
        const isBought = chk.checked;
        try {
            APP_DATA = await apiPost('toggleItemBought', { itemId, isBought });
            renderApp();
        } catch (err) {
            showToast('エラー: ' + err.message);
        }
    });
}

function forceClearSearchInputs() {
    const allInput = document.getElementById('search-all-input');
    const fInput = document.getElementById('search-folder-input');
    const mInput = document.getElementById('search-memo-input');
    if (allInput) allInput.value = '';
    if (fInput) fInput.value = '';
    if (mInput) mInput.value = '';
    if (typeof renderSearchResults === 'function') {
        renderSearchResults();
    }
}

window.addEventListener('DOMContentLoaded', forceClearSearchInputs);
window.addEventListener('load', () => {
    forceClearSearchInputs();
    setTimeout(forceClearSearchInputs, 100);
});
window.addEventListener('pageshow', () => {
    forceClearSearchInputs();
    setTimeout(forceClearSearchInputs, 100);
});

document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    renderApp();

    const fInput = document.getElementById('search-folder-input');
    const mInput = document.getElementById('search-memo-input');
    if (fInput) fInput.value = '';
    if (mInput) mInput.value = '';
    renderSearchResults();

    if (!getGasUrl()) return;

    const params = new URLSearchParams(window.location.search);
    const shareToken = (params.get('share') || '').trim();

    try {
        if (shareToken) {
            const sharedData = await apiGet({ share: shareToken });
            renderSharedView(sharedData);
        } else {
            const data = await apiGet();
            APP_DATA = data;
            renderApp();
            const fInputAfter = document.getElementById('search-folder-input');
            const mInputAfter = document.getElementById('search-memo-input');
            if (fInputAfter) fInputAfter.value = '';
            if (mInputAfter) mInputAfter.value = '';
            renderSearchResults();
        }
    } catch (err) {
        if (shareToken) {
            renderSharedView({ found: false });
        } else {
            showToast('読み込みエラー: ' + err.message);
        }
    }
});



async function createMemoWithTitle(title) {
    const trimmed = String(title || '').trim();
    if (!trimmed) return showToast('メモ名を入力してね');
    try {
        showToast('メモ作成中…');
        const res = await apiPost('createMemo', {
            folderId: currentFolderId || '',
            title: trimmed,
            note: '',
            ownerId: DEFAULT_OWNER_ID
        });
        if (res && res.appData) {
            APP_DATA = res.appData;
        }
        renderApp();
        renderSearchResults();
        showToast('メモを追加しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

async function handleSaveFolderPasscode(newCode) {
    const activeFolder = APP_DATA.folders.find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const code = String(newCode || '').trim();
    try {
        APP_DATA = await apiPost('saveFolderPasscode', {
            folderId: activeFolder.folderId,
            passcode: code
        });
        if (code) unlockedFolderIds.add(activeFolder.folderId);
        else unlockedFolderIds.delete(activeFolder.folderId);
        isFolderPasscodeDrawerOpen = false;
        renderApp();
        showToast(code ? 'フォルダにパスコードを設定しました' : 'パスコードを解除しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

function handleUnlockFolder() {
    const activeFolder = APP_DATA.folders.find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const input = document.getElementById('unlock-folder-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeFolder.passcode || '')) {
        unlockedFolderIds.add(activeFolder.folderId);
        if (input) input.value = '';
        renderApp();
        showToast('フォルダのロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

async function handleDeleteFolder(folderId) {
    const target = APP_DATA.folders.find(f => f.folderId === folderId);
    if (!target) return;
    if (!window.confirm(`フォルダ「${target.name}」を削除しますか？（中身も一緒に削除されます）`)) return;
    try {
        APP_DATA = await apiPost('deleteFolder', { folderId });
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
    const target = APP_DATA.memos.find(m => m.memoId === memoId);
    if (!target) return;
    if (!window.confirm(`メモ「${target.title}」を削除しますか？`)) return;
    try {
        APP_DATA = await apiPost('deleteMemo', { memoId });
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
// elementsコード
document.addEventListener('click', (e) => {
    const openBtn = e.target.closest('#btn-open-folder-form');
    if (!openBtn) return;

    forceClearSearchInputs();

    const panel = openBtn.closest('.panel-card') || document.getElementById('folder-view');
    const drawer =
        document.getElementById('folder-add-drawer') ||
        (panel && panel.querySelector('.drawer-box'));

    const nextOpen = drawer ? drawer.hidden : !isFolderFormOpen;
    if (drawer) {
        drawer.hidden = !nextOpen;
        drawer.style.display = nextOpen ? 'block' : 'none';
    }
    isFolderFormOpen = nextOpen;
    renderApp();
});
// 【役割】サブフォルダ作成ドロワーの開閉および作成ボタンの単一処理
document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    const contentsView = document.getElementById('folder-contents-view');
    const label = btn.textContent.replace(/\s+/g, '');

    // 【役割】サブフォルダ作成ドロワーの開閉トグル（IDあり・IDなし「フォルダ作成」ボタン両対応）
    const isToggleSubDrawerBtn =
        btn.id === 'btn-toggle-subfolder-drawer' ||
        (contentsView && contentsView.contains(btn) && label.includes('フォルダ作成'));

    if (isToggleSubDrawerBtn) {
        if (getFolderDepth(currentFolderId) >= MAX_FOLDER_DEPTH) {
            isSubfolderDrawerOpen = false;
            renderApp();
            return;
        }
        isSubfolderDrawerOpen = !isSubfolderDrawerOpen;
        if (isSubfolderDrawerOpen) isDirectMemoDrawerOpen = false;
        renderApp();
        return;
    }

    // 【役割】サブフォルダ作成フォーム内の「作成」ボタン押下時の送信処理
    const isCreateSubBtn =
        btn.id === 'btn-create-subfolder' ||
        (contentsView &&
            contentsView.contains(btn) &&
            btn.closest('[id*="sub-folder-drawer"], [id*="subfolder-drawer"], .drawer-box') &&
            label === '作成');

    if (isCreateSubBtn) {
        // 対象ドロワーと入力欄（フォルダ名・パスコード）を取得
        const drawer =
            btn.closest('[id*="sub-folder-drawer"], [id*="subfolder-drawer"], .drawer-box') ||
            (contentsView && (contentsView.querySelector('#sub-folder-drawer') || contentsView.querySelector('#subfolder-drawer')));
        const nameInput =
            (drawer && (drawer.querySelector('#sub-folder-name') || drawer.querySelector('input[type="text"]'))) ||
            document.getElementById('sub-folder-name');
        const passInput =
            (drawer && (drawer.querySelector('#sub-folder-passcode') || drawer.querySelector('input[type="password"]'))) ||
            document.getElementById('sub-folder-passcode');

        // フォルダ名が空ならトーストを出して中断
        const rawName = nameInput ? String(nameInput.value || '').trim() : '';
        if (!rawName) {
            return showToast('フォルダ名を入力してね');
        }

        // サブフォルダを作成
        createFolderWithName(
            rawName,
            currentFolderId,
            passInput ? passInput.value : ''
        );

        // 入力欄をクリアしてドロワーを閉じ、画面を再描画
        if (nameInput) nameInput.value = '';
        if (passInput) passInput.value = '';
        isSubfolderDrawerOpen = false;
        renderApp();
    }
}); // 【役割】画面全体のクリック監視リスナーの終了