// =========================================================
// 【役割】フォルダ・サブフォルダの並び順管理（localStorage保存）と長押し並び替え
// 【仕様】
//   - 親フォルダ単位（ルートは '__root__'）でカスタム並び順を保存・復元する
//   - 掴んだ行は translate3d で指に追従させ、他の行を stepHeight 分ズラす方式で
//     スマホでも戻されにくく、PCでも滑らかな並び替えを実現する
//   - 長押し開始時は「並び替えを更新中...」とトースト表示する
//   - スマホ幅（max-width: 780px）では操作アイコンを縦3点（⋮）メニューにまとめる
// =========================================================

const FOLDER_CUSTOM_ORDER_STORAGE_KEY_ = 'shopping_memo_folder_order_v1';
const FOLDER_LONG_PRESS_MS_ = 160;
const FOLDER_MOVE_CANCEL_PX_ = 14;
const SP_FOLDER_MENU_BREAKPOINT_PX_ = 780;

let isFolderLongPressBound_ = false;
let isOrderSyncPatched_ = false;
let isSpFolderMenuBound_ = false;
let openSpFolderMenuId_ = '';

// 【機能】localStorage から保存済みのフォルダ並び順マップを読み込む
function loadFolderCustomOrderMap_() {
    try {
        const raw = localStorage.getItem(FOLDER_CUSTOM_ORDER_STORAGE_KEY_);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

// 【機能】現在のフォルダ並び順マップを localStorage へ保存する
function saveFolderCustomOrderMap_(orderMap) {
    try {
        localStorage.setItem(FOLDER_CUSTOM_ORDER_STORAGE_KEY_, JSON.stringify(orderMap));
    } catch (_) {
        // ストレージ制限時はメモリ上の並び順のみ維持
    }
}

// 【機能】指定した親フォルダ配下のフォルダをカスタム並び順で取得する（parentId === '' でルート）
function getOrderedFoldersByParent_(parentId) {
    const normalizedParentId = String(parentId || '');
    const key = normalizedParentId || '__root__';
    const siblings = (APP_DATA.folders || []).filter(
        f => String(f.parentId || '') === normalizedParentId
    );
    const orderMap = loadFolderCustomOrderMap_();
    const savedIds = Array.isArray(orderMap[key]) ? orderMap[key].map(String) : [];

    if (!savedIds.length) {
        return siblings;
    }

    // 保存されたID順を優先し、後から追加されたフォルダは末尾に元の並び順で配置する
    const rankMap = new Map(savedIds.map((id, idx) => [id, idx]));
    return siblings
        .map((folder, originalIndex) => ({
            folder,
            originalIndex,
            rank: rankMap.has(String(folder.folderId))
                ? rankMap.get(String(folder.folderId))
                : Number.MAX_SAFE_INTEGER
        }))
        .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.originalIndex - b.originalIndex))
        .map(item => item.folder);
}

// 【機能】APP_DATA.folders 全体に保存済みのカスタム並び順を一括適用する
function applySavedFolderOrdersToAppData_() {
    if (!window.APP_DATA || !Array.isArray(APP_DATA.folders)) return;
    const orderMap = loadFolderCustomOrderMap_();
    const keys = Object.keys(orderMap);
    if (!keys.length) return;

    const parentIds = new Set(
        APP_DATA.folders.map(f => String(f.parentId || ''))
    );

    parentIds.forEach(parentId => {
        const key = parentId || '__root__';
        const savedIds = Array.isArray(orderMap[key]) ? orderMap[key].map(String) : [];
        if (!savedIds.length) return;

        const siblings = APP_DATA.folders.filter(f => String(f.parentId || '') === parentId);
        if (siblings.length <= 1) return;

        const rankMap = new Map(savedIds.map((id, idx) => [id, idx]));
        const sortedSiblings = siblings
            .map((folder, originalIndex) => ({
                folder,
                originalIndex,
                rank: rankMap.has(String(folder.folderId))
                    ? rankMap.get(String(folder.folderId))
                    : Number.MAX_SAFE_INTEGER
            }))
            .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.originalIndex - b.originalIndex))
            .map(item => item.folder);

        const siblingSet = new Set(siblings);
        let inserted = false;
        const nextFolders = [];
        APP_DATA.folders.forEach(f => {
            if (siblingSet.has(f)) {
                if (!inserted) {
                    nextFolders.push(...sortedSiblings);
                    inserted = true;
                }
            } else {
                nextFolders.push(f);
            }
        });
        APP_DATA.folders = nextFolders;
    });
}

