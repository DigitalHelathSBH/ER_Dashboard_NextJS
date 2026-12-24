import {
  CLOSE_CANCELLED, CLOSE_OBSERVE, CLOSE_STILL_HERE, CRITICAL_LABS, DEPARTMENTS, HIDDEN_DX, LAB_STALE_MIN, LIMITS,
  NAMED_LABS, PRESENT_MAX_MIN, SPECIALTY_MED, WATCHDOG_EDOU, WATCHDOG_STILL_HERE,
} from "./config.js";

// แปลงข้อเท็จจริงจาก facts.js เป็นข้อมูลบนจอ ฟังก์ชันในไฟล์นี้ไม่ต่อฐานข้อมูล
// เวลาทุกตัวเป็นเวลาท้องถิ่นของ SQL Server เทียบกันเองเท่านั้น

const MIN = 60_000;
const BUDDHIST_OFFSET = 543;

// บางตารางเก็บปีเป็น พ.ศ. ปนกับ ค.ศ.
export function toMs(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCFullYear() > 2400) date.setUTCFullYear(date.getUTCFullYear() - BUDDHIST_OFFSET);
  return date.getTime();
}

const minutesBetween = (from, to) => Math.max(0, Math.floor((to - from) / MIN));

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
}

function groupById(rows) {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.id)) map.set(row.id, []);
    map.get(row.id).push(row);
  }
  return map;
}

const isAdmitClose = (type) => /^A/i.test(type || "") || type === "145";

// เวลาออกจาก ER = เหตุการณ์แรกสุดที่บอกว่าออกแล้ว, null = ยังอยู่
function leftAt(visit, closes, now) {
  const past = (value) => {
    const ms = toMs(value);
    return ms !== null && ms <= now ? ms : null;
  };
  const watchdog = WATCHDOG_STILL_HERE.includes(visit.wdType) ? null : past(visit.wdOut);
  const closed = closes
    .filter((c) => !CLOSE_STILL_HERE.includes(c.type) && !isAdmitClose(c.type)) // admit แล้วยังรอขึ้นหอ ดูจากหอรับแทน
    .map((c) => c.at);
  const waitingBed = visit.bbOpen === 1 && watchdog === null;
  const events = [watchdog, ...closed, past(visit.ackAt), waitingBed ? null : past(visit.visitOut)];
  const valid = events.filter((ms) => ms !== null);
  return valid.length ? Math.min(...valid) : null;
}

function readLab(orders, lisRows, results, now) {
  const reqs = new Map();
  for (const row of orders) {
    const at = toMs(row.at);
    if (!reqs.has(row.req)) reqs.set(row.req, { at, codes: [] });
    if (row.code) reqs.get(row.req).codes.push(row.code);
  }
  const sheets = lisRows.map((row) => {
    const approved = toMs(row.approved);
    return { lis: row.lis, checkin: toMs(row.checkin), approved: approved !== null && approved <= now ? approved : null };
  });
  const approvedOf = new Map(sheets.filter((s) => s.approved !== null).map((s) => [s.lis, s.approved]));
  const values = results
    .filter((r) => approvedOf.has(r.lis) && r.value !== null)
    .map((r) => ({ item: Number(r.item), value: Number(r.value), at: approvedOf.get(r.lis) }));

  const open = sheets.filter((s) => s.approved === null);
  const waiting = open.filter((s) => minutesBetween(s.checkin, now) <= LAB_STALE_MIN);
  const lastCheckin = Math.max(0, ...sheets.map((s) => s.checkin));
  // สั่งแล้วแต่ LIS ยังไม่ได้รับสิ่งส่งตรวจ
  const notReceived = [...reqs.values()].filter((r) => r.at > lastCheckin && minutesBetween(r.at, now) <= LAB_STALE_MIN);

  const named = [];
  const namedTat = [];
  for (const lab of NAMED_LABS) {
    const ordered = [...reqs.values()].filter((r) => r.codes.some((c) => lab.codes.includes(c))).map((r) => r.at);
    if (!ordered.length) continue;
    const done = values.filter((v) => lab.items.includes(v.item)).map((v) => v.at);
    const first = Math.min(...ordered);
    const firstDone = done.filter((at) => at >= first);
    if (firstDone.length) namedTat.push({ label: lab.label, minutes: minutesBetween(first, Math.min(...firstDone)) });
    const last = Math.max(...ordered);
    const wait = minutesBetween(last, now);
    if (!done.some((at) => at >= last) && wait <= LAB_STALE_MIN) named.push({ label: lab.label, minutes: wait });
  }

  const critical = [];
  for (const rule of CRITICAL_LABS) {
    const latest = values.filter((v) => v.item === rule.item).sort((a, b) => b.at - a.at)[0];
    if (!latest) continue;
    const low = rule.low !== undefined && latest.value <= rule.low;
    const high = rule.high !== undefined && latest.value >= rule.high;
    if (low || high) {
      critical.push({ label: rule.label, value: latest.value.toFixed(rule.digits), direction: high ? "high" : "low" });
    }
  }

  const pendingSince = [...waiting.map((s) => s.checkin), ...notReceived.map((r) => r.at)];
  return {
    ordered: reqs.size > 0 || sheets.length > 0,
    total: sheets.length,
    done: approvedOf.size,
    noResult: open.length - waiting.length,
    notReceived: notReceived.length,
    pending: pendingSince.length > 0,
    pendingMinutes: pendingSince.length ? minutesBetween(Math.min(...pendingSince), now) : null,
    named,
    namedTat,
    critical,
    lastApproved: approvedOf.size ? Math.max(...approvedOf.values()) : null,
  };
}

