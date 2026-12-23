const state = {
  user: null,
  role: "kasutaja",
  tab: "dashboard",
  projectView: "table",
  mapPickMode: false,
  dashboard: null,
  technicians: [],
  projects: [],
  callouts: [],
  transactions: [],
  inquiries: [],
  devices: [],
  sales: [],
  users: [],
  unread: {},
  emailSettings: null,
  emailLogs: [],
  filters: {
    txType: "Kõik",
    txStatus: "Kõik",
    txMonth: "",
    txQuery: "",
    projStatus: "Kõik",
    projQuery: "",
    calloutStatus: "Kõik",
    calloutQuery: "",
    inqStatus: "Kõik",
    inqQuery: "",
    devStatus: "Kõik",
    devQuery: "",
    salesResp: "Kõik",
    salesQuery: ""
  }
};

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const fmtEur = (n) => `${Number(n || 0).toLocaleString("et-EE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mailIcon = (size = 14) => `<svg class="mail-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`;

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts
  });
  if (res.status === 401) {
    showLogin();
    throw new Error("Sessioon aegunud");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Päring ebaõnnestus");
  return data;
}

function badgeClass(val) {
  switch (val) {
    case "Makstud":
    case "Valmis":
    case "Tehtud":
    case "Saadaval":
    case "Tulu":
    case "Jaatav":
    case "Valmis üleandmiseks":
      return "b-ok";
    case "Töös":
    case "Kohapeal":
    case "Väljakutsel":
    case "Kõrge":
    case "Vastuvõetud":
      return "b-hot";
    case "Ootel":
    case "Planeeritud":
    case "Diagnostika":
    case "Diagnostikas":
    case "Ootab varuosa":
    case "Ootab toomist":
    case "Ootab kliendi kinnitust":
    case "Hõivatud":
      return "b-warn";
    case "Testimisel":
    case "Teel":
    case "Veebileht":
    case "müügispetsialist":
    case "Võetud ühendust":
      return "b-vio";
    case "Uus":
      return "b-hot";
    case "Teisendatud projektiks":
    case "Teisendatud väljakutseks":
    case "Teisendatud seadmeks":
    case "Üle antud":
      return "b-ok";
    case "Tähtaja ületanud":
    case "Kiire":
    case "Kulu":
    case "Tühistatud":
    case "Ei saa parandada":
    case "Eitav":
      return "b-bad";
    default:
      return "b-mute";
  }
}

function showLogin() {
  $("#login-view").classList.remove("hidden");
  $("#app-shell").classList.add("hidden");
}

function showApp() {
  $("#login-view").classList.add("hidden");
  $("#app-shell").classList.remove("hidden");
}

async function loadAll() {
  const reqs = [
    api("/api/dashboard"),
    api("/api/technicians"),
    api("/api/projects"),
    api("/api/callouts"),
    api("/api/transactions"),
    api("/api/inquiries"),
    api("/api/devices"),
    api("/api/mails").catch(() => null),
    api("/api/email-logs"),
    api("/api/unread")
  ];
  if (state.role === "admin") {
    reqs.push(api("/api/users"), api("/api/email-settings"), api("/api/mail-settings").catch(() => null));
  }
  const [dashboard, technicians, projects, callouts, transactions, inquiries, devices, mails, emailLogs, unread, users, emailSettings, mailSettings] = await Promise.all(reqs);
  state.dashboard = dashboard;
  state.technicians = technicians;
  state.projects = projects;
  state.callouts = callouts;
  state.transactions = transactions;
  state.inquiries = inquiries || [];
  state.devices = devices || [];
  state.mails = mails || state.mails || null;
  if (mailSettings) state.mailSettings = mailSettings;
  state.emailLogs = emailLogs || [];
  state.unread = unread || {};
  if (users) state.users = users;
  if (emailSettings) state.emailSettings = emailSettings;
  applyUnreadBadges(state.unread);
  $("#nav-users")?.classList.toggle("hidden", state.role !== "admin");
  $("#sample-banner").classList.toggle("hidden", !dashboard.has_sample_data);
  render();
}

function applyUnreadBadges(counts) {
  $$("[data-badge]").forEach((el) => {
    const sec = el.dataset.badge;
    const n = Number(counts?.[sec] || 0);
    el.textContent = n > 99 ? "99+" : String(n);
    el.classList.toggle("hidden", n <= 0);
  });
}

async function refreshUnread() {
  if (!state.user || document.visibilityState === "hidden") return;
  try {
    const counts = await api("/api/unread");
    state.unread = counts || {};
    applyUnreadBadges(state.unread);
  } catch {}
}

async function markSectionSeen(tab) {
  const tracked = ["inquiries", "finance", "projects", "devices", "callouts", "sales", "technicians", "users"];
  if (!tracked.includes(tab)) return;
  const hadUnread = Number(state.unread?.[tab] || 0) > 0;
  state.unread[tab] = 0;
  applyUnreadBadges(state.unread);
  try {
    const res = await api("/api/sections/seen", { method: "POST", body: JSON.stringify({ section: tab }) });
    if (res?.unread) {
      state.unread = res.unread;
      applyUnreadBadges(state.unread);
    }
    if (hadUnread) await loadAll();
  } catch {}
}

function setTab(tab) {
  if (tab === "users" && state.role !== "admin") return;
  state.tab = tab;
  $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const titles = {
    dashboard: "Ülevaade",
    inquiries: "Päringud",
    finance: "Rahaasjad",
    projects: "Projektid",
    devices: "Seadmed (remont ja hooldus)",
    callouts: "Väljakutsed",
    sales: "Meilid",
    contacts: "Kontaktid",
    technicians: "Tehnikud",
    users: "Kasutajad",
    marketing: "Marketing",
    demos: "Näidislehed",
    settings: "Seaded"
  };
  $("#page-title").textContent = titles[tab] || "Talutech";
  $("#sidebar").classList.remove("open");
  render();
  markSectionSeen(tab);
}

function render() {
  const root = $("#content");
  if (state.tab === "dashboard") root.innerHTML = renderDashboard();
  else if (state.tab === "inquiries") root.innerHTML = renderInquiries();
  else if (state.tab === "finance") root.innerHTML = renderFinance();
  else if (state.tab === "projects") root.innerHTML = renderProjects();
  else if (state.tab === "devices") root.innerHTML = renderDevices();
  else if (state.tab === "callouts") root.innerHTML = renderCallouts();
  else if (state.tab === "sales") root.innerHTML = window.renderMails ? window.renderMails() : "";
  else if (state.tab === "contacts") root.innerHTML = window.renderContacts ? window.renderContacts() : "";
  else if (state.tab === "technicians") root.innerHTML = renderTechnicians();
  else if (state.tab === "users") root.innerHTML = renderUsers();
  else if (state.tab === "marketing") root.innerHTML = window.renderMarketing ? window.renderMarketing() : "";
  else if (state.tab === "demos") root.innerHTML = window.renderDemos ? window.renderDemos() : "";
  else if (state.tab === "settings") root.innerHTML = renderSettings() + (window.renderMailSettings ? window.renderMailSettings() : "");
  bindContentEvents();
  if (state.tab === "dashboard") window.bindKpiDetails?.();
  if (state.tab === "sales") window.bindMails?.();
  if (state.tab === "contacts") window.bindContacts?.();
  if (state.tab === "demos") window.bindDemos?.();
  if (state.tab === "settings") window.bindMailSettings?.();
  if (state.tab === "callouts") initEstoniaMap();
}

/* ---------------- DASHBOARD ---------------- */
function renderDashboard() {
  const d = state.dashboard;
  if (!d) return "";
  const f = d.finance;
  const net = f.income_paid - f.expenses_total;
  const activeProj = state.projects.filter((p) => ["Töös", "Diagnostika", "Testimisel"].includes(p.status));
  const pendingProj = state.projects.filter((p) => p.status === "Ootel");
  const openCallouts = state.callouts.filter((c) => ["Planeeritud", "Teel", "Kohapeal"].includes(c.status));
  const availTechs = state.technicians.filter((t) => t.status === "Saadaval");

  return `
    <section class="kpi-grid">
      <div class="kpi kpi-click" data-kpi="income" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Laekunud tulu kokku</div>
        <div class="kpi-val pos">${fmtEur(f.income_paid)}</div>
        <div class="kpi-sub">Sel kuul: ${fmtEur(f.month_income)}</div>
      </div>
      <div class="kpi kpi-click" data-kpi="expenses" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Kulud kokku</div>
        <div class="kpi-val neg">${fmtEur(f.expenses_total)}</div>
        <div class="kpi-sub">Sel kuul: ${fmtEur(f.month_expenses)}</div>
      </div>
      <div class="kpi kpi-click" data-kpi="net" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Puhastulem (saldo)</div>
        <div class="kpi-val ${net >= 0 ? "pos" : "neg"}">${fmtEur(net)}</div>
        <div class="kpi-sub">Laekunud miinus kulud</div>
      </div>
      <div class="kpi kpi-click" data-kpi="pending" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Laekumata arved</div>
        <div class="kpi-val warn-txt">${fmtEur(f.income_pending)}</div>
        <div class="kpi-sub">Tähtaja ületanud: ${fmtEur(f.income_overdue)}</div>
      </div>
      <div class="kpi kpi-click" data-kpi="projects" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Projektid</div>
        <div class="kpi-val hot">${activeProj.length} töös</div>
        <div class="kpi-sub">${pendingProj.length} ootel • ${state.projects.length} kokku</div>
      </div>
      <div class="kpi kpi-click" data-kpi="callouts" role="button" tabindex="0" title="Vajuta detailide nägemiseks">
        <div class="kpi-label">Väljakutsed & Tehnikud</div>
        <div class="kpi-val">${openCallouts.length} aktiivset</div>
        <div class="kpi-sub">${availTechs.length} / ${state.technicians.length} tehnikut saadaval</div>
      </div>
    </section>

    <section class="two-col">
      <div class="card">
        <div class="card-head">
          <h3>Tulud vs kulud kuude lõikes</h3>
          <span class="muted" style="font-size:12.5px">Sinine = tulu, Roosa = kulu</span>
        </div>
        ${renderMonthlyChart(d.monthly)}
      </div>

      <div class="card">
        <div class="card-head">
          <h3>Aktiivsed väljakutsed</h3>
          <button class="btn ghost xs" data-goto="callouts">Vaata kõiki →</button>
        </div>
        <div class="mini-list">
          ${openCallouts.length ? openCallouts.slice(0, 4).map((c) => `
            <div class="mini-item">
              <div>
                <strong>${esc(c.client_name)}</strong>
                <div class="muted" style="font-size:12px">${esc(c.scheduled_at)} • ${esc(c.address)}</div>
              </div>
              <span class="badge ${badgeClass(c.status)}">${esc(c.status)}</span>
            </div>
          `).join("") : `<div class="muted">Aktiivseid väljakutseid pole.</div>`}
        </div>
      </div>
    </section>

    <section class="equal-col">
      <div class="card">
        <div class="card-head">
          <h3>Töös ja ootel projektid</h3>
          <button class="btn ghost xs" data-goto="projects">Ava projektid →</button>
        </div>
        <div class="mini-list">
          ${[...activeProj, ...pendingProj].slice(0, 5).map((p) => `
            <div class="mini-item">
              <div>
                <strong>${esc(p.title)}</strong>
                <div class="muted" style="font-size:12px">${esc(p.client_name)} • ${esc(p.technician_name || "Määramata")} • ${fmtEur(p.quoted_amount)}</div>
              </div>
              <span class="badge ${badgeClass(p.status)}">${esc(p.status)}</span>
            </div>
          `).join("") || `<div class="muted">Töös ega ootel projekte pole.</div>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>Viimased rahatehingud</h3>
          <button class="btn ghost xs" data-goto="finance">Ava rahaasjad →</button>
        </div>
        <div class="mini-list">
          ${state.transactions.slice(0, 5).map((t) => `
            <div class="mini-item">
              <div>
                <strong>${esc(t.description)}</strong>
                <div class="muted" style="font-size:12px">${esc(t.date)} • ${esc(t.client_or_vendor || t.category)}</div>
              </div>
              <div style="text-align:right">
                <div class="${t.type === "Tulu" ? "pos" : "neg"}" style="font-weight:700">${t.type === "Tulu" ? "+" : "-"}${fmtEur(t.amount)}</div>
                <span class="badge ${badgeClass(t.payment_status)}">${esc(t.payment_status)}</span>
              </div>
            </div>
          `).join("") || `<div class="muted">Tehinguid pole veel lisatud.</div>`}
        </div>
      </div>
    </section>
  `;
}

function renderMonthlyChart(rows) {
  if (!rows || !rows.length) return `<div class="muted">Graafiku jaoks pole veel tehinguid.</div>`;
  const maxVal = Math.max(100, ...rows.flatMap((r) => [r.income, r.expense]));
  const w = 520, h = 210, padL = 44, padB = 28, padT = 14;
  const chartW = w - padL - 12;
  const chartH = h - padB - padT;
  const step = chartW / rows.length;
  const barW = Math.min(24, step * 0.28);

  const bars = rows.map((r, i) => {
    const cx = padL + step * i + step / 2;
    const ih = (r.income / maxVal) * chartH;
    const eh = (r.expense / maxVal) * chartH;
    const iy = padT + chartH - ih;
    const ey = padT + chartH - eh;
    return `
      <rect x="${cx - barW - 2}" y="${iy}" width="${barW}" height="${ih}" rx="5" fill="#6fd6ff"><title>${esc(r.ym)} Tulu: ${fmtEur(r.income)}</title></rect>
      <rect x="${cx + 2}" y="${ey}" width="${barW}" height="${eh}" rx="5" fill="#ff6b8b"><title>${esc(r.ym)} Kulu: ${fmtEur(r.expense)}</title></rect>
      <text x="${cx}" y="${h - 8}" text-anchor="middle" fill="#a4aab6" font-size="11">${esc(r.ym)}</text>
    `;
  }).join("");

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto">
      <line x1="${padL}" y1="${padT + chartH}" x2="${w - 8}" y2="${padT + chartH}" stroke="#ffffff1f" />
      <line x1="${padL}" y1="${padT + chartH / 2}" x2="${w - 8}" y2="${padT + chartH / 2}" stroke="#ffffff14" stroke-dasharray="4 4" />
      <text x="${padL - 6}" y="${padT + 10}" text-anchor="end" fill="#a4aab6" font-size="10">${Math.round(maxVal)}€</text>
      <text x="${padL - 6}" y="${padT + chartH / 2 + 4}" text-anchor="end" fill="#a4aab6" font-size="10">${Math.round(maxVal / 2)}€</text>
      <text x="${padL - 6}" y="${padT + chartH}" text-anchor="end" fill="#a4aab6" font-size="10">0€</text>
      ${bars}
    </svg>
  `;
}