// 【機能】API応答反映時にカスタム並び順が上書きされないようフックする
function ensureFolderOrderSyncHook_() {
    if (isOrderSyncPatched_) return;
    if (typeof window.applyAppDataResponse === 'function') {
        const origApply = window.applyAppDataResponse;
        window.applyAppDataResponse = function (...args) {
            const result = origApply.apply(this, args);
            applySavedFolderOrdersToAppData_();
            return result;
        };
        isOrderSyncPatched_ = true;
    }
}

// 【機能】並び替え確定後のフォルダID配列を保存し、APP_DATA.folders にも反映する
function persistFolderOrderForParent_(parentId, orderedFolderIds) {
    const normalizedParentId = String(parentId || '');
    const key = normalizedParentId || '__root__';
    const orderMap = loadFolderCustomOrderMap_();
    orderMap[key] = orderedFolderIds.map(String);
    saveFolderCustomOrderMap_(orderMap);
    applySavedFolderOrdersToAppData_();
}

// 【機能】フォルダ一覧・サブフォルダ一覧見出し下に表示する小さな並び替え案内HTMLを返す
function renderFolderReorderHintHtml_() {
    return `<div class="folder-reorder-hint">長押しで並び替えを変更できます</div>`;
}

// 【機能】スマホ用フォルダ操作メニューのスタイルを1回だけ注入する
function ensureSpFolderMenuStyle_() {
    if (document.getElementById('sp-folder-menu-style')) return;
    const style = document.createElement('style');
    style.id = 'sp-folder-menu-style';
    style.textContent = `
        .sp-folder-menu-btn {
            display: none;
        }
        .sp-folder-action-menu {
            display: none;
        }
        @media screen and (max-width: ${SP_FOLDER_MENU_BREAKPOINT_PX_}px) {
            .flat-row-wrap {
                position: relative;
            }
            .flat-row-wrap .flat-row-meta .row-delete-btn {
                display: none;
            }
            .flat-row-wrap .sp-folder-menu-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                min-width: 34px;
                min-height: 34px;
                padding: 6px;
                border: none;
                background: transparent;
                color: var(--text-muted, #666);
                border-radius: 8px;
                cursor: pointer;
            }
            .flat-row-wrap .sp-folder-menu-btn:active {
                background: rgba(0, 0, 0, 0.06);
            }
            .flat-row-wrap .sp-folder-action-menu.is-open {
                display: flex;
                flex-direction: column;
                gap: 2px;
                margin-top: 4px;
                margin-bottom: 8px;
                padding: 6px;
                background: #fff;
                border: 1px solid rgba(0, 0, 0, 0.1);
                border-radius: 12px;
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
                z-index: 25;
            }
            .sp-folder-action-item {
                display: flex;
                align-items: center;
                gap: 10px;
                width: 100%;
                padding: 10px 12px;
                border: none;
                background: transparent;
                color: inherit;
                font-size: 13px;
                font-weight: 600;
                text-align: left;
                border-radius: 8px;
                cursor: pointer;
            }
            .sp-folder-action-item:active {
                background: rgba(0, 0, 0, 0.05);
            }
            .sp-folder-action-item i {
                width: 16px;
                text-align: center;
                opacity: 0.85;
            }
            .sp-folder-action-item.is-danger {
                color: #c62828;
            }
        }
    `;
    document.head.appendChild(style);
}

