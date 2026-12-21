/* Temporizador WOD · app.js
   Temporizador de CrossFit / HIIT: Tabata, AMRAP, EMOM, For Time, Intervalos, Cuenta atrás y Cronómetro.
   Solo usa su propia base IndexedDB (wodDB) y su propia caché (wod-). No toca nada de otras apps. */
'use strict';
const APP = 'wod', VER = '1.0.0', DBN = 'wodDB';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/* ?vel=N acelera el reloj (solo para las pruebas automáticas) */
const VEL = (() => { const v = +new URLSearchParams(location.search).get('vel'); return v > 0 && v <= 200 ? v : 1 })();
const now = () => performance.now() * VEL;

/* ================= base de datos ================= */
let db;
function idbOpen() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => { const d = r.result; for (const n of ['favs', 'hist', 'ideas', 'mp3', 'mp3b']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv') };
    r.onsuccess = () => { db = r.result; ok() }; r.onerror = () => ko(r.error); r.onblocked = () => ko(new Error('La base de datos está bloqueada por otra pestaña de esta app.'));
  })
}
const st = (n, m = 'readonly') => db.transaction(n, m).objectStore(n);
const idbAll = n => new Promise(ok => { try { const q = st(n).getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]) } catch (e) { ok([]) } });
const idbGet = (n, k) => new Promise(ok => { try { const q = st(n).get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined) } catch (e) { ok(undefined) } });
const wr = (n, f) => new Promise((ok, ko) => { const t = db.transaction(n, 'readwrite'); f(t.objectStore(n)); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error || new Error('Operación cancelada')) });
const idbPut = (n, v) => wr(n, s => s.put(v));
const idbDel = (n, k) => wr(n, s => s.delete(k));
const idbClear = n => wr(n, s => s.clear());
const kvGet = k => idbGet('kv', k);
const kvPut = (k, v) => wr('kv', s => s.put(v, k));

/* ================= estado ================= */
const DEF_A = { prep: 10, voz: true, avisos: true, pitidos: true, volBip: .8, vib: true, musica: 'r1', volMus: 1, volVoz: 1, descMus: 'bajar', bkM: 1, bkC: 1 };
let A = { ...DEF_A }, FAVS = [], HIST = [], IDEAS = [], MP3 = [], ULT = {}, BK = { t: 0, n: 0 };
const savA = () => kvPut('ajustes', A);
function bump() { BK.n = (BK.n || 0) + 1; kvPut('bk', BK) }

