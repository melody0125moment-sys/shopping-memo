// =========================================================
// 【役割】画面全体の描画（ビュー切り替え・ドロワー表示・一覧出力）
// 【仕様】
//   - 現在の状態（currentMemoId / currentFolderId）に応じて表示ビューを切り替える
//   - ルートフォルダおよびサブフォルダ一覧は、js/folder-list.js の並び順と行生成を利用する
//   - スマホ幅（max-width: 780px）では「登録順」などの並び順セレクトを小さく表示する
// =========================================================

// 【機能】スマホ表示（max-width: 780px）のときだけ「。」の直後に改行を差し込む
function formatMobileSentenceBreaksHtml_(text) {
    const escaped = escapeHtml(String(text || ''));
    return escaped.replace(/。/g, '。<span class="sp-sentence-br"></span>');
}

// 【機能】メモ詳細画面の見出しテキストをクリアする
function clearActiveMemoTitle_() {
    const titleEl = document.getElementById('active-memo-title');
    if (titleEl) {
        titleEl.textContent = '';
    }
}

// 【機能】現在の画面状態に合わせて各ビューの表示／非表示と描画を実行する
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

// =========================================================
// 【役割】階層パンくずリストの描画
// 【仕様】ルート一覧・祖先フォルダ・選択中メモまでの階層リンクを組み立てる
// =========================================================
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

