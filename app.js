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
        const hasPass = Boolean(String(folder.passcode || '').trim());
        return `
            <div class="flat-row" data-folder-id="${escapeHtml(folder.folderId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(folder.name)}</span>
                </div>
                <div class="flat-row-meta">
                    ${hasPass ? `<i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>` : ''}
                    <button class="row-delete-btn js-share-folder" type="button" data-folder-id="${escapeHtml(folder.folderId)}" title="フォルダを共有">
                        <i class="fa-solid fa-share-nodes"></i>
                    </button>
                    <!-- 【役割】ルートフォルダ名の編集ボタン -->
                    <button class="row-delete-btn js-rename-folder" type="button" data-folder-id="${escapeHtml(folder.folderId)}" title="フォルダ名を編集">
                        <i class="fa-solid fa-pencil"></i>
                    </button>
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

    // 【機能】サブフォルダ作成・新規メモ登録／編集ドロワーの開閉状態を取得
    const subDrawer = document.getElementById('subfolder-drawer');
    if (getFolderDepth(folder.folderId) >= MAX_FOLDER_DEPTH) {
        isSubfolderDrawerOpen = false;
    }
    const isSubDrawerVisible = !locked && Boolean(isSubfolderDrawerOpen);
    if (subDrawer) {
        subDrawer.hidden = !isSubDrawerVisible;
    }

    const directMemoDrawer = document.getElementById('direct-memo-drawer');
    const isDirectMemoDrawerVisible = !locked && Boolean(isDirectMemoDrawerOpen);
    if (directMemoDrawer) {
        directMemoDrawer.hidden = !isDirectMemoDrawerVisible;
    }

    const folderPassDrawer = document.getElementById('folder-passcode-drawer');
    if (folderPassDrawer) {
        folderPassDrawer.hidden = !isFolderPasscodeDrawerOpen;
    }

    // 【機能】メモ編集時（editingMemoIdあり）は「メモを編集」、新規作成時は「メモを作成（アイテムを入力）」に見出しを切り替える
    const directMemoTitleEl = document.getElementById('direct-memo-drawer-title');
    if (directMemoTitleEl) {
        directMemoTitleEl.innerHTML = editingMemoId
            ? '<i class="fa-regular fa-note-sticky"></i> メモを編集'
            : '<i class="fa-regular fa-note-sticky"></i> メモを作成（アイテムを入力）';
    }

    // 【機能】パスコードロック中（未解除）は周辺ボタンを非表示にする
    const hiddenButtonIdsWhenLocked = [
        'btn-toggle-folder-passcode',
        'btn-toggle-subfolder-drawer',
        'btn-toggle-direct-memo-drawer',
        'btn-share-current-folder',
        'btn-delete-current-folder'
    ];
    hiddenButtonIdsWhenLocked.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.hidden = Boolean(locked);
        el.style.display = locked ? 'none' : '';
    });

    if (locked) return;

    const listEl = document.getElementById('folder-contents-list');
    if (!listEl) return;

    // 【機能】サブフォルダ作成・新規メモ登録／編集ドロワーが開いている間だけ、下部の登録済み一覧を隠す
    const isAnyFormDrawerOpen =
        (subDrawer && !subDrawer.hidden) ||
        (directMemoDrawer && !directMemoDrawer.hidden);

    if (isAnyFormDrawerOpen) {
        listEl.innerHTML = '';
        return;
    }

    const childFolders = (APP_DATA.folders || []).filter(f => (f.parentId || '') === folder.folderId);
    const childMemos = (APP_DATA.memos || []).filter(m => (m.folderId || '') === folder.folderId);

    const folderRows = childFolders.map(sub => `
        <div class="flat-row" data-folder-id="${escapeHtml(sub.folderId)}">
            <div class="flat-row-main">
                <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                <span class="flat-row-title">${escapeHtml(sub.name)}</span>
            </div>
            <div class="flat-row-meta">
                ${sub.passcode ? `<i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>` : ''}
                <!-- 【役割】サブフォルダ名の編集ボタン -->
                <button class="row-delete-btn js-rename-folder" type="button" data-folder-id="${escapeHtml(sub.folderId)}" title="フォルダ名を編集">
                    <i class="fa-solid fa-pencil"></i>
                </button>
                <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${escapeHtml(sub.folderId)}" title="削除">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
                <i class="fa-solid fa-chevron-right"></i>
            </div>
        </div>
    `).join('');

    // 【機能】各メモを正方形サムネイル＋チェック欄付きメモ名＋重要度のカードブロックに変換する
    const memoCards = childMemos.map(memo => {
        const memoItems = (APP_DATA.items || []).filter(it => it.memoId === memo.memoId);
        const count = memoItems.length;

        // 【機能】メモ内のアイテムから代表の重要度を取得し、高・中・低に応じたクラスを付ける
        const topPriority = memoItems.length > 0 ? (memoItems[0].priority || '中') : '';
        const priorityLevelClass =
            topPriority === '高' ? 'is-high' :
                topPriority === '低' ? 'is-low' : 'is-mid';
        const priorityBadgeHtml = topPriority
            ? `<span class="memo-card-priority ${priorityLevelClass}">重要度: ${escapeHtml(topPriority)}</span>`
            : '';

        // 【機能】先頭アイテム名があればそれをカード名に使い、なければメモタイトルを使う
        const firstItem = memoItems[0] || null;
        const firstItemName = firstItem ? (firstItem.itemName || firstItem.name || '') : '';
        const cardTitle = firstItemName || memo.title || '';

        // 【機能】メモ内の全アイテムが購入済み（またはメモ自体がチェック済み）ならチェック状態にする
        const isMemoChecked = Boolean(
            memo.isChecked ||
            (memoItems.length > 0 && memoItems.every(it => Boolean(it.isBought)))
        );

        // 【機能】メモに紐づくアイテムから表示用の画像ソースを取得（なければ No Image 表示）
        const firstWithPhoto = memoItems.find(it => it.photoUrl || it.photoBase64 || it.imageUrl || it.photo);
        const photoSrc = firstWithPhoto
            ? (firstWithPhoto.photoUrl || firstWithPhoto.photoBase64 || firstWithPhoto.imageUrl || firstWithPhoto.photo)
            : '';

        const thumbHtml = photoSrc
            ? `<img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(cardTitle)}" />`
            : `<span>No Image</span>`;

        return `
            <div class="memo-card ${isMemoChecked ? 'is-checked' : ''}" data-memo-id="${escapeHtml(memo.memoId)}">
                <div class="memo-card-thumb">
                    ${thumbHtml}
                </div>
                <div class="memo-card-title memo-card-title-row">
                    <label class="memo-check-hitarea" onclick="event.stopPropagation()">
                        <input
                            type="checkbox"
                            class="memo-quick-check js-toggle-memo-check"
                            data-memo-id="${escapeHtml(memo.memoId)}"
                            ${isMemoChecked ? 'checked' : ''}
                            aria-label="メモの購入済みチェック"
                        />
                    </label>
                    <span class="memo-card-title-text">${escapeHtml(cardTitle)}</span>
                </div>
                ${priorityBadgeHtml ? `<div class="memo-card-meta-row">${priorityBadgeHtml}</div>` : ''}
                <div class="memo-card-footer">
                    <div class="memo-card-actions">
                        <button class="row-delete-btn js-rename-memo" type="button" data-memo-id="${escapeHtml(memo.memoId)}" title="メモ名を編集">
                            <i class="fa-solid fa-pencil"></i>
                        </button>
                        <button class="row-delete-btn js-delete-memo" type="button" data-memo-id="${escapeHtml(memo.memoId)}" title="削除">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    if (!folderRows && !memoCards) {
        listEl.innerHTML = `<div class="empty">まだ中身がありません。「フォルダ作成」または「メモ作成」から追加しよう。</div>`;
        return;
    }

    listEl.innerHTML = `
        ${folderRows ? `<div class="sub-block"><div class="sub-block-label">サブフォルダ</div>${folderRows}</div>` : ''}
        ${memoCards ? `<div class="sub-block"><div class="sub-block-label">メモ</div><div class="memo-grid">${memoCards}</div></div>` : ''}
    `;
}

// 【機能】メモ詳細＆アイテム一覧画面の描画（各カードをそのまま編集可能なフォーム表示にする）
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

    // 【機能】各アイテムを、そのまま入力・写真変更ができるフォーム風カードで描画する
    listEl.innerHTML = items.map(item => {
        const boughtClass = item.isBought ? 'bought' : '';
        const itemTitle = item.itemName || item.name || '';
        const itemId = escapeHtml(item.itemId);
        const currentPrio = item.priority || '中';

        // 【機能】中央上部に配置する大きめ画像と「写真を変更」ボタンのHTMLを生成する
        const photoEl = item.imageUrl
            ? `<img id="inline-photo-img-${itemId}" class="detail-sheet-photo" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(itemTitle)}" />`
            : `<div id="inline-photo-img-${itemId}" class="detail-sheet-photo detail-sheet-photo--empty">No Image</div>`;

        return `
            <div class="detail-sheet-card ${boughtClass}" data-item-id="${itemId}">
                <!-- 【機能】カード上部：購入済みチェックとアイテム単位の共有ボタン -->
                <div class="detail-sheet-top" style="display:flex; align-items:center; justify-content:space-between;">
                    <label class="detail-sheet-check">
                        <input type="checkbox" class="js-toggle-bought" data-item-id="${itemId}" ${item.isBought ? 'checked' : ''} />
                        <span>購入済み</span>
                    </label>
                    <button class="btn btn-sm js-share-inline-item" type="button" data-item-id="${itemId}" data-memo-id="${escapeHtml(item.memoId || currentMemoId || '')}">
                        <i class="fa-solid fa-share-nodes"></i> 共有
                    </button>
                </div>

                <!-- 【機能】入力フォームと同じレイアウトで各項目を直接編集できるように配置 -->
                <div class="form-grid detail-sheet-grid">
                    <div class="field field-full detail-sheet-photo-wrap">
                        ${photoEl}
                        <input id="inline-photo-file-${itemId}" class="js-inline-photo-file" data-item-id="${itemId}" type="file" accept="image/*" hidden />
                        <button class="btn btn-sm js-change-inline-photo" type="button" data-item-id="${itemId}">
                            <i class="fa-regular fa-image"></i> 写真を変更
                        </button>
                    </div>

                    <div class="field">
                        <label for="inline-name-${itemId}">アイテム名 *</label>
                        <input id="inline-name-${itemId}" type="text" value="${escapeHtml(itemTitle)}" placeholder="アイテム名を入力" />
                    </div>

                    <div class="field">
                        <label for="inline-prio-${itemId}">重要度</label>
                        <select id="inline-prio-${itemId}">
                            <option value="高" ${currentPrio === '高' ? 'selected' : ''}>高</option>
                            <option value="中" ${currentPrio === '中' ? 'selected' : ''}>中</option>
                            <option value="低" ${currentPrio === '低' ? 'selected' : ''}>低</option>
                        </select>
                    </div>

                    <div class="field">
                        <label for="inline-place-${itemId}">場所</label>
                        <input id="inline-place-${itemId}" type="text" value="${escapeHtml(item.buyPlace || '')}" placeholder="例：楽天 / ルミネ / 無印" />
                    </div>

                    <div class="field">
                        <label for="inline-date-${itemId}">期限</label>
                        <input id="inline-date-${itemId}" type="date" value="${escapeHtml(item.dueDate || '')}" />
                    </div>

                    <div class="field field-full">
                        <label for="inline-url-${itemId}">商品URL</label>
                        <input id="inline-url-${itemId}" type="url" value="${escapeHtml(item.productUrl || '')}" placeholder="https://..." />
                        ${item.productUrl
                ? `<div class="item-link-wrap"><a class="item-link detail-sheet-link" href="${escapeHtml(item.productUrl)}" target="_blank" rel="noopener noreferrer">商品ページを開く</a></div>`
                : ''}
                    </div>

                    <div class="field field-full">
                        <label for="inline-memo-${itemId}">メモ</label>
                        <textarea id="inline-memo-${itemId}" rows="2">${escapeHtml(item.memo || '')}</textarea>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    // 【機能】各カードの「写真を変更」・ファイル選択・入力欄の自動保存イベントを紐付ける
    bindInlineItemEvents(listEl);
}

// 【機能】カード内で新しく選ばれた画像データ（itemId -> Base64文字列）を一時保持するマップ
const inlinePhotoBase64Map = {};

// 【機能】直前に保存した内容の控え（変化がないときの無駄な通信を防ぐ）
const inlineLastSavedSnapshotMap = {};

function buildInlineItemSnapshot(cardEl, itemId) {
    const nameVal = (cardEl.querySelector(`#inline-name-${CSS.escape(itemId)}`)?.value || '').trim();
    const prioVal = cardEl.querySelector(`#inline-prio-${CSS.escape(itemId)}`)?.value || '中';
    const placeVal = (cardEl.querySelector(`#inline-place-${CSS.escape(itemId)}`)?.value || '').trim();
    const dateVal = cardEl.querySelector(`#inline-date-${CSS.escape(itemId)}`)?.value || '';
    const urlVal = (cardEl.querySelector(`#inline-url-${CSS.escape(itemId)}`)?.value || '').trim();
    const memoVal = (cardEl.querySelector(`#inline-memo-${CSS.escape(itemId)}`)?.value || '').trim();
    const photoVal = inlinePhotoBase64Map[itemId] || '';

    return JSON.stringify({
        nameVal,
        prioVal,
        placeVal,
        dateVal,
        urlVal,
        memoVal,
        photoVal
    });
}

