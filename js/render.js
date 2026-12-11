// =========================================================
// 【役割】画面全体の描画（ビュー切り替え・ドロワー表示・一覧出力）
// =========================================================
function clearActiveMemoTitle_() {
    const titleEl = document.getElementById('active-memo-title');
    if (titleEl) {
        titleEl.textContent = '';
    }
}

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
        clearActiveMemoTitle_();
        return;
    }

    // ビュー2：選択中フォルダの中身画面
    if (currentFolderId) {
        if (folderView) folderView.hidden = true;
        if (contentsView) contentsView.hidden = false;
        if (memoDetailPanel) memoDetailPanel.hidden = true;
        renderFolderContentsView();
        clearActiveMemoTitle_();
        return;
    }

    // ビュー1：フォルダ一覧画面（ルート）
    if (folderView) folderView.hidden = false;
    if (contentsView) contentsView.hidden = true;
    if (memoDetailPanel) memoDetailPanel.hidden = true;
    renderRootFolderView();
    clearActiveMemoTitle_();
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

// 【機能】メモ一覧カードの並べ替え状態（'default' | 'priority' | 'dueDate'）
let memoSortOrder_ = 'default';

function getMemoPriorityRank_(memoItems) {
    const rankMap = { '高': 1, '中': 2, '低': 3 };
    let best = 99;
    (memoItems || []).forEach(it => {
        const p = String((it && it.priority) || '').trim();
        if (rankMap[p] !== undefined && rankMap[p] < best) {
            best = rankMap[p];
        }
    });
    return best;
}

function getMemoEarliestDueDate_(memoItems) {
    let earliestTs = Infinity;
    (memoItems || []).forEach(it => {
        const raw = String((it && (it.dueDate || it.due_date || it.deadline)) || '').trim();
        if (!raw) return;
        const ts = Date.parse(raw);
        if (!Number.isNaN(ts) && ts < earliestTs) {
            earliestTs = ts;
        }
    });
    return earliestTs === Infinity ? null : earliestTs;
}

function getSortedMemos_(memos) {
    const list = Array.isArray(memos) ? [...memos] : [];
    if (memoSortOrder_ === 'default') return list;

    return list.sort((a, b) => {
        const idA = String((a && a.memoId) || '');
        const idB = String((b && b.memoId) || '');
        const itemsA = (APP_DATA.items || []).filter(it => String((it && it.memoId) || '') === idA);
        const itemsB = (APP_DATA.items || []).filter(it => String((it && it.memoId) || '') === idB);

        if (memoSortOrder_ === 'priority') {
            const diff = getMemoPriorityRank_(itemsA) - getMemoPriorityRank_(itemsB);
            if (diff !== 0) return diff;
            return 0;
        }

        if (memoSortOrder_ === 'dueDate') {
            const tsA = getMemoEarliestDueDate_(itemsA);
            const tsB = getMemoEarliestDueDate_(itemsB);
            if (tsA === null && tsB === null) return 0;
            if (tsA === null) return 1;
            if (tsB === null) return -1;
            return tsA - tsB;
        }

        return 0;
    });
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

    // 【機能】サブフォルダ作成ドロワーが開いている間だけ「閉じる」表示に切り替える
    const toggleSubBtn = document.getElementById('btn-toggle-subfolder-drawer');
    if (toggleSubBtn && !locked) {
        toggleSubBtn.innerHTML = isSubDrawerVisible
            ? '<i class="fa-solid fa-xmark"></i> 閉じる'
            : '<i class="fa-solid fa-folder-plus"></i> フォルダ作成';
    }

    // 【機能】新規メモ作成ドロワーが開いている間だけ「閉じる」表示に切り替える
    const toggleDirectMemoBtn = document.getElementById('btn-toggle-direct-memo-drawer');
    if (toggleDirectMemoBtn && !locked) {
        toggleDirectMemoBtn.innerHTML = isDirectMemoDrawerVisible
            ? '<i class="fa-solid fa-xmark"></i> 閉じる'
            : '<i class="fa-solid fa-plus"></i> 新規メモを登録する';
    }

    // 【機能】共有ボックスが開いている間だけ「閉じる」表示に切り替える
    const toggleShareBtn = document.getElementById('btn-share-current-folder');
    const folderShareBox = document.getElementById('folder-share-box');
    const isFolderShareBoxOpen = Boolean(folderShareBox && !folderShareBox.hidden);
    if (toggleShareBtn && !locked) {
        toggleShareBtn.innerHTML = isFolderShareBoxOpen
            ? '<i class="fa-solid fa-xmark"></i> 閉じる'
            : '<i class="fa-solid fa-share-nodes"></i> 共有';
    }

    // 【機能】フォルダのパスコード設定ドロワーが開いている間だけ「閉じる」表示に切り替える
    const toggleFolderPassBtn = document.getElementById('btn-toggle-folder-passcode');
    if (toggleFolderPassBtn && !locked) {
        toggleFolderPassBtn.innerHTML = isFolderPasscodeDrawerOpen
            ? '<i class="fa-solid fa-xmark"></i> 閉じる'
            : '<i class="fa-solid fa-lock"></i> パスコードを設定する';
    }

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
    const childMemos = getSortedMemos_(
        (APP_DATA.memos || []).filter(m => (m.folderId || '') === folder.folderId)
    );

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

    const memoHeaderHtml = `
        <div class="memo-section-header">
            <div class="sub-block-label" style="margin-bottom: 0;">メモ</div>
            <label class="memo-sort-wrap">
                <span class="memo-sort-label">並び順</span>
                <select id="memo-sort-select" class="memo-sort-select" aria-label="メモの並び順">
                    <option value="default" ${memoSortOrder_ === 'default' ? 'selected' : ''}>デフォルト</option>
                    <option value="priority" ${memoSortOrder_ === 'priority' ? 'selected' : ''}>重要度順</option>
                    <option value="dueDate" ${memoSortOrder_ === 'dueDate' ? 'selected' : ''}>期限順</option>
                </select>
            </label>
        </div>
    `;

    listEl.innerHTML = `
        ${folderRows ? `<div class="sub-block"><div class="sub-block-label">サブフォルダ</div>${folderRows}</div>` : ''}
        ${memoCards ? `<div class="sub-block">${memoHeaderHtml}<div class="memo-grid">${memoCards}</div></div>` : ''}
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
        const itemDueDate = String((item && (item.dueDate || item.due_date || item.deadline)) || '').trim();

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
                        <input id="inline-date-${itemId}" type="date" value="${escapeHtml(itemDueDate)}" />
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
    if (typeof bindInlineItemEvents === 'function') {
        bindInlineItemEvents(listEl);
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