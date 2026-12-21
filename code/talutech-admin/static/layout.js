/* Ilma horisontaalse kerimiseta paigutus: tabel, mis ei mahu laiusesse, laotakse kaartideks (iga lahter oma sildiga). */
(function () {
  let queued = false;
  function label(table) {
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    table.querySelectorAll("tbody tr").forEach((tr) => {
      [...tr.children].forEach((td, i) => {
        if (td.tagName === "TD" && !td.hasAttribute("colspan") && !td.dataset.label) td.dataset.label = heads[i] || "";
      });
    });
  }
  function fit() {
    queued = false;
    document.querySelectorAll(".table-wrap").forEach((w) => {
      const t = w.querySelector("table");
      if (!t) return;
      label(t);
      w.classList.remove("stacked");
      if (t.scrollWidth > w.clientWidth + 2) w.classList.add("stacked");
    });
  }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(fit); } };
  window.addEventListener("resize", schedule);
  document.addEventListener("DOMContentLoaded", schedule);
  const start = () => {
    const root = document.getElementById("content") || document.body;
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
    schedule();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
