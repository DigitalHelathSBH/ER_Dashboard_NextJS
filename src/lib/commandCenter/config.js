// เกณฑ์และรหัสที่ใช้ในหน้า /command-center ปรับตัวเลขที่ไฟล์นี้ที่เดียว (ใช้ได้ทั้งฝั่ง server และ client)

export const LIMITS = {
  capacity: 25, // จำนวนผู้ป่วย ER ที่รองรับได้
  censusYellow: 28,
  censusRed: 33,
  medBlockTarget: 6, // รอเตียงอายุรกรรม
  medBlockRed: 9,
  losMin: 240, // ค้าง ER เกิน 4 ชม.
  bedWaitMin: 240,
  labTatMin: 40, // Troponin ตั้งแต่สั่งถึงอนุมัติผล
  ctBrainMin: 45, // CT Brain ตั้งแต่สั่งถึงมีรายงานผล
  abdomenMin: 60, // US / CT ช่องท้อง
  decisionLagMin: 20, // ผล lab ครบแล้วยังไม่ตัดสินใจ
  observeCapMin: 240, // Time-cap ของ EDOU / Observe
};

// visit ที่ไม่ถูกปิดใน HIS จะค้างตลอดไป เกินเวลานี้ถือว่าไม่ได้อยู่ ER แล้ว (ตรวจย้อนหลังกับ WATCHDOG ธ.ค. 2569)
export const PRESENT_MAX_MIN = 24 * 60;

// ใบ LIS ราว 16% ไม่เคยถูกอนุมัติ (ไม่มีรายการผลเลย) เกินเวลานี้ไม่นับว่ากำลังรอผล แต่ยังแสดงว่าไม่มีผล
export const LAB_STALE_MIN = 240;

// VNPRES.CLOSEVISITTYPE (SYSCONFIG 20043)
export const CLOSE_CANCELLED = ["99", "0"];
export const CLOSE_OBSERVE = "143";
// ปิดแบบนี้แล้วผู้ป่วยยังอยู่ ER: ฝากสังเกตอาการ, ส่งคืน ER, ส่ง ER, Consult
export const CLOSE_STILL_HERE = ["143", "148", "33", "107", "22", "26"];
// WATCHDOGACIDT.CHECKOUTFROMERTYPE (SYSCONFIG 20192) ที่ยังไม่ออกจากพื้นที่ ER: ส่ง EDOU, ส่งกลับ ER
export const WATCHDOG_STILL_HERE = ["8", "10", "101"];
export const WATCHDOG_EDOU = "8";

export const SPECIALTY_MED = "01"; // Saraburi.dbo.nsWard.Specialty

// รหัสคลินิกหลักที่ 3 = แผนก (04xx ห้องฉุกเฉิน, 19xx Observe)
export const DEPARTMENTS = {
  1: "อายุรกรรม",
  2: "ศัลยกรรม",
  3: "สูติ-นรีเวช",
  4: "กุมารเวช",
  5: "กุมารเวช",
  6: "โสต ศอ นาสิก",
  7: "จักษุ",
  8: "ศัลยกรรมกระดูก",
  9: "อื่น ๆ",
};

// lab ที่บอกชื่อเมื่อยังรอผล: codes = SBHLabReqDtl.LabCode, items = RESPF.RESPK ของ LIS
export const NAMED_LABS = [
  { label: "Troponin", codes: ["C048"], items: [11508] },
  { label: "Lipase", codes: ["C023"], items: [11033] },
];

// ค่าวิกฤต: LIS ไม่ได้เก็บเกณฑ์ไว้ ตัวเลขนี้เป็นเกณฑ์ทั่วไป ต้องให้แพทย์ ER / ห้อง Lab ยืนยัน
export const CRITICAL_LABS = [
  { item: 4323, label: "K+", low: 2.5, high: 6.0, digits: 1 },
  { item: 4322, label: "Na+", low: 120, high: 160, digits: 0 },
  { item: 4304, label: "Glucose", low: 50, high: 500, digits: 0 },
  { item: 20788, label: "Lactate", high: 4.0, digits: 1 },
];

export const RESULT_ITEMS = [
  ...new Set([...NAMED_LABS.flatMap((l) => l.items), ...CRITICAL_LABS.map((l) => l.item)]),
];

// รหัสโรคที่บอกสถานะ HIV หรือโรคติดเชื้อที่อ่อนไหว ไม่ส่งออกไปหน้าจอ (ชุดเดียวกับ saraburi-agent-api-ssb)
export const HIDDEN_DX = /^(B|Z21|R75|Z20\.?6|Z71\.?7|Z11\.?4|O98\.?7)/i;
