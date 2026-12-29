const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// "{歌|うた}う" -> furigana, só a leitura
const FURI = /\{([^|{}]+)\|([^|{}]+)\}/g;
const ruby = t => esc(t).replace(FURI, '<ruby>$1<rt>$2</rt></ruby>');
const reading = t => t.replace(FURI, '$2');

const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

let songs = load('songs', []);
let users = load('users', []);
let user = load('user', ''); // '' = todos
if (!users.includes(user)) user = '';

// cada pessoa tem suas opções de leitura e a linha em que parou
const prefsKey = () => user ? 'prefs:' + user : 'prefs';
const loadPrefs = () => ({ furi: true, roma: true, en: true, pt: true, size: 26,
  ...load(prefsKey(), { ...load('prefs', {}), lines: {} }) });
const savePrefs = () => save(prefsKey(), prefs);
let prefs = loadPrefs();
let current = null;
let line = null; // linha aberta no estudo; null quando é só uma palavra

function check(s) {
  const text = v => typeof v === 'string' && v.trim() !== '';
  if (!s || !text(s.id) || !text(s.titulo) || !['ja', 'en'].includes(s.idioma)) return false;
  if (s.usuarios !== undefined && !(Array.isArray(s.usuarios) && s.usuarios.every(text))) return false;
  return Array.isArray(s.estrofes) && s.estrofes.length > 0 && s.estrofes.every(e =>
    Array.isArray(e?.versos) && e.versos.every(v =>
      Array.isArray(v?.palavras) && v.palavras.every(p => typeof p === 'string' || text(p?.t))));
}

function addSong(song) {
  const next = songs.filter(s => s.id !== song.id).concat(song);
  save('songs', next); // só muda a lista se couber na memória
  songs = next;
}

/* ---------- Pessoas ---------- */
const cleanName = n => String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
const sameName = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

// devolve o nome como já está na lista, ou cria a pessoa
function addUser(name) {
  const known = users.find(u => sameName(u, name));
  if (known) return known;
  users = [...users, name];
  save('users', users);
  return name;
}
function setUser(name) {
  user = name;
  save('user', user);
  prefs = loadPrefs();
}
// música sem ninguém marcado aparece para todos
const owners = s => (s.usuarios || []).filter(u => users.includes(u));
const isMine = s => !user || !owners(s).length || owners(s).includes(user);

/* ---------- Telas ---------- */
function showHome() {
  $('users').innerHTML = ['', ...users].map((u, i) =>
    `<button data-u="${i}" aria-pressed="${u === user}">${esc(u || 'Todos')}</button>`).join('') +
    '<button data-new>+ Pessoa</button>';
  $('removeUser').hidden = !user;
  $('removeUser').textContent = `Remover ${user}`;
  $('songs').innerHTML = songs.map((s, i) => !isMine(s) ? '' : `<button class="song" data-i="${i}">
    <b lang="${s.idioma}">${esc(s.titulo)}</b>
    <span>${esc(s.artista)} · ${s.idioma === 'ja' ? 'Japonês' : 'Inglês'}${!user && owners(s).length ? ' · ' + esc(owners(s).join(', ')) : ''}</span></button>`).join('')
    || '<p>Nenhuma música aqui ainda.</p>';
}

