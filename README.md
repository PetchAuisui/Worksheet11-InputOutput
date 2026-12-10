# ใบงานที่ 11 ข้อมูลเข้า–ข้อมูลออก (ระบบรถยนต์อัตโนมัติ)

[![Deploy](https://github.com/PetchAuisui/Worksheet11-InputOutput/actions/workflows/deploy.yml/badge.svg)](https://github.com/PetchAuisui/Worksheet11-InputOutput/actions/workflows/deploy.yml)

Web app ใบงานสำหรับแผนการจัดการเรียนรู้ เรื่อง การระบุข้อมูลเข้า ข้อมูลออก และเงื่อนไขของปัญหา
รายวิชาเทคโนโลยีและวิทยาการคำนวณ (ว30106) ชั้น ม.4

นักเรียนนำข้อความใน 12 กล่อง ไปวางในช่อง **ข้อมูลเข้า** และ **ข้อมูลออก** ของ 6 หัวข้อ
(ระยะห่างระหว่างรถยนต์, คนกำลังเดินข้ามถนน, สัญญาณไฟ, ทางโค้ง เส้นถนน, แสง, เสียงสั่ง)

## ลิงก์

- ใบงานสำหรับนักเรียน: https://petchauisui.github.io/Worksheet11-InputOutput/
- หน้ารวมคะแนนสำหรับครู (ต้องเข้าสู่ระบบ): https://petchauisui.github.io/Worksheet11-InputOutput/teacher.html
- ระบบเก็บคะแนน (Vercel): https://worksheet11-scores.vercel.app/api/health

## การใช้งาน

- **นักเรียน**: กรอกชื่อ ห้อง (ช่องชั้นล็อกเป็น ม.4/ ไว้แล้ว) เลขที่ → แตะกล่องข้อความแล้วแตะช่องในตาราง (หรือลากด้วยเมาส์) → กด **ส่งงาน**
- **เวลา 5 นาที (ล็อกไว้)**: เริ่มนับเมื่อกด "เริ่ม" หรือเมื่อวางกล่องแรก
  หมดเวลาแล้วยังส่งได้ แต่ปุ่มจะเปลี่ยนเป็น **ส่งงาน (Late)** และงานนั้นนับเป็น **Late**
- **ผลการตรวจ**: คะแนน 12 ช่อง สถานะการส่ง (ตรงเวลา / Late) ระดับ S1 (ตรวจใบงาน) และ A1 (เวลาในการส่งงาน)
- **แก้ช่องที่ผิด**: ส่งซ้ำได้ ระบบเก็บผลครั้งแรกเป็นผลทางการ
- **ฉากจำลอง**: กดหัวข้อในตารางเพื่อดูสถานการณ์ เมื่อตอบถูก รถจะทำตามข้อมูลออกให้ดู
- **สำหรับครู**: การ์ด "เข้าสู่ระบบครู" ใต้กล่องข้อความ พาไปหน้ารวมคะแนน (หน้านักเรียนไม่มีปุ่มเฉลยแล้ว)

งานของนักเรียนบันทึกไว้ในเบราว์เซอร์เครื่องนั้น รีเฟรชหน้าแล้วไม่หาย
เมื่อกดส่งงาน คะแนนจะถูกส่งไปที่ระบบเก็บคะแนนด้วย ถ้าเน็ตหลุด บัตรผลจะมีปุ่ม "ส่งอีกครั้ง"

## หน้ารวมคะแนนสำหรับครู (`teacher.html`)

ครูต้อง **เข้าสู่ระบบ** ก่อนเห็นคะแนน มีบัญชีเดียว ไม่มีหน้าสมัคร

- ชื่อผู้ใช้ `Teacher` (พิมพ์ตัวเล็กหรือใหญ่ก็ได้) รหัสผ่านถามผู้ดูแลเว็บ (ไม่เก็บไว้ใน repo นี้)
- เข้าสู่ระบบแล้วอยู่ได้ 12 ชั่วโมง หรือจนกว่าจะปิดแท็บ / กด "ออกจากระบบ"
- ใส่รหัสผ่านผิด 5 ครั้งติด ต้องรอ 5 นาที
- รหัสผ่านเก็บแบบ hash (scrypt) ไม่มีใครอ่านรหัสผ่านจริงได้

**เปลี่ยนรหัสผ่าน** (ปลดล็อกบัญชีด้วย) รันในเครื่องที่ล็อกอิน Vercel CLI ไว้ แล้วพิมพ์รหัสใหม่ตอนที่ถาม:

```bash
cd backend
npx vercel env pull .env.local
node --env-file=.env.local scripts/set-teacher.mjs
```

หลังเข้าสู่ระบบจะเห็น ร้อยละที่ผ่าน S1 คะแนนเฉลี่ย จำนวนที่ส่ง Late หัวข้อที่ตอบผิดบ่อย และรายชื่อนักเรียนทุกคน
เลือกห้อง ค้นหาชื่อ คัดลอกไปวางใน Excel ได้ หน้าอัปเดตเองทุก 30 วินาที

ปุ่ม **ดาวน์โหลด Excel** ให้ไฟล์ .xlsx ของห้องที่เลือก (เลือก "ทุกห้อง" จะได้ 1 ชีตต่อห้อง)
มีเลขที่ ชื่อ คะแนน ระดับ S1/A1 ผ่านหรือไม่ เวลาที่ใช้ สถานะการส่ง (ตรงเวลา / Late) และช่องที่ถูก (1) / ผิด (0) ทั้ง 12 ช่อง

- คะแนนคิดจากการส่งครั้งแรก ส่งแก้ภายหลังแสดงในคอลัมน์ "ส่งแก้"
- เซิร์ฟเวอร์ตรวจคะแนนและตัดสิน Late เอง ไม่เชื่อคะแนนหรือเวลาจำกัดที่เบราว์เซอร์ส่งมา

## ระบบเก็บคะแนน (`backend/`)

Vercel Functions + Vercel Blob (แบบ private) โปรเจกต์ `worksheet11-scores`

| API | ใช้ทำอะไร |
|---|---|
| `POST /api/submit` | นักเรียนส่งงาน (ตรวจคะแนนและ Late ที่เซิร์ฟเวอร์) |
| `POST /api/login` | เข้าสู่ระบบ ได้ token อายุ 12 ชั่วโมง |
| `GET /api/me` | ตรวจว่า token ยังใช้ได้ |
| `GET /api/results` | คะแนนทั้งหมด (ต้องมี `Authorization: Bearer <token>`) |
| `GET /api/health` | สถานะการตั้งค่า (ไม่เปิดเผยค่าลับ) |

| ตัวแปรบน Vercel | ใช้ทำอะไร |
|---|---|
| `SESSION_SECRET` | กุญแจเซ็น token เข้าสู่ระบบ (สุ่มยาว 32 ตัวขึ้นไป) เปลี่ยนค่า = ครูทุกคนต้องเข้าสู่ระบบใหม่ |
| `BLOB_READ_WRITE_TOKEN` | Vercel ใส่ให้เองตอนเชื่อม Blob store |
| `ALLOWED_ORIGINS` | (ไม่บังคับ) เว็บที่เรียก API ได้ ค่าเริ่มต้นคือ GitHub Pages และ localhost:8811 |

เปลี่ยนค่าที่ Vercel → Project → Settings → Environment Variables แล้ว deploy ใหม่

## CI/CD (GitHub Actions)

```
push / pull request ─► CI: syntax check · site tests · API tests · npm audit
push ไป main ───────► CI ─► Deploy API (Vercel, เมื่อ backend/ เปลี่ยน) ─► Deploy site (GitHub Pages) ─► Smoke test ของจริง
```

- `.github/workflows/ci.yml` ทดสอบทุก PR และทุก branch
- `.github/workflows/deploy.yml` deploy เมื่อ push ไป `main` เท่านั้น และ deploy ทีละรอบ
  - API ขึ้นก่อนหน้าเว็บ หน้าเว็บจึงไม่เรียก API ที่ยังไม่มี
  - GitHub Pages ได้เฉพาะ `index.html`, `teacher.html`, `css/`, `js/` ไม่มีโค้ด backend
  - ลิงก์ไฟล์ js/css ในหน้าเว็บได้เลข commit ต่อท้าย (`?v=1a2b3c4`, `scripts/stamp.mjs`) เบราว์เซอร์จึงไม่เอาสคริปต์เก่าที่แคชไว้มาใช้กับหน้าใหม่
  - Smoke test (`scripts/smoke.mjs`) ตรวจเว็บจริงหลัง deploy: health, ต้องเข้าสู่ระบบก่อนดูคะแนน, CORS, ไฟล์บนเว็บตรงกับ commit
  - สั่ง deploy เองได้ที่แท็บ Actions → Deploy → Run workflow
- `.github/dependabot.yml` เปิด PR อัปเดต package และ actions ทุกสัปดาห์ (CI ทดสอบให้ก่อน)

**ให้ CI deploy API ได้** ต้องมีค่าเหล่านี้ใน GitHub repo → Settings → Secrets and variables → Actions

| ชื่อ | ชนิด | ค่า |
|---|---|---|
| `VERCEL_TOKEN` | Secret | สร้างที่ vercel.com → Account Settings → Tokens |
| `VERCEL_ORG_ID` | Variable | `orgId` ใน `backend/.vercel/project.json` |
| `VERCEL_PROJECT_ID` | Variable | `projectId` ใน `backend/.vercel/project.json` |

ถ้ายังไม่มี `VERCEL_TOKEN` ขั้น Deploy API จะขึ้นคำเตือนแล้วข้ามไป (หน้าเว็บยัง deploy ตามปกติ)

## พัฒนาในเครื่อง

```bash
npm --prefix backend ci        # ครั้งแรก
npm run lint                   # ตรวจ syntax ทุกไฟล์
npm run test:all               # เทสหน้าเว็บ + API
npm --prefix backend run dev   # API ในเครื่อง http://127.0.0.1:8812 (เก็บข้อมูลในหน่วยความจำ, ล็อกอิน teacher / dev-teacher-pass)
python3 -m http.server 8811    # หน้าเว็บ http://127.0.0.1:8811
```

ตอนทดสอบในเครื่อง ให้เปลี่ยน `api` ใน `js/data.js` เป็น `http://127.0.0.1:8812` ชั่วคราว
(เทส `the committed page talks to the live API over https` จะไม่ให้ commit ค่านี้ขึ้นไป)

## ปรับแก้

- ข้อความใบงาน เกณฑ์ระดับ เวลา และที่อยู่ระบบเก็บคะแนน (`api`) อยู่ใน `js/data.js`
- ถ้าแก้คำตอบ เพิ่มหัวข้อ หรือเปลี่ยนเวลา ต้องแก้ `KEYS` / `MINUTES` ใน `backend/lib/common.js` ให้ตรงกัน (เทสจะเตือนถ้าไม่ตรง)
- หน้าตาอยู่ใน `css/style.css` และ `css/teacher.css`
