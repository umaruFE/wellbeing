import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import vm from 'node:vm';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { code } = transformSync(source('api/src/lib/experience/song-segments.ts'), { loader:'ts',format:'esm' });
const { songSegments } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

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
  vm.runInContext(page.slice(page.indexOf('function speakGuess('),page.indexOf('function speakWord(')),context);
  context.speakGuess('Edi','rabbit');
  context.speakGuess('Poppy','cat');
  assert.equal(heard[0].text,'rabbit');
  assert.equal(heard[1].voice.name,'Samantha');
  assert.equal(heard[0].voice.name,'Daniel');
  voices.pop();
  context.speakGuess('Poppy','fish');
  assert.notEqual(heard[2].pitch,heard[0].pitch);
  context.soundOn=false;
  context.speakGuess('Edi','dog');
  assert.equal(heard.length,3);
});

function songUpload(rate, renderedRate=16000) {
  const original = {size:128, name:'test.wav', arrayBuffer:async()=>new ArrayBuffer(128)};
  const decoded = {sampleRate:rate, length:rate/2, duration:0.5, numberOfChannels:2,
    getChannelData:index => new Float32Array(rate/2).fill(index ? 0.25 : 0.75)};
  const calls = [];
  class AudioContext {
    constructor(channels, frames, sampleRate) {
      calls.push([channels,frames,sampleRate]);
      this.frames=frames;
    }
    async decodeAudioData() { return decoded; }
    createBufferSource() {
      return this.source={connect(){}, start(){this.started=true;}};
    }
    async startRendering() {
      assert.equal(this.source.buffer,decoded);
      assert.equal(this.source.started,true);
      return {sampleRate:renderedRate, length:this.frames, duration:this.frames/renderedRate,
        numberOfChannels:1, getChannelData:()=>new Float32Array(this.frames).fill(0.5)};
    }
  }
  const api = {
    async request(path,{body}) {
      assert.equal(path,'/api/ai/transcribe-song');
      api.wav = Buffer.from(await body.get('audio').arrayBuffer());
      return {data:[{start:0,end:0.5,text:'Hello'}]};
    },
    async upload(file) { assert.equal(file,original); return '/original.wav'; }
  };
  const scope=vm.createContext({OfflineAudioContext:AudioContext, FormData, Blob, crypto, WBWorkbenchApi:api});
  scope.window=scope;
  vm.runInContext(source('public/workbench-v6/song-upload.js'),scope);
  return {api, calls, run:()=>scope.WBTranscribeSong(original,new AbortController().signal,()=>{})};
}

for (const rate of [16000,44100,48000]) {
  test('song upload uses 16 kHz mono and preserves duration for '+rate+' Hz decoder output', async () => {
    const {api,calls,run} = songUpload(rate);
    const song = await run();
    assert.equal(song.duration,0.5);
    assert.equal(song.vocal_url,'/original.wav');
    assert.equal(calls.length,rate===16000 ? 1 : 2);
    if (rate!==16000) assert.deepEqual(calls[1],[1,8000,16000]);
    assert.equal(api.wav.readUInt16LE(22),1);
    assert.equal(api.wav.readUInt32LE(24),16000);
    assert.equal(api.wav.readUInt32LE(28),32000);
    assert.equal(api.wav.readUInt32LE(40),16000);
    assert.equal(api.wav.length,16044);
    assert.equal(api.wav.readInt16LE(44),16383);
  });
}

test('a failed song resample never uploads mislabeled audio', async () => {
  const {api,run}=songUpload(44100,44100);
  await assert.rejects(run,/采样率转换失败/);
  assert.equal(api.wav,undefined);
});
