/* ---------------- ÜLEVAADE: kastidele vajutades detailaken ---------------- */
(function () {
  const ym = new Date().toISOString().slice(0, 7);
  const row = (main, sub, right) => `
    <div class="mini-item">
      <div style="min-width:0"><strong>${main}</strong>${sub ? `<div class="muted" style="font-size:12px">${sub}</div>` : ""}</div>
      <div style="text-align:right;white-space:nowrap">${right || ""}</div>
    </div>`;
  const list = (items, empty) => `<div class="mini-list">${items.length ? items.join("") : `<div class="muted">${empty}</div>`}</div>`;
  const section = (title, body) => `<div style="display:grid;gap:8px"><div class="kpi-label">${title}</div>${body}</div>`;
  const sum = (arr) => arr.reduce((a, t) => a + Number(t.amount || 0), 0);
  const txRow = (t) => row(
    esc(t.description),
    `${esc(t.date)} • ${esc(t.client_or_vendor || t.category || "")}${t.invoice_no ? ` • arve ${esc(t.invoice_no)}` : ""}`,
    `<div class="${t.type === "Tulu" ? "pos" : "neg"}" style="font-weight:700">${t.type === "Tulu" ? "+" : "-"}${fmtEur(t.amount)}</div><span class="badge ${badgeClass(t.payment_status)}">${esc(t.payment_status)}</span>`
  );
  const projRow = (p) => row(
    esc(p.title),
    `${esc(p.client_name)} • ${esc(p.technician_name || "Määramata")}${p.due_date ? ` • tähtaeg ${esc(p.due_date)}` : ""}`,
    `<div style="font-weight:700">${fmtEur(p.quoted_amount)}</div><span class="badge ${badgeClass(p.status)}">${esc(p.status)}</span>`
  );
  const byCat = (txs) => {
    const m = {};
    txs.forEach((t) => { const k = t.category || "Muu"; m[k] = (m[k] || 0) + Number(t.amount || 0); });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => row(esc(k), "", `<strong>${fmtEur(v)}</strong>`));
  };

  const views = {
    income() {
      const paid = state.transactions.filter((t) => t.type === "Tulu" && t.payment_status === "Makstud");
      const month = paid.filter((t) => String(t.date).startsWith(ym));
      return {
        title: "Laekunud tulu", goto: "finance",
        html: section(`Sel kuul • ${fmtEur(sum(month))}`, list(month.map(txRow), "Sel kuul pole veel laekumisi."))
          + section("Tulu kategooriate kaupa (kokku)", list(byCat(paid), "Laekumisi pole."))
          + section("Viimased laekumised", list(paid.slice(0, 10).map(txRow), "Laekumisi pole."))
      };
    },
    expenses() {
      const exp = state.transactions.filter((t) => t.type === "Kulu");
      const month = exp.filter((t) => String(t.date).startsWith(ym));
      return {
        title: "Kulud", goto: "finance",
        html: section(`Sel kuul • ${fmtEur(sum(month))}`, list(month.map(txRow), "Sel kuul pole kulusid."))
          + section("Kulud kategooriate kaupa (kokku)", list(byCat(exp), "Kulusid pole."))
          + section("Viimased kulud", list(exp.slice(0, 10).map(txRow), "Kulusid pole."))
      };
    },
    net() {
      const f = state.dashboard.finance;
      const months = (state.dashboard?.monthly || []).map((r) => row(esc(r.ym), `Tulu ${fmtEur(r.income)} • Kulu ${fmtEur(r.expense)}`, `<strong class="${r.income - r.expense >= 0 ? "pos" : "neg"}">${fmtEur(r.income - r.expense)}</strong>`));
      return {
        title: "Puhastulem", goto: "finance",
        html: section("Kokku", list([
          row("Laekunud tulu", "", `<strong class="pos">${fmtEur(f.income_paid)}</strong>`),
          row("Kulud", "", `<strong class="neg">-${fmtEur(f.expenses_total)}</strong>`),
          row("Saldo", "", `<strong>${fmtEur(f.income_paid - f.expenses_total)}</strong>`),
          row("Laekumata (saldos pole)", "", `<strong class="warn-txt">${fmtEur(f.income_pending)}</strong>`)
        ], ""))
          + section("Kuude lõikes (kõik tehingud)", list(months, "Tehinguid pole."))
      };
    },
    pending() {
      const pend = state.transactions.filter((t) => t.type === "Tulu" && ["Ootel", "Tähtaja ületanud"].includes(t.payment_status));
      const over = pend.filter((t) => t.payment_status === "Tähtaja ületanud");
      const wait = pend.filter((t) => t.payment_status === "Ootel");
      return {
        title: "Laekumata arved", goto: "finance",
        html: section(`Tähtaja ületanud • ${fmtEur(sum(over))}`, list(over.map(txRow), "Tähtaja ületanud arveid pole."))
          + section(`Ootel • ${fmtEur(sum(wait))}`, list(wait.map(txRow), "Ootel arveid pole."))
      };
    },
    projects() {
      const groups = {};
      state.projects.forEach((p) => (groups[p.status] = groups[p.status] || []).push(p));
      const order = ["Töös", "Diagnostika", "Testimisel", "Ootel"];
      const active = order.filter((s) => groups[s]);
      const rest = Object.keys(groups).filter((s) => !order.includes(s));
      return {
        title: "Projektid", goto: "projects",
        html: [...active, ...rest].map((s) => section(`${esc(s)} • ${groups[s].length}`, list((rest.includes(s) ? groups[s].slice(0, 8) : groups[s]).map(projRow), ""))).join("")
          || `<div class="muted">Projekte pole veel lisatud.</div>`
      };
    },
    callouts() {
      const open = state.callouts.filter((c) => ["Planeeritud", "Teel", "Kohapeal"].includes(c.status));
      const recent = state.callouts.filter((c) => !open.includes(c)).slice(0, 6);
      const cRow = (c) => row(esc(c.client_name), `${esc(c.scheduled_at)} • ${esc(c.address)} • ${esc(c.technician_name || "Määramata")}${c.issue ? `<br>${esc(c.issue)}` : ""}`, `<span class="badge ${badgeClass(c.status)}">${esc(c.status)}</span>`);
      const tRow = (t) => row(esc(t.name), `${esc(t.role || "")}${t.phone ? ` • ${esc(t.phone)}` : ""}${t.skills ? ` • ${esc(t.skills)}` : ""}`, `<span class="badge ${badgeClass(t.status)}">${esc(t.status)}</span>`);
      return {
        title: "Väljakutsed ja tehnikud", goto: "callouts",
        html: section(`Aktiivsed väljakutsed • ${open.length}`, list(open.map(cRow), "Aktiivseid väljakutseid pole."))
          + section("Tehnikud", list(state.technicians.map(tRow), "Tehnikuid pole lisatud."))
          + (recent.length ? section("Viimased muud väljakutsed", list(recent.map(cRow), "")) : "")
      };
    }
  };

  const gotoLabel = { finance: "Rahaasjad", projects: "Projektid", callouts: "Väljakutsed" };

  window.openKpiDetails = function (key) {
    const v = views[key]?.();
    if (!v) return;
    $("#modal-title").textContent = v.title;
    const form = $("#modal-form");
    form.onsubmit = (e) => e.preventDefault();
    form.innerHTML = `<div style="display:grid;gap:18px">${v.html}</div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" id="modal-cancel">Sulge</button>
        <button type="button" class="btn primary" id="kpi-goto">Ava ${esc(gotoLabel[v.goto])} →</button>
      </div>`;
    $(".modal").classList.add("modal-wide");
    $("#modal-backdrop").classList.remove("hidden");
    $("#modal-cancel").onclick = closeModal;
    $("#kpi-goto").onclick = () => { closeModal(); setTab(v.goto); };
  };

  window.bindKpiDetails = function () {
    $$("[data-kpi]").forEach((el) => {
      el.addEventListener("click", () => window.openKpiDetails(el.dataset.kpi));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); window.openKpiDetails(el.dataset.kpi); }
      });
    });
  };
})();
