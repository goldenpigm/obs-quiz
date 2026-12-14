# Obs Quiz

เกมกดทายรูปแบบแข่งความเร็ว — Cloudflare Worker + Durable Object (1 ห้อง = 1 Durable Object), หน้าเว็บ Preact + TypeScript (Vite multi-page, 4 หน้า)

## รันในเครื่อง
```
npm install
cp .dev.vars.example .dev.vars      # แล้วแก้ค่า (ไฟล์นี้ไม่ขึ้น git)
npm run dev                         # http://127.0.0.1:8787/admin
```
- `DRIVE_FIXTURE=1` ใน `.dev.vars` = ใช้รายการรูปตัวอย่าง 12 รูปแทนการอ่าน Google Drive (ไม่ต้องมีเน็ต/โฟลเดอร์จริง) — **ห้องตั้งบน production**
- `npm run build` สร้างหน้าเว็บจาก `web/` ไปที่ `dist/` (`npm run dev` / `npm run deploy` เรียกให้เอง)
- ทดสอบ: `npm test` (ตรรกะเกม) · `npm run typecheck` (server + web) · `npm run e2e` (ต้องเปิด `npm run dev` ไว้ก่อน; ยิง WebSocket 12 เครื่องแย่งกดพร้อมกัน)

## โครงสร้าง
| ไฟล์ | หน้าที่ |
|---|---|
| `src/game.ts` | ตรรกะเกมทั้งหมดแบบฟังก์ชันล้วน (กดแย่ง, ล็อก, ย้อน, เข้าช้า, อันดับ) ไม่มี I/O |
| `src/room.ts` | Durable Object ของห้อง: WebSocket (Hibernation), เก็บสถานะ, alarm จับเวลา, presence |
| `src/index.ts` | Worker: ล็อกอิน PIN, สร้างห้อง, ตรวจ Drive, ส่งต่อ WebSocket, เสิร์ฟหน้าเว็บ |
| `src/drive.ts` | อ่านรายการรูปจากโฟลเดอร์ Drive (จุดสลับไปใช้ Drive API key) |
| `src/auth.ts` | คุกกี้เซสชัน Admin (HMAC, 1 ชั่วโมง) |
| `web/*.html` | จุดเข้า 4 หน้า (admin / lobby / game / player) เป็นเปลือกบางๆ โหลด `web/src/<หน้า>/main.tsx` |
| `web/src/<หน้า>/` | คอมโพเนนต์ Preact + CSS ของแต่ละหน้า (`admin`, `lobby`, `game`, `player`) |
| `web/src/lib/` | โค้ดใช้ร่วม: `net.ts` (WebSocket), `imgcache.ts` (แคชรูปใน Preview), `hooks.ts`, `types.ts`, `rank.ts` |
| `web/src/components/` | คอมโพเนนต์ร่วม (`Qr`, `Closed`) |
| `public/fonts/` | ฟอนต์ที่ Vite คัดลอกไป `dist/` |
| `dist/` | ผลลัพธ์ build ที่ Worker เสิร์ฟเป็น static assets (ไม่ขึ้น git) |

## ค่าลับ (secrets)
`ADMIN_PIN`, `SESSION_SECRET` — ในเครื่องอยู่ใน `.dev.vars`; ตอน deploy ตั้งด้วย `npx wrangler secret put ADMIN_PIN` / `SESSION_SECRET` (อย่าใส่ในโค้ด/แชท)
