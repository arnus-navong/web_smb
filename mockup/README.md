# RUD224 Stock Billing (MSB)

**Mungkang Stock Billing (MSB)** เป็นต้นแบบเว็บแอปพลิเคชันเชิงโต้ตอบ (Interactive UI Mockup) สำหรับระบบบริหารจัดการคลังสินค้าเครื่องเขียนและการออกเอกสารทางการค้าแบบครบวงจร ของ **บริษัท เจริญทรัพย์มั่งคั่ง จำกัด** (จ. ภูเก็ต)

ระบบถูกออกแบบในโทนสี **Deep Navy & Steel Blue** รองรับการใช้งานแบบ Responsive ทั้งบน Desktop, Tablet และ Mobile โดยทุกหน้าจอแชร์สถานะข้อมูลร่วมกันแบบ Real-time ผ่าน `localStorage` ทำให้สามารถทดลองใช้งานตั้งแต่การล็อกอิน, จัดการสต็อกเป็นแพ็ค, จัดการลูกค้า, ออกบิลคำนวณ VAT, พิมพ์เอกสาร ไปจนถึงดูรายงานเปรียบเทียบยอดขาย (YoY) ได้ทันทีบนเบราว์เซอร์

---

## ฟีเจอร์หลักตามหน้าจอ (Modules)

### 1. เข้าสู่ระบบ (`login.html`)
- รองรับการจำลองสิทธิ์ผู้ใช้งาน **4 แผนก (4-Role RBAC)** พร้อมปุ่มคลิกเลือกบทบาทเพื่อกรอกข้อมูลอัตโนมัติ
- มีทางลัดเข้าชมทุกหน้าจอโดยตรงสำหรับผู้ตรวจงาน/ทดสอบ UI

| บทบาท (Role) | แผนก | อีเมลทดลอง | รหัสผ่าน | ขอบเขตสิทธิ์จริงในระบบ (RBAC) |
| :--- | :--- | :--- | :--- | :--- |
| **Admin** | ผู้ดูแลระบบ | `admin@mungkang.co.th` | `msb@2026` | จัดการระบบทั้งหมด, ผู้ใช้และสิทธิ์, Audit Log, Backup & Restore และเข้าถึงได้ทุกโมดูล/เอกสาร |
| **Sale Marketing** | ฝ่ายขายและการตลาด | `sale@mungkang.co.th` | `msb@2026` | เช็คสต็อก (ดูอย่างเดียว), ออกใบเสนอราคา (`QT`), จัดการลูกค้า และดูรายงานยอดขาย |
| **Store** | ฝ่ายคลังสินค้า | `store@mungkang.co.th` | `msb@2026` | รับสินค้าเข้าสต็อก, ระบุล็อต (`Lot`), แจ้งเตือนของใกล้หมด และออกใบส่งสินค้า (`DO`) |
| **Accounting** | ฝ่ายบัญชีและการเงิน | `account@mungkang.co.th` | `msb@2026` | ออกใบเสร็จ/ใบกำกับภาษี (`IV`) และใบแจ้งหนี้ (`INV`), ตรวจสอบ VAT และดูรายงานยอดขาย |

> **หมายเหตุ:** สามารถสลับบทบาทผู้ใช้งานได้ตลอดเวลาจากเมนู Role Switcher บริเวณด้านล่างของ Sidebar ในทุกหน้า

---

### 2. ภาพรวมระบบ (`overview.html`)
- **KPI Cards:** แสดงยอดขายสุทธิ, จำนวนเอกสารและยอด VAT สะสม, สต็อกสินค้าพร้อมขายรวม (แพ็ค) และจำนวนสินค้าใกล้หมด (ต่ำกว่า Reorder Point)
- **กราฟวิเคราะห์:** แนวโน้มยอดขายรายเดือน (2026 vs 2025) เลือกดูได้ทั้งแบบ 6 เดือนและ 12 เดือน พร้อมกราฟสัดส่วนเอกสารทั้ง 4 ประเภท
- **รายการแจ้งเตือน & บิลล่าสุด:** แสดงรายการสินค้าที่ควรเติมสต็อกด่วน และตารางบิลล่าสุดที่สามารถกรองตามประเภทเอกสารและกดพรีวิว/พิมพ์ได้ทันที

