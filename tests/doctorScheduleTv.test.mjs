import test from "node:test";
import assert from "node:assert/strict";
import { emptySchedule } from "../src/lib/doctorSchedule.js";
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
