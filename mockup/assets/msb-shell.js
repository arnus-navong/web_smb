/**
 * Mungkang Stock Billing (MSB) — Shared Layout Shell & UI Utilities
 */

(function (global) {
  const NAV_ITEMS = [
    { id: 'overview', href: 'overview.html', label: 'Overview', sub: 'ภาพรวมระบบ', icon: 'layout-dashboard' },
    { id: 'billing', href: 'billing.html', label: 'Billing & Sales', sub: 'ออกบิล / ใบกำกับภาษี', icon: 'file-spreadsheet', badge: 'Core' },
    { id: 'stock', href: 'stock-product.html', label: 'Stock Product', sub: 'คลังสินค้า (แพ็ค / Lot)', icon: 'package' },
    { id: 'customer', href: 'customer-contact.html', label: 'Customer & Contact', sub: 'ข้อมูลลูกค้าและผู้ติดต่อ', icon: 'users' },
    { id: 'compare', href: 'compare-report.html', label: 'Compare Report', sub: 'รายงานเปรียบเทียบ YoY', icon: 'bar-chart-3' },
    { id: 'admin', href: 'admin-system.html', label: 'System & Admin', sub: 'ผู้ใช้ • Audit Log • Backup', icon: 'shield-check', badge: 'Admin' }
  ];

  let currentPageId = 'overview';

  function renderShell(activePageId, pageTitle, pageSubtitle) {
    currentPageId = activePageId;
    const state = MSBStore.loadState();
    const lowStockCount = state.products.filter((p) => p.stockPacks <= p.reorderPacks).length;
    const role = MSBStore.getCurrentRole();

    const visibleNavItems = NAV_ITEMS.filter((item) => MSBStore.canAccessPage(item.id, role));

    const sidebarHTML = `
      <div id="msb-mobile-backdrop" onclick="MSBShell.toggleSidebar(false)" class="fixed inset-0 bg-navy-950/60 backdrop-blur-[2px] z-40 hidden lg:hidden"></div>
      <aside id="msb-sidebar" class="fixed lg:sticky top-0 left-0 z-50 h-screen w-[268px] shrink-0 bg-navy-900 text-white flex flex-col border-r border-white/10 -translate-x-full lg:translate-x-0 transition-transform duration-200 ease-out">
        <!-- Brand Header -->
        <div class="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <a href="overview.html" class="flex items-center gap-3 group">
            <div class="w-11 h-11 rounded-xl bg-white p-1 shadow-md shrink-0 overflow-hidden flex items-center justify-center">
              <img src="msb_logo.jpg" alt="MSB Logo" class="w-full h-full object-contain" />
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold tracking-wide text-white leading-tight">MSB System</div>
              <div class="text-[11px] text-steel-300 truncate">Mungkang Stock Billing</div>
            </div>
          </a>
          <button onclick="MSBShell.toggleSidebar(false)" class="lg:hidden p-1.5 rounded-lg text-steel-300 hover:bg-white/10">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>

        <!-- Company Pill -->
        <div class="px-4 pt-4 pb-2">
          <div class="rounded-xl bg-navy-800/80 border border-white/10 px-3.5 py-2.5">
            <div class="text-[10px] uppercase tracking-wider text-steel-300 font-semibold">องค์กรผู้ใช้งาน</div>
            <div class="text-xs font-semibold text-white mt-0.5 truncate">บจก. เจริญทรัพย์มั่งคั่ง</div>
            <div class="text-[11px] text-steel-300 mt-0.5 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span class="truncate">${role.label} • ${role.thaiLabel}</span>
            </div>
          </div>
        </div>

        <!-- Navigation Links (Filtered by Role RBAC) -->
        <nav class="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          <div class="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-steel-400">เมนูตามสิทธิ์ (${visibleNavItems.length})</div>
          ${visibleNavItems.map((item) => {
            const isActive = item.id === activePageId;
            const customSub =
              item.id === 'billing' && role.billingSub
                ? role.billingSub
                : item.id === 'stock' && role.stockSub
                ? role.stockSub
                : item.sub;
            const alertPill =
              item.id === 'stock' && lowStockCount > 0
                ? `<span class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">${lowStockCount}</span>`
                : item.badge
                ? `<span class="ml-auto px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-steel-500/30 text-steel-200 border border-steel-400/30">${item.badge}</span>`
                : '';
            return `
              <a href="${item.href}" class="${isActive ? 'nav-link-active' : 'nav-link-idle'} flex items-center gap-3 px-3 py-2.5 rounded-r-xl transition-all group">
                <i data-lucide="${item.icon}" class="w-[18px] h-[18px] shrink-0 ${isActive ? 'text-steel-200' : 'text-steel-400 group-hover:text-steel-200'}"></i>
                <div class="min-w-0 flex-1">
                  <div class="text-[13px] font-semibold leading-tight truncate">${item.label}</div>
                  <div class="text-[11px] ${isActive ? 'text-steel-200/85' : 'text-steel-400'} truncate">${customSub}</div>
                </div>
                ${alertPill}
              </a>
            `;
          }).join('')}

          <div class="pt-5 px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-steel-400">Account & Demo</div>
          <a href="login.html" class="nav-link-idle flex items-center gap-3 px-3 py-2.5 rounded-r-xl transition-all">
            <i data-lucide="log-out" class="w-[18px] h-[18px] text-steel-400"></i>
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-semibold leading-tight">Switch Account / Login</div>
              <div class="text-[11px] text-steel-400">กลับหน้าล็อกอิน (4 Roles)</div>
            </div>
          </a>
        </nav>

        <!-- Role Footer -->
        <div class="p-3.5 border-t border-white/10 bg-navy-950/40">
          <div class="flex items-center gap-2.5 mb-2.5">
            <div class="w-9 h-9 rounded-full bg-steel-500/30 border border-steel-400/40 flex items-center justify-center text-xs font-bold text-white shrink-0">
              ${role.label.slice(0, 2).toUpperCase()}
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold text-white truncate">${role.user}</div>
              <div class="text-[11px] text-steel-300 truncate">${role.label} • ${role.thaiLabel}</div>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <select id="msb-role-switcher" onchange="MSBShell.switchRole(this.value)" title="สลับบทบาทผู้ใช้งาน (4-Role RBAC)" class="flex-1 bg-navy-800 border border-white/15 text-[11px] text-steel-100 rounded-lg px-2 py-1.5 focus:outline-none focus:border-steel-400">
              ${Object.values(MSBStore.ROLES)
                .map((r) => `<option value="${r.id}" ${r.id === role.id ? 'selected' : ''}>Role: ${r.label}</option>`)
                .join('')}
            </select>
            ${
              role.canManageSystem
                ? `<button onclick="MSBShell.confirmReset()" title="รีเซ็ตข้อมูลเดโมเป็นค่าเริ่มต้น (Admin)" class="p-1.5 rounded-lg bg-navy-800 border border-white/15 text-steel-300 hover:text-white hover:border-steel-400 transition">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                  </button>`
                : ''
            }
          </div>
        </div>
      </aside>
    `;

    const topbarActionHtml =
      activePageId !== 'billing'
        ? `<a href="billing.html" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-sm font-semibold shadow-sm transition">
            <i data-lucide="plus-circle" class="w-4 h-4 text-steel-300"></i>
            <span class="hidden sm:inline">${role.ctaLabel || 'สร้างบิลใหม่'}</span>
            <span class="sm:hidden">ออกบิล</span>
          </a>`
        : MSBStore.canAccessPage('stock', role)
        ? `<a href="stock-product.html" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-steel-200 bg-steel-50 hover:bg-steel-100 text-navy-900 text-xs sm:text-sm font-semibold transition">
            <i data-lucide="package-search" class="w-4 h-4 text-steel-600"></i>
            <span class="hidden sm:inline">เช็คสต็อกคลัง</span>
          </a>`
        : `<a href="compare-report.html" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-steel-200 bg-steel-50 hover:bg-steel-100 text-navy-900 text-xs sm:text-sm font-semibold transition">
            <i data-lucide="bar-chart-3" class="w-4 h-4 text-steel-600"></i>
            <span class="hidden sm:inline">รายงานยอดขาย</span>
          </a>`;

    const topbarHTML = `
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE6F0] px-4 sm:px-6 lg:px-8 py-3.5">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button onclick="MSBShell.toggleSidebar(true)" class="lg:hidden p-2 rounded-xl border border-[#DCE6F0] text-navy-900 hover:bg-steel-50">
              <i data-lucide="menu" class="w-5 h-5"></i>
            </button>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h1 class="text-lg sm:text-xl font-bold text-navy-900 truncate">${pageTitle}</h1>
                <span class="hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-steel-100 text-steel-700 border border-steel-200">
                  ${role.label}
                </span>
              </div>
              <p class="text-xs sm:text-[13px] text-slate-500 truncate">${pageSubtitle}</p>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <div class="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-steel-50 border border-steel-200/80 text-xs text-navy-800">
              <i data-lucide="calendar" class="w-3.5 h-3.5 text-steel-600"></i>
              <span class="font-medium">29 พ.ย. 2569</span>
            </div>
            ${topbarActionHtml}
          </div>
        </div>
      </header>
    `;

    const sidebarTarget = document.getElementById('msb-sidebar-slot');
    const topbarTarget = document.getElementById('msb-topbar-slot');
    if (sidebarTarget) sidebarTarget.outerHTML = sidebarHTML;
    if (topbarTarget) topbarTarget.outerHTML = topbarHTML;

    // Ensure toast container exists
    if (!document.getElementById('msb-toast-container')) {
      const tc = document.createElement('div');
      tc.id = 'msb-toast-container';
      tc.className = 'fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100%-2.5rem)] pointer-events-none';
      document.body.appendChild(tc);
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  /**
   * Guard restricted pages based on active role RBAC
   */
  function guardPage(pageId) {
    const role = MSBStore.getCurrentRole();
    if (MSBStore.canAccessPage(pageId, role)) return true;

    const mainEl = document.querySelector('main');
    if (mainEl) {
      mainEl.innerHTML = `
        <section class="msb-card max-w-xl mx-auto my-12 p-8 text-center">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-4">
            <i data-lucide="shield-alert" class="w-7 h-7"></i>
          </div>
          <span class="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">Access Restricted • RBAC</span>
          <h2 class="text-xl font-bold text-navy-900 mt-3">ไม่มีสิทธิ์เข้าถึงหน้านี้</h2>
          <p class="text-sm text-slate-500 mt-2 leading-relaxed">
            บัญชีปัจจุบันของคุณคือ <strong class="text-navy-900">${role.label} (${role.thaiLabel})</strong><br />
            สิทธิ์ที่ได้รับ: <span class="text-steel-700 font-medium">${role.permissions}</span>
          </p>
          <div class="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <a href="overview.html" class="px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition">
              กลับหน้า Overview
            </a>
            <a href="login.html" class="px-4 py-2.5 rounded-xl border border-steel-200 bg-steel-50 hover:bg-steel-100 text-navy-900 text-sm font-semibold transition">
              สลับบัญชีผู้ใช้งาน
            </a>
          </div>
        </section>
      `;
      if (window.lucide) window.lucide.createIcons();
    }
    return false;
  }

  function toggleSidebar(open) {
    const sb = document.getElementById('msb-sidebar');
    const bd = document.getElementById('msb-mobile-backdrop');
    if (!sb || !bd) return;
    if (open) {
      sb.classList.remove('-translate-x-full');
      bd.classList.remove('hidden');
    } else {
      sb.classList.add('-translate-x-full');
      bd.classList.add('hidden');
    }
  }

  function switchRole(roleId) {
    const r = MSBStore.setRole(roleId, 'switch');
    showToast(`สลับสิทธิ์ผู้ใช้งานเป็น ${r.label} (${r.user})`, 'info');
    setTimeout(() => {
      if (!MSBStore.canAccessPage(currentPageId, r)) {
        window.location.href = 'overview.html';
      } else {
        window.location.reload();
      }
    }, 400);
  }

  function confirmReset() {
    if (!MSBStore.hasPermission('canManageSystem')) {
      showToast('เฉพาะ Admin เท่านั้นที่สามารถรีเซ็ตระบบได้', 'error');
      return;
    }
    if (confirm('รีเซ็ตข้อมูลเดโม (สต็อกสินค้า, ลูกค้า, ประวัติบิล) กลับสู่ค่าเริ่มต้นหรือไม่?')) {
      MSBStore.resetState();
      showToast('รีเซ็ตข้อมูลเดโมเรียบร้อยแล้ว', 'success');
      setTimeout(() => window.location.reload(), 450);
    }
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('msb-toast-container');
    if (!container) return;
    const palette = {
      success: 'bg-navy-900 border-emerald-400/50 text-white',
      error: 'bg-rose-950 border-rose-400/50 text-white',
      info: 'bg-steel-700 border-steel-300/50 text-white',
      warning: 'bg-amber-950 border-amber-400/50 text-white'
    };
    const iconMap = {
      success: 'check-circle-2',
      error: 'alert-circle',
      info: 'info',
      warning: 'alert-triangle'
    };
    const iconColor = {
      success: 'text-emerald-400',
      error: 'text-rose-400',
      info: 'text-steel-200',
      warning: 'text-amber-400'
    };

    const el = document.createElement('div');
    el.className = `pointer-events-auto msb-animate-in flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-xs sm:text-sm ${palette[type] || palette.info}`;
    el.innerHTML = `
      <i data-lucide="${iconMap[type] || 'info'}" class="w-4 h-4 mt-0.5 shrink-0 ${iconColor[type] || ''}"></i>
      <div class="flex-1 leading-snug">${message}</div>
    `;
    container.appendChild(el);
    if (window.lucide) window.lucide.createIcons();

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  /**
   * Reusable Official Document Preview Modal (used in Billing & Overview)
   */
  function openBillPreviewModal(bill) {
    const state = MSBStore.loadState();
    const customer = state.customers.find((c) => c.id === bill.customerId) || {
      company: bill.customerName,
      taxId: '-',
      branch: '-',
      address: '-',
      contactName: '-',
      phone: '-'
    };
    const docMeta = MSBStore.DOC_TYPES[bill.docType] || MSBStore.DOC_TYPES.TAX_INVOICE;
    const vatLabelMap = {
      EXCLUDE: 'VAT นอก (Exclude VAT 7%)',
      INCLUDE: 'VAT ใน (Include VAT 7%)',
      NO_VAT: 'ไม่มี VAT (No VAT 0%)'
    };

    const existing = document.getElementById('msb-bill-preview-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'msb-bill-preview-modal';
    modal.className = 'fixed inset-0 z-[90] bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto';
    modal.innerHTML = `
      <div class="msb-animate-in bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-steel-200">
        <!-- Modal Header -->
        <div class="no-print px-5 py-3.5 bg-navy-900 text-white flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <i data-lucide="file-check-2" class="w-5 h-5 text-steel-300 shrink-0"></i>
            <div class="min-w-0">
              <div class="text-sm font-bold truncate">${docMeta.thaiName} • ${bill.docNo}</div>
              <div class="text-[11px] text-steel-300 truncate">${bill.stockDeducted ? 'ตัดสต็อกเป็นแพ็คเรียบร้อยแล้ว' : 'เอกสารใบเสนอราคา (ยังไม่ตัดสต็อก)'}</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="window.print()" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-steel-500 hover:bg-steel-400 text-white text-xs font-semibold transition">
              <i data-lucide="printer" class="w-4 h-4"></i>
              <span>พิมพ์เอกสาร / PDF</span>
            </button>
            <button onclick="document.getElementById('msb-bill-preview-modal').remove()" class="p-1.5 rounded-lg hover:bg-white/10 text-steel-200">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>
        </div>

        <!-- Printable Document Sheet -->
        <div class="overflow-y-auto p-5 sm:p-8 bg-slate-100/70">
          <div id="msb-print-area" class="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm text-slate-800">
            <!-- Header -->
            <div class="flex flex-col sm:flex-row justify-between gap-4 pb-5 border-b-2 border-navy-900">
              <div class="flex items-start gap-3.5">
                <img src="${MSBStore.COMPANY_INFO.logo}" alt="MSB" class="w-14 h-14 object-contain rounded-lg border border-slate-200 p-1 shrink-0" />
                <div>
                  <h2 class="text-base sm:text-lg font-bold text-navy-900">${MSBStore.COMPANY_INFO.name}</h2>
                  <p class="text-xs text-slate-600 mt-0.5 max-w-md">${MSBStore.COMPANY_INFO.address}</p>
                  <p class="text-xs text-slate-600 mt-0.5">เลขประจำตัวผู้เสียภาษี: <span class="font-semibold text-navy-900">${MSBStore.COMPANY_INFO.taxId}</span> (${MSBStore.COMPANY_INFO.branch})</p>
                  <p class="text-xs text-slate-500">โทร. ${MSBStore.COMPANY_INFO.phone} • ${MSBStore.COMPANY_INFO.email}</p>
                </div>
              </div>
              <div class="sm:text-right shrink-0">
                <div class="inline-block px-3 py-1 rounded-md bg-navy-900 text-white text-xs font-bold tracking-wide uppercase">${docMeta.enName}</div>
                <div class="text-lg font-bold text-navy-900 mt-1.5">${docMeta.thaiName}</div>
                <div class="text-xs text-slate-600 mt-1">เลขที่เอกสาร: <span class="font-bold text-steel-700 tabular-nums">${bill.docNo}</span></div>
                <div class="text-xs text-slate-600">วันที่ออกเอกสาร: <span class="font-medium tabular-nums">${bill.date}</span></div>
                <div class="text-xs text-slate-600">ครบกำหนด: <span class="font-medium tabular-nums">${bill.dueDate || bill.date}</span></div>
              </div>
            </div>

            <!-- Customer Box -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-b border-slate-200 text-xs">
              <div class="sm:col-span-2 space-y-1">
                <div class="text-[11px] font-bold uppercase tracking-wider text-steel-600">ลูกค้า / Customer</div>
                <div class="text-sm font-bold text-navy-900">${customer.company}</div>
                <div class="text-slate-600">${customer.address}</div>
                <div class="text-slate-600">เลขประจำตัวผู้เสียภาษี: <span class="font-semibold">${customer.taxId}</span> (${customer.branch})</div>
                <div class="text-slate-600">ผู้ติดต่อ: ${customer.contactName} • โทร. ${customer.phone}</div>
              </div>
              <div class="bg-steel-50 rounded-lg p-3 border border-steel-100 space-y-1">
                <div class="text-[11px] font-bold uppercase tracking-wider text-steel-600">เงื่อนไขเอกสาร</div>
                <div class="flex justify-between"><span class="text-slate-500">ประเภท VAT:</span><span class="font-semibold text-navy-900">${bill.vatType}</span></div>
                <div class="flex justify-between"><span class="text-slate-500">สถานะ:</span><span class="font-semibold text-emerald-700">${bill.status}</span></div>
                <div class="flex justify-between"><span class="text-slate-500">ผู้ออกเอกสาร:</span><span class="font-medium text-navy-900">${bill.createdBy}</span></div>
              </div>
            </div>

            <!-- Items Table -->
            <div class="overflow-x-auto my-5">
              <table class="w-full text-xs border-collapse">
                <thead>
                  <tr class="bg-navy-900 text-white">
                    <th class="py-2.5 px-3 text-center rounded-tl-lg w-10">#</th>
                    <th class="py-2.5 px-3 text-left">รหัส / รายการสินค้า</th>
                    <th class="py-2.5 px-3 text-center">บรรจุภัณฑ์</th>
                    <th class="py-2.5 px-3 text-right">จำนวน (แพ็ค)</th>
                    <th class="py-2.5 px-3 text-right">ราคา/แพ็ค</th>
                    <th class="py-2.5 px-3 text-right">ส่วนลด</th>
                    <th class="py-2.5 px-3 text-right rounded-tr-lg">จำนวนเงิน (฿)</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 border-b border-slate-200">
                  ${bill.items
                    .map((it, idx) => {
                      const lineTotal = it.qtyPacks * it.pricePerPack - (it.discount || 0);
                      return `
                        <tr>
                          <td class="py-2.5 px-3 text-center text-slate-500">${idx + 1}</td>
                          <td class="py-2.5 px-3">
                            <div class="font-semibold text-navy-900">${it.name}</div>
                            <div class="text-[11px] text-slate-500">${it.sku}</div>
                          </td>
                          <td class="py-2.5 px-3 text-center text-slate-600">1 แพ็ค = ${it.unitsPerPack} ${it.unitName}</td>
                          <td class="py-2.5 px-3 text-right font-semibold tabular-nums">${it.qtyPacks} แพ็ค</td>
                          <td class="py-2.5 px-3 text-right tabular-nums">${MSBStore.formatMoney(it.pricePerPack)}</td>
                          <td class="py-2.5 px-3 text-right tabular-nums text-rose-600">${it.discount > 0 ? '-' + MSBStore.formatMoney(it.discount) : '-'}</td>
                          <td class="py-2.5 px-3 text-right font-semibold tabular-nums text-navy-900">${MSBStore.formatMoney(lineTotal)}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            <!-- Totals & Baht Text -->
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div class="sm:col-span-7 space-y-2.5">
                <div class="p-3 rounded-lg bg-steel-50 border border-steel-200 text-xs">
                  <span class="text-slate-500 font-medium">จำนวนเงินตัวอักษร:</span>
                  <div class="font-bold text-navy-900 mt-0.5 text-sm">(${MSBStore.numberToThaiBaht(bill.grandTotal)})</div>
                </div>
                <div class="text-xs text-slate-600">
                  <span class="font-semibold text-navy-900">รูปแบบภาษี:</span> ${vatLabelMap[bill.vatType] || bill.vatType}
                </div>
                ${
                  bill.note
                    ? `<div class="text-xs text-slate-600"><span class="font-semibold text-navy-900">หมายเหตุ:</span> ${bill.note}</div>`
                    : ''
                }
              </div>
              <div class="sm:col-span-5 space-y-1.5 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div class="flex justify-between">
                  <span class="text-slate-600">รวมเป็นเงิน (Subtotal)</span>
                  <span class="font-semibold tabular-nums">฿${MSBStore.formatMoney(bill.subtotal)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-600">ส่วนลดรวม (Discount)</span>
                  <span class="font-semibold text-rose-600 tabular-nums">-฿${MSBStore.formatMoney(bill.discountTotal)}</span>
                </div>
                <div class="flex justify-between pt-1.5 border-t border-slate-200">
                  <span class="text-slate-600">มูลค่าก่อนภาษี (Before VAT)</span>
                  <span class="font-semibold tabular-nums">฿${MSBStore.formatMoney(bill.beforeVat)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-600">ภาษีมูลค่าเพิ่ม 7% (VAT)</span>
                  <span class="font-semibold text-steel-700 tabular-nums">฿${MSBStore.formatMoney(bill.vatAmount)}</span>
                </div>
                <div class="flex justify-between pt-2 border-t-2 border-navy-900 text-sm font-bold text-navy-900">
                  <span>ยอดเงินสุทธิ (Grand Total)</span>
                  <span class="tabular-nums">฿${MSBStore.formatMoney(bill.grandTotal)}</span>
                </div>
              </div>
            </div>

            <!-- Signature Footer -->
            <div class="grid grid-cols-3 gap-6 mt-10 pt-4 text-center text-xs text-slate-600">
              <div>
                <div class="border-b border-slate-400 h-10 mb-1.5"></div>
                <div class="font-semibold text-navy-900">ผู้รับสินค้า / ผู้สั่งซื้อ</div>
                <div class="text-[11px] text-slate-400">วันที่ ____/____/______</div>
              </div>
              <div>
                <div class="border-b border-slate-400 h-10 mb-1.5"></div>
                <div class="font-semibold text-navy-900">ผู้ส่งสินค้า / ฝ่ายคลัง</div>
                <div class="text-[11px] text-slate-400">วันที่ ____/____/______</div>
              </div>
              <div>
                <div class="border-b border-slate-400 h-10 mb-1.5"></div>
                <div class="font-semibold text-navy-900">ผู้มีอำนาจลงนาม</div>
                <div class="text-[11px] text-slate-400">ในนาม บจก. เจริญทรัพย์มั่งคั่ง</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();
  }

  global.MSBShell = {
    renderShell,
    guardPage,
    toggleSidebar,
    switchRole,
    confirmReset,
    showToast,
    openBillPreviewModal
  };
})(window);
