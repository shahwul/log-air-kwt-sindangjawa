/**
 * Aplikasi Log Digital Air & Penjadwalan Penyiraman KWT — Desa Sindangjawa
 * Vanilla JS tanpa build step. Mode hybrid: localStorage + Google Sheets Apps Script.
 */
(function () {
  "use strict";

  const L = window.LogAirLogic;
  const CFG = window.LOG_AIR_KWT_CONFIG || {
    namaKwt: "KWT Melati Sindangjawa",
    desa: "Desa Sindangjawa",
    kecamatan: "Kec. Dukupuntang, Kab. Cirebon",
    sumberAir: "Toren Kebun & Sumur Bor",
    appsScriptUrl: "",
    secretToken: "",
  };

  const STORAGE_KEY = "log_air_kwt_sindangjawa_v1";
  const QUEUE_KEY = "log_air_kwt_sync_queue_v1";
  const SETTINGS_KEY = "log_air_kwt_settings_v1";

  const INDO_MONTHS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  const state = {
    members: [],
    plots: [],
    schedule: [],
    logs: [],
    queue: [],
    settings: { appsScriptUrl: "", secretToken: "" },
    activeTab: "beranda",
    shift: "PAGI",
    recapMonth: getCurrentMonth(),
    recapStatus: "ALL",
    recapPlot: "ALL",
    confirmCallback: null,
    isSyncing: false,
    toastTimer: null,
    lastFocusedBeforeModal: null,
  };

  function getToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getNowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function getCurrentMonth() {
    return getToday().slice(0, 7);
  }

  function getEffectiveUrl() {
    return (state.settings.appsScriptUrl || CFG.appsScriptUrl || "").trim();
  }

  function getEffectiveToken() {
    return (state.settings.secretToken || CFG.secretToken || "").trim();
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateId(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "-";
    const [y, m, d] = isoDate.split("-");
    return `${d}/${m}/${y}`;
  }

  function formatFullDateId(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "-";
    const [y, m, d] = isoDate.split("-").map(Number);
    const dayName = L.getDayName(L.getIsoWeekday(isoDate));
    return `${dayName}, ${d} ${INDO_MONTHS[m - 1] || m} ${y}`;
  }

  function formatMonthId(yearMonth) {
    if (!yearMonth || yearMonth === "ALL") return "Semua bulan tercatat";
    const [y, m] = String(yearMonth).split("-");
    const idx = Number(m) - 1;
    if (!y || idx < 0 || idx > 11) return yearMonth;
    return `${INDO_MONTHS[idx]} ${y}`;
  }

  function waterBadgeHtml(statusAir) {
    if (statusAir === "LANCAR") return `<span class="badge badge-lancar"><span class="water-dot is-lancar" aria-hidden="true"></span>Lancar</span>`;
    if (statusAir === "TERBATAS") return `<span class="badge badge-terbatas"><span class="water-dot is-terbatas" aria-hidden="true"></span>Terbatas</span>`;
    if (statusAir === "KERING") return `<span class="badge badge-kering"><span class="water-dot is-kering" aria-hidden="true"></span>Kering</span>`;
    return `<span class="badge badge-muted">-</span>`;
  }

  function loadLocalData() {
    try {
      const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (savedSettings && typeof savedSettings === "object") {
        state.settings = {
          appsScriptUrl: String(savedSettings.appsScriptUrl || ""),
          secretToken: String(savedSettings.secretToken || ""),
        };
      }
    } catch (_) {}

    try {
      const savedQueue = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      state.queue = Array.isArray(savedQueue) ? savedQueue : [];
    } catch (_) {
      state.queue = [];
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.members) &&
          Array.isArray(parsed.plots) &&
          Array.isArray(parsed.schedule) &&
          Array.isArray(parsed.logs)
        ) {
          state.members = parsed.members;
          state.plots = parsed.plots;
          state.schedule = parsed.schedule;
          state.logs = parsed.logs;
          return;
        }
      }
    } catch (_) {}

    const seed = L.createSeedData();
    state.members = seed.members;
    state.plots = seed.plots;
    state.schedule = seed.schedule;
    state.logs = seed.logs;
    saveLocalData();
  }

  function saveLocalData() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        members: state.members,
        plots: state.plots,
        schedule: state.schedule,
        logs: state.logs,
      })
    );
  }

  function saveQueue() {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state.queue));
    updateSyncStatus();
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    updateSyncStatus();
  }

  function showToast(message, isError = false) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = isError ? "toast is-error" : "toast";
    el.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3600);
  }

  // shortcut: last-write-wins sync queue for 1-2 pengurus phones, upgrade to row-versioning if >5 concurrent clerks
  function enqueueSync(action, payload) {
    if (!getEffectiveUrl()) return;
    state.queue.push({ id: `Q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, action, payload });
    saveQueue();
    flushSyncQueue();
  }

  async function postToSheets(action, payload) {
    const url = getEffectiveUrl();
    if (!url) throw new Error("URL Google Apps Script belum diatur.");
    const res = await fetch(url, {
      method: "POST",
      // text/plain avoids CORS OPTIONS preflight which Google Apps Script rejects
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action,
        token: getEffectiveToken(),
        payload,
      }),
    });
    if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
    const data = await res.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || "Gagal menyimpan ke Google Sheets.");
    }
    return data;
  }

  async function flushSyncQueue() {
    if (state.isSyncing || !getEffectiveUrl() || state.queue.length === 0) return;
    state.isSyncing = true;
    updateSyncStatus();

    try {
      while (state.queue.length > 0) {
        const job = state.queue[0];
        await postToSheets(job.action, job.payload);
        state.queue.shift();
        saveQueue();
      }
      showToast("Data berhasil disinkronkan ke Google Sheets.");
    } catch (err) {
      showToast(`Belum tersinkron (tersimpan lokal): ${err.message}`, true);
    } finally {
      state.isSyncing = false;
      updateSyncStatus();
    }
  }

  async function pullFromSheets() {
    const url = getEffectiveUrl();
    if (!url) {
      showToast("Isi URL Web App Google Apps Script terlebih dahulu.", true);
      return;
    }
    if (state.isSyncing) return;
    state.isSyncing = true;
    updateSyncStatus();

    try {
      while (state.queue.length > 0) {
        const job = state.queue[0];
        await postToSheets(job.action, job.payload);
        state.queue.shift();
        saveQueue();
      }

      const sep = url.includes("?") ? "&" : "?";
      const tokenParam = getEffectiveToken() ? `&token=${encodeURIComponent(getEffectiveToken())}` : "";
      const res = await fetch(`${url}${sep}action=loadAll${tokenParam}`);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();
      if (!data || data.ok === false) {
        throw new Error((data && data.error) || "Respons tidak valid.");
      }

      if (Array.isArray(data.members) && Array.isArray(data.plots) && Array.isArray(data.logs)) {
        const hasRemote = data.members.length > 0 || data.plots.length > 0 || data.logs.length > 0;
        if (hasRemote) {
          state.members = data.members;
          state.plots = data.plots;
          state.schedule = Array.isArray(data.schedule) ? data.schedule : state.schedule;
          state.logs = data.logs;
          saveLocalData();
          renderAll();
          showToast("Data terbaru berhasil dimuat dari Google Sheets.");
        } else {
          showToast("Google Sheets masih kosong. Tekan 'Unggah semua data lokal' untuk pengisian awal.");
        }
      }
    } catch (err) {
      showToast(`Gagal memuat dari Google Sheets: ${err.message}`, true);
    } finally {
      state.isSyncing = false;
      updateSyncStatus();
    }
  }

  function updateSyncStatus() {
    const pill = document.getElementById("sync-pill");
    const text = document.getElementById("sync-pill-text");
    const syncBtn = document.getElementById("btn-header-sync");
    const hasUrl = Boolean(getEffectiveUrl());

    syncBtn.hidden = !hasUrl;
    pill.classList.remove("is-online", "is-pending");

    if (!hasUrl) {
      text.textContent = "Tersimpan di perangkat";
    } else if (state.isSyncing) {
      pill.classList.add("is-pending");
      text.textContent = "Menyinkronkan...";
    } else if (state.queue.length > 0) {
      pill.classList.add("is-pending");
      text.textContent = `Menunggu sinyal (${state.queue.length})`;
    } else {
      pill.classList.add("is-online");
      text.textContent = "Tersambung ke Sheets";
    }
  }

  function openDialog(id) {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    state.lastFocusedBeforeModal = document.activeElement;
    dlg.showModal();
  }

  function closeDialog(id) {
    const dlg = document.getElementById(id);
    if (dlg && dlg.open) dlg.close();
    if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === "function") {
      state.lastFocusedBeforeModal.focus();
      state.lastFocusedBeforeModal = null;
    }
  }

  function openConfirm(title, message, onYes) {
    document.getElementById("dialog-confirm-title").textContent = title;
    document.getElementById("dialog-confirm-message").textContent = message;
    state.confirmCallback = onYes;
    openDialog("dialog-confirm");
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.setAttribute("aria-selected", btn.dataset.tab === tabName ? "true" : "false");
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });
    if (tabName === "beranda") {
      renderTodayDuty();
      renderRecentLogs();
    } else if (tabName === "jadwal") {
      renderSchedule();
      renderMembers();
      renderPlots();
    } else if (tabName === "rekap") {
      renderRecap();
    }
  }

  function setShift(shiftKey) {
    state.shift = shiftKey === "SORE" ? "SORE" : "PAGI";
    document.getElementById("shift-pagi").setAttribute("aria-pressed", state.shift === "PAGI" ? "true" : "false");
    document.getElementById("shift-sore").setAttribute("aria-pressed", state.shift === "SORE" ? "true" : "false");
  }

  function clearLogErrors() {
    document.getElementById("log-error-summary").hidden = true;
    document.getElementById("log-error-list").innerHTML = "";
    document.querySelectorAll("#panel-beranda [aria-invalid='true']").forEach((el) => {
      el.removeAttribute("aria-invalid");
    });
  }

  function showLogErrors(errors) {
    const box = document.getElementById("log-error-summary");
    const list = document.getElementById("log-error-list");
    list.innerHTML = errors
      .map((err) => {
        const el = document.getElementById(err.field);
        if (el) el.setAttribute("aria-invalid", "true");
        return `<li><a href="#${escapeHtml(err.field)}">${escapeHtml(err.message)}</a></li>`;
      })
      .join("");
    box.hidden = false;
    box.focus();
  }

  function getActiveMembers() {
    return state.members.filter((m) => m.aktif !== false);
  }

  function getActivePlots() {
    return state.plots.filter((p) => p.aktif !== false);
  }

  function renderTodayDuty() {
    const today = getToday();
    const duty = L.resolveTodayDuty({
      isoDate: today,
      schedule: state.schedule,
      members: state.members,
      plots: state.plots,
      logs: state.logs,
    });

    document.getElementById("today-date-label").textContent = formatFullDateId(today);
    const summaryEl = document.getElementById("today-water-summary");
    if (duty.latestWaterStatus) {
      summaryEl.innerHTML = `Kondisi air terakhir: ${waterBadgeHtml(duty.latestWaterStatus)} · ${CFG.sumberAir}`;
    } else {
      summaryEl.textContent = `Belum ada catatan kondisi air · ${CFG.sumberAir}`;
    }

    function buildShiftCard(shiftObj, timeLabel) {
      const names =
        shiftObj.members.length > 0
          ? shiftObj.members.map((m) => m.nama).join(", ")
          : "Belum ada petugas terjadwal";
      const plotsText =
        shiftObj.plots.length > 0
          ? shiftObj.plots.map((p) => p.nama).join(" · ")
          : "Belum ada bedeng ditentukan";
      const statusBadge = shiftObj.isDone
        ? `<span class="badge badge-lancar"><span class="water-dot is-lancar" aria-hidden="true"></span>Sudah disiram</span>`
        : `<span class="badge badge-terbatas"><span class="water-dot is-terbatas" aria-hidden="true"></span>Belum disiram</span>`;
      const shiftWord = shiftObj.shift === "PAGI" ? "pagi" : "sore";
      const btnLabel = shiftObj.isDone ? `Catat ulang ${shiftWord}` : `Catat siram ${shiftWord}`;

      return `
        <article class="shift-lane">
          <div class="shift-lane-head">
            <span class="shift-stamp">${escapeHtml(timeLabel)}</span>
            ${statusBadge}
          </div>
          <p class="shift-people">${escapeHtml(names)}</p>
          <p class="shift-plots-text">${escapeHtml(plotsText)}</p>
          ${shiftObj.catatan ? `<p class="helper">${escapeHtml(shiftObj.catatan)}</p>` : ""}
          <div class="shift-lane-action">
            <button type="button" class="btn ${shiftObj.isDone ? "btn-secondary" : "btn-primary"} btn-sm" data-prefill-shift="${shiftObj.shift}">${btnLabel}</button>
          </div>
        </article>
      `;
    }

    document.getElementById("today-duty-grid").innerHTML =
      buildShiftCard(duty.pagi, "Pagi · 06.00–09.00") +
      buildShiftCard(duty.sore, "Sore · 15.30–17.30");
  }

  function prefillShiftForm(shiftKey) {
    const today = getToday();
    const duty = L.resolveTodayDuty({
      isoDate: today,
      schedule: state.schedule,
      members: state.members,
      plots: state.plots,
      logs: state.logs,
    });
    const shiftObj = shiftKey === "SORE" ? duty.sore : duty.pagi;

    document.getElementById("log-date").value = today;
    document.getElementById("log-time").value = getNowTime();
    setShift(shiftKey);

    if (shiftObj.members.length > 0) {
      document.getElementById("log-member").value = shiftObj.members[0].id;
    }

    const targetPlotIds = new Set(shiftObj.plots.map((p) => p.id));
    document.querySelectorAll("#log-plots input[type='checkbox']").forEach((cb) => {
      cb.checked = targetPlotIds.size > 0 ? targetPlotIds.has(cb.value) : true;
    });

    const card = document.getElementById("card-catat");
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => {
      const firstStatus = document.querySelector("#water-status-group input[type='radio']");
      if (firstStatus) firstStatus.focus({ preventScroll: true });
    }, 200);
  }

  function populateMemberSelect(preferredId) {
    const sel = document.getElementById("log-member");
    const active = getActiveMembers();
    const prev = preferredId || sel.value;

    sel.innerHTML =
      active.length === 0
        ? `<option value="">Belum ada anggota aktif</option>`
        : `<option value="">Pilih petugas</option>` +
          active
            .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.nama)} (${escapeHtml(m.rt || "RW")})</option>`)
            .join("");

    if (prev && active.some((m) => m.id === prev)) {
      sel.value = prev;
    }
  }

  function renderPlotTiles(preserveIds) {
    const active = getActivePlots();
    const checkedSet = preserveIds
      ? new Set(preserveIds)
      : new Set(
          Array.from(document.querySelectorAll("#log-plots input[type='checkbox']:checked")).map((cb) => cb.value)
        );
    const container = document.getElementById("log-plots");
    if (active.length === 0) {
      container.innerHTML = `<div class="empty-state">Tambahkan bedeng tanaman terlebih dahulu di tab Jadwal Piket</div>`;
      return;
    }
    container.innerHTML = active
      .map(
        (p) => `
        <label class="plot-tile">
          <input type="checkbox" name="plotIds" value="${escapeHtml(p.id)}" ${checkedSet.has(p.id) ? "checked" : ""}>
          <span>
            <span class="plot-tile-name">${escapeHtml(p.nama)}</span>
            <span class="plot-tile-sub">${escapeHtml(p.tanaman || "Tanaman kebun")}</span>
          </span>
        </label>
      `
      )
      .join("");
  }

  function populatePlotFilter() {
    const sel = document.getElementById("recap-plot");
    const prev = state.recapPlot;
    sel.innerHTML =
      `<option value="ALL">Semua bedeng</option>` +
      state.plots.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nama)}</option>`).join("");
    if (prev === "ALL" || state.plots.some((p) => p.id === prev)) {
      sel.value = prev;
    } else {
      state.recapPlot = "ALL";
      sel.value = "ALL";
    }
  }

  function renderLogsTable(logs, allowDelete) {
    if (!logs.length) {
      return `<div class="empty-state">Belum ada catatan penyiraman</div>`;
    }
    const rows = logs
      .map((log) => {
        const shiftLabel = log.shift === "SORE" ? "Sore" : "Pagi";
        const beds = (log.bedengNamaList || []).join(", ") || "-";
        const durVol = `${log.durasiMenit} mnt${log.estimasiLiter > 0 ? ` · ${L.formatNumberId(log.estimasiLiter)} L` : ""}`;
        const actionCell = allowDelete
          ? `<td class="no-print text-right td-action" data-label="Aksi"><button type="button" class="btn btn-danger-outline btn-sm" data-delete-log="${escapeHtml(log.id)}">Hapus</button></td>`
          : "";
        return `
          <tr>
            <td class="num" data-label="Waktu"><div class="td-val">${formatDateId(log.tanggal)}<div class="helper">${escapeHtml(log.waktu)} · ${shiftLabel}</div></div></td>
            <td data-label="Petugas"><div class="td-val"><span class="row-title">${escapeHtml(log.petugasNama)}</span></div></td>
            <td data-label="Bedeng"><div class="td-val">${escapeHtml(beds)}${log.catatan ? `<div class="helper">${escapeHtml(log.catatan)}</div>` : ""}</div></td>
            <td data-label="Air"><div class="td-val">${waterBadgeHtml(log.statusAir)}</div></td>
            <td class="num text-right" data-label="Lama & air"><div class="td-val">${escapeHtml(durVol)}</div></td>
            ${actionCell}
          </tr>
        `;
      })
      .join("");

    return `
      <div class="table-wrap">
        <table class="table-responsive">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Petugas</th>
              <th>Bedeng</th>
              <th>Air</th>
              <th class="text-right">Lama &amp; air</th>
              ${allowDelete ? `<th class="no-print text-right">Aksi</th>` : ""}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderRecentLogs() {
    const recent = L.sortLogsDesc(state.logs).slice(0, 8);
    document.getElementById("recent-logs-container").innerHTML = renderLogsTable(recent, true);
  }

  function renderSchedule() {
    const todayDay = L.getIsoWeekday(getToday());
    const memberMap = new Map(state.members.map((m) => [m.id, m.nama]));
    const plotMap = new Map(state.plots.map((p) => [p.id, p.nama]));

    const cards = L.DAYS.map((d) => {
      const pagi = state.schedule.find((s) => Number(s.day) === d.day && s.shift === "PAGI") || { memberIds: [], plotIds: [], catatan: "" };
      const sore = state.schedule.find((s) => Number(s.day) === d.day && s.shift === "SORE") || { memberIds: [], plotIds: [], catatan: "" };
      const fmtNames = (ids) => ids.map((id) => memberMap.get(id)).filter(Boolean).join(", ") || "Belum diatur";
      const fmtPlots = (ids) => ids.map((id) => plotMap.get(id)).filter(Boolean).join(", ") || "-";
      const isToday = d.day === todayDay;

      return `
        <article class="day-card ${isToday ? "is-today" : ""}">
          <div class="day-card-head">
            <div class="entity-title-row">
              <h3 class="day-name">${escapeHtml(d.nama)}</h3>
              ${isToday ? `<span class="badge badge-today">Hari ini</span>` : ""}
            </div>
            <button type="button" class="btn btn-secondary btn-sm no-print" data-edit-day="${d.day}">Ubah piket</button>
          </div>
          <div class="day-shift-row">
            <span class="shift-stamp">Pagi · 06.00</span>
            <span class="day-shift-people">${escapeHtml(fmtNames(pagi.memberIds || []))}</span>
            <span class="day-shift-plots">${escapeHtml(fmtPlots(pagi.plotIds || []))}</span>
          </div>
          <div class="day-shift-row">
            <span class="shift-stamp">Sore · 15.30</span>
            <span class="day-shift-people">${escapeHtml(fmtNames(sore.memberIds || []))}</span>
            <span class="day-shift-plots">${escapeHtml(fmtPlots(sore.plotIds || []))}</span>
          </div>
        </article>
      `;
    }).join("");

    document.getElementById("schedule-grid").innerHTML = cards;
  }

  function renderMembers() {
    const container = document.getElementById("member-list-container");
    if (state.members.length === 0) {
      container.innerHTML = `<div class="empty-state">Belum ada anggota KWT</div>`;
      return;
    }
    container.innerHTML = state.members
      .map((m) => {
        const isActive = m.aktif !== false;
        return `
          <div class="entity-card">
            <div class="entity-main">
              <div class="entity-title-row">
                <span class="entity-title">${escapeHtml(m.nama)}</span>
                <span class="badge ${isActive ? "badge-lancar" : "badge-muted"}">${isActive ? "Aktif" : "Nonaktif"}</span>
              </div>
              <p class="entity-meta">${escapeHtml(m.rt || "RW")}${m.hp ? ` · ${escapeHtml(m.hp)}` : ""}</p>
            </div>
            <div class="entity-side">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-member="${escapeHtml(m.id)}">Edit</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderPlots() {
    const container = document.getElementById("plot-list-container");
    if (state.plots.length === 0) {
      container.innerHTML = `<div class="empty-state">Belum ada bedeng tanaman</div>`;
      return;
    }
    container.innerHTML = state.plots
      .map((p) => {
        const isActive = p.aktif !== false;
        return `
          <div class="entity-card">
            <div class="entity-main">
              <div class="entity-title-row">
                <span class="entity-title">${escapeHtml(p.nama)}</span>
                <span class="badge ${isActive ? "badge-lancar" : "badge-muted"}">${isActive ? "Aktif" : "Nonaktif"}</span>
              </div>
              <p class="entity-meta">${escapeHtml(p.tanaman || "Tanaman kebun")}</p>
            </div>
            <div class="entity-side">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-plot="${escapeHtml(p.id)}">Edit</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderRecap() {
    document.getElementById("recap-month").value = state.recapMonth === "ALL" ? "" : state.recapMonth;
    document.getElementById("recap-status").value = state.recapStatus;
    populatePlotFilter();

    const recap = L.computeWaterRecap({
      logs: state.logs,
      plots: state.plots,
      yearMonth: state.recapMonth,
      statusFilter: state.recapStatus,
      plotFilter: state.recapPlot,
    });

    const periodLabel = formatMonthId(state.recapMonth);
    document.getElementById("recap-period-label").textContent = `${periodLabel} · ${recap.activeDaysCount} hari tercatat`;
    document.getElementById("recap-kpi-sesi").textContent = String(recap.totalSesi);
    document.getElementById("recap-kpi-durasi").textContent = L.formatDuration(recap.totalDurasiMenit);
    document.getElementById("recap-kpi-liter").textContent = `${L.formatNumberId(recap.totalEstimasiLiter)} L`;
    document.getElementById("recap-kpi-alert").textContent = String(recap.counts.TERBATAS + recap.counts.KERING);
    document.getElementById("print-meta").textContent = `Laporan Penyiraman & Kondisi Air — ${periodLabel}`;

    const shareContainer = document.getElementById("recap-share-container");
    if (recap.totalSesi === 0) {
      shareContainer.innerHTML = `<div class="empty-state">Belum ada data pada filter yang dipilih</div>`;
    } else {
      const segments = [
        { label: "Lancar", count: recap.counts.LANCAR, pct: recap.percentages.LANCAR, color: "var(--water-ok-bar)" },
        { label: "Terbatas", count: recap.counts.TERBATAS, pct: recap.percentages.TERBATAS, color: "var(--water-warn-bar)" },
        { label: "Kering", count: recap.counts.KERING, pct: recap.percentages.KERING, color: "var(--water-dry-bar)" },
      ].filter((s) => s.count > 0);

      shareContainer.innerHTML = `
        <div class="share-bar" aria-hidden="true">
          ${segments.map((s) => `<div class="share-segment" style="width: ${Math.max(2, s.pct)}%; background: ${s.color};"></div>`).join("")}
        </div>
        <div class="share-legend">
          ${segments
            .map(
              (s) =>
                `<span class="share-legend-item"><span class="share-swatch" style="background: ${s.color};" aria-hidden="true"></span><span>${s.label}</span><span class="num">${s.count} sesi (${String(s.pct).replace(".", ",")}%)</span></span>`
            )
            .join("")}
        </div>
      `;
    }

    const plotsContainer = document.getElementById("recap-plots-container");
    plotsContainer.innerHTML = `
      <div class="table-wrap">
        <table class="table-responsive">
          <thead>
            <tr>
              <th>Bedeng</th>
              <th class="text-right">Jumlah siram</th>
              <th class="text-right">Total durasi</th>
              <th class="text-right">Estimasi air</th>
              <th class="text-right">Terakhir disiram</th>
            </tr>
          </thead>
          <tbody>
            ${recap.perPlot
              .map(
                (p) => `
              <tr>
                <td data-label="Bedeng"><div class="td-val"><span class="row-title">${escapeHtml(p.nama)}</span>${p.tanaman ? `<div class="helper">${escapeHtml(p.tanaman)}</div>` : ""}</div></td>
                <td class="num text-right" data-label="Jumlah siram"><div class="td-val">${p.sesiCount}x</div></td>
                <td class="num text-right" data-label="Total durasi"><div class="td-val">${p.totalMenit} mnt</div></td>
                <td class="num text-right" data-label="Estimasi air"><div class="td-val">${L.formatNumberId(p.totalLiter)} L</div></td>
                <td class="num text-right" data-label="Terakhir"><div class="td-val">${p.lastWateredDate ? formatDateId(p.lastWateredDate) : "-"}</div></td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("recap-logs-container").innerHTML = renderLogsTable(recap.filteredLogs, false);
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleLogSubmit(e) {
    e.preventDefault();
    clearLogErrors();

    const tanggal = document.getElementById("log-date").value;
    const waktu = document.getElementById("log-time").value;
    const memberId = document.getElementById("log-member").value;
    const member = state.members.find((m) => m.id === memberId) || null;
    const selectedPlotIds = Array.from(document.querySelectorAll("#log-plots input[type='checkbox']:checked")).map(
      (cb) => cb.value
    );
    const selectedPlots = selectedPlotIds
      .map((id) => state.plots.find((p) => p.id === id))
      .filter(Boolean);
    const statusInput = document.querySelector("#water-status-group input[type='radio']:checked");
    const statusAir = statusInput ? statusInput.value : "";
    const durasiMenit = document.getElementById("log-duration").value;
    const estimasiLiter = document.getElementById("log-volume").value;
    const catatan = document.getElementById("log-note").value;

    const result = L.buildWateringLog({
      tanggal,
      waktu,
      shift: state.shift,
      member,
      selectedPlots,
      statusAir,
      durasiMenit,
      estimasiLiter,
      catatan,
    });
    if (!result.ok) {
      showLogErrors(result.errors);
      return;
    }

    state.logs.push(result.log);
    saveLocalData();
    enqueueSync("addLog", result.log);

    document.getElementById("log-duration").value = "";
    document.getElementById("log-volume").value = "";
    document.getElementById("log-note").value = "";
    renderTodayDuty();
    renderRecentLogs();
    showToast(`Catatan penyiraman ${member.nama} tersimpan.`);
  }

  function openScheduleModal(dayNum) {
    const day = Number(dayNum);
    document.getElementById("schedule-edit-day").value = String(day);
    document.getElementById("dialog-schedule-title").textContent = `Atur Piket Hari ${L.getDayName(day)}`;

    const pagi = state.schedule.find((s) => Number(s.day) === day && s.shift === "PAGI") || { memberIds: [], plotIds: [], catatan: "" };
    const sore = state.schedule.find((s) => Number(s.day) === day && s.shift === "SORE") || { memberIds: [], plotIds: [], catatan: "" };

    function renderCheckboxes(containerId, list, selectedIds, name) {
      const set = new Set(selectedIds || []);
      document.getElementById(containerId).innerHTML = list
        .map(
          (item) => `
          <label class="plot-tile">
            <input type="checkbox" name="${name}" value="${escapeHtml(item.id)}" ${set.has(item.id) ? "checked" : ""}>
            <span class="plot-tile-name">${escapeHtml(item.nama)}</span>
          </label>
        `
        )
        .join("");
    }

    renderCheckboxes("sched-pagi-members", state.members, pagi.memberIds, "pagiMember");
    renderCheckboxes("sched-pagi-plots", state.plots, pagi.plotIds, "pagiPlot");
    document.getElementById("sched-pagi-note").value = pagi.catatan || "";

    renderCheckboxes("sched-sore-members", state.members, sore.memberIds, "soreMember");
    renderCheckboxes("sched-sore-plots", state.plots, sore.plotIds, "sorePlot");
    document.getElementById("sched-sore-note").value = sore.catatan || "";

    openDialog("dialog-schedule");
  }

  function handleScheduleSubmit(e) {
    e.preventDefault();
    const day = Number(document.getElementById("schedule-edit-day").value);
    const grab = (containerId) =>
      Array.from(document.querySelectorAll(`#${containerId} input[type='checkbox']:checked`)).map((cb) => cb.value);

    const pagiEntry = {
      day,
      shift: "PAGI",
      memberIds: grab("sched-pagi-members"),
      plotIds: grab("sched-pagi-plots"),
      catatan: document.getElementById("sched-pagi-note").value.trim(),
    };
    const soreEntry = {
      day,
      shift: "SORE",
      memberIds: grab("sched-sore-members"),
      plotIds: grab("sched-sore-plots"),
      catatan: document.getElementById("sched-sore-note").value.trim(),
    };

    state.schedule = state.schedule.filter((s) => Number(s.day) !== day);
    state.schedule.push(pagiEntry, soreEntry);
    saveLocalData();
    enqueueSync("upsertSchedule", { day, pagi: pagiEntry, sore: soreEntry });

    closeDialog("dialog-schedule");
    renderSchedule();
    renderTodayDuty();
    showToast(`Jadwal piket hari ${L.getDayName(day)} diperbarui.`);
  }

  function openMemberModal(memberId) {
    const err = document.getElementById("member-name-error");
    const nameInput = document.getElementById("member-name");
    err.hidden = true;
    nameInput.removeAttribute("aria-invalid");

    if (memberId) {
      const m = state.members.find((x) => x.id === memberId);
      if (!m) return;
      document.getElementById("dialog-member-title").textContent = "Edit Anggota KWT";
      document.getElementById("member-edit-id").value = m.id;
      nameInput.value = m.nama;
      document.getElementById("member-rt").value = m.rt || "RT 01";
      document.getElementById("member-hp").value = m.hp || "";
      document.getElementById("member-active").checked = m.aktif !== false;
    } else {
      document.getElementById("dialog-member-title").textContent = "Tambah Anggota KWT";
      document.getElementById("member-edit-id").value = "";
      nameInput.value = "";
      document.getElementById("member-rt").value = "RT 01";
      document.getElementById("member-hp").value = "";
      document.getElementById("member-active").checked = true;
    }
    openDialog("dialog-member");
  }

  function handleMemberSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("member-edit-id").value;
    const nameInput = document.getElementById("member-name");
    const err = document.getElementById("member-name-error");
    const nama = nameInput.value.trim();

    if (!nama) {
      err.textContent = "Nama lengkap anggota wajib diisi.";
      err.hidden = false;
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      return;
    }

    const payload = {
      id: editId || `A-${Date.now()}`,
      nama,
      rt: document.getElementById("member-rt").value,
      hp: document.getElementById("member-hp").value.trim(),
      aktif: document.getElementById("member-active").checked,
    };

    if (editId) {
      const idx = state.members.findIndex((m) => m.id === editId);
      if (idx !== -1) state.members[idx] = payload;
    } else {
      state.members.push(payload);
    }

    saveLocalData();
    enqueueSync("upsertMember", payload);
    closeDialog("dialog-member");
    populateMemberSelect(payload.id);
    renderMembers();
    renderSchedule();
    renderTodayDuty();
    showToast(`Data anggota ${payload.nama} tersimpan.`);
  }

  function openPlotModal(plotId) {
    const err = document.getElementById("plot-name-error");
    const nameInput = document.getElementById("plot-name");
    err.hidden = true;
    nameInput.removeAttribute("aria-invalid");

    if (plotId) {
      const p = state.plots.find((x) => x.id === plotId);
      if (!p) return;
      document.getElementById("dialog-plot-title").textContent = "Edit Bedeng / Blok";
      document.getElementById("plot-edit-id").value = p.id;
      nameInput.value = p.nama;
      document.getElementById("plot-crop").value = p.tanaman || "";
      document.getElementById("plot-active").checked = p.aktif !== false;
    } else {
      document.getElementById("dialog-plot-title").textContent = "Tambah Bedeng / Blok";
      document.getElementById("plot-edit-id").value = "";
      nameInput.value = "";
      document.getElementById("plot-crop").value = "";
      document.getElementById("plot-active").checked = true;
    }
    openDialog("dialog-plot");
  }

  function handlePlotSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("plot-edit-id").value;
    const nameInput = document.getElementById("plot-name");
    const err = document.getElementById("plot-name-error");
    const nama = nameInput.value.trim();

    if (!nama) {
      err.textContent = "Nama bedeng atau blok wajib diisi.";
      err.hidden = false;
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      return;
    }

    const payload = {
      id: editId || `B-${Date.now()}`,
      nama,
      tanaman: document.getElementById("plot-crop").value.trim(),
      aktif: document.getElementById("plot-active").checked,
    };

    if (editId) {
      const idx = state.plots.findIndex((p) => p.id === editId);
      if (idx !== -1) state.plots[idx] = payload;
    } else {
      state.plots.push(payload);
    }

    saveLocalData();
    enqueueSync("upsertPlot", payload);
    closeDialog("dialog-plot");
    renderPlotTiles();
    populatePlotFilter();
    renderPlots();
    renderSchedule();
    renderTodayDuty();
    showToast(`Data ${payload.nama} tersimpan.`);
  }

  function renderAll() {
    populateMemberSelect();
    renderPlotTiles();
    renderTodayDuty();
    renderRecentLogs();
    renderSchedule();
    renderMembers();
    renderPlots();
    renderRecap();
    updateSyncStatus();
  }

  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("btn-jump-catat").addEventListener("click", () => {
      document.getElementById("card-catat").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    document.getElementById("today-duty-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-prefill-shift]");
      if (btn) prefillShiftForm(btn.dataset.prefillShift);
    });

    document.getElementById("shift-pagi").addEventListener("click", () => setShift("PAGI"));
    document.getElementById("shift-sore").addEventListener("click", () => setShift("SORE"));
    document.getElementById("log-time").addEventListener("change", (e) => {
      if (e.target.value) setShift(L.inferShiftFromTime(e.target.value));
    });

    document.getElementById("btn-select-all-plots").addEventListener("click", () => {
      const boxes = Array.from(document.querySelectorAll("#log-plots input[type='checkbox']"));
      const allChecked = boxes.length > 0 && boxes.every((cb) => cb.checked);
      boxes.forEach((cb) => {
        cb.checked = !allChecked;
      });
    });

    document.querySelectorAll("[data-set-duration]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("log-duration").value = btn.dataset.setDuration;
      });
    });
    document.querySelectorAll("[data-set-volume]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("log-volume").value = btn.dataset.setVolume;
      });
    });

    document.getElementById("form-log").addEventListener("submit", handleLogSubmit);
    document.getElementById("btn-quick-member").addEventListener("click", () => openMemberModal(null));
    document.getElementById("btn-add-member").addEventListener("click", () => openMemberModal(null));
    document.getElementById("form-member").addEventListener("submit", handleMemberSubmit);

    document.getElementById("btn-add-plot").addEventListener("click", () => openPlotModal(null));
    document.getElementById("form-plot").addEventListener("submit", handlePlotSubmit);

    document.getElementById("form-schedule").addEventListener("submit", handleScheduleSubmit);

    document.getElementById("recent-logs-container").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-delete-log]");
      if (!btn) return;
      const logId = btn.dataset.deleteLog;
      openConfirm("Hapus Catatan Penyiraman", "Catatan ini akan dihapus dari riwayat log kebun. Lanjutkan?", () => {
        state.logs = state.logs.filter((l) => l.id !== logId);
        saveLocalData();
        enqueueSync("deleteLog", { id: logId });
        renderTodayDuty();
        renderRecentLogs();
        showToast("Catatan penyiraman dihapus.");
      });
    });

    document.getElementById("schedule-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit-day]");
      if (btn) openScheduleModal(btn.dataset.editDay);
    });

    document.getElementById("member-list-container").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit-member]");
      if (btn) openMemberModal(btn.dataset.editMember);
    });

    document.getElementById("plot-list-container").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit-plot]");
      if (btn) openPlotModal(btn.dataset.editPlot);
    });

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => closeDialog(btn.dataset.closeDialog));
    });
    document.getElementById("btn-confirm-yes").addEventListener("click", () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeDialog("dialog-confirm");
      if (typeof cb === "function") cb();
    });

    // Print buttons
    document.getElementById("btn-print-schedule").addEventListener("click", () => {
      document.getElementById("print-meta").textContent = "Jadwal Piket Penyiraman Mingguan";
      window.print();
    });
    document.getElementById("btn-print-report").addEventListener("click", () => {
      renderRecap();
      window.print();
    });

    // Recap filters
    document.getElementById("recap-month").addEventListener("change", (e) => {
      state.recapMonth = e.target.value || "ALL";
      renderRecap();
    });
    document.getElementById("btn-recap-all").addEventListener("click", () => {
      state.recapMonth = "ALL";
      renderRecap();
    });
    document.getElementById("recap-status").addEventListener("change", (e) => {
      state.recapStatus = e.target.value;
      renderRecap();
    });
    document.getElementById("recap-plot").addEventListener("change", (e) => {
      state.recapPlot = e.target.value;
      renderRecap();
    });

    // CSV exports
    document.getElementById("btn-export-logs").addEventListener("click", () => {
      const recap = L.computeWaterRecap({
        logs: state.logs,
        plots: state.plots,
        yearMonth: state.recapMonth,
        statusFilter: state.recapStatus,
        plotFilter: state.recapPlot,
      });
      const csv = L.toCsv(
        ["ID", "Tanggal", "Jam", "Sesi", "Petugas", "Bedeng", "Kondisi Air", "Durasi (menit)", "Estimasi Air (liter)", "Catatan"],
        recap.filteredLogs.map((l) => [
          l.id,
          l.tanggal,
          l.waktu,
          l.shift,
          l.petugasNama,
          (l.bedengNamaList || []).join("; "),
          L.WATER_STATUS[l.statusAir] || l.statusAir,
          l.durasiMenit,
          l.estimasiLiter,
          l.catatan || "",
        ])
      );
      downloadFile(`log-air-kwt-${state.recapMonth}.csv`, csv, "text/csv;charset=utf-8");
      showToast("CSV Log Air berhasil diunduh.");
    });

    document.getElementById("btn-export-schedule").addEventListener("click", () => {
      const memberMap = new Map(state.members.map((m) => [m.id, m.nama]));
      const plotMap = new Map(state.plots.map((p) => [p.id, p.nama]));
      const rows = [];
      L.DAYS.forEach((d) => {
        ["PAGI", "SORE"].forEach((shift) => {
          const slot = state.schedule.find((s) => Number(s.day) === d.day && s.shift === shift) || { memberIds: [], plotIds: [], catatan: "" };
          rows.push([
            d.nama,
            shift,
            (slot.memberIds || []).map((id) => memberMap.get(id)).filter(Boolean).join("; "),
            (slot.plotIds || []).map((id) => plotMap.get(id)).filter(Boolean).join("; "),
            slot.catatan || "",
          ]);
        });
      });
      const csv = L.toCsv(["Hari", "Sesi", "Petugas", "Bedeng", "Catatan"], rows);
      downloadFile(`jadwal-piket-kwt-${getToday()}.csv`, csv, "text/csv;charset=utf-8");
      showToast("CSV Jadwal Piket berhasil diunduh.");
    });

    // Settings & sync
    document.getElementById("form-settings").addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.appsScriptUrl = document.getElementById("settings-url").value.trim();
      state.settings.secretToken = document.getElementById("settings-token").value.trim();
      saveSettings();
      showToast(
        getEffectiveUrl()
          ? "Pengaturan Google Sheets tersimpan."
          : "URL dikosongkan. Aplikasi berjalan dalam mode lokal."
      );
    });
    document.getElementById("btn-sync-now").addEventListener("click", pullFromSheets);
    document.getElementById("btn-header-sync").addEventListener("click", pullFromSheets);
    document.getElementById("btn-push-all").addEventListener("click", () => {
      if (!getEffectiveUrl()) {
        showToast("Simpan URL Web App Google Apps Script terlebih dahulu.", true);
        return;
      }
      openConfirm(
        "Unggah Semua Data Lokal",
        "Seluruh tab Google Sheets akan disamakan dengan data di perangkat ini. Lanjutkan?",
        async () => {
          state.isSyncing = true;
          updateSyncStatus();
          try {
            await postToSheets("replaceAll", {
              members: state.members,
              plots: state.plots,
              schedule: state.schedule,
              logs: state.logs,
            });
            state.queue = [];
            saveQueue();
            showToast("Seluruh data lokal berhasil diunggah ke Google Sheets.");
          } catch (err) {
            showToast(`Gagal mengunggah: ${err.message}`, true);
          } finally {
            state.isSyncing = false;
            updateSyncStatus();
          }
        }
      );
    });

    document.getElementById("btn-backup-json").addEventListener("click", () => {
      const payload = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          kwt: CFG.namaKwt,
          desa: CFG.desa,
          members: state.members,
          plots: state.plots,
          schedule: state.schedule,
          logs: state.logs,
        },
        null,
        2
      );
      downloadFile(`backup-log-air-kwt-${getToday()}.json`, payload, "application/json");
      showToast("File cadangan JSON berhasil diunduh.");
    });

    document.getElementById("btn-reset-seed").addEventListener("click", () => {
      openConfirm(
        "Muat Ulang Data Contoh",
        "Data lokal saat ini akan diganti dengan data contoh KWT Desa Sindangjawa. Pastikan sudah ekspor CSV/JSON bila ada data asli.",
        () => {
          const seed = L.createSeedData();
          state.members = seed.members;
          state.plots = seed.plots;
          state.schedule = seed.schedule;
          state.logs = seed.logs;
          state.queue = [];
          saveLocalData();
          saveQueue();
          renderAll();
          showToast("Data contoh berhasil dimuat ulang.");
        }
      );
    });
  }

  function init() {
    document.getElementById("header-title").textContent = CFG.namaKwt;
    document.getElementById("header-sub").textContent = `Kebun KWT · ${CFG.desa}`;
    document.getElementById("print-kwt-title").textContent = `${CFG.namaKwt.toUpperCase()} — ${CFG.desa.toUpperCase()}`;
    document.getElementById("print-kwt-sub").textContent = CFG.kecamatan;
    document.getElementById("print-date-place").textContent = `Sindangjawa, ${formatDateId(getToday())}`;

    loadLocalData();

    const nowTime = getNowTime();
    document.getElementById("log-date").value = getToday();
    document.getElementById("log-time").value = nowTime;
    setShift(L.inferShiftFromTime(nowTime));
    document.getElementById("settings-url").value = state.settings.appsScriptUrl || CFG.appsScriptUrl || "";
    document.getElementById("settings-token").value = state.settings.secretToken || CFG.secretToken || "";

    bindEvents();
    renderAll();

    if (getEffectiveUrl()) {
      flushSyncQueue();
    }
  }

  init();
})();
