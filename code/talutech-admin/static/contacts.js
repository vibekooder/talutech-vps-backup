/* ---------------- KONTAKTID: Järvamaa firmad ilma veebileheta (äriregistri avaandmed) ---------------- */
(function () {
  const ui = { loaded: false, loading: false, data: null, q: "", muni: "Kõik", form: "Kõik", status: "Uus", onlyEmail: true, showSites: false, page: 0 };
  const PAGE = 60;

  const template = (c, ref) => ({
    subject: `Veebileht ettevõttele ${c.name}? [${ref}]`,
    body: `Tere!

Otsisin teie ettevõtet internetist ja märkasin, et ${c.name} veebilehte veel ei ole. Täna otsib enamik kliente teenusepakkujat esmalt Google'ist. Ilma veebileheta jõuavad nad sageli konkurendi juurde, kuigi teie pakute sama või paremat teenust.

Olen Andreas Talutechist. Teeme väikeettevõtetele lihtsaid, kiireid ja mobiilisõbralikke veebilehti ning hoolitseme kõige eest ise: disain, tekstid, domeen ja majutus. Teie ei pea tehnikaga tegelema.

Tavaliselt saab leht valmis 2 nädalaga ja hind algab [summa] eurost. Võin teha teile ka tasuta näidise, et näeksite, milline teie leht välja näeks.

Kas teil oleks huvi? Vastake lihtsalt sellele kirjale ja saadan näidise või helistan, kui see teile paremini sobib.

Lugupidamisega
Andreas
Talutech | talutech.ee

—
Pakkumise viide: ${ref}`
  });

  const statusBadge = (s) => ({ Uus: "b-mute", "Pakkumine saadetud": "b-warn", "Ei sobi": "b-bad", "Veebileht olemas": "b-mute" }[s] || "b-mute");
  const mailInfo = (c) => {
    if (!c.mail) return c.offer_ref ? `<span class="muted" style="font-size:11.5px">${esc(c.offer_ref)} · ootab Meilides</span>` : "";
    const st = c.mail.status !== "Automaatne" ? c.mail.status : (c.mail.replies > 0 ? "Vastatud" : "Ootab vastust");
    return `<span class="badge ${["Positiivne", "Huvitatud", "Klient", "Vastatud"].includes(st) ? "b-ok" : st === "Ootab vastust" ? "b-warn" : "b-bad"}" title="${esc(c.offer_ref)}">${esc(st)}</span>`;
  };

  async function load(force) {
    if (ui.loading || (ui.loaded && !force)) return;
    ui.loading = true;
    try { ui.data = await api("/api/contacts"); ui.loaded = true; }
    catch (e) { toast(e.message || "Kontaktide laadimine ebaõnnestus"); }
    ui.loading = false;
    if (state.tab === "contacts") render();
  }

  function filtered() {
    const q = ui.q.toLowerCase();
    return (ui.data?.companies || []).filter((c) => {
      if (!ui.showSites && (c.www || c.found_site)) return false;
      if (ui.onlyEmail && !c.emails) return false;
      if (ui.muni !== "Kõik" && c.municipality !== ui.muni) return false;
      if (ui.form !== "Kõik" && c.form !== ui.form) return false;
      if (ui.status !== "Kõik" && c.status !== ui.status) return false;
      if (q && !`${c.name} ${c.activity} ${c.settlement} ${c.emails} ${c.phones} ${c.code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  window.renderContacts = function () {
    if (!ui.loaded) { load(); return `<div class="card muted">Laen firmade nimekirja…</div>`; }
    const d = ui.data || {};
    if (!d.ready) return `<div class="card">Äriregistri andmeid pole veel laaditud. Need laaditakse automaatselt kord nädalas.</div>`;
    const all = d.companies || [];
    const noSite = all.filter((c) => !c.www && !c.found_site);
    const withEmail = noSite.filter((c) => c.emails);
    const sent = all.filter((c) => c.offer_ref);
    const positive = sent.filter((c) => c.mail && ["Positiivne", "Huvitatud", "Klient"].includes(c.mail.status));
    const munis = ["Kõik", ...[...new Set(all.map((c) => c.municipality).filter(Boolean))].sort()];
    const forms = ["Kõik", ...[...new Set(all.map((c) => c.form).filter(Boolean))].sort()];
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE));
    ui.page = Math.min(ui.page, pages - 1);
    const pageRows = rows.slice(ui.page * PAGE, ui.page * PAGE + PAGE);
    const canEdit = ["admin", "müügispetsialist"].includes(state.role);

    return `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">Järvamaa firmad ilma veebileheta</div><div class="kpi-val">${noSite.length}</div><div class="kpi-sub">kokku ${all.length} aktiivset firmat</div></div>
        <div class="kpi"><div class="kpi-label">Neist e-postiga</div><div class="kpi-val pos">${withEmail.length}</div></div>
        <div class="kpi"><div class="kpi-label">Pakkumine saadetud</div><div class="kpi-val warn-txt">${sent.length}</div><div class="kpi-sub">👍 ${positive.length} positiivset</div></div>
        <div class="kpi"><div class="kpi-label">Järgmine viide</div><div class="kpi-val" style="font-size:18px;white-space:nowrap">${esc(d.next_ref || "")}</div><div class="kpi-sub">Andmed: ${esc(d.imported_at || "–")}</div></div>
      </div>

      <div class="toolbar">
        <div class="tabs-inline">
          ${["Uus", "Pakkumine saadetud", "Ei sobi", "Veebileht olemas", "Kõik"].map((s) => `<button class="pill-btn ${ui.status === s ? "active" : ""}" data-ct-status="${s}">${s}</button>`).join("")}
        </div>
        <div class="filters">
          <input type="search" id="f-ct-q" placeholder="Otsi nime, tegevusala, küla…" value="${esc(ui.q)}">
          <select id="f-ct-muni">${munis.map((m) => `<option value="${esc(m)}" ${ui.muni === m ? "selected" : ""}>${m === "Kõik" ? "Kõik vallad" : esc(m)}</option>`).join("")}</select>
          <select id="f-ct-form">${forms.map((m) => `<option value="${esc(m)}" ${ui.form === m ? "selected" : ""}>${m === "Kõik" ? "Kõik õiguslikud vormid" : esc(m)}</option>`).join("")}</select>
        </div>
      </div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin:-4px 0 12px;font-size:13px">
        <label class="check-row" style="margin:0"><input type="checkbox" id="f-ct-email" ${ui.onlyEmail ? "checked" : ""}> Ainult e-postiga</label>
        <label class="check-row" style="margin:0"><input type="checkbox" id="f-ct-sites" ${ui.showSites ? "checked" : ""}> Näita ka veebilehega firmasid</label>
        <span class="muted">${rows.length} firmat</span>
      </div>

      <div class="card table-wrap">
        <table>
          <thead><tr><th>Firma</th><th>Tegevusala</th><th>Asukoht</th><th>Kontakt</th><th>Staatus</th>${canEdit ? `<th class="right">Tegevused</th>` : ""}</tr></thead>
          <tbody>
            ${pageRows.map((c) => `
              <tr>
                <td style="min-width:180px">
                  <strong>${esc(c.name)}</strong>
                  <div class="muted" style="font-size:12px">${esc(c.form)} · <a href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.code)}</a>${c.employees != null ? ` · ${esc(c.employees)} töötajat` : ""}</div>
                  ${c.found_site || c.www ? `<div style="font-size:12px"><a href="${esc(c.found_site || (/^https?:/.test(c.www) ? c.www : "https://" + c.www))}" target="_blank" rel="noopener">${esc(c.found_site || c.www)}</a></div>` : ""}
                  ${!c.found_site && !c.www && c.maybe_site ? `<div class="muted" style="font-size:11.5px" title="E-posti domeenil on leht, aga see võib olla jagatud (nt internetipakkuja)">? <a href="${esc(c.maybe_site)}" target="_blank" rel="noopener">${esc(c.maybe_site.replace(/^https?:\/\//, ""))}</a></div>` : ""}
                </td>
                <td style="font-size:12.5px;max-width:240px">${esc(c.activity || "–")}</td>
                <td style="font-size:12.5px">${esc(c.municipality)}<div class="muted" style="font-size:11.5px">${esc(c.settlement !== c.municipality ? c.settlement : "")}</div></td>
                <td style="font-size:12.5px">${c.emails ? c.emails.split(", ").map((e) => `<div>${esc(e)}</div>`).join("") : `<span class="muted">e-post puudub</span>`}${c.phones ? `<div class="muted">${esc(c.phones)}</div>` : ""}</td>
                <td><span class="badge ${statusBadge(c.status)}">${esc(c.status)}</span><div style="margin-top:4px">${mailInfo(c)}</div></td>
                ${canEdit ? `
                  <td class="right"><div class="actions" style="justify-content:flex-end;flex-wrap:wrap">
                    ${c.emails ? `<button class="btn primary xs" data-ct-offer="${c.code}">${c.offer_ref ? "Ava pakkumine" : "Saada pakkumine"}</button>` : ""}
                    ${["Ei sobi", "Veebileht olemas"].includes(c.status) && !c.www
                      ? `<button class="btn ghost xs" data-ct-set="${c.code}" data-val="Uus">Taasta</button>`
                      : `<button class="btn ghost xs" data-ct-set="${c.code}" data-val="Veebileht olemas" title="Firmal on leht juba olemas">Leht olemas</button>
                         <button class="btn ghost xs" data-ct-set="${c.code}" data-val="Ei sobi">Ei sobi</button>`}
                  </div></td>` : ""}
              </tr>`).join("") || `<tr><td colspan="6" class="muted">Filtrile vastavaid firmasid pole.</td></tr>`}
          </tbody>
        </table>
      </div>
      ${pages > 1 ? `<div style="display:flex;gap:8px;justify-content:center;align-items:center;margin-top:12px">
        <button class="btn ghost sm" data-ct-page="-1" ${ui.page === 0 ? "disabled" : ""}>← Eelmine</button>
        <span class="muted" style="font-size:13px">Leht ${ui.page + 1} / ${pages}</span>
        <button class="btn ghost sm" data-ct-page="1" ${ui.page >= pages - 1 ? "disabled" : ""}>Järgmine →</button></div>` : ""}
      <p class="muted" style="font-size:11.5px;margin-top:12px">Allikas: Äriregistri avaandmed (RIK, CC BY 4.0), uuendatakse kord nädalas. Veebilehe olemasolu on kontrollitud registrisse märgitud aadressi ja firma e-posti domeeni järgi.</p>
    `;
  };

  function openOffer(c, ref) {
    const t = template(c, ref);
    const to = (c.emails || "").split(", ")[0];
    const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(t.body)}`;
    $("#modal-title").textContent = `Pakkumine: ${c.name}`;
    const form = $("#modal-form");
    form.onsubmit = (e) => e.preventDefault();
    form.innerHTML = `
      <label>Kellele <input type="text" id="ct-to" value="${esc(to)}" readonly></label>
      <label>Teema <input type="text" id="ct-subj" value="${esc(t.subject)}" readonly></label>
      <label>Kiri (asenda [summa] enne saatmist) <textarea id="ct-body" rows="14">${esc(t.body)}</textarea></label>
      <p class="muted" style="font-size:12px">Saada kiri oma Zoho postkastist. Viide ${esc(ref)} peab teemas ja jaluses alles jääma, siis ilmuvad kiri ja vastused automaatselt Meilidesse.</p>
      <div class="modal-foot" style="flex-wrap:wrap">
        <button type="button" class="btn ghost" id="ct-release">Tühista (ei saatnud)</button>
        <button type="button" class="btn ghost" id="ct-copy">⧉ Kopeeri kiri</button>
        <a class="btn ghost" href="https://mail.zoho.eu/zm/" target="_blank" rel="noopener">Ava Zoho Mail</a>
        <a class="btn primary" id="ct-mailto" href="${mailto}">Ava meiliprogrammis</a>
      </div>`;
    $(".modal").classList.add("modal-wide");
    $("#modal-backdrop").classList.remove("hidden");
    const copy = async (txt, msg) => { try { await navigator.clipboard.writeText(txt); toast(msg); } catch { window.prompt("Kopeeri:", txt); } };
    $("#ct-copy").onclick = () => copy(`${$("#ct-subj").value}\n\n${$("#ct-body").value}`, "Teema ja kiri kopeeritud");
    $("#ct-body").addEventListener("input", () => {
      $("#ct-mailto").href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent($("#ct-body").value)}`;
    });
    $("#ct-release").onclick = async () => {
      try { await api("/api/contacts/release", { method: "POST", body: JSON.stringify({ code: c.code }) }); toast("Pakkumine tühistatud"); } catch (e) { toast(e.message); }
      closeModal(); await load(true);
    };
  }

  window.bindContacts = function () {
    $$("[data-ct-status]").forEach((el) => el.addEventListener("click", () => { ui.status = el.dataset.ctStatus; ui.page = 0; render(); }));
    $("#f-ct-q")?.addEventListener("input", (e) => { ui.q = e.target.value; ui.page = 0; renderKeepFocus("f-ct-q"); });
    $("#f-ct-muni")?.addEventListener("change", (e) => { ui.muni = e.target.value; ui.page = 0; render(); });
    $("#f-ct-form")?.addEventListener("change", (e) => { ui.form = e.target.value; ui.page = 0; render(); });
    $("#f-ct-email")?.addEventListener("change", (e) => { ui.onlyEmail = e.target.checked; ui.page = 0; render(); });
    $("#f-ct-sites")?.addEventListener("change", (e) => { ui.showSites = e.target.checked; ui.page = 0; render(); });
    $$("[data-ct-page]").forEach((el) => el.addEventListener("click", () => { ui.page += Number(el.dataset.ctPage); render(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    $$("[data-ct-set]").forEach((el) => el.addEventListener("click", async () => {
      try { await api("/api/contacts/status", { method: "POST", body: JSON.stringify({ code: Number(el.dataset.ctSet), status: el.dataset.val }) }); }
      catch (e) { toast(e.message); }
      await load(true);
    }));
    $$("[data-ct-offer]").forEach((el) => el.addEventListener("click", async () => {
      const c = ui.data.companies.find((x) => x.code === Number(el.dataset.ctOffer));
      if (!c) return;
      try {
        const r = await api("/api/contacts/offer", { method: "POST", body: JSON.stringify({ code: c.code, email: (c.emails || "").split(", ")[0] }) });
        openOffer(c, r.ref);
        load(true);
      } catch (e) { toast(e.message || "Viite loomine ebaõnnestus"); }
    }));
  };
})();
