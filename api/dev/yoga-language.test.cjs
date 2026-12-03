const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const targetRanges = require('../src/lib/experience/yogaTargets');

function load(name, dependencies = {}) {
  const filename = path.join(__dirname, '../src/lib/experience', name + '.ts');
  const js = ts.transpileModule(fs.readFileSync(filename,'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true},
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {exports, require: id => dependencies[id] || require(id)});
  return exports;
}

test('both yoga prompts use the class age and the design retries a long sentence before returning pages', async () => {
  const language = load('yogaLanguage');
  const prompts = [];
  const pages = subtitle => Array.from({length:6},(_,i)=>({type:i===0?'scene':i===5?'ending':'action',subtitle}));
  const answers = [{storyTitleEn:'Forest'}, {pages:pages('The little green tree stretches its tall branches into the sky.')}, {pages:pages('Look at the tree.')}];
  const generator = load('generator',{
    './yogaLanguage':language, './yogaTargets':targetRanges, 'next/headers':{},
    '@/lib/experience/yogaPoses':{}, '@/lib/yoga-motions':{availableYogaMotions:async()=>[]},
    '@/lib/prompt-library':{loadWikiPage:async()=>''},
    '@/prompts/registry':{getPromptPair:async()=>({system:'school guidance',user:'lesson'})},
    '@/lib/n8n/deepseek':{generateWithDeepSeek:async(system,user)=>{prompts.push({system,user});return JSON.stringify(answers.shift());}},
  });
  const input={age:'4–6 岁',languageTargets:'tree'};
  const plan = await generator.generateYogaPlan(input);
  const {pages:result} = await generator.generateYogaDesign(input,plan.plan);
  assert.equal(prompts.length,3);
  assert.ok(prompts.every(p=>p.system.includes(input.age) && p.system.includes('2–6') && p.system.includes('tree')));
  assert.match(prompts[2].user,/第 1、2、3、4、5、6 页/);
  assert.deepEqual(JSON.parse(JSON.stringify(result[0].subtitleHighlights)), [[12,16]]);
  assert.equal(new Set(['4–6','5–7','6–8','8–10'].map(age=>language.yogaLanguagePrompt(age,'tree'))).size,4);
  const exact = 'Can you see the tree beside the river?';
  assert.equal(language.longYogaSubtitles([{subtitle:exact}],'4–6',exact).length,0);
});
