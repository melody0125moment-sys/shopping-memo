// =========================================================
// 【役割】削除確認モーダルと削除処理（フォルダ・メモ・詳細画面からのメモ削除）
// =========================================================
function openDeleteConfirmModal(message, title = '削除の確認') {
    return new Promise(resolve => {
        const modal = document.getElementById('confirm-delete-modal');
        const titleEl = document.getElementById('confirm-delete-title');
        const messageEl = document.getElementById('confirm-delete-message');
        const confirmBtn = document.getElementById('btn-confirm-delete-modal');
        const cancelBtn = document.getElementById('btn-cancel-delete-modal');

        if (!modal || !confirmBtn || !cancelBtn) {
            resolve(window.confirm(message));
            return;
        }

        if (titleEl) titleEl.textContent = title;
        if (messageEl) messageEl.textContent = message;

        modal.hidden = false;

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

async function handleDeleteFolder(folderId) {
    const target = (APP_DATA.folders || []).find(f => f.folderId === folderId);
    if (!target) return;

    const ok = await openDeleteConfirmModal(
        `フォルダ「${target.name}」を削除しますか？\n（中身も一緒に削除されます）`,
        'フォルダの削除'
    );
    if (!ok) return;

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

    const ok = await openDeleteConfirmModal(
        `メモ「${target.title}」を削除しますか？`,
        'メモの削除'
    );
    if (!ok) return;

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

// 【機能】詳細兼編集画面のゴミ箱ボタンから対象メモを削除し、元のフォルダ画面へ戻る
async function handleDeleteMemoFromDetail_(memoId) {
    const targetMemoId = String(memoId || '').trim();
    if (!targetMemoId) return;

    const memoObj = (APP_DATA.memos || []).find(m => String(m.memoId) === targetMemoId);
    const memoTitle = memoObj && memoObj.title ? String(memoObj.title) : 'このメモ';
    const parentFolderId = memoObj
        ? String(memoObj.folderId || '')
        : (typeof currentFolderId !== 'undefined' ? String(currentFolderId || '') : '');

    const ok = await openDeleteConfirmModal(
        `メモ「${memoTitle}」を削除しますか？`,
        'メモの削除'
    );
    if (!ok) return;

    try {
        if (typeof showToast === 'function') {
            showToast('メモを削除中…');
        }

        if (Array.isArray(APP_DATA.memos)) {
            APP_DATA.memos = APP_DATA.memos.filter(m => String(m.memoId) !== targetMemoId);
        }
        if (Array.isArray(APP_DATA.items)) {
            APP_DATA.items = APP_DATA.items.filter(it => String(it.memoId) !== targetMemoId);
        }
        if (typeof saveCachedAppData === 'function') {
            saveCachedAppData(APP_DATA);
        }

        if (typeof apiPost === 'function' && typeof getGasUrl === 'function' && getGasUrl()) {
            const res = await apiPost('deleteMemo', {
                memoId: targetMemoId,
                ownerId: typeof APP_OWNER_ID !== 'undefined' ? APP_OWNER_ID : 'default_user'
            });
            if (res && typeof applyAppDataResponse === 'function') {
                applyAppDataResponse(res);
            }
        }

        if (typeof currentMemoId !== 'undefined') {
            currentMemoId = '';
        }
        if (typeof currentFolderId !== 'undefined' && parentFolderId) {
            currentFolderId = parentFolderId;
        }
        if (typeof renderApp === 'function') {
            renderApp();
        }
        if (typeof renderSearchResults === 'function') {
            renderSearchResults();
        }
        if (typeof showToast === 'function') {
            showToast('メモを削除しました');
        }
    } catch (err) {
        if (typeof showToast === 'function') {
            showToast('削除エラー: ' + (err && err.message ? err.message : err));
        }
    }
}