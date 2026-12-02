/* Pengganti google.script.run untuk PWA: meneruskan panggilan ke Apps Script Web App lewat fetch. */
(function () {
  var RE = /^https:\/\/script\.google\.com\/(a\/[^\/]+\/)?macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  function cfg() {
    var url = '', key = '';
    try { url = localStorage.getItem('crm_api_url') || ''; key = localStorage.getItem('crm_api_key') || ''; } catch (e) {}
    url = url || (window.CRM_CONFIG && window.CRM_CONFIG.apiUrl) || '';
    key = key || (window.CRM_CONFIG && window.CRM_CONFIG.apiKey) || '';
    return { url: url, key: key };
  }
  /** Simpan alamat server toko; bila berbeda dari sebelumnya, hapus cache & sesi toko lama. */
  window.crmSetServer = function (url) {
    try {
      var prev = localStorage.getItem('crm_api_url') || '';
      if (prev !== url) {
        Object.keys(localStorage).forEach(function (k) { if (k.indexOf('crmC_') === 0 || k === 'crmLI' || k === 'crmAuth' || k === 'crm_api_key') localStorage.removeItem(k); });
      }
      localStorage.setItem('crm_api_url', url);
    } catch (e) {}
  };
  window.crmGetUrl = function () { return cfg().url; };
  window.crmValidUrl = function (u) { return RE.test(String(u || '')); };
  // Tautan dari Store Leader: https://.../?s=<alamat server> -> otomatis terhubung
  try {
    var qs = new URLSearchParams(location.search), sv = qs.get('s');
    if (sv && RE.test(sv)) { window.crmSetServer(sv); history.replaceState(null, '', location.pathname + location.hash); }
  } catch (e) {}
  function setup(msg) {
    var u = prompt((msg ? msg + '\n\n' : '') + 'Tempel URL Web App Apps Script (berakhiran /exec):', cfg().url || '');
    if (!u) return false;
    var k = prompt('Kunci akses (PWA_KEY). Kosongkan jika tidak dipakai:', cfg().key || '') || '';
    try { localStorage.setItem('crm_api_url', u.trim()); localStorage.setItem('crm_api_key', k.trim()); } catch (e) {}
    return true;
  }
  window.crmSetup = function () { if (setup()) location.reload(); };
  function call(fn, args, ok, fail, retried) {
    var c = cfg();
    if (!/^https:/.test(c.url)) { if (window.crmShowServer) window.crmShowServer(); fail && fail(new Error('Alamat server belum diatur.')); return; }
    // Batas waktu 25 dtk (supaya tidak menggantung selamanya) + coba ulang otomatis 2x untuk panggilan baca/login (aman diulang)
    var safe = /^(get|login|loginInfo|admin(Get|List|Banding)|list|cari|unduh)/.test(String((args && args[0]) || ''));
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : 0;
    var again = function (e) {
      if (safe && (retried === true ? 2 : (retried || 0)) < 2 && /Failed to fetch|NetworkError|Load failed|abort/i.test((e && e.message) || String(e))) { setTimeout(function () { call(fn, args, ok, fail, (retried === true ? 2 : (retried || 0)) + 1); }, 800); return true; }
      return false;
    };
    fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args, key: c.key }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(tm); return r.text(); })
      .then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { throw new Error('Respons server tidak valid. Pastikan Web App di-deploy: Execute as "Me", akses "Anyone".'); }
        if (!j.ok && !retried && /Kunci akses/.test(j.error || '')) {      // kunci salah/kosong: tanyakan lalu coba lagi
          var k = prompt('Kunci akses (PWA_KEY) salah atau belum diisi.\nMasukkan kunci yang sama dengan Script property PWA_KEY:', '');
          if (k) { try { localStorage.setItem('crm_api_key', k.trim()); } catch (e) {} window.CRM_CONFIG = window.CRM_CONFIG || {}; window.CRM_CONFIG.apiKey = k.trim(); return call(fn, args, ok, fail, true); }
        }
        if (!j.ok) throw new Error(j.error || 'Server error');
        ok && ok(j.data);
      })
      .catch(function (e) {
        clearTimeout(tm);
        if (again(e)) return;
        var m = (e && e.message) || String(e);
        if (/abort/i.test(m)) m = 'Server terlalu lama merespons. Periksa sinyal lalu coba lagi.';
        else if (/Failed to fetch|NetworkError|Load failed/i.test(m)) m = navigator.onLine ? 'Tidak dapat terhubung ke server. Periksa sinyal internet lalu coba lagi.' : 'Tidak ada koneksi internet.';
        fail && fail(new Error(m));
      });
  }
  function make(ok, fail) {
    return new Proxy({}, { get: function (_, name) {
      if (name === 'withSuccessHandler') return function (f) { return make(f, fail); };
      if (name === 'withFailureHandler') return function (f) { return make(ok, f); };
      return function () { call(String(name), Array.prototype.slice.call(arguments), ok, fail); };
    } });
  }
  window.google = { script: { run: make(null, null) } };
})();
