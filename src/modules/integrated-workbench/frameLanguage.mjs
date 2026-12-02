import { englishExampleCopy, englishFrameCopy } from './frameCopy.mjs';

// Packaged activities own their DOM and sometimes replace a single panel while an
// input is focused. Localize their interface nodes in place and leave form values,
// case titles, word chips, playback and the active controllers alone.
const controls = [
  '.library-home .lh-header h1', '.lh-header-actions', '[data-wb-create]', '.lh-tools > summary', '.case-meta > span:not(.case-categories)', '.lh-card-actions', '.wb-case-actions',
  '.wb-library-tabs', '.lh-filters', '.lh-filterbar', '.lh-results-head', '.lh-status',
  '.wb-library-empty', '.lh-detail', '.lh-tools', '.home-footnote', '.library-footer', '.skip-link',
  '.prep-global-actions', '.wb-authoring-footer', '.prep-step-copy', '.wb-step-label', '.prep-notice-message',
  '.unified-back-link', '.wb-authoring-heading > button', '.wb-authoring-actions',
  '.wb-footer-actions', '.wb-footer-meta', '.unified-prep-footer', '.wb-authoring-status',
  '.wb-panel-heading', '.sectionhead > h2', '.panelhead > h2', '.prep-main .section-title',
  '.wb-authoring-panel > h2', '.classification-heading', '.word-library-heading',
  '.melody-empty', '.word-card-empty', '.word-summary', '.word-add-help', '.field-note',
  '.field > small', '.wb-field > small', '.demo-examples > span', '.preset-row > span',
  '.settings-layout .panel h2', '.form-grid > label', '.field > label', 'label.wb-field', 'label.quiet-setting',
  '.word-add-row > label', '.doodle-extra-settings > summary', '.teaching-context > summary',
  'label[for="initial-lyrics"]', '#initial-lyrics ~ .hint', '.yoga-setup .setup-note',
  '.template-option:has([data-template="blank"])', '.dialog-head > h2', '.dialog-foot',
  '.quick-melodies .row > h3', '#dirty-label', '.footer-save-state', '.settings-layout .setup-note',
  '.settings-layout .form-grid > div > label', '.settings-layout .panel-heading h2',
  '.song-bank-add label', '.song-bank-words > .hint', '.review-section > h3',
  '.review-evidence > summary', '.review-section > summary', '.review-media figcaption',
  '.review-item-content > strong', '.unified-review-summary > h3', '.unified-review-summary > p',
  '.activity-cover-label', '.quiet-setting > span > small', '.lh-filterbar > button',
  '.music-reference-exit', '.music-reference-loading', '.music-reference-error', '.music-reference-bar > div > span',
  '#player-close', '.unified-preview-position', '.unified-experience-meta', '.stage-card-count', '.stage-heading .badge',
  '.stage-question-count > span', '#stage-loading', '.session-feedback > h2', '.doodle-session-header > div > p',
  '.module-header .module-title', '.hunter-chapter strong', '.refined-progress-label', '.hunter-question-local-label',
  '#hunter-question-title', '.hunter-audio-label', '#question-primary', '.scene-tool', '.teacher-actions button',
  '.round-celebration > span', '.mm-live-camera-title', '.mm-live-camera-placeholder > p',
  '.mm39-status-copy > strong', '.mm-live-camera-actions > button', '.mm-live-camera-note',
  '.mm-live-camera-start', '.activity-cover-retry', '#wb-host-resume', '#save-status',
  ...['home','generate','library-open','teacher','save','review','close','step','go',
    'initial-lyrics','initial-lyrics-use','local-example','generation-apply','template-start',
    'prep-guidance-fix','prep-trial-open','tag-add','theme-pick','fill-example','images-generate',
    'ai-song','ai-line','score-resource-tab','review-preview','review-line-preview','review-fix',
    'review-speak','finish','teach-published','word-add','add-goal','language-goal-add',
    'exit-preview','play-prev','play-next','play-control','session-exit','session-copy','session-retry',
    'exit-stage','create-from-preview','end-class','reload-stage','preview-large',
    'new-activity','import-library','export','home-guide','preparation-preview','ai',
  ].map(action => `button[data-action="${action}"]`),
].join(',');