// ชื่อรายการ RIS → กลุ่ม, null = ไม่ใช่ภาพถ่าย (สารทึบรังสี, ส่องกล้อง)
export function imagingKind(exam) {
  const name = String(exam || "").trim();
  if (/contrast media|^additional|scopy/i.test(name)) return null;
  if (/^CT Brain/i.test(name)) return "CT Brain";
  if (/^CT.*(abdomen|KUB|liver|pancrea)/i.test(name)) return "CT ช่องท้อง";
  if (/^CT/i.test(name)) return "CT";
  if (/^US.*(abdomen|KUB|liver|appendi|renal|kidney)/i.test(name)) return "US ช่องท้อง";
  if (/^US/i.test(name)) return "US";
  if (/^MR/i.test(name)) return "MRI";
  if (/CHEST/i.test(name)) return "CXR";
  return "X-ray";
}

// ฟิล์มธรรมดาไม่มีรายงานผลใน RIS ถือว่าเสร็จเมื่อถ่ายแล้ว
const needsReport = (kind) => !["CXR", "X-ray"].includes(kind);

function readImaging(rows, now) {
  const items = [];
  for (const row of rows) {
    const kind = imagingKind(row.exam);
    if (!kind) continue;
    const past = (value) => {
      const ms = toMs(value);
      return ms !== null && ms <= now ? ms : null;
    };
    const orderedAt = toMs(row.orderedAt);
    const imageAt = past(row.imageAt);
    const resultAt = past(row.resultAt);
    const finished = needsReport(kind) ? resultAt : imageAt ?? resultAt;
    items.push({
      kind,
      state: resultAt ? "reported" : imageAt ? "imaged" : "waiting",
      pending: finished === null,
      minutes: minutesBetween(orderedAt, finished ?? now),
      doneAt: finished,
    });
  }
  // รวมรายการกลุ่มเดียวกัน เก็บตัวที่ยังค้างนานสุดไว้ก่อน
  const byKind = new Map();
  for (const item of items) {
    const old = byKind.get(item.kind);
    if (!old || (item.pending && (!old.pending || item.minutes > old.minutes))) byKind.set(item.kind, item);
  }
  return { items, cells: [...byKind.values()].sort((a, b) => Number(b.pending) - Number(a.pending)) };
}

function pickDiagnosis(rows, now) {
  const visible = rows.filter((d) => !HIDDEN_DX.test(d.code) && (toMs(d.at) ?? 0) <= now);
  visible.sort((a, b) => (b.type === 1) - (a.type === 1) || b.suffix - a.suffix || a.sub - b.sub);
  return visible.length ? String(visible[0].name || visible[0].code).replace(/\s+/g, " ").trim() : null;
}

