import test from "node:test";
import assert from "node:assert/strict";
import { emptySchedule, normalizeSchedule } from "../src/lib/doctorSchedule.js";
import { renderTvPage } from "../src/lib/doctorScheduleTv.js";

const now = new Date("2026-12-25T03:05:00Z");
const page = (edit = () => {}, options = {}) => {
  const schedule = emptySchedule();
  edit(schedule);
  return renderTvPage({ date: "2026-12-25", schedule, updatedAt: null }, { now, ...options });
};

test("แสดงวันที่ไทย เวลาไทย และชื่อ โดย escape HTML", () => {
  const html = page((s) => { s.specialties.MED = "พ.ทดสอบ, <img src=x>"; s.note = "<script>"; });
  assert.match(html, /วันที่ 25 ธันวาคม 2569/);
  assert.match(html, /อัปเดต 10:05 น\./);
  assert.match(html, /พ\.ทดสอบ,/);
  assert.ok(!html.includes("<img") && !html.includes("pre-wrap\"><script>"));
  assert.equal(html.match(/<script>/g).length, 1);
});

test("หมุน 90 เป็นค่าเริ่มต้น และค่าที่ไม่รู้จักใช้ 90", () => {
  assert.match(page(), /[^-]transform:rotate\(90deg\)/);
  assert.match(page(undefined, { rotate: NaN }), /rotate\(90deg\)/);
  assert.match(page(undefined, { rotate: 270 }), /rotate\(-90deg\)/);
  assert.ok(!page(undefined, { rotate: 0 }).includes("rotate("));
});

test("ยังไม่กรอกเวร และอ่านฐานไม่ได้ มีข้อความบอก", () => {
  assert.match(renderTvPage({ date: "2026-12-25", schedule: null }, { now }), /ยังไม่ได้กรอกตารางเวร/);
  assert.match(renderTvPage(null, { now }), /โหลดตารางเวรไม่ได้/);
});

test("สคริปต์ที่ส่งไปทีวีเป็น ES5 และไม่มี CSS สมัยใหม่", () => {
  const html = page();
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.doesNotMatch(script, /=>|`|\b(let|const|fetch|Promise|class)\b|\?\./);
  assert.doesNotMatch(html, /flex|grid|var\(--|color-mix|clamp\(/);
  new Function(script);
});

test("SUR แยกสาย A/B และ SUR เดิมแสดงเฉพาะวันที่มีข้อมูลค้าง", () => {
  const html = page((s) => { s.specialties.SUR_A = "พ.เอ"; s.specialties.SUR_B = "พ.บี"; });
  assert.match(html, /SUR สาย A[\s\S]*พ\.เอ[\s\S]*SUR สาย B[\s\S]*พ\.บี/);
  assert.ok(!html.includes("SUR (เดิม)"));
  const old = normalizeSchedule({ specialties: { SUR: "พ.เก่า" }, side: { consultStemi: { inHours: "พ.หนึ่ง", afterHours: "พ.สอง" } } });
  const oldHtml = renderTvPage({ date: "2026-12-24", schedule: old }, { now });
  assert.match(oldHtml, /SUR \(เดิม\)[\s\S]*พ\.เก่า/);
  assert.match(oldHtml, /Consult Cardio[\s\S]*STEMI[\s\S]*พ\.หนึ่ง[\s\S]*อื่นๆ[\s\S]*พ\.สอง/);
});

test("เวรตรวจการพยาบาลมี เช้า บ่าย ดึก อย่างละ 2 สาย", () => {
  const html = page((s) => { Object.assign(s.side.nurseInspection, { morning1: "หนึ่ง", morning2: "สอง", night2: "หก" }); });
  const box = html.slice(html.indexOf("เวรตรวจการพยาบาล"));
  assert.deepEqual([...box.matchAll(/rowspan="2"[^>]*>([^<]+)</g)].map((m) => m[1]), ["เช้า", "บ่าย", "ดึก"]);
  assert.equal(box.match(/>สาย 1</g).length, 3);
  assert.equal(box.match(/>สาย 2</g).length, 3);
  assert.match(box, /เช้า<[\s\S]*สาย 1<[\s\S]*หนึ่ง[\s\S]*สาย 2<[\s\S]*สอง[\s\S]*บ่าย<[\s\S]*ดึก<[\s\S]*สาย 2<[\s\S]*หก/);
});

test("Vascular อยู่ถัดจาก CVT", () => {
  const html = page((s) => { s.specialties.VASCULAR = "พ.หลอดเลือด"; });
  assert.match(html, />CVT<\/th><td[^>]*>-<\/td><\/tr><tr><th[^>]*>Vascular<\/th><td[^>]*><span class="n">พ\.หลอดเลือด/);
});
