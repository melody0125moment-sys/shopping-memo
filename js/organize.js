// =========================================================
// 【役割】メモの一括選択・サブフォルダまとめ移動（ボタン＆ドラッグ＆ドロップ）、
//         およびフォルダ階層移動（サブフォルダ化）
// =========================================================

const ORG_STATE_ = {
  memoSelectMode: false,
  selectedMemoIds: new Set(),
  modalOpen: false,
  modalType: null, // 'move-memos' | 'move-folder'
  targetFolderId: '',
  createSubfolderChecked: false
};

function getOrgSelectedMemoIds_() {
  return Array.from(ORG_STATE_.selectedMemoIds);
}

function resetOrgMemoSelection_() {
  ORG_STATE_.memoSelectMode = false;
  ORG_STATE_.selectedMemoIds.clear();
}

function toggleOrgMemoSelectMode_() {
  ORG_STATE_.memoSelectMode = !ORG_STATE_.memoSelectMode;
  if (!ORG_STATE_.memoSelectMode) {
    ORG_STATE_.selectedMemoIds.clear();
  }
  if (typeof renderApp === 'function') {
    renderApp();
  }
}

// 選択状態を明示的にセットし、画面上のチェックボックスと件数バーを同期する
function setOrgMemoSelected_(memoId, shouldSelect) {
  const id = String(memoId || '');
  if (!id) return;
  if (shouldSelect) {
    ORG_STATE_.selectedMemoIds.add(id);
  } else {
    ORG_STATE_.selectedMemoIds.delete(id);
  }

  document.querySelectorAll(`.js-org-memo-checkbox[data-memo-id="${CSS.escape(id)}"]`).forEach(chk => {
    chk.checked = Boolean(shouldSelect);
  });
  syncOrgSelectionBar_();
}

function toggleOrgMemoSelection_(memoId) {
  const id = String(memoId || '');
  if (!id) return;
  const nextSelected = !ORG_STATE_.selectedMemoIds.has(id);
  setOrgMemoSelected_(id, nextSelected);
}

function syncOrgSelectionBar_() {
  const bar = document.getElementById('org-memo-selection-bar');
  const countEl = document.getElementById('org-selected-count');
  const moveBtn = document.getElementById('org-open-move-memos-btn');
  const count = ORG_STATE_.selectedMemoIds.size;

  if (bar) {
    bar.hidden = !ORG_STATE_.memoSelectMode;
  }
  if (countEl) {
    countEl.textContent = `${count}件選択中`;
  }
  if (moveBtn) {
    moveBtn.disabled = count === 0;
  }
}

// フォルダとその全子孫IDを取得（循環参照防止用）
function getOrgDescendantFolderIds_(folderId) {
  const rootId = String(folderId || '');
  const result = new Set([rootId]);
  let added = true;
  while (added) {
    added = false;
    (APP_DATA.folders || []).forEach(f => {
      const fId = String(f.folderId || '');
      const pId = String(f.parentId || '');
      if (fId && result.has(pId) && !result.has(fId)) {
        result.add(fId);
        added = true;
      }
    });
  }
  return result;
}

// フォルダの深さを計算
function getOrgFolderDepth_(folderId) {
  let depth = 0;
  let curId = String(folderId || '');
  const visited = new Set();
  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const folder = (APP_DATA.folders || []).find(f => String(f.folderId) === curId);
    if (!folder) break;
    depth += 1;
    curId = String(folder.parentId || '');
  }
  return depth;
}

// フォルダ配下の最大子孫深さ（自分自身の深さからの追加階層数）
function getOrgMaxSubtreeExtraDepth_(folderId) {
  const rootDepth = getOrgFolderDepth_(folderId);
  let maxDepth = rootDepth;
  const descendants = getOrgDescendantFolderIds_(folderId);
  descendants.forEach(dId => {
    const d = getOrgFolderDepth_(dId);
    if (d > maxDepth) maxDepth = d;
  });
  return Math.max(0, maxDepth - rootDepth);
}