// A label can wrap an input, a list of authored tags or a field hint. Only the
// label's own text and its presentation spans are interface copy.
const textHosts = `:is(${controls}), :is(${controls}) > :is(span,strong,small,h2,h3,p),
  .prep-notice-message > span, .dialog-foot button, .wb-footer-meta .wb-status,
  .wb-case-actions button, .lh-card-actions button, .lh-filters button, .wb-library-tabs button,
  .wb-library-empty button, .wb-library-empty [role="status"], .lh-header-actions button,
  .lh-header-actions a, .wb-authoring-steps .wb-step-label, .unified-prep-footer button,
  .wb-footer-actions button, .prep-global-actions button, .wb-authoring-actions button,
  .home-stage-dots small, .wb-authoring-panel .field > label > small`;
const formOptions = ':is(#age,#level,#participants,#language-level,#prep-age,#prep-question-count,#show-question-images,#prep-count,select[data-setting="age"],select[data-setting="duration"]) option';
const attributes = ['placeholder', 'aria-label', 'title'];
const attributeHosts = `input[placeholder],textarea[placeholder],:is(${controls}),[data-wb-create],
  .lh-cover[aria-label],.wb-library-tools [role="tablist"],.wb-library-search input,.unified-prep-steps,
  .wb-authoring-steps,.prep-global-actions,.language-goals-entry input,.language-goals-field .tags,input.wb-authoring-title,
  .home-stage-dots,.home-stage-dots span[title],.v7-compact-tools button,#helpBtn,
  #hear-question,.hunter-chapters,.hunter-progress,.question-panel.hunter-board`;
const metadata = '.lh-metadata > span';
// Only packaged identifiers qualify. Published and personal records use their
// own IDs, even when a teacher copies the exact name of one of these examples.
const packagedCases = {
  template: ['feelings', 'animals'],
  entry: ['happy-beat-listening', 'space-journey', 'space-stage', 'space-words', 'sunny-echo', 'sunny-journey', 'sunny-move'],
  game: ['tempo', 'volume', 'energy', 'words', 'role', 'silly', 'flip'],
  id: ['wonder', 'ocean', 'animals', 'food', 'everyday', 'articles-four', 'articles-two', 'be-three'],
};
const caseActions = Object.entries(packagedCases).flatMap(([attribute, ids]) =>
  ids.map(id => `button[data-${attribute}="${id}"]`)).join(',');
const exampleCard = `.wb-case-card:has(:is(${caseActions}))`;
const exampleFields = `:is(${exampleCard}), :is(${exampleCard}) :is(.lh-cover,.lh-card-title,.wb-case-title,.lh-card-description,.poster-copy > span,.game-body > p,.library-cover-tag,.lh-metadata > span,.yoga-scene,.yw-actor)`;
const targetSelector = `${textHosts},${attributeHosts},${formOptions},${metadata},${exampleFields}`;
const bindings = new WeakMap();
const classroomFrames = '.music-reference-preview iframe,iframe#classroom-frame,iframe#player-frame,iframe#inline-game';

function englishValue(source, lookup = englishFrameCopy) {
  const trimmed = source?.trim();
  if (!trimmed || !/\p{Script=Han}/u.test(trimmed)) return;
  const translated = lookup(trimmed);
  if (translated) return source.replace(trimmed, () => translated);
}

