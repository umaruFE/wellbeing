import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const sampleRate = 24000;
export interface SongBeat { word: string; note: number }

async function voice(word: string) {
  if (!/^[a-z]{1,18}$/i.test(word)) throw Error('每拍需要一个英文单词。');
  const { stdout } = await run('ffmpeg', ['-nostdin','-loglevel','error','-f','lavfi','-i',
    'flite=voice=slt:text='+word, '-ar',String(sampleRate),'-ac','1','-f','s16le','pipe:1'],
    {encoding:'buffer',timeout:5000,maxBuffer:sampleRate*8});
  const samples = Array.from({length:stdout.length/2},(_,i)=>stdout.readInt16LE(i*2)/32768);
  let a = 0, b = samples.length;
  while (a < b && Math.abs(samples[a]) < .006) a++;
  while (b > a && Math.abs(samples[b-1]) < .006) b--;
  if (b-a < 120) throw Error('未能合成英文唱词，请重试。');
  return samples.slice(Math.max(0,a-120),Math.min(samples.length,b+180));
}
function wave(samples: Float32Array) {
  const out = Buffer.alloc(44+samples.length*2);
  out.write('RIFF'); out.writeUInt32LE(out.length-8,4); out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22);
  out.writeUInt32LE(sampleRate,24); out.writeUInt32LE(sampleRate*2,28); out.writeUInt16LE(2,32);
  out.writeUInt16LE(16,34); out.write('data',36); out.writeUInt32LE(samples.length*2,40);
  samples.forEach((value,i)=>out.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,value))),44+2*i));
  return out;
}
// Pitch-synchronous overlap/add keeps the word's consonants while the vowel follows its note.
function sing(samples:number[], frames:number, hz:number) {
  const out=new Float32Array(frames), weights=new Float32Array(frames);
  const period=Math.round(sampleRate/hz);
  for(let center=0;center<frames;center+=period){
    const src=Math.round(center/frames*samples.length);
    let peak=src;
    for(let j=Math.max(0,src-60);j<Math.min(samples.length,src+60);j++) if(samples[j]>samples[peak])peak=j;
    for(let k=-period;k<=period;k++){
      const i=center+k, j=peak+k;
      if(i<0 || i>=frames || j<0 || j>=samples.length)continue;
      const w=.5+.5*Math.cos(Math.PI*k/period);
      out[i]+=w*samples[j]; weights[i]+=w;
    }
  }
  for(let i=0;i<frames;i++)out[i]/=Math.max(.01,weights[i]);
  return out;
}
export async function renderBeatSong(beats:SongBeat[],bpm:number) {
  if (![4,8].includes(beats.length) || ![80,96,100,120].includes(bpm)) throw Error('无效的歌曲拍数或速度。');
  const beatFrames=sampleRate*60/bpm;
  const backing=new Float32Array(beats.length*beatFrames), vocal=new Float32Array(backing.length);
  const voices=new Map<string,number[]>();
  for (let beat=0;beat<beats.length;beat++) {
    const {word,note}=beats[beat];
    if (!voices.has(word)) voices.set(word,await voice(word));
    const hz=440*Math.pow(2,(note-69)/12), sung=sing(voices.get(word)!,Math.floor(beatFrames*.9),hz);
    for(let i=0;i<beatFrames;i++){
      const t=i/sampleRate, angle=2*Math.PI*t, attack=Math.min(1,i/100), release=Math.min(1,(beatFrames-i)/650);
      const melody=Math.sin(angle*hz)+.3*Math.sin(angle*hz*2);
      const band=attack*release*(.12*Math.exp(-4*t)*melody+.07*Math.exp(-5*t)*Math.sin(angle*hz/2)+
        .12*Math.exp(-27*t)*Math.sin(angle*(beat%4===0?100:170)));
      const idx=beat*beatFrames+i;
      backing[idx]=band;
      vocal[idx]=band*.68+(sung[i]||0)*1.45*Math.min(1,i/60,(sung.length-i)/210);
    }
  }
  return {vocal:wave(vocal),backing:wave(backing),actualDuration:backing.length/sampleRate};
}
