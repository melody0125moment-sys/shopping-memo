// =========================================================
// 【役割】新規メモ／編集フォームの自動保存と写真プレビュー同期
// 【仕様】入力内容の下書き退避と、画像選択時のプレビュー表示・空枠表示を切り替える
// =========================================================
let directMemoAutoSaveTimer_ = null;
let isDirectMemoAutoSaving_ = false;

// 【機能】新規メモフォームの写真プレビュー画像有無に合わせて表示状態を同期する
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

// 【機能】新規メモドロワーが開いている場合のみドラフトの自動保存を発火する
function triggerDirectMemoAutoSave_() {
    const drawer = document.getElementById('direct-memo-drawer');
    if (!drawer || drawer.hidden || isDirectMemoDrawerOpen === false) return;
    saveDirectMemoDraft_();
}

// =========================================================
// 【役割】イベント登録（重複しないよう単一のリスナーで管理）
// 【仕様】画面内の各種ボタン・フォーム・委譲クリック・並び替えイベントをまとめて登録する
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
        saveDirectMemoBtn.addEventListener('click', async () => {
            clearTimeout(directMemoAutoSaveTimer_);
            isDirectMemoAutoSaving_ = false;
            await handleSaveDirectMemo(false);
        });
    }

    const closeDirectMemoBtn = document.getElementById('btn-close-direct-memo');
    if (closeDirectMemoBtn) {
        closeDirectMemoBtn.addEventListener('click', () => {
            if (typeof clearDirectMemoDraft_ === 'function') {
                clearDirectMemoDraft_();
            }
            resetDirectMemoForm();
            renderApp();
        });
    }

    // 新規メモ／編集フォームの下書き退避＆自動保存バインド
    ['dm-item-name', 'dm-priority', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-memo'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', saveDirectMemoDraft_);
        el.addEventListener('change', () => {
            saveDirectMemoDraft_();
            triggerDirectMemoAutoSave_();
        });
        el.addEventListener('blur', () => {
            saveDirectMemoDraft_();
            triggerDirectMemoAutoSave_();
        });
    });

    // タブ非表示やページ離脱時にも未保存の下書きを退避する
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            saveDirectMemoDraft_();
        }
    });
    window.addEventListener('pagehide', saveDirectMemoDraft_);

    // 直接メモ用ファイルの読み込み＆プレビュー反映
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

    // アイテム詳細フォーム用ファイルの読み込み＆プレビュー反映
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

    // クリップボード画像貼り付け（Ctrl+V / ペースト）でプレビュー反映
    const applyPastedImageFile_ = (file) => {
        if (!file || !String(file.type || '').startsWith('image/')) return false;

        const reader = new FileReader();
        reader.onload = ev => {
            const dataUrl = String((ev && ev.target && ev.target.result) || '');
            if (!dataUrl) return;

            // 1. 新規メモ／編集ドロワー（#direct-memo-drawer）が開いている場合
            const dmDrawer = document.getElementById('direct-memo-drawer');
            const isDmOpen =
                (typeof isDirectMemoDrawerOpen !== 'undefined' && isDirectMemoDrawerOpen) ||
                (dmDrawer && !dmDrawer.hidden);

            if (isDmOpen) {
                if (typeof directMemoPhotoBase64 !== 'undefined') {
                    directMemoPhotoBase64 = dataUrl;
                }
                const wrap = document.getElementById('dm-photo-preview-wrap');
                const img = document.getElementById('dm-photo-preview-img');
                if (img) img.src = dataUrl;
                if (wrap) wrap.hidden = false;
                if (typeof syncDirectMemoPhotoState_ === 'function') {
                    syncDirectMemoPhotoState_();
                }
                if (typeof saveDirectMemoDraft_ === 'function') {
                    saveDirectMemoDraft_();
                }
                if (typeof showToast === 'function') {
                    showToast('画像を貼り付けました');
                }
                return;
            }

            // 2. アイテム詳細フォーム（#item-form-drawer）が開いている場合
            const itemDrawer = document.getElementById('item-form-drawer');
            const isItemFormVisible =
                (typeof isItemFormOpen !== 'undefined' && isItemFormOpen) ||
                (itemDrawer && !itemDrawer.hidden);

            if (isItemFormVisible) {
                if (typeof pendingPhotoBase64 !== 'undefined') {
                    pendingPhotoBase64 = dataUrl;
                }
                const wrap = document.getElementById('photo-preview-wrap');
                const img = document.getElementById('photo-preview-img');
                if (img) img.src = dataUrl;
                if (wrap) wrap.hidden = false;
                if (typeof showToast === 'function') {
                    showToast('画像を貼り付けました');
                }
            }
        };
        reader.readAsDataURL(file);
        return true;
    };

    document.addEventListener('paste', event => {
        const clipboardData = event.clipboardData || window.clipboardData;
        const items = clipboardData && clipboardData.items ? Array.from(clipboardData.items) : [];
        const imageItem = items.find(it => it && it.kind === 'file' && String(it.type || '').startsWith('image/'));
        if (!imageItem) return;

        const file = imageItem.getAsFile();
        if (!file) return;

        if (applyPastedImageFile_(file)) {
            event.preventDefault();
        }
    });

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

    // 共有URLコピーボタン
    const copyShareBtn = document.getElementById('btn-copy-share');
    if (copyShareBtn) {
        copyShareBtn.addEventListener('click', copyShareUrl);
    }

    // 画面全体のクリックイベント委譲（ドロワー開閉・画面遷移・削除・共有・検索結果）
    document.addEventListener('click', async e => {
        // ヘッダーの「Shopping memo」を押したらフォルダ一覧へ戻る
        if (e.target.closest('.app-header .brand')) {
            if (typeof closeFolderShareBox_ === 'function') {
                closeFolderShareBox_();
            }
            const leavingFolderId = typeof currentFolderId !== 'undefined' ? currentFolderId : '';
            if (typeof selectFolder === 'function') {
                selectFolder('');
            } else if (typeof currentFolderId !== 'undefined') {
                currentFolderId = '';
            }
            if (typeof currentMemoId !== 'undefined') {
                currentMemoId = '';
            }
            if (typeof isSubfolderDrawerOpen !== 'undefined') {
                isSubfolderDrawerOpen = false;
            }
            if (typeof isDirectMemoDrawerOpen !== 'undefined') {
                isDirectMemoDrawerOpen = false;
            }
            if (typeof resetItemFormState === 'function') {
                resetItemFormState();
            }
            if (leavingFolderId && typeof releaseFolderUnlock_ === 'function') {
                releaseFolderUnlock_(leavingFolderId);
            }
            if (typeof renderApp === 'function') {
                renderApp();
            }
            return;
        }

        // 新規メモ写真アップロードボタン
        const selectPhotoBtn = e.target.closest('#btn-dm-select-photo');
        if (selectPhotoBtn) {
            const fileInput = document.getElementById('dm-photo-file');
            if (fileInput) fileInput.click();
            return;
        }

        // 共有ビュー内のモード切替・フォルダ・メモ選択
        const modeBtn = e.target.closest('[data-shared-mode]');
        if (modeBtn) {
            sharedFolderViewState_.mode = modeBtn.dataset.sharedMode === 'detail' ? 'detail' : 'list';
            renderSharedFolderExplorer_();
            return;
        }

        const folderFilterBtn = e.target.closest('[data-shared-folder]');
        if (folderFilterBtn) {
            sharedFolderViewState_.selectedFolderId = folderFilterBtn.dataset.sharedFolder || '';
            sharedFolderViewState_.selectedMemoId = '';
            renderSharedFolderExplorer_();
            return;
        }

        const openMemoCard = e.target.closest('[data-shared-open-memo]');
        if (openMemoCard) {
            sharedFolderViewState_.selectedMemoId = openMemoCard.dataset.sharedOpenMemo || '';
            sharedFolderViewState_.mode = 'detail';
            renderSharedFolderExplorer_();
            return;
        }

        const selectMemoBtn = e.target.closest('[data-shared-select-memo]');
        if (selectMemoBtn) {
            sharedFolderViewState_.selectedMemoId = selectMemoBtn.dataset.sharedSelectMemo || '';
            sharedFolderViewState_.mode = 'detail';
            renderSharedFolderExplorer_();
            return;
        }

        // フォルダ共有モーダルを閉じる
        if (e.target.closest('#btn-close-folder-share-modal')) {
            closeFolderShareModal_();
            return;
        }

        const shareModal = document.getElementById('folder-share-modal');
        if (shareModal && !shareModal.hidden && e.target === shareModal) {
            closeFolderShareModal_();
            return;
        }

        // フォルダ共有モーダル内コピー
        const modalCopyBtn = e.target.closest('#btn-copy-folder-share-modal');
        if (modalCopyBtn) {
            const input = document.getElementById('folder-share-modal-url-input');
            const ok = await copyShareText_(input ? input.value : '', input);
            showToast(ok ? 'コピーしました' : 'コピーに失敗しました');
            return;
        }

        // フォルダ共有ボックス内コピー
        const boxCopyBtn = e.target.closest('#btn-copy-folder-share');
        if (boxCopyBtn) {
            const input = document.getElementById('folder-share-url-input');
            const ok = await copyShareText_(input ? input.value : '', input);
            showToast(ok ? 'コピーしました' : 'コピーに失敗しました');
            return;
        }

        // 検索結果クリック（フォルダ・メモ）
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

        // サブフォルダ作成ドロワー開閉（最大階層チェック付き）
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

        // 直接メモ作成ドロワー開閉＆入力欄初期化・下書き復元
        if (e.target.closest('#btn-toggle-direct-memo-drawer')) {
            editingMemoId = '';
            isDirectMemoDrawerOpen = !isDirectMemoDrawerOpen;
            if (isDirectMemoDrawerOpen) {
                isSubfolderDrawerOpen = false;
            }
            renderApp();

            if (isDirectMemoDrawerOpen) {
                if (typeof clearDirectMemoDraft_ === 'function') {
                    clearDirectMemoDraft_();
                }
                directMemoPhotoBase64 = '';
                ['dm-item-name', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.value = '';
                });
                const prio = document.getElementById('dm-priority');
                if (prio) prio.value = '中';
                const previewWrap = document.getElementById('dm-photo-preview-wrap');
                if (previewWrap) previewWrap.hidden = true;
                const previewImg = document.getElementById('dm-photo-preview-img');
                if (previewImg) previewImg.removeAttribute('src');
                if (typeof syncDirectMemoPhotoState_ === 'function') {
                    syncDirectMemoPhotoState_();
                }

                if (typeof restoreDirectMemoDraft_ === 'function') {
                    restoreDirectMemoDraft_();
                }
            }
            return;
        }

        // 直接メモ作成ドロワーを閉じる
        if (e.target.closest('#btn-close-direct-memo')) {
            if (typeof clearDirectMemoDraft_ === 'function') {
                clearDirectMemoDraft_();
            }
            if (typeof resetDirectMemoForm === 'function') {
                resetDirectMemoForm();
            } else {
                isDirectMemoDrawerOpen = false;
                editingMemoId = '';
            }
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

        // フォルダ中身画面の「共有」ボタン（トグル開閉）
        if (e.target.closest('#btn-share-current-folder')) {
            const targetFolderId =
                currentFolderId ||
                ((APP_DATA.memos || []).find(m => m.memoId === currentMemoId) || {}).folderId ||
                '';
            if (targetFolderId) {
                await handleToggleFolderShare(targetFolderId, { useModal: false });
            }
            return;
        }

        // フォルダ一覧行の共有アイコン押下（モーダル表示）
        const shareFolderRowBtn = e.target.closest('.js-share-folder');
        if (shareFolderRowBtn) {
            e.preventDefault();
            e.stopPropagation();
            const folderId = shareFolderRowBtn.getAttribute('data-folder-id');
            if (folderId) {
                await handleToggleFolderShare(folderId, { useModal: true });
            }
            return;
        }

        // フォルダ中身画面から親フォルダ／一覧へ戻るボタン（離脱時にロック解除状態を解放）
        if (e.target.closest('#btn-back-to-folders')) {
            closeFolderShareBox_();
            const leavingFolderId = currentFolderId;
            const cur = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
            selectFolder(cur ? (cur.parentId || '') : '');
            releaseFolderUnlock_(leavingFolderId);
            renderApp();
            return;
        }

        // メモ詳細画面からフォルダ中身画面へ戻るボタン
        if (e.target.closest('#btn-back-to-contents')) {
            currentMemoId = '';
            resetItemFormState();
            renderApp();
            return;
        }

        // パンくずクリック（移動先と異なるフォルダを離れる場合はロック解除状態を解放）
        const crumbBtn = e.target.closest('#breadcrumb [data-folder-id]');
        if (crumbBtn) {
            closeFolderShareBox_();
            const leavingFolderId = currentFolderId;
            const targetFolderId = crumbBtn.getAttribute('data-folder-id') || '';
            selectFolder(targetFolderId);
            if (leavingFolderId && leavingFolderId !== targetFolderId) {
                releaseFolderUnlock_(leavingFolderId);
            }
            renderApp();
            return;
        }

        // フォルダ名編集ボタン
        const renameFolderBtn = e.target.closest('.js-rename-folder');
        if (renameFolderBtn) {
            e.stopPropagation();
            const targetId = renameFolderBtn.getAttribute('data-folder-id') || currentFolderId;
            if (targetId) await handleRenameFolder(targetId, renameFolderBtn);
            return;
        }

        // メモ名編集ボタン
        const renameMemoBtn = e.target.closest('.js-rename-memo');
        if (renameMemoBtn) {
            e.stopPropagation();
            const targetMemoId = renameMemoBtn.getAttribute('data-memo-id');
            if (targetMemoId) handleRenameMemo(targetMemoId);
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
            if (folderRow.classList.contains('is-inline-renaming') || folderRow.querySelector('.inline-rename-input')) {
                return;
            }
            closeFolderShareBox_();
            selectFolder(folderRow.getAttribute('data-folder-id'));
            return;
        }
        const memoRow = e.target.closest('[data-memo-id]');
        if (memoRow) {
            if (typeof ORG_STATE_ !== 'undefined' && ORG_STATE_.memoSelectMode) {
                const mId = memoRow.getAttribute('data-memo-id');
                if (mId && typeof toggleOrgMemoSelection_ === 'function') {
                    toggleOrgMemoSelection_(mId);
                    const chk = memoRow.querySelector('.js-org-memo-checkbox');
                    if (chk) chk.checked = ORG_STATE_.selectedMemoIds.has(String(mId));
                }
                return;
            }
            closeFolderShareBox_();
            selectMemo(memoRow.getAttribute('data-memo-id'));
        }
    });

    // 【機能】フォルダ・サブフォルダ一覧の長押し並び替えイベント登録（js/folder-list.js に委譲）
    if (typeof bindFolderLongPressSort === 'function') {
        bindFolderLongPressSort();
    }

    // Escapeキーで共有モーダルを閉じる
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeFolderShareModal_();
        }
    });

    // 変更イベント（並び順・メモチェック・購入済みチェック）
    document.addEventListener('change', async e => {
        // メモ一覧の並び順変更時、再描画して反映する
        const sortSelect = e.target.closest('#memo-sort-select');
        if (sortSelect) {
            memoSortOrder_ = sortSelect.value || 'default';
            renderApp();
            return;
        }

        // メモ一覧カードのチェックボックス変更時、紐づくアイテムの購入済み状態を保存・反映する
        const memoChk = e.target.closest('.js-toggle-memo-check');
        if (memoChk) {
            const memoId = String(memoChk.getAttribute('data-memo-id') || '');
            const isBought = Boolean(memoChk.checked);
            const targetItems = (APP_DATA.items || []).filter(it => String(it.memoId) === memoId);

            if (!targetItems.length) {
                showToast('このメモにはアイテムがありません');
                memoChk.checked = !isBought;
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
                targetItems.forEach(it => {
                    it.isBought = isBought;
                });
                renderApp();
            } catch (err) {
                memoChk.checked = !isBought;
                showToast('エラー: ' + err.message);
            }
            return;
        }

        // メモ詳細カードの「購入済み」チェックボックス変更時、購入済み状態を保存・反映する
        const boughtChk = e.target.closest('.js-toggle-bought');
        if (!boughtChk) return;

        const itemId = String(boughtChk.getAttribute('data-item-id') || '');
        if (!itemId) return;

        const isBought = Boolean(boughtChk.checked);
        const targetItem = (APP_DATA.items || []).find(it => String(it.itemId) === itemId);
        const prevBought = targetItem ? Boolean(targetItem.isBought) : !isBought;

        try {
            showToast('更新中…');
            const res = await apiPost('toggleItemBought', { itemId, isBought });
            if (res) {
                applyAppDataResponse(res);
            }
            if (targetItem) {
                targetItem.isBought = isBought;
            }
            renderApp();
            renderSearchResults();
            showToast('保存しました');
        } catch (err) {
            boughtChk.checked = prevBought;
            if (targetItem) {
                targetItem.isBought = prevBought;
            }
            showToast('エラー: ' + err.message);
        }
    });
}

