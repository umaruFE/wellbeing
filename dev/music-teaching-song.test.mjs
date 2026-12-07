import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const requireApi = createRequire(new URL('../api/package.json', import.meta.url));
const ts = requireApi('typescript');
const rules = readFileSync(new URL('../api/src/lib/experience/teaching-song.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(rules, {compilerOptions:{module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2022}});
const {songProfile, teachingLyrics, teachingAudioRequest, alignTeachingLyrics, reviewTeachingTake} = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const html = readFileSync(new URL('../public/workbench-v6/music.html', import.meta.url), 'utf8');
const scripts = new Map([...html.matchAll(/<script data-build-source="([^"]+)">([\s\S]*?)<\/script>/g)].map(m=>[m[1],m[2]]));
const scope = vm.createContext({});
for (const name of ['language-goals','version-core','happy-beat','model','library']) vm.runInContext(scripts.get(name+'.js'),scope);
const {WB:model, WBLibrary:library} = scope;

for (const [i, age] of ['3–6 岁','7–9 岁','10–12 岁','13–15 岁'].entries()) {
  test(age + ' uses its own song length, tempo and four beat actions', () => {
    const profile = songProfile(age), n = i + 4;
    assert.equal(profile.bpm, [110,114,118,122][i]);
    const verse = Array.from({length:n}, (_,i) => ['The bright stars shine now','Can the stars shine now','Look at the stars now'][i%3]);
    const chorus = Array(n).fill('Shine with the stars now');
    const draft = {title:'Stars', words:['stars'], patterns:[], verse1:verse, chorus, verse2:verse.map((_,i)=>i%2?'Bright stars in the sky':'Now the stars light up')};
    const {lyrics} = teachingLyrics(draft,profile,'stars');
    assert.equal(lyrics.length, 4*n);
    assert.deepEqual(lyrics.slice(n,2*n), lyrics.slice(3*n));
    const request = teachingAudioRequest(profile, lyrics);
    assert.equal(request.duration, [40,47,54,60][i]);
    assert.deepEqual(request.lyrics.match(/\[.*?\]/g), ['[Verse 1]','[Chorus]','[Verse 2]','[Chorus]']);
    assert.ok(lyrics.every((l,j)=>l.text.endsWith((j+1)%n===0?'.':',')));
    const bar = 240/profile.bpm;
    const timed = lyrics.map((l,j)=>({...l,start:2+j*bar,end:2+(j+1)*bar}));
    const actualDuration = timed.at(-1).end+1;
    assert.deepEqual(alignTeachingLyrics(profile, lyrics, {lyrics:timed,actualDuration}), timed);
    const wordTimes = timed.flatMap(l => l.text.split(' ').map((word,k,arr)=>({
      word,start:l.start+(l.end-l.start)*k/arr.length,end:k===arr.length-1?l.end:l.start+(l.end-l.start)*(k+1)/arr.length})));
    const audio = {lyrics:[], actualDuration, recognizedWords:[{words:wordTimes}]};
    assert.equal(alignTeachingLyrics(profile,lyrics,audio).at(-1).start, timed.at(-1).start);
    assert.throws(()=>alignTeachingLyrics(profile,lyrics,{...audio,recognizedWords:[]}));
    assert.throws(()=>alignTeachingLyrics(profile,lyrics,{lyrics:timed,actualDuration:100}));
    assert.throws(()=>alignTeachingLyrics(profile,lyrics,{lyrics:timed.map((l,i)=>i===1?{...l,end:l.start+.4}:l),actualDuration}));
    assert.throws(()=>teachingLyrics({...draft,verse1:verse.map(()=> 'Jump')},profile,'stars'));
    assert.throws(()=>teachingLyrics({...draft,patterns:['an absent phrase']},profile,'stars'));
    const activity=model.createDraft();
    activity.lines=timed; activity.placements=timed.map(()=>({instruments:['铃鼓']}));
    activity.moverLibrary={actions:['Wave'],instruments:['铃鼓']};
    model.arrangeSongActions(activity);
    const pair = Array.from(model.beatSlots(activity,0)).slice(0,2);
    assert.notEqual(pair[0],pair[1]);
    timed.forEach((_,i)=>{
      const slots=Array.from(model.beatSlots(activity,i));
      assert.deepEqual(slots,[...pair,...pair]);
      assert.ok(slots.every(Boolean));
      assert.equal(activity.placements[i].instruments[0],'铃鼓');
    });
    assert.deepEqual(model.classroomProgress(activity).moverPlacements[2].beatActions, activity.placements[2].beatActions);
  });
}
test('word alignment uses measured line boundaries and reports unrecognized lyrics before timestamp errors', () => {
  const profile = songProfile('3-6');
  const bar = 240 / profile.bpm;
  const lines = Array.from({ length: 4 * profile.lines }, () => ({ text: 'Clap with me now' }));
  const words = lines.flatMap((_, i) => {
    const start = i * bar;
    return [
      { word: 'Clap', start, end: start + .5 },
      { word: 'with', start: start + .49, end: start + .7 },
      { word: 'me', start: start + .7, end: start + .7 },
      { word: 'now', start: start + .7, end: (i + 1) * bar },
      { word: '.', start: (i + 1) * bar, end: (i + 1) * bar },
    ];
  });
  const align = words => alignTeachingLyrics(profile, lines, {
    lyrics: [], actualDuration: lines.length * bar + 1, recognizedWords: [{ words }],
  });
  assert.deepEqual(align(words), lines.map((line, i) => ({
    ...line, start: i * bar, end: (i + 1) * bar,
  })));
  assert.throws(() => align([{ word: ' ah,', start: 1, end: 1 }]), /只识别到哼唱/);
  assert.throws(() => align(words.slice(0, 5)), /第 2 行的识别结果与教学歌词不一致/);
  for (const fields of [{ start: -1 }, { end: NaN }, { end: .3 }, { start: .2, end: .6 }]) {
    assert.throws(() => align(words.map((w, i) => i === 2 ? { ...w, ...fields } : w)), /第 1 行的识别时间无效/);
  }
  const overlap = align(words.map((w, i) => i === 5 ? { ...w, start: bar - .01 } : w));
  assert.equal(overlap[0].end, overlap[1].start);
  assert.throws(() => align(words.map((w, i) => i === 5 ? { ...w, start: bar - .25 } : w)), /第 2 行的实唱时间/);
});

test('several words in one timestamp and a short breath can belong to the same measured bar', () => {
  const p = songProfile('7-9'), bar = 240 / p.bpm;
  const lines = Array.from({length:20}, () => ({text:'I feel happy today'}));
  const words = lines.flatMap((_, i) => [
    {word:'I feel', start:i*bar, end:(i+.35)*bar},
    {word:'happy today', start:(i+.35)*bar, end:(i+(i===2 ? .78 : 1))*bar},
  ]);
  const rows = alignTeachingLyrics(p,lines,{lyrics:[],actualDuration:20*bar+1,recognizedWords:[{words}]});
  assert.equal(rows[2].end, rows[3].start);
  assert.equal(rows.length, 20);
});

test('a complete recognizable take can be auditioned with its ASR differences, without certifying it', () => {
  const p = songProfile('7–9 岁');
  const lyrics = Array.from({length:20}, (_,i) => ({text:['I feel great today','I feel safe to play','I feel loved all day','I feel strong hooray','I feel hope today'][i%5]}));
  const rows = lyrics.map((l,i) => ({...l,start:i*2.2,end:(i+1)*2.2}));
  for (const i of [7,17]) rows[i].text='I feel loved day';
  for (const i of [8,18]) rows[i].text='Loved all day';
  const audio = {lyrics:rows,actualDuration:45};
  assert.throws(()=>alignTeachingLyrics(p,lyrics,audio));
  const review = reviewTeachingTake(p,lyrics,audio);
  assert.deepEqual(review.differences.map(d=>d.line),[8,9,18,19]);
  assert.equal(review.differences[1].expected, 'I feel strong hooray');
  assert.equal(review.differences[1].heard, 'Loved all day');
  for (const invalid of [rows.slice(1), rows.map(l=>({...l,text:'Ah'})),
    rows.map((l,i)=>i<5?{...l,text:'wrong section'}:l), rows.map((l,i)=>i===8?{...l,start:0}:l)]) {
    assert.equal(reviewTeachingTake(p, lyrics, {...audio,lyrics:invalid}),null);
  }
});

test('new song uses its generated name, undo restores the previous activity name',()=>{
  const previous=model.createDraft(), candidate=model.createDraft('sunny');
  previous.activityName='Before';
  Object.assign(candidate,{title:'Happy Stars',useSongTitle:true,creationConditions:{age:'7–9 岁',languageGoals:['食物','Do you like ...?']}});
  const activity=library.replaceSong(previous,candidate);
  assert.equal(activity.activityName,'Happy Stars');
  assert.equal(library.undoSongReplacement(activity).activityName,'Before');
  assert.deepEqual(Object.keys(model.validateCreation(activity.creationConditions)),[]);
  assert.deepEqual(Object.keys(model.validateCreation({})).sort(),['age','languageGoals']);
  assert.deepEqual(Array.from(model.creationConditions({vocabulary:'blue,green',sentences:'I see ...'}).languageGoals),['blue','green','I see ...']);
});

test('Poppy’s full catalog contains the fourteen documented movements and available artwork', () => {
  const documented=JSON.parse(readFileSync(new URL('../workbench-ui/music/poppy-actions.json',import.meta.url)));
  assert.equal(documented.length,14);
  const assets={};
  const render=vm.createContext({window:assets});
  for(const name of ['instrument-art.js','catalog.js'])vm.runInContext(scripts.get(name),render);
  const activity=model.createDraft();
  assert.equal(model.moverActions(activity).length,25);
  for(const item of documented){
    const matches=model.moverActions(activity).filter(a=>a.id===item.id);
    assert.equal(matches.length,1);
    assert.equal(matches[0].description,item.description);
    const url=assets.WBAssets.actions['poppy:'+item.id];
    assert.ok(url);
    if(item.id!=='Wave')assert.equal(readFileSync(new URL('../public/workbench-v6/'+url,import.meta.url)).subarray(8,12).toString(),'WEBP');
  }
  model.setMoverCharacter(activity,'edi');
  const shared=Array.from(model.moverLibrary(activity).actions);
  assert.equal(shared.length,12);
  assert.ok(!shared.includes('Clap'));
  const old={...model.createDraft(),moverLibrary:{actions:shared}};
  delete old.moverCatalogVersion;
  assert.equal(model.moverLibrary(old).actions.length,25);
  old.moverLibrary.actions=['Wave'];
  assert.deepEqual(Array.from(model.moverLibrary(old).actions),['Wave']);
});

test('changing characters restores Poppy’s slots, preserves instruments and respects edits to shared beats', () => {
  const d=model.createDraft();
  model.writeBeatSlots(d,0,['Clap','Wave','Clap','Wave']);
  model.writeBeatSlots(d,1,['Kick','Hop','Kick','Hop']);
  d.placements[0].instruments=['沙锤'];
  model.setMoverCharacter(d,'rolly');
  assert.deepEqual(Array.from(model.beatSlots(d,0)),['','Wave','','Wave']);
  assert.ok(model.beatSlots(d,1).every(id=>!id));
  model.writeBeatSlots(d,0,['Jump','Wave','','Wave']);
  model.setMoverCharacter(d,'poppy');
  assert.deepEqual(Array.from(model.beatSlots(d,0)),['Jump','Wave','Clap','Wave']);
  assert.deepEqual(Array.from(model.beatSlots(d,1)),['Kick','Hop','Kick','Hop']);
  assert.deepEqual(d.placements[0].instruments,['沙锤']);
  const version=scope.WBVersions.publish(d);
  model.setMoverLibrary(version,'actions',Array.from(model.moverLibrary(version).actions).filter(id=>id!=='Squat'));
  assert.equal(scope.WBVersions.hasChanges(version),true);
});
