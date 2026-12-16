import {unlock} from './access.js';
import {input} from './sound.js';
import {pack,safeName} from './archive.js';

const $ = id => document.getElementById(id);
const audio = $('audio'), canvas = $('meter'), ctx = canvas.getContext('2d');
const put = (id,text) => { $(id).textContent = text; };
const format = t => String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
const pad = n => String(n).padStart(2,'0');
let role, index = 0, takes = new Map(), db, recorder, timer, startTime, playbackUrl;
let mode = 'idle', peak = 0, playing = false, volatile = false;
const line = () => role.lines[index];
const current = () => takes.get(line().id);
const busy = () => mode !== 'idle';
const pending = () => mode === 'arming' || mode === 'recording';
const duration = t => t.frames/t.rate;
function notice(message = '', error = false) {
  $('notice').hidden = !message;
  $('notice').classList.toggle('error',error);
  put('notice',message);
}
function warnStorage() {
  volatile = true;
  notice('Нет доступа к хранилищу. До выхода скачайте ZIP, иначе новые записи пропадут.',true);
}
function openDatabase() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('object17-voice',1);
    req.onupgradeneeded = () => {
      const table = req.result.createObjectStore('takes',{keyPath:['roleId','id']});
      table.createIndex('role','roleId');
    };
    req.onblocked = req.onerror = () => reject(Error('db'));
    req.onsuccess = () => {
      const conn = req.result;
      conn.onversionchange = () => conn.close();
      resolve(conn);
    };
  });
}
function store(take) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('takes',take ? 'readwrite' : 'readonly');
    const table = tx.objectStore('takes');
    const request = take ? table.put(take) : table.index('role').getAll(role.id);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(Error('db'));
  });
}
function valid(value) {
  const keys = new Set();
  return value && typeof value.id === 'string' && value.id && typeof value.name === 'string'
    && Array.isArray(value.lines) && value.lines.length && value.lines.every(row => {
      if (!row || typeof row.id !== 'string' || !row.id || keys.has(row.id)
          || typeof row.text !== 'string' || typeof row.key !== 'string') return false;
      keys.add(row.id);
      return true;
    });
}
$('enter').disabled = false;
$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const value = $('code').value.trim();
  if (!value || $('enter').disabled) return;
  $('entryError').hidden = true;
  $('enter').disabled = true;
  put('enterText','Открываем…');
  try {
    const unlocked = await unlock(value);
    if (!valid(unlocked)) throw Error('contract');
    role = unlocked;
    $('code').value = '';
    takes.clear();
    volatile = false;
    notice();
    try {
      db = await openDatabase();
      const saved = await store();
      const active = new Set(role.lines.map(l=>l.id));
      for (const take of saved) if (active.has(take.id)) takes.set(take.id,take);
    } catch { warnStorage(); }
    index = Math.max(0,role.lines.findIndex(l=>!takes.has(l.id)));
    put('roleName',role.name); put('mobileName',role.name);
    put('roleDirection',role.direction || '');
    $('roleDirection').hidden = !role.direction;
    $('entry').hidden = true;
    $('actions').hidden = $('studio').hidden = false;
    showLine();
  } catch {
    put('entryError','Не удалось открыть роль. Проверьте код и попробуйте ещё раз.');
    $('entryError').hidden = false;
    $('code').focus();
    $('code').select();
  } finally { $('enter').disabled = false; put('enterText','Открыть роль'); }
};

