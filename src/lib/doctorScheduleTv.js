// สร้าง HTML ตารางแพทย์เวรสำหรับเบราว์เซอร์ทีวีรุ่นเก่า (หน้า /tv)
// ห้ามใช้ flex, grid, ตัวแปร CSS, color-mix หรือ JavaScript ที่ใหม่กว่า ES5 ในส่วนที่ส่งไปทีวี
import { SHIFTS, SHIFT_COLUMNS, SIDE_BOXES, groupRows, thaiDateParts, visibleSpecialties } from "./doctorSchedule.js";

const REFRESH_SEC = 60;
const ROTATIONS = [0, 90, 270];

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ผสมสีแถบกับสีขาว 20% เป็นพื้นแถว
function tint(hex) {
  const mix = [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.2));
  return `rgb(${mix.join(",")})`;
}

// ชื่อแต่ละคนไม่ถูกตัดกลางคำ ยกเว้นข้อความยาว
function names(value) {
  if (!value) return "-";
  return value.split(/,\s*/).map((name, i, all) => {
    const text = escapeHtml(name) + (i < all.length - 1 ? "," : "");
    return name.length <= 16 ? `<span class="n">${text}</span>` : text;
  }).join(" ");
}

function row(label, value, color, labelWidth) {
  const head = label ? `<th style="width:${labelWidth};background:${color}">${escapeHtml(label)}</th>` : "";
  return `<tr>${head}<td style="background:${tint(color)}">${names(value)}</td></tr>`;
}

// ป้ายเวรใหญ่ด้านซ้าย คลุมแถวสาย 1/สาย 2 ด้านขวา
function groupedRows(group, values, color) {
  return group.rows.map((r, i) => {
    const head = i === 0
      ? `<th rowspan="${group.rows.length}" style="width:16%;background:${color}">${escapeHtml(group.label)}</th>` : "";
    return `<tr>${head}<th class="l" style="width:18%;background:${color}">${escapeHtml(r.label)}</th><td style="background:${tint(color)}">${names(values[r.key])}</td></tr>`;
  }).join("");
}

function board(schedule) {
  const shifts = `<table class="card shifts"><tr><th class="h" style="width:12%">แพทย์</th>${
    SHIFT_COLUMNS.map((c) => `<th class="h">${escapeHtml(c.label)}</th>`).join("")}</tr>${
    SHIFTS.map((s) => `<tr><th style="background:${s.color}">${escapeHtml(s.label)}</th>${
      SHIFT_COLUMNS.map((c) => `<td style="background:${tint(s.color)}">${names(schedule.shifts[s.key][c.key])}</td>`).join("")}</tr>`).join("")}</table>`;
  const specialties = `<table class="card">${
    visibleSpecialties(schedule).map((s) => row(s.label, schedule.specialties[s.key], s.color, "34%")).join("")}</table>`;
  const side = SIDE_BOXES.map((box) => `<div class="card"><h2>${escapeHtml(box.title)}</h2><table>${
    groupRows(box.rows).map((g) => (g.label ? groupedRows(g, schedule.side[box.key], box.color)
      : g.rows.map((r) => row(r.label, schedule.side[box.key][r.key], box.color, "34%")).join(""))).join("")}</table></div>`).join("");
  const note = schedule.note
    ? `<div class="card"><h2>หมายเหตุ</h2><p class="note">${escapeHtml(schedule.note)}</p></div>` : "";
  return `${shifts}<div class="left">${specialties}</div><div class="right">${side}${note}</div><div class="clear"></div>`;
}

function stageCss(rotate) {
  if (rotate === 0) return "left:0;top:0;width:100vw;height:100vh;";
  const [place, turn] = rotate === 90 ? ["left:100vw;top:0;", "rotate(90deg)"] : ["left:0;top:100vh;", "rotate(-90deg)"];
  return `${place}width:100vh;height:100vw;-webkit-transform-origin:0 0;transform-origin:0 0;-webkit-transform:${turn};transform:${turn};`;
}

