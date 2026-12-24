import test from "node:test";
import assert from "node:assert/strict";
import { buildCommandCenter, imagingKind, maskHn, toMs } from "../src/lib/commandCenter/model.js";

// ข้อมูลปลอมทั้งหมด เวลาอ้างอิง 14:00
const NOW = Date.UTC(2026, 0, 10, 14, 0);
const ago = (minutes) => new Date(NOW - minutes * 60_000);

const WARDS = [
  { code: "02", name: "อช.2", short: "อช.2", specialty: "01", beds: 50, used: 50 },
  { code: "14", name: "อ.3", short: "อ.3", specialty: "02", beds: 35, used: 20 },
];

// p: { visit, close, lab... } ต่อหนึ่งผู้ป่วย
function facts(patients) {
  const f = { now: new Date(NOW), visits: [], clinics: [], diagnoses: [], labOrders: [], lis: [], results: [], imaging: [], wards: WARDS };
  patients.forEach((p, i) => {
    const id = `v${i}`;
    const reg = ago(p.reg ?? 60);
    f.visits.push({ id, vn: String(i), hn: String(9000000 + i), reg, sex: "1", birth: ago(60 * 24 * 365.25 * 40 + 60), ...p.visit });
    f.clinics.push({ id, suffix: 1, clinic: p.clinic || "0410", reg, doctorIn: null, diagOut: p.closedAgo === undefined ? null : ago(p.closedAgo), closeType: p.close || null });
    for (const key of ["diagnoses", "labOrders", "lis", "results", "imaging"]) for (const row of p[key] || []) f[key].push({ id, ...row });
  });
  return f;
}
const build = (...patients) => buildCommandCenter(facts(patients));

test("นับเฉพาะผู้ป่วยที่ยังอยู่ ER", () => {
  const d = build(
    {},
    { close: "13", closedAgo: 10 }, // กลับบ้าน
    { close: "143", closedAgo: 10 }, // ฝากสังเกตอาการ ยังอยู่
    { close: "99", closedAgo: 10 }, // ยกเลิก
    { visit: { visitOut: ago(5) } },
    { visit: { wdOut: ago(5), wdType: "2" } },
    { visit: { wdOut: ago(5), wdType: "8" } }, // ส่ง EDOU ยังอยู่
    { reg: 25 * 60 }, // visit ค้างที่ไม่ถูกปิด
  );
  assert.equal(d.kpi.census, 3);
  assert.equal(d.sla.observe.count, 2);
  assert.equal(d.kpi.flowOut, 3);
});

test("admit แล้วยังนับจนกว่าหอจะรับ และนับรอเตียงอายุรกรรมแยก", () => {
  const d = build(
    { reg: 400, visit: { admAt: ago(300), admWard: "02" }, close: "A02", closedAgo: 280 },
    { reg: 400, visit: { admAt: ago(300), admWard: "02", ackAt: ago(100) } },
    { reg: 200, visit: { admAt: ago(30), admWard: "14" } },
    { reg: 200, visit: { bbAt: ago(50), bbWard: "02", bbOpen: 1, visitOut: ago(5) } },
  );
  assert.equal(d.kpi.census, 3);
  assert.equal(d.kpi.bedWaiting, 3);
  assert.equal(d.kpi.medBlock, 2);
  assert.deepEqual(d.wards[0], { ward: "อช.2", used: 50, beds: 50, waiting: 2, late: 1, longest: 300 });
});

test("Lab: Troponin ที่รอ, ผลครบแล้วรอตัดสินใจ, ใบที่ไม่มีผล, ค่าวิกฤต", () => {
  const d = build(
    { reg: 120, labOrders: [{ req: 1, at: ago(55), code: "C048" }], lis: [{ lis: "a", checkin: ago(50), approved: null }] },
    {
      reg: 200, labOrders: [{ req: 2, at: ago(100), code: "C048" }], lis: [{ lis: "b", checkin: ago(90), approved: ago(30) }],
      results: [{ lis: "b", item: 11508, value: 5 }, { lis: "b", item: 4323, value: 6.2 }],
    },
    { reg: 500, lis: [{ lis: "c", checkin: ago(480), approved: null }, { lis: "d", checkin: ago(480), approved: ago(400) }] },
  );
  const [critical] = d.patients;
  assert.deepEqual(critical.critical, [{ label: "K+", value: "6.2", direction: "high" }]);
  assert.equal(critical.next.minutes, 30);
  assert.equal(d.sla.troponin.median, 70);
  assert.deepEqual([d.sla.troponin.waiting, d.sla.troponin.late, d.sla.troponin.longest], [1, 1, 55]);
  assert.equal(d.sla.decision.late, 2);
  assert.equal(d.patients.find((p) => p.key === "v2").lab.noResult, 1);
});

test("ภาพถ่าย: CT ต้องมีรายงานผล ฟิล์มธรรมดาจบเมื่อถ่ายแล้ว", () => {
  const d = build({
    imaging: [
      { exam: "CT Brain without contrast study (44101)", orderedAt: ago(50), imageAt: ago(40), resultAt: null },
      { exam: "CHEST (41003) (1 Exp.)", orderedAt: ago(50), imageAt: ago(45), resultAt: null },
    ],
  });
  assert.equal(d.patients[0].next.cause, "รออ่านผล CT Brain");
  assert.equal(d.sla.ctBrain.late, 1);
  assert.equal(d.patients[0].imaging.find((i) => i.kind === "CXR").pending, false);
  assert.equal(imagingKind("Using non-ionic contrast media (50 ml.)"), null);
  assert.equal(imagingKind("CT Whole abdomen (44503)"), "CT ช่องท้อง");
});

test("ระดับ FCP ตามจำนวนผู้ป่วย", () => {
  const many = (n) => build(...Array.from({ length: n }, () => ({}))).level;
  assert.deepEqual([27, 28, 32, 33].map(many), ["green", "yellow", "yellow", "red"]);
});

test("ไม่ส่งรหัสโรคอ่อนไหวและ HN เต็มออกไป", () => {
  const d = build({ diagnoses: [
    { code: "B24", name: "hidden", type: 1, suffix: 1, sub: 1, at: ago(5) },
    { code: "R074", name: "Chest pain", type: 4, suffix: 1, sub: 2, at: ago(5) },
  ] });
  assert.equal(d.patients[0].dx, "Chest pain");
  assert.ok(!JSON.stringify(d).includes("9000000"));
  assert.equal(maskHn("1234567"), "•••4567");
});

test("แปลงปี พ.ศ.", () => {
  assert.equal(toMs(new Date(Date.UTC(2569, 11, 24))), Date.UTC(2026, 11, 24));
});
