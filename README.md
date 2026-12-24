# ER Dashboard Next.js

โปรเจกต์นี้แปลงหน้าจอ `index.php` เดิมเป็น Next.js โดยยังใช้ Query และเงื่อนไขสถานะเดิม

## การทำงาน

- แสดงข้อมูลครั้งละ 8 ลำดับ
- ใช้ `DashboardRefresh.Check_Refresh` กำหนดลำดับชุดข้อมูลเหมือนระบบเดิม
- ดึงข้อมูลใหม่ทุก 20 วินาทีโดยไม่ reload หน้าเว็บ
- เมื่อสลับไปแท็บอื่น ระบบจะหยุดดึงข้อมูลชั่วคราว
- เมื่อกลับมาที่หน้าจอ Dashboard ระบบจะดึงข้อมูลล่าสุดทันที
- การเชื่อมต่อฐานข้อมูลทำเฉพาะฝั่ง Server ผู้ใช้จะไม่เห็นรหัสผ่านฐานข้อมูล

## เริ่มใช้งาน

1. ติดตั้ง Node.js รุ่น LTS
2. เปิด Command Prompt ในโฟลเดอร์นี้
3. ติดตั้ง package

```bash
npm install
```

4. คัดลอก `.env.example` เป็น `.env.local` แล้วระบุข้อมูล SQL Server
5. เริ่มระบบสำหรับทดสอบ

```bash
npm run dev
```

6. เปิด `http://localhost:3000`

## ใช้งานจริง

```bash
npm run build
npm start
```

ค่าเริ่มต้นจะอัปเดตทุก 20 วินาที หากต้องการเปลี่ยนให้แก้
`NEXT_PUBLIC_REFRESH_INTERVAL` ใน `.env.local` โดยมีหน่วยเป็นมิลลิวินาที

## ตารางแพทย์เวร ER

- จอแสดงผล: `/doctor-schedule` (รองรับทีวีแนวนอน 1920x1080 และแนวตั้ง 1080x1920)
- หน้ากรอกรายวัน: `/doctor-schedule/edit` (ค้นชื่อแพทย์จาก `HNDOCTOR` ของ HIS)
- เก็บข้อมูลที่ตาราง `Saraburi.dbo.ER_DoctorSchedule` สร้างครั้งแรกด้วย `sql/er_doctor_schedule.sql`
- เพิ่ม/ลด/เปลี่ยนชื่อแถวหรือสีแถบ แก้ที่ `src/lib/doctorSchedule.js`

## ER Command Center (`/command-center`)

อ่านข้อมูลอย่างเดียว เกณฑ์ทุกตัวอยู่ที่ `src/lib/commandCenter/config.js`

- ผู้ป่วยที่อยู่ ER: visit คลินิก 04xx/19xx ที่มาถึงไม่เกิน 24 ชม. และยังไม่มีเวลาออก เวลาออก = เหตุการณ์แรกสุดของ
  WATCHDOG checkout, ปิด visit (ยกเว้น 143/148/33/Consult), หอรับผู้ป่วย (`ADMBED.ACKDATETIME`), `VISITOUTDATETIME`
- รอเตียง: มี admission, รายการใน `ERBedblockMain` ที่ยังเปิด หรือปิด visit แบบ Admit และหอยังไม่รับ
- Lab: LIS Kortex (`EDMPF.EDMST = 3` คืออนุมัติผลแล้ว) ใบที่ไม่มีผลเกิน 4 ชม. แสดงแยก ไม่นับว่ากำลังรอ
- ภาพถ่าย: `JF.dbo.HIS_ORDER` / `RIS_BIDIRECTIONAL` / `RIS_RESULT` ฟิล์มธรรมดาไม่มีรายงานผล ถือว่าเสร็จเมื่อถ่ายแล้ว
- Triage มาจาก WATCHDOG ซึ่งลงหลังผู้ป่วยออกเป็นส่วนใหญ่ จึงมักขึ้น "ยังไม่ลง"
- ไม่มีใน HIS: เลขเตียง ER, อาการสำคัญ, เวลาขอเปล
- เกณฑ์ผลวิกฤตเป็นค่าทั่วไป รอแพทย์ ER / ห้อง Lab ยืนยัน
- HN แสดง 4 ตัวท้าย ตั้ง `ER_COMMAND_CENTER_FULL_HN=1` ถ้าต้องการเต็ม รหัสโรคที่บอกสถานะ HIV ไม่ถูกส่งไปหน้าจอ
