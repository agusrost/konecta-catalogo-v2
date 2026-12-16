// Puente entre la app (escrita para la base de datos de Claude) y la API de este sitio.
// Ofrece la misma forma: claude.use("db") con collection()/doc(), onSnapshot, add, set y update.
(() => {
  const cache = new Map();            // colección -> Map(id -> datos)
  const subsC = {}, subsD = {};
  let cursor = 0;
  const clone = o => JSON.parse(JSON.stringify(o));

  async function api(path, body) {
    let r;
    try {
      r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    } catch (e) { throw { code: "network", retryable: true, message: "Sin conexión" }; }
    if (r.status === 401) { location.href = "/login"; throw { code: "unauthorized" }; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: j.code || "http_" + r.status, message: j.message || "Error del servidor" };
    return j;
  }
  function apply(docs) {
    const t = new Set();
    for (const x of docs || []) {
      if (!cache.has(x.c)) cache.set(x.c, new Map());
      cache.get(x.c).set(x.id, x.d);
      t.add(x.c); t.add(x.c + "/" + x.id);
      if (x.u > cursor) cursor = x.u;
    }
    return t;
  }
  const snapC = n => ({ docs: [...(cache.get(n) || new Map())].map(([id, d]) => ({ id, data: () => clone(d) })) });
  const snapD = path => {
    const i = path.indexOf("/"); const d = cache.get(path.slice(0, i))?.get(path.slice(i + 1));
    return { exists: !!d, id: path.slice(i + 1), data: () => (d ? clone(d) : undefined) };
  };
  function emit(t) {
    for (const k of t) {
      if (k.includes("/")) (subsD[k] || []).forEach(cb => { try { cb(snapD(k)); } catch (e) { console.error(e); } });
      else (subsC[k] || []).forEach(cb => { try { cb(snapC(k)); } catch (e) { console.error(e); } });
    }
  }
  const ready = (async () => { const r = await api("/api/all"); apply(r.docs); cursor = Math.max(cursor, r.seq || 0); })();

  let polling = false;
  async function poll() {
    if (polling) return; polling = true;
    try { const r = await api("/api/changes?since=" + cursor); emit(apply(r.docs)); } catch (e) {}
    polling = false;
    setTimeout(poll, document.hidden ? 20000 : 4000);
  }
  ready.then(() => setTimeout(poll, 4000));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

  async function write(op, c, id, data) {
    const r = await api("/api/write", { op, c, id, data });
    emit(apply(r.docs));
    return r.id;
  }
  const db = {
    collection(n) {
      return {
        onSnapshot(cb, err) { (subsC[n] = subsC[n] || []).push(cb); ready.then(() => cb(snapC(n)), e => err && err(e)); return () => {}; },
        async add(d) { return { id: await write("add", n, null, d) }; },
        doc(id) { return db.doc(n + "/" + id); }
      };
    },
    doc(path) {
      const i = path.indexOf("/"); const n = path.slice(0, i), id = path.slice(i + 1);
      return {
        onSnapshot(cb, err) { (subsD[path] = subsD[path] || []).push(cb); ready.then(() => cb(snapD(path)), e => err && err(e)); return () => {}; },
        async get() { await ready; return snapD(path); },
        async set(d) { await write("set", n, id, d); },
        async update(d) { await write("update", n, id, d); }
      };
    }
  };
  const downloads = {
    async save({ filename, data }) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
      a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
  };
  window.claude = { use: async k => (k === "db" ? db : k === "downloads" ? downloads : null) };
})();
