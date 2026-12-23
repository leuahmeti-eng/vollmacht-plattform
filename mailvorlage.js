// Gestaltete E-Mail für Vollmacht-Links (wird für Browser und Server-Funktion erzeugt)
// d = { art: 'neu'|'erinnern', kunde, link, gueltigBis, bev: {name, person, strasse, plz_ort, telefon}, signatur, logoUrl }
function mailVorlage(d) {
  var e = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var bev = d.bev || {};
  var A = /^#[0-9a-f]{6}$/i.test(String(d.farbe || '')) ? d.farbe : '#0F8A7E';
  var N = /^#[0-9a-f]{6}$/i.test(String(d.farbeDunkel || '')) ? d.farbeDunkel : '#0B2238';
  var erinnern = d.art === 'erinnern';
  var betreff = (erinnern ? 'Erinnerung: Ihre Vollmacht' : 'Ihre Vollmacht zum Unterschreiben') + (bev.name ? ' – ' + bev.name : '');
  var einleitung = erinnern
    ? 'kurze Erinnerung: Ihre Vollmacht wartet noch auf Ihre Unterschrift. Es dauert nur eine Minute – einfach öffnen, kurz prüfen und mit dem Finger unterschreiben.'
    : 'hier ist Ihre Vollmacht zum digitalen Unterschreiben. Einfach öffnen, kurz prüfen und mit dem Finger unterschreiben – ganz ohne Ausdrucken.';
  var adresse = [bev.strasse, bev.plz_ort].filter(Boolean).join(', ');
  var zusatz = String(d.signatur || '').split(/\r?\n/).map(function (z) { return z.trim(); }).filter(Boolean).slice(0, 8);
  var sigZeilen = []
    .concat(bev.person ? ['<b style="color:' + N + '">' + e(bev.person) + '</b>', e(bev.name)] : ['<b style="color:' + N + '">' + e(bev.name) + '</b>'])
    .concat(adresse ? [e(adresse)] : [])
    .concat(bev.telefon ? ['Tel. ' + e(bev.telefon)] : [])
    .concat(zusatz.map(e));
  var kopf = d.logoUrl
    ? '<img src="' + e(d.logoUrl) + '" alt="' + e(bev.name) + '" style="display:block;max-height:90px;max-width:320px;border:0">'
    : '<div style="font-size:20px;font-weight:bold;color:' + N + '">' + e(bev.name) + '</div>';
  var font = "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  var html =
    '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + e(betreff) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#eef1f5">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f5;padding:24px 10px"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;' + font + ';color:#1b2430">' +
    '<tr><td style="padding:22px 26px 14px">' + kopf + '</td></tr>' +
    '<tr><td style="height:4px;background:' + A + ';font-size:0;line-height:0">&nbsp;</td></tr>' +
    '<tr><td style="padding:24px 26px 6px;font-size:16px;line-height:1.55">' +
    '<p style="margin:0 0 14px">Guten Tag ' + e(d.kunde) + ',</p>' +
    '<p style="margin:0 0 22px">' + e(einleitung) + '</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="border-radius:12px;background:' + A + '">' +
    '<a href="' + e(d.link) + '" style="display:inline-block;padding:15px 26px;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:12px">✍️ Jetzt Vollmacht unterschreiben</a>' +
    '</td></tr></table>' +
    '<p style="margin:0 0 6px;font-size:13px;color:#5b6573">Der Knopf funktioniert nicht? Diesen Link öffnen:<br><a href="' + e(d.link) + '" style="color:' + A + ';word-break:break-all">' + e(d.link) + '</a></p>' +
    (d.gueltigBis ? '<p style="margin:0 0 6px;font-size:13px;color:#5b6573">Der Link ist gültig bis ' + e(d.gueltigBis) + '.</p>' : '') +
    '</td></tr>' +
    '<tr><td style="padding:18px 26px 24px;font-size:15px;line-height:1.55">' +
    '<p style="margin:0 0 10px">Viele Grüße</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-left:3px solid ' + A + ';padding:2px 0 2px 12px;font-size:14px;line-height:1.6;color:#333">' +
    sigZeilen.join('<br>') + '</td></tr></table>' +
    '</td></tr>' +
    '<tr><td style="background:#f6f8fa;padding:14px 26px;font-size:11.5px;line-height:1.5;color:#7a8492">' +
    'Sie können die Vollmacht jederzeit widerrufen – über den Link oben' + (bev.telefon ? ' oder per SMS/WhatsApp an ' + e(bev.telefon) : '') + '.<br>Versendet mit Vollmacht mit Leo.' +
    '</td></tr></table></td></tr></table></body></html>';
  var text = 'Guten Tag ' + d.kunde + ',\n\n' + einleitung + '\n\n👉 Hier unterschreiben:\n' + d.link + '\n' +
    (d.gueltigBis ? '(gültig bis ' + d.gueltigBis + ')\n' : '') + '\nViele Grüße\n' +
    [bev.person, bev.name, adresse, bev.telefon ? 'Tel. ' + bev.telefon : ''].filter(Boolean).concat(zusatz).join('\n');
  return { betreff: betreff, html: html, text: text };
}

window.mailVorlage = mailVorlage;
