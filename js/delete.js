// =========================================================
// 【役割】削除確認モーダルと削除処理（フォルダ・メモ）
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