/* ================= tipos de entreno ================= */
const pasoS = v => v < 60 ? 5 : v < 300 ? 15 : 60;
const CAMPOS = {
  work: { n: 'Trabajo', s: 1, min: 5, max: 3600, paso: pasoS, col: 'var(--work)' },
  rest: { n: 'Descanso', s: 1, min: 0, max: 3600, paso: pasoS, col: '#F87171' },
  rondas: { n: 'Rondas', min: 1, max: 99, paso: () => 1 },
  series: { n: 'Series', min: 1, max: 20, paso: () => 1, ayuda: 'bloques de rondas' },
  restSet: { n: 'Descanso entre series', s: 1, min: 0, max: 900, paso: v => v < 60 ? 5 : 15, col: '#93C5FD' },
  dur: { n: 'Duración', s: 1, min: 10, max: 7200, paso: v => v < 60 ? 5 : v < 600 ? 30 : 60 },
  cada: { n: 'Cada', s: 1, min: 10, max: 900, paso: v => v < 60 ? 5 : 15 },
  veces: { n: 'Veces', min: 1, max: 99, paso: () => 1, ayuda: 'cuántos intervalos' },
  cap: { n: 'Límite de tiempo', s: 1, min: 0, max: 7200, paso: v => v < 300 ? 30 : 60, cero: 'Sin límite' }
};
const TIPOS = {
  tabata: { n: 'Tabata', sub: '20/10 × 8', campos: ['work', 'rest', 'rondas'], def: { work: 20, rest: 10, rondas: 8 } },
  amrap: { n: 'AMRAP', sub: 'Máximo de rondas', campos: ['dur'], def: { dur: 600 } },
  emom: { n: 'EMOM', sub: 'Cada minuto', campos: ['cada', 'veces'], def: { cada: 60, veces: 10 } },
  fortime: { n: 'For Time', sub: 'Lo antes posible', campos: ['cap'], def: { cap: 1200 } },
  intervalos: { n: 'Intervalos', sub: 'Trabajo / descanso', campos: ['work', 'rest', 'rondas', 'series', 'restSet'], def: { work: 40, rest: 20, rondas: 10, series: 1, restSet: 60 } },
  cuenta: { n: 'Cuenta atrás', sub: 'Un tiempo fijo', campos: ['dur'], def: { dur: 300 } },
  crono: { n: 'Cronómetro', sub: 'Libre, con vueltas', campos: [], def: {} }
};
const AYUDA_T = {
  tabata: 'Trabajo y descanso que se repiten. El clásico: 20" a tope, 10" de descanso, 8 veces.',
  amrap: 'Tantas rondas como puedas en el tiempo. Toca «+1 ronda» al acabar cada una.',
  emom: 'Al empezar cada intervalo haces el trabajo; lo que sobra es descanso.',
  fortime: 'Haces el trabajo lo antes posible. Toca «Terminé» al acabar; el límite es opcional.',
  intervalos: 'Como el Tabata pero a tu medida, con series si quieres (p. ej. 3 series de 5 rondas).',
  cuenta: 'Una cuenta atrás con aviso al final.',
  crono: 'Cronómetro que sube, con vueltas. Toca «Terminé» para pararlo.'
};
function limpiaCfg(tipo, c) {
  const T = TIPOS[tipo], o = {};
  for (const k of T.campos) { const F = CAMPOS[k]; let v = Math.round(+((c || {})[k])); if (!Number.isFinite(v)) v = T.def[k]; o[k] = Math.min(F.max, Math.max(F.min, v)) }
  return o;
}
const fmtS = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}` };
const fmtC = s => s < 60 ? s + '"' : fmtS(s);
function desc(tipo, c) {
  switch (tipo) {
    case 'tabata': return `${fmtC(c.work)} / ${fmtC(c.rest)} × ${c.rondas}`;
    case 'intervalos': return `${fmtC(c.work)} / ${fmtC(c.rest)} × ${c.rondas}${c.series > 1 ? ` · ${c.series} series` : ''}`;
    case 'emom': return `Cada ${fmtS(c.cada)} × ${c.veces}`;
    case 'amrap': case 'cuenta': return fmtS(c.dur);
    case 'fortime': return c.cap ? `Límite ${fmtS(c.cap)}` : 'Sin límite';
    default: return 'Libre';
  }
}
/* tramos del entreno: f = prep | work | rest | set; d en ms (null = abierto); sube = el reloj cuenta hacia arriba */
function construir(tipo, c, prep = A.prep) {
  const S = [], add = o => S.push(o);
  if (prep > 0) add({ f: 'prep', d: prep * 1000 });
  if (tipo === 'tabata' || tipo === 'intervalos') {
    const R = c.rondas, SE = tipo === 'intervalos' ? c.series : 1;
    for (let s = 1; s <= SE; s++) for (let r = 1; r <= R; r++) {
      add({ f: 'work', d: c.work * 1000, r, R, s, S: SE });
      const ult = r === R;
      if (ult && s < SE && c.restSet > 0) add({ f: 'set', d: c.restSet * 1000, r, R, s, S: SE });
      else if (!(ult && s === SE) && c.rest > 0) add({ f: 'rest', d: c.rest * 1000, r, R, s, S: SE });
    }
  } else if (tipo === 'emom') { for (let i = 1; i <= c.veces; i++) add({ f: 'work', d: c.cada * 1000, r: i, R: c.veces }) }
  else if (tipo === 'amrap' || tipo === 'cuenta') add({ f: 'work', d: c.dur * 1000 });
  else if (tipo === 'fortime') add({ f: 'work', d: c.cap ? c.cap * 1000 : null, sube: true });
  else add({ f: 'work', d: null, sube: true });
  let t = 0; for (const s of S) { s.ini = t; if (s.d) t += s.d }
  return S;
}
const totalMs = segs => segs.some(s => !s.d) ? null : segs.reduce((a, s) => a + s.d, 0);
const totalTxt = (tipo, c, prep = A.prep) => { const t = totalMs(construir(tipo, c, prep)); return t === null ? (tipo === 'fortime' ? 'Sin límite' : 'Libre') : fmtS(t / 1000) };

/* ================= utilidades de pantalla ================= */
let toastT;
function toast(t, ms = 2200) { const e = $('#toast'); e.textContent = t; e.classList.toggle('on', !!t); clearTimeout(toastT); if (t) toastT = setTimeout(() => e.classList.remove('on'), ms) }
let dlgRes = null;
/* dlg(html, botones, leer): leer() se llama antes de cerrar y su valor queda en dlg.val */
function dlg(html, bts, leer) {
  return new Promise(ok => {
    if (dlgRes) dlgRes(null);
    $('#ovb').innerHTML = html + `<div class="bts">${bts.map(([k, t, c]) => `<button class="btn ${c || ''}" data-dk="${k}">${esc(t)}</button>`).join('')}</div>`;
    $('#ov').hidden = false;
    dlgRes = v => { try { dlg.val = leer ? leer() : null } catch (e) { dlg.val = null } dlgRes = null; $('#ov').hidden = true; ok(v) };
    $$('#ovb [data-dk]').forEach(b => b.onclick = () => dlgRes && dlgRes(b.dataset.dk));
    const f = $('#ovb input,#ovb textarea'); if (f) setTimeout(() => f.focus(), 50);
  })
}
$('#ov').addEventListener('click', e => { if (e.target.id === 'ov' && dlgRes) dlgRes(null) });
async function pedir(tit, val = '', { area = false, ayuda = '', modo = 'text' } = {}) {
  const k = await dlg(`<h3>${esc(tit)}</h3>${ayuda ? `<p class="dim" style="margin:0 0 8px">${esc(ayuda)}</p>` : ''}${area ? `<textarea id="pv" rows="6">${esc(val)}</textarea>` : `<input id="pv" type="text" inputmode="${modo}" value="${esc(val)}" style="width:100%">`}`, [['ok', 'Aceptar', 'pri'], ['no', 'Cancelar']], () => $('#pv').value);
  return k === 'ok' ? dlg.val : null;
}
const pedirV = pedir;
function descargar(obj, nombre) {
  const b = new Blob([JSON.stringify(obj)], { type: 'application/json' }), u = URL.createObjectURL(b), a = document.createElement('a');
  a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
const fFecha = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
const fHora = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const MB = b => (b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' MB';

/* ================= sonido: pitidos, ritmos y MP3 ================= */
let AC = null, gBip, gMus, gMp3, comp, ruido;
function audio() {
  if (!AC) {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    comp = AC.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = .003; comp.release.value = .2; comp.connect(AC.destination);
    gBip = AC.createGain(); gBip.connect(AC.destination);
    gMus = AC.createGain(); gMus.gain.value = 0; gMus.connect(comp);
    gMp3 = AC.createGain(); gMp3.gain.value = 0; gMp3.connect(comp);
    const n = AC.sampleRate; ruido = AC.createBuffer(1, n, n); const d = ruido.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  if (AC.state === 'suspended') AC.resume();
  gBip.gain.value = A.pitidos ? A.volBip : 0;
  return AC;
}
const PROG = []; // pitidos programados (para poder cancelarlos al pausar)
function tono(t, f, dur, vol = 1, tipo = 'square') {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = tipo; o.frequency.value = f;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5 * vol, t + .005); g.gain.setValueAtTime(.5 * vol, t + dur - .03); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g); g.connect(gBip); o.start(t); o.stop(t + dur + .02); PROG.push(o); o.onended = () => { const i = PROG.indexOf(o); if (i >= 0) PROG.splice(i, 1) };
}
function pitido(k, t) {
  if (!AC) return; t = Math.max(t, AC.currentTime);
  if (k === 'tic') tono(t, 880, .14);
  else if (k === 'go') { tono(t, 1320, .55) }
  else if (k === 'pare') tono(t, 587, .55);
  else if (k === 'fin') { tono(t, 1320, .3); tono(t + .4, 1320, .3); tono(t + .8, 1760, .8) }
}
function cancelaPitidos() { PROG.splice(0).forEach(o => { try { o.stop() } catch (e) { } }) }

/* --- ritmos generados (sin archivos ni derechos de autor) --- */
const RITMOS = {
  r1: { n: 'Electrónica', bpm: 150, p: { k: 'x...x...x...x...', h: '..x...x...x...x.', c: '....x.......x...', b: '..x.x..x..x.x..x' } },
  r2: { n: 'Rock', bpm: 140, p: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' } },
  r3: { n: 'Tambores', bpm: 120, p: { t1: 'x..x..x...x..x..', t2: '....x.......x.x.', t3: '..x.....x.......', sh: 'xxxxxxxxxxxxxxxx' } }
};
function golpe(k, t, v) {
  const g = AC.createGain(); g.connect(gMus);
  const env = (a, d) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * v, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + d) };
  const osc = (tp, f0, f1, d) => { const o = AC.createOscillator(); o.type = tp; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d); o.connect(g); o.start(t); o.stop(t + d + .05) };
  const nz = (tp, f, d, q = 1) => { const s = AC.createBufferSource(); s.buffer = ruido; const fl = AC.createBiquadFilter(); fl.type = tp; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); s.start(t, Math.random() * .5); s.stop(t + d + .05) };
  switch (k) {
    case 'k': env(1, .35); osc('sine', 150, 42, .35); break;
    case 's': env(.6, .2); nz('bandpass', 1800, .2, .8); osc('triangle', 200, 120, .1); break;
    case 'c': env(.5, .18); nz('bandpass', 1200, .18, 1.2); break;
    case 'h': env(.22, .05); nz('highpass', 7000, .05); break;
    case 'sh': env(.12, .06); nz('highpass', 5000, .06); break;
    case 'b': { env(.35, .18); const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; o.connect(f); f.connect(g); o.start(t); o.stop(t + .25); break }
    case 't1': env(.9, .4); osc('sine', 110, 60, .4); break;
    case 't2': env(.7, .3); osc('sine', 180, 100, .3); break;
    case 't3': env(.6, .25); osc('sine', 260, 150, .25); break;
  }
}
const MUS = { tm: null, paso: 0, t: 0, id: null };
function musRitmoIni(id) {
  musRitmoFin(); if (!RITMOS[id]) return;
  MUS.id = id; MUS.paso = 0; MUS.t = AC.currentTime + .08; gMus.gain.cancelScheduledValues(AC.currentTime); gMus.gain.setValueAtTime(.9 * Math.min(2, A.volMus), AC.currentTime);
  const tick = () => {
    if (!R || R.pausa) return;
    const Rm = RITMOS[MUS.id], dt = 60 / Rm.bpm / 4, ahead = document.hidden ? 1.6 : .35;
    while (MUS.t < AC.currentTime + ahead) {
      const el = R.ctxEl + (MUS.t - R.ctxT) * 1000 * VEL, nv = nivelEn(el);
      if (nv > 0) for (const [k, pat] of Object.entries(Rm.p)) {
        if (pat[MUS.paso % 16] !== 'x') continue;
        if (nv < 1 && !['h', 'sh'].includes(k)) continue; // en descanso solo un tic suave
        golpe(k, MUS.t, nv < 1 ? .5 : 1);
      }
      MUS.t += dt; MUS.paso++;
    }
  };
  tick(); MUS.tm = setInterval(tick, 60);
}
function musRitmoFin() { clearInterval(MUS.tm); MUS.tm = null; MUS.id = null }

/* --- MP3 locales, con amplificador (hasta 200 %) --- */
let aud = null, audSrc = null, audUrl = null, mp3Cola = [], mp3Prueba = false;
function audEl() {
  if (!aud) { aud = new Audio(); aud.preload = 'auto'; audSrc = AC.createMediaElementSource(aud); audSrc.connect(gMp3); aud.onended = () => mp3Sig(); aud.onerror = () => { if (!mp3Prueba) mp3Sig() } }
  return aud;
}
async function mp3Carga(id) {
  const r = await idbGet('mp3b', id); if (!r) return false;
  if (audUrl) URL.revokeObjectURL(audUrl);
  audUrl = URL.createObjectURL(new Blob([r.buf], { type: r.type || 'audio/mpeg' })); const a = audEl(); a.src = audUrl; return true;
}
async function mp3Sig() {
  if (mp3Prueba || !R || R.fin) return;
  if (!mp3Cola.length) mp3Cola = R.mp3Lista.slice().sort(() => Math.random() - .5);
  const id = mp3Cola.shift(); if (!id) return;
  if (await mp3Carga(id)) { mp3Nivel(true); try { await aud.play() } catch (e) { } }
}
function mp3Nivel(inmediato) {
  if (!aud || !R) return;
  const nv = R.pausa || R.fin ? 0 : nivelEn(elapsed()), vol = Math.min(2, A.volMus);
  if (A.descMus === 'pausar' && nv > 0 && nv < 1) { if (!aud.paused) aud.pause(); return }
  if (nv > 0 && aud.paused && aud.src) aud.play().catch(() => { });
  const g = nv >= 1 ? vol : nv > 0 ? vol * .25 : 0;
  gMp3.gain.cancelScheduledValues(AC.currentTime); gMp3.gain.setTargetAtTime(g, AC.currentTime, inmediato ? .01 : .15);
  if (nv === 0 && !aud.paused && (R.pausa || R.fin)) setTimeout(() => { if (R && (R.pausa || R.fin) || !R) aud && aud.pause() }, 300);
}
function mp3Para() { if (aud) { aud.pause(); gMp3 && gMp3.gain.setValueAtTime(0, AC.currentTime) } mp3Cola = [] }

/* --- voz en castellano --- */
let vozES = null;
function eligeVoz() { try { const vs = speechSynthesis.getVoices(); vozES = vs.find(v => /^es[-_]ES/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang)) || null } catch (e) { } }
if ('speechSynthesis' in window) { eligeVoz(); speechSynthesis.onvoiceschanged = eligeVoz }
function decir(t, forzar) {
  if (!t || !('speechSynthesis' in window)) return;
  if (!forzar && (!R || !R.voz)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'es-ES'; if (vozES) u.voice = vozES; u.rate = 1.05; u.volume = Math.min(1, A.volVoz); speechSynthesis.speak(u) } catch (e) { }
}

/* ================= motor del entreno ================= */
let R = null, wake = null, raf = 0, iv = 0;
function elapsed() { if (!R) return 0; return ((R.pausa ?? now()) - R.t0 - R.pausaTot) }
function segEn(el) { const S = R.segs; for (let i = S.length - 1; i >= 0; i--) if (el >= S[i].ini) return i; return 0 }
function nivelEn(el) {
  if (!R) return 0; const S = R.segs, tot = totalMs(S); if (tot !== null && el >= tot) return 0;
  const s = S[segEn(el)]; if (s.f === 'prep') return 0; if (s.f === 'work') return 1; return A.descMus === 'seguir' ? 1 : .3;
}
function eventos(tipo, S) {
  const E = [], unico = S.filter(s => s.f === 'work').length === 1;
  S.forEach((s, i) => {
    const nx = S[i + 1];
    let v = '';
    if (s.f === 'prep') v = 'Preparados';
    else if (s.f === 'work') {
      if (s.R > 1 && s.r === s.R && (s.S || 1) === (s.s || 1)) v = 'Última ronda';
      else if (tipo === 'emom') v = 'Ronda ' + s.r;
      else if (tipo === 'tabata' || tipo === 'intervalos') v = 'Trabajo';
      else v = '¡Ya!';
    } else if (s.f === 'rest') v = 'Descanso';
    else if (s.f === 'set') v = `Descanso. Serie ${s.s} terminada`;
    E.push({ t: s.ini, v, fase: 1 });
    if (s.d) {
      const fin = s.ini + s.d;
      for (const k of [3, 2, 1]) if (fin - k * 1000 > s.ini + 400) E.push({ t: fin - k * 1000, b: 'tic' });
      E.push({ t: fin, b: nx ? (nx.f === 'work' ? 'go' : 'pare') : 'fin' });
      if (!nx) E.push({ t: fin, v: tipo === 'fortime' ? 'Tiempo' : 'Tiempo. ¡Buen trabajo!' });
      if (A.avisos && s.f === 'work') {
        if (unico && s.d >= 120000) E.push({ t: s.ini + s.d / 2, v: 'Mitad del tiempo' });
        if (s.d >= 180000) E.push({ t: fin - 60000, v: 'Último minuto' });
        if (s.d >= 45000) E.push({ t: fin - 10000, v: 'Diez segundos' });
      }
    }
  });
  return E.sort((a, b) => a.t - b.t);
}
/* programa los pitidos de los próximos 90 s en el reloj de audio (suenan aunque la pantalla vaya a tirones) */
function programa() {
  if (!R || R.pausa || !AC) return;
  const el = elapsed(), hasta = el + 90000 * VEL;
  if (R.progHasta >= el + 45000 * VEL) return;
  for (const e of R.ev) if (e.b && e.t > R.progHasta && e.t <= hasta && e.t >= el - 50) pitido(e.b, AC.currentTime + (e.t - el) / 1000 / VEL);
  R.progHasta = hasta;
}
async function pideWake() { try { if ('wakeLock' in navigator && !wake && R && !R.fin) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null }) } } catch (e) { } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && R && !R.fin) { pideWake(); tick() } });

async function empezar(cfgRun) {
  /* cfgRun: {tipo, cfg, nombre, musica, voz, favId} */
  audio();
  const tipo = cfgRun.tipo, c = limpiaCfg(tipo, cfgRun.cfg), segs = construir(tipo, c);
  let musica = cfgRun.musica || 'no', mp3Lista = [];
  if (musica.startsWith('mp3')) { mp3Lista = musica === 'mp3' ? MP3.map(m => m.id) : MP3.some(m => 'mp3:' + m.id === musica) ? [musica.slice(4)] : []; if (!mp3Lista.length) { toast('No hay MP3 guardados: sin música'); musica = 'no' } }
  R = { tipo, cfg: c, nombre: cfgRun.nombre || '', musica, mp3Lista, voz: cfgRun.voz !== false && A.voz, favId: cfgRun.favId || null, segs, ev: eventos(tipo, segs), t0: now(), pausa: null, pausaTot: 0, i: -1, cont: 0, parc: [], ini: Date.now(), progHasta: -1, dicho: -1, fin: null, histId: uid() };
  R.ctxT = AC.currentTime; R.ctxEl = 0;
  ULT[tipo] = c; kvPut('ult', ULT);
  if (!(history.state && history.state.run)) history.pushState({ run: 1 }, '');
  pintaRun(); $('#run').hidden = false; document.body.style.overflow = 'hidden';
  pideWake(); programa();
  if (RITMOS[musica]) musRitmoIni(musica); else if (mp3Lista.length) { mp3Cola = []; mp3Sig() }
  if (segs[0].f === 'work') pitido('go', AC.currentTime + .02);
  loop(); clearInterval(iv); iv = setInterval(tick, 250);
}
function loop() { cancelAnimationFrame(raf); const f = () => { tick(); if (R && !R.fin) raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f) }
function tick() {
  if (!R || R.fin) return;
  const el = elapsed(), S = R.segs, tot = totalMs(S);
  if (!R.pausa) {
    /* voz: solo la que toca ahora (si el móvil se durmió, no recita las atrasadas) */
    for (let k = R.dicho + 1; k < R.ev.length && R.ev[k].t <= el; k++) { const e = R.ev[k]; R.dicho = k; if (e.v && el - e.t < 1500 * VEL) decir(e.v) }
    programa();
  }
  const i = segEn(el);
  if (i !== R.i) { const prev = R.i; R.i = i; if (prev >= 0 && A.vib && navigator.vibrate) navigator.vibrate(S[i].f === 'work' ? [250] : [120, 80, 120]); mp3Nivel(); pintaRun() }
  if (tot !== null && el >= tot) return terminar(true);
  pintaReloj(el);
}
function pausar() {
  if (!R || R.fin) return;
  if (R.pausa) { // reanudar
    R.pausaTot += now() - R.pausa; R.pausa = null; R.progHasta = elapsed() - 1; R.ctxT = AC.currentTime; R.ctxEl = elapsed();
    audio(); programa(); if (RITMOS[R.musica]) musRitmoIni(R.musica); mp3Nivel(); decir('Seguimos'); loop();
  } else {
    R.pausa = now(); cancelaPitidos(); musRitmoFin(); gMus && gMus.gain.setValueAtTime(0, AC.currentTime); mp3Nivel(); try { speechSynthesis.cancel() } catch (e) { }
  }
  pintaRun(); pintaReloj(elapsed());
}
async function terminar(completo, manual) {
  if (!R || R.fin) return;
  const el = elapsed(), S = R.segs, work = el - (S[0].f === 'prep' ? S[0].d : 0);
  R.fin = { completo, manual: !!manual, el, at: Date.now() };
  cancelAnimationFrame(raf); clearInterval(iv); musRitmoFin(); if (gMus) gMus.gain.setTargetAtTime(0, AC.currentTime, .3);
  if (!completo || manual) { cancelaPitidos(); if (manual && R.tipo !== 'crono') pitido('fin', AC.currentTime) }
  mp3Nivel(); setTimeout(() => { if (!R || R.fin) mp3Para() }, 900);
  if (manual) decir(R.tipo === 'fortime' ? '¡Terminado! Buen trabajo' : 'Parado'); else if (!completo) try { speechSynthesis.cancel() } catch (e) { }
  if (A.vib && navigator.vibrate) navigator.vibrate([400, 150, 400]);
  try { wake && wake.release() } catch (e) { } wake = null;
  /* al historial (si se llegó a entrenar al menos 10 s) */
  if (work >= 10000 || completo) {
    const h = HIST.find(x => x.id === R.histId) || { id: R.histId, fecha: R.ini, res: '', nota: '' };
    Object.assign(h, { tipo: R.tipo, cfg: R.cfg, nombre: R.nombre, dur: Math.max(0, Math.round(work)), completo: completo || (manual && R.tipo !== 'cuenta' && R.tipo !== 'amrap'), rondas: R.cont, parc: R.parc.map(p => Math.round(p)), musica: R.musica, voz: R.voz });
    if (!HIST.includes(h)) HIST.push(h);
    R.guardado = true;
    try { await idbPut('hist', h); bump() } catch (e) { toast('No se pudo guardar en el historial: ' + e.message, 5000) }
  }
  pintaFin();
}
function reanudarTrasFin() { // «Terminé» o ■ por error: sigue donde estaba
  if (!R || !R.fin) return;
  const el = R.fin.el; R.fin = null; R.t0 = now() - el - R.pausaTot; R.pausa = null; R.progHasta = el - 1; R.ctxT = AC.currentTime; R.ctxEl = el;
  audio(); pintaRun(); pideWake(); programa(); if (RITMOS[R.musica]) musRitmoIni(R.musica); else if (R.mp3Lista.length) mp3Sig(); loop(); clearInterval(iv); iv = setInterval(tick, 250);
}
function cerrarRun() {
  if (R && !R.fin) return;
  mp3Para(); musRitmoFin(); R = null; $('#run').hidden = true; $('#run').className = ''; document.body.style.overflow = '';
  if (history.state && history.state.run) history.back();
  render();
}
window.addEventListener('popstate', e => {
  if (R && !R.fin) { history.pushState({ run: 1 }, ''); toast('Para salir, mantén pulsado ■'); return }
  if (R && R.fin) { guardaFinCampos(); mp3Para(); R = null; $('#run').hidden = true; document.body.style.overflow = ''; render() }
});

/* ---- pantalla del entreno ---- */
function faseTxt(s) { return s.f === 'prep' ? 'Preparados' : s.f === 'rest' ? 'Descanso' : s.f === 'set' ? 'Descanso largo' : (R.tipo === 'fortime' || R.tipo === 'crono' || R.tipo === 'amrap' || R.tipo === 'cuenta') ? (R.tipo === 'cuenta' ? 'Cuenta atrás' : TIPOS[R.tipo].n) : 'Trabajo' }
function sigTxt(i) {
  const n = R.segs[i + 1]; if (!n) return R.segs[i].d ? 'final' : '';
  if (n.f === 'work') return (n.R > 1 ? `ronda ${n.r}${n.S > 1 ? ' (serie ' + n.s + ')' : ''}` : 'trabajo') + ' · ' + fmtS(n.d / 1000);
  return (n.f === 'set' ? 'descanso largo' : 'descanso') + ' · ' + fmtS(n.d / 1000);
}
const SVG = {
  pausa: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  play: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  stop: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
  nota: '<svg aria-hidden="true" viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  mas: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>'
};
function musTxt(m) { return !m || m === 'no' ? '' : RITMOS[m] ? 'Ritmo ' + RITMOS[m].n.toLowerCase() : m === 'mp3' ? 'Mis MP3' : 'MP3' }
function pintaRun() {
  if (!R) return;
  const run = $('#run'); if (R.fin) return;
  const i = Math.max(0, segEn(elapsed())), s = R.segs[i];
  run.className = R.pausa ? 'pausa' : s.f;
  const cont = R.tipo === 'amrap', parcT = R.tipo === 'fortime' || R.tipo === 'crono';
  const ronda = s.R > 1 ? `Ronda <b>${s.r}</b> / ${s.R}${s.S > 1 ? ` · serie ${s.s}/${s.S}` : ''}` : cont ? `Rondas: <b id="cnum">${R.cont}</b>` : parcT ? (R.tipo === 'crono' ? 'Vueltas' : 'Parciales') + `: <b id="cnum">${R.parc.length}</b>` : '';
  run.innerHTML = `<div class="rtop"><span class="os">${esc(R.nombre || TIPOS[R.tipo].n)}</span><span style="display:flex;align-items:center;gap:6px">${R.musica !== 'no' ? SVG.nota + esc(musTxt(R.musica)) : ''}${R.voz ? (R.musica !== 'no' ? ' · ' : '') + 'Voz' : ''}</span></div>
  <div class="rbody">
    <div class="fase">${R.pausa ? 'Pausa' : esc(faseTxt(s))}</div>
    <div class="ronda">${ronda}</div>
    <div class="reloj" id="rel"><span id="rt">0:00</span></div>
    <div class="barra"><i id="rb"></i></div>
    <div class="rinfo"><span id="rs">${R.pausa ? 'En pausa' : s.f === 'prep' ? 'Empieza: ' + (sigTxt(i) || 'trabajo') : sigTxt(i) ? 'Siguiente: ' + sigTxt(i) : ''}</span><span id="rtot"></span></div>
    <div class="rside">
      ${cont && s.f !== 'prep' ? `<div class="cnt"><button class="m" id="cmen" aria-label="Quitar una ronda">−1</button><button id="cmas" class="fill"><span>+1 ronda</span></button></div>` : ''}
      ${parcT && s.f !== 'prep' ? `<div class="cnt"><button id="cpar">${R.tipo === 'crono' ? 'Vuelta' : 'Parcial'}</button><button id="cter" class="fill"><span>Terminé</span></button></div><div class="parc" id="cpl">${parcTxt()}</div>` : ''}
      <div class="ctl"><button class="stop" id="bstop" aria-label="Mantén pulsado para salir">${SVG.stop}<i></i></button><button class="pause" id="bpau" aria-label="${R.pausa ? 'Seguir' : 'Pausa'}">${R.pausa ? SVG.play : SVG.pausa}</button><span class="vac"></span></div>
      <div class="hint">${R.pausa ? 'Toca ▶ para seguir · mantén ■ para salir' : 'Toca para pausar · mantén ■ para salir'}</div>
    </div>
  </div>`;
  $('#bpau').onclick = pausar;
  const st = $('#bstop'); let th = null, t0 = 0, an = 0;
  const suelta = () => { clearTimeout(th); cancelAnimationFrame(an); st.style.setProperty('--p', '0%') };
  st.onpointerdown = e => { e.preventDefault(); t0 = performance.now(); const pr = () => { st.style.setProperty('--p', Math.min(100, (performance.now() - t0) / 8) + '%'); an = requestAnimationFrame(pr) }; pr(); th = setTimeout(() => { suelta(); terminar(false, true) }, 800) };
  st.onpointerup = st.onpointerleave = st.onpointercancel = suelta;
  st.onclick = () => { if (performance.now() - t0 < 700) toast('Mantén pulsado ■ para salir') };
  if ($('#cmas')) { $('#cmas').onclick = () => { R.cont++; $('#cnum').textContent = R.cont; if (navigator.vibrate) navigator.vibrate(40) }; $('#cmen').onclick = () => { R.cont = Math.max(0, R.cont - 1); $('#cnum').textContent = R.cont } }
  if ($('#cpar')) { $('#cpar').onclick = () => { R.parc.push(elapsed() - workIni()); $('#cnum').textContent = R.parc.length; $('#cpl').textContent = parcTxt(); if (navigator.vibrate) navigator.vibrate(40) }; $('#cter').onclick = () => terminar(true, true) }
  pintaReloj(elapsed());
}
const workIni = () => R.segs[0].f === 'prep' ? R.segs[0].d : 0;
function parcTxt() { if (!R.parc.length) return ''; const p = R.parc, u = p[p.length - 1], ant = p.length > 1 ? p[p.length - 2] : 0; return `Última: ${fmtS(u / 1000)} (${fmtS((u - ant) / 1000)})` }
let ultTxt = '';
function pintaReloj(el) {
  const rt = $('#rt'); if (!rt || !R) return;
  const S = R.segs, i = segEn(el), s = S[i], enSeg = el - s.ini;
  const seg = s.sube ? enSeg / 1000 : (s.d - enSeg) / 1000;
  const v = s.sube ? Math.floor(seg) : Math.ceil(seg - 1e-6), txt = fmtS(Math.max(0, v));
  if (txt !== ultTxt || rt.textContent !== txt) { rt.textContent = txt; ultTxt = txt; $('#rel').classList.toggle('lar', txt.length > 5) }
  const p = s.d ? Math.min(100, enSeg / s.d * 100) : (enSeg / 1000 % 60) / 60 * 100;
  $('#rb').style.width = p + '%';
  const tot = totalMs(S), w0 = workIni();
  $('#rtot').textContent = s.f === 'prep' ? '' : tot !== null ? `Total ${fmtS((el - w0) / 1000)} / ${fmtS((tot - w0) / 1000)}` : '';
}
function pintaFin() {
  const run = $('#run'); run.className = ''; const F = R.fin, h = HIST.find(x => x.id === R.histId);
  const puedeSeguir = (F.manual || !F.completo) && (R.segs[R.segs.length - 1].d === null || F.el < totalMs(R.segs));
  const extra = R.tipo === 'amrap' ? `<div style="text-align:center;font-size:20px;font-weight:700">${R.cont} ronda${R.cont === 1 ? '' : 's'}</div>` : R.parc.length ? `<div class="card" style="font-size:15px">${R.parc.map((p, k) => `${R.tipo === 'crono' ? 'Vuelta' : 'Parcial'} ${k + 1}: <b>${fmtS(p / 1000)}</b>`).join('<br>')}</div>` : '';
  run.innerHTML = `<div class="fin">
    <h2>${F.completo ? '¡Hecho!' : 'Parado'}</h2>
    <div style="text-align:center" class="dim">${esc(R.nombre || TIPOS[R.tipo].n)} · ${esc(desc(R.tipo, R.cfg))}</div>
    <div class="tt">${fmtS(Math.max(0, F.el - workIni()) / 1000)}</div>${extra}
    <div style="text-align:center;font-size:13px" class="dim">${h ? 'Guardado en el historial · ' + fHora(h.fecha) : 'Muy corto: no se guarda en el historial'}</div>
    ${h ? `<label for="fres">Resultado <span class="dim">(opcional)</span></label><input id="fres" type="text" value="${esc(h.res)}" placeholder="Ej.: 14-13-12-12-11-11-10-10 sentadillas">
    <label for="fnot">Nota <span class="dim">(opcional)</span></label><textarea id="fnot" rows="3" placeholder="Cómo te has sentido, qué cambiar la próxima vez…">${esc(h.nota)}</textarea>` : ''}
    <button class="btn big pri" id="flis" style="min-height:64px;font-size:24px">Listo</button>
    <div class="row" style="display:grid;grid-template-columns:1fr 1fr"><button class="btn" id="frep">Repetir</button><button class="btn" id="ffav">${R.favId ? 'Ya es favorito' : 'Guardar como favorito'}</button></div>
    ${puedeSeguir ? `<button class="lnk" id="fseg">¿Lo paraste sin querer? Seguir donde estaba</button>` : ''}
  </div>`;
  $('#flis').onclick = async () => { await guardaFinCampos(); cerrarRun() };
  $('#frep').onclick = async () => { await guardaFinCampos(); const c = { tipo: R.tipo, cfg: R.cfg, nombre: R.nombre, musica: R.musica, voz: R.voz, favId: R.favId }; mp3Para(); R = null; empezar(c) };
  $('#ffav').onclick = async () => { if (R.favId) return; const f = await nuevoFav(R.tipo, R.cfg, R.musica, R.voz); if (f) { R.favId = f.id; $('#ffav').textContent = 'Ya es favorito' } };
  if ($('#fseg')) $('#fseg').onclick = async () => { await guardaFinCampos(); reanudarTrasFin() };
}
async function guardaFinCampos() {
  if (!R) return; const h = HIST.find(x => x.id === R.histId); if (!h || !$('#fres')) return;
  const r = $('#fres').value.trim().slice(0, 500), n = $('#fnot').value.trim().slice(0, 4000);
  if (r !== h.res || n !== h.nota) { h.res = r; h.nota = n; try { await idbPut('hist', h); bump() } catch (e) { } }
}

/* ================= favoritos ================= */
async function nuevoFav(tipo, cfg, musica, voz) {
  const nom = await pedirV('Nombre del favorito', `${TIPOS[tipo].n} ${desc(tipo, cfg)}`.slice(0, 60));
  if (nom === null) return null;
  const f = { id: uid(), nombre: (nom.trim() || TIPOS[tipo].n).slice(0, 60), tipo, cfg: limpiaCfg(tipo, cfg), musica: musica || 'no', voz: voz !== false, orden: FAVS.length ? Math.max(...FAVS.map(x => x.orden || 0)) + 1 : 1 };
  FAVS.push(f); await idbPut('favs', f); bump(); toast('Guardado en favoritos'); return f;
}
const favsOrd = () => FAVS.slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
async function menuFav(id) {
  const f = FAVS.find(x => x.id === id); if (!f) return;
  const k = await dlg(`<h3>${esc(f.nombre)}</h3><p class="dim" style="margin:0">${esc(TIPOS[f.tipo].n)} · ${esc(desc(f.tipo, f.cfg))}</p>`, [['ed', 'Cambiar valores'], ['rn', 'Cambiar nombre'], ['up', 'Subir en la lista'], ['del', 'Borrar', 'dan'], ['x', 'Cerrar']]);
  if (k === 'ed') location.hash = `#prog/${f.tipo}/${f.id}`;
  else if (k === 'rn') { const n = await pedirV('Nombre del favorito', f.nombre); if (n !== null && n.trim()) { f.nombre = n.trim().slice(0, 60); await idbPut('favs', f); bump(); render() } }
  else if (k === 'up') { const L = favsOrd(), i = L.indexOf(f); if (i > 0) { L.splice(i, 1); L.splice(i - 1, 0, f); for (let j = 0; j < L.length; j++) { L[j].orden = j + 1; await idbPut('favs', L[j]) } bump(); render() } }
  else if (k === 'del') { if (await dlg(`<h3>¿Borrar «${esc(f.nombre)}»?</h3><p class="dim" style="margin:0">El historial no se toca.</p>`, [['s', 'Borrar', 'dan'], ['n', 'Cancelar']]) === 's') { FAVS = FAVS.filter(x => x !== f); await idbDel('favs', f.id); bump(); render() } }
}

