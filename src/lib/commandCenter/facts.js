import { RESULT_ITEMS } from "./config.js";

// อ่านข้อเท็จจริงดิบของผู้ป่วย ER เมื่อวานและวันนี้ (อ่านอย่างเดียว) การตีความทั้งหมดอยู่ใน model.js
// @at = NULL คือเวลาปัจจุบัน ใส่เวลาย้อนหลังได้เพื่อตรวจเกณฑ์กับทะเบียน ER
const FACTS_SQL = `
SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
DECLARE @now datetime = ISNULL(@at, GETDATE());
DECLARE @d1 date = @now;
DECLARE @d0 date = DATEADD(DAY, -1, @d1);

SELECT p.VISITDATE, p.VN, p.SUFFIX, LTRIM(RTRIM(p.CLINIC)) AS clinic, p.REGINDATETIME AS reg,
       p.DIAGINDATETIME AS doctorIn, p.DIAGOUTDATETIME AS diagOut,
       NULLIF(LTRIM(RTRIM(p.CLOSEVISITTYPE)), '') AS closeType
INTO #p
FROM VNPRES p
WHERE p.VISITDATE >= @d0 AND p.VISITDATE <= @d1
  AND (p.CLINIC LIKE '04%' OR p.CLINIC LIKE '19%')
  AND p.REGINDATETIME <= @now;

SELECT m.VISITDATE, m.VN, m.HN, TRY_CONVERT(float, m.HN) AS hnf, m.VISITOUTDATETIME AS visitOut, r.reg
INTO #v
FROM (SELECT VISITDATE, VN, MIN(reg) AS reg FROM #p GROUP BY VISITDATE, VN) r
JOIN VNMST m ON m.VISITDATE = r.VISITDATE AND m.VN = r.VN;

-- 0 เวลา
SELECT @now AS now;

-- 1 visit
SELECT CONVERT(char(8), v.VISITDATE, 112) + '-' + LTRIM(RTRIM(v.VN)) AS id, LTRIM(RTRIM(v.VN)) AS vn, LTRIM(RTRIM(v.HN)) AS hn,
       v.reg, v.visitOut, i.SEX AS sex, i.BIRTHDATETIME AS birth,
       w.outAt AS wdOut, w.outType AS wdType, w.crit,
       ad.admAt, ad.admWard, ad.ackAt,
       bb.bbAt, bb.bbWard, bb.bbOpen
FROM #v v
LEFT JOIN PATIENT_INFO i ON i.HN = v.HN
OUTER APPLY (
  SELECT TOP 1 a.CHECKOUTFROMERDATETIME AS outAt, LTRIM(RTRIM(a.CHECKOUTFROMERTYPE)) AS outType,
         LTRIM(RTRIM(a.CRITICALCASECODE)) AS crit
  FROM WATCHDOG w JOIN WATCHDOGACIDT a ON a.WATCHDOGREF = w.WATCHDOGREF
  WHERE w.VN = v.VN AND w.VISITDATE = v.VISITDATE
  ORDER BY w.MAKEDATETIME DESC
) w
OUTER APPLY (
  SELECT TOP 1 a.ADMDATETIME AS admAt, LTRIM(RTRIM(a.ADMWARD)) AS admWard,
         (SELECT MIN(b.ACKDATETIME) FROM ADMBED b WHERE b.AN = a.AN) AS ackAt
  FROM ADMMASTER a
  WHERE a.HN = v.HN AND ISNULL(a.DISCHARGETYPE, '') <> '0'
    AND a.ADMDATETIME >= DATEADD(HOUR, -1, v.reg) AND a.ADMDATETIME < DATEADD(HOUR, 48, v.reg) AND a.ADMDATETIME <= @now
  ORDER BY a.ADMDATETIME
) ad
OUTER APPLY (
  SELECT TOP 1 b.BedBlockDate AS bbAt, LTRIM(RTRIM(b.Ward)) AS bbWard,
         CASE WHEN b.CheckIn IS NULL AND b.StatusAdmid IN ('1', '2') THEN 1 ELSE 0 END AS bbOpen
  FROM Saraburi.dbo.ERBedblockMain b
  WHERE b.HN = v.HN AND b.VISITDATE = v.VISITDATE AND b.BedBlockDate IS NOT NULL
  ORDER BY b.Makedate DESC
) bb;

-- 2 คลินิกของแต่ละ visit
SELECT CONVERT(char(8), VISITDATE, 112) + '-' + LTRIM(RTRIM(VN)) AS id, SUFFIX AS suffix, clinic, reg, doctorIn, diagOut, closeType
FROM #p ORDER BY VISITDATE, VN, SUFFIX;

-- 3 การวินิจฉัย
SELECT CONVERT(char(8), v.VISITDATE, 112) + '-' + LTRIM(RTRIM(v.VN)) AS id, LTRIM(RTRIM(d.ICDCODE)) AS code, c.ENGLISHNAME AS name,
       d.TYPEOFTHISDIAG AS type, d.SUFFIX AS suffix, d.SUBSUFFIX AS sub, d.DIAGDATETIME AS at
FROM #v v
JOIN VNDIAG d ON d.VISITDATE = v.VISITDATE AND d.VN = v.VN
LEFT JOIN ICD_MASTER c ON c.ICDCODE = d.ICDCODE
WHERE NULLIF(LTRIM(d.ICDCODE), '') IS NOT NULL
  AND EXISTS (SELECT 1 FROM #p p WHERE p.VISITDATE = d.VISITDATE AND p.VN = d.VN AND p.SUFFIX = d.SUFFIX);

-- 4 ใบสั่ง lab
SELECT CONVERT(char(8), v.VISITDATE, 112) + '-' + LTRIM(RTRIM(v.VN)) AS id, r.ID AS req, r.MakeDateTime AS at, LTRIM(RTRIM(d.LabCode)) AS code
FROM #v v
JOIN #p p ON p.VISITDATE = v.VISITDATE AND p.VN = v.VN
JOIN SBHLabReq r ON r.VisitDate = p.VISITDATE AND r.VN = p.VN AND r.Suffix = p.SUFFIX
LEFT JOIN SBHLabReqDtl d ON d.ID = r.ID
WHERE r.MakeDateTime <= @now;

-- 5 ใบตรวจใน LIS (EDMST 3 = อนุมัติผลแล้ว, EDMUD = เวลาอนุมัติ)
SELECT v.VISITDATE, v.VN, e.EDMYY, e.EDMQT, e.EDMNB, e.ECPIH AS checkin,
       CASE WHEN e.EDMST = '3' THEN e.EDMUD END AS approved
INTO #e
FROM #v v
JOIN Kortex.dbo.EDMPF e ON e.EDMIN = v.hnf
WHERE e.ECPIH >= v.reg AND e.ECPIH <= @now AND e.ECPIH < DATEADD(HOUR, 30, v.reg);

SELECT CONVERT(char(8), VISITDATE, 112) + '-' + LTRIM(RTRIM(VN)) AS id, CONCAT(EDMYY, '-', EDMQT, '-', EDMNB) AS lis, checkin, approved FROM #e;

-- 6 ค่าผลเฉพาะรายการที่ใช้
SELECT CONVERT(char(8), e.VISITDATE, 112) + '-' + LTRIM(RTRIM(e.VN)) AS id, CONCAT(e.EDMYY, '-', e.EDMQT, '-', e.EDMNB) AS lis,
       r.RESPK AS item, r.RESVL AS value
FROM #e e
JOIN Kortex.dbo.RESPF r ON r.RESYY = e.EDMYY AND r.RESQT = e.EDMQT AND r.RESNB = e.EDMNB
WHERE e.approved IS NOT NULL AND r.RESPK IN (${RESULT_ITEMS.map(Number).join(", ")});

-- 7 X-ray / CT / US / MRI จาก RIS: ตารางไม่มี index ตามเวลา จึงอ่านเฉพาะแถวท้ายสุดตาม primary key
--   (เผื่อไว้หลายเท่าของปริมาณ 2 วัน) ไม่อย่างนั้นจะสแกนหลายล้านแถวทุกครั้ง
SELECT o.HN, o.ACCESSION_NO, MAX(o.EXAM_NAME) AS exam, MIN(o.SENT_ON) AS orderedAt
INTO #o
FROM (SELECT TOP (20000) * FROM JF.dbo.HIS_ORDER ORDER BY MESSAGE_CONTROL_ID DESC) o
WHERE o.SENT_ON >= @d0 AND o.SENT_ON <= @now AND (o.REF_UNIT_UID LIKE '04%' OR o.REF_UNIT_UID LIKE '19%')
GROUP BY o.HN, o.ACCESSION_NO
HAVING MAX(ISNULL(o.IS_DELETED, 'N')) <> 'Y';

SELECT ACCESSION_NO, MIN(RESULT_ON) AS at INTO #rr
FROM (SELECT TOP (5000) * FROM JF.dbo.RIS_RESULT ORDER BY MESSAGE_CONTROL_ID DESC) r WHERE SENT_ON >= @d0 GROUP BY ACCESSION_NO;
SELECT ACCESSION_NO, MIN(IMAGE_CAPTURED_ON) AS at INTO #ri
FROM (SELECT TOP (20000) * FROM JF.dbo.RIS_BIDIRECTIONAL ORDER BY MESSAGE_CONTROL_ID DESC) b WHERE SENT_ON >= @d0 GROUP BY ACCESSION_NO;

SELECT CONVERT(char(8), v.VISITDATE, 112) + '-' + LTRIM(RTRIM(v.VN)) AS id, o.exam, o.orderedAt, ri.at AS imageAt, rr.at AS resultAt
FROM #o o
JOIN #v v ON v.HN = o.HN COLLATE DATABASE_DEFAULT AND o.orderedAt >= v.reg AND o.orderedAt < DATEADD(HOUR, 30, v.reg)
LEFT JOIN #rr rr ON rr.ACCESSION_NO = o.ACCESSION_NO
LEFT JOIN #ri ri ON ri.ACCESSION_NO = o.ACCESSION_NO;

-- 8 หอผู้ป่วย: เตียงตามเกณฑ์ของพยาบาล (CareScaleWorkload) และจำนวนที่ครองเตียงตอนนี้
SELECT LTRIM(RTRIM(w.CODE)) AS code, LTRIM(RTRIM(w.WardName)) AS name, LTRIM(RTRIM(w.WardShort)) AS short,
       LTRIM(RTRIM(w.Specialty)) AS specialty, c.level4 AS beds, ISNULL(b.used, 0) AS used
FROM Saraburi.dbo.nsWard w
LEFT JOIN Saraburi.dbo.CareScaleWorkload c ON LTRIM(RTRIM(c.ward_code)) = LTRIM(RTRIM(w.CODE))
LEFT JOIN (
  SELECT LTRIM(RTRIM(WARD)) AS ward, COUNT(*) AS used
  FROM ADMBED
  WHERE OUTDATETIME IS NULL AND PATIENTSTAY = 1 AND INDATETIME > DATEADD(DAY, -200, @now)
  GROUP BY LTRIM(RTRIM(WARD))
) b ON b.ward = LTRIM(RTRIM(w.CODE));
`;

export async function loadFacts(pool, sql, at = null) {
  const result = await pool.request().input("at", sql.DateTime, at).query(FACTS_SQL);
  const [now, visits, clinics, diagnoses, labOrders, lis, results, imaging, wards] = result.recordsets;
  return { now: now[0].now, visits, clinics, diagnoses, labOrders, lis, results, imaging, wards };
}