// 移動先として選べるフォルダ一覧を返す（フォルダ移動時は自分・子孫・深さ超過を除外）
function getOrgCandidateFolders_(options = {}) {
  const { excludeFolderId = '', extraDepth = 0, includeRoot = false } = options;
  const maxDepth = typeof MAX_FOLDER_DEPTH !== 'undefined' ? MAX_FOLDER_DEPTH : 3;
  const excludedIds = excludeFolderId ? getOrgDescendantFolderIds_(excludeFolderId) : new Set();

  const list = [];
  if (includeRoot) {
    list.push({ folderId: '', name: 'ルート（フォルダ一覧）', depth: 0 });
  }

  (APP_DATA.folders || []).forEach(f => {
    const fId = String(f.folderId || '');
    if (!fId || excludedIds.has(fId)) return;
    const destDepth = getOrgFolderDepth_(fId);
    if (destDepth + 1 + extraDepth > maxDepth) return;

    const ancestors = typeof getFolderAncestors === 'function' ? getFolderAncestors(fId) : [];
    const pathLabel = ancestors.length
      ? ancestors.map(a => a.name).join(' / ')
      : f.name;
    list.push({ folderId: fId, name: pathLabel, depth: destDepth });
  });

  return list;
}

// 現在のフォルダ（currentFolderId）の「一つ上の階層」の情報を返す
// canMove: false の場合は、すでにメインフォルダ（ルート直下）にあることを表す
function getOrgParentOnlyCandidate_() {
  const curId = typeof currentFolderId !== 'undefined' ? String(currentFolderId || '') : '';
  const curFolder = curId
    ? (APP_DATA.folders || []).find(f => String(f.folderId) === curId)
    : null;
  const parentId = curFolder ? String(curFolder.parentId || '') : '';

  if (!parentId) {
    return {
      canMove: false,
      folderId: '',
      name: ''
    };
  }

  const parentFolder = (APP_DATA.folders || []).find(f => String(f.folderId) === parentId);
  if (!parentFolder) {
    return {
      canMove: false,
      folderId: '',
      name: ''
    };
  }

  const ancestors = typeof getFolderAncestors === 'function' ? getFolderAncestors(parentId) : [];
  const pathLabel = ancestors.length
    ? ancestors.map(a => a.name).join(' / ')
    : parentFolder.name;

  return {
    canMove: true,
    folderId: String(parentFolder.folderId),
    name: pathLabel
  };
}

// モーダルアクションボタンの表示状態を「OKのみ」または「キャンセル＋移動する」に切り替える
function setOrgModalButtonsMode_(mode) {
  const cancelBtn = document.getElementById('org-cancel-modal-btn');
  const confirmBtn = document.getElementById('org-confirm-modal-btn');

  if (mode === 'ok-only') {
    if (cancelBtn) {
      cancelBtn.hidden = true;
      cancelBtn.style.display = 'none';
    }
    if (confirmBtn) {
      confirmBtn.hidden = false;
      confirmBtn.style.display = '';
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'OK';
      confirmBtn.dataset.orgAction = 'ok-close';
    }
  } else {
    if (cancelBtn) {
      cancelBtn.hidden = false;
      cancelBtn.style.display = '';
    }
    if (confirmBtn) {
      confirmBtn.hidden = false;
      confirmBtn.style.display = '';
      confirmBtn.disabled = false;
      confirmBtn.textContent = '移動する';
      confirmBtn.dataset.orgAction = 'confirm-move';
    }
  }
}

// localStorage のカスタム並び順から指定フォルダIDを除去する
function removeFolderIdFromSavedOrder_(folderId) {
  const targetId = String(folderId || '');
  if (!targetId || typeof loadFolderCustomOrderMap_ !== 'function' || typeof saveFolderCustomOrderMap_ !== 'function') {
    return;
  }
  const map = loadFolderCustomOrderMap_();
  let changed = false;
  Object.keys(map).forEach(key => {
    if (Array.isArray(map[key])) {
      const next = map[key].map(String).filter(id => id !== targetId);
      if (next.length !== map[key].length) {
        map[key] = next;
        changed = true;
      }
    }
  });
  if (changed) {
    saveFolderCustomOrderMap_(map);
  }
}

