import { NextResponse } from "next/server";
import { getPool, sql } from "@/lib/db";
import { loadFacts } from "@/lib/commandCenter/facts";
import { buildCommandCenter } from "@/lib/commandCenter/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, max-age=0" };

// หลายจอเปิดพร้อมกันใช้ผลเดียวกัน ฐานข้อมูลถูกถามไม่เกินครั้งละ 45 วินาที
const CACHE_MS = 45_000;
let cached = null;
let running = null;

async function load() {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
  running ??= (async () => {
    const facts = await loadFacts(await getPool(), sql);
    const data = buildCommandCenter(facts, { fullHn: process.env.ER_COMMAND_CENTER_FULL_HN === "1" });
    cached = { at: Date.now(), data };
    return data;
  })().finally(() => {
    running = null;
  });
  return running;
}

// GET /api/command-center  ภาพรวม ER และรายการผู้ป่วยที่อยู่ ER ตอนนี้ (อ่านอย่างเดียว)
export async function GET() {
  try {
    return NextResponse.json(await load(), { headers: noStore });
  } catch (error) {
    console.error("ER command center error:", error.message);
    return NextResponse.json({ message: "ไม่สามารถอ่านข้อมูล ER ได้" }, { status: 500, headers: noStore });
  }
}