// 【機能】開いているスマホ用フォルダ操作メニューを閉じる
function closeSpFolderMenus_() {
    openSpFolderMenuId_ = '';
    document.querySelectorAll('.sp-folder-action-menu.is-open').forEach(menu => {
        menu.classList.remove('is-open');
    });
}

// 【機能】スマホ用フォルダ操作メニューの開閉・項目クリックイベントを1回だけ登録する
function bindSpFolderMenuEvents_() {
    if (isSpFolderMenuBound_) return;
    isSpFolderMenuBound_ = true;
    ensureSpFolderMenuStyle_();

    document.addEventListener('click', e => {
        const menuBtn = e.target.closest('.js-sp-folder-menu-btn');
        if (menuBtn) {
            e.preventDefault();
            e.stopPropagation();
            const fId = String(menuBtn.getAttribute('data-folder-id') || '');
            const wrap = menuBtn.closest('.flat-row-wrap');
            const menu = wrap ? wrap.querySelector('.sp-folder-action-menu') : null;
            const willOpen = Boolean(menu && !menu.classList.contains('is-open'));
            closeSpFolderMenus_();
            if (willOpen && menu) {
                openSpFolderMenuId_ = fId;
                menu.classList.add('is-open');
            }
            return;
        }

        const actionItem = e.target.closest('.js-sp-folder-action');
        if (actionItem) {
            e.preventDefault();
            e.stopPropagation();
            const fId = String(actionItem.getAttribute('data-folder-id') || '');
            const act = String(actionItem.getAttribute('data-action') || '');
            closeSpFolderMenus_();
            if (!fId) return;

            const selectorMap = {
                move: '.js-org-open-move-folder',
                share: '.js-share-folder',
                rename: '.js-rename-folder',
                delete: '.js-delete-folder'
            };
            const targetSelector = selectorMap[act];
            if (targetSelector) {
                const origBtn = document.querySelector(
                    `.flat-row[data-folder-id="${CSS.escape(fId)}"] ${targetSelector}`
                );
                if (origBtn) {
                    origBtn.click();
                }
            }
            return;
        }

        if (openSpFolderMenuId_ && !e.target.closest('.sp-folder-action-menu')) {
            closeSpFolderMenus_();
        }
    }, true);
}

// 【機能】ルート・サブフォルダ一覧共通のフォルダ行HTMLを生成する
function renderSortableFolderRowHtml_(folder, parentId) {
    ensureSpFolderMenuStyle_();
    const hasPass = Boolean(String(folder.passcode || '').trim() || folder.hasPasscode);
    const fIdEsc = escapeHtml(folder.folderId);
    const isMenuOpen = openSpFolderMenuId_ === String(folder.folderId || '');

    return `
        <div class="flat-row-wrap">
            <div class="flat-row js-longpress-folder"
                 data-folder-id="${fIdEsc}"
                 data-parent-id="${escapeHtml(parentId || '')}">
                <div class="flat-row-main">
                    <i class="fa-regular fa-folder" style="color: var(--primary-deep);"></i>
                    <span class="flat-row-title">${escapeHtml(folder.name)}</span>
                </div>
                <div class="flat-row-meta">
                    ${hasPass ? `<i class="fa-solid fa-lock folder-lock-icon" aria-hidden="true"></i>` : ''}
                    <button class="row-delete-btn js-share-folder" type="button" data-folder-id="${fIdEsc}" title="フォルダを共有">
                        <i class="fa-solid fa-share-nodes"></i>
                    </button>
                    <button class="row-delete-btn js-rename-folder" type="button" data-folder-id="${fIdEsc}" title="フォルダ名を編集">
                        <i class="fa-solid fa-pencil"></i>
                    </button>
                    <button class="row-delete-btn js-delete-folder" type="button" data-folder-id="${fIdEsc}" title="削除">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                    <button class="row-delete-btn js-org-open-move-folder" type="button" data-folder-id="${fIdEsc}" title="別のフォルダへ移動">
                        <i class="fa-solid fa-folder-open"></i>
                    </button>
                    <button class="sp-folder-menu-btn js-sp-folder-menu-btn" type="button" data-folder-id="${fIdEsc}" title="操作メニュー" aria-label="操作メニュー">
                        <i class="fa-solid fa-ellipsis-vertical"></i>
                    </button>
                    <i class="fa-solid fa-chevron-right"></i>
                </div>
            </div>
            <div class="sp-folder-action-menu ${isMenuOpen ? 'is-open' : ''}" role="menu">
                <button class="sp-folder-action-item js-sp-folder-action" type="button" data-folder-id="${fIdEsc}" data-action="move">
                    <i class="fa-solid fa-folder-open"></i> 別のフォルダへ移動
                </button>
                <button class="sp-folder-action-item js-sp-folder-action" type="button" data-folder-id="${fIdEsc}" data-action="share">
                    <i class="fa-solid fa-share-nodes"></i> フォルダを共有
                </button>
                <button class="sp-folder-action-item js-sp-folder-action" type="button" data-folder-id="${fIdEsc}" data-action="rename">
                    <i class="fa-solid fa-pencil"></i> フォルダ名を編集
                </button>
                <button class="sp-folder-action-item js-sp-folder-action is-danger" type="button" data-folder-id="${fIdEsc}" data-action="delete">
                    <i class="fa-solid fa-trash-can"></i> 削除
                </button>
            </div>
        </div>
    `;
}