function ageYears(birth, now) {
  const ms = toMs(birth);
  return ms === null ? null : Math.max(0, Math.floor((now - ms) / (365.25 * 24 * 60 * MIN)));
}

function nextStep(p) {
  if (p.bed) return { cause: `รอเตียง ${p.bed.ward}`, minutes: p.bed.minutes, late: p.bed.minutes > LIMITS.bedWaitMin, action: "ตามเตียง" };
  if (p.lab.pending) {
    const name = p.lab.named[0];
    const minutes = name ? name.minutes : p.lab.pendingMinutes;
    const what = name ? `รอผล ${name.label}` : p.lab.total === p.lab.done ? "รอส่งสิ่งส่งตรวจ" : "รอผล Lab";
    return { cause: what, minutes, late: minutes > LIMITS.labTatMin, action: "ตาม Lab" };
  }
  const image = p.imaging.find((i) => i.pending);
  if (image) {
    const limit = image.kind === "CT Brain" ? LIMITS.ctBrainMin : LIMITS.abdomenMin;
    return {
      cause: image.state === "imaged" ? `รออ่านผล ${image.kind}` : `รอทำ ${image.kind}`,
      minutes: image.minutes, late: image.minutes > limit, action: "ตามรังสี",
    };
  }
  if (p.zone === "observe") {
    return { cause: "สังเกตอาการ", minutes: p.observeMinutes, late: p.observeMinutes > LIMITS.observeCapMin, action: "ประเมินซ้ำ" };
  }
  if (p.decisionLag !== null) {
    return { cause: "ผลครบแล้ว รอแพทย์ตัดสินใจ", minutes: p.decisionLag, late: p.decisionLag > LIMITS.decisionLagMin, action: "ตัดสินใจ" };
  }
  if (!p.seen) return { cause: "รอพบแพทย์", minutes: p.los, late: false, action: "ตรวจ" };
  return { cause: "อยู่ระหว่างการรักษา", minutes: null, late: false, action: null };
}

function urgency(p) {
  return (p.lab.critical.length ? 1000 : 0)
    + (p.triage === 1 ? 500 : p.triage === 2 ? 300 : 0)
    + (p.bed && p.next.late ? 200 : 0)
    + (p.next.late ? 100 : 0)
    + (p.los > LIMITS.losMin ? 100 : 0);
}

