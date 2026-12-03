import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const {loadRig,bakeSvg} = require('../workbench-ui/yoga/bake-motions.cjs');
const rig = loadRig();
const roles = ['poppy','edi','rolly','milo','ace'];
const legacy = {renderBackground:()=>'<i>background</i>',renderReference:()=>'imported reference',setProgress(){}};
const page = {kind:'action',actionId:'tree',backendPose:'Tree Pose',title:'Tree',english:'Balance on one foot.'};
const catalog = roles.flatMap(characterId => rig.motions.map(({id:poseId,...motion}) => ({
  characterId, poseId, ...motion, frameCount:24, durationMs:1200,
  url:'/api/yoga-motions/'+characterId+'/'+poseId+'?v='+crypto.createHash('sha256').update(characterId+poseId).digest('hex')
})));
function setup(reduced = false) {
  const context = vm.createContext({URL});
  for (const file of ['public/workbench-v6/prep-workbench-six-modules-v1/language-goals.js','api/src/lib/experience/yogaTargets.js','workbench-ui/yoga/model.js']) {
    vm.runInContext(fs.readFileSync(new URL('../'+file, import.meta.url),'utf8'),context);
  }
  const model = context.YogaModel;
  model.installMotionLibrary(catalog);
  const module = {exports:{}};
  vm.runInNewContext(fs.readFileSync(new URL('../workbench-ui/yoga/course-scene.js',import.meta.url),'utf8'),{module});
  return {scene:module.exports(legacy,{YogaModel:model,matchMedia:()=>({matches:reduced})}),model};
}

test('classroom and teacher reference select the same versioned frame asset for every role and pose', () => {
  const {scene} = setup();
  for (const clip of catalog) {
    const isGuide = clip.poseId === 'guide';
    const p = {...page,kind:isGuide?'cover':'action',actionId:clip.poseId};
    const settings = {characterId:clip.characterId};
    const classroom = scene.renderCourseScene(p,settings,{backgroundMarkup:'<img alt="forest"/>'});
    assert.ok(classroom.includes('<img alt="forest"/>'));
    assert.ok(classroom.includes(clip.url+'#f12'));
    assert.ok(scene.renderReference(p,settings).includes(clip.url+'#f12'));
  }
  assert.equal(scene.clipFor({...page,teacher:'另一边脚尖点地'},{characterId:'poppy'}).poseId,'tree-toes');
  assert.equal(scene.renderReference({...page,wonder:{}},{}),'imported reference');
  assert.match(scene.renderCourseScene({...page,actionId:'unknown'},{characterId:'poppy'}), /此页暂无对应动作/);
});

test('clock seeks stored frames, holds the demonstrated pose and respects reduced motion', () => {
  const clip = catalog[0];
  function sample(t, reduced=false) {
    const {scene} = setup(reduced);
    let href = '';
    const use = {getAttribute:()=>href,setAttribute:(_,v)=>{href=v;}};
    scene.setProgress({querySelectorAll:()=>[{dataset:{clipUrl:clip.url,frameCount:'24'},querySelector:()=>use}]}, t);
    return href;
  }
  assert.notEqual(sample(0),sample(1));
  assert.equal(sample(1),sample(.52));
  assert.equal(sample(.8),sample(1));
  assert.equal(sample(.5),clip.url+'#f12');
  assert.equal(sample(.9,true),sample(0,true));
});

test('new drafts pin stored motion revisions, survive saving and rebind changed characters', () => {
  const {model} = setup();
  const source = ['','Chair Pose','Warrior II','Side Bend','Upward Salute',''].map((pose,i) =>
    ({type:i===0?'scene':i===5?'ending':'action',pose,subtitle:'Follow me.'}));
  const empty = model.createState(), settings = {...empty.settings,characterId:'ace'};
  let state = model.useBackendCourse(empty,settings,{title:'Practice',pages:source});
  assert.ok(state.draft.pages.every(p=>p.motionRef.characterId==='ace'));
  assert.equal(state.draft.pages[1].motionRef.poseId,'chair');
  assert.doesNotThrow(()=>model.validateState(JSON.parse(JSON.stringify(state))));
  const oldRef = state.draft.pages[1].motionRef;
  model.installMotionLibrary(catalog.map(c=>({...c,url:c.url.split('=')[0]+'='+'e'.repeat(64)})));
  assert.equal(model.clipForPage(state.draft.pages[1],settings).url,oldRef.url);
  state = model.editContent(state,{target:'settings',values:{characterId:'milo'}});
  assert.ok(state.draft.pages.every(p=>p.motionRef.characterId==='milo'));
  assert.doesNotThrow(()=>model.validateState(JSON.parse(JSON.stringify(state))));
});

test('one baked SVG can be played independently or sampled by frame ID', () => {
  const document = bakeSvg(rig,'edi',rig.motions.find(m=>m.id==='chair'),1000,25);
  assert.equal((document.match(/id="f\d+"/g)||[]).length,25);
  assert.equal((document.match(/repeatCount="indefinite"/g)||[]).length,25);
  const ids = new Set([...document.matchAll(/ id="([^"]+)"/g)].map(match=>match[1]));
  for (const link of document.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(link[1]));
  assert.doesNotMatch(document, /(?:NaN|Infinity|<script|<image|foreignObject)/);
});

test('new lessons use the selected age and mark the words, phrases and completed frames a child sees', () => {
  const {model,scene} = setup();
  const fixture = model.createState();
  const ages = ['4–6 岁','5–7 岁','6–8 岁','8–10 岁'];
  const lines = ages.map(age => model.generateCourse(fixture,{...fixture.settings,age}).draft.pages[1].english);
  assert.equal(new Set(lines).size,4);
  assert.ok(lines[0].length < lines[3].length);
  const english = 'I can see a red bird. Street trees. Hold steady! <look>';
  const settings = {characterId:'poppy',languageGoals:['I can see a ...','bird','tree','Hold steady!']};
  const markup = scene.renderCourseScene({...page,english},settings);
  assert.match(markup,/<mark class="yoga-language-target">I can see a red bird<\/mark>/);
  assert.match(markup,/Street trees\. <mark class="yoga-language-target">Hold steady<\/mark>! &lt;look&gt;/);
  assert.equal(model.highlightLanguage('Street', {words:['tree']}),'Street');
  assert.equal(model.highlightLanguage('The STAR!', {words:['star']}),'The <mark class="yoga-language-target">STAR</mark>!');
});

test('replacing a recorded voice keeps the previous recording playable on cancellation or failure', () => {
  const {model} = setup();
  const base = model.createState();
  let state = model.generateCourse(base,{...base.settings,voiceId:'gentle'});
  state = model.confirmContent(state);
  const opts = {kinds:['voice'],pageIds:['page-1'],requireVoice:true};
  state = model.startAssets(state,opts);
  state = model.finishAssets(state,state.job.id,{media:{'page-1':{voice:'/uploads/old.mp3'}}});
  const next = model.startAssets(state,{...opts,regenerateVoice:true});
  for (const restored of [model.cancelJob(next),model.finishAssets(next,next.job.id,{failed:true})]) {
    assert.equal(restored.draft.pages[0].voiceUrl,'/uploads/old.mp3');
    assert.equal(restored.draft.pages[0].assets.voice,'ready');
  }
  const updated=model.finishAssets(next,next.job.id,{media:{'page-1':{voice:'/uploads/new.mp3'}}});
  assert.equal(updated.draft.pages[0].voiceUrl,'/uploads/new.mp3');
});
