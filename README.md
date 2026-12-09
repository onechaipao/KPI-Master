# KPI Master

ระบบบันทึกและประเมินผล KPI (หน้าเว็บ static + ฐานข้อมูล Supabase)

## ติดตั้ง
1. Supabase: สร้างโปรเจกต์ใหม่ > SQL Editor > รัน `supabase/schema.sql`
   (ถ้าอยากลองกับข้อมูลตัวอย่าง รัน `supabase/sample_data.sql` ต่อ)
2. Supabase > Authentication > Sign In / Providers > Email: ปิด "Confirm email"
3. แก้ `web/config.js` ใส่ SUPABASE_URL, SUPABASE_ANON_KEY และ LOGIN_EMAIL_DOMAIN (โดเมนบริษัท)
4. Cloudflare > Workers & Pages > Create > Import a repository > เลือก repo นี้
   Build command: เว้นว่าง · Deploy command: `npx wrangler deploy` (ระบบอ่าน `wrangler.jsonc` เอง)
   (ถ้าใช้ Netlify: Add new site > เลือก repo นี้ ระบบอ่าน `netlify.toml` เอง)
5. สร้างผู้ดูแลระบบคนแรก: SQL Editor รัน `select create_first_admin('ADM-001','ชื่อผู้ดูแล');`
   ได้ PIN มา > เปิดเว็บ > "เปิดใช้งานบัญชีครั้งแรก" > ใส่รหัส + PIN + ตั้งรหัสผ่าน