// メモ一覧セクションのヘッダー横に「選択して移動する」ボタンと一括操作バーを描画する
function renderOrgMemoToolbarHtml_() {
  const count = ORG_STATE_.selectedMemoIds.size;
  const toggleLabel = ORG_STATE_.memoSelectMode ? '選択解除' : '選択して移動する';

  if (!ORG_STATE_.memoSelectMode) {
    return `
      <div class="org-memo-toolbar">
        <button type="button" class="btn btn-sm js-org-toggle-select-mode">
          <i class="fa-regular fa-square-check"></i> ${escapeHtml(toggleLabel)}
        </button>
      </div>
    `;
  }

  return `
    <div id="org-memo-selection-bar" class="org-selection-bar">
      <div class="org-selection-left">
        <button type="button" class="btn btn-sm js-org-toggle-select-mode">
          <i class="fa-solid fa-xmark"></i> ${escapeHtml(toggleLabel)}
        </button>
        <span id="org-selected-count" class="org-selected-count">${count}件選択中</span>
      </div>
      <div class="org-selection-actions">
        <button type="button" id="org-open-move-memos-btn" class="btn btn-sm btn-primary" ${count === 0 ? 'disabled' : ''}>
          <i class="fa-solid fa-arrow-up"></i> 一つ上の階層に移動
        </button>
      </div>
    </div>
  `;
}

// 各メモカードに選択モード用チェックボックスを重ねるHTML
function renderOrgMemoCardCheckboxHtml_(memoId) {
  if (!ORG_STATE_.memoSelectMode) return '';
  const checked = ORG_STATE_.selectedMemoIds.has(String(memoId)) ? 'checked' : '';
  return `
    <label class="org-card-select-overlay">
      <input
        type="checkbox"
        class="js-org-memo-checkbox"
        data-memo-id="${escapeHtml(memoId)}"
        ${checked}
        aria-label="移動対象として選択"
      />
    </label>
  `;
}

// フォルダ行に「別のフォルダへ移動（サブフォルダ化）」ボタンHTMLを返す
function renderOrgFolderMoveButtonHtml_(folderId) {
  return `
    <button
      class="row-delete-btn js-org-open-move-folder"
      type="button"
      data-folder-id="${escapeHtml(folderId)}"
      title="別のフォルダへ移動"
    >
      <i class="fa-solid fa-folder-open"></i>
    </button>
  `;
}

// モーダルを開く（メモ一括移動 または フォルダ移動）
function openOrgModal_(type, targetId = '') {
  const modal = document.getElementById('org-organize-modal');
  const titleEl = document.getElementById('org-modal-title');
  const descEl = document.getElementById('org-modal-desc');
  const destSelect = document.getElementById('org-dest-folder-select');
  const destLabel = destSelect ? modal.querySelector(`label[for="${destSelect.id}"]`) : null;
  const newSubWrap = document.getElementById('org-new-subfolder-wrap');
  const newSubCheckbox = document.getElementById('org-create-subfolder-checkbox');
  const newSubNameInput = document.getElementById('org-new-subfolder-name');

  if (!modal || !destSelect) return;

  if (descEl) {
    descEl.style.whiteSpace = 'pre-line';
  }

  const destFieldWrap = destSelect.closest('.field');
  let parentLabelEl = document.getElementById('org-parent-only-label');
  if (!parentLabelEl && destFieldWrap && destFieldWrap.parentElement) {
    parentLabelEl = document.createElement('div');
    parentLabelEl.id = 'org-parent-only-label';
    parentLabelEl.style.marginBottom = '12px';
    parentLabelEl.style.fontWeight = '700';
    destFieldWrap.parentElement.insertBefore(parentLabelEl, destFieldWrap);
  }

  ORG_STATE_.modalOpen = true;
  ORG_STATE_.modalType = type;
  ORG_STATE_.targetFolderId = targetId;

  if (newSubCheckbox) newSubCheckbox.checked = false;
  if (newSubNameInput) {
    newSubNameInput.value = '';
    newSubNameInput.hidden = true;
  }

  if (type === 'move-memos') {
    const count = ORG_STATE_.selectedMemoIds.size;
    const info = getOrgParentOnlyCandidate_();

    if (titleEl) titleEl.textContent = '一つ上の階層に移動';
    if (newSubWrap) {
      newSubWrap.hidden = true;
      newSubWrap.style.display = 'none';
    }
    if (destFieldWrap) {
      destFieldWrap.hidden = true;
      destFieldWrap.style.display = 'none';
    }
    if (destLabel) destLabel.hidden = true;
    if (destSelect) destSelect.hidden = true;

    if (!info.canMove) {
      if (descEl) {
        descEl.textContent = 'メインフォルダ直下にあるため、これ以上上の階層には移動できません。';
      }
      if (parentLabelEl) {
        parentLabelEl.textContent = '';
        parentLabelEl.hidden = true;
      }
      setOrgModalButtonsMode_('ok-only');
    } else {
      if (descEl) {
        descEl.textContent = `${count}件のメモを一つ上の階層に移動します。`;
      }
      if (parentLabelEl) {
        parentLabelEl.textContent = `移動先：${info.name}`;
        parentLabelEl.hidden = false;
      }
      if (destSelect) {
        destSelect.innerHTML = `<option value="${escapeHtml(info.folderId)}">${escapeHtml(info.name)}</option>`;
        destSelect.value = info.folderId;
      }
      setOrgModalButtonsMode_('move');
    }
  } else if (type === 'move-folder') {
    if (destFieldWrap) {
      destFieldWrap.hidden = false;
      destFieldWrap.style.display = '';
    }
    if (destLabel) destLabel.hidden = false;
    if (destSelect) destSelect.hidden = false;
    if (parentLabelEl) {
      parentLabelEl.textContent = '';
      parentLabelEl.hidden = true;
    }

    const folder = (APP_DATA.folders || []).find(f => String(f.folderId) === String(targetId));
    if (titleEl) titleEl.textContent = 'サブフォルダとして移動';
    if (descEl) {
      descEl.textContent = folder
        ? `「${folder.name}」を入れるフォルダを選んでね。\n（移動先のサブフォルダとして設置されます。）`
        : '入れるフォルダを選んでね。\n（移動先のサブフォルダとして設置されます。）';
    }
    if (newSubWrap) {
      newSubWrap.hidden = true;
      newSubWrap.style.display = 'none';
    }

    const extraDepth = getOrgMaxSubtreeExtraDepth_(targetId);
    const candidates = getOrgCandidateFolders_({
      excludeFolderId: targetId,
      extraDepth,
      includeRoot: false
    });

    if (!candidates.length) {
      if (descEl) {
        descEl.textContent = folder
          ? `「${folder.name}」をサブフォルダとして入れられる他のフォルダがありません。`
          : '移動先として選べるフォルダがありません。';
      }
      if (destFieldWrap) {
        destFieldWrap.hidden = true;
        destFieldWrap.style.display = 'none';
      }
      setOrgModalButtonsMode_('ok-only');
    } else {
      setOrgModalButtonsMode_('move');
      destSelect.innerHTML = candidates
        .map(c => `<option value="${escapeHtml(c.folderId)}">${escapeHtml(c.name)}</option>`)
        .join('');
      const currentParent = folder ? String(folder.parentId || '') : '';
      const matched = candidates.find(c => c.folderId !== currentParent) || candidates[0];
      destSelect.value = matched ? matched.folderId : '';
    }
  }

  modal.hidden = false;
}