// =========================================================
// 【役割】画面に戻ってきたときの再取得
// 【仕様】タブ・アプリへ戻ったときに最新データを取得して再描画する。
//         編集中・入力中・並び替え中・名前変更中は後回しにし、
//         共有モードでは通常取得をしない。
// =========================================================
let isRefreshingAppData_ = false;
let lastRefreshAttemptAt_ = 0;
let refreshRetryTimer_ = null;
const REFRESH_MIN_INTERVAL_MS_ = 3000;

function isSharedMode_() {
    const params = new URLSearchParams(window.location.search);
    return Boolean((params.get('share') || '').trim() || (params.get('folderShare') || '').trim());
}

function isBusyEditing_() {
    if (document.querySelector('.inline-rename-input')) return true;
    if (isDirectMemoDrawerOpen || isItemFormOpen || isFolderFormOpen ||
        isSubfolderDrawerOpen || isFolderPasscodeDrawerOpen || isPasscodeDrawerOpen) return true;
    if (document.body.classList.contains('is-folder-reordering')) return true;
    if (document.querySelector('.org-dragging-memo, .is-longpress-sorting')) return true;
    const orgModal = document.getElementById('org-organize-modal');
    if (orgModal && !orgModal.hidden) return true;
    const deleteModal = document.getElementById('confirm-delete-modal');
    if (deleteModal && !deleteModal.hidden) return true;
    const el = document.activeElement;
    // 検索欄と読み取り専用欄は再描画で入力が消えないため、編集中として扱わない
    if (el && el !== document.body && el.id !== 'search-all-input' && !el.readOnly) {
        if (el.isContentEditable) return true;
        const tag = el.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (tag === 'INPUT' && !['checkbox', 'radio', 'file', 'button', 'submit'].includes(el.type)) return true;
    }
    return false;
}