function showSong(s) {
  $('title').textContent = s.titulo;
  $('title').lang = s.idioma;
  $('artist').textContent = s.artista || '';
  $('listen').href = /^https:\/\//.test(s.link || '') ? s.link
    : 'https://open.spotify.com/search/' + encodeURIComponent(`${s.titulo} ${s.artista || ''}`);

  $('lyrics').className = s.idioma;
  $('lyrics').innerHTML = s.estrofes.map((e, a) => `${e.nome ? `<h2>${esc(e.nome)}</h2>` : ''}` +
    e.versos.map((v, b) => `<div class="verse"><div class="line" lang="${s.idioma}">` +
      v.palavras.map((p, c) => typeof p === 'string' ? punct(p)
        : `<button class="word" data-at="${a},${b},${c}"><span>${ruby(p.t)}</span>${p.r ? `<small lang="ja-Latn">${esc(p.r)}</small>` : ''}</button>`).join('') +
      `</div>${v.en ? `<p class="tr-en" lang="en">${esc(v.en)}</p>` : ''}${v.pt ? `<p class="tr-pt">${esc(v.pt)}</p>` : ''}` +
      `<button class="mean" data-at="${a},${b}">Estudar esta linha</button></div>`).join('')).join('');

  const empty = '<p>Esta música ainda não tem essa explicação.</p>';
  $('blocks').innerHTML = s.estrofes.filter(e => e.significado).map(e => `<article>
    ${e.nome ? `<h2>${esc(e.nome)}</h2>` : ''}
    <div class="quote">${e.versos.map(v => `<p lang="${s.idioma}">${v.palavras.map(p =>
      typeof p === 'string' ? esc(p) : ruby(p.t)).join(s.idioma === 'ja' ? '' : ' ')}</p>`).join('')}</div>
    ${paragraphs(e.significado)}</article>`).join('') || empty;
  $('whole').innerHTML = (s.significado ? `<h2>O que a música quer dizer</h2>${paragraphs(s.significado)}` : '') +
    (s.contexto ? `<h2>A história por trás</h2>${paragraphs(s.contexto)}` : '') || empty;
  showOwners();
  showTab('lyrics');
  studyLabel();
  applyPrefs();
}

function showOwners() {
  $('owners').hidden = !users.length;
  $('ownerList').innerHTML = users.map((u, i) =>
    `<button data-u="${i}" aria-pressed="${owners(current).includes(u)}">${esc(u)}</button>`).join('');
}

// "　" é a pausa entre frases: a próxima começa em outra linha
const punct = p => p === '　' ? '<span class="pause"></span>' : `<span class="punct">${esc(p)}</span>`;

// linha em branco no texto separa parágrafos
const paragraphs = t => String(t).split(/\n\s*\n/).map(x => `<p>${esc(x)}</p>`).join('');

const scrolls = {}; // cada aba lembra onde você parou
function showTab(name) {
  for (const b of $('tabs').children) {
    const on = b.dataset.tab === name;
    b.setAttribute('aria-selected', on);
    $('tab-' + b.dataset.tab).hidden = !on;
  }
}

function applyPrefs() {
  const names = current.idioma === 'ja'
    ? { furi: 'Furigana', roma: 'Romaji', en: 'Inglês', pt: 'Português' } : { pt: 'Português' };
  $('layers').innerHTML = Object.entries(names).map(([k, n]) =>
    `<button data-layer="${k}" aria-pressed="${prefs[k]}">${n}</button>`).join('') +
    '<button data-size="-3" aria-label="Diminuir letra">A−</button><button data-size="3" aria-label="Aumentar letra">A+</button>';
  for (const k of ['furi', 'roma', 'en', 'pt']) $('lyrics').classList.toggle('no-' + k, !prefs[k]);
  document.documentElement.style.setProperty('--size', prefs.size + 'px');
}

function route() {
  const id = decodeURIComponent(location.hash.slice(1));
  current = songs.find(s => s.id === id) || null;
  if ($('sheet').open) $('sheet').close();
  $('home').hidden = !!current;
  $('song').hidden = !current;
  current ? showSong(current) : showHome();
  for (const k in scrolls) delete scrolls[k];
  scrollTo(0, 0);
  keepAwake();
}

/* ---------- Detalhes de palavra e verso ---------- */
const field = (name, value, lang) => value ? `<dt>${name}</dt><dd${lang ? ` lang="${lang}"` : ''}>${esc(value)}</dd>` : '';

const allLines = () => current.estrofes.flatMap((e, a) => e.versos.map((v, b) => ({ v, a, b, nome: e.nome })));

function openSheet(html) {
  $('sheetBody').innerHTML = html;
  $('prev').hidden = $('next').hidden = line === null;
  $('sheet').classList.toggle('study', line !== null);
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}