function bindEnglish(doc) {
  const previous = new WeakMap();

  function setAttribute(element, name, source, lookup) {
    const translated = englishValue(source, lookup);
    if (!translated || element.getAttribute(name) === translated) return;
    const saved = previous.get(element) || {};
    const current = element.getAttribute(name);
    const original = saved[name]?.translated === current ? saved[name].original : current;
    saved[name] = { original, translated };
    previous.set(element, saved);
    element.setAttribute(name, translated);
  }

  function project(element) {
    if (element.closest('.song-experience,[contenteditable="true"]')) return;
    if (element.matches(formOptions)) {
      // The label controls the native picker display. An option without an
      // explicit value still submits its original text.
      const saved = previous.get(element)?.label;
      if (saved && saved.original === null && element.label === saved.translated) {
        if (englishValue(element.text)) setAttribute(element, 'label', element.text);
        else element.removeAttribute('label');
      } else setAttribute(element, 'label', element.label);
      return;
    }
    const example = element.matches(exampleFields);
    const interfaceText = text => (example && englishExampleCopy(text)) || englishFrameCopy(text);
    if (example || element.matches(attributeHosts)) {
      for (const name of attributes) {
        if (!element.hasAttribute(name)) continue;
        const labelText = text => {
          if (name === 'aria-label' && element.matches('.lh-cover')) {
            const match = text.match(/^(预览案例：|预览|编辑：)(.+)$/);
            if (match) {
              const verb = { '预览案例：': 'Preview example: ', '预览': 'Preview ', '编辑：': 'Edit: ' }[match[1]];
              return verb + ((example && englishExampleCopy(match[2])) || match[2]);
            }
          }
          return interfaceText(text);
        };
        setAttribute(element, name, element.getAttribute(name), labelText);
      }
    }
    const meta = element.matches(metadata);
    if (!example && !meta && !element.matches(textHosts)) return;
    for (const node of element.childNodes) {
      if (node.nodeType !== 3) continue;
      if (meta && !example && !/^(?:启蒙|初级|中级|高级|英语启蒙|零基础|\d+[–-]\d+\s*岁|\d+ (?:页|题|个目标词|个空位))$/.test(node.data.trim())) continue;
      const translated = englishValue(node.data, interfaceText);
      if (translated) {
        previous.set(node, { original: node.data, translated });
        node.data = translated;
      }
    }
  }

  function scan(root) {
    if (root.nodeType === 3) {
      const host = root.parentElement;
      if ((host?.localName === 'option' || /\p{Script=Han}/u.test(root.data)) && host?.matches(targetSelector)) project(host);
    } else if (root.nodeType === 1 && !root.closest('.song-experience,svg')) {
      if (root.matches(targetSelector)) project(root);
      root.querySelectorAll(targetSelector).forEach(project);
    }
  }

  const observer = new doc.defaultView.MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(scan);
      else if (record.type === 'characterData') scan(record.target);
      else if (record.target.matches(targetSelector)) project(record.target);
    }
  });
  function localizeClassroom(frame) {
    const classroom = frame.contentDocument;
    if (!classroom?.body || !classroom.location.pathname.startsWith('/workbench-v6/') || bindings.has(classroom)) return;
    const originalLang = classroom.documentElement.lang;
    classroom.documentElement.lang = 'en';
    const restore = bindEnglish(classroom);
    bindings.set(classroom, () => {
      restore();
      classroom.documentElement.lang = originalLang;
    });
  }
  function onFrameLoad(event) {
    if (event.target.matches?.(classroomFrames)) localizeClassroom(event.target);
  }
  doc.addEventListener('load', onFrameLoad, true);
  doc.querySelectorAll(classroomFrames).forEach(localizeClassroom);
  scan(doc.body);
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: attributes });

  return () => {
    observer.disconnect();
    doc.removeEventListener('load', onFrameLoad, true);
    doc.querySelectorAll(classroomFrames).forEach(frame => {
      const classroom = frame.contentDocument;
      bindings.get(classroom)?.();
      bindings.delete(classroom);
    });
    // Only restore fields that still contain our translation. The controller
    // may have updated or replaced a field since it was first displayed.
    const walker = doc.createTreeWalker(doc.body, 1 | 4);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
      const saved = previous.get(node);
      if (!saved) continue;
      if (node.nodeType === 3) {
        if (node.data === saved.translated) node.data = saved.original;
      } else {
        for (const [name, { original, translated }] of Object.entries(saved)) {
          if (node.getAttribute(name) !== translated) continue;
          if (original == null) node.removeAttribute(name);
          else node.setAttribute(name, original);
        }
      }
    }
  };
}

function exampleSearchText(attribute, id, ...fields) {
  if (!packagedCases[attribute]?.includes(id)) return '';
  return fields.filter(field => typeof field === 'string').map(englishExampleCopy).filter(Boolean).join(' ');
}

export function setFrameLanguage(frame, language) {
  const doc = frame?.contentDocument;
  if (!doc?.body || !doc.documentElement.dataset.hostModule) return;
  frame.contentWindow.WBExampleSearchText = exampleSearchText;
  doc.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
  if (language === 'en') {
    if (!bindings.has(doc)) bindings.set(doc, bindEnglish(doc));
  } else if (bindings.has(doc)) {
    bindings.get(doc)();
    bindings.delete(doc);
  }
  if (doc.documentElement.dataset.hostModule === 'song') {
    frame.contentWindow.postMessage({ type: 'wellbeing:language', language }, window.location.origin);
  }
}
