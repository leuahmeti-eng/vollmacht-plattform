// Vollmacht mit Leo – Web-App (Vertriebler, Teams, Betreiber)
(function () {
  'use strict';
  var C = window.CONFIG;
  var sb = window.sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  var el = document.getElementById('inhalt');
  var nav = document.getElementById('nav');
  var konto = null, sitzung = null, einst = null, vollmachtCache = [];

  var ZUSATZ = {
    zaehler_strom: 'Zählernummer Strom', zaehler_gas: 'Zählernummer Gas', malo_id: 'Marktlokations-ID',
    geburtsdatum: 'Geburtsdatum', kundennummer: 'Kundennummer beim Versorger', vertragskonto: 'Vertragskonto',
  };
  var PLAN_NAME = { test: 'Testphase', einzel: 'Einzel', team5: 'Team S (bis 5)', team15: 'Team L (bis 15)' };

  // ---------- Helfer ----------
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function datum(iso, mitZeit) {
    if (!iso) return '–';
    var o = { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' };
    if (mitZeit) { o.hour = '2-digit'; o.minute = '2-digit'; }
    return new Intl.DateTimeFormat('de-DE', o).format(new Date(iso));
  }
  function euro(n) { return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(n); }
  function tageBis(iso) { return Math.ceil((new Date(iso) - Date.now()) / 864e5); }
  function fehlerText(e) {
    var m = (e && (e.message || e.fehler || e.error_description)) || String(e || 'Unbekannter Fehler');
    var map = {
      'Invalid login credentials': 'E-Mail-Adresse oder Passwort ist falsch.',
      'User already registered': 'Für diese E-Mail-Adresse gibt es bereits ein Konto.',
      'Email not confirmed': 'Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse (Link in der Bestätigungsmail).',
      'Database error saving new user': 'Die Registrierung ist fehlgeschlagen. Bitte Angaben und ggf. Einladungslink prüfen.',
      'Password should be at least 6 characters.': 'Das Passwort ist zu kurz.',
      'Failed to fetch': 'Keine Verbindung zum Server. Bitte Internet prüfen.',
    };
    if (/profile_link_name_eindeutig/.test(m)) return 'Dieser Link-Name ist schon vergeben. Bitte einen anderen wählen.';
    if (/profile_link_name_check/.test(m)) return 'Link-Name: nur Kleinbuchstaben, Zahlen und Bindestriche (3–40 Zeichen), keine reservierten Wörter.';
    if (/farbe_.*_check/.test(m)) return 'Bitte eine gültige Farbe wählen.';
    return map[m] || m;
  }
  function telefonWa(tel) {
    var n = String(tel || '').replace(/[^\d+]/g, '');
    if (n.indexOf('+') === 0) n = n.slice(1); else if (n.indexOf('00') === 0) n = n.slice(2); else if (n.indexOf('0') === 0) n = '49' + n.slice(1);
    return n;
  }
  function signLink(code) { var n = konto && konto.profil && konto.profil.link_name; return n ? C.APP_URL + n + '/' + code : C.APP_URL + '?k=' + code; }
  function kopieren(text, knopf) {
    function ok() { if (knopf) { var t = knopf.textContent; knopf.textContent = 'Kopiert ✓'; setTimeout(function () { knopf.textContent = t; }, 1500); } }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(ok, alt); else alt();
    function alt() { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (x) { /* */ } t.remove(); }
  }
  function bytesAusHex(h) {
    if (typeof h !== 'string') return new Uint8Array(0);
    h = h.replace(/^\\x/, '');
    var b = new Uint8Array(h.length / 2);
    for (var i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16);
    return b;
  }
  function herunterladen(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function dateiname(t) { return String(t || 'Kunde').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Kunde'; }

  function modal(html, breit) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="karte"' + (breit ? ' style="max-width:860px"' : '') + '>' + html + '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
    $$('[data-zu]', m).forEach(function (b) { b.onclick = function () { m.remove(); }; });
    return m;
  }
  function frage(titel, text, jaText, gefaehrlich) {
    return new Promise(function (resolve) {
      var m = modal('<h2>' + esc(titel) + '</h2><p style="line-height:1.5">' + text + '</p><div class="reihe" style="justify-content:flex-end;margin-top:16px">' +
        '<button class="knopf zwei" data-nein>Abbrechen</button><button class="knopf' + (gefaehrlich ? ' rot' : '') + '" data-ja>' + esc(jaText) + '</button></div>');
      $('[data-nein]', m).onclick = function () { m.remove(); resolve(false); };
      $('[data-ja]', m).onclick = function () { m.remove(); resolve(true); };
    });
  }
  function rechtZeigen(dok) {
    var r = window.RECHT[dok]; if (!r) return;
    modal('<div class="recht">' + r.html + '</div><div class="reihe" style="justify-content:flex-end"><button class="knopf" data-zu>Schließen</button></div>', true);
  }
  window.rechtZeigen = rechtZeigen;

  // ---------- Daten ----------
  async function einstellungenLaden() {
    if (einst) return einst;
    var r = await sb.from('einstellungen').select('schluessel, wert');
    einst = {}; (r.data || []).forEach(function (e) { einst[e.schluessel] = e.wert; });
    return einst;
  }
  async function kontoLaden() {
    var r = await sb.rpc('mein_konto');
    if (r.error) throw r.error;
    konto = r.data;
    return konto;
  }

  // ---------- Navigation ----------
  function navZeichnen() {
    var h = location.hash || '#/';
    var links;
    if (sitzung && konto) {
      links = [['#/app', 'Vollmachten']];
      if (konto.profil.rolle === 'leiter') links.push(['#/team', 'Team']);
      links.push(['#/einstellungen', 'Einstellungen'], ['#/konto', 'Konto']);
      if (konto.profil.ist_betreiber) links.push(['#/betreiber', 'Betreiber']);
    } else {
      links = [['#/', 'Start'], ['#/preise', 'Preise'], ['#/anmelden', 'Anmelden'], ['#/registrieren', 'Kostenlos testen']];
    }
    nav.innerHTML = links.map(function (l) { return '<a href="' + l[0] + '"' + (h.indexOf(l[0]) === 0 && (l[0] !== '#/' || h === '#/') ? ' class="aktiv"' : '') + '>' + esc(l[1]) + '</a>'; }).join('');
    $('#markeLink').href = sitzung ? '#/app' : '#/';
  }
  $('#menueKnopf').onclick = function () { nav.classList.toggle('offen'); };
  nav.addEventListener('click', function () { nav.classList.remove('offen'); });

  async function route() {
    var code = new URLSearchParams(location.search).get('k'), linkName = null;
    // Pfad-Links: …/firmenname/CODE oder …/CODE
    var teilePfad = location.pathname.slice(new URL(C.APP_URL).pathname.length).split('/').filter(Boolean);
    if (!code && teilePfad.length === 2 && /^[A-Za-z0-9]{10}$/.test(teilePfad[1])) { linkName = teilePfad[0].toLowerCase(); code = teilePfad[1]; }
    else if (!code && teilePfad.length === 1 && /^[A-Za-z0-9]{10}$/.test(teilePfad[0])) code = teilePfad[0];
    if (code) {
      $('#leiste').style.display = 'none'; $('#chatKnopf').style.display = 'none'; $('#testband').style.display = '';
      $('#fuss').style.display = 'none';
      if (window.zeigeUnterschrift) return window.zeigeUnterschrift(code, el, linkName);
      el.innerHTML = '<div class="karte">Die Seite konnte nicht geladen werden.</div>'; return;
    }
    var h = (location.hash || '#/').replace(/^#/, '');
    var teile = h.split('?'), pfad = teile[0], q = new URLSearchParams(teile[1] || '');
    window.scrollTo(0, 0);
    var oeffentlich = { '/': start, '/preise': preiseSeite, '/anmelden': anmelden, '/registrieren': registrieren, '/passwort': passwortVergessen, '/neues-passwort': neuesPasswort };
    if (pfad.indexOf('/recht/') === 0) { navZeichnen(); return rechtSeite(pfad.slice(7)); }
    if (oeffentlich[pfad]) {
      if (sitzung && ['/', '/anmelden', '/registrieren'].indexOf(pfad) >= 0 && !q.get('einladung')) { location.hash = '#/app'; return; }
      navZeichnen(); return oeffentlich[pfad](q);
    }
    if (!sitzung) { location.hash = '#/anmelden'; return; }
    try { await kontoLaden(); } catch (e) { el.innerHTML = '<div class="karte fehler">' + esc(fehlerText(e)) + '</div>'; return; }
    if (!konto) { el.innerHTML = '<div class="karte">Kein Profil gefunden. <a href="#" id="raus">Abmelden</a></div>'; $('#raus').onclick = abmelden; return; }
    navZeichnen();
    var seiten = { '/app': dashboard, '/team': team, '/einstellungen': einstellungen, '/konto': kontoSeite, '/betreiber': betreiber };
    await (seiten[pfad] || dashboard)(q);
    zustimmungPruefen();
  }
  window.addEventListener('hashchange', route);

  function kopfHinweise() {
    var h = '';
    if (konto.org.gesperrt || konto.profil.gesperrt) {
      h += '<div class="gefahr"><b>Ihr Zugang ist gesperrt.</b> Grund: ' + esc(konto.org.sperr_grund || konto.profil.sperr_grund || '–') +
        '. Sie können keine neuen Vollmachten senden. Bitte wenden Sie sich über „Hilfe“ an den Support.</div>';
    } else if (!konto.profil.aktiv) {
      h += '<div class="gefahr">Ihr Zugang wurde vom Teamleiter deaktiviert.</div>';
    }
    var l = konto.lizenz;
    if (!l || !l.gueltig) h += '<div class="warnung"><b>Keine gültige Lizenz.</b> ' + (konto.org.ist_inhaber ? '<a href="#/konto">Jetzt verlängern</a>' : 'Bitte wenden Sie sich an Ihren Teamleiter.') + '</div>';
    else if (l.plan === 'test') h += '<div class="hinweis">🎁 Kostenlose Testphase – noch <b>' + tageBis(l.ende) + ' Tage</b>. ' + (konto.org.ist_inhaber ? '<a href="#/konto">Lizenz ansehen</a>' : '') + '</div>';
    else if (tageBis(l.gueltig_bis_inkl_verlaengerung || l.ende) <= 30) h += '<div class="warnung">Ihre Lizenz läuft in ' + tageBis(l.gueltig_bis_inkl_verlaengerung || l.ende) + ' Tagen ab. ' + (konto.org.ist_inhaber ? '<a href="#/konto">Verlängern (15 % Rabatt)</a>' : '') + '</div>';
    if (konto.org.vertragsende) h += '<div class="warnung">Vertrag endet am ' + datum(konto.org.vertragsende) + '. Danach 30 Tage Download, dann werden alle Daten gelöscht.</div>';
    return h;
  }

  // ---------- Zustimmungen (neue Versionen) ----------
  function zustimmungPruefen() {
    var f = (konto && konto.fehlende_zustimmungen) || [];
    if (!f.length || $('.modal[data-zust]')) return;
    var namen = { agb: 'AGB', avv: 'AV-Vertrag', datenschutz: 'Datenschutzhinweise' };
    var m = modal('<h2>Bitte zustimmen</h2><p>Es gibt neue Versionen folgender Dokumente:</p>' + f.map(function (d) {
      return '<label class="check"><input type="checkbox" data-d="' + d + '"><span>Ich ' + (d === 'avv' ? 'schließe den <a href="#" data-r="avv">AV-Vertrag</a> ab' : d === 'agb' ? 'akzeptiere die <a href="#" data-r="agb">AGB</a>' : 'habe die <a href="#" data-r="datenschutz">Datenschutzhinweise</a> gelesen') + ' (Version ' + esc(window.RECHT[d].version) + ').</span></label>';
    }).join('') + '<button class="knopf gross" id="zustOk">Bestätigen</button><div class="fehler" id="zustF"></div>');
    m.setAttribute('data-zust', '1');
    m.onclick = null;
    $$('[data-r]', m).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); rechtZeigen(a.getAttribute('data-r')); }; });
    $('#zustOk', m).onclick = async function () {
      var boxen = $$('[data-d]', m);
      if (boxen.some(function (b) { return !b.checked; })) { $('#zustF', m).textContent = 'Bitte allen Punkten zustimmen.'; return; }
      for (var i = 0; i < boxen.length; i++) {
        var r = await sb.rpc('zustimmen', { p_dokument: boxen[i].getAttribute('data-d') });
        if (r.error) { $('#zustF', m).textContent = fehlerText(r.error); return; }
      }
      m.remove(); route();
    };
  }

  // =====================================================================
  // Öffentliche Seiten
  // =====================================================================
  async function start() {
    await einstellungenLaden();
    el.innerHTML =
      '<section class="held"><h1>Vollmachten in 60 Sekunden – per WhatsApp unterschrieben.</h1>' +
      '<p>Kundendaten eintragen, Link schicken, der Kunde unterschreibt mit dem Finger. Du bekommst das PDF mit Signaturprotokoll sofort zurück. Gemacht für Energievertriebler.</p>' +
      '<div class="reihe"><a class="knopf amber" href="#/registrieren">14 Tage kostenlos testen</a><a class="knopf zwei" href="#/anmelden">Anmelden</a></div></section>' +
      '<div class="raster">' +
      vorteil('📲', 'Per WhatsApp, SMS oder E-Mail', 'Ein Link – der Kunde braucht keine App und kein Konto.') +
      vorteil('✍️', 'Unterschrift mit dem Finger', 'Großes Unterschriftsfeld, auch auf kleinen Handys.') +
      vorteil('📄', 'PDF mit Protokoll', 'Zeitpunkt, IP, Gerät und Prüfsumme – sauber nachweisbar.') +
      vorteil('🔔', 'Erinnern mit einem Tipp', 'Offene Vollmachten im Blick, Kunden freundlich erinnern.') +
      vorteil('👥', 'Teams bis 15 Personen', 'Teamleiter verwaltet Zugänge – Vollmachten bleiben privat.') +
      vorteil('🇪🇺', 'Server in Frankfurt', 'DSGVO-konform mit AV-Vertrag, automatische Löschfristen.') +
      '</div>' +
      '<div class="karte" style="margin-top:16px"><h2>So funktioniert es</h2><ol class="schritte">' +
      '<li>Kostenlos registrieren und deine Daten als Bevollmächtigter mit Logo hinterlegen.</li>' +
      '<li>Kundendaten eintragen – optional mit Zählernummer, MaLo-ID oder Geburtsdatum.</li>' +
      '<li>Link per WhatsApp schicken. Der Kunde prüft und unterschreibt.</li>' +
      '<li>Du bekommst das PDF – der Kunde seine Kopie. Widerruf jederzeit per Klick möglich.</li></ol></div>' +
      preiseHtml() +
      '<div class="karte" style="text-align:center"><h2>Fragen?</h2><p>Unser Hilfe-Assistent unten rechts hilft sofort – oder schreib uns über „Nachricht an den Support“.</p></div>';
  }
  function vorteil(ic, t, x) { return '<div class="karte vorteil"><div class="ic">' + ic + '</div><div><b>' + esc(t) + '</b><span class="klein">' + esc(x) + '</span></div></div>'; }
  function preiseHtml() {
    var p = (einst && einst.lizenz) || { plaene: {}, verlaengerung_rabatt: 15, test_tage: 14 };
    var pl = p.plaene || {};
    function karte(k, top, punkte) {
      var x = pl[k] || {};
      return '<div class="preis' + (top ? ' top' : '') + '">' + (top ? '<span class="badge b-ok" style="align-self:flex-start">Beliebt</span>' : '') +
        '<h3 style="margin-top:6px">' + esc(x.name || k) + '</h3><div class="betrag">' + euro(x.preis_netto || 0) + '</div>' +
        '<div class="klein">pro Jahr, netto zzgl. ' + (p.ust || 19) + ' % USt · ' + euro((x.preis_netto || 0) / 12) + '/Monat</div>' +
        '<ul>' + punkte.map(function (z) { return '<li>' + esc(z) + '</li>'; }).join('') + '</ul>' +
        '<a class="knopf" href="#/registrieren?typ=' + (k === 'einzel' ? 'einzel' : 'team&groesse=' + (k === 'team5' ? 5 : 15)) + '">Kostenlos testen</a></div>';
    }
    return '<div class="karte" id="preise"><h2>Preise – nur Jahreslizenz, kein Abo</h2>' +
      '<p class="klein">12 Monate Laufzeit, keine automatische Verlängerung. Bei Verlängerung bis 30 Tage nach Ablauf ' + (p.verlaengerung_rabatt || 15) + ' % Rabatt. Jeder Start mit ' + (p.test_tage || 14) + ' Tagen kostenloser Testphase.</p>' +
      '<div class="raster" style="margin-top:12px">' +
      karte('einzel', false, ['1 Zugang', 'Unbegrenzt Vollmachten*', 'Eigenes Logo', 'Erinnern & Widerruf']) +
      karte('team5', true, ['Bis 5 Zugänge', 'Teamleiter verwaltet Zugänge', 'Vollmachten bleiben beim Absender', 'Alles aus Einzel']) +
      karte('team15', false, ['Bis 15 Zugänge', 'Für Vertriebsteams', 'Vollmachten bleiben beim Absender', 'Alles aus Einzel']) +
      '</div><p class="klein">* faire Nutzung: bis 200 neue Vollmachten pro Person und Tag.</p></div>';
  }
  async function preiseSeite() { await einstellungenLaden(); el.innerHTML = '<h1>Preise</h1>' + preiseHtml(); }

  function rechtSeite(dok) {
    var r = window.RECHT[dok];
    el.innerHTML = r ? '<div class="karte recht">' + r.html + '</div>' : '<div class="karte">Seite nicht gefunden.</div>';
  }

  function anmelden() {
    el.innerHTML = '<div class="karte" style="max-width:440px;margin:20px auto"><h2>Anmelden</h2>' +
      '<form id="f"><label class="feld">E-Mail-Adresse</label><input type="email" id="email" autocomplete="email" required>' +
      '<label class="feld">Passwort</label><input type="password" id="pw" autocomplete="current-password" required>' +
      '<button class="knopf gross" style="margin-top:16px" type="submit">Anmelden</button><div class="fehler" id="fe"></div></form>' +
      '<p class="klein" style="margin-top:14px"><a href="#/passwort">Passwort vergessen?</a> · Noch kein Konto? <a href="#/registrieren">Kostenlos testen</a></p></div>';
    $('#f').onsubmit = async function (e) {
      e.preventDefault(); var k = $('button', this); k.disabled = true; $('#fe').textContent = '';
      var r = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#pw').value });
      k.disabled = false;
      if (r.error) { $('#fe').textContent = fehlerText(r.error); return; }
      sitzung = r.data.session; location.hash = '#/app';
    };
  }

  function passwortVergessen() {
    el.innerHTML = '<div class="karte" style="max-width:440px;margin:20px auto"><h2>Passwort zurücksetzen</h2>' +
      '<form id="f"><label class="feld">E-Mail-Adresse</label><input type="email" id="email" required>' +
      '<button class="knopf gross" style="margin-top:16px" type="submit">Link anfordern</button><div class="fehler" id="fe"></div></form></div>';
    $('#f').onsubmit = async function (e) {
      e.preventDefault();
      var r = await sb.auth.resetPasswordForEmail($('#email').value.trim(), { redirectTo: C.APP_URL + '#/neues-passwort' });
      if (r.error) { $('#fe').textContent = fehlerText(r.error); return; }
      this.outerHTML = '<p class="ok">Wenn ein Konto existiert, haben wir dir eine E-Mail mit einem Link geschickt.</p>';
    };
  }
  function neuesPasswort() {
    el.innerHTML = '<div class="karte" style="max-width:440px;margin:20px auto"><h2>Neues Passwort</h2>' +
      '<form id="f"><label class="feld">Neues Passwort (mind. 10 Zeichen)</label><input type="password" id="pw" minlength="10" autocomplete="new-password" required>' +
      '<button class="knopf gross" style="margin-top:16px" type="submit">Speichern</button><div class="fehler" id="fe"></div></form></div>';
    $('#f').onsubmit = async function (e) {
      e.preventDefault();
      var r = await sb.auth.updateUser({ password: $('#pw').value });
      if (r.error) { $('#fe').textContent = fehlerText(r.error); return; }
      location.hash = '#/app';
    };
  }

  async function registrieren(q) {
    await einstellungenLaden();
    var einladung = q.get('einladung'), info = null;
    if (einladung) {
      var r = await sb.rpc('einladung_pruefen', { p_code: einladung });
      info = r.data;
      if (!info || !info.gueltig) { el.innerHTML = '<div class="karte">Diese Einladung ist ungültig oder abgelaufen. Bitte den Teamleiter um einen neuen Link bitten.</div>'; return; }
    }
    var typ = q.get('typ') === 'team' ? 'team' : 'einzel', groesse = q.get('groesse') === '15' ? '15' : '5';
    var pl = (einst.lizenz && einst.lizenz.plaene) || {};
    el.innerHTML = '<div class="karte" style="max-width:640px;margin:10px auto">' +
      (info ? '<h2>Team beitreten</h2><div class="hinweis">Du wurdest in das Team <b>' + esc(info.team) + '</b> eingeladen.</div>'
            : '<h2>Kostenlos testen – ' + (einst.lizenz.test_tage || 14) + ' Tage</h2><p class="klein">Keine Zahlungsdaten nötig. Die Testphase endet automatisch.</p>' +
              '<label class="feld">Was möchtest du nutzen?</label><select id="typ">' +
              '<option value="einzel">' + esc((pl.einzel || {}).name || 'Einzel') + ' – ' + euro((pl.einzel || {}).preis_netto || 0) + '/Jahr</option>' +
              '<option value="team5">' + esc((pl.team5 || {}).name || 'Team S') + ' – ' + euro((pl.team5 || {}).preis_netto || 0) + '/Jahr</option>' +
              '<option value="team15">' + esc((pl.team15 || {}).name || 'Team L') + ' – ' + euro((pl.team15 || {}).preis_netto || 0) + '/Jahr</option></select>') +
      '<form id="f" autocomplete="on">' +
      '<div class="zwei-sp"><div><label class="feld">Vor- und Nachname *</label><input id="name" required maxlength="200" autocomplete="name"></div>' +
      '<div><label class="feld">Telefon *</label><input id="tel" required maxlength="50" type="tel" autocomplete="tel"></div></div>' +
      (info ? '' : '<label class="feld">Firma (erscheint als Bevollmächtigter auf der Vollmacht)</label><input id="firma" maxlength="200" autocomplete="organization">' +
        '<div class="zwei-sp"><div><label class="feld">Straße und Hausnummer</label><input id="strasse" maxlength="200" autocomplete="street-address"></div>' +
        '<div><label class="feld">PLZ und Ort</label><input id="plzort" maxlength="200"></div></div>') +
      '<label class="feld">E-Mail-Adresse *</label><input id="email" type="email" required maxlength="200" autocomplete="email"' + (info ? ' value="' + esc(info.email) + '" readonly' : '') + '>' +
      '<label class="feld">Passwort * (mind. 10 Zeichen)</label><input id="pw" type="password" required minlength="10" autocomplete="new-password">' +
      '<label class="check"><input type="checkbox" id="cAgb"><span>Ich akzeptiere die <a href="#" data-r="agb">AGB</a>' + (info ? '' : ' und bestätige, dass ich Unternehmer bin (kein Verbraucher)') + '. *</span></label>' +
      (info ? '' : '<label class="check"><input type="checkbox" id="cAvv"><span>Ich schließe den <a href="#" data-r="avv">Vertrag zur Auftragsverarbeitung (AV-Vertrag)</a> nach Art. 28 DSGVO ab. *</span></label>') +
      '<label class="check"><input type="checkbox" id="cDs"><span>Ich habe die <a href="#" data-r="datenschutz">Datenschutzhinweise</a> gelesen. *</span></label>' +
      '<button class="knopf gross" type="submit">' + (info ? 'Team beitreten' : 'Kostenlos registrieren') + '</button><div class="fehler" id="fe"></div></form></div>';
    if (!info) { $('#typ').value = typ === 'team' ? 'team' + groesse : 'einzel'; }
    $$('[data-r]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); rechtZeigen(a.getAttribute('data-r')); }; });
    $('#f').onsubmit = async function (e) {
      e.preventDefault();
      var fe = $('#fe'); fe.textContent = '';
      if (!$('#cAgb').checked || !$('#cDs').checked || (!info && !$('#cAvv').checked)) { fe.textContent = 'Bitte alle Pflicht-Häkchen setzen.'; return; }
      if ($('#pw').value.length < 10) { fe.textContent = 'Das Passwort muss mindestens 10 Zeichen haben.'; return; }
      var R = window.RECHT;
      var meta = {
        name: $('#name').value.trim(), telefon: $('#tel').value.trim(), geraet: navigator.userAgent.slice(0, 300),
        zustimmung: { agb: R.agb.version, datenschutz: R.datenschutz.version },
      };
      if (info) meta.einladung = einladung;
      else {
        var t = $('#typ').value;
        meta.typ = t === 'einzel' ? 'einzel' : 'team'; meta.team_groesse = t === 'team15' ? '15' : '5';
        meta.firma = $('#firma').value.trim(); meta.strasse = $('#strasse').value.trim(); meta.plz_ort = $('#plzort').value.trim();
        meta.zustimmung.avv = R.avv.version;
      }
      var k = $('button[type=submit]', this); k.disabled = true; k.textContent = 'Wird angelegt …';
      var r = await sb.auth.signUp({ email: $('#email').value.trim(), password: $('#pw').value, options: { data: meta, emailRedirectTo: C.APP_URL + '#/app' } });
      k.disabled = false; k.textContent = info ? 'Team beitreten' : 'Kostenlos registrieren';
      if (r.error) { fe.textContent = fehlerText(r.error); return; }
      if (r.data.session) { sitzung = r.data.session; location.hash = '#/einstellungen?neu=1'; }
      else el.innerHTML = '<div class="karte fertig"><div class="haken">✓</div><h2>Fast geschafft!</h2><p>Wir haben dir eine E-Mail geschickt. Bitte bestätige deine Adresse über den Link darin.</p></div>';
    };
  }

  // =====================================================================
  // Vollmachten (Dashboard)
  // =====================================================================
  function nachricht(name, link, bevName, fett) {
    var b = fett ? '*' : '';
    return 'Hallo ' + name + ',\n\nhier ist Ihre Vollmacht zum digitalen Unterschreiben. Einfach öffnen, kurz prüfen und mit dem Finger unterschreiben.\n\n' +
      b + '👉 Hier unterschreiben:' + b + '\n' + link + '\n\nViele Grüße\n' + bevName;
  }
  function erinnerung(name, link, bevName, fett) {
    var b = fett ? '*' : '';
    return 'Hallo ' + name + ',\n\nkurze Erinnerung: Ihre Vollmacht wartet noch auf Ihre Unterschrift. Das dauert nur eine Minute.\n\n' +
      b + '👉 Hier unterschreiben:' + b + '\n' + link + '\n\nViele Grüße\n' + bevName;
  }
  function bevAnzeigename() { return (konto.profil.firma || '').trim() || konto.profil.name; }

  function mailDaten(v, art) {
    var p = konto.profil;
    return window.mailVorlage({
      art: art === 'erinnern' ? 'erinnern' : 'neu', kunde: v.kunde_name, link: signLink(v.code),
      gueltigBis: v.gueltig_bis ? datum(v.gueltig_bis) : '',
      bev: { name: bevAnzeigename(), person: (p.firma || '').trim() ? p.name : '', strasse: p.strasse, plz_ort: p.plz_ort, telefon: p.telefon },
      signatur: p.signatur || '', farbe: p.farbe_akzent, farbeDunkel: p.farbe_dunkel,
      logoUrl: konto.profil.hat_logo ? C.SUPABASE_URL + '/functions/v1/vollmacht?logo=' + v.code : '',
    });
  }
  async function schoenKopieren(v, art, knopf) {
    var m = mailDaten(v, art);
    try {
      if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) throw new Error('alt');
      await navigator.clipboard.write([new window.ClipboardItem({
        'text/html': new Blob([m.html], { type: 'text/html' }), 'text/plain': new Blob([m.text], { type: 'text/plain' }),
      })]);
      var t = knopf.textContent; knopf.textContent = 'Kopiert ✓ – jetzt in die E-Mail einfügen'; setTimeout(function () { knopf.textContent = t; }, 2500);
    } catch (x) { kopieren(m.text, knopf); }
    return m;
  }
  function teilenHtml(v, art) {
    var link = signLink(v.code);
    var txt = art === 'erinnern' ? erinnerung : nachricht;
    var wa = txt(v.kunde_name, link, bevAnzeigename(), true), sms = txt(v.kunde_name, link, bevAnzeigename(), false);
    var tel = v.kunde_telefon;
    var waUrl = 'https://wa.me/' + (tel ? telefonWa(tel) : '') + '?text=' + encodeURIComponent(wa);
    var smsUrl = 'sms:' + (tel ? String(tel).replace(/[^\d+]/g, '') : '') + '?&body=' + encodeURIComponent(sms);
    var m = mailDaten(v, art);
    var mailUrl = 'mailto:' + encodeURIComponent(v.kunde_email || '') + '?subject=' + encodeURIComponent(m.betreff) + '&body=' + encodeURIComponent(m.text);
    return '<div class="teilen">' +
      '<a class="knopf wa" data-weg="whatsapp" href="' + esc(waUrl) + '" target="_blank" rel="noopener">WhatsApp</a>' +
      '<a class="knopf sms" data-weg="sms" href="' + esc(smsUrl) + '">SMS</a></div>' +
      '<div class="teilen">' +
      (v.kunde_email ? '<button class="knopf mail" type="button" data-servermail>✉️ Schöne E-Mail senden</button>'
        : '<button class="knopf mail" type="button" disabled title="Keine E-Mail-Adresse beim Kunden">✉️ Schöne E-Mail senden</button>') +
      '<button class="knopf zwei" type="button" data-schoen>Schön kopieren (für E-Mail)</button>' +
      '<a class="knopf zwei" data-weg="mailprogramm" href="' + esc(mailUrl) + '">Mailprogramm (nur Text)</a>' +
      '<button class="knopf zwei" type="button" data-kopie>Link kopieren</button></div>' +
      '<div class="reihe" style="margin-top:8px"><button class="knopf klein zwei" type="button" data-vorschau>👁 E-Mail-Vorschau</button>' +
      (v.kunde_email ? '<span class="klein">geht an ' + esc(v.kunde_email) + '</span>' : '<span class="klein">Für „Schöne E-Mail senden“ beim Kunden eine E-Mail-Adresse eintragen.</span>') + '</div>' +
      '<div class="linkfeld"><input readonly value="' + esc(link) + '"></div><div class="fehler" data-tf></div><div class="ok" data-tok></div>';
  }
  function teilenAktivieren(root, v, art) {
    $('[data-kopie]', root).onclick = function () { kopieren(art === 'erinnern' ? erinnerung(v.kunde_name, signLink(v.code), bevAnzeigename()) : signLink(v.code), this); if (art === 'erinnern') zaehlen('link'); };
    $('[data-schoen]', root).onclick = function () { schoenKopieren(v, art, this); if (art === 'erinnern') zaehlen('kopie'); };
    $('[data-vorschau]', root).onclick = function () { mailVorschau(mailDaten(v, art)); };
    if (art === 'erinnern') $$('[data-weg]', root).forEach(function (a) { a.addEventListener('click', function () { zaehlen(a.getAttribute('data-weg')); }); });
    var sm = $('[data-servermail]', root);
    if (sm) sm.onclick = async function () {
      sm.disabled = true; var alt = sm.textContent; sm.textContent = 'Wird gesendet …';
      $('[data-tf]', root).textContent = ''; $('[data-tok]', root).textContent = '';
      var r = await sb.functions.invoke('vollmacht', { body: { aktion: art === 'erinnern' ? 'erinnern' : 'senden', id: v.id } });
      var fehler = r.error ? await funktionsFehler(r) : (r.data && r.data.fehler);
      if (fehler) { $('[data-tf]', root).textContent = fehler; sm.disabled = false; sm.textContent = alt; return; }
      sm.textContent = 'Gesendet ✓'; $('[data-tok]', root).textContent = 'E-Mail an ' + v.kunde_email + ' gesendet.';
      dashboardListe();
    };
    function zaehlen(weg) { sb.rpc('vollmacht_erinnert', { p_id: v.id, p_weg: weg }).then(function () { setTimeout(dashboardListe, 800); }); }
  }
  function mailVorschau(m) {
    var md = modal('<h2>E-Mail-Vorschau</h2><p class="klein"><b>Betreff:</b> ' + esc(m.betreff) + '</p>' +
      '<iframe sandbox="" style="width:100%;height:520px;border:1px solid var(--linie);border-radius:10px;background:#eef1f5"></iframe>' +
      '<div class="reihe" style="justify-content:flex-end;margin-top:12px"><button class="knopf" data-zu>Schließen</button></div>', true);
    $('iframe', md).srcdoc = m.html;
  }
  async function funktionsFehler(r) {
    try { var j = await r.error.context.json(); return j.fehler || r.error.message; } catch (x) { return fehlerText(r.error); }
  }

  async function dashboard() {
    var zf = konto.profil.zusatzfelder || [];
    var darf = !(konto.org.gesperrt || konto.profil.gesperrt || !konto.profil.aktiv) && konto.lizenz && konto.lizenz.gueltig;
    var fehltProfil = !konto.profil.name || !konto.profil.telefon;
    el.innerHTML = kopfHinweise() +
      (fehltProfil ? '<div class="warnung">Bitte zuerst unter <a href="#/einstellungen">Einstellungen</a> deine Daten als Bevollmächtigter eintragen.</div>' : '') +
      '<div class="karte" id="neuKarte"><h2>Neue Vollmacht</h2>' +
      '<form id="nf">' +
      '<label class="feld">Kundentyp *</label><div class="reihe" id="ktyp" style="gap:8px">' +
      '<label class="check" style="margin:0;border:1px solid var(--linie);border-radius:10px;padding:10px 14px"><input type="radio" name="ktyp" value="gewerbe" checked><span><b>Gewerbe</b></span></label>' +
      '<label class="check" style="margin:0;border:1px solid var(--linie);border-radius:10px;padding:10px 14px"><input type="radio" name="ktyp" value="privat"><span><b>Privat</b></span></label></div>' +
      '<div id="privatHinweis" style="display:none"><div class="warnung" style="margin-bottom:0"><b>Privatkunde:</b> Viele Energieanbieter akzeptieren bei Privatkunden keine Vollmacht zum Vertragsabschluss. ' +
      'Die Privat-Vollmacht erlaubt deshalb nur Auskunft, Angebote und die <b>Kündigung</b> bestehender Verträge – den neuen Vertrag schließt der Kunde selbst ab.' +
      '<label class="check" style="margin:10px 0 0"><input type="checkbox" id="privatOk"><span>Ich habe geprüft, dass der Energieanbieter für diesen Privatkunden Vollmachten in dieser Form akzeptiert. Die Verantwortung dafür liegt bei mir. *</span></label></div></div>' +
      '<div class="zwei-sp">' +
      '<div><label class="feld">Name / Firma des Kunden *</label><input id="kName" required maxlength="200"></div>' +
      '<div><label class="feld">Telefon (für WhatsApp/SMS)</label><input id="kTel" type="tel" maxlength="50"></div>' +
      '<div><label class="feld">Straße und Hausnummer</label><input id="kStr" maxlength="200"></div>' +
      '<div><label class="feld">PLZ und Ort</label><input id="kOrt" maxlength="200"></div>' +
      '<div><label class="feld">E-Mail (Kunde erhält PDF-Kopie)</label><input id="kMail" type="email" maxlength="200"></div>' +
      zf.map(function (k) { return '<div><label class="feld">' + esc(ZUSATZ[k]) + '</label><input data-z="' + k + '" maxlength="60"' + (k === 'geburtsdatum' ? ' placeholder="TT.MM.JJJJ"' : '') + '></div>'; }).join('') +
      '</div><p class="klein">Weitere Felder (Zählernummer, MaLo-ID, Geburtsdatum …) kannst du unter <a href="#/einstellungen">Einstellungen</a> einschalten.</p>' +
      '<button class="knopf gross" type="submit"' + (darf && !fehltProfil ? '' : ' disabled') + '>Link erstellen</button><div class="fehler" id="nfe"></div></form>' +
      '<div id="geteilt"></div></div>' +
      '<div class="karte"><div class="reihe" style="justify-content:space-between"><h2 style="margin:0">Meine Vollmachten</h2>' +
      '<input id="suche" placeholder="Suchen …" style="max-width:220px"></div>' +
      '<div class="reihe" id="filter" style="margin:12px 0">' +
      ['alle:Alle', 'offen:Offen', 'unterschrieben:Unterschrieben', 'widerrufen:Widerrufen', 'abgelaufen:Abgelaufen'].map(function (f, i) {
        var p = f.split(':'); return '<button class="knopf klein ' + (i ? 'zwei' : '') + '" data-f="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div><div id="liste"><div class="laden">Lädt …</div></div></div>';

    $('#nf').onsubmit = async function (e) {
      e.preventDefault();
      var k = $('button[type=submit]', this), fe = $('#nfe'); fe.textContent = ''; k.disabled = true;
      var zusatz = {}; $$('[data-z]').forEach(function (i) { if (i.value.trim()) zusatz[i.getAttribute('data-z')] = i.value.trim(); });
      var typ = ($('input[name=ktyp]:checked') || {}).value || 'gewerbe';
      if (typ === 'privat' && !$('#privatOk').checked) { fe.textContent = 'Bitte bestätige bei Privatkunden, dass du die Annahme beim Anbieter geprüft hast.'; k.disabled = false; return; }
      var r = await sb.from('vollmachten').insert({
        kundentyp: typ, privat_bestaetigung: typ === 'privat' && $('#privatOk').checked,
        kunde_name: $('#kName').value.trim(), kunde_telefon: $('#kTel').value.trim(), kunde_strasse: $('#kStr').value.trim(),
        kunde_plz_ort: $('#kOrt').value.trim(), kunde_email: $('#kMail').value.trim(), zusatzdaten: zusatz,
      }).select('id, code, kunde_name, kunde_telefon, kunde_email, gueltig_bis').single();
      k.disabled = false;
      if (r.error) { fe.textContent = fehlerText(r.error); return; }
      this.reset(); $('#privatHinweis').style.display = 'none';
      var g = $('#geteilt');
      g.innerHTML = '<div class="hinweis" style="margin-top:16px"><b>✓ Link für ' + esc(r.data.kunde_name) + ' ist fertig.</b> Jetzt verschicken:</div>' + teilenHtml(r.data, 'neu');
      teilenAktivieren(g, r.data, 'neu');
      g.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dashboardListe();
    };
    $$('input[name=ktyp]').forEach(function (r) { r.onchange = function () { $('#privatHinweis').style.display = $('input[name=ktyp]:checked').value === 'privat' ? '' : 'none'; }; });
    var filter = 'alle';
    $$('#filter button').forEach(function (b) {
      b.onclick = function () { filter = b.getAttribute('data-f'); $$('#filter button').forEach(function (x) { x.classList.toggle('zwei', x !== b); }); zeichnen(); };
    });
    $('#suche').oninput = zeichnen;
    dashboardListe.zeichnen = zeichnen;
    function zeichnen() {
      var s = $('#suche').value.trim().toLowerCase();
      var l = vollmachtCache.filter(function (v) {
        var st = anzeigeStatus(v);
        return (filter === 'alle' || st === filter) && (!s || (v.kunde_name + ' ' + v.kunde_plz_ort + ' ' + v.kunde_telefon + ' ' + v.code).toLowerCase().indexOf(s) >= 0);
      });
      $('#liste').innerHTML = l.length ? '<table class="liste"><thead><tr><th>Kunde</th><th>Status</th><th class="weg">Erstellt</th><th></th></tr></thead><tbody>' +
        l.map(zeile).join('') + '</tbody></table>' : '<div class="leer">Noch keine Vollmachten' + (filter !== 'alle' || s ? ' in dieser Auswahl' : '') + '.</div>';
      $$('#liste [data-akt]').forEach(function (b) { b.onclick = function () { aktion(b.getAttribute('data-akt'), b.getAttribute('data-id')); }; });
    }
    await dashboardListe();
  }
  function anzeigeStatus(v) { return v.status === 'offen' && new Date(v.gueltig_bis) < new Date() ? 'abgelaufen' : v.status; }
  function zeile(v) {
    var st = anzeigeStatus(v), badge;
    if (st === 'offen') badge = '<span class="badge b-offen">Offen</span>' + (v.erinnerungen ? '<div class="klein">' + v.erinnerungen + '× erinnert, zuletzt ' + datum(v.erinnert_am) + '</div>' : '<div class="klein">gültig bis ' + datum(v.gueltig_bis) + '</div>');
    else if (st === 'unterschrieben') badge = '<span class="badge b-ok">✓ Unterschrieben</span><div class="klein">' + datum(v.unterschrieben_am, true) + '</div>';
    else if (st === 'widerrufen') badge = '<span class="badge b-rot">⚠ KUNDE HAT WIDERRUFEN</span><div class="klein" style="color:var(--rot)">am ' + datum(v.widerrufen_am, true) + (v.widerruf_durch === 'vertriebler' ? ' (von dir eingetragen)' : '') + ' – nicht mehr verwenden!</div>';
    else badge = '<span class="badge b-ab">Abgelaufen</span>';
    var k = [];
    if (st === 'offen') k.push(['teilen', 'Senden'], ['erinnern', '🔔 Erinnern']);
    if (st === 'unterschrieben' || st === 'widerrufen') k.push(['pdf', 'PDF']);
    if (st === 'unterschrieben') k.push(['widerruf', 'Widerruf eintragen']);
    if (st === 'abgelaufen') k.push(['neu', 'Neu senden']);
    k.push(['details', '…']);
    return '<tr' + (st === 'widerrufen' ? ' style="background:#fff5f4"' : '') + '><td><b>' + esc(v.kunde_name) + '</b> <span class="badge b-ab" style="font-size:10.5px;padding:1px 7px">' + (v.kundentyp === 'privat' ? 'Privat' : 'Gewerbe') + '</span><div class="klein">' + esc(v.kunde_plz_ort || v.kunde_telefon || '') + '</div></td><td>' + badge + '</td><td class="weg klein">' + datum(v.erstellt_am) + '</td>' +
      '<td style="text-align:right"><div class="reihe" style="justify-content:flex-end;gap:6px">' + k.map(function (x) { return '<button class="knopf klein ' + (x[0] === 'pdf' || x[0] === 'teilen' ? '' : 'zwei') + '" data-akt="' + x[0] + '" data-id="' + v.id + '">' + x[1] + '</button>'; }).join('') + '</div></td></tr>';
  }
  async function dashboardListe() {
    var r = await sb.from('vollmachten').select('id, code, kunde_name, kunde_strasse, kunde_plz_ort, kunde_telefon, kunde_email, zusatzdaten, status, kundentyp, erstellt_am, gueltig_bis, unterschrieben_am, unterschrift_ort, pdf_sha256, erinnert_am, erinnerungen, widerrufen_am, widerruf_durch, widerruf_grund').order('erstellt_am', { ascending: false }).limit(1000);
    if (r.error) { var l = $('#liste'); if (l) l.innerHTML = '<div class="fehler">' + esc(fehlerText(r.error)) + '</div>'; return; }
    vollmachtCache = r.data || [];
    if (dashboardListe.zeichnen && $('#liste')) dashboardListe.zeichnen();
  }
  async function pdfLaden(v) {
    var r = await sb.from('vollmacht_pdf').select('pdf').eq('vollmacht_id', v.id).single();
    if (r.error) throw r.error;
    return new Blob([bytesAusHex(r.data.pdf)], { type: 'application/pdf' });
  }
  async function aktion(a, id) {
    var v = vollmachtCache.filter(function (x) { return x.id === id; })[0]; if (!v) return;
    if (a === 'teilen' || a === 'erinnern') {
      var m = modal('<h2>' + (a === 'erinnern' ? '🔔 ' + esc(v.kunde_name) + ' erinnern' : 'Link an ' + esc(v.kunde_name) + ' senden') + '</h2>' +
        (a === 'erinnern' ? '<p class="klein">Bisher ' + (v.erinnerungen || 0) + '× erinnert. Die Nachricht ist freundlich formuliert und enthält den Link.</p>' : '') +
        teilenHtml(v, a === 'erinnern' ? 'erinnern' : 'neu') + '<div class="reihe" style="justify-content:flex-end;margin-top:14px"><button class="knopf zwei" data-zu>Schließen</button></div>');
      teilenAktivieren(m, v, a === 'erinnern' ? 'erinnern' : 'neu');
    } else if (a === 'pdf') {
      try { herunterladen(await pdfLaden(v), 'Vollmacht_' + dateiname(v.kunde_name) + '.pdf'); }
      catch (e) { modal('<p class="fehler">' + esc(fehlerText(e)) + '</p><button class="knopf" data-zu>OK</button>'); }
    } else if (a === 'widerruf') {
      var mm = modal('<h2>Widerruf eintragen</h2><p>Hat <b>' + esc(v.kunde_name) + '</b> die Vollmacht z. B. per WhatsApp, SMS oder Brief widerrufen? Dann trage es hier ein. Die Vollmacht wird danach rot markiert.</p>' +
        '<label class="feld">Wie / warum (optional)</label><input id="wg" maxlength="300" placeholder="z. B. per WhatsApp am 12.03.">' +
        '<div class="reihe" style="justify-content:flex-end;margin-top:14px"><button class="knopf zwei" data-zu>Abbrechen</button><button class="knopf rot" id="wok">Als widerrufen markieren</button></div><div class="fehler" id="wf"></div>');
      $('#wok', mm).onclick = async function () {
        var r = await sb.rpc('vollmacht_widerruf_eintragen', { p_id: v.id, p_grund: $('#wg', mm).value });
        if (r.error) { $('#wf', mm).textContent = fehlerText(r.error); return; }
        mm.remove(); dashboardListe();
      };
    } else if (a === 'neu') {
      var rad = $('input[name=ktyp][value="' + (v.kundentyp || 'gewerbe') + '"]'); if (rad) { rad.checked = true; rad.onchange(); }
      $('#kName').value = v.kunde_name; $('#kTel').value = v.kunde_telefon; $('#kStr').value = v.kunde_strasse;
      $('#kOrt').value = v.kunde_plz_ort; $('#kMail').value = v.kunde_email;
      $$('[data-z]').forEach(function (i) { i.value = (v.zusatzdaten || {})[i.getAttribute('data-z')] || ''; });
      $('#neuKarte').scrollIntoView({ behavior: 'smooth' });
    } else if (a === 'details') {
      var z = v.zusatzdaten || {};
      var zeilen = [['Dokument-ID', v.code], ['Kundentyp', v.kundentyp === 'privat' ? 'Privat (Annahme durch Anbieter vom Absender bestätigt)' : 'Gewerbe'], ['Kunde', v.kunde_name], ['Anschrift', [v.kunde_strasse, v.kunde_plz_ort].filter(Boolean).join(', ')], ['Telefon', v.kunde_telefon], ['E-Mail', v.kunde_email]]
        .concat(Object.keys(z).map(function (k) { return [ZUSATZ[k] || k, z[k]]; }))
        .concat([['Erstellt', datum(v.erstellt_am, true)], ['Gültig bis', datum(v.gueltig_bis, true)], ['Unterschrieben', v.unterschrieben_am ? datum(v.unterschrieben_am, true) + ' in ' + (v.unterschrift_ort || '') : '–'],
          ['Prüfsumme', v.pdf_sha256 || '–'], ['Widerrufen', v.widerrufen_am ? datum(v.widerrufen_am, true) + (v.widerruf_grund ? ' – ' + v.widerruf_grund : '') : '–']]);
      var md = modal('<h2>' + esc(v.kunde_name) + '</h2><table class="liste">' + zeilen.map(function (x) { return '<tr><td class="klein">' + esc(x[0]) + '</td><td style="word-break:break-all">' + esc(x[1] || '–') + '</td></tr>'; }).join('') + '</table>' +
        '<div class="reihe" style="justify-content:space-between;margin-top:14px"><button class="knopf rot" id="del">Löschen</button><button class="knopf zwei" data-zu>Schließen</button></div><div class="fehler" id="df"></div>');
      $('#del', md).onclick = async function () {
        md.remove();
        if (!(await frage('Vollmacht löschen?', 'Die Vollmacht von <b>' + esc(v.kunde_name) + '</b> wird mit PDF endgültig gelöscht. ' + (v.status === 'offen' ? 'Der Link funktioniert danach nicht mehr.' : 'Lade das PDF vorher herunter, wenn du es noch brauchst.'), 'Endgültig löschen', true))) return;
        var r = await sb.from('vollmachten').delete().eq('id', v.id);
        if (r.error) modal('<p class="fehler">' + esc(fehlerText(r.error)) + '</p><button class="knopf" data-zu>OK</button>');
        dashboardListe();
      };
    }
  }

  // =====================================================================
  // Einstellungen
  // =====================================================================
  async function einstellungen(q) {
    var p = konto.profil;
    var lr = await sb.from('profile').select('logo').eq('id', p.id).single();
    var logo = lr.data && lr.data.logo;
    var zf = p.zusatzfelder || [];
    el.innerHTML = kopfHinweise() + (q.get('neu') ? '<div class="hinweis">👋 Willkommen! Prüfe kurz deine Daten und lade dein Logo hoch – dann kannst du loslegen.</div>' : '') +
      '<div class="karte"><h2>Deine Daten als Bevollmächtigter</h2><p class="klein">So erscheinst du auf jeder neuen Vollmacht. Deine E-Mail-Adresse wird dem Kunden nie angezeigt.</p>' +
      '<form id="pf"><div class="zwei-sp">' +
      '<div><label class="feld">Vor- und Nachname *</label><input id="pName" value="' + esc(p.name) + '" required maxlength="200"></div>' +
      '<div><label class="feld">Firma (wird als Name des Bevollmächtigten angezeigt)</label><input id="pFirma" value="' + esc(p.firma) + '" maxlength="200"></div>' +
      '<div><label class="feld">Straße und Hausnummer</label><input id="pStr" value="' + esc(p.strasse) + '" maxlength="200"></div>' +
      '<div><label class="feld">PLZ und Ort</label><input id="pOrt" value="' + esc(p.plz_ort) + '" maxlength="200"></div>' +
      '<div><label class="feld">Telefon * (für Rückfragen und Widerruf)</label><input id="pTel" value="' + esc(p.telefon) + '" required maxlength="50"></div>' +
      '<div><label class="feld">Unterschriebene Vollmachten per E-Mail an</label><input id="pMail" type="email" value="' + esc(p.empfaenger_email) + '" maxlength="200"></div>' +
      '</div><label class="feld">Logo (PNG oder JPG, wird automatisch verkleinert)</label>' +
      '<div class="reihe"><div id="logoVor" style="min-height:60px;display:flex;align-items:center">' + (logo ? '<img src="' + esc(logo) + '" style="max-height:90px;max-width:300px">' : '<span class="klein">Kein Logo – dann steht dein Name groß im Kopf.</span>') + '</div>' +
      '<label class="knopf zwei klein" style="cursor:pointer">Logo wählen<input type="file" id="logoDatei" accept="image/png,image/jpeg" style="display:none"></label>' +
      (logo ? '<button type="button" class="knopf zwei klein" id="logoWeg">Logo entfernen</button>' : '') + '</div>' +
      '<h3 style="margin-top:22px">🎨 Dein Auftritt (Branding)</h3><p class="klein">So sehen deine Kunden die Vollmacht – Link, Farben, Rahmen und Texte. Die 5 Punkte der Vollmacht bleiben für alle gleich.</p>' +
      '<label class="feld">Eigener Link-Name</label><div class="reihe" style="gap:6px;flex-wrap:nowrap"><span class="klein" style="white-space:nowrap">' + esc(C.APP_URL.replace(/^https?:\/\//, '')) + '</span>' +
      '<input id="pLink" maxlength="40" placeholder="z. B. energieberatung-oberberg" value="' + esc(p.link_name || '') + '" style="flex:1;min-width:120px"></div>' +
      '<div class="klein" id="linkInfo" style="margin-top:4px">Nur Kleinbuchstaben, Zahlen und Bindestriche. Leer lassen = Standard-Link.</div>' +
      '<div class="zwei-sp"><div><label class="feld">Hauptfarbe (Linien, Knöpfe)</label><div class="reihe" style="gap:8px"><input type="color" id="pAkzent" value="' + esc(p.farbe_akzent || '#0F8A7E') + '" style="width:56px;height:42px;padding:2px">' +
      [['#0F8A7E', 'Grün'], ['#1d4ed8', 'Blau'], ['#c2410c', 'Orange'], ['#b91c1c', 'Rot'], ['#7e22ce', 'Lila'], ['#111827', 'Schwarz']].map(function (f) {
        return '<button type="button" class="farbwahl" data-f="' + f[0] + '" title="' + f[1] + '" style="width:26px;height:26px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #c8cfd8;background:' + f[0] + '"></button>';
      }).join('') + '</div></div>' +
      '<div><label class="feld">Textfarbe (Überschriften)</label><input type="color" id="pDunkel" value="' + esc(p.farbe_dunkel || '#0B2238') + '" style="width:56px;height:42px;padding:2px"></div>' +
      '<div><label class="feld">Umrandung der Vollmacht</label><select id="pRahmen">' +
      [['keiner', 'Keine'], ['duenn', 'Dünne graue Linie'], ['akzent', 'Farbiger Rahmen'], ['doppelt', 'Doppelter Rahmen']].map(function (r) { return '<option value="' + r[0] + '"' + (p.rahmen === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="feld">Untertitel unter „Vollmacht“</label><input id="pUntertitel" maxlength="40" value="' + esc(p.untertitel || 'Energieversorgung') + '"></div></div>' +
      '<label class="feld">Begrüßung auf der Unterschriftsseite (optional)</label><textarea id="pBegr" maxlength="300" style="min-height:70px" placeholder="z. B. Schön, dass Sie sich für uns entschieden haben! Bitte prüfen Sie kurz Ihre Daten.">' + esc(p.begruessung || '') + '</textarea>' +
      '<label class="feld">Fußzeile auf der Vollmacht (optional)</label><input id="pFuss" maxlength="120" placeholder="z. B. www.ihre-website.de · Mo–Fr 9–18 Uhr" value="' + esc(p.fusszeile || '') + '">' +
      '<label class="feld">Vorschau</label><div id="designVor"></div>' +
      '<h3 style="margin-top:20px">E-Mail-Signatur</h3><p class="klein">Name, Firma, Adresse, Telefon und Logo kommen automatisch in jede E-Mail. Hier kannst du Zusatzzeilen ergänzen, z. B. Website, Öffnungszeiten oder Instagram (max. 8 Zeilen).</p>' +
      '<textarea id="pSig" maxlength="1000" style="min-height:90px" placeholder="www.energiemitleo.de&#10;Mo–Fr 9–18 Uhr">' + esc(p.signatur || '') + '</textarea>' +
      '<button type="button" class="knopf klein zwei" id="sigVor" style="margin-top:8px">👁 Vorschau der E-Mail</button>' +
      '<h3 style="margin-top:20px">Zusätzliche Felder in der Vollmacht</h3><p class="klein">Eingeschaltete Felder erscheinen beim Anlegen und auf der Vollmacht.</p>' +
      Object.keys(ZUSATZ).map(function (k) { return '<label class="check"><input type="checkbox" data-zf="' + k + '"' + (zf.indexOf(k) >= 0 ? ' checked' : '') + '><span>' + esc(ZUSATZ[k]) + '</span></label>'; }).join('') +
      '<button class="knopf gross" type="submit">Speichern</button><div class="fehler" id="pfe"></div><div class="ok" id="pok"></div></form></div>' +
      (konto.org.ist_inhaber ? '<div class="karte"><h2>Konto & Datenschutz</h2><form id="of"><label class="feld">Name des Kontos / Firma</label><input id="oName" value="' + esc(konto.org.name) + '" maxlength="200">' +
        '<label class="feld">Unterschriebene Vollmachten automatisch löschen nach</label><select id="oAuf">' +
        [12, 24, 36, 60, 120].map(function (m) { return '<option value="' + m + '"' + (m === konto.org.aufbewahrung_monate ? ' selected' : '') + '>' + m + ' Monaten' + (m === 36 ? ' (empfohlen)' : '') + '</option>'; }).join('') +
        '</select><p class="klein">Gilt für alle Zugänge deines Kontos. Lade Vollmachten, die du länger brauchst, rechtzeitig herunter.</p>' +
        '<button class="knopf" type="submit">Speichern</button><div class="fehler" id="ofe"></div><div class="ok" id="ook"></div></form></div>' : '') +
      '<div class="karte"><h2>Passwort ändern</h2><form id="pwf"><label class="feld">Neues Passwort (mind. 10 Zeichen)</label><input type="password" id="pw1" minlength="10" autocomplete="new-password">' +
      '<button class="knopf" style="margin-top:12px" type="submit">Passwort ändern</button><div class="fehler" id="pwe"></div><div class="ok" id="pwo"></div></form></div>';

    var neuesLogo;
    $('#logoDatei').onchange = function () {
      var f = this.files[0]; if (!f) return;
      var img = new Image();
      img.onload = function () {
        var s = Math.min(1, 900 / img.width, 300 / img.height);
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        neuesLogo = c.toDataURL('image/png');
        if (neuesLogo.length > 390000) neuesLogo = c.toDataURL('image/jpeg', 0.85);
        $('#logoVor').innerHTML = '<img src="' + neuesLogo + '" style="max-height:90px;max-width:300px">';
        designVorschau();
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(f);
    };
    function designVorschau() {
      var a = $('#pAkzent').value, n = $('#pDunkel').value, r = $('#pRahmen').value;
      var rand = r === 'duenn' ? '1px solid #cdd5df' : r === 'akzent' ? '2.5px solid ' + a : r === 'doppelt' ? '4px double ' + a : '1px dashed #e3e7ec';
      var name = $('#pFirma').value.trim() || $('#pName').value.trim() || 'Dein Name';
      var lg = neuesLogo !== undefined ? neuesLogo : logo;
      $('#designVor').innerHTML = '<div style="border:' + rand + ';border-radius:8px;padding:16px;background:#fff;max-width:560px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
        (lg ? '<img src="' + esc(lg) + '" style="max-height:70px;max-width:240px">' : '<b style="color:' + n + ';font-size:16px">' + esc(name) + '</b>') +
        '<div style="text-align:right"><div style="font-size:22px;font-weight:800;color:' + n + '">Vollmacht</div><div style="font-size:9px;font-weight:700;letter-spacing:2px;color:' + a + '">' + esc(($('#pUntertitel').value || 'Energieversorgung').toUpperCase()) + '</div></div></div>' +
        '<div style="height:4px;background:' + a + ';margin:10px 0"></div>' +
        '<div style="font-size:12px;color:#333">Hiermit bevollmächtige ich … für alle meine <b>bestehenden und zukünftigen Lieferstellen</b>.</div>' +
        '<div style="display:flex;gap:8px;margin-top:10px"><div style="flex:1;border:1px solid #cdd5df;padding:6px;font-size:10px;color:' + a + ';font-weight:700">VOLLMACHTGEBER</div>' +
        '<div style="flex:1;border:1px solid #cdd5df;border-left:4px solid ' + a + ';padding:6px;font-size:10px;color:' + a + ';font-weight:700">BEVOLLMÄCHTIGTER</div></div>' +
        ($('#pFuss').value.trim() ? '<div style="text-align:center;font-size:10px;color:#7a8492;margin-top:10px">' + esc($('#pFuss').value.trim()) + '</div>' : '') + '</div>' +
        '<div class="klein" style="margin-top:6px">Dein Link: <b>' + esc(C.APP_URL + ($('#pLink').value.trim().toLowerCase() ? $('#pLink').value.trim().toLowerCase() + '/' : '?k=') + 'Ab3dEf9h2K') + '</b></div>';
    }
    ['#pAkzent', '#pDunkel', '#pRahmen', '#pUntertitel', '#pFuss', '#pLink', '#pName', '#pFirma'].forEach(function (id) { $(id).addEventListener('input', designVorschau); });
    $$('.farbwahl').forEach(function (b) { b.onclick = function () { $('#pAkzent').value = b.getAttribute('data-f'); designVorschau(); }; });
    $('#pLink').addEventListener('change', async function () {
      var v = this.value.trim().toLowerCase(), info = $('#linkInfo');
      this.value = v;
      if (!v) { info.textContent = 'Standard-Link wird verwendet.'; info.style.color = ''; return; }
      if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(v) || /--/.test(v)) { info.textContent = 'Nur Kleinbuchstaben, Zahlen und einzelne Bindestriche, 3–40 Zeichen.'; info.style.color = 'var(--rot)'; return; }
      var r = await sb.rpc('link_name_frei', { p_name: v });
      info.textContent = r.data ? '✓ Frei – wird beim Speichern reserviert.' : 'Dieser Name ist schon vergeben.';
      info.style.color = r.data ? 'var(--teal)' : 'var(--rot)';
    });
    designVorschau();
    $('#sigVor').onclick = function () {
      mailVorschau(window.mailVorlage({ art: 'neu', kunde: 'Max Mustermann', link: C.APP_URL + '?k=BEISPIEL00', gueltigBis: datum(new Date(Date.now() + 30 * 864e5).toISOString()),
        bev: { name: ($('#pFirma').value.trim() || $('#pName').value.trim()), person: $('#pFirma').value.trim() ? $('#pName').value.trim() : '', strasse: $('#pStr').value.trim(), plz_ort: $('#pOrt').value.trim(), telefon: $('#pTel').value.trim() },
        signatur: $('#pSig').value, farbe: $('#pAkzent').value, farbeDunkel: $('#pDunkel').value, logoUrl: neuesLogo !== undefined ? (neuesLogo || '') : (logo || '') }));
    };
    if ($('#logoWeg')) $('#logoWeg').onclick = function () { neuesLogo = null; $('#logoVor').innerHTML = '<span class="klein">Logo wird beim Speichern entfernt.</span>'; };
    $('#pf').onsubmit = async function (e) {
      e.preventDefault(); $('#pfe').textContent = ''; $('#pok').textContent = '';
      var upd = {
        name: $('#pName').value.trim(), firma: $('#pFirma').value.trim(), strasse: $('#pStr').value.trim(), plz_ort: $('#pOrt').value.trim(),
        telefon: $('#pTel').value.trim(), empfaenger_email: $('#pMail').value.trim(),
        signatur: $('#pSig').value.trim(),
        link_name: $('#pLink').value.trim().toLowerCase() || null,
        farbe_akzent: $('#pAkzent').value, farbe_dunkel: $('#pDunkel').value, rahmen: $('#pRahmen').value,
        untertitel: $('#pUntertitel').value.trim() || 'Energieversorgung', begruessung: $('#pBegr').value.trim(), fusszeile: $('#pFuss').value.trim(),
        zusatzfelder: $$('[data-zf]').filter(function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-zf'); }),
      };
      if (neuesLogo !== undefined) upd.logo = neuesLogo;
      var r = await sb.from('profile').update(upd).eq('id', p.id);
      if (r.error) { $('#pfe').textContent = fehlerText(r.error); return; }
      $('#pok').textContent = 'Gespeichert ✓'; await kontoLaden();
    };
    if ($('#of')) $('#of').onsubmit = async function (e) {
      e.preventDefault();
      var r = await sb.from('organisationen').update({ name: $('#oName').value.trim(), aufbewahrung_monate: +$('#oAuf').value }).eq('id', konto.org.id);
      if (r.error) { $('#ofe').textContent = fehlerText(r.error); return; }
      $('#ook').textContent = 'Gespeichert ✓';
    };
    $('#pwf').onsubmit = async function (e) {
      e.preventDefault(); $('#pwe').textContent = ''; $('#pwo').textContent = '';
      if ($('#pw1').value.length < 10) { $('#pwe').textContent = 'Mindestens 10 Zeichen.'; return; }
      var r = await sb.auth.updateUser({ password: $('#pw1').value });
      if (r.error) { $('#pwe').textContent = fehlerText(r.error); return; }
      $('#pwo').textContent = 'Passwort geändert ✓'; $('#pw1').value = '';
    };
  }

  // =====================================================================
  // Team (nur Teamleiter)
  // =====================================================================
  async function team() {
    if (konto.profil.rolle !== 'leiter') { location.hash = '#/app'; return; }
    var r1 = await sb.rpc('team_mitglieder'), r2 = await sb.rpc('team_einladungen');
    if (r1.error) { el.innerHTML = '<div class="karte fehler">' + esc(fehlerText(r1.error)) + '</div>'; return; }
    var m = r1.data || [], e = r2.data || [];
    var belegt = m.filter(function (x) { return !x.entfernt_am; }).length + e.length;
    el.innerHTML = kopfHinweise() +
      '<div class="karte"><h2>Team „' + esc(konto.org.name) + '“</h2><p><b>' + belegt + ' von ' + konto.org.max_mitglieder + '</b> Plätzen belegt (inkl. offener Einladungen).</p>' +
      '<div class="hinweis">🔒 Als Teamleiter verwaltest du nur die Zugänge. Die Vollmachten deiner Mitglieder siehst du nicht – sie bleiben beim Absender und beim Kunden.</div>' +
      '<table class="liste"><thead><tr><th>Name</th><th class="weg">E-Mail</th><th>Status</th><th></th></tr></thead><tbody>' +
      m.map(function (x) {
        var st = x.entfernt_am ? '<span class="badge b-ab">Entfernt – Löschung ' + datum(new Date(new Date(x.entfernt_am).getTime() + 30 * 864e5).toISOString()) + '</span>' :
          x.gesperrt ? '<span class="badge b-rot">Gesperrt</span>' : x.aktiv ? '<span class="badge b-ok">Aktiv</span>' : '<span class="badge b-offen">Deaktiviert</span>';
        var k = x.rolle === 'leiter' || x.entfernt_am ? (x.rolle === 'leiter' ? '<span class="klein">Teamleiter</span>' : '') :
          '<button class="knopf klein zwei" data-t="' + (x.aktiv ? 'aus' : 'an') + '" data-id="' + x.id + '">' + (x.aktiv ? 'Deaktivieren' : 'Aktivieren') + '</button> <button class="knopf klein rot" data-t="weg" data-id="' + x.id + '" data-n="' + esc(x.name) + '">Entfernen</button>';
        return '<tr><td><b>' + esc(x.name || '–') + '</b><div class="klein">seit ' + datum(x.erstellt_am) + '</div></td><td class="weg">' + esc(x.email) + '</td><td>' + st + '</td><td style="text-align:right">' + k + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="karte"><h2>Mitglied einladen</h2><form id="ef" class="reihe"><input type="email" id="eMail" placeholder="E-Mail-Adresse des Mitglieds" required style="flex:1;min-width:220px"><button class="knopf" type="submit"' + (belegt >= konto.org.max_mitglieder ? ' disabled' : '') + '>Einladen</button></form>' +
      '<div class="fehler" id="efe"></div><div id="eLink"></div>' +
      (e.length ? '<h3 style="margin-top:18px">Offene Einladungen</h3><table class="liste">' + e.map(function (x) {
        return '<tr><td>' + esc(x.email) + '<div class="klein">gültig bis ' + datum(x.gueltig_bis) + '</div></td><td style="text-align:right"><button class="knopf klein" data-ek="' + esc(x.code) + '">Link</button> <button class="knopf klein zwei" data-ew="' + x.id + '">Zurückziehen</button></td></tr>';
      }).join('') + '</table>' : '') + '</div>';

    function einladungZeigen(code) {
      var link = C.APP_URL + '#/registrieren?einladung=' + code;
      var txt = 'Hallo! Ich lade dich in unser Team bei „Vollmacht mit Leo“ ein. Hier registrieren:\n' + link;
      $('#eLink').innerHTML = '<div class="hinweis" style="margin-top:12px">Einladungslink (14 Tage gültig, nur für diese E-Mail-Adresse):</div><div class="linkfeld"><input readonly value="' + esc(link) + '"></div>' +
        '<div class="teilen"><a class="knopf wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(txt) + '">WhatsApp</a><button class="knopf zwei" id="ekk">Kopieren</button></div>';
      $('#ekk').onclick = function () { kopieren(txt, this); };
    }
    $('#ef').onsubmit = async function (ev) {
      ev.preventDefault(); $('#efe').textContent = '';
      var r = await sb.rpc('team_einladen', { p_email: $('#eMail').value.trim() });
      if (r.error) { $('#efe').textContent = fehlerText(r.error); return; }
      await team(); einladungZeigen(r.data.code);
    };
    $$('[data-ek]').forEach(function (b) { b.onclick = function () { einladungZeigen(b.getAttribute('data-ek')); }; });
    $$('[data-ew]').forEach(function (b) { b.onclick = async function () { await sb.rpc('team_einladung_loeschen', { p_id: b.getAttribute('data-ew') }); team(); }; });
    $$('[data-t]').forEach(function (b) {
      b.onclick = async function () {
        var t = b.getAttribute('data-t'), id = b.getAttribute('data-id'), r;
        if (t === 'weg') {
          if (!(await frage('Mitglied entfernen?', '<b>' + esc(b.getAttribute('data-n')) + '</b> kann sich noch 30 Tage anmelden und seine Vollmachten herunterladen, aber keine neuen senden. Danach werden Zugang und Daten gelöscht. Der Platz wird sofort frei.', 'Entfernen', true))) return;
          r = await sb.rpc('team_mitglied_entfernen', { p_user: id });
        } else r = await sb.rpc('team_mitglied_aktiv', { p_user: id, p_aktiv: t === 'an' });
        if (r.error) { modal('<p class="fehler">' + esc(fehlerText(r.error)) + '</p><button class="knopf" data-zu>OK</button>'); return; }
        team();
      };
    });
  }

  // =====================================================================
  // Konto: Lizenz, Export, Zustimmungen, Vertragsende
  // =====================================================================
  async function kontoSeite() {
    await einstellungenLaden();
    var lz = await sb.from('lizenzen').select('plan, beginn, ende, preis_netto, rabatt_prozent').order('beginn', { ascending: false });
    var zs = await sb.from('zustimmungen').select('dokument, version, zeit').order('zeit', { ascending: false });
    var pr = await sb.from('protokoll').select('zeit, aktion, ziel').order('zeit', { ascending: false }).limit(30);
    var l = konto.lizenz, inh = konto.org.ist_inhaber;
    var namen = { agb: 'AGB', avv: 'AV-Vertrag', datenschutz: 'Datenschutzhinweise' };
    el.innerHTML = kopfHinweise() +
      '<div class="karte"><h2>Lizenz</h2>' + (l ? '<p><b>' + esc(PLAN_NAME[l.plan] || l.plan) + '</b> – ' + (l.gueltig ? 'gültig bis <b>' + datum(l.ende) + '</b> (noch ' + tageBis(l.ende) + ' Tage)' : '<span style="color:var(--rot)">abgelaufen am ' + datum(l.ende) + '</span>') + '</p>' : '<p>Keine Lizenz.</p>') +
      (inh ? '<p class="klein">Jahreslizenz, 12 Monate, keine automatische Verlängerung. Bei Verlängerung bis 30 Tage nach Ablauf ' + (einst.lizenz.verlaengerung_rabatt || 15) + ' % Rabatt.</p>' +
        '<div class="hinweis"><b>Testbetrieb:</b> Online-Bezahlung folgt. Lizenz jetzt anfragen – wir schalten sie frei und schicken die Rechnung.</div>' +
        '<form id="lf" class="reihe"><select id="lPlan" style="max-width:320px">' + ['einzel', 'team5', 'team15'].map(function (k) { var x = einst.lizenz.plaene[k]; return '<option value="' + k + '">' + esc(x.name) + ' – ' + euro(x.preis_netto) + ' netto/Jahr</option>'; }).join('') + '</select><button class="knopf" type="submit">Lizenz anfragen</button></form><div id="lfo"></div>' : '<p class="klein">Die Lizenz verwaltet dein Teamleiter.</p>') +
      ((lz.data || []).length ? '<h3 style="margin-top:16px">Verlauf</h3><table class="liste">' + lz.data.map(function (x) { return '<tr><td>' + esc(PLAN_NAME[x.plan] || x.plan) + '</td><td>' + datum(x.beginn) + ' – ' + datum(x.ende) + '</td><td class="weg">' + (x.preis_netto ? euro(x.preis_netto) + (x.rabatt_prozent ? ' (−' + x.rabatt_prozent + ' %)' : '') : 'kostenlos') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>' +
      '<div class="karte"><h2>Meine Daten herunterladen</h2><p>Alle unterschriebenen und widerrufenen Vollmachten als ZIP-Datei (PDF mit Signaturprotokoll).</p><button class="knopf" id="zip">ZIP herunterladen</button> <span class="klein" id="zipS"></span></div>' +
      '<div class="karte"><h2>Verträge & Zustimmungen</h2><table class="liste">' + (zs.data || []).map(function (z) { return '<tr><td><a href="#" data-r="' + z.dokument + '">' + esc(namen[z.dokument]) + '</a></td><td>Version ' + esc(z.version) + '</td><td class="klein">zugestimmt am ' + datum(z.zeit, true) + '</td></tr>'; }).join('') + '</table>' +
      '<p class="klein" style="margin-top:10px"><a href="#" data-r="impressum">Impressum</a></p></div>' +
      '<div class="karte"><h2>Mein Protokoll</h2><p class="klein">Die letzten Vorgänge deines Zugangs (Nachweis, ohne Kundendaten).</p><table class="liste">' + (pr.data || []).map(function (x) { return '<tr><td class="klein">' + datum(x.zeit, true) + '</td><td>' + esc(aktionName(x.aktion)) + '</td><td class="klein weg">' + esc(x.ziel || '') + '</td></tr>'; }).join('') + '</table></div>' +
      '<div class="karte"><h2>Abmelden</h2><button class="knopf zwei" id="raus">Abmelden</button>' +
      (inh && !konto.org.vertragsende ? '<hr style="border:0;border-top:1px solid var(--linie);margin:18px 0"><h3>Nicht verlängern / Vertrag beenden</h3><p class="klein">Deine Lizenz läuft bis zum Ende weiter. Danach hast du 30 Tage Zeit zum Herunterladen, dann werden alle Vollmachten und Zugänge (auch der Team-Mitglieder) gelöscht.</p><button class="knopf rot" id="ende">Vertrag beenden</button>' : '') + '</div>';
    $$('[data-r]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); rechtZeigen(a.getAttribute('data-r')); }; });
    $('#raus').onclick = abmelden;
    if ($('#lf')) $('#lf').onsubmit = async function (e) {
      e.preventDefault();
      var plan = $('#lPlan').value, x = einst.lizenz.plaene[plan];
      var r = await sb.functions.invoke('support', { body: { aktion: 'ticket', email: konto.profil.email, betreff: 'Lizenzanfrage: ' + x.name,
        nachricht: 'Lizenzanfrage für ' + x.name + ' (' + euro(x.preis_netto) + ' netto/Jahr).\nKonto: ' + konto.org.name + ' (' + konto.org.id + ')\nTelefon: ' + konto.profil.telefon } });
      var fe = r.error ? await funktionsFehler(r) : r.data && r.data.fehler;
      $('#lfo').innerHTML = fe ? '<div class="fehler">' + esc(fe) + '</div>' : '<div class="ok">Anfrage gesendet ✓ Wir melden uns mit der Rechnung.</div>';
    };
    $('#zip').onclick = async function () {
      var b = this, s = $('#zipS'); b.disabled = true;
      var r = await sb.from('vollmachten').select('id, kunde_name, status, unterschrieben_am').in('status', ['unterschrieben', 'widerrufen']);
      var l = r.data || []; if (!l.length) { s.textContent = 'Keine unterschriebenen Vollmachten vorhanden.'; b.disabled = false; return; }
      var zip = new window.JSZip(), namen2 = {};
      for (var i = 0; i < l.length; i++) {
        s.textContent = 'Lade ' + (i + 1) + ' von ' + l.length + ' …';
        try {
          var blob = await pdfLaden(l[i]);
          var n = (l[i].unterschrieben_am || '').slice(0, 10) + '_' + dateiname(l[i].kunde_name) + (l[i].status === 'widerrufen' ? '_WIDERRUFEN' : '');
          namen2[n] = (namen2[n] || 0) + 1; if (namen2[n] > 1) n += '_' + namen2[n];
          zip.file(n + '.pdf', blob);
        } catch (x) { /* einzelne Fehler überspringen */ }
      }
      s.textContent = 'Packe ZIP …';
      herunterladen(await zip.generateAsync({ type: 'blob' }), 'Vollmachten_' + new Date().toISOString().slice(0, 10) + '.zip');
      s.textContent = l.length + ' Vollmachten exportiert ✓'; b.disabled = false;
    };
    if ($('#ende')) $('#ende').onclick = async function () {
      if (!(await frage('Vertrag wirklich beenden?', 'Die Lizenz läuft bis zum Ende weiter. Danach 30 Tage Download, dann werden <b>alle Vollmachten und Zugänge gelöscht</b>. Das kann nicht rückgängig gemacht werden.', 'Vertrag beenden', true))) return;
      var r = await sb.rpc('vertrag_kuendigen');
      if (r.error) { modal('<p class="fehler">' + esc(fehlerText(r.error)) + '</p><button class="knopf" data-zu>OK</button>'); return; }
      route();
    };
  }
  function aktionName(a) {
    return ({ konto_angelegt: 'Konto angelegt', team_beigetreten: 'Team beigetreten', vollmacht_erstellt: 'Vollmacht erstellt', vollmacht_unterschrieben: 'Vollmacht unterschrieben',
      vollmacht_geloescht: 'Vollmacht gelöscht', vollmacht_widerrufen: 'Vollmacht widerrufen', erinnerung: 'Kunde erinnert', zustimmung: 'Zustimmung erteilt',
      team_einladung: 'Mitglied eingeladen', mitglied_entfernt: 'Mitglied entfernt', mitglied_deaktiviert: 'Mitglied deaktiviert', mitglied_aktiviert: 'Mitglied aktiviert',
      konto_gesperrt: 'Konto gesperrt', konto_entsperrt: 'Konto entsperrt', nutzer_gesperrt: 'Nutzer gesperrt', nutzer_entsperrt: 'Nutzer entsperrt', lizenz_vergeben: 'Lizenz vergeben',
      vertrag_gekuendigt: 'Vertrag beendet', missbrauch_gemeldet: 'Missbrauch gemeldet', aufraeumen: 'Automatische Löschung', kontodaten_geloescht: 'Kontodaten gelöscht' })[a] || a;
  }

  // =====================================================================
  // Betreiber-Bereich
  // =====================================================================
  async function betreiber(q) {
    if (!konto.profil.ist_betreiber) { location.hash = '#/app'; return; }
    var tab = q.get('tab') || 'konten';
    var tabs = [['konten', 'Konten'], ['meldungen', 'Missbrauch'], ['support', 'Support'], ['protokoll', 'Protokoll']];
    el.innerHTML = '<h1>Betreiber</h1><div class="reihe" style="margin-bottom:12px">' + tabs.map(function (t) { return '<a class="knopf klein ' + (t[0] === tab ? '' : 'zwei') + '" href="#/betreiber?tab=' + t[0] + '">' + t[1] + '</a>'; }).join('') + '</div><div id="bInhalt"><div class="laden">Lädt …</div></div>';
    var b = $('#bInhalt');
    if (tab === 'konten') {
      var r = await sb.rpc('betreiber_uebersicht');
      if (r.error) { b.innerHTML = '<div class="fehler">' + esc(fehlerText(r.error)) + '</div>'; return; }
      var d = r.data || [];
      var summe = d.reduce(function (s, x) { return { v: s.v + +x.vollmachten_gesamt, u: s.u + +x.unterschrieben, m: s.m + +x.mitglieder }; }, { v: 0, u: 0, m: 0 });
      b.innerHTML = '<div class="raster" style="margin-bottom:14px">' + [['Konten', d.length], ['Nutzer', summe.m], ['Vollmachten', summe.v], ['Unterschrieben', summe.u]].map(function (k) { return '<div class="karte" style="margin:0"><div class="klein">' + k[0] + '</div><div style="font-size:26px;font-weight:800;color:var(--navy)">' + k[1] + '</div></div>'; }).join('') + '</div>' +
        '<div class="karte"><p class="klein">🔒 Du siehst nur Zahlen, keine Inhalte von Vollmachten.</p><div style="overflow:auto"><table class="liste"><thead><tr><th>Konto</th><th>Lizenz</th><th>Nutzer</th><th>Vollm.</th><th>Status</th><th></th></tr></thead><tbody>' +
        d.map(function (x) {
          var gueltig = x.lizenz_ende && new Date(x.lizenz_ende) > new Date();
          return '<tr' + (x.gesperrt ? ' style="background:#fff5f4"' : '') + '><td><b>' + esc(x.name) + '</b><div class="klein">' + esc(x.inhaber_email || '') + ' · seit ' + datum(x.erstellt_am) + '</div></td>' +
            '<td>' + esc(PLAN_NAME[x.lizenz_plan] || '–') + '<div class="klein" style="' + (gueltig ? '' : 'color:var(--rot)') + '">bis ' + datum(x.lizenz_ende) + '</div></td>' +
            '<td>' + x.mitglieder + '/' + x.max_mitglieder + '</td><td>' + x.vollmachten_gesamt + '<div class="klein">' + x.unterschrieben + ' unt.</div></td>' +
            '<td>' + (x.gesperrt ? '<span class="badge b-rot">Gesperrt</span><div class="klein">' + esc(x.sperr_grund) + '</div>' : x.vertragsende ? '<span class="badge b-ab">Endet ' + datum(x.vertragsende) + '</span>' : '<span class="badge b-ok">Aktiv</span>') + '</td>' +
            '<td style="text-align:right;white-space:nowrap"><button class="knopf klein" data-b="lizenz" data-id="' + x.org_id + '" data-n="' + esc(x.name) + '">Lizenz</button> ' +
            '<button class="knopf klein zwei" data-b="nutzer" data-id="' + x.org_id + '" data-n="' + esc(x.name) + '">Nutzer</button> ' +
            '<button class="knopf klein ' + (x.gesperrt ? 'zwei' : 'rot') + '" data-b="' + (x.gesperrt ? 'entsperren' : 'sperren') + '" data-id="' + x.org_id + '" data-n="' + esc(x.name) + '">' + (x.gesperrt ? 'Entsperren' : 'Sperren') + '</button></td></tr>';
        }).join('') + '</tbody></table></div></div>';
      $$('[data-b]', b).forEach(function (k) { k.onclick = function () { betreiberAktion(k.getAttribute('data-b'), k.getAttribute('data-id'), k.getAttribute('data-n')); }; });
    } else if (tab === 'meldungen' || tab === 'support') {
      var tabelle = tab === 'meldungen' ? 'meldungen' : 'support_anfragen';
      var r2 = await sb.from(tabelle).select('*').order('zeit', { ascending: false }).limit(200);
      var st = tab === 'meldungen' ? ['neu', 'in_pruefung', 'erledigt'] : ['neu', 'beantwortet', 'erledigt'];
      b.innerHTML = '<div class="karte">' + ((r2.data || []).length ? (r2.data || []).map(function (x) {
        return '<div style="border-bottom:1px solid var(--linie);padding:12px 0"><div class="reihe" style="justify-content:space-between"><b>#' + x.id + ' · ' + datum(x.zeit, true) + '</b>' +
          '<select data-s="' + x.id + '" style="max-width:170px">' + st.map(function (s) { return '<option' + (s === x.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
          (tab === 'meldungen' ? '<div class="klein">Dokument-ID: ' + esc(x.vollmacht_code || '–') + ' · Kontakt: ' + esc(x.kontakt || '–') + ' · Konto: ' + esc(x.org_id || '–') + '</div>' :
            '<div class="klein">Von: <a href="mailto:' + esc(x.email) + '">' + esc(x.email) + '</a> · ' + esc(x.betreff || '') + '</div>') +
          '<p style="white-space:pre-wrap;margin:8px 0 0">' + esc(x.nachricht) + '</p></div>';
      }).join('') : '<div class="leer">Keine Einträge.</div>') + '</div>';
      $$('[data-s]', b).forEach(function (s) { s.onchange = function () { sb.rpc(tab === 'meldungen' ? 'betreiber_meldung_status' : 'betreiber_support_status', { p_id: +s.getAttribute('data-s'), p_status: s.value }); }; });
    } else if (tab === 'protokoll') {
      var r3 = await sb.from('protokoll').select('zeit, aktion, ziel, org_id, akteur_id, details, ip').order('zeit', { ascending: false }).limit(300);
      b.innerHTML = '<div class="karte" style="overflow:auto"><table class="liste"><thead><tr><th>Zeit</th><th>Aktion</th><th>Ziel</th><th class="weg">Details</th><th class="weg">IP</th></tr></thead><tbody>' +
        (r3.data || []).map(function (x) { return '<tr><td class="klein" style="white-space:nowrap">' + datum(x.zeit, true) + '</td><td>' + esc(aktionName(x.aktion)) + '</td><td class="klein">' + esc(x.ziel || '') + '</td><td class="klein weg" style="max-width:280px;word-break:break-all">' + esc(JSON.stringify(x.details)) + '</td><td class="klein weg">' + esc(x.ip || '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
  }
  async function betreiberAktion(a, orgId, name) {
    var r;
    if (a === 'sperren') {
      var m = modal('<h2>„' + esc(name) + '“ sperren</h2><p>Gesperrte Konten können keine Vollmachten senden, offene Links funktionieren nicht mehr. Der Grund ist für den Kunden sichtbar.</p><label class="feld">Grund *</label><input id="sg" maxlength="300" placeholder="z. B. Verdacht auf Verstoß gegen § 6 AGB">' +
        '<div class="reihe" style="justify-content:flex-end;margin-top:14px"><button class="knopf zwei" data-zu>Abbrechen</button><button class="knopf rot" id="sok">Sperren</button></div><div class="fehler" id="sf"></div>');
      $('#sok', m).onclick = async function () {
        var x = await sb.rpc('betreiber_org_sperren', { p_org: orgId, p_sperren: true, p_grund: $('#sg', m).value.trim() });
        if (x.error) { $('#sf', m).textContent = fehlerText(x.error); return; } m.remove(); route();
      };
    } else if (a === 'entsperren') {
      if (!(await frage('Entsperren?', '„' + esc(name) + '“ wieder freigeben?', 'Entsperren'))) return;
      r = await sb.rpc('betreiber_org_sperren', { p_org: orgId, p_sperren: false, p_grund: null });
      if (r.error) modal('<p class="fehler">' + esc(fehlerText(r.error)) + '</p><button class="knopf" data-zu>OK</button>'); else route();
    } else if (a === 'lizenz') {
      var pl = einst.lizenz.plaene;
      var ml = modal('<h2>Lizenz für „' + esc(name) + '“</h2><p class="klein">Schließt nahtlos an eine laufende Lizenz an.</p>' +
        '<label class="feld">Plan</label><select id="lp">' + Object.keys(pl).map(function (k) { return '<option value="' + k + '">' + esc(pl[k].name) + ' (' + euro(pl[k].preis_netto) + ')</option>'; }).join('') + '<option value="test">Testphase verlängern</option></select>' +
        '<div class="zwei-sp"><div><label class="feld">Monate</label><input id="lm" type="number" value="12" min="1" max="24"></div><div><label class="feld">Rabatt %</label><input id="lr" type="number" value="0" min="0" max="100"></div></div>' +
        '<label class="feld">Preis netto (€)</label><input id="lpr" type="number" step="0.01"><label class="feld">Notiz (z. B. Rechnungsnummer)</label><input id="ln" maxlength="200">' +
        '<div class="reihe" style="justify-content:flex-end;margin-top:14px"><button class="knopf zwei" data-zu>Abbrechen</button><button class="knopf" id="lok">Freischalten</button></div><div class="fehler" id="lf2"></div>');
      function preis() { var p = pl[$('#lp', ml).value]; $('#lpr', ml).value = p ? (p.preis_netto * (1 - (+$('#lr', ml).value || 0) / 100)).toFixed(2) : '0'; }
      $('#lp', ml).onchange = preis; $('#lr', ml).oninput = preis; preis();
      $('#lok', ml).onclick = async function () {
        var x = await sb.rpc('betreiber_lizenz_vergeben', { p_org: orgId, p_plan: $('#lp', ml).value, p_monate: +$('#lm', ml).value, p_preis: +$('#lpr', ml).value || 0, p_rabatt: +$('#lr', ml).value || 0, p_notiz: $('#ln', ml).value || null });
        if (x.error) { $('#lf2', ml).textContent = fehlerText(x.error); return; } ml.remove(); route();
      };
    } else if (a === 'nutzer') {
      r = await sb.rpc('betreiber_nutzer', { p_org: orgId });
      var mn = modal('<h2>Nutzer von „' + esc(name) + '“</h2><table class="liste">' + (r.data || []).map(function (u) {
        return '<tr><td><b>' + esc(u.name || '–') + '</b><div class="klein">' + esc(u.email) + ' · ' + esc(u.rolle) + '</div></td><td>' + (u.gesperrt ? '<span class="badge b-rot">Gesperrt</span>' : u.aktiv ? '<span class="badge b-ok">Aktiv</span>' : '<span class="badge b-ab">Inaktiv</span>') + '</td>' +
          '<td style="text-align:right"><button class="knopf klein ' + (u.gesperrt ? 'zwei' : 'rot') + '" data-u="' + u.id + '" data-g="' + (u.gesperrt ? '0' : '1') + '">' + (u.gesperrt ? 'Entsperren' : 'Sperren') + '</button></td></tr>';
      }).join('') + '</table><label class="feld">Grund (bei Sperre)</label><input id="ug" maxlength="300"><div class="fehler" id="uf"></div><div class="reihe" style="justify-content:flex-end;margin-top:12px"><button class="knopf zwei" data-zu>Schließen</button></div>', true);
      $$('[data-u]', mn).forEach(function (k) {
        k.onclick = async function () {
          var x = await sb.rpc('betreiber_nutzer_sperren', { p_user: k.getAttribute('data-u'), p_sperren: k.getAttribute('data-g') === '1', p_grund: $('#ug', mn).value.trim() || null });
          if (x.error) { $('#uf', mn).textContent = fehlerText(x.error); return; } mn.remove(); betreiberAktion('nutzer', orgId, name);
        };
      });
    }
  }

  async function abmelden(e) { if (e && e.preventDefault) e.preventDefault(); await sb.auth.signOut(); sitzung = null; konto = null; location.hash = '#/'; route(); }

  // =====================================================================
  // Hilfe-Chat
  // =====================================================================
  var verlauf = [];
  var chat = $('#chat'), cv = $('#chatVerlauf');
  function blase(text, wer) { var d = document.createElement('div'); d.className = 'bl ' + wer; d.textContent = text; cv.appendChild(d); cv.scrollTop = cv.scrollHeight; return d; }
  function vorschlaege() {
    var v = ['Wie verschicke ich eine Vollmacht?', 'Wie erinnere ich einen Kunden?', 'Was kostet die Lizenz?', 'Wie lade ich Teammitglieder ein?', 'Wie lange werden Daten gespeichert?'];
    var d = document.createElement('div'); d.className = 'vorschlaege';
    v.forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = function () { d.remove(); senden(t); }; d.appendChild(b); });
    cv.appendChild(d);
  }
  $('#chatKnopf').onclick = function () {
    chat.classList.add('offen'); $('#chatKnopf').style.display = 'none';
    if (!verlauf.length) { var t = 'Hallo! 👋 Ich bin der Hilfe-Assistent. Wobei kann ich helfen? Bitte schreib keine Daten deiner Kunden in den Chat.'; blase(t, 'bot'); verlauf.push({ rolle: 'bot', text: t }); vorschlaege(); }
    $('#chatEingabe').focus();
  };
  $('#chatZu').onclick = function () { chat.classList.remove('offen'); $('#chatKnopf').style.display = ''; };
  $('#chatForm').onsubmit = function (e) { e.preventDefault(); var t = $('#chatEingabe').value.trim(); if (t) { $('#chatEingabe').value = ''; senden(t); } };
  async function senden(t) {
    blase(t, 'ich'); verlauf.push({ rolle: 'ich', text: t });
    var w = blase('…', 'bot');
    var r = await sb.functions.invoke('support', { body: { aktion: 'chat', verlauf: verlauf.slice(-10) } });
    var a = (r.data && r.data.text) || 'Ich bin gerade nicht erreichbar. Tippe auf „Nachricht an den Support“, dann meldet sich ein Mensch.';
    w.textContent = a; verlauf.push({ rolle: 'bot', text: a });
  }
  $('#chatSupport').onclick = function () {
    var m = modal('<h2>Nachricht an den Support</h2><p class="klein">Wir antworten per E-Mail, in der Regel innerhalb eines Werktags. Der bisherige Chat wird mitgeschickt.</p>' +
      '<label class="feld">Deine E-Mail-Adresse *</label><input id="sEmail" type="email" value="' + esc((konto && konto.profil.email) || '') + '">' +
      '<label class="feld">Betreff</label><input id="sBetreff" maxlength="200"><label class="feld">Nachricht *</label><textarea id="sText" maxlength="5000"></textarea>' +
      '<div class="reihe" style="justify-content:flex-end;margin-top:12px"><button class="knopf zwei" data-zu>Abbrechen</button><button class="knopf" id="sOk">Senden</button></div><div class="fehler" id="sF"></div>');
    $('#sOk', m).onclick = async function () {
      var k = this; k.disabled = true;
      var r = await sb.functions.invoke('support', { body: { aktion: 'ticket', email: $('#sEmail', m).value.trim(), betreff: $('#sBetreff', m).value.trim(), nachricht: $('#sText', m).value.trim(), verlauf: verlauf } });
      var fe = r.error ? await funktionsFehler(r) : r.data && r.data.fehler;
      k.disabled = false;
      if (fe) { $('#sF', m).textContent = fe; return; }
      m.querySelector('.karte').innerHTML = '<div class="fertig"><div class="haken">✓</div><h2>Nachricht gesendet</h2><p>Deine Anfragenummer: <b>#' + r.data.nummer + '</b>. Wir melden uns per E-Mail.</p><button class="knopf" id="sz">Schließen</button></div>';
      $('#sz', m).onclick = function () { m.remove(); };
    };
  };

  // ---------- Start ----------
  sb.auth.onAuthStateChange(function (ev, s) {
    sitzung = s;
    if (ev === 'PASSWORD_RECOVERY') location.hash = '#/neues-passwort';
    if (ev === 'SIGNED_OUT') { konto = null; navZeichnen(); }
  });
  sb.auth.getSession().then(function (r) { sitzung = r.data.session; route(); });
})();
