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
      assert.deepEqual(slots,i%2?[pair[1],pair[0],pair[1],pair[0]]:[...pair,...pair]);
      assert.ok(slots.every(Boolean));
      assert.equal(activity.placements[i].instruments[0],'铃鼓');
    });
    assert.deepEqual(model.classroomProgress(activity).moverPlacements[2].beatActions, activity.placements[2].beatActions);

    const rich = model.createDraft();
    rich.lines = timed;
    rich.placements = timed.map(() => ({ instruments: ['铃鼓'] }));
    rich.moverLibrary = { actions: ['Clap', 'Wave', 'Jump', 'Kick', 'Hop', 'Spin'], instruments: ['铃鼓'] };
    model.arrangeSongActions(rich);
    let prevPair = null;
    timed.forEach((_, idx) => {
      const slots = Array.from(model.beatSlots(rich, idx));
      assert.equal(slots[0], slots[2]);
      assert.equal(slots[1], slots[3]);
      assert.notEqual(slots[0], slots[1]);
      if (prevPair) {
        assert.ok(!prevPair.has(slots[0]));
        assert.ok(!prevPair.has(slots[1]));
      }
      prevPair = new Set([slots[0], slots[1]]);
      assert.equal(rich.placements[idx].instruments[0], '铃鼓');
    });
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
  for (const invalid of [rows.slice(6), rows.map(l=>({...l,text:'Ah'})),
    rows.map((l,i)=>i<5?{...l,text:'wrong section'}:l), rows.map((l,i)=>i===8?{...l,start:0}:l)]) {
    assert.equal(reviewTeachingTake(p, lyrics, {...audio,lyrics:invalid}),null);
  }
});

