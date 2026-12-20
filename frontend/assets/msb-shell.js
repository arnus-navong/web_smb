/**
 * Mungkang Stock Billing (MSB) — Shared Layout Shell & UI Utilities
 * Clean, airy Light Sidebar + Soft Topbar for effortless daily readability
 */

(function (global) {
  const NAV_ITEMS = [
    { id: 'overview', href: 'overview.html', label: 'ภาพรวมระบบ', sub: 'Overview', icon: 'layout-dashboard' },
    { id: 'billing', href: 'billing.html', label: 'ออกบิล & เอกสาร', sub: 'Billing & Sales', icon: 'file-spreadsheet' },
    { id: 'stock', href: 'stock-product.html', label: 'คลังสินค้า', sub: 'Stock (แพ็ค / Lot)', icon: 'package' },
    { id: 'customer', href: 'customer-contact.html', label: 'ลูกค้า & ผู้ติดต่อ', sub: 'Customer Directory', icon: 'users' },
    { id: 'compare', href: 'compare-report.html', label: 'รายงาน & สรุปยอด', sub: 'ยอดขาย • สต็อก • YoY', icon: 'bar-chart-3' },
    { id: 'admin', href: 'admin-system.html', label: 'Admin Console', sub: 'Admin Only • ระบบหลังบ้าน', icon: 'shield-check' }
  ];

  let currentPageId = 'overview';

  function renderShell(activePageId, pageTitle, pageSubtitle, topbarTabsHtml) {
    currentPageId = activePageId;
    const state = MSBStore.loadState();
    const lowStockCount = state.products.filter((p) => p.stockPacks <= p.reorderPacks).length;
    const role = MSBStore.getCurrentRole();

    const visibleNavItems = NAV_ITEMS.filter((item) => MSBStore.canAccessPage(item.id, role));

    const isDesktopCollapsed = localStorage.getItem('msb_sidebar_collapsed') === '1';

    const sidebarHTML = `
      <div id="msb-mobile-backdrop" onclick="MSBShell.toggleSidebar(false)" class="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-40 hidden lg:hidden"></div>
      <aside id="msb-sidebar" class="msb-sidebar-collapsible ${isDesktopCollapsed ? 'is-collapsed' : ''} fixed lg:sticky top-0 left-0 z-50 h-screen w-[256px] shrink-0 bg-white text-slate-700 flex flex-col border-r border-[#E6EEF5] -translate-x-full lg:translate-x-0 transition-transform duration-200 ease-out">
        <!-- Brand Header -->
        <div class="px-5 py-5 flex items-center justify-between border-b border-slate-100">
          <a href="overview.html" class="flex items-center gap-3 group min-w-0">
            <div class="w-10 h-10 rounded-xl bg-steel-50 border border-[#E2ECF5] p-1 shrink-0 overflow-hidden flex items-center justify-center">
              <img src="msb_logo.jpg" alt="MSB Logo" class="w-full h-full object-contain" />
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-navy-900 leading-tight truncate">MSB System</div>
              <div class="text-[11px] text-slate-400 truncate">บจก. เจริญทรัพย์มั่งคั่ง</div>
            </div>
          </a>
          <button onclick="MSBShell.toggleSidebar(false)" title="ซ่อนแถบเมนูด้านซ้าย" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition">
            <i data-lucide="panel-left-close" class="w-4 h-4 hidden lg:block"></i>
            <i data-lucide="x" class="w-5 h-5 lg:hidden"></i>
          </button>
        </div>

        <!-- Navigation Links (Filtered by Role RBAC) -->
        <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div class="px-3 pb-2 text-[11px] font-medium text-slate-400">เมนูการใช้งาน</div>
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
                ? `<span class="ml-auto px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">${lowStockCount}</span>`
                : '';
            return `
              <a href="${item.href}" class="${isActive ? 'nav-link-active' : 'nav-link-idle'} flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group">
                <i data-lucide="${item.icon}" class="w-[18px] h-[18px] shrink-0 ${isActive ? 'text-steel-600' : 'text-slate-400 group-hover:text-steel-600'}"></i>
                <div class="min-w-0 flex-1">
                  <div class="text-[13.5px] ${isActive ? 'font-semibold text-navy-900' : 'font-medium text-slate-700'} leading-snug truncate">${item.label}</div>
                  <div class="text-[11px] text-slate-400 truncate">${customSub}</div>
                </div>
                ${alertPill}
              </a>
            `;
          }).join('')}

          <div class="pt-5 mt-3 border-t border-slate-100">
            <a href="login.html" class="nav-link-idle flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group">
              <i data-lucide="log-out" class="w-[18px] h-[18px] text-slate-400 group-hover:text-rose-500"></i>
              <span class="text-[13px] font-medium text-slate-500 group-hover:text-navy-900">ออกจากระบบ / สลับบัญชี</span>
            </a>
          </div>
        </nav>

        <!-- Clean Role Footer (Clickable for Profile & Change Password — All Roles) -->
        <div class="p-3.5 border-t border-slate-100 bg-slate-50/70">
          <button type="button" onclick="MSBShell.openProfileModal()" title="คลิกเพื่อดู/แก้ไขข้อมูลส่วนตัว และเปลี่ยนรหัสผ่าน"
            class="w-full flex items-center gap-2.5 mb-2.5 p-2 -mx-0.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200/80 hover:border-steel-300 shadow-sm transition text-left group cursor-pointer">
            <div class="w-9 h-9 rounded-full bg-steel-100 border border-steel-200/80 flex items-center justify-center text-[11px] font-bold text-navy-900 shrink-0">
              ${role.label.slice(0, 2).toUpperCase()}
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold text-slate-800 group-hover:text-navy-900 truncate">${role.user}</div>
              <div class="text-[11px] text-slate-500 truncate">${role.label} • ${role.thaiLabel}</div>
              <div class="text-[10px] font-medium text-steel-600 mt-0.5 flex items-center gap-1">
                <span>โปรไฟล์ &amp; เปลี่ยนรหัสผ่าน</span>
              </div>
            </div>
            <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 group-hover:text-steel-600 shrink-0 transition"></i>
          </button>
          <div class="flex items-center gap-1.5">
            <select id="msb-role-switcher" onchange="MSBShell.switchRole(this.value)" title="สลับบทบาทผู้ใช้งาน (4-Role RBAC)" class="flex-1 bg-white border border-slate-200 text-xs text-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-steel-500 transition">
              ${Object.values(MSBStore.ROLES)
                .map((r) => `<option value="${r.id}" ${r.id === role.id ? 'selected' : ''}>${r.label}</option>`)
                .join('')}
            </select>
            ${
              role.canManageSystem
                ? `<button onclick="MSBShell.confirmReset()" title="รีเซ็ตข้อมูลเดโมเป็นค่าเริ่มต้น (Admin)" class="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-navy-900 hover:border-slate-300 transition">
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
        ? `<a href="billing.html" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-800 hover:bg-navy-900 text-white text-xs sm:text-sm font-medium shadow-sm transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span class="hidden sm:inline">${role.ctaLabel || 'สร้างบิลใหม่'}</span>
            <span class="sm:hidden">ออกบิล</span>
          </a>`
        : MSBStore.canAccessPage('stock', role)
        ? `<a href="stock-product.html" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition">
            <i data-lucide="package-search" class="w-4 h-4 text-steel-600"></i>
            <span class="hidden sm:inline">เช็คสต็อกคลัง</span>
          </a>`
        : `<a href="compare-report.html" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition">
            <i data-lucide="bar-chart-3" class="w-4 h-4 text-steel-600"></i>
            <span class="hidden sm:inline">รายงานยอดขาย</span>
          </a>`;

    const topbarHTML = `
      <header class="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-[#E6EEF5] px-4 sm:px-6 lg:px-8 ${topbarTabsHtml ? 'pt-3.5 pb-0' : 'py-4'}">
        <div class="flex items-center justify-between gap-3 max-w-[1400px] mx-auto ${topbarTabsHtml ? 'pb-3' : ''}">
          <div class="flex items-center gap-3 min-w-0">
            <button onclick="MSBShell.toggleSidebar()" title="แสดง / ซ่อนแถบเมนูด้านซ้าย" class="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-navy-900 transition shrink-0">
              <i data-lucide="panel-left" class="w-[18px] h-[18px]"></i>
            </button>
            <div class="min-w-0">
              <div class="flex items-center gap-2.5">
                <h1 class="text-lg sm:text-xl font-bold text-slate-800 tracking-tight truncate">${pageTitle}</h1>
                <span class="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-steel-50 text-steel-700 border border-steel-200/70">
                  ${role.label}
                </span>
              </div>
              <p class="text-xs sm:text-[13px] text-slate-500 mt-0.5 truncate">${pageSubtitle}</p>
            </div>
          </div>

          <div class="flex items-center gap-2.5 shrink-0">
            <div class="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-500">
              <i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-400"></i>
              <span>6 ธ.ค. 2569</span>
            </div>
            ${topbarActionHtml}
          </div>
        </div>
        ${topbarTabsHtml ? `<div class="max-w-[1400px] mx-auto border-t border-slate-100">${topbarTabsHtml}</div>` : ''}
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
        <section class="msb-card max-w-lg mx-auto my-14 p-8 text-center">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mb-4">
            <i data-lucide="shield-alert" class="w-6 h-6"></i>
          </div>
          <h2 class="text-lg font-bold text-slate-800">ไม่มีสิทธิ์เข้าถึงหน้านี้</h2>
          <p class="text-sm text-slate-500 mt-2 leading-relaxed">
            บัญชีปัจจุบันของคุณคือ <strong class="text-slate-700">${role.label} (${role.thaiLabel})</strong><br />
            <span class="text-xs text-slate-400">${role.permissions}</span>
          </p>
          <div class="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <a href="overview.html" class="px-4 py-2 rounded-xl bg-navy-800 hover:bg-navy-900 text-white text-sm font-medium transition">
              กลับหน้าภาพรวม
            </a>
            <a href="login.html" class="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition">
              สลับบัญชีผู้ใช้งาน
            </a>
          </div>
        </section>
      `;
      if (window.lucide) window.lucide.createIcons();
    }
    return false;
  }

  function toggleSidebar(forceOpen) {
    const sb = document.getElementById('msb-sidebar');
    const bd = document.getElementById('msb-mobile-backdrop');
    if (!sb || !bd) return;

    const isDesktop = window.innerWidth >= 1024;
    if (isDesktop) {
      const shouldCollapse = forceOpen === undefined ? !sb.classList.contains('is-collapsed') : !forceOpen;
      sb.classList.toggle('is-collapsed', shouldCollapse);
      try {
        localStorage.setItem('msb_sidebar_collapsed', shouldCollapse ? '1' : '0');
      } catch (e) {}
      return;
    }

    const shouldOpen = forceOpen === undefined ? sb.classList.contains('-translate-x-full') : Boolean(forceOpen);
    if (shouldOpen) {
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
    }, 350);
  }

  function confirmReset() {
    if (!MSBStore.hasPermission('canManageSystem')) {
      showToast('เฉพาะ Admin เท่านั้นที่สามารถรีเซ็ตระบบได้', 'error');
      return;
    }
    if (confirm('รีเซ็ตข้อมูลเดโม (สต็อกสินค้า, ลูกค้า, ประวัติบิล) กลับสู่ค่าเริ่มต้นหรือไม่?')) {
      MSBStore.resetState();
      showToast('รีเซ็ตข้อมูลเดโมเรียบร้อยแล้ว', 'success');
      setTimeout(() => window.location.reload(), 400);
    }
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('msb-toast-container');
    if (!container) return;
    const palette = {
      success: 'bg-white border-emerald-200 text-slate-800',
      error: 'bg-white border-rose-200 text-slate-800',
      info: 'bg-white border-steel-200 text-slate-800',
      warning: 'bg-white border-amber-200 text-slate-800'
    };
    const iconMap = {
      success: 'check-circle-2',
      error: 'alert-circle',
      info: 'info',
      warning: 'alert-triangle'
    };
    const iconColor = {
      success: 'text-emerald-600',
      error: 'text-rose-500',
      info: 'text-steel-600',
      warning: 'text-amber-500'
    };

    const el = document.createElement('div');
    el.className = `pointer-events-auto msb-animate-in flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-lg shadow-slate-900/5 text-xs sm:text-sm ${palette[type] || palette.info}`;
    el.innerHTML = `
      <i data-lucide="${iconMap[type] || 'info'}" class="w-4 h-4 mt-0.5 shrink-0 ${iconColor[type] || ''}"></i>
      <div class="flex-1 leading-snug font-medium">${message}</div>
    `;
    container.appendChild(el);
    if (window.lucide) window.lucide.createIcons();

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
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

    const isDeliveryWithTracking =
      bill.docType === 'DELIVERY_NOTE' &&
      ((Number(bill.totalPendingPacks) || 0) > 0 ||
        bill.statusCode === 'partial_delivered' ||
        (Array.isArray(bill.shipments) && bill.shipments.length > 1));

    const totalOrdered = Number(bill.totalOrderedPacks) || bill.items.reduce((s, it) => s + (Number(it.qtyPacks) || 0), 0);
    const totalDelivered =
      bill.totalDeliveredPacks !== undefined
        ? Number(bill.totalDeliveredPacks)
        : bill.items.reduce((s, it) => s + (it.deliveredPacks !== undefined ? Number(it.deliveredPacks) : Number(it.qtyPacks) || 0), 0);
    const totalPending =
      bill.totalPendingPacks !== undefined ? Number(bill.totalPendingPacks) : Math.max(0, totalOrdered - totalDelivered);

    const existing = document.getElementById('msb-bill-preview-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'msb-bill-preview-modal';
    modal.className = 'fixed inset-0 z-[90] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto';
    modal.innerHTML = `
      <div class="msb-print-modal-card msb-animate-in bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        <!-- Modal Header -->
        <div class="no-print px-5 py-4 bg-white border-b border-slate-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-steel-50 text-steel-600 flex items-center justify-center shrink-0">
              <i data-lucide="file-check-2" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-slate-800 truncate">${docMeta.thaiName} • ${bill.docNo}</div>
              <div class="text-xs text-slate-400 truncate">${
                totalPending > 0
                  ? `ส่งสินค้ายังไม่ครบ (ส่งแล้ว ${totalDelivered}/${totalOrdered} แพ็ค • ค้างส่ง ${totalPending} แพ็ค)`
                  : bill.stockDeducted
                  ? 'ตัดสต็อกเป็นแพ็คเรียบร้อยแล้ว'
                  : 'เอกสารใบเสนอราคา (ยังไม่ตัดสต็อก)'
              }</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="window.print()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-800 hover:bg-navy-900 text-white text-xs font-medium transition">
              <i data-lucide="printer" class="w-4 h-4"></i>
              <span>พิมพ์เอกสาร / PDF</span>
            </button>
            <button onclick="document.getElementById('msb-bill-preview-modal').remove()" class="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>
        </div>

        <!-- Printable Document Sheet -->
        <div class="msb-print-scroll-body overflow-y-auto p-5 sm:p-8 bg-slate-50">
          <div id="msb-print-area" class="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-sm text-slate-700">
            <!-- Header -->
            <div class="flex flex-col sm:flex-row justify-between gap-4 pb-5 border-b border-slate-200">
              <div class="flex items-start gap-3.5">
                <img src="${MSBStore.COMPANY_INFO.logo}" alt="MSB" class="w-14 h-14 object-contain rounded-xl border border-slate-200 p-1 shrink-0" />
                <div>
                  <h2 class="text-base sm:text-lg font-bold text-slate-900">${MSBStore.COMPANY_INFO.name}</h2>
                  <p class="text-xs text-slate-500 mt-0.5 max-w-md">${MSBStore.COMPANY_INFO.address}</p>
                  <p class="text-xs text-slate-500 mt-0.5">เลขประจำตัวผู้เสียภาษี: <span class="font-semibold text-slate-800">${MSBStore.COMPANY_INFO.taxId}</span> (${MSBStore.COMPANY_INFO.branch})</p>
                  <p class="text-xs text-slate-400">โทร. ${MSBStore.COMPANY_INFO.phone} • ${MSBStore.COMPANY_INFO.email}</p>
                </div>
              </div>
              <div class="sm:text-right shrink-0">
                <div class="inline-block px-3 py-1 rounded-lg bg-steel-50 text-navy-900 border border-steel-200 text-xs font-bold tracking-wide uppercase">${docMeta.enName}</div>
                <div class="text-lg font-bold text-slate-900 mt-1.5">${docMeta.thaiName}</div>
                <div class="text-xs text-slate-500 mt-1">เลขที่เอกสาร: <span class="font-bold text-navy-900 tabular-nums">${bill.docNo}</span></div>
                ${
                  bill.refDocNo
                    ? `<div class="text-xs text-slate-500">อ้างอิงเอกสาร: <span class="font-bold text-steel-700 tabular-nums">${bill.refDocNo}</span></div>`
                    : ''
                }
                <div class="text-xs text-slate-500">วันที่ออกเอกสาร: <span class="font-medium tabular-nums">${bill.date}</span></div>
                <div class="text-xs text-slate-500">ครบกำหนด: <span class="font-medium tabular-nums">${bill.dueDate || bill.date}</span></div>
              </div>
            </div>

            <!-- Customer Box -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-b border-slate-100 text-xs">
              <div class="sm:col-span-2 space-y-1">
                <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">ลูกค้า / Customer</div>
                <div class="text-sm font-bold text-slate-900">${customer.company}</div>
                <div class="text-slate-500">${customer.address}</div>
                <div class="text-slate-500">เลขประจำตัวผู้เสียภาษี: <span class="font-semibold text-slate-700">${customer.taxId}</span> (${customer.branch})</div>
                <div class="text-slate-500">ผู้ติดต่อ: ${customer.contactName} • โทร. ${customer.phone}</div>
              </div>
              <div class="bg-slate-50 rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">เงื่อนไขเอกสาร</div>
                <div class="flex justify-between"><span class="text-slate-500">ประเภท VAT:</span><span class="font-semibold text-slate-800">${bill.vatType}</span></div>
                <div class="flex justify-between"><span class="text-slate-500">สถานะ:</span><span class="font-semibold ${totalPending > 0 ? 'text-amber-700' : 'text-emerald-700'}">${bill.status}</span></div>
                <div class="flex justify-between"><span class="text-slate-500">ผู้ออกเอกสาร:</span><span class="font-medium text-slate-800">${bill.createdBy}</span></div>
              </div>
            </div>

            ${
              isDeliveryWithTracking
                ? `<div class="mt-4 p-3.5 rounded-xl border ${
                    totalPending > 0 ? 'bg-amber-50/90 border-amber-300 text-amber-900' : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                  } text-xs flex flex-wrap items-center justify-between gap-3">
                    <div class="font-bold">
                      ${
                        totalPending > 0
                          ? `สถานะการจัดส่ง: ทยอยจัดส่ง (ยังไม่ครบ — ค้างส่ง ${MSBStore.formatInt(totalPending)} แพ็ค)`
                          : `สถานะการจัดส่ง: ทยอยจัดส่งครบถ้วนแล้ว (${(bill.shipments || []).length} รอบจัดส่ง)`
                      }
                    </div>
                    <div class="flex flex-wrap items-center gap-4 tabular-nums">
                      <span>สั่งซื้อรวม: <strong>${MSBStore.formatInt(totalOrdered)} แพ็ค</strong></span>
                      <span>ส่งแล้วสะสม: <strong class="text-emerald-700">${MSBStore.formatInt(totalDelivered)} แพ็ค</strong></span>
                      <span>ค้างส่ง: <strong class="${totalPending > 0 ? 'text-rose-700' : 'text-emerald-700'}">${MSBStore.formatInt(totalPending)} แพ็ค</strong></span>
                    </div>
                  </div>`
                : ''
            }

            <!-- Items Table -->
            <div class="overflow-x-auto my-5">
              <table class="w-full text-xs border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-500 border-y border-slate-200">
                    <th class="py-2.5 px-3 text-center w-10">#</th>
                    <th class="py-2.5 px-3 text-left">รหัส / รายการสินค้า</th>
                    <th class="py-2.5 px-3 text-center">บรรจุภัณฑ์</th>
                    <th class="py-2.5 px-3 text-right">${isDeliveryWithTracking ? 'สั่งซื้อ (แพ็ค)' : 'จำนวน (แพ็ค)'}</th>
                    ${
                      isDeliveryWithTracking
                        ? `<th class="py-2.5 px-3 text-right">ส่งแล้ว</th>
                           <th class="py-2.5 px-3 text-right">ค้างส่ง</th>`
                        : ''
                    }
                    <th class="py-2.5 px-3 text-right">ราคา/แพ็ค</th>
                    <th class="py-2.5 px-3 text-right">ส่วนลด</th>
                    <th class="py-2.5 px-3 text-right">จำนวนเงิน (฿)</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 border-b border-slate-200">
                  ${bill.items
                    .map((it, idx) => {
                      const lineTotal = it.qtyPacks * it.pricePerPack - (it.discount || 0);
                      const deliv = it.deliveredPacks !== undefined ? Number(it.deliveredPacks) : Number(it.qtyPacks);
                      const pend = it.pendingPacks !== undefined ? Number(it.pendingPacks) : Math.max(0, Number(it.qtyPacks) - deliv);
                      const pendUnits = pend * (Number(it.unitsPerPack) || 1);
                      return `
                        <tr>
                          <td class="py-3 px-3 text-center text-slate-400">${idx + 1}</td>
                          <td class="py-3 px-3">
                            <div class="font-semibold text-slate-800">${it.name}</div>
                            <div class="text-[11px] text-slate-400">${it.sku}</div>
                          </td>
                          <td class="py-3 px-3 text-center text-slate-500">1 แพ็ค = ${it.unitsPerPack} ${it.unitName}</td>
                          <td class="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">${it.qtyPacks} แพ็ค</td>
                          ${
                            isDeliveryWithTracking
                              ? `<td class="py-3 px-3 text-right font-semibold tabular-nums text-emerald-700">${deliv} แพ็ค</td>
                                 <td class="py-3 px-3 text-right tabular-nums">
                                   ${
                                     pend > 0
                                       ? `<div class="font-bold text-amber-800">${pend} แพ็ค</div>
                                          <div class="text-[10px] text-amber-700">(${MSBStore.formatInt(pendUnits)} ${it.unitName})</div>`
                                       : `<span class="text-emerald-700 font-semibold">ครบแล้ว</span>`
                                   }
                                 </td>`
                              : ''
                          }
                          <td class="py-3 px-3 text-right tabular-nums">${MSBStore.formatMoney(it.pricePerPack)}</td>
                          <td class="py-3 px-3 text-right tabular-nums text-rose-600">${it.discount > 0 ? '-' + MSBStore.formatMoney(it.discount) : '-'}</td>
                          <td class="py-3 px-3 text-right font-semibold tabular-nums text-slate-900">${MSBStore.formatMoney(lineTotal)}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            ${
              isDeliveryWithTracking && Array.isArray(bill.shipments) && bill.shipments.length > 0
                ? `<div class="msb-print-keep mb-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-2">
                    <div class="font-bold text-slate-700">ประวัติรอบการจัดส่งสินค้า (Shipment Rounds)</div>
                    <div class="divide-y divide-slate-200/70">
                      ${bill.shipments
                        .map(
                          (s) => `
                            <div class="py-1.5 flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <span class="font-bold text-navy-900">รอบที่ ${s.roundNo}</span>
                                <span class="text-slate-400 mx-1">•</span>
                                <span class="tabular-nums text-slate-600">${s.shippedDate}</span>
                                <span class="text-slate-400 mx-1">•</span>
                                <span class="text-slate-700">${s.itemsSummary}</span>
                                ${s.note ? `<div class="text-[11px] text-slate-500 mt-0.5">หมายเหตุ: ${s.note}</div>` : ''}
                              </div>
                              <div class="font-bold text-emerald-700 tabular-nums shrink-0">+${MSBStore.formatInt(s.totalPacks)} แพ็ค</div>
                            </div>
                          `
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            <!-- Totals & Baht Text -->
            <div class="msb-print-keep grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div class="sm:col-span-7 space-y-2.5">
                <div class="p-3.5 rounded-xl bg-steel-50/70 border border-steel-100 text-xs">
                  <span class="text-slate-500">จำนวนเงินตัวอักษร:</span>
                  <div class="font-bold text-navy-900 mt-0.5 text-sm">(${MSBStore.numberToThaiBaht(bill.grandTotal)})</div>
                </div>
                <div class="text-xs text-slate-500">
                  <span class="font-semibold text-slate-700">รูปแบบภาษี:</span> ${vatLabelMap[bill.vatType] || bill.vatType}
                </div>
                ${
                  bill.note
                    ? `<div class="text-xs text-slate-500"><span class="font-semibold text-slate-700">หมายเหตุ:</span> ${bill.note}</div>`
                    : ''
                }
              </div>
              <div class="sm:col-span-5 space-y-1.5 text-xs bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div class="flex justify-between">
                  <span class="text-slate-500">รวมเป็นเงิน (Subtotal)</span>
                  <span class="font-semibold tabular-nums text-slate-800">฿${MSBStore.formatMoney(bill.subtotal)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-500">ส่วนลดรวม (Discount)</span>
                  <span class="font-semibold text-rose-600 tabular-nums">-฿${MSBStore.formatMoney(bill.discountTotal)}</span>
                </div>
                <div class="flex justify-between pt-1.5 border-t border-slate-200/70">
                  <span class="text-slate-500">มูลค่าก่อนภาษี (Before VAT)</span>
                  <span class="font-semibold tabular-nums text-slate-800">฿${MSBStore.formatMoney(bill.beforeVat)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-500">ภาษีมูลค่าเพิ่ม 7% (VAT)</span>
                  <span class="font-semibold text-steel-700 tabular-nums">฿${MSBStore.formatMoney(bill.vatAmount)}</span>
                </div>
                <div class="flex justify-between pt-2.5 border-t border-slate-300 text-sm font-bold text-navy-900">
                  <span>ยอดเงินสุทธิ</span>
                  <span class="tabular-nums">฿${MSBStore.formatMoney(bill.grandTotal)}</span>
                </div>
              </div>
            </div>

            <!-- Signature Footer -->
            <div class="msb-print-keep grid grid-cols-3 gap-6 mt-10 pt-4 text-center text-xs text-slate-500">
              <div>
                <div class="border-b border-slate-300 h-10 mb-1.5"></div>
                <div class="font-semibold text-slate-700">ผู้รับสินค้า / ผู้สั่งซื้อ</div>
                <div class="text-[11px] text-slate-400">วันที่ ____/____/______</div>
              </div>
              <div>
                <div class="border-b border-slate-300 h-10 mb-1.5"></div>
                <div class="font-semibold text-slate-700">ผู้ส่งสินค้า / ฝ่ายคลัง</div>
                <div class="text-[11px] text-slate-400">วันที่ ____/____/______</div>
              </div>
              <div>
                <div class="border-b border-slate-300 h-10 mb-1.5"></div>
                <div class="font-semibold text-slate-700">ผู้มีอำนาจลงนาม</div>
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

  function closeProfileModal() {
    const existing = document.getElementById('msb-profile-modal');
    if (existing) existing.remove();
  }

  function toggleProfilePwd() {
    ['prof-cur-pwd', 'prof-new-pwd', 'prof-cfm-pwd'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.type = el.type === 'password' ? 'text' : 'password';
    });
    const eye = document.getElementById('prof-pwd-eye');
    const cur = document.getElementById('prof-cur-pwd');
    if (eye && cur) {
      eye.setAttribute('data-lucide', cur.type === 'text' ? 'eye-off' : 'eye');
      if (window.lucide) window.lucide.createIcons();
    }
  }

  async function handleChangeOwnPassword(e) {
    e.preventDefault();
    const curPwd = (document.getElementById('prof-cur-pwd')?.value || '');
    const newPwd = (document.getElementById('prof-new-pwd')?.value || '');
    const cfmPwd = (document.getElementById('prof-cfm-pwd')?.value || '');
    const errEl = document.getElementById('prof-pwd-error');
    const btn = document.getElementById('prof-pwd-submit');

    if (errEl) {
      errEl.classList.add('hidden');
      errEl.textContent = '';
    }

    if (newPwd.length < 6) {
      if (errEl) {
        errEl.textContent = 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (newPwd !== cfmPwd) {
      if (errEl) {
        errEl.textContent = 'รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน';
        errEl.classList.remove('hidden');
      }
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก...';
    }

    const res = await MSBStore.changeOwnPassword(curPwd, newPwd);
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || 'ไม่สามารถเปลี่ยนรหัสผ่านได้';
        errEl.classList.remove('hidden');
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'บันทึกรหัสผ่านใหม่';
      }
      return;
    }

    closeProfileModal();
    showToast(res.message || 'เปลี่ยนรหัสผ่านของคุณเรียบร้อยแล้ว', 'success');
  }

  function switchProfileTab(tabName) {
    const infoPane = document.getElementById('prof-pane-info');
    const pwdPane = document.getElementById('prof-pane-password');
    const btnInfo = document.getElementById('prof-tab-info');
    const btnPwd = document.getElementById('prof-tab-password');
    if (!infoPane || !pwdPane) return;

    const isInfo = tabName !== 'password';
    infoPane.classList.toggle('hidden', !isInfo);
    pwdPane.classList.toggle('hidden', isInfo);

    if (btnInfo) {
      btnInfo.className = isInfo
        ? 'flex-1 py-2 px-3 rounded-lg text-xs font-semibold bg-navy-800 text-white transition'
        : 'flex-1 py-2 px-3 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition';
    }
    if (btnPwd) {
      btnPwd.className = !isInfo
        ? 'flex-1 py-2 px-3 rounded-lg text-xs font-semibold bg-navy-800 text-white transition'
        : 'flex-1 py-2 px-3 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition';
    }
    if (window.lucide) window.lucide.createIcons();
  }

  async function handleUpdateOwnProfile(e) {
    e.preventDefault();
    const nameVal = (document.getElementById('prof-edit-name')?.value || '').trim();
    const deptVal = (document.getElementById('prof-edit-dept')?.value || '').trim();
    const phoneVal = (document.getElementById('prof-edit-phone')?.value || '').trim();
    const errEl = document.getElementById('prof-info-error');
    const btn = document.getElementById('prof-info-submit');

    if (errEl) {
      errEl.classList.add('hidden');
      errEl.textContent = '';
    }
    if (!nameVal) {
      if (errEl) {
        errEl.textContent = 'กรุณากรอกชื่อ-สกุล';
        errEl.classList.remove('hidden');
      }
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก...';
    }

    const res = await MSBStore.updateOwnProfile({
      name: nameVal,
      department: deptVal,
      phone: phoneVal
    });

    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || 'ไม่สามารถบันทึกข้อมูลได้';
        errEl.classList.remove('hidden');
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'บันทึกข้อมูลส่วนตัว';
      }
      return;
    }

    closeProfileModal();
    showToast(res.message || 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว', 'success');
    setTimeout(() => window.location.reload(), 450);
  }

  function openProfileModal(initialTab) {
    closeProfileModal();
    const state = MSBStore.loadState();
    const role = MSBStore.getCurrentRole();
    const userRecord =
      (state.users || []).find((u) => u.email && role.email && u.email.toLowerCase() === role.email.toLowerCase()) ||
      (state.users || []).find((u) => u.roleId === role.id) ||
      null;

    const fullName = String((userRecord && userRecord.name) || role.user || '');
    const username = String((userRecord && userRecord.username) || role.id || '');
    const email = String((userRecord && userRecord.email) || role.email || '');
    const department = String((userRecord && userRecord.department) || role.thaiLabel || '');
    const phone = String((userRecord && userRecord.phone) || '');
    const lastLogin = String((userRecord && userRecord.lastLogin) || '-');
    const permTags = String(role.permissions || '')
      .split('•')
      .map((s) => s.trim())
      .filter(Boolean);

    const modal = document.createElement('div');
    modal.id = 'msb-profile-modal';
    modal.className = 'fixed inset-0 z-[90] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.45);';
    modal.innerHTML = `
      <div class="msb-animate-in bg-white rounded-2xl shadow-2xl w-full max-w-lg my-auto overflow-hidden border border-slate-200">
        <!-- Header -->
        <div class="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-full bg-steel-100 border border-steel-200 flex items-center justify-center text-xs font-bold text-navy-900">
              ${role.label.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h3 class="text-base font-bold text-slate-800 leading-tight">บัญชีของฉัน (My Profile)</h3>
              <p class="text-[11px] text-slate-400 font-mono">@${username} • ${email}</p>
            </div>
          </div>
          <button type="button" onclick="MSBShell.closeProfileModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>

        <!-- Tabs -->
        <div class="px-6 pt-4">
          <div class="flex gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            <button type="button" id="prof-tab-info" onclick="MSBShell.switchProfileTab('info')"
              class="flex-1 py-2 px-3 rounded-lg text-xs font-semibold bg-navy-800 text-white transition">
              ข้อมูลส่วนตัว
            </button>
            <button type="button" id="prof-tab-password" onclick="MSBShell.switchProfileTab('password')"
              class="flex-1 py-2 px-3 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition">
              เปลี่ยนรหัสผ่าน
            </button>
          </div>
        </div>

        <div class="p-6 max-h-[75vh] overflow-y-auto">
          <!-- TAB 1: Profile Info & Self Edit -->
          <form id="prof-pane-info" onsubmit="MSBShell.handleUpdateOwnProfile(event)" class="space-y-4">
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
              <div>
                <div class="text-slate-400">บทบาทและสถานะบัญชี</div>
                <div class="font-semibold text-slate-700 mt-0.5">${role.label} (${role.thaiLabel})</div>
                <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">เข้าสู่ระบบล่าสุด: ${lastLogin}</div>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold shrink-0">Active</span>
            </div>

            <div id="prof-info-error" class="hidden px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"></div>

            <div>
              <label for="prof-edit-name" class="block text-xs font-medium text-slate-600 mb-1">ชื่อ-สกุล *</label>
              <input id="prof-edit-name" type="text" required value="${fullName.replace(/"/g, '&quot;')}"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="prof-edit-dept" class="block text-xs font-medium text-slate-600 mb-1">แผนก / ตำแหน่ง</label>
                <input id="prof-edit-dept" type="text" value="${department.replace(/"/g, '&quot;')}" placeholder="เช่น ฝ่ายคลังสินค้า"
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
              </div>
              <div>
                <label for="prof-edit-phone" class="block text-xs font-medium text-slate-600 mb-1">เบอร์โทรศัพท์</label>
                <input id="prof-edit-phone" type="text" value="${phone.replace(/"/g, '&quot;')}" placeholder="08x-xxx-xxxx"
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
              </div>
            </div>

            ${
              permTags.length > 0
                ? `<div class="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
                    <div class="text-[11px] font-medium text-slate-500 mb-1.5">สิทธิ์การใช้งานในระบบของบัญชีนี้</div>
                    <div class="flex flex-wrap gap-1.5">
                      ${permTags
                        .map((t) => `<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] text-slate-600">${t}</span>`)
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onclick="MSBShell.closeProfileModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition">
                ปิดหน้าต่าง
              </button>
              <button type="submit" id="prof-info-submit" class="px-5 py-2 rounded-xl bg-navy-800 hover:bg-navy-900 text-white text-sm font-medium transition">
                บันทึกข้อมูลส่วนตัว
              </button>
            </div>
          </form>

          <!-- TAB 2: Change Own Password -->
          <form id="prof-pane-password" onsubmit="MSBShell.handleChangeOwnPassword(event)" class="hidden space-y-3.5">
            <div class="flex items-center justify-between">
              <h4 class="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <i data-lucide="key-round" class="w-4 h-4 text-steel-600"></i>
                <span>เปลี่ยนรหัสผ่านของฉัน</span>
              </h4>
              <button type="button" onclick="MSBShell.toggleProfilePwd()" class="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-navy-900 transition">
                <i id="prof-pwd-eye" data-lucide="eye" class="w-3.5 h-3.5"></i>
                <span>แสดงรหัสผ่าน</span>
              </button>
            </div>

            <div id="prof-pwd-error" class="hidden px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"></div>

            <div>
              <label for="prof-cur-pwd" class="block text-xs font-medium text-slate-600 mb-1">รหัสผ่านเดิม *</label>
              <input id="prof-cur-pwd" type="password" required placeholder="กรอกรหัสผ่านปัจจุบันเพื่อยืนยันตัวตน"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="prof-new-pwd" class="block text-xs font-medium text-slate-600 mb-1">รหัสผ่านใหม่ *</label>
                <input id="prof-new-pwd" type="password" required minlength="6" placeholder="อย่างน้อย 6 ตัวอักษร"
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
              </div>
              <div>
                <label for="prof-cfm-pwd" class="block text-xs font-medium text-slate-600 mb-1">ยืนยันรหัสผ่านใหม่ *</label>
                <input id="prof-cfm-pwd" type="password" required minlength="6" placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 focus:border-steel-500" />
              </div>
            </div>

            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2 leading-relaxed">
              <i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5 text-amber-600"></i>
              <span>หากลืมรหัสผ่านเดิม จะไม่สามารถรีเซ็ตด้วยตนเองได้ กรุณาติดต่อผู้ดูแลระบบ <strong>(Admin — คุณธนพล เจริญทรัพย์)</strong> เพื่อดำเนินการรีเซ็ตรหัสผ่าน</span>
            </div>

            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onclick="MSBShell.closeProfileModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition">
                ปิดหน้าต่าง
              </button>
              <button type="submit" id="prof-pwd-submit" class="px-5 py-2 rounded-xl bg-navy-800 hover:bg-navy-900 text-white text-sm font-medium transition">
                บันทึกรหัสผ่านใหม่
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    modal.addEventListener('click', (evt) => {
      if (evt.target === modal) closeProfileModal();
    });
    document.body.appendChild(modal);
    if (initialTab === 'password') switchProfileTab('password');
    if (window.lucide) window.lucide.createIcons();
  }

  global.MSBShell = {
    renderShell,
    guardPage,
    toggleSidebar,
    switchRole,
    confirmReset,
    showToast,
    openBillPreviewModal,
    openProfileModal,
    closeProfileModal,
    switchProfileTab,
    toggleProfilePwd,
    handleUpdateOwnProfile,
    handleChangeOwnPassword
  };
})(window);