// 【機能】インライン編集カード内の「写真を変更」・画像読み込み・入力欄の自動保存・共有ボタンを設定する
function bindInlineItemEvents(containerEl) {
    if (!containerEl) return;

    // 初期表示時点のスナップショットを記録
    containerEl.querySelectorAll('.detail-sheet-card').forEach(cardEl => {
        const itemId = cardEl.getAttribute('data-item-id');
        if (itemId) {
            inlineLastSavedSnapshotMap[itemId] = buildInlineItemSnapshot(cardEl, itemId);
        }
    });

    // アイテム単位の共有ボタン
    containerEl.querySelectorAll('.js-share-inline-item').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const memoId = btn.getAttribute('data-memo-id') || currentMemoId;
            if (!itemId) return;

            const itemObj = (APP_DATA.items || []).find(it => it.itemId === itemId);
            const memoObj = (APP_DATA.memos || []).find(m => m.memoId === memoId);

            // 共有用URLを組み立てる（既存の shareToken / memoId / itemId を活用）
            const shareUrl = new URL(window.location.href);
            shareUrl.searchParams.set('share', (memoObj && (memoObj.shareToken || memoObj.memoId)) || memoId || '');
            shareUrl.searchParams.set('item', (itemObj && itemObj.shareToken) || itemId);

            const urlText = shareUrl.toString();

            // 既存の共有ボックスがあればそこに表示して開く
            const shareBox = document.getElementById('share-box');
            const shareInput = document.getElementById('share-url-input');
            if (shareInput) shareInput.value = urlText;
            if (shareBox) shareBox.hidden = false;

            // クリップボードにもコピー
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(urlText);
                    showToast('共有リンクをコピーしました');
                } else {
                    showToast('共有リンクを生成しました');
                }
            } catch (_) {
                showToast('共有リンクを生成しました');
            }
        });
    });

    // 「写真を変更」ボタンから隠しファイル input を開く
    containerEl.querySelectorAll('.js-change-inline-photo').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const fileInput = document.getElementById(`inline-photo-file-${itemId}`);
            if (fileInput) fileInput.click();
        });
    });

    // 画像ファイル選択時に Base64 へ変換し、プレビュー更新後に自動保存する
    containerEl.querySelectorAll('.js-inline-photo-file').forEach(input => {
        input.addEventListener('change', async (e) => {
            const itemId = input.getAttribute('data-item-id');
            const cardEl = input.closest('.detail-sheet-card');
            const file = e.target.files && e.target.files[0];
            if (!file || !itemId || !cardEl) return;

            const reader = new FileReader();
            reader.onload = async () => {
                const dataUrl = String(reader.result || '');
                inlinePhotoBase64Map[itemId] = dataUrl;

                const currentImg = document.getElementById(`inline-photo-img-${itemId}`);
                if (currentImg) {
                    if (currentImg.tagName === 'IMG') {
                        currentImg.src = dataUrl;
                    } else {
                        const newImg = document.createElement('img');
                        newImg.id = `inline-photo-img-${itemId}`;
                        newImg.className = 'detail-sheet-photo';
                        newImg.src = dataUrl;
                        newImg.alt = '選択中の写真';
                        currentImg.replaceWith(newImg);
                    }
                }

                await triggerAutoSaveForCard(cardEl, itemId);
            };
            reader.readAsDataURL(file);
        });
    });

    // テキスト・URL・メモはフォーカスが外れたとき、セレクト・日付は変更されたときに自動保存
    containerEl.querySelectorAll('.detail-sheet-card').forEach(cardEl => {
        const itemId = cardEl.getAttribute('data-item-id');
        if (!itemId) return;

        cardEl.addEventListener('focusout', async (e) => {
            const target = e.target;
            if (!target) return;
            if (target.matches('input[type="text"], input[type="url"], textarea')) {
                await triggerAutoSaveForCard(cardEl, itemId);
            }
        });

        cardEl.addEventListener('change', async (e) => {
            const target = e.target;
            if (!target) return;
            if (target.matches('select, input[type="date"]')) {
                await triggerAutoSaveForCard(cardEl, itemId);
            }
        });
    });
}

async function triggerAutoSaveForCard(cardEl, itemId) {
    const nextSnapshot = buildInlineItemSnapshot(cardEl, itemId);
    if (inlineLastSavedSnapshotMap[itemId] === nextSnapshot) {
        return;
    }

    const nameVal = (cardEl.querySelector(`#inline-name-${CSS.escape(itemId)}`)?.value || '').trim();
    if (!nameVal) {
        showToast('アイテム名を入力してください');
        return;
    }

    if (typeof handleSaveInlineItem === 'function') {
        await handleSaveInlineItem(itemId);
        inlineLastSavedSnapshotMap[itemId] = buildInlineItemSnapshot(cardEl, itemId);
    }
}

