// RIFF PCM, mono. The rate is the AudioContext's actual output rate.
function header(size) {
  const b = new Uint8Array(size), v = new DataView(b.buffer);
  return { b, u16: (p,n) => v.setUint16(p,n,true), u32: (p,n) => v.setUint32(p,n,true) };
}

export function wave(chunks, rate) {
  const frames = chunks.reduce((n,a) => n + a.length, 0);
  if (!frames || frames > 0x7fffffd0) throw Error('size');
  const {b,u16,u32} = header(44);
  u32(0,0x46464952); u32(4,36+frames*2); u32(8,0x45564157);
  u32(12,0x20746d66); u32(16,16); u16(20,1); u16(22,1);
  u32(24,rate); u32(28,rate*2); u16(32,2); u16(34,16);
  u32(36,0x61746164); u32(40,frames*2);
  const bytes = new Uint8Array(frames*2), view = new DataView(bytes.buffer);
  const peaks = new Uint8Array(120);
  let i = 0;
  for (const block of chunks) for (const sample of block) {
    const s = Math.min(1, Math.max(-1, sample));
    const j = Math.floor(i * peaks.length / frames);
    peaks[j] = Math.max(peaks[j], Math.round(Math.abs(s)*255));
    view.setInt16(i++*2, Math.round(s * (s < 0 ? 32768 : 32767)), true);
  }
  return { wav: new Blob([b,bytes], {type:'audio/wav'}), frames, rate, peaks };
}

const crcTable = Uint32Array.from({length:256}, (_, c) => {
  for (let i=0; i<8; i++) c = (c>>>1) ^ ((c&1) ? 0xedb88320 : 0);
  return c;
});

async function checksum(blob) {
  let crc = -1;
  for (let i=0; i<blob.size; i+=1048576) {
    const bytes = new Uint8Array(await blob.slice(i, i+1048576).arrayBuffer());
    for (const x of bytes) crc = (crc>>>8) ^ crcTable[(crc^x)&255];
  }
  return ~crc >>> 0;
}

// STORE records reference the WAV blobs. No second in-memory copy of all takes.
async function zip(files) {
  const body = [], directory = [], date = new Date();
  const day = ((date.getFullYear()-1980)<<9) | ((date.getMonth()+1)<<5) | date.getDate();
  const time = (date.getHours()<<11) | (date.getMinutes()<<5) | (date.getSeconds()>>1);
  let offset = 0, central = 0;
  if (files.length >= 65535) throw Error('size');
  for (const [filename, file] of files) {
    const name = new TextEncoder().encode(filename);
    if (offset+file.size+name.length+30 >= 0xffffffff) throw Error('size');
    const local = header(30), entry = header(46);
    local.u32(0,0x04034b50); local.u16(4,20); local.u16(6,0x800);
    local.u16(10,time); local.u16(12,day); local.u32(14,await checksum(file));
    local.u32(18,file.size); local.u32(22,file.size); local.u16(26,name.length);
    entry.u32(0,0x02014b50); entry.u16(4,20); entry.b.set(local.b.subarray(4),6);
    entry.u32(42,offset);
    body.push(local.b,name,file); directory.push(entry.b,name);
    offset += 30+name.length+file.size;
    central += 46+name.length;
  }
  if (offset+central+22 >= 0xffffffff) throw Error('size');
  const end = header(22);
  end.u32(0,0x06054b50); end.u16(8,files.length); end.u16(10,files.length);
  end.u32(12,central); end.u32(16,offset);
  return new Blob([...body,...directory,end.b], {type:'application/zip'});
}

export function safeName(id) {
  const name = id.replace(/[^A-Za-z0-9._-]/g,'_').replace(/^\.+|\.+$/g,'').slice(0,150) || 'audio';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '_'+name : name;
}

export async function pack(role, takes) {
  const files = [], used = new Set(), lines = [];
  for (const line of role.lines) {
    const take = takes.get(line.id);
    if (!take) continue;
    const base = safeName(line.id);
    let stem = base, n = 1;
    while (used.has(stem.toLowerCase())) stem = base+'_'+(++n);
    used.add(stem.toLowerCase());
    const file = stem+'.wav';
    files.push([file,take.wav]);
    lines.push({id:line.id, key:line.key, file, take:take.number, recordedAt:take.at,
      sampleRate:take.rate, frames:take.frames, durationMs:Math.round(take.frames*1000/take.rate)});
  }
  const manifest = {version:1, roleId:role.id, format:'PCM', bitDepth:16, channels:1, lines};
  files.push(['manifest.json',new Blob([JSON.stringify(manifest,null,2)+'\n'])]);
  return zip(files);
}