// อ่านทุก visit: ใช้ร่วมกันทั้งตัวเลขภาพรวมและตาราง
export function readVisits(facts) {
  const now = toMs(facts.now);
  const wards = new Map(facts.wards.map((w) => [w.code, w]));
  const clinicsOf = groupById(facts.clinics);
  const dxOf = groupById(facts.diagnoses);
  const ordersOf = groupById(facts.labOrders);
  const lisOf = groupById(facts.lis);
  const resultsOf = groupById(facts.results);
  const imagingOf = groupById(facts.imaging);

  const list = [];
  for (const visit of facts.visits) {
    const clinics = clinicsOf.get(visit.id) || [];
    const closes = clinics
      .map((c) => ({ type: c.closeType, at: toMs(c.diagOut) }))
      .filter((c) => c.type && c.at !== null && c.at <= now);
    const active = clinics.filter((c) => !CLOSE_CANCELLED.includes(c.closeType));
    if (!active.length) continue; // ยกเลิกทั้ง visit

    const arrived = toMs(visit.reg);
    const left = leftAt(visit, closes, now);
    const los = minutesBetween(arrived, now);
    const waitingBedNow = visit.bbOpen === 1 && left === null;
    const present = left === null && (los < PRESENT_MAX_MIN || waitingBedNow);

    const observeRows = active.filter((c) => c.clinic.startsWith("19"));
    const observeTimes = [
      ...observeRows.map((c) => toMs(c.reg)),
      ...closes.filter((c) => c.type === CLOSE_OBSERVE).map((c) => c.at),
      ...(visit.wdType === WATCHDOG_EDOU ? [toMs(visit.wdOut)] : []),
    ].filter((ms) => ms !== null && ms <= now);
    const observing = observeTimes.length > 0;

    const admitClose = closes.find((c) => isAdmitClose(c.type));
    const admAt = toMs(visit.admAt);
    let bed = null;
    if (present && (admAt !== null || visit.bbOpen === 1 || admitClose)) {
      const code = visit.admWard || (visit.bbOpen === 1 && visit.bbWard) || (admitClose?.type || "").replace(/^A/i, "") || null;
      const ward = wards.get(code);
      const since = Math.min(...[visit.bbOpen === 1 ? toMs(visit.bbAt) : null, admAt, admitClose?.at].filter((ms) => ms != null));
      bed = {
        code,
        ward: ward?.short || ward?.name || (code ? `หอ ${code}` : "ไม่ระบุหอ"),
        med: ward?.specialty === SPECIALTY_MED,
        minutes: minutesBetween(Math.max(since, arrived), now),
      };
    }

    const lab = readLab(ordersOf.get(visit.id) || [], lisOf.get(visit.id) || [], resultsOf.get(visit.id) || [], now);
    const imaging = readImaging(imagingOf.get(visit.id) || [], now);
    const resultTimes = [lab.lastApproved, ...imaging.items.map((i) => i.doneAt)].filter((ms) => ms !== null);
    const waitingResult = lab.pending || imaging.items.some((i) => i.pending);
    const decisionLag = present && lab.lastApproved !== null && !waitingResult && !bed && !observing
      ? minutesBetween(Math.max(...resultTimes), now) : null;

    const last = active[active.length - 1];
    const crit = Number(visit.crit);
    const patient = {
      id: visit.id,
      hn: visit.hn,
      vn: visit.vn,
      sex: visit.sex === undefined || visit.sex === null ? null : String(visit.sex) === "1" ? "ช" : "ญ",
      age: ageYears(visit.birth, now),
      dept: DEPARTMENTS[last.clinic[2]] || "ไม่ระบุแผนก",
      zone: bed ? "bed" : observing ? "observe" : "er",
      triage: crit >= 5 && crit <= 9 ? crit - 4 : null, // CRITICALCASECODE 5-9 = ESI 1-5
      dx: pickDiagnosis(dxOf.get(visit.id) || [], now),
      seen: clinics.some((c) => toMs(c.doctorIn) !== null && toMs(c.doctorIn) <= now) || lab.ordered || imaging.items.length > 0,
      arrived, left, present, los, bed, lab, decisionLag,
      imaging: imaging.cells,
      imagingAll: imaging.items,
      observeMinutes: observing ? minutesBetween(Math.min(...observeTimes), now) : null,
    };
    list.push(patient);
  }
  return { now, visits: list, wards };
}

function fcpLevel(census, medBlock) {
  if (census >= LIMITS.censusRed || medBlock >= LIMITS.medBlockRed) return "red";
  if (census >= LIMITS.censusYellow || medBlock > LIMITS.medBlockTarget) return "yellow";
  return "green";
}

export function maskHn(hn) {
  const text = String(hn || "");
  return text.length > 4 ? `${"•".repeat(text.length - 4)}${text.slice(-4)}` : text;
}