/* ---------------- FINANCE ---------------- */
function renderFinance() {
  const f = state.filters;
  const rows = state.transactions.filter((t) => {
    if (f.txType !== "Kõik" && t.type !== f.txType) return false;
    if (f.txStatus !== "Kõik" && t.payment_status !== f.txStatus) return false;
    if (f.txMonth && !t.date.startsWith(f.txMonth)) return false;
    if (f.txQuery) {
      const q = f.txQuery.toLowerCase();
      if (!`${t.description} ${t.client_or_vendor} ${t.invoice_no} ${t.category}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const sumIn = rows.filter((r) => r.type === "Tulu" && r.payment_status === "Makstud").reduce((a, b) => a + b.amount, 0);
  const sumPend = rows.filter((r) => r.type === "Tulu" && r.payment_status !== "Makstud").reduce((a, b) => a + b.amount, 0);
  const sumOut = rows.filter((r) => r.type === "Kulu").reduce((a, b) => a + b.amount, 0);

  return `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Filtreeritud tulu (makstud)</div><div class="kpi-val pos">${fmtEur(sumIn)}</div></div>
      <div class="kpi"><div class="kpi-label">Laekumata arved</div><div class="kpi-val warn-txt">${fmtEur(sumPend)}</div></div>
      <div class="kpi"><div class="kpi-label">Filtreeritud kulud</div><div class="kpi-val neg">${fmtEur(sumOut)}</div></div>
      <div class="kpi"><div class="kpi-label">Saldo</div><div class="kpi-val ${sumIn - sumOut >= 0 ? "pos" : "neg"}">${fmtEur(sumIn - sumOut)}</div></div>
    </div>

    <div class="toolbar">
      <div class="filters">
        <select id="f-tx-type">
          ${["Kõik", "Tulu", "Kulu"].map((o) => `<option ${f.txType === o ? "selected" : ""}>${o}</option>`).join("")}
        </select>
        <select id="f-tx-status">
          ${["Kõik", "Makstud", "Ootel", "Tähtaja ületanud"].map((o) => `<option ${f.txStatus === o ? "selected" : ""}>${o}</option>`).join("")}
        </select>
        <input type="month" id="f-tx-month" value="${esc(f.txMonth)}">
        <input type="search" id="f-tx-q" placeholder="Otsi klienti, arvet..." value="${esc(f.txQuery)}">
      </div>
      <div class="filters">
        <a class="btn ghost sm" href="/api/transactions/export.csv">⬇ Ekspordi CSV</a>
        <button class="btn primary sm" id="add-tx-btn">+ Lisa tehing</button>
      </div>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kuupäev</th>
            <th>Tüüp</th>
            <th>Kirjeldus</th>
            <th>Klient / Tarnija</th>
            <th>Arve nr</th>
            <th>Staatus</th>
            <th class="right">Summa</th>
            <th class="right">Tegevused</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((t) => `
            <tr>
              <td>${esc(t.date)}</td>
              <td><span class="badge ${badgeClass(t.type)}">${esc(t.type)}</span></td>
              <td><strong>${esc(t.description)}</strong><div class="muted" style="font-size:12px">${esc(t.category)} • ${esc(t.payment_method)}${t.device_code ? ` • Seade ${esc(t.device_code)}${t.device_auto ? " (automaatne)" : ""}` : ""}</div></td>
              <td>${esc(t.client_or_vendor || "–")}</td>
              <td>${esc(t.invoice_no || "–")}</td>
              <td><span class="badge ${badgeClass(t.payment_status)}">${esc(t.payment_status)}</span></td>
              <td class="right ${t.type === "Tulu" ? "pos" : "neg"}" style="font-weight:700">${t.type === "Tulu" ? "+" : "-"}${fmtEur(t.amount)}</td>
              <td class="right">
                <div class="actions">
                  ${t.payment_status !== "Makstud" ? `<button class="btn ghost xs" data-mark-paid="transactions:${t.id}">✓ Makstud</button>` : ""}
                  <button class="btn ghost xs" data-edit="transactions:${t.id}">Muuda</button>
                  <button class="btn danger xs" data-del="transactions:${t.id}">Kustuta</button>
                </div>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="8" class="muted">Ühtegi tehingut ei leitud.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ---------------- PROJECTS ---------------- */
function renderProjects() {
  const f = state.filters;
  const statuses = ["Kõik", "Ootel", "Diagnostika", "Töös", "Testimisel", "Valmis", "Tühistatud"];
  const rows = state.projects.filter((p) => {
    if (f.projStatus !== "Kõik" && p.status !== f.projStatus) return false;
    if (f.projQuery) {
      const q = f.projQuery.toLowerCase();
      if (!`${p.title} ${p.client_name} ${p.category} ${p.technician_name || ""}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return `
    <div class="toolbar">
      <div class="tabs-inline">
        ${statuses.map((s) => `<button class="pill-btn ${f.projStatus === s ? "active" : ""}" data-proj-filter="${s}">${s}</button>`).join("")}
      </div>
      <div class="filters">
        <input type="search" id="f-proj-q" placeholder="Otsi projekti või klienti..." value="${esc(f.projQuery)}">
        <button class="btn ghost sm" id="toggle-proj-view">${state.projectView === "table" ? "⊞ Kanban vaade" : "☰ Tabelivaade"}</button>
        <button class="btn primary sm" id="add-proj-btn">+ Uus projekt</button>
      </div>
    </div>

    ${state.projectView === "kanban" ? renderProjectsKanban(rows) : `
      <div class="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Projekt</th>
              <th>Klient</th>
              <th>Kategooria</th>
              <th>Tehnik</th>
              <th>Prioriteet</th>
              <th>Staatus</th>
              <th>Tähtaeg</th>
              <th class="right">Hind / Makstud</th>
              <th class="right">Tegevused</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((p) => `
              <tr>
                <td><strong>${esc(p.title)}</strong><div class="muted" style="font-size:12px">${esc(p.description)}</div>${p.client_status ? `<div class="client-st" title="Staatus kliendile">👁 ${esc(p.client_status)}</div>` : ""}</td>
                <td>${esc(p.client_name)}<div class="muted" style="font-size:12px">${esc(p.client_contact)}</div></td>
                <td>${esc(p.category)}</td>
                <td>
                  ${esc(p.technician_name || "Määramata")}
                  ${p.technician_email ? `<div class="muted" style="font-size:11.5px">${esc(p.technician_email)}</div>` : ""}
                </td>
                <td><span class="badge ${badgeClass(p.priority)}">${esc(p.priority)}</span></td>
                <td>
                  <select class="inline-status" data-patch-status="projects:${p.id}">
                    ${["Ootel", "Diagnostika", "Töös", "Testimisel", "Valmis", "Tühistatud"].map((s) => `<option ${p.status === s ? "selected" : ""}>${s}</option>`).join("")}
                  </select>
                </td>
                <td>${esc(p.due_date || "–")}</td>
                <td class="right"><strong>${fmtEur(p.quoted_amount)}</strong><div class="muted" style="font-size:12px">Makstud: ${fmtEur(p.paid_amount)}</div></td>
                <td class="right">
                  <div class="actions">
                    <button class="btn ghost xs" data-proj-comments="${p.id}" title="Kliendi staatus ja kommentaarid">💬 ${p.comment_count || 0}</button>
                    ${p.technician_id ? `<button class="btn ghost xs" data-notify-proj="${p.id}" title="Saada projekti info tehnikule meiliga">${mailIcon(14)}</button>` : ""}
                    <button class="btn ghost xs" data-edit="projects:${p.id}">Muuda</button>
                    <button class="btn danger xs" data-del="projects:${p.id}">Kustuta</button>
                  </div>
                </td>
              </tr>
            `).join("") || `<tr><td colspan="9" class="muted">Projekte ei leitud.</td></tr>`}
          </tbody>
        </table>
      </div>
    `}
  `;
}

function renderProjectsKanban(rows) {
  const cols = ["Ootel", "Diagnostika", "Töös", "Testimisel", "Valmis"];
  return `
    <div class="kanban">
      ${cols.map((col) => {
        const items = rows.filter((p) => p.status === col);
        return `
          <div class="k-col">
            <div class="k-head">
              <span class="badge ${badgeClass(col)}">${col}</span>
              <span class="muted">${items.length}</span>
            </div>
            ${items.map((p) => `
              <div class="k-card">
                <div class="k-card-title">${esc(p.title)}</div>
                <div class="muted" style="font-size:12.5px">${esc(p.client_name)} • ${esc(p.category)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px">
                  <span class="badge ${badgeClass(p.priority)}">${esc(p.priority)}</span>
                  <strong>${fmtEur(p.quoted_amount)}</strong>
                </div>
                <div class="muted" style="font-size:12px">Tehnik: ${esc(p.technician_name || "Määramata")}</div>
                <div class="actions" style="justify-content:space-between;margin-top:4px">
                  <select data-patch-status="projects:${p.id}" style="padding:4px 7px;font-size:12px">
                    ${["Ootel", "Diagnostika", "Töös", "Testimisel", "Valmis", "Tühistatud"].map((s) => `<option ${p.status === s ? "selected" : ""}>${s}</option>`).join("")}
                  </select>
                  <div class="actions">
                    <button class="btn ghost xs" data-proj-comments="${p.id}">💬 ${p.comment_count || 0}</button>
                    <button class="btn ghost xs" data-edit="projects:${p.id}">Muuda</button>
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

/* ---------------- DEVICES ---------------- */
function renderDevices() {
  const f = state.filters;
  const statuses = ["Kõik", "Ootab toomist", "Vastuvõetud", "Diagnostikas", "Ootab kliendi kinnitust", "Ootab varuosa", "Töös", "Testimisel", "Valmis üleandmiseks", "Üle antud", "Ei saa parandada"];
  const rows = state.devices.filter((d) => {
    if (f.devStatus !== "Kõik" && d.status !== f.devStatus) return false;
    if (f.devQuery) {
      const q = f.devQuery.toLowerCase();
      if (!`${d.device_code} ${d.brand_model} ${d.serial_number} ${d.client_name} ${d.client_phone} ${d.issue} ${d.technician_name || ""}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const activeCnt = state.devices.filter((d) => !["Üle antud", "Ei saa parandada", "Ootab toomist"].includes(d.status)).length;
  const workCnt = state.devices.filter((d) => ["Diagnostikas", "Töös"].includes(d.status)).length;
  const waitCnt = state.devices.filter((d) => d.status === "Ootab varuosa").length;
  const readyCnt = state.devices.filter((d) => d.status === "Valmis üleandmiseks").length;

  return `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Aktiivselt remondis / hoolduses</div><div class="kpi-val hot">${activeCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Diagnostikas / Töös</div><div class="kpi-val">${workCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Ootab varuosa</div><div class="kpi-val warn-txt">${waitCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Valmis üleandmiseks</div><div class="kpi-val pos">${readyCnt}</div></div>
    </div>

    <div class="toolbar">
      <div class="tabs-inline">
        ${statuses.map((s) => `<button class="pill-btn ${f.devStatus === s ? "active" : ""}" data-dev-filter="${s}">${s}</button>`).join("")}
      </div>
      <div class="filters">
        <input type="search" id="f-dev-q" placeholder="Otsi ID (TLT-...), SN, klienti..." value="${esc(f.devQuery)}">
        <button class="btn primary sm" id="add-dev-btn">+ Võta seade vastu</button>
      </div>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Unikaalne ID / Saabunud</th>
            <th>Seade</th>
            <th>Klient</th>
            <th>Töö ja viga</th>
            <th>Tehnik</th>
            <th>Staatus</th>
            <th class="right">Hind</th>
            <th class="right">Tegevused</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((d) => `
            <tr>
              <td style="white-space:nowrap">
                <code class="dev-code">${esc(d.device_code)}</code>
                <div class="muted" style="font-size:12px;margin-top:4px">${esc(d.received_at)}</div>
              </td>
              <td>
                <strong>${esc(d.brand_model)}</strong>
                <div class="muted" style="font-size:12px">${esc(d.device_type)}${d.serial_number ? ` • SN: ${esc(d.serial_number)}` : ""}</div>
                ${d.accessories ? `<div class="muted" style="font-size:11.5px">Kaasas: ${esc(d.accessories)}</div>` : ""}
              </td>
              <td>
                <strong>${esc(d.client_name)}</strong>
                ${d.client_phone ? `<div><a class="foot-link" href="tel:${esc(d.client_phone)}">${esc(d.client_phone)}</a></div>` : ""}
                ${d.client_email ? `<div class="muted" style="font-size:11.5px">${esc(d.client_email)}</div>` : ""}
              </td>
              <td>
                <span class="badge b-mute" style="margin-bottom:4px">${esc(d.service_type)}</span>
                <div style="max-width:260px">${esc(d.issue)}</div>
                ${d.notes ? `<div class="muted" style="font-size:11.5px">Märkus: ${esc(d.notes)}</div>` : ""}
                ${d.client_status ? `<div class="client-st" title="Staatus kliendile">👁 ${esc(d.client_status)}</div>` : ""}
              </td>
              <td>${esc(d.technician_name || "Määramata")}</td>
              <td>
                <select data-patch-status="devices:${d.id}">
                  ${["Ootab toomist", "Vastuvõetud", "Diagnostikas", "Ootab kliendi kinnitust", "Ootab varuosa", "Töös", "Testimisel", "Valmis üleandmiseks", "Üle antud", "Ei saa parandada"].map((s) => `<option ${d.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </td>
              <td class="right">
                <strong>${fmtEur(d.final_price || d.estimated_price)}</strong>
                <div class="muted" style="font-size:11.5px">${d.final_price ? "Lõplik" : "Hinnang"}</div>
              </td>
              <td class="right">
                <div class="actions">
                  <button class="btn ghost xs" data-dev-comments="${d.id}" title="Kliendi staatus ja kommentaarid">💬 ${d.comment_count || 0}</button>
                  <button class="btn ghost xs" data-dev-print="${d.id}" title="Prindi vastuvõtukviitung / silt">🖨</button>
                  <button class="btn ghost xs" data-edit="devices:${d.id}">Muuda</button>
                  <button class="btn danger xs" data-del="devices:${d.id}">Kustuta</button>
                </div>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="8" class="muted">Ühtegi seadet ei leitud.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ---------------- CALLOUTS ---------------- */
function getFilteredCallouts() {
  const f = state.filters;
  return state.callouts.filter((c) => {
    if (f.calloutStatus !== "Kõik" && c.status !== f.calloutStatus) return false;
    if (f.calloutQuery) {
      const q = f.calloutQuery.toLowerCase();
      if (!`${c.client_name} ${c.address} ${c.issue} ${c.technician_name || ""}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

function renderCallouts() {
  const f = state.filters;
  const statuses = ["Kõik", "Planeeritud", "Teel", "Kohapeal", "Tehtud", "Tühistatud"];
  const rows = getFilteredCallouts();

  return `
    <div class="toolbar">
      <div class="tabs-inline">
        ${statuses.map((s) => `<button class="pill-btn ${f.calloutStatus === s ? "active" : ""}" data-callout-filter="${s}">${s}</button>`).join("")}
      </div>
      <div class="filters">
        <input type="search" id="f-callout-q" placeholder="Otsi aadressi, klienti..." value="${esc(f.calloutQuery)}">
        <button class="btn primary sm" id="add-callout-btn">+ Uus väljakutse</button>
      </div>
    </div>

    <div class="card map-card">
      <div class="map-head">
        <div>
          <h3 style="font-weight:500;font-size:16px">Eesti väljakutsete kaart (${rows.length})</h3>
          <div class="map-legend">
            <span><i class="dot" style="background:#f6b94c"></i>Planeeritud</span>
            <span><i class="dot" style="background:#9b7bff"></i>Teel</span>
            <span><i class="dot" style="background:#6fd6ff"></i>Kohapeal</span>
            <span><i class="dot" style="background:#4ade80"></i>Tehtud</span>
            <span><i class="dot" style="background:#ff6b8b"></i>Tühistatud</span>
          </div>
        </div>
        <div class="filters">
          <button type="button" class="btn ghost xs" id="map-fit-ee">🇪🇪 Kogu Eesti</button>
          <button type="button" class="btn ghost xs" id="map-fit-jarva">📍 Järvamaa</button>
          <button type="button" class="btn ${state.mapPickMode ? "primary" : "ghost"} xs" id="map-pick-toggle">${state.mapPickMode ? "✕ Kliki kaardil asukoht..." : "✚ Lisa kaardilt"}</button>
        </div>
      </div>
      <div id="ee-map" class="${state.mapPickMode ? "pick-mode" : ""}"></div>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Aeg</th>
            <th>Klient</th>
            <th>Aadress</th>
            <th>Mure / Ülesanne</th>
            <th>Tehnik</th>
            <th>Staatus</th>
            <th class="right">Tasu</th>
            <th class="right">Tegevused</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((c) => `
            <tr>
              <td style="white-space:nowrap"><strong>${esc(c.scheduled_at)}</strong></td>
              <td><strong>${esc(c.client_name)}</strong>${c.client_phone ? `<div><a class="foot-link" href="tel:${esc(c.client_phone)}">${esc(c.client_phone)}</a></div>` : ""}</td>
              <td>
                <a class="foot-link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}" target="_blank" rel="noopener">${esc(c.address)}</a>
                ${c.lat && c.lng ? `<div><button class="btn ghost xs" style="margin-top:4px" data-focus-pin="${c.id}">📍 Näita kaardil</button></div>` : ""}
              </td>
              <td>${esc(c.issue)}${c.notes ? `<div class="muted" style="font-size:12px">${esc(c.notes)}</div>` : ""}</td>
              <td>${esc(c.technician_name || "Määramata")}</td>
              <td>
                <select data-patch-status="callouts:${c.id}">
                  ${["Planeeritud", "Teel", "Kohapeal", "Tehtud", "Tühistatud"].map((s) => `<option ${c.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </td>
              <td class="right">
                <strong>${fmtEur(c.fee)}</strong>
                <div><span class="badge ${c.paid ? "b-ok" : "b-warn"}">${c.paid ? "Tasutud" : "Maksmata"}</span></div>
              </td>
              <td class="right">
                <div class="actions">
                  ${c.technician_id ? `<button class="btn ghost xs" data-notify-callout="${c.id}" title="Saada väljakutse info tehnikule meiliga">${mailIcon(14)}</button>` : ""}
                  ${!c.paid ? `<button class="btn ghost xs" data-callout-paid="${c.id}">✓ Tasutud</button>` : ""}
                  <button class="btn ghost xs" data-edit="callouts:${c.id}">Muuda</button>
                  <button class="btn danger xs" data-del="callouts:${c.id}">Kustuta</button>
                </div>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="8" class="muted">Väljakutseid ei leitud.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

let eeMap = null;
let eeMarkers = new Map();

function statusColor(status) {
  return {
    Planeeritud: "#f6b94c",
    Teel: "#9b7bff",
    Kohapeal: "#6fd6ff",
    Tehtud: "#4ade80",
    Tühistatud: "#ff6b8b"
  }[status] || "#6fd6ff";
}

function initEstoniaMap() {
  const el = $("#ee-map");
  if (!el) return;
  if (typeof L === "undefined") {
    el.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:var(--mute);padding:20px;text-align:center">Kaardi teek (Leaflet) ei laadinud. Kontrolli internetiühendust.</div>`;
    return;
  }
  if (eeMap) {
    eeMap.remove();
    eeMap = null;
  }
  eeMarkers = new Map();

  const eeBounds = L.latLngBounds([57.35, 21.4], [59.95, 28.4]);
  eeMap = L.map(el, {
    center: [58.78, 25.45],
    zoom: 8,
    minZoom: 7,
    maxBounds: eeBounds.pad(0.25)
  });

  const darkLayer = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri",
      maxZoom: 16
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16
    })
  ]);

  const streetDarkLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap",
    className: "osm-dark-tiles",
    maxZoom: 19
  });

  const satLayer = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Imagery &copy; Esri",
      maxZoom: 18
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16
    })
  ]);

  darkLayer.addTo(eeMap);
  L.control.layers({
    "Tume kaart": darkLayer,
    "Tänavad (OSM)": streetDarkLayer,
    "Satelliit": satLayer
  }, null, { position: "topright" }).addTo(eeMap);

  const rows = getFilteredCallouts();
  const pts = [];
  rows.forEach((c) => {
    if (c.lat == null || c.lng == null) return;
    const color = statusColor(c.status);
    const pulse = c.status === "Kohapeal" || c.status === "Teel" ? "pulse" : "";
    const icon = L.divIcon({
      className: "",
      iconSize: [16, 16],
      iconAnchor: [8, 8],
      html: `<div class="ee-pin ${pulse}" style="background:${color};color:${color}"></div>`
    });
    const m = L.marker([c.lat, c.lng], { icon }).addTo(eeMap);
    m.bindPopup(`
      <div style="display:grid;gap:5px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <strong>${esc(c.client_name)}</strong>
          <span class="badge ${badgeClass(c.status)}">${esc(c.status)}</span>
        </div>
        <div style="color:#a4aab6;font-size:12px">${esc(c.scheduled_at)}</div>
        <div>📍 ${esc(c.address)}</div>
        <div>${esc(c.issue)}</div>
        <div style="color:#a4aab6;font-size:12px">Tehnik: ${esc(c.technician_name || "Määramata")} • ${fmtEur(c.fee)}</div>
        <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap">
          ${c.client_phone ? `<a class="btn ghost xs" href="tel:${esc(c.client_phone)}">📞 Helista</a>` : ""}
          <a class="btn ghost xs" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}" target="_blank" rel="noopener">↗ Maps</a>
          <button type="button" class="btn primary xs" onclick="window.__editCallout(${c.id})">Muuda</button>
        </div>
      </div>
    `);
    eeMarkers.set(c.id, m);
    pts.push([c.lat, c.lng]);
  });

  if (pts.length > 1) {
    eeMap.fitBounds(pts, { padding: [45, 45], maxZoom: 12 });
  } else if (pts.length === 1) {
    eeMap.setView(pts[0], 13);
  } else {
    eeMap.fitBounds([[57.55, 21.8], [59.7, 28.1]]);
  }

  eeMap.on("click", async (ev) => {
    if (!state.mapPickMode) return;
    const lat = Number(ev.latlng.lat.toFixed(6));
    const lng = Number(ev.latlng.lng.toFixed(6));
    state.mapPickMode = false;
    $("#map-pick-toggle")?.classList.remove("primary");
    el.classList.remove("pick-mode");
    let address = "";
    try {
      const r = await api(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
      address = r.address || "";
    } catch {}
    openModal("callouts", {
      client_name: "",
      client_phone: "",
      address,
      scheduled_at: new Date().toISOString().slice(0, 16).replace("T", " "),
      issue: "",
      status: "Planeeritud",
      technician_id: "",
      fee: 35,
      paid: 0,
      notes: "",
      lat,
      lng
    }, true);
  });
}

window.__editCallout = (id) => {
  const item = state.callouts.find((c) => c.id === id);
  if (item) openModal("callouts", item);
};

/* ---------------- INQUIRIES ---------------- */
function inquiryTopicMeta(service) {
  if (service === "Väljakutse") {
    return { icon: "🚐", kind: "Väljakutse", hint: "Loob väljakutse kaardile ja saadab tehnikule meili" };
  }
  const icons = { Veebileht: "🌐", Tarkvara: "💻", Arvutiremont: "🔧", Hooldus: "🛠️" };
  return { icon: icons[service] || "🛠️", kind: "Projekt", hint: `Loob projekti (${service}) ja saadab tehnikule meili` };
}

function renderInquiries() {
  const f = state.filters;
  const statuses = ["Kõik", "Uus", "Võetud ühendust", "Teisendatud projektiks", "Teisendatud väljakutseks", "Teisendatud seadmeks", "Arhiveeritud"];
  const rows = state.inquiries.filter((i) => {
    if (f.inqStatus !== "Kõik" && i.status !== f.inqStatus) return false;
    if (f.inqQuery) {
      const q = f.inqQuery.toLowerCase();
      if (!`${i.name} ${i.contact} ${i.service} ${i.message} ${i.notes}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const newCnt = state.inquiries.filter((i) => i.status === "Uus").length;
  const contCnt = state.inquiries.filter((i) => i.status === "Võetud ühendust").length;
  const convCnt = state.inquiries.filter((i) => ["Teisendatud projektiks", "Teisendatud väljakutseks", "Teisendatud seadmeks"].includes(i.status)).length;

  return `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Uued päringud</div><div class="kpi-val hot">${newCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Võetud ühendust</div><div class="kpi-val">${contCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Määratud tehnikule</div><div class="kpi-val pos">${convCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Päringuid kokku</div><div class="kpi-val">${state.inquiries.length}</div></div>
    </div>

    <div class="toolbar">
      <div class="tabs-inline">
        ${statuses.map((s) => `<button class="pill-btn ${f.inqStatus === s ? "active" : ""}" data-inq-filter="${s}">${s}</button>`).join("")}
      </div>
      <div class="filters">
        <input type="search" id="f-inq-q" placeholder="Otsi nime, kontakti, sisu..." value="${esc(f.inqQuery)}">
        <button class="btn primary sm" id="add-inq-btn">+ Lisa päring</button>
      </div>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Saabunud</th>
            <th>Klient</th>
            <th>Teema</th>
            <th>Kirjeldus</th>
            <th>Staatus</th>
            <th class="right">Tegevus</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((i) => {
            const meta = inquiryTopicMeta(i.service);
            const isAssigned = Boolean(i.converted_project_id || i.converted_callout_id || i.converted_device_id);
            return `
            <tr>
              <td style="white-space:nowrap" class="muted">${esc(i.created_at || "")}</td>
              <td><strong>${esc(i.name)}</strong><div class="muted" style="font-size:12px">${esc(i.contact)}</div></td>
              <td><strong>${meta.icon} ${esc(i.service)}</strong>${i.estimate ? `<div class="muted" style="font-size:12px">${esc(i.estimate)}</div>` : ""}</td>
              <td>
                <div style="max-width:360px;white-space:pre-line">${esc(i.message)}</div>
                ${i.notes ? `<div class="muted" style="font-size:12px;margin-top:4px">Märkus: ${esc(i.notes)}</div>` : ""}
                ${i.converted_project_id ? `<div><span class="badge b-ok" style="margin-top:4px">Projekt #${i.converted_project_id}${i.assigned_technician_name ? ` • ${esc(i.assigned_technician_name)}` : ""}</span></div>` : ""}
                ${i.converted_callout_id ? `<div><span class="badge b-ok" style="margin-top:4px">Väljakutse #${i.converted_callout_id}${i.assigned_technician_name ? ` • ${esc(i.assigned_technician_name)}` : ""}</span></div>` : ""}
                ${i.converted_device_id ? `<div><span class="badge b-ok" style="margin-top:4px">Seade #${i.converted_device_id}${i.assigned_technician_name ? ` • ${esc(i.assigned_technician_name)}` : ""}</span></div>` : ""}
              </td>
              <td>
                <select data-patch-status="inquiries:${i.id}">
                  ${["Uus", "Võetud ühendust", "Teisendatud projektiks", "Teisendatud väljakutseks", "Teisendatud seadmeks", "Arhiveeritud"].map((s) => `<option ${i.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </td>
              <td class="right">
                <div class="actions">
                  ${!isAssigned
                    ? `<button class="btn primary xs" data-inq-assign="${i.id}" title="${esc(meta.hint)}">${meta.icon} Määra tehnikule</button>`
                    : `<span class="badge b-mute">${esc(i.assigned_technician_name || "Määratud")}</span>`}
                  <button class="btn danger xs" data-del="inquiries:${i.id}" title="Kustuta päring">✕</button>
                </div>
              </td>
            </tr>
          `;
          }).join("") || `<tr><td colspan="6" class="muted">Ühtegi päringut ei leitud.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ---------------- SALES ---------------- */
function renderSales() {
  const f = state.filters;
  const canEdit = state.role === "müügispetsialist";
  const responses = ["Kõik", "Ootel", "Jaatav", "Eitav"];
  const rows = state.sales.filter((s) => {
    if (f.salesResp !== "Kõik" && s.response !== f.salesResp) return false;
    if (f.salesQuery) {
      const q = f.salesQuery.toLowerCase();
      if (!`${s.recipient_name} ${s.recipient_contact} ${s.offer_title} ${s.notes} ${s.created_by}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const yesCnt = state.sales.filter((s) => s.response === "Jaatav").length;
  const noCnt = state.sales.filter((s) => s.response === "Eitav").length;
  const waitCnt = state.sales.filter((s) => s.response === "Ootel").length;
  const yesSum = state.sales.filter((s) => s.response === "Jaatav").reduce((a, b) => a + Number(b.amount || 0), 0);

  return `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Pakkumisi kokku</div><div class="kpi-val">${state.sales.length}</div></div>
      <div class="kpi"><div class="kpi-label">Jaatav vastus</div><div class="kpi-val pos">${yesCnt} (${fmtEur(yesSum)})</div></div>
      <div class="kpi"><div class="kpi-label">Ootel vastus</div><div class="kpi-val warn-txt">${waitCnt}</div></div>
      <div class="kpi"><div class="kpi-label">Eitav vastus</div><div class="kpi-val neg">${noCnt}</div></div>
    </div>

    <div class="toolbar">
      <div class="tabs-inline">
        ${responses.map((r) => `<button class="pill-btn ${f.salesResp === r ? "active" : ""}" data-sales-filter="${r}">${r}</button>`).join("")}
      </div>
      <div class="filters">
        <input type="search" id="f-sales-q" placeholder="Otsi klienti, pakkumist..." value="${esc(f.salesQuery)}">
        ${canEdit
          ? `<button class="btn primary sm" id="add-sales-btn">+ Lisa pakkumine</button>`
          : `<span class="badge b-mute">Ainult vaatamine (muutja: müügispetsialist)</span>`}
      </div>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Saadetud</th>
            <th>Kellele (klient)</th>
            <th>Pakkumine</th>
            <th>Vastus</th>
            <th>Lisaja</th>
            <th class="right">Summa</th>
            ${canEdit ? `<th class="right">Tegevused</th>` : ""}
          </tr>
        </thead>
        <tbody>
          ${rows.map((s) => `
            <tr>
              <td style="white-space:nowrap">${esc(s.sent_at)}</td>
              <td><strong>${esc(s.recipient_name)}</strong>${s.recipient_contact ? `<div class="muted" style="font-size:12px">${esc(s.recipient_contact)}</div>` : ""}</td>
              <td><strong>${esc(s.offer_title)}</strong>${s.notes ? `<div class="muted" style="font-size:12px">${esc(s.notes)}</div>` : ""}</td>
              <td>
                ${canEdit
                  ? `<select data-patch-sales="${s.id}">${["Ootel", "Jaatav", "Eitav"].map((o) => `<option ${s.response === o ? "selected" : ""}>${o}</option>`).join("")}</select>`
                  : `<span class="badge ${badgeClass(s.response)}">${esc(s.response)}</span>`}
              </td>
              <td class="muted">${esc(s.created_by || "–")}</td>
              <td class="right"><strong>${fmtEur(s.amount)}</strong></td>
              ${canEdit ? `
                <td class="right">
                  <div class="actions">
                    <button class="btn ghost xs" data-edit="sales:${s.id}">Muuda</button>
                    <button class="btn danger xs" data-del="sales:${s.id}">Kustuta</button>
                  </div>
                </td>
              ` : ""}
            </tr>
          `).join("") || `<tr><td colspan="${canEdit ? 7 : 6}" class="muted">Ühtegi müügipakkumist pole veel lisatud.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ---------------- TECHNICIANS ---------------- */
function renderTechnicians() {
  return `
    <div class="toolbar">
      <div class="muted">Meeskond: ${state.technicians.length} tehnikut</div>
      <button class="btn primary sm" id="add-tech-btn">+ Lisa tehnik</button>
    </div>

    <div class="tech-grid">
      ${state.technicians.map((t) => `
        <article class="tech-card">
          <div class="tech-top">
            <div>
              <h3 style="font-family:'Space Grotesk',sans-serif">${esc(t.name)}</h3>
              <div class="muted" style="font-size:13px">${esc(t.role)} • ${fmtEur(t.hourly_rate)}/h</div>
            </div>
            <span class="badge ${badgeClass(t.status)}">${esc(t.status)}</span>
          </div>

          <div class="tech-meta">
            ${t.phone ? `<div>📞 <a href="tel:${esc(t.phone)}">${esc(t.phone)}</a></div>` : ""}
            ${t.email ? `<div style="display:flex;align-items:center;gap:6px">${mailIcon(14)} <a href="mailto:${esc(t.email)}">${esc(t.email)}</a></div>` : ""}
            ${t.skills ? `<div class="muted">Oskused: ${esc(t.skills)}</div>` : ""}
            ${t.notes ? `<div class="muted">Märkus: ${esc(t.notes)}</div>` : ""}
          </div>

          <div class="tech-stats">
            <span>🛠️ ${t.active_projects} aktiivset projekti</span>
            <span>🚐 ${t.active_callouts} väljakutset</span>
          </div>

          <div class="actions" style="justify-content:space-between">
            <select data-patch-status="technicians:${t.id}" style="width:auto">
              ${["Saadaval", "Väljakutsel", "Hõivatud", "Puhkusel"].map((s) => `<option ${t.status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <div class="actions">
              <button class="btn ghost xs" data-edit="technicians:${t.id}">Muuda</button>
              <button class="btn danger xs" data-del="technicians:${t.id}">Kustuta</button>
            </div>
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

/* ---------------- USERS (ADMIN ONLY) ---------------- */
function renderUsers() {
  if (state.role !== "admin") return `<div class="card">Ainult peakasutaja admin näeb kasutajate haldust.</div>`;
  return `
    <div class="toolbar">
      <div class="muted">Adminpaneli kasutajad: ${state.users.length}</div>
      <button class="btn primary sm" id="add-user-btn">+ Lisa kasutaja</button>
    </div>

    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kasutajanimi</th>
            <th>Nimi</th>
            <th>Roll</th>
            <th>Staatus</th>
            <th>Loodud</th>
            <th class="right">Tegevused</th>
          </tr>
        </thead>
        <tbody>
          ${state.users.map((u) => `
            <tr>
              <td><strong>${esc(u.username)}</strong></td>
              <td>${esc(u.full_name || "–")}</td>
              <td><span class="badge ${u.role === "admin" ? "b-hot" : "b-ok"}">${esc(u.role)}</span></td>
              <td><span class="badge ${u.is_active ? "b-ok" : "b-bad"}">${u.is_active ? "Aktiivne" : "Peatatud"}</span></td>
              <td class="muted">${esc(u.created_at || "")}</td>
              <td class="right">
                <div class="actions">
                  <button class="btn ghost xs" data-user-pw="${u.id}">Parool</button>
                  <button class="btn ghost xs" data-edit="users:${u.id}">Muuda</button>
                  ${u.username !== "admin" ? `
                    <button class="btn ghost xs" data-user-toggle="${u.id}:${u.is_active ? 0 : 1}">${u.is_active ? "Peata" : "Aktiveeri"}</button>
                    <button class="btn danger xs" data-del="users:${u.id}">Kustuta</button>
                  ` : ""}
                </div>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

/* ---------------- SETTINGS ---------------- */
function renderSettings() {
  const es = state.emailSettings || {
    enabled: false,
    provider: "resend",
    api_key: "",
    from_email: "info@talutech.ee",
    from_name: "Talutech",
    mailgun_domain: "",
    webhook_url: "",
    smtp_host: "",
    smtp_port: 587,
    smtp_user: "",
    smtp_pass: "",
    notify_on_project_create: true,
    notify_on_project_assign: true
  };
  const prov = es.provider || "resend";

  return `
    <div class="equal-col">
      <div class="card">
        <div class="card-head"><h3>Parooli muutmine</h3></div>
        <form id="pw-form" class="modal-body">
          <label>Praegune parool <input type="password" name="current_password" required></label>
          <label>Uus parool (min 6 märki) <input type="password" name="new_password" minlength="6" required></label>
          <button class="btn primary" type="submit">Salvesta uus parool</button>
        </form>
      </div>

      <div class="card" style="display:grid;gap:14px;align-content:start">
        <div class="card-head" style="margin-bottom:0"><h3>Andmed, kasutajad ja varukoopia</h3></div>
        <p class="muted" style="font-size:13.5px">Laadi kõik projektid, väljakutsed, tehnikud ja rahatehingud alla või eemalda näidisandmed.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn ghost" href="/api/backup.json">⬇ Laadi JSON varukoopia</a>
          <a class="btn ghost" href="/api/transactions/export.csv">⬇ Laadi rahaasjade CSV</a>
          ${state.role === "admin" ? `<button class="btn ghost" data-goto="users">⊕ Halda kasutajaid</button>` : ""}
          ${state.dashboard?.has_sample_data ? `<button id="settings-clear-sample" class="btn warn">Tühjenda näidisandmed</button>` : ""}
        </div>
      </div>
    </div>

    ${state.role === "admin" ? `
      <div class="equal-col">
        <div class="card">
          <div class="card-head">
            <h3>E-posti teavitused tehnikutele</h3>
            <span class="badge ${es.enabled ? "b-ok" : "b-warn"}">${es.enabled ? "Aktiivne" : "Seadistamata / Sees välja"}</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-bottom:12px">
            VPS blokeerib väljaminevad SMTP-pordid (25/465/587), seega kasuta HTTPS-teenust (Resend, Brevo või Zoho ZeptoMail üle pordi 443).
          </p>
          <form id="email-settings-form" class="modal-body">
            <label class="check-row"><input type="checkbox" name="enabled" ${es.enabled ? "checked" : ""}> Saada e-kirjad automaatselt välja</label>
            <label class="check-row"><input type="checkbox" name="notify_on_project_create" ${es.notify_on_project_create !== false ? "checked" : ""}> Teavita tehnikut uue projekti või väljakutse saabumisel</label>
            <label class="check-row"><input type="checkbox" name="notify_on_project_assign" ${es.notify_on_project_assign !== false ? "checked" : ""}> Teavita tehnikut projekti/väljakutse määramisel</label>

            <div class="form-row">
              <label>Teenusepakkuja
                <select name="provider" id="email-provider-sel">
                  <option value="zoho_cpaas" ${["zoho_cpaas", "zeptomail"].includes(prov) ? "selected" : ""}>Zoho CPaaS EU (cpaas.zoho.eu – HTTPS 443)</option>
                  <option value="zoho_cpaas_com" ${prov === "zoho_cpaas_com" ? "selected" : ""}>Zoho CPaaS Global (cpaas.zoho.com – HTTPS 443)</option>
                  <option value="resend" ${prov === "resend" ? "selected" : ""}>Resend (HTTPS 443)</option>
                  <option value="brevo" ${prov === "brevo" ? "selected" : ""}>Brevo (HTTPS 443)</option>
                  <option value="mailgun" ${prov === "mailgun" ? "selected" : ""}>Mailgun (HTTPS 443)</option>
                  <option value="webhook" ${prov === "webhook" ? "selected" : ""}>Webhook (Make / n8n / URL)</option>
                  <option value="smtp" ${prov === "smtp" ? "selected" : ""}>SMTP (587 / 465)</option>
                </select>
              </label>
              <label>Saatja e-post <input type="email" name="from_email" value="${esc(es.from_email || "info@talutech.ee")}" required></label>
            </div>

            <div class="form-row">
              <label>Saatja nimi <input type="text" name="from_name" value="${esc(es.from_name || "Talutech")}"></label>
              <label id="wrap-api-key" class="${["webhook", "smtp"].includes(prov) ? "hidden" : ""}">API võti
                <input type="password" name="api_key" value="${esc(es.api_key || "")}" placeholder="Sisesta API võti">
              </label>
            </div>

            <label id="wrap-mailgun" class="${prov === "mailgun" ? "" : "hidden"}">Mailgun domeen
              <input type="text" name="mailgun_domain" value="${esc(es.mailgun_domain || "")}" placeholder="mg.talutech.ee">
            </label>

            <label id="wrap-webhook" class="${prov === "webhook" ? "" : "hidden"}">Webhook URL
              <input type="url" name="webhook_url" value="${esc(es.webhook_url || "")}" placeholder="https://...">
            </label>

            <div id="wrap-smtp" class="${prov === "smtp" ? "" : "hidden"}" style="display:grid;gap:12px">
              <div class="form-row">
                <label>SMTP server <input type="text" name="smtp_host" value="${esc(es.smtp_host || "")}" placeholder="smtp.zoho.eu"></label>
                <label>Port <input type="number" name="smtp_port" value="${esc(es.smtp_port || 587)}"></label>
              </div>
              <div class="form-row">
                <label>SMTP kasutaja <input type="text" name="smtp_user" value="${esc(es.smtp_user || "")}" placeholder="info@talutech.ee"></label>
                <label>SMTP parool <input type="password" name="smtp_pass" value="${esc(es.smtp_pass || "")}"></label>
              </div>
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <button class="btn primary" type="submit">Salvesta e-posti seaded</button>
            </div>
          </form>

          <div style="border-top:1px solid var(--line);margin-top:16px;padding-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input type="email" id="test-email-to" value="info@talutech.ee" placeholder="Saaja e-post" style="flex:1;min-width:180px">
            <button type="button" class="btn ghost sm" id="send-test-email-btn">${mailIcon(14)} Saada testkiri</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Viimased saadetud teavitused</h3></div>
          <div class="mini-list">
            ${state.emailLogs.length ? state.emailLogs.slice(0, 8).map((l) => `
              <div class="mini-item">
                <div style="min-width:0">
                  <strong>${esc(l.recipient)}</strong>
                  <div class="muted" style="font-size:12px;overflow:hidden;text-overflow:ellipsis">${esc(l.subject)}</div>
                  ${l.error ? `<div class="neg" style="font-size:11.5px">${esc(l.error)}</div>` : ""}
                </div>
                <div style="text-align:right;white-space:nowrap">
                  <span class="badge ${l.status === "Saadetud" ? "b-ok" : l.status === "Ootel" ? "b-warn" : "b-bad"}">${esc(l.status)}</span>
                  <div class="muted" style="font-size:11px;margin-top:3px">${esc(l.created_at)}</div>
                </div>
              </div>
            `).join("") : `<div class="muted">Ühtegi teavitust pole veel saadetud.</div>`}
          </div>
        </div>
      </div>
    ` : ""}
  `;
}

/* ---------------- EVENTS & MODALS ---------------- */
function bindContentEvents() {
  $$("[data-goto]").forEach((el) => el.addEventListener("click", () => setTab(el.dataset.goto)));
  $$("[data-proj-filter]").forEach((el) => el.addEventListener("click", () => { state.filters.projStatus = el.dataset.projFilter; render(); }));
  $$("[data-callout-filter]").forEach((el) => el.addEventListener("click", () => { state.filters.calloutStatus = el.dataset.calloutFilter; render(); }));
  $$("[data-inq-filter]").forEach((el) => el.addEventListener("click", () => { state.filters.inqStatus = el.dataset.inqFilter; render(); }));
  $$("[data-dev-filter]").forEach((el) => el.addEventListener("click", () => { state.filters.devStatus = el.dataset.devFilter; render(); }));
  $$("[data-sales-filter]").forEach((el) => el.addEventListener("click", () => { state.filters.salesResp = el.dataset.salesFilter; render(); }));

  $("#f-tx-type")?.addEventListener("change", (e) => { state.filters.txType = e.target.value; render(); });
  $("#f-tx-status")?.addEventListener("change", (e) => { state.filters.txStatus = e.target.value; render(); });
  $("#f-tx-month")?.addEventListener("change", (e) => { state.filters.txMonth = e.target.value; render(); });
  $("#f-tx-q")?.addEventListener("input", (e) => { state.filters.txQuery = e.target.value; renderKeepFocus("f-tx-q"); });
  $("#f-proj-q")?.addEventListener("input", (e) => { state.filters.projQuery = e.target.value; renderKeepFocus("f-proj-q"); });
  $("#f-callout-q")?.addEventListener("input", (e) => { state.filters.calloutQuery = e.target.value; renderKeepFocus("f-callout-q"); });
  $("#f-inq-q")?.addEventListener("input", (e) => { state.filters.inqQuery = e.target.value; renderKeepFocus("f-inq-q"); });
  $("#f-dev-q")?.addEventListener("input", (e) => { state.filters.devQuery = e.target.value; renderKeepFocus("f-dev-q"); });
  $("#f-sales-q")?.addEventListener("input", (e) => { state.filters.salesQuery = e.target.value; renderKeepFocus("f-sales-q"); });

  $("#toggle-proj-view")?.addEventListener("click", () => {
    state.projectView = state.projectView === "table" ? "kanban" : "table";
    render();
  });

  $("#add-tx-btn")?.addEventListener("click", () => openModal("transactions"));
  $("#add-proj-btn")?.addEventListener("click", () => openModal("projects"));
  $("#add-callout-btn")?.addEventListener("click", () => openModal("callouts"));
  $("#add-inq-btn")?.addEventListener("click", () => openModal("inquiries"));
  $("#add-dev-btn")?.addEventListener("click", () => openModal("devices"));
  $("#add-sales-btn")?.addEventListener("click", () => openModal("sales"));
  $("#add-tech-btn")?.addEventListener("click", () => openModal("technicians"));
  $("#add-user-btn")?.addEventListener("click", () => openModal("users"));

  $$("[data-dev-print]").forEach((el) => el.addEventListener("click", () => {
    const dev = state.devices.find((d) => d.id === Number(el.dataset.devPrint));
    if (dev) printDeviceTicket(dev);
  }));

  $$("[data-inq-assign]").forEach((el) => el.addEventListener("click", () => {
    openInquiryConvertModal(Number(el.dataset.inqAssign));
  }));

  $$("[data-proj-comments]").forEach((el) => el.addEventListener("click", () => {
    openProjectCommentsModal(Number(el.dataset.projComments));
  }));

  $$("[data-dev-comments]").forEach((el) => el.addEventListener("click", () => {
    openCommentsModal("devices", Number(el.dataset.devComments));
  }));

  $$("[data-patch-sales]").forEach((el) => el.addEventListener("change", async () => {
    try {
      await api(`/api/sales/${el.dataset.patchSales}`, { method: "PATCH", body: JSON.stringify({ response: el.value }) });
      toast("Pakkumise vastus uuendatud");
      await loadAll();
    } catch (err) {
      toast(err.message);
      await loadAll();
    }
  }));

  $("#map-fit-ee")?.addEventListener("click", () => eeMap?.fitBounds([[57.55, 21.8], [59.7, 28.1]]));
  $("#map-fit-jarva")?.addEventListener("click", () => eeMap?.setView([58.85, 25.55], 10));
  $("#map-pick-toggle")?.addEventListener("click", () => {
    state.mapPickMode = !state.mapPickMode;
    $("#map-pick-toggle")?.classList.toggle("primary", state.mapPickMode);
    $("#map-pick-toggle")?.classList.toggle("ghost", !state.mapPickMode);
    $("#map-pick-toggle").textContent = state.mapPickMode ? "✕ Kliki kaardil asukoht..." : "✚ Lisa kaardilt";
    $("#ee-map")?.classList.toggle("pick-mode", state.mapPickMode);
  });
  $$("[data-focus-pin]").forEach((el) => el.addEventListener("click", () => {
    const id = Number(el.dataset.focusPin);
    const m = eeMarkers.get(id);
    if (m && eeMap) {
      $("#ee-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
      eeMap.setView(m.getLatLng(), 14);
      setTimeout(() => m.openPopup(), 250);
    }
  }));

  $$("[data-user-toggle]").forEach((el) => el.addEventListener("click", async () => {
    const [id, active] = el.dataset.userToggle.split(":");
    await api(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ is_active: Number(active) }) });
    toast(Number(active) ? "Kasutaja aktiveeritud" : "Kasutaja peatatud");
    await loadAll();
  }));

  $$("[data-user-pw]").forEach((el) => el.addEventListener("click", () => {
    const user = state.users.find((u) => u.id === Number(el.dataset.userPw));
    if (user) openPasswordResetModal(user);
  }));

  $$("[data-edit]").forEach((el) => el.addEventListener("click", () => {
    const [res, id] = el.dataset.edit.split(":");
    const item = state[res].find((x) => x.id === Number(id));
    openModal(res, item);
  }));

  $$("[data-del]").forEach((el) => el.addEventListener("click", async () => {
    const [res, id] = el.dataset.del.split(":");
    if (!confirm("Kas oled kindel, et soovid selle kirje kustutada?")) return;
    await api(`/api/${res}/${id}`, { method: "DELETE" });
    toast("Kirje kustutatud");
    await loadAll();
  }));

  $$("[data-patch-status]").forEach((el) => el.addEventListener("change", async () => {
    const [res, id] = el.dataset.patchStatus.split(":");
    const resp = await api(`/api/${res}/${id}`, { method: "PATCH", body: JSON.stringify({ status: el.value }) });
    toast(["Staatus uuendatud", resp?.income_message, resp?.email_message].filter(Boolean).join(" • "));
    await loadAll();
  }));

  $$("[data-mark-paid]").forEach((el) => el.addEventListener("click", async () => {
    const [res, id] = el.dataset.markPaid.split(":");
    const resp = await api(`/api/${res}/${id}`, { method: "PATCH", body: JSON.stringify({ payment_status: "Makstud" }) });
    toast(resp?.email_message ? `Märgitud makstuks • ${resp.email_message}` : "Märgitud makstuks");
    await loadAll();
  }));

  $$("[data-callout-paid]").forEach((el) => el.addEventListener("click", async () => {
    const resp = await api(`/api/callouts/${el.dataset.calloutPaid}`, { method: "PATCH", body: JSON.stringify({ paid: 1 }) });
    toast(resp?.email_message ? `Väljakutse märgitud tasutuks • ${resp.email_message}` : "Väljakutse märgitud tasutuks");
    await loadAll();
  }));

  $("#pw-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api("/api/password", { method: "POST", body: JSON.stringify(Object.fromEntries(fd)) });
      e.target.reset();
      toast("Parool uuendatud");
    } catch (err) {
      toast(err.message);
    }
  });

  $("#settings-clear-sample")?.addEventListener("click", clearSampleData);

  $$("[data-notify-proj]").forEach((el) => el.addEventListener("click", async () => {
    try {
      const r = await api(`/api/projects/${el.dataset.notifyProj}/notify`, { method: "POST", body: "{}" });
      toast(r.message || "Meil saadetud");
      await loadAll();
    } catch (err) {
      toast(err.message);
      await loadAll();
    }
  }));

  $$("[data-notify-callout]").forEach((el) => el.addEventListener("click", async () => {
    try {
      const r = await api(`/api/callouts/${el.dataset.notifyCallout}/notify`, { method: "POST", body: "{}" });
      toast(r.message || "Meil saadetud");
      await loadAll();
    } catch (err) {
      toast(err.message);
      await loadAll();
    }
  }));

  $("#email-provider-sel")?.addEventListener("change", (e) => {
    const p = e.target.value;
    $("#wrap-api-key")?.classList.toggle("hidden", ["webhook", "smtp"].includes(p));
    $("#wrap-mailgun")?.classList.toggle("hidden", p !== "mailgun");
    $("#wrap-webhook")?.classList.toggle("hidden", p !== "webhook");
    $("#wrap-smtp")?.classList.toggle("hidden", p !== "smtp");
  });

  $("#email-settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      enabled: f.enabled.checked,
      notify_on_project_create: f.notify_on_project_create.checked,
      notify_on_project_assign: f.notify_on_project_assign.checked,
      provider: f.provider.value,
      from_email: f.from_email.value,
      from_name: f.from_name.value,
      api_key: f.api_key.value,
      mailgun_domain: f.mailgun_domain.value,
      webhook_url: f.webhook_url.value,
      smtp_host: f.smtp_host.value,
      smtp_port: Number(f.smtp_port.value || 587),
      smtp_user: f.smtp_user.value,
      smtp_pass: f.smtp_pass.value
    };
    try {
      await api("/api/email-settings", { method: "PUT", body: JSON.stringify(payload) });
      toast("E-posti seaded salvestatud");
      await loadAll();
    } catch (err) {
      toast(err.message);
    }
  });

  $("#send-test-email-btn")?.addEventListener("click", async () => {
    const to = $("#test-email-to")?.value.trim() || "info@talutech.ee";
    try {
      const r = await api("/api/email-test", { method: "POST", body: JSON.stringify({ to }) });
      toast(r.message || "Testkiri saadetud");
      await loadAll();
    } catch (err) {
      toast(err.message);
      await loadAll();
    }
  });
}

function renderKeepFocus(id) {
  const pos = document.getElementById(id)?.selectionStart ?? 0;
  render();
  const next = document.getElementById(id);
  if (next) { next.focus(); next.setSelectionRange(pos, pos); }
}

function techOptions(selectedId) {
  return `<option value="">– Määramata –</option>` + state.technicians.map((t) => `<option value="${t.id}" ${Number(selectedId) === t.id ? "selected" : ""}>${esc(t.name)}${t.email ? ` (${esc(t.email)})` : " (meil puudub)"}</option>`).join("");
}

function projOptions(selectedId) {
  return `<option value="">– Puudub –</option>` + state.projects.map((p) => `<option value="${p.id}" ${Number(selectedId) === p.id ? "selected" : ""}>${esc(p.title)} (${esc(p.client_name)})</option>`).join("");
}

function openProjectCommentsModal(projectId) {
  return openCommentsModal("projects", projectId);
}

async function openCommentsModal(kind, id) {
  const isDev = kind === "devices";
  const findItem = () => (isDev ? state.devices : state.projects).find((x) => x.id === id) || {};
  const first = findItem();
  const form = $("#modal-form");
  $("#modal-title").textContent = `${isDev ? "Seade" : "Projekt"}: ${isDev ? `${first.device_code || ""} ${first.brand_model || `#${id}`}` : (first.title || `#${id}`)}`;
  form.innerHTML = `<div class="muted">Laen...</div>`;
  $("#modal-backdrop").classList.remove("hidden");

  async function refreshComments() {
    const item = findItem();
    const comments = await api(`/api/${kind}/${id}/comments`);
    const listHtml = comments.length
      ? comments.map((c) => `
          <div class="comment-item">
            <div class="comment-meta">
              <span><strong>${esc(c.author)}</strong> • ${esc(c.created_at)}</span>
              ${(state.role === "admin" || c.author === state.user || (state.fullName && c.author === state.fullName)) ? `<button type="button" class="btn danger xs" data-del-comment="${c.id}">Kustuta</button>` : ""}
            </div>
            <div class="comment-body">${esc(c.body)}</div>
          </div>
        `).join("")
      : `<div class="muted">Ühtegi kommentaari pole veel lisatud.</div>`;

    form.innerHTML = `
      <div class="client-status-box">
        <label>Staatus kliendile <span class="muted" style="font-weight:400">· klient näeb seda portaalis klient.talutech.ee</span>
          <textarea id="client-status-input" maxlength="1000" placeholder="Nt: Varuosa on tellitud ja saabub reedel. Anname teada, kui seade on valmis.">${esc(item.client_status || "")}</textarea>
        </label>
        <div class="cs-foot">
          <span class="muted">${item.client_status_updated_at ? `Muudetud ${esc(item.client_status_updated_at)}` : "Pole veel kirjutatud"}${(isDev ? item.client_email : item.client_contact) ? "" : " • kliendi e-post puudub, portaalis ei näe"}</span>
          <button type="button" class="btn primary sm" id="save-client-status">Salvesta</button>
        </div>
      </div>
      <div class="comments-h">Meeskonna kommentaarid <span class="muted" style="font-weight:400">· ainult sisekasutuseks</span></div>
      <div class="comments-list">${listHtml}</div>
      <label>Lisa kommentaar
        <textarea name="body" id="new-comment-body" placeholder="Kirjuta märkus, töö käik või info kliendiga suhtluse kohta..."></textarea>
      </label>
      <div class="modal-foot">
        <button type="button" class="btn ghost" id="modal-cancel">Sulge</button>
        <button type="submit" class="btn primary">Lisa kommentaar</button>
      </div>
    `;
    $("#modal-cancel").onclick = closeModal;
    $("#save-client-status").onclick = async () => {
      const val = $("#client-status-input").value.trim();
      await api(`/api/${kind}/${id}`, { method: "PATCH", body: JSON.stringify({ client_status: val }) });
      toast("Kliendi staatus salvestatud");
      await loadAll();
      await refreshComments();
    };
    $$("[data-del-comment]").forEach((btn) => btn.addEventListener("click", async () => {
      await api(`/api/${isDev ? "device" : "project"}-comments/${btn.dataset.delComment}`, { method: "DELETE" });
      toast("Kommentaar kustutatud");
      await loadAll();
      await refreshComments();
    }));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const bodyText = $("#new-comment-body")?.value.trim();
      if (!bodyText) return toast("Kirjuta kommentaar");
      const resp = await api(`/api/${kind}/${id}/comments`, { method: "POST", body: JSON.stringify({ body: bodyText }) });
      toast(resp?.email_message ? `Kommentaar lisatud • ${resp.email_message}` : "Kommentaar lisatud");
      await loadAll();
      await refreshComments();
    };
  }

  try {
    await refreshComments();
  } catch (err) {
    toast(err.message);
  }
}

function printDeviceTicket(d) {
  const win = window.open("", "_blank", "width=520,height=640");
  if (!win) return toast("Luba hüpikaknad printimiseks");
  win.document.write(`<!doctype html><html lang="et"><head><meta charset="utf-8"><title>${esc(d.device_code)} – Talutech</title>
  <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111;max-width:480px;margin:auto}
  .code{font-family:monospace;font-size:24px;font-weight:800;border:2px solid #111;padding:8px 14px;display:inline-block;margin:8px 0 16px}
  table{width:100%;border-collapse:collapse;font-size:14px}td{padding:6px 0;border-bottom:1px solid #ddd;vertical-align:top}
  td:first-child{color:#555;width:140px}h2{margin:0}p.sub{color:#555;margin:4px 0 12px;font-size:13px}</style></head><body>
  <h2>TALUTECH – Seadme vastuvõtt</h2><p class="sub">Jaama 15, Paide • +372 5444 0406 • info@talutech.ee</p>
  <div class="code">${esc(d.device_code)}</div>
  <table>
    <tr><td>Vastuvõetud</td><td>${esc(d.received_at)}</td></tr>
    <tr><td>Klient</td><td><strong>${esc(d.client_name)}</strong><br>${esc(d.client_phone)} ${esc(d.client_email)}</td></tr>
    <tr><td>Seade</td><td>${esc(d.brand_model)} (${esc(d.device_type)})</td></tr>
    <tr><td>Seerianumber</td><td>${esc(d.serial_number || "–")}</td></tr>
    <tr><td>Kaasas</td><td>${esc(d.accessories || "–")}</td></tr>
    <tr><td>Teenus</td><td>${esc(d.service_type)}</td></tr>
    <tr><td>Vea kirjeldus</td><td>${esc(d.issue)}</td></tr>
    <tr><td>Hinnang</td><td>${fmtEur(d.final_price || d.estimated_price)}</td></tr>
  </table>
  <script>window.print();<\/script></body></html>`);
  win.document.close();
}

function openInquiryConvertModal(inqId) {
  const inq = state.inquiries.find((i) => i.id === inqId);
  if (!inq) return;
  const guess = inq.service === "Väljakutse" ? "callout" : (["Arvutiremont", "Hooldus"].includes(inq.service) ? "device" : "project");
  const form = $("#modal-form");
  const nowDt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const kinds = { callout: "Väljakutse (tehnik läheb kliendi juurde)", device: "Seade (klient toob seadme remonti)", project: "Projekt (nt veebileht, tarkvara)" };
  $("#modal-title").textContent = `Määra tehnikule: ${inq.name}`;
  form.innerHTML = `
    <div class="muted" style="font-size:13px">
      <strong>Teema:</strong> ${esc(inq.service)}<br>
      <strong>Sisu:</strong> ${esc(inq.message)}
    </div>
    <label>Mis sellest päringust saab?
      <div class="inq-kind" style="display:grid;gap:6px;margin-top:6px">
        ${Object.entries(kinds).map(([k, label]) => `<label style="display:flex;gap:10px;align-items:center;margin:0;font:400 13.5px/1.4 inherit;letter-spacing:0;text-transform:none;color:var(--fg);cursor:pointer"><input type="radio" name="kind" value="${k}" ${k === guess ? "checked" : ""} style="width:16px;height:16px;padding:0;margin:0;flex:none;accent-color:#6fd6ff"> <span>${label}</span></label>`).join("")}
      </div>
    </label>
    <label>Vali tehnik (saab kohe päringuga e-kirja)
      <select name="technician_id" required>
        <option value="">– Vali tehnik –</option>
        ${state.technicians.map((t) => `<option value="${t.id}">${esc(t.name)}${t.email ? ` (${esc(t.email)})` : " (meil puudub)"}</option>`).join("")}
      </select>
    </label>
    <div data-kind-fields="callout">
      <div class="form-row">
        <label>Aadress <input type="text" name="address" placeholder="nt Jaama 15, Paide"></label>
        <label>Planeeritud aeg <input type="text" name="scheduled_at" value="${esc(nowDt)}"></label>
      </div>
      <label>Väljakutsetasu (€) <input type="number" step="0.01" name="fee" value="35"></label>
    </div>
    <div data-kind-fields="device">
      <div class="form-row">
        <label>Seadme tüüp
          <select name="device_type">${["Sülearvuti", "Lauaarvuti", "Telefon", "Tahvelarvuti", "Printer", "Monitor", "Mängukonsool", "Muu"].map((t) => `<option>${t}</option>`).join("")}</select>
        </label>
        <label>Mark / mudel <input type="text" name="brand_model" placeholder="kui teada, nt Lenovo ThinkPad T14"></label>
      </div>
      <label>Teenus
        <select name="service_type">${["Remont", "Hooldus", "Diagnostika"].map((t) => `<option>${t}</option>`).join("")}</select>
      </label>
      <div class="muted" style="font-size:12px">Seade lisatakse Seadmete alla staatusega „Ootab toomist“.</div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn ghost" id="modal-cancel">Loobu</button>
      <button type="submit" class="btn primary">Määra tehnikule</button>
    </div>
  `;
  const sync = () => {
    const k = form.querySelector("input[name=kind]:checked")?.value;
    $$("[data-kind-fields]", form).forEach((el) => { el.style.display = el.dataset.kindFields === k ? "grid" : "none"; el.style.gap = "12px"; });
    form.querySelector("input[name=address]").required = k === "callout";
  };
  $$("input[name=kind]", form).forEach((el) => el.addEventListener("change", sync));
  sync();
  $("#modal-backdrop").classList.remove("hidden");
  $("#modal-cancel").onclick = closeModal;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    try {
      const res = await api(`/api/inquiries/${inqId}/assign`, { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      const targetTxt = res.kind === "callout" ? `Väljakutse #${res.callout_id}` : res.kind === "device" ? `Seade ${res.device_code}` : `Projekt #${res.project_id}`;
      toast(res.email_message ? `${targetTxt} määratud • ${res.email_message}` : `${targetTxt} loodud ja määratud`);
      await loadAll();
    } catch (err) {
      toast(err.message);
    }
  };
}

function openPasswordResetModal(user) {
  const form = $("#modal-form");
  $("#modal-title").textContent = `Uus parool: ${user.username}`;
  form.innerHTML = `
    <label>Uus parool (min 6 tähemärki) <input type="password" name="new_password" minlength="6" required autofocus></label>
    <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta parool</button></div>
  `;
  $("#modal-backdrop").classList.remove("hidden");
  $("#modal-cancel").onclick = closeModal;
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/users/${user.id}`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal();
      toast("Kasutaja parool uuendatud");
    } catch (err) {
      toast(err.message);
    }
  };
}

function openModal(resource, item = null, forceCreate = false) {
  const form = $("#modal-form");
  const isEdit = Boolean(item) && !forceCreate;
  const titles = {
    transactions: isEdit ? "Muuda rahatehingut" : "Lisa rahatehing",
    projects: isEdit ? "Muuda projekti" : "Uus projekt",
    callouts: isEdit ? "Muuda väljakutset" : "Uus väljakutse",
    inquiries: isEdit ? "Muuda päringut" : "Lisa päring",
    devices: isEdit ? `Muuda seadet (${item.device_code})` : "Võta seade remonti / hooldusesse",
    sales: isEdit ? "Muuda pakkumist" : "Lisa müügipakkumine",
    technicians: isEdit ? "Muuda tehnikut" : "Lisa tehnik",
    users: isEdit ? "Muuda kasutajat" : "Lisa uus kasutaja"
  };
  $("#modal-title").textContent = titles[resource];

  const today = new Date().toISOString().slice(0, 10);
  const nowDt = new Date().toISOString().slice(0, 16).replace("T", " ");

  if (resource === "transactions") {
    const v = item || { date: today, type: "Tulu", category: "Remont", description: "", client_or_vendor: "", amount: "", payment_status: "Makstud", payment_method: "Ülekanne", invoice_no: "", project_id: "" };
    form.innerHTML = `
      <div class="form-row">
        <label>Kuupäev <input type="date" name="date" value="${esc(v.date)}" required></label>
        <label>Tüüp <select name="type">${["Tulu", "Kulu"].map((o) => `<option ${v.type === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <div class="form-row">
        <label>Kategooria <select name="category">${["Remont", "Veebileht", "Väljakutse", "Tarkvara", "Varuosad", "Tarkvara/litsents", "Server/domeen", "Transport", "Muu"].map((o) => `<option ${v.category === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Summa (€) <input type="number" step="0.01" min="0.01" name="amount" value="${esc(v.amount)}" required></label>
      </div>
      <label>Kirjeldus <input type="text" name="description" value="${esc(v.description)}" required></label>
      <div class="form-row">
        <label>Klient / Tarnija <input type="text" name="client_or_vendor" value="${esc(v.client_or_vendor)}"></label>
        <label>Arve nr <input type="text" name="invoice_no" value="${esc(v.invoice_no)}"></label>
      </div>
      <div class="form-row">
        <label>Makse staatus <select name="payment_status">${["Makstud", "Ootel", "Tähtaja ületanud"].map((o) => `<option ${v.payment_status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Makseviis <select name="payment_method">${["Ülekanne", "Sularaha", "Kaart"].map((o) => `<option ${v.payment_method === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <label>Seotud projekt <select name="project_id">${projOptions(v.project_id)}</select></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "projects") {
    const v = item || { title: "", client_name: "", client_contact: "", category: "Arvutiremont", status: "Ootel", priority: "Tavaline", technician_id: "", quoted_amount: 0, paid_amount: 0, due_date: "", description: "", notes: "" };
    form.innerHTML = `
      <label>Projekti nimi <input type="text" name="title" value="${esc(v.title)}" required></label>
      <div class="form-row">
        <label>Klient <input type="text" name="client_name" value="${esc(v.client_name)}" required></label>
        <label>Kontakt (tel / e-post) <input type="text" name="client_contact" value="${esc(v.client_contact)}"></label>
      </div>
      <div class="form-row">
        <label>Kategooria <select name="category">${["Arvutiremont", "Veebileht", "Tarkvara", "Hooldus"].map((o) => `<option ${v.category === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Staatus <select name="status">${["Ootel", "Diagnostika", "Töös", "Testimisel", "Valmis", "Tühistatud"].map((o) => `<option ${v.status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <div class="form-row">
        <label>Prioriteet <select name="priority">${["Madal", "Tavaline", "Kõrge", "Kiire"].map((o) => `<option ${v.priority === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Vastutav tehnik <select name="technician_id">${techOptions(v.technician_id)}</select></label>
      </div>
      <div class="form-row">
        <label>Kokkulepitud hind (€) <input type="number" step="0.01" name="quoted_amount" value="${esc(v.quoted_amount)}"></label>
        <label>Makstud (€) <input type="number" step="0.01" name="paid_amount" value="${esc(v.paid_amount)}"></label>
      </div>
      <label>Tähtaeg <input type="date" name="due_date" value="${esc(v.due_date)}"></label>
      <label>Kirjeldus <textarea name="description">${esc(v.description)}</textarea></label>
      <label>Sisemised märkused <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "callouts") {
    const v = item || { client_name: "", client_phone: "", address: "", scheduled_at: nowDt, issue: "", status: "Planeeritud", technician_id: "", fee: 35, paid: 0, notes: "", lat: "", lng: "" };
    form.innerHTML = `
      <div class="form-row">
        <label>Klient <input type="text" name="client_name" value="${esc(v.client_name)}" required></label>
        <label>Telefon <input type="text" name="client_phone" value="${esc(v.client_phone)}"></label>
      </div>
      <div class="form-row">
        <label>Aadress
          <div style="display:flex;gap:6px">
            <input type="text" name="address" id="callout-addr-input" value="${esc(v.address)}" required>
            <button type="button" class="btn ghost xs" id="geocode-addr-btn" title="Leia koordinaadid">📍</button>
          </div>
        </label>
        <label>Planeeritud aeg <input type="text" name="scheduled_at" value="${esc(v.scheduled_at)}" placeholder="YYYY-MM-DD HH:MM" required></label>
      </div>
      <div class="form-row">
        <label>Laiuskraad (lat, valikuline) <input type="number" step="0.000001" name="lat" id="callout-lat-input" value="${esc(v.lat ?? "")}" placeholder="Automaatne"></label>
        <label>Pikkuskraad (lng, valikuline) <input type="number" step="0.000001" name="lng" id="callout-lng-input" value="${esc(v.lng ?? "")}" placeholder="Automaatne"></label>
      </div>
      <label>Mure / töö kirjeldus <textarea name="issue" required>${esc(v.issue)}</textarea></label>
      <div class="form-row">
        <label>Staatus <select name="status">${["Planeeritud", "Teel", "Kohapeal", "Tehtud", "Tühistatud"].map((o) => `<option ${v.status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Tehnik <select name="technician_id">${techOptions(v.technician_id)}</select></label>
      </div>
      <div class="form-row">
        <label>Väljakutsetasu (€) <input type="number" step="0.01" name="fee" value="${esc(v.fee)}"></label>
        <label>Tasutud <select name="paid"><option value="0" ${!v.paid ? "selected" : ""}>Ei (maksmata)</option><option value="1" ${v.paid ? "selected" : ""}>Jah (tasutud)</option></select></label>
      </div>
      <label>Märkused <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "inquiries") {
    const v = item || { name: "", contact: "", service: "Arvutiremont", estimate: "", message: "", status: "Uus", notes: "" };
    form.innerHTML = `
      <div class="form-row">
        <label>Klient <input type="text" name="name" value="${esc(v.name)}" required></label>
        <label>Kontakt (tel / e-post) <input type="text" name="contact" value="${esc(v.contact)}" required></label>
      </div>
      <div class="form-row">
        <label>Teenus <select name="service">${["Arvutiremont", "Veebileht", "Tarkvara", "Väljakutse"].map((o) => `<option ${v.service === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Staatus <select name="status">${["Uus", "Võetud ühendust", "Teisendatud projektiks", "Arhiveeritud"].map((o) => `<option ${v.status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <label>Kalkulaatori hinnang (valikuline) <input type="text" name="estimate" value="${esc(v.estimate)}"></label>
      <label>Päringu sisu <textarea name="message" required>${esc(v.message)}</textarea></label>
      <label>Sisemised märkused <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "devices") {
    const v = item || { device_type: "Sülearvuti", brand_model: "", serial_number: "", accessories: "", client_name: "", client_phone: "", client_email: "", issue: "", service_type: "Remont", status: "Vastuvõetud", technician_id: "", estimated_price: 0, final_price: 0, received_at: today, notes: "" };
    form.innerHTML = `
      ${isEdit ? `<div style="margin-bottom:4px">Unikaalne ID: <code class="dev-code">${esc(v.device_code)}</code></div>` : `<div class="muted" style="font-size:12.5px">Unikaalne ID (TLT-XXXXXX) genereeritakse salvestamisel automaatselt.</div>`}
      <div class="form-row">
        <label>Seadme tüüp <select name="device_type">${[...new Set(["Sülearvuti", "Lauaarvuti", "Telefon / Tahvel", "Mängukonsool", "Printer / Võrk", "Muu", v.device_type].filter(Boolean))].map((o) => `<option ${v.device_type === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>
        <label>Mark ja mudel <input type="text" name="brand_model" value="${esc(v.brand_model)}" placeholder="nt Lenovo ThinkPad T14" required></label>
      </div>
      <div class="form-row">
        <label>Seerianumber / IMEI <input type="text" name="serial_number" value="${esc(v.serial_number)}"></label>
        <label>Kaasas olevad tarvikud <input type="text" name="accessories" value="${esc(v.accessories)}" placeholder="nt laadija, kott"></label>
      </div>
      <div class="form-row">
        <label>Kliendi nimi <input type="text" name="client_name" value="${esc(v.client_name)}" required></label>
        <label>Telefon <input type="text" name="client_phone" value="${esc(v.client_phone)}" placeholder="+372 ..."></label>
      </div>
      <div class="form-row">
        <label>E-post <input type="email" name="client_email" value="${esc(v.client_email)}"></label>
        <label>Vastuvõtu kuupäev <input type="date" name="received_at" value="${esc(v.received_at)}" required></label>
      </div>
      <div class="form-row">
        <label>Töö liik <select name="service_type">${["Remont", "Hooldus", "Diagnostika"].map((o) => `<option ${v.service_type === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>Staatus <select name="status">${["Ootab toomist", "Vastuvõetud", "Diagnostikas", "Ootab kliendi kinnitust", "Ootab varuosa", "Töös", "Testimisel", "Valmis üleandmiseks", "Üle antud", "Ei saa parandada"].map((o) => `<option ${v.status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <div class="form-row">
        <label>Tehnik <select name="technician_id">${techOptions(v.technician_id)}</select></label>
        <label>Eelhinnang (€) <input type="number" step="0.01" min="0" name="estimated_price" value="${esc(v.estimated_price)}"></label>
      </div>
      <label>Lõpphind (€) <input type="number" step="0.01" min="0" name="final_price" value="${esc(v.final_price)}"></label>
      <label>Vea / töö kirjeldus <textarea name="issue" required>${esc(v.issue)}</textarea></label>
      <label>Sisemised märkused / tehtud tööd <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "sales") {
    const v = item || { recipient_name: "", recipient_contact: "", offer_title: "", amount: 0, sent_at: today, response: "Ootel", notes: "" };
    form.innerHTML = `
      <div class="form-row">
        <label>Kellele pakkumine saadetud <input type="text" name="recipient_name" value="${esc(v.recipient_name)}" placeholder="Ettevõte või isik" required></label>
        <label>Kontakt (e-post / tel) <input type="text" name="recipient_contact" value="${esc(v.recipient_contact)}"></label>
      </div>
      <label>Pakkumise sisu / pealkiri <input type="text" name="offer_title" value="${esc(v.offer_title)}" placeholder="nt Koduleht + hoolduspakett" required></label>
      <div class="form-row">
        <label>Summa (€) <input type="number" step="0.01" min="0" name="amount" value="${esc(v.amount)}"></label>
        <label>Saatmise kuupäev <input type="date" name="sent_at" value="${esc(v.sent_at)}" required></label>
      </div>
      <label>Kliendi vastus
        <select name="response">
          ${["Ootel", "Jaatav", "Eitav"].map((o) => `<option ${v.response === o ? "selected" : ""}>${o}</option>`).join("")}
        </select>
      </label>
      <label>Märkused <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "users") {
    const v = item || { username: "", full_name: "", role: "kasutaja" };
    form.innerHTML = `
      <div class="form-row">
        <label>Kasutajanimi <input type="text" name="username" value="${esc(v.username)}" ${isEdit ? "disabled" : "required"} placeholder="nt kati"></label>
        <label>Täisnimi <input type="text" name="full_name" value="${esc(v.full_name)}" placeholder="nt Kati Kask"></label>
      </div>
      <div class="form-row">
        <label>Roll
          <select name="role" ${v.username === "admin" ? "disabled" : ""}>
            <option value="kasutaja" ${v.role === "kasutaja" ? "selected" : ""}>Tavakasutaja (kasutaja)</option>
            <option value="müügispetsialist" ${v.role === "müügispetsialist" ? "selected" : ""}>Müügispetsialist (müügispetsialist)</option>
            <option value="admin" ${v.role === "admin" ? "selected" : ""}>Peakasutaja (admin)</option>
          </select>
        </label>
        ${!isEdit ? `<label>Parool (min 6 märki) <input type="password" name="password" minlength="6" required></label>` : `<div></div>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  } else if (resource === "technicians") {
    const v = item || { name: "", role: "Arvutitehnik", phone: "", email: "", hourly_rate: 35, status: "Saadaval", skills: "", notes: "" };
    form.innerHTML = `
      <div class="form-row">
        <label>Nimi <input type="text" name="name" value="${esc(v.name)}" required></label>
        <label>Roll <input type="text" name="role" value="${esc(v.role)}"></label>
      </div>
      <div class="form-row">
        <label>Telefon <input type="text" name="phone" value="${esc(v.phone)}"></label>
        <label>E-post <input type="email" name="email" value="${esc(v.email)}"></label>
      </div>
      <div class="form-row">
        <label>Tunnihind (€/h) <input type="number" step="0.5" name="hourly_rate" value="${esc(v.hourly_rate)}"></label>
        <label>Staatus <select name="status">${["Saadaval", "Väljakutsel", "Hõivatud", "Puhkusel"].map((o) => `<option ${v.status === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <label>Oskused <input type="text" name="skills" value="${esc(v.skills)}"></label>
      <label>Märkused <textarea name="notes">${esc(v.notes)}</textarea></label>
      <div class="modal-foot"><button type="button" class="btn ghost" id="modal-cancel">Loobu</button><button type="submit" class="btn primary">Salvesta</button></div>
    `;
  }

  $("#modal-backdrop").classList.remove("hidden");
  $("#modal-cancel").onclick = closeModal;

  $("#geocode-addr-btn")?.addEventListener("click", async () => {
    const q = $("#callout-addr-input")?.value.trim();
    if (!q) return toast("Sisesta esmalt aadress");
    try {
      const r = await api(`/api/geocode?q=${encodeURIComponent(q)}`);
      if (r.lat != null && r.lng != null) {
        $("#callout-lat-input").value = r.lat;
        $("#callout-lng-input").value = r.lng;
        toast(`Koordinaadid leitud: ${r.lat}, ${r.lng}`);
      }
    } catch (err) {
      toast(err.message);
    }
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    if ("paid" in payload) payload.paid = Number(payload.paid);
    if (resource === "transactions" && !isEdit && payload.type === "Tulu") {
      const norm = (x) => String(x || "").trim().toLowerCase();
      const dup = state.transactions.find((t) => t.device_auto && Number(t.amount) === Number(payload.amount)
        && norm(t.client_or_vendor) === norm(payload.client_or_vendor));
      if (dup && !confirm(`Seadme ${dup.device_code || ""} üleandmisest on sama kliendi sama summa (${fmtEur(dup.amount)}) juba tuluna kirjas. Kas lisan ikkagi teise kirje?`)) return;
    }
    try {
      const method = isEdit ? (resource === "users" ? "PATCH" : "PUT") : "POST";
      const res = await api(isEdit ? `/api/${resource}/${item.id}` : `/api/${resource}`, {
        method,
        body: JSON.stringify(payload)
      });
      closeModal();
      const baseMsg = isEdit ? "Muudatused salvestatud" : "Kirje lisatud";
      const extra = [res.device_code ? `ID: ${res.device_code}` : res.email_message, res.income_message].filter(Boolean).join(" • ");
      toast(extra ? `${baseMsg} • ${extra}` : baseMsg);
      await loadAll();
    } catch (err) {
      toast(err.message);
    }
  };
}

function closeModal() {
  $("#modal-backdrop").classList.add("hidden");
  $(".modal")?.classList.remove("modal-wide");
}

async function clearSampleData() {
  if (!confirm("Kas eemaldada kõik näidisandmed? Sinu enda lisatud kirjed jäävad alles.")) return;
  await api("/api/clear-sample", { method: "POST", body: "{}" });
  toast("Näidisandmed eemaldatud");
  await loadAll();
}

/* ---------------- BOOT ---------------- */
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("#login-error");
  errEl.classList.add("hidden");
  try {
    const payload = Object.fromEntries(new FormData(e.target));
    const res = await api("/api/login", { method: "POST", body: JSON.stringify(payload) });
    state.user = res.username;
    state.role = res.role || "kasutaja";
    state.fullName = res.full_name || "";
    $("#current-user").textContent = `${res.username} (${state.role})`;
    showApp();
    await loadAll();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
});

$("#logout-btn").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST", body: "{}" }).catch(() => {});
  state.user = null;
  state.role = "kasutaja";
  state.users = [];
  if (state.tab === "users") state.tab = "dashboard";
  showLogin();
});

$$(".nav-item").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
$("#open-menu").addEventListener("click", () => $("#sidebar").classList.add("open"));
$("#close-menu").addEventListener("click", () => $("#sidebar").classList.remove("open"));
$("#modal-close").addEventListener("click", closeModal);
$("#modal-backdrop").addEventListener("click", (e) => { if (e.target.id === "modal-backdrop") closeModal(); });
$("#clear-sample-btn").addEventListener("click", clearSampleData);

$("#quick-tx").addEventListener("click", () => openModal("transactions"));
$("#quick-project").addEventListener("click", () => openModal("projects"));
$("#quick-callout").addEventListener("click", () => openModal("callouts"));

/* ---------------- LIGHT STREAM CANVAS ---------------- */
(function initCanvas() {
  const c = document.getElementById("c");
  if (!c) return;
  const x = c.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0;
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth;
    h = innerHeight;
    c.width = w * d;
    c.height = h * d;
    x.setTransform(d, 0, 0, d, 0, 0);
  }
  function draw(t) {
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter";
    const T = t * 0.00035;
    for (let i = 0; i < 42; i++) {
      const k = i / 42;
      x.beginPath();
      for (let y = -20; y <= h + 20; y += 20) {
        const p = y / h;
        const spread = 18 + 130 * Math.abs(Math.sin(p * 2.4 + T * 0.5));
        const px = w * (0.72 + 0.22 * Math.sin(p * 3 + T)) + (k - 0.5) * spread * 2 + Math.sin(p * 9 + i * 0.3 + T * 2) * 8;
        if (y < 0) x.moveTo(px, y);
        else x.lineTo(px, y);
      }
      x.strokeStyle = `hsla(${190 + k * 70},95%,65%,.075)`;
      x.stroke();
    }
    if (!still) requestAnimationFrame(draw);
  }
  size();
  draw(0);
  addEventListener("resize", () => { size(); if (still) draw(0); });
})();

(async function init() {
  try {
    const me = await api("/api/me");
    if (!me.authenticated) {
      showLogin();
      return;
    }
    state.user = me.username;
    state.role = me.role || "kasutaja";
    state.fullName = me.full_name || "";
    $("#current-user").textContent = `${me.username} (${state.role})`;
    showApp();
    await loadAll();
  } catch {
    showLogin();
  }
})();

setInterval(refreshUnread, 10000);
