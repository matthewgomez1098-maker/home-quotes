(function () {
  var C = window.HQ_CONFIG || {};
  var root = document.documentElement;

  /* ---------- language: ?lang=es, then saved choice, then the phone's language */
  function pickLang() {
    var q = (location.search.match(/[?&]lang=(en|es)/) || [])[1];
    if (q) return q;
    try { var saved = localStorage.getItem('hq_lang'); if (saved) return saved; } catch (e) {}
    return /^es/i.test(navigator.language || '') ? 'es' : 'en';
  }
  function setLang(l) {
    root.setAttribute('data-lang', l);
    root.setAttribute('lang', l);
    try { localStorage.setItem('hq_lang', l); } catch (e) {}
    document.querySelectorAll('[data-ph-' + l + ']').forEach(function (el) {
      el.setAttribute('placeholder', el.getAttribute('data-ph-' + l));
    });
    document.querySelectorAll('option[data-' + l + ']').forEach(function (el) {
      el.textContent = el.getAttribute('data-' + l);
    });
    document.querySelectorAll('.lang button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-set') === l));
    });
    var t = document.querySelector('meta[name="title-' + l + '"]');
    if (t) document.title = t.getAttribute('content');
  }
  setLang(pickLang());
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.lang button');
    if (b) setLang(b.getAttribute('data-set'));
  });

  document.querySelectorAll('[data-phone]').forEach(function (a) {
    a.textContent = C.phone;
    a.setAttribute('href', (a.getAttribute('data-phone') === 'sms' ? 'sms:' : 'tel:') + C.phoneHref);
  });

  /* ---------- the quote form */
  var form = document.querySelector('form.quote');
  if (!form) return;
  var lang = function () { return root.getAttribute('data-lang') || 'en'; };
  var T = {
    en: {
      want: 'Pick what you need.', needs: 'Pick at least one thing you need.', name: 'Please add your name.',
      phone: 'Please add a 10-digit phone number.', email: 'That email doesn\'t look right.',
      consent: 'Please check the box so the company can contact you.', city: 'Please add your city.',
      sending: 'Sending…', send: null,
      fail: 'We couldn\'t send your request. Please call or text us at ',
      off: 'Online requests aren\'t open yet. Please call or text us at '
    },
    es: {
      want: 'Escoja lo que necesita.', needs: 'Escoja por lo menos una cosa.', name: 'Escriba su nombre.',
      phone: 'Escriba un teléfono de 10 dígitos.', email: 'Ese correo no se ve bien.',
      consent: 'Marque la casilla para que la compañía le pueda contactar.', city: 'Escriba su ciudad.',
      sending: 'Enviando…', send: null,
      fail: 'No pudimos enviar su solicitud. Llámenos o mande texto al ',
      off: 'Las solicitudes en línea aún no están abiertas. Llámenos o mande texto al '
    }
  };
  var box = form.querySelector('.msg-slot');
  var btn = form.querySelector('button.send');

  function show(kind, text, withPhone) {
    box.innerHTML = '';
    var d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.setAttribute('role', 'alert');
    d.appendChild(document.createTextNode(text));
    if (withPhone) {
      var a = document.createElement('a');
      a.href = 'tel:' + C.phoneHref;
      a.textContent = C.phone;
      d.appendChild(a);
      d.appendChild(document.createTextNode('.'));
    }
    box.appendChild(d);
  }
  function bad(el, key) {
    if (el) { el.classList.add('bad'); el.focus(); }
    show('err', T[lang()][key]);
    return false;
  }
  form.addEventListener('input', function (e) { if (e.target.classList) e.target.classList.remove('bad'); });

  function val(name) {
    var el = form.elements[name];
    return el ? String(el.value || '').trim() : '';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    box.innerHTML = '';
    var kind = form.getAttribute('data-form');
    var payload = {
      form: kind, lang: lang(), name: val('name'), phone: val('phone'), email: val('email'),
      city: val('city'), zip: val('zip'), timing: '', details: {}, hp: val('website'),
      consentVersion: C.consentVersion, page: location.href.split('#')[0], ua: navigator.userAgent.slice(0, 200)
    };

    if (kind === 'party') {
      payload.needs = Array.prototype.map.call(form.querySelectorAll('input[name="needs"]:checked'), function (c) { return c.value; });
      if (!payload.needs.length) return bad(form.querySelector('input[name="needs"]'), 'needs');
    } else {
      var w = form.querySelector('input[name="want"]:checked');
      if (!w) return bad(form.querySelector('input[name="want"]'), 'want');
      payload.want = w.value;
    }
    // every field marked data-detail goes into Details, labeled in English for the partner
    form.querySelectorAll('[data-detail]').forEach(function (el) {
      if ((el.type === 'radio' || el.type === 'checkbox') && !el.checked) return;
      var v = el.tagName === 'SELECT' ? (el.value ? el.selectedOptions[0].getAttribute('data-en') || el.value : '') : String(el.value || '').trim();
      if (v) payload.details[el.getAttribute('data-detail')] = v;
    });
    var tsel = form.elements.timing;
    if (tsel && tsel.value) payload.timing = tsel.selectedOptions[0].getAttribute('data-en') || tsel.value;

    if (!payload.name) return bad(form.elements.name, 'name');
    var digits = payload.phone.replace(/\D/g, '');
    if (!(digits.length === 10 || (digits.length === 11 && digits[0] === '1'))) return bad(form.elements.phone, 'phone');
    if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return bad(form.elements.email, 'email');
    if (!payload.city && !payload.zip) return bad(form.elements.city, 'city');
    var consent = form.elements.consent;
    if (!consent.checked) return bad(consent, 'consent');
    var label = form.querySelector('.consent [lang="' + lang() + '"]');
    payload.consent = true;
    payload.consentText = label ? label.textContent.replace(/\s+/g, ' ').trim() : 'yes';

    if (!C.endpoint) { show('warn', T[lang()].off, true); return; }

    var original = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = T[lang()].sending;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 25000);

    fetch(C.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // plain text = no CORS preflight for Apps Script
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (res) {
      clearTimeout(timer);
      if (res && res.ok) return done(payload);
      var key = res && res.error;
      if (key && T.en[key]) {
        btn.disabled = false; btn.innerHTML = original;
        return bad(form.elements[key] || null, key);
      }
      throw new Error(key || 'not ok');
    }).catch(function () {
      clearTimeout(timer);
      btn.disabled = false;
      btn.innerHTML = original;
      show('err', T[lang()].fail, true);
    });
  });

  function done(p) {
    var first = p.name.split(' ')[0];
    var panel = document.querySelector('.done');
    panel.querySelectorAll('.first').forEach(function (el) { el.textContent = first; });
    var d = p.phone.replace(/\D/g, '').slice(-10);
    var shown = d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : p.phone;
    panel.querySelectorAll('.their-phone').forEach(function (el) { el.textContent = shown; });
    form.hidden = true;
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (window.gtag) window.gtag('event', 'generate_lead', { form: p.form });
    if (window.fbq) window.fbq('track', 'Lead');
  }
})();