---

### 3. ออกบิลและเอกสารการค้า (`billing.html`) — Core Module
- **รองรับเอกสาร 4 ประเภท พร้อมรันเลขที่เอกสารอัตโนมัติ:**
  - `IV` — **ใบกำกับภาษี / ใบเสร็จรับเงิน** (ตัดสต็อกเป็นแพ็คอัตโนมัติ)
  - `QT` — **ใบเสนอราคา** (ยังไม่ตัดสต็อก)
  - `DO` — **ใบส่งสินค้า** (ตัดสต็อกเป็นแพ็คอัตโนมัติ)
  - `INV` — **ใบแจ้งหนี้ / Invoice** (ตัดสต็อกเป็นแพ็คอัตโนมัติ)
- **ตัดสต็อกเป็นแพ็คแบบ Real-time:** ตรวจสอบยอดคงคลังก่อนยืนยันบิล ป้องกันการตัดสต็อกเกินจำนวนที่มี และบันทึกประวัติการเคลื่อนไหวลงคลังสินค้าทันที
- **คำนวณ VAT 7% ครบ 3 รูปแบบ:**
  - **Exclude VAT** (VAT นอก +7%)
  - **Include VAT** (VAT ใน รวม 7%)
  - **No VAT** (ไม่มี VAT 0%)
- **ส่วนลด & ตัวอักษรภาษาไทย:** รองรับส่วนลดรายรายการและส่วนลดท้ายบิล พร้อมแปลงยอดเงินสุทธิเป็นคำอ่านภาษาไทยอัตโนมัติ
- **พรีวิวและพิมพ์เอกสาร (Print / PDF):** หน้าต่างพรีวิวเอกสารทางการค้าพร้อม Print Stylesheet สำหรับสั่งพิมพ์หรือบันทึกเป็น PDF

---

### 4. คลังสินค้า (`stock-product.html`)
- **จัดการสินค้าแบบแพ็คและล็อต (Pack & Lot Tracking):** แสดงรหัส SKU, หมวดหมู่เครื่องเขียน, เลข Lot/Batch, ขนาดบรรจุ (ชิ้น/แพ็ค), คงเหลือ (แพ็ค), ต้นทุน/ราคาขาย และสถานะสต็อก
- **ค้นหาและกรองข้อมูล:** ค้นหาตามชื่อ/SKU/Lot พร้อมกรองตามหมวดหมู่และสถานะสต็อก (ปกติ, ใกล้หมด, หมดสต็อก)
- **เพิ่ม/แก้ไขสินค้า และปรับปรุงสต็อก:** รองรับการเพิ่มรายการสินค้าใหม่ รับเข้าคลัง และปรับยอดสต็อก
- **Stock Movement Ledger:** แท็บประวัติการรับเข้า (`IN`) และการตัดสต็อกอัตโนมัติจากการออกบิล (`OUT`) พร้อมเอกสารอ้างอิงและผู้ดำเนินการ

---

### 5. ข้อมูลลูกค้าและผู้ติดต่อ (`customer-contact.html`)
- จัดเก็บฐานข้อมูลลูกค้าทั้ง **นิติบุคคล** และ **บุคคลธรรมดา** พร้อมเลขประจำตัวผู้เสียภาษี 13 หลัก, สาขา, ที่อยู่ออกใบกำกับภาษี, เครดิตเทอม และข้อมูลผู้ติดต่อหลัก (เบอร์โทร, อีเมล, Line ID)
- แสดงยอดสั่งซื้อสะสมและประวัติบิลของลูกค้าแต่ละรายที่เชื่อมโยงกับหน้า Billing โดยตรง พร้อมปุ่มเพิ่ม/แก้ไขข้อมูลลูกค้า