function setList(open) {
  $('studio').classList.toggle('browse',open);
  $('toggle').setAttribute('aria-expanded',String(open));
  if (open) reveal();
}
$('toggle').onclick = () => setList(!$('studio').classList.contains('browse'));
function reveal() {
  const parent = $('lines'), selected = parent.querySelector('[aria-current]');
  if (!selected) return;
  const delta = selected.getBoundingClientRect().top - parent.getBoundingClientRect().top;
  if (delta < 0 || delta+selected.offsetHeight > parent.clientHeight) parent.scrollTop += delta - 20;
}
function list() {
  const q = $('searchField').value.trim().toLowerCase();
  const frag = document.createDocumentFragment();
  role.lines.forEach((l,i) => {
    const saved = takes.has(l.id);
    if (saved && $('missing').checked) return;
    if (q && ![l.scene,l.text,l.direction,l.en,pad(i+1)].join(' ').toLowerCase().includes(q)) return;
    const b = document.createElement('button');
    b.disabled = busy();
    if (index === i) b.setAttribute('aria-current','true');
    const n = document.createElement('span'), txt = document.createElement('span'), mark = document.createElement('span');
    n.textContent = pad(i+1);
    txt.textContent = l.text;
    mark.textContent = saved ? '✓' : '○';
    mark.className = saved ? 'saved' : '';
    mark.setAttribute('aria-label',saved ? 'Записано' : 'Без записи');
    b.append(n,txt,mark);
    b.onclick = () => select(i);
    frag.append(b);
  });
  if (!frag.childNodes.length) {
    const p = document.createElement('p');
    p.textContent = !q && takes.size === role.lines.length ? 'Все реплики записаны' : 'Ничего не найдено';
    frag.append(p);
  }
  $('lines').replaceChildren(frag);
}
$('searchField').oninput = $('missing').onchange = list;
$('prev').onclick = () => select(index-1);
$('next').onclick = () => select(index+1);
function select(i) {
  if (busy() || i<0 || i>=role.lines.length) return;
  index = i; setList(false);
  if (volatile) warnStorage(); else notice();
  showLine();
}
function showLine() {
  const l = line();
  put('position',pad(index+1)+' / '+pad(role.lines.length));
  put('scene',l.scene || ''); put('text',l.text); put('en',l.en || '');
  $('translation').hidden = !l.en;
  $('translation').open = false;
  put('direction',l.direction || '');
  $('directionBlock').hidden = !l.direction;
  $('cue').scrollTop = 0;
  refreshAudio(); update(); reveal();
}
function update() {
  const t = current(), n = takes.size, total = role.lines.length;
  const live = mode === 'recording', waiting = mode === 'arming';
  put('count',n+' из '+total); put('mobileCount',n+'/'+total);
  $('progress').max = total; $('progress').value = n;
  $('prev').disabled = busy() || index === 0;
  $('next').disabled = busy() || index === total-1;
  for (const id of ['leave','missing','searchField','toggle']) $(id).disabled = busy();
  $('zip').disabled = busy() || !n;
  $('record').disabled = busy() && !pending();
  $('record').classList.toggle('live',pending());
  put('recordText',live ? 'Остановить' : waiting ? 'Отмена' : t ? 'Переписать' : 'Записать');
  put('take','Дубль '+pad((t?.number || 0) + (!t || pending() ? 1 : 0)));
  const labels = {arming:'Доступ…',recording:'Идёт запись',saving:'Сохранение…',packing:'Сборка ZIP…'};
  put('state',labels[mode] || (t ? 'Записано' : 'Готов к записи'));
  $('state').classList.toggle('saved',!!t && !busy());
  $('play').disabled = !t || busy();
  $('status').classList.toggle('on',live);
  put('statusText',live ? 'Микрофон включён' : waiting ? 'Доступ к микрофону' : 'Микрофон выключен');
  $('seek').hidden = !t || busy();
  $('scale').classList.toggle('faded',!!t && !pending());
  put('clock',format(t && !pending() ? Math.ceil(duration(t)) : 0));
  list(); draw();
}
function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h || !role) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
  ctx.scale(scale,scale);
  const t = current();
  if (t && !pending()) {
    const size = w/t.peaks.length;
    t.peaks.forEach((x,i) => {
      const height = Math.max(2, Math.sqrt(x/255)*h);
      ctx.fillStyle = i/t.peaks.length < audio.currentTime/duration(t) ? '#ffb65c' : '#74cbb9';
      ctx.fillRect(i*size,(h-height)/2,Math.max(1,size*.68),height);
    });
  } else {
    const bars = Math.floor(w/7), dbfs = 20*Math.log10(Math.max(.001,peak));
    for (let i=0;i<bars;i++) {
      const x = i/bars;
      ctx.fillStyle = x < (dbfs+60)/60 ? (x>.96 ? '#ff6759' : x>.8 ? '#ffc266' : '#78ddbc') : '#334043';
      ctx.fillRect(w*x,3,w/bars-2,h-6);
    }
  }
}
new ResizeObserver(draw).observe(canvas);
function resetPlayer() {
  audio.pause();
  audio.removeAttribute('src'); audio.load();
  if (playbackUrl) URL.revokeObjectURL(playbackUrl);
  playbackUrl = null;
  $('seek').value = 0;
  playerState(false);
}
function refreshAudio() {
  resetPlayer();
  if (current()) {
    playbackUrl = URL.createObjectURL(current().wav);
    audio.src = playbackUrl;
  }
}
function playerState(active) {
  playing = active;
  put('playText',active ? 'Пауза' : 'Прослушать');
  $('playIconUse').setAttribute('href',active ? '#pauseIcon' : '#playIcon');
}
audio.onplay = () => playerState(true);
audio.onpause = () => playerState(false);
audio.ontimeupdate = () => {
  if (!role || busy() || !current()) return;
  const ratio = audio.currentTime/duration(current());
  $('seek').value = Math.round(ratio*1000);
  put('clock',format(audio.currentTime || Math.ceil(duration(current()))));
  draw();
};
audio.onended = () => { audio.currentTime = 0; playerState(false); };
$('seek').oninput = e => { audio.currentTime = duration(current())*Number(e.target.value)/1000; };
$('play').onclick = async () => {
  if (playing) { audio.pause(); return; }
  try { await audio.play(); }
  catch { if (role && !busy()) notice('Не удалось воспроизвести дубль. Скачайте ZIP и проверьте WAV.',true); }
};
function micError(error) {
  if (error.name === 'NotAllowedError') return 'Разрешите сайту доступ к микрофону в настройках браузера.';
  if (error.name === 'NotFoundError') return 'Микрофон не найден. Подключите устройство и повторите запись.';
  if (error.message === 'unsupported') return 'Нужен современный браузер и защищённое соединение HTTPS.';
  if (error.message === 'silent') return 'Звука нет. Проверьте микрофон и повторите запись.';
  return 'Не удалось получить звук. Проверьте подключение микрофона и доступ к нему.';
}
async function begin() {
  if (busy()) return;
  audio.pause();
  if (current()) audio.currentTime = 0;
  mode = 'arming'; peak = 0;
  notice(current() ? 'После остановки новый дубль заменит предыдущий.' : '');
  update();
  const session = input(x=>{ peak=x; draw(); },()=>{ if (mode==='recording' && session === recorder) stop(true); });
  recorder = session;
  try {
    await session.start();
    if (recorder !== session) return;
    mode = 'recording'; startTime = performance.now();
    timer = setInterval(()=>put('clock',format((performance.now()-startTime)/1000)),200);
    update();
  } catch (e) {
    session.close();
    if (recorder !== session) return;
    mode = 'idle'; recorder = null; update();
    notice(micError(e),true);
  }
}
async function stop(interrupted=false) {
  if (!pending()) return;
  const session = recorder;
  recorder = null;
  clearInterval(timer);
  if (mode === 'arming') {
    session.close(); mode = 'idle'; update(); notice('Запрос отменён.');
    return;
  }
  mode = 'saving';
  const sound = session.stop();
  update();
  try {
    const data = await sound;
    if (data.frames/data.rate < .15 || (interrupted && current())) throw Error('short');
    const next = {...data, id:line().id, roleId:role.id, at:new Date().toISOString(), number:(current()?.number || 0)+1};
    takes.set(next.id,next);
    refreshAudio();
    try {
      await store(next);
      notice(interrupted ? 'Запись прервалась. Прослушайте получившийся фрагмент.' : 'Дубль сохранён в этом браузере.',interrupted);
    } catch { volatile = true; }
    if (volatile) warnStorage();
  } catch (e) {
    notice((e.message === 'short' ? 'Запись прервана или слишком короткая.' : micError(e))+(current() ? ' Прежний дубль сохранён.' : ''),true);
  } finally { peak = 0; mode = 'idle'; update(); }
}
function toggleRecord() { if (pending()) stop(); else begin(); }
$('record').onclick = toggleRecord;
$('zip').onclick = async () => {
  if (busy() || !takes.size) return;
  audio.pause(); mode = 'packing'; update();
  try {
    const blob = await pack(role,takes), url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = 'object17-'+safeName(role.id)+'.zip';
    link.href = url; document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    notice('ZIP подготовлен. Проверьте загрузку и передайте файл режиссёру.');
  } catch (e) {
    notice(e.message==='size' ? 'Записи превышают предел формата ZIP32.' : 'Не удалось создать ZIP. Записи остались в браузере.',true);
  } finally { mode = 'idle'; update(); }
};
$('leave').onclick = () => {
  if (busy() || (volatile && takes.size && !confirm('Записи в памяти будут потеряны. Вы уже скачали ZIP?'))) return;
  resetPlayer();
  db?.close(); db = null; role = null; takes.clear();
  $('studio').hidden = $('actions').hidden = true;
  $('entry').hidden = false;
  for (const id of ['roleName','mobileName','roleDirection','scene','text','direction','en','lines']) put(id,'');
  $('searchField').value = ''; $('missing').checked = false;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  setList(false); $('code').focus();
};
document.addEventListener('keydown',e => {
  if (!role || $('studio').hidden || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input,textarea')) return;
  if (e.key === 'Escape') {
    if (pending()) {
      recorder.close(); recorder = null; clearInterval(timer); peak = 0;
      mode = 'idle'; update(); notice('Запись отменена. Дубли не изменились.');
    } else setList(false);
    return;
  }
  if ($('studio').classList.contains('browse')) return;
  if (e.code === 'Space' && !e.target.closest('button,summary')) { e.preventDefault(); toggleRecord(); }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); select(index+(e.key === 'ArrowLeft' ? -1 : 1));
  }
});
function interrupt() { if (pending()) stop(true); audio.pause(); }
window.addEventListener('pagehide',interrupt);
document.addEventListener('visibilitychange',()=>{ if (document.hidden) interrupt(); });
window.addEventListener('beforeunload',e=>{
  if (pending() || mode==='saving' || (volatile && takes.size)) { e.preventDefault(); e.returnValue = ''; }
});
