import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, max-age=0" };

function likeEscape(value) {
  return value.replace(/[[\]%_]/g, (ch) => `[${ch}]`);
}

const clean = (value) => String(value || "").trim().replace(/\s+/g, " ");

// GET /api/nurses?q=คำค้น  ค้นชื่อพยาบาลวิชาชีพที่ยังไม่ลาออกหรือเกษียณ จากทะเบียนบุคลากร PYREXT ของ HIS แบบอ่านอย่างเดียว
// ไม่ส่งรหัสพนักงานออกไป เพราะเป็นชื่อผู้ใช้ของระบบอื่น ใช้ชื่อหน่วยงานแยกคนชื่อซ้ำแทน
export async function GET(request) {
  const q = clean(request.nextUrl.searchParams.get("q"));
  if (q.length < 2 || q.length > 50) {
    return NextResponse.json({ nurses: [] }, { headers: noStore });
  }

  try {
    const pool = await getPool();
    const escaped = likeEscape(q);
    const result = await pool
      .request()
      .input("contains", `%${escaped}%`)
      .input("starts", `${escaped}%`)
      .input("retired", "%บำนาญ%")
      .input("resigned", "%กลุ่มลาออก%")
      .query(`
        -- ชื่อใน HIS มีตัวอักษรนำหน้าสำหรับเรียง 1 ตัว จึงเริ่มอ่านจากตัวที่ 2
        SELECT TOP 20 n.FullName, SUBSTRING(s.THAINAME, 2, 200) AS SectionName
        FROM SSBDatabase.dbo.PYREXT p
        CROSS APPLY (
          SELECT LTRIM(RTRIM(SUBSTRING(p.FIRSTTHAINAME, 2, 100))) + ' '
            + LTRIM(RTRIM(SUBSTRING(ISNULL(p.LASTTHAINAME, ''), 2, 100))) AS FullName
        ) n
        LEFT JOIN SSBDatabase.dbo.SYSCONFIG s ON s.CTRLCODE = 50010 AND s.CODE = p.SECTION
        WHERE p.POSITIONCODE IN ('58', '103') -- พยาบาลวิชาชีพ, หัวหน้าพยาบาล
          AND (p.TERMINATEDATE IS NULL OR p.TERMINATEDATE > GETDATE())
          AND ISNULL(s.THAINAME, '') NOT LIKE @retired -- บางคนไม่มีวันพ้นสภาพ แต่ถูกย้ายไปหน่วยข้าราชการบำนาญ/กลุ่มลาออก
          AND ISNULL(s.THAINAME, '') NOT LIKE @resigned
          AND n.FullName LIKE @contains
        ORDER BY CASE WHEN n.FullName LIKE @starts THEN 0 ELSE 1 END, n.FullName;
      `);

    const nurses = result.recordset
      .map((row) => ({ fullName: clean(row.FullName), section: clean(row.SectionName).replace(/\s*\(ใหม่\)$/, "") }))
      .filter((nurse) => nurse.fullName);

    return NextResponse.json({ nurses }, { headers: noStore });
  } catch (error) {
    console.error("Nurse search error:", error);
    return NextResponse.json(
      { message: "ค้นหาชื่อพยาบาลไม่สำเร็จ" },
      { status: 500, headers: noStore }
    );
  }
}