// 【機能】カード内で直接編集された内容を収集し、既存画像URLを維持しつつ saveShoppingItem で更新する
async function handleSaveInlineItem(itemId) {
    const nameInput = document.getElementById(`inline-name-${itemId}`);
    const itemName = nameInput ? nameInput.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    const originalItem = (APP_DATA.items || []).find(it => it.itemId === itemId);
    const priority = (document.getElementById(`inline-prio-${itemId}`) || {}).value || '中';
    const buyPlace = ((document.getElementById(`inline-place-${itemId}`) || {}).value || '').trim();
    const dueDate = ((document.getElementById(`inline-date-${itemId}`) || {}).value || '').trim();
    const productUrl = ((document.getElementById(`inline-url-${itemId}`) || {}).value || '').trim();
    const memoText = ((document.getElementById(`inline-memo-${itemId}`) || {}).value || '').trim();

    const newBase64 = inlinePhotoBase64Map[itemId] || '';
    const keepImageUrl = !newBase64 && originalItem && originalItem.imageUrl ? originalItem.imageUrl : '';

    try {
        showToast('更新中…');
        const payload = {
            itemId,
            memoId: currentMemoId,
            itemName,
            priority,
            buyPlace,
            dueDate,
            productUrl,
            imageUrl: keepImageUrl,
            newPhotoBase64: newBase64,
            memo: memoText,
            ownerId: APP_OWNER_ID
        };

        const res = await apiPost('saveShoppingItem', payload);
        delete inlinePhotoBase64Map[itemId];
        applyAppDataResponse(res);
        renderApp();
        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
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

// 【役割】共有専用ビューの描画（編集不可・ベタ打ち表示）
function setSharedViewMode(isShared) {
    const sharedView = document.getElementById('shared-view');
    const searchInput = document.getElementById('search-all-input');
    const searchSection = document.querySelector('.search-stack') || (searchInput ? searchInput.closest('section, div') : null);
    const breadcrumb = document.getElementById('breadcrumb');
    const folderView = document.getElementById('folder-view');
    const folderContentsView = document.getElementById('folder-contents-view');
    const memoDetailPanel = document.getElementById('memo-detail-panel');

    if (sharedView) sharedView.hidden = !isShared;
    [searchSection, breadcrumb, folderView, folderContentsView, memoDetailPanel].forEach(el => {
        if (!el) return;
        el.hidden = isShared;
        el.style.display = isShared ? 'none' : '';
    });
}

// 【役割】共有専用ビューの描画（編集不可・ベタ打ち表示／CSSクラスでデザイン管理）
function renderSharedView(sharedData) {
    const sharedView = document.getElementById('shared-view');
    if (!sharedView) return;

    setSharedViewMode(true);

    const titleEl = document.getElementById('shared-title');
    const noteEl = document.getElementById('shared-note');
    const itemsEl = document.getElementById('shared-items');

    if (!sharedData || sharedData.found === false) {
        if (titleEl) titleEl.textContent = '共有リンクが見つかりません';
        if (itemsEl) itemsEl.innerHTML = `<div class="empty">リンクが無効か、共有が解除されています。</div>`;
        return;
    }

    const memo = sharedData.memo || {};
    const items = Array.isArray(sharedData.items) ? sharedData.items : [];

    if (titleEl) titleEl.textContent = memo.title || '共有メモ';
    if (noteEl) {
        noteEl.textContent = memo.note || '';
        noteEl.hidden = !memo.note;
    }

    if (!itemsEl) return;
    if (!items.length) {
        itemsEl.innerHTML = `<div class="empty">登録されているアイテムはありません。</div>`;
        return;
    }

    const cardsHtml = items.map(it => {
        const nameText = it.itemName || it.name || '名称未設定';
        const imgUrl = it.imageUrl || it.photoUrl || '';
        const prioText = it.priority || '中';
        const placeText = it.buyPlace || '—';
        const dueDateText = it.dueDate || '—';
        const rawUrl = String(it.productUrl || '').trim();
        const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
        const memoText = it.memo || '—';
        const boughtText = it.isBought ? '購入済み' : '未購入';

        return `
            <div class="shared-detail-card ${it.isBought ? 'bought' : ''}">
                <div class="shared-detail-status-row">
                    <span class="shared-detail-status">${escapeHtml(boughtText)}</span>
                </div>

                ${imgUrl ? `
                    <div class="shared-detail-image-wrap">
                        <img class="shared-detail-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(nameText)}" />
                    </div>
                ` : `
                    <div class="shared-detail-image-wrap">
                        <div class="shared-detail-image shared-detail-image--empty">画像なし</div>
                    </div>
                `}

                <div class="shared-detail-grid">
                    <div class="shared-detail-field">
                        <div class="shared-detail-label">アイテム名</div>
                        <div class="shared-detail-box">${escapeHtml(nameText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">重要度</div>
                        <div class="shared-detail-box">${escapeHtml(prioText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">場所</div>
                        <div class="shared-detail-box">${escapeHtml(placeText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">期限</div>
                        <div class="shared-detail-box">${escapeHtml(dueDateText)}</div>
                    </div>
                </div>

                ${safeUrl ? `
                    <div class="shared-detail-url-block">
                        <div class="shared-detail-label">商品URL</div>
                        <div class="shared-detail-url-text">${escapeHtml(safeUrl)}</div>
                        <a class="shared-detail-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">商品ページを開く</a>
                    </div>
                ` : `
                    <div class="shared-detail-url-block">
                        <div class="shared-detail-label">商品URL</div>
                        <div class="shared-detail-url-text">—</div>
                    </div>
                `}

                <div class="shared-detail-memo-block">
                    <div class="shared-detail-label">メモ</div>
                    <div class="shared-detail-box shared-detail-memo-box">${escapeHtml(memoText)}</div>
                </div>
            </div>
        `;
    }).join('');

    itemsEl.innerHTML = `<div class="shared-detail-list">${cardsHtml}</div>`;
}

// 【機能】共有ビュー用の短時間キャッシュ（5分間有効）
const SHARED_CACHE_TTL_MS = 5 * 60 * 1000;

function getSharedCacheKey(shareToken, itemIdParam) {
    return `shopping_memo_shared_v1:${shareToken}:${itemIdParam || 'ALL'}`;
}

function loadCachedSharedData(shareToken, itemIdParam) {
    try {
        const raw = sessionStorage.getItem(getSharedCacheKey(shareToken, itemIdParam));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.data) return null;
        if (Date.now() - parsed.savedAt > SHARED_CACHE_TTL_MS) {
            sessionStorage.removeItem(getSharedCacheKey(shareToken, itemIdParam));
            return null;
        }
        return parsed.data;
    } catch (_) {
        return null;
    }
}

function saveCachedSharedData(shareToken, itemIdParam, data) {
    try {
        if (!data || data.found === false) return;
        sessionStorage.setItem(
            getSharedCacheKey(shareToken, itemIdParam),
            JSON.stringify({ savedAt: Date.now(), data })
        );
    } catch (_) {
        // ストレージ容量オーバーやプライベートモード等は無視して続行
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

// 【機能】直接メモ作成／編集ドロワーの入力値・写真プレビュー・編集状態を初期化する
function resetDirectMemoForm() {
    editingMemoId = '';
    isDirectMemoDrawerOpen = false;
    directMemoPhotoBase64 = '';

    // 【機能】アイテム名を含む全入力欄を空文字にリセットする
    const ids = ['dm-item-name', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    const prio = document.getElementById('dm-priority');
    if (prio) prio.value = '中';

    const wrap = document.getElementById('dm-photo-preview-wrap');
    if (wrap) wrap.hidden = true;

    if (typeof syncDirectMemoDrawerTitle === 'function') {
        syncDirectMemoDrawerTitle();
    }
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
    // 【役割】編集対象アイテムの itemName / imageUrl をフォームへ反映
    setVal('f-item-name', item.itemName || item.name);
    setVal('f-priority', item.priority || '中');
    setVal('f-buy-place', item.buyPlace);
    setVal('f-due-date', item.dueDate);
    setVal('f-product-url', item.productUrl);
    setVal('f-memo', item.memo);

    const wrap = document.getElementById('photo-preview-wrap');
    const img = document.getElementById('photo-preview-img');
    const currentImgUrl = item.imageUrl || item.photoUrl || '';
    if (currentImgUrl && wrap && img) {
        img.src = currentImgUrl;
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

// 【役割】新規メモ作成または既存メモ名の更新を保存する
async function handleSaveDirectMemo() {
    const nameEl = document.getElementById('dm-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    // 【役割】編集中（editingMemoIdあり）の場合はメモ名更新APIへ分岐して抜ける
    if (editingMemoId) {
        try {
            showToast('メモ名を更新中…');
            const res = await apiPost('renameMemo', {
                memoId: editingMemoId,
                title: itemName
            });
            applyAppDataResponse(res);
            resetDirectMemoForm();
            renderApp();
            renderSearchResults();
            showToast('メモ名を変更しました');
        } catch (err) {
            showToast('更新エラー: ' + err.message);
        }
        return;
    }

    const priority = (document.getElementById('dm-priority') || {}).value || '中';
    const buyPlace = ((document.getElementById('dm-buy-place') || {}).value || '').trim();
    const dueDate = ((document.getElementById('dm-due-date') || {}).value || '').trim();
    const productUrl = ((document.getElementById('dm-product-url') || {}).value || '').trim();
    const memoText = ((document.getElementById('dm-memo') || {}).value || '').trim();

    try {
        showToast('メモを登録中…');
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

        const targetMemoId = createdMemo ? createdMemo.memoId : (memoRes && memoRes.createdMemoId);
        if (targetMemoId) {
            // 【役割】GAS側の saveShoppingItem に合わせて itemName / newPhotoBase64 でアイテム登録
            const itemRes = await apiPost('saveShoppingItem', {
                memoId: targetMemoId,
                itemName,
                priority,
                buyPlace,
                dueDate,
                productUrl,
                newPhotoBase64: directMemoPhotoBase64 || '',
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

// 【役割】新規メモ／編集フォームの入力変更・フォーカスアウト時に自動保存する（アイテム名未入力時は静かにスキップ）
let directMemoAutoSaveTimer_ = null;
let isDirectMemoAutoSaving_ = false;

function triggerDirectMemoAutoSave_() {
    const drawer = document.getElementById('direct-memo-drawer');
    if (!drawer || drawer.hidden) return;

    const nameEl = document.getElementById('dm-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) return;

    clearTimeout(directMemoAutoSaveTimer_);
    directMemoAutoSaveTimer_ = setTimeout(async () => {
        if (isDirectMemoAutoSaving_) return;
        const currentName = (document.getElementById('dm-item-name')?.value || '').trim();
        if (!currentName) return;

        isDirectMemoAutoSaving_ = true;
        try {
            await handleSaveDirectMemo();
        } finally {
            isDirectMemoAutoSaving_ = false;
        }
    }, 500);
}

['dm-item-name', 'dm-priority', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-memo'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', triggerDirectMemoAutoSave_);
    el.addEventListener('blur', triggerDirectMemoAutoSave_);
});

async function handleSaveItem() {
    // 【機能】入力されたアイテム名を取得し、前後の空白を除去して未入力チェックを行う
    const nameEl = document.getElementById('f-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    // 【機能】フォーム内の各入力フィールドから保存用の値を収集する
    const priority = (document.getElementById('f-priority') || {}).value || '中';
    const buyPlace = ((document.getElementById('f-buy-place') || {}).value || '').trim();
    const dueDate = ((document.getElementById('f-due-date') || {}).value || '').trim();
    const productUrl = ((document.getElementById('f-product-url') || {}).value || '').trim();
    const memoText = ((document.getElementById('f-memo') || {}).value || '').trim();

    try {
        // 【機能】保存モード（新規登録か既存アイテムの編集か）に応じた進捗トーストを表示する
        showToast(editingItemId ? '更新中…' : '登録中…');

        // 【機能】GAS側の saveShoppingItem に送信する基本ペイロードを組み立てる
        const payload = {
            memoId: currentMemoId,
            itemName,
            priority,
            buyPlace,
            dueDate,
            productUrl,
            imageUrl: '',
            newPhotoBase64: pendingPhotoBase64 || '',
            memo: memoText,
            ownerId: APP_OWNER_ID
        };

        // 【機能】編集モード時は対象アイテムIDを付与し、新規写真が未選択なら既存の imageUrl を維持する
        if (editingItemId) {
            payload.itemId = editingItemId;

            if (!pendingPhotoBase64) {
                const currentItem = (APP_DATA.items || []).find(it => it.itemId === editingItemId);
                if (currentItem && currentItem.imageUrl) {
                    payload.imageUrl = currentItem.imageUrl;
                }
            }
        }

        // 【機能】APIへ保存リクエストを送り、返却された最新データで画面と検索結果を再描画する
        const res = await apiPost('saveShoppingItem', payload);
        applyAppDataResponse(res);
        resetItemFormState();
        renderApp();
        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        // 【機能】通信やAPI処理でエラーが発生した場合はトーストで通知する
        showToast('エラー: ' + err.message);
    }
}

async function handleSaveFolderPasscode(newCode) {
    const activeFolder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const code = String(newCode || '').trim();

    showToast(code ? 'パスコード設定中...' : 'パスコード解除中...');

    try {
        const res = await apiPost('saveFolderPasscode', {
            folderId: activeFolder.folderId,
            passcode: code
        });
        applyAppDataResponse(res);
        isFolderPasscodeDrawerOpen = false;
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
// 【役割】フォルダ名見出しまたは該当行をその場で入力欄に切り替え、「変更する」「キャンセル」を表示する
async function handleRenameFolder(folderId) {
    try {
        // 【役割】対象フォルダのデータを取得
        const target = (APP_DATA.folders || []).find(f => String(f.folderId) === String(folderId));
        if (!target) {
            showToast('対象フォルダが見つかりませんでした');
            return;
        }

        // 【役割】押されたペンボタン（または該当フォルダ行・見出し）から編集対象要素を特定
        const allRenameBtns = Array.from(document.querySelectorAll('.js-rename-folder'));
        const clickedBtn = allRenameBtns.find(btn => {
            const btnFolderId = btn.getAttribute('data-folder-id') || currentFolderId;
            return String(btnFolderId) === String(target.folderId) && btn.offsetParent !== null;
        }) || allRenameBtns.find(btn => btn.offsetParent !== null) || null;

        let targetEl = null;
        let actionContainer = null;

        const parentRow = clickedBtn ? clickedBtn.closest('[data-folder-id]') : null;
        if (parentRow) {
            targetEl = parentRow.querySelector('.flat-row-title');
            actionContainer = parentRow.querySelector('.flat-row-meta');
        }

        if (!targetEl && String(target.folderId) === String(currentFolderId)) {
            targetEl = document.getElementById('current-folder-heading');
            if (targetEl && targetEl.parentElement) {
                actionContainer = targetEl.parentElement;
            }
        }

        if (!targetEl) {
            const matchedRow = document.querySelector(`[data-folder-id="${CSS.escape(String(target.folderId))}"] .flat-row-title`);
            if (matchedRow) {
                targetEl = matchedRow;
                actionContainer = matchedRow.closest('[data-folder-id]')?.querySelector('.flat-row-meta') || null;
            }
        }

        if (!targetEl) {
            showToast('編集対象の表示要素が見つかりませんでした');
            return;
        }

        // 【役割】すでに編集中であれば二重起動を防ぐ
        if (targetEl.dataset.editing === 'true') return;
        targetEl.dataset.editing = 'true';

        // 【役割】編集中はペン・ゴミ箱・右矢印を一時的に非表示にする
        const hiddenButtons = [];
        if (actionContainer) {
            actionContainer.querySelectorAll('.js-rename-folder, .js-delete-folder, .fa-chevron-right').forEach(btn => {
                hiddenButtons.push({
                    el: btn,
                    prevHidden: btn.hidden,
                    prevDisplay: btn.style.display
                });
                btn.hidden = true;
                btn.style.display = 'none';
            });
        }

        // 【役割】インライン編集用のテキスト入力欄を生成
        const originalName = target.name || '';
        const input = document.createElement('input');
        input.type = 'text';
        input.value = originalName;
        input.className = 'inline-rename-input';
        input.style.width = '160px';
        input.style.maxWidth = '45vw';
        input.style.padding = '3px 8px';
        input.style.fontSize = '14px';
        input.style.fontWeight = '700';
        input.style.color = '#3B2C32';
        input.style.background = '#FFFFFF';
        input.style.border = '2px solid #D97B93';
        input.style.borderRadius = '8px';
        input.style.display = 'inline-block';

        // 【役割】「変更する」「キャンセル」ボタンを生成
        const actionWrap = document.createElement('span');
        actionWrap.className = 'inline-rename-actions';
        actionWrap.style.display = 'inline-flex';
        actionWrap.style.alignItems = 'center';
        actionWrap.style.gap = '4px';
        actionWrap.style.marginLeft = '6px';
        actionWrap.style.flexShrink = '0';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = '変更する';
        saveBtn.className = 'btn btn-primary btn-sm';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = 'キャンセル';
        cancelBtn.className = 'btn btn-sm inline-rename-cancel';

        actionWrap.appendChild(cancelBtn);
        actionWrap.appendChild(saveBtn);

        // 【役割】入力欄・ボタン操作時の親要素クリック伝播を防止
        [input, saveBtn, cancelBtn].forEach(el => {
            el.addEventListener('click', e => e.stopPropagation());
            el.addEventListener('mousedown', e => e.stopPropagation());
        });

        targetEl.textContent = '';
        targetEl.appendChild(input);

        if (actionContainer) {
            actionContainer.appendChild(actionWrap);
        } else {
            targetEl.after(actionWrap);
        }

        // 【役割】DOMが再描画されて入力欄が外れた場合、自動で再挿入して編集を維持する
        const keepAliveObserver = new MutationObserver(() => {
            if (finished) return;
            if (!document.body.contains(input)) {
                const latestEl = parentRow
                    ? parentRow.querySelector('.flat-row-title')
                    : document.getElementById('current-folder-heading');
                if (latestEl) {
                    targetEl = latestEl;
                    targetEl.dataset.editing = 'true';
                    targetEl.textContent = '';
                    targetEl.appendChild(input);
                    if (actionContainer && document.body.contains(actionContainer)) {
                        actionContainer.appendChild(actionWrap);
                    }
                    input.focus();
                }
            }
        });
        keepAliveObserver.observe(document.body, { childList: true, subtree: true });

        let finished = false;

        // 【役割】編集の確定またはキャンセルを行い、元の表示状態へ戻す
        const finishEdit = async (shouldSave) => {
            if (finished) return;
            finished = true;
            keepAliveObserver.disconnect();
            delete targetEl.dataset.editing;

            actionWrap.remove();
            hiddenButtons.forEach(({ el, prevHidden, prevDisplay }) => {
                el.hidden = prevHidden;
                el.style.display = prevDisplay;
            });

            const nextName = String(input.value || '').trim();

            if (!shouldSave || !nextName || nextName === originalName) {
                if (shouldSave && !nextName) {
                    showToast('フォルダ名を入力してね');
                }
                targetEl.textContent = originalName;
                return;
            }

            targetEl.textContent = nextName;

            try {
                showToast('フォルダ名を更新中…');
                const res = await apiPost('renameFolder', {
                    folderId: target.folderId,
                    name: nextName
                });
                applyAppDataResponse(res);
                renderApp();
                renderSearchResults();
                showToast('フォルダ名を変更しました');
            } catch (err) {
                targetEl.textContent = originalName;
                showToast('更新エラー: ' + err.message);
            }
        };

        // 【役割】「変更する」ボタン押下で保存実行
        saveBtn.addEventListener('click', async e => {
            e.preventDefault();
            e.stopPropagation();
            await finishEdit(true);
        });

        // 【役割】「キャンセル」ボタン押下で変更破棄
        cancelBtn.addEventListener('click', async e => {
            e.preventDefault();
            e.stopPropagation();
            await finishEdit(false);
        });

        // 【役割】Enterで確定、Escapeでキャンセル
        input.addEventListener('keydown', async e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                await finishEdit(true);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                await finishEdit(false);
            }
        });

        // 【役割】描画直後に入力欄へフォーカスし、全選択状態にする
        setTimeout(() => {
            if (!finished) {
                input.focus();
                input.select();
            }
        }, 50);
    } catch (err) {
        showToast('編集表示エラー: ' + err.message);
    }
}

// 【機能】既存メモの編集モードを開き、前回の入力値が残らないように初期化してメモ名をセットする
function handleRenameMemo(memoId) {
    const memo = (APP_DATA.memos || []).find(m => m.memoId === memoId);
    if (!memo) return;

    // 【機能】編集対象メモIDをセットし、新規/編集ドロワーを表示状態にする
    editingMemoId = memo.memoId;
    isDirectMemoDrawerOpen = true;

    // 【機能】前回残っていた入力値をクリアしてから、編集対象のメモ名をセットする
    const clearIds = ['dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    clearIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    const nameEl = document.getElementById('dm-item-name');
    if (nameEl) {
        nameEl.value = memo.title || '';
    }

    const prioEl = document.getElementById('dm-priority');
    if (prioEl) prioEl.value = '中';

    const previewWrap = document.getElementById('dm-photo-preview-wrap');
    if (previewWrap) previewWrap.hidden = true;

    renderApp();

    if (typeof syncDirectMemoDrawerTitle === 'function') {
        syncDirectMemoDrawerTitle();
    }
}

// 【役割】削除確認モーダルを表示し、ユーザーの選択（true: 削除する / false: キャンセル）を返す
function openDeleteConfirmModal(message, title = '削除の確認') {
    return new Promise(resolve => {
        const modal = document.getElementById('confirm-delete-modal');
        const titleEl = document.getElementById('confirm-delete-title');
        const messageEl = document.getElementById('confirm-delete-message');
        const confirmBtn = document.getElementById('btn-confirm-delete-modal');
        const cancelBtn = document.getElementById('btn-cancel-delete-modal');

        // 【役割】モーダル要素が見つからない場合のフォールバック
        if (!modal || !confirmBtn || !cancelBtn) {
            resolve(window.confirm(message));
            return;
        }

        if (titleEl) titleEl.textContent = title;
        if (messageEl) messageEl.textContent = message;

        // 【役割】hidden属性を外してモーダルを表示
        modal.hidden = false;

        // 【役割】モーダルを閉じてイベントリスナーを解除する
        const cleanup = (result) => {
            modal.hidden = true;
            confirmBtn.removeEventListener('click', onConfirm);
            cancelBtn.removeEventListener('click', onCancel);
            modal.removeEventListener('click', onBackdropClick);
            document.removeEventListener('keydown', onKeyDown);
            resolve(result);
        };

        const onConfirm = () => cleanup(true);
        const onCancel = () => cleanup(false);
        const onBackdropClick = e => {
            if (e.target === modal) cleanup(false);
        };
        const onKeyDown = e => {
            if (e.key === 'Escape') cleanup(false);
        };

        confirmBtn.addEventListener('click', onConfirm);
        cancelBtn.addEventListener('click', onCancel);
        modal.addEventListener('click', onBackdropClick);
        document.addEventListener('keydown', onKeyDown);
    });
}

// 【役割】フォルダ削除の確認をモーダルで行い、承認されたらフォルダを削除する
async function handleDeleteFolder(folderId) {
    // 【役割】削除対象のフォルダデータを取得
    const target = (APP_DATA.folders || []).find(f => f.folderId === folderId);
    if (!target) return;

    // 【役割】「（中身も一緒に削除されます）」の前に改行を入れて表示する
    const ok = await openDeleteConfirmModal(
        `フォルダ「${target.name}」を削除しますか？\n（中身も一緒に削除されます）`,
        'フォルダの削除'
    );
    if (!ok) return;

    // 【役割】削除APIの呼び出しと画面状態の更新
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

// 【役割】メモ削除の確認をモーダルで行い、承認されたらメモを削除する
async function handleDeleteMemo(memoId) {
    // 【役割】削除対象のメモデータを取得
    const target = (APP_DATA.memos || []).find(m => m.memoId === memoId);
    if (!target) return;

    // 【役割】カスタムモーダルで確認し、キャンセルされた場合は処理を中断
    const ok = await openDeleteConfirmModal(
        `メモ「${target.title}」を削除しますか？`,
        'メモの削除'
    );
    if (!ok) return;

    // 【役割】削除APIの呼び出しと画面状態の更新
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
    navigator.clipboard?.writeText(input.value).catch(() => { });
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
            if (!file) {
                syncDirectMemoPhotoState_();
                return;
            }
            const reader = new FileReader();
            reader.onload = e => {
                directMemoPhotoBase64 = e.target.result;
                const wrap = document.getElementById('dm-photo-preview-wrap');
                const img = document.getElementById('dm-photo-preview-img');
                if (img) img.src = directMemoPhotoBase64;
                if (wrap) wrap.hidden = false;
                syncDirectMemoPhotoState_();
            };
            reader.readAsDataURL(file);
        });
    }

    // 「写真を変更」ボタンクリックでファイル選択ダイアログを開く
    document.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('#btn-dm-select-photo') : null;
        if (!btn) return;
        const fileInput = document.getElementById('dm-photo-file');
        if (fileInput) fileInput.click();
    });

    // 新規メモ写真：画像がないときは No Image のみ表示し、画像があるときだけプレビューを表示する
function syncDirectMemoPhotoState_() {
    const emptyBox = document.getElementById('dm-photo-empty');
    const previewWrap = document.getElementById('dm-photo-preview-wrap');
    const previewImg = document.getElementById('dm-photo-preview-img');
    if (!emptyBox || !previewWrap || !previewImg) return;

    const src = (previewImg.getAttribute('src') || '').trim();
    const hasImage = Boolean(src);

    emptyBox.hidden = hasImage;
    emptyBox.style.display = hasImage ? 'none' : '';

    previewWrap.hidden = !hasImage;
    previewWrap.style.display = hasImage ? '' : 'none';
}

// 画面描画のたびに新規メモ写真の表示状態を合わせる
syncDirectMemoPhotoState_();

document.addEventListener('change', (e) => {
    const fileInput = e.target && e.target.id === 'dm-photo-file' ? e.target : null;
    if (!fileInput) return;

    const file = fileInput.files && fileInput.files[0];
    const previewWrap = document.getElementById('dm-photo-preview-wrap');
    const previewImg = document.getElementById('dm-photo-preview-img');
    if (!file || !previewWrap || !previewImg) {
        syncDirectMemoPhotoState_();
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        previewImg.src = String(reader.result || '');
        previewWrap.hidden = false;
        syncDirectMemoPhotoState_();
    };
    reader.readAsDataURL(file);
});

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

    const saveFolderPassBtn = document.getElementById('btn-save-folder-passcode');
    if (saveFolderPassBtn) {
        saveFolderPassBtn.addEventListener('click', () => {
            const input = document.getElementById('f-folder-passcode-input');
            handleSaveFolderPasscode(input ? input.value : '');
        });
    }

    const clearFolderPassBtn = document.getElementById('btn-clear-folder-passcode');
    if (clearFolderPassBtn) {
        clearFolderPassBtn.addEventListener('click', () => {
            const input = document.getElementById('f-folder-passcode-input');
            if (input) input.value = '';
            handleSaveFolderPasscode('');
        });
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

        // フォルダのパスコード設定ドロワー開閉
        if (e.target.closest('#btn-toggle-folder-passcode')) {
            isFolderPasscodeDrawerOpen = !isFolderPasscodeDrawerOpen;
            if (isFolderPasscodeDrawerOpen) {
                isSubfolderDrawerOpen = false;
                isDirectMemoDrawerOpen = false;
            }
            const drawer = document.getElementById('folder-passcode-drawer');
            const input = document.getElementById('f-folder-passcode-input');
            const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
            if (drawer) drawer.hidden = !isFolderPasscodeDrawerOpen;
            if (input && isFolderPasscodeDrawerOpen) {
                input.value = folder && folder.passcode ? String(folder.passcode) : '';
                input.focus();
            }
            return;
        }

        // 直接メモ作成ドロワー開閉
        if (e.target.closest('#btn-toggle-direct-memo-drawer')) {
            editingMemoId = ''; // ← これを追加（新規作成モードに戻す）
            isDirectMemoDrawerOpen = !isDirectMemoDrawerOpen;
            if (isDirectMemoDrawerOpen) isSubfolderDrawerOpen = false;
            // 新規メモ写真：ドロワー開閉時に前の画像を消して No Image 表示にする
            const previewImg = document.getElementById('dm-photo-preview-img');
            if (previewImg) previewImg.removeAttribute('src');
            if (typeof syncDirectMemoPhotoState_ === 'function') syncDirectMemoPhotoState_();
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

        // 【役割】フォルダ名編集ボタン押下時の処理（行クリック遷移を防止）
        const renameFolderBtn = e.target.closest('.js-rename-folder');
        if (renameFolderBtn) {
            e.stopPropagation();
            const targetId = renameFolderBtn.getAttribute('data-folder-id') || currentFolderId;
            if (targetId) await handleRenameFolder(targetId);
            return;
        }

        // 【役割】メモ名編集ボタン押下時の処理（行クリック遷移を防止）
        const renameMemoBtn = e.target.closest('.js-rename-memo');
        if (renameMemoBtn) {
            e.stopPropagation();
            const targetMemoId = renameMemoBtn.getAttribute('data-memo-id');
            if (targetMemoId) await handleRenameMemo(targetMemoId);
            return;
        }

        // 【機能】フォルダ一覧行の共有ボタン押下でフォルダ共有を切り替える
        const shareFolderRowBtn = e.target.closest('.js-share-folder');
        if (shareFolderRowBtn) {
            e.stopPropagation();
            const folderId = shareFolderRowBtn.getAttribute('data-folder-id');
            if (folderId) await handleToggleFolderShare(folderId);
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

    // 【機能】本家メモ一覧カードのチェックボックス変更時、紐づくアイテムの購入済み状態を保存・反映する
    document.addEventListener('change', async e => {
        const chk = e.target.closest('.js-toggle-memo-check');
        if (!chk) return;
        const memoId = String(chk.getAttribute('data-memo-id') || '');
        const isBought = Boolean(chk.checked);
        const targetItems = (APP_DATA.items || []).filter(it => String(it.memoId) === memoId);

        if (!targetItems.length) {
            showToast('このメモにはアイテムがありません');
            chk.checked = !isBought;
            return;
        }

        try {
            let latestRes = null;
            for (const it of targetItems) {
                latestRes = await apiPost('toggleItemBought', { itemId: it.itemId, isBought });
            }
            if (latestRes) {
                applyAppDataResponse(latestRes);
            }
            // 【機能】サーバーレスポンスに items が含まれない場合でもローカル表示を確実に同期する
            targetItems.forEach(it => {
                it.isBought = isBought;
            });
            renderApp();
        } catch (err) {
            chk.checked = !isBought;
            showToast('エラー: ' + err.message);
        }
    });
}

// 【機能】本家メモ一覧カードのチェックボックス変更時、紐づくアイテムの購入済み状態をサーバーへ保存する
    document.addEventListener('change', async e => {
        const chk = e.target.closest('.js-toggle-memo-check');
        if (!chk) return;
        const memoId = String(chk.getAttribute('data-memo-id') || '');
        const isBought = Boolean(chk.checked);
        const targetItems = (APP_DATA.items || []).filter(it => String(it.memoId) === memoId);

        if (!targetItems.length) {
            showToast('このメモにはアイテムがありません');
            chk.checked = !isBought;
            return;
        }

        try {
            let latestRes = null;
            for (const it of targetItems) {
                latestRes = await apiPost('toggleItemBought', { itemId: it.itemId, isBought });
            }
            if (latestRes) {
                applyAppDataResponse(latestRes);
            }
            renderApp();
        } catch (err) {
            chk.checked = !isBought;
            showToast('エラー: ' + err.message);
        }
    });

// 【機能】本家のメモ一覧カードにあるチェック欄で、紐づくアイテムの購入済み状態を一括切り替えする
document.addEventListener('change', (e) => {
    const checkEl = e.target && e.target.closest ? e.target.closest('.js-toggle-memo-check') : null;
    if (!checkEl) return;

    const memoId = String(checkEl.dataset.memoId || '');
    const checked = Boolean(checkEl.checked);
    if (!memoId || typeof APP_DATA === 'undefined') return;

    const targetMemo = (APP_DATA.memos || []).find(m => String(m.memoId) === memoId);
    if (targetMemo) {
        targetMemo.isChecked = checked;
    }

    const targetItems = (APP_DATA.items || []).filter(it => String(it.memoId) === memoId);
    targetItems.forEach(it => {
        it.isBought = checked;
    });

    const cardEl = checkEl.closest('.memo-card');
    if (cardEl) {
        cardEl.classList.toggle('is-checked', checked);
    }

    // 【機能】既存の保存処理がある場合は呼び出してサーバー・ローカルへ反映する
    if (typeof saveAppData === 'function') {
        saveAppData();
    } else if (typeof persistAppData === 'function') {
        persistAppData();
    }
});

// =========================================================
// 【役割】初期起動処理（イベント登録・キャッシュ即時描画・GAS最新同期）
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();

    const params = new URLSearchParams(window.location.search);
    const shareToken = (params.get('share') || '').trim();
    const itemIdParam = (params.get('item') || '').trim();

    if (shareToken) {
        const cachedShared = loadCachedSharedData(shareToken, itemIdParam);
        if (cachedShared) {
            renderSharedView(cachedShared);
            return;
        }

        // キャッシュがない場合は通常画面がチラ見えしないよう先に共有モードにしてローディング表示にする
        setSharedViewMode(true);
        const titleEl = document.getElementById('shared-title');
        const itemsEl = document.getElementById('shared-items');
        if (titleEl) titleEl.textContent = '共有データを読み込み中…';
        if (itemsEl) itemsEl.innerHTML = `<div class="empty">読み込み中…</div>`;
    } else {
        const cached = loadCachedAppData();
        if (cached) {
            APP_DATA = cached;
        }
        renderApp();
    }

    if (typeof getGasUrl === 'function' && !getGasUrl()) return;

    try {
        if (shareToken) {
            const sharedData = await apiGet({ share: shareToken });
            if (sharedData && Array.isArray(sharedData.items) && itemIdParam) {
                sharedData.items = sharedData.items.filter(it => String(it.itemId) === itemIdParam);
            }
            saveCachedSharedData(shareToken, itemIdParam, sharedData);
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

// 【機能】フォルダ中身画面上部の「共有」ボタン押下で現在のフォルダを共有切り替えする
const shareFolderBtn = document.getElementById('btn-share-current-folder');
if (shareFolderBtn) {
    shareFolderBtn.addEventListener('click', async () => {
        const targetFolderId =
            currentFolderId ||
            ((APP_DATA.memos || []).find(m => m.memoId === currentMemoId) || {}).folderId ||
            '';
        if (!targetFolderId) return;

        if (typeof handleToggleFolderShare === 'function') {
            await handleToggleFolderShare(targetFolderId);
            return;
        }

        const folderObj = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId);
        const nextShare = !(folderObj && folderObj.isShared);

        try {
            const res = await apiPost('toggleFolderShare', {
                folderId: targetFolderId,
                enableShare: nextShare
            });
            if (res && res.folders && typeof applyAppDataResponse === 'function') {
                applyAppDataResponse(res);
                if (typeof renderApp === 'function') renderApp();
            }
            const updatedFolder = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId) || folderObj;
            const token = (updatedFolder && (updatedFolder.shareToken || updatedFolder.folderId)) || targetFolderId;
            const shareUrl = new URL(window.location.href);
            shareUrl.searchParams.set('folderShare', token);

            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(shareUrl.toString());
            }
            if (typeof showToast === 'function') {
                showToast(nextShare ? 'フォルダ共有リンクをコピーしました' : 'フォルダ共有をオフにしました');
            }
        } catch (err) {
            if (typeof showToast === 'function') {
                showToast('共有エラー: ' + (err && err.message ? err.message : err));
            }
        }
    });
}

// 【機能】フォルダ単位の共有状態を切り替え、共有リンクをコピー・通知する
async function handleToggleFolderShare(folderId) {
    const targetFolderId = String(folderId || '').trim();
    if (!targetFolderId) return;

    const folderObj = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId);
    const nextShare = !(folderObj && folderObj.isShared);

    try {
        const res = await apiPost('toggleFolderShare', {
            folderId: targetFolderId,
            enableShare: nextShare
        });

        if (res && res.folders && typeof applyAppDataResponse === 'function') {
            applyAppDataResponse(res);
            if (typeof renderApp === 'function') {
                renderApp();
            }
        }

        const updatedFolder = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId) || folderObj;
        const token = (updatedFolder && (updatedFolder.shareToken || updatedFolder.folderId)) || targetFolderId;
        const shareUrl = new URL(window.location.href);
        shareUrl.searchParams.set('folderShare', token);

        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareUrl.toString());
        }

        if (typeof showToast === 'function') {
            showToast(nextShare ? 'フォルダ共有リンクをコピーしました' : 'フォルダ共有をオフにしました');
        }
    } catch (err) {
        if (typeof showToast === 'function') {
            showToast('共有エラー: ' + (err && err.message ? err.message : err));
        }
    }
}

// 【機能】メモ詳細画面上部のゴミ箱ボタン押下で現在のフォルダを削除する
const deleteFolderBtn = document.getElementById('btn-delete-current-folder');
if (deleteFolderBtn) {
    deleteFolderBtn.addEventListener('click', async () => {
        const memo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
        if (!memo || !memo.folderId) return;
        await apiPost('deleteFolder', { folderId: memo.folderId })
            .then(res => {
                applyAppDataResponse(res);
                currentMemoId = '';
                renderApp();
                showToast('フォルダを削除しました');
            })
            .catch(err => showToast('削除エラー: ' + err.message));
    });
}

// 【機能】フォルダ共有トークンから共有ビュー用データ（サブフォルダ・メモ・アイテム）を組み立てる
function buildSharedFolderPayload(token, sourceData) {
    const cleanToken = String(token || '').trim();
    const data = sourceData || (typeof APP_DATA !== 'undefined' ? APP_DATA : {}) || {};
    const folders = data.folders || [];
    const memos = data.memos || [];
    const items = data.items || [];

    const matchedFolder = folders.find(f =>
        (f.shareToken && String(f.shareToken) === cleanToken) ||
        String(f.folderId) === cleanToken
    );

    if (!matchedFolder) {
        return { found: false, isFolderShare: true, folder: null, subfolders: [], memos: [], items: [] };
    }

    const targetFolderIds = new Set([String(matchedFolder.folderId)]);
    const subfolders = [];
    let added = true;
    while (added) {
        added = false;
        folders.forEach(f => {
            const fid = String(f.folderId);
            const pid = String(f.parentId || '');
            if (pid && targetFolderIds.has(pid) && !targetFolderIds.has(fid)) {
                targetFolderIds.add(fid);
                subfolders.push(f);
                added = true;
            }
        });
    }

    const sharedMemos = memos.filter(m => targetFolderIds.has(String(m.folderId || '')));
    const memoIdSet = new Set(sharedMemos.map(m => String(m.memoId)));
    const sharedItems = items.filter(it => memoIdSet.has(String(it.memoId || '')));

    const firstMemo = sharedMemos[0] || null;
    const firstMemoItems = firstMemo
        ? sharedItems.filter(it => String(it.memoId) === String(firstMemo.memoId))
        : sharedItems;

    return {
        found: true,
        isFolderShare: true,
        folder: matchedFolder,
        subfolders,
        memos: sharedMemos,
        items: sharedItems,
        memo: {
            memoId: firstMemo ? String(firstMemo.memoId) : String(matchedFolder.folderId),
            title: String(matchedFolder.name || '共有フォルダ'),
            note: ''
        },
        defaultItems: firstMemoItems
    };
}

// 【機能】共有フォルダ画面の状態を保持する
const sharedFolderViewState_ = {
    payload: null,
    mode: 'list', // 'list' | 'detail'
    selectedMemoId: '',
    selectedFolderId: '',
    unlockedIds: new Set()
};

function escapeSharedText_(val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

// 【機能】共有フォルダビューを描画する（上にサブフォルダ、下にメモを配置＆共有範囲内での戻る・詳細切替）
function renderSharedFolderExplorer_() {
    const state = sharedFolderViewState_;
    const payload = state.payload;
    if (!payload) return;

    const titleEl = document.getElementById('shared-title');
    const itemsEl = document.getElementById('shared-items');
    if (!itemsEl) return;

    if (!payload.found) {
        if (titleEl) titleEl.textContent = '共有リンクが見つかりません';
        itemsEl.innerHTML = `<div class="empty">この共有リンクは無効か、共有が解除されています。</div>`;
        return;
    }

    const rootFolder = payload.folder || {};
    const rootFolderId = String(rootFolder.folderId || '');
    const requiredPasscode = String(rootFolder.passcode || '').trim();
    const isUnlocked =
        Boolean(rootFolderId && sharedFolderViewState_.unlockedIds.has(rootFolderId)) ||
        (typeof unlockedFolderIds !== 'undefined' && rootFolderId && unlockedFolderIds.has(rootFolderId));

    if (requiredPasscode && !isUnlocked) {
        itemsEl.innerHTML = `
            <div class="drawer-box" style="margin-top:12px;">
                <div class="share-box-label">
                    <i class="fa-solid fa-lock"></i> この共有フォルダはパスコードで保護されています
                </div>
                <div class="inline-form">
                    <input id="shared-folder-passcode-input" type="password" inputmode="numeric" placeholder="パスコードを入力" />
                    <button id="btn-unlock-shared-folder" class="btn btn-primary btn-sm" type="button">解除</button>
                </div>
            </div>
        `;
        return;
    }
    const subfolders = payload.subfolders || [];
    const allMemos = payload.memos || [];
    const allItems = payload.items || [];

    if (titleEl) {
        titleEl.textContent = rootFolder.name ? String(rootFolder.name) : '共有フォルダ';
    }

    // 【機能】現在表示中のフォルダIDを確定する（未選択時は共有ルートフォルダIDを使う）
    const currentFolderId = String(state.currentFolderId || rootFolderId);
    const visibleSubfolders = subfolders.filter(sf => String(sf.parentId || '') === currentFolderId);
    const visibleMemos = allMemos.filter(m => String(m.folderId || '') === currentFolderId);

// 【機能】共有フォルダ内のサブフォルダ一覧HTMLを組み立てる
    const subfoldersSectionHtml = `
        <div class="shared-section-block" style="margin-bottom:18px;">
            <div style="font-size:13px; font-weight:600; margin-bottom:8px;">サブフォルダ</div>
            ${visibleSubfolders.length
            ? `<div style="display:flex; flex-direction:column; gap:6px;">
                    ${visibleSubfolders.map(sf => {
                const sid = String(sf.folderId);
                return `
                            <div data-shared-folder="${escapeSharedText_(sid)}" style="cursor:pointer; padding:10px 12px; border-radius:8px; border:1px solid rgba(0,0,0,0.08); background:#fff; display:flex; align-items:center; justify-content:space-between;">
                                <span style="display:inline-flex; align-items:center; gap:8px;">
                                    <i class="fa-regular fa-folder folder-icon" style="color:var(--primary, #d66a84);"></i>
                                    <span style="font-weight:700; font-size:14px;">${escapeSharedText_(sf.name || 'サブフォルダ')}</span>
                                </span>
                                <i class="fa-solid fa-chevron-right" style="opacity:0.45; font-size:12px;"></i>
                            </div>
                        `;
            }).join('')}
                </div>`
            : `<div style="font-size:12px; opacity:0.65;">サブフォルダはありません</div>`
        }
        </div>
    `;

    // 【機能】一覧表示モードのときはメモ一覧と戻るバーを組み立てて画面へ描画する
    if (state.mode === 'list') {
        // 【機能】共有ルートフォルダより深い階層にいるか判定し、戻り先フォルダIDを決める
        const canGoBackFolder = Boolean(currentFolderId && rootFolderId && currentFolderId !== rootFolderId);
        const currentFolderObj = subfolders.find(sf => String(sf.folderId) === currentFolderId) || null;
        const backTargetFolderId = currentFolderObj && currentFolderObj.parentId
            ? String(currentFolderObj.parentId)
            : rootFolderId;

        const memosSectionHtml = `
            <div class="shared-section-block">
                <div style="font-size:13px; font-weight:600; margin-bottom:8px;">メモ</div>
                ${visibleMemos.length
                    ? `<div class="shared-memo-grid">
                        ${visibleMemos.map(m => {
                            const mid = String(m.memoId);
                            const memoItems = allItems.filter(it => String(it.memoId) === mid);
                            const firstItem = memoItems[0] || null;
                            const thumb = firstItem && (firstItem.imageUrl || firstItem.photoUrl || firstItem.image || firstItem.img);
                            const priority = m.priority || m.importance || (firstItem && (firstItem.priority || firstItem.importance)) || '中';
                            const isChecked = Boolean(
                                m.isChecked || m.checked || m.isBought ||
                                (memoItems.length > 0 && memoItems.every(it => Boolean(it.isBought || it.checked)))
                            );
                            return `
                                <div class="shared-memo-card" data-shared-open-memo="${escapeSharedText_(mid)}" style="cursor:pointer; border-radius:10px; border:1px solid rgba(0,0,0,0.08); background:#fff; overflow:hidden; padding:8px;">
                                    <div style="width:100%; aspect-ratio:1/1; border-radius:6px; background:rgba(0,0,0,0.04); display:flex; align-items:center; justify-content:center; overflow:hidden; margin-bottom:8px; font-size:12px; opacity:0.6;">
                                        ${thumb
                                            ? `<img src="${escapeSharedText_(thumb)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
                                            : `<span>No Image</span>`
                                        }
                                    </div>
                                    <div class="memo-card-title-row">
                                        <span class="memo-check-hitarea memo-check-hitarea--readonly" aria-hidden="true">
                                            <input
                                                type="checkbox"
                                                class="memo-quick-check memo-quick-check--readonly"
                                                ${isChecked ? 'checked' : ''}
                                                disabled
                                                tabindex="-1"
                                            />
                                        </span>
                                        <span class="memo-card-title-text">${escapeSharedText_(m.title || '無題のメモ')}</span>
                                    </div>
                                    <div style="margin-top:6px;">
                                        <span class="priority-badge" style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#e6b43b; color:#fff;">重要度: ${escapeSharedText_(priority)}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>`
                    : `<div style="font-size:12px; opacity:0.65;">メモはありません</div>`
                }
            </div>
        `;

        // 【機能】詳細表示から戻る、または親フォルダへ戻るボタンHTMLを組み立てる
        let backBarHtml = '';
        if (state.mode === 'detail') {
            backBarHtml = `
                <div style="margin-bottom:12px;">
                    <button type="button" class="btn btn-sm" data-shared-mode="list">
                        <i class="fa-solid fa-chevron-left"></i> 戻る
                    </button>
                </div>
            `;
        } else if (canGoBackFolder) {
            backBarHtml = `
                <div style="margin-bottom:12px;">
                    <button type="button" class="btn btn-sm" data-shared-folder="${escapeSharedText_(backTargetFolderId)}">
                        <i class="fa-solid fa-chevron-left"></i> 戻る
                    </button>
                </div>
            `;
        }

        itemsEl.innerHTML = backBarHtml + subfoldersSectionHtml + memosSectionHtml;
        return;
    }

    // mode === 'detail' のとき：共有メモと同じカード形式でアイテム詳細を表示
    const currentMemo =
        allMemos.find(m => String(m.memoId) === String(state.selectedMemoId)) ||
        visibleMemos[0] ||
        null;

    if (!currentMemo) {
        itemsEl.innerHTML = backBarHtml + `<div class="empty">詳細を表示するメモがありません。</div>`;
        return;
    }

    const detailItems = allItems.filter(it => String(it.memoId) === String(currentMemo.memoId));
    const detailCardsHtml = detailItems.length
        ? detailItems.map(it => {
           const isBoughtNow = Boolean(
    it.isBought || it.bought || it.isPurchased ||
    it.status === '購入済み' || it.purchaseStatus === '購入済み'
);
const status = it.status || it.purchaseStatus || (isBoughtNow ? '購入済み' : '未購入');
            const thumb = it.imageUrl || it.photoUrl || it.image || it.img || '';
            const itemName = it.name || it.title || it.itemName || '—';
            const priority = it.priority || it.importance || currentMemo.priority || '—';
            const shop = it.shop || it.place || it.store || it.site || '—';
            const deadline = it.deadline || it.dueDate || '—';
            const rawUrl = String(it.url || it.itemUrl || it.productUrl || '').trim();
            const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
            const memoText = it.memo || it.note || currentMemo.note || '';

            return `
                <div class="shared-detail-card">
                    <div class="shared-detail-status-row">
                        <span class="shared-detail-status">${escapeSharedText_(status)}</span>
                    </div>

                    ${thumb ? `
                        <div class="shared-detail-image-wrap">
                            <img src="${escapeSharedText_(thumb)}" alt="" class="shared-detail-image" />
                        </div>
                    ` : ''}

                    <div class="shared-detail-grid">
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">アイテム名</div>
                            <div class="shared-detail-box">${escapeSharedText_(itemName)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">重要度</div>
                            <div class="shared-detail-box">${escapeSharedText_(priority)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">場所</div>
                            <div class="shared-detail-box">${escapeSharedText_(shop)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">期限</div>
                            <div class="shared-detail-box">${escapeSharedText_(deadline)}</div>
                        </div>
                    </div>

                    ${safeUrl ? `
                        <div class="shared-detail-url-block">
                            <div class="shared-detail-label">商品URL</div>
                            <div class="shared-detail-url-text">${escapeSharedText_(safeUrl)}</div>
                            <a href="${escapeSharedText_(safeUrl)}" target="_blank" rel="noopener noreferrer" class="shared-detail-link">商品ページを開く</a>
                        </div>
                    ` : ''}

                    <div class="shared-detail-memo-block">
                        <div class="shared-detail-label">メモ</div>
                        <div class="shared-detail-box shared-detail-memo-box">${escapeSharedText_(memoText)}</div>
                    </div>
                </div>
            `;
        }).join('')
        : `<div class="empty">このメモにはアイテムがありません。</div>`;

    itemsEl.innerHTML = backBarHtml + `<div class="shared-detail-list">${detailCardsHtml}</div>`;
}

// 【機能】URLに ?folderShare=... があるときにフォルダ共有ビューを表示する
document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const folderShareToken = params.get('folderShare') ? String(params.get('folderShare')).trim() : '';
    if (!folderShareToken) return;

    if (typeof setSharedViewMode === 'function') {
        setSharedViewMode(true);
    }
    const titleEl = document.getElementById('shared-title');
    const itemsEl = document.getElementById('shared-items');
    if (titleEl) titleEl.textContent = '共有フォルダを読み込み中…';
    if (itemsEl) itemsEl.innerHTML = `<div class="empty">読み込み中…</div>`;

    try {
        const res = await apiGet({ folderShare: folderShareToken });
        let payload = null;

        if (res && typeof res.found === 'boolean') {
            payload = res;
        } else if (res && res.folders) {
            if (typeof applyAppDataResponse === 'function') {
                applyAppDataResponse(res);
            }
            payload = buildSharedFolderPayload(folderShareToken, res);
        } else {
            payload = buildSharedFolderPayload(folderShareToken, APP_DATA);
        }

        if (payload) {
            payload.isFolderShare = true;
            sharedFolderViewState_.payload = payload;
            sharedFolderViewState_.mode = 'list';
            sharedFolderViewState_.selectedMemoId = '';
            sharedFolderViewState_.selectedFolderId = '';
            renderSharedFolderExplorer_();
        }
    } catch (err) {
        sharedFolderViewState_.payload = { found: false, isFolderShare: true, folder: null, subfolders: [], memos: [], items: [] };
        renderSharedFolderExplorer_();
    }
});

// 【機能】テキストをクリップボードへコピーする共通ヘルパー
async function copyShareText_(text, inputEl) {
    if (!text) return false;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (_) { }
    if (inputEl) {
        inputEl.focus();
        inputEl.select();
        try {
            return document.execCommand('copy');
        } catch (_) {
            return false;
        }
    }
    return false;
}

// 【機能】フォルダ一覧から押されたときに共有モーダルを表示し、表示瞬間に自動コピーする
async function openFolderShareModal_(shareUrl, folderName) {
    const modal = document.getElementById('folder-share-modal');
    const titleEl = document.getElementById('folder-share-modal-title');
    const input = document.getElementById('folder-share-modal-url-input');

    const plainName = folderName ? String(folderName) : '';
    if (titleEl) {
        titleEl.textContent = plainName ? `${plainName} の共有リンク` : 'このフォルダ専用の共有リンク';
    }
    if (input) {
        input.value = shareUrl;
    }
    if (modal) {
        modal.hidden = false;
        modal.style.display = 'flex';
    }

    await copyShareText_(shareUrl, input);
}

// 【機能】フォルダ共有モーダルを閉じる
function closeFolderShareModal_() {
    const modal = document.getElementById('folder-share-modal');
    if (modal) {
        modal.hidden = true;
        modal.style.display = 'none';
    }
}

// 【機能】フォルダ画面内の共有リンク用ボックスを表示し、表示瞬間に自動コピーする
async function openFolderShareBox_(shareUrl) {
    const box = document.getElementById('folder-share-box');
    const input = document.getElementById('folder-share-url-input');
    if (input) {
        input.value = shareUrl;
    }
    if (box) {
        box.hidden = false;
        box.style.marginTop = '14px';
    }

    await copyShareText_(shareUrl, input);
}

// 【機能】フォルダ共有ボックスを閉じる（画面遷移・フォルダ切替時にリセットする）
function closeFolderShareBox_() {
    const box = document.getElementById('folder-share-box');
    if (box) {
        box.hidden = true;
    }
}

// 【機能】フォルダ単位の共有状態を切り替え、一覧からはモーダル・中身画面からはボックスで表示する
async function handleToggleFolderShare(folderId, options = {}) {
    const targetFolderId = String(folderId || '').trim();
    if (!targetFolderId) return;

    const folderObj = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId);
    const nextShare = !(folderObj && folderObj.isShared);
    const useModal = Boolean(options && options.useModal);

    try {
        if (typeof showToast === 'function') {
            showToast('共有リンクを生成中…');
        }

        const res = await apiPost('toggleFolderShare', {
            folderId: targetFolderId,
            enableShare: nextShare
        });

        if (res && res.folders && typeof applyAppDataResponse === 'function') {
            applyAppDataResponse(res);
            if (typeof renderApp === 'function') {
                renderApp();
            }
        }

        const updatedFolder = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId) || folderObj;
        const token = (updatedFolder && (updatedFolder.shareToken || updatedFolder.folderId)) || targetFolderId;
        const shareUrl = new URL(window.location.href);
        shareUrl.searchParams.delete('share');
        shareUrl.searchParams.delete('item');
        shareUrl.searchParams.set('folderShare', token);

        if (useModal) {
            await openFolderShareModal_(shareUrl.toString(), updatedFolder && updatedFolder.name);
        } else {
            await openFolderShareBox_(shareUrl.toString());
        }

        if (typeof showToast === 'function') {
            showToast(nextShare ? '共有リンクを表示＆コピーしました' : 'フォルダ共有をオフにしました');
        }
    } catch (err) {
        if (typeof showToast === 'function') {
            showToast('共有エラー: ' + (err && err.message ? err.message : err));
        }
    }
}

// 【機能】共有ビュー内の切替・モーダル・共有ボックス・フォルダ共有ボタン・画面遷移を捕捉する
document.addEventListener('click', async (e) => {
    const modeBtn = e.target && e.target.closest ? e.target.closest('[data-shared-mode]') : null;
    if (modeBtn) {
        sharedFolderViewState_.mode = modeBtn.dataset.sharedMode === 'detail' ? 'detail' : 'list';
        renderSharedFolderExplorer_();
        return;
    }

    const folderFilterBtn = e.target && e.target.closest ? e.target.closest('[data-shared-folder]') : null;
    if (folderFilterBtn) {
        sharedFolderViewState_.selectedFolderId = folderFilterBtn.dataset.sharedFolder || '';
        sharedFolderViewState_.selectedMemoId = '';
        renderSharedFolderExplorer_();
        return;
    }

    const openMemoCard = e.target && e.target.closest ? e.target.closest('[data-shared-open-memo]') : null;
    if (openMemoCard) {
        sharedFolderViewState_.selectedMemoId = openMemoCard.dataset.sharedOpenMemo || '';
        sharedFolderViewState_.mode = 'detail';
        renderSharedFolderExplorer_();
        return;
    }

    const selectMemoBtn = e.target && e.target.closest ? e.target.closest('[data-shared-select-memo]') : null;
    if (selectMemoBtn) {
        sharedFolderViewState_.selectedMemoId = selectMemoBtn.dataset.sharedSelectMemo || '';
        sharedFolderViewState_.mode = 'detail';
        renderSharedFolderExplorer_();
        return;
    }

    if (e.target && e.target.closest && e.target.closest('#btn-close-folder-share-modal')) {
        closeFolderShareModal_();
        return;
    }

    const modal = document.getElementById('folder-share-modal');
    if (modal && !modal.hidden && e.target === modal) {
        closeFolderShareModal_();
        return;
    }

    const modalCopyBtn = e.target && e.target.closest ? e.target.closest('#btn-copy-folder-share-modal') : null;
    if (modalCopyBtn) {
        const input = document.getElementById('folder-share-modal-url-input');
        const ok = await copyShareText_(input ? input.value : '', input);
        if (typeof showToast === 'function') {
            showToast(ok ? 'コピーしました' : 'コピーに失敗しました');
        }
        return;
    }

    const boxCopyBtn = e.target && e.target.closest ? e.target.closest('#btn-copy-folder-share') : null;
    if (boxCopyBtn) {
        const input = document.getElementById('folder-share-url-input');
        const ok = await copyShareText_(input ? input.value : '', input);
        if (typeof showToast === 'function') {
            showToast(ok ? 'コピーしました' : 'コピーに失敗しました');
        }
        return;
    }

    // フォルダ中身画面の「共有」ボタン（#btn-share-current-folder）
    const shareBtn = e.target && e.target.closest ? e.target.closest('#btn-share-current-folder') : null;
    if (shareBtn) {
        const targetFolderId =
            (typeof currentFolderId !== 'undefined' && currentFolderId) ||
            (((typeof APP_DATA !== 'undefined' && APP_DATA.memos) || []).find(
                m => typeof currentMemoId !== 'undefined' && m.memoId === currentMemoId
            ) || {}).folderId ||
            '';
        if (!targetFolderId) return;

        if (typeof handleToggleFolderShare === 'function') {
            await handleToggleFolderShare(targetFolderId, { useModal: false });
        }
        return;
    }

    // フォルダ一覧の行内にある「共有アイコン」が押されたときはモーダルを開く
    const shareIcon = e.target && e.target.closest
        ? e.target.closest('[data-folder-id] [class*="share"], [data-folder-id] [title*="共有"], [data-folder-id] [aria-label*="共有"]')
        : null;
    if (shareIcon && !shareIcon.closest('#btn-share-current-folder')) {
        const row = shareIcon.closest('[data-folder-id]');
        const folderId = (row && row.dataset && row.dataset.folderId) || '';
        if (folderId && typeof handleToggleFolderShare === 'function') {
            e.preventDefault();
            e.stopPropagation();
            await handleToggleFolderShare(folderId, { useModal: true });
            return;
        }
    }

    const navTrigger = e.target && e.target.closest
        ? e.target.closest('#btn-back-to-folders, #breadcrumb a, #breadcrumb button, [data-folder-id], [data-memo-id]')
        : null;
    if (navTrigger) {
        closeFolderShareBox_();
    }

    const unlockSharedBtn = e.target && e.target.closest ? e.target.closest('#btn-unlock-shared-folder') : null;
    if (unlockSharedBtn) {
        const inputEl = document.getElementById('shared-folder-passcode-input');
        const entered = String((inputEl && inputEl.value) || '').trim();
        const rootFolder = (sharedFolderViewState_.payload && sharedFolderViewState_.payload.folder) || {};
        const expected = String(rootFolder.passcode || '').trim();
        console.log('unlockShared check:', { entered, expected, rootFolder });

        if (!expected) {
            if (typeof showToast === 'function') showToast('パスコード情報が取得できていません');
            return;
        }

        if (entered && entered === expected) {
            if (rootFolder.folderId) {
                const fid = String(rootFolder.folderId);
                sharedFolderViewState_.unlockedIds.add(fid);
                if (typeof unlockedFolderIds !== 'undefined') {
                    unlockedFolderIds.add(fid);
                }
            }
            renderSharedFolderExplorer_();
            if (typeof showToast === 'function') showToast('ロックを解除しました');
        } else {
            if (typeof showToast === 'function') showToast('パスコードが違います');
        }
        return;
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeFolderShareModal_();
    }
});

// 【機能】メモ詳細画面上部のタイトル（#active-memo-title）は空表示にする
function clearActiveMemoTitle_() {
    const titleEl = document.getElementById('active-memo-title');
    if (titleEl) {
        titleEl.textContent = '';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    clearActiveMemoTitle_();
    closeFolderShareBox_();
    closeFolderShareModal_();
});

const originalRenderAppForTitle_ = typeof renderApp === 'function' ? renderApp : null;
if (originalRenderAppForTitle_) {
    renderApp = function (...args) {
        const result = originalRenderAppForTitle_.apply(this, args);
        clearActiveMemoTitle_();
        return result;
    };
}

// 【機能】共有フォルダのメモ一覧でチェック押下時にカード詳細遷移を止めて状態を更新する
document.addEventListener('click', (e) => {
    const stopTarget = e.target && e.target.closest ? e.target.closest('[data-stop-card-open]') : null;
    if (stopTarget) {
        e.stopPropagation();
    }
});

document.addEventListener('change', (e) => {
    const checkInput = e.target && e.target.closest ? e.target.closest('[data-shared-memo-check]') : null;
    if (!checkInput) return;

    const mid = String(checkInput.dataset.sharedMemoCheck || '');
    const checked = Boolean(checkInput.checked);
    const payload = sharedFolderViewState_ && sharedFolderViewState_.payload;
    if (!payload || !mid) return;

    const targetMemo = (payload.memos || []).find(m => String(m.memoId) === mid);
    if (targetMemo) {
        targetMemo.isChecked = checked;
        targetMemo.checked = checked;
    }
    (payload.items || []).forEach(it => {
        if (String(it.memoId) === mid) {
            it.isBought = checked;
        }
    });
});