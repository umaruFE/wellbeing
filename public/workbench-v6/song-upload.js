// The original recording stays intact. Its transcription supplies the clip boundaries.
window.WBTranscribeSong = async function(file, signal, report) {
  if (!file?.size || file.size>50*1024*1024) throw Error('请选择 50 MB 以内的歌曲。');
  if (window.WBWorkbenchApi.offline) throw Error('离线预览未连接转写服务，请在联网工作台上传歌曲。');
  report('正在读取歌曲…');
  const sampleRate=16000;
  const decoder=new OfflineAudioContext(1,1,sampleRate);
  let buffer=await decoder.decodeAudioData(await file.arrayBuffer()).catch(()=>null);
  signal.throwIfAborted();
  if (!buffer?.length || !(buffer.sampleRate>0)) throw Error('无法解码歌曲，请使用 MP3、WAV 或 M4A 文件。');
  const duration=buffer.duration;
  if (duration>300) throw Error('请选择 5 分钟以内的歌曲。');
  // Some decoders retain the source rate. Render the samples at the WAV rate
  // so word timestamps still line up with the original recording.
  if (buffer.sampleRate!==sampleRate) {
    const frames=Math.max(1,Math.round(duration*sampleRate));
    const renderer=new OfflineAudioContext(1,frames,sampleRate);
    const source=renderer.createBufferSource();
    source.buffer=buffer;
    source.connect(renderer.destination);
    source.start();
    buffer=await renderer.startRendering();
    signal.throwIfAborted();
    if (buffer.sampleRate!==sampleRate || buffer.length!==frames) throw Error('歌曲采样率转换失败，请更换浏览器后重试。');
  }
  const wav=new DataView(new ArrayBuffer(44+2*buffer.length));
  function tag(pos,str){for(let i=0;i<str.length;i++)wav.setUint8(pos+i,str.charCodeAt(i));}
  tag(0,'RIFF');wav.setUint32(4,wav.byteLength-8,true);tag(8,'WAVEfmt ');
  wav.setUint32(16,16,true);wav.setUint16(20,1,true);wav.setUint16(22,1,true);
  wav.setUint32(24,sampleRate,true);wav.setUint32(28,sampleRate*2,true);
  wav.setUint16(32,2,true);wav.setUint16(34,16,true);tag(36,'data');wav.setUint32(40,2*buffer.length,true);
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for(let i=0;i<buffer.length;i++){
    let sample=0;
    for(const channel of channels)sample+=channel[i];
    wav.setInt16(44+i*2,Math.max(-1,Math.min(1,sample/channels.length))*32767,true);
  }
  signal.throwIfAborted();
  report('正在识别英文歌词和逐句时间…');
  const body=new FormData();
  body.append('audio',new Blob([wav],{type:'audio/wav'}),'song.wav');
  const {data}=await WBWorkbenchApi.request('/api/ai/transcribe-song',{method:'POST',body,signal,timeout:285000});
  if(!data?.length)throw Error('没有识别到歌词，请上传人声清晰的英文歌曲。');
  report('正在保存原唱…');
  const vocal=await WBWorkbenchApi.upload(file,'music-audio',{signal});
  return {id:crypto.randomUUID(),name:file.name.replace(/\.[^.]*$/,''),lyrics:data,duration,vocal_url:vocal};
};