/* ================= copia de seguridad ================= */
const hayDatos = () => FAVS.length > 0 || HIST.length > 0 || IDEAS.length > 0 || MP3.length > 0;
function avisoCopia() {
  if (!hayDatos() || avisoCopia.no) return '';
  const meses = BK.t ? (Date.now() - BK.t) / (30.44 * 864e5) : 99, cambios = BK.n || 0;
  if (!(meses >= A.bkM || cambios >= A.bkC)) return '';
  const q = BK.t ? (meses >= 1 ? `Hace ${Math.floor(meses)} mes${Math.floor(meses) === 1 ? '' : 'es'} de la última copia` : 'Tienes cambios sin copiar') : 'Aún no has hecho ninguna copia';
  return `<div class="bkw" id="bkw"><b>Copia de seguridad</b><div class="dim" style="margin:2px 0 8px">${q}${cambios ? ` · ${cambios} cambio${cambios === 1 ? '' : 's'}` : ''}.</div><div class="row"><a class="btn pri" href="#copia">Hacer copia</a><button class="btn" id="bkno">Ahora no</button></div></div>`;
}
const ab2b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s) };
const b642ab = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer };
async function copiaObj(conMp3) {
  const d = { ajustes: A, ult: ULT, favs: FAVS, hist: HIST, ideas: IDEAS, mp3: [] };
  if (conMp3) for (const m of MP3) { const b = await idbGet('mp3b', m.id); if (b) d.mp3.push({ ...m, type: b.type, b64: ab2b64(b.buf) }) }
  else d.mp3 = MP3.map(m => ({ ...m, sinArchivo: true }));
  return { app: APP, v: 1, ver: VER, date: new Date().toISOString(), data: JSON.parse(JSON.stringify(d)) };
}
async function exportar(conMp3) {
  const o = await copiaObj(conMp3);
  descargar(o, `temporizador-wod_${conMp3 ? 'con-mp3_' : ''}${hoyISO()}.json`);
  BK = { t: Date.now(), n: 0 }; await kvPut('bk', BK);
}
function validaCopia(o) {
  const d = o && o.app === APP && o.data; if (!d || typeof d !== 'object') return null;
  const arr = k => d[k] === undefined || Array.isArray(d[k]);
  if (!arr('favs') || !arr('hist') || !arr('ideas') || !arr('mp3')) return null;
  const okF = f => f && typeof f.id === 'string' && TIPOS[f.tipo];
  if ((d.favs || []).some(f => !okF(f)) || (d.hist || []).some(h => !okF(h) || !Number.isFinite(+h.fecha))) return null;
  if ((d.ideas || []).some(i => !i || typeof i.id !== 'string' || typeof i.texto !== 'string')) return null;
  if ((d.mp3 || []).some(m => !m || typeof m.id !== 'string' || (m.b64 !== undefined && typeof m.b64 !== 'string'))) return null;
  return d;
}
async function importar(file) {
  let o; try { o = JSON.parse(await file.text()) } catch (e) { return dlg('<h3>No es una copia válida</h3><p class="dim">El archivo no se puede leer.</p>', [['ok', 'Vale']]) }
  const d = validaCopia(o); if (!d) return dlg('<h3>No es una copia de Temporizador WOD</h3><p class="dim">O está dañada. No se ha cambiado nada.</p>', [['ok', 'Vale']]);
  const conArch = (d.mp3 || []).filter(m => m.b64).length, sinArch = (d.mp3 || []).filter(m => !m.b64).length;
  const k = await dlg(`<h3>¿Restaurar esta copia?</h3><p style="margin:0">Del ${o.date ? new Date(o.date).toLocaleString('es-ES') : '?'}: ${(d.favs || []).length} favoritos, ${(d.hist || []).length} entrenos en el historial, ${(d.ideas || []).length} ideas${conArch ? `, ${conArch} MP3` : ''}.</p>${sinArch ? `<p class="dim">La copia no lleva los archivos de ${sinArch} MP3: se conservan los de este aparato que coincidan.</p>` : ''}<p class="dim">Sustituye lo que hay ahora en esta app. ${hayDatos() ? 'Antes se descarga una copia de lo actual.' : ''}</p>`, [['s', 'Restaurar', 'pri'], ['n', 'Cancelar']]);
  if (k !== 's') return;
  if (hayDatos()) { descargar(await copiaObj(false), `temporizador-wod_PREVIA_${hoyISO()}.json`); if (await dlg('<h3>Copia previa descargada</h3><p class="dim">Por si quieres volver atrás. ¿Sigo con la restauración?</p>', [['s', 'Seguir', 'pri'], ['n', 'Cancelar']]) !== 's') return }
  try {
    /* primero los archivos de MP3 que trae la copia */
    const traen = new Set();
    for (const m of d.mp3 || []) if (m.b64) { await idbPut('mp3b', { id: m.id, buf: b642ab(m.b64), type: m.type || 'audio/mpeg' }); traen.add(m.id) }
    const existentes = new Set((await idbAll('mp3')).map(m => m.id));
    const meta = (d.mp3 || []).filter(m => traen.has(m.id) || existentes.has(m.id)).map(m => ({ id: m.id, nombre: String(m.nombre || 'audio').slice(0, 200), size: +m.size || 0 }));
    const quedan = new Set(meta.map(m => m.id));
    for (const id of existentes) if (!quedan.has(id)) { await idbDel('mp3', id); await idbDel('mp3b', id) }
    await idbClear('mp3'); for (const m of meta) await idbPut('mp3', m);
    await idbClear('favs'); for (const f of d.favs || []) await idbPut('favs', { ...f, cfg: limpiaCfg(f.tipo, f.cfg) });
    await idbClear('hist'); for (const h of d.hist || []) await idbPut('hist', h);
    await idbClear('ideas'); for (const i of d.ideas || []) await idbPut('ideas', i);
    A = { ...DEF_A, ...(d.ajustes && typeof d.ajustes === 'object' ? d.ajustes : {}) }; await savA();
    ULT = d.ult && typeof d.ult === 'object' ? d.ult : {}; await kvPut('ult', ULT);
    BK = { t: Date.now(), n: 0 }; await kvPut('bk', BK);
    await cargar(); toast('Copia restaurada'); location.hash = '#';
    render();
  } catch (e) { dlg(`<h3>No se pudo terminar la restauración</h3><p class="dim">${esc(e.message)}. Tienes la copia previa descargada para recuperarlo.</p>`, [['ok', 'Vale']]) }
}

