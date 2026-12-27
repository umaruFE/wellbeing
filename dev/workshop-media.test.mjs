import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import vm from 'node:vm';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { code } = transformSync(source('api/src/lib/experience/song-segments.ts'), { loader:'ts',format:'esm' });
const { songSegments, transcribeSongPcm } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('song clips trim overlaps, skip invalid lyrics, respect duration and keep repeated lines', () => {
  const segments = [
    {start:-0.1,end:1.7,text:'  Hello  '}, {start:1.4,end:2.6,text:'Hello'},
    {start:1.4,end:2.7,text:'duplicated timestamp'}, {start:2.8,end:3.3,text:' '},
    {start:2.8,end:4.5,text:'Bye'}, {start:4.7,end:5.5,text:'out of range'},
  ];
  assert.deepEqual(songSegments(segments,4), [
    {start:0,end:1.4,text:'Hello'}, {start:1.4,end:2.6,text:'Hello'}, {start:2.8,end:4,text:'Bye'},
  ]);
  assert.deepEqual(songSegments(undefined,4), []);
  assert.equal(segments[0].end,1.7);
});

test('guess narration distinguishes Edi and Poppy even with only one English voice, and respects mute', () => {
  const page=source('workbench-ui/doodle-guess-v1/classroom-v1.7.2.html');
  const heard=[];
  const voices=[{name:'Daniel',lang:'en-GB'}, {name:'Samantha',lang:'en-US'}];
  const context=vm.createContext({document:{hidden:false}, soundOn:true,
    speechSynthesis:{getVoices:()=>voices, speak:utterance=>heard.push(utterance)},
    SpeechSynthesisUtterance:class {constructor(text){this.text=text;}}});
  context.window=context;
  vm.runInContext(page.slice(page.indexOf('function guessQuestion('),page.indexOf('function guessBubble(')),context);
  vm.runInContext(page.slice(page.indexOf('function speakGuess('),page.indexOf('function speakWord(')),context);
  context.speakGuess('Edi','rabbit');
  context.speakGuess('Poppy','cat');
  assert.equal(heard[0].text,'Is it a rabbit?');
  assert.equal(heard[1].text,'Is it a cat?');
  for (const [guess, expected] of [['pen','Is it a pen?'],['apple','Is it an apple?'],['an orange','Is it an orange?'],['water','Is it water?'],['shoes','Are they shoes?'],['unicorn','Is it a unicorn?']]) {
    assert.equal(context.guessQuestion(guess),expected);
  }
  assert.equal(heard[1].voice.name,'Samantha');
  assert.equal(heard[0].voice.name,'Daniel');
  voices.pop();
  context.speakGuess('Poppy','fish');
  assert.notEqual(heard[2].pitch,heard[0].pitch);
  context.soundOn=false;
  context.speakGuess('Edi','dog');
  assert.equal(heard.length,3);
});

function songUpload(duration, options = {}) {
  const file = { size: options.size ?? 1234567, name:options.name ?? 'Class recording.wav' };
  const calls = [], progress = [], revoked = [], controller = new AbortController();
  const pending = [...(options.pending ?? [])];
  class Audio {
    set src(url) {
      assert.equal(url, 'blob:test');
      assert.equal(this.preload, 'metadata');
      this.duration = duration;
      if (options.cancel) controller.abort();
      else if (options.broken) this.onerror();
      else this.onloadedmetadata();
    }
    removeAttribute(key) { assert.equal(key, 'src'); }
    load() {}
  }
  class FormData extends Map {
    append(key,value) { this.set(key,value); }
  }
  const api = {
    async request(url, { body, signal }) {
      assert.equal(url, '/api/ai/transcribe-song');
      if (body instanceof FormData) {
        assert.equal(body.get('mode'), 'import');
        assert.equal(body.get('audio'), file);
        assert.equal(signal, controller.signal);
        calls.push('import');
        return {jobId:'job'};
      }
      assert.equal(body.jobId,'job');
      calls.push(body.action);
      if (options.cancelJob && body.action==='status') controller.abort();
      if (pending.length) return {data:{status:'pending',...pending.shift()}};
      return {data:{status:'ready', duration, vocal_url:options.mix ?? '/uploads/movie.wav',instrumental_url:'/uploads/backing.mp3',
        lyrics:options.noLyrics ? [] : [{text:'Test',start:0,end:duration}],warning:options.noLyrics?'无歌词':''}};
    },
  };
  const scope = vm.createContext({ Audio, FormData, WBWorkbenchApi:api, setTimeout:fn=>setTimeout(fn,0), clearTimeout, URL:{
    createObjectURL(value) { assert.equal(value, file); return 'blob:test'; },
    revokeObjectURL(url) { revoked.push(url); },
  }});
  scope.window=scope;
  vm.runInContext(source('public/workbench-v6/song-upload.js'), scope);
  return { calls, revoked, progress, run:()=>scope.WBUploadSong(file,controller.signal,text=>progress.push(text)) };
}