// passo a passo da palavra e usos fora da música
const forms = w => w.formacao?.length ? `<ol class="forms">${w.formacao.map(f => `<li>${ruby(f)}</li>`).join('')}</ol>` : '';
const examples = w => (w.exemplos || []).map(x => `<div class="ex"><p lang="${current.idioma}">${ruby(x.ja || x.en)}</p>
  ${x.r ? `<p class="ro" lang="ja-Latn">${esc(x.r)}</p>` : ''}<p>${esc(x.pt)}</p>${x.ja && x.en ? `<p class="ro" lang="en">${esc(x.en)}</p>` : ''}</div>`).join('');

function openWord(at) {
  const [a, b, c] = at.split(',').map(Number);
  const w = current.estrofes[a].versos[b].palavras[c];
  const lang = current.idioma;
  line = null;
  openSheet(`<h3 lang="${lang}">${ruby(w.t)}</h3>
    <dl>${lang === 'ja' ? field('Leitura', [reading(w.t), w.r].filter(Boolean).join(' · '), 'ja') : ''}
    ${field('Inglês', w.en, 'en')}${field('Português', w.pt)}${w.formacao?.length ? `<dt>Como se forma</dt><dd>${forms(w)}</dd>` : ''}${field('Bom saber', w.nota)}
    ${w.exemplos?.length ? `<dt>Exemplos fora da música</dt><dd>${examples(w)}</dd>` : ''}</dl>`);
}

function openLine(n) {
  const lines = allLines();
  line = Math.min(Math.max(n, 0), lines.length - 1);
  const { v, nome } = lines[line];
  const lang = current.idioma;
  prefs.lines = { ...prefs.lines, [current.id]: line };
  savePrefs();
  openSheet(`<p class="count">Linha ${line + 1} de ${lines.length}${nome ? ' · ' + esc(nome) : ''}</p>
    <div class="line ${lang}" lang="${lang}">${v.palavras.map(p => typeof p === 'string' ? punct(p)
      : `<span class="word"><span>${ruby(p.t)}</span>${p.r ? `<small lang="ja-Latn">${esc(p.r)}</small>` : ''}</span>`).join('')}</div>
    <dl>${field('Português', v.pt)}${field('Inglês', v.en, 'en')}</dl>
    <h4>Palavras</h4>
    <ul>${v.palavras.filter(p => typeof p !== 'string').map(p => `<li><b lang="${lang}">${ruby(p.t)}</b>
      <span>${esc([p.pt, p.en].filter(Boolean).join(' · '))}</span>${forms(p)}${p.nota ? `<small>${esc(p.nota)}</small>` : ''}
      ${p.exemplos?.length ? `<details><summary>Exemplos fora da música</summary>${examples(p)}</details>` : ''}</li>`).join('')}</ul>`);
  $('prev').disabled = line === 0;
  $('next').textContent = line === lines.length - 1 ? 'Concluir' : 'Próxima';
  studyLabel();
}

function studyLabel() {
  const n = prefs.lines?.[current.id] || 0;
  $('study').textContent = n ? `Continuar da linha ${n + 1}` : 'Estudar linha por linha';
}

/* ---------- Tela acesa enquanto a letra está aberta ---------- */
let lock = null;
async function keepAwake() {
  try {
    if (current && !document.hidden) {
      if (!lock || lock.released) lock = await navigator.wakeLock.request('screen');
    } else { await lock?.release(); lock = null; }
  } catch { /* celular sem suporte ou economia de bateria */ }
}

