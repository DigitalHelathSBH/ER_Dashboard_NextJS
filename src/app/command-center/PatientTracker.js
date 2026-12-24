"use client";

import { useState } from "react";
import { duration } from "./format";
import styles from "./command.module.css";

const ZONES = {
  er: { label: "ห้องฉุกเฉิน", style: "zoneEr" },
  observe: { label: "OBSERVE", style: "zoneObserve" },
  bed: { label: "รอเตียง", style: "zoneBed" },
};
const TRIAGE = {
  1: { label: "แดง", style: "triage1" },
  2: { label: "ชมพู", style: "triage2" },
  3: { label: "เหลือง", style: "triage3" },
  4: { label: "เขียว", style: "triage4" },
  5: { label: "ขาว", style: "triage5" },
};
const IMAGE_STATE = { waiting: "รอทำ", imaged: "ทำแล้ว", reported: "รายงานแล้ว" };

function LabCell({ lab }) {
  if (!lab.ordered) return <span className={styles.dim}>-</span>;
  if (!lab.total) return <>สั่งแล้ว<small>รอส่งสิ่งส่งตรวจ {duration(lab.pendingMinutes)}</small></>;
  const named = lab.named.map((n) => `${n.label} ${duration(n.minutes)}`).join(", ");
  let note = "ออกครบ";
  if (named) note = `รอ ${named}`;
  else if (lab.pending) note = `รอ ${duration(lab.pendingMinutes)}`;
  else if (lab.noResult) note = `ไม่มีผลเกิน 4 ชม. ${lab.noResult} ใบ`;
  return <>{lab.done}/{lab.total} ใบ<small className={!lab.pending && !lab.noResult ? styles.ok : undefined}>{note}</small></>;
}

function ImagingCell({ items }) {
  if (!items.length) return <span className={styles.dim}>-</span>;
  return items.slice(0, 3).map((item) => (
    <div key={item.kind}>
      {item.kind}: {item.pending && item.state === "imaged" ? "รออ่านผล" : IMAGE_STATE[item.state]}
      {item.pending && <small>{duration(item.minutes)}</small>}
    </div>
  ));
}

export default function PatientTracker({ patients }) {
  const [zone, setZone] = useState("all");
  const shown = zone === "all" ? patients : patients.filter((p) => p.zone === zone);
  const count = (key) => patients.filter((p) => p.zone === key).length;

  return (
    <section className={`${styles.panel} ${styles.tracker}`}>
      <div className={styles.trackerHead}>
        <h2 className={styles.panelTitle}>ผู้ป่วยรายบุคคล เรียงตามความเร่งด่วน</h2>
        <div className={styles.filters} role="group" aria-label="กรองตามโซน">
          <button type="button" aria-pressed={zone === "all"} onClick={() => setZone("all")}>ทั้งหมด {patients.length}</button>
          {Object.entries(ZONES).map(([key, z]) => (
            <button type="button" key={key} aria-pressed={zone === key} className={styles[z.style]} onClick={() => setZone(key)}>
              {z.label} {count(key)}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>โซน / แผนก</th>
              <th>ผู้ป่วย</th>
              <th>วินิจฉัย</th>
              <th>Triage</th>
              <th>เวลาใน ER</th>
              <th>Lab</th>
              <th>ผลวิกฤต</th>
              <th>X-ray / CT</th>
              <th>สาเหตุที่รอ</th>
              <th>ต้องทำต่อ</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={10} className={styles.empty}>ไม่มีผู้ป่วยในโซนนี้</td></tr>
            )}
            {shown.map((p) => (
              <tr key={p.key}>
                <td><span className={`${styles.badge} ${styles[ZONES[p.zone].style]}`}>{ZONES[p.zone].label}</span><small>{p.dept}</small></td>
                <td className={styles.nowrap}>
                  HN {p.hn}
                  <small>VN {p.vn}{p.sex && ` · ${p.sex}`}{p.age !== null && ` ${p.age} ปี`}</small>
                </td>
                <td className={styles.dx}>{p.dx || <span className={styles.dim}>ยังไม่ลง</span>}</td>
                <td>
                  {p.triage
                    ? <span className={`${styles.triage} ${styles[TRIAGE[p.triage].style]}`}>{TRIAGE[p.triage].label}</span>
                    : <span className={styles.dim}>ยังไม่ลง</span>}
                </td>
                <td className={`${styles.nowrap} ${p.losLate ? styles.late : ""}`}>{duration(p.los)}{p.losLate && <small>เกิน 4 ชม.</small>}</td>
                <td><LabCell lab={p.lab} /></td>
                <td className={styles.nowrap}>
                  {p.critical.length
                    ? p.critical.map((c) => (
                      <div key={c.label} className={styles.critical}>
                        {c.label} {c.value} {c.direction === "high" ? "สูง" : "ต่ำ"}
                      </div>
                    ))
                    : <span className={styles.dim}>-</span>}
                </td>
                <td><ImagingCell items={p.imaging} /></td>
                <td className={p.next.late ? styles.late : undefined}>
                  {p.next.cause}
                  {p.next.minutes !== null && <small>{duration(p.next.minutes)}{p.next.late && " เกินเป้า"}</small>}
                </td>
                <td>{p.next.action ? <span className={styles.action}>{p.next.action}</span> : <span className={styles.dim}>-</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
