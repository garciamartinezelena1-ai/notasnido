/* NIDO · conexión con Supabase
   Da a la app la misma interfaz que usaba dentro de Claude (window.claude.use)
   pero guardando todo en tu proyecto de Supabase. */
(function () {
  const CFG = window.NIDO_CONFIG || {};
  const PIX = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const configured = CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && !/TU_PROYECTO|PEGA_AQUI/.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY);
  /* La sesión se guarda en dos sitios (localStorage + IndexedDB) para que no se pierda
     y no haya que volver a entrar cada vez que se abre la app. */
  const SKEY = 'nido-auth';
  const idb = (() => {
    let dbp;
    const open = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('nido-auth', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode); const st = t.objectStore('kv'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); })).catch(() => null);
    return { get: k => tx('readonly', st => st.get(k)), set: (k, v) => tx('readwrite', st => st.put(v, k)), del: k => tx('readwrite', st => st.delete(k)) };
  })();
  const storage = {
    async getItem(k) { let v = null; try { v = localStorage.getItem(k); } catch { } if (v == null) { v = await idb.get(k); if (v != null) { try { localStorage.setItem(k, v); } catch { } } } return v ?? null; },
    async setItem(k, v) { try { localStorage.setItem(k, v); } catch { } await idb.set(k, v); },
    async removeItem(k) { try { localStorage.removeItem(k); } catch { } await idb.del(k); }
  };
  try { // conserva la sesión que ya existía con el nombre antiguo
    const ref = (CFG.SUPABASE_URL || '').split('//')[1]?.split('.')[0];
    const old = ref && localStorage.getItem('sb-' + ref + '-auth-token');
    if (old && !localStorage.getItem(SKEY)) { localStorage.setItem(SKEY, old); idb.set(SKEY, old); }
  } catch { }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { }
  const sb = configured && window.supabase ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: SKEY, storage } }) : null;
  window.NIDO_SB = sb;

  /* ---------- pantalla de acceso ---------- */
  function authScreen(msg) {
    return new Promise(resolve => {
      const box = document.createElement('div');
      box.id = 'auth';
      box.innerHTML = `<div class="au"><img src="icons/icon-192.png" alt="" width="64" height="64"><h1>NIDO</h1><p class="aus">Abrir, apuntar, guardar y seguir con tu día.</p>
        <div class="seg" id="auMode"><button type="button" class="on" data-m="in">Entrar</button><button type="button" data-m="up">Crear cuenta</button></div>
        <form id="auForm"><input id="auName" placeholder="Tu nombre" autocomplete="name" hidden><input id="auEmail" type="email" placeholder="Email" autocomplete="email" required><input id="auPass" type="password" placeholder="Contraseña (mín. 6)" autocomplete="current-password" minlength="6" required><button class="btn or" id="auGo">Entrar</button></form>
        <p class="aum" id="auMsg">${esc(msg || '')}</p></div>`;
      document.body.append(box);
      let mode = 'in';
      box.querySelector('#auMode').onclick = e => {
        const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m;
        box.querySelectorAll('#auMode button').forEach(x => x.classList.toggle('on', x === b));
        box.querySelector('#auName').hidden = mode !== 'up';
        box.querySelector('#auGo').textContent = mode === 'up' ? 'Crear cuenta' : 'Entrar';
        box.querySelector('#auPass').autocomplete = mode === 'up' ? 'new-password' : 'current-password';
      };
      box.querySelector('#auForm').onsubmit = async e => {
        e.preventDefault();
        const email = box.querySelector('#auEmail').value.trim().toLowerCase(), password = box.querySelector('#auPass').value, name = box.querySelector('#auName').value.trim();
        const m = box.querySelector('#auMsg'), go = box.querySelector('#auGo');
        go.disabled = true; m.textContent = mode === 'up' ? 'Creando tu cuenta…' : 'Entrando…';
        try {
          if (mode === 'up') {
            const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
            if (error) throw error;
            if (!data.session) { m.textContent = 'Te hemos enviado un email para confirmar la cuenta. Ábrelo y después entra aquí.'; go.disabled = false; return; }
            box.remove(); resolve(data.session.user);
          } else {
            const { data, error } = await sb.auth.signInWithPassword({ email, password });
            if (error) throw error;
            box.remove(); resolve(data.session.user);
          }
        } catch (err) {
          const t = String(err && err.message || '');
          m.textContent = /Invalid login/i.test(t) ? 'Email o contraseña incorrectos.' : /already registered/i.test(t) ? 'Ese email ya tiene cuenta. Pulsa «Entrar».' : /confirm/i.test(t) ? 'Confirma tu email antes de entrar (revisa tu correo).' : /fetch|network/i.test(t) ? 'Sin conexión. Inténtalo de nuevo.' : 'No se pudo: ' + t;
          go.disabled = false;
        }
      };
    });
  }

  /* ---------- base de datos con la forma que espera la app ---------- */
  function makeDb(uid) {
    const KEY = 'nido_cache_' + uid;
    let rows = {}; // col -> id -> data
    let loaded = false;
    const subs = {}; // col -> Set(fn)
    try { rows = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { rows = {}; }
    let saveT;
    const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { } }, 400); };
    const docSnap = (id, d) => ({ id, exists: !!d, data: () => d ? JSON.parse(JSON.stringify(d)) : undefined, metadata: { fromCache: !loaded, hasPendingWrites: false } });
    const emit = col => {
      const fns = subs[col]; if (!fns) return;
      const m = rows[col] || {};
      for (const fn of fns) {
        if (col === '_app') fn(docSnap('app', m.app));
        else { const docs = Object.keys(m).map(id => docSnap(id, m[id])); fn({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: !loaded, hasPendingWrites: false } }); }
      }
    };
    const setRow = (col, id, d) => { (rows[col] = rows[col] || {}); if (d == null) delete rows[col][id]; else rows[col][id] = d; persist(); emit(col); };
    const errCode = e => { const t = String(e && (e.message || e.code) || ''); return /fetch|network|Failed|timeout|offline/i.test(t) || !navigator.onLine ? 'unavailable' : /quota|limit|too large/i.test(t) ? 'quota_exceeded' : 'invalid_argument'; };
    const fail = e => { const err = new Error(e && e.message || 'error'); err.code = errCode(e); throw err; };

    async function loadAll() {
      const all = {}; let from = 0;
      for (; ;) {
        const { data, error } = await sb.from('nido_items').select('col,id,data').eq('user_id', uid).range(from, from + 999);
        if (error) throw error;
        for (const r of data) (all[r.col] = all[r.col] || {})[r.id] = r.data;
        if (data.length < 1000) break; from += 1000;
      }
      rows = all; loaded = true; persist();
      Object.keys(subs).forEach(emit);
    }
    (async function start() {
      try { await loadAll(); }
      catch (e) { setTimeout(start, navigator.onLine ? 5000 : 15000); return; }
      sb.channel('items-' + uid)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'nido_items', filter: 'user_id=eq.' + uid }, p => {
          const r = p.eventType === 'DELETE' ? p.old : p.new; if (!r || !r.col) return;
          setRow(r.col, r.id, p.eventType === 'DELETE' ? null : r.data);
        })
        .subscribe();
    })();
    addEventListener('online', () => { loadAll().catch(() => { }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && loaded) loadAll().catch(() => { }); });

    const ref = (col, id) => ({
      id,
      async set(b) { const { error } = await sb.from('nido_items').upsert({ user_id: uid, col, id, data: b, updated_at: new Date().toISOString() }, { onConflict: 'user_id,col,id' }); if (error) fail(error); setRow(col, id, b); },
      async delete() { const { error } = await sb.from('nido_items').delete().match({ user_id: uid, col, id }); if (error) fail(error); setRow(col, id, null); },
      onSnapshot(fn) { (subs[col] = subs[col] || new Set()).add(fn); setTimeout(() => emit(col), 0); return () => subs[col].delete(fn); },
      collection: c => coll(c)
    });
    const coll = col => ({ doc: id => ref(col, id), onSnapshot(fn) { (subs[col] = subs[col] || new Set()).add(fn); setTimeout(() => emit(col), 0); return () => subs[col].delete(fn); } });
    return {
      doc(path) { if (/\/app$/.test(path)) { const r = ref('_app', 'app'); r.collection = c => coll(c); return r; } throw new TypeError('ruta no soportada: ' + path); },
      collection(path) { return coll(path.split('/').pop()); }
    };
  }

  /* ---------- fotos ---------- */
  const signed = {}; let pending = new Set(), signT;
  async function signBatch() {
    const ids = [...pending]; pending = new Set(); if (!ids.length) return;
    try {
      const { data } = await sb.storage.from('nido-photos').createSignedUrls(ids, 60 * 60 * 24 * 7);
      (data || []).forEach(d => { if (d.signedUrl) signed[d.path] = d.signedUrl; });
    } catch { }
    hydrate();
  }
  function want(id) { if (!signed[id]) { pending.add(id); clearTimeout(signT); signT = setTimeout(signBatch, 30); } }
  function hydrate(root = document) {
    root.querySelectorAll('img').forEach(img => {
      const src = img.getAttribute('src') || '';
      let id = null;
      if (src.startsWith(PIX + '#')) id = decodeURIComponent(src.slice(PIX.length + 1));
      else { const m = src.match(/\/object\/sign\/nido-photos\/([^?]+)/); if (m) id = decodeURIComponent(m[1]); }
      if (!id) return;
      if (signed[id]) { if (src !== signed[id]) img.setAttribute('src', signed[id]); } else want(id);
    });
  }
  new MutationObserver(() => { clearTimeout(hydrate.t); hydrate.t = setTimeout(() => hydrate(), 20); }).observe(document.documentElement, { childList: true, subtree: true });
  window.NIDO_IMG = { url(id) { if (signed[id]) return signed[id]; want(id); return PIX + '#' + encodeURIComponent(id); }, hydrate };

  function makeAssets(uid) {
    return {
      async upload(blob) {
        const ext = (blob.type || '').includes('png') ? 'png' : (blob.type || '').includes('webp') ? 'webp' : 'jpg';
        const path = `${uid}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await sb.storage.from('nido-photos').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
        if (error) { const e = new Error(error.message); e.code = /size|quota/i.test(error.message) ? 'quota_exceeded' : 'unavailable'; throw e; }
        return { id: path, url: '', sizeBytes: blob.size, contentType: blob.type };
      },
      async delete(id) { if (String(id).startsWith(uid + '/')) await sb.storage.from('nido-photos').remove([id]); }
    };
  }
  const downloads = {
    async save({ filename, data }) {
      const b = data instanceof Blob ? data : new Blob([data], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; document.body.append(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  };

  /* ---------- notas compartidas ---------- */
  function makeShare(uid, owner) {
    let people = {};
    const loadPeople = async () => { try { const { data } = await sb.rpc('nido_share_people'); (data || []).forEach(p => people[p.id] = p); } catch { } return people; };
    const api = {
      people: () => people,
      async forNote(noteId) {
        const { data, error } = await sb.from('nido_note_shares').select('recipient_id,created_at,seen_at').eq('owner_id', owner).eq('note_id', noteId);
        if (error) throw error; await loadPeople(); return data || [];
      },
      async add(noteId, email) {
        const { data, error } = await sb.rpc('nido_find_profile', { p_email: email });
        if (error) throw new Error('No se pudo buscar.');
        const p = (data || [])[0]; if (!p) throw new Error('No hay ninguna cuenta de NIDO con ese email. Pídele que se registre primero.');
        const r = await sb.from('nido_note_shares').upsert({ owner_id: owner, note_id: noteId, recipient_id: p.id }, { onConflict: 'owner_id,note_id,recipient_id' });
        if (r.error) throw new Error('No se pudo compartir. Comprueba que la nota se ha guardado.');
        people[p.id] = p; return p;
      },
      async remove(noteId, recipientId) { await sb.from('nido_note_shares').delete().match({ owner_id: owner, note_id: noteId, recipient_id: recipientId }); },
      async incoming() {
        const [{ data: sh }, { data: notes }] = await Promise.all([
          sb.from('nido_note_shares').select('owner_id,note_id,created_at,seen_at').eq('recipient_id', uid),
          sb.from('nido_items').select('user_id,id,data,updated_at').eq('col', 'notes').neq('user_id', owner)]);
        await loadPeople();
        const byKey = {}; (notes || []).forEach(n => byKey[n.user_id + '/' + n.id] = n);
        return (sh || []).map(s => { const n = byKey[s.owner_id + '/' + s.note_id]; return n && !n.data.deleted ? { ...n.data, id: s.note_id, owner: s.owner_id, from: (people[s.owner_id] || {}).name || 'Alguien', sharedAt: s.created_at, seen: !!s.seen_at } : null; }).filter(Boolean);
      },
      async markSeen() { await sb.from('nido_note_shares').update({ seen_at: new Date().toISOString() }).eq('recipient_id', uid).is('seen_at', null); },
      async leave(owner, noteId) { await sb.from('nido_note_shares').delete().match({ owner_id: owner, note_id: noteId, recipient_id: uid }); },
      onIncoming(fn) {
        sb.channel('shares-' + uid).on('postgres_changes', { event: '*', schema: 'public', table: 'nido_note_shares', filter: 'recipient_id=eq.' + uid }, () => fn()).subscribe();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); });
      }
    };
    return api;
  }

  /* ---------- Freelance: datos privados de cada persona (tabla nido_private) ---------- */
  function makePriv(uid) {
    const KEY = 'nido_priv_' + uid, PEND = 'nido_priv_pend_' + uid;
    const rd = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
    const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
    let rows = rd(KEY), pend = rd(PEND), busy = false;
    async function flush() {
      if (busy) return; busy = true;
      try {
        for (const id of Object.keys(pend)) {
          const d = pend[id];
          const r = d === null ? await sb.from('nido_private').delete().match({ user_id: uid, id })
            : await sb.from('nido_private').upsert({ user_id: uid, id, data: d, updated_at: new Date().toISOString() }, { onConflict: 'user_id,id' });
          if (r.error) throw r.error;
          if (pend[id] === d) { delete pend[id]; wr(PEND, pend); }
        }
      } catch { setTimeout(flush, 8000); } finally { busy = false; }
    }
    addEventListener('online', flush);
    return {
      cached: () => ({ ...rows }),
      pending: () => Object.keys(pend).length,
      async load() {
        const { data, error } = await sb.from('nido_private').select('id,data').eq('user_id', uid);
        if (error) throw error;
        const m = {}; for (const r of data) m[r.id] = r.data;
        for (const id of Object.keys(pend)) { if (pend[id] === null) delete m[id]; else m[id] = pend[id]; }
        rows = m; wr(KEY, rows); return { ...rows };
      },
      put(id, d) { rows[id] = d; pend[id] = d; wr(KEY, rows); wr(PEND, pend); flush(); },
      del(id) { delete rows[id]; pend[id] = null; wr(KEY, rows); wr(PEND, pend); flush(); }
    };
  }

  /* ---------- arranque ---------- */
  let ready;
  window.claude = {
    use(name) {
      if (!ready) ready = (async () => {
        if (!sb) { document.body.insertAdjacentHTML('beforeend', `<div id="auth"><div class="au"><h1>NIDO</h1><p class="aus">Falta conectar Supabase: abre <b>config.js</b> y pega la URL y la clave anon de tu proyecto (ver README).</p></div></div>`); return null; }
        let { data: { session } } = await sb.auth.getSession();
        const user = session ? session.user : await authScreen();
        sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
        const uid = user.id;
        // ¿Pertenece a un NIDO compartido? Entonces usa los datos de ese espacio.
        let owner = uid;
        try {
          const { data: mem, error } = await sb.from('nido_members').select('owner_id').eq('member_id', uid).maybeSingle();
          if (error) throw error;
          owner = mem ? mem.owner_id : uid; try { localStorage.setItem('nido_space_' + uid, owner); } catch { }
        } catch { try { owner = localStorage.getItem('nido_space_' + uid) || uid; } catch { } }
        window.NIDO_SPACE = {
          isOwner: owner === uid,
          async people() { const { data } = await sb.rpc('nido_space_people'); return data || []; },
          async invite(email) {
            const { data, error } = await sb.rpc('nido_find_profile', { p_email: email });
            if (error) throw new Error('No se pudo buscar.');
            const p = (data || [])[0]; if (!p) throw new Error('No hay ninguna cuenta de NIDO con ese email. Pídele que la cree primero.');
            const r = await sb.from('nido_members').insert({ owner_id: uid, member_id: p.id });
            if (r.error) throw new Error(/duplicate|unique/i.test(r.error.message) ? 'Esa persona ya está en un NIDO compartido.' : 'No se pudo añadir.');
            return p;
          },
          async remove(memberId) { await sb.from('nido_members').delete().match({ owner_id: uid, member_id: memberId }); },
          async leave() { await sb.from('nido_members').delete().match({ owner_id: owner, member_id: uid }); try { localStorage.removeItem('nido_space_' + uid); } catch { } location.reload(); }
        };
        sb.channel('members-' + uid).on('postgres_changes', { event: '*', schema: 'public', table: 'nido_members', filter: 'member_id=eq.' + uid }, () => setTimeout(() => location.reload(), 400)).subscribe();
        const name = (user.user_metadata && user.user_metadata.name) || (user.email || '').split('@')[0];
        window.NIDO_AUTH = { email: user.email, name, signOut: async () => { try { localStorage.removeItem('nido_cache_' + owner); } catch { } await sb.auth.signOut(); location.reload(); } };
        window.NIDO_SHARE = makeShare(uid, owner);
        window.NIDO_PRIV = makePriv(uid);
        return { db: makeDb(owner), user: { id: async () => owner, isOwner: async () => owner === uid }, assets: makeAssets(owner), downloads };
      })();
      return ready.then(c => c ? c[name] ?? null : null);
    }
  };

  if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
})();
