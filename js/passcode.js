// =========================================================
// 【役割】パスコード設定・変更・解除・ロック解除の管理
// =========================================================
function isMobilePasscodeViewport_() {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 780px)').matches;
}

function syncFolderPasscodeControls_(folder, locked) {
    if (!folder) return;

    const hasFolderPasscode = Boolean(String(folder.passcode || '').trim());
    const isMobile = isMobilePasscodeViewport_();

    // フォルダのパスコード設定／変更ボタンの表示切り替え
    const toggleFolderPassBtn = document.getElementById('btn-toggle-folder-passcode');
    if (toggleFolderPassBtn && !locked) {
        if (isFolderPasscodeDrawerOpen) {
            toggleFolderPassBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> 閉じる';
        } else if (hasFolderPasscode) {
            toggleFolderPassBtn.innerHTML = '<i class="fa-solid fa-lock"></i> パスコードを変更する';
        } else {
            toggleFolderPassBtn.innerHTML = '<i class="fa-solid fa-lock"></i> パスコードを設定する';
        }
    }

    // パスコード設定済みかつ未ロック時のみ「パスコード設定をやめる」ボタンを表示
    let removeFolderPassBtn = document.getElementById('btn-remove-folder-passcode');
    if (!removeFolderPassBtn && toggleFolderPassBtn && toggleFolderPassBtn.parentElement) {
        removeFolderPassBtn = document.createElement('button');
        removeFolderPassBtn.id = 'btn-remove-folder-passcode';
        removeFolderPassBtn.type = 'button';
        removeFolderPassBtn.className = 'btn btn-sm passcode-remove-btn';
        removeFolderPassBtn.innerHTML = '<i class="fa-solid fa-lock-open"></i> パスコード設定をやめる';
        toggleFolderPassBtn.insertAdjacentElement('afterend', removeFolderPassBtn);
    }

    if (removeFolderPassBtn) {
        const showRemovePassBtn = !locked && hasFolderPasscode;
        removeFolderPassBtn.hidden = !showRemovePassBtn;
        removeFolderPassBtn.style.display = showRemovePassBtn ? '' : 'none';
    }

    // スマホ版で2段分割できるよう、行要素に状態クラスを付与
    const actionRow = toggleFolderPassBtn && toggleFolderPassBtn.closest('.folder-nav-bottom-row');
    if (actionRow) {
        actionRow.classList.toggle('is-mobile-split', Boolean(isMobile && !locked && hasFolderPasscode));
        actionRow.classList.toggle('has-passcode', hasFolderPasscode);
    }
}

function bindPasscodeEvents_() {
    // メモのパスコード設定・解除
    const savePassBtn = document.getElementById('btn-save-passcode');
    if (savePassBtn) {
        savePassBtn.addEventListener('click', () => {
            const input = document.getElementById('f-passcode-input');
            if (typeof handleSaveMemoPasscode === 'function') {
                handleSaveMemoPasscode(input ? input.value : '');
            }
        });
    }

    const clearPassBtn = document.getElementById('btn-clear-passcode');
    if (clearPassBtn) {
        clearPassBtn.addEventListener('click', () => {
            if (typeof handleSaveMemoPasscode === 'function') {
                handleSaveMemoPasscode('');
            }
        });
    }

    // フォルダロック解除
    const unlockFolderBtn = document.getElementById('btn-unlock-folder');
    if (unlockFolderBtn) {
        unlockFolderBtn.addEventListener('click', handleUnlockFolder);
    }

    // フォルダのパスコード設定・解除
    const saveFolderPassBtn = document.getElementById('btn-save-folder-passcode');
    if (saveFolderPassBtn) {
        saveFolderPassBtn.addEventListener('click', () => {
            const input = document.getElementById('f-folder-passcode-input');
            const confirmInput = document.getElementById('f-folder-passcode-confirm');
            const passValue = input ? input.value : '';
            const confirmValue = confirmInput ? confirmInput.value : '';

            if (passValue !== confirmValue) {
                showToast('パスコードが一致しません。');
                if (confirmInput) {
                    confirmInput.value = '';
                    confirmInput.focus();
                }
                return;
            }

            handleSaveFolderPasscode(passValue);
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

    // メモロック解除
    const unlockMemoBtn = document.getElementById('btn-unlock-memo');
    if (unlockMemoBtn) {
        unlockMemoBtn.addEventListener('click', handleUnlockMemo);
    }

    // クリック委譲（パスコードドロワー開閉・パスコード設定をやめる・共有フォルダロック解除）
    document.addEventListener('click', async e => {
        // フォルダのパスコード設定ドロワー開閉
        if (e.target.closest('#btn-toggle-folder-passcode')) {
            isFolderPasscodeDrawerOpen = !isFolderPasscodeDrawerOpen;
            if (isFolderPasscodeDrawerOpen) {
                isSubfolderDrawerOpen = false;
                isDirectMemoDrawerOpen = false;
            }
            const drawer = document.getElementById('folder-passcode-drawer');
            const input = document.getElementById('f-folder-passcode-input');
            const confirmInput = document.getElementById('f-folder-passcode-confirm');
            const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
            if (drawer) drawer.hidden = !isFolderPasscodeDrawerOpen;
            if (input && isFolderPasscodeDrawerOpen) {
                input.value = folder && folder.passcode ? String(folder.passcode) : '';
                if (confirmInput) confirmInput.value = '';
                input.focus();
            } else if (confirmInput) {
                confirmInput.value = '';
            }
            renderApp();
            return;
        }

        // フォルダのパスコード設定をやめる
        if (e.target.closest('#btn-remove-folder-passcode')) {
            isFolderPasscodeDrawerOpen = false;
            const input = document.getElementById('f-folder-passcode-input');
            const confirmInput = document.getElementById('f-folder-passcode-confirm');
            if (input) input.value = '';
            if (confirmInput) confirmInput.value = '';
            if (typeof handleSaveFolderPasscode === 'function') {
                await handleSaveFolderPasscode('');
            }
            return;
        }

        // 共有フォルダのロック解除
        const unlockSharedBtn = e.target.closest('#btn-unlock-shared-folder');
        if (unlockSharedBtn) {
            const inputEl = document.getElementById('shared-folder-passcode-input');
            const entered = String((inputEl && inputEl.value) || '').trim();
            const rootFolder = (sharedFolderViewState_.payload && sharedFolderViewState_.payload.folder) || {};
            const expected = String(rootFolder.passcode || '').trim();

            if (!expected) {
                showToast('パスコード情報が取得できていません');
                return;
            }

            if (entered && entered === expected) {
                if (rootFolder.folderId) {
                    const fid = String(rootFolder.folderId);
                    sharedFolderViewState_.unlockedIds.add(fid);
                    unlockedFolderIds.add(fid);
                }
                renderSharedFolderExplorer_();
                showToast('ロックを解除しました');
            } else {
                showToast('パスコードが違います');
            }
        }
    });

    // 画面幅が変わったら再同期
    window.addEventListener('resize', () => {
        const folder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
        const lockedBox = document.getElementById('folder-locked-box');
        const locked = Boolean(lockedBox && !lockedBox.hidden);
        if (folder) {
            syncFolderPasscodeControls_(folder, locked);
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    bindPasscodeEvents_();
});

// =========================================================
// 【役割】フォルダから抜けたときに再ロックできるよう解除状態を消す
// =========================================================
function releaseFolderUnlock_(folderId) {
    if (!folderId || typeof unlockedFolderIds === 'undefined') return;
    unlockedFolderIds.delete(String(folderId));
}