// =========================================================
// 【役割】ルートフォルダ一覧画面と追加ドロワーの描画
// 【仕様】
//   - 追加ドロワーの開閉状態を反映する
//   - js/folder-list.js のカスタム並び順と並び替え案内文・行HTMLを適用する
//   - folder-list.js 未読み込み時でも最低限の行描画でフォールバックする
// =========================================================
function renderRootFolderView() {
    // ルートフォルダ追加ドロワーの表示・非表示を同期する
    const drawer = document.getElementById('root-folder-drawer');
    if (drawer) {
        drawer.hidden = !isFolderFormOpen;
    }

    const listEl = document.getElementById('folder-list');
    if (!listEl) return;

    // カスタム並び順を反映したルートフォルダ一覧を取得（未定義時は元の配列順を使用）
    const rootFolders = typeof getOrderedFoldersByParent_ === 'function'
        ? getOrderedFoldersByParent_('')
        : (APP_DATA.folders || []).filter(f => !f.parentId);

    // フォルダが0件のときは案内メッセージを表示して終了
    if (!rootFolders.length) {
        listEl.innerHTML = `<div class="empty">${formatMobileSentenceBreaksHtml_('フォルダがまだありません。「フォルダを追加する」から作ってみよう。')}</div>`;
        return;
    }

    // 「フォルダ一覧」見出し下に表示する小さな並び替え案内文
    const hintHtml = typeof renderFolderReorderHintHtml_ === 'function'
        ? renderFolderReorderHintHtml_()
        : '';

    // 長押し並び替え用属性付きのフォルダ行HTMLを生成して一覧に反映する
    const rowsHtml = rootFolders.map(folder => {
        if (typeof renderSortableFolderRowHtml_ === 'function') {
            return renderSortableFolderRowHtml_(folder, '');
        }
        const hasPass = Boolean(String(folder.passcode || '').trim());
        const moveBtnHtml = typeof renderOrgFolderMoveButtonHtml_ === 'function'
            ? renderOrgFolderMoveButtonHtml_(folder.folderId)
            : '';
        return `
            <div class="flat-row" data-folder-id="${escapeHtml(folder.folderId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(folder.name)}</span>
                </div>
                <div class="flat-row-meta">
                    ${hasPass ? `<i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>` : ''}
                    ${moveBtnHtml}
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

    listEl.innerHTML = hintHtml + rowsHtml;
}

// =========================================================
// 【役割】選択中フォルダの中身画面・ドロワー・サブフォルダ/メモ一覧の描画
// 【仕様】
//   - パスコード設定済みフォルダは見出し横に鍵マークを表示する
//   - ロック状態やドロワー開閉状態に応じてボタン・一覧の表示を切り替える
//   - サブフォルダ一覧はカスタム並び順と長押し並び替え行生成に対応する
//   - メモ見出し横の並び順（「登録順」など）はスマホ幅で小さく表示する
// =========================================================
function renderFolderContentsView() {
    const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!folder) {
        currentFolderId = '';
        renderApp();
        return;
    }

    // パスコードが設定されているフォルダはタイトル横に鍵マークを表示する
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

    // 【機能】共有ボックスが開いている間だけ「閉じる」表示に切り替え、閉じられたら「共有」に戻す
    const toggleShareBtn = document.getElementById('btn-share-current-folder');
    const folderShareBox = document.getElementById('folder-share-box');
    const isFolderShareBoxOpen = Boolean(
        folderShareBox &&
        !folderShareBox.hidden &&
        folderShareBox.style.display !== 'none'
    );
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

    // 【機能】サブフォルダ一覧はカスタム並び順と長押し並び替え案内・行HTMLを適用する
    const childFolders = typeof getOrderedFoldersByParent_ === 'function'
        ? getOrderedFoldersByParent_(folder.folderId)
        : (APP_DATA.folders || []).filter(f => (f.parentId || '') === folder.folderId);

    const childMemos = getSortedMemos_(
        (APP_DATA.memos || []).filter(m => (m.folderId || '') === folder.folderId)
    );

    // サブフォルダ見出し下に表示する小さな並び替え案内文（「フォルダ一覧」と同じ文言）
    const subFolderReorderHintHtml = typeof renderFolderReorderHintHtml_ === 'function'
        ? renderFolderReorderHintHtml_()
        : `<div class="folder-reorder-hint">長押しで並び替えを変更できます</div>`;

    const folderRows = childFolders.map(sub => {
        if (typeof renderSortableFolderRowHtml_ === 'function') {
            return renderSortableFolderRowHtml_(sub, folder.folderId);
        }
        const moveBtnHtml = typeof renderOrgFolderMoveButtonHtml_ === 'function'
            ? renderOrgFolderMoveButtonHtml_(sub.folderId)
            : '';
        return `
            <div class="flat-row" data-folder-id="${escapeHtml(sub.folderId)}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(sub.name)}</span>
                </div>
                <div class="flat-row-meta">
                    ${sub.passcode ? `<i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>` : ''}
                    ${moveBtnHtml}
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
        `;
    }).join('');

    const memoCards = renderMemoCardsHtml_(childMemos);

    if (!folderRows && !memoCards) {
        listEl.innerHTML = `<div class="empty">${formatMobileSentenceBreaksHtml_('まだ中身がありません。「フォルダ作成」または「メモ作成」から追加しよう。')}</div>`;
        return;
    }

   // メモ見出し横の並び順（「登録順」など）をスマホ幅で小さく、縦幅は少し広げて押しやすくする
    const memoHeaderHtml = `
        <style>
            @media screen and (max-width: 780px) {
                .memo-section-header .memo-sort-label {
                    font-size: 11px !important;
                }
                .memo-section-header .memo-sort-select {
                    font-size: 12px !important;
                    min-height: 34px !important;
                    padding: 6px 8px !important;
                }
            }
        </style>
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

    const orgMemoToolbarHtml = typeof renderOrgMemoToolbarHtml_ === 'function'
        ? renderOrgMemoToolbarHtml_()
        : '';

    listEl.innerHTML = `
        ${folderRows ? `<div class="sub-block"><div class="sub-block-label">サブフォルダ</div>${subFolderReorderHintHtml}${folderRows}</div>` : ''}
        ${memoCards ? `<div class="sub-block">${memoHeaderHtml}${orgMemoToolbarHtml}<div class="memo-grid">${memoCards}</div></div>` : ''}
    `;
}

// =========================================================
// 【役割】検索対象データのロック状態判定ヘルパー群
// 【仕様】ロック中フォルダ配下やロック中メモ・アイテムを検索結果から除外するために利用する
// =========================================================

// 【機能】指定フォルダがロック中か判定する（解除済み・パスコードなしなら false）
function isFolderLockedForSearch_(folder) {
    if (!folder) return false;
    if (typeof isFolderLocked === 'function') {
        return Boolean(isFolderLocked(folder));
    }
    const hasPass = Boolean(String(folder.passcode || '').trim() || folder.hasPasscode);
    if (!hasPass) return false;
    if (typeof unlockedFolderIds !== 'undefined' && unlockedFolderIds && typeof unlockedFolderIds.has === 'function') {
        return !unlockedFolderIds.has(folder.folderId);
    }
    return true;
}

// 【機能】指定フォルダの親・祖先にロック中フォルダがあるか判定する
function hasLockedAncestorFolder_(folderId, visited = new Set()) {
    let curId = String(folderId || '');
    while (curId && !visited.has(curId)) {
        visited.add(curId);
        const parent = (APP_DATA.folders || []).find(f => f.folderId === curId);
        if (!parent) break;
        if (isFolderLockedForSearch_(parent)) {
            return true;
        }
        curId = String(parent.parentId || '');
    }
    return false;
}

// 【機能】指定メモがロック中か判定する
function isMemoLockedForSearch_(memo) {
    if (!memo) return false;
    if (typeof isMemoLocked === 'function') {
        return Boolean(isMemoLocked(memo));
    }
    const hasPass = Boolean(String(memo.passcode || '').trim() || memo.hasPasscode);
    if (!hasPass) return false;
    if (typeof unlockedMemoIds !== 'undefined' && unlockedMemoIds && typeof unlockedMemoIds.has === 'function') {
        return !unlockedMemoIds.has(memo.memoId);
    }
    return true;
}

// =========================================================
// 【役割】検索結果の描画
// 【仕様】入力文字列に部分一致するフォルダ・メモ・アイテムを抽出して一覧表示する
//   - ロック中のフォルダ自体は表示可、その配下は除外
//   - ロック中のメモおよびその中のアイテムは除外
// =========================================================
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

    // フォルダ名はロック中でも出してOK。ただし親祖先にロック中フォルダがある配下は除外
    const matchedFolders = (APP_DATA.folders || []).filter(f =>
        String(f.name || '').toLowerCase().includes(q) &&
        !hasLockedAncestorFolder_(f.parentId)
    );

    // ロック中のメモ、またはロック中フォルダ配下のメモは除外
    const matchedMemos = (APP_DATA.memos || []).filter(m => {
        const isMatch =
            String(m.title || '').toLowerCase().includes(q) || String(m.note || '').toLowerCase().includes(q);
        if (!isMatch) return false;
        if (isMemoLockedForSearch_(m)) return false;
        if (m.folderId && hasLockedAncestorFolder_(m.folderId)) return false;
        return true;
    });

    // 親メモがロック中、または親メモの所属フォルダがロック中のアイテムは除外
    const matchedItems = (APP_DATA.items || []).filter(it => {
        const isMatch =
            String(it.name || '').toLowerCase().includes(q) ||
            String(it.buyPlace || '').toLowerCase().includes(q) ||
            String(it.memo || '').toLowerCase().includes(q);
        if (!isMatch) return false;

        const parentMemo = (APP_DATA.memos || []).find(m => m.memoId === it.memoId);
        if (!parentMemo) return false;
        if (isMemoLockedForSearch_(parentMemo)) return false;
        if (parentMemo.folderId && hasLockedAncestorFolder_(parentMemo.folderId)) return false;
        return true;
    });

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
    listEl.innerHTML = rows.length ? rows.join('') : `<div class="empty">${formatMobileSentenceBreaksHtml_('一致する項目が見つかりませんでした。')}</div>`;
}

// 【機能】検索欄に文字が入っているときは虫眼鏡アイコンを隠し、空のときは戻す
function syncSearchIconVisibility_() {
  const input = document.getElementById('search-all-input');
  const icon = document.querySelector('.search-box .search-icon');
  if (!input || !icon) return;
  const hasValue = String(input.value || '').trim().length > 0;
  icon.style.display = hasValue ? 'none' : '';
}

document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('search-all-input');
  if (input) {
    ['input', 'change', 'keyup', 'blur'].forEach(evName => {
      input.addEventListener(evName, syncSearchIconVisibility_);
    });
  }
  const clearBtn = document.getElementById('btn-clear-search');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      setTimeout(syncSearchIconVisibility_, 0);
    });
  }
  syncSearchIconVisibility_();
});