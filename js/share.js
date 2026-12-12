// =========================================================
// 【役割】共有ビュー描画・共有リンクモーダル／ボックス制御
// =========================================================
function setSharedViewMode(isShared) {
    const sharedView = document.getElementById('shared-view');
    const searchInput = document.getElementById('search-all-input');
    const searchSection = document.querySelector('.search-stack') || (searchInput ? searchInput.closest('section, div') : null);
    const breadcrumb = document.getElementById('breadcrumb');
    const folderView = document.getElementById('folder-view');
    const folderContentsView = document.getElementById('folder-contents-view');
    const memoDetailPanel = document.getElementById('memo-detail-panel');

    if (sharedView) sharedView.hidden = !isShared;
    [searchSection, breadcrumb, folderView, folderContentsView, memoDetailPanel].forEach(el => {
        if (!el) return;
        el.hidden = isShared;
        el.style.display = isShared ? 'none' : '';
    });
}

function renderSharedView(sharedData) {
    const sharedView = document.getElementById('shared-view');
    if (!sharedView) return;

    setSharedViewMode(true);

    const titleEl = document.getElementById('shared-title');
    const noteEl = document.getElementById('shared-note');
    const itemsEl = document.getElementById('shared-items');

    if (!sharedData || sharedData.found === false) {
        if (titleEl) titleEl.textContent = '共有リンクが見つかりません';
        if (itemsEl) itemsEl.innerHTML = `<div class="empty">リンクが無効か、共有が解除されています。</div>`;
        return;
    }

    const memo = sharedData.memo || {};
    const items = Array.isArray(sharedData.items) ? sharedData.items : [];

    if (titleEl) titleEl.textContent = memo.title || '共有メモ';
    if (noteEl) {
        noteEl.textContent = memo.note || '';
        noteEl.hidden = !memo.note;
    }

    if (!itemsEl) return;
    if (!items.length) {
        itemsEl.innerHTML = `<div class="empty">登録されているアイテムはありません。</div>`;
        return;
    }

    const cardsHtml = items.map(it => {
        const nameText = it.itemName || it.name || '名称未設定';
        const imgUrl = it.imageUrl || it.photoUrl || '';
        const prioText = it.priority || '中';
        const placeText = it.buyPlace || '—';
        const dueDateText = it.dueDate || '—';
        const rawUrl = String(it.productUrl || '').trim();
        const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
        const memoText = it.memo || '—';
        const boughtText = it.isBought ? '購入済み' : '未購入';

        return `
            <div class="shared-detail-card ${it.isBought ? 'bought' : ''}">
                <div class="shared-detail-status-row">
                    <span class="shared-detail-status">${escapeHtml(boughtText)}</span>
                </div>

                ${imgUrl ? `
                    <div class="shared-detail-image-wrap">
                        <img class="shared-detail-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(nameText)}" />
                    </div>
                ` : `
                    <div class="shared-detail-image-wrap">
                        <div class="shared-detail-image shared-detail-image--empty">画像なし</div>
                    </div>
                `}

                <div class="shared-detail-grid">
                    <div class="shared-detail-field">
                        <div class="shared-detail-label">アイテム名</div>
                        <div class="shared-detail-box">${escapeHtml(nameText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">重要度</div>
                        <div class="shared-detail-box">${escapeHtml(prioText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">場所</div>
                        <div class="shared-detail-box">${escapeHtml(placeText)}</div>
                    </div>

                    <div class="shared-detail-field">
                        <div class="shared-detail-label">期限</div>
                        <div class="shared-detail-box">${escapeHtml(dueDateText)}</div>
                    </div>
                </div>

                ${safeUrl ? `
                    <div class="shared-detail-url-block">
                        <div class="shared-detail-label">商品URL</div>
                        <div class="shared-detail-url-text">${escapeHtml(safeUrl)}</div>
                        <a class="shared-detail-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">商品ページを開く</a>
                    </div>
                ` : `
                    <div class="shared-detail-url-block">
                        <div class="shared-detail-label">商品URL</div>
                        <div class="shared-detail-url-text">—</div>
                    </div>
                `}

                <div class="shared-detail-memo-block">
                    <div class="shared-detail-label">メモ</div>
                    <div class="shared-detail-box shared-detail-memo-box">${escapeHtml(memoText)}</div>
                </div>
            </div>
        `;
    }).join('');

    itemsEl.innerHTML = `<div class="shared-detail-list">${cardsHtml}</div>`;
}

const SHARED_CACHE_TTL_MS = 5 * 60 * 1000;