/* ================= pantallas ================= */
const RUTAS = { '': 'inicio', prog: 'prog', hist: 'hist', mas: 'mas', ajustes: 'ajustes', mp3: 'mp3', copia: 'copia', ideas: 'ideas', ayuda: 'ayuda' };
function ruta() { const h = location.hash.replace(/^#\/?/, '').split('/'); return { r: RUTAS[h[0]] ? h[0] : '', a: h.slice(1).map(decodeURIComponent) } }
function cab(tit, back) {
  $('#tit').innerHTML = tit; $('#back').hidden = !back; $('#cfg').hidden = !!back;
  const r = ruta().r; $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (['ajustes', 'mp3', 'copia', 'ideas', 'ayuda'].includes(r) ? 'mas' : r === 'prog' ? '' : r)));
}
$('#back').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#' };
function render() {
  if (R) return;
  const { r, a } = ruta(), m = $('#main'); window.scrollTo(0, 0);
  ({ '': vInicio, prog: vProg, hist: vHist, mas: vMas, ajustes: vAjustes, mp3: vMp3, copia: vCopia, ideas: vIdeas, ayuda: vAyuda })[r](m, a);
}
window.addEventListener('hashchange', render);

function vInicio(m) {
  cab('Temporizador <b>WOD</b>');
  const F = favsOrd(), u = HIST.slice().sort((a, b) => b.fecha - a.fecha)[0];
  m.innerHTML = `${avisoCopia()}
  ${F.length ? `<h2>Favoritos · un toque y empieza</h2><div class="list">${F.map(f => `<div class="fav"><button class="go" data-fav="${f.id}"><span class="t"><b>${esc(f.nombre)}</b><small>${esc(TIPOS[f.tipo].n)} · ${esc(desc(f.tipo, f.cfg))}${f.musica !== 'no' ? ' · ' + esc(musTxt(f.musica)) : ''}</small></span><span class="play">${SVG.play}</span></button><button class="mn" data-fm="${f.id}" aria-label="Opciones de ${esc(f.nombre)}">${SVG.mas}</button></div>`).join('')}</div>` : ''}
  ${u ? `<h2>Repetir el último</h2><div class="fav"><button class="go" data-ult="1"><span class="t"><b>${esc(u.nombre || TIPOS[u.tipo].n)}</b><small>${esc(desc(u.tipo, u.cfg))} · ${esc(fFecha(u.fecha))}</small></span><span class="play">${SVG.play}</span></button></div>` : ''}
  <h2>Nuevo entreno</h2><div class="grid">${Object.entries(TIPOS).map(([k, t], i) => `<a class="tipo${i === 0 ? ' ac' : ''}" href="#prog/${k}" style="color:inherit;text-decoration:none"><span class="os">${esc(t.n)}</span><small>${esc(t.sub)}</small></a>`).join('')}</div>
  ${!F.length && !u ? `<p class="dim" style="margin-top:16px">Elige un tipo, ajusta 2 o 3 números y pulsa Empezar. Lo que uses a menudo, guárdalo como favorito y lo tendrás aquí arriba.</p>` : ''}`;
  $$('[data-fav]').forEach(b => b.onclick = () => { const f = FAVS.find(x => x.id === b.dataset.fav); if (f) empezar({ tipo: f.tipo, cfg: f.cfg, nombre: f.nombre, musica: f.musica, voz: f.voz, favId: f.id }) });
  $$('[data-fm]').forEach(b => b.onclick = () => menuFav(b.dataset.fm));
  if ($('[data-ult]')) $('[data-ult]').onclick = () => empezar({ tipo: u.tipo, cfg: u.cfg, nombre: u.nombre, musica: u.musica || A.musica, voz: u.voz !== false });
  if ($('#bkno')) $('#bkno').onclick = () => { avisoCopia.no = true; $('#bkw').remove() };
}
function opcionesMusica(sel) {
  const o = [['no', 'Sin música'], ...Object.entries(RITMOS).map(([k, r]) => [k, `Ritmo ${r.n.toLowerCase()} · ${r.bpm}`])];
  if (MP3.length) { o.push(['mp3', `Mis MP3 (${MP3.length}, al azar)`]); MP3.forEach(x => o.push(['mp3:' + x.id, '♪ ' + x.nombre.slice(0, 40)])) }
  return o.map(([k, t]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
}
function vProg(m, a) {
  const tipo = TIPOS[a[0]] ? a[0] : 'tabata', T = TIPOS[tipo], fav = a[1] ? FAVS.find(f => f.id === a[1]) : null;
  cab(esc(fav ? fav.nombre : T.n), true);
  const c = limpiaCfg(tipo, fav ? fav.cfg : ULT[tipo] || T.def);
  let musica = fav ? fav.musica : A.musica, voz = fav ? fav.voz !== false : A.voz;
  if (musica.startsWith('mp3:') && !MP3.some(x => 'mp3:' + x.id === musica)) musica = MP3.length ? 'mp3' : 'no';
  if (musica === 'mp3' && !MP3.length) musica = 'no';
  const fila = k => { const F = CAMPOS[k]; if (k === 'restSet' && c.series < 2) return ''; return `<div class="step"><span class="lab"><b>${F.n}</b><small>${F.ayuda || (F.s ? 'toca el número' : '')}</small></span><button class="pm" data-m="${k}" aria-label="Menos ${F.n}">−</button><button class="val" data-v="${k}" style="color:${F.col || 'var(--tx)'}">${vTxt(k, c[k])}</button><button class="pm" data-p="${k}" aria-label="Más ${F.n}">+</button></div>` };
  const pinta = () => {
    m.innerHTML = `<p class="dim" style="margin:0 2px 12px">${esc(AYUDA_T[tipo])}</p>
    <div class="list">${T.campos.map(fila).join('')}</div>
    <div class="opts" style="margin-top:10px">
      <label class="opt"><span class="l"><b>Música</b>${MP3.length ? '' : '<small><a href="#mp3">Añadir mis MP3</a></small>'}</span><select id="pmus">${opcionesMusica(musica)}</select></label>
      <label class="opt"><span class="l"><b>Voz en castellano</b><small>«Trabajo», «Descanso», «Última ronda»…</small></span><input type="checkbox" id="pvoz" ${voz ? 'checked' : ''}></label>
    </div>
    <div class="tot"><span class="dim">Duración total${A.prep ? ` (con ${A.prep}" para prepararte)` : ''}</span><b id="ptot">${totalTxt(tipo, c)}</b></div>
    <button class="btn big pri" id="pgo">${SVG.play}Empezar</button>
    <div class="list" style="margin-top:10px">${fav ? `<button class="btn" id="pfs">Guardar cambios en «${esc(fav.nombre)}»</button>` : `<button class="btn" id="pfn">☆ Guardar como favorito</button>`}</div>`;
    T.campos.forEach(k => {
      const cambia = d => { const F = CAMPOS[k]; let v = c[k]; v = d > 0 ? v + F.paso(v) : v - F.paso(Math.max(0, v - 1)); v = Math.min(F.max, Math.max(F.min, v)); c[k] = v; const b = $(`[data-v="${k}"]`); if (b) b.textContent = vTxt(k, v); $('#ptot').textContent = totalTxt(tipo, c); if (k === 'series' && (v > 1) !== !!$('[data-v="restSet"]')) pinta() };
      ['m', 'p'].forEach(s => { const b = $(`[data-${s}="${k}"]`); if (b) repetir(b, () => cambia(s === 'p' ? 1 : -1)) });
      const vb = $(`[data-v="${k}"]`); if (vb) vb.onclick = async () => {
        const F = CAMPOS[k], v = await pedirV(F.n, F.s ? (c[k] ? fmtS(c[k]) : '0:00') : String(c[k]), { modo: F.s ? 'text' : 'numeric', ayuda: F.s ? 'Minutos:segundos (1:30) o solo segundos (90).' + (F.cero ? ' 0 = ' + F.cero.toLowerCase() + '.' : '') : `De ${F.min} a ${F.max}.` });
        if (v === null) return; const n = F.s ? leeTiempo(v) : parseInt(v, 10);
        if (!Number.isFinite(n)) return toast('No entiendo ese valor'); c[k] = Math.min(F.max, Math.max(F.min, n)); pinta();
      };
    });
    $('#pmus').onchange = e => { musica = e.target.value };
    $('#pvoz').onchange = e => { voz = e.target.checked };
    $('#pgo').onclick = () => empezar({ tipo, cfg: c, nombre: fav ? fav.nombre : '', musica, voz, favId: fav ? fav.id : null });
    if ($('#pfn')) $('#pfn').onclick = async () => { const f = await nuevoFav(tipo, c, musica, voz); if (f) location.hash = '#' };
    if ($('#pfs')) $('#pfs').onclick = async () => { Object.assign(fav, { cfg: limpiaCfg(tipo, c), musica, voz }); await idbPut('favs', fav); bump(); toast('Favorito guardado'); location.hash = '#' };
  };
  pinta();
}
function vTxt(k, v) { const F = CAMPOS[k]; if (F.cero && !v) return F.cero; return F.s ? fmtS(v) : String(v) }
function leeTiempo(t) { t = String(t).trim().replace(/[.,']/g, ':').replace(/"/g, ''); if (/^\d+$/.test(t)) return +t; const p = t.split(':').map(Number); if (p.some(x => !Number.isFinite(x))) return NaN; return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN }
/* mantener pulsado − o + repite; se para al soltar en cualquier sitio o si el botón desaparece */
function repetir(b, f) {
  let t1, t2; const fin = () => { clearTimeout(t1); clearInterval(t2); window.removeEventListener('pointerup', fin); window.removeEventListener('pointercancel', fin) };
  const paso = () => { if (!b.isConnected) return fin(); f() };
  b.onpointerdown = e => { e.preventDefault(); fin(); paso(); window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin); t1 = setTimeout(() => { t2 = setInterval(paso, 90) }, 450) };
  b.onpointerleave = fin; b.onclick = e => { if (e.detail === 0) f() };
}

function vHist(m) {
  cab('Historial');
  const fil = vHist.fil || '', L = HIST.filter(h => !fil || h.tipo === fil).sort((a, b) => b.fecha - a.fecha);
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const lunes = d0.getTime() - ((d0.getDay() + 6) % 7) * 864e5, mes = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
  const sum = t0 => { const x = HIST.filter(h => h.fecha >= t0); return `<b>${x.length}</b><span class="dim">entreno${x.length === 1 ? '' : 's'} · ${fmtS(x.reduce((a, h) => a + (h.dur || 0), 0) / 1000)}</span>` };
  let dia = '';
  m.innerHTML = `<div class="sum"><div class="card"><span class="dim" style="font-size:13px">Esta semana</span>${sum(lunes)}</div><div class="card"><span class="dim" style="font-size:13px">Este mes</span>${sum(mes)}</div></div>
  <div class="chips" style="margin-top:12px"><button class="chip${fil ? '' : ' on'}" data-hf="">Todos</button>${Object.entries(TIPOS).filter(([k]) => HIST.some(h => h.tipo === k)).map(([k, t]) => `<button class="chip${fil === k ? ' on' : ''}" data-hf="${k}">${esc(t.n)}</button>`).join('')}</div>
  ${L.length ? `<div class="list">${L.map(h => { const dd = fFecha(h.fecha), cab2 = dd !== dia ? `<h2>${esc(dd)}</h2>` : ''; dia = dd; return cab2 + `<button class="hit" data-h="${h.id}"><span style="min-width:0"><span class="os">${esc(h.nombre || TIPOS[h.tipo].n)}</span> <span class="dim" style="font-size:13px">${fHora(h.fecha)}</span><br><span class="dim" style="font-size:14px">${esc(desc(h.tipo, h.cfg))}${h.tipo === 'amrap' ? ` · ${h.rondas} rondas` : ''}${h.completo ? '' : ' · parado'}</span>${h.res ? `<span class="res">${esc(h.res)}</span>` : ''}${h.nota ? `<span class="res dim">${esc(h.nota)}</span>` : ''}</span><span class="d">${fmtS((h.dur || 0) / 1000)}</span></button>` }).join('')}</div>` : `<p class="dim" style="margin-top:16px">${HIST.length ? 'Nada de este tipo.' : 'Aquí aparecerá cada entreno que hagas, sin que tengas que apuntar nada.'}</p>`}`;
  $$('[data-hf]').forEach(b => b.onclick = () => { vHist.fil = b.dataset.hf; vHist(m) });
  $$('[data-h]').forEach(b => b.onclick = () => fichaHist(b.dataset.h));
}
async function fichaHist(id) {
  const h = HIST.find(x => x.id === id); if (!h) return;
  const k = await dlg(`<h3>${esc(h.nombre || TIPOS[h.tipo].n)} · ${fmtS(h.dur / 1000)}</h3><p class="dim" style="margin:0 0 10px">${esc(fFecha(h.fecha))}, ${fHora(h.fecha)} · ${esc(desc(h.tipo, h.cfg))}${h.tipo === 'amrap' ? ` · ${h.rondas} rondas` : ''}${h.completo ? '' : ' · parado antes de acabar'}</p>
   ${(h.parc || []).length ? `<p style="margin:0 0 10px;font-size:14px">${h.parc.map((p, i) => `${h.tipo === 'crono' ? 'Vuelta' : 'Parcial'} ${i + 1}: ${fmtS(p / 1000)}`).join(' · ')}</p>` : ''}
   <label for="hres" style="font-weight:600;font-size:14px">Resultado</label><input id="hres" type="text" value="${esc(h.res)}" style="width:100%;margin:4px 0 10px">
   <label for="hnot" style="font-weight:600;font-size:14px">Nota</label><textarea id="hnot" rows="3">${esc(h.nota)}</textarea>`,
    [['g', 'Guardar', 'pri'], ['r', 'Repetir este entreno'], ['f', 'Guardar como favorito'], ['d', 'Borrar del historial', 'dan'], ['x', 'Cerrar']],
    () => ({ res: $('#hres').value.trim().slice(0, 500), nota: $('#hnot').value.trim().slice(0, 4000) }));
  const v = dlg.val;
  if (v && ['g', 'r', 'f'].includes(k) && (v.res !== h.res || v.nota !== h.nota)) { h.res = v.res; h.nota = v.nota; await idbPut('hist', h); bump() }
  if (k === 'r') return empezar({ tipo: h.tipo, cfg: h.cfg, nombre: h.nombre, musica: h.musica || A.musica, voz: h.voz !== false });
  if (k === 'f') await nuevoFav(h.tipo, h.cfg, h.musica || A.musica, h.voz !== false);
  if (k === 'd' && await dlg('<h3>¿Borrar este entreno del historial?</h3>', [['s', 'Borrar', 'dan'], ['n', 'Cancelar']]) === 's') { HIST = HIST.filter(x => x !== h); await idbDel('hist', h.id); bump() }
  if (ruta().r === 'hist') render();
}

function vMas(m) {
  cab('Más');
  m.innerHTML = `<div class="opts menu" style="margin-top:8px">
   <a href="#ajustes">Ajustes</a><a href="#mp3">Mis MP3 <span class="dim" style="margin-left:auto">${MP3.length}</span></a><a href="#copia">Copia de seguridad</a><a href="#ideas">Ideas de mejora <span class="dim" style="margin-left:auto">${IDEAS.filter(i => !i.hecha).length || ''}</span></a><a href="#ayuda">Ayuda</a></div>
   <p class="dim" style="font-size:13px;margin-top:18px">Temporizador WOD · versión ${VER}. Tus datos se guardan solo en este aparato (base propia de la app); no se envían a ningún sitio.</p>`;
}
function vAjustes(m) {
  cab('Ajustes', true);
  const ch = (k, t, s) => `<label class="opt"><span class="l"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><input type="checkbox" data-a="${k}" ${A[k] ? 'checked' : ''}></label>`;
  const rg = (k, t, max, s) => `<label class="opt"><span class="l"><b>${t}</b><small id="v_${k}">${Math.round(A[k] * 100)} %</small>${s ? `<small>${s}</small>` : ''}</span><input type="range" min="0" max="${max}" step="5" value="${Math.round(A[k] * 100)}" data-r="${k}"></label>`;
  m.innerHTML = `<h2>Entreno</h2><div class="opts">
    <div class="opt"><span class="l"><b>Tiempo para prepararte</b><small>antes de empezar</small></span><div class="row" style="gap:6px"><button class="btn" data-pr="-5" aria-label="Menos">−</button><b class="os" style="min-width:44px;text-align:center;font-size:22px" id="aprep">${A.prep}"</b><button class="btn" data-pr="5" aria-label="Más">+</button></div></div>
    ${ch('vib', 'Vibrar al cambiar de fase')}</div>
  <h2>Sonido</h2><div class="opts">
    ${ch('pitidos', 'Pitidos', '3-2-1 y final de cada fase')}${rg('volBip', 'Volumen de los pitidos', 100)}
    ${ch('voz', 'Voz en castellano', 'valor por defecto al programar')}${ch('avisos', 'Avisos de voz extra', '«Mitad del tiempo», «Último minuto», «Diez segundos»')}
    <label class="opt"><span class="l"><b>Música por defecto</b></span><select data-s="musica">${opcionesMusica(A.musica)}</select></label>
    ${rg('volMus', 'Volumen de la música', 200, 'por encima de 100 % amplifica (con limitador)')}
    <label class="opt"><span class="l"><b>Mis MP3 en el descanso</b></span><select data-s="descMus">${[['bajar', 'Bajar el volumen'], ['pausar', 'Pausar'], ['seguir', 'Seguir igual']].map(([k, t]) => `<option value="${k}"${A.descMus === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="opt"><span class="l"><b>Probar el sonido</b><small>sube el volumen multimedia del móvil</small></span><button class="btn" id="aprob">Probar</button></div></div>
  <h2>Aviso de copia de seguridad</h2><div class="opts">
    <div class="opt"><span class="l"><b>Si pasan más de</b><small>meses sin copia</small></span><input type="number" min="1" max="24" data-n="bkM" value="${A.bkM}" style="width:80px"></div>
    <div class="opt"><span class="l"><b>O si hay al menos</b><small>cambios sin copiar</small></span><input type="number" min="1" max="999" data-n="bkC" value="${A.bkC}" style="width:80px"></div></div>`;
  $$('[data-a]').forEach(i => i.onchange = () => { A[i.dataset.a] = i.checked; savA() });
  $$('[data-r]').forEach(i => i.oninput = () => { A[i.dataset.r] = +i.value / 100; $('#v_' + i.dataset.r).textContent = i.value + ' %'; savA() });
  $$('[data-s]').forEach(i => i.onchange = () => { A[i.dataset.s] = i.value; savA() });
  $$('[data-n]').forEach(i => i.onchange = () => { const n = parseInt(i.value, 10); if (n >= 1 && n <= +i.max) { A[i.dataset.n] = n; savA(); toast('Guardado') } else i.value = A[i.dataset.n] });
  $$('[data-pr]').forEach(b => b.onclick = () => { A.prep = Math.min(30, Math.max(0, A.prep + +b.dataset.pr)); $('#aprep').textContent = A.prep + '"'; savA() });
  $('#aprob').onclick = () => { audio(); const t = AC.currentTime + .05; pitido('tic', t); pitido('tic', t + 1); pitido('tic', t + 2); pitido('go', t + 3); if (A.voz) setTimeout(() => decir('Trabajo', true), 3300) };
}
async function vMp3(m) {
  cab('Mis MP3', true);
  const tot = MP3.reduce((a, x) => a + (x.size || 0), 0);
  let est = ''; try { const e = await navigator.storage.estimate(); est = `Espacio usado por la app: ${MB(e.usage || 0)}.` } catch (e) { }
  m.innerHTML = `<p class="dim" style="margin:0 2px 12px">Tus canciones para entrenar. Se guardan dentro de la app, en este aparato. Elígelas en «Música» al programar (una o todas al azar). El volumen se puede subir hasta el 200 % en Ajustes.</p>
   <label class="btn pri w" style="cursor:pointer">＋ Añadir MP3<input type="file" id="mf" accept="audio/*,.mp3,.m4a,.ogg,.wav" multiple hidden></label>
   <div class="list" style="margin-top:12px">${MP3.map(x => `<div class="card row" style="flex-wrap:nowrap"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(x.nombre)}<br><small class="dim">${MB(x.size || 0)}</small></span><button class="btn" data-mp="${x.id}" aria-label="Escuchar">${SVG.play.replace('viewBox', 'style="fill:currentColor;stroke:none" viewBox')}</button><button class="btn dan" data-md="${x.id}" aria-label="Borrar">✕</button></div>`).join('')}</div>
   <p class="dim" style="font-size:13px;margin-top:12px">${MP3.length} archivo${MP3.length === 1 ? '' : 's'} · ${MB(tot)}. ${est}</p>`;
  $('#mf').onchange = async e => {
    const fs = [...e.target.files]; let n = 0;
    for (const f of fs) {
      if (f.size > 60 * 1048576) { toast(`«${f.name}» es demasiado grande (más de 60 MB)`, 4000); continue }
      try { const id = uid(); await idbPut('mp3b', { id, buf: await f.arrayBuffer(), type: f.type || 'audio/mpeg' }); const meta = { id, nombre: f.name.replace(/\.[^.]+$/, '').slice(0, 200), size: f.size }; await idbPut('mp3', meta); MP3.push(meta); n++ }
      catch (err) { toast('No cabe más: ' + err.message, 5000); break }
    }
    if (n) { bump(); toast(`${n} añadido${n === 1 ? '' : 's'}`) } vMp3(m);
  };
  $$('[data-mp]').forEach(b => b.onclick = async () => {
    audio(); if (aud && !aud.paused && mp3Prueba) { aud.pause(); mp3Prueba = false; return }
    mp3Prueba = true; if (await mp3Carga(b.dataset.mp)) { gMp3.gain.setValueAtTime(Math.min(2, A.volMus), AC.currentTime); try { await aud.play(); toast('Sonando · toca otra vez ▶ para parar', 3000) } catch (e) { toast('No se puede reproducir este archivo') } }
  });
  $$('[data-md]').forEach(b => b.onclick = async () => {
    const x = MP3.find(y => y.id === b.dataset.md); if (!x) return;
    if (await dlg(`<h3>¿Borrar «${esc(x.nombre)}»?</h3>`, [['s', 'Borrar', 'dan'], ['n', 'Cancelar']]) !== 's') return;
    if (aud && mp3Prueba) aud.pause();
    await idbDel('mp3b', x.id); await idbDel('mp3', x.id); MP3 = MP3.filter(y => y !== x);
    for (const f of FAVS) if (f.musica === 'mp3:' + x.id) { f.musica = MP3.length ? 'mp3' : 'no'; await idbPut('favs', f) }
    if (A.musica === 'mp3:' + x.id) { A.musica = 'no'; savA() }
    bump(); vMp3(m);
  });
}
function vCopia(m) {
  cab('Copia de seguridad', true);
  const tot = MP3.reduce((a, x) => a + (x.size || 0), 0);
  m.innerHTML = `<p style="margin:0 2px 12px">La copia guarda tus favoritos, el historial, las ideas y los ajustes en un archivo que descargas. Guárdalo donde quieras (otro aparato, USB, nube).</p>
   <div class="card"><b>Ahora lleva:</b> ${FAVS.length} favoritos, ${HIST.length} entrenos, ${IDEAS.length} ideas.<div class="dim" style="font-size:13px;margin-top:4px">Última copia: ${BK.t ? new Date(BK.t).toLocaleString('es-ES') : 'ninguna'}${BK.n ? ` · ${BK.n} cambios desde entonces` : ''}</div></div>
   ${MP3.length ? `<label class="opt opts" style="margin-top:10px"><span class="l"><b>Incluir mis MP3</b><small>${MP3.length} archivos, ${MB(tot)}: la copia pesará bastante más</small></span><input type="checkbox" id="cmp3"></label>` : ''}
   <div class="list" style="margin-top:12px"><button class="btn pri" id="cexp">Descargar copia</button>
   <label class="btn" style="cursor:pointer">Restaurar desde un archivo<input type="file" id="cimp" accept=".json,application/json" hidden></label></div>
   <p class="dim" style="font-size:13px;margin-top:14px">Restaurar sustituye los datos de esta app (no toca ninguna otra). Antes de restaurar se descarga una copia de lo que tienes ahora.</p>`;
  $('#cexp').onclick = async () => { await exportar(!!($('#cmp3') && $('#cmp3').checked)); toast('Copia descargada'); vCopia(m) };
  $('#cimp').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await importar(f) };
}
function vIdeas(m) {
  cab('Ideas de mejora', true);
  const fil = vIdeas.fil || 'pend', L = IDEAS.filter(i => fil === 'todas' || (fil === 'pend' ? !i.hecha : i.hecha)).sort((a, b) => b.fecha - a.fecha);
  m.innerHTML = `<textarea id="inew" rows="3" placeholder="Apunta aquí una idea para mejorar la app…"></textarea><button class="btn pri w" id="iadd" style="margin-top:8px">Añadir idea</button>
   <div class="chips" style="margin-top:14px">${[['pend', 'Pendientes'], ['hechas', 'Implementadas'], ['todas', 'Todas']].map(([k, t]) => `<button class="chip${fil === k ? ' on' : ''}" data-if="${k}">${t}</button>`).join('')}</div>
   <div class="list">${L.map(i => `<div class="card"><div class="idea${i.hecha ? ' ok' : ''}">${esc(i.texto)}</div><div class="row" style="margin-top:8px"><label class="row" style="gap:6px;font-size:14px"><input type="checkbox" data-ih="${i.id}" ${i.hecha ? 'checked' : ''}>Implementada</label><span class="sp"></span><button class="btn" data-ie="${i.id}">Editar</button><button class="btn dan" data-id="${i.id}">Borrar</button></div></div>`).join('') || '<p class="dim">Ninguna.</p>'}</div>`;
  $('#iadd').onclick = async () => { const t = $('#inew').value.trim(); if (!t) return; const i = { id: uid(), texto: t.slice(0, 5000), hecha: false, fecha: Date.now() }; IDEAS.push(i); await idbPut('ideas', i); bump(); vIdeas.fil = 'pend'; vIdeas(m) };
  $$('[data-if]').forEach(b => b.onclick = () => { vIdeas.fil = b.dataset.if; vIdeas(m) });
  $$('[data-ih]').forEach(c => c.onchange = async () => { const i = IDEAS.find(x => x.id === c.dataset.ih); i.hecha = c.checked; await idbPut('ideas', i); bump(); vIdeas(m) });
  $$('[data-ie]').forEach(b => b.onclick = async () => { const i = IDEAS.find(x => x.id === b.dataset.ie); const t = await pedirV('Editar idea', i.texto, { area: true }); if (t !== null && t.trim()) { i.texto = t.trim().slice(0, 5000); await idbPut('ideas', i); bump(); vIdeas(m) } });
  $$('[data-id]').forEach(b => b.onclick = async () => { const i = IDEAS.find(x => x.id === b.dataset.id); if (await dlg('<h3>¿Borrar esta idea?</h3>', [['s', 'Borrar', 'dan'], ['n', 'Cancelar']]) !== 's') return; IDEAS = IDEAS.filter(x => x !== i); await idbDel('ideas', i.id); bump(); vIdeas(m) });
}
function vAyuda(m) {
  cab('Ayuda', true);
  const p = (t, x) => `<h2>${t}</h2><div class="card" style="line-height:1.5">${x}</div>`;
  m.innerHTML = p('Lo básico', 'Elige un tipo, ajusta los números con − y + (mantén pulsado para ir rápido, o toca el número para escribirlo) y pulsa <b>Empezar</b>. Lo que repitas a menudo, guárdalo como <b>favorito</b>: aparece arriba en Entrenar y empieza con un toque.') +
    p('Durante el entreno', 'Amarillo: prepárate. Verde: trabajo. Rojo: descanso. Azul: descanso entre series.<br>Toca el botón grande para <b>pausar</b>. Para <b>salir</b>, mantén pulsado ■ un momento (así no se corta sin querer).<br>En AMRAP toca <b>+1 ronda</b> al acabar cada ronda. En For Time toca <b>Terminé</b> al acabar; si lo tocas por error, en la pantalla final puedes seguir donde estabas.') +
    p('Que se oiga bien', 'Los pitidos, la voz y la música van por el <b>volumen multimedia</b> del móvil, no por el del timbre. La pantalla se queda encendida mientras entrenas: si la apagas o cambias de app, el tiempo sigue bien, pero algún aviso puede llegar tarde. La voz usa la del sistema; si no suena, revisa en Android «Texto a voz» (motor de Google, idioma español).') +
    p('Tus datos', 'Todo se guarda solo en este aparato, en la base propia de la app. Haz copia de seguridad de vez en cuando desde Más › Copia de seguridad.');
}

/* ================= arranque ================= */
async function cargar() {
  A = { ...DEF_A, ...((await kvGet('ajustes')) || {}) };
  ULT = (await kvGet('ult')) || {}; BK = (await kvGet('bk')) || { t: 0, n: 0 };
  FAVS = await idbAll('favs'); HIST = await idbAll('hist'); IDEAS = await idbAll('ideas'); MP3 = await idbAll('mp3');
}
(async () => {
  try { await idbOpen(); await cargar() } catch (e) { $('#main').innerHTML = `<div class="card">No se puede abrir la base de datos de la app: ${esc(e.message)}</div>`; return }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist() } catch (e) { }
  render(); window.LISTO = true;
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
