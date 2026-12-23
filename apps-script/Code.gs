/**
 * Backend Google Apps Script untuk Log Digital Air & Penjadwalan Penyiraman KWT
 * Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon.
 *
 * Cara pasang:
 * 1. Buka Google Sheets baru di akun Google resmi KWT/Desa.
 * 2. Klik Ekstensi (Extensions) > Apps Script.
 * 3. Hapus isi lama, tempel seluruh file ini, lalu klik Simpan.
 * 4. Klik Deploy > New deployment > Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin URL /exec lalu tempel di menu "Riwayat & Rekap > Database Google Sheets" atau di config.js.
 */

var SECRET_TOKEN = "";

var SHEET_LOGS = "Log_Penyiraman";
var SHEET_SCHEDULE = "Jadwal_Piket";
var SHEET_MEMBERS = "Anggota_KWT";
var SHEET_PLOTS = "Bedeng_Tanaman";

function ensureSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var logs = ss.getSheetByName(SHEET_LOGS);
  if (!logs) {
    logs = ss.insertSheet(SHEET_LOGS);
    logs.appendRow([
      "ID",
      "Tanggal",
      "Jam",
      "Sesi",
      "ID Petugas",
      "Nama Petugas",
      "ID Bedeng JSON",
      "Bedeng Disiram",
      "Kondisi Air",
      "Durasi (menit)",
      "Estimasi Air (liter)",
      "Catatan",
      "Dibuat Pada",
    ]);
    logs.setFrozenRows(1);
    logs.getRange("A1:M1").setFontWeight("bold");
  }

  var sched = ss.getSheetByName(SHEET_SCHEDULE);
  if (!sched) {
    sched = ss.insertSheet(SHEET_SCHEDULE);
    sched.appendRow(["Hari (1-7)", "Sesi", "ID Petugas JSON", "ID Bedeng JSON", "Catatan"]);
    sched.setFrozenRows(1);
    sched.getRange("A1:E1").setFontWeight("bold");
  }

  var members = ss.getSheetByName(SHEET_MEMBERS);
  if (!members) {
    members = ss.insertSheet(SHEET_MEMBERS);
    members.appendRow(["ID", "Nama Anggota", "RT", "No HP", "Aktif"]);
    members.setFrozenRows(1);
    members.getRange("A1:E1").setFontWeight("bold");
  }

  var plots = ss.getSheetByName(SHEET_PLOTS);
  if (!plots) {
    plots = ss.insertSheet(SHEET_PLOTS);
    plots.appendRow(["ID", "Nama Bedeng", "Jenis Tanaman", "Aktif"]);
    plots.setFrozenRows(1);
    plots.getRange("A1:D1").setFontWeight("bold");
  }

  return { logs: logs, sched: sched, members: members, plots: plots };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function checkToken_(token) {
  if (!SECRET_TOKEN) return true;
  return String(token || "") === String(SECRET_TOKEN);
}

function parseJsonSafe_(raw, fallback) {
  try {
    return raw ? JSON.parse(String(raw)) : fallback;
  } catch (e) {
    return fallback;
  }
}

function readAll_() {
  var s = ensureSheets_();

  var members = s.members.getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      return {
        id: String(r[0]),
        nama: String(r[1] || ""),
        rt: String(r[2] || ""),
        hp: String(r[3] || ""),
        aktif: String(r[4]).toUpperCase() !== "TIDAK" && r[4] !== false,
      };
    });

  var plots = s.plots.getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      return {
        id: String(r[0]),
        nama: String(r[1] || ""),
        tanaman: String(r[2] || ""),
        aktif: String(r[3]).toUpperCase() !== "TIDAK" && r[3] !== false,
      };
    });

  var schedule = s.sched.getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0] && r[1]; })
    .map(function (r) {
      return {
        day: Number(r[0]) || 1,
        shift: String(r[1] || "PAGI"),
        memberIds: parseJsonSafe_(r[2], []),
        plotIds: parseJsonSafe_(r[3], []),
        catatan: String(r[4] || ""),
      };
    });

  var logs = s.logs.getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      var tanggalVal = r[1];
      if (tanggalVal instanceof Date) {
        tanggalVal = Utilities.formatDate(tanggalVal, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      var waktuVal = r[2];
      if (waktuVal instanceof Date) {
        waktuVal = Utilities.formatDate(waktuVal, Session.getScriptTimeZone(), "HH:mm");
      }
      return {
        id: String(r[0]),
        tanggal: String(tanggalVal || ""),
        waktu: String(waktuVal || ""),
        shift: String(r[3] || "PAGI"),
        memberId: String(r[4] || ""),
        petugasNama: String(r[5] || ""),
        plotIds: parseJsonSafe_(r[6], []),
        bedengNamaList: String(r[7] || "").split("; ").filter(Boolean),
        statusAir: String(r[8] || "LANCAR"),
        durasiMenit: Number(r[9]) || 0,
        estimasiLiter: Number(r[10]) || 0,
        catatan: String(r[11] || ""),
        createdAt: String(r[12] || ""),
      };
    });

  return { ok: true, members: members, plots: plots, schedule: schedule, logs: logs };
}