// ES5 เท่านั้น: ปรับตัวอักษรให้เต็มจอ และดึงข้อมูลใหม่โดยคงภาพเดิมไว้เมื่อเครือข่ายหลุด
const clientScript = (rotate) => `
var R=${rotate},S=document.getElementById("stage"),C=document.getElementById("content"),L=document.getElementById("lost");
function fit(){
  var w=window.innerWidth,h=window.innerHeight,sw=R?h:w,sh=R?w:h,lo=6,hi=90,i,m;
  S.style.width=sw+"px";S.style.height=sh+"px";
  if(R===90){S.style.left=w+"px";}
  if(R===270){S.style.top=h+"px";}
  for(i=0;i<9;i++){m=(lo+hi)/2;S.style.fontSize=m+"px";
    if(C.offsetHeight<=sh&&C.scrollWidth<=C.clientWidth){lo=m;}else{hi=m;}}
  S.style.fontSize=lo+"px";
}
function load(){
  var x=new XMLHttpRequest(),done=false;
  function end(ok){
    if(done){return;}done=true;
    if(ok){var t=x.responseText,a=t.indexOf("<!--content-->"),b=t.indexOf("<!--/content-->");
      if(a>=0&&b>a){C.innerHTML=t.substring(a+14,b);L.style.display="none";fit();return;}}
    L.style.display="block";
  }
  x.onreadystatechange=function(){if(x.readyState===4){end(x.status===200);}};
  x.open("GET",location.pathname+"?rotate="+R+"&t="+new Date().getTime(),true);
  x.send();
  setTimeout(function(){if(!done){end(false);x.abort();}},30000);
}
fit();window.onresize=fit;window.onload=fit;setInterval(load,${REFRESH_SEC * 1000});`;

// data = ผลของ readSchedule() หรือ null เมื่ออ่านฐานข้อมูลไม่ได้
export function renderTvPage(data, { rotate = 90, now = new Date() } = {}) {
  const turn = ROTATIONS.includes(rotate) ? rotate : 90;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }).format(now);
  let dateText = "";
  if (data) {
    const { day, month, year } = thaiDateParts(data.date);
    dateText = `วันที่ ${day} ${month} ${year}`;
  }
  const body = !data ? '<p class="msg">โหลดตารางเวรไม่ได้ ระบบจะลองใหม่ทุก 1 นาที</p>'
    : data.schedule ? board(data.schedule) : '<p class="msg">ยังไม่ได้กรอกตารางเวรของวันนี้</p>';
  return `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><title>ตารางแพทย์เวร ER</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<noscript><meta http-equiv="refresh" content="${REFRESH_SEC}"></noscript>
<style>
*{box-sizing:border-box}
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#f5f3ff;color:#0f172a}
#stage{position:absolute;overflow:hidden;font-family:"Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif;font-size:1.9vh;line-height:1.3;${stageCss(turn)}}
#content{padding:.5em .6em;overflow:hidden}
h1{margin:0;font-size:1.7em;line-height:1.3}
h1 b{padding:0 .35em;border-radius:.3em;background:#fecaca;color:#991b1b}
.date{margin:.1em 0 .4em;font-size:1.25em;font-weight:bold}
.date span{float:right;font-weight:normal}
table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0 .18em}
.card{margin:0 0 .5em;padding:.2em .35em;border-radius:.5em;background:#fff}
th,td{padding:.2em .4em;vertical-align:middle;word-wrap:break-word}
th{text-align:center;font-weight:bold}
td{text-align:left}
.l{border-left:.18em solid #fff;padding-left:0;padding-right:0;white-space:nowrap}
.h{background:#e0e7ff;color:#312e81;font-size:.8em}
.n{display:inline-block;white-space:nowrap}
.left,.right{float:left;width:49.4%}
.right{margin-left:1.2%}
.clear{clear:both}
h2{margin:.1em .2em 0;font-size:1em}
.note{margin:.2em;white-space:pre-wrap;word-wrap:break-word}
.msg{margin:3em 0;font-size:1.6em;text-align:center}
#lost{display:none;position:absolute;left:0;right:0;bottom:0;padding:.3em;background:#b91c1c;color:#fff;text-align:center;font-weight:bold}
</style></head><body><div id="stage"><div id="content"><!--content--><h1><b>ER</b> ตารางแพทย์เวร</h1>
<p class="date"><span>อัปเดต ${time} น.</span>${dateText || "&nbsp;"}</p>
${body}<!--/content--></div><div id="lost">ขาดการเชื่อมต่อ กำลังแสดงข้อมูลเดิม</div></div>
<script>${clientScript(turn)}</script></body></html>`;
}
