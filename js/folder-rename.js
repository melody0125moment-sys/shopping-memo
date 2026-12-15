// =========================================================
// 【役割】フォルダ名インライン変更とスマホ横スクロール追従
// =========================================================
let activeRenameFinishFn_ = null;

async function handleRenameFolder(folderId, triggerBtn = null) {
    let targetEl = null;
    try {
        const target = (APP_DATA.folders || []).find(f => String(f.folderId) === String(folderId));
        if (!target) {
            showToast('対象フォルダが見つかりませんでした');
            return;
        }

        const allRenameBtns = Array.from(document.querySelectorAll('.js-rename-folder'));
        const clickedBtn = (triggerBtn && document.body.contains(triggerBtn))
            ? triggerBtn
            : (allRenameBtns.find(btn => {
                const btnFolderId = btn.getAttribute('data-folder-id') || currentFolderId;
                return String(btnFolderId) === String(target.folderId) && btn.offsetParent !== null;
            }) || allRenameBtns.find(btn => btn.offsetParent !== null) || null);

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

        if (targetEl.dataset.editing === 'true') return;
        if (typeof activeRenameFinishFn_ === 'function') {
            await activeRenameFinishFn_(false, { skipPendingRender: true });
        }
        targetEl.dataset.editing = 'true';

        // 万が一残っている古いバーがあれば先に片付ける
        document.querySelectorAll('.mobile-folder-rename-bar').forEach(el => el.remove());

        const hiddenButtons = [];
        if (actionContainer) {
            actionContainer.querySelectorAll('.folder-lock-icon, .js-share-folder, .js-rename-folder, .js-delete-folder, .fa-chevron-right').forEach(btn => {
                hiddenButtons.push({
                    el: btn,
                    prevHidden: btn.hidden,
                    prevDisplay: btn.style.display
                });
                btn.hidden = true;
                btn.style.display = 'none';
            });
        }

        const isMobile =
            (typeof isMobileRenameViewport_ === 'function' && isMobileRenameViewport_()) ||
            (typeof window !== 'undefined' && window.innerWidth <= 780) ||
            (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 780px)').matches);

        const isDetailHeading = targetEl.id === 'current-folder-heading';
        const navTopRow = isDetailHeading ? targetEl.closest('.folder-nav-top-row') : null;
        const navLeft = navTopRow ? navTopRow.querySelector('.folder-nav-left') : null;
        const navSpacer = navTopRow ? navTopRow.querySelector('.folder-nav-spacer') : null;

        const prevNavLeftStyle = navLeft ? { flex: navLeft.style.flex, whiteSpace: navLeft.style.whiteSpace } : null;
        const prevNavSpacerStyle = navSpacer ? { flex: navSpacer.style.flex, display: navSpacer.style.display } : null;
        const prevTargetStyle = {
            flex: targetEl.style.flex,
            width: targetEl.style.width,
            minWidth: targetEl.style.minWidth,
            maxWidth: targetEl.style.maxWidth,
            overflow: targetEl.style.overflow
        };

        if (isMobile && isDetailHeading) {
            // スマホ上段で「< 戻る」が縦折れせず、フォームを残り幅いっぱいに取れるようにする
            if (navLeft) {
                navLeft.style.flex = '0 0 auto';
                navLeft.style.whiteSpace = 'nowrap';
            }
            if (navSpacer) {
                navSpacer.style.flex = '0 0 0px';
                navSpacer.style.display = 'none';
            }
            targetEl.style.flex = '1 1 auto';
            targetEl.style.width = 'auto';
            targetEl.style.minWidth = '0';
            targetEl.style.maxWidth = '100%';
            targetEl.style.overflow = 'visible';
        } else if (isMobile && parentRow) {
            parentRow.classList.add('is-inline-renaming');
            targetEl.style.flex = '1 1 0%';
            targetEl.style.minWidth = '0';
            targetEl.style.overflow = 'visible';
        }

        const originalName = target.name || '';
        const input = document.createElement('input');
        input.type = 'text';
        input.value = originalName;
        input.className = 'inline-rename-input';
        if (isMobile) {
            input.style.setProperty('width', '100%', 'important');
            input.style.setProperty('max-width', '100%', 'important');
            input.style.setProperty('min-width', '0', 'important');
            input.style.setProperty('flex', '1 1 auto', 'important');
        } else {
            input.style.setProperty('width', '320px', 'important');
            input.style.setProperty('max-width', '420px', 'important');
        }
        input.style.padding = isMobile ? '5px 8px' : '5px 10px';
        input.style.fontSize = '16px';
        input.style.fontWeight = '600';
        input.style.color = '#3B2C32';
        input.style.background = '#FFFFFF';
        input.style.border = '1px solid rgba(158, 71, 96, 0.35)';
        input.style.borderRadius = '8px';
        input.style.display = isMobile ? 'block' : 'inline-block';
        input.style.boxSizing = 'border-box';
        input.style.touchAction = 'manipulation';

        const actionWrap = document.createElement('span');
        actionWrap.className = 'inline-rename-actions';
        actionWrap.style.display = 'inline-flex';
        actionWrap.style.alignItems = 'center';
        actionWrap.style.gap = isMobile ? '4px' : '6px';
        actionWrap.style.flexShrink = '0';
        actionWrap.style.marginLeft = isMobile ? '0' : '6px';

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

        let mobileActionRow = null;

        [input, actionWrap, saveBtn, cancelBtn].forEach(el => {
            el.addEventListener('click', e => e.stopPropagation());
            el.addEventListener('mousedown', e => e.stopPropagation());
        });

        const mountEditor = () => {
            if (isMobile && isDetailHeading && navTopRow && navTopRow.parentElement) {
                if (!mobileActionRow) {
                    mobileActionRow = document.createElement('div');
                    mobileActionRow.className = 'mobile-folder-rename-bar';
                    mobileActionRow.style.display = 'flex';
                    mobileActionRow.style.alignItems = 'center';
                    mobileActionRow.style.justifyContent = 'flex-end';
                    mobileActionRow.style.gap = '6px';
                    mobileActionRow.style.width = '100%';
                    mobileActionRow.style.marginTop = '2px';
                    mobileActionRow.addEventListener('click', e => e.stopPropagation());
                    mobileActionRow.addEventListener('mousedown', e => e.stopPropagation());
                }
                actionWrap.style.marginLeft = '0';
                mobileActionRow.innerHTML = '';
                mobileActionRow.appendChild(actionWrap);

                targetEl.textContent = '';
                targetEl.appendChild(input);

                if (navTopRow.nextElementSibling !== mobileActionRow) {
                    navTopRow.after(mobileActionRow);
                }
            } else {
                targetEl.textContent = '';
                targetEl.appendChild(input);
                if (actionContainer) {
                    actionContainer.appendChild(actionWrap);
                } else {
                    targetEl.after(actionWrap);
                }
            }
        };

        mountEditor();

        let finished = false;

        const finishEdit = async (shouldSave, options = {}) => {
            if (finished) return;
            finished = true;
            if (activeRenameFinishFn_ === finishEdit) {
                activeRenameFinishFn_ = null;
            }
            if (targetEl) {
                delete targetEl.dataset.editing;
            }

            if (mobileActionRow) {
                mobileActionRow.style.display = 'none';
                mobileActionRow.remove();
            }
            document.querySelectorAll('.mobile-folder-rename-bar').forEach(el => el.remove());
            actionWrap.style.display = 'none';
            actionWrap.remove();
            input.remove();

            if (navLeft && prevNavLeftStyle) {
                navLeft.style.flex = prevNavLeftStyle.flex;
                navLeft.style.whiteSpace = prevNavLeftStyle.whiteSpace;
            }
            if (navSpacer && prevNavSpacerStyle) {
                navSpacer.style.flex = prevNavSpacerStyle.flex;
                navSpacer.style.display = prevNavSpacerStyle.display;
            }
            targetEl.style.flex = prevTargetStyle.flex;
            targetEl.style.width = prevTargetStyle.width;
            targetEl.style.minWidth = prevTargetStyle.minWidth;
            targetEl.style.maxWidth = prevTargetStyle.maxWidth;
            targetEl.style.overflow = prevTargetStyle.overflow;
            if (parentRow) {
                parentRow.classList.remove('is-inline-renaming');
            }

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
                if (!options.skipPendingRender && window.pendingRenderAfterRename_) {
                    window.pendingRenderAfterRename_ = false;
                    renderApp();
                }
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
                window.pendingRenderAfterRename_ = false;
                renderApp();
                renderSearchResults();
                showToast('フォルダ名を変更しました');
            } catch (err) {
                targetEl.textContent = originalName;
                showToast('更新エラー: ' + err.message);
            }
        };

        activeRenameFinishFn_ = finishEdit;

        saveBtn.addEventListener('click', async e => {
            e.preventDefault();
            e.stopPropagation();
            await finishEdit(true);
        });

        cancelBtn.addEventListener('click', async e => {
            e.preventDefault();
            e.stopPropagation();
            await finishEdit(false);
        });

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

        setTimeout(() => {
            if (!finished) {
                input.focus();
                input.select();
            }
        }, 50);
    } catch (err) {
        if (targetEl) {
            delete targetEl.dataset.editing;
        }
        showToast('編集表示エラー: ' + err.message);
    }
}