function getSharedCacheKey(shareToken, itemIdParam) {
    return `shopping_memo_shared_v1:${shareToken}:${itemIdParam || 'ALL'}`;
}

function loadCachedSharedData(shareToken, itemIdParam) {
    try {
        const raw = sessionStorage.getItem(getSharedCacheKey(shareToken, itemIdParam));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.data) return null;
        if (Date.now() - parsed.savedAt > SHARED_CACHE_TTL_MS) {
            sessionStorage.removeItem(getSharedCacheKey(shareToken, itemIdParam));
            return null;
        }
        return parsed.data;
    } catch (_) {
        return null;
    }
}

function saveCachedSharedData(shareToken, itemIdParam, data) {
    try {
        if (!data || data.found === false) return;
        sessionStorage.setItem(
            getSharedCacheKey(shareToken, itemIdParam),
            JSON.stringify({ savedAt: Date.now(), data })
        );
    } catch (_) { }
}

function copyShareUrl() {
    const input = document.getElementById('share-url-input');
    if (!input || !input.value) return;
    navigator.clipboard?.writeText(input.value).catch(() => { });
    input.select();
    showToast('共有リンクをコピーしました');
}

function buildSharedFolderPayload(token, sourceData) {
    const cleanToken = String(token || '').trim();
    const data = sourceData || (typeof APP_DATA !== 'undefined' ? APP_DATA : {}) || {};
    const folders = data.folders || [];
    const memos = data.memos || [];
    const items = data.items || [];

    const matchedFolder = folders.find(f =>
        (f.shareToken && String(f.shareToken) === cleanToken) ||
        String(f.folderId) === cleanToken
    );

    if (!matchedFolder) {
        return { found: false, isFolderShare: true, folder: null, subfolders: [], memos: [], items: [] };
    }

    const targetFolderIds = new Set([String(matchedFolder.folderId)]);
    const subfolders = [];
    let added = true;
    while (added) {
        added = false;
        folders.forEach(f => {
            const fid = String(f.folderId);
            const pid = String(f.parentId || '');
            if (pid && targetFolderIds.has(pid) && !targetFolderIds.has(fid)) {
                targetFolderIds.add(fid);
                subfolders.push(f);
                added = true;
            }
        });
    }

    const sharedMemos = memos.filter(m => targetFolderIds.has(String(m.folderId || '')));
    const memoIdSet = new Set(sharedMemos.map(m => String(m.memoId)));
    const sharedItems = items.filter(it => memoIdSet.has(String(it.memoId || '')));

    const firstMemo = sharedMemos[0] || null;
    const firstMemoItems = firstMemo
        ? sharedItems.filter(it => String(it.memoId) === String(firstMemo.memoId))
        : sharedItems;

    return {
        found: true,
        isFolderShare: true,
        folder: matchedFolder,
        subfolders,
        memos: sharedMemos,
        items: sharedItems,
        memo: {
            memoId: firstMemo ? String(firstMemo.memoId) : String(matchedFolder.folderId),
            title: String(matchedFolder.name || '共有フォルダ'),
            note: ''
        },
        defaultItems: firstMemoItems
    };
}

const sharedFolderViewState_ = {
    payload: null,
    mode: 'list',
    selectedMemoId: '',
    selectedFolderId: '',
    unlockedIds: new Set()
};

