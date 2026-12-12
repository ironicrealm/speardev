'use strict';
// Fills each page from the bot's live data. Opened without the bot behind it, pages say so quietly.
(() => {
  const page = document.body.dataset.page;
  const {esc, date, ago, plural, color} = Spear;
  const empty = (box, text) => { box.innerHTML = `<p class="quiet">${esc(text)}</p>`; };
  const remainsText = {Recovered:'Recovered', MIA:'Missing in action', Wreck:'Wreck in the field'};

  // a fallen character, as a plate on the wall
  function plate(f) {
    const squad = f.squadron ? `<span class="tag" style="--unit:${color(f.squadron)}">${esc(f.squadron)}</span>` : '';
    const where = [f.map, f.cause].filter(Boolean).map(esc).join(' / ');
    const remains = f.remains ? `<span class="remains ${f.remains.toLowerCase()}">${remainsText[f.remains] || ''}</span>` : '<span class="remains">KIA</span>';
    return `<article class="plate" style="--unit:${f.squadron ? color(f.squadron) : 'var(--line)'}">
      <h3>${esc(f.name)}</h3>
      <p class="meta">${squad}<span>${date(f.at)}</span></p>
      ${where ? `<p class="where">${where}</p>` : ''}
      ${remains}
    </article>`;
  }

  const pages = {
    // the home page: the three most recent of the fallen
    async home() {
      const list = $('#recent');
      const data = await Spear.get('/api/memorial');
      if (!data.fallen.length) return;
      list.innerHTML = data.fallen.slice(0, 3).map(f =>
        `<li style="--unit:${f.squadron ? color(f.squadron) : '#ffffff'}"><strong>${esc(f.name)}</strong><span>${[f.squadron, ago(f.at)].filter(Boolean).map(esc).join(' / ')}</span></li>`
      ).join('');
      list.hidden = false;
    },

    async squadrons() {
      const grid = $('#squad-grid');
      let data;
      try { data = await Spear.get('/api/squadrons'); } catch { return empty(grid, 'Squadron records are unavailable right now.'); }
      const ranked = [...data.squadrons].sort((a, b) => a.elite - b.elite || b.points - a.points);
      grid.innerHTML = ranked.map((s, i) => {
        const state = {open:'Recruiting', full:'Full', locked:'Closed', invite:'Invite only'}[s.state];
        const leaders = [s.captain && 'Captain ' + s.captain, ...s.vices.map(v => 'Vice ' + v)].filter(Boolean);
        return `<a class="squad" href="squadron.html?name=${encodeURIComponent(s.name)}" style="--unit:${s.color}">
          <span class="rank">${s.elite ? '' : String(i + 1).padStart(2, '0')}</span>
          <h2>${esc(s.name)}</h2>
          <p class="meta">${s.elite ? '' : `${s.points} pts / `}${s.members} / ${s.max} / ${state}</p>
          <p class="leaders">${leaders.length ? leaders.map(esc).join(' / ') : 'No leader yet'}</p>
          <p class="fallen-count">${plural(s.fallen, 'fallen', 'fallen')}</p>
        </a>`;
      }).join('');
    },

    async squadron() {
      const name = new URLSearchParams(location.search).get('name') || '';
      let s;
      try { s = await Spear.get('/api/squadron/' + encodeURIComponent(name)); }
      catch {
        $('#squad-name').textContent = 'Not found';
        return empty($('#roster'), 'There is no squadron by that name.');
      }
      document.title = s.name + ' / Spearhead';
      document.body.style.setProperty('--unit', s.color);
      $('#squad-head').classList.add('ready');
      $('#squad-label').textContent = s.elite ? 'Squadron / Invite only' : 'Squadron';
      $('#squad-name').textContent = s.name;
      const stats = [plural(s.members, 'member', 'members') + ' of ' + s.max, plural(s.fallen, 'fallen', 'fallen')];
      if (!s.elite) stats.unshift(s.points + ' pts this week', s.lastWeek + ' last week');
      $('#squad-stats').textContent = stats.join(' / ');

      // the living, Captain down to Recruit
      const groups = [];
      for (const member of s.roster) {
        const last = groups[groups.length - 1];
        if (last && last.rank === member.rank) last.list.push(member);
        else groups.push({rank: member.rank, list: [member]});
      }
      $('#roster').innerHTML = groups.length ? groups.map(g => `<div class="rank-group">
        <span class="label">${esc(g.rank)}</span>
        <ul>${g.list.map(m => `<li><strong>${esc(m.name)}</strong><span>${[m.callsign && '"' + m.callsign + '"', m.class].filter(Boolean).map(esc).join(' / ')}</span></li>`).join('')}</ul>
      </div>`).join('') : '<p class="quiet">Nobody serves here right now.</p>';

      $('#lost').innerHTML = s.lost.length
        ? s.lost.map(f => `<li><strong>${esc(f.name)}</strong><span>${[date(f.at), f.cause].filter(Boolean).map(esc).join(' / ')}${f.remains === 'MIA' ? ' / MIA' : ''}</span></li>`).join('')
        : '<li class="quiet">No one lost yet.</li>';
    },

    async operations() {
      const box = $('#reports');
      let data;
      try { data = await Spear.get('/api/operations'); } catch { return empty(box, 'Reports are unavailable right now.'); }
      if (!data.operations.length) return empty(box, 'No operations on record yet.');
      box.innerHTML = data.operations.map(op => {
        const length = op.ended ? Math.max(1, Math.round((op.ended - op.started) / 60)) : null;
        const facts = [date(op.started), op.map, op.deployed ? plural(op.deployed, 'deployed', 'deployed') : null, length ? length + ' min' : null].filter(Boolean);
        const lost = op.fallen.length
          ? `<p class="lost"><span class="label">${plural(op.fallen.length, 'fallen', 'fallen')}</span>${op.fallen.map(f => `<span style="--unit:${f.squadron ? color(f.squadron) : '#ffffff'}">${esc(f.name)}</span>`).join('')}</p>`
          : '<p class="lost none">Everyone came home.</p>';
        return `<article class="report${op.live ? ' live-op' : ''}">
          <div class="report-id"><span class="label">Op ${String(op.id).padStart(2, '0')}</span>${op.live ? '<span class="now">Live</span>' : ''}</div>
          <div>
            <h2>${esc(op.header || 'Operation ' + op.id)}</h2>
            <p class="meta">${facts.map(esc).join(' / ')}</p>
            ${op.message ? `<p class="brief">${esc(op.message)}</p>` : ''}
            ${lost}
          </div>
        </article>`;
      }).join('');
    },

    async memorial() {
      const wall = $('#wall');
      let data;
      try { data = await Spear.get('/api/memorial'); } catch { return empty(wall, 'The memorial is unavailable right now.'); }
      $('#fallen-count').textContent = plural(data.total, 'name', 'names');
      if (!data.fallen.length) return empty(wall, 'No names on the wall yet.');
      const squads = [...new Set(data.fallen.map(f => f.squadron).filter(Boolean))].sort();
      let chosen = null;
      const filters = $('#filters');
      const draw = () => {
        wall.innerHTML = data.fallen.filter(f => !chosen || f.squadron === chosen).map(plate).join('');
        [...filters.children].forEach(b => b.setAttribute('aria-pressed', String((b.dataset.squad || null) === chosen)));
      };
      if (squads.length > 1) {
        filters.innerHTML = `<button data-squad="">All</button>` + squads.map(s => `<button data-squad="${esc(s)}" style="--unit:${color(s)}">${esc(s)}</button>`).join('');
        filters.onclick = e => {
          const b = e.target.closest('button');
          if (b) { chosen = b.dataset.squad || null; draw(); }
        };
      }
      draw();
    },

    async news() {
      const box = $('#posts');
      let data;
      try { data = await Spear.get('/api/news'); } catch { return empty(box, 'News is unavailable right now.'); }
      if (!data.posts.length) return empty(box, 'Nothing posted yet.');
      box.innerHTML = data.posts.map(p => `<article class="post">
        <p class="meta">${date(p.at / 1000)} / ${esc(p.author)}</p>
        ${p.text ? `<div class="body">${markdown(p.text)}</div>` : ''}
        ${p.embeds.map(e => `<div class="embed">${e.title ? `<h3>${markdown(e.title, true)}</h3>` : ''}${e.text ? `<div class="body">${markdown(e.text)}</div>` : ''}${e.image ? `<img src="${esc(e.image)}" alt="" loading="lazy">` : ''}</div>`).join('')}
        ${p.images.map(src => `<img src="${esc(src)}" alt="" loading="lazy">`).join('')}
      </article>`).join('');
    },
  };

  // Discord's markdown, the common parts, made safe
  function markdown(text, inline) {
    const line = s => esc(s)
      .replace(/&lt;a?:(\w+):\d+&gt;/g, ':$1:')
      .replace(/&lt;@[!&]?\d+&gt;/g, '@member')
      .replace(/&lt;#\d+&gt;/g, '#channel')
      .replace(/&lt;t:(\d+)(:\w)?&gt;/g, (_, t) => date(Number(t)))
      .replace(/@(everyone|here)/g, '')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/__(.+?)__/g, '<u>$1</u>')
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
      .replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<em>$2</em>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    if (inline) return line(text);
    const out = [];
    let list = null;
    for (const raw of String(text).split('\n')) {
      const item = raw.match(/^\s*[-*•]\s+(.*)$/);
      if (item) { (list ??= []).push(`<li>${line(item[1])}</li>`); continue; }
      if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
      const head = raw.match(/^(#{1,3})\s+(.*)$/);
      const sub = raw.match(/^-#\s+(.*)$/);
      const quote = raw.match(/^>\s?(.*)$/);
      if (head) out.push(`<h${head[1].length + 2}>${line(head[2])}</h${head[1].length + 2}>`);
      else if (sub) out.push(`<p class="sub">${line(sub[1])}</p>`);
      else if (quote) out.push(`<blockquote>${line(quote[1])}</blockquote>`);
      else if (raw.trim()) out.push(`<p>${line(raw)}</p>`);
    }
    if (list) out.push(`<ul>${list.join('')}</ul>`);
    return out.join('');
  }

  if (pages[page]) pages[page]().catch(() => {});
})();
