/* ---------------- NÄIDISED (näidislehtede generaator, demo.talutech.ee) ---------------- */
(function () {
  const ui = { loaded: false, loading: false, demos: [], industries: [], editing: null, busy: false, q: "" };
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (iso) => {
    if (!iso) return "–";
    const d = new Date(iso.replace(" ", "T") + "Z");
    return isNaN(d) ? iso : d.toLocaleString("et-EE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  async function load() {
    ui.loading = true;
    try {
      const r = await api("/api/demos");
      ui.demos = r.demos || [];
      ui.industries = r.industries || [];
      ui.loaded = true;
    } catch (e) { toast(e.message || "Näidiste laadimine ebaõnnestus"); }
    ui.loading = false;
    if (state.tab === "demos") render();
  }

  window.renderDemos = function () {
    if (!ui.loaded) { if (!ui.loading) load(); return `<div class="card"><p class="muted">Laen näidiseid…</p></div>`; }
    const e = ui.editing ? ui.demos.find((d) => d.id === ui.editing) || {} : {};
    const opt = ui.industries.map((i) => `<option value="${i.key}" ${e.industry === i.key ? "selected" : ""}>${h(i.label)}</option>`).join("");
    const q = ui.q.toLowerCase();
    const list = ui.demos.filter((d) => !q || `${d.company} ${d.slug} ${d.industry_label} ${d.city}`.toLowerCase().includes(q));
    const last = ui.last;
    return `
    ${last ? `<div class="card" style="margin-bottom:20px;border-color:#6fd6ff55">
      <div class="card-head"><h3>Valmis: ${h(last.company)}</h3><span class="muted">lisa see link pakkumisse</span></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <input readonly value="${h(last.url)}" style="flex:1;min-width:240px" onclick="this.select()">
        <button class="btn primary sm" data-demo-copy="${last.id}">Kopeeri link</button>
        <a class="btn ghost sm" href="${h(last.url)}" target="_blank" rel="noopener">Ava leht ↗</a>
        <button class="btn ghost sm" id="demo-last-close">Sulge</button>
      </div></div>` : ""}
    <div class="card" style="margin-bottom:20px">
      <div class="card-head"><h3>${ui.editing ? "Muuda näidislehte" : "Loo uus näidisleht"}</h3><span class="muted">leht tekib aadressile demo.talutech.ee/firmanimi</span></div>
      <form id="demo-form" class="demo-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px 16px">
        <label>Firma nimi *<input name="company" required maxlength="120" value="${h(e.company)}" placeholder="nt Kase Ehitus OÜ"></label>
        <label>Valdkond<select name="industry">${opt}</select></label>
        <label>Linn / piirkond<input name="city" value="${h(e.city)}" placeholder="nt Tartu"></label>
        <label>Telefon<input name="phone" value="${h(e.phone)}" placeholder="+372 5555 5555"></label>
        <label>E-post<input name="email" type="email" value="${h(e.email)}" placeholder="info@firma.ee"></label>
        <label>Aadress<input name="address" value="${h(e.address)}" placeholder="Tänav 1"></label>
        <label style="grid-column:1/-1">Oma pealkiri (valikuline)<input name="tagline" value="${h(e.tagline)}" placeholder="Jäta tühjaks, et kasutada valdkonna vaikepealkirja"></label>
        <label style="grid-column:1/-1">Oma teenused (valikuline, komaga eraldatud)<input name="services" value="${h(e.services)}" placeholder="Jäta tühjaks, et kasutada valdkonna teenuseid"></label>
        <label>Aadressi lõpp (valikuline)<input name="slug" value="${h(e.slug || "")}" placeholder="tehakse firma nimest"></label>
        <div style="grid-column:1/-1;display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn primary" type="submit" ${ui.busy ? "disabled" : ""}>${ui.busy ? "Genereerin…" : ui.editing ? "Salvesta ja genereeri uuesti" : "Loo näidisleht"}</button>
          ${ui.editing ? `<button class="btn ghost" type="button" id="demo-cancel">Tühista</button>` : ""}
        </div>
      </form>
    </div>

    <div class="toolbar">
      <div class="muted">${ui.demos.length} näidislehte</div>
      <div class="filters"><input type="search" id="f-demo-q" placeholder="Otsi firmat…" value="${h(ui.q)}"></div>
    </div>
    <div class="card table-wrap">
      ${list.length ? `<table><thead><tr><th>Firma</th><th>Valdkond</th><th>Link</th><th>Loodud</th><th></th></tr></thead><tbody>
        ${list.map((d) => `<tr>
          <td><strong>${h(d.company)}</strong>${d.city ? `<div class="muted">${h(d.city)}</div>` : ""}</td>
          <td>${h(d.industry_label)}</td>
          <td><a href="${h(d.url)}" target="_blank" rel="noopener">${h(d.url.replace("https://", ""))}</a></td>
          <td class="muted">${fmt(d.updated_at || d.created_at)}${d.created_by ? `<div>${h(d.created_by)}</div>` : ""}</td>
          <td style="white-space:nowrap;text-align:right">
            <button class="btn primary xs" data-demo-copy="${d.id}">Kopeeri link</button>
            <button class="btn ghost xs" data-demo-edit="${d.id}">Muuda</button>
            <button class="btn danger xs" data-demo-del="${d.id}">Kustuta</button>
          </td></tr>`).join("")}
      </tbody></table>` : `<p class="muted" style="padding:18px">${ui.demos.length ? "Otsingule vastavaid näidiseid pole." : "Näidislehti veel pole. Loo esimene ülal olevast vormist."}</p>`}
    </div>`;
  };

  const copy = async (url) => {
    try { await navigator.clipboard.writeText(url); toast("Link kopeeritud: " + url); }
    catch { try { window.prompt("Kopeeri link:", url); } catch { toast(url); } }
  };

  window.bindDemos = function () {
    $("#demo-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const body = Object.fromEntries(new FormData(ev.target).entries());
      ui.busy = true; render();
      try {
        const url = ui.editing ? `/api/demos/${ui.editing}` : "/api/demos";
        const r = await api(url, { method: "POST", body: JSON.stringify(body) });
        const i = ui.demos.findIndex((d) => d.id === r.id);
        if (i >= 0) ui.demos[i] = r; else ui.demos.unshift(r);
        ui.editing = null;
        ui.last = r;
      } catch (e) { toast(e.message || "Genereerimine ebaõnnestus"); }
      ui.busy = false; render();
    });
    $("#demo-last-close")?.addEventListener("click", () => { ui.last = null; render(); });
    $("#demo-cancel")?.addEventListener("click", () => { ui.editing = null; render(); });
    $("#f-demo-q")?.addEventListener("input", (e) => { ui.q = e.target.value; renderKeepFocus("f-demo-q"); });
    $$("[data-demo-copy]").forEach((el) => el.addEventListener("click", () => {
      const d = ui.demos.find((x) => x.id === Number(el.dataset.demoCopy)); if (d) copy(d.url);
    }));
    $$("[data-demo-edit]").forEach((el) => el.addEventListener("click", () => {
      ui.editing = Number(el.dataset.demoEdit); render(); window.scrollTo({ top: 0, behavior: "smooth" });
    }));
    $$("[data-demo-del]").forEach((el) => el.addEventListener("click", async () => {
      const d = ui.demos.find((x) => x.id === Number(el.dataset.demoDel));
      if (!d || !confirm(`Kustutada näidisleht "${d.company}"? Link ${d.url} lakkab töötamast.`)) return;
      try { await api(`/api/demos/${d.id}`, { method: "DELETE" }); ui.demos = ui.demos.filter((x) => x.id !== d.id); if (ui.last?.id === d.id) ui.last = null; toast("Kustutatud"); }
      catch (e) { toast(e.message || "Kustutamine ebaõnnestus"); }
      render();
    }));
  };
})();