function escapeSharedText_(val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function renderSharedFolderExplorer_() {
    const state = sharedFolderViewState_;
    const payload = state.payload;
    if (!payload) return;

    const titleEl = document.getElementById('shared-title');
    const itemsEl = document.getElementById('shared-items');
    if (!itemsEl) return;

    if (!payload.found) {
        if (titleEl) titleEl.textContent = '共有リンクが見つかりません';
        itemsEl.innerHTML = `<div class="empty">この共有リンクは無効か、共有が解除されています。</div>`;
        return;
    }

    const rootFolder = payload.folder || {};
    const rootFolderId = String(rootFolder.folderId || '');
    const requiredPasscode = String(rootFolder.passcode || '').trim();
    const isUnlocked =
        Boolean(rootFolderId && sharedFolderViewState_.unlockedIds.has(rootFolderId)) ||
        (typeof unlockedFolderIds !== 'undefined' && rootFolderId && unlockedFolderIds.has(rootFolderId));

    if (requiredPasscode && !isUnlocked) {
        itemsEl.innerHTML = `
            <div class="drawer-box" style="margin-top:12px;">
                <div class="share-box-label">
                    <i class="fa-solid fa-lock"></i> この共有フォルダはパスコードで保護されています
                </div>
                <div class="inline-form">
                    <input id="shared-folder-passcode-input" type="password" inputmode="numeric" placeholder="パスコードを入力" />
                    <button id="btn-unlock-shared-folder" class="btn btn-primary btn-sm" type="button">解除</button>
                </div>
            </div>
        `;
        return;
    }

    const subfolders = payload.subfolders || [];
    const allMemos = payload.memos || [];
    const allItems = payload.items || [];

    if (titleEl) {
        titleEl.textContent = rootFolder.name ? String(rootFolder.name) : '共有フォルダ';
    }

    const currentActiveFolderId = String(state.selectedFolderId || state.currentFolderId || rootFolderId);
    const visibleSubfolders = subfolders.filter(sf => String(sf.parentId || '') === currentActiveFolderId);
    const visibleMemos = allMemos.filter(m => String(m.folderId || '') === currentActiveFolderId);

    const canGoBackFolder = Boolean(currentActiveFolderId && rootFolderId && currentActiveFolderId !== rootFolderId);
    const currentFolderObj = subfolders.find(sf => String(sf.folderId) === currentActiveFolderId) || null;
    const backTargetFolderId = currentFolderObj && currentFolderObj.parentId
        ? String(currentFolderObj.parentId)
        : rootFolderId;

    let backBarHtml = '';
    if (state.mode === 'detail') {
        backBarHtml = `
            <div style="margin-bottom:12px;">
                <button type="button" class="btn btn-sm" data-shared-mode="list">
                    <i class="fa-solid fa-chevron-left"></i> 戻る
                </button>
            </div>
        `;
    } else if (canGoBackFolder) {
        backBarHtml = `
            <div style="margin-bottom:12px;">
                <button type="button" class="btn btn-sm" data-shared-folder="${escapeSharedText_(backTargetFolderId)}">
                    <i class="fa-solid fa-chevron-left"></i> 戻る
                </button>
            </div>
        `;
    }

    const subfoldersSectionHtml = `
        <div class="shared-section-block" style="margin-bottom:18px;">
            <div style="font-size:13px; font-weight:600; margin-bottom:8px;">サブフォルダ</div>
            ${visibleSubfolders.length
            ? `<div style="display:flex; flex-direction:column; gap:6px;">
                    ${visibleSubfolders.map(sf => {
                const sid = String(sf.folderId);
                return `
                            <div data-shared-folder="${escapeSharedText_(sid)}" style="cursor:pointer; padding:10px 12px; border-radius:8px; border:1px solid rgba(0,0,0,0.08); background:#fff; display:flex; align-items:center; justify-content:space-between;">
                                <span style="display:inline-flex; align-items:center; gap:8px;">
                                    <i class="fa-regular fa-folder folder-icon" style="color:var(--primary, #d66a84);"></i>
                                    <span style="font-weight:700; font-size:14px;">${escapeSharedText_(sf.name || 'サブフォルダ')}</span>
                                </span>
                                <i class="fa-solid fa-chevron-right" style="opacity:0.45; font-size:12px;"></i>
                            </div>
                        `;
            }).join('')}
                </div>`
            : `<div style="font-size:12px; opacity:0.65;">サブフォルダはありません</div>`
        }
        </div>
    `;

    if (state.mode === 'list') {
        const memosSectionHtml = `
            <div class="shared-section-block">
                <div style="font-size:13px; font-weight:600; margin-bottom:8px;">メモ</div>
                ${visibleMemos.length
                ? `<div class="shared-memo-grid">
                        ${visibleMemos.map(m => {
                    const mid = String(m.memoId);
                    const memoItems = allItems.filter(it => String(it.memoId) === mid);
                    const firstItem = memoItems[0] || null;
                    const thumb = firstItem && (firstItem.imageUrl || firstItem.photoUrl || firstItem.image || firstItem.img);
                    const priority = m.priority || m.importance || (firstItem && (firstItem.priority || firstItem.importance)) || '中';
                    const isChecked = Boolean(
                        m.isChecked || m.checked || m.isBought ||
                        (memoItems.length > 0 && memoItems.every(it => Boolean(it.isBought || it.checked)))
                    );
                    return `
                                <div class="shared-memo-card" data-shared-open-memo="${escapeSharedText_(mid)}" style="cursor:pointer; border-radius:10px; border:1px solid rgba(0,0,0,0.08); background:#fff; overflow:hidden; padding:8px;">
                                    <div style="width:100%; aspect-ratio:1/1; border-radius:6px; background:rgba(0,0,0,0.04); display:flex; align-items:center; justify-content:center; overflow:hidden; margin-bottom:8px; font-size:12px; opacity:0.6;">
                                        ${thumb
                            ? `<img src="${escapeSharedText_(thumb)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
                            : `<span>No Image</span>`
                        }
                                    </div>
                                    <div class="memo-card-title-row">
                                        <span class="memo-check-hitarea memo-check-hitarea--readonly" aria-hidden="true">
                                            <input
                                                type="checkbox"
                                                class="memo-quick-check memo-quick-check--readonly"
                                                ${isChecked ? 'checked' : ''}
                                                disabled
                                                tabindex="-1"
                                            />
                                        </span>
                                        <span class="memo-card-title-text">${escapeSharedText_(m.title || '無題のメモ')}</span>
                                    </div>
                                    <div style="margin-top:6px;">
                                        <span class="priority-badge" style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:#e6b43b; color:#fff;">重要度: ${escapeSharedText_(priority)}</span>
                                    </div>
                                </div>
                            `;
                }).join('')}
                    </div>`
                : `<div style="font-size:12px; opacity:0.65;">メモはありません</div>`
            }
            </div>
        `;

        itemsEl.innerHTML = backBarHtml + subfoldersSectionHtml + memosSectionHtml;
        return;
    }

    const currentMemo =
        allMemos.find(m => String(m.memoId) === String(state.selectedMemoId)) ||
        visibleMemos[0] ||
        null;

    if (!currentMemo) {
        itemsEl.innerHTML = backBarHtml + `<div class="empty">詳細を表示するメモがありません。</div>`;
        return;
    }

    const detailItems = allItems.filter(it => String(it.memoId) === String(currentMemo.memoId));
    const detailCardsHtml = detailItems.length
        ? detailItems.map(it => {
            const isBoughtNow = Boolean(
                it.isBought || it.bought || it.isPurchased ||
                it.status === '購入済み' || it.purchaseStatus === '購入済み'
            );
            const status = it.status || it.purchaseStatus || (isBoughtNow ? '購入済み' : '未購入');
            const thumb = it.imageUrl || it.photoUrl || it.image || it.img || '';
            const itemName = it.name || it.title || it.itemName || '—';
            const priority = it.priority || it.importance || currentMemo.priority || '—';
            const shop = it.shop || it.place || it.store || it.site || '—';
            const deadline = it.deadline || it.dueDate || '—';
            const rawUrl = String(it.url || it.itemUrl || it.productUrl || '').trim();
            const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
            const memoText = it.memo || it.note || currentMemo.note || '';

            return `
                <div class="shared-detail-card">
                    <div class="shared-detail-status-row">
                        <span class="shared-detail-status">${escapeSharedText_(status)}</span>
                    </div>

                    ${thumb ? `
                        <div class="shared-detail-image-wrap">
                            <img src="${escapeSharedText_(thumb)}" alt="" class="shared-detail-image" />
                        </div>
                    ` : ''}

                    <div class="shared-detail-grid">
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">アイテム名</div>
                            <div class="shared-detail-box">${escapeSharedText_(itemName)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">重要度</div>
                            <div class="shared-detail-box">${escapeSharedText_(priority)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">場所</div>
                            <div class="shared-detail-box">${escapeSharedText_(shop)}</div>
                        </div>
                        <div class="shared-detail-field">
                            <div class="shared-detail-label">期限</div>
                            <div class="shared-detail-box">${escapeSharedText_(deadline)}</div>
                        </div>
                    </div>

                    ${safeUrl ? `
                        <div class="shared-detail-url-block">
                            <div class="shared-detail-label">商品URL</div>
                            <div class="shared-detail-url-text">${escapeSharedText_(safeUrl)}</div>
                            <a href="${escapeSharedText_(safeUrl)}" target="_blank" rel="noopener noreferrer" class="shared-detail-link">商品ページを開く</a>
                        </div>
                    ` : ''}

                    <div class="shared-detail-memo-block">
                        <div class="shared-detail-label">メモ</div>
                        <div class="shared-detail-box shared-detail-memo-box">${escapeSharedText_(memoText)}</div>
                    </div>
                </div>
            `;
        }).join('')
        : `<div class="empty">このメモにはアイテムがありません。</div>`;

    itemsEl.innerHTML = backBarHtml + `<div class="shared-detail-list">${detailCardsHtml}</div>`;
}

async function copyShareText_(text, inputEl) {
    if (!text) return false;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (_) { }
    if (inputEl) {
        inputEl.focus();
        inputEl.select();
        try {
            return document.execCommand('copy');
        } catch (_) {
            return false;
        }
    }
    return false;
}

async function openFolderShareModal_(shareUrl, folderName) {
    const modal = document.getElementById('folder-share-modal');
    const titleEl = document.getElementById('folder-share-modal-title');
    const input = document.getElementById('folder-share-modal-url-input');

    const plainName = folderName ? String(folderName) : '';
    if (titleEl) {
        titleEl.textContent = plainName ? `${plainName} の共有リンク` : 'このフォルダ専用の共有リンク';
    }
    if (input) {
        input.value = shareUrl;
    }
    if (modal) {
        modal.hidden = false;
        modal.style.display = 'flex';
    }

    await copyShareText_(shareUrl, input);
}

function closeFolderShareModal_() {
    const modal = document.getElementById('folder-share-modal');
    if (modal) {
        modal.hidden = true;
        modal.style.display = 'none';
    }
}

async function openFolderShareBox_(shareUrl) {
    const box = document.getElementById('folder-share-box');
    const input = document.getElementById('folder-share-url-input');
    if (input) {
        input.value = shareUrl;
    }
    if (box) {
        box.hidden = false;
        box.style.marginTop = '14px';
    }

    // 【機能】共有ボックスを開いた瞬間に「共有」ボタンを「閉じる」表示へ切り替える
    const toggleShareBtn = document.getElementById('btn-share-current-folder');
    if (toggleShareBtn) {
        toggleShareBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> 閉じる';
    }

    await copyShareText_(shareUrl, input);
}

function syncFolderShareButtonLabel_() {
    const toggleShareBtn = document.getElementById('btn-share-current-folder');
    const folderShareBox = document.getElementById('folder-share-box');
    if (!toggleShareBtn) return;

    const isOpen = Boolean(
        folderShareBox &&
        !folderShareBox.hidden &&
        folderShareBox.style.display !== 'none'
    );

    toggleShareBtn.innerHTML = isOpen
        ? '<i class="fa-solid fa-xmark"></i> 閉じる'
        : '<i class="fa-solid fa-share-nodes"></i> 共有';
}

function closeFolderShareBox_() {
    const box = document.getElementById('folder-share-box');
    if (box) {
        box.hidden = true;
    }
    syncFolderShareButtonLabel_();
}

// 【機能】フォルダ単位の共有状態を切り替え、一覧からはモーダル・中身画面からはボックスの開閉を行う
async function handleToggleFolderShare(folderId, options = {}) {
    const targetFolderId = String(folderId || '').trim();
    if (!targetFolderId) return;

    const useModal = Boolean(options && options.useModal);

    // 【機能】中身画面の共有ボックスがすでに開いている状態で再度「共有」を押したら閉じる
    if (!useModal) {
        const box = document.getElementById('folder-share-box');
        if (box && !box.hidden) {
            closeFolderShareBox_();
            return;
        }
    }

    const folderObj = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId);
    const nextShare = !(folderObj && folderObj.isShared);

    try {
        if (typeof showToast === 'function') {
            showToast('共有リンクを生成中…');
        }

        const res = await apiPost('toggleFolderShare', {
            folderId: targetFolderId,
            enableShare: nextShare
        });

        if (res && res.folders && typeof applyAppDataResponse === 'function') {
            applyAppDataResponse(res);
            if (typeof renderApp === 'function') {
                renderApp();
            }
        }

        const updatedFolder = (APP_DATA.folders || []).find(f => f.folderId === targetFolderId) || folderObj;
        const token = (updatedFolder && (updatedFolder.shareToken || updatedFolder.folderId)) || targetFolderId;
        const shareUrl = new URL(window.location.href);
        shareUrl.searchParams.delete('share');
        shareUrl.searchParams.delete('item');
        shareUrl.searchParams.set('folderShare', token);

        if (useModal) {
            await openFolderShareModal_(shareUrl.toString(), updatedFolder && updatedFolder.name);
        } else {
            await openFolderShareBox_(shareUrl.toString());
        }

        if (typeof showToast === 'function') {
            showToast(nextShare ? '共有リンクを表示＆コピーしました' : 'フォルダ共有をオフにしました');
        }
    } catch (err) {
        if (typeof showToast === 'function') {
            showToast('共有エラー: ' + (err && err.message ? err.message : err));
        }
    }
}