// =========================================================
// 【役割】スマホ幅（max-width: 780px）でのリネーム入力欄の横スクロール追従
// 【仕様】入力が増えたときやフォーカス時に、入力欄内の横スクロールを末尾へ合わせ、
// 右側の操作ボタンが見切れないよう入力欄の幅をコンパクトに保つ
// =========================================================
function isMobileRenameViewport_() {
    if (typeof window === 'undefined') return false;
    if (window.innerWidth <= 780) return true;
    if (typeof window.matchMedia === 'function') {
        if (window.matchMedia('(max-width: 780px)').matches) return true;
        if (window.matchMedia('(hover: none) and (pointer: coarse) and (max-width: 1024px)').matches) return true;
    }
    return false;
}

function syncMobileRenameScroll_(inputEl) {
    if (!inputEl || !isMobileRenameViewport_()) return;

    // 呼び出し側で設定した入力欄の幅は維持し、入力末尾へ横スクロールだけ追従させる
    inputEl.style.overflowX = 'auto';

    requestAnimationFrame(() => {
        inputEl.scrollLeft = inputEl.scrollWidth;
    });
}

document.addEventListener('input', (e) => {
    const target = e.target;
    if (!target || !target.classList || !target.classList.contains('inline-rename-input')) return;
    syncMobileRenameScroll_(target);
});