function scheduleRefreshRetry_(delayMs = 1500) {
    if (refreshRetryTimer_) return;
    refreshRetryTimer_ = setTimeout(() => {
        refreshRetryTimer_ = null;
        if (document.visibilityState !== 'visible') return;
        // 古い取得結果を後から適用すると、その間に保存した分を上書きするため、
        // 後回しにした場合は必ず取り直す
        refreshAppDataOnReturn_();
    }, delayMs);
}

async function refreshAppDataOnReturn_() {
    if (isSharedMode_()) return;
    if (document.visibilityState !== 'visible') return;
    if (typeof getGasUrl === 'function' && !getGasUrl()) return;
    // 取得中・最小間隔内でも捨てずに後で取り直す。
    // 捨てると、送信直後に戻ってきた場合などに古い表示のままになる
    if (isRefreshingAppData_) {
        scheduleRefreshRetry_();
        return;
    }
    const elapsedMs = Date.now() - lastRefreshAttemptAt_;
    if (elapsedMs < REFRESH_MIN_INTERVAL_MS_) {
        scheduleRefreshRetry_(REFRESH_MIN_INTERVAL_MS_ - elapsedMs + 100);
        return;
    }
    if (isBusyEditing_()) {
        scheduleRefreshRetry_();
        return;
    }
    isRefreshingAppData_ = true;
    lastRefreshAttemptAt_ = Date.now();
    try {
        const data = await apiGet();
        if (isBusyEditing_()) {
            scheduleRefreshRetry_();
        } else {
            applyAppDataResponse(data);
            renderApp();
        }
    } catch (_) {
        // 戻ってきたときの再取得失敗は表示を邪魔しないよう黙って次回に任せる
    } finally {
        isRefreshingAppData_ = false;
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        refreshAppDataOnReturn_();
    }
});
window.addEventListener('pageshow', () => {
    refreshAppDataOnReturn_();
});

