/*
  In-bag quantity selector (quick-commerce style).
  - Product cards (snippets/plo-card, the yellow "Add to bag" .plo-c3__cta): once that pack is in the
    bag as a one-time item, the button turns into a yellow  −  N  +  selector.
  - Product page (sections/plo-product): the quantity box and "Add to bag" turn into one
    "N in bag · AED X" selector; the sticky bar's button turns into a small selector.
  Subscriptions are left alone (a subscribe card or the "Subscribe" option keeps its button).
  Changes go to /cart/change.js on the bag line, then window.plCart.refresh() re-renders the bag;
  the bag's plaay:cart:updated event brings every selector back in step.
*/
(function () {
  'use strict';
  if (window.plInStep || !window.fetch) return;
  window.plInStep = true;

  var ROOT = ((window.routes || {}).cart_url || '/cart').replace(/\/$/, '');
  var lines = {};      /* variant id -> { key, qty, unit (fils) } */
  var want = {};       /* variant id -> quantity waiting to be sent */
  var timers = {};
  var busy = 0;
  var pending = {};    /* variant id -> quantity added on a tap, not yet confirmed by the bag */
  var adding = 0;      /* add requests in flight (assets/pl-cart.js add) */

  function aed(fils) {
    var v = fils / 100;
    return 'AED ' + (v % 1 ? v.toFixed(2) : String(v));
  }
  function hasProps(it) {
    var p = it.properties;
    if (!p) return false;
    /* Hidden properties (leading _, e.g. _plx express delivery) don't make a line special. */
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k) && k.charAt(0) !== '_' && p[k] !== null && p[k] !== '') return true;
    return false;
  }
  function read(cart) {
    var next = {};
    (cart.items || []).forEach(function (it) {
      if (it.selling_plan_allocation || hasProps(it)) return;
      var id = String(it.variant_id);
      if (next[id]) return; /* one plain line per variant; keep the first */
      next[id] = { key: it.key, qty: it.quantity, unit: it.final_price };
    });
    lines = next;
    if (!adding) pending = {};
  }
  function qtyOf(id) {
    if (want[id] !== undefined) return want[id];
    return (lines[id] ? lines[id].qty : 0) + (pending[id] || 0);
  }

  function stepHtml(mod) {
    return '<button type="button" class="pl-instep__b" data-pl-instep="-1" aria-label="One less">&minus;</button>' +
      '<span class="pl-instep__n" aria-live="polite"><b data-pl-instep-q></b>' +
      (mod === 'pdp' ? '<small data-pl-instep-t></small>' : '') + '</span>' +
      '<button type="button" class="pl-instep__b" data-pl-instep="1" aria-label="One more">+</button>';
  }
  function make(mod) {
    var d = document.createElement('div');
    d.className = 'pl-instep' + (mod ? ' pl-instep--' + mod : '');
    d.innerHTML = stepHtml(mod);
    return d;
  }
  function fill(step, id) {
    var q = qtyOf(id);
    var n = step.querySelector('[data-pl-instep-q]');
    var nt = step.classList.contains('pl-instep--pdp') ? q + ' in bag' : String(q);
    if (n.textContent !== nt) n.textContent = nt;
    var t = step.querySelector('[data-pl-instep-t]');
    var unit = lines[id] ? lines[id].unit : Number(step.getAttribute('data-unit')) || 0;
    var tt = unit ? aed(unit * q) : '';
    if (t && t.textContent !== tt) t.textContent = tt;
    if (step.getAttribute('data-variant') !== id) step.setAttribute('data-variant', id);
  }

  /* ---------- cards ---------- */
  function paintCards() {
    Array.prototype.forEach.call(document.querySelectorAll('.plo-c3__cta[data-plo-quick]'), function (btn) {
      var id = btn.getAttribute('data-plo-quick');
      var step = btn.nextElementSibling && btn.nextElementSibling.classList.contains('pl-instep') ? btn.nextElementSibling : null;
      var on = !btn.hasAttribute('data-plo-plan') && qtyOf(id) > 0;
      if (on) {
        if (!step) { step = make('card'); btn.parentNode.insertBefore(step, btn.nextSibling); }
        fill(step, id);
        btn.classList.add('pl-instep-off');
      } else {
        if (step) step.remove();
        btn.classList.remove('pl-instep-off');
      }
    });
  }

  /* ---------- product page ---------- */
  function paintPdp() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-plo-form]'), function (form) {
      var vi = form.querySelector('[data-plo-variant]');
      var add = form.querySelector('[data-plo-add]');
      if (!vi || !add || add.disabled) return;
      var plan = form.querySelector('[data-plo-plan]');
      var id = String(vi.value);
      var on = !(plan && !plan.disabled) && qtyOf(id) > 0;
      var row = add.parentNode;
      var box = row.querySelector('.plo-step');
      var step = row.querySelector('.pl-instep');
      row.classList.toggle('pl-instep-row', on);
      if (on) {
        if (!step) { step = make('pdp'); row.appendChild(step); }
        fill(step, id);
      } else if (step) step.remove();
      add.classList.toggle('pl-instep-ghost', on);
      if (box) box.classList.toggle('pl-instep-off', on);
      var root = form.closest('[data-plo-pdp]') || document;
      var sb = root.querySelector('[data-plo-sticky-add]');
      if (sb) {
        var ss = sb.nextElementSibling && sb.nextElementSibling.classList.contains('pl-instep') ? sb.nextElementSibling : null;
        if (on) {
          if (!ss) { ss = make('sticky'); sb.parentNode.insertBefore(ss, sb.nextSibling); }
          fill(ss, id);
        } else if (ss) ss.remove();
        sb.classList.toggle('pl-instep-off', on);
      }
    });
  }

  function paint() { paintCards(); paintPdp(); }

  /* ---------- bag ---------- */
  var loadT = 0;
  function load() {
    clearTimeout(loadT);
    loadT = setTimeout(loadNow, 120);
  }
  function loadNow() {
    if (busy || adding || Object.keys(timers).length) return;
    fetch(ROOT + '.js', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (c) { if (!busy && !Object.keys(timers).length) { read(c); paint(); } })
      .catch(function () {});
  }
  function send(id) {
    delete timers[id];
    var line = lines[id];
    var q = want[id];
    /* Tapped again while the first add is still on its way: wait for the bag line. */
    if (!line && q !== undefined && pending[id]) { timers[id] = setTimeout(function () { send(id); }, 250); return; }
    if (!line || q === undefined) { delete want[id]; paint(); return; }
    busy += 1;
    fetch(ROOT + '/change.js', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ id: line.key, quantity: q })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        busy -= 1;
        if (want[id] === q) delete want[id];
        if (res.ok && res.j && res.j.items) read(res.j);
        else if (window.plCart && window.plCart.toast) window.plCart.toast((res.j && (res.j.description || res.j.message)) || 'Could not update your bag. Please try again.');
        paint();
        if (!busy && !Object.keys(timers).length && window.plCart && window.plCart.refresh) window.plCart.refresh();
        else if (!res.ok) load();
      })
      .catch(function () { busy -= 1; delete want[id]; paint(); load(); });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pl-instep]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    var step = b.closest('.pl-instep');
    var id = step && step.getAttribute('data-variant');
    if (!id || !(lines[id] || pending[id])) return;
    var q = Math.max(0, Math.min(99, qtyOf(id) + Number(b.getAttribute('data-pl-instep'))));
    want[id] = q;
    if (window.plHaptic) window.plHaptic('tap');
    paint();
    clearTimeout(timers[id]);
    timers[id] = setTimeout(function () { send(id); }, 350);
  }, true);

  /* Instant add: show the selector on the tap itself, confirm when the bag answers. */
  function plain(it) {
    if (it.selling_plan) return false;
    var p = it.properties;
    if (p) for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k) && k.charAt(0) !== '_') return false;
    return true;
  }
  document.addEventListener('pl:cart:adding', function (e) {
    adding += 1;
    ((e.detail && e.detail.items) || []).forEach(function (it) {
      if (!plain(it)) return;
      var id = String(it.id);
      pending[id] = (pending[id] || 0) + (Number(it.quantity) || 1);
    });
    paint();
  });
  function settle(e, ok) {
    adding = Math.max(0, adding - 1);
    if (!ok) {
      ((e.detail && e.detail.items) || []).forEach(function (it) {
        var id = String(it.id);
        if (pending[id]) { pending[id] -= Number(it.quantity) || 1; if (pending[id] <= 0) delete pending[id]; }
        delete want[id];
      });
      paint();
    }
    loadNow();
  }
  document.addEventListener('pl:cart:added', function (e) { settle(e, true); });
  document.addEventListener('pl:cart:add-failed', function (e) { settle(e, false); });

  document.addEventListener('plaay:cart:updated', load);
  window.addEventListener('pageshow', function (e) { if (e.persisted) load(); });
  /* Pack size changes (card size picker, product page sizes / one-time vs subscribe). */
  document.addEventListener('change', function () { setTimeout(paint, 0); });
  /* Size picker swaps the card's variant id; cards also arrive later (tabs, recommendations, bag). */
  if ('MutationObserver' in window) {
    var raf = 0;
    new MutationObserver(function () {
      if (raf || !Object.keys(lines).length) return;
      raf = requestAnimationFrame(function () { raf = 0; paintCards(); });
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-plo-quick'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
