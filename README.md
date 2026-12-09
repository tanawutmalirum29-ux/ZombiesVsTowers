# Zombies vs Towers

เกมป้องกันฐานสำหรับเบราว์เซอร์ ออกแบบใหม่จาก TowerVSZombie Gacha UX v10 เล่นด้วยเมาส์ สัมผัส หรือคีย์บอร์ด ใช้ภาษาไทยและเก็บความคืบหน้าในเบราว์เซอร์ของผู้เล่น

![ฐานป่าสนใน Zombies vs Towers](assets/art/outpost.webp)

## วิธีเล่น

1. จากศูนย์บัญชาการ กด **เข้าสนามรบ** เลือกช่องว่างหรือกด **วางป้อม** ผู้เล่นใหม่เริ่มด้วยป้อมพื้นฐาน 3 ป้อม
2. กด **เริ่มเวฟ** เมื่อพร้อม แตะศัตรูเพื่อโฟกัส แตะป้อมเพื่ออัปเกรด เปลี่ยนเป้าหมาย หรือคืนคลัง
3. กลับฐานเพื่อสุ่มป้อม รับเสบียงรายวัน ทำภารกิจ หรือวิวัฒนาการป้อม เวลาและการเกิดศัตรูพักเมื่อเปิดเมนู กลับฐาน หรือสลับแท็บ

เมื่อรีโหลด เกมจะเก็บทรัพยากร คลังป้อม ด่าน และป้อมที่วางแล้ว จากนั้นให้จัดแนวป้องกันก่อนเริ่มเวฟปัจจุบันใหม่ ข้อมูลบันทึกผูกกับเบราว์เซอร์และโดเมนที่เล่น

### โหมดท้าทาย

เลือก **โหมดท้าทาย** ที่ฐาน แต่ละรอบเริ่มจากเลเวลที่ยังไม่ผ่านบนสนามว่าง ใช้ป้อมที่เป็นเจ้าของทั้งในคลังและในสนามหลัก รวมถึงร่าง Evo ทุกป้อมเริ่มที่เลเวล 1 และใช้เหรียญท้าทายหรือเพชรท้าทายในการอัปเกรด สำหรับ One Tower เลือกได้ชนิดเดียวตลอดรอบและวางได้ครั้งละ 1 ป้อม กด **ออกจากชาเลนจ์** เพื่อดูรางวัลรวมที่ส่งกลับฐาน เวฟหลักที่พักไว้จะเล่นต่อได้จากจุดเดิม

One Tower, No Upgrade และ Speedrun มีเลเวลไม่จำกัดและบันทึกความคืบหน้าแยกกัน: ผ่านหนึ่งเวฟเท่ากับผ่านหนึ่งเลเวล ศัตรูแข็งแกร่งขึ้นทุกเลเวล มีบอสทุก 10 เลเวล รับเงินรางวัลเข้าฐานทันทีเมื่อผ่านเลเวลและเพชรในเวฟบอส Speedrun มีเวลาต่อเวฟ 45 วินาที (55 วินาทีสำหรับบอส) และจะเริ่มจับเวลาใหม่ทุกเลเวล เซฟเดิมใช้จำนวนเวฟสะสมเป็นจุดเริ่มต่อ เช่น ผ่าน 64 เวฟเริ่มเลเวล 65 โดยคงคะแนนระบบเดิมแยกไว้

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

## Cloudflare Workers (Static Assets)

สำหรับโปรเจกต์ Workers ที่เชื่อม GitHub ใน Cloudflare Dashboard ให้ใช้ Root directory `/`, Build command `npm run build` และ Deploy command `npx wrangler deploy` โดยใช้ `wrangler.jsonc` ที่กำหนด `assets.directory` เป็น `./dist` และหน้า 404 ของเกม ไม่ต้องใช้ Worker script หรือฐานข้อมูล Worker ที่ให้บริการเกมคือ `zombiesvstowers` บน [โดเมนเกม](https://zombiesvstowers.tanawutmalirum29.workers.dev/)

ทดสอบการตั้งค่าโดยไม่อัปโหลด:

```sh
npm ci
npm run build
npx wrangler deploy --dry-run
```

## Cloudflare Pages (ช่องทางเดิม)

`npm run build` สร้างเว็บสแตติกไว้ที่ `dist/` รวมฟอนต์และภาพในตัว เปิดเสิร์ฟผ่าน HTTP(S) เพื่อให้เบราว์เซอร์โหลด ES modules ได้ เอกสารออกแบบเดิมและเครื่องมือพัฒนาอยู่ภายนอกโฟลเดอร์เผยแพร่

Workflow **Game checks** ทำงานเมื่อเปิดหรืออัปเดต PR ส่วน **Deploy to Cloudflare Pages** เป็นช่องทางสำรองที่ไม่เปิดใช้งานอัตโนมัติโดยค่าเริ่มต้น เพราะ Cloudflare Workers Builds ที่เชื่อม GitHub เป็นช่องทางหลักอยู่แล้ว หากต้องการเผยแพร่ Pages ให้สั่ง Run workflow จาก Actions หรือกำหนด repository variable `CLOUDFLARE_PAGES_AUTO_DEPLOY=true` เพื่อเปิดการเผยแพร่เมื่อ push เข้า `main` หรือส่งแท็ก `deploy-*` โดยใช้

- `CLOUDFLARE_API_TOKEN` ใน Actions secrets ให้สิทธิ์ **Account → Cloudflare Pages → Edit** สำหรับบัญชีเป้าหมาย
- `CLOUDFLARE_ACCOUNT_ID` ใน Actions secrets หรือ variables

คำสั่ง `npm run deploy` ใช้ค่าทั้งสองจาก environment สร้างโปรเจกต์ Pages ชื่อ `zombies-vs-towers` เมื่อยังไม่มี และอัปโหลด `dist/` ไปยัง production branch `main` ดู URL ที่ Cloudflare ส่งกลับได้ในขั้นตอน **Build and publish game**

`wrangler.pages.jsonc` เก็บการตั้งค่า Pages แยกจาก Workers โดย `npm run deploy` และ GitHub Actions ใช้ไฟล์นี้ผ่าน `--config` โดยอัตโนมัติ หากเชื่อม Pages ผ่าน Git โดยตรง ให้ใช้ `npm run build` เป็น build command และ `dist` เป็น output directory ตาม Dashboard หรือใช้ GitHub Actions เดิม

ข้อมูลเกมเก็บใน localStorage ของโดเมนเดิม การเผยแพร่ Workers ไม่ได้ย้ายเซฟจาก `pages.dev` ไป `workers.dev` จึงควรใช้โดเมนเดิมหากต้องการเก็บความคืบหน้าของผู้เล่น
