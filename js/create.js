// =========================================================
// 【役割】新規作成処理（フォルダ・メモ・アイテム）とフォーム初期化
// =========================================================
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

        if (!isAutoSave) {
            resetDirectMemoForm();
            renderApp();
        } else {
            const clearIds = ['dm-item-name', 'dm-buy-place', 'dm-due-date', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
            clearIds.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            const prio = document.getElementById('dm-priority');
            if (prio) prio.value = '中';
            directMemoPhotoBase64 = '';
            const wrap = document.getElementById('dm-photo-preview-wrap');
            if (wrap) wrap.hidden = true;
            if (typeof syncDirectMemoPhotoState_ === 'function') {
                syncDirectMemoPhotoState_();
            }
            renderSearchResults();
        }
        showToast(isAutoSave ? '自動保存しました' : 'メモを登録しました');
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