/* ---------- Eventos ---------- */
$('songs').onclick = e => {
  const b = e.target.closest('[data-i]');
  if (b) { $('msg').textContent = ''; location.hash = encodeURIComponent(songs[b.dataset.i].id); }
};
$('add').onclick = () => $('file').click();
// devolve o aviso para a tela; texto vem de um arquivo escolhido ou compartilhado
function importSong(text) {
  let song;
  try { song = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { /* tratado abaixo */ }
  if (!check(song)) return 'Este arquivo não é uma música do Utagoe. Use o arquivo .json preparado para o app.';
  // quem já estava marcado neste celular continua; o arquivo pode trazer mais gente
  const before = songs.find(s => s.id === song.id);
  let who = (song.usuarios || []).map(cleanName).map(addUser);
  if (before) who = owners(before).length || who.length ? [...new Set([...owners(before), ...who])] : [];
  else if (!who.length && user) who = [user];
  song.usuarios = who;
  try { addSong(song); } catch {
    return 'Não há espaço para guardar esta música. Remova alguma e tente de novo.';
  }
  navigator.storage?.persist?.();
  if (!isMine(song)) setUser(who[0]);
  return `“${song.titulo}” foi ${before ? 'atualizada' : 'adicionada'}${who.length ? ' para ' + who.join(', ') : ''}.`;
}
function importAll(texts) {
  $('msg').textContent = [...new Set(texts.map(importSong))].join(' ');
  showHome();
}
$('file').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) importAll(await Promise.all(files.map(f => f.text())));
};

// arquivos que chegaram pelo Compartilhar do Android (guardados pelo sw.js)
async function importShared() {
  if (!('caches' in window) || !await caches.has('compartilhado')) return;
  const box = await caches.open('compartilhado');
  const texts = await Promise.all((await box.keys()).map(async k => (await box.match(k)).text()));
  await caches.delete('compartilhado');
  importAll(texts.length ? texts : ['']);
}
$('users').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.u !== undefined) setUser(['', ...users][b.dataset.u]);
  else {
    const name = cleanName(prompt('Nome da pessoa:'));
    if (!name) return;
    setUser(addUser(name));
  }
  $('msg').textContent = '';
  showHome();
};
$('removeUser').onclick = () => {
  if (!confirm(`Remover ${user}? Nenhuma música é apagada: as que eram só de ${user} passam a aparecer para todos.`)) return;
  localStorage.removeItem('prefs:' + user);
  users = users.filter(u => u !== user);
  save('users', users);
  setUser('');
  showHome();
};
$('ownerList').onclick = e => {
  const u = users[e.target.dataset.u];
  if (!u) return;
  const now = owners(current);
  current.usuarios = now.includes(u) ? now.filter(x => x !== u) : [...now, u];
  save('songs', songs);
  showOwners();
};
$('back').onclick = () => { location.hash = ''; };
$('remove').onclick = () => {
  if (!confirm(`Remover “${current.titulo}” deste celular?`)) return;
  songs = songs.filter(s => s !== current);
  save('songs', songs);
  location.hash = '';
};
$('tabs').onclick = e => {
  const next = e.target.dataset.tab;
  if (!next) return;
  scrolls[$('tabs').querySelector('[aria-selected=true]').dataset.tab] = scrollY;
  showTab(next);
  scrollTo(0, scrolls[next] || 0);
};
$('layers').onclick = e => {
  const { layer, size } = e.target.dataset;
  if (layer) prefs[layer] = !prefs[layer];
  else if (size) prefs.size = Math.min(44, Math.max(17, prefs.size + Number(size)));
  else return;
  savePrefs();
  applyPrefs();
};
$('lyrics').onclick = e => {
  const b = e.target.closest('[data-at]');
  if (!b) return;
  if (b.classList.contains('word')) return openWord(b.dataset.at);
  const [x, y] = b.dataset.at.split(',').map(Number);
  openLine(allLines().findIndex(l => l.a === x && l.b === y));
};
$('study').onclick = () => openLine(prefs.lines?.[current.id] || 0);
$('prev').onclick = () => openLine(line - 1);
$('next').onclick = () => {
  if (line < allLines().length - 1) return openLine(line + 1);
  delete prefs.lines[current.id]; // terminou: a próxima vez começa do início
  savePrefs();
  studyLabel();
  $('sheet').close();
};
$('close').onclick = () => $('sheet').close();
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').close(); };
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', keepAwake);

/* ---------- Início ---------- */
// as versões antigas vinham com duas músicas de exemplo
if (songs.some(s => s.exemplo)) {
  songs = songs.filter(s => !s.exemplo);
  save('songs', songs);
}
localStorage.removeItem('seeded');
route();
importShared().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch(() => {});
