// =========================================================
// 【役割】編集処理（詳細描画・インライン編集・名前変更・パスコード設定・ロック解除）
// =========================================================
const inlinePhotoBase64Map = {};
const inlineClearedPhotoMap = {};
const inlineLastSavedSnapshotMap = {};

function normalizeDateInputValue(rawVal) {
    const str = String(rawVal || '').trim();
    if (!str) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const normalized = str.replace(/\//g, '-');
    const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!match) return '';
    const y = match[1];
    const m = match[2].padStart(2, '0');
    const d = match[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function setEditFormDueDateValue_(isoDateStr) {
    const normalized = normalizeDateInputValue(isoDateStr);
    if (typeof window.setItemFormDueDateValue === 'function') {
        window.setItemFormDueDateValue(normalized);
        return;
    }
    const yEl = document.getElementById('f-due-year');
    const mEl = document.getElementById('f-due-month');
    const dEl = document.getElementById('f-due-day');
    const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (yEl && mEl && dEl) {
        yEl.value = match ? match[1] : '';
        mEl.value = match ? match[2] : '';
        dEl.value = match ? match[3] : '';
        return;
    }
    const dueEl = document.getElementById('f-due-date');
    if (dueEl) dueEl.value = normalized;
}

function getInlineDaysInMonth_(yearNum, monthNum) {
    if (!yearNum || !monthNum) return 31;
    return new Date(yearNum, monthNum, 0).getDate();
}

function buildInlineDateSelectHtml_(itemId, isoDateStr) {
    const now = new Date();
    const baseYear = now.getFullYear();
    const startYear = baseYear - 1;
    const endYear = baseYear + 10;

    const normalized = normalizeDateInputValue(isoDateStr);
    const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const selYear = match ? match[1] : '';
    const selMonth = match ? match[2] : '';
    const selDay = match ? match[3] : '';

    const yearList = [];
    for (let y = startYear; y <= endYear; y++) {
        yearList.push(String(y));
    }
    if (selYear && !yearList.includes(selYear)) {
        yearList.push(selYear);
    }

    const yearOptionsHtml = [
        `<option value="" ${selYear === '' ? 'selected' : ''}>--</option>`,
        ...yearList.map(yStr => `<option value="${yStr}" ${selYear === yStr ? 'selected' : ''}>${yStr}</option>`)
    ].join('');

    const monthOptionsHtml = [
        `<option value="" ${selMonth === '' ? 'selected' : ''}>--</option>`,
        ...Array.from({ length: 12 }, (_, idx) => {
            const mNum = idx + 1;
            const val = String(mNum).padStart(2, '0');
            return `<option value="${val}" ${selMonth === val ? 'selected' : ''}>${mNum}</option>`;
        })
    ].join('');

    const yForDays = parseInt(selYear, 10) || baseYear;
    const mForDays = parseInt(selMonth, 10) || (now.getMonth() + 1);
    const maxDay = getInlineDaysInMonth_(yForDays, mForDays);
    const clampedSelDay = selDay ? String(Math.min(parseInt(selDay, 10) || 1, maxDay)).padStart(2, '0') : '';

    const dayOptionsHtml = [
        `<option value="" ${clampedSelDay === '' ? 'selected' : ''}>--</option>`,
        ...Array.from({ length: maxDay }, (_, idx) => {
            const dNum = idx + 1;
            const val = String(dNum).padStart(2, '0');
            return `<option value="${val}" ${clampedSelDay === val ? 'selected' : ''}>${dNum}</option>`;
        })
    ].join('');

    return `
        <div class="due-date-inline-row" data-due-picker="inline-item" data-item-id="${itemId}">
            <select id="inline-year-${itemId}" class="due-date-select js-inline-due-year" data-item-id="${itemId}" aria-label="年">${yearOptionsHtml}</select>
            <span class="due-unit-text">年</span>
            <select id="inline-month-${itemId}" class="due-date-select js-inline-due-month" data-item-id="${itemId}" aria-label="月">${monthOptionsHtml}</select>
            <span class="due-unit-text">月</span>
            <select id="inline-day-${itemId}" class="due-date-select js-inline-due-day" data-item-id="${itemId}" aria-label="日">${dayOptionsHtml}</select>
            <span class="due-unit-text">日</span>
            <button type="button" class="text-action-btn due-clear-btn js-clear-inline-due" data-item-id="${itemId}">クリア</button>
        </div>
    `;
}

function rebuildInlineDaySelect_(cardEl, itemId, preferredDayVal) {
    const now = new Date();
    const baseYear = now.getFullYear();
    const yearEl = cardEl.querySelector(`#inline-year-${CSS.escape(itemId)}`);
    const monthEl = cardEl.querySelector(`#inline-month-${CSS.escape(itemId)}`);
    const dayEl = cardEl.querySelector(`#inline-day-${CSS.escape(itemId)}`);
    if (!dayEl) return;

    const yNum = parseInt((yearEl && yearEl.value) || '', 10) || baseYear;
    const mNum = parseInt((monthEl && monthEl.value) || '', 10) || (now.getMonth() + 1);
    const maxDay = getInlineDaysInMonth_(yNum, mNum);

    const rawCurrent = preferredDayVal !== undefined ? String(preferredDayVal || '') : String(dayEl.value || '');
    const currentNum = rawCurrent ? parseInt(rawCurrent, 10) : 0;
    const nextDayVal = currentNum >= 1 ? String(Math.min(currentNum, maxDay)).padStart(2, '0') : '';

    dayEl.innerHTML = [
        `<option value="" ${nextDayVal === '' ? 'selected' : ''}>--</option>`,
        ...Array.from({ length: maxDay }, (_, idx) => {
            const dNum = idx + 1;
            const val = String(dNum).padStart(2, '0');
            return `<option value="${val}" ${nextDayVal === val ? 'selected' : ''}>${dNum}</option>`;
        })
    ].join('');
    dayEl.value = nextDayVal;
}

function getInlineDueDateValue_(cardEl, itemId) {
    if (!cardEl || !itemId) return '';
    const y = String(cardEl.querySelector(`#inline-year-${CSS.escape(itemId)}`)?.value || '').trim();
    const m = String(cardEl.querySelector(`#inline-month-${CSS.escape(itemId)}`)?.value || '').trim();
    const d = String(cardEl.querySelector(`#inline-day-${CSS.escape(itemId)}`)?.value || '').trim();
    if (!y || !m || !d) return '';
    return normalizeDateInputValue(`${y}-${m}-${d}`);
}

// 【機能】メモ詳細＆アイテム編集一覧画面の描画（各カードをそのまま編集可能なフォーム表示にする）
function renderMemoDetailView() {
    const memo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
    if (!memo) {
        currentMemoId = '';
        renderApp();
        return;
    }

    const titleEl = document.getElementById('active-memo-title');
    if (titleEl) titleEl.textContent = memo.title;

    const passDrawer = document.getElementById('passcode-drawer');
    if (passDrawer) passDrawer.hidden = !isPasscodeDrawerOpen;

    const lockedBox = document.getElementById('memo-locked-box');
    const unlockedWrap = document.getElementById('memo-unlocked-content');
    const locked = isMemoLocked(memo);

    if (lockedBox) lockedBox.hidden = !locked;
    if (unlockedWrap) unlockedWrap.hidden = locked;
    if (locked) return;

    const shareBox = document.getElementById('share-box');
    if (shareBox) {
        shareBox.hidden = !isShareBoxOpen;
        if (isShareBoxOpen) {
            const shareInput = document.getElementById('share-url-input');
            if (shareInput) {
                const url = new URL(window.location.href);
                url.searchParams.set('share', memo.shareToken || memo.memoId);
                shareInput.value = url.toString();
            }
        }
    }

    const formDrawer = document.getElementById('item-form-drawer');
    if (formDrawer) formDrawer.hidden = !isItemFormOpen;

    const formTitle = document.getElementById('item-form-title');
    if (formTitle) {
        formTitle.textContent = editingItemId ? 'アイテムを編集' : '新しいアイテムを追加';
    }

    const listEl = document.getElementById('item-list');
    if (!listEl) return;

    const items = (APP_DATA.items || []).filter(it => it.memoId === memo.memoId);
    if (!items.length) {
        listEl.innerHTML = `<div class="empty">アイテムはまだありません。「追加」から登録してみよう。</div>`;
        return;
    }

    // 【機能】各アイテムを、そのまま入力・写真変更ができるフォーム風カードで描画する
    listEl.innerHTML = items.map(item => {
        const boughtClass = item.isBought ? 'bought' : '';
        const itemTitle = item.itemName || item.name || '';
        const itemId = escapeHtml(item.itemId);
        const currentPrio = item.priority || '中';
        const rawDueDate = String((item && (item.dueDate || item.due_date || item.deadline)) || '').trim();
        const itemDueDate = normalizeDateInputValue(rawDueDate);

        // 【機能】中央上部に配置する大きめ画像と「貼り付け」「写真を変更」「クリア」ボタンのHTMLを生成する
        const photoEl = item.imageUrl
            ? `<img id="inline-photo-img-${itemId}" class="detail-sheet-photo" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(itemTitle)}" />`
            : `<div id="inline-photo-img-${itemId}" class="detail-sheet-photo detail-sheet-photo--empty">No Image</div>`;

        return `
            <div class="detail-sheet-card ${boughtClass}" data-item-id="${itemId}">
                <!-- 【機能】カード上部：購入済みチェックとアイテム単位の共有ボタン -->
                <div class="detail-sheet-top" style="display:flex; align-items:center; justify-content:space-between;">
                    <label class="detail-sheet-check">
                        <input type="checkbox" class="js-toggle-bought" data-item-id="${itemId}" ${item.isBought ? 'checked' : ''} />
                        <span>購入済み</span>
                    </label>
                    <button class="btn btn-sm js-share-inline-item" type="button" data-item-id="${itemId}" data-memo-id="${escapeHtml(item.memoId || currentMemoId || '')}">
                        <i class="fa-solid fa-share-nodes"></i> 共有
                    </button>
                </div>

                <!-- 【機能】入力フォームと同じレイアウトで各項目を直接編集できるように配置 -->
                <div class="form-grid detail-sheet-grid">
                    <div class="field field-full detail-sheet-photo-wrap">
                        ${photoEl}
                        <input id="inline-photo-file-${itemId}" class="js-inline-photo-file" data-item-id="${itemId}" type="file" accept="image/*" hidden />
                        <div class="photo-action-row">
                            <button class="btn btn-sm js-paste-inline-photo" type="button" data-item-id="${itemId}">
                                <i class="fa-regular fa-clipboard"></i> 貼り付け
                            </button>
                            <button class="btn btn-sm js-change-inline-photo" type="button" data-item-id="${itemId}">
                                <i class="fa-regular fa-image"></i> 写真を変更
                            </button>
                            <button class="btn btn-sm js-clear-inline-photo" type="button" data-item-id="${itemId}">
                                <i class="fa-regular fa-trash-can"></i> クリア
                            </button>
                        </div>
                    </div>

                    <div class="field">
                        <label for="inline-name-${itemId}">アイテム名 *</label>
                        <input id="inline-name-${itemId}" type="text" value="${escapeHtml(itemTitle)}" placeholder="アイテム名を入力" />
                    </div>

                    <div class="field">
                        <label for="inline-prio-${itemId}">重要度</label>
                        <select id="inline-prio-${itemId}">
                            <option value="高" ${currentPrio === '高' ? 'selected' : ''}>高</option>
                            <option value="中" ${currentPrio === '中' ? 'selected' : ''}>中</option>
                            <option value="低" ${currentPrio === '低' ? 'selected' : ''}>低</option>
                        </select>
                    </div>

                    <div class="field">
                        <label for="inline-place-${itemId}">場所</label>
                        <input id="inline-place-${itemId}" type="text" value="${escapeHtml(item.buyPlace || '')}"/>
                    </div>

                    <div class="field">
                        <label for="inline-year-${itemId}">期限</label>
                        ${buildInlineDateSelectHtml_(itemId, itemDueDate)}
                    </div>

                    <div class="field field-full">
                        <label for="inline-url-${itemId}">商品URL</label>
                        <input id="inline-url-${itemId}" type="url" value="${escapeHtml(item.productUrl || '')}" placeholder="https://..." />
                        ${item.productUrl
                ? `<div class="item-link-wrap"><a class="item-link detail-sheet-link" href="${escapeHtml(item.productUrl)}" target="_blank" rel="noopener noreferrer">商品ページを開く</a></div>`
                : ''}
                    </div>

                    <div class="field field-full">
                        <label for="inline-memo-${itemId}">メモ</label>
                        <textarea id="inline-memo-${itemId}" rows="2">${escapeHtml(item.memo || '')}</textarea>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    // 【機能】各カードの「貼り付け」「写真を変更」「クリア」・ファイル選択・入力欄の自動保存イベントを紐付ける
    if (typeof bindInlineItemEvents === 'function') {
        bindInlineItemEvents(listEl);
    }
}

function buildInlineItemSnapshot(cardEl, itemId) {
    const nameVal = (cardEl.querySelector(`#inline-name-${CSS.escape(itemId)}`)?.value || '').trim();
    const prioVal = cardEl.querySelector(`#inline-prio-${CSS.escape(itemId)}`)?.value || '中';
    const placeVal = (cardEl.querySelector(`#inline-place-${CSS.escape(itemId)}`)?.value || '').trim();
    const dateVal = getInlineDueDateValue_(cardEl, itemId);
    const urlVal = (cardEl.querySelector(`#inline-url-${CSS.escape(itemId)}`)?.value || '').trim();
    const memoVal = (cardEl.querySelector(`#inline-memo-${CSS.escape(itemId)}`)?.value || '').trim();
    const photoVal = inlineClearedPhotoMap[itemId] ? '__CLEARED__' : (inlinePhotoBase64Map[itemId] || '');

    return JSON.stringify({
        nameVal,
        prioVal,
        placeVal,
        dateVal,
        urlVal,
        memoVal,
        photoVal
    });
}

function bindInlineItemEvents(containerEl) {
    if (!containerEl) return;

    const now = new Date();
    const baseYear = now.getFullYear();
    const todayYearVal = String(baseYear);
    const todayMonthVal = String(now.getMonth() + 1).padStart(2, '0');
    const todayDayVal = String(now.getDate()).padStart(2, '0');

    containerEl.querySelectorAll('.detail-sheet-card').forEach(cardEl => {
        const itemId = cardEl.getAttribute('data-item-id');
        if (itemId) {
            inlineLastSavedSnapshotMap[itemId] = buildInlineItemSnapshot(cardEl, itemId);
        }
    });

    // アイテム単位の共有ボタン
    containerEl.querySelectorAll('.js-share-inline-item').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const memoId = btn.getAttribute('data-memo-id') || currentMemoId;
            if (!itemId) return;

            const itemObj = (APP_DATA.items || []).find(it => it.itemId === itemId);
            const memoObj = (APP_DATA.memos || []).find(m => m.memoId === memoId);

            const shareUrl = new URL(window.location.href);
            shareUrl.searchParams.set('share', (memoObj && (memoObj.shareToken || memoObj.memoId)) || memoId || '');
            shareUrl.searchParams.set('item', (itemObj && itemObj.shareToken) || itemId);

            const urlText = shareUrl.toString();

            const shareBox = document.getElementById('share-box');
            const shareInput = document.getElementById('share-url-input');
            if (shareInput) shareInput.value = urlText;
            if (shareBox) shareBox.hidden = false;

            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(urlText);
                    showToast('共有リンクをコピーしました');
                } else {
                    showToast('共有リンクを生成しました');
                }
            } catch (_) {
                showToast('共有リンクを生成しました');
            }
        });
    });

    // 「貼り付け」ボタンからクリップボードの画像を取り込んでプレビュー＆自動保存する
    containerEl.querySelectorAll('.js-paste-inline-photo').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const cardEl = btn.closest('.detail-sheet-card');
            if (!itemId || !cardEl) return;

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
                        const reader = new FileReader();
                        reader.onload = async () => {
                            const dataUrl = String(reader.result || '');
                            if (!dataUrl) return;

                            inlinePhotoBase64Map[itemId] = dataUrl;

                            const currentImg = document.getElementById(`inline-photo-img-${itemId}`);
                            if (currentImg) {
                                if (currentImg.tagName === 'IMG') {
                                    currentImg.src = dataUrl;
                                } else {
                                    const newImg = document.createElement('img');
                                    newImg.id = `inline-photo-img-${itemId}`;
                                    newImg.className = 'detail-sheet-photo';
                                    newImg.src = dataUrl;
                                    newImg.alt = '貼り付けた写真';
                                    currentImg.replaceWith(newImg);
                                }
                            }

                            if (typeof showToast === 'function') {
                                showToast('画像を貼り付けました');
                            }

                            await triggerAutoSaveForCard(cardEl, itemId);
                        };
                        reader.readAsDataURL(blob);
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
    });

    // 「写真を変更」ボタンから隠しファイル input を開く
    containerEl.querySelectorAll('.js-change-inline-photo').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const fileInput = document.getElementById(`inline-photo-file-${itemId}`);
            if (fileInput) fileInput.click();
        });
    });

    // 「クリア」ボタンでインライン画像の選択・貼り付け状態を解除し、No Image に戻して自動保存する
    containerEl.querySelectorAll('.js-clear-inline-photo').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-item-id');
            const cardEl = btn.closest('.detail-sheet-card');
            if (!itemId || !cardEl) return;

            inlinePhotoBase64Map[itemId] = '';
            inlineClearedPhotoMap[itemId] = true;

            const fileInput = document.getElementById(`inline-photo-file-${itemId}`);
            if (fileInput) fileInput.value = '';

            const originalItem = (APP_DATA.items || []).find(it => it.itemId === itemId);
            if (originalItem) {
                originalItem.imageUrl = '';
            }

            const currentImg = document.getElementById(`inline-photo-img-${itemId}`);
            if (currentImg) {
                const emptyDiv = document.createElement('div');
                emptyDiv.id = `inline-photo-img-${itemId}`;
                emptyDiv.className = 'detail-sheet-photo detail-sheet-photo--empty';
                emptyDiv.textContent = 'No Image';
                currentImg.replaceWith(emptyDiv);
            }

            if (typeof showToast === 'function') {
                showToast('写真をクリアしました');
            }

            await triggerAutoSaveForCard(cardEl, itemId);
        });
    });

    // 画像ファイル選択時に Base64 へ変換し、プレビュー更新後に自動保存する
    containerEl.querySelectorAll('.js-inline-photo-file').forEach(input => {
        input.addEventListener('change', async (e) => {
            const itemId = input.getAttribute('data-item-id');
            const cardEl = input.closest('.detail-sheet-card');
            const file = e.target.files && e.target.files[0];
            if (!file || !itemId || !cardEl) return;

            const reader = new FileReader();
            reader.onload = async () => {
                const dataUrl = String(reader.result || '');
                inlinePhotoBase64Map[itemId] = dataUrl;

                const currentImg = document.getElementById(`inline-photo-img-${itemId}`);
                if (currentImg) {
                    if (currentImg.tagName === 'IMG') {
                        currentImg.src = dataUrl;
                    } else {
                        const newImg = document.createElement('img');
                        newImg.id = `inline-photo-img-${itemId}`;
                        newImg.className = 'detail-sheet-photo';
                        newImg.src = dataUrl;
                        newImg.alt = '選択中の写真';
                        currentImg.replaceWith(newImg);
                    }
                }

                await triggerAutoSaveForCard(cardEl, itemId);
            };
            reader.readAsDataURL(file);
        });
    });

    // カード内の年・月・日プルダウン＆クリアボタンの連動と自動保存
    containerEl.querySelectorAll('.detail-sheet-card').forEach(cardEl => {
        const itemId = cardEl.getAttribute('data-item-id');
        if (!itemId) return;

        const yearEl = cardEl.querySelector(`#inline-year-${CSS.escape(itemId)}`);
        const monthEl = cardEl.querySelector(`#inline-month-${CSS.escape(itemId)}`);
        const dayEl = cardEl.querySelector(`#inline-day-${CSS.escape(itemId)}`);
        const clearDueBtn = cardEl.querySelector('.js-clear-inline-due');

        const ensureTodayOnOpenInline = (targetEl) => {
            if (!targetEl || targetEl.value) return;
            if (targetEl === yearEl) {
                targetEl.value = todayYearVal;
                rebuildInlineDaySelect_(cardEl, itemId, dayEl ? dayEl.value : '');
            } else if (targetEl === monthEl) {
                targetEl.value = todayMonthVal;
                rebuildInlineDaySelect_(cardEl, itemId, dayEl ? dayEl.value : '');
            } else if (targetEl === dayEl) {
                rebuildInlineDaySelect_(cardEl, itemId, todayDayVal);
            }
        };

        [yearEl, monthEl, dayEl].forEach(el => {
            if (!el) return;
            el.addEventListener('pointerdown', () => ensureTodayOnOpenInline(el));
            el.addEventListener('focus', () => ensureTodayOnOpenInline(el));
        });

        if (yearEl) {
            yearEl.addEventListener('change', async () => {
                if (yearEl.value && monthEl && !monthEl.value) {
                    monthEl.value = todayMonthVal;
                }
                if (yearEl.value && dayEl && !dayEl.value) {
                    rebuildInlineDaySelect_(cardEl, itemId, todayDayVal);
                } else {
                    rebuildInlineDaySelect_(cardEl, itemId, dayEl ? dayEl.value : '');
                }
                await triggerAutoSaveForCard(cardEl, itemId);
            });
        }

        if (monthEl) {
            monthEl.addEventListener('change', async () => {
                if (monthEl.value && yearEl && !yearEl.value) {
                    yearEl.value = todayYearVal;
                }
                if (monthEl.value && dayEl && !dayEl.value) {
                    rebuildInlineDaySelect_(cardEl, itemId, todayDayVal);
                } else {
                    rebuildInlineDaySelect_(cardEl, itemId, dayEl ? dayEl.value : '');
                }
                await triggerAutoSaveForCard(cardEl, itemId);
            });
        }

        if (dayEl) {
            dayEl.addEventListener('change', async () => {
                if (dayEl.value && yearEl && !yearEl.value) {
                    yearEl.value = todayYearVal;
                }
                if (dayEl.value && monthEl && !monthEl.value) {
                    monthEl.value = todayMonthVal;
                }
                await triggerAutoSaveForCard(cardEl, itemId);
            });
        }

        if (clearDueBtn) {
            clearDueBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (yearEl) yearEl.value = '';
                if (monthEl) monthEl.value = '';
                rebuildInlineDaySelect_(cardEl, itemId, '');
                await triggerAutoSaveForCard(cardEl, itemId);
            });
        }

        // テキスト・URL・メモはフォーカスが外れたとき、セレクト・日付は変更されたときに自動保存
        cardEl.addEventListener('focusout', async (e) => {
            const target = e.target;
            if (!target) return;
            if (target.matches('input[type="text"], input[type="url"], textarea')) {
                await triggerAutoSaveForCard(cardEl, itemId);
            }
        });

        cardEl.addEventListener('change', async (e) => {
            const target = e.target;
            if (!target) return;
            if (target.matches('select, input[type="date"]')) {
                await triggerAutoSaveForCard(cardEl, itemId);
            }
        });
    });
}

