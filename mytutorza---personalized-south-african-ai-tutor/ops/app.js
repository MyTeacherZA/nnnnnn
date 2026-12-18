// MyTutorZA Marketing Ops console (extracted from index.html so the page
// works under the strict script-src 'self' CSP — no inline scripts).
      const TOKEN_KEY = 'mytutorza_ops_token';
      let opsToken = localStorage.getItem(TOKEN_KEY) || '';

      const $ = (id) => document.getElementById(id);
      const esc = (v) =>
        String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

      function toast(msg, isError) {
        const el = $('toast');
        el.textContent = msg;
        el.className = 'toast' + (isError ? ' err' : '');
        el.style.display = 'block';
        clearTimeout(toast._t);
        toast._t = setTimeout(() => (el.style.display = 'none'), 4200);
      }

      async function api(path, options = {}) {
        const res = await fetch('/api/marketing' + path, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            'x-ops-token': opsToken,
            ...(options.headers || {}),
          },
        });
        const text = await res.text();
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
        if (!res.ok || json?.ok === false) {
          throw new Error(json?.error || `Request failed (${res.status})`);
        }
        return json;
      }

      function unlock() {
        $('gate').classList.add('hidden');
        $('app').classList.remove('hidden');
        $('signOut').classList.remove('hidden');
        refreshDashboard();
      }

      $('saveToken').onclick = async () => {
        opsToken = $('tokenInput').value.trim();
        if (!opsToken) return;
        try {
          await api('/metrics');
          localStorage.setItem(TOKEN_KEY, opsToken);
          $('gateMsg').textContent = '';
          unlock();
        } catch (err) {
          $('gateMsg').textContent = err.message;
        }
      };

      $('signOut').onclick = () => {
        localStorage.removeItem(TOKEN_KEY);
        location.reload();
      };

      document.querySelectorAll('nav button[data-tab]').forEach((btn) => {
        btn.onclick = () => {
          document.querySelectorAll('nav button[data-tab]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          document.querySelectorAll('section').forEach((s) => s.classList.remove('active'));
          $('tab-' + btn.dataset.tab).classList.add('active');
          if (btn.dataset.tab === 'leads') loadLeads();
          if (btn.dataset.tab === 'content') loadContent();
          if (btn.dataset.tab === 'comments') loadComments();
          if (btn.dataset.tab === 'track') loadTrackLinks();
          if (btn.dataset.tab === 'calendar') loadCalendar();
          if (btn.dataset.tab === 'law') loadLaw();
          if (btn.dataset.tab === 'dashboard') refreshDashboard();
        };
      });

      async function refreshDashboard() {
        try {
          const m = await api('/metrics');
          const track = m.trackLinks?.totals || { clicks: 0, conversions: 0 };
          const cards = [
            ['Total leads', m.leads.total],
            ['New (7 days)', m.leads.last7],
            ['Hot', m.leads.byLabel.hot || 0],
            ['Qualified', m.leads.byStage.qualified || 0],
            ['Won', m.leads.byStage.won || 0],
            ['Content', m.content.total],
            ['Track clicks', track.clicks || 0],
            ['Conversions', track.conversions || 0],
          ];
          $('statGrid').innerHTML = cards
            .map(([k, v]) => `<div class="stat"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`)
            .join('');

          const barRow = (name, val, max, cls) =>
            `<div class="fbar-row"><span class="nm">${esc(name)}</span><span class="fbar-track"><span class="fbar-fill ${cls || ''}" style="display:block;width:${max ? Math.max(3, Math.round((val / max) * 100)) : 0}%"></span></span><span class="ct">${esc(val)}</span></div>`;

          const stages = ['new', 'contacted', 'qualified', 'checkout', 'won', 'lost'];
          const stageMax = Math.max(1, ...stages.map((s) => m.leads.byStage[s] || 0));
          $('funnelStages').innerHTML = m.leads.total
            ? stages.map((s) => barRow(s, m.leads.byStage[s] || 0, stageMax, s === 'won' ? 'won' : '')).join('')
            : '<p class="muted">No leads yet — run Scout to fill the funnel.</p>';

          const sources = Object.entries(m.leads.bySource || {}).sort((a, b) => b[1] - a[1]);
          const srcMax = Math.max(1, ...sources.map(([, v]) => v));
          $('sourceList').innerHTML = sources.length
            ? sources.map(([k, v]) => barRow(k, v, srcMax)).join('')
            : '<p class="muted">No leads yet.</p>';
        } catch (err) {
          toast(err.message, true);
        }
      }

      $('quickScout').onclick = async () => {
        const btn = $('quickScout');
        btn.disabled = true;
        $('quickScoutMsg').textContent = 'Scouting…';
        try {
          let input = {};
          try { input = JSON.parse($('quickInput').value || '{}'); } catch { throw new Error('Input must be valid JSON'); }
          const out = await api('/scout', {
            method: 'POST',
            body: JSON.stringify({ actorId: $('quickActor').value.trim() || undefined, input, limit: 40 }),
          });
          $('quickScoutMsg').textContent = `Found ${out.found} · scored ${out.scored} · saved ${out.saved}`;
          refreshDashboard();
        } catch (err) {
          $('quickScoutMsg').textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      };

      async function loadLeads() {
        try {
          const params = new URLSearchParams({ limit: '150' });
          if ($('leadQuery').value.trim()) params.set('q', $('leadQuery').value.trim());
          if ($('leadStage').value) params.set('stage', $('leadStage').value);
          if ($('leadLabel').value) params.set('label', $('leadLabel').value);
          const out = await api('/leads?' + params.toString());
          if (!out.leads.length) {
            $('leadTable').textContent = 'No leads match.';
            return;
          }
          $('leadTable').innerHTML =
            '<table><thead><tr><th>Who</th><th>Intent</th><th>Stage</th><th>Source</th><th>Notes</th><th></th></tr></thead><tbody>' +
            out.leads
              .map((l) => {
                const label = l.intent_label || '';
                return `<tr>
                  <td><div><strong>${esc(l.name || l.handle || l.email || '—')}</strong></div>
                      <div class="muted">${esc(l.email || l.handle || '')}</div>
                      ${l.profile_url ? `<div><a href="${esc(l.profile_url)}" target="_blank" rel="noreferrer" class="muted">profile</a></div>` : ''}</td>
                  <td>${label ? `<span class="badge ${esc(label)}">${esc(label)} ${esc(l.intent_score ?? '')}</span>` : '<span class="muted">—</span>'}</td>
                  <td>
                    <select data-lead-stage="${esc(l.id)}" style="min-width:120px">
                      ${['new','contacted','qualified','checkout','won','lost'].map((s) => `<option ${s === l.stage ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                  </td>
                  <td class="muted">${esc(l.source || '')}</td>
                  <td class="muted" style="max-width:320px">${esc((l.notes || '').slice(0, 260))}</td>
                  <td><button class="btn ghost small" data-score="${esc(l.id)}">Score</button></td>
                </tr>`;
              })
              .join('') +
            '</tbody></table>';

          document.querySelectorAll('[data-lead-stage]').forEach((select) => {
            select.onchange = async () => {
              try {
                await api('/leads/' + select.dataset.leadStage, {
                  method: 'PATCH',
                  body: JSON.stringify({ stage: select.value }),
                });
                toast('Stage updated');
              } catch (err) { toast(err.message, true); }
            };
          });
          document.querySelectorAll('[data-score]').forEach((btn) => {
            btn.onclick = async () => {
              btn.disabled = true;
              try {
                const out = await api('/leads/' + btn.dataset.score + '/score', { method: 'POST' });
                toast(out.score ? `Scored ${out.score.score} (${out.score.label})` : 'No score returned');
                loadLeads();
              } catch (err) { toast(err.message, true); }
              finally { btn.disabled = false; }
            };
          });
        } catch (err) {
          $('leadTable').textContent = err.message;
        }
      }
      $('loadLeads').onclick = loadLeads;

      async function loadContent() {
        try {
          const status = $('contentFilter').value;
          const out = await api('/content' + (status ? '?status=' + encodeURIComponent(status) : ''));
          if (!out.content.length) {
            $('contentList').textContent = 'Nothing here yet.';
            return;
          }
          $('contentList').innerHTML = out.content
            .map((c) => {
              const blocked = Array.isArray(c.violations) && c.violations.length;
              return `<div class="list-item">
                <div class="flex">
                  <span class="badge ${blocked ? 'bad' : 'cold'}">${esc(c.platform)} · ${esc(c.kind)}</span>
                  <span class="badge ${c.status === 'published' ? 'ok' : ''}">${esc(c.status)}</span>
                  <span class="muted">law v${esc(c.instruction_version || 0)}</span>
                  <span class="muted right">${c.scheduled_for ? new Date(c.scheduled_for).toLocaleString() : 'unscheduled'}</span>
                  ${c.external_url ? `<a class="muted" href="${esc(c.external_url)}" target="_blank" rel="noreferrer">view post ↗</a>` : (c.external_id && c.platform === 'facebook' ? `<a class="muted" href="https://www.facebook.com/${esc(c.external_id)}" target="_blank" rel="noreferrer">view post ↗</a>` : '')}
                </div>
                <p style="margin:8px 0 4px"><strong>${esc(c.hook || '')}</strong></p>
                <p class="muted" style="margin:0 0 6px; white-space:pre-wrap">${esc((c.caption || '').slice(0, 420))}</p>
                ${blocked ? `<p class="badge bad">Blocked: ${esc(c.violations.join('; '))}</p>` : ''}
                <div class="flex" style="margin-top:6px">
                  <button class="btn ghost small" data-approve="${esc(c.id)}">Approve</button>
                  <button class="btn ghost small" data-publish="${esc(c.id)}">Publish / ready</button>
                  <input type="datetime-local" data-sched="${esc(c.id)}" style="max-width:220px" />
                  <button class="btn ghost small" data-schedule="${esc(c.id)}">Schedule</button>
                </div>
              </div>`;
            })
            .join('');

          document.querySelectorAll('[data-approve]').forEach((b) => {
            b.onclick = async () => {
              try {
                await api('/content/' + b.dataset.approve, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
                toast('Approved'); loadContent();
              } catch (err) { toast(err.message, true); }
            };
          });
          document.querySelectorAll('[data-publish]').forEach((b) => {
            b.onclick = async () => {
              b.disabled = true;
              try {
                const out = await api('/content/' + b.dataset.publish + '/publish', { method: 'POST' });
                toast(out.detail || out.status);
                loadContent();
              } catch (err) { toast(err.message, true); }
              finally { b.disabled = false; }
            };
          });
          document.querySelectorAll('[data-schedule]').forEach((b) => {
            b.onclick = async () => {
              const id = b.dataset.schedule;
              const value = document.querySelector('[data-sched="' + CSS.escape(id) + '"]').value;
              if (!value) return toast('Pick a date/time first', true);
              try {
                await api('/content/' + id, { method: 'PATCH', body: JSON.stringify({ scheduled_for: new Date(value).toISOString(), status: 'scheduled' }) });
                toast('Scheduled'); loadContent();
              } catch (err) { toast(err.message, true); }
            };
          });
        } catch (err) {
          $('contentList').textContent = err.message;
        }
      }
      $('loadContent').onclick = loadContent;

      $('generateContent').onclick = async () => {
        const btn = $('generateContent');
        btn.disabled = true;
        try {
          const out = await api('/content/generate', {
            method: 'POST',
            body: JSON.stringify({
              platform: $('contentPlatform').value,
              kind: $('contentKind').value,
              topic: $('contentTopic').value.trim(),
            }),
          });
          toast(out.blocked ? 'Generated but blocked by law' : 'Draft created');
          loadContent();
        } catch (err) { toast(err.message, true); }
        finally { btn.disabled = false; }
      };

      $('runScout').onclick = async () => {
        const btn = $('runScout');
        btn.disabled = true;
        const platforms = [...document.querySelectorAll('[data-scout-platform]:checked')].map((c) => c.dataset.scoutPlatform);
        $('scoutResult').textContent = platforms.length ? 'Scouting ' + platforms.join(', ') + '…' : 'Pick at least one platform.';
        if (!platforms.length) { btn.disabled = false; return; }
        try {
          const out = await api('/scout', {
            method: 'POST',
            body: JSON.stringify({
              platforms,
              query: $('scoutQuery').value.trim() || 'ai tutor exam stress',
              limitPerPlatform: Number($('scoutLimit').value) || 20,
            }),
          });
          $('scoutResult').textContent =
            `Found ${out.found} · scored ${out.scored} · saved ${out.saved} new/updated leads\n` +
            (out.platforms || []).map((p) => `${p.platform}: ${p.error ? 'ERROR ' + p.error : 'found ' + p.found + ' (actor ' + p.actorId + ')'}`).join('\n');
          refreshDashboard();
        } catch (err) {
          $('scoutResult').textContent = err.message;
        } finally { btn.disabled = false; }
      };

      async function loadComments() {
        try {
          const status = $('commentStatus').value;
          const out = await api('/comments' + (status ? '?status=' + encodeURIComponent(status) : ''));
          if (!out.comments.length) { $('commentList').textContent = 'No comments here yet — hit “Fetch new comments”.'; return; }
          $('commentList').innerHTML = out.comments.map((c) => {
            const postUrl = c.platform === 'facebook' && c.post_external_id ? 'https://www.facebook.com/' + esc(c.post_external_id) : '';
            return `<div class="list-item">
              <div class="flex">
                <span class="badge">${esc(c.platform)}</span>
                <span class="badge ${c.status === 'sent' ? 'ok' : c.status === 'failed' ? 'bad' : ''}">${esc(c.status)}</span>
                <strong>${esc(c.author_name || c.author_handle || 'Follower')}</strong>
                <span class="muted right">${c.posted_at ? new Date(c.posted_at).toLocaleString() : ''}</span>
              </div>
              <p style="margin:8px 0;white-space:pre-wrap">${esc(c.text)}</p>
              <textarea data-comment-reply="${esc(c.id)}" style="min-height:64px" placeholder="AI draft appears here after you click Draft reply — edit before sending">${esc(c.reply_text || '')}</textarea>
              <div class="flex" style="margin-top:8px">
                <button class="btn ghost small" data-comment-draft="${esc(c.id)}">Draft reply (AI)</button>
                <button class="btn small" data-comment-send="${esc(c.id)}">Approve &amp; send</button>
                ${postUrl ? `<a class="btn ghost small" href="${postUrl}" target="_blank" rel="noreferrer">Open post</a>` : ''}
                <button class="btn ghost small right" data-comment-dismiss="${esc(c.id)}">Dismiss</button>
              </div>
            </div>`;
          }).join('');

          document.querySelectorAll('[data-comment-draft]').forEach((b) => {
            b.onclick = async () => {
              b.disabled = true;
              try {
                const out = await api('/comments/' + b.dataset.commentDraft + '/draft', { method: 'POST' });
                const ta = document.querySelector('[data-comment-reply="' + CSS.escape(b.dataset.commentDraft) + '"]');
                if (ta) ta.value = out.reply || '';
                toast(out.violations?.length ? 'Draft blocked by law: ' + out.violations.join('; ') : 'Draft ready — edit, then send');
                loadComments();
              } catch (err) { toast(err.message, true); }
              finally { b.disabled = false; }
            };
          });
          document.querySelectorAll('[data-comment-send]').forEach((b) => {
            b.onclick = async () => {
              const id = b.dataset.commentSend;
              const ta = document.querySelector('[data-comment-reply="' + CSS.escape(id) + '"]');
              b.disabled = true;
              try {
                const out = await api('/comments/' + id + '/send', {
                  method: 'POST',
                  body: JSON.stringify({ replyText: ta ? ta.value.trim() : '' }),
                });
                toast('Reply sent via ' + (out.detail || 'platform'));
                loadComments();
              } catch (err) { toast(err.message, true); }
              finally { b.disabled = false; }
            };
          });
          document.querySelectorAll('[data-comment-dismiss]').forEach((b) => {
            b.onclick = async () => {
              try {
                await api('/comments/' + b.dataset.commentDismiss, { method: 'PATCH', body: JSON.stringify({ status: 'dismissed' }) });
                loadComments();
              } catch (err) { toast(err.message, true); }
            };
          });
        } catch (err) { $('commentList').textContent = err.message; }
      }
      $('loadComments').onclick = loadComments;
      $('commentStatus').onchange = loadComments;
      $('fetchComments').onclick = async () => {
        const btn = $('fetchComments');
        btn.disabled = true;
        try {
          const out = await api('/comments/fetch', { method: 'POST', body: JSON.stringify({}) });
          $('commentList').textContent = (out.results || []).map((r) => `${r.platform}: ${r.error ? 'ERROR ' + r.error : r.configured ? 'fetched ' + (r.fetched ?? 0) : 'not configured — ' + r.note}`).join('\n');
          loadComments();
        } catch (err) { toast(err.message, true); }
        finally { btn.disabled = false; }
      };

      async function loadTrackLinks() {
        try {
          const out = await api('/track-links');
          if (!out.links.length) { $('trackList').textContent = 'No track links yet — create one above.'; return; }
          $('trackList').innerHTML =
            '<table><thead><tr><th>Link</th><th>Platform</th><th>Campaign</th><th>Clicks</th><th>Conversions</th><th></th></tr></thead><tbody>' +
            out.links.map((l) => `<tr>
              <td><a href="${esc(l.url)}" target="_blank" rel="noreferrer">${esc(l.slug)}</a><div class="muted mono">${esc(l.url)}</div></td>
              <td>${esc(l.platform)}</td><td>${esc(l.campaign)}</td>
              <td><strong>${esc(l.clicks)}</strong></td><td><strong>${esc(l.conversions)}</strong></td>
              <td><button class="btn ghost small" data-copy-track="${esc(l.url)}">Copy URL</button></td>
            </tr>`).join('') + '</tbody></table>';
          document.querySelectorAll('[data-copy-track]').forEach((b) => {
            b.onclick = async () => {
              try { await navigator.clipboard.writeText(b.dataset.copyTrack); toast('Copied'); }
              catch { toast('Copy failed — select the URL manually', true); }
            };
          });
        } catch (err) { $('trackList').textContent = err.message; }
      }
      $('createTrack').onclick = async () => {
        const btn = $('createTrack');
        btn.disabled = true;
        try {
          const out = await api('/track-links', {
            method: 'POST',
            body: JSON.stringify({
              platform: $('trackPlatform').value,
              campaign: $('trackCampaign').value.trim() || 'launch',
              slug: $('trackSlug').value.trim() || undefined,
              destination: $('trackDest').value.trim() || '/',
            }),
          });
          toast('Link created: ' + out.url);
          try { await navigator.clipboard.writeText(out.url); } catch {}
          loadTrackLinks();
        } catch (err) { toast(err.message, true); }
        finally { btn.disabled = false; }
      };

      async function loadCalendar() {
        try {
          const out = await api('/calendar?days=21');
          if (!out.items.length) { $('calendarList').textContent = 'Nothing scheduled in the next 21 days.'; return; }
          const groups = {};
          for (const item of out.items) {
            const day = new Date(item.scheduled_for).toLocaleDateString();
            (groups[day] = groups[day] || []).push(item);
          }
          $('calendarList').innerHTML = Object.entries(groups)
            .map(([day, items]) => `<div class="list-item"><strong>${esc(day)}</strong>${items
              .map((i) => `<div class="muted">${new Date(i.scheduled_for).toLocaleTimeString()} · ${esc(i.platform)} · ${esc(i.status)} · ${esc((i.hook || i.caption || '').slice(0, 120))}</div>`)
              .join('')}</div>`)
            .join('');
        } catch (err) { $('calendarList').textContent = err.message; }
      }
      $('loadCalendar').onclick = loadCalendar;

      async function loadLaw() {
        try {
          const out = await api('/instructions');
          $('activeLaw').textContent = out.activeLaw?.text || '—';
          if (!out.instructions.length) { $('lawList').textContent = 'No instruction sets yet.'; return; }
          $('lawList').innerHTML = out.instructions
            .map((i) => `<div class="list-item"><div class="flex">
              <strong>${esc(i.name)}</strong>
              <span class="badge">v${esc(i.version)}</span>
              <span class="badge ${i.active ? 'ok' : 'bad'}">${i.active ? 'active' : 'off'}</span>
              <span class="muted">${esc(i.scope)} · from ${new Date(i.effective_from).toLocaleString()}${i.effective_to ? ' → ' + new Date(i.effective_to).toLocaleString() : ''}</span>
              <button class="btn ghost small right" data-toggle-law="${esc(i.id)}" data-active="${i.active}">${i.active ? 'Disable' : 'Enable'}</button>
            </div>
            <div class="muted mono" style="margin-top:6px; white-space:pre-wrap">${esc((i.body || '').slice(0, 400))}</div></div>`)
            .join('');
          document.querySelectorAll('[data-toggle-law]').forEach((b) => {
            b.onclick = async () => {
              try {
                await api('/instructions/' + b.dataset.toggleLaw, {
                  method: 'PATCH',
                  body: JSON.stringify({ active: b.dataset.active !== 'true' }),
                });
                loadLaw();
              } catch (err) { toast(err.message, true); }
            };
          });
        } catch (err) { $('activeLaw').textContent = err.message; }
      }

      $('saveLaw').onclick = async () => {
        const body = $('lawBody').value.trim();
        if (!body) return toast('Write the instructions first', true);
        const lines = (v) => v.split('\n').map((s) => s.trim()).filter(Boolean);
        const guardrails = {
          banned_phrases: lines($('lawBanned').value),
          required_phrases: lines($('lawRequired').value),
        };
        const max = Number($('lawMax').value);
        if (max > 0) guardrails.max_caption_chars = max;
        $('saveLaw').disabled = true;
        try {
          await api('/instructions', {
            method: 'POST',
            body: JSON.stringify({ name: $('lawName').value.trim() || undefined, scope: $('lawScope').value, body, guardrails }),
          });
          $('lawBody').value = '';
          toast('New law version published');
          loadLaw();
        } catch (err) { toast(err.message, true); }
        finally { $('saveLaw').disabled = false; }
      };

      $('runAgent').onclick = async () => {
        const btn = $('runAgent');
        btn.disabled = true;
        $('agentTrace').textContent = 'Running…';
        try {
          const out = await api('/agent/run', {
            method: 'POST',
            body: JSON.stringify({ goal: $('agentGoal').value.trim(), maxSteps: Number($('agentSteps').value) || 4 }),
          });
          $('agentTrace').textContent = JSON.stringify(out, null, 2);
        } catch (err) {
          $('agentTrace').textContent = err.message;
        } finally { btn.disabled = false; }
      };

      if (opsToken) {
        api('/metrics').then(unlock).catch(() => {
          $('gate').classList.remove('hidden');
          $('app').classList.add('hidden');
        });
      }
    
