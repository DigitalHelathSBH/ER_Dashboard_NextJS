import ScheduleDisplay from "./ScheduleDisplay";
import { BASE_PATH } from "./scheduleClient";

export const metadata = { title: "ตารางแพทย์เวร ER" };

// เบราว์เซอร์ทีวีรุ่นเก่ารัน React ไม่ได้และค้างที่ "กำลังโหลด" จึงพาไป /tv ที่ server สร้าง HTML ให้
// สคริปต์นี้ต้องเป็น ES5 เท่านั้น
const legacyFallback = `window.onload=function(){setTimeout(function(){if(!window.__erScheduleReady){location.replace(${JSON.stringify(`${BASE_PATH}/tv`)});}},8000);};`;

export default function DoctorSchedulePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: legacyFallback }} />
      <ScheduleDisplay />
    </>
  );
}
