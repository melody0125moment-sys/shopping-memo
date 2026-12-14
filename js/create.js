let directMemoCreatedMemoId_ = '';
let directMemoCreatedItemId_ = '';
let directMemoDraftSuppressedUntil_ = 0;

function getDirectMemoDueDateValue_() {
    if (typeof window.getDirectMemoDueDateValue === 'function') {
        return String(window.getDirectMemoDueDateValue() || '').trim();
    }
    const y = ((document.getElementById('dm-due-year') || {}).value || '').trim();
    const m = ((document.getElementById('dm-due-month') || {}).value || '').trim();
    const d = ((document.getElementById('dm-due-day') || {}).value || '').trim();
    if (!y || !m || !d) return '';
    return `${y}-${m}-${d}`;
}

function setDirectMemoDueDateValue_(isoDateStr) {
    if (typeof window.setDirectMemoDueDateValue === 'function') {
        window.setDirectMemoDueDateValue(isoDateStr || '');
        return;
    }
    const dueEl = document.getElementById('dm-due-date');
    if (dueEl) dueEl.value = isoDateStr || '';
}

function resetDirectMemoDueDatePicker_() {
    if (typeof window.resetDirectMemoDueDatePicker === 'function') {
        window.resetDirectMemoDueDatePicker();
        return;
    }
    const dueEl = document.getElementById('dm-due-date');
    if (dueEl) dueEl.value = '';
}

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

    const ids = ['dm-item-name', 'dm-buy-place', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    resetDirectMemoDueDatePicker_();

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

let isCreatingFolder_ = false;

async function createFolderWithName(name, parentId, passcode) {
    if (isCreatingFolder_) return false;

    const trimmed = String(name || '').trim();
    if (!trimmed) {
        showToast('フォルダ名を入力してね');
        return false;
    }
    if (parentId && getFolderDepth(parentId) >= MAX_FOLDER_DEPTH) {
        showToast('これ以上深い階層には作成できません');
        return false;
    }

    isCreatingFolder_ = true;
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
    } finally {
        isCreatingFolder_ = false;
    }
}

let isSavingDirectMemo_ = false;

function startSavingToast_(message) {
    showToast(message);
    return setInterval(() => {
        showToast(message);
    }, 1500);
}

function stopSavingToast_(timerId) {
    if (timerId) {
        clearInterval(timerId);
    }
}

