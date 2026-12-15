// =========================================================
// 【役割】メモ一覧の並び替え・メタ情報取得・カード描画
// =========================================================

// 【機能】メモ一覧カードの並べ替え状態（'default' | 'priority' | 'dueDate'）
let memoSortOrder_ = 'default';

function getMemoPriorityRank_(memoItems) {
    const rankMap = { '高': 1, '中': 2, '低': 3 };
    let best = 99;
    (memoItems || []).forEach(it => {
        const p = String((it && it.priority) || '').trim();
        if (rankMap[p] !== undefined && rankMap[p] < best) {
            best = rankMap[p];
        }
    });
    return best;
}

function getMemoEarliestDueDate_(memoItems) {
    let earliestTs = Infinity;
    (memoItems || []).forEach(it => {
        const raw = String((it && (it.dueDate || it.due_date || it.deadline)) || '').trim();
        if (!raw) return;
        const ts = Date.parse(raw);
        if (!Number.isNaN(ts) && ts < earliestTs) {
            earliestTs = ts;
        }
    });
    return earliestTs === Infinity ? null : earliestTs;
}

function getSortedMemos_(memos) {
    const list = Array.isArray(memos) ? [...memos] : [];
    if (memoSortOrder_ === 'default') return list;

    return list.sort((a, b) => {
        const idA = String((a && a.memoId) || '');
        const idB = String((b && b.memoId) || '');
        const itemsA = (APP_DATA.items || []).filter(it => String((it && it.memoId) || '') === idA);
        const itemsB = (APP_DATA.items || []).filter(it => String((it && it.memoId) || '') === idB);

        if (memoSortOrder_ === 'priority') {
            const diff = getMemoPriorityRank_(itemsA) - getMemoPriorityRank_(itemsB);
            if (diff !== 0) return diff;
            return 0;
        }

        if (memoSortOrder_ === 'dueDate') {
            const tsA = getMemoEarliestDueDate_(itemsA);
            const tsB = getMemoEarliestDueDate_(itemsB);
            if (tsA === null && tsB === null) return 0;
            if (tsA === null) return 1;
            if (tsB === null) return -1;
            return tsA - tsB;
        }

        return 0;
    });
}

// 【機能】各メモを正方形サムネイル＋チェック欄付きメモ名＋重要度＋期限のカードブロックに変換する
function renderMemoCardsHtml_(childMemos) {
    return (childMemos || []).map(memo => {
        const memoItems = (APP_DATA.items || []).filter(it => it.memoId === memo.memoId);

        // 【機能】メモ内のアイテムから代表の重要度を取得し、高・中・低に応じたクラスを付ける
        const topPriority = memoItems.length > 0 ? (memoItems[0].priority || '中') : '';
        const priorityLevelClass =
            topPriority === '高' ? 'is-high' :
                topPriority === '低' ? 'is-low' : 'is-mid';
        const priorityBadgeHtml = topPriority
            ? `<span class="memo-card-priority ${priorityLevelClass}">重要度: ${escapeHtml(topPriority)}</span>`
            : '';

        // 【機能】メモ内のアイテムから期限を取得（先頭アイテム優先、なければ他アイテムの最初の期限）
        const itemWithDue = memoItems.find(it => String((it && (it.dueDate || it.due_date || it.deadline)) || '').trim());
        const rawDueDate = itemWithDue
            ? String(itemWithDue.dueDate || itemWithDue.due_date || itemWithDue.deadline).trim()
            : '';
        const formattedDueDate = rawDueDate ? rawDueDate.replace(/-/g, '/') : '';
        const dueDateHtml = formattedDueDate
            ? `<span class="memo-card-due">期限: ${escapeHtml(formattedDueDate)}</span>`
            : '';

        // 【機能】重要度と期限を同一のメタ行にまとめ、スマホでも重要度の右に期限が並ぶようにする
        const metaRowHtml = (priorityBadgeHtml || dueDateHtml)
            ? `<div class="memo-card-meta-row">${priorityBadgeHtml}${dueDateHtml}</div>`
            : '';

        // 【機能】先頭アイテム名があればそれをカード名に使い、なければメモタイトルを使う
        const firstItem = memoItems[0] || null;
        const firstItemName = firstItem ? (firstItem.itemName || firstItem.name || '') : '';
        const cardTitle = firstItemName || memo.title || '';

        // 【機能】メモ内の全アイテムが購入済み（またはメモ自体がチェック済み）ならチェック状態にする
        const isMemoChecked = Boolean(
            memo.isChecked ||
            (memoItems.length > 0 && memoItems.every(it => Boolean(it.isBought)))
        );

        // 【機能】メモに紐づくアイテムから表示用の画像ソースを取得（なければ No Image 表示）
        const firstWithPhoto = memoItems.find(it => it.photoUrl || it.photoBase64 || it.imageUrl || it.photo);
        const photoSrc = firstWithPhoto
            ? (firstWithPhoto.photoUrl || firstWithPhoto.photoBase64 || firstWithPhoto.imageUrl || firstWithPhoto.photo)
            : '';

        const thumbHtml = photoSrc
            ? `<img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(cardTitle)}" />`
            : `<span class="memo-no-image-text">No Image</span>`;

        // 【機能】サブフォルダまとめ移動用の選択モードチェックボックス（選択モード時のみ表示）
        const orgCheckboxHtml = typeof renderOrgMemoCardCheckboxHtml_ === 'function'
            ? renderOrgMemoCardCheckboxHtml_(memo.memoId)
            : '';

        return `
            <div class="memo-card ${isMemoChecked ? 'is-checked' : ''}" data-memo-id="${escapeHtml(memo.memoId)}">
                ${orgCheckboxHtml}
                <div class="memo-card-thumb">
                    ${thumbHtml}
                </div>
                <div class="memo-card-title memo-card-title-row">
                    <label class="memo-check-hitarea" onclick="event.stopPropagation()">
                        <input
                            type="checkbox"
                            class="memo-quick-check js-toggle-memo-check"
                            data-memo-id="${escapeHtml(memo.memoId)}"
                            ${isMemoChecked ? 'checked' : ''}
                            aria-label="メモの購入済みチェック"
                        />
                    </label>
                    <span class="memo-card-title-text">${escapeHtml(cardTitle)}</span>
                </div>
                ${metaRowHtml}
                <div class="memo-card-footer">
                    <div class="memo-card-actions">
                        <button class="row-delete-btn js-delete-memo" type="button" data-memo-id="${escapeHtml(memo.memoId)}" title="削除">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}