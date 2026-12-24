"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "@/app/doctor-schedule/scheduleClient";
import { CRITICAL_LABS, LIMITS } from "@/lib/commandCenter/config";
import PatientTracker from "./PatientTracker";
import { duration } from "./format";
import styles from "./command.module.css";

const REFRESH_MS = 60_000;
const STALE_MS = 3 * REFRESH_MS;

const LEVELS = {
  red: { label: "FCP RED", text: "ระดับวิกฤต" },
  yellow: { label: "FCP YELLOW", text: "เฝ้าระวัง" },
  green: { label: "ปกติ", text: "ยังไม่ถึงเกณฑ์เฝ้าระวัง" },
};

function Kpi({ label, value, target, late, note }) {
  return (
    <div className={styles.kpi}>
      <div className={styles.kpiLabel}>{label}</div>
      <div className={`${styles.kpiValue} ${late ? styles.late : ""}`}>
        {value}
        {target !== undefined && <span className={styles.kpiTarget}> / {target}</span>}
        <span className={styles.kpiUnit}> ราย</span>
        {late && <span className={styles.lateTag}>เกินเกณฑ์</span>}
      </div>
      {note && <div className={styles.kpiNote}>{note}</div>}
    </div>
  );
}

function SlaItem({ title, target, value, detail, late, muted }) {
  return (
    <li className={`${styles.slaItem} ${muted ? styles.muted : ""}`}>
      <div className={styles.slaHead}>
        <span className={styles.slaTitle}>{title}</span>
        {target && <span className={styles.slaTarget}>{target}</span>}
      </div>
      <div className={`${styles.slaValue} ${late ? styles.late : ""}`}>
        {value}
        {late && <span className={styles.lateTag}>เกินเป้า</span>}
      </div>
      {detail && <div className={styles.slaDetail}>{detail}</div>}
    </li>
  );
}

const waitingText = (s, limit) =>
  s.waiting
    ? `ตอนนี้รอผล ${s.waiting} ราย เกิน ${limit} นาที ${s.late} ราย (นานสุด ${duration(s.longest)})`
    : "ตอนนี้ไม่มีรายที่รอผล";

