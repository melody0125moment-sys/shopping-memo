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
        if (typeof renderMemoDetailView === 'function') {
            renderMemoDetailView();
        }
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

// 【役割】選択中フォルダの中身画面・ドロワー・サブフォルダ/メモ一覧の描画
function renderFolderContentsView() {
    const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!folder) {
        currentFolderId = '';
        renderApp();
        return;
    }

    const heading = document.getElementById('current-folder-heading');
    if (heading) {
        const hasFolderPasscode = Boolean(
            String(folder.passcode || '').trim() || folder.hasPasscode
        );
        heading.innerHTML = hasFolderPasscode
            ? `${escapeHtml(folder.name)} <i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>`
            : escapeHtml(folder.name);
    }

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
        'btn-remove-folder-passcode',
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

    // 【機能】フォルダのパスコード設定・変更・解除ボタンの表示は passcode.js に委譲する
    if (typeof syncFolderPasscodeControls_ === 'function') {
        syncFolderPasscodeControls_(folder, locked);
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

    const memoCards = renderMemoCardsHtml_(childMemos);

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
                    <option value="default" ${memoSortOrder_ === 'default' ? 'selected' : ''}>登録順</option>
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