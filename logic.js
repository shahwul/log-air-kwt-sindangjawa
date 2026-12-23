/**
 * Logika murni untuk Log Digital Air & Penjadwalan Penyiraman KWT — Desa Sindangjawa.
 * Berjalan di browser (window.LogAirLogic) dan Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.LogAirLogic = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DAYS = [
    { day: 1, nama: "Senin" },
    { day: 2, nama: "Selasa" },
    { day: 3, nama: "Rabu" },
    { day: 4, nama: "Kamis" },
    { day: 5, nama: "Jumat" },
    { day: 6, nama: "Sabtu" },
    { day: 7, nama: "Minggu" },
  ];

  const WATER_STATUS = {
    LANCAR: "Lancar",
    TERBATAS: "Terbatas",
    KERING: "Kering",
  };

  function round1(n) {
    return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
  }

  function validateDate(tanggal) {
    return typeof tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tanggal.trim());
  }

  function validateTime(waktu) {
    return typeof waktu === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(waktu.trim());
  }

  function getIsoWeekday(isoDate) {
    if (!validateDate(isoDate)) return 1;
    const [y, m, d] = isoDate.trim().split("-").map(Number);
    const jsDay = new Date(y, m - 1, d).getDay();
    return jsDay === 0 ? 7 : jsDay;
  }

  function getDayName(dayNumber) {
    const found = DAYS.find((d) => d.day === Number(dayNumber));
    return found ? found.nama : "Senin";
  }

  function parsePositiveInt(raw, max = 100000) {
    if (raw === null || raw === undefined) return null;
    const cleaned = String(raw).trim().replace(/[^\d]/g, "");
    if (!cleaned) return null;
    const value = Number(cleaned);
    if (!Number.isSafeInteger(value) || value <= 0 || value > max) return null;
    return value;
  }

  function parseNonNegativeInt(raw, max = 100000) {
    if (raw === null || raw === undefined) return 0;
    const trimmed = String(raw).trim();
    if (!trimmed) return 0;
    const cleaned = trimmed.replace(/[^\d]/g, "");
    if (!cleaned) return null;
    const value = Number(cleaned);
    if (!Number.isSafeInteger(value) || value < 0 || value > max) return null;
    return value;
  }

  function inferShiftFromTime(hhmm) {
    if (!validateTime(hhmm)) return "PAGI";
    const hour = Number(hhmm.trim().slice(0, 2));
    return hour < 12 ? "PAGI" : "SORE";
  }

  function formatNumberId(num) {
    const n = Math.round(Number(num) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function formatDuration(menit) {
    const m = Math.round(Number(menit) || 0);
    if (m < 60) return `${m} menit`;
    const jam = Math.floor(m / 60);
    const sisa = m % 60;
    return sisa > 0 ? `${jam} jam ${sisa} mnt` : `${jam} jam`;
  }

  function buildWateringLog({
    id,
    tanggal,
    waktu,
    shift,
    member,
    selectedPlots,
    statusAir,
    durasiMenit,
    estimasiLiter,
    catatan = "",
    createdAt,
  }) {
    const errors = [];
    if (!validateDate(tanggal)) {
      errors.push({ field: "log-date", message: "Tanggal penyiraman wajib diisi" });
    }
    if (!validateTime(waktu)) {
      errors.push({ field: "log-time", message: "Jam penyiraman harus berformat JJ:MM" });
    }
    if (!member || !member.id) {
      errors.push({ field: "log-member", message: "Pilih petugas penyiram terlebih dahulu" });
    }
    const plotsArr = Array.isArray(selectedPlots) ? selectedPlots.filter((p) => p && p.id) : [];
    if (plotsArr.length === 0) {
      errors.push({
        field: "log-plots",
        message: "Pilih minimal 1 bedeng atau petak tanaman yang disiram",
      });
    }
    const statusKey = String(statusAir || "").toUpperCase();
    if (!WATER_STATUS[statusKey]) {
      errors.push({
        field: "water-status-group",
        message: "Pilih kondisi ketersediaan air (Lancar, Terbatas, atau Kering)",
      });
    }
    const durasi = parsePositiveInt(durasiMenit, 720);
    if (durasi === null) {
      errors.push({
        field: "log-duration",
        message: "Durasi penyiraman harus angka antara 1 sampai 720 menit",
      });
    }
    const liter = parseNonNegativeInt(estimasiLiter, 50000);
    if (liter === null) {
      errors.push({
        field: "log-volume",
        message: "Estimasi air harus angka antara 0 sampai 50.000 liter",
      });
    }

    if (errors.length > 0) {
      return { ok: false, errors, log: null };
    }

    const finalShift = shift === "SORE" || shift === "PAGI" ? shift : inferShiftFromTime(waktu);

    // Snapshot nama petugas & bedeng agar perubahan master tidak merusak riwayat lama.
    return {
      ok: true,
      errors: [],
      log: {
        id: id || `LOG-${Date.now()}`,
        tanggal: tanggal.trim(),
        waktu: waktu.trim(),
        shift: finalShift,
        memberId: member.id,
        petugasNama: member.nama,
        plotIds: plotsArr.map((p) => p.id),
        bedengNamaList: plotsArr.map((p) => p.nama),
        statusAir: statusKey,
        durasiMenit: durasi,
        estimasiLiter: liter,
        catatan: String(catatan || "").trim(),
        createdAt: createdAt || new Date().toISOString(),
      },
    };
  }

  function sortLogsDesc(logs) {
    return [...(logs || [])].sort((a, b) => {
      const ka = `${a.tanggal || ""}T${a.waktu || "00:00"}`;
      const kb = `${b.tanggal || ""}T${b.waktu || "00:00"}`;
      if (ka !== kb) return kb.localeCompare(ka);
      return String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id));
    });
  }

  function resolveTodayDuty({ isoDate, schedule, members, plots, logs }) {
    const dayNumber = getIsoWeekday(isoDate);
    const namaHari = getDayName(dayNumber);
    const memberMap = new Map((members || []).map((m) => [m.id, m]));
    const plotMap = new Map((plots || []).map((p) => [p.id, p]));
    const dayLogs = (logs || []).filter((l) => l.tanggal === isoDate);

    function resolveShift(shiftKey) {
      const slot = (schedule || []).find(
        (s) => Number(s.day) === dayNumber && s.shift === shiftKey
      ) || { day: dayNumber, shift: shiftKey, memberIds: [], plotIds: [], catatan: "" };

      const assignedMembers = (slot.memberIds || [])
        .map((id) => memberMap.get(id))
        .filter(Boolean);
      const assignedPlots = (slot.plotIds || [])
        .map((id) => plotMap.get(id))
        .filter(Boolean);

      const completedLogs = dayLogs.filter((l) => {
        if (l.shift === shiftKey) return true;
        if (!slot.plotIds || slot.plotIds.length === 0) return false;
        const overlap = (l.plotIds || []).some((pid) => slot.plotIds.includes(pid));
        return overlap && l.shift === shiftKey;
      });

      return {
        shift: shiftKey,
        members: assignedMembers,
        plots: assignedPlots,
        catatan: slot.catatan || "",
        completedLogs,
        isDone: completedLogs.length > 0,
      };
    }

    const sortedAll = sortLogsDesc(logs);
    const latest = sortedAll[0] || null;

    return {
      isoDate,
      dayNumber,
      namaHari,
      pagi: resolveShift("PAGI"),
      sore: resolveShift("SORE"),
      latestWaterStatus: latest ? latest.statusAir : null,
      latestLog: latest,
    };
  }

  function computeWaterRecap({ logs, plots, yearMonth, statusFilter = "ALL", plotFilter = "ALL" }) {
    const isAllMonth = !yearMonth || yearMonth === "ALL";
    const filtered = sortLogsDesc(
      (logs || []).filter((log) => {
        const matchMonth = isAllMonth || String(log.tanggal || "").startsWith(yearMonth);
        const matchStatus = statusFilter === "ALL" || log.statusAir === statusFilter;
        const matchPlot =
          plotFilter === "ALL" || (Array.isArray(log.plotIds) && log.plotIds.includes(plotFilter));
        return matchMonth && matchStatus && matchPlot;
      })
    );

    const activeDays = new Set();
    let totalDurasiMenit = 0;
    let totalEstimasiLiter = 0;
    const counts = { LANCAR: 0, TERBATAS: 0, KERING: 0 };

    const plotAcc = new Map();
    for (const p of plots || []) {
      plotAcc.set(p.id, {
        plotId: p.id,
        nama: p.nama,
        tanaman: p.tanaman || "",
        sesiCount: 0,
        totalMenit: 0,
        totalLiter: 0,
        lastWateredDate: "",
      });
    }

    for (const log of filtered) {
      activeDays.add(log.tanggal);
      const dur = Number(log.durasiMenit) || 0;
      const vol = Number(log.estimasiLiter) || 0;
      totalDurasiMenit += dur;
      totalEstimasiLiter += vol;
      if (counts[log.statusAir] !== undefined) counts[log.statusAir] += 1;

      const ids = Array.isArray(log.plotIds) ? log.plotIds : [];
      const shareCount = ids.length || 1;
      ids.forEach((pid, idx) => {
        let entry = plotAcc.get(pid);
        if (!entry) {
          entry = {
            plotId: pid,
            nama: (log.bedengNamaList && log.bedengNamaList[idx]) || pid,
            tanaman: "",
            sesiCount: 0,
            totalMenit: 0,
            totalLiter: 0,
            lastWateredDate: "",
          };
          plotAcc.set(pid, entry);
        }
        entry.sesiCount += 1;
        entry.totalMenit = Math.round(entry.totalMenit + dur / shareCount);
        entry.totalLiter = Math.round(entry.totalLiter + vol / shareCount);
        if (!entry.lastWateredDate || log.tanggal > entry.lastWateredDate) {
          entry.lastWateredDate = log.tanggal;
        }
      });
    }

    const totalSesi = filtered.length;
    const pct = (c) => (totalSesi > 0 ? round1((c / totalSesi) * 100) : 0);

    return {
      totalSesi,
      activeDaysCount: activeDays.size,
      totalDurasiMenit,
      totalEstimasiLiter,
      counts,
      percentages: {
        LANCAR: pct(counts.LANCAR),
        TERBATAS: pct(counts.TERBATAS),
        KERING: pct(counts.KERING),
      },
      perPlot: Array.from(plotAcc.values()).sort((a, b) => b.sesiCount - a.sesiCount),
      filteredLogs: filtered,
    };
  }

  function escapeCsvCell(value) {
    let str = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function toCsv(headers, rows) {
    const headerLine = headers.map(escapeCsvCell).join(",");
    const bodyLines = (rows || []).map((row) => row.map(escapeCsvCell).join(","));
    return "\uFEFF" + [headerLine, ...bodyLines].join("\r\n");
  }

  function createSeedData(referenceDate) {
    const base = referenceDate ? new Date(referenceDate) : new Date();
    const toIsoOffset = (deltaDays) => {
      const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const d = String(dt.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    };

    const members = [
      { id: "A-01", nama: "Ibu Hj. Maryam", rt: "RT 01", hp: "081223410101", aktif: true },
      { id: "A-02", nama: "Ibu Kokom Komariah", rt: "RT 01", hp: "081223410102", aktif: true },
      { id: "A-03", nama: "Ibu Euis Kartini", rt: "RT 02", hp: "081223410201", aktif: true },
      { id: "A-04", nama: "Ibu Yayah Rokayah", rt: "RT 02", hp: "081223410202", aktif: true },
      { id: "A-05", nama: "Ibu Lilis Suryani", rt: "RT 03", hp: "081223410301", aktif: true },
      { id: "A-06", nama: "Ibu Neneng Hasanah", rt: "RT 03", hp: "081223410302", aktif: true },
      { id: "A-07", nama: "Ibu Wati Setiawati", rt: "RT 04", hp: "081223410401", aktif: true },
    ];

    const plots = [
      { id: "B-01", nama: "Bedeng A", tanaman: "Cabai rawit & tomat", aktif: true },
      { id: "B-02", nama: "Bedeng B", tanaman: "Kangkung & bayam", aktif: true },
      { id: "B-03", nama: "Bedeng C", tanaman: "Terong & kacang panjang", aktif: true },
      { id: "B-04", nama: "Rak Polybag", tanaman: "Pakcoy & seledri", aktif: true },
      { id: "B-05", nama: "Petak Toga", tanaman: "Jahe, kunyit & serai", aktif: true },
    ];

    const schedule = [
      { day: 1, shift: "PAGI", memberIds: ["A-01", "A-02"], plotIds: ["B-01", "B-02", "B-04"], catatan: "Cek kelembapan cabai" },
      { day: 1, shift: "SORE", memberIds: ["A-03"], plotIds: ["B-03", "B-05"], catatan: "" },
      { day: 2, shift: "PAGI", memberIds: ["A-03", "A-04"], plotIds: ["B-01", "B-02", "B-03"], catatan: "" },
      { day: 2, shift: "SORE", memberIds: ["A-05"], plotIds: ["B-04", "B-05"], catatan: "Siram polybag secukupnya" },
      { day: 3, shift: "PAGI", memberIds: ["A-05", "A-06"], plotIds: ["B-01", "B-02", "B-04"], catatan: "Periksa kran toren" },
      { day: 3, shift: "SORE", memberIds: ["A-07"], plotIds: ["B-03", "B-05"], catatan: "" },
      { day: 4, shift: "PAGI", memberIds: ["A-01", "A-07"], plotIds: ["B-01", "B-03", "B-04"], catatan: "" },
      { day: 4, shift: "SORE", memberIds: ["A-02"], plotIds: ["B-02", "B-05"], catatan: "" },
      { day: 5, shift: "PAGI", memberIds: ["A-02", "A-04"], plotIds: ["B-01", "B-02", "B-05"], catatan: "Jumat bersih kebun" },
      { day: 5, shift: "SORE", memberIds: ["A-06"], plotIds: ["B-03", "B-04"], catatan: "" },
      { day: 6, shift: "PAGI", memberIds: ["A-03", "A-06"], plotIds: ["B-01", "B-02", "B-03", "B-04"], catatan: "" },
      { day: 6, shift: "SORE", memberIds: ["A-01"], plotIds: ["B-05"], catatan: "" },
      { day: 7, shift: "PAGI", memberIds: ["A-04", "A-05"], plotIds: ["B-01", "B-02", "B-04"], catatan: "Kerja bakti ringan" },
      { day: 7, shift: "SORE", memberIds: ["A-07"], plotIds: ["B-03", "B-05"], catatan: "" },
    ];

    const mById = (id) => members.find((m) => m.id === id);
    const pByIds = (ids) => ids.map((id) => plots.find((p) => p.id === id)).filter(Boolean);

    const defs = [
      { id: "LOG-SEED-01", offset: -8, waktu: "06:30", shift: "PAGI", mid: "A-01", pids: ["B-01", "B-02"], statusAir: "LANCAR", dur: 25, vol: 120, cat: "Air toren penuh" },
      { id: "LOG-SEED-02", offset: -7, waktu: "16:15", shift: "SORE", mid: "A-03", pids: ["B-03", "B-05"], statusAir: "LANCAR", dur: 20, vol: 100, cat: "" },
      { id: "LOG-SEED-03", offset: -6, waktu: "06:45", shift: "PAGI", mid: "A-04", pids: ["B-01", "B-04"], statusAir: "TERBATAS", dur: 30, vol: 90, cat: "Aliran pompa agak kecil" },
      { id: "LOG-SEED-04", offset: -5, waktu: "16:05", shift: "SORE", mid: "A-05", pids: ["B-02", "B-04"], statusAir: "LANCAR", dur: 20, vol: 110, cat: "" },
      { id: "LOG-SEED-05", offset: -4, waktu: "06:20", shift: "PAGI", mid: "A-06", pids: ["B-01", "B-02", "B-03"], statusAir: "LANCAR", dur: 35, vol: 180, cat: "Pemupukan cair tipis" },
      { id: "LOG-SEED-06", offset: -3, waktu: "16:30", shift: "SORE", mid: "A-07", pids: ["B-05"], statusAir: "KERING", dur: 10, vol: 0, cat: "Toren kosong, perlu isi ulang sumur" },
      { id: "LOG-SEED-07", offset: -2, waktu: "06:40", shift: "PAGI", mid: "A-02", pids: ["B-01", "B-02", "B-04"], statusAir: "TERBATAS", dur: 25, vol: 80, cat: "Prioritas cabai dan pakcoy" },
      { id: "LOG-SEED-08", offset: -2, waktu: "16:20", shift: "SORE", mid: "A-06", pids: ["B-03", "B-05"], statusAir: "LANCAR", dur: 20, vol: 100, cat: "Pompa sudah normal kembali" },
      { id: "LOG-SEED-09", offset: -1, waktu: "06:35", shift: "PAGI", mid: "A-03", pids: ["B-01", "B-02", "B-03"], statusAir: "LANCAR", dur: 30, vol: 150, cat: "" },
      { id: "LOG-SEED-10", offset: 0, waktu: "06:30", shift: "PAGI", mid: "A-05", pids: ["B-01", "B-02", "B-04"], statusAir: "LANCAR", dur: 25, vol: 130, cat: "Selesai siram pagi" },
    ];

    const logs = defs.map(
      (d) =>
        buildWateringLog({
          id: d.id,
          tanggal: toIsoOffset(d.offset),
          waktu: d.waktu,
          shift: d.shift,
          member: mById(d.mid),
          selectedPlots: pByIds(d.pids),
          statusAir: d.statusAir,
          durasiMenit: d.dur,
          estimasiLiter: d.vol,
          catatan: d.cat,
          createdAt: `${toIsoOffset(d.offset)}T${d.waktu}:00.000Z`,
        }).log
    );

    return { members, plots, schedule, logs };
  }

  return {
    DAYS,
    WATER_STATUS,
    getIsoWeekday,
    getDayName,
    parsePositiveInt,
    parseNonNegativeInt,
    inferShiftFromTime,
    formatNumberId,
    formatDuration,
    buildWateringLog,
    sortLogsDesc,
    resolveTodayDuty,
    computeWaterRecap,
    escapeCsvCell,
    toCsv,
    createSeedData,
  };
});