function Overview({ data }) {
  const { sla, wards } = data;
  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>ภาพรวมผู้บริหารและคอขวด</h2>
      <ul className={styles.slaList}>
        <SlaItem
          title="hs-Troponin: สั่งถึงผลออก"
          target={`เป้า ≤ ${LIMITS.labTatMin} นาที`}
          value={sla.troponin.median === null ? "ไม่มีผลใน 24 ชม." : `ค่ากลาง ${sla.troponin.median} นาที`}
          late={sla.troponin.median > LIMITS.labTatMin}
          detail={`จาก ${sla.troponin.count} ราย ใน 24 ชม. · ${waitingText(sla.troponin, LIMITS.labTatMin)}`}
        />
        <SlaItem
          title="CT Brain: สั่งถึงรายงานผล"
          target={`เป้า ≤ ${LIMITS.ctBrainMin} นาที`}
          value={sla.ctBrain.median === null ? "ยังไม่มีรายงานผลใน 24 ชม." : `ค่ากลาง ${sla.ctBrain.median} นาที`}
          late={sla.ctBrain.median > LIMITS.ctBrainMin}
          detail={`จาก ${sla.ctBrain.count} ราย ใน 24 ชม. · ${waitingText(sla.ctBrain, LIMITS.ctBrainMin)}`}
        />
        <SlaItem
          title="US / CT ช่องท้อง"
          target={`เป้า ≤ ${LIMITS.abdomenMin} นาที`}
          value={`รอเกินเป้า ${sla.abdomen.late} ราย`}
          late={sla.abdomen.late > 0}
          detail={waitingText(sla.abdomen, LIMITS.abdomenMin)}
        />
        <SlaItem
          title="ผลออกครบแล้ว รอตัดสินใจ"
          target={`เป้า ≤ ${LIMITS.decisionLagMin} นาที`}
          value={`${sla.decision.late} ราย`}
          late={sla.decision.late > 0}
          detail={sla.decision.longest === null ? null : `นานสุด ${duration(sla.decision.longest)}`}
        />
        <SlaItem
          title="สังเกตอาการ / EDOU"
          target={`Time-cap ${LIMITS.observeCapMin / 60} ชม.`}
          value={`${sla.observe.count} ราย`}
          late={sla.observe.late > 0}
          detail={`เกิน Time-cap ${sla.observe.late} ราย`}
        />
        <SlaItem title="คิวเวรเปล" value="ยังไม่มีข้อมูล" detail="HIS ไม่มีเวลาขอเปล" muted />
      </ul>

      <h3 className={styles.subTitle}>หอที่ผู้ป่วยรอเตียงอยู่</h3>
      {wards.length === 0 ? (
        <p className={styles.empty}>ไม่มีผู้ป่วยรอเตียง</p>
      ) : (
        <ul className={styles.wardList}>
          {wards.slice(0, 5).map((w) => {
            const full = w.beds && w.used >= w.beds;
            return (
              <li key={w.ward} className={styles.ward}>
                <span className={styles.wardName}>{w.ward}</span>
                <span>รอ {w.waiting} ราย{w.late > 0 && <b className={styles.late}> เกิน 4 ชม. {w.late}</b>}</span>
                <span className={full ? styles.late : styles.dim}>
                  {w.beds ? `ครองเตียง ${w.used}/${w.beds}${full ? " เต็ม" : ""}` : "ไม่มีข้อมูลเตียง"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const criticalRule = CRITICAL_LABS
  .map((c) => `${c.label} ${[c.low !== undefined && `≤ ${c.low}`, c.high !== undefined && `≥ ${c.high}`].filter(Boolean).join(" หรือ ")}`)
  .join(", ");

export default function CommandCenter() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [clock, setClock] = useState(null);
  const loadedAt = useRef(0);

  const load = useCallback(async (signal) => {
    try {
      const response = await fetch(`${BASE_PATH}/api/command-center`, { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      setData(await response.json());
      loadedAt.current = Date.now();
      setError("");
    } catch {
      if (!signal.aborted) setError("อ่านข้อมูลล่าสุดไม่ได้ ระบบจะลองใหม่ทุก 1 นาที");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => document.visibilityState === "visible" && load(controller.signal);
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    const ticker = window.setInterval(() => setClock(Date.now()), 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.clearInterval(ticker);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const stale = data && clock && clock - loadedAt.current > STALE_MS;
  const level = data && LEVELS[data.level];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <span>โรงพยาบาลสระบุรี</span>
          <span className={styles.titleSub}>ER Command Center</span>
        </h1>
        <p className={stale ? styles.stale : styles.updated}>
          {data ? `ข้อมูล ณ ${data.serverTime.slice(11, 16)} น.` : "กำลังโหลด"}
          {stale ? " ข้อมูลเก่าเกิน 3 นาที" : " · อัปเดตทุก 1 นาที"}
        </p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="มุมมอง">
        <button type="button" role="tab" aria-selected={tab === "overview"} onClick={() => setTab("overview")}>
          ภาพรวมและคอขวด
        </button>
        <button type="button" role="tab" aria-selected={tab === "tracker"} onClick={() => setTab("tracker")}>
          ติดตามผู้ป่วยรายบุคคล
        </button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {!data ? (
        !error && <p className={styles.loading}>กำลังอ่านข้อมูล ER...</p>
      ) : (
        <>
          <section className={`${styles.kpis} ${styles[data.level]}`} aria-label="สรุปสถานการณ์">
            <div className={styles.level}>
              <div className={styles.levelLabel}>{level.label}</div>
              <div className={styles.levelText}>{level.text}</div>
            </div>
            <Kpi label="ผู้ป่วยใน ER ตอนนี้" value={data.kpi.census} target={LIMITS.capacity} late={data.kpi.census > LIMITS.capacity} />
            <Kpi
              label="รอเตียงอายุรกรรม" value={data.kpi.medBlock} target={LIMITS.medBlockTarget}
              late={data.kpi.medBlock > LIMITS.medBlockTarget} note={`รอเตียงทุกแผนก ${data.kpi.bedWaiting} ราย`}
            />
            <Kpi label="อยู่ ER เกิน 4 ชม." value={data.kpi.overLos} />
            <div className={styles.kpi}>
              <div className={styles.kpiLabel}>เข้า-ออกใน 1 ชม.</div>
              <div className={styles.kpiValue}>เข้า {data.kpi.flowIn} <span className={styles.dim}>/</span> ออก {data.kpi.flowOut}</div>
              <div className={styles.kpiNote}>
                สุทธิ {data.kpi.flowIn - data.kpi.flowOut > 0 ? "+" : ""}{data.kpi.flowIn - data.kpi.flowOut} ราย
              </div>
            </div>
          </section>

          <div className={tab === "overview" ? styles.split : styles.full}>
            {tab === "overview" && <Overview data={data} />}
            <PatientTracker patients={data.patients} />
          </div>

          <footer className={styles.footer}>
            <p>
              <b>เกณฑ์ FCP</b> เหลือง: ผู้ป่วย ≥ {LIMITS.censusYellow} หรือรอเตียงอายุรกรรม &gt; {LIMITS.medBlockTarget} ·
              แดง: ผู้ป่วย ≥ {LIMITS.censusRed} หรือรอเตียงอายุรกรรม ≥ {LIMITS.medBlockRed}
            </p>
            <p><b>ผลวิกฤต</b> (เกณฑ์ชั่วคราว รอแพทย์ยืนยัน) {criticalRule}</p>
            <p><b>การนับผู้ป่วย</b> ประมาณจากการลงทะเบียนและการปิด visit ใน HIS ถ้าปิด visit ช้า จำนวนจะสูงกว่าจริง</p>
          </footer>
        </>
      )}
    </main>
  );
}
