function newDraft(template) {
  if (!template) {
    dialog('选择活动模板', `<div class="template-chooser">
      <article class="template-option"><h3>空白活动</h3><p>选择旋律，填写本课的词汇和句型。</p>${B('从空白开始','template-start','primary','data-template="blank"')}</article>
      ${caseEntries().map(t=>`<article class="template-option"><h3>${E(t.title)}</h3><p>${E(t.description)}</p>${B('使用此模板','template-start','primary',`data-template="${E(t.id)}"`)}</article>`).join('')}
    </div>`, B('取消','close'));
    return;
  }
  const copy = createSongDraft(template);
  if (!copy) return;
  openDraft(copy);
  dirty = true;
  render();
  queueAutoSave();
}

function createSongDraft(template) {
  if (template === 'blank') return M.emptyDraft();
  const source = caseDraft(template);
  if (!source) {
    toast('案例已不可用，请刷新案例库。');
    return;
  }
  const copy = M.initializeActivityName(source);
  copy.id = M.uid('song');
  copy.sourceCaseId = template;
  return copy;
}

// Retain the workbench ID on retry, even if the server saved a POST whose response was lost.
const pendingSongCopies = new Map();
let addingSongCase = false;
async function addSongCase(button) {
  if (addingSongCase) return;
  if (ui.saving) return toast('正在保存，请稍后再试。');
  if (songBackend?.readOnly) return toast('当前连接只读后台，无法加入活动。');
  if (loaded.error) return toast(loaded.error);
  const template = button.dataset.template;
  const copy = pendingSongCopies.get(template) || createSongDraft(template);
  if (!copy) return;
  copy.savedAt ||= new Date().toISOString();
  pendingSongCopies.set(template, copy);
  addingSongCase = true;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  let confirmed = false;
  try {
    // The editor queues local edits for background sync. A library action must
    // wait for confirmation before it becomes visible in the personal list.
    if (songBackend) {
      await songBackend.idForDraft(copy);
      confirmed = true;
    }
    const write = () => M.saveDraftToLibrary(storage, KEY, copy, null, {legacyKey: LEGACY_KEY});
    const locks = window.navigator?.locks;
    const result = locks?.request ? await locks.request(KEY, write) : write();
    if (!result.ok) throw Error(result.error);
    items = result.items;
    pendingSongCopies.delete(template);
  } catch (error) {
    toast((confirmed ? '后台已保存，本地同步失败，请重试。' : '未能加入我制作的，请重试。') + error.message);
    return;
  } finally {
    addingSongCase = false;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
  if (ui.page !== 'home' || ui.session) return;
  ui.query = '';
  ui.filter = 'all';
  ui.tab = 'mine';
  render();
  window.WBWorkbenchApi?.highlightWork?.(copy.id);
  toast('已加入「我制作的」');
}
