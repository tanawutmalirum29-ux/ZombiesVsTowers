# Zombies vs Towers

เกมป้องกันฐานสำหรับเบราว์เซอร์ ออกแบบใหม่จาก TowerVSZombie Gacha UX v10 เล่นด้วยเมาส์ สัมผัส หรือคีย์บอร์ด ใช้ภาษาไทยและเก็บความคืบหน้าในเบราว์เซอร์ของผู้เล่น

![ฐานป่าสนใน Zombies vs Towers](assets/art/outpost.webp)

## วิธีเล่น

1. จากศูนย์บัญชาการ กด **เข้าสนามรบ** เลือกช่องว่างหรือกด **วางป้อม** ผู้เล่นใหม่เริ่มด้วยป้อมพื้นฐาน 3 ป้อม
2. กด **เริ่มเวฟ** เมื่อพร้อม แตะศัตรูเพื่อโฟกัส แตะป้อมเพื่ออัปเกรด เปลี่ยนเป้าหมาย หรือคืนคลัง
3. กลับฐานเพื่อสุ่มป้อม รับเสบียงรายวัน ทำภารกิจ หรือวิวัฒนาการป้อม เวลาและการเกิดศัตรูพักเมื่อเปิดเมนู กลับฐาน หรือสลับแท็บ

เมื่อรีโหลด เกมจะเก็บทรัพยากร คลังป้อม ด่าน และป้อมที่วางแล้ว จากนั้นให้จัดแนวป้องกันก่อนเริ่มเวฟปัจจุบันใหม่ ข้อมูลบันทึกผูกกับเบราว์เซอร์และโดเมนที่เล่น

## พัฒนาและทดสอบ

ใช้ Node.js 24 และ npm

```sh
npm ci
npm run dev
```

เปิด <http://127.0.0.1:3000> หากต้องการเปลี่ยนพอร์ตให้ตั้ง `PORT`

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Playwright ทดสอบ build จริงทั้งจอมือถือและเดสก์ท็อป ตั้ง `CHROMIUM_PATH` ได้หากต้องการใช้ Chromium ที่ติดตั้งไว้ ตัวจำลองบาลานซ์ใน `devtools/topic7_validation.js` รันด้วย Node ได้โดยตรง

## Cloudflare Pages

`npm run build` สร้างเว็บสแตติกไว้ที่ `dist/` รวมฟอนต์และภาพในตัว เปิดเสิร์ฟผ่าน HTTP(S) เพื่อให้เบราว์เซอร์โหลด ES modules ได้ เอกสารออกแบบเดิมและเครื่องมือพัฒนาอยู่ภายนอกโฟลเดอร์เผยแพร่

Workflow **Game checks** ทำงานเมื่อเปิดหรืออัปเดต PR ส่วน **Deploy to Cloudflare Pages** เผยแพร่เมื่อ push เข้า `main` ส่งแท็ก `deploy-*` หรือสั่งรันจาก Actions โดยใช้

- `CLOUDFLARE_API_TOKEN` ใน Actions secrets ให้สิทธิ์ **Account → Cloudflare Pages → Edit** สำหรับบัญชีเป้าหมาย
- `CLOUDFLARE_ACCOUNT_ID` ใน Actions secrets หรือ variables

คำสั่ง `npm run deploy` ใช้ค่าทั้งสองจาก environment สร้างโปรเจกต์ Pages ชื่อ `zombies-vs-towers` เมื่อยังไม่มี และอัปโหลด `dist/` ไปยัง production branch `main` ดู URL ที่ Cloudflare ส่งกลับได้ในขั้นตอน **Build and publish game**

สำหรับการเชื่อม Pages ผ่าน Git โดยตรง ให้เลือก repo นี้ ใช้ `npm run build` เป็น build command และ `dist` เป็น output directory
