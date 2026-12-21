/* ---------------- MEILID (veebilehe pakkumised + vastused, Zoho Mail IMAP) ---------------- */
(function () {
  const ui = { filter: "Kõik", query: "", open: {}, syncing: false };

  const OFFER_TEMPLATE = (ref) => `Teema: Veebileht ettevõttele [Ettevõte]? [${ref}]

Tere, [Nimi]!

Otsisin teie ettevõtet internetist ja märkasin, et [Ettevõte] veebilehte veel ei ole. Täna otsib enamik kliente teenusepakkujat esmalt Google'ist. Ilma veebileheta jõuavad nad sageli konkurendi juurde, kuigi teie pakute sama või paremat teenust.

Olen Andreas Talutechist. Teeme väikeettevõtetele lihtsaid, kiireid ja mobiilisõbralikke veebilehti ning hoolitseme kõige eest ise: disain, tekstid, domeen ja majutus. Teie ei pea tehnikaga tegelema.

Tavaliselt saab leht valmis 2 nädalaga ja hind algab [summa] eurost. Võin teha teile ka tasuta näidise, et näeksite, milline teie leht välja näeks.

Kas teil oleks huvi? Vastake lihtsalt sellele kirjale ja saadan näidise või helistan, kui see teile paremini sobib.

Lugupidamisega
Andreas
Talutech | talutech.ee

—
Pakkumise viide: ${ref}`;

  const fmtDT = (iso) => {
    if (!iso) return "–";
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString("et-EE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const threadState = (t) => {
    if (t.status && t.status !== "Automaatne") return t.status;
    return t.reply_count > 0 ? "Vastatud" : "Ootab vastust";
  };
  const stateBadge = (s) => ({ Positiivne: "b-ok", Negatiivne: "b-bad", Vastatud: "b-ok", Huvitatud: "b-ok", Klient: "b-ok", "Ootab vastust": "b-warn", "Ei soovi": "b-bad", Suletud: "b-mute" }[s] || "b-mute");

  // Hide quoted history ("> ..." lines and everything after "... kirjutas:" / "wrote:" / "---- On ...") for readability.
  const splitQuoted = (body) => {
    const lines = String(body || "").split("\n");
    let cut = lines.length;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (/^(On|Kuupäeval|Le|Am)\b.*(wrote|kirjutas|a écrit|schrieb):?$/i.test(l) || /^-{2,}\s*(Original Message|On .* wrote|Algne kiri)/i.test(l) || /^-{4,} On .*-{4,}$/.test(l) || (/^>/.test(l) && i > 0 && lines.slice(i).every((x) => !x.trim() || /^>/.test(x.trim())))) {
        cut = i;
        break;
      }
    }
    return { main: lines.slice(0, cut).join("\n").trim(), quoted: lines.slice(cut).join("\n").trim() };
  };

  window.renderMails = function () {
    const data = state.mails || { threads: [], configured: false, status: {} };
    const threads = data.threads || [];
    const q = ui.query.toLowerCase();
    const rows = threads.filter((t) => {
      const s = threadState(t);
      if (ui.filter === "Ootab vastust" && s !== "Ootab vastust") return false;
      if (ui.filter === "Vastatud" && t.reply_count === 0) return false;
      if (ui.filter === "Positiivne" && !["Positiivne", "Huvitatud", "Klient"].includes(t.status)) return false;
      if (ui.filter === "Negatiivne" && !["Negatiivne", "Ei soovi"].includes(t.status)) return false;
      if (q && !`${t.key} ${t.subject} ${t.to} ${t.notes} ${t.messages.map((m) => m.from_addr + " " + m.from_name).join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const replied = threads.filter((t) => t.reply_count > 0).length;
    const posCnt = threads.filter((t) => ["Positiivne", "Huvitatud", "Klient"].includes(t.status)).length;
    const negCnt = threads.filter((t) => ["Negatiivne", "Ei soovi"].includes(t.status)).length;
    const waiting = threads.length - replied;
    const rate = threads.length ? Math.round((replied / threads.length) * 100) : 0;
    const canEdit = ["admin", "müügispetsialist"].includes(state.role);
    const st = data.status || {};

    const notice = !data.configured
      ? `<div class="card" style="margin-bottom:14px"><strong>Firmameil pole veel ühendatud.</strong>
           <div class="muted" style="font-size:13px;margin-top:6px">${state.role === "admin"
             ? `Ava <a href="#" data-goto="settings">Seaded</a> → „Firmameili ühendus (Zoho Mail)" ja ühenda Zoho postkastid (juhised on seal). Seejärel ilmuvad siia kõik saadetud kirjad, milles on rida „${esc(data.marker || "TT-VEEB-")}…", ja neile tulnud vastused.`
             : "Palu adminil firmameil Seadetes ühendada."}</div></div>`
      : st.last_error ? `<div class="card" style="margin-bottom:14px"><span class="badge b-bad">Viga</span> <span style="font-size:13px">${esc(st.last_error)}</span></div>` : "";

    return `
      ${notice}
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">Saadetud pakkumisi</div><div class="kpi-val">${threads.length}</div></div>
        <div class="kpi"><div class="kpi-label">Vastatud</div><div class="kpi-val pos">${replied}</div><div class="kpi-sub">${rate}% vastas • 👍 ${posCnt} • 👎 ${negCnt}</div></div>
        <div class="kpi"><div class="kpi-label">Ootab vastust</div><div class="kpi-val warn-txt">${waiting}</div></div>
        <div class="kpi"><div class="kpi-label">Järgmine viide</div><div class="kpi-val" style="font-size:18px;white-space:nowrap">${esc(data.next_ref || "")}</div><div class="kpi-sub">Viimane sünk: ${esc(fmtDT(st.last_sync))}</div></div>
      </div>

      <div class="toolbar">
        <div class="tabs-inline">
          ${["Kõik", "Ootab vastust", "Vastatud", "Positiivne", "Negatiivne"].map((r) => `<button class="pill-btn ${ui.filter === r ? "active" : ""}" data-mail-filter="${r}">${r}</button>`).join("")}
        </div>
        <div class="filters">
          <input type="search" id="f-mail-q" placeholder="Otsi firmat, viidet, aadressi..." value="${esc(ui.query)}">
          <button class="btn ghost sm" id="mail-copy-tpl">⧉ Kopeeri pakkumise mall</button>
          ${data.configured ? `<button class="btn primary sm" id="mail-sync-btn" ${ui.syncing ? "disabled" : ""}>${ui.syncing ? "Sünkroonin…" : "↻ Sünkrooni"}</button>` : ""}
        </div>
      </div>

      <div style="display:grid;gap:12px">
        ${rows.map((t) => {
          const s = threadState(t);
          const open = !!ui.open[t.key];
          return `
          <div class="card mail-thread">
            <div class="mail-head" data-mail-toggle="${esc(t.key)}" style="cursor:pointer;display:flex;gap:12px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap">
              <div style="min-width:0;flex:1">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <span class="badge b-mute">${esc(t.key)}</span>
                  <span class="badge ${stateBadge(s)}">${esc(s)}</span>
                  ${t.reply_count ? `<span class="muted" style="font-size:12px">${mailIcon(12)} ${t.reply_count} vastus${t.reply_count > 1 ? "t" : ""}</span>` : ""}
                </div>
                <div style="margin-top:8px"><strong>${esc(t.to || "–")}</strong></div>
                <div class="muted" style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.subject)}</div>
              </div>
              <div style="text-align:right;font-size:12px" class="muted">
                ${canEdit ? `<div style="display:flex;gap:6px;justify-content:flex-end;margin-bottom:8px">
                  <button type="button" class="btn ${t.status === "Positiivne" ? "primary" : "ghost"} xs" data-mail-verdict="${esc(t.key)}" data-verdict="Positiivne" title="Positiivne vastus">👍 Positiivne</button>
                  <button type="button" class="btn ${t.status === "Negatiivne" ? "danger" : "ghost"} xs" data-mail-verdict="${esc(t.key)}" data-verdict="Negatiivne" title="Negatiivne vastus">👎 Negatiivne</button>
                </div>` : ""}
                <div>Saadetud ${esc(fmtDT(t.sent_at))}</div>
                <div>Viimane ${esc(fmtDT(t.last_at))}</div>
                <div style="margin-top:6px">${open ? "▲ Peida" : "▼ Ava kirjavahetus"}</div>
              </div>
            </div>
            ${open ? `
              <div class="mail-body" style="margin-top:14px;border-top:1px solid var(--line);padding-top:14px;display:grid;gap:12px">
                ${canEdit ? `
                  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                    <label style="font-size:12px" class="muted">Staatus
                      <select data-mail-status="${esc(t.key)}">${(data.thread_statuses || []).map((o) => `<option ${t.status === o ? "selected" : ""}>${o}</option>`).join("")}</select>
                    </label>
                    <input type="text" data-mail-notes="${esc(t.key)}" value="${esc(t.notes || "")}" placeholder="Märkmed (nt helistan reedel)" style="flex:1;min-width:200px">
                  </div>` : (t.notes ? `<div class="muted" style="font-size:13px">Märkmed: ${esc(t.notes)}</div>` : "")}
                ${t.messages.map((m) => {
                  const parts = splitQuoted(m.body);
                  const out = m.direction === "out";
                  return `
                  <div class="mail-msg" style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;${out ? "" : "border-color:var(--line2);background:#6fd6ff0a"}">
                    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12.5px">
                      <span><span class="badge ${out ? "b-mute" : "b-ok"}">${out ? "Saadetud" : "Vastus"}</span>
                        <strong style="margin-left:6px">${esc(m.from_name || m.from_addr)}</strong> <span class="muted">&lt;${esc(m.from_addr)}&gt;</span></span>
                      <span class="muted">${esc(fmtDT(m.date_iso))}</span>
                    </div>
                    <div class="muted" style="font-size:12px;margin-top:4px">${out ? `Kellele: ${esc(m.to_addrs)}` : `Kellele: ${esc(m.to_addrs)}`}${m.folder && m.folder.includes("@") ? ` · postkast ${esc(m.folder)}` : ""}</div>
                    <div style="white-space:pre-wrap;font-size:13.5px;line-height:1.55;margin-top:10px;max-height:420px;overflow:auto">${esc(parts.main || m.body)}</div>
                    ${parts.quoted && parts.main ? `<details style="margin-top:8px"><summary class="muted" style="font-size:12px;cursor:pointer">Näita tsiteeritud teksti</summary><div class="muted" style="white-space:pre-wrap;font-size:12.5px;margin-top:6px;max-height:300px;overflow:auto">${esc(parts.quoted)}</div></details>` : ""}
                  </div>`;
                }).join("")}
              </div>` : ""}
          </div>`;
        }).join("") || `<div class="card muted">${threads.length ? "Filtrile vastavaid kirju pole." : `Pakkumisi veel pole. Saada firmameililt kiri, milles on rida „Pakkumise viide: ${esc(data.next_ref || "TT-VEEB-…")}", ja see ilmub siia järgmise sünkroonimisega.`}</div>`}
      </div>
    `;
  };

  async function reloadMails() {
    try { state.mails = await api("/api/mails"); } catch {}
    render();
  }

  window.bindMails = function () {
    $$("[data-mail-filter]").forEach((el) => el.addEventListener("click", () => { ui.filter = el.dataset.mailFilter; render(); }));
    $("#f-mail-q")?.addEventListener("input", (e) => { ui.query = e.target.value; renderKeepFocus("f-mail-q"); });
    $$("[data-mail-toggle]").forEach((el) => el.addEventListener("click", () => { const k = el.dataset.mailToggle; ui.open[k] = !ui.open[k]; render(); }));
    $("#mail-copy-tpl")?.addEventListener("click", async () => {
      const text = OFFER_TEMPLATE(state.mails?.next_ref || "TT-VEEB-");
      try { await navigator.clipboard.writeText(text); toast(`Mall kopeeritud (viide ${state.mails?.next_ref || ""})`); }
      catch { window.prompt("Kopeeri mall:", text); }
    });
    $("#mail-sync-btn")?.addEventListener("click", async () => {
      ui.syncing = true; render();
      try {
        const r = await fetch("/api/mails/sync", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" });
        const j = await r.json().catch(() => ({}));
        if (j.ok) toast(`Sünkroonitud: ${j.added_out || 0} uut pakkumist, ${j.added_in || 0} uut vastust`);
        else toast(j.error || "Sünkroonimine ebaõnnestus");
      } catch { toast("Sünkroonimine ebaõnnestus"); }
      ui.syncing = false;
      await reloadMails();
    });
    const save = async (key, patch) => {
      try {
        await api("/api/mails/thread", { method: "POST", body: JSON.stringify({ key, ...patch }) });
        const t = state.mails?.threads?.find((x) => x.key === key);
        if (t) Object.assign(t, patch);
        toast("Salvestatud");
      } catch (e) { toast(e.message || "Salvestamine ebaõnnestus"); }
    };
    $$("[data-mail-verdict]").forEach((el) => el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const t = state.mails?.threads?.find((x) => x.key === el.dataset.mailVerdict);
      const next = t && t.status === el.dataset.verdict ? "Automaatne" : el.dataset.verdict;
      await save(el.dataset.mailVerdict, { status: next });
      render();
    }));
    $$("[data-mail-status]").forEach((el) => el.addEventListener("change", async () => { await save(el.dataset.mailStatus, { status: el.value }); render(); }));
    $$("[data-mail-notes]").forEach((el) => el.addEventListener("change", () => save(el.dataset.mailNotes, { notes: el.value })));
  };

  /* ---- Seaded: firmameili ühendus (ainult admin) ---- */
  window.renderMailSettings = function () {
    if (state.role !== "admin") return "";
    const ms = state.mailSettings || { status: {}, accounts: [] };
    const st = ms.status || {};
    const accs = ms.accounts || [];
    const ok = accs.length > 0;
    const form = `
      <ol style="font-size:13px;line-height:1.6;margin:0 0 14px 18px">
        <li>Logi sisse <strong>selle postkasti</strong> Zoho kontoga, mida tahad lisada, ja ava <a href="https://api-console.zoho.eu/" target="_blank" rel="noopener">api-console.zoho.eu</a> → <strong>Add Client</strong> → <strong>Self Client</strong> → Create.</li>
        <li>Kopeeri <strong>Client ID</strong> ja <strong>Client Secret</strong> (vahekaart Client Secret) allolevatesse lahtritesse.</li>
        <li>Vahekaardil <strong>Generate Code</strong> kleebi Scope lahtrisse:<br><code style="user-select:all;font-size:12px">ZohoMail.messages.READ,ZohoMail.accounts.READ,ZohoMail.folders.READ</code><br>vali Time Duration 10 minutes, kirjelduseks „Talutech admin" → Create.</li>
        <li>Kleebi saadud kood allpool ja vajuta <strong>Ühenda</strong>. Iga järgmise postkasti jaoks korda samme selle postkasti kontoga.</li>
      </ol>
      <form id="zoho-connect-form" class="modal-body">
        <div class="form-row">
          <label>Client ID <input type="text" name="client_id" autocomplete="off" required></label>
          <label>Client Secret <input type="password" name="client_secret" autocomplete="new-password" required></label>
        </div>
        <label>Kood (Generate Code) <input type="text" name="code" autocomplete="off" required></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn primary" type="submit">Ühenda postkast</button>
        </div>
      </form>`;
    return `
      <div class="card" style="margin-top:14px">
        <div class="card-head">
          <h3>Firmameilide ühendus (Zoho Mail) – Meilid</h3>
          <span class="badge ${ok ? (st.last_error ? "b-bad" : "b-ok") : "b-warn"}">${ok ? (st.last_error ? "Viga" : `${accs.length} postkasti`) : "Ühendamata"}</span>
        </div>
        <p class="muted" style="font-size:12.5px;margin-bottom:10px">Meilid loeb Zoho Mail API kaudu (ainult lugemine) kõigi ühendatud postkastide saadetud kirju, milles on „${esc(ms.marker || "TT-VEEB-")}", ja neile tulnud vastuseid. Sünkroonimine käib iga 5 minuti järel.</p>
        ${ok ? `
          <div class="mini-list" style="margin-bottom:10px">
            ${accs.map((a) => `
              <div class="mini-item">
                <div><strong>${esc(a.user)}</strong></div>
                <button class="btn ghost xs" data-mail-disconnect="${esc(a.account_id)}" data-mail-user="${esc(a.user)}">Eemalda</button>
              </div>`).join("")}
          </div>
          <div class="muted" style="font-size:12px;margin-bottom:12px">Viimane sünk: ${esc(fmtDT(st.last_sync))}${st.last_error ? ` · <span class="neg">${esc(st.last_error)}</span>` : ""}</div>
          <details ${accs.length ? "" : "open"}><summary style="cursor:pointer;font-weight:600;margin-bottom:10px">+ Lisa veel üks postkast</summary>${form}</details>`
        : `<p class="muted" style="font-size:12.5px;margin-bottom:10px">Zoho tasuta paketis IMAP-i pole, seega ühendame Zoho Mail API kaudu. Tee need sammud:</p>${form}
           ${st.last_error ? `<div class="neg" style="font-size:12px;margin-top:8px">${esc(st.last_error)}</div>` : ""}`}
      </div>`;
  };

  async function refreshMailState() {
    try { state.mailSettings = await api("/api/mail-settings"); state.mails = await api("/api/mails"); } catch {}
    render();
  }

  window.bindMailSettings = function () {
    $("#zoho-connect-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Ühendan…";
      const body = Object.fromEntries(new FormData(e.target).entries());
      try {
        const r = await api("/api/mail-settings/connect", { method: "POST", body: JSON.stringify(body) });
        const s = r.sync || {};
        toast(s.ok ? `Ühendatud (${r.user}): ${s.added_out || 0} pakkumist, ${s.added_in || 0} vastust` : `Ühendatud (${r.user}), aga sünk: ${s.error || "viga"}`);
      } catch (err) { toast(err.message || "Ühendamine ebaõnnestus"); }
      await refreshMailState();
    });
    $$("[data-mail-disconnect]").forEach((el) => el.addEventListener("click", async () => {
      if (!confirm(`Eemaldada postkast ${el.dataset.mailUser}? Juba laaditud kirjad jäävad alles.`)) return;
      try { await api("/api/mail-settings", { method: "PUT", body: JSON.stringify({ disconnect_account: el.dataset.mailDisconnect }) }); toast("Postkast eemaldatud"); } catch (err) { toast(err.message); }
      await refreshMailState();
    }));
  };
})();