// =========================================================
// 【役割】初期起動処理（イベント登録・キャッシュ即時描画・GAS最新同期）
// 【仕様】URLパラメータに応じて共有モードまたは通常モードを初期化し、GASから最新データを取得する
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    syncDirectMemoPhotoState_();
    clearActiveMemoTitle_();
    closeFolderShareBox_();
    closeFolderShareModal_();

    const params = new URLSearchParams(window.location.search);
    const shareToken = (params.get('share') || '').trim();
    const itemIdParam = (params.get('item') || '').trim();
    const folderShareToken = (params.get('folderShare') || '').trim();

    // 1. フォルダ共有モード
    if (folderShareToken) {
        setSharedViewMode(true);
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
                applyAppDataResponse(res);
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
        } catch (_) {
            sharedFolderViewState_.payload = { found: false, isFolderShare: true, folder: null, subfolders: [], memos: [], items: [] };
            renderSharedFolderExplorer_();
        }
        return;
    }

    // 2. メモ・アイテム共有モード
    if (shareToken) {
        const cachedShared = loadCachedSharedData(shareToken, itemIdParam);
        if (cachedShared) {
            renderSharedView(cachedShared);
            return;
        }

        setSharedViewMode(true);
        const titleEl = document.getElementById('shared-title');
        const itemsEl = document.getElementById('shared-items');
        if (titleEl) titleEl.textContent = '共有データを読み込み中…';
        if (itemsEl) itemsEl.innerHTML = `<div class="empty">読み込み中…</div>`;
    } else {
        // 通常モード：ローカルキャッシュがあれば即時描画し、なければ読み込み中を表示してから最新データを同期する
        const cached = loadCachedAppData();
        if (cached) {
            APP_DATA = cached;
            renderApp();
        } else {
            renderApp();
            const folderListEl = document.getElementById('folder-list');
            if (folderListEl) {
                folderListEl.innerHTML = `<div class="empty">読み込み中…</div>`;
            }
        }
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
            isRefreshingAppData_ = true;
            lastRefreshAttemptAt_ = Date.now();
            const data = await apiGet();
            isRefreshingAppData_ = false;
            applyAppDataResponse(data);
            if (document.querySelector('.inline-rename-input')) {
                window.pendingRenderAfterRename_ = true;
            } else {
                renderApp();
            }
        }
    } catch (err) {
        isRefreshingAppData_ = false;
        if (shareToken) {
            renderSharedView({ found: false });
        } else {
            showToast('読み込みエラー: ' + err.message);
        }
    }
});