---

### 6. รายงานเปรียบเทียบยอดขาย (`compare-report.html`)
- เปรียบเทียบยอดขายสินค้าชนิดเดียวกันแบบ **Year-over-Year (2026 vs 2025)** ทั้งแบบรายเดือนและสรุปรวมทั้งปี
- กรองข้อมูลตามหมวดหมู่สินค้าและช่วงวันที่ พร้อมแสดงกราฟแท่งเปรียบเทียบ YoY, กราฟสัดส่วนยอดขายรายหมวดหมู่, กำไรขั้นต้นโดยประมาณ และประมาณการภาษีขาย (Output VAT 7%)
- รองรับการส่งออกตารางรายงานเป็นไฟล์ **CSV (`Export CSV`)** *(เข้าถึงได้เฉพาะ Admin, Sale Marketing และ Accounting)*

---

### 7. จัดการระบบและผู้ดูแล (`admin-system.html`) — Admin เท่านั้น
- **Users & RBAC Matrix:** เพิ่ม/แก้ไขบัญชีผู้ใช้, กำหนดบทบาท, ระงับ/เปิดใช้งานบัญชี และดูตารางสรุปสิทธิ์ทั้ง 4 บทบาท
- **System Audit Log:** บันทึกกิจกรรมสำคัญทั้งหมดแบบ Real-time (การเข้าสู่ระบบ, สลับบทบาท, ออกเอกสาร, ปรับสต็อก, การถูกปฏิเสธสิทธิ์ และการสำรองข้อมูล) พร้อมค้นหาและกรองตามโมดูล
- **Backup & Restore:** สำรองฐานข้อมูลทั้งหมดเป็นไฟล์ `.json`, กู้คืนข้อมูลจากไฟล์ Backup, ดูประวัติการสำรองข้อมูล และรีเซ็ตระบบเป็นค่าเริ่มต้น

---

## เทคโนโลยีที่ใช้ (Tech Stack)

