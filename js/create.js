let directMemoCreatedMemoId_ = '';
let directMemoCreatedItemId_ = '';
let directMemoDraftSuppressedUntil_ = 0;

// =========================================================
// 【役割】新規作成処理（フォルダ・メモ・アイテム）とフォーム初期化
// =========================================================
function resetDirectMemoForm() {
    editingMemoId = '';
    isDirectMemoDrawerOpen = false;
    directMemoPhotoBase64 = '';
    directMemoCreatedMemoId_ = '';
    directMemoCreatedItemId_ = '';
    clearDirectMemoDraft_();

    const ids = ['dm-item-name', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    const prio = document.getElementById('dm-priority');
    if (prio) prio.value = '中';

    const wrap = document.getElementById('dm-photo-preview-wrap');
    if (wrap) wrap.hidden = true;

    const img = document.getElementById('dm-photo-preview-img');
    if (img) img.removeAttribute('src');

    if (typeof syncDirectMemoPhotoState_ === 'function') {
        syncDirectMemoPhotoState_();
    }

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
async function handleSaveDirectMemo(isAutoSave = false) {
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
        showToast(isAutoSave ? '自動保存中…' : 'メモを登録中…');

        let targetMemoId = directMemoCreatedMemoId_;
        if (!targetMemoId) {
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

            targetMemoId =
                (memoRes && memoRes.createdMemoId) ||
                (createdMemo && createdMemo.memoId) ||
                '';

            if (targetMemoId) {
                directMemoCreatedMemoId_ = targetMemoId;
            }
        }

        if (targetMemoId) {
            const itemPayload = {
                memoId: targetMemoId,
                itemName,
                priority,
                buyPlace,
                dueDate,
                productUrl,
                newPhotoBase64: directMemoPhotoBase64 || '',
                memo: memoText,
                ownerId: APP_OWNER_ID
            };
            if (directMemoCreatedItemId_) {
                itemPayload.itemId = directMemoCreatedItemId_;
            }

            // 先に手元の表示用データへ反映して一覧の体感を早める
            if (Array.isArray(APP_DATA.items)) {
                const tempId = directMemoCreatedItemId_ || ('temp_' + Date.now());
                const existingIdx = APP_DATA.items.findIndex(it => String(it.itemId) === String(tempId));
                const optimisticItem = {
                    ...(existingIdx >= 0 ? APP_DATA.items[existingIdx] : {}),
                    itemId: tempId,
                    memoId: targetMemoId,
                    itemName,
                    name: itemName,
                    priority,
                    buyPlace,
                    dueDate,
                    productUrl,
                    memo: memoText,
                    ...(directMemoPhotoBase64 ? { imageUrl: directMemoPhotoBase64 } : {})
                };
                if (existingIdx >= 0) {
                    APP_DATA.items[existingIdx] = optimisticItem;
                } else {
                    APP_DATA.items.push(optimisticItem);
                }
                if (typeof saveCachedAppData === 'function') {
                    saveCachedAppData(APP_DATA);
                }
                renderApp();
            }

            const itemRes = await apiPost('saveShoppingItem', itemPayload);
            applyAppDataResponse(itemRes);

            if (!directMemoCreatedItemId_) {
                const savedItem =
                    (itemRes && itemRes.item) ||
                    (itemRes && itemRes.createdItemId && { itemId: itemRes.createdItemId }) ||
                    (APP_DATA.items || []).slice().reverse().find(it => String(it.memoId) === String(targetMemoId) && it.itemName === itemName);
                if (savedItem && savedItem.itemId) {
                    directMemoCreatedItemId_ = savedItem.itemId;
                }
            }
        }

        if (!isAutoSave) {
            resetDirectMemoForm();
            renderApp();
            renderSearchResults();
            showToast('メモを登録しました');
        } else {
            // 自動保存完了後は localStorage の下書きだけ消す（入力中のフォーム欄はそのまま残す）
            clearDirectMemoDraft_();
            renderSearchResults();
            showToast('自動保存しました');
        }
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

const DIRECT_MEMO_DRAFT_KEY = 'direct_memo_draft_v1';

function saveDirectMemoDraft_() {
    if (Date.now() < directMemoDraftSuppressedUntil_) return;
    if (!isDirectMemoDrawerOpen) return;

    const drawer = document.getElementById('direct-memo-drawer');
    if (!drawer || drawer.hidden) return;

    const draft = {
        folderId: currentFolderId || '',
        itemName: ((document.getElementById('dm-item-name') || {}).value || '').trim(),
        priority: (document.getElementById('dm-priority') || {}).value || '中',
        buyPlace: ((document.getElementById('dm-buy-place') || {}).value || '').trim(),
        dueDate: ((document.getElementById('dm-due-date') || {}).value || '').trim(),
        productUrl: ((document.getElementById('dm-product-url') || {}).value || '').trim(),
        memoText: ((document.getElementById('dm-memo') || {}).value || '').trim(),
        photoBase64: directMemoPhotoBase64 || ''
    };

    const hasAnyInput = draft.itemName || draft.buyPlace || draft.dueDate || draft.productUrl || draft.memoText || draft.photoBase64;
    try {
        if (hasAnyInput) {
            localStorage.setItem(DIRECT_MEMO_DRAFT_KEY, JSON.stringify(draft));
        } else {
            localStorage.removeItem(DIRECT_MEMO_DRAFT_KEY);
        }
    } catch (_) {}
}

function clearDirectMemoDraft_() {
    directMemoDraftSuppressedUntil_ = Date.now() + 800;
    try {
        localStorage.removeItem(DIRECT_MEMO_DRAFT_KEY);
    } catch (_) {}
}

function restoreDirectMemoDraft_() {
    try {
        const raw = localStorage.getItem(DIRECT_MEMO_DRAFT_KEY);
        if (!raw) return false;
        const draft = JSON.parse(raw);
        if (!draft) return false;

        // 復元したら一度消して、古い下書きが何度も出てくるのを防ぐ
        clearDirectMemoDraft_();

        const setVal = (id, v) => {
            const el = document.getElementById(id);
            if (el && v !== undefined && v !== null) el.value = v;
        };

        setVal('dm-item-name', draft.itemName || '');
        setVal('dm-priority', draft.priority || '中');
        setVal('dm-buy-place', draft.buyPlace || '');
        setVal('dm-due-date', draft.dueDate || '');
        setVal('dm-product-url', draft.productUrl || '');
        setVal('dm-memo', draft.memoText || '');

        if (draft.photoBase64) {
            directMemoPhotoBase64 = draft.photoBase64;
            const wrap = document.getElementById('dm-photo-preview-wrap');
            const img = document.getElementById('dm-photo-preview-img');
            if (img) img.src = directMemoPhotoBase64;
            if (wrap) wrap.hidden = false;
        }
        if (typeof syncDirectMemoPhotoState_ === 'function') {
            syncDirectMemoPhotoState_();
        }
        return true;
    } catch (_) {
        return false;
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

        if (editingItemId) {
            payload.itemId = editingItemId;

            if (!pendingPhotoBase64) {
                const currentItem = (APP_DATA.items || []).find(it => it.itemId === editingItemId);
                if (currentItem && currentItem.imageUrl) {
                    payload.imageUrl = currentItem.imageUrl;
                }
            }
        }

        const res = await apiPost('saveShoppingItem', payload);
        applyAppDataResponse(res);
        resetItemFormState();
        renderApp();
        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}