test('reviewTeachingTake accepts minor line-count/segmentation variations and rejects hallucinations', () => {
  const p = songProfile('3–6 岁');
  const lyrics = [
    'I am happy hooray,', 'Clap your hands today,', 'Smile and say hooray,', 'Are you happy today.',
    'I am happy to play,', 'I am happy today,', 'Happy happy hooray,', 'I am happy all day.',
    'Sing a happy song,', 'Let us sing along,', 'I am happy now,', 'Wow I am happy now.',
    'I am happy to play,', 'I am happy today,', 'Happy happy hooray,', 'I am happy all day.',
  ].map(text => ({ text }));

  // 15/16 lines (modeled on prod #13267: 1 skipped line + minor word differences)
  const rows15 = [
    { start: 0, end: 2.16, text: 'I am happy, hooray!' },
    { start: 2.42, end: 4.06, text: 'Are you happy today?' },
    { start: 5.9, end: 8.12, text: 'Are you happy today?' },
    { start: 8.6, end: 10.46, text: 'I am happy to play' },
    { start: 10.46, end: 12.22, text: 'I am happy today' },
    { start: 12.64, end: 14.82, text: 'Happy, happy, hooray!' },
    { start: 15.2, end: 17.18, text: 'I am happy all day' },
    { start: 17.18, end: 19.6, text: 'Sing a happy song' },
    { start: 19.6, end: 21.62, text: 'Let us sing along' },
    { start: 21.62, end: 23.9, text: 'I am happy now' },
    { start: 23.9, end: 25.68, text: 'Wow, I am happy now' },
    { start: 25.68, end: 27.56, text: 'I am happy to play' },
    { start: 27.56, end: 29.54, text: 'I am happy today' },
    { start: 29.54, end: 31.94, text: 'Happy, happy, hooray!' },
    { start: 32.3, end: 33.86, text: 'I am happy today' },
  ];
  const review15 = reviewTeachingTake(p, lyrics, { actualDuration: 40, lyrics: rows15 });
  assert.ok(review15);
  assert.ok(review15.differences.some(d => d.line === 3 && d.heard === '（未识别到该句）'));

  // 14/16 lines (modeled on prod #13266)
  const rows14 = [
    { start: 0, end: 2.1, text: 'I am happy, hooray' },
    { start: 2.1, end: 4, text: 'Clap your hands today' },
    { start: 4, end: 6.42, text: 'Smile and say, hooray' },
    { start: 6.42, end: 8.4, text: 'Are you happy today?' },
    { start: 8.98, end: 10.44, text: 'I am happy today' },
    { start: 10.44, end: 12.34, text: 'I am happy today' },
    { start: 12.92, end: 15.06, text: 'Happy, happy, hooray' },
    { start: 15.06, end: 17.54, text: 'I am happy today' },
    { start: 17.54, end: 20.4, text: 'I am happy song' },
    { start: 20.52, end: 22.44, text: 'Let us sing along' },
    { start: 25.88, end: 27.68, text: 'I am happy today' },
    { start: 27.68, end: 30.04, text: 'I am happy today' },
    { start: 30.04, end: 32.12, text: 'Happy, happy, hooray' },
    { start: 32.22, end: 34.08, text: 'I am happy today' },
  ];
  const review14 = reviewTeachingTake(p, lyrics, { actualDuration: 40, lyrics: rows14 });
  assert.ok(review14);

  // 8 merged segments covering all 16 lines verbatim (modeled on prod #13137)
  const rows8 = [];
  for (let k = 0; k < 8; k++) {
    rows8.push({
      start: k * 4.5,
      end: (k + 1) * 4.5,
      text: lyrics[k * 2].text + ' ' + lyrics[k * 2 + 1].text,
    });
  }
  const review8 = reviewTeachingTake(p, lyrics, { actualDuration: 40, lyrics: rows8 });
  assert.ok(review8);
  assert.equal(review8.differences.length, 0);

  // Whisper -da hallucination (modeled on prod #13268) must be rejected
  const hallucinated = [
    { start: 28.24, end: 29.64, text: 'I am ha' },
    { start: 29.64, end: 29.7, text: '-da -da' },
    { start: 29.7, end: 29.96, text: '-da' },
    { start: 29.96, end: 29.98, text: Array(105).fill('-da').join(' ') },
    { start: 29.98, end: 32.7, text: 'Happy, happy, hooray!' },
    { start: 32.98, end: 35, text: 'I am happy all day!' },
  ];
  assert.equal(reviewTeachingTake(p, lyrics, { actualDuration: 40, lyrics: hallucinated }), null);

  // Slight overlap within teachingBoundaryTolerance (0.05s <= 0.08s) is accepted
  const slightOverlap = rows8.map((row, idx) => idx === 1 ? { ...row, start: row.start - 0.05 } : row);
  assert.ok(reviewTeachingTake(p, lyrics, { actualDuration: 40, lyrics: slightOverlap }));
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

test('applyLyricCorrection supports deleting, inserting/splitting lines and editing decimal timestamps while remapping activity data', () => {
  const d = model.createDraft('sunny');
  d.media = { duration: 40, vocal: { kind: 'song-vocal', src: '/full.flac' } };
  d.beatCount = d.lines.length * 4;
  d.bpm = 110;
  d.lines = [
    { text: 'Line zero alpha', time: 0, end: 4, audio: { kind: 'song-vocal', src: '/l0.flac' } },
    { text: 'Line one beta', time: 4, end: 8, audio: { kind: 'song-vocal', src: '/l1.flac' } },
    { text: 'Line two gamma delta', time: 8, end: 14, audio: { kind: 'song-vocal', src: '/l2.flac' } },
    { text: 'Line three epsilon', time: 14, end: 20, audio: { kind: 'song-vocal', src: '/l3.flac' } },
  ];
  d.placements = d.lines.map((_, i) => ({ actions: i === 2 ? ['Clap'] : [], instruments: [], beatActions: ['', '', '', ''] }));
  d.groups = [['poppy'], ['edi'], ['rolly'], ['milo']];
  d.masks = ['1:2', '2:1', '3:1'];
  d.questions = [
    { id: 'q-del', type: 'blank', line: 1, word: 2, options: [{ id: 'a', text: 'beta' }], correct: 'a' },
    { id: 'q-keep', type: 'listen', line: 3, lyricSource: 'Line three epsilon', audio: { kind: 'song-vocal', line: 3 }, options: [{ id: 'a', text: 'epsilon' }], correct: 'a' },
  ];

  // Delete line 1 and split line 2 into two lines with decimal times
  const edited = [
    { text: 'Line zero alpha', time: 0, _sourceIndex: 0 },
    { text: 'Line two gamma', time: 6.5, _sourceIndex: 2 },
    { text: 'Line two delta', time: 10.25, _sourceIndex: null },
    { text: 'Line three epsilon', time: 14, _sourceIndex: 3 },
  ];
  const updated = model.applyLyricCorrection(d, edited);
  assert.equal(updated.lines.length, 4);
  assert.equal(updated.lines[1].time, 6.5);
  assert.equal(updated.lines[2].time, 10.25);
  assert.equal(updated.lines[1].audio, undefined);
  assert.equal(updated.lines[1].end, undefined);
  assert.equal(updated.beatCount, 16);
  assert.deepEqual(Array.from(updated.placements[1].actions), ['Clap']);
  assert.deepEqual(Array.from(updated.placements[2].actions), []);
  assert.deepEqual(Array.from(updated.groups[3]), ['milo']);
  // Mask '1:2' dropped (line 1 deleted), '2:1' remapped to '1:1', '3:1' remapped to '3:1'
  assert.deepEqual(Array.from(updated.masks), ['1:1', '3:1']);
  // Question on deleted line 1 reassigned safely & cleared word
  const qDel = updated.questions.find(q => q.id === 'q-del');
  assert.equal(qDel.line, 1);
  assert.equal(qDel.word, null);
  assert.equal(qDel.options[0].text, '');
  assert.ok(qDel.lyricReview);
  // Question on kept line 3 preserved
  const qKeep = updated.questions.find(q => q.id === 'q-keep');
  assert.equal(qKeep.line, 3);
  assert.equal(qKeep.audio.line, 3);

  // Deleting a line so total count shrinks works cleanly
  const shrunk = model.applyLyricCorrection(updated, [
    { text: 'Line zero alpha', time: 0, _sourceIndex: 0 },
    { text: 'Line three epsilon', time: 14, _sourceIndex: 3 },
  ]);
  assert.equal(shrunk.lines.length, 2);
  assert.equal(shrunk.beatCount, 8);
  assert.equal(shrunk.questions.find(q => q.id === 'q-keep').line, 1);

  // Validation errors
  assert.throws(() => model.applyLyricCorrection(updated, []), /至少保留一行/);
  assert.throws(() => model.applyLyricCorrection(updated, [{ text: '   ', time: 0, _sourceIndex: 0 }]), /不能为空/);
  assert.throws(() => model.applyLyricCorrection(updated, [
    { text: 'A', time: 5, _sourceIndex: 0 },
    { text: 'B', time: 5, _sourceIndex: 1 },
  ]), /递增/);
  assert.throws(() => model.applyLyricCorrection(updated, [{ text: 'A', time: 40, _sourceIndex: 0 }]), /递增/);
});

test('lyric review auto-clears on edit, supports bulk acknowledge, repairs invalid mover placements, and fixes editor locators', () => {
  const d = model.createDraft();
  d.mode = 'full';
  d.selectedStages = ['hunter', 'mover', 'echo', 'studio'];
  d.placements[0] = { actions: ['Wave'], beatActions: ['Wave', '', '', ''], instruments: ['铃鼓'] };
  d.placements[1] = { actions: ['Clap'], beatActions: ['Clap', '', '', ''], instruments: [] };
  d.masks = ['0:0', '1:1'];
  d.plans = { mover: 'Step 1', echo: 'Step 2' };
  const rows = d.lines.map((l, i) => ({
    text: i === 0 ? 'Edited line zero alpha' : i === 1 ? 'Edited line one beta' : l.text,
    time: l.time,
    _sourceIndex: i,
  }));
  const corrected = model.applyLyricCorrection(d, rows);
  assert.ok(corrected.lyricReview?.placements?.['0']);
  assert.ok(corrected.lyricReview?.placements?.['1']);
  assert.ok(corrected.lyricReview?.masks?.['0']);

  // Editing beat slots or instruments on a row clears its pending placement review flag.
  model.writeBeatSlots(corrected, 0, ['Clap', 'Wave', 'Clap', 'Wave']);
  assert.equal(corrected.lyricReview?.placements?.['0'], undefined);
  model.assign(corrected, 1, 'instrument', '铃鼓');
  assert.equal(corrected.lyricReview?.placements?.['1'], undefined);

  // Toggling masks on a line with valid masks clears its mask review flag.
  model.toggleMask(corrected, '0:1');
  assert.equal(corrected.lyricReview?.masks?.['0'], undefined);

  // Invalid mover placement reports an actionable error and repairMoverPlacement cleans it.
  corrected.placements[2] = { actions: ['MissingAction', 'Wave'], beatActions: ['MissingAction', 'Wave', '', ''], instruments: ['UnknownDrum', '铃鼓'] };
  assert.match(model.moverPlacementError(corrected, 2), /第 3 句/);
  model.repairMoverPlacement(corrected, 2);
  assert.equal(model.moverPlacementError(corrected, 2), '');
  assert.deepEqual(Array.from(corrected.placements[2].actions), ['Wave']);
  assert.deepEqual(Array.from(corrected.placements[2].instruments), ['铃鼓']);

  // acknowledgeAllLyricReviews clears valid pending items while skipping genuinely broken blanks.
  const qBlank = corrected.questions.find(q => q.type === 'blank');
  qBlank.word = 99; // invalid index
  qBlank.lyricReview = { line: qBlank.line, before: 'old', after: 'new' };
  const bulkResult = model.acknowledgeAllLyricReviews(corrected);
  assert.ok(bulkResult.acknowledged >= 1);
  assert.equal(bulkResult.skipped.length, 1);
  assert.equal(bulkResult.skipped[0].item.key, qBlank.id);

  // Static regressions: openMusicReview uses app.querySelector after closing modal, locateMusicIssue maps placement.
  const openReviewBody = html.match(/function openMusicReview\([\s\S]*?\n\}/)?.[0] || '';
  assert.ok(openReviewBody.includes("move('edit')"));
  assert.doesNotMatch(openReviewBody, /move\('edit'\)[\s\S]*dialog\.querySelector\(/);
  assert.doesNotMatch(openReviewBody, /enterClass\([\s\S]*dialog\.querySelector\(/);
  assert.match(html, /placement:`\[data-mover-row="\$\{selectedRow\}"\]`/);
});

test('applyLyricCorrection supports optional empty trailing row as instrumental outro marker and starlight preview starts at 0s', () => {
  const d = model.createDraft();
  d.duration = 48;
  d.lines = [
    { text: 'Intro line one', time: 3 },
    { text: 'Chorus line two', time: 10 },
    { text: 'Ending lyric line', time: 20 },
  ];
  d.placements = d.lines.map(() => ({ actions: ['Wave'], beatActions: ['Wave', '', '', ''], instruments: ['铃鼓'] }));
  d.groups = d.lines.map(() => ['all']);
  d.questions = [{ id: 'q-1', type: 'order', line: 2 }];

  // 1. Trailing empty row marks last line's end without creating an empty 4th lyric line.
  const withOutro = model.applyLyricCorrection(d, [
    { text: 'Intro line one', time: 3, _sourceIndex: 0 },
    { text: 'Chorus line two', time: 10, _sourceIndex: 1 },
    { text: 'Ending lyric line', time: 20, _sourceIndex: 2 },
    { text: '', time: 32.5, _sourceIndex: null },
  ]);
  assert.equal(withOutro.lines.length, 3);
  assert.equal(withOutro.lines[2].end, 32.5);
  assert.equal(withOutro.placements.length, 3);
  assert.equal(withOutro.groups.length, 3);

  // 2. Removing trailing empty row restores full-to-end duration (clears explicit end).
  const withoutOutro = model.applyLyricCorrection(withOutro, [
    { text: 'Intro line one', time: 3, _sourceIndex: 0 },
    { text: 'Chorus line two', time: 10, _sourceIndex: 1 },
    { text: 'Ending lyric line', time: 20, _sourceIndex: 2 },
  ]);
  assert.equal(withoutOutro.lines[2].end, undefined);

  // 3. Rejects invalid outro times, empty interior rows, and empty single-row lyrics.
  assert.throws(() => model.applyLyricCorrection(d, [
    { text: 'Intro line one', time: 3, _sourceIndex: 0 },
    { text: 'Chorus line two', time: 10, _sourceIndex: 1 },
    { text: 'Ending lyric line', time: 20, _sourceIndex: 2 },
    { text: '', time: 19.5, _sourceIndex: null },
  ]), /尾奏起点/);
  assert.throws(() => model.applyLyricCorrection(d, [
    { text: 'Intro line one', time: 3, _sourceIndex: 0 },
    { text: 'Chorus line two', time: 10, _sourceIndex: 1 },
    { text: 'Ending lyric line', time: 20, _sourceIndex: 2 },
    { text: '', time: 55, _sourceIndex: null },
  ]), /尾奏起点/);
  assert.throws(() => model.applyLyricCorrection(d, [
    { text: 'Intro line one', time: 3, _sourceIndex: 0 },
    { text: '   ', time: 10, _sourceIndex: 1 },
    { text: 'Ending lyric line', time: 20, _sourceIndex: 2 },
  ]), /不能为空/);
  assert.throws(() => model.applyLyricCorrection(d, [
    { text: '   ', time: 3, _sourceIndex: 0 },
  ]), /第 1 句歌词不能为空/);

  // 4. Static regressions on starlight-preview.html: start from 0s & outro continuation.
  const starlightHtml = readFileSync(new URL('../public/workbench-v6/starlight-preview.html', import.meta.url), 'utf8');
  assert.match(starlightHtml, /action === 'performance'\)\s*\{[^}]*progressTime = 0;/);
  assert.match(starlightHtml, /action === 'restart'\)\s*\{[^}]*progressTime = 0; playLine\(true, hasTimedSong\(\) \? 0 : undefined\);/);
  assert.match(starlightHtml, /if \(performance && hasTimedSong\(\)\) \{[\s\S]*playLine\(true, progressTime\);/);
  assert.match(starlightHtml, /const playsFullOutro = !!\(audio && segment\.fullSong && continueAfter && pacing === 'auto' && activeLine === lines\(\)\.length - 1\);/);
  assert.doesNotMatch(starlightHtml, /本句乐器|这一句不使用乐器|一起完成这段表演|重读本句/);
  assert.match(starlightHtml, /<span>重唱本句<\/span>/);
  assert.match(starlightHtml, /\.module-page \.module-kicker \{[^}]*font-size:var\(--module-type-title\)/);
  assert.match(starlightHtml, /\.module-page h1\.module-title \{[^}]*font-size:14px/);
});

test('Different Us demo mode hides original template, generates blank placements candidate, and is cleanly reversible via ?demo=0', () => {
  assert.match(html, /const DEMO_DIFFERENT_US_DEFAULT=true;/);
  assert.match(html, /if\s*\(demoTpl\?\.\s*best\?\.\s*placements\?\.\s*length\)/);
  assert.match(html, /M\.arrangeSongActions\(d\);/);

  const appCode = scripts.get('app.js');
  const start = appCode.indexOf('const DEMO_DIFFERENT_US_DEFAULT=true;');
  const end = appCode.indexOf('let navigationExpanded=false');
  const demoBlock = appCode.slice(start, end);
  assert.ok(start >= 0 && end > start);

  const original = model.createDraft();
  original.activityId = 'orig-23';
  original.activityName = 'Different Us';
  original.title = 'Different Us';
  original.lines = [
    { text: 'We are different', time: 2 },
    { text: 'Different us today', time: 6, end: 11 },
  ];
  original.media = { duration: 15, vocal: { src: '/v.flac' }, backing: { src: '/b.flac' } };
  original.placements = [
    { actions: ['Wave'], beatActions: ['Wave', 'Clap', 'Wave', 'Clap'], instruments: ['铃鼓'] },
    { actions: ['Jump'], beatActions: ['Jump', 'Jump', 'Wave', 'Wave'], instruments: [] },
  ];

  const makeCtx = search => vm.createContext({
    location: { search },
    URLSearchParams,
    M: model,
    crypto: { randomUUID: () => 'new-demo-id' },
    clone: v => JSON.parse(JSON.stringify(v)),
    musicBackend: { serverId: id => id === 'orig-23' ? '23' : '99' },
    works: { items: [original] },
  });

  const demoCtx = makeCtx('');
  vm.runInContext(demoBlock, demoCtx);
  assert.equal(demoCtx.isDifferentUsDemoMode(), true);
  assert.equal(demoCtx.visiblePersonalWorks().length, 0);

  const tpl = demoCtx.findDifferentUsTemplate();
  assert.ok(tpl);
  const candidate = demoCtx.buildDifferentUsDemoCandidate(tpl, { age: '7–9 岁', languageGoals: ['different'] }, 'new-demo-id');
  assert.equal(candidate.activityName, 'Different Us');
  assert.equal(candidate.title, 'Different Us');
  assert.equal(candidate.lines.length, 2);
  assert.equal(candidate.lines[1].end, 11);
  assert.equal(candidate._demoGenerated, true);
  assert.deepEqual(Array.from(candidate.placements[0].beatActions), ['', '', '', '']);
  assert.deepEqual(Array.from(candidate.placements[0].actions), []);
  // Original source remains untouched and newly generated copy stays visible.
  assert.deepEqual(Array.from(original.placements[0].beatActions), ['Wave', 'Clap', 'Wave', 'Clap']);
  demoCtx.works.items.push(candidate);
  assert.equal(demoCtx.visiblePersonalWorks().length, 1);
  assert.equal(demoCtx.visiblePersonalWorks()[0].activityId, 'new-demo-id');

  // Passing ?demo=0 immediately disables demo filtering and restores full list.
  const normalCtx = makeCtx('?demo=0');
  vm.runInContext(demoBlock, normalCtx);
  assert.equal(normalCtx.isDifferentUsDemoMode(), false);
  assert.equal(normalCtx.visiblePersonalWorks().length, 1);
  assert.equal(normalCtx.visiblePersonalWorks()[0].activityId, 'orig-23');

  // Startup loads run in parallel and activity covers use session cache.
  assert.match(appCode, /const casePromise=caseLibrary\?\.load\(\);\s*try\{\s*const next=await musicBackend\.load/);
  const workbenchApi = readFileSync(new URL('../public/workbench-v6/workbench-api.js', import.meta.url), 'utf8');
  assert.match(workbenchApi, /wb-activity-cover-cache-v1/);
});
