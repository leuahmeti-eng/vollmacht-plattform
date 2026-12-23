// Öffentliche Unterschriftsseite für Vollmachtgeber (ohne Login)
// Aufruf: window.zeigeUnterschrift(code, el)
(function () {
  'use strict';

  var EINLEITUNG = 'Hiermit bevollmächtige ich den unten genannten Bevollmächtigten, mich in allen Angelegenheiten meiner Energieversorgung zu vertreten – für alle meine bestehenden und zukünftigen Lieferstellen.';
  var PUNKTE = [
    ['Informationen einholen', 'Der Bevollmächtigte darf bei meinen Netzbetreibern und Energielieferanten Informationen zu meiner Belieferung und meinem Anschluss anfordern – insbesondere Verbrauchsdaten (Lastprofile) und bestehende Verträge.'],
    ['Angebote einholen', 'Er darf – auch online – Angebote für meine Energielieferung einholen und die dafür nötigen Daten von mir weitergeben.'],
    ['Verträge kündigen und abschließen', 'Er darf in meinem Namen bestehende Energieliefer-, Netznutzungs-, Netzanschluss- und Anschlussnutzungsverträge kündigen und neue abschließen. Dazu darf er alle nötigen Erklärungen abgeben und entgegennehmen.'],
    ['Auskunft erlaubt', 'Meine Netzbetreiber und Energielieferanten dürfen dem Bevollmächtigten im Rahmen dieser Vollmacht Auskunft geben. Ich entbinde sie insoweit von ihrer Verschwiegenheitspflicht.'],
    ['Spartipps', 'Ich bin einverstanden, vom Bevollmächtigten über weitere Einsparmöglichkeiten informiert zu werden.']
  ];
  var PUNKTE_PRIVAT = [PUNKTE[0], PUNKTE[1], ['Bestehende Verträge kündigen', 'Er darf in meinem Namen meine bestehenden Energielieferverträge kündigen und dafür alle nötigen Erklärungen abgeben und entgegennehmen. Neue Lieferverträge schließe ich selbst ab.'], PUNKTE[3], PUNKTE[4]];
  var ZUSATZ = [
    ['zaehler_strom', 'Zählernr. Strom'], ['zaehler_gas', 'Zählernr. Gas'], ['malo_id', 'Marktlokations-ID'],
    ['geburtsdatum', 'Geburtsdatum'], ['kundennummer', 'Kundennr. Versorger'], ['vertragskonto', 'Vertragskonto']
  ];

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function datum(iso, mitZeit) {
    if (!iso) return '';
    var o = { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' };
    if (mitZeit) { o.hour = '2-digit'; o.minute = '2-digit'; }
    try { return new Intl.DateTimeFormat('de-DE', o).format(new Date(iso)) + (mitZeit ? ' Uhr' : ''); }
    catch (e) { return String(iso).slice(0, 10); }
  }
  function waNummer(tel) {
    var n = String(tel || '').replace(/[^\d+]/g, '');
    if (n.indexOf('+') === 0) n = n.substring(1);
    else if (n.indexOf('00') === 0) n = n.substring(2);
    else if (n.indexOf('0') === 0) n = '49' + n.substring(1);
    return n;
  }
  function smsNummer(tel) { return String(tel || '').replace(/[^\d+]/g, ''); }
  function apiPost(pfad, body) {
    var C = window.CONFIG || {};
    return fetch(C.SUPABASE_URL + '/functions/v1/' + pfad, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': C.SUPABASE_KEY, 'Authorization': 'Bearer ' + C.SUPABASE_KEY },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok && !j.fehler) j.fehler = 'Es ist ein Fehler aufgetreten (' + r.status + '). Bitte erneut versuchen.';
        return j;
      });
    }).catch(function () { return { fehler: 'Keine Verbindung. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.' }; });
  }
  // Branding des Vertrieblers (Farben, Rahmen) auf die Seite anwenden
  function hex(h, ersatz) { return /^#[0-9a-f]{6}$/i.test(String(h || '')) ? h : ersatz; }
  function designAnwenden(d) {
    var ds = (d.bev && d.bev.design) || {};
    var a = hex(ds.akzent, '#0F8A7E'), n = hex(ds.dunkel, '#0B2238');
    var root = document.documentElement.style;
    root.setProperty('--teal', a); root.setProperty('--navy', n);
    root.setProperty('--teal2', a + '1f');
  }
  function rahmenStil(d) {
    var r = ((d.bev && d.bev.design) || {}).rahmen;
    if (r === 'duenn') return ' style="border:1px solid #cdd5df"';
    if (r === 'akzent') return ' style="border:2.5px solid var(--teal)"';
    if (r === 'doppelt') return ' style="border:3px double var(--teal);outline:1px solid var(--teal);outline-offset:4px"';
    return '';
  }
  function bevKopf(d) {
    var bev = d.bev || {};
    var ut = ((bev.design || {}).untertitel || 'Energieversorgung');
    var marke = d.logo && /^data:image\/(png|jpeg);base64,/.test(d.logo)
      ? '<img src="' + esc(d.logo) + '" alt="' + esc(bev.name) + '">'
      : '<b style="font-size:19px;color:var(--navy)">' + esc(bev.name) + '</b>';
    return '<div class="dkopf"><div>' + marke + '</div><div class="t" style="margin-left:auto"><b>Vollmacht</b><span>' + esc(ut.toUpperCase()) + '</span></div></div><div class="akz"></div>';
  }
  function kontaktText(bev) {
    bev = bev || {};
    return esc(bev.name || 'Ihrem Ansprechpartner') + (bev.telefon ? ' (Tel. <a href="tel:' + esc(smsNummer(bev.telefon)) + '">' + esc(bev.telefon) + '</a>)' : '');
  }

  // ---------- Fuß: Datenschutz + Missbrauch melden ----------
  function fuss(code) {
    return '<div class="klein" style="text-align:center;margin:18px 0 6px">' +
      '<a href="#" data-a="ds">Datenschutz</a> · <a href="#" data-a="missbrauch">Missbrauch melden</a></div>' +
      '<div id="fussBereich"></div>';
  }
  function fussAktiv(el, code) {
    var bereich = el.querySelector('#fussBereich');
    el.querySelector('[data-a="ds"]').onclick = function (e) {
      e.preventDefault();
      var R = window.RECHT && window.RECHT.datenschutz;
      bereich.innerHTML = '<div class="karte recht">' + (R ? R.html : '<p>Datenschutzhinweise nicht verfügbar.</p>') +
        '<button class="knopf zwei" type="button" data-a="zu">Schließen</button></div>';
      bereich.querySelector('[data-a="zu"]').onclick = function () { bereich.innerHTML = ''; };
      bereich.scrollIntoView({ behavior: 'smooth' });
    };
    el.querySelector('[data-a="missbrauch"]').onclick = function (e) {
      e.preventDefault();
      bereich.innerHTML = '<div class="karte"><h2>Missbrauch melden</h2>' +
        '<p class="klein">Sie haben diese Vollmacht nicht angefordert oder wurden getäuscht? Teilen Sie es uns mit. Wir prüfen jeden Hinweis.</p>' +
        '<label class="feld" for="mbText">Was ist passiert?</label><textarea id="mbText" maxlength="3000"></textarea>' +
        '<label class="feld" for="mbKontakt">Ihre Telefonnummer oder E-Mail (freiwillig, für Rückfragen)</label><input id="mbKontakt" maxlength="200">' +
        '<div class="reihe" style="margin-top:14px"><button class="knopf" type="button" id="mbSenden">Meldung senden</button>' +
        '<button class="knopf zwei" type="button" id="mbZu">Abbrechen</button></div><div class="fehler" id="mbFehler"></div></div>';
      bereich.querySelector('#mbZu').onclick = function () { bereich.innerHTML = ''; };
      bereich.querySelector('#mbSenden').onclick = function () {
        var t = bereich.querySelector('#mbText').value.trim(), f = bereich.querySelector('#mbFehler'), k = this;
        f.textContent = '';
        if (!t) { f.textContent = 'Bitte beschreiben Sie kurz, was passiert ist.'; return; }
        k.disabled = true; k.textContent = 'Wird gesendet …';
        window.sb.rpc('missbrauch_melden', { p_code: code, p_nachricht: t, p_kontakt: bereich.querySelector('#mbKontakt').value.trim() || null })
          .then(function (r) {
            if (r.error) { k.disabled = false; k.textContent = 'Meldung senden'; f.textContent = r.error.message || 'Senden fehlgeschlagen.'; return; }
            bereich.innerHTML = '<div class="karte fertig"><div class="haken">✓</div><h2>Vielen Dank</h2><p class="klein">Ihre Meldung ist eingegangen. Wir prüfen den Fall.</p></div>';
          });
      };
      bereich.scrollIntoView({ behavior: 'smooth' });
    };
  }

  function karte(el, code, d, symbol, titel, text) {
    el.innerHTML = '<div style="max-width:760px;margin:0 auto">' +
      '<div class="karte fertig">' + (symbol ? '<div class="haken"' + (symbol === '!' ? ' style="background:#9aa6b4"' : '') + '>' + symbol + '</div>' : '') +
      '<h2>' + esc(titel) + '</h2><p class="klein" style="font-size:15px;line-height:1.5">' + text + '</p></div>' + fuss(code) + '</div>';
    fussAktiv(el, code);
  }

  // ---------- Ansicht: offen (lesen + unterschreiben) ----------
  function zeigeOffen(el, code, d) {
    var k = d.kunde || {}, bev = d.bev || {}, z = k.zusatz || {};
    var zeile = function (a, b) { return b ? '<tr><td>' + esc(a) + '</td><td><b>' + esc(b) + '</b></td></tr>' : ''; };
    var kundeRows = zeile('Name / Firma', k.name) + zeile('Straße', k.strasse) + zeile('PLZ / Ort', k.plz_ort) +
      zeile('Telefon', k.telefon) + zeile('E-Mail', k.email);
    ZUSATZ.forEach(function (p) { kundeRows += zeile(p[1], z[p[0]]); });
    var bevRows = zeile('Name', bev.name) + zeile('Ansprechpartner', bev.person) +
      zeile('Anschrift', [bev.strasse, bev.plz_ort].filter(Boolean).join(', ')) + zeile('Telefon', bev.telefon);
    var widerrufAn = [bev.name, bev.strasse, bev.plz_ort, bev.telefon ? 'Tel. ' + bev.telefon : ''].filter(Boolean).map(esc).join(' · ');
    var ortVorschlag = String(k.plz_ort || '').replace(/^\s*\d{4,5}\s*/, '').trim();

    el.innerHTML = '<div style="max-width:760px;margin:0 auto">' +
      '<div id="formular">' +
      ((bev.design || {}).begruessung ? '<div class="karte" style="border-left:4px solid var(--teal)"><p style="margin:0;line-height:1.5;white-space:pre-line">' + esc(bev.design.begruessung) + '</p><p class="klein" style="margin:6px 0 0">' + esc(bev.person || bev.name) + '</p></div>' : '') +
      '<div class="karte"><h2>1. Vollmacht lesen</h2><p class="klein" style="font-size:14px;margin:0">Bitte prüfen Sie Ihre Daten. Bei Fehlern melden Sie sich bitte bei ' + kontaktText(bev) + '.</p></div>' +
      '<div class="karte dok"' + rahmenStil(d) + '>' + bevKopf(d) +
      '<p>' + esc(EINLEITUNG.replace(/bestehenden und zukünftigen Lieferstellen\.$/, '')) + '<b>bestehenden und zukünftigen Lieferstellen</b>.</p>' +
      '<div class="boxen2"><div class="dbox"><div class="bt">Vollmachtgeber (Kunde)</div><table>' + kundeRows + '</table></div>' +
      '<div class="dbox ak"><div class="bt">Bevollmächtigter</div><table>' + bevRows + '</table></div></div>' +
      '<h3 style="margin:18px 0 6px">Was die Vollmacht erlaubt</h3>' +
      (d.kundentyp === 'privat' ? PUNKTE_PRIVAT : PUNKTE).map(function (p, i) { return '<div class="punkt"><div class="n">' + (i + 1) + '</div><div><b>' + esc(p[0]) + '</b><br>' + esc(p[1]) + '</div></div>'; }).join('') +
      '<div class="widerruf"><b>Widerruf:</b> Ich kann diese Vollmacht jederzeit in Textform widerrufen (z. B. per SMS, WhatsApp oder Brief) an: ' + widerrufAn + '</div>' +
      ((bev.design || {}).fusszeile ? '<p class="klein" style="text-align:center;margin:14px 0 0">' + esc(bev.design.fusszeile) + '</p>' : '') +
      '</div>' +
      '<div class="karte"><h2>2. Unterschreiben</h2>' +
      '<label class="feld" for="ort">Ort</label><input type="text" id="ort" maxlength="80" autocomplete="address-level2" value="' + esc(ortVorschlag) + '">' +
      '<label class="check"><input type="checkbox" id="gelesen"><span>Ich habe die Vollmacht gelesen und erteile sie hiermit.</span></label>' +
      '<label class="feld">Ihre Unterschrift</label>' +
      '<div class="vorschau" id="vorschau" role="button" tabindex="0">✍️ Hier tippen, um zu unterschreiben</div>' +
      '<div class="reihe" style="justify-content:space-between;margin-top:6px"><span class="klein">Datum und Uhrzeit werden automatisch ergänzt.</span>' +
      '<button class="knopf zwei klein" id="aendern" type="button" style="display:none">Ändern</button></div>' +
      '<button class="knopf gross" id="senden" type="button" style="margin-top:16px">Vollmacht verbindlich unterschreiben</button>' +
      '<div class="fehler" id="fehler"></div>' +
      (d.gueltig_bis ? '<p class="klein" style="margin-top:12px">Dieser Link ist gültig bis ' + esc(datum(d.gueltig_bis)) + '.</p>' : '') +
      '</div></div>' +
      '<div id="danke" style="display:none"></div>' +
      fuss(code) + '</div>' +
      '<div id="overlay"><div class="ovkopf">Bitte hier unterschreiben<small>Mit dem Finger im Feld unterschreiben. Tipp: Handy quer halten für mehr Platz.</small></div>' +
      '<div class="ovflaeche" id="flaeche"><div class="padlinie"></div><div class="padhinweis" id="padhinweis">Hier unterschreiben</div><canvas id="pad"></canvas></div>' +
      '<div class="ovfuss"><button class="k2" id="loeschen" type="button">Löschen</button><button class="k1" id="uebernehmen" type="button">Übernehmen</button></div></div>';
    fussAktiv(el, code);

    // ----- Signatur (bewährte Logik aus der bisherigen Version) -----
    var canvas = el.querySelector('#pad');
    var ctx = canvas.getContext('2d');
    var overlay = el.querySelector('#overlay');
    var hinweis = el.querySelector('#padhinweis');
    var hatTinte = false, malt = false, letzter = null, unterschrift = null;

    function groesse() {
      var dpr = Math.max(window.devicePixelRatio || 1, 1);
      var r = canvas.getBoundingClientRect();
      if (r.width < 20 || r.height < 20) return false;
      if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) {
        canvas.width = Math.round(r.width * dpr);
        canvas.height = Math.round(r.height * dpr);
        hatTinte = false;
        hinweis.style.display = '';
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f4d'; ctx.fillStyle = '#0b1f4d'; ctx.lineWidth = 2.8;
      return true;
    }
    function pos(x, y) { var r = canvas.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; }
    function start(x, y) {
      groesse(); malt = true; letzter = pos(x, y);
      ctx.beginPath(); ctx.arc(letzter.x, letzter.y, 1.3, 0, Math.PI * 2); ctx.fill();
      hatTinte = true; hinweis.style.display = 'none';
    }
    function zieh(x, y) {
      if (!malt) return;
      var p = pos(x, y), mx = (letzter.x + p.x) / 2, my = (letzter.y + p.y) / 2;
      ctx.beginPath(); ctx.moveTo(letzter.x, letzter.y); ctx.quadraticCurveTo(letzter.x, letzter.y, mx, my); ctx.lineTo(p.x, p.y); ctx.stroke();
      letzter = p;
    }
    function ende() { malt = false; }

    canvas.addEventListener('touchstart', function (e) { e.preventDefault(); var t = e.touches[0]; start(t.clientX, t.clientY); }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { e.preventDefault(); var t = e.touches[0]; zieh(t.clientX, t.clientY); }, { passive: false });
    canvas.addEventListener('touchend', function (e) { e.preventDefault(); ende(); }, { passive: false });
    canvas.addEventListener('touchcancel', ende);
    canvas.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') return; e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } start(e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') return; zieh(e.clientX, e.clientY); });
    ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function (e) { if (e.pointerType !== 'touch') ende(); }); });
    overlay.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

    var gescrollt = 0;
    function oeffnen() {
      gescrollt = window.pageYOffset || 0;
      overlay.className = 'offen';
      document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
      var versuche = 0;
      (function warte() { if (!groesse() && versuche++ < 30) requestAnimationFrame(warte); })();
    }
    function schliessen() {
      overlay.className = '';
      document.documentElement.style.overflow = ''; document.body.style.overflow = '';
      window.scrollTo(0, gescrollt);
    }
    function onResize() { if (overlay.className === 'offen') groesse(); }
    window.addEventListener('resize', onResize);

    var vorschau = el.querySelector('#vorschau');
    vorschau.onclick = oeffnen;
    vorschau.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); oeffnen(); } };
    el.querySelector('#aendern').onclick = oeffnen;
    el.querySelector('#loeschen').onclick = function () {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.restore();
      hatTinte = false; hinweis.style.display = '';
    };
    el.querySelector('#uebernehmen').onclick = function () {
      if (!hatTinte) { schliessen(); return; }
      unterschrift = export_();
      vorschau.textContent = '';
      var img = document.createElement('img'); img.src = unterschrift; img.alt = 'Unterschrift'; vorschau.appendChild(img);
      el.querySelector('#aendern').style.display = '';
      schliessen();
    };

    function export_() {
      var W = canvas.width, H = canvas.height, px = ctx.getImageData(0, 0, W, H).data;
      var x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (var y = 0; y < H; y += 2) for (var x = 0; x < W; x += 2) {
        if (px[(y * W + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
      var rand = Math.round(Math.max(x1 - x0, y1 - y0) * 0.08) + 10;
      x0 = Math.max(0, x0 - rand); y0 = Math.max(0, y0 - rand); x1 = Math.min(W - 1, x1 + rand); y1 = Math.min(H - 1, y1 + rand);
      var sw = x1 - x0 + 1, sh = y1 - y0 + 1;
      if (sw < sh * 3) { var neu = Math.min(W, Math.round(sh * 3)); var cx = x0 + sw / 2; x0 = Math.max(0, Math.round(cx - neu / 2)); sw = Math.min(W - x0, neu); }
      var w = Math.min(sw, 900), h = Math.round(sh * w / sw);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var kx = c.getContext('2d'); kx.fillStyle = '#fff'; kx.fillRect(0, 0, w, h); kx.drawImage(canvas, x0, y0, sw, sh, 0, 0, w, h);
      return c.toDataURL('image/png');
    }

    var knopf = el.querySelector('#senden'), fehler = el.querySelector('#fehler');
    knopf.onclick = function () {
      fehler.textContent = '';
      var ort = el.querySelector('#ort').value.trim();
      if (!ort) { fehler.textContent = 'Bitte geben Sie den Ort an.'; return; }
      if (!el.querySelector('#gelesen').checked) { fehler.textContent = 'Bitte bestätigen Sie, dass Sie die Vollmacht gelesen haben.'; return; }
      if (!unterschrift) { fehler.textContent = 'Bitte tippen Sie auf das Unterschriftsfeld und unterschreiben Sie.'; return; }
      knopf.disabled = true; knopf.textContent = 'Wird gespeichert …';
      apiPost('unterschreiben', { code: code, unterschrift: unterschrift, ort: ort, bestaetigt: true }).then(function (res) {
        if (!res || !res.ok) {
          knopf.disabled = false; knopf.textContent = 'Vollmacht verbindlich unterschreiben';
          fehler.textContent = (res && res.fehler) || 'Es ist ein Fehler aufgetreten. Bitte erneut versuchen.';
          return;
        }
        window.removeEventListener('resize', onResize);
        zeigeDanke(el, code, d, res);
      });
    };
  }

  function zeigeDanke(el, code, d, res) {
    var bev = d.bev || {};
    el.querySelector('#formular').style.display = 'none';
    var danke = el.querySelector('#danke');
    danke.style.display = '';
    danke.innerHTML = '<div class="karte fertig"><div class="haken">✓</div><h2>Vielen Dank!</h2>' +
      '<p style="line-height:1.5">Ihre Vollmacht für <b>' + esc(bev.name) + '</b> wurde unterschrieben.</p>' +
      (res.pdf ? '<button class="knopf gross" id="pdfSpeichern" type="button" style="margin:10px 0 6px">📄 Meine Vollmacht als PDF speichern</button>' : '') +
      '<p class="klein" style="font-size:14px">' + (res.mail_kunde ? 'Eine Kopie haben wir Ihnen außerdem per E-Mail geschickt.' : 'Bitte speichern Sie Ihr Exemplar jetzt.') + '</p></div>' +
      '<div class="karte"><h3>Widerruf</h3><p class="klein" style="font-size:14px;line-height:1.5;margin:0">Sie können die Vollmacht jederzeit widerrufen: Öffnen Sie dazu einfach diesen Link erneut oder schreiben Sie per SMS oder WhatsApp an ' + kontaktText(bev) + '.</p></div>';
    if (res.pdf) {
      danke.querySelector('#pdfSpeichern').onclick = function () {
        var bin = atob(res.pdf), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        var a = document.createElement('a'); a.href = url; a.download = res.dateiname || 'Vollmacht.pdf';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      };
    }
    window.scrollTo(0, 0);
  }

  // ---------- Ansicht: unterschrieben (mit Widerruf) ----------
  function zeigeUnterschrieben(el, code, d) {
    var bev = d.bev || {};
    var am = datum(d.unterschrieben_am);
    var text = 'Hiermit widerrufe ich, ' + (d.kunde_name || '') + ', meine Vollmacht vom ' + am + ' (Dokument-ID ' + (d.code || code) + ').';
    var wa = bev.telefon ? 'https://wa.me/' + waNummer(bev.telefon) + '?text=' + encodeURIComponent(text) : '';
    var sms = bev.telefon ? 'sms:' + smsNummer(bev.telefon) + '?&body=' + encodeURIComponent(text) : '';
    el.innerHTML = '<div style="max-width:760px;margin:0 auto">' +
      '<div class="karte dok">' + bevKopf(d) + '<div class="fertig" style="padding:14px 6px"><div class="haken">✓</div>' +
      '<h2>Bereits unterschrieben</h2><p style="line-height:1.5;margin:0">Diese Vollmacht wurde am <b>' + esc(am) + '</b> unterschrieben. Vielen Dank!</p></div></div>' +
      '<div class="karte" id="wrBereich"><h2>Vollmacht widerrufen</h2>' +
      '<p style="line-height:1.5;margin-top:0">Sie können diese Vollmacht jederzeit ohne Angabe von Gründen widerrufen. Danach darf ' + esc(bev.name || 'der Bevollmächtigte') + ' nicht mehr in Ihrem Namen handeln.</p>' +
      '<button class="knopf rot gross" type="button" id="wrStart">Jetzt hier widerrufen</button>' +
      (bev.telefon ? '<div class="teilen"><a class="knopf wa" href="' + esc(wa) + '" target="_blank" rel="noopener">Per WhatsApp widerrufen</a>' +
        '<a class="knopf sms" href="' + esc(sms) + '">Per SMS widerrufen</a></div>' +
        '<p class="klein" style="margin-top:10px">Bei WhatsApp oder SMS trägt ' + esc(bev.name || 'der Bevollmächtigte') + ' den Widerruf selbst ein.</p>' : '') +
      '</div>' + fuss(code) + '</div>';
    fussAktiv(el, code);

    var bereich = el.querySelector('#wrBereich');
    el.querySelector('#wrStart').onclick = function () {
      bereich.innerHTML = '<h2>Widerruf bestätigen</h2>' +
        '<label class="feld" for="wrGrund">Grund (freiwillig)</label><textarea id="wrGrund" maxlength="500" style="min-height:80px"></textarea>' +
        '<label class="check"><input type="checkbox" id="wrOk"><span>Ich widerrufe die Vollmacht für ' + esc(bev.name || 'den Bevollmächtigten') + '.</span></label>' +
        '<div class="reihe"><button class="knopf rot" type="button" id="wrSenden">Widerruf absenden</button>' +
        '<button class="knopf zwei" type="button" id="wrAbbruch">Abbrechen</button></div><div class="fehler" id="wrFehler"></div>';
      bereich.querySelector('#wrAbbruch').onclick = function () { zeigeUnterschrieben(el, code, d); };
      bereich.querySelector('#wrSenden').onclick = function () {
        var f = bereich.querySelector('#wrFehler'), k = this;
        f.textContent = '';
        if (!bereich.querySelector('#wrOk').checked) { f.textContent = 'Bitte bestätigen Sie den Widerruf mit dem Häkchen.'; return; }
        k.disabled = true; k.textContent = 'Wird gesendet …';
        apiPost('vollmacht', { aktion: 'widerruf', code: code, grund: bereich.querySelector('#wrGrund').value.trim() }).then(function (res) {
          if (!res || !res.ok) {
            k.disabled = false; k.textContent = 'Widerruf absenden';
            f.textContent = (res && res.fehler) || 'Der Widerruf konnte nicht gesendet werden. Bitte erneut versuchen.';
            return;
          }
          var obenKarte = el.querySelector('.karte.dok');
          if (obenKarte) obenKarte.style.display = 'none';
          bereich.className = 'karte fertig';
          bereich.innerHTML = '<div class="haken">✓</div><h2>Widerruf eingegangen</h2><p style="line-height:1.5">Ihre Vollmacht ist ab sofort widerrufen. ' +
            esc(bev.name || 'Der Bevollmächtigte') + (res.gemailt ? ' wurde per E-Mail benachrichtigt' : ' sieht den Widerruf in seiner Übersicht') +
            ' und darf nicht mehr in Ihrem Namen handeln.</p>';
          window.scrollTo(0, 0);
        });
      };
      bereich.scrollIntoView({ behavior: 'smooth' });
    };
  }

  // ---------- Einstieg ----------
  window.zeigeUnterschrift = async function (code, el, linkName) {
    el.innerHTML = '<div class="laden">Vollmacht wird geladen …</div>';
    var d = null;
    try {
      var r = await window.sb.rpc('vollmacht_oeffnen', { p_code: code });
      if (r.error) throw r.error;
      d = r.data;
    } catch (e) {
      karte(el, code, {}, '!', 'Keine Verbindung', 'Die Vollmacht konnte nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung und laden Sie die Seite neu.');
      return;
    }
    d = d || { status: 'ungueltig' };
    // Link mit Namen (…/name/CODE): Name muss zum Absender passen
    if (linkName && d.bev && (d.bev.link_name || '') !== linkName) d = { status: 'ungueltig' };
    designAnwenden(d);
    var bev = d.bev || {};
    switch (d.status) {
      case 'offen': zeigeOffen(el, code, d); break;
      case 'unterschrieben': zeigeUnterschrieben(el, code, d); break;
      case 'widerrufen':
        karte(el, code, d, '✓', 'Vollmacht widerrufen', 'Diese Vollmacht wurde am <b>' + esc(datum(d.widerrufen_am)) + '</b> widerrufen. ' + esc(bev.name || 'Der Bevollmächtigte') + ' darf nicht mehr in Ihrem Namen handeln.');
        break;
      case 'abgelaufen':
        karte(el, code, d, '!', 'Link abgelaufen', 'Dieser Link ist abgelaufen (30 Tage). Bitte fordern Sie bei ' + kontaktText(bev) + ' einen neuen Link an.');
        break;
      case 'gesperrt':
        karte(el, code, d, '!', 'Derzeit nicht verfügbar', 'Diese Vollmacht ist derzeit nicht verfügbar. Bitte wenden Sie sich an Ihren Ansprechpartner.');
        break;
      default:
        karte(el, code, d, '!', 'Vollmacht nicht gefunden', 'Der Link ist ungültig. Bitte prüfen Sie, ob Sie ihn vollständig geöffnet haben, oder wenden Sie sich an Ihren Ansprechpartner.');
    }
  };
})();
