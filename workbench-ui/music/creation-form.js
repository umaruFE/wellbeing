function readCreationValues() {
  return {age: dialog.querySelector('#creation-age').value, languageGoals: dialog.querySelector('#creation-goals').value};
}
function openCreation() {
  const c = M.creationConditions(d.creationDraft || d.creationConditions);
  const body = `<div class="creation-form form-stack">${creationSelect('age','学生年龄',c,true)}
    <label for="creation-goals">语言目标 <span class="required">*</span>
      <textarea rows="4" id="creation-goals" data-creation="languageGoals" required aria-describedby="error-languageGoals"
        placeholder="例如：happy, sad；How do you feel? 或一般现在时">${E(c.languageGoals.join('\n'))}</textarea>
      <small class="field-error" id="error-languageGoals" hidden></small>
    </label><p class="field-error" id="creation-errors" role="alert" hidden></p></div>`;
  modal('AI 创作新歌',body,(d.generatedPreview?B('返回上次结果','ai-result'):B('返回歌曲准备','close'))+
    B('生成歌曲','ai-generate','primary'),'creation-dialog');
  dialog.dataset.creationPhase='form';
}
function collectCreation() { return M.creationConditions(readCreationValues()); }
function updateCreationDraft() {
  if (dialog.dataset.creationPhase !== 'form') return;
  d.creationDraft = readCreationValues();
  mark();
  if (dialog.querySelector('[aria-invalid="true"]')) showCreationErrors(M.validateCreation(d.creationDraft), false);
}
function showCreationErrors(errors, focus=true) {
  for (const field of dialog.querySelectorAll('[data-creation]')) {
    const message = errors[field.dataset.creation] || '';
    const error = document.getElementById('error-' + field.dataset.creation);
    field.setAttribute('aria-invalid', String(Boolean(message)));
    error.textContent = message;
    error.hidden = !message;
  }
  if (focus) dialog.querySelector('[aria-invalid="true"]')?.focus();
}
