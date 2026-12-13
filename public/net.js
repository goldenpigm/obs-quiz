(() => {
  const PING_MS = 1500, STALE_MS = 5000;
  const isFixture = (id) => /^fx\d+_testimg$/.test(id);
  const thumb = (id) => (isFixture(id) ? `/fx/${id}.svg` : `https://drive.google.com/thumbnail?id=${id}&sz=w1200`);

  function convert(m) {
    const at = Date.now();
    m.at = at;
    if (m.screen === 'game') {
      m.deadline = at + (m.deadlineIn || 0);
      m.countAt = at + (m.countIn || 0);
      (m.teams || []).forEach((t) => { t.coolUntil = at + (t.coolIn || 0); });
      m.img = m.imgId ? thumb(m.imgId) : undefined;
    }
    return m;
  }

  function open({ room, role, dev = '' }) {
    const c = { up: false, onmessage: null, onstatus: null, postMessage, close };
    let ws = null, closed = false, tries = 0, lastRx = 0, ever = false, timer = 0;
    const emit = (data) => c.onmessage && c.onmessage({ data });
    const setUp = (up) => { if (c.up !== up) { c.up = up; c.onstatus && c.onstatus(up); } };

    function connect() {
      if (closed) return;
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${room}?role=${role}&dev=${encodeURIComponent(dev)}`;
      let opened = false;
      ws = new WebSocket(url);
      ws.onopen = () => { opened = ever = true; tries = 0; lastRx = Date.now(); setUp(true); };
      ws.onmessage = (e) => {
        lastRx = Date.now();
        if (e.data === 'pong') return;
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'roomfull') closed = true;
        emit(m.t === 'state' ? convert(m) : m);
      };
      ws.onclose = async () => {
        setUp(false);
        if (closed) return;
        if (!opened) await probe();
        if (closed) return;
        timer = setTimeout(connect, Math.min(5000, 800 + tries++ * 700));
      };
      ws.onerror = () => {};
    }
    async function probe() {
      try {
        const r = await fetch(`/api/rooms/${room}`, { cache: 'no-store' });
        if (r.status === 404) { closed = true; emit({ t: 'cmd', cmd: 'closeRoom' }); return; }
        if (role === 'admin') {
          const s = await (await fetch('/api/session', { cache: 'no-store' })).json();
          if (!s.ok) { closed = true; emit({ t: 'auth' }); }
        }
      } catch { }
    }
    function postMessage(m) {
      if (m.t === 'hello' || m.t === 'ping') return false;
      if (!ws || ws.readyState !== 1) return false;
      ws.send(JSON.stringify(m));
      return true;
    }
    function close() { closed = true; clearTimeout(timer); clearInterval(ping); try { ws && ws.close(); } catch {} }
    const ping = setInterval(() => {
      if (!ws || ws.readyState !== 1) return;
      if (Date.now() - lastRx > STALE_MS) { try { ws.close(); } catch {} return; }
      ws.send('ping');
    }, PING_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && ws && ws.readyState === 1 && Date.now() - lastRx > STALE_MS) try { ws.close(); } catch {} });
    connect();
    return c;
  }

  window.Net = { open, thumb };
})();