- **Frontend:** HTML5, Vanilla JavaScript (ES6+)
- **Styling:** [Tailwind CSS v3](https://tailwindcss.com/) (`tailwindcss ^3.4.17`) + Custom Theme (`assets/msb-theme.css`)
- **Icons:** [Lucide Icons](https://lucide.dev/) (`lucide ^0.468.0`, bundled ที่ `assets/lucide.min.js`)
- **Charts:** [Chart.js](https://www.chartjs.org/) (ผ่าน CDN ในหน้า Overview และ Compare Report)
- **Typography:** IBM Plex Sans Thai & Plus Jakarta Sans (Google Fonts)
- **State Persistence:** Browser `localStorage` (Key: `msb_app_state_v2`)

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
web_smb/
├── login.html                                    # หน้าเข้าสู่ระบบ (4-Role RBAC)
├── overview.html                                 # หน้าแดชบอร์ดภาพรวมระบบ
├── billing.html                                  # หน้าออกบิล / ใบกำกับภาษี / คำนวณ VAT
├── stock-product.html                            # หน้าจัดการคลังสินค้า (แพ็ค / Lot / Movement)
├── customer-contact.html                         # หน้าจัดการลูกค้าและผู้ติดต่อ
├── compare-report.html                           # หน้ารายงานเปรียบเทียบยอดขาย YoY & Export CSV
├── admin-system.html                             # หน้าจัดการระบบสำหรับ Admin (ผู้ใช้, Audit Log, Backup)
├── assets/
│   ├── msb-store.js                              # Data Store, ข้อมูลเดโม, คำนวณ VAT, ตัดสต็อก, localStorage
│   ├── msb-shell.js                              # Layout Shell (Sidebar, Topbar, Toast, Print Preview Modal)
│   ├── msb-theme.css                             # ตัวแปรสีธีม, สไตล์เสริม และ Print Stylesheet
│   ├── tailwind.css                              # ไฟล์ CSS ที่บิลด์จาก Tailwind CSS
│   └── lucide.min.js                             # ไลบรารีไอคอน Lucide แบบ Offline
├── src/
│   └── input.css                                 # ไฟล์ต้นทางสำหรับ Tailwind CSS
├── tailwind.config.js                            # การตั้งค่าธีมสี (navy / steel) และฟอนต์ของ Tailwind
├── package.json                                  # สคริปต์บิลด์ CSS และ Dev Dependencies
├── msb_logo.jpg                                  # โลโก้หลักของระบบ MSB
├── SMBlogo.jpeg                                  # โลโก้ประกอบ
├── Customer_Requirement_MSB_v2.{docx,pdf}        # เอกสารความต้องการของลูกค้า (Requirements)
├── Project_Plan_Charoensup_Mungkang_v5.{docx,pdf}# เอกสารแผนการดำเนินงานโครงการ (Project Plan)
└── Untitled Diagram-*.drawio.png                 # แผนภาพออกแบบระบบ (Use Case, Auth, Billing, Document, Inventory, Reporting)
```

---

## วิธีเริ่มต้นใช้งาน (Getting Started)

### 1. เปิดใช้งานทันที (ไม่ต้องตั้งค่า Backend)
ไฟล์ `assets/tailwind.css` และ `assets/lucide.min.js` ถูกเตรียมไว้พร้อมใช้งานแล้ว สามารถเปิดไฟล์ `login.html` (หรือหน้าใดก็ได้) ด้วยเว็บเบราว์เซอร์ได้ทันที

> **แนะนำ:** เพื่อประสบการณ์ที่ดีที่สุดควรเปิดผ่าน Local Web Server เช่น VS Code Extension **Live Server** หรือรันคำสั่ง:
> ```bash
> npx serve .
> ```

### 2. การพัฒนาและบิลด์ Tailwind CSS (สำหรับนักพัฒนา)
หากมีการแก้ไขคลาส Tailwind ในไฟล์ `.html` หรือ `assets/*.js` ให้ติดตั้ง Dependency และรันสคริปต์บิลด์ CSS:

```bash
# ติดตั้ง dependencies
npm install

# บิลด์ไฟล์ assets/tailwind.css แบบ minify
npm run build:css

# หรือรันโหมด watch เพื่อบิลด์อัตโนมัติขณะแก้ไขไฟล์
npm run watch:css
```

### 3. การรีเซ็ตข้อมูลเดโม
หากต้องการล้างบิล สต็อก หรือลูกค้าที่ทดลองแก้ไขให้กลับสู่ค่าเริ่มต้น สามารถทำได้ 2 วิธี:
1. กดปุ่มไอคอน **รีเซ็ต** (`rotate-ccw`) ที่มุมล่างขวาของ Sidebar
2. ลบคีย์ `msb_app_state_v2` ใน `localStorage` ของเบราว์เซอร์แล้วรีเฟรชหน้าจอ

---

## เอกสารและแผนภาพประกอบโครงการ

ภายใน Repository นี้มีเอกสารวิเคราะห์และออกแบบระบบครบชุด ได้แก่:
- **Customer Requirement:** `Customer_Requirement_MSB_v2.pdf` / `.docx`
- **Project Plan:** `Project_Plan_Charoensup_Mungkang_v5.pdf` / `.docx`
- **System Diagrams:**
  - `Untitled Diagram-Use Case.drawio.png`
  - `Untitled Diagram-Auth & User System.drawio.png`
  - `Untitled Diagram-Billing System.drawio.png`
  - `Untitled Diagram-Document System.drawio.png`
  - `Untitled Diagram-Inventory System.drawio.png`
  - `Untitled Diagram-Reporting System.drawio.png`