function closeOrgModal_() {
  const modal = document.getElementById('org-organize-modal');
  if (modal) {
    modal.hidden = true;
  }
  ORG_STATE_.modalOpen = false;
  ORG_STATE_.modalType = null;
  ORG_STATE_.targetFolderId = '';
}

// 指定したメモID配列を指定フォルダへ移動する共通処理
async function moveMemoIdsToFolder_(memoIds, targetFolderId) {
  const ids = Array.from(new Set((memoIds || []).map(String).filter(Boolean)));
  if (!ids.length) return;

  const destId = String(targetFolderId || '');

  if (typeof showToast === 'function') showToast('メモを移動中…');

  (APP_DATA.memos || []).forEach(m => {
    if (ids.includes(String(m.memoId))) {
      m.folderId = destId;
    }
  });

  if (typeof saveCachedAppData === 'function') {
    saveCachedAppData(APP_DATA);
  }

  if (typeof apiPost === 'function' && typeof getGasUrl === 'function' && getGasUrl()) {
    try {
      const res = await apiPost('moveMemos', {
        memoIds: ids,
        targetFolderId: destId,
        ownerId: typeof APP_OWNER_ID !== 'undefined' ? APP_OWNER_ID : DEFAULT_OWNER_ID
      });
      if (res && typeof applyAppDataResponse === 'function') {
        applyAppDataResponse(res);
      }
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast('サーバー保存に失敗しました: ' + (err && err.message ? err.message : err));
      }
    }
  }

  closeOrgModal_();
  resetOrgMemoSelection_();

  if (destId && typeof selectFolder === 'function') {
    selectFolder(destId);
  } else if (typeof renderApp === 'function') {
    renderApp();
  }
  if (typeof showToast === 'function') {
    showToast('選択したメモを移動しました');
  }
}

