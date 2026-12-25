import { todayBangkok } from "@/lib/doctorSchedule";
import { readSchedule } from "@/lib/doctorScheduleStore";
import { renderTvPage } from "@/lib/doctorScheduleTv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, max-age=0" };

// GET /tv  ตารางแพทย์เวรวันนี้สำหรับทีวีแนวตั้งที่เบราว์เซอร์ไม่หมุนภาพให้ (ค่าเริ่มต้นหมุน 90 องศา)
// ?rotate=0 ไม่หมุน, ?rotate=270 หมุนอีกด้าน
export async function GET(request) {
  const rotate = Number(request.nextUrl.searchParams.get("rotate") ?? 90);
  try {
    const data = await readSchedule(todayBangkok());
    return new Response(renderTvPage(data, { rotate }), { headers });
  } catch (error) {
    console.error("Doctor schedule TV error:", error);
    return new Response(renderTvPage(null, { rotate }), { status: 503, headers });
  }
}
