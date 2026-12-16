import {wave} from './archive.js';

export function input(onLevel, onEnd) {
  let ctx, stream, node, source, muted, closed = false, finish;
  const chunks = [];
  function add(data) {
    if (!data) { finish?.(); return; }
    chunks.push(data);
    let peak = 0;
    for (const x of data) peak = Math.max(peak,Math.abs(x));
    onLevel(peak);
  }
  function release() {
    for (const track of stream?.getTracks() || []) {
      track.onended = null;
      track.stop();
    }
  }
  function close() {
    closed = true;
    release();
    if (node?.port) node.port.close();
    if (node) node.onaudioprocess = null;
    node?.disconnect(); source?.disconnect(); muted?.disconnect();
    ctx?.close().catch(()=>{});
  }
  async function start() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || !navigator.mediaDevices?.getUserMedia) throw Error('unsupported');
    ctx = new Audio({latencyHint:'interactive'});
    const running = ctx.resume().catch(()=>{});
    stream = await navigator.mediaDevices.getUserMedia({video:false,audio:{
      channelCount:1, echoCancellation:false, noiseSuppression:false, autoGainControl:false
    }});
    if (closed) { release(); return; }
    await running;
    if (closed) return;
    if (ctx.state !== 'running') throw Error('suspended');
    const options = {channelCount:1,channelCountMode:'explicit'};
    source = ctx.createMediaStreamSource(stream);
    muted = ctx.createGain();
    muted.gain.value = 0;
    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule(new URL('./pcm.js',import.meta.url));
        if (closed) return;
        node = new AudioWorkletNode(ctx,'studio-input',options);
        node.port.onmessage = e => add(e.data);
        node.onprocessorerror = onEnd;
      } catch {
        if (closed) return;
      }
    }
    if (!node) {
      if (!ctx.createScriptProcessor) throw Error('unsupported');
      node = ctx.createScriptProcessor(4096,1,1);
      node.onaudioprocess = e => add(e.inputBuffer.getChannelData(0).slice());
    }
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== 'live') throw Error('ended');
    track.onended = onEnd;
    ctx.onstatechange = () => { if (!closed && ctx.state !== 'running') onEnd(); };
    source.connect(node).connect(muted).connect(ctx.destination);
  }
  async function stop() {
    release();
    try {
      if (node?.port) {
        await new Promise((resolve,reject) => {
          const timer = setTimeout(()=>reject(Error('flush')),1500);
          finish = () => { clearTimeout(timer); resolve(); };
          node.port.postMessage('flush');
        });
      }
      const rate = ctx.sampleRate;
      if (!chunks.length || chunks.every(a=>a.every(x=>Math.abs(x)<0.00002))) throw Error('silent');
      return wave(chunks,rate);
    } finally { close(); }
  }
  return {start,stop,close};
}
