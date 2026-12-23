const assert = require("node:assert/strict");
const {
  getIsoWeekday,
  getDayName,
  parsePositiveInt,
  parseNonNegativeInt,
  inferShiftFromTime,
  formatDuration,
  buildWateringLog,
  resolveTodayDuty,
  computeWaterRecap,
  toCsv,
  createSeedData,
} = require("../logic.js");

// 1. Weekday & numeric parsers
assert.equal(getIsoWeekday("2026-12-23"), 3);
assert.equal(getDayName(3), "Rabu");
assert.equal(getIsoWeekday("2026-12-27"), 7);
assert.equal(getDayName(7), "Minggu");
assert.equal(inferShiftFromTime("06:30"), "PAGI");
assert.equal(inferShiftFromTime("16:00"), "SORE");
assert.equal(parsePositiveInt("30 menit", 720), 30);
assert.equal(parsePositiveInt("0", 720), null);
assert.equal(parsePositiveInt("800", 720), null);
assert.equal(parseNonNegativeInt("", 50000), 0);
assert.equal(parseNonNegativeInt("150", 50000), 150);
assert.equal(parseNonNegativeInt("60000", 50000), null);
assert.equal(formatDuration(45), "45 menit");
assert.equal(formatDuration(90), "1 jam 30 mnt");

// 2. buildWateringLog validation & snapshot immutability
const members = [{ id: "A-1", nama: "Ibu Maryam", rt: "RT 01", aktif: true }];
const plots = [{ id: "B-1", nama: "Bedeng A", tanaman: "Cabai", aktif: true }];

const bad = buildWateringLog({
  tanggal: "2026-12-23",
  waktu: "06:30",
  member: null,
  selectedPlots: [],
  statusAir: "BAD",
  durasiMenit: "0",
  estimasiLiter: "abc",
});
assert.equal(bad.ok, false);
assert.ok(bad.errors.length >= 4);

const good = buildWateringLog({
  id: "LOG-1",
  tanggal: "2026-12-23",
  waktu: "06:30",
  shift: "PAGI",
  member: members[0],
  selectedPlots: plots,
  statusAir: "LANCAR",
  durasiMenit: "25",
  estimasiLiter: "120",
  catatan: "Toren penuh",
  createdAt: "2026-12-23T06:30:00Z",
});
assert.equal(good.ok, true);
assert.equal(good.log.petugasNama, "Ibu Maryam");
assert.deepEqual(good.log.bedengNamaList, ["Bedeng A"]);

// Mutating master names afterward must NOT affect existing log snapshot
members[0].nama = "Nama Berubah";
plots[0].nama = "Bedeng Berubah";
assert.equal(good.log.petugasNama, "Ibu Maryam");
assert.deepEqual(good.log.bedengNamaList, ["Bedeng A"]);

// 3. resolveTodayDuty status flip
const schedule = [
  { day: 3, shift: "PAGI", memberIds: ["A-1"], plotIds: ["B-1"], catatan: "Cek kran" },
  { day: 3, shift: "SORE", memberIds: ["A-1"], plotIds: ["B-1"], catatan: "" },
];
const beforeDuty = resolveTodayDuty({ isoDate: "2026-12-23", schedule, members, plots, logs: [] });
assert.equal(beforeDuty.namaHari, "Rabu");
assert.equal(beforeDuty.pagi.isDone, false);
assert.equal(beforeDuty.sore.isDone, false);

const afterDuty = resolveTodayDuty({ isoDate: "2026-12-23", schedule, members, plots, logs: [good.log] });
assert.equal(afterDuty.pagi.isDone, true);
assert.equal(afterDuty.sore.isDone, false);
assert.equal(afterDuty.latestWaterStatus, "LANCAR");

// 4. Seed data & recap sums
const seed = createSeedData(new Date(2026, 11, 23));
assert.equal(seed.members.length, 7);
assert.equal(seed.plots.length, 5);
assert.equal(seed.schedule.length, 14);
assert.equal(seed.logs.length, 10);

const recap = computeWaterRecap({ logs: seed.logs, plots: seed.plots, yearMonth: "ALL" });
assert.equal(recap.totalSesi, 10);
assert.equal(recap.counts.LANCAR + recap.counts.TERBATAS + recap.counts.KERING, 10);
const sumPct = recap.percentages.LANCAR + recap.percentages.TERBATAS + recap.percentages.KERING;
assert.ok(sumPct >= 99.5 && sumPct <= 100.5, `Expected ~100%, got ${sumPct}`);
assert.ok(recap.totalDurasiMenit > 0);
assert.ok(recap.totalEstimasiLiter > 0);
assert.ok(recap.perPlot[0].lastWateredDate.length === 10);

// 5. CSV export BOM + formula injection guard
const csv = toCsv(["Petugas", "Catatan"], [["=SUM(A1)", 'Air, "lancar"']]);
assert.ok(csv.startsWith("\uFEFF"));
assert.ok(csv.includes("'=SUM(A1)"));
assert.ok(csv.includes('"Air, ""lancar"""'));

console.log("ALL KWT TESTS PASSED (5/5 groups)");
