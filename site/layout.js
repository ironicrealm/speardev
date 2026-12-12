'use strict';
// The header, footer and join dialog every page shares, and a few helpers.
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const DISCORD = 'https://discord.gg/eGDGnd2hxA';
const PATREON = 'https://www.patreon.com/sprhead';
const NAV = [
  ['index.html', 'Home', 'home'],
  ['guide.html', 'How to play', 'guide'],
  ['squadrons.html', 'Squadrons', 'squadrons'],
  ['operations.html', 'Operations', 'operations'],
  ['memorial.html', 'Memorial', 'memorial'],
  ['news.html', 'News', 'news'],
  ['supporters.html', 'Support', 'supporters'],
];
const SQUAD = {
  Spearhead:'#E8EEF2', Vanguard:'#FF8A4C', Sabre:'#E05555', Longbow:'#46BE78', Bastion:'#B8A07A',
  Blackthorn:'#9A6CD6', Crosswind:'#5ED6D0', Halberd:'#D6C24A', Hound:'#C47A4A', Rampart:'#7A8FA6',
  Shrike:'#FF6FB0', Scale:'#FFD250', Bayonet:'#5AA0FF', Viper:'#B5E550'
};

const Spear = {
  async get(url) {
    const res = await fetch(url, {cache:'no-store'});
    if (!res.ok) throw new Error(res.status);
    return res.json();
  },
  esc: text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  plural: (n, one, many) => n + ' ' + (n === 1 ? one : many),
  // 12 Dec 2026
  date: seconds => new Date(seconds * 1000).toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}),
  ago(seconds) {
    const s = Math.max(0, Date.now() / 1000 - seconds);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 86400 * 30) return Math.round(s / 86400) + 'd ago';
    return Spear.date(seconds);
  },
  color: name => SQUAD[name] || '#ffffff',
};

(() => {
  const page = document.body.dataset.page || 'home';
  const icons = `<svg aria-hidden="true" width="0" height="0" style="position:absolute">
    <symbol id="arrow" viewBox="0 0 28 28"><path d="M2 14h23m-9-9 9 9-9 9" fill="none" stroke="currentColor" stroke-width="1.5"/></symbol>
    <symbol id="discord" viewBox="0 0 32 24"><path fill="currentColor" d="M7 2q3-1.6 6-1.8l1 2h4l1-2q3 .2 6 1.8 6 8 6 17-3 3-9 4.5l-2-3 2-1.2Q16 22 10 19.3l2 1.2-2 3Q4 22 1 19 1 10 7 2Z"/><g fill="#100f10"><ellipse cx="11" cy="12.5" rx="2.6" ry="3.1"/><ellipse cx="21" cy="12.5" rx="2.6" ry="3.1"/></g></symbol>
  </svg>`;
  const current = page === 'squadron' ? 'squadrons' : page;
  const links = NAV.map(([href, label, key]) => `<a href="${href}"${key === current ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  document.body.insertAdjacentHTML('afterbegin', icons + `
  <header>
    <a class="brand" href="index.html" aria-label="Spearhead home"><img src="assets/emblem.png" alt=""></a>
    <nav id="links" aria-label="Main">${links}</nav>
    <button id="sound" hidden aria-pressed="true" aria-label="Ambient sound"><span class="meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span id="sound-label">Sound on</span></button>
    <a class="discord" href="${DISCORD}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#discord"/></svg>Discord</a>
    <button id="menu" aria-expanded="false" aria-controls="links" aria-label="Menu"><span></span><span></span></button>
  </header>`);
  document.body.insertAdjacentHTML('beforeend', `
  <footer>
    <a class="home" href="index.html">Spearhead <svg style="transform:rotate(-90deg)" aria-hidden="true"><use href="#arrow"/></svg></a>
    <nav aria-label="Pages">${NAV.slice(1).map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</nav>
    <a href="${PATREON}" target="_blank" rel="noopener">Patreon <svg class="up" aria-hidden="true"><use href="#arrow"/></svg></a>
    <button data-join>Apply for access <svg class="up" aria-hidden="true"><use href="#arrow"/></svg></button>
  </footer>
  <dialog id="access" aria-labelledby="access-title">
    <form method="dialog"><button aria-label="Close" autofocus>×</button></form>
    <span class="label">Recruitment &nbsp; / &nbsp; Discord</span>
    <h2 id="access-title">How to join</h2>
    <ol>
      <li><strong>Verify on Discord</strong>Join the server and press Verify to link your Roblox account.</li>
      <li><strong>Apply during a wave</strong>Applications open in waves. Submit the form on Discord and watch your DMs for a decision.</li>
      <li><strong>Get waved in</strong>Request to join the Spearhead Roblox group. Once you're accepted, the bot lets you in and gives you your rank. Your first session starts with training.</li>
    </ol>
    <p id="wave" hidden></p>
    <a class="primary" href="${DISCORD}" target="_blank" rel="noopener">Open Discord <svg class="up" aria-hidden="true"><use href="#arrow"/></svg></a>
  </dialog>`);

  $$('[data-join]').forEach(button => button.onclick = () => $('#access').showModal());
  $$('dialog').forEach(dialog => dialog.addEventListener('click', e => {
    const box = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) dialog.close();
  }));
  // whether a wave is open, in the join dialog
  Spear.get('/api/status').then(data => {
    const wave = $('#wave');
    wave.hidden = false;
    wave.classList.toggle('open', data.recruiting.open);
    wave.textContent = data.recruiting.open ? (data.recruiting.name || 'A wave') + ' is open now' : 'Applications are closed right now';
    Spear.status = data;
    document.dispatchEvent(new CustomEvent('spear:status', {detail:data}));
  }).catch(() => {});

  const header = $('header'), nav = $('#links'), menuButton = $('#menu');
  const solid = () => header.classList.toggle('solid', scrollY > 26 || nav.classList.contains('open') || page !== 'home');
  function menu(open) {
    nav.classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    solid();
  }
  menuButton.onclick = () => menu(!nav.classList.contains('open'));
  document.addEventListener('click', e => { if (!e.target.closest('#menu') && nav.classList.contains('open')) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); menuButton.focus(); } });
  addEventListener('scroll', solid, {passive:true});
  addEventListener('resize', () => menu(false));
  solid();
})();
