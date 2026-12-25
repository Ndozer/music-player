const $ = id => document.getElementById(id);
const empty = () => ({likes: [], playlists: [], history: [], searches: [], covers: {}});
let library = empty(), settings = {}, view = 'home', selected = null, current = [], searchTimer, suggestionRequest = 0, navigation = 0;
const known = new Map();
const status = message => $('status').textContent = message;
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, handler, className) {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}
async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
function store() {
  const data = JSON.stringify(library);
  try { localStorage.setItem('ndops-library', data); } catch { status('Browser storage is full.'); }
}
function renderSearchHistory() {
  $('search-history').replaceChildren(...library.searches.map(query => {
    const chip = element('div', '', 'search-chip');
    const remove = button('×', () => {
      library.searches = library.searches.filter(term => term !== query);
      store();
      renderSearchHistory();
    }, 'remove-search');
    remove.setAttribute('aria-label', 'Remove search ' + query);
    chip.append(remove, button(query, () => {
      $('search').value = query;
      search(query);
    }));
    return chip;
  }));
}
function videoId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    let id;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      id = url.searchParams.get('v') || /^\/(?:shorts|embed)\/([\w-]+)$/.exec(url.pathname)?.[1];
    }
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}
function localMatches(query) {
  const tracks = [...library.likes, ...library.history, ...library.playlists.flatMap(p => p.tracks)];
  return [...new Map(tracks.map(t => [t.id, t])).values()].filter(t =>
    (t.title + ' ' + t.artist).toLowerCase().includes(query.toLowerCase()));
}
function youtubeLink(query) {
  $('youtube-search').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
  $('youtube-search').hidden = false;
}
function remember(tracks) {
  for (const track of tracks) if (track?.id) known.set(track.id, track);
}
function cover(track) {
  const custom = library.covers[track.id];
  if (typeof custom === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(custom)) return custom;
  return 'https://i.ytimg.com/vi/' + encodeURIComponent(track.id) + '/hqdefault.jpg';
}
function play(track) {
  if (!/^[\w-]{11}$/.test(track.id)) return status('This video is unavailable.');
  const iframe = element('iframe');
  iframe.src = 'https://www.youtube-nocookie.com/embed/' + track.id + '?autoplay=1&playsinline=1';
  iframe.title = track.title;
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  $('video').replaceChildren(iframe);
  $('player-panel').hidden = false;
  $('playing-title').textContent = track.title;
  $('playing-artist').textContent = track.artist;
  $('watch-link').href = 'https://www.youtube.com/watch?v=' + track.id;
  library.history = [track, ...library.history.filter(t => t.id !== track.id)].slice(0, 100);
  store();
  $('player-panel').scrollIntoView({behavior:'smooth', block:'nearest'});
}
function toggleLike(track) {
  if (library.likes.some(t => t.id === track.id)) library.likes = library.likes.filter(t => t.id !== track.id);
  else library.likes.unshift(track);
  store();
  if (view === 'likes') current = library.likes;
  render(current);
}
function addToPlaylist(track) {
  if (!library.playlists.length) { status('Create a playlist first.'); return; }
  selected = track;
  $('playlist-select').replaceChildren(...library.playlists.map(p => new Option(p.name, p.id)));
  $('add-dialog').showModal();
}
function render(tracks) {
  current = tracks;
  remember(tracks);
  const nodes = tracks.map(track => {
    const card = element('article', '', 'track');
    const image = element('img', '', 'art');
    image.src = cover(track); image.alt = track.title || 'Video thumbnail'; image.loading = 'lazy';
    const playButton = button('', () => play(track), 'play-art');
    playButton.append(image);
    const liked = library.likes.some(t => t.id === track.id);
    const actions = element('div', '', 'actions');
    actions.append(button('▶ Play', () => play(track)), button(liked ? '♥ Liked' : '♡ Like', () => toggleLike(track), liked ? 'liked' : ''), button('+ Playlist', () => addToPlaylist(track)), button('Cover', () => {selected = track; $('cover-input').click();}));
    if (library.covers[track.id]) actions.append(button('Reset cover', () => {delete library.covers[track.id]; store(); render(current);}));
    if (view.startsWith('playlist:')) actions.append(button('Remove', () => {
      const p = library.playlists.find(p => p.id === view.slice(9));
      p.tracks = p.tracks.filter(t => t.id !== track.id); store(); render(p.tracks);
    }));
    card.append(playButton, element('h3', track.title), element('p', track.artist), actions);
    return card;
  });
  $('tracks').replaceChildren(...nodes);
}
function playlistNav() {
  $('playlists').replaceChildren(...library.playlists.map(p => button(p.name, () => open('playlist:' + p.id), view === 'playlist:' + p.id ? 'active' : '')));
}
async function open(next) {
  const request = ++navigation;
  view = next;
  status('');
  document.getElementById("youtube-search").hidden = true;
  $('hero').hidden = next !== 'home';
  $('refresh').hidden = next !== 'home';
  $('youtube-playlists').replaceChildren();
  $('view-caption').textContent = '';
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === next));
  playlistNav();
  render([]);
  if (next === 'likes' || next === 'history') {
    $('view-title').textContent = next === 'likes' ? 'Liked songs' : 'Recently played';
    render(library[next]);
    if (!current.length) $('view-caption').textContent = 'Songs will appear here as you explore.';
  } else if (next.startsWith('playlist:')) {
    const p = library.playlists.find(p => p.id === next.slice(9));
    $('view-title').textContent = p.name;
    render(p.tracks);
    $('youtube-playlists').append(button('Delete playlist', () => {
      if (!confirm('Delete this playlist?')) return;
      library.playlists = library.playlists.filter(item => item.id !== p.id); store(); open('home');
    }));
  } else {
    $('view-title').textContent = 'Latest releases for you';
    const counts = new Map();
    for (const t of library.history) if (t.artist) counts.set(t.artist, (counts.get(t.artist) || 0) + 1);
    const artists = [...counts].sort((a,b) => b[1]-a[1]).slice(0,3).map(x => x[0]);
    const terms = artists.length ? artists : ['new music'];
    $('view-caption').textContent = artists.length ? 'Recent uploads inspired by your listening history.' : 'Discover recent music uploads from YouTube.';
    if (!settings.searchEnabled) {
      $('view-title').textContent = 'Your music';
      $('view-caption').textContent = 'Your saved songs and recently played music.';
      render(localMatches(''));
      youtubeLink(terms.join(' ') + ' new music');
      return;
    }
    try {
      const results = await Promise.all(terms.map(q => api('/api/search?latest=1&q=' + encodeURIComponent(q))));
      if (request !== navigation) return;
      const unique = [...new Map(results.flat().map(t => [t.id,t])).values()].sort((a,b) => String(b.published).localeCompare(String(a.published)));
      render(unique);
    } catch (e) {if (request === navigation) status(e.message);}
  }
}
async function search(query) {
  clearTimeout(searchTimer);
  suggestionRequest++;
  library.searches = [query, ...library.searches.filter(term => term.toLowerCase() !== query.toLowerCase())].slice(0, 20);
  store();
  renderSearchHistory();
  youtubeLink(query);
  document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
  const request = ++navigation;
  view = 'search';
  $('suggestions').hidden = true;
  $('hero').hidden = true; $('refresh').hidden = true;
  $('youtube-playlists').replaceChildren();
  $('view-title').textContent = 'Search results';
  $('view-caption').textContent = query;
  playlistNav();
  const id = videoId(query);
  if (id) {
    const track = known.get(id) || {id, title: 'YouTube video', artist: ''};
    render([track]);
    play(track);
    $('youtube-search').hidden = true;
    return;
  }
  render(localMatches(query));
  if (!settings.searchEnabled) {
    status(current.length ? '' : 'Search on YouTube, then paste a video link here. Set YOUTUBE_API_KEY for in-app search.');
    return;
  }
  status('Searching YouTube…');
  try {
    const tracks = await api('/api/search?q=' + encodeURIComponent(query));
    if (request !== navigation) return;
    render(tracks); status(tracks.length ? '' : 'No matching videos found.');
  } catch (e) {if (request === navigation) status(e.message);}
}
$('search-form').addEventListener('submit', e => {
  e.preventDefault(); clearTimeout(searchTimer); suggestionRequest++;
  const q = $('search').value.trim(); if (q) search(q);
});
$('search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = $('search').value.trim(), request = ++suggestionRequest;
  const show = tracks => {
    if (request !== suggestionRequest) return;
    const options = [...new Set(tracks.flatMap(t => [t.title, t.artist]).filter(Boolean))].slice(0,7);
    $('suggestions').replaceChildren(...options.map(name => button(name, () => {$('search').value = name; suggestionRequest++; search(name);})));
    $('suggestions').hidden = !options.length;
  };
  if (q.length < 2) {$('suggestions').hidden = true; return;}
  show([...known.values()].filter(t => (t.title + ' ' + t.artist).toLowerCase().includes(q.toLowerCase())));
  if (q.length >= 3 && settings.searchEnabled) searchTimer = setTimeout(async () => {
    try {show(await api('/api/search?q=' + encodeURIComponent(q)));} catch {}
  }, 700);
});
document.addEventListener('click', e => {if (!$('search-form').contains(e.target)) {$('suggestions').hidden = true; suggestionRequest++;}});
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => open(b.dataset.view)));
$('refresh').onclick = $('discover').onclick = () => open('home');
$('new-playlist').onclick = () => {$('playlist-name').value = ''; $('playlist-dialog').showModal();};
$('playlist-dialog').addEventListener('close', () => {
  const name = $('playlist-name').value.trim();
  if ($('playlist-dialog').returnValue !== 'create' || !name) return;
  const p = {id:crypto.randomUUID(), name, tracks:[]};
  library.playlists.push(p); store(); open('playlist:' + p.id);
});
$('add-dialog').addEventListener('close', () => {
  if ($('add-dialog').returnValue !== 'add') return;
  const p = library.playlists.find(p => p.id === $('playlist-select').value);
  if (p && selected && !p.tracks.some(t => t.id === selected.id)) {p.tracks.push(selected); store(); status('Added to ' + p.name);}
});
$('cover-input').addEventListener('change', async () => {
  const file = $('cover-input').files[0], track = selected;
  $('cover-input').value = '';
  if (!file || !track) return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5_000_000) return status('Choose a PNG, JPEG or WebP image under 5 MB.');
  try {
    const image = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 480 / Math.max(image.width,image.height));
    canvas.width = Math.max(1, Math.round(image.width*scale)); canvas.height = Math.max(1, Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    image.close();
    library.covers[track.id] = canvas.toDataURL('image/jpeg',0.8); store(); render(current);
  } catch {status('Could not read this image.');}
});
$('add-link').onclick = () => {
  $('link-dialog').querySelector('form').reset();
  $('link-dialog').returnValue = '';
  $('link-dialog').showModal();
};
$('link-dialog').querySelector('form').addEventListener('submit', e => {
  if (e.submitter.value !== 'save') return;
  const id = videoId($('link-url').value);
  if (!id) {
    e.preventDefault();
    $('link-url').setCustomValidity('Enter a valid YouTube video URL.');
    $('link-url').reportValidity();
    return;
  }
  const track = {id, title: $('link-title').value.trim(), artist: $('link-artist').value.trim()};
  if (!track.title) {
    e.preventDefault();
    return;
  }
  library.likes = [track, ...library.likes.filter(t => t.id !== id)];
  store();
  open('likes');
});
$('link-url').addEventListener('input', () => $('link-url').setCustomValidity(''));
async function init() {
  try {
    try {library = JSON.parse(localStorage.getItem('ndops-library')) || empty();} catch {}
    library = {...empty(), ...library};
    if (!Array.isArray(library.searches)) library.searches = [];
    settings = await api('/api/settings');
    renderSearchHistory();
    remember([...library.likes,...library.history,...library.playlists.flatMap(p=>p.tracks)]);
    await open('home');
  } catch(e) {status(e.message);}
}
init();