function findRowById_(sheet, id) {
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(id)) return i + 1;
  }
  return -1;
}

function findScheduleRow_(sheet, day, shift) {
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (Number(values[i][0]) === Number(day) && String(values[i][1]) === String(shift)) {
      return i + 1;
    }
  }
  return -1;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!checkToken_(params.token)) {
      return jsonResponse_({ ok: false, error: "Token tidak valid." });
    }
    if (params.action === "loadAll") {
      return jsonResponse_(readAll_());
    }
    ensureSheets_();
    return jsonResponse_({ ok: true, message: "API Log Air KWT siap digunakan." });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!checkToken_(body.token)) {
      return jsonResponse_({ ok: false, error: "Token tidak valid." });
    }
    var action = body.action;
    var p = body.payload || {};
    var s = ensureSheets_();

    if (action === "addLog") {
      if (findRowById_(s.logs, p.id) < 0) {
        s.logs.appendRow([
          p.id,
          p.tanggal,
          p.waktu,
          p.shift,
          p.memberId,
          p.petugasNama,
          JSON.stringify(p.plotIds || []),
          (p.bedengNamaList || []).join("; "),
          p.statusAir,
          Number(p.durasiMenit) || 0,
          Number(p.estimasiLiter) || 0,
          p.catatan || "",
          p.createdAt || new Date().toISOString(),
        ]);
      }
      return jsonResponse_({ ok: true });
    }

    if (action === "deleteLog") {
      var delRow = findRowById_(s.logs, p.id);
      if (delRow > 0) s.logs.deleteRow(delRow);
      return jsonResponse_({ ok: true });
    }

    if (action === "upsertSchedule") {
      [p.pagi, p.sore].forEach(function (slot) {
        if (!slot) return;
        var row = findScheduleRow_(s.sched, slot.day, slot.shift);
        var vals = [slot.day, slot.shift, JSON.stringify(slot.memberIds || []), JSON.stringify(slot.plotIds || []), slot.catatan || ""];
        if (row > 0) s.sched.getRange(row, 1, 1, 5).setValues([vals]);
        else s.sched.appendRow(vals);
      });
      return jsonResponse_({ ok: true });
    }

    if (action === "upsertMember") {
      var mRow = findRowById_(s.members, p.id);
      var mVals = [p.id, p.nama, p.rt || "", p.hp || "", p.aktif === false ? "TIDAK" : "YA"];
      if (mRow > 0) s.members.getRange(mRow, 1, 1, 5).setValues([mVals]);
      else s.members.appendRow(mVals);
      return jsonResponse_({ ok: true });
    }

    if (action === "upsertPlot") {
      var pRow = findRowById_(s.plots, p.id);
      var pVals = [p.id, p.nama, p.tanaman || "", p.aktif === false ? "TIDAK" : "YA"];
      if (pRow > 0) s.plots.getRange(pRow, 1, 1, 4).setValues([pVals]);
      else s.plots.appendRow(pVals);
      return jsonResponse_({ ok: true });
    }

    if (action === "replaceAll") {
      [s.members, s.plots, s.sched, s.logs].forEach(function (sheet) {
        if (sheet.getLastRow() > 1) sheet.deleteRows(2, sheet.getLastRow() - 1);
      });
      (p.members || []).forEach(function (m) {
        s.members.appendRow([m.id, m.nama, m.rt || "", m.hp || "", m.aktif === false ? "TIDAK" : "YA"]);
      });
      (p.plots || []).forEach(function (b) {
        s.plots.appendRow([b.id, b.nama, b.tanaman || "", b.aktif === false ? "TIDAK" : "YA"]);
      });
      (p.schedule || []).forEach(function (sc) {
        s.sched.appendRow([sc.day, sc.shift, JSON.stringify(sc.memberIds || []), JSON.stringify(sc.plotIds || []), sc.catatan || ""]);
      });
      (p.logs || []).forEach(function (l) {
        s.logs.appendRow([
          l.id, l.tanggal, l.waktu, l.shift, l.memberId, l.petugasNama,
          JSON.stringify(l.plotIds || []), (l.bedengNamaList || []).join("; "),
          l.statusAir, Number(l.durasiMenit) || 0, Number(l.estimasiLiter) || 0,
          l.catatan || "", l.createdAt || new Date().toISOString(),
        ]);
      });
      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, error: "Aksi tidak dikenal: " + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
