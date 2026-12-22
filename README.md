# SIM Squirrel: โปรเจกต์สำหรับ Google AI Studio

โปรเจกต์เว็บขนาดเล็ก (Vite + React + TypeScript + three.js) ที่มี SIM Squirrel พร้อมใช้
เตรียมไว้ให้ push ขึ้น GitHub แล้ว import เข้า Google AI Studio (Build mode) ด้วย **+ → Import from GitHub**

ในหน้าเดโมมีสองส่วน
- **ฉาก 3D:** กระรอกตัวเต็มพร้อมขนในฉากป่า คลิกพื้นให้เดินไปหา หมุนกล้องได้ และมีปุ่มครบทุกท่า ช่วง 1 ธ.ค. ถึง 1 ม.ค. ฉากมีหิมะและน้องซิมใส่ชุดคริสต์มาสเอง
- **วิดเจ็ตทักทาย:** โผล่ขึ้นมาที่มุมขวาล่างพร้อมข้อความ แล้วเลื่อนหายไปเอง

## โครงสร้าง

| ไฟล์ | คืออะไร |
|---|---|
| `src/sim/squirrel.js`, `src/sim/widget.js`, `src/sim/scene.js` | โมดูลตัวละคร วิดเจ็ต และฉากป่า (มี shader ขนอยู่ข้างใน) **ห้ามแก้** |
| `src/sim/*.d.ts` | type ของไฟล์ข้างบน เพื่อให้ TypeScript และ Gemini รู้ว่ามีฟังก์ชันอะไรให้ใช้ |
| `src/sim/models.ts` | ตำแหน่งไฟล์โมเดล โหลดจาก `public/models/` ก่อน ถ้าไม่มีจะใช้ `CDN_BASE` แทน |
| `src/components/SquirrelStage.tsx` | component ฉาก 3D (`onReady` จะส่งตัวกระรอกกลับมาให้สั่งงาน) |
| `src/hooks/useSimMascot.ts` | hook ของวิดเจ็ต คืนค่าเป็นฟังก์ชัน `greet(message, { anim, duration, mouth })` |
| `src/App.tsx` | หน้าเดโม |
| `public/models/` | `SIM_Squirrel.glb` (11 MB, ตัวเต็ม), `SIM_Squirrel_widget.glb` (2.5 MB, Draco) และ `SIM_Christmas.glb` (0.1 MB, ชุดคริสต์มาส โหลดเฉพาะช่วงเทศกาล) |
| `docs/` | หน้าเล่นกับน้องซิมสำหรับนักศึกษา เปิดที่ https://erbre120.github.io/sim-squirrel/ (GitHub Pages) |

## ขั้นตอน

### 1. สร้าง repo บน GitHub แล้ว push โฟลเดอร์นี้

สร้าง repo ใหม่บน github.com ก่อน ถ้าจะใช้ jsDelivr ในข้อ 2 ต้องเป็น **public**
จากนั้นรันคำสั่งเหล่านี้ทีละบรรทัด

```bash
cd ai-studio
```

```bash
git init && git add . && git commit -m "SIM Squirrel starter"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/<ชื่อผู้ใช้>/<ชื่อ-repo>.git
```

```bash
git push -u origin main
```

### 2. ลิงก์สำรองของโมเดล (ตั้งไว้แล้ว)

ยังไม่แน่ใจว่า AI Studio เก็บไฟล์ binary อย่าง `.glb` ไว้ตอน import หรือไม่
จึงตั้ง `CDN_BASE` ใน `src/sim/models.ts` ให้ชี้ไปที่ jsDelivr ของ repo นี้แล้ว
ถ้าย้ายไป repo อื่น ให้แก้ลิงก์นี้ตามด้วย

```ts
export const CDN_BASE = 'https://cdn.jsdelivr.net/gh/<ชื่อผู้ใช้>/<ชื่อ-repo>@main/public/models/';
```

ข้อควรรู้: ไฟล์ใน repo แบบ public ใครก็ดาวน์โหลดได้

### 3. Import เข้า AI Studio

1. เปิด AI Studio แล้วไปที่ **Build**
2. ในช่องพิมพ์ กดปุ่ม **+** แล้วเลือก **Import from GitHub** จากนั้นเลือก repo นี้
3. พิมพ์ prompt แรกเพื่ออธิบายโปรเจกต์ให้ Gemini เช่น

```text
This project has a 3D squirrel mascot built with three.js 0.170.0.
Keep src/sim/squirrel.js, src/sim/widget.js and src/sim/scene.js unchanged (they contain custom fur shaders);
use them through their .d.ts types.
- <SquirrelStage modelUrl onReady={(sim) => ...}> renders the full 3D scene.
  sim.play('SIM_Idle' | 'SIM_Wave' | 'SIM_Walk' | 'SIM_Cheer' | 'SIM_Think' | 'SIM_Curious' | 'SIM_Point'
           | 'SIM_Nod' | 'SIM_Shrug' | 'SIM_Shy' | 'SIM_Sleep' | 'SIM_SixSeven' | 'SIM_Prowl' | 'SIM_Scamper'
           | 'SIM_Eat' | 'SIM_Wai' | 'SIM_Ultra' | 'SIM_TailFlick' | 'SIM_MiniHeart');
  sim.goTo(x, z) walks there (scampers on all fours when it is far); sim.lookAt(vector3) follows a point;
  sim.setOutfit('auto' | 'christmas' | 'none'): auto = Christmas outfit from 1 Dec to 1 Jan.
  sim.setMouth('auto' | 'smile' | 'grin'): closed smile, the iconic open grin, or auto (grin for SIM_Cheer).
- useSimMascot() returns greet(message, { anim, duration, mouth }) for the bottom-right greeting widget.
- Model files are resolved by src/sim/models.ts.
Now: <อธิบายสิ่งที่อยากให้สร้าง เช่น "a quiz app where the squirrel cheers on correct answers">
```

ถ้าหลัง import ตัวละครไม่ขึ้นและ console เขียนว่า `not found` แปลว่าไฟล์ `.glb` ไม่ได้ถูกนำเข้ามาด้วย ให้ทำข้อ 2

### ทดสอบบนเครื่องตัวเอง (ไม่บังคับ)

```bash
npm install
```

```bash
npm run dev
```

แล้วเปิด URL ที่ขึ้นมา (ปกติคือ http://localhost:5173)

## ข้อควรรู้

- **ต้องเปิด antialias:** renderer ต้องสร้างด้วย `{ antialias: true }` เพราะขนใช้ MSAA ทำปลายขนให้นุ่ม
- **ไฟล์ widget ต้องโหลดตัวถอด Draco:** ครั้งแรกจะดึงจาก `https://www.gstatic.com/draco/...` จึงต้องต่อเน็ต
- **ไฟล์ต้นฉบับอยู่ที่โปรเจกต์หลัก:** `squirrel.js`, `widget.js`, `scene.js` และไฟล์ `.glb` ถูกคัดลอกมาจากโฟลเดอร์ `web/` ถ้าแก้หรือ export ใหม่ ให้คัดลอกมาทับอีกครั้ง