test('WMA bypasses browser metadata and follows decoded server time for both tracks and lyrics', async () => {
  assert.match(source('public/workbench-v6/music.html'), /picker\.accept='[^']*\.wma[,'"]/);
  for (const name of ['Class.wma','Class.WMA']) {
    const attempt = songUpload(125.9,{name, broken:true, mix:'/uploads/recording.mp3', pending:[
      {message:'转换',processed:40}, {message:'识别',processed:63,duration:125.9},
    ]});
    const result = await attempt.run();
    assert.deepEqual(attempt.revoked, []);
    assert.deepEqual(attempt.calls, ['import','status','status','status']);
    assert.deepEqual(attempt.progress.slice(-2), ['转换 已处理 40 秒','识别 50%']);
    assert.equal(result.name, 'Class');
    assert.equal(result.duration,125.9);
    assert.equal(result.lyrics[0].end,result.duration);
    assert.equal(result.vocal_url,'/uploads/recording.mp3');
    assert.equal(result.instrumental_url,'/uploads/backing.mp3');
  }
  const large = songUpload(30,{name:'Class.wma',size:50*1024*1024+1});
  await assert.rejects(large.run,/50 MB/);
  assert.deepEqual(large.calls,[]);
});

test('upload sends the original song once and returns both tracks with timed lyrics at any duration', async () => {
  for (const seconds of [4.25, 300, 300.1, 617.75, 7200]) {
    const attempt = songUpload(seconds);
    const entry = await attempt.run();
    assert.equal(entry.duration, seconds);
    assert.equal(entry.name, 'Class recording');
    assert.equal(entry.wholeTrack, false);
    assert.equal(entry.lyrics[0].end,seconds);
    assert.equal(entry.vocal_url, '/uploads/movie.wav');
    assert.equal(entry.instrumental_url, '/uploads/backing.mp3');
    assert.deepEqual(attempt.calls, ['import','status']);
    assert.deepEqual(attempt.revoked, ['blob:test']);
  }
  const fallback = await songUpload(372,{noLyrics:true}).run();
  assert.equal(fallback.wholeTrack,true);
  assert.equal(fallback.warning,'无歌词');
  const pending = songUpload(372,{cancelJob:true});
  await assert.rejects(pending.run,/abort/i);
  assert.deepEqual(pending.calls,['import','status','cancel']);
});

test('local LRC fallback preserves repeats and silent gaps without extending the song', async () => {
  const scope = vm.createContext({window:{}});
  vm.runInContext(source('public/workbench-v6/song-upload.js'), scope);
  const parse = text => scope.window.WBUploadSong.readLrc(new Blob([text]),72);
  const rows = await parse('[ti:Test]\r\n[00:02.10]Hello\r\n[00:04]\r\n[01:02.345]Hello\r\n[01:07.5]Bye');
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [
    {text:'Hello',start:2.1,end:4}, {text:'Hello',start:62.345,end:67.5}, {text:'Bye',start:67.5,end:72},
  ]);
  for (const text of ['Hello', '[00:05]Hi\n[00:04]Bye', '[01:12]Hi', '[00:03]', '[00:60]Hi', '[00:05]Hi\n[00:05]Bye']) {
    await assert.rejects(parse(text), /时间|歌词/);
  }
});

test('silence is skipped and word offsets stay on the source timeline across windows', async () => {
  const pcm = Buffer.alloc(372*32000);
  const times = [2, 36, 337, 349];
  for (const time of times) pcm.writeInt16LE(9000,time*32000);
  const progress = [];
  const lines = await transcribeSongPcm([pcm.subarray(0,13333),pcm.subarray(13333)],async encoded=>{
    const wav = Buffer.from(encoded,'base64');
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(40),wav.length-44);
    assert.ok(wav.length<=60*32000+44);
    const start = (wav.indexOf(Buffer.from([40,35]),44)-44)/32000;
    assert.ok(start>=0);
    return {segments:[{text:'Test',start,end:start+0.25}]};
  },new AbortController().signal,n=>progress.push(n));
  assert.deepEqual(lines.map(line=>line.start),times);
  assert.equal(progress.at(-1),372);
});

test('invalid or cancelled uploads release the metadata URL, and the upload file size limit still applies', async () => {
  for (const [seconds,opts,reason] of [[0,{},/时长/], [Infinity,{},/时长/], [123,{broken:true},/读取歌曲/], [330,{cancel:true},/abort/i]]) {
    const attempt = songUpload(seconds, opts);
    await assert.rejects(attempt.run, reason);
    assert.deepEqual(attempt.calls, []);
    assert.deepEqual(attempt.revoked, ['blob:test']);
  }
  const large = songUpload(120, {size:50*1024*1024+1});
  await assert.rejects(large.run, /50 MB/);
  assert.deepEqual(large.calls, []);
  assert.deepEqual(large.revoked, []);
});