// 【機能】長押しドラッグ並び替え（スマホ touch + PC mouse/pointer 両対応）を1回だけ登録する
function bindFolderLongPressSort() {
    ensureFolderOrderSyncHook_();
    applySavedFolderOrdersToAppData_();
    bindSpFolderMenuEvents_();

    if (isFolderLongPressBound_) return;
    isFolderLongPressBound_ = true;

    let holdTimer = null;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let currentOffsetY = 0;
    let fromIndex = -1;
    let targetIndex = -1;
    let stepHeight = 0;
    let rafId = null;
    let pendingY = null;
    let activeRow = null;
    let siblingRows = [];
    let suppressNextClick = false;
    let lastTouchStartAt = 0;

    // タッチ・マウス・ポインターイベントから Y 座標を取得する
    function getClientY_(e) {
        if (e.touches && e.touches.length > 0) return e.touches[0].clientY;
        if (e.changedTouches && e.changedTouches.length > 0) return e.changedTouches[0].clientY;
        return e.clientY;
    }

    // タッチ・マウス・ポインターイベントから X 座標を取得する
    function getClientX_(e) {
        if (e.touches && e.touches.length > 0) return e.touches[0].clientX;
        if (e.changedTouches && e.changedTouches.length > 0) return e.changedTouches[0].clientX;
        return e.clientX;
    }

    // 長押しタイマーを解除する
    function clearHoldTimer_() {
        if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
        }
    }

    // 予約済みのアニメーションフレームをキャンセルする
    function cancelRaf_() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    // ドラッグ中に付与した transform やクラスをすべて元に戻す（DOM上の残留行も一掃）
    function clearVisualStyles_() {
        const targets = new Set([
            ...siblingRows,
            ...document.querySelectorAll('.js-longpress-folder, .is-longpress-sorting, .is-shifting')
        ]);
        targets.forEach(r => {
            if (!r) return;
            r.classList.remove('is-longpress-sorting', 'is-shifting');
            r.style.transform = '';
            r.style.touchAction = '';
        });
        document.body.classList.remove('is-folder-reordering');
    }

    // 掴んでいる行の移動と、移動先にある兄弟行のズラし表示を反映する
    function applyVisualPositions_() {
        if (!activeRow || !siblingRows.length) return;

        siblingRows.forEach((r, i) => {
            if (i === fromIndex) {
                r.style.transform = `translate3d(0, ${currentOffsetY}px, 0) scale(1.015)`;
                return;
            }
            r.classList.add('is-shifting');
            if (targetIndex > fromIndex && i > fromIndex && i <= targetIndex) {
                r.style.transform = `translate3d(0, ${-stepHeight}px, 0)`;
            } else if (targetIndex < fromIndex && i >= targetIndex && i < fromIndex) {
                r.style.transform = `translate3d(0, ${stepHeight}px, 0)`;
            } else {
                r.style.transform = 'translate3d(0, 0, 0)';
            }
        });
    }

    // 毎フレームの描画タイミングでオフセットと移動先インデックスを計算する
    function updateFrame_() {
        rafId = null;
        if (!dragging || pendingY === null || !siblingRows.length) return;

        currentOffsetY = pendingY - startY;
        const shiftedSteps = Math.round(currentOffsetY / stepHeight);
        targetIndex = Math.max(0, Math.min(siblingRows.length - 1, fromIndex + shiftedSteps));
        applyVisualPositions_();
    }

    // 移動イベントハンドラ（長押し成立前はスクロール判定、成立後はドラッグ追従）
    function onMove_(e) {
        const x = getClientX_(e);
        const y = getClientY_(e);

        if (!dragging) {
            if (!activeRow) return;
            if (Math.abs(x - startX) > FOLDER_MOVE_CANCEL_PX_ || Math.abs(y - startY) > FOLDER_MOVE_CANCEL_PX_) {
                clearHoldTimer_();
                activeRow = null;
                detachMoveUpListeners_();
                clearVisualStyles_();
            }
            return;
        }

        if (e.cancelable) {
            e.preventDefault();
        }
        pendingY = y;
        if (!rafId) {
            rafId = requestAnimationFrame(updateFrame_);
        }
    }

    // 終了イベントハンドラ（並び替え確定・保存・状態リセット）
    function onEnd_() {
        clearHoldTimer_();
        detachMoveUpListeners_();
        cancelRaf_();

        const wasDragging = dragging;
        const rowSnapshot = activeRow;
        const fromSnapshot = fromIndex;
        const targetSnapshot = targetIndex;
        const siblingsSnapshot = siblingRows.slice();

        dragging = false;
        activeRow = null;
        siblingRows = [];
        fromIndex = -1;
        targetIndex = -1;
        currentOffsetY = 0;
        pendingY = null;

        clearVisualStyles_();

        if (!wasDragging || !rowSnapshot || !siblingsSnapshot.length) return;

        if (targetSnapshot !== fromSnapshot && targetSnapshot >= 0 && fromSnapshot >= 0) {
            const parentContainer = rowSnapshot.parentElement;
            const parentId = rowSnapshot.getAttribute('data-parent-id') || '';

            // 視覚的な並び順に合わせて配列を組み替え、保存・再描画する
            const reorderedRows = siblingsSnapshot.slice();
            const [movedEl] = reorderedRows.splice(fromSnapshot, 1);
            reorderedRows.splice(targetSnapshot, 0, movedEl);

            const orderedIds = reorderedRows
                .map(el => el.getAttribute('data-folder-id'))
                .filter(Boolean);

            if (parentContainer && orderedIds.length) {
                persistFolderOrderForParent_(parentId, orderedIds);
                if (typeof renderApp === 'function') {
                    renderApp();
                }
            }
        }

        if (suppressNextClick) {
            setTimeout(() => {
                suppressNextClick = false;
            }, 150);
        }
    }

    // 移動・終了・中断用のグローバルリスナーを解除する（登録時と同じオプションを指定）
    function detachMoveUpListeners_() {
        const moveOpts = { passive: false };
        window.removeEventListener('mousemove', onMove_, moveOpts);
        window.removeEventListener('touchmove', onMove_, moveOpts);
        window.removeEventListener('pointermove', onMove_, moveOpts);
        window.removeEventListener('mouseup', onEnd_);
        window.removeEventListener('touchend', onEnd_);
        window.removeEventListener('touchcancel', onEnd_);
        window.removeEventListener('pointerup', onEnd_);
        window.removeEventListener('pointercancel', onEnd_);
        window.removeEventListener('blur', onEnd_);
        window.removeEventListener('contextmenu', onEnd_);
        document.removeEventListener('visibilitychange', onEnd_);
    }

    // 押し始めハンドラ（PC/スマホ共通）
    function onStart_(e) {
        if (e.type === 'touchstart') {
            lastTouchStartAt = Date.now();
        } else if (e.type === 'mousedown' && Date.now() - lastTouchStartAt < 700) {
            // タッチ直後の合成 mousedown による二重初期化を防ぐ
            return;
        }

        if (e.pointerType === 'mouse' && e.button !== undefined && e.button !== 0) return;
        if (e.button !== undefined && e.button !== 0 && !e.touches) return;
        if (e.target.closest('.row-delete-btn, .sp-folder-menu-btn, .sp-folder-action-menu, button, input, textarea, select, .is-inline-renaming')) return;

        const row = e.target.closest('.js-longpress-folder');
        if (!row) return;

        // .flat-row-wrap を挟んだ構造でも兄弟フォルダ行をまとめて取得する
        const listContainer =
            row.closest('.flat-list, .folder-list, .subfolder-list') ||
            (row.parentElement && row.parentElement.parentElement);
        if (!listContainer) return;

        const rows = Array.from(listContainer.querySelectorAll('.js-longpress-folder')).filter(
            el => (el.getAttribute('data-parent-id') || '') === (row.getAttribute('data-parent-id') || '')
        );
        if (rows.length <= 1) return;

        clearHoldTimer_();
        detachMoveUpListeners_();
        cancelRaf_();
        clearVisualStyles_();

        activeRow = row;
        siblingRows = rows;
        startX = getClientX_(e);
        startY = getClientY_(e);
        currentOffsetY = 0;
        pendingY = startY;
        fromIndex = rows.indexOf(row);
        targetIndex = fromIndex;
        dragging = false;
        suppressNextClick = false;

        window.addEventListener('mousemove', onMove_, { passive: false });
        window.addEventListener('touchmove', onMove_, { passive: false });
        window.addEventListener('pointermove', onMove_, { passive: false });
        window.addEventListener('mouseup', onEnd_);
        window.addEventListener('touchend', onEnd_);
        window.addEventListener('touchcancel', onEnd_);
        window.addEventListener('pointerup', onEnd_);
        window.addEventListener('pointercancel', onEnd_);
        window.addEventListener('blur', onEnd_);
        window.addEventListener('contextmenu', onEnd_);
        document.addEventListener('visibilitychange', onEnd_);

        holdTimer = setTimeout(() => {
            if (!activeRow || fromIndex < 0) return;
            const rect = activeRow.getBoundingClientRect();
            // 1行分の高さ（ボーダー・上下パディング込み）を1ステップ幅として扱う
            stepHeight = Math.max(44, rect.height);
            dragging = true;
            suppressNextClick = true;

            activeRow.style.touchAction = 'none';
            activeRow.classList.add('is-longpress-sorting');
            document.body.classList.add('is-folder-reordering');

            if (typeof showToast === 'function') {
                showToast('並び替えを更新中...');
            }
        }, FOLDER_LONG_PRESS_MS_);
    }

    document.addEventListener('touchstart', onStart_, { passive: true });
    document.addEventListener('mousedown', onStart_);

    // 長押し並び替え直後の click イベントをキャプチャ段階で止めて意図しない画面遷移を防ぐ
    document.addEventListener('click', e => {
        if (!suppressNextClick) return;
        if (e.target.closest('.js-longpress-folder')) {
            e.preventDefault();
            e.stopPropagation();
            suppressNextClick = false;
        }
    }, true);
}