// 選択メモを一つ上の階層へ移動実行
async function executeOrgMoveMemos_() {
  const memoIds = getOrgSelectedMemoIds_();
  if (!memoIds.length) return;

  const info = getOrgParentOnlyCandidate_();
  if (!info.canMove) {
    closeOrgModal_();
    return;
  }

  try {
    await moveMemoIdsToFolder_(memoIds, info.folderId);
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast('移動エラー: ' + err.message);
    }
  }
}

// フォルダの移動実行（別フォルダの中へ入れてサブフォルダ化）
async function executeOrgMoveFolder_() {
  const folderId = String(ORG_STATE_.targetFolderId || '');
  const destSelect = document.getElementById('org-dest-folder-select');
  const nextParentId = destSelect ? String(destSelect.value || '') : '';

  if (!folderId) return;
  if (!nextParentId) {
    if (typeof showToast === 'function') showToast('移動先のフォルダを選んでね');
    return;
  }
  if (folderId === nextParentId) {
    if (typeof showToast === 'function') showToast('同じフォルダには移動できません');
    return;
  }

  const folder = (APP_DATA.folders || []).find(f => String(f.folderId) === folderId);
  if (!folder) return;

  try {
    if (typeof showToast === 'function') showToast('フォルダを移動中…');

    folder.parentId = nextParentId;
    removeFolderIdFromSavedOrder_(folderId);

    if (typeof saveCachedAppData === 'function') {
      saveCachedAppData(APP_DATA);
    }

    if (typeof apiPost === 'function' && typeof getGasUrl === 'function' && getGasUrl()) {
      try {
        const res = await apiPost('moveFolder', {
          folderId,
          parentId: nextParentId,
          ownerId: typeof APP_OWNER_ID !== 'undefined' ? APP_OWNER_ID : DEFAULT_OWNER_ID
        });
        if (res && typeof applyAppDataResponse === 'function') {
          applyAppDataResponse(res);
        }
      } catch (err) {
        if (typeof showToast === 'function') {
          showToast('サーバー保存に失敗しました: ' + (err && err.message ? err.message : err));
        }
      }
    }

    closeOrgModal_();

    if (typeof applySavedFolderOrdersToAppData_ === 'function') {
      applySavedFolderOrdersToAppData_();
    }
    if (typeof renderApp === 'function') {
      renderApp();
    }
    if (typeof showToast === 'function') {
      showToast('サブフォルダとして移動しました');
    }
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast('移動エラー: ' + err.message);
    }
  }
}

