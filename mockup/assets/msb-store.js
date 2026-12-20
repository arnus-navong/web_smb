/**
 * Mungkang Stock Billing (MSB) — Shared Interactive Data Store
 * บริษัท เจริญทรัพย์มั่งคั่ง (ธุรกิจขายสินค้าเครื่องเขียน — ตัดสต็อกเป็นแพ็ค)
 * Persisted in localStorage so Login, Overview, Compare Report, Stock Product,
 * Customer & Contact, and Billing & Sales Module share live synchronized state.
 */

(function (global) {
  const STORAGE_KEY = 'msb_app_state_v2';
  const API_BASE =
    global.location && global.location.protocol && global.location.protocol.startsWith('http')
      ? global.location.port === '5173' || global.location.port === '8000'
        ? '/api/v1'
        : 'http://127.0.0.1:5173/api/v1'
      : null;

  let backendOnline = false;

  function apiHeaders() {
    let actorEmail = 'admin@mungkang.co.th';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.currentUser && parsed.currentUser.email) {
          actorEmail = parsed.currentUser.email;
        }
      }
    } catch (_e) {}
    return {
      'Content-Type': 'application/json',
      'X-Actor-Email': actorEmail
    };
  }

  async function apiRequest(path, method = 'GET', body = null) {
    if (!API_BASE) return null;
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: apiHeaders(),
        body: body !== null ? JSON.stringify(body) : undefined
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data.detail || 'เกิดข้อผิดพลาดจากเซิร์ฟเวอร์' };
      }
      backendOnline = true;
      return { ok: true, data };
    } catch (_err) {
      return null;
    }
  }

  async function syncFromServer() {
    const res = await apiRequest('/state', 'GET');
    if (!res || !res.ok || !res.data) return { ok: false, offline: true };
    const current = loadState();
    const server = res.data;
    const merged = hydrateState({
      ...current,
      categories: Array.isArray(server.categories) ? server.categories : current.categories,
      products: Array.isArray(server.products) ? server.products : current.products,
      customers: Array.isArray(server.customers) ? server.customers : current.customers,
      bills: Array.isArray(server.bills) ? server.bills : current.bills,
      stockMovements: Array.isArray(server.stockMovements) ? server.stockMovements : current.stockMovements,
      users: Array.isArray(server.users) ? server.users : current.users,
      auditLogs: Array.isArray(server.auditLogs) ? server.auditLogs : current.auditLogs,
      backups: Array.isArray(server.backups) ? server.backups : current.backups
    });
    saveState(merged);
    if (global.dispatchEvent) {
      global.dispatchEvent(new CustomEvent('msb:synced', { detail: merged }));
    }
    return { ok: true, source: server.source || 'xampp_mariadb', state: merged };
  }

  async function loginWithApi(email, password) {
    return apiRequest('/auth/login', 'POST', { email, password });
  }

  async function changeOwnPassword(currentPassword, newPassword) {
    if (!currentPassword) {
      return { ok: false, error: 'กรุณากรอกรหัสผ่านเดิม' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' };
    }
    if (newPassword === currentPassword) {
      return { ok: false, error: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม' };
    }

    const state = loadState();
    const role = state.currentUser || ROLES.admin;

    if (API_BASE) {
      const apiRes = await apiRequest('/auth/change-password', 'POST', {
        email: role.email,
        current_password: currentPassword,
        new_password: newPassword
      });
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถเปลี่ยนรหัสผ่านได้' };
        }
        await syncFromServer();
        return { ok: true, message: (apiRes.data && apiRes.data.message) || 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' };
      }
    }

    // Offline file:// fallback
    const idx = state.users.findIndex(
      (u) => u.email && role.email && u.email.toLowerCase() === role.email.toLowerCase()
    );
    if (idx !== -1) {
      state.users[idx].passwordUpdatedAt = new Date().toISOString().slice(0, 10);
    }
    appendAudit(state, 'CHANGE_OWN_PASSWORD', 'auth', `ผู้ใช้งาน ${role.user} (${role.email}) เปลี่ยนรหัสผ่านของตนเอง`, 'info');
    saveState(state);
    return { ok: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว (โหมดออฟไลน์)' };
  }

  async function updateOwnProfile(profileData) {
    const cleanName = String(profileData.name || '').trim();
    const cleanDept = String(profileData.department || '').trim();
    const cleanPhone = String(profileData.phone || '').trim();
    if (!cleanName) {
      return { ok: false, error: 'กรุณากรอกชื่อ-สกุล' };
    }

    const state = loadState();
    const role = state.currentUser || ROLES.admin;

    if (API_BASE) {
      const apiRes = await apiRequest('/auth/profile', 'PATCH', {
        email: role.email,
        name: cleanName,
        department: cleanDept,
        phone: cleanPhone
      });
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถบันทึกข้อมูลส่วนตัวได้' };
        }
        const refreshed = await syncFromServer();
        const latest = (refreshed && refreshed.state) || loadState();
        latest.currentUser = {
          ...latest.currentUser,
          user: cleanName
        };
        saveState(latest);
        return { ok: true, message: (apiRes.data && apiRes.data.message) || 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว' };
      }
    }

    // Offline file:// fallback
    state.currentUser = { ...role, user: cleanName };
    const idx = state.users.findIndex(
      (u) => u.email && role.email && u.email.toLowerCase() === role.email.toLowerCase()
    );
    if (idx !== -1) {
      state.users[idx].name = cleanName;
      state.users[idx].department = cleanDept || state.users[idx].department;
      state.users[idx].phone = cleanPhone;
    }
    appendAudit(state, 'UPDATE_OWN_PROFILE', 'auth', `ผู้ใช้งาน ${cleanName} (${role.email}) อัปเดตข้อมูลส่วนตัว`, 'info');
    saveState(state);
    return { ok: true, message: 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว' };
  }

  function pushToApi(path, method, payload) {
    if (!API_BASE) return;
    apiRequest(path, method, payload).then((res) => {
      if (res && res.ok) {
        syncFromServer();
      }
    });
  }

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
      allowedReportTabs: ['yoy', 'monthly-sales', 'current-stock', 'monthly-stock'],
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
      allowedReportTabs: ['yoy', 'monthly-sales', 'current-stock', 'monthly-stock'],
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
      permissions: 'รับสินค้าเข้าสต็อก • ระบุล็อต • แจ้งเตือนของใกล้หมด • ออกใบส่งสินค้า • รายงานสต็อก',
      allowedPages: ['overview', 'billing', 'stock', 'customer', 'compare'],
      allowedDocTypes: ['DELIVERY_NOTE'],
      allowedReportTabs: ['current-stock', 'monthly-stock'],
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
      allowedReportTabs: ['yoy', 'monthly-sales', 'current-stock', 'monthly-stock'],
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
      badgeBg: 'bg-steel-50 text-navy-900 border border-steel-200',
      pillClass: 'border-steel-500 bg-steel-50 text-navy-900',
      desc: 'ออกใบกำกับภาษีขายพร้อมตัดสต็อกสินค้าเป็นแพ็คอัตโนมัติ'
    },
    QUOTATION: {
      code: 'QUOTATION',
      prefix: 'QT',
      thaiName: 'ใบเสนอราคา',
      shortName: 'ใบเสนอราคา',
      enName: 'QUOTATION',
      deductsStock: false,
      badgeBg: 'bg-sky-50 text-sky-700 border border-sky-200',
      pillClass: 'border-sky-500 bg-sky-50 text-sky-800',
      desc: 'เสนอราคาสินค้าพร้อมคำนวณ VAT (ยังไม่ตัดสต็อกจนกว่าจะเปิดบิลส่งของ/ขาย)'
    },
    DELIVERY_NOTE: {
      code: 'DELIVERY_NOTE',
      prefix: 'DO',
      thaiName: 'ใบส่งสินค้า',
      shortName: 'ใบส่งสินค้า',
      enName: 'DELIVERY ORDER',
      deductsStock: true,
      badgeBg: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      pillClass: 'border-emerald-500 bg-emerald-50 text-emerald-800',
      desc: 'จัดส่งสินค้าให้ลูกค้าและตัดสต็อกคลังสินค้าเป็นแพ็คทันที'
    },
    INVOICE: {
      code: 'INVOICE',
      prefix: 'INV',
      thaiName: 'ใบแจ้งหนี้ (Invoice)',
      shortName: 'Invoice',
      enName: 'COMMERCIAL INVOICE',
      deductsStock: true,
      badgeBg: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
      pillClass: 'border-indigo-500 bg-indigo-50 text-indigo-800',
      desc: 'ใบวางบิล/ใบแจ้งหนี้เครดิตเทอม พร้อมตัดสต็อกตามจำนวนแพ็คที่ขาย'
    }
  };

  const DOC_STATUS_OPTIONS = {
    QUOTATION: [
      { code: 'draft', label: 'ร่างเอกสาร', group: 'PENDING_REVIEW', badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', desc: 'จัดเตรียมใบเสนอราคายังไม่ส่งลูกค้า' },
      { code: 'sent', label: 'กำลังรอพิจารณา', group: 'PENDING_REVIEW', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500', desc: 'ส่งใบเสนอราคาแล้ว กำลังรอลูกค้าพิจารณาอนุมัติ' },
      { code: 'approved', label: 'อนุมัติแล้ว • รอใบแจ้งหนี้', group: 'WAITING_INVOICE', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500', desc: 'ลูกค้าอนุมัติแล้ว รอออกใบส่งของ/ใบแจ้งหนี้' },
      { code: 'converted', label: 'ออกใบแจ้งหนี้แล้ว', group: 'COMPLETED', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', desc: 'แปลงเป็นใบแจ้งหนี้/ใบกำกับภาษีเรียบร้อย' },
      { code: 'rejected', label: 'ไม่อนุมัติ', group: 'CANCELLED', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', desc: 'ลูกค้าไม่ตกลงตามใบเสนอราคา' },
      { code: 'expired', label: 'หมดอายุ', group: 'CANCELLED', badge: 'bg-slate-100 text-slate-500 border-slate-200', dot: 'bg-slate-400', desc: 'เกินกำหนดวันยืนราคาในใบเสนอราคา' }
    ],
    DELIVERY_NOTE: [
      { code: 'draft', label: 'ร่างเอกสาร', group: 'PENDING_REVIEW', badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', desc: 'ร่างใบส่งสินค้ายังไม่ยืนยันจัดเตรียม' },
      { code: 'preparing', label: 'กำลังจัดเตรียมสินค้า', group: 'WAITING_INVOICE', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', desc: 'ฝ่ายคลังกำลังจัดแพ็คสินค้าตามรายการ' },
      { code: 'shipped', label: 'กำลังจัดส่ง', group: 'WAITING_INVOICE', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500', desc: 'สินค้าอยู่ระหว่างขนส่งไปยังลูกค้า' },
      { code: 'partial_delivered', label: 'ส่งยังไม่ครบ (ค้างส่ง)', group: 'PARTIAL_DELIVERY', badge: 'bg-amber-50 text-amber-800 border-amber-300', dot: 'bg-amber-500', desc: 'ส่งสินค้าบางส่วนแล้ว ยังมียอดค้างส่งรอจัดส่งเพิ่มเติม' },
      { code: 'delivered', label: 'จัดส่งแล้ว • รอใบแจ้งหนี้', group: 'WAITING_INVOICE', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500', desc: 'ส่งมอบสินค้าครบแล้ว รอฝ่ายบัญชีออกใบแจ้งหนี้/ใบกำกับภาษี' },
      { code: 'cancelled', label: 'ยกเลิก', group: 'CANCELLED', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', desc: 'ยกเลิกใบส่งสินค้า' }
    ],
    TAX_INVOICE: [
      { code: 'unpaid', label: 'รอชำระเงิน', group: 'WAITING_PAYMENT', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', desc: 'ออกเอกสารแล้ว รอลูกค้าโอน/ชำระเงิน' },
      { code: 'partial', label: 'ชำระบางส่วน', group: 'WAITING_PAYMENT', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500', desc: 'ได้รับชำระเงินบางส่วนแล้ว ยังมียอดค้างชำระ' },
      { code: 'paid', label: 'ชำระเงินแล้ว', group: 'COMPLETED', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', desc: 'รับชำระเงินครบถ้วน ปิดรายการเรียบร้อย' },
      { code: 'void', label: 'ยกเลิกเอกสาร', group: 'CANCELLED', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', desc: 'ยกเลิกใบกำกับภาษี/ใบเสร็จรับเงิน (Void)' }
    ],
    INVOICE: [
      { code: 'unpaid', label: 'รอชำระเงิน', group: 'WAITING_PAYMENT', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', desc: 'วางบิลแล้ว รอลูกค้าชำระตามเครดิตเทอม' },
      { code: 'partial', label: 'ชำระบางส่วน', group: 'WAITING_PAYMENT', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500', desc: 'ได้รับชำระบางส่วน ยังมียอดคงค้าง' },
      { code: 'paid', label: 'ชำระเงินแล้ว', group: 'COMPLETED', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', desc: 'ลูกค้าชำระเงินครบถ้วนแล้ว' },
      { code: 'void', label: 'ยกเลิกเอกสาร', group: 'CANCELLED', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', desc: 'ยกเลิกใบแจ้งหนี้ (Void)' }
    ]
  };

  function getDefaultState() {
    return {
      currentUser: ROLES.admin,
      categories: [
        { id: 1, code: 'CAT-WRT', name: 'อุปกรณ์การเขียน', description: 'ปากกาลูกลื่น ปากกาไวท์บอร์ด ปากกาเน้นข้อความ และดินสอ' },
        { id: 2, code: 'CAT-PPR', name: 'กระดาษและสมุด', description: 'กระดาษถ่ายเอกสาร A4 สมุดปกอ่อน และกระดาษโน้ต' },
        { id: 3, code: 'CAT-FLD', name: 'แฟ้มและอุปกรณ์จัดเก็บ', description: 'แฟ้มสันกว้าง ซองเอกสาร และกล่องจัดเก็บเอกสาร' },
        { id: 4, code: 'CAT-OFF', name: 'อุปกรณ์สำนักงาน', description: 'ลวดเย็บกระดาษ เทปใส กาว และอุปกรณ์โต๊ะทำงาน' }
      ],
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
        { id: 'U001', username: 'admin', name: 'คุณธนพล เจริญทรัพย์', email: 'admin@mungkang.co.th', roleId: 'admin', department: 'ผู้บริหาร / IT', is_active: true, status: 'Active', lastLogin: '2026-12-06 09:05', passwordUpdatedAt: '2026-11-01' },
        { id: 'U002', username: 'sale_marketing', name: 'คุณศิริพร วงศ์สวัสดิ์', email: 'sale@mungkang.co.th', roleId: 'sale', department: 'ฝ่ายขายและการตลาด', is_active: true, status: 'Active', lastLogin: '2026-12-06 09:18', passwordUpdatedAt: '2026-11-01' },
        { id: 'U003', username: 'store', name: 'คุณสมชาย ภูเก็ตเจริญ', email: 'store@mungkang.co.th', roleId: 'store', department: 'ฝ่ายคลังสินค้า', is_active: true, status: 'Active', lastLogin: '2026-12-06 08:42', passwordUpdatedAt: '2026-11-01' },
        { id: 'U004', username: 'accounting', name: 'คุณพิมพ์ชนก รัตนากูล', email: 'account@mungkang.co.th', roleId: 'accounting', department: 'ฝ่ายบัญชีและการเงิน', is_active: true, status: 'Active', lastLogin: '2026-12-06 09:30', passwordUpdatedAt: '2026-11-01' }
      ],
      customRoles: [
        {
          id: 'auditor',
          label: 'Auditor',
          thaiLabel: 'ผู้ตรวจสอบภายใน (Custom)',
          description: 'ตรวจสอบเอกสารภาษี ประวัติสต็อก และรายงานยอดขายแบบอ่านอย่างเดียว',
          isBuiltIn: false,
          permissionTags: ['inventory:read', 'document:read', 'reporting:read', 'reporting:export'],
          permissions: 'เช็คสต็อก • ตรวจสอบเอกสาร • ดูและส่งออกรายงานยอดขาย'
        }
      ],
      auditLogs: [
        { id: 'AL001', timestamp: '2026-12-06 10:15', actor: 'คุณพิมพ์ชนก รัตนากูล', role: 'Accounting', module: 'billing', action: 'CREATE_INVOICE', detail: 'ออกใบกำกับภาษี IV-202612-001 (฿17,976.00 • VAT Exclude 7%)', level: 'success' },
        { id: 'AL002', timestamp: '2026-12-06 09:42', actor: 'คุณศิริพร วงศ์สวัสดิ์', role: 'Sale Marketing', module: 'reporting', action: 'EXPORT_CSV', detail: 'ส่งออกรายงาน Compare Report YoY (MSB_Compare_Report_2026_vs_2025.csv)', level: 'info' },
        { id: 'AL003', timestamp: '2026-12-06 09:18', actor: 'คุณศิริพร วงศ์สวัสดิ์', role: 'Sale Marketing', module: 'auth', action: 'USER_LOGIN', detail: 'เข้าสู่ระบบด้วยบัญชี sale@mungkang.co.th (IP 192.168.1.24)', level: 'info' },
        { id: 'AL004', timestamp: '2026-12-05 16:20', actor: 'คุณสมชาย ภูเก็ตเจริญ', role: 'Store', module: 'document', action: 'CREATE_DO', detail: 'ออกใบส่งสินค้า DO-202612-001 (15 แพ็ค) และตัดสต็อกอัตโนมัติ', level: 'success' },
        { id: 'AL005', timestamp: '2026-12-05 11:05', actor: 'คุณสมชาย ภูเก็ตเจริญ', role: 'Store', module: 'inventory', action: 'RECEIVE_STOCK', detail: 'รับสินค้าเข้าคลัง STN-PPR-002 +60 แพ็ค (LOT-202612-B2)', level: 'success' },
        { id: 'AL006', timestamp: '2026-12-04 15:12', actor: 'คุณพิมพ์ชนก รัตนากูล', role: 'Accounting', module: 'document', action: 'VOID_DOCUMENT', detail: 'ยกเลิกใบแจ้งหนี้ร่าง IV-202612-000 เนื่องจากเปลี่ยนที่อยู่สาขาลูกค้า', level: 'warning' },
        { id: 'AL007', timestamp: '2026-12-04 08:30', actor: 'คุณธนพล เจริญทรัพย์', role: 'Admin', module: 'auth', action: 'SYSTEM_BACKUP', detail: 'สำรองฐานข้อมูลระบบอัตโนมัติ (msb-backup-20261204.json)', level: 'success' }
      ],
      systemErrors: [
        { id: 'ERR001', timestamp: '2026-12-06 09:51', service: 'billing-api', code: '422', type: 'STOCK_INSUFFICIENT', endpoint: 'POST /api/v1/delivery-orders', message: 'คำขอตัดสต็อก STN-WBD-009 (12 แพ็ค) เกินยอดคงเหลือ 5 แพ็ค', status: 'Resolved' },
        { id: 'ERR002', timestamp: '2026-12-06 08:14', service: 'auth-guard', code: '403', type: 'RBAC_DENIED', endpoint: 'GET /api/v1/admin/audit-logs', message: 'ปฏิเสธสิทธิ์การเข้าถึงจาก Role: sale_marketing', status: 'Resolved' },
        { id: 'ERR003', timestamp: '2026-12-05 17:40', service: 'mail-worker', code: '504', type: 'SMTP_TIMEOUT', endpoint: 'POST /api/v1/documents/send-email', message: 'เชื่อมต่อ SMTP relay ช้ากว่ากำหนด (Retry สำเร็จในครั้งที่ 2)', status: 'Monitoring' }
      ],
      backups: [
        { id: 'BK001', filename: 'msb-backup-20261206-0830.json', createdAt: '2026-12-06 08:30', createdBy: 'คุณธนพล เจริญทรัพย์', sizeKb: 45.2, type: 'Auto Daily', note: 'สำรองข้อมูลประจำวันก่อนเปิดรอบขาย' },
        { id: 'BK002', filename: 'msb-backup-20261201-1800.json', createdAt: '2026-12-01 18:00', createdBy: 'คุณธนพล เจริญทรัพย์', sizeKb: 42.6, type: 'Manual', note: 'สำรองข้อมูลปิดงวดเดือน พ.ย. 2569' }
      ]
    };
  }

  function hydrateState(parsed) {
    const def = getDefaultState();
    const state = { ...def, ...parsed };
    const roleId = parsed && parsed.currentUser && parsed.currentUser.id && ROLES[parsed.currentUser.id]
      ? parsed.currentUser.id
      : 'admin';
    state.currentUser = {
      ...ROLES[roleId],
      user: (parsed && parsed.currentUser && parsed.currentUser.user) || ROLES[roleId].user,
      email: (parsed && parsed.currentUser && parsed.currentUser.email) || ROLES[roleId].email
    };
    if (!Array.isArray(state.users)) {
      state.users = def.users;
    } else {
      state.users = state.users.map((u, idx) => ({
        username: u.username || (u.email ? u.email.split('@')[0] : 'user' + (idx + 1)),
        department: u.department || (ROLES[u.roleId]?.thaiLabel || 'ทั่วไป'),
        passwordUpdatedAt: u.passwordUpdatedAt || '2026-11-01',
        ...u,
        is_active: u.is_active !== undefined ? Boolean(u.is_active) : u.status !== 'Suspended',
        status: (u.is_active !== undefined ? u.is_active : u.status !== 'Suspended') ? 'Active' : 'Suspended'
      })).filter((u) => u.roleId !== 'delivery');
    }
    if (!Array.isArray(state.categories) || state.categories.length === 0) {
      state.categories = def.categories;
    } else {
      state.categories = state.categories
        .map((c, idx) =>
          typeof c === 'string'
            ? { id: idx + 1, code: 'CAT-' + String(idx + 1).padStart(3, '0'), name: c, description: '' }
            : { id: c.id || idx + 1, code: c.code || 'CAT-' + String(idx + 1).padStart(3, '0'), name: String(c.name || '').trim(), description: c.description || '' }
        )
        .filter((c) => c.name);
    }
    const knownCatNames = new Set(state.categories.map((c) => c.name));
    (state.products || []).forEach((p) => {
      if (p && p.category && !knownCatNames.has(p.category)) {
        knownCatNames.add(p.category);
        state.categories.push({
          id: state.categories.length + 1,
          code: 'CAT-' + String(state.categories.length + 1).padStart(3, '0'),
          name: p.category,
          description: ''
        });
      }
    });
    if (!Array.isArray(state.customRoles)) state.customRoles = def.customRoles;
    if (!Array.isArray(state.auditLogs)) state.auditLogs = def.auditLogs;
    if (!Array.isArray(state.systemErrors)) state.systemErrors = def.systemErrors;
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

  function getAllRoles() {
    return Object.values(ROLES).map((r) => ({ ...r, isBuiltIn: true }));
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
    return `2026-12-06 ${nowTime}`;
  }

  function normalizeAuditModule(moduleName) {
    const map = {
      Auth: 'auth',
      Stock: 'inventory',
      Billing: 'billing',
      Document: 'document',
      Customer: 'billing',
      Report: 'reporting',
      Admin: 'auth',
      Backup: 'auth'
    };
    const key = String(moduleName || 'auth');
    return map[key] || key.toLowerCase();
  }

  function appendAudit(state, action, moduleName, detail, level = 'info') {
    const role = state.currentUser || ROLES.admin;
    if (!Array.isArray(state.auditLogs)) state.auditLogs = [];
    state.auditLogs.unshift({
      id: 'AL' + Date.now() + Math.floor(Math.random() * 99),
      timestamp: formatNowStamp(),
      actor: role.user,
      role: role.label,
      module: normalizeAuditModule(moduleName),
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

  function generateNextDocNo(docTypeCode, dateStr) {
    const state = loadState();
    const meta = DOC_TYPES[docTypeCode] || DOC_TYPES.TAX_INVOICE;
    const cleanDate = String(dateStr || '2026-12-06').replace(/[^0-9]/g, '');
    const ym = cleanDate.length >= 6 ? cleanDate.slice(0, 6) : '202612';
    const prefix = `${meta.prefix}-${ym}-`;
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
  function createBill(payload, skipApiPush) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    const docMeta = DOC_TYPES[payload.docType] || DOC_TYPES.TAX_INVOICE;

    if (!canUseDocType(payload.docType, role)) {
      appendAudit(state, 'DENIED_BILL', 'Billing', `ปฏิเสธการออกเอกสาร ${docMeta.shortName} โดยสิทธิ์ ${role.label}`, 'warning');
      saveState(state);
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์ออกเอกสารประเภท "${docMeta.shortName}"` };
    }

    const shouldDeduct = payload.deductStock !== undefined ? payload.deductStock : docMeta.deductsStock;
    const allowPartial = Boolean(payload.allowPartialDelivery && payload.docType === 'DELIVERY_NOTE');
    const refDocNo = (payload.refDocNo || '').trim() || null;
    const refBill = refDocNo ? (state.bills || []).find((b) => b.docNo === refDocNo) : null;
    const effectiveDeduct =
      payload.deductStock !== undefined
        ? Boolean(payload.deductStock)
        : refBill && refBill.stockDeducted
        ? false
        : docMeta.deductsStock;

    // Validate stock availability first if deducting (unless DO allows partial delivery)
    if (effectiveDeduct) {
      for (const item of payload.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (!prod) {
          return { ok: false, error: `ไม่พบสินค้า ${item.name} ในระบบคลัง` };
        }
        if (!allowPartial && item.qtyPacks > prod.stockPacks) {
          return {
            ok: false,
            error: `สต็อกไม่เพียงพอ: ${prod.name} (คงเหลือ ${prod.stockPacks} แพ็ค แต่ต้องการ ${item.qtyPacks} แพ็ค)`
          };
        }
      }
    }

    const billDate = payload.date || '2026-12-06';
    const docNo = payload.docNo || generateNextDocNo(payload.docType, billDate);
    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

    const enrichedItems = [];
    const round1Parts = [];
    const pendingParts = [];

    // Deduct pack stock and write movement ledger
    payload.items.forEach((item) => {
      const prod = state.products.find((p) => p.id === item.productId);
      const qtyPacks = Number(item.qtyPacks) || 1;
      let deliveredPacks = qtyPacks;

      if (effectiveDeduct && prod) {
        deliveredPacks = allowPartial ? Math.min(qtyPacks, Math.max(0, prod.stockPacks)) : qtyPacks;
        if (deliveredPacks > 0) {
          prod.stockPacks = Math.max(0, prod.stockPacks - deliveredPacks);
          prod.updatedAt = billDate;
          state.stockMovements.unshift({
            id: 'M' + Date.now() + Math.floor(Math.random() * 99),
            date: `${billDate} ${nowTime}`,
            sku: prod.sku,
            productName: prod.name,
            lot: prod.lot,
            type: 'OUT',
            packs: -deliveredPacks,
            ref: docNo,
            actor: state.currentUser.user,
            note: allowPartial && deliveredPacks < qtyPacks
              ? `ตัดสต็อกรอบที่ 1 (สั่ง ${qtyPacks} ส่งรอบนี้ ${deliveredPacks} แพ็ค)`
              : `ตัดสต็อกอัตโนมัติ (${docMeta.shortName})`
          });
        }
      }

      const pendingPacks = payload.docType === 'DELIVERY_NOTE' ? Math.max(0, qtyPacks - deliveredPacks) : 0;
      if (payload.docType === 'DELIVERY_NOTE') {
        if (deliveredPacks > 0) round1Parts.push(`${item.name} x ${deliveredPacks} แพ็ค`);
        if (pendingPacks > 0) pendingParts.push(`${item.name} ค้าง ${pendingPacks} แพ็ค`);
      }

      enrichedItems.push({
        ...item,
        qtyPacks,
        deliveredPacks: payload.docType === 'DELIVERY_NOTE' ? deliveredPacks : undefined,
        pendingPacks: payload.docType === 'DELIVERY_NOTE' ? pendingPacks : undefined
      });
    });

    const totalOrderedPacks = enrichedItems.reduce((s, it) => s + (Number(it.qtyPacks) || 0), 0);
    const totalDeliveredPacks = payload.docType === 'DELIVERY_NOTE'
      ? enrichedItems.reduce((s, it) => s + (Number(it.deliveredPacks) || 0), 0)
      : totalOrderedPacks;
    const totalPendingPacks = payload.docType === 'DELIVERY_NOTE'
      ? Math.max(0, totalOrderedPacks - totalDeliveredPacks)
      : 0;

    const statusMap = {
      TAX_INVOICE: { label: 'ชำระเงินแล้ว', code: 'paid' },
      QUOTATION: { label: 'กำลังรอพิจารณา', code: 'sent' },
      DELIVERY_NOTE:
        totalPendingPacks > 0
          ? { label: 'ส่งยังไม่ครบ (ค้างส่ง)', code: 'partial_delivered' }
          : { label: 'จัดส่งแล้ว • รอใบแจ้งหนี้', code: 'delivered' },
      INVOICE: { label: 'รอชำระเงิน', code: 'unpaid' }
    };

    const stMeta = statusMap[payload.docType] || { label: 'ออกเอกสารแล้ว', code: 'sent' };
    const shipments =
      payload.docType === 'DELIVERY_NOTE'
        ? [
            {
              roundNo: 1,
              shippedDate: billDate,
              totalPacks: totalDeliveredPacks,
              itemsSummary:
                (round1Parts.length ? round1Parts.join(', ') : 'ยังไม่สามารถจัดส่งในรอบที่ 1 (สต็อกคลัง 0 แพ็ค)') +
                (pendingParts.length ? ` | ค้างส่ง: ${pendingParts.join(', ')}` : ''),
              note:
                totalPendingPacks > 0
                  ? `จัดส่งรอบที่ 1 (ทยอยส่ง ${totalDeliveredPacks}/${totalOrderedPacks} แพ็ค • ค้างส่ง ${totalPendingPacks} แพ็ค)`
                  : 'จัดส่งครบตามจำนวนสั่งซื้อในรอบที่ 1',
              actor: state.currentUser.user,
              createdAt: `${billDate} ${nowTime}`
            }
          ]
        : undefined;

    const newBill = {
      id: 'B' + Date.now(),
      docNo,
      docType: payload.docType,
      date: billDate,
      dueDate: payload.dueDate || billDate,
      customerId: payload.customerId,
      customerName: payload.customerName,
      vatType: payload.vatType,
      refDocNo: refDocNo,
      refDocType: refBill ? refBill.docType : null,
      linkedDocs: [],
      items: enrichedItems,
      totalOrderedPacks: payload.docType === 'DELIVERY_NOTE' ? totalOrderedPacks : undefined,
      totalDeliveredPacks: payload.docType === 'DELIVERY_NOTE' ? totalDeliveredPacks : undefined,
      totalPendingPacks: payload.docType === 'DELIVERY_NOTE' ? totalPendingPacks : undefined,
      shipments,
      subtotal: payload.subtotal,
      discountTotal: payload.discountTotal,
      beforeVat: payload.beforeVat,
      vatAmount: payload.vatAmount,
      grandTotal: payload.grandTotal,
      status: stMeta.label,
      statusCode: stMeta.code,
      stockDeducted: Boolean((effectiveDeduct && totalDeliveredPacks > 0) || (refBill && refBill.stockDeducted)),
      createdBy: state.currentUser.user,
      note: payload.note || ''
    };

    if (refBill) {
      if (!Array.isArray(refBill.linkedDocs)) refBill.linkedDocs = [];
      refBill.linkedDocs.push({ docNo, docType: payload.docType });
      if (refBill.docType === 'QUOTATION') {
        if (payload.docType === 'TAX_INVOICE' || payload.docType === 'INVOICE') {
          refBill.statusCode = 'converted';
          refBill.status = 'ออกใบแจ้งหนี้แล้ว';
        } else if (payload.docType === 'DELIVERY_NOTE' && (refBill.statusCode === 'sent' || refBill.statusCode === 'draft')) {
          refBill.statusCode = 'approved';
          refBill.status = 'อนุมัติแล้ว • รอใบแจ้งหนี้';
        }
      }
    }

    state.bills.unshift(newBill);
    appendAudit(
      state,
      'CREATE_' + payload.docType,
      'Billing',
      totalPendingPacks > 0
        ? `ออกใบส่งสินค้า ${docNo}${refDocNo ? ` (อ้างอิง ${refDocNo})` : ''} (ส่งยังไม่ครบ: ส่งรอบแรก ${totalDeliveredPacks}/${totalOrderedPacks} แพ็ค • ค้างส่ง ${totalPendingPacks} แพ็ค)`
        : `ออกเอกสาร ${docNo}${refDocNo ? ` (อ้างอิง ${refDocNo})` : ''} (${docMeta.shortName}) ลูกค้า ${payload.customerName} ยอด ฿${formatMoney(payload.grandTotal)}`,
      totalPendingPacks > 0 ? 'warning' : 'success'
    );
    saveState(state);
    if (!skipApiPush) {
      pushToApi('/documents', 'POST', {
        docType: payload.docType,
        customerId: payload.customerId,
        date: billDate,
        dueDate: payload.dueDate || billDate,
        vatType: payload.vatType,
        deductStock: payload.deductStock !== undefined ? payload.deductStock : effectiveDeduct,
        allowPartialDelivery: allowPartial,
        refDocNo: refDocNo,
        note: payload.note || '',
        items: (payload.items || []).map((it) => ({
          productId: it.productId,
          qtyPacks: Number(it.qtyPacks) || 1,
          pricePerPack: Number(it.pricePerPack) || 0,
          discount: Number(it.discount) || 0
        }))
      });
    }
    return { ok: true, bill: newBill };
  }

  async function createBillAsync(payload) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    const docMeta = DOC_TYPES[payload.docType] || DOC_TYPES.TAX_INVOICE;

    if (!canUseDocType(payload.docType, role)) {
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์ออกเอกสารประเภท "${docMeta.shortName}"` };
    }

    if (API_BASE) {
      const refDocNo = (payload.refDocNo || '').trim() || null;
      const allowPartial = Boolean(payload.allowPartialDelivery && payload.docType === 'DELIVERY_NOTE');
      const billDate = payload.date || '2026-12-06';
      const bodyPayload = {
        docType: payload.docType,
        customerId: payload.customerId,
        date: billDate,
        dueDate: payload.dueDate || billDate,
        vatType: payload.vatType,
        allowPartialDelivery: allowPartial,
        refDocNo: refDocNo,
        note: payload.note || '',
        items: (payload.items || []).map((it) => ({
          productId: it.productId,
          qtyPacks: Number(it.qtyPacks) || 1,
          pricePerPack: Number(it.pricePerPack) || 0,
          discount: Number(it.discount) || 0
        }))
      };
      if (payload.deductStock !== undefined) {
        bodyPayload.deductStock = payload.deductStock;
      }
      const apiRes = await apiRequest('/documents', 'POST', bodyPayload);
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถสร้างเอกสารได้' };
        }
        const synced = await syncFromServer();
        const latest = (synced && synced.state) || loadState();
        const createdDocNo = apiRes.data && apiRes.data.docNo;
        const foundBill = (latest.bills || []).find((b) => b.docNo === createdDocNo) || latest.bills[0];
        return { ok: true, bill: foundBill, api: apiRes.data };
      }
    }

    return createBill(payload, true);
  }

  async function deliverRemaining(billIdOrDocNo, deliverItems, note) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canReceiveStock && !role.canManageSystem) {
      return { ok: false, error: 'เฉพาะฝ่ายคลังสินค้า (Store) หรือผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถตัดสต็อกจัดส่งยอดค้างส่งได้' };
    }
    const bill = (state.bills || []).find((b) => b.id === billIdOrDocNo || b.docNo === billIdOrDocNo);
    if (!bill) {
      return { ok: false, error: 'ไม่พบใบส่งสินค้าในระบบ' };
    }
    if (!Array.isArray(deliverItems) || deliverItems.length === 0) {
      return { ok: false, error: 'กรุณาระบุจำนวนสินค้าที่ต้องการจัดส่งเพิ่มอย่างน้อย 1 รายการ' };
    }

    if (API_BASE) {
      const targetKey = bill.docNo || bill.id;
      const apiRes = await apiRequest(`/delivery-orders/${encodeURIComponent(targetKey)}/deliver-remaining`, 'POST', {
        items: deliverItems.map((it) => ({
          productId: it.productId,
          sku: it.sku,
          deliverPacks: Number(it.deliverPacks) || 0
        })),
        note: note || ''
      });
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถบันทึกการจัดส่งยอดค้างส่งได้' };
        }
        await syncFromServer();
        return { ok: true, ...(apiRes.data || {}) };
      }
    }

    // Offline file:// fallback
    const today = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const existingShipments = Array.isArray(bill.shipments) ? bill.shipments : [];
    const nextRound = existingShipments.reduce((m, s) => Math.max(m, Number(s.roundNo) || 0), 0) + 1;

    let shippedPacks = 0;
    const parts = [];

    for (const req of deliverItems) {
      const qty = Number(req.deliverPacks) || 0;
      if (qty <= 0) continue;
      const line = (bill.items || []).find((it) => it.productId === req.productId || it.sku === req.sku);
      if (!line) return { ok: false, error: `ไม่พบรายการสินค้า ${req.sku || req.productId} ในใบส่งสินค้า` };
      const curDelivered = Number(line.deliveredPacks || 0);
      const curPending = Math.max(0, Number(line.qtyPacks || 0) - curDelivered);
      if (qty > curPending) {
        return { ok: false, error: `จำนวนส่งเพิ่มของ ${line.name} เกินยอดค้างส่ง (${curPending} แพ็ค)` };
      }
      const prod = state.products.find((p) => p.id === line.productId || p.sku === line.sku);
      if (!prod || prod.stockPacks < qty) {
        return { ok: false, error: `สต็อกคลังของ ${line.name} ไม่เพียงพอ (คงเหลือ ${prod ? prod.stockPacks : 0} แพ็ค)` };
      }
      prod.stockPacks -= qty;
      prod.updatedAt = today;
      line.deliveredPacks = curDelivered + qty;
      line.pendingPacks = Math.max(0, Number(line.qtyPacks || 0) - line.deliveredPacks);
      shippedPacks += qty;
      parts.push(`${line.name} x ${qty} แพ็ค`);
      state.stockMovements.unshift({
        id: 'M' + Date.now() + Math.floor(Math.random() * 99),
        date: `${today} ${nowTime}`,
        sku: prod.sku,
        productName: prod.name,
        lot: prod.lot,
        type: 'OUT',
        packs: -qty,
        ref: bill.docNo,
        actor: role.user,
        note: `จัดส่งยอดค้างส่งรอบที่ ${nextRound} ตาม ${bill.docNo}`
      });
    }

    const totalOrdered = (bill.items || []).reduce((s, it) => s + (Number(it.qtyPacks) || 0), 0);
    const totalDelivered = (bill.items || []).reduce((s, it) => s + (Number(it.deliveredPacks) || 0), 0);
    const totalPending = Math.max(0, totalOrdered - totalDelivered);

    bill.totalOrderedPacks = totalOrdered;
    bill.totalDeliveredPacks = totalDelivered;
    bill.totalPendingPacks = totalPending;
    bill.stockDeducted = true;
    bill.statusCode = totalPending === 0 ? 'delivered' : 'partial_delivered';
    bill.status = totalPending === 0 ? 'จัดส่งแล้ว • รอใบแจ้งหนี้' : 'ส่งยังไม่ครบ (ค้างส่ง)';
    if (!Array.isArray(bill.shipments)) bill.shipments = [];
    bill.shipments.push({
      roundNo: nextRound,
      shippedDate: today,
      totalPacks: shippedPacks,
      itemsSummary: parts.join(', '),
      note:
        (note || '').trim() ||
        (totalPending === 0
          ? `จัดส่งรอบที่ ${nextRound} ครบตามจำนวนสั่งซื้อเรียบร้อยแล้ว`
          : `จัดส่งยอดค้างส่งรอบที่ ${nextRound} (ยังค้างส่งอีก ${totalPending} แพ็ค)`),
      actor: role.user,
      createdAt: `${today} ${nowTime}`
    });

    appendAudit(
      state,
      'DELIVER_BACKORDER',
      'Document',
      `จัดส่งยอดค้างส่งรอบที่ ${nextRound} สำหรับ ${bill.docNo} เพิ่ม ${shippedPacks} แพ็ค (สะสม ${totalDelivered}/${totalOrdered} แพ็ค)`,
      totalPending === 0 ? 'success' : 'info'
    );
    saveState(state);
    return {
      ok: true,
      docNo: bill.docNo,
      roundNo: nextRound,
      shippedPacks,
      statusCode: bill.statusCode,
      status: bill.status,
      totalOrderedPacks: totalOrdered,
      totalDeliveredPacks: totalDelivered,
      totalPendingPacks: totalPending
    };
  }

  async function updateDocumentStatus(billIdOrDocNo, statusCode) {
    const state = loadState();
    const bill = (state.bills || []).find((b) => b.id === billIdOrDocNo || b.docNo === billIdOrDocNo);
    if (!bill) {
      return { ok: false, error: 'ไม่พบเอกสารในระบบ' };
    }
    const opts = DOC_STATUS_OPTIONS[bill.docType] || [];
    const matched = opts.find((o) => o.code === statusCode);
    if (!matched) {
      return { ok: false, error: 'สถานะเอกสารที่เลือกไม่ถูกต้อง' };
    }

    if (API_BASE) {
      const targetKey = bill.docNo || bill.id;
      const apiRes = await apiRequest(`/documents/${encodeURIComponent(targetKey)}/status`, 'PATCH', {
        status_code: statusCode
      });
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถอัปเดตสถานะเอกสารได้' };
        }
        await syncFromServer();
        return { ok: true, status: matched.label, statusCode: matched.code };
      }
    }

    bill.status = matched.label;
    bill.statusCode = matched.code;
    appendAudit(state, 'UPDATE_DOC_STATUS', 'Document', `อัปเดตสถานะเอกสาร ${bill.docNo} เป็น "${matched.label}"`, 'info');
    saveState(state);
    return { ok: true, status: matched.label, statusCode: matched.code };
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
    pushToApi(`/products/${encodeURIComponent(productId)}/adjust-stock`, 'POST', {
      deltaPacks: Number(deltaPacks),
      lot: lot || prod.lot,
      note: note || ''
    });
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
    if (productData.id) {
      pushToApi(`/products/${encodeURIComponent(productData.id)}`, 'PUT', productData);
    } else {
      pushToApi('/products', 'POST', productData);
    }
    return { ok: true };
  }

  async function addCategory(name, description) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canEditStock) {
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์เพิ่มหมวดหมู่สินค้า (เฉพาะ Admin และ Store)` };
    }
    const cleanName = String(name || '').trim();
    const cleanDesc = String(description || '').trim();
    if (!cleanName) {
      return { ok: false, error: 'กรุณาระบุชื่อหมวดหมู่สินค้า' };
    }
    if ((state.categories || []).some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      return { ok: false, error: `หมวดหมู่ "${cleanName}" มีอยู่ในระบบแล้ว` };
    }

    if (API_BASE) {
      const apiRes = await apiRequest('/categories', 'POST', { name: cleanName, description: cleanDesc });
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถเพิ่มหมวดหมู่สินค้าได้' };
        }
        await syncFromServer();
        return { ok: true, category: apiRes.data && apiRes.data.category ? apiRes.data.category : { name: cleanName } };
      }
    }

    const nextNum = (state.categories || []).length + 1;
    const created = {
      id: nextNum,
      code: 'CAT-' + String(nextNum).padStart(3, '0'),
      name: cleanName,
      description: cleanDesc
    };
    state.categories.push(created);
    appendAudit(state, 'ADD_CATEGORY', 'Stock', `เพิ่มหมวดหมู่สินค้าใหม่ "${cleanName}"`, 'success');
    saveState(state);
    return { ok: true, category: created };
  }

  async function deleteCategory(categoryIdOrName) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canEditStock) {
      return { ok: false, error: `สิทธิ์ ${role.label} ไม่มีสิทธิ์ลบหมวดหมู่สินค้า (เฉพาะ Admin และ Store)` };
    }
    const target = (state.categories || []).find(
      (c) => String(c.id) === String(categoryIdOrName) || c.name === categoryIdOrName
    );
    if (!target) {
      return { ok: false, error: 'ไม่พบหมวดหมู่สินค้า' };
    }
    const linked = (state.products || []).filter((p) => p.category === target.name);
    if (linked.length > 0) {
      return { ok: false, error: `ไม่สามารถลบหมวดหมู่ "${target.name}" ได้ เนื่องจากยังมีสินค้าอยู่ ${linked.length} รายการ` };
    }

    if (API_BASE && target.id) {
      const apiRes = await apiRequest(`/categories/${encodeURIComponent(target.id)}`, 'DELETE', null);
      if (apiRes) {
        if (!apiRes.ok) {
          return { ok: false, error: apiRes.error || 'ไม่สามารถลบหมวดหมู่สินค้าได้' };
        }
        await syncFromServer();
        return { ok: true, category: target };
      }
    }

    state.categories = (state.categories || []).filter((c) => c.name !== target.name);
    appendAudit(state, 'DELETE_CATEGORY', 'Stock', `ลบหมวดหมู่สินค้า "${target.name}"`, 'warning');
    saveState(state);
    return { ok: true, category: target };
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
    if (customerData.id) {
      pushToApi(`/customers/${encodeURIComponent(customerData.id)}`, 'PUT', customerData);
    } else {
      pushToApi('/customers', 'POST', customerData);
    }
    return { ok: true };
  }

  function saveUser(userData) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถจัดการผู้ใช้งานได้' };
    }
    const allRoles = getAllRoles();
    const targetRole = allRoles.find((r) => r.id === userData.roleId);
    const isActive = userData.is_active !== undefined ? Boolean(userData.is_active) : true;

    if (userData.id) {
      const idx = state.users.findIndex((u) => u.id === userData.id);
      if (idx !== -1) {
        const nextActive = userData.id === 'U001' ? true : isActive;
        state.users[idx] = {
          ...state.users[idx],
          name: userData.name,
          username: userData.username || state.users[idx].username,
          email: userData.email,
          roleId: userData.roleId,
          department: userData.department || targetRole?.thaiLabel || state.users[idx].department,
          is_active: nextActive,
          status: nextActive ? 'Active' : 'Suspended'
        };
        appendAudit(
          state,
          'UPDATE_USER',
          'auth',
          `แก้ไขบัญชี ${userData.name} (Role: ${targetRole?.label || userData.roleId}, is_active: ${nextActive})`,
          'info'
        );
      }
    } else {
      if (userData.password && userData.password.length < 6) {
        return { ok: false, error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' };
      }
      const nextId = 'U' + String(state.users.length + 1).padStart(3, '0');
      state.users.push({
        id: nextId,
        username: userData.username || userData.email.split('@')[0],
        name: userData.name,
        email: userData.email,
        roleId: userData.roleId,
        department: userData.department || targetRole?.thaiLabel || 'ทั่วไป',
        is_active: isActive,
        status: isActive ? 'Active' : 'Suspended',
        lastLogin: 'ยังไม่เคยเข้าสู่ระบบ',
        passwordUpdatedAt: new Date().toISOString().slice(0, 10)
      });
      appendAudit(
        state,
        'CREATE_USER',
        'auth',
        `สร้างบัญชีผู้ใช้ใหม่ ${userData.name} (${userData.email}) • Role: ${targetRole?.label || userData.roleId}`,
        'success'
      );
    }
    saveState(state);
    if (userData.id) {
      pushToApi(`/users/${encodeURIComponent(userData.id)}`, 'PUT', userData);
    } else {
      pushToApi('/users', 'POST', userData);
    }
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
    if (u.id === 'U001') return { ok: false, error: 'ไม่สามารถปิดสถานะบัญชี Admin หลักได้' };
    u.is_active = !u.is_active;
    u.status = u.is_active ? 'Active' : 'Suspended';
    appendAudit(state, 'TOGGLE_IS_ACTIVE', 'auth', `เปลี่ยนสถานะ is_active ของ ${u.name} เป็น ${u.is_active ? 'true (เปิดใช้งาน)' : 'false (ระงับ)'}`, 'warning');
    saveState(state);
    pushToApi(`/users/${encodeURIComponent(userId)}/toggle-active`, 'PATCH', {});
    return { ok: true, user: u };
  }

  function resetUserPassword(userId, newPassword) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถรีเซ็ตรหัสผ่านได้' };
    }
    const u = state.users.find((item) => item.id === userId);
    if (!u) return { ok: false, error: 'ไม่พบบัญชีผู้ใช้' };
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' };
    }
    u.passwordUpdatedAt = '2026-12-06';
    appendAudit(state, 'RESET_PASSWORD', 'auth', `รีเซ็ตรหัสผ่านบัญชี ${u.name} (${u.email}) เรียบร้อยแล้ว`, 'warning');
    saveState(state);
    pushToApi(`/users/${encodeURIComponent(userId)}/reset-password`, 'POST', { new_password: newPassword });
    return { ok: true, user: u };
  }

  function deleteUser(userId) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถลบบัญชีผู้ใช้ได้' };
    }
    const idx = state.users.findIndex((item) => item.id === userId);
    if (idx === -1) return { ok: false, error: 'ไม่พบบัญชีผู้ใช้' };
    const target = state.users[idx];
    if (target.id === 'U001') {
      return { ok: false, error: 'ไม่สามารถลบบัญชี Admin หลักของระบบได้' };
    }
    if (role.email && target.email && role.email.toLowerCase() === target.email.toLowerCase()) {
      return { ok: false, error: 'ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้' };
    }
    state.users.splice(idx, 1);
    appendAudit(state, 'DELETE_USER', 'auth', `ลบบัญชีผู้ใช้ ${target.name} (${target.email}) ออกจากระบบ`, 'warning');
    saveState(state);
    pushToApi(`/users/${encodeURIComponent(userId)}`, 'DELETE', null);
    return { ok: true, user: target };
  }

  function saveCustomRole(roleData) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถสร้างหรือแก้ไข Role ได้' };
    }
    const slug = String(roleData.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_');
    if (!slug) return { ok: false, error: 'กรุณาระบุรหัส Role (ภาษาอังกฤษ เช่น auditor)' };
    if (ROLES[slug]) return { ok: false, error: `ไม่สามารถใช้รหัส "${slug}" ซ้ำกับ Role หลักของระบบได้` };

    if (!Array.isArray(state.customRoles)) state.customRoles = [];
    const idx = state.customRoles.findIndex((r) => r.id === slug);
    const payload = {
      id: slug,
      label: roleData.label.trim(),
      thaiLabel: roleData.thaiLabel.trim() || roleData.label.trim(),
      description: roleData.description.trim() || '',
      permissionTags: Array.isArray(roleData.permissionTags) ? roleData.permissionTags : [],
      permissions: roleData.permissionsSummary || roleData.description.trim() || 'กำหนดสิทธิ์เฉพาะแผนก',
      isBuiltIn: false
    };

    if (idx !== -1) {
      state.customRoles[idx] = payload;
      appendAudit(state, 'UPDATE_ROLE', 'auth', `อัปเดตสิทธิ์ Role "${payload.label}" (${slug}) จำนวน ${payload.permissionTags.length} สิทธิ์`, 'info');
    } else {
      state.customRoles.push(payload);
      appendAudit(state, 'CREATE_ROLE', 'auth', `สร้าง Role ใหม่ "${payload.label}" (${slug}) จำนวน ${payload.permissionTags.length} สิทธิ์`, 'success');
    }
    saveState(state);
    return { ok: true, role: payload };
  }

  function deleteCustomRole(roleId) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) {
      return { ok: false, error: 'เฉพาะ Admin เท่านั้นที่สามารถลบ Role ได้' };
    }
    if (ROLES[roleId]) return { ok: false, error: 'ไม่สามารถลบ Role หลักทั้ง 4 ของระบบได้' };
    const inUse = state.users.some((u) => u.roleId === roleId);
    if (inUse) return { ok: false, error: 'ไม่สามารถลบ Role นี้ได้ เนื่องจากยังมีบัญชีผู้ใช้งานผูกอยู่' };
    state.customRoles = (state.customRoles || []).filter((r) => r.id !== roleId);
    appendAudit(state, 'DELETE_ROLE', 'auth', `ลบ Custom Role "${roleId}" ออกจากระบบ`, 'warning');
    saveState(state);
    return { ok: true };
  }

  function resolveSystemError(errorId) {
    const state = loadState();
    const role = state.currentUser || ROLES.admin;
    if (!role.canManageSystem) return { ok: false, error: 'เฉพาะ Admin เท่านั้น' };
    const err = (state.systemErrors || []).find((e) => e.id === errorId);
    if (!err) return { ok: false, error: 'ไม่พบรายการข้อผิดพลาด' };
    err.status = 'Resolved';
    appendAudit(state, 'RESOLVE_ERROR', 'auth', `ปิดสถานะข้อผิดพลาดระบบ ${err.type} (${err.endpoint})`, 'info');
    saveState(state);
    return { ok: true };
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
    pushToApi('/backups', 'POST', { filename, sizeKb, note: record.note });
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

  function setRole(roleId, reason, userOverride) {
    const state = loadState();
    if (ROLES[roleId]) {
      const prevLabel = state.currentUser ? state.currentUser.label : '-';
      state.currentUser = {
        ...ROLES[roleId],
        user: (userOverride && (userOverride.name || userOverride.user)) || ROLES[roleId].user,
        email: (userOverride && userOverride.email) || ROLES[roleId].email
      };
      appendAudit(
        state,
        reason === 'login' ? 'USER_LOGIN' : 'SWITCH_ROLE',
        'Auth',
        reason === 'login'
          ? `เข้าสู่ระบบด้วยสิทธิ์ ${state.currentUser.label} (${state.currentUser.email})`
          : `สลับบทบาทจาก ${prevLabel} เป็น ${state.currentUser.label}`,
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
    API_BASE,
    COMPANY_INFO,
    ROLES,
    DOC_TYPES,
    DOC_STATUS_OPTIONS,
    isBackendOnline: () => backendOnline,
    syncFromServer,
    loginWithApi,
    changeOwnPassword,
    updateOwnProfile,
    loadState,
    saveState,
    resetState,
    getCurrentRole,
    getAllRoles,
    canAccessPage,
    canUseDocType,
    hasPermission,
    addAuditLog,
    calculateVat,
    generateNextDocNo,
    createBill,
    createBillAsync,
    deliverRemaining,
    updateDocumentStatus,
    adjustStock,
    saveProduct,
    addCategory,
    deleteCategory,
    saveCustomer,
    saveUser,
    toggleUserStatus,
    resetUserPassword,
    deleteUser,
    saveCustomRole,
    deleteCustomRole,
    resolveSystemError,
    createBackup,
    restoreBackup,
    setRole,
    formatMoney,
    formatInt,
    numberToThaiBaht
  };

  // Auto-sync live data from FastAPI + XAMPP MariaDB in the background when served via HTTP
  if (API_BASE && global.addEventListener) {
    global.addEventListener('DOMContentLoaded', () => {
      syncFromServer();
    });
  }
})(window);
