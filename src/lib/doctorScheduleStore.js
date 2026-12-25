import { getPool } from "@/lib/db";
import { normalizeSchedule } from "@/lib/doctorSchedule";

// ตารางอยู่ในฐานข้อมูล Saraburi (แยกจาก SSBDatabase ที่ DB_NAME ชี้อยู่)
export const SCHEDULE_TABLE = "Saraburi.dbo.ER_DoctorSchedule";

// อ่านตารางเวรของวันที่กำหนด (ฝั่ง server เท่านั้น) คืน { date, schedule: object | null, updatedAt: string | null }
export async function readSchedule(date) {
  const pool = await getPool();
  const result = await pool
    .request()
    .input("date", date)
    .query(`
      SELECT ScheduleData, UpdatedAt
      FROM ${SCHEDULE_TABLE}
      WHERE ScheduleDate = CONVERT(date, @date, 23);
    `);

  const row = result.recordset[0];
  let schedule = null;
  if (row) {
    try {
      schedule = normalizeSchedule(JSON.parse(row.ScheduleData));
    } catch {
      schedule = normalizeSchedule(null);
    }
  }
  return { date, schedule, updatedAt: row ? row.UpdatedAt.toISOString() : null };
}
