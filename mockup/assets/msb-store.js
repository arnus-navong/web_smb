/**
 * Mungkang Stock Billing (MSB) — Shared Interactive Data Store
 * บริษัท เจริญทรัพย์มั่งคั่ง (ธุรกิจขายสินค้าเครื่องเขียน — ตัดสต็อกเป็นแพ็ค)
 * Persisted in localStorage so Login, Overview, Compare Report, Stock Product,
 * Customer & Contact, and Billing & Sales Module share live synchronized state.
 */

(function (global) {
  const STORAGE_KEY = 'msb_app_state_v2';

  const COMPANY_INFO = {
    name: 'บริษัท เจริญทรัพย์มั่งคั่ง จำกัด',
    shortName: 'Mungkang Stock Billing (MSB)',
    address: '512 ถ. ภูเก็ต ตำบลตลาดใหญ่ อำเภอเมืองภูเก็ต จังหวัดภูเก็ต 83000',
    taxId: '0835562004819',
    branch: 'สำนักงานใหญ่',
    phone: '076-214-890, 081-892-4410',
    email: 'sales@mungkang-stationery.co.th',
    logo: 'msb_logo.jpg'
  };

  const ROLES = {
    admin: {
      id: 'admin',
      label: 'Admin',
      thaiLabel: 'ผู้ดูแลระบบ',
      user: 'คุณธนพล เจริญทรัพย์',
      email: 'admin@mungkang.co.th',
      permissions: 'จัดการระบบทั้งหมด • ผู้ใช้และสิทธิ์ • Audit Log • Backup',
      allowedPages: ['overview', 'billing', 'stock', 'customer', 'compare', 'admin'],
      allowedDocTypes: ['TAX_INVOICE', 'QUOTATION', 'DELIVERY_NOTE', 'INVOICE'],
      canEditStock: true,
      canReceiveStock: true,
      canEditCustomer: true,
      canViewSalesReport: true,
      canCheckVat: true,
      canManageSystem: true,
      billingSub: 'ออกบิล / เอกสารทุกประเภท',
      stockSub: 'คลังสินค้า (แพ็ค / Lot)',
      ctaLabel: 'สร้างบิลใหม่'
    },
    sale: {
      id: 'sale',
      label: 'Sale Marketing',
      thaiLabel: 'ฝ่ายขายและการตลาด',
      user: 'คุณศิริพร วงศ์สวัสดิ์',
      email: 'sale@mungkang.co.th',
      permissions: 'เช็คสต็อก • ออกใบเสนอราคา • ดูรายงานยอดขาย',
      allowedPages: ['overview', 'billing', 'stock', 'customer', 'compare'],
      allowedDocTypes: ['QUOTATION'],
      canEditStock: false,
      canReceiveStock: false,
      canEditCustomer: true,
      canViewSalesReport: true,
      canCheckVat: false,
      canManageSystem: false,
      billingSub: 'ออกใบเสนอราคา (QT)',
      stockSub: 'เช็คสต็อก (ดูอย่างเดียว)',
      ctaLabel: 'ออกใบเสนอราคา'
    },
    store: {
      id: 'store',
      label: 'Store',
      thaiLabel: 'ฝ่ายคลังสินค้า',
      user: 'คุณสมชาย ภูเก็ตเจริญ',
      email: 'store@mungkang.co.th',
      permissions: 'รับสินค้าเข้าสต็อก • ระบุล็อต • แจ้งเตือนของใกล้หมด • ออกใบส่งสินค้า',
      allowedPages: ['overview', 'billing', 'stock', 'customer'],
      allowedDocTypes: ['DELIVERY_NOTE'],
      canEditStock: true,
      canReceiveStock: true,
      canEditCustomer: false,
      canViewSalesReport: false,
      canCheckVat: false,
      canManageSystem: false,
      billingSub: 'ออกใบส่งสินค้า (DO)',
      stockSub: 'รับเข้า / Lot / ของใกล้หมด',
      ctaLabel: 'ออกใบส่งสินค้า'
    },
    accounting: {
      id: 'accounting',
      label: 'Accounting',
      thaiLabel: 'ฝ่ายบัญชีและการเงิน',
      user: 'คุณพิมพ์ชนก รัตนากูล',
      email: 'account@mungkang.co.th',
      permissions: 'ออกใบเสร็จ/ใบกำกับภาษี • ตรวจสอบ VAT • รายงานยอดขาย',
      allowedPages: ['overview', 'billing', 'customer', 'compare'],
      allowedDocTypes: ['TAX_INVOICE', 'INVOICE'],
      canEditStock: false,
      canReceiveStock: false,
      canEditCustomer: true,
      canViewSalesReport: true,
      canCheckVat: true,
      canManageSystem: false,
      billingSub: 'ใบเสร็จ / ใบกำกับภาษี / VAT',
      stockSub: '',
      ctaLabel: 'ออกใบกำกับภาษี'
    }
  };

  const DOC_TYPES = {
    TAX_INVOICE: {
      code: 'TAX_INVOICE',
      prefix: 'IV',
      thaiName: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
      shortName: 'ใบกำกับภาษี',
      enName: 'TAX INVOICE / RECEIPT',
      deductsStock: true,
      badgeBg: 'bg-navy-900 text-white',
      pillClass: 'border-navy-900 bg-navy-900 text-white',
      desc: 'ออกใบกำกับภาษีขายพร้อมตัดสต็อกสินค้าเป็นแพ็คอัตโนมัติ'
    },
    QUOTATION: {
      code: 'QUOTATION',
      prefix: 'QT',
      thaiName: 'ใบเสนอราคา',
      shortName: 'ใบเสนอราคา',
      enName: 'QUOTATION',
      deductsStock: false,
      badgeBg: 'bg-steel-600 text-white',
      pillClass: 'border-steel-600 bg-steel-600 text-white',
      desc: 'เสนอราคาสินค้าพร้อมคำนวณ VAT (ยังไม่ตัดสต็อกจนกว่าจะเปิดบิลส่งของ/ขาย)'
    },
    DELIVERY_NOTE: {
      code: 'DELIVERY_NOTE',
      prefix: 'DO',
      thaiName: 'ใบส่งสินค้า',
      shortName: 'ใบส่งสินค้า',
      enName: 'DELIVERY ORDER',
      deductsStock: true,
      badgeBg: 'bg-sky-700 text-white',
      pillClass: 'border-sky-700 bg-sky-700 text-white',
      desc: 'จัดส่งสินค้าให้ลูกค้าและตัดสต็อกคลังสินค้าเป็นแพ็คทันที'
    },
    INVOICE: {
      code: 'INVOICE',
      prefix: 'INV',
      thaiName: 'ใบแจ้งหนี้ (Invoice)',
      shortName: 'Invoice',
      enName: 'COMMERCIAL INVOICE',
      deductsStock: true,
      badgeBg: 'bg-indigo-900 text-white',
      pillClass: 'border-indigo-900 bg-indigo-900 text-white',
      desc: 'ใบวางบิล/ใบแจ้งหนี้เครดิตเทอม พร้อมตัดสต็อกตามจำนวนแพ็คที่ขาย'
    }
  };

  function getDefaultState() {
    return {
      currentUser: ROLES.admin,
      products: [
        {
          id: 'P001',
          sku: 'STN-PEN-001',
          name: 'ปากกาลูกลื่น Quantum 0.5 มม. สีน้ำเงิน',
          category: 'อุปกรณ์การเขียน',
          lot: 'LOT-202611-A1',
          unitsPerPack: 50,
          unitName: 'ด้าม',
          stockPacks: 64,
          reorderPacks: 15,
          costPerPack: 165,
          pricePerPack: 240,
          updatedAt: '2026-11-28'
        },
        {
          id: 'P002',
          sku: 'STN-PPR-002',
          name: 'กระดาษถ่ายเอกสาร A4 80 แกรม Double A',
          category: 'กระดาษและสมุด',
          lot: 'LOT-202611-B2',
          unitsPerPack: 5,
          unitName: 'รีม',
          stockPacks: 112,
          reorderPacks: 25,
          costPerPack: 530,
          pricePerPack: 660,
          updatedAt: '2026-11-29'
        },
        {
          id: 'P003',
          sku: 'STN-NBK-003',
          name: 'สมุดปกอ่อน A5 มีเส้น 60 แกรม 40 แผ่น',
          category: 'กระดาษและสมุด',
          lot: 'LOT-202610-C4',
          unitsPerPack: 12,
          unitName: 'เล่ม',
          stockPacks: 45,
          reorderPacks: 12,
          costPerPack: 98,
          pricePerPack: 145,
          updatedAt: '2026-11-26'
        },
        {
          id: 'P004',
          sku: 'STN-FLD-004',
          name: 'แฟ้มสันกว้าง 3 นิ้ว A4 ตราช้าง สีกรมท่า',
          category: 'แฟ้มและอุปกรณ์จัดเก็บ',
          lot: 'LOT-202611-D1',
          unitsPerPack: 6,
          unitName: 'เล่ม',
          stockPacks: 11,
          reorderPacks: 15,
          costPerPack: 310,
          pricePerPack: 420,
          updatedAt: '2026-11-27'
        },
        {
          id: 'P005',
          sku: 'STN-HGL-005',
          name: 'ปากกาเน้นข้อความ Stabilo Boss คละ 4 สี',
          category: 'อุปกรณ์การเขียน',
          lot: 'LOT-202610-A9',
          unitsPerPack: 12,
          unitName: 'ชุด',
          stockPacks: 38,
          reorderPacks: 10,
          costPerPack: 860,
          pricePerPack: 1150,
          updatedAt: '2026-11-25'
        },
        {
          id: 'P006',
          sku: 'STN-PCL-006',
          name: 'ดินสอไม้ 2B ยางลบปลายแท่ง Staedtler',
          category: 'อุปกรณ์การเขียน',
          lot: 'LOT-202611-A3',
          unitsPerPack: 12,
          unitName: 'กล่อง',
          stockPacks: 8,
          reorderPacks: 12,
          costPerPack: 420,
          pricePerPack: 580,
          updatedAt: '2026-11-28'
        },
        {
          id: 'P007',
          sku: 'STN-OFF-007',
          name: 'ลวดเย็บกระดาษ MAX เบอร์ 10-1M',
          category: 'อุปกรณ์สำนักงาน',
          lot: 'LOT-202611-E2',
          unitsPerPack: 24,
          unitName: 'กล่อง',
          stockPacks: 76,
          reorderPacks: 20,
          costPerPack: 145,
          pricePerPack: 215,
          updatedAt: '2026-11-29'
        },
        {
          id: 'P008',
          sku: 'STN-OFF-008',
          name: 'เทปใส Scotch 3/4 นิ้ว x 36 หลา',
          category: 'อุปกรณ์สำนักงาน',
          lot: 'LOT-202610-E7',
          unitsPerPack: 12,
          unitName: 'ม้วน',
          stockPacks: 52,
          reorderPacks: 15,
          costPerPack: 195,
          pricePerPack: 285,
          updatedAt: '2026-11-24'
        },
        {
          id: 'P009',
          sku: 'STN-WBD-009',
          name: 'ปากกาไวท์บอร์ด Artline หัวกลม สีน้ำเงิน/ดำ',
          category: 'อุปกรณ์การเขียน',
          lot: 'LOT-202611-F1',
          unitsPerPack: 12,
          unitName: 'ด้าม',
          stockPacks: 5,
          reorderPacks: 10,
          costPerPack: 210,
          pricePerPack: 310,
          updatedAt: '2026-11-28'
        },
        {
          id: 'P010',
          sku: 'STN-FLD-010',
          name: 'ซองเอกสารสีน้ำตาล BA4 ขยายข้าง 125 แกรม',
          category: 'แฟ้มและอุปกรณ์จัดเก็บ',
          lot: 'LOT-202611-D5',
          unitsPerPack: 50,
          unitName: 'ซอง',
          stockPacks: 90,
          reorderPacks: 20,
          costPerPack: 175,
          pricePerPack: 260,
          updatedAt: '2026-11-29'
        }
      ],
      customers: [
        {
          id: 'C001',
          code: 'CUS-001',
          company: 'บริษัท อันดามัน ออฟฟิศ ซัพพลาย จำกัด',
          type: 'นิติบุคคล',
          taxId: '0835558001924',
          branch: 'สำนักงานใหญ่',
          address: '88/12 ถ. เยาวราช ต. ตลาดใหญ่ อ. เมืองภูเก็ต จ. ภูเก็ต 83000',
          contactName: 'คุณณัฐวุฒิ สุวรรณโชติ',
          position: 'ผู้จัดการฝ่ายจัดซื้อ',
          phone: '076-225-419',
          mobile: '089-724-1102',
          email: 'purchasing@andaman-office.co.th',
          lineId: '@andaman.office',
          creditDays: 30,
          status: 'Active',
          joinedAt: '2025-03-14'
        },
        {
          id: 'C002',
          code: 'CUS-002',
          company: 'โรงเรียนนานาชาติภูเก็ตบริติช วิทยาเขตเมือง',
          type: 'นิติบุคคล',
          taxId: '0994000481120',
          branch: 'สาขาที่ 00001',
          address: '59 หมู่ 2 ถ. เทพกระษัตรี ต. เกาะแก้ว อ. เมืองภูเก็ต จ. ภูเก็ต 83000',
          contactName: 'คุณกัญญาภัค ลิมปิชาติ',
          position: 'หัวหน้าฝ่ายพัสดุ',
          phone: '076-335-555',
          mobile: '081-958-3320',
          email: 'supply@phuketbritish.ac.th',
          lineId: 'kanyapak.pbs',
          creditDays: 30,
          status: 'Active',
          joinedAt: '2025-01-20'
        },
        {
          id: 'C003',
          code: 'CUS-003',
          company: 'ห้างหุ้นส่วนจำกัด ภูเก็ตเครื่องเขียนและแบบพิมพ์',
          type: 'นิติบุคคล',
          taxId: '0833549000731',
          branch: 'สำนักงานใหญ่',
          address: '142 ถ. รัษฎา ต. ตลาดเหนือ อ. เมืองภูเก็ต จ. ภูเก็ต 83000',
          contactName: 'คุณสุชาติ แซ่ตัน',
          position: 'หุ้นส่วนผู้จัดการ',
          phone: '076-211-308',
          mobile: '084-628-9901',
          email: 'phuketprint.stat@gmail.com',
          lineId: 'suchat_pkprint',
          creditDays: 15,
          status: 'Active',
          joinedAt: '2024-11-05'
        },
        {
          id: 'C004',
          code: 'CUS-004',
          company: 'โรงแรมเดอะ มารีนา ป่าตอง รีสอร์ท จำกัด',
          type: 'นิติบุคคล',
          taxId: '0835561008842',
          branch: 'สำนักงานใหญ่',
          address: '210 ถ. ทวีวงศ์ ต. ป่าตอง อ. กะทู้ จ. ภูเก็ต 83150',
          contactName: 'คุณอรวรรณ ใจดี',
          position: 'เจ้าหน้าที่จัดซื้ออาวุโส',
          phone: '076-340-888',
          mobile: '095-419-7721',
          email: 'procurement@marinapatong.com',
          lineId: 'orawan.marina',
          creditDays: 45,
          status: 'Active',
          joinedAt: '2025-06-18'
        },
        {
          id: 'C005',
          code: 'CUS-005',
          company: 'ร้านสมุดทอง สเตชั่นเนอรี่ (คุณประภาส)',
          type: 'บุคคลธรรมดา',
          taxId: '3830100492184',
          branch: '-',
          address: '29/4 ถ. เจ้าฟ้าตะวันตก ต. ฉลอง อ. เมืองภูเก็ต จ. ภูเก็ต 83130',
          contactName: 'คุณประภาส มณีรัตน์',
          position: 'เจ้าของกิจการ',
          phone: '076-381-209',
          mobile: '086-942-5518',
          email: 'samutthong.shop@gmail.com',
          lineId: 'prapas_shop',
          creditDays: 0,
          status: 'Active',
          joinedAt: '2026-02-11'
        },
        {
          id: 'C006',
          code: 'CUS-006',
          company: 'บริษัท พังงา-กระบี่ โลจิสติกส์ กรุ๊ป จำกัด',
          type: 'นิติบุคคล',
          taxId: '0825560003198',
          branch: 'สาขาที่ 00002 (ภูเก็ต)',
          address: '99/7 หมู่ 5 ถ. เฉลิมพระเกียรติ ร.9 ต. รัษฎา อ. เมืองภูเก็ต จ. ภูเก็ต 83000',
          contactName: 'คุณวิชิต รุ่งเรือง',
          position: 'ผู้จัดการฝ่ายธุรการ',
          phone: '076-523-710',
          mobile: '082-415-6609',
          email: 'admin@pklogistics.co.th',
          lineId: 'wichit_pkl',
          creditDays: 30,
          status: 'Active',
          joinedAt: '2026-08-03'
        }
      ],
      bills: [
        {
          id: 'B001',
          docNo: 'IV-202611-014',
          docType: 'TAX_INVOICE',
          date: '2026-11-29',
          dueDate: '2026-12-29',
          customerId: 'C001',
          customerName: 'บริษัท อันดามัน ออฟฟิศ ซัพพลาย จำกัด',
          vatType: 'EXCLUDE',
          items: [
            { productId: 'P002', sku: 'STN-PPR-002', name: 'กระดาษถ่ายเอกสาร A4 80 แกรม Double A', unitsPerPack: 5, unitName: 'รีม', qtyPacks: 20, pricePerPack: 660, discount: 0 },
            { productId: 'P001', sku: 'STN-PEN-001', name: 'ปากกาลูกลื่น Quantum 0.5 มม. สีน้ำเงิน', unitsPerPack: 50, unitName: 'ด้าม', qtyPacks: 15, pricePerPack: 240, discount: 0 }
          ],
          subtotal: 16800,
          discountTotal: 0,
          beforeVat: 16800,
          vatAmount: 1176,
          grandTotal: 17976,
          status: 'ชำระแล้ว',
          stockDeducted: true,
          createdBy: 'คุณพิมพ์ชนก รัตนากูล',
          note: 'ส่งมอบที่คลังสินค้าเยาวราช ครบถ้วนตามจำนวนแพ็ค'
        },
        {
          id: 'B002',
          docNo: 'DO-202611-021',
          docType: 'DELIVERY_NOTE',
          date: '2026-11-28',
          dueDate: '2026-12-28',
          customerId: 'C002',
          customerName: 'โรงเรียนนานาชาติภูเก็ตบริติช วิทยาเขตเมือง',
          vatType: 'INCLUDE',
          items: [
            { productId: 'P003', sku: 'STN-NBK-003', name: 'สมุดปกอ่อน A5 มีเส้น 60 แกรม 40 แผ่น', unitsPerPack: 12, unitName: 'เล่ม', qtyPacks: 30, pricePerPack: 145, discount: 0 },
            { productId: 'P005', sku: 'STN-HGL-005', name: 'ปากกาเน้นข้อความ Stabilo Boss คละ 4 สี', unitsPerPack: 12, unitName: 'ชุด', qtyPacks: 10, pricePerPack: 1150, discount: 500 }
          ],
          subtotal: 15850,
          discountTotal: 500,
          beforeVat: 14345.79,
          vatAmount: 1004.21,
          grandTotal: 15350,
          status: 'จัดส่งแล้ว',
          stockDeducted: true,
          createdBy: 'คุณสมชาย ภูเก็ตเจริญ',
          note: 'รับสินค้าที่ห้องพัสดุ อาคารอำนวยการ'
        },
        {
          id: 'B003',
          docNo: 'QT-202611-019',
          docType: 'QUOTATION',
          date: '2026-11-27',
          dueDate: '2026-12-12',
          customerId: 'C004',
          customerName: 'โรงแรมเดอะ มารีนา ป่าตอง รีสอร์ท จำกัด',
          vatType: 'EXCLUDE',
          items: [
            { productId: 'P004', sku: 'STN-FLD-004', name: 'แฟ้มสันกว้าง 3 นิ้ว A4 ตราช้าง สีกรมท่า', unitsPerPack: 6, unitName: 'เล่ม', qtyPacks: 10, pricePerPack: 420, discount: 0 },
            { productId: 'P010', sku: 'STN-FLD-010', name: 'ซองเอกสารสีน้ำตาล BA4 ขยายข้าง 125 แกรม', unitsPerPack: 50, unitName: 'ซอง', qtyPacks: 25, pricePerPack: 260, discount: 200 }
          ],
          subtotal: 10700,
          discountTotal: 200,
          beforeVat: 10500,
          vatAmount: 735,
          grandTotal: 11235,
          status: 'รออนุมัติ',
          stockDeducted: false,
          createdBy: 'คุณศิริพร วงศ์สวัสดิ์',
          note: 'ยืนราคา 15 วัน นับจากวันที่ออกใบเสนอราคา'
        },
        {
          id: 'B004',
          docNo: 'INV-202611-008',
          docType: 'INVOICE',
          date: '2026-11-26',
          dueDate: '2026-12-11',
          customerId: 'C003',
          customerName: 'ห้างหุ้นส่วนจำกัด ภูเก็ตเครื่องเขียนและแบบพิมพ์',
          vatType: 'EXCLUDE',
          items: [
            { productId: 'P007', sku: 'STN-OFF-007', name: 'ลวดเย็บกระดาษ MAX เบอร์ 10-1M', unitsPerPack: 24, unitName: 'กล่อง', qtyPacks: 40, pricePerPack: 215, discount: 0 },
            { productId: 'P008', sku: 'STN-OFF-008', name: 'เทปใส Scotch 3/4 นิ้ว x 36 หลา', unitsPerPack: 12, unitName: 'ม้วน', qtyPacks: 20, pricePerPack: 285, discount: 0 }
          ],
          subtotal: 14300,
          discountTotal: 0,
          beforeVat: 14300,
          vatAmount: 1001,
          grandTotal: 15301,
          status: 'รอชำระเงิน',
          stockDeducted: true,
          createdBy: 'คุณพิมพ์ชนก รัตนากูล',
          note: 'เครดิตเทอม 15 วัน โอนชำระบัญชีบริษัท'
        },
        {
          id: 'B005',
          docNo: 'IV-202611-013',
          docType: 'TAX_INVOICE',
          date: '2026-11-24',
          dueDate: '2026-11-24',
          customerId: 'C005',
          customerName: 'ร้านสมุดทอง สเตชั่นเนอรี่ (คุณประภาส)',
          vatType: 'NO_VAT',
          items: [
            { productId: 'P006', sku: 'STN-PCL-006', name: 'ดินสอไม้ 2B ยางลบปลายแท่ง Staedtler', unitsPerPack: 12, unitName: 'กล่อง', qtyPacks: 10, pricePerPack: 580, discount: 100 },
            { productId: 'P009', sku: 'STN-WBD-009', name: 'ปากกาไวท์บอร์ด Artline หัวกลม สีน้ำเงิน/ดำ', unitsPerPack: 12, unitName: 'ด้าม', qtyPacks: 10, pricePerPack: 310, discount: 0 }
          ],
          subtotal: 8900,
          discountTotal: 100,
          beforeVat: 8800,
          vatAmount: 0,
          grandTotal: 8800,
          status: 'ชำระแล้ว',
          stockDeducted: true,
          createdBy: 'คุณธนพล เจริญทรัพย์',
          note: 'รับสินค้าหน้าร้าน ชำระเงินสด/พร้อมเพย์'
        }
      ],
      stockMovements: [
        { id: 'M001', date: '2026-11-29 10:15', sku: 'STN-PPR-002', productName: 'กระดาษถ่ายเอกสาร A4 80 แกรม Double A', lot: 'LOT-202611-B2', type: 'OUT', packs: -20, ref: 'IV-202611-014', actor: 'คุณพิมพ์ชนก รัตนากูล', note: 'ตัดสต็อกจากการออกใบกำกับภาษี' },
        { id: 'M002', date: '2026-11-29 10:15', sku: 'STN-PEN-001', productName: 'ปากกาลูกลื่น Quantum 0.5 มม. สีน้ำเงิน', lot: 'LOT-202611-A1', type: 'OUT', packs: -15, ref: 'IV-202611-014', actor: 'คุณพิมพ์ชนก รัตนากูล', note: 'ตัดสต็อกจากการออกใบกำกับภาษี' },
        { id: 'M003', date: '2026-11-28 15:40', sku: 'STN-NBK-003', productName: 'สมุดปกอ่อน A5 มีเส้น 60 แกรม 40 แผ่น', lot: 'LOT-202610-C4', type: 'OUT', packs: -30, ref: 'DO-202611-021', actor: 'คุณสมชาย ภูเก็ตเจริญ', note: 'ตัดสต็อกจากการออกใบส่งสินค้า' },
        { id: 'M004', date: '2026-11-28 09:00', sku: 'STN-PPR-002', productName: 'กระดาษถ่ายเอกสาร A4 80 แกรม Double A', lot: 'LOT-202611-B2', type: 'IN', packs: 60, ref: 'GR-202611-009', actor: 'คุณสมชาย ภูเก็ตเจริญ', note: 'รับเข้าคลังสินค้าประจำสัปดาห์' },
        { id: 'M005', date: '2026-11-26 14:22', sku: 'STN-OFF-007', productName: 'ลวดเย็บกระดาษ MAX เบอร์ 10-1M', lot: 'LOT-202611-E2', type: 'OUT', packs: -40, ref: 'INV-202611-008', actor: 'คุณพิมพ์ชนก รัตนากูล', note: 'ตัดสต็อกจากการออก Invoice' }
      ],
      // Historical YoY comparison data (2026 vs 2025) by month & category
      yoyMonthly: [
        { month: 'ม.ค.', mNum: 1, y2025: 312000, y2026: 358000, packs2025: 620, packs2026: 710 },
        { month: 'ก.พ.', mNum: 2, y2025: 298000, y2026: 342000, packs2025: 590, packs2026: 685 },
        { month: 'มี.ค.', mNum: 3, y2025: 365000, y2026: 418000, packs2025: 730, packs2026: 825 },
        { month: 'เม.ย.', mNum: 4, y2025: 340000, y2026: 389000, packs2025: 680, packs2026: 770 },
        { month: 'พ.ค.', mNum: 5, y2025: 445000, y2026: 526000, packs2025: 890, packs2026: 1040 },
        { month: 'มิ.ย.', mNum: 6, y2025: 392000, y2026: 454000, packs2025: 775, packs2026: 905 },
        { month: 'ก.ค.', mNum: 7, y2025: 378000, y2026: 432000, packs2025: 740, packs2026: 855 },
        { month: 'ส.ค.', mNum: 8, y2025: 405000, y2026: 468000, packs2025: 810, packs2026: 920 },
        { month: 'ก.ย.', mNum: 9, y2025: 422000, y2026: 486000, packs2025: 845, packs2026: 960 },
        { month: 'ต.ค.', mNum: 10, y2025: 458000, y2026: 534000, packs2025: 912, packs2026: 1055 },
        { month: 'พ.ย.', mNum: 11, y2025: 482000, y2026: 568400, packs2025: 960, packs2026: 1124 },
        { month: 'ธ.ค.', mNum: 12, y2025: 515000, y2026: 612000, packs2025: 1020, packs2026: 1210 }
      ],
      users: [
        { id: 'U001', name: 'คุณธนพล เจริญทรัพย์', email: 'admin@mungkang.co.th', roleId: 'admin', department: 'ผู้บริหาร / IT', status: 'Active', lastLogin: '2026-11-29 09:05' },
        { id: 'U002', name: 'คุณศิริพร วงศ์สวัสดิ์', email: 'sale@mungkang.co.th', roleId: 'sale', department: 'ฝ่ายขายและการตลาด', status: 'Active', lastLogin: '2026-11-29 09:18' },
        { id: 'U003', name: 'คุณสมชาย ภูเก็ตเจริญ', email: 'store@mungkang.co.th', roleId: 'store', department: 'ฝ่ายคลังสินค้า', status: 'Active', lastLogin: '2026-11-29 08:42' },
        { id: 'U004', name: 'คุณพิมพ์ชนก รัตนากูล', email: 'account@mungkang.co.th', roleId: 'accounting', department: 'ฝ่ายบัญชีและการเงิน', status: 'Active', lastLogin: '2026-11-29 09:30' }
      ],
      auditLogs: [
        { id: 'AL001', timestamp: '2026-11-29 10:15', actor: 'คุณพิมพ์ชนก รัตนากูล', role: 'Accounting', module: 'Billing', action: 'CREATE_BILL', detail: 'ออกใบกำกับภาษี IV-202611-014 (฿17,976.00) และตัดสต็อก 35 แพ็ค', level: 'info' },
        { id: 'AL002', timestamp: '2026-11-28 15:40', actor: 'คุณสมชาย ภูเก็ตเจริญ', role: 'Store', module: 'Billing', action: 'CREATE_DO', detail: 'ออกใบส่งสินค้า DO-202611-021 (40 แพ็ค) ตัดสต็อกเรียบร้อย', level: 'info' },
        { id: 'AL003', timestamp: '2026-11-28 09:00', actor: 'คุณสมชาย ภูเก็ตเจริญ', role: 'Store', module: 'Stock', action: 'RECEIVE_STOCK', detail: 'รับสินค้าเข้าคลัง STN-PPR-002 +60 แพ็ค (LOT-202611-B2)', level: 'success' },
        { id: 'AL004', timestamp: '2026-11-27 14:12', actor: 'คุณศิริพร วงศ์สวัสดิ์', role: 'Sale Marketing', module: 'Billing', action: 'CREATE_QT', detail: 'ออกใบเสนอราคา QT-202611-019 (฿11,235.00)', level: 'info' },
        { id: 'AL005', timestamp: '2026-11-27 08:30', actor: 'คุณธนพล เจริญทรัพย์', role: 'Admin', module: 'Backup', action: 'SYSTEM_BACKUP', detail: 'สำรองฐานข้อมูลระบบอัตโนมัติ (msb-backup-20261127.json)', level: 'success' }
      ],
      backups: [
        { id: 'BK001', filename: 'msb-backup-20261127-0830.json', createdAt: '2026-11-27 08:30', createdBy: 'คุณธนพล เจริญทรัพย์', sizeKb: 42.6, type: 'Auto Daily', note: 'สำรองข้อมูลประจำวันก่อนปิดงวดเดือน พ.ย.' },
        { id: 'BK002', filename: 'msb-backup-20261120-1800.json', createdAt: '2026-11-20 18:00', createdBy: 'คุณธนพล เจริญทรัพย์', sizeKb: 39.8, type: 'Manual', note: 'สำรองข้อมูลก่อนปรับราคาสินค้าประจำไตรมาส' }
      ]
    };
  }

  function hydrateState(parsed) {
    const def = getDefaultState();
    const state = { ...def, ...parsed };
    const roleId = parsed && parsed.currentUser && parsed.currentUser.id && ROLES[parsed.currentUser.id]
      ? parsed.currentUser.id
      : 'admin';
    state.currentUser = ROLES[roleId];
    if (!Array.isArray(state.users)) state.users = def.users;
    if (!Array.isArray(state.auditLogs)) state.auditLogs = def.auditLogs;
    if (!Array.isArray(state.backups)) state.backups = def.backups;
    return state;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const def = getDefaultState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(def));
        return def;
      }
      return hydrateState(JSON.parse(raw));
    } catch (e) {
      return getDefaultState();
    }
  }

  function getCurrentRole() {
    return loadState().currentUser || ROLES.admin;
  }

  function canAccessPage(pageId, roleObj) {
    const r = roleObj || getCurrentRole();
    return Array.isArray(r.allowedPages) && r.allowedPages.includes(pageId);
  }

  function canUseDocType(docType, roleObj) {
    const r = roleObj || getCurrentRole();
    return Array.isArray(r.allowedDocTypes) && r.allowedDocTypes.includes(docType);
  }

  function hasPermission(permKey, roleObj) {
    const r = roleObj || getCurrentRole();
    return Boolean(r[permKey]);
  }

  function formatNowStamp() {
    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    return `2026-11-29 ${nowTime}`;
  }

  function appendAudit(state, action, moduleName, detail, level = 'info') {
    const role = state.currentUser || ROLES.admin;
    if (!Array.isArray(state.auditLogs)) state.auditLogs = [];
    state.auditLogs.unshift({
      id: 'AL' + Date.now() + Math.floor(Math.random() * 99),
      timestamp: formatNowStamp(),
      actor: role.user,
      role: role.label,
      module: moduleName,
      action,
      detail,
      level
    });
    if (state.auditLogs.length > 100) state.auditLogs = state.auditLogs.slice(0, 100);
  }

  function addAuditLog(action, moduleName, detail, level = 'info') {
    const state = loadState();
    appendAudit(state, action, moduleName, detail, level);
    saveState(state);
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Unable to persist MSB state:', e);
    }
  }

  function resetState() {
    const def = getDefaultState();
    saveState(def);
    return def;
  }

  /**
   * Calculate VAT accurately for Exclude, Include, and No VAT modes
   */
  function calculateVat(netAmount, vatType) {
    const net = Math.max(0, Number(netAmount) || 0);
    if (vatType === 'EXCLUDE') {
      const beforeVat = net;
      const vatAmount = +(beforeVat * 0.07).toFixed(2);
      const grandTotal = +(beforeVat + vatAmount).toFixed(2);
      return { beforeVat, vatAmount, grandTotal };
    }
    if (vatType === 'INCLUDE') {
      const grandTotal = +net.toFixed(2);
      const beforeVat = +(grandTotal / 1.07).toFixed(2);
      const vatAmount = +(grandTotal - beforeVat).toFixed(2);
      return { beforeVat, vatAmount, grandTotal };
    }
    // NO_VAT
    return {
      beforeVat: +net.toFixed(2),
      vatAmount: 0,
      grandTotal: +net.toFixed(2)
    };
  }

  function generateNextDocNo(docTypeCode) {
    const state = loadState();
    const meta = DOC_TYPES[docTypeCode] || DOC_TYPES.TAX_INVOICE;
    const prefix = `${meta.prefix}-202611-`;
    let maxSeq = 0;
    state.bills.forEach((b) => {
      if (b.docNo && b.docNo.startsWith(prefix)) {
        const seq = parseInt(b.docNo.slice(prefix.length), 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    });
    const next = String(maxSeq + 1).padStart(3, '0');
    return `${prefix}${next}`;
  }

  /**
   * Create a new bill and automatically deduct pack stock when applicable
   */
  function createBill(payload) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    const docMeta = DOC_TYPES[payload.docType] || DOC_TYPES.TAX_INVOICE;

    if (!canUseDocType(payload.docType, role)) {
      appendAudit(state, 'DENIED_BILL', 'Billing', `ปฏิเสธการออกเอกสาร ${docMeta.shortName} โดยสิทธิ์ ${role.label}`, 'warning');
      saveState(state);
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์ออกเอกสารประเภท "${docMeta.shortName}"` };
    }

    const shouldDeduct = payload.deductStock !== undefined ? payload.deductStock : docMeta.deductsStock;

    // Validate stock availability first if deducting
    if (shouldDeduct) {
      for (const item of payload.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (!prod) {
          return { ok: false, error: `ไม่พบสินค้า ${item.name} ในระบบคลัง` };
        }
        if (item.qtyPacks > prod.stockPacks) {
          return {
            ok: false,
            error: `สต็อกไม่เพียงพอ: ${prod.name} (คงเหลือ ${prod.stockPacks} แพ็ค แต่ต้องการ ${item.qtyPacks} แพ็ค)`
          };
        }
      }
    }

    const docNo = payload.docNo || generateNextDocNo(payload.docType);
    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const billDate = payload.date || '2026-11-29';

    // Deduct pack stock and write movement ledger
    if (shouldDeduct) {
      payload.items.forEach((item) => {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.stockPacks = Math.max(0, prod.stockPacks - item.qtyPacks);
          prod.updatedAt = billDate;
          state.stockMovements.unshift({
            id: 'M' + Date.now() + Math.floor(Math.random() * 99),
            date: `${billDate} ${nowTime}`,
            sku: prod.sku,
            productName: prod.name,
            lot: prod.lot,
            type: 'OUT',
            packs: -item.qtyPacks,
            ref: docNo,
            actor: state.currentUser.user,
            note: `ตัดสต็อกอัตโนมัติ (${docMeta.shortName})`
          });
        }
      });
    }

    const statusMap = {
      TAX_INVOICE: 'ชำระแล้ว',
      QUOTATION: 'รออนุมัติ',
      DELIVERY_NOTE: 'จัดส่งแล้ว',
      INVOICE: 'รอชำระเงิน'
    };

    const newBill = {
      id: 'B' + Date.now(),
      docNo,
      docType: payload.docType,
      date: billDate,
      dueDate: payload.dueDate || billDate,
      customerId: payload.customerId,
      customerName: payload.customerName,
      vatType: payload.vatType,
      items: payload.items,
      subtotal: payload.subtotal,
      discountTotal: payload.discountTotal,
      beforeVat: payload.beforeVat,
      vatAmount: payload.vatAmount,
      grandTotal: payload.grandTotal,
      status: statusMap[payload.docType] || 'ออกเอกสารแล้ว',
      stockDeducted: shouldDeduct,
      createdBy: state.currentUser.user,
      note: payload.note || ''
    };

    state.bills.unshift(newBill);
    appendAudit(
      state,
      'CREATE_' + payload.docType,
      'Billing',
      `ออกเอกสาร ${docNo} (${docMeta.shortName}) ลูกค้า ${payload.customerName} ยอด ฿${formatMoney(payload.grandTotal)}`,
      'success'
    );
    saveState(state);
    return { ok: true, bill: newBill };
  }

  function adjustStock(productId, deltaPacks, lot, note) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canReceiveStock) {
      appendAudit(state, 'DENIED_STOCK', 'Stock', `ปฏิเสธการปรับสต็อกโดยสิทธิ์ ${role.label}`, 'warning');
      saveState(state);
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์รับเข้าหรือปรับสต็อก (เฉพาะ Admin และ Store)` };
    }

    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return { ok: false, error: 'ไม่พบสินค้า' };
    const nextQty = prod.stockPacks + Number(deltaPacks);
    if (nextQty < 0) return { ok: false, error: 'จำนวนสต็อกคงเหลือไม่สามารถติดลบได้' };

    prod.stockPacks = nextQty;
    if (lot) prod.lot = lot;
    prod.updatedAt = '2026-11-29';

    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    state.stockMovements.unshift({
      id: 'M' + Date.now(),
      date: `2026-11-29 ${nowTime}`,
      sku: prod.sku,
      productName: prod.name,
      lot: prod.lot,
      type: deltaPacks >= 0 ? 'IN' : 'OUT',
      packs: Number(deltaPacks),
      ref: deltaPacks >= 0 ? 'GR-202611-MAN' : 'ADJ-202611-OUT',
      actor: state.currentUser.user,
      note: note || (deltaPacks >= 0 ? 'รับสินค้าเข้าคลัง' : 'ปรับปรุงสต็อกออก')
    });

    appendAudit(
      state,
      deltaPacks >= 0 ? 'RECEIVE_STOCK' : 'ADJUST_STOCK',
      'Stock',
      `${deltaPacks >= 0 ? 'รับเข้า' : 'ปรับลด'} ${prod.sku} (${deltaPacks >= 0 ? '+' : ''}${deltaPacks} แพ็ค) • Lot ${prod.lot}`,
      'info'
    );
    saveState(state);
    return { ok: true, product: prod };
  }

  function saveProduct(productData) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canEditStock) {
      appendAudit(state, 'DENIED_PRODUCT', 'Stock', `ปฏิเสธการแก้ไขข้อมูลสินค้าโดยสิทธิ์ ${role.label}`, 'warning');
      saveState(state);
      return { ok: false, error: `สิทธิ์ ${role.label} สามารถเช็คสต็อกได้อย่างเดียว ไม่สามารถเพิ่มหรือแก้ไขสินค้า` };
    }

    if (productData.id) {
      const idx = state.products.findIndex((p) => p.id === productData.id);
      if (idx !== -1) {
        state.products[idx] = { ...state.products[idx], ...productData, updatedAt: '2026-11-29' };
        appendAudit(state, 'UPDATE_PRODUCT', 'Stock', `แก้ไขสินค้า ${productData.sku} (${productData.name}) • Lot ${productData.lot}`, 'info');
      }
    } else {
      const nextId = 'P' + String(state.products.length + 1).padStart(3, '0');
      const created = {
        ...productData,
        id: nextId,
        updatedAt: '2026-11-29'
      };
      state.products.unshift(created);
      state.stockMovements.unshift({
        id: 'M' + Date.now(),
        date: formatNowStamp(),
        sku: created.sku,
        productName: created.name,
        lot: created.lot,
        type: 'IN',
        packs: Number(created.stockPacks),
        ref: 'INIT-STOCK',
        actor: state.currentUser.user,
        note: 'เพิ่มรายการสินค้าใหม่เข้าระบบ'
      });
      appendAudit(state, 'ADD_PRODUCT', 'Stock', `เพิ่มสินค้าใหม่ ${created.sku} (${created.stockPacks} แพ็ค • Lot ${created.lot})`, 'success');
    }
    saveState(state);
    return { ok: true };
  }

  function saveCustomer(customerData) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canEditCustomer) {
      appendAudit(state, 'DENIED_CUSTOMER', 'Customer', `ปฏิเสธการแก้ไขข้อมูลลูกค้าโดยสิทธิ์ ${role.label}`, 'warning');
      saveState(state);
      return { ok: false, error: `สิทธิ์ ${role.label} สามารถดูข้อมูลลูกค้าได้อย่างเดียว` };
    }

    if (customerData.id) {
      const idx = state.customers.findIndex((c) => c.id === customerData.id);
      if (idx !== -1) {
        state.customers[idx] = { ...state.customers[idx], ...customerData };
        appendAudit(state, 'UPDATE_CUSTOMER', 'Customer', `แก้ไขข้อมูลลูกค้า ${customerData.company}`, 'info');
      }
    } else {
      const nextNum = state.customers.length + 1;
      state.customers.unshift({
        ...customerData,
        id: 'C' + String(nextNum).padStart(3, '0'),
        code: 'CUS-' + String(nextNum).padStart(3, '0'),
        status: customerData.status || 'Active',
        joinedAt: '2026-11-29'
      });
      appendAudit(state, 'ADD_CUSTOMER', 'Customer', `เพิ่มลูกค้าใหม่ ${customerData.company}`, 'success');
    }
    saveState(state);
    return { ok: true };
  }

  function saveUser(userData) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถจัดการผู้ใช้งานได้' };
    }
    if (userData.id) {
      const idx = state.users.findIndex((u) => u.id === userData.id);
      if (idx !== -1) {
        state.users[idx] = { ...state.users[idx], ...userData };
        appendAudit(state, 'UPDATE_USER', 'Admin', `อัปเดตบัญชีผู้ใช้ ${userData.name} (Role: ${ROLES[userData.roleId]?.label || userData.roleId})`, 'info');
      }
    } else {
      const nextId = 'U' + String(state.users.length + 1).padStart(3, '0');
      state.users.push({
        id: nextId,
        name: userData.name,
        email: userData.email,
        roleId: userData.roleId,
        department: ROLES[userData.roleId]?.thaiLabel || 'ทั่วไป',
        status: 'Active',
        lastLogin: 'ยังไม่เคยเข้าสู่ระบบ'
      });
      appendAudit(state, 'CREATE_USER', 'Admin', `สร้างบัญชีผู้ใช้ใหม่ ${userData.name} (${userData.email})`, 'success');
    }
    saveState(state);
    return { ok: true };
  }

  function toggleUserStatus(userId) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถเปลี่ยนสถานะผู้ใช้ได้' };
    }
    const u = state.users.find((item) => item.id === userId);
    if (!u) return { ok: false, error: 'ไม่พบบัญชีผู้ใช้' };
    if (u.id === 'U001') return { ok: false, error: 'ไม่สามารถระงับบัญชี Admin หลักได้' };
    u.status = u.status === 'Active' ? 'Suspended' : 'Active';
    appendAudit(state, 'TOGGLE_USER', 'Admin', `เปลี่ยนสถานะผู้ใช้ ${u.name} เป็น ${u.status}`, 'warning');
    saveState(state);
    return { ok: true, user: u };
  }

  function createBackup(note) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถสำรองข้อมูลได้' };
    }
    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }).replace(':', '');
    const filename = `msb-backup-20261129-${nowTime}.json`;
    const jsonPayload = JSON.stringify(state, null, 2);
    const sizeKb = +(new Blob([jsonPayload]).size / 1024).toFixed(1);

    const record = {
      id: 'BK' + Date.now(),
      filename,
      createdAt: formatNowStamp(),
      createdBy: role.user,
      sizeKb,
      type: 'Manual',
      note: note || 'สำรองฐานข้อมูลทั้งหมดโดยผู้ดูแลระบบ'
    };
    state.backups.unshift(record);
    appendAudit(state, 'SYSTEM_BACKUP', 'Backup', `สร้างไฟล์สำรองข้อมูล ${filename} (${sizeKb} KB)`, 'success');
    saveState(state);
    return { ok: true, record, json: JSON.stringify(state, null, 2) };
  }

  function restoreBackup(jsonText) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถกู้คืนข้อมูลได้' };
    }
    try {
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed.products) || !Array.isArray(parsed.customers) || !Array.isArray(parsed.bills)) {
        return { ok: false, error: 'โครงสร้างไฟล์ Backup ไม่ถูกต้อง (ต้องมี products, customers, bills)' };
      }
      const hydrated = hydrateState(parsed);
      hydrated.currentUser = ROLES.admin;
      appendAudit(hydrated, 'RESTORE_BACKUP', 'Backup', 'กู้คืนฐานข้อมูลจากไฟล์ Backup JSON เรียบร้อย', 'warning');
      saveState(hydrated);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'ไม่สามารถอ่านไฟล์ JSON Backup ได้' };
    }
  }

  function setRole(roleId, reason) {
    const state = loadState();
    if (ROLES[roleId]) {
      const prevLabel = state.currentUser ? state.currentUser.label : '-';
      state.currentUser = ROLES[roleId];
      appendAudit(
        state,
        reason === 'login' ? 'USER_LOGIN' : 'SWITCH_ROLE',
        'Auth',
        reason === 'login'
          ? `เข้าสู่ระบบด้วยสิทธิ์ ${ROLES[roleId].label} (${ROLES[roleId].email})`
          : `สลับบทบาทจาก ${prevLabel} เป็น ${ROLES[roleId].label}`,
        'info'
      );
      saveState(state);
    }
    return state.currentUser;
  }

  function formatMoney(num) {
    return (Number(num) || 0).toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatInt(num) {
    return (Number(num) || 0).toLocaleString('th-TH');
  }

  /**
   * Convert numeric amount to Thai Baht wording (e.g. 17976 -> หนึ่งหมื่นเจ็ดพันเก้าร้อยเจ็ดสิบหกบาทถ้วน)
   */
  function numberToThaiBaht(amount) {
    const num = Number(amount);
    if (isNaN(num) || num === 0) return 'ศูนย์บาทถ้วน';
    const txtNum = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const txtDigit = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

    function convertSection(nStr) {
      let res = '';
      const len = nStr.length;
      for (let i = 0; i < len; i++) {
        const d = parseInt(nStr[i], 10);
        const pos = len - i - 1;
        if (d === 0) continue;
        if (pos === 0 && d === 1 && len > 1) {
          res += 'เอ็ด';
        } else if (pos === 1 && d === 2) {
          res += 'ยี่';
        } else if (pos === 1 && d === 1) {
          res += '';
        } else {
          res += txtNum[d];
        }
        res += txtDigit[pos];
      }
      return res;
    }

    const fixed = Math.abs(num).toFixed(2);
    const [intPart, decPart] = fixed.split('.');
    let bahtText = '';

    if (intPart === '0') {
      bahtText = 'ศูนย์บาท';
    } else {
      // Handle millions cleanly
      if (intPart.length > 6) {
        const millions = intPart.slice(0, -6);
        const rest = intPart.slice(-6);
        bahtText = convertSection(millions) + 'ล้าน' + convertSection(rest) + 'บาท';
      } else {
        bahtText = convertSection(intPart) + 'บาท';
      }
    }

    if (decPart === '00') {
      bahtText += 'ถ้วน';
    } else {
      bahtText += convertSection(decPart) + 'สตางค์';
    }
    return bahtText;
  }

  global.MSBStore = {
    COMPANY_INFO,
    ROLES,
    DOC_TYPES,
    loadState,
    saveState,
    resetState,
    getCurrentRole,
    canAccessPage,
    canUseDocType,
    hasPermission,
    addAuditLog,
    calculateVat,
    generateNextDocNo,
    createBill,
    adjustStock,
    saveProduct,
    saveCustomer,
    saveUser,
    toggleUserStatus,
    createBackup,
    restoreBackup,
    setRole,
    formatMoney,
    formatInt,
    numberToThaiBaht
  };
})(window);