// 選択モード中のメモカードをサブフォルダ行へドラッグして移動する処理（PC/スマホ pointer + touch 追従対応）
function bindMemoDragToSubfolder_() {
  let dragState = null;

  function clearDropHighlights_() {
    document.querySelectorAll('.org-drop-target').forEach(el => {
      el.classList.remove('org-drop-target');
    });
  }

  function clearDraggingVisuals_(state) {
    if (state) {
      if (state.card) {
        state.card.classList.remove('org-dragging-memo');
        state.card.style.transform = '';
        state.card.style.touchAction = '';
        state.card.style.willChange = '';
      }
      if (Array.isArray(state.followers)) {
        state.followers.forEach(item => {
          const el = item && item.el ? item.el : item;
          if (!el) return;
          el.classList.remove('org-dragging-memo-follower');
          el.style.transform = '';
          el.style.touchAction = '';
          el.style.willChange = '';
        });
      }
    }
    document.querySelectorAll('.org-dragging-memo, .org-dragging-memo-follower').forEach(el => {
      el.classList.remove('org-dragging-memo', 'org-dragging-memo-follower');
      el.style.transform = '';
      el.style.touchAction = '';
      el.style.willChange = '';
    });
  }

  function getEventXY_(e) {
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    if (e.changedTouches && e.changedTouches.length > 0) {
      return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    }
    return { x: e.clientX, y: e.clientY };
  }

  function findDropFolderRowAt_(clientX, clientY) {
    if (typeof clientX !== 'number' || typeof clientY !== 'number') return null;
    const els = document.elementsFromPoint ? document.elementsFromPoint(clientX, clientY) : [];
    for (const el of els) {
      if (!el || !el.closest) continue;
      if (el.closest('.org-dragging-memo, .org-dragging-memo-follower')) continue;
      const row = el.closest('#folder-contents-list .flat-row[data-folder-id]');
      if (row) return row;
    }
    return null;
  }

  function collectFollowerEntries_(primaryMemoId, primaryCard, primaryRect) {
    const entries = [];
    const seen = new Set();
    const selectedIds = Array.from(ORG_STATE_.selectedMemoIds || []);

    selectedIds.forEach(id => {
      if (String(id) === String(primaryMemoId)) return;
      document.querySelectorAll(`.memo-card[data-memo-id="${CSS.escape(String(id))}"]`).forEach(el => {
        if (el === primaryCard || seen.has(el)) return;
        seen.add(el);
        const rect = el.getBoundingClientRect();
        entries.push({
          el,
          offsetToPrimaryX: primaryRect.left - rect.left,
          offsetToPrimaryY: primaryRect.top - rect.top
        });
      });
    });
    return entries;
  }

  function onStart_(e) {
    if (!ORG_STATE_.memoSelectMode) return;
    if (e.pointerType === 'mouse' && e.button !== undefined && e.button !== 0) return;
    if (e.button !== undefined && e.button !== 0 && !e.touches) return;
    if (e.target.closest('.js-delete-memo, .memo-check-hitarea, .js-org-memo-checkbox, .org-card-select-overlay')) return;

    const card = e.target.closest('.memo-card[data-memo-id]');
    if (!card) return;

    const memoId = String(card.getAttribute('data-memo-id') || '');
    if (!memoId) return;

    const pt = getEventXY_(e);
    if (typeof pt.x !== 'number' || typeof pt.y !== 'number') return;

    dragState = {
      card,
      memoId,
      followers: [],
      startX: pt.x,
      startY: pt.y,
      moved: false,
      hoverFolderId: ''
    };
  }

  function onMove_(e) {
    if (!dragState) return;
    const pt = getEventXY_(e);
    if (typeof pt.x !== 'number' || typeof pt.y !== 'number') return;

    const dx = pt.x - dragState.startX;
    const dy = pt.y - dragState.startY;

    if (!dragState.moved && Math.hypot(dx, dy) > 8) {
      dragState.moved = true;
      if (!ORG_STATE_.selectedMemoIds.has(dragState.memoId)) {
        setOrgMemoSelected_(dragState.memoId, true);
      }

      // 変形をかける前の初期座標を基準に、メインカードへ重ねるオフセットを1回だけ算出する
      const primaryRect = dragState.card.getBoundingClientRect();
      dragState.followers = collectFollowerEntries_(dragState.memoId, dragState.card, primaryRect);

      dragState.card.classList.add('org-dragging-memo');
      dragState.card.style.touchAction = 'none';
      dragState.card.style.willChange = 'transform';

      dragState.followers.forEach(item => {
        item.el.classList.add('org-dragging-memo-follower');
        item.el.style.touchAction = 'none';
        item.el.style.willChange = 'transform';
      });
    }

    if (!dragState.moved) return;

    if (e.cancelable) {
      e.preventDefault();
    }

    dragState.card.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.98)`;

    dragState.followers.forEach((item, idx) => {
      const stackStep = Math.min(idx + 1, 4) * 5;
      const moveX = item.offsetToPrimaryX + dx + stackStep;
      const moveY = item.offsetToPrimaryY + dy + stackStep;
      const scale = Math.max(0.92, 0.97 - idx * 0.015);
      item.el.style.transform = `translate3d(${moveX}px, ${moveY}px, 0) scale(${scale})`;
    });

    clearDropHighlights_();
    const targetRow = findDropFolderRowAt_(pt.x, pt.y);
    if (targetRow) {
      targetRow.classList.add('org-drop-target');
      dragState.hoverFolderId = String(targetRow.getAttribute('data-folder-id') || '');
    } else {
      dragState.hoverFolderId = '';
    }
  }

  async function onEnd_(e) {
    if (!dragState) return;
    const state = dragState;
    dragState = null;

    const pt = e ? getEventXY_(e) : null;
    clearDropHighlights_();
    clearDraggingVisuals_(state);

    if (!state.moved) return;

    // ドラッグ完了直後のクリック発火を1回抑止する
    window.__orgSuppressNextCardClickAt_ = Date.now() + 300;

    const dropRow = (pt && typeof pt.x === 'number' && typeof pt.y === 'number')
      ? findDropFolderRowAt_(pt.x, pt.y)
      : null;
    const targetFolderId = String((dropRow && dropRow.getAttribute('data-folder-id')) || state.hoverFolderId || '');

    if (targetFolderId) {
      const idsToMove = ORG_STATE_.selectedMemoIds.size > 0
        ? getOrgSelectedMemoIds_()
        : [state.memoId];
      await moveMemoIdsToFolder_(idsToMove, targetFolderId);
    }
  }

  document.addEventListener('pointerdown', onStart_);
  document.addEventListener('pointermove', onMove_, { passive: false });
  document.addEventListener('pointerup', onEnd_);
  document.addEventListener('pointercancel', onEnd_);

  document.addEventListener('touchstart', onStart_, { passive: true });
  document.addEventListener('touchmove', onMove_, { passive: false });
  document.addEventListener('touchend', onEnd_);
  document.addEventListener('touchcancel', onEnd_);
}

// 整理機能用のイベントを登録
let isOrgEventsBound_ = false;
function bindOrganizeEvents_() {
  if (isOrgEventsBound_) return;
  isOrgEventsBound_ = true;

  bindMemoDragToSubfolder_();

  // ボタンやモーダル操作はキャプチャ段階で先に処理する
  document.addEventListener('click', async e => {
    if (window.__orgSuppressNextCardClickAt_ && Date.now() < window.__orgSuppressNextCardClickAt_) {
      const card = e.target.closest('.memo-card[data-memo-id]');
      if (card) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    if (e.target.closest('.js-org-toggle-select-mode')) {
      e.preventDefault();
      e.stopPropagation();
      toggleOrgMemoSelectMode_();
      return;
    }

    if (e.target.closest('#org-open-move-memos-btn')) {
      e.preventDefault();
      e.stopPropagation();
      if (!ORG_STATE_.selectedMemoIds.size) return;
      openOrgModal_('move-memos');
      return;
    }

    const moveFolderBtn = e.target.closest('.js-org-open-move-folder');
    if (moveFolderBtn) {
      e.preventDefault();
      e.stopPropagation();
      const fId = moveFolderBtn.getAttribute('data-folder-id');
      if (fId) openOrgModal_('move-folder', fId);
      return;
    }

    if (e.target.closest('#org-cancel-modal-btn') || e.target.closest('#org-close-modal-btn')) {
      e.preventDefault();
      e.stopPropagation();
      closeOrgModal_();
      return;
    }

    const modal = document.getElementById('org-organize-modal');
    if (modal && !modal.hidden && e.target === modal) {
      e.preventDefault();
      e.stopPropagation();
      closeOrgModal_();
      return;
    }

    const confirmBtn = e.target.closest('#org-confirm-modal-btn');
    if (confirmBtn) {
      e.preventDefault();
      e.stopPropagation();
      if (confirmBtn.dataset.orgAction === 'ok-close') {
        closeOrgModal_();
        return;
      }
      if (ORG_STATE_.modalType === 'move-memos') {
        await executeOrgMoveMemos_();
      } else if (ORG_STATE_.modalType === 'move-folder') {
        await executeOrgMoveFolder_();
      }
      return;
    }

    // メモ選択モード中はカードタップで詳細画面へ遷移させず、チェック切り替えにする
    // （チェックボックス本体やラベルのクリックは change 側に任せて二重トグルを防ぐ）
    if (ORG_STATE_.memoSelectMode) {
      if (e.target.closest('.js-org-memo-checkbox, .org-card-select-overlay')) {
        e.stopPropagation();
        return;
      }
      const memoCard = e.target.closest('.memo-card[data-memo-id]');
      if (memoCard && !e.target.closest('.js-delete-memo, .memo-check-hitarea')) {
        e.preventDefault();
        e.stopPropagation();
        const mId = memoCard.getAttribute('data-memo-id');
        if (mId) {
          toggleOrgMemoSelection_(mId);
        }
      }
    }
  }, { capture: true });

  document.addEventListener('change', e => {
    const subChk = e.target.closest('#org-create-subfolder-checkbox');
    if (subChk) {
      const nameInput = document.getElementById('org-new-subfolder-name');
      if (nameInput) {
        nameInput.hidden = !subChk.checked;
        if (subChk.checked) nameInput.focus();
      }
      return;
    }

    const memoChk = e.target.closest('.js-org-memo-checkbox');
    if (memoChk) {
      e.stopPropagation();
      const memoId = memoChk.getAttribute('data-memo-id');
      setOrgMemoSelected_(memoId, Boolean(memoChk.checked));
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindOrganizeEvents_();
});