export function buildCommandCenter(facts, { fullHn = false } = {}) {
  const { now, visits, wards } = readVisits(facts);

  // HN เดียวกันมีหลาย visit ให้นับครั้งล่าสุดครั้งเดียว
  const byHn = new Map();
  for (const p of visits) {
    if (p.present && (!byHn.has(p.hn) || byHn.get(p.hn).arrived < p.arrived)) byHn.set(p.hn, p);
  }
  const present = [...byHn.values()];
  for (const p of present) p.next = nextStep(p);
  present.sort((a, b) => urgency(b) - urgency(a) || b.los - a.los);

  const waitingBed = present.filter((p) => p.bed);
  const medWaiting = waitingBed.filter((p) => p.bed.med);
  const flowIn = visits.filter((p) => now - p.arrived <= 60 * MIN).length;
  const flowOut = visits.filter((p) => p.left !== null && now - p.left <= 60 * MIN).length;

  const day = visits.filter((p) => now - p.arrived <= 24 * 60 * MIN);
  const troponin = day.flatMap((p) => p.lab.namedTat).filter((t) => t.label === "Troponin").map((t) => t.minutes);
  const troponinWaiting = present.flatMap((p) => p.lab.named).filter((n) => n.label === "Troponin").map((n) => n.minutes);
  const ctBrain = day.flatMap((p) => p.imagingAll).filter((i) => i.kind === "CT Brain");
  const ctBrainWaiting = present.flatMap((p) => p.imagingAll).filter((i) => i.kind === "CT Brain" && i.pending).map((i) => i.minutes);
  const abdomenWaiting = present.flatMap((p) => p.imagingAll).filter((i) => i.kind.includes("ช่องท้อง") && i.pending).map((i) => i.minutes);
  const lags = present.map((p) => p.decisionLag).filter((m) => m !== null && m > LIMITS.decisionLagMin);
  const observing = present.filter((p) => p.zone === "observe");
  const over = (list, limit) => list.filter((m) => m > limit).length;
  const max = (list) => (list.length ? Math.max(...list) : null);

  // หอที่ผู้ป่วยรอเตียงอยู่ เรียงตามจำนวนที่รอเกินเกณฑ์
  const byWard = new Map();
  for (const p of waitingBed) {
    const ward = wards.get(p.bed.code);
    if (!byWard.has(p.bed.ward)) {
      byWard.set(p.bed.ward, {
        ward: p.bed.ward, used: ward?.used ?? null, beds: ward?.beds ?? null, waiting: 0, late: 0, longest: 0,
      });
    }
    const row = byWard.get(p.bed.ward);
    row.waiting += 1;
    row.late += p.bed.minutes > LIMITS.bedWaitMin ? 1 : 0;
    row.longest = Math.max(row.longest, p.bed.minutes);
  }

  return {
    serverTime: new Date(now).toISOString().slice(0, 19), // เวลาท้องถิ่น ไม่มี timezone
    level: fcpLevel(present.length, medWaiting.length),
    kpi: {
      census: present.length,
      medBlock: medWaiting.length,
      bedWaiting: waitingBed.length,
      overLos: present.filter((p) => p.los > LIMITS.losMin).length,
      flowIn,
      flowOut,
    },
    sla: {
      troponin: { median: median(troponin), count: troponin.length, waiting: troponinWaiting.length, late: over(troponinWaiting, LIMITS.labTatMin), longest: max(troponinWaiting) },
      ctBrain: {
        median: median(ctBrain.filter((i) => !i.pending).map((i) => i.minutes)), count: ctBrain.filter((i) => !i.pending).length,
        waiting: ctBrainWaiting.length, late: over(ctBrainWaiting, LIMITS.ctBrainMin), longest: max(ctBrainWaiting),
      },
      abdomen: { waiting: abdomenWaiting.length, late: over(abdomenWaiting, LIMITS.abdomenMin), longest: max(abdomenWaiting) },
      decision: { late: lags.length, longest: max(lags) },
      observe: { count: observing.length, late: observing.filter((p) => p.observeMinutes > LIMITS.observeCapMin).length },
    },
    wards: [...byWard.values()].sort((a, b) => b.late - a.late || b.waiting - a.waiting || b.longest - a.longest),
    patients: present.map((p) => ({
      key: p.id,
      hn: fullHn ? p.hn : maskHn(p.hn),
      vn: p.vn,
      sex: p.sex,
      age: p.age,
      dept: p.dept,
      zone: p.zone,
      triage: p.triage,
      dx: p.dx,
      los: p.los,
      losLate: p.los > LIMITS.losMin,
      lab: {
        ordered: p.lab.ordered, total: p.lab.total, done: p.lab.done, pending: p.lab.pending, noResult: p.lab.noResult,
        pendingMinutes: p.lab.pendingMinutes, named: p.lab.named,
      },
      critical: p.lab.critical,
      imaging: p.imaging.map(({ kind, state, pending, minutes }) => ({ kind, state, pending, minutes })),
      next: p.next,
    })),
  };
}
