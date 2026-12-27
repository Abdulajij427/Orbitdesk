<script src="https://yourdomain.com/widget.js" data-org="your-workspace-slug" data-api="https://yourdomain.com/api"></script>


(function () {
  var script = document.currentScript;
  if (!script) return;
  var orgSlug = script.getAttribute('data-org') || '';
  var apiBase = (script.getAttribute('data-api') || 'http://localhost:8000/api').replace(/\/$/, '');
  if (!orgSlug) return;

  var btn = document.createElement('button');
  btn.innerText = 'Support';
  btn.setAttribute('aria-label', 'Open OrbitDesk support chat');
  btn.style.cssText =
    'position:fixed;right:20px;bottom:20px;z-index:99999;background:#7c3aed;color:#fff;border:none;border-radius:999px;padding:12px 18px;font:600 14px system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 25px rgba(124,58,237,.35);';

  var box = document.createElement('div');
  box.style.cssText =
    'display:none;position:fixed;right:20px;bottom:76px;z-index:99999;width:330px;max-width:calc(100vw - 40px);background:#111827;color:#f9fafb;border:1px solid #374151;border-radius:14px;padding:16px;font:14px system-ui,sans-serif;box-shadow:0 18px 40px rgba(0,0,0,.45);';
  box.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
    '<strong>OrbitDesk Live Support</strong>' +
    '<button id="od-w-close" style="background:none;border:none;color:#9ca3af;font-size:18px;cursor:pointer;">&times;</button>' +
    '</div>' +
    '<form id="od-w-form" style="display:flex;flex-direction:column;gap:8px;">' +
    '<input id="od-w-name" required placeholder="Your name" style="padding:8px 10px;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#fff;" />' +
    '<input id="od-w-email" type="email" required placeholder="Your email" style="padding:8px 10px;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#fff;" />' +
    '<input id="od-w-subject" required placeholder="Subject" style="padding:8px 10px;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#fff;" />' +
    '<textarea id="od-w-body" required rows="3" placeholder="How can we help?" style="padding:8px 10px;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#fff;resize:vertical;"></textarea>' +
    '<button type="submit" style="padding:9px;border-radius:8px;border:none;background:#7c3aed;color:#fff;font-weight:600;cursor:pointer;">Send message</button>' +
    '</form>' +
    '<div id="od-w-status" style="margin-top:10px;font-size:13px;line-height:1.45;"></div>';

  document.body.appendChild(btn);
  document.body.appendChild(box);

  btn.onclick = function () {
    box.style.display = box.style.display === 'none' ? 'block' : 'none';
  };
  box.querySelector('#od-w-close').onclick = function () {
    box.style.display = 'none';
  };

  box.querySelector('#od-w-form').onsubmit = function (e) {
    e.preventDefault();
    var statusEl = box.querySelector('#od-w-status');
    statusEl.innerText = 'Sending...';
    fetch(apiBase + '/public/portal/' + encodeURIComponent(orgSlug) + '/tickets/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requester_name: box.querySelector('#od-w-name').value.trim(),
        requester_email: box.querySelector('#od-w-email').value.trim(),
        subject: box.querySelector('#od-w-subject').value.trim(),
        body: box.querySelector('#od-w-body').value.trim(),
        channel: 'widget',
      }),
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.d.detail || 'Could not send message.');
        if (res.d.ai_resolved && res.d.ai_reply) {
          statusEl.innerHTML = '<div style="color:#4ade80;margin-bottom:4px;">Instant AI Answer (#' + res.d.reference + '):</div>' + res.d.ai_reply;
        } else {
          statusEl.innerHTML = '<span style="color:#4ade80;">Received! Ticket #' + res.d.reference + '. We will reply shortly.</span>';
        }
        box.querySelector('#od-w-form').reset();
      })
      .catch(function (err) {
        statusEl.innerHTML = '<span style="color:#f87171;">' + err.message + '</span>';
      });
  };
})();