// 【役割】新規メモ作成または既存メモ名の更新を保存する
async function handleSaveDirectMemo(isAutoSave = false) {
    if (isSavingDirectMemo_) return;

    const nameEl = document.getElementById('dm-item-name');
    const itemName = nameEl ? nameEl.value.trim() : '';
    if (!itemName) {
        if (!isAutoSave) {
            showToast('アイテム名を入力してね');
        }
        return;
    }

    isSavingDirectMemo_ = true;

    try {
        // 【役割】編集中（editingMemoIdあり）の場合はメモ名更新APIへ分岐して抜ける
        if (editingMemoId) {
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
            return;
        }

        const priority = (document.getElementById('dm-priority') || {}).value || '中';
        const buyPlace = ((document.getElementById('dm-buy-place') || {}).value || '').trim();
        const dueDate = getDirectMemoDueDateValue_();
        const productUrl = ((document.getElementById('dm-product-url') || {}).value || '').trim();
        const memoText = ((document.getElementById('dm-memo') || {}).value || '').trim();
        const targetFolderId = currentFolderId || '';

        const savingToastTimer = startSavingToast_('メモを登録中…');
        try {
            let targetMemoId = directMemoCreatedMemoId_;
            if (!targetMemoId) {
                const memoRes = await apiPost('createMemo', {
                    folderId: targetFolderId,
                    title: itemName,
                    note: '',
                    ownerId: APP_OWNER_ID
                });
                applyAppDataResponse(memoRes);

                const createdMemo =
                    (memoRes && memoRes.memo) ||
                    (APP_DATA.memos || []).slice().reverse().find(m =>
                        String((m && m.title) || '') === itemName &&
                        String((m && m.folderId) || '') === targetFolderId
                    );

                targetMemoId = String(
                    (memoRes && memoRes.createdMemoId) ||
                    (createdMemo && createdMemo.memoId) ||
                    ''
                ).trim();

                if (!targetMemoId) {
                    throw new Error('メモIDの取得に失敗しました');
                }
                directMemoCreatedMemoId_ = targetMemoId;
            }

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
                const tempId = directMemoCreatedItemId_ || ('temp_' + targetMemoId);
                const existingIdx = APP_DATA.items.findIndex(it =>
                    String(it.itemId) === String(tempId) ||
                    (directMemoCreatedItemId_ && String(it.itemId) === String(directMemoCreatedItemId_))
                );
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
                if (!isAutoSave) {
                    renderApp();
                }
            }

            const itemRes = await apiPost('saveShoppingItem', itemPayload);
            applyAppDataResponse(itemRes);

            if (!directMemoCreatedItemId_) {
                const savedItem =
                    (itemRes && itemRes.item) ||
                    (itemRes && itemRes.createdItemId && { itemId: itemRes.createdItemId }) ||
                    (APP_DATA.items || []).slice().reverse().find(it =>
                        String(it.memoId) === String(targetMemoId) &&
                        String(it.itemName || it.name || '') === itemName
                    );
                if (savedItem && savedItem.itemId) {
                    directMemoCreatedItemId_ = savedItem.itemId;
                }
            }
        } finally {
            stopSavingToast_(savingToastTimer);
        }

        resetDirectMemoForm();
        renderApp();
        renderSearchResults();
        showToast('メモを登録しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    } finally {
        isSavingDirectMemo_ = false;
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
        dueDate: getDirectMemoDueDateValue_(),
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
        setDirectMemoDueDateValue_(draft.dueDate || '');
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

// =========================================================
// 【役割】新規作成・追加フォームでの「貼り付け」「クリア」ボタン対応
// =========================================================
function applyPastedImageFileToForm_(file) {
    if (!file || !String(file.type || '').startsWith('image/')) return false;

    const reader = new FileReader();
    reader.onload = ev => {
        const dataUrl = String((ev && ev.target && ev.target.result) || '');
        if (!dataUrl) return;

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

        const itemDrawer = document.getElementById('item-form-drawer');
        const isItemOpen =
            (typeof isItemFormOpen !== 'undefined' && isItemFormOpen) ||
            (itemDrawer && !itemDrawer.hidden);

        if (isItemOpen) {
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
}

function clearActiveFormPhoto_() {
    const dmDrawer = document.getElementById('direct-memo-drawer');
    const isDmOpen =
        (typeof isDirectMemoDrawerOpen !== 'undefined' && isDirectMemoDrawerOpen) ||
        (dmDrawer && !dmDrawer.hidden);

    if (isDmOpen) {
        if (typeof directMemoPhotoBase64 !== 'undefined') {
            directMemoPhotoBase64 = '';
        }
        const fileEl = document.getElementById('dm-photo-file');
        if (fileEl) fileEl.value = '';

        const wrap = document.getElementById('dm-photo-preview-wrap');
        const img = document.getElementById('dm-photo-preview-img');
        if (img) img.removeAttribute('src');
        if (wrap) wrap.hidden = true;

        if (typeof syncDirectMemoPhotoState_ === 'function') {
            syncDirectMemoPhotoState_();
        }
        if (typeof saveDirectMemoDraft_ === 'function') {
            saveDirectMemoDraft_();
        }
        if (typeof showToast === 'function') {
            showToast('写真をクリアしました');
        }
        return;
    }

    const itemDrawer = document.getElementById('item-form-drawer');
    const isItemOpen =
        (typeof isItemFormOpen !== 'undefined' && isItemFormOpen) ||
        (itemDrawer && !itemDrawer.hidden);

    if (isItemOpen) {
        if (typeof pendingPhotoBase64 !== 'undefined') {
            pendingPhotoBase64 = '';
        }
        const fileEl = document.getElementById('f-photo-file');
        if (fileEl) fileEl.value = '';

        const wrap = document.getElementById('photo-preview-wrap');
        const img = document.getElementById('photo-preview-img');
        if (img) img.removeAttribute('src');
        if (wrap) wrap.hidden = true;

        if (typeof showToast === 'function') {
            showToast('写真をクリアしました');
        }
    }
}

if (!window.__pastePhotoButtonBound_) {
    window.__pastePhotoButtonBound_ = true;
    document.addEventListener('click', async e => {
        const pasteBtn = e.target.closest('#btn-dm-paste-photo');
        if (!pasteBtn) return;

        try {
            if (!navigator.clipboard || !navigator.clipboard.read) {
                if (typeof showToast === 'function') {
                    showToast('このブラウザでは貼り付けボタンに非対応です');
                }
                return;
            }

            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                const imgType = item.types.find(t => String(t || '').startsWith('image/'));
                if (imgType) {
                    const blob = await item.getType(imgType);
                    applyPastedImageFileToForm_(blob);
                    return;
                }
            }

            if (typeof showToast === 'function') {
                showToast('クリップボードに画像がありません');
            }
        } catch (_) {
            if (typeof showToast === 'function') {
                showToast('クリップボードの読み取りが許可されませんでした');
            }
        }
    });
}

if (!window.__clearPhotoButtonBound_) {
    window.__clearPhotoButtonBound_ = true;
    document.addEventListener('click', e => {
        const clearBtn = e.target.closest('#btn-dm-clear-photo');
        if (!clearBtn) return;
        e.preventDefault();
        clearActiveFormPhoto_();
    });
}

if (!window.__createFormImagePasteBound_) {
    window.__createFormImagePasteBound_ = true;
    document.addEventListener('paste', event => {
        const clipboardData = event.clipboardData || window.clipboardData;
        const items = clipboardData && clipboardData.items ? Array.from(clipboardData.items) : [];
        const imageItem = items.find(it => it && it.kind === 'file' && String(it.type || '').startsWith('image/'));
        if (!imageItem) return;

        const file = imageItem.getAsFile();
        if (!file) return;

        if (applyPastedImageFileToForm_(file)) {
            event.preventDefault();
        }
    });
}

// =========================================================
// 【役割】新規メモ作成の「年・月・日プルダウン＋クリア」初期化と値操作
// =========================================================
(function initDirectMemoDueDatePicker() {
    const yearEl = document.getElementById('dm-due-year');
    const monthEl = document.getElementById('dm-due-month');
    const dayEl = document.getElementById('dm-due-day');
    const clearBtn = document.getElementById('btn-dm-clear-due');
    if (!yearEl || !monthEl || !dayEl) return;

    const now = new Date();
    const baseYear = now.getFullYear();
    const todayYearVal = String(baseYear);
    const todayMonthVal = String(now.getMonth() + 1).padStart(2, '0');
    const todayDayVal = String(now.getDate()).padStart(2, '0');
    const startYear = baseYear - 1;
    const endYear = baseYear + 10;

    function getDaysInMonth(yearNum, monthNum) {
        if (!yearNum || !monthNum) return 31;
        return new Date(yearNum, monthNum, 0).getDate();
    }

    function buildYearOptions(selectedVal) {
        const current = selectedVal !== undefined ? String(selectedVal) : String(yearEl.value || '');
        yearEl.innerHTML = '<option value="">--</option>';
        for (let y = startYear; y <= endYear; y++) {
            const opt = document.createElement('option');
            opt.value = String(y);
            opt.textContent = String(y);
            yearEl.appendChild(opt);
        }
        if (current && !Array.from(yearEl.options).some(o => o.value === current)) {
            const extra = document.createElement('option');
            extra.value = current;
            extra.textContent = current;
            yearEl.appendChild(extra);
        }
        yearEl.value = current;
    }

    function buildMonthOptions(selectedVal) {
        const current = selectedVal !== undefined ? String(selectedVal) : String(monthEl.value || '');
        monthEl.innerHTML = '<option value="">--</option>';
        for (let m = 1; m <= 12; m++) {
            const val = String(m).padStart(2, '0');
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = String(m);
            monthEl.appendChild(opt);
        }
        monthEl.value = current;
    }

    function buildDayOptions(selectedVal) {
        const yNum = parseInt(yearEl.value, 10) || baseYear;
        const mNum = parseInt(monthEl.value, 10) || (now.getMonth() + 1);
        const maxDay = getDaysInMonth(yNum, mNum);
        const rawCurrent = selectedVal !== undefined ? String(selectedVal) : String(dayEl.value || '');
        const currentNum = rawCurrent ? parseInt(rawCurrent, 10) : 0;

        dayEl.innerHTML = '<option value="">--</option>';
        for (let d = 1; d <= maxDay; d++) {
            const val = String(d).padStart(2, '0');
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = String(d);
            dayEl.appendChild(opt);
        }

        if (currentNum >= 1) {
            const clamped = Math.min(currentNum, maxDay);
            dayEl.value = String(clamped).padStart(2, '0');
        } else {
            dayEl.value = '';
        }
    }

    function ensureTodayOnOpen(targetEl) {
        if (targetEl && !targetEl.value) {
            if (targetEl === yearEl) {
                buildYearOptions(todayYearVal);
            } else if (targetEl === monthEl) {
                buildMonthOptions(todayMonthVal);
            } else if (targetEl === dayEl) {
                const yNum = parseInt(yearEl.value, 10) || baseYear;
                const mNum = parseInt(monthEl.value, 10) || (now.getMonth() + 1);
                const maxDay = getDaysInMonth(yNum, mNum);
                const clampedToday = String(Math.min(now.getDate(), maxDay)).padStart(2, '0');
                buildDayOptions(clampedToday);
            }
            if (typeof saveDirectMemoDraft_ === 'function') {
                saveDirectMemoDraft_();
            }
        }
    }

    function resetDirectMemoDueDate() {
        buildYearOptions('');
        buildMonthOptions('');
        buildDayOptions('');
    }

    function getDirectMemoDueDateValue() {
        const y = String(yearEl.value || '').trim();
        const m = String(monthEl.value || '').trim();
        const d = String(dayEl.value || '').trim();
        if (!y && !m && !d) return '';
        if (!y || !m || !d) return '';
        return `${y}-${m}-${d}`;
    }

    function setDirectMemoDueDateValue(isoDateStr) {
        const match = String(isoDateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) {
            resetDirectMemoDueDate();
            return;
        }
        buildYearOptions(match[1]);
        buildMonthOptions(match[2]);
        buildDayOptions(match[3]);
    }

    [yearEl, monthEl, dayEl].forEach(el => {
        el.addEventListener('pointerdown', () => ensureTodayOnOpen(el));
        el.addEventListener('focus', () => ensureTodayOnOpen(el));
    });

    yearEl.addEventListener('change', () => {
        if (yearEl.value && !monthEl.value) {
            buildMonthOptions(todayMonthVal);
        }
        if (yearEl.value && !dayEl.value) {
            buildDayOptions(todayDayVal);
        } else {
            buildDayOptions(dayEl.value);
        }
        if (typeof saveDirectMemoDraft_ === 'function') {
            saveDirectMemoDraft_();
        }
    });

    monthEl.addEventListener('change', () => {
        if (monthEl.value && !yearEl.value) {
            buildYearOptions(todayYearVal);
        }
        if (monthEl.value && !dayEl.value) {
            buildDayOptions(todayDayVal);
        } else {
            buildDayOptions(dayEl.value);
        }
        if (typeof saveDirectMemoDraft_ === 'function') {
            saveDirectMemoDraft_();
        }
    });

    dayEl.addEventListener('change', () => {
        if (dayEl.value && !yearEl.value) {
            buildYearOptions(todayYearVal);
        }
        if (dayEl.value && !monthEl.value) {
            buildMonthOptions(todayMonthVal);
        }
        if (typeof saveDirectMemoDraft_ === 'function') {
            saveDirectMemoDraft_();
        }
    });

    if (clearBtn) {
        clearBtn.addEventListener('click', (e) => {
            e.preventDefault();
            resetDirectMemoDueDate();
            if (typeof saveDirectMemoDraft_ === 'function') {
                saveDirectMemoDraft_();
            }
        });
    }

    resetDirectMemoDueDate();

    window.resetDirectMemoDueDatePicker = resetDirectMemoDueDate;
    window.getDirectMemoDueDateValue = getDirectMemoDueDateValue;
    window.setDirectMemoDueDateValue = setDirectMemoDueDateValue;
})();