async function triggerAutoSaveForCard(cardEl, itemId) {
    const nextSnapshot = buildInlineItemSnapshot(cardEl, itemId);
    if (inlineLastSavedSnapshotMap[itemId] === nextSnapshot) {
        return;
    }

    const nameVal = (cardEl.querySelector(`#inline-name-${CSS.escape(itemId)}`)?.value || '').trim();
    if (!nameVal) {
        showToast('アイテム名を入力してください');
        return;
    }

    if (typeof handleSaveInlineItem === 'function') {
        await handleSaveInlineItem(itemId);
        inlineLastSavedSnapshotMap[itemId] = buildInlineItemSnapshot(cardEl, itemId);
    }
}

async function handleSaveInlineItem(itemId) {
    const cardEl = document.querySelector(`.detail-sheet-card[data-item-id="${CSS.escape(itemId)}"]`);
    const nameInput = document.getElementById(`inline-name-${itemId}`);
    const itemName = nameInput ? nameInput.value.trim() : '';
    if (!itemName) {
        showToast('アイテム名を入力してね');
        return;
    }

    const originalItem = (APP_DATA.items || []).find(it => it.itemId === itemId);
    const priority = (document.getElementById(`inline-prio-${itemId}`) || {}).value || '中';
    const buyPlace = ((document.getElementById(`inline-place-${itemId}`) || {}).value || '').trim();
    const dueDate = cardEl
        ? getInlineDueDateValue_(cardEl, itemId)
        : normalizeDateInputValue(((document.getElementById(`inline-date-${itemId}`) || {}).value || '').trim());
    const productUrl = ((document.getElementById(`inline-url-${itemId}`) || {}).value || '').trim();
    const memoText = ((document.getElementById(`inline-memo-${itemId}`) || {}).value || '').trim();

    const isCleared = Boolean(inlineClearedPhotoMap[itemId]);
    const newBase64 = isCleared ? '' : (inlinePhotoBase64Map[itemId] || '');
    const keepImageUrl = (!isCleared && !newBase64 && originalItem && originalItem.imageUrl) ? originalItem.imageUrl : '';

    try {
        if (originalItem) {
            originalItem.itemName = itemName;
            originalItem.name = itemName;
            originalItem.priority = priority;
            originalItem.buyPlace = buyPlace;
            originalItem.dueDate = dueDate;
            originalItem.productUrl = productUrl;
            originalItem.memo = memoText;
            if (isCleared || newBase64) {
                originalItem.imageUrl = newBase64;
            }
        }
        if (typeof saveCachedAppData === 'function') {
            saveCachedAppData(APP_DATA);
        }

        showToast('更新中…');
        const payload = {
            itemId,
            memoId: currentMemoId,
            itemName,
            priority,
            buyPlace,
            dueDate,
            productUrl,
            imageUrl: keepImageUrl,
            newPhotoBase64: newBase64,
            clearPhoto: isCleared,
            memo: memoText,
            ownerId: APP_OWNER_ID
        };

        await apiPost('saveShoppingItem', payload);
        delete inlinePhotoBase64Map[itemId];
        delete inlineClearedPhotoMap[itemId];

        if (cardEl) {
            inlineLastSavedSnapshotMap[itemId] = buildInlineItemSnapshot(cardEl, itemId);
        }

        renderSearchResults();
        showToast('保存しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

function fillItemFormForEdit(itemId) {
    const item = (APP_DATA.items || []).find(it => it.itemId === itemId);
    if (!item) return;
    editingItemId = item.itemId;
    isItemFormOpen = true;
    pendingPhotoBase64 = '';

    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v || '';
    };
    setVal('f-item-name', item.itemName || item.name);
    setVal('f-priority', item.priority || '中');
    setVal('f-buy-place', item.buyPlace);
    setEditFormDueDateValue_(item.dueDate);
    setVal('f-product-url', item.productUrl);
    setVal('f-memo', item.memo);

    const wrap = document.getElementById('photo-preview-wrap');
    const img = document.getElementById('photo-preview-img');
    const currentImgUrl = item.imageUrl || item.photoUrl || '';
    if (currentImgUrl && wrap && img) {
        img.src = currentImgUrl;
        wrap.hidden = false;
    } else if (wrap) {
        wrap.hidden = true;
    }
    renderApp();
}

async function handleSaveFolderPasscode(newCode) {
    const activeFolder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const code = String(newCode || '').trim();

    showToast(code ? 'パスコード設定中...' : 'パスコード解除中...');

    try {
        const res = await apiPost('saveFolderPasscode', {
            folderId: activeFolder.folderId,
            passcode: code
        });
        applyAppDataResponse(res);
        isFolderPasscodeDrawerOpen = false;
        renderApp();
        showToast(code ? 'パスコードを設定しました' : 'パスコードを解除しました');
    } catch (err) {
        showToast('エラー: ' + err.message);
    }
}

function handleUnlockFolder() {
    const activeFolder = (APP_DATA.folders || []).find(f => f.folderId === currentFolderId);
    if (!activeFolder) return;
    const input = document.getElementById('unlock-folder-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeFolder.passcode || '')) {
        unlockedFolderIds.add(activeFolder.folderId);
        if (input) input.value = '';
        renderApp();
        showToast('ロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

function handleUnlockMemo() {
    const activeMemo = (APP_DATA.memos || []).find(m => m.memoId === currentMemoId);
    if (!activeMemo) return;
    const input = document.getElementById('unlock-passcode-input');
    const entered = (input && input.value || '').trim();
    if (entered && entered === String(activeMemo.passcode || '')) {
        unlockedMemoIds.add(activeMemo.memoId);
        if (input) input.value = '';
        renderApp();
        showToast('ロックを解除しました');
    } else {
        showToast('パスコードが違います');
    }
}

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

function handleRenameMemo(memoId) {
    const memo = (APP_DATA.memos || []).find(m => m.memoId === memoId);
    if (!memo) return;

    editingMemoId = memo.memoId;
    isDirectMemoDrawerOpen = true;

    const clearIds = ['dm-buy-place', 'dm-product-url', 'dm-photo-file', 'dm-memo'];
    clearIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    if (typeof window.resetDirectMemoDueDatePicker === 'function') {
        window.resetDirectMemoDueDatePicker();
    } else {
        const dueEl = document.getElementById('dm-due-date');
        if (dueEl) dueEl.value = '';
    }

    const nameEl = document.getElementById('dm-item-name');
    if (nameEl) {
        nameEl.value = memo.title || '';
    }

    const prioEl = document.getElementById('dm-priority');
    if (prioEl) prioEl.value = '中';

    const previewWrap = document.getElementById('dm-photo-preview-wrap');
    if (previewWrap) previewWrap.hidden = true;

    renderApp();

    if (typeof syncDirectMemoDrawerTitle === 'function') {
        syncDirectMemoDrawerTitle();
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