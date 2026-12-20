r"""
Mungkang Stock Billing (MSB) — FastAPI Backend Server (SQLModel + XAMPP MariaDB/MySQL)
บริษัท เจริญทรัพย์มั่งคั่ง จำกัด (ธุรกิจขายเครื่องเขียน • หน่วยนับและตัดสต็อกเป็น 'แพ็ค')

วิธีรันเซิร์ฟเวอร์:
  backend\.venv\Scripts\uvicorn.exe backend.main:app --reload --host 127.0.0.1 --port 8000
แล้วเปิด:
  - หน้าเว็บระบบ MSB : http://127.0.0.1:8000/login.html
  - เอกสาร API Docs  : http://127.0.0.1:8000/docs
"""

from contextlib import asynccontextmanager
from datetime import date, date as DateType, datetime, timedelta
from decimal import Decimal
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Union

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field as PydanticField
from sqlalchemy import desc, text
from sqlmodel import Session, select

try:
    from .database import create_db_and_tables, get_session
    from .models import (
        AuditLog,
        AuditSeverity,
        BackupType,
        Category,
        Customer,
        CustomerType,
        DeliveryOrder,
        DeliveryOrderItem,
        DeliveryOrderShipment,
        DeliveryOrderStatus,
        DocumentType,
        Invoice,
        InvoiceItem,
        InvoiceKind,
        PaymentStatus,
        Product,
        ProductLot,
        Quotation,
        QuotationItem,
        QuotationStatus,
        ROLE_PERMISSIONS,
        StockLog,
        StockMovementType,
        StockReferenceType,
        SystemBackup,
        User,
        UserRole,
        VatMode,
        calculate_vat,
        generate_next_doc_no,
    )
    from .seed import DEFAULT_DEMO_PASSWORD, hash_password, verify_password
except ImportError:
    from database import create_db_and_tables, get_session
    from models import (
        AuditLog,
        AuditSeverity,
        BackupType,
        Category,
        Customer,
        CustomerType,
        DeliveryOrder,
        DeliveryOrderItem,
        DeliveryOrderShipment,
        DeliveryOrderStatus,
        DocumentType,
        Invoice,
        InvoiceItem,
        InvoiceKind,
        PaymentStatus,
        Product,
        ProductLot,
        Quotation,
        QuotationItem,
        QuotationStatus,
        ROLE_PERMISSIONS,
        StockLog,
        StockMovementType,
        StockReferenceType,
        SystemBackup,
        User,
        UserRole,
        VatMode,
        calculate_vat,
        generate_next_doc_no,
    )
    from seed import DEFAULT_DEMO_PASSWORD, hash_password, verify_password


# ============================================================================
# FASTAPI APP & LIFESPAN
# ============================================================================


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_db_and_tables()
    yield


app = FastAPI(
    title="Mungkang Stock Billing (MSB) API",
    description=(
        "FastAPI + SQLModel Backend สำหรับระบบบริหารสต็อกและออกบิล (หน่วยแพ็ค/Lot) "
        "บริษัท เจริญทรัพย์มั่งคั่ง จำกัด เชื่อมต่อฐานข้อมูล MySQL/MariaDB (XAMPP)"
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def disable_static_cache(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path.lower()
    if path == "/" or path.endswith((".html", ".js", ".css")):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response


# ============================================================================
# HELPER FUNCTIONS (ID MAPPING, ROLES, AUDIT, SERIALIZERS)
# ============================================================================


def _parse_id(raw: Union[int, str], entity_name: str = "record") -> int:
    """Accept integer ID (1) or UI prefixed ID ('P001', 'C001', 'U001')."""
    if isinstance(raw, int):
        return raw
    digits = re.sub(r"\D+", "", str(raw or ""))
    if not digits:
        raise HTTPException(status_code=400, detail=f"รหัส {entity_name} ไม่ถูกต้อง: {raw}")
    return int(digits)


def _ui_role_to_db(role_value: str) -> UserRole:
    val = str(role_value or "").strip().lower()
    mapping = {
        "admin": UserRole.ADMIN,
        "sale": UserRole.SALE_MARKETING,
        "sale_marketing": UserRole.SALE_MARKETING,
        "store": UserRole.STORE,
        "accounting": UserRole.ACCOUNTING,
    }
    if val not in mapping:
        raise HTTPException(status_code=400, detail=f"ไม่พบบทบาทผู้ใช้งาน (Role): {role_value}")
    return mapping[val]


def _db_role_to_ui(role: Optional[UserRole]) -> str:
    if role == UserRole.SALE_MARKETING:
        return "sale"
    return role.value if role else "admin"


def _db_role_label(role: Optional[UserRole]) -> str:
    labels = {
        UserRole.ADMIN: "Admin",
        UserRole.SALE_MARKETING: "Sale Marketing",
        UserRole.STORE: "Store",
        UserRole.ACCOUNTING: "Accounting",
    }
    return labels.get(role, "System") if role else "System"


def _parse_vat_mode(vat_type: str) -> VatMode:
    val = str(vat_type or "exclude").strip().upper()
    if val in ("EXCLUDE", "VAT_EXCLUDE"):
        return VatMode.EXCLUDE
    if val in ("INCLUDE", "VAT_INCLUDE"):
        return VatMode.INCLUDE
    if val in ("NONE", "NO_VAT", "NOVAT", "0"):
        return VatMode.NONE
    return VatMode.EXCLUDE


def _vat_mode_to_ui(mode: VatMode) -> str:
    if mode == VatMode.EXCLUDE:
        return "EXCLUDE"
    if mode == VatMode.INCLUDE:
        return "INCLUDE"
    return "NO_VAT"


def _fmt_dt(dt: Optional[datetime], fallback: str = "-") -> str:
    return dt.strftime("%Y-%m-%d %H:%M") if dt else fallback


def _fmt_date(d: Optional[DateType], fallback: str = "") -> str:
    return d.isoformat() if d else fallback


def _resolve_actor(session: Session, actor_email: Optional[str]) -> Optional[User]:
    if actor_email:
        user = session.exec(select(User).where(User.email == actor_email.strip())).first()
        if user:
            return user
    return session.exec(select(User).where(User.role == UserRole.ADMIN).limit(1)).first()


def _record_audit(
    session: Session,
    actor: Optional[User],
    module: str,
    action: str,
    detail: str,
    severity: AuditSeverity = AuditSeverity.INFO,
    target_table: Optional[str] = None,
    target_id: Optional[str] = None,
    ip_address: Optional[str] = "127.0.0.1",
) -> AuditLog:
    log = AuditLog(
        user_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else "System",
        role=actor.role if actor else None,
        module=module.lower(),
        action=action,
        target_table=target_table,
        target_id=target_id,
        detail=detail,
        ip_address=ip_address,
        severity=severity,
    )
    session.add(log)
    return log


def _serialize_user_ui(u: User) -> Dict[str, Any]:
    return {
        "id": f"U{u.id:03d}",
        "dbId": u.id,
        "username": u.username,
        "name": u.full_name,
        "email": u.email,
        "roleId": _db_role_to_ui(u.role),
        "dbRole": u.role.value,
        "department": u.department or _db_role_label(u.role),
        "phone": u.phone or "",
        "is_active": bool(u.is_active),
        "status": "Active" if u.is_active else "Suspended",
        "lastLogin": _fmt_dt(u.last_login_at, "ยังไม่เคยเข้าสู่ระบบ"),
        "passwordUpdatedAt": _fmt_date(u.updated_at.date() if u.updated_at else None, date.today().isoformat()),
    }


def _serialize_product_ui(p: Product, cat_name: str, latest_lot: Optional[ProductLot]) -> Dict[str, Any]:
    return {
        "id": f"P{p.id:03d}",
        "dbId": p.id,
        "sku": p.sku,
        "barcode": p.barcode or "",
        "name": p.name,
        "category": cat_name,
        "categoryId": p.category_id,
        "lot": latest_lot.lot_number if latest_lot else f"LOT-{date.today().strftime('%Y%m')}-01",
        "packUnit": p.pack_unit,
        "unitsPerPack": p.units_per_pack,
        "unitName": p.sub_unit_name,
        "stockPacks": p.stock_packs,
        "reorderPacks": p.reorder_point_packs,
        "costPerPack": float(p.cost_per_pack),
        "pricePerPack": float(p.price_per_pack),
        "isActive": bool(p.is_active),
        "isLowStock": p.stock_packs <= p.reorder_point_packs,
        "updatedAt": _fmt_date(p.updated_at.date() if p.updated_at else date.today()),
    }


def _serialize_customer_ui(c: Customer) -> Dict[str, Any]:
    return {
        "id": f"C{c.id:03d}",
        "dbId": c.id,
        "code": c.code,
        "company": c.company_name,
        "type": "นิติบุคคล" if c.customer_type == CustomerType.CORPORATE else "บุคคลธรรมดา",
        "customerType": c.customer_type.value,
        "taxId": c.tax_id or "",
        "branch": c.branch_name,
        "address": c.address,
        "contactName": c.contact_name,
        "position": c.contact_position or "",
        "phone": c.phone or "",
        "mobile": c.mobile or "",
        "email": c.email or "",
        "lineId": c.line_id or "",
        "creditDays": c.credit_days,
        "status": "Active" if c.is_active else "Inactive",
        "joinedAt": _fmt_date(c.created_at.date() if c.created_at else date.today()),
    }


def _build_unified_bills(session: Session) -> List[Dict[str, Any]]:
    customers_by_id = {c.id: c for c in session.exec(select(Customer)).all()}
    users_by_id = {u.id: u for u in session.exec(select(User)).all()}
    quotations_all = session.exec(select(Quotation).order_by(desc(Quotation.issue_date), desc(Quotation.id))).all()
    dos_all = session.exec(select(DeliveryOrder).order_by(desc(DeliveryOrder.issue_date), desc(DeliveryOrder.id))).all()
    invoices_all = session.exec(select(Invoice).order_by(desc(Invoice.issue_date), desc(Invoice.id))).all()

    qt_docno_by_id = {q.id: q.doc_no for q in quotations_all}
    do_docno_by_id = {d.id: d.doc_no for d in dos_all}
    iv_docno_by_id = {i.id: i.doc_no for i in invoices_all}
    iv_type_by_id = {
        i.id: ("INVOICE" if i.invoice_kind == InvoiceKind.COMMERCIAL_INVOICE else "TAX_INVOICE")
        for i in invoices_all
    }

    # Build reverse links so parent QT / DO / IV can show follow-up docs
    linked_from_qt: Dict[int, List[Dict[str, str]]] = {}
    linked_from_do: Dict[int, List[Dict[str, str]]] = {}
    linked_from_iv: Dict[int, List[Dict[str, str]]] = {}
    for d in dos_all:
        if d.quotation_id:
            linked_from_qt.setdefault(d.quotation_id, []).append({"docNo": d.doc_no, "docType": "DELIVERY_NOTE"})
        if d.invoice_id:
            linked_from_iv.setdefault(d.invoice_id, []).append({"docNo": d.doc_no, "docType": "DELIVERY_NOTE"})
    for inv in invoices_all:
        dt_ui = iv_type_by_id[inv.id]
        if inv.quotation_id:
            linked_from_qt.setdefault(inv.quotation_id, []).append({"docNo": inv.doc_no, "docType": dt_ui})
        if inv.delivery_order_id:
            linked_from_do.setdefault(inv.delivery_order_id, []).append({"docNo": inv.doc_no, "docType": dt_ui})

    bills: List[Dict[str, Any]] = []

    qt_status_th = {
        QuotationStatus.DRAFT: "ร่างเอกสาร",
        QuotationStatus.SENT: "กำลังรอพิจารณา",
        QuotationStatus.APPROVED: "อนุมัติแล้ว • รอใบแจ้งหนี้",
        QuotationStatus.REJECTED: "ไม่อนุมัติ",
        QuotationStatus.EXPIRED: "หมดอายุ",
        QuotationStatus.CONVERTED: "ออกใบแจ้งหนี้แล้ว",
    }
    do_status_th = {
        DeliveryOrderStatus.DRAFT: "ร่างเอกสาร",
        DeliveryOrderStatus.PREPARING: "กำลังจัดเตรียมสินค้า",
        DeliveryOrderStatus.SHIPPED: "กำลังจัดส่ง",
        DeliveryOrderStatus.PARTIAL_DELIVERED: "ส่งยังไม่ครบ (ค้างส่ง)",
        DeliveryOrderStatus.DELIVERED: "จัดส่งแล้ว • รอใบแจ้งหนี้",
        DeliveryOrderStatus.CANCELLED: "ยกเลิก",
    }
    iv_status_th = {
        PaymentStatus.UNPAID: "รอชำระเงิน",
        PaymentStatus.PARTIAL: "ชำระบางส่วน",
        PaymentStatus.PAID: "ชำระเงินแล้ว",
        PaymentStatus.VOID: "ยกเลิกเอกสาร",
    }

    for q in quotations_all:
        items = session.exec(
            select(QuotationItem).where(QuotationItem.quotation_id == q.id).order_by(QuotationItem.line_no)
        ).all()
        cust = customers_by_id.get(q.customer_id)
        creator = users_by_id.get(q.created_by)
        bills.append(
            {
                "id": f"QT-{q.id}",
                "dbId": q.id,
                "docNo": q.doc_no,
                "docType": "QUOTATION",
                "date": _fmt_date(q.issue_date),
                "dueDate": _fmt_date(q.valid_until),
                "customerId": f"C{q.customer_id:03d}",
                "customerName": cust.company_name if cust else "-",
                "vatType": _vat_mode_to_ui(q.vat_mode),
                "refDocNo": None,
                "refDocType": None,
                "linkedDocs": linked_from_qt.get(q.id, []),
                "items": [
                    {
                        "productId": f"P{it.product_id:03d}",
                        "sku": it.sku_snapshot,
                        "name": it.product_name_snapshot,
                        "unitsPerPack": it.units_per_pack,
                        "unitName": it.sub_unit_name,
                        "qtyPacks": it.qty_packs,
                        "pricePerPack": float(it.price_per_pack),
                        "discount": float(it.discount_amount),
                    }
                    for it in items
                ],
                "subtotal": float(q.subtotal),
                "discountTotal": float(q.discount_amount),
                "beforeVat": float(q.before_vat_amount),
                "vatAmount": float(q.vat_amount),
                "grandTotal": float(q.grand_total),
                "status": qt_status_th.get(q.status, q.status.value),
                "statusCode": q.status.value,
                "stockDeducted": False,
                "createdBy": creator.full_name if creator else "-",
                "note": q.note or "",
            }
        )

    for d in dos_all:
        items = session.exec(
            select(DeliveryOrderItem).where(DeliveryOrderItem.delivery_order_id == d.id).order_by(DeliveryOrderItem.line_no)
        ).all()
        shipments = session.exec(
            select(DeliveryOrderShipment)
            .where(DeliveryOrderShipment.delivery_order_id == d.id)
            .order_by(DeliveryOrderShipment.round_no)
        ).all()
        cust = customers_by_id.get(d.customer_id)
        creator = users_by_id.get(d.created_by)
        ref_qt_no = qt_docno_by_id.get(d.quotation_id) if d.quotation_id else None
        ref_iv_no = iv_docno_by_id.get(d.invoice_id) if d.invoice_id else None
        ref_doc_no = ref_iv_no or ref_qt_no
        ref_doc_type = (iv_type_by_id.get(d.invoice_id) if d.invoice_id else None) or ("QUOTATION" if ref_qt_no else None)
        serialized_items = []
        total_ordered_packs = 0
        total_delivered_packs = 0
        for it in items:
            qty_p = int(it.qty_packs or 0)
            deliv_p = int(it.delivered_packs or 0)
            if d.status == DeliveryOrderStatus.DELIVERED and deliv_p == 0 and qty_p > 0:
                deliv_p = qty_p
            pend_p = max(0, qty_p - deliv_p)
            total_ordered_packs += qty_p
            total_delivered_packs += deliv_p
            serialized_items.append(
                {
                    "productId": f"P{it.product_id:03d}",
                    "sku": it.sku_snapshot,
                    "name": it.product_name_snapshot,
                    "unitsPerPack": it.units_per_pack,
                    "unitName": it.sub_unit_name,
                    "qtyPacks": qty_p,
                    "deliveredPacks": deliv_p,
                    "pendingPacks": pend_p,
                    "pricePerPack": float(it.price_per_pack),
                    "discount": float(it.discount_amount),
                }
            )
        total_pending_packs = max(0, total_ordered_packs - total_delivered_packs)
        bills.append(
            {
                "id": f"DO-{d.id}",
                "dbId": d.id,
                "docNo": d.doc_no,
                "docType": "DELIVERY_NOTE",
                "date": _fmt_date(d.issue_date),
                "dueDate": _fmt_date(d.delivery_date),
                "customerId": f"C{d.customer_id:03d}",
                "customerName": cust.company_name if cust else "-",
                "vatType": _vat_mode_to_ui(d.vat_mode),
                "refDocNo": ref_doc_no,
                "refDocType": ref_doc_type,
                "refQuotationDocNo": ref_qt_no,
                "refInvoiceDocNo": ref_iv_no,
                "linkedDocs": linked_from_do.get(d.id, []),
                "items": serialized_items,
                "totalOrderedPacks": total_ordered_packs,
                "totalDeliveredPacks": total_delivered_packs,
                "totalPendingPacks": total_pending_packs,
                "shipments": [
                    {
                        "id": s.id,
                        "roundNo": s.round_no,
                        "shippedDate": _fmt_date(s.shipped_date),
                        "totalPacks": s.total_packs,
                        "itemsSummary": s.items_summary,
                        "note": s.note or "",
                        "actor": users_by_id[s.created_by].full_name if s.created_by in users_by_id else "-",
                        "createdAt": _fmt_dt(s.created_at),
                    }
                    for s in shipments
                ],
                "subtotal": float(d.subtotal),
                "discountTotal": float(d.discount_amount),
                "beforeVat": float(d.before_vat_amount),
                "vatAmount": float(d.vat_amount),
                "grandTotal": float(d.grand_total),
                "status": do_status_th.get(d.status, d.status.value),
                "statusCode": d.status.value,
                "stockDeducted": bool(d.stock_deducted),
                "createdBy": creator.full_name if creator else "-",
                "note": d.note or "",
            }
        )

    for inv in invoices_all:
        items = session.exec(
            select(InvoiceItem).where(InvoiceItem.invoice_id == inv.id).order_by(InvoiceItem.line_no)
        ).all()
        cust = customers_by_id.get(inv.customer_id)
        creator = users_by_id.get(inv.created_by)
        doc_type_ui = "INVOICE" if inv.invoice_kind == InvoiceKind.COMMERCIAL_INVOICE else "TAX_INVOICE"
        ref_do_no = do_docno_by_id.get(inv.delivery_order_id) if inv.delivery_order_id else None
        ref_qt_no = qt_docno_by_id.get(inv.quotation_id) if inv.quotation_id else None
        ref_doc_no = ref_do_no or ref_qt_no
        ref_doc_type = "DELIVERY_NOTE" if ref_do_no else ("QUOTATION" if ref_qt_no else None)
        bills.append(
            {
                "id": f"IV-{inv.id}",
                "dbId": inv.id,
                "docNo": inv.doc_no,
                "docType": doc_type_ui,
                "date": _fmt_date(inv.issue_date),
                "dueDate": _fmt_date(inv.due_date),
                "customerId": f"C{inv.customer_id:03d}",
                "customerName": cust.company_name if cust else "-",
                "vatType": _vat_mode_to_ui(inv.vat_mode),
                "refDocNo": ref_doc_no,
                "refDocType": ref_doc_type,
                "refDeliveryOrderDocNo": ref_do_no,
                "refQuotationDocNo": ref_qt_no,
                "linkedDocs": linked_from_iv.get(inv.id, []),
                "items": [
                    {
                        "productId": f"P{it.product_id:03d}",
                        "sku": it.sku_snapshot,
                        "name": it.product_name_snapshot,
                        "unitsPerPack": it.units_per_pack,
                        "unitName": it.sub_unit_name,
                        "qtyPacks": it.qty_packs,
                        "pricePerPack": float(it.price_per_pack),
                        "discount": float(it.discount_amount),
                    }
                    for it in items
                ],
                "subtotal": float(inv.subtotal),
                "discountTotal": float(inv.discount_amount),
                "beforeVat": float(inv.before_vat_amount),
                "vatAmount": float(inv.vat_amount),
                "grandTotal": float(inv.grand_total),
                "status": iv_status_th.get(inv.payment_status, inv.payment_status.value),
                "statusCode": inv.payment_status.value,
                "stockDeducted": bool(inv.stock_deducted),
                "createdBy": creator.full_name if creator else "-",
                "note": inv.note or "",
            }
        )

    bills.sort(key=lambda x: (x["date"], x["docNo"]), reverse=True)
    return bills


# ============================================================================
# REQUEST PAYLOAD SCHEMAS
# ============================================================================


class LoginRequest(BaseModel):
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    email: Optional[str] = None
    current_password: str
    new_password: str = PydanticField(min_length=6, max_length=128)


class ProfileUpdateRequest(BaseModel):
    email: Optional[str] = None
    name: str = PydanticField(min_length=1, max_length=120)
    department: Optional[str] = None
    phone: Optional[str] = None


class UserSaveRequest(BaseModel):
    username: Optional[str] = None
    name: str
    email: str
    roleId: str = "sale"
    department: Optional[str] = None
    phone: Optional[str] = None
    password: Optional[str] = None
    is_active: bool = True


class PasswordResetRequest(BaseModel):
    new_password: str = PydanticField(min_length=6, max_length=128)


class CategoryCreateRequest(BaseModel):
    name: str = PydanticField(min_length=1, max_length=120)
    code: Optional[str] = PydanticField(default=None, max_length=30)
    description: Optional[str] = PydanticField(default=None, max_length=255)


class ProductSaveRequest(BaseModel):
    sku: str
    barcode: Optional[str] = None
    name: str
    category: Optional[str] = None
    category_id: Optional[int] = None
    lot: Optional[str] = None
    pack_unit: str = "แพ็ค"
    unitsPerPack: int = PydanticField(default=1, ge=1)
    unitName: str = "ชิ้น"
    stockPacks: int = PydanticField(default=0, ge=0)
    reorderPacks: int = PydanticField(default=10, ge=0)
    costPerPack: Decimal = PydanticField(default=Decimal("0.00"), ge=0)
    pricePerPack: Decimal = PydanticField(default=Decimal("0.00"), ge=0)


class AdjustStockRequest(BaseModel):
    deltaPacks: int
    lot: Optional[str] = None
    note: Optional[str] = None


class CustomerSaveRequest(BaseModel):
    code: Optional[str] = None
    company: str
    type: str = "นิติบุคคล"
    taxId: Optional[str] = None
    branch: str = "สำนักงานใหญ่"
    address: str
    contactName: str
    position: Optional[str] = None
    phone: Optional[str] = None
    mobile: Optional[str] = None
    email: Optional[str] = None
    lineId: Optional[str] = None
    creditDays: int = PydanticField(default=0, ge=0)
    status: str = "Active"


class DocumentItemInput(BaseModel):
    productId: Union[int, str]
    qtyPacks: int = PydanticField(ge=1)
    pricePerPack: Optional[Decimal] = None
    discount: Decimal = Decimal("0.00")


class DocumentCreateRequest(BaseModel):
    docType: str  # QUOTATION | DELIVERY_NOTE | TAX_INVOICE | INVOICE | QT | DO | IV
    customerId: Union[int, str]
    date: Optional[DateType] = None
    dueDate: Optional[DateType] = None
    vatType: str = "EXCLUDE"  # EXCLUDE | INCLUDE | NO_VAT
    deductStock: Optional[bool] = None
    allowPartialDelivery: bool = False
    refDocNo: Optional[str] = None
    note: Optional[str] = None
    items: List[DocumentItemInput]


class BackorderDeliverItemInput(BaseModel):
    productId: Optional[Union[int, str]] = None
    sku: Optional[str] = None
    deliverPacks: int = PydanticField(ge=1)


class BackorderDeliverRequest(BaseModel):
    items: List[BackorderDeliverItemInput]
    shippedDate: Optional[DateType] = None
    note: Optional[str] = None


class DocumentStatusUpdateRequest(BaseModel):
    status_code: str
    note: Optional[str] = None


class AuditLogCreateRequest(BaseModel):
    module: str = "auth"
    action: str
    detail: str
    level: str = "info"


class BackupCreateRequest(BaseModel):
    note: Optional[str] = None
    sizeKb: Optional[Decimal] = None
    filename: Optional[str] = None


# ============================================================================
# 1. HEALTH CHECK & UNIFIED UI STATE (XAMPP MARIADB)
# ============================================================================


@app.get("/api/v1/health", tags=["System"])
def health_check(session: Session = Depends(get_session)):
    """Verify live connection to XAMPP MariaDB/MySQL."""
    db_version = session.exec(text("SELECT VERSION()")).scalar_one()
    db_name = session.exec(text("SELECT DATABASE()")).scalar_one()
    users_count = len(session.exec(select(User)).all())
    products_count = len(session.exec(select(Product)).all())
    customers_count = len(session.exec(select(Customer)).all())
    invoices_count = len(session.exec(select(Invoice)).all())
    return {
        "status": "ok",
        "database": db_name,
        "engine_version": db_version,
        "counts": {
            "users": users_count,
            "products": products_count,
            "customers": customers_count,
            "invoices": invoices_count,
        },
    }


@app.get("/api/v1/state", tags=["System"])
def get_ui_state(session: Session = Depends(get_session)):
    """Return full synchronized snapshot from MySQL for MSB frontend pages."""
    category_rows = session.exec(select(Category).where(Category.is_active == True).order_by(Category.id)).all()  # noqa: E712
    categories = {c.id: c.name for c in category_rows}
    products = session.exec(select(Product).order_by(Product.id)).all()
    lots = session.exec(select(ProductLot).order_by(desc(ProductLot.received_date), desc(ProductLot.id))).all()
    latest_lot_by_product: Dict[int, ProductLot] = {}
    for lot in lots:
        if lot.product_id not in latest_lot_by_product:
            latest_lot_by_product[lot.product_id] = lot

    users_all = session.exec(select(User).order_by(User.id)).all()
    users_by_id = {u.id: u for u in users_all}
    products_by_id = {p.id: p for p in products}
    lots_by_id = {l.id: l for l in lots}

    stock_logs = session.exec(select(StockLog).order_by(desc(StockLog.created_at), desc(StockLog.id)).limit(100)).all()
    audit_logs = session.exec(select(AuditLog).order_by(desc(AuditLog.created_at), desc(AuditLog.id)).limit(100)).all()
    backups = session.exec(select(SystemBackup).order_by(desc(SystemBackup.created_at), desc(SystemBackup.id))).all()

    return {
        "source": "mysql_db",
        "categories": [
            {
                "id": c.id,
                "code": c.code,
                "name": c.name,
                "description": c.description or "",
            }
            for c in category_rows
        ],
        "products": [
            _serialize_product_ui(p, categories.get(p.category_id, "อุปกรณ์สำนักงาน"), latest_lot_by_product.get(p.id))
            for p in products
        ],
        "customers": [_serialize_customer_ui(c) for c in session.exec(select(Customer).order_by(Customer.id)).all()],
        "bills": _build_unified_bills(session),
        "stockMovements": [
            {
                "id": f"M{m.id:03d}",
                "date": _fmt_dt(m.created_at),
                "sku": products_by_id[m.product_id].sku if m.product_id in products_by_id else "-",
                "productName": products_by_id[m.product_id].name if m.product_id in products_by_id else "-",
                "lot": lots_by_id[m.product_lot_id].lot_number if m.product_lot_id in lots_by_id else "-",
                "type": m.movement_type.value,
                "packs": m.qty_packs,
                "ref": m.reference_no or m.reference_type.value,
                "actor": users_by_id[m.created_by].full_name if m.created_by in users_by_id else "System",
                "note": m.note or "",
            }
            for m in stock_logs
        ],
        "users": [_serialize_user_ui(u) for u in users_all],
        "auditLogs": [
            {
                "id": f"AL{a.id:03d}",
                "timestamp": _fmt_dt(a.created_at),
                "actor": a.actor_name,
                "role": _db_role_label(a.role),
                "module": a.module,
                "action": a.action,
                "detail": a.detail,
                "level": a.severity.value,
            }
            for a in audit_logs
        ],
        "backups": [
            {
                "id": f"BK{b.id:03d}",
                "filename": b.filename,
                "createdAt": _fmt_dt(b.created_at),
                "createdBy": users_by_id[b.created_by].full_name if b.created_by in users_by_id else "Admin",
                "sizeKb": float(b.file_size_kb),
                "type": "Auto Daily" if b.backup_type == BackupType.AUTO_DAILY else "Manual",
                "note": b.note or "",
            }
            for b in backups
        ],
    }


# ============================================================================
# 2. AUTHENTICATION & USER MANAGEMENT (4 ROLES RBAC)
# ============================================================================


@app.post("/api/v1/auth/login", tags=["Auth"])
def login(payload: LoginRequest, request: Request, session: Session = Depends(get_session)):
    identifier = payload.email.strip().lower()
    user = session.exec(
        select(User).where((User.email == identifier) | (User.username == identifier))
    ).first()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="อีเมลหรือรหัสผ่านไม่ถูกต้อง")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อ Admin")

    user.last_login_at = datetime.now()
    session.add(user)
    client_ip = request.client.host if request.client else "127.0.0.1"
    _record_audit(
        session,
        user,
        module="auth",
        action="USER_LOGIN",
        detail=f"เข้าสู่ระบบด้วยบัญชี {user.email} (Role: {_db_role_label(user.role)})",
        severity=AuditSeverity.INFO,
        target_table="users",
        target_id=str(user.id),
        ip_address=client_ip,
    )
    session.commit()
    session.refresh(user)

    return {
        "ok": True,
        "user": _serialize_user_ui(user),
        "roleId": _db_role_to_ui(user.role),
        "permissions": sorted(ROLE_PERMISSIONS.get(user.role, set())),
    }


@app.post("/api/v1/auth/change-password", tags=["Auth"])
def change_own_password(
    payload: ChangePasswordRequest,
    request: Request,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    """Allow a signed-in user to change their own password after verifying their current password."""
    identifier = (payload.email or x_actor_email or "").strip().lower()
    if not identifier:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="ไม่พบข้อมูลบัญชีผู้ใช้งานปัจจุบัน")

    user = session.exec(
        select(User).where((User.email == identifier) | (User.username == identifier))
    ).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ไม่พบบัญชีผู้ใช้งานในระบบ")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อ Admin")

    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="รหัสผ่านเดิมไม่ถูกต้อง (หากลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบ Admin เพื่อรีเซ็ตรหัสผ่าน)",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม",
        )

    user.password_hash = hash_password(payload.new_password)
    session.add(user)
    client_ip = request.client.host if request.client else "127.0.0.1"
    _record_audit(
        session,
        user,
        module="auth",
        action="CHANGE_OWN_PASSWORD",
        detail=f"ผู้ใช้งาน {user.full_name} ({user.email}) เปลี่ยนรหัสผ่านของตนเองเรียบร้อยแล้ว",
        severity=AuditSeverity.INFO,
        target_table="users",
        target_id=str(user.id),
        ip_address=client_ip,
    )
    session.commit()
    return {"ok": True, "message": "เปลี่ยนรหัสผ่านของคุณเรียบร้อยแล้ว"}


@app.patch("/api/v1/auth/profile", tags=["Auth"])
def update_own_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    """Allow any signed-in user to update their own brief profile (name, department, phone)."""
    identifier = (payload.email or x_actor_email or "").strip().lower()
    if not identifier:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="ไม่พบข้อมูลบัญชีผู้ใช้งานปัจจุบัน")

    user = session.exec(
        select(User).where((User.email == identifier) | (User.username == identifier))
    ).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ไม่พบบัญชีผู้ใช้งานในระบบ")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อ Admin")

    user.full_name = payload.name.strip()
    if payload.department is not None:
        user.department = payload.department.strip() or None
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None

    session.add(user)
    client_ip = request.client.host if request.client else "127.0.0.1"
    _record_audit(
        session,
        user,
        module="auth",
        action="UPDATE_OWN_PROFILE",
        detail=f"ผู้ใช้งาน {user.full_name} ({user.email}) อัปเดตข้อมูลส่วนตัว",
        severity=AuditSeverity.INFO,
        target_table="users",
        target_id=str(user.id),
        ip_address=client_ip,
    )
    session.commit()
    session.refresh(user)
    return {"ok": True, "user": _serialize_user_ui(user), "message": "บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว"}


@app.get("/api/v1/users", tags=["Admin & Users"])
def list_users(session: Session = Depends(get_session)):
    return [_serialize_user_ui(u) for u in session.exec(select(User).order_by(User.id)).all()]


@app.post("/api/v1/users", tags=["Admin & Users"], status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    username = (payload.username or payload.email.split("@")[0]).strip()

    if session.exec(select(User).where(User.email == payload.email.strip())).first():
        raise HTTPException(status_code=409, detail="อีเมลนี้ถูกใช้งานแล้วในระบบ")
    if session.exec(select(User).where(User.username == username)).first():
        raise HTTPException(status_code=409, detail="Username นี้ถูกใช้งานแล้วในระบบ")

    db_role = _ui_role_to_db(payload.roleId)
    user = User(
        username=username,
        email=payload.email.strip().lower(),
        password_hash=hash_password(payload.password or DEFAULT_DEMO_PASSWORD),
        full_name=payload.name.strip(),
        role=db_role,
        department=payload.department or _db_role_label(db_role),
        phone=payload.phone,
        is_active=payload.is_active,
    )
    session.add(user)
    session.flush()
    _record_audit(
        session,
        actor,
        module="auth",
        action="CREATE_USER",
        detail=f"สร้างบัญชีผู้ใช้ใหม่ {user.full_name} ({user.email}) • Role: {_db_role_label(user.role)}",
        severity=AuditSeverity.SUCCESS,
        target_table="users",
        target_id=str(user.id),
    )
    session.commit()
    session.refresh(user)
    return {"ok": True, "user": _serialize_user_ui(user)}


@app.put("/api/v1/users/{user_id}", tags=["Admin & Users"])
@app.patch("/api/v1/users/{user_id}", tags=["Admin & Users"])
def update_user(
    user_id: str,
    payload: UserSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    uid = _parse_id(user_id, "user")
    user = session.get(User, uid)
    if not user:
        raise HTTPException(status_code=404, detail="ไม่พบบัญชีผู้ใช้")

    actor = _resolve_actor(session, x_actor_email)
    user.full_name = payload.name.strip()
    if payload.username:
        user.username = payload.username.strip()
    user.email = payload.email.strip().lower()
    user.role = _ui_role_to_db(payload.roleId)
    if payload.department is not None:
        user.department = payload.department
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.password:
        user.password_hash = hash_password(payload.password)
    user.is_active = True if uid == 1 else bool(payload.is_active)

    session.add(user)
    _record_audit(
        session,
        actor,
        module="auth",
        action="UPDATE_USER",
        detail=f"แก้ไขบัญชี {user.full_name} (Role: {_db_role_label(user.role)}, Active: {user.is_active})",
        severity=AuditSeverity.INFO,
        target_table="users",
        target_id=str(user.id),
    )
    session.commit()
    session.refresh(user)
    return {"ok": True, "user": _serialize_user_ui(user)}


@app.patch("/api/v1/users/{user_id}/toggle-active", tags=["Admin & Users"])
def toggle_user_active(
    user_id: str,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    uid = _parse_id(user_id, "user")
    if uid == 1:
        raise HTTPException(status_code=400, detail="ไม่สามารถปิดสถานะบัญชี Admin หลักได้")
    user = session.get(User, uid)
    if not user:
        raise HTTPException(status_code=404, detail="ไม่พบบัญชีผู้ใช้")

    actor = _resolve_actor(session, x_actor_email)
    user.is_active = not user.is_active
    session.add(user)
    _record_audit(
        session,
        actor,
        module="auth",
        action="TOGGLE_IS_ACTIVE",
        detail=f"เปลี่ยนสถานะบัญชี {user.full_name} เป็น {'เปิดใช้งาน' if user.is_active else 'ระงับการใช้งาน'}",
        severity=AuditSeverity.WARNING,
        target_table="users",
        target_id=str(user.id),
    )
    session.commit()
    session.refresh(user)
    return {"ok": True, "user": _serialize_user_ui(user)}


@app.post("/api/v1/users/{user_id}/reset-password", tags=["Admin & Users"])
def reset_user_password(
    user_id: str,
    payload: PasswordResetRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    uid = _parse_id(user_id, "user")
    user = session.get(User, uid)
    if not user:
        raise HTTPException(status_code=404, detail="ไม่พบบัญชีผู้ใช้")

    actor = _resolve_actor(session, x_actor_email)
    user.password_hash = hash_password(payload.new_password)
    session.add(user)
    _record_audit(
        session,
        actor,
        module="auth",
        action="RESET_PASSWORD",
        detail=f"รีเซ็ตรหัสผ่านบัญชี {user.full_name} ({user.email}) เรียบร้อยแล้ว",
        severity=AuditSeverity.WARNING,
        target_table="users",
        target_id=str(user.id),
    )
    session.commit()
    return {"ok": True, "message": "รีเซ็ตรหัสผ่านเรียบร้อยแล้ว"}


@app.delete("/api/v1/users/{user_id}", tags=["Admin & Users"])
def delete_user(
    user_id: str,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    uid = _parse_id(user_id, "user")
    if uid == 1:
        raise HTTPException(status_code=400, detail="ไม่สามารถลบบัญชี Admin หลักของระบบได้")

    user = session.get(User, uid)
    if not user:
        raise HTTPException(status_code=404, detail="ไม่พบบัญชีผู้ใช้")

    actor = _resolve_actor(session, x_actor_email)
    if actor and actor.id == uid:
        raise HTTPException(status_code=400, detail="ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้")

    deleted_name = user.full_name
    deleted_email = user.email
    deleted_role = _db_role_label(user.role)

    session.delete(user)
    _record_audit(
        session,
        actor,
        module="auth",
        action="DELETE_USER",
        detail=f"ลบบัญชีผู้ใช้ {deleted_name} ({deleted_email}) • Role: {deleted_role}",
        severity=AuditSeverity.WARNING,
        target_table="users",
        target_id=str(uid),
    )
    session.commit()
    return {"ok": True, "deleted_id": uid, "message": f"ลบบัญชี {deleted_name} เรียบร้อยแล้ว"}


# ============================================================================
# 3. INVENTORY: CATEGORIES, PRODUCTS, LOTS & STOCK LOGS
# ============================================================================


def _next_category_code(session: Session) -> str:
    existing_codes = {c.code for c in session.exec(select(Category)).all()}
    n = len(existing_codes) + 1
    while f"CAT-{n:03d}" in existing_codes:
        n += 1
    return f"CAT-{n:03d}"


@app.get("/api/v1/categories", tags=["Inventory"])
def list_categories(session: Session = Depends(get_session)):
    rows = session.exec(select(Category).where(Category.is_active == True).order_by(Category.id)).all()  # noqa: E712
    return [
        {"id": c.id, "code": c.code, "name": c.name, "description": c.description or "", "is_active": c.is_active}
        for c in rows
    ]


@app.post("/api/v1/categories", tags=["Inventory"], status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreateRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="กรุณาระบุชื่อหมวดหมู่สินค้า")

    existing = session.exec(select(Category).where(Category.name == clean_name)).first()
    if existing:
        if not existing.is_active:
            existing.is_active = True
            if payload.description is not None:
                existing.description = payload.description.strip() or None
            session.add(existing)
            session.commit()
            session.refresh(existing)
            return {
                "ok": True,
                "category": {
                    "id": existing.id,
                    "code": existing.code,
                    "name": existing.name,
                    "description": existing.description or "",
                },
            }
        raise HTTPException(status_code=409, detail=f"หมวดหมู่ \"{clean_name}\" มีอยู่ในระบบแล้ว")

    clean_code = (payload.code or "").strip().upper() or _next_category_code(session)
    if session.exec(select(Category).where(Category.code == clean_code)).first():
        clean_code = _next_category_code(session)

    cat = Category(
        code=clean_code,
        name=clean_name,
        description=(payload.description or "").strip() or None,
        is_active=True,
    )
    session.add(cat)
    session.flush()
    _record_audit(
        session,
        actor,
        module="inventory",
        action="ADD_CATEGORY",
        detail=f"เพิ่มหมวดหมู่สินค้าใหม่ \"{cat.name}\" ({cat.code})",
        severity=AuditSeverity.SUCCESS,
        target_table="categories",
        target_id=str(cat.id),
    )
    session.commit()
    session.refresh(cat)
    return {
        "ok": True,
        "category": {
            "id": cat.id,
            "code": cat.code,
            "name": cat.name,
            "description": cat.description or "",
        },
    }


@app.delete("/api/v1/categories/{category_id}", tags=["Inventory"])
def delete_category(
    category_id: str,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    cid = _parse_id(category_id, "category")
    cat = session.get(Category, cid)
    if not cat:
        raise HTTPException(status_code=404, detail="ไม่พบหมวดหมู่สินค้า")

    linked_products = session.exec(select(Product).where(Product.category_id == cid)).all()
    if linked_products:
        raise HTTPException(
            status_code=400,
            detail=f"ไม่สามารถลบหมวดหมู่ \"{cat.name}\" ได้ เนื่องจากยังมีสินค้าอยู่ในหมวดนี้ {len(linked_products)} รายการ",
        )

    actor = _resolve_actor(session, x_actor_email)
    cat_name = cat.name
    session.delete(cat)
    _record_audit(
        session,
        actor,
        module="inventory",
        action="DELETE_CATEGORY",
        detail=f"ลบหมวดหมู่สินค้า \"{cat_name}\"",
        severity=AuditSeverity.WARNING,
        target_table="categories",
        target_id=str(cid),
    )
    session.commit()
    return {"ok": True, "deleted_id": cid, "message": f"ลบหมวดหมู่ \"{cat_name}\" เรียบร้อยแล้ว"}


@app.get("/api/v1/products", tags=["Inventory"])
def list_products(
    low_stock_only: bool = Query(default=False),
    search: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
):
    categories = {c.id: c.name for c in session.exec(select(Category)).all()}
    lots = session.exec(select(ProductLot).order_by(desc(ProductLot.received_date), desc(ProductLot.id))).all()
    latest_lot: Dict[int, ProductLot] = {}
    for lot in lots:
        if lot.product_id not in latest_lot:
            latest_lot[lot.product_id] = lot

    stmt = select(Product).order_by(Product.id)
    if low_stock_only:
        stmt = stmt.where(Product.stock_packs <= Product.reorder_point_packs)

    items = []
    q = (search or "").strip().lower()
    for p in session.exec(stmt).all():
        cat_name = categories.get(p.category_id, "อุปกรณ์สำนักงาน")
        if q and q not in p.sku.lower() and q not in p.name.lower() and q not in cat_name.lower():
            continue
        items.append(_serialize_product_ui(p, cat_name, latest_lot.get(p.id)))
    return items


@app.post("/api/v1/products", tags=["Inventory"], status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    if session.exec(select(Product).where(Product.sku == payload.sku.strip())).first():
        raise HTTPException(status_code=409, detail=f"รหัสสินค้า SKU {payload.sku} มีอยู่ในระบบแล้ว")

    cat: Optional[Category] = None
    if payload.category_id:
        cat = session.get(Category, payload.category_id)
    if not cat and payload.category:
        cat_name = payload.category.strip()
        cat = session.exec(select(Category).where(Category.name == cat_name)).first()
        if not cat and cat_name:
            cat = Category(code=_next_category_code(session), name=cat_name, is_active=True)
            session.add(cat)
            session.flush()
    if not cat:
        cat = session.exec(select(Category).order_by(Category.id).limit(1)).first()
    if not cat:
        raise HTTPException(status_code=400, detail="ไม่พบหมวดหมู่สินค้าในฐานข้อมูล")

    prod = Product(
        sku=payload.sku.strip(),
        barcode=payload.barcode,
        name=payload.name.strip(),
        category_id=cat.id,
        pack_unit=payload.pack_unit or "แพ็ค",
        units_per_pack=payload.unitsPerPack,
        sub_unit_name=payload.unitName or "ชิ้น",
        stock_packs=payload.stockPacks,
        reorder_point_packs=payload.reorderPacks,
        cost_per_pack=payload.costPerPack,
        price_per_pack=payload.pricePerPack,
        is_active=True,
    )
    session.add(prod)
    session.flush()

    lot_no = (payload.lot or f"LOT-{date.today().strftime('%Y%m')}-{prod.id:02d}").strip()
    lot = ProductLot(
        product_id=prod.id,
        lot_number=lot_no,
        received_packs=prod.stock_packs,
        remaining_packs=prod.stock_packs,
        cost_per_pack=prod.cost_per_pack,
        received_date=date.today(),
        note="เพิ่มรายการสินค้าใหม่เข้าระบบ",
        received_by=actor.id if actor else None,
    )
    session.add(lot)
    session.flush()

    if prod.stock_packs > 0:
        session.add(
            StockLog(
                product_id=prod.id,
                product_lot_id=lot.id,
                movement_type=StockMovementType.IN,
                qty_packs=prod.stock_packs,
                before_packs=0,
                after_packs=prod.stock_packs,
                reference_type=StockReferenceType.INITIAL,
                reference_no=f"INIT-{prod.sku}",
                note=f"เพิ่มสินค้าใหม่พร้อมล็อต {lot_no}",
                created_by=actor.id if actor else None,
            )
        )

    _record_audit(
        session,
        actor,
        module="inventory",
        action="ADD_PRODUCT",
        detail=f"เพิ่มสินค้าใหม่ {prod.sku} ({prod.stock_packs} แพ็ค • Lot {lot_no})",
        severity=AuditSeverity.SUCCESS,
        target_table="products",
        target_id=str(prod.id),
    )
    session.commit()
    session.refresh(prod)
    return {"ok": True, "product": _serialize_product_ui(prod, cat.name, lot)}


@app.put("/api/v1/products/{product_id}", tags=["Inventory"])
def update_product(
    product_id: str,
    payload: ProductSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    pid = _parse_id(product_id, "product")
    prod = session.get(Product, pid)
    if not prod:
        raise HTTPException(status_code=404, detail="ไม่พบสินค้า")

    actor = _resolve_actor(session, x_actor_email)
    cat = None
    if payload.category_id:
        cat = session.get(Category, payload.category_id)
    elif payload.category:
        cat = session.exec(select(Category).where(Category.name == payload.category.strip())).first()
    if cat:
        prod.category_id = cat.id

    prod.sku = payload.sku.strip()
    prod.name = payload.name.strip()
    prod.units_per_pack = payload.unitsPerPack
    prod.sub_unit_name = payload.unitName or prod.sub_unit_name
    prod.reorder_point_packs = payload.reorderPacks
    prod.cost_per_pack = payload.costPerPack
    prod.price_per_pack = payload.pricePerPack
    session.add(prod)

    latest_lot = session.exec(
        select(ProductLot).where(ProductLot.product_id == prod.id).order_by(desc(ProductLot.received_date), desc(ProductLot.id))
    ).first()
    if payload.lot and latest_lot and latest_lot.lot_number != payload.lot.strip():
        existing_lot = session.exec(
            select(ProductLot).where(ProductLot.product_id == prod.id, ProductLot.lot_number == payload.lot.strip())
        ).first()
        if not existing_lot:
            latest_lot.lot_number = payload.lot.strip()
            session.add(latest_lot)

    _record_audit(
        session,
        actor,
        module="inventory",
        action="UPDATE_PRODUCT",
        detail=f"แก้ไขสินค้า {prod.sku} ({prod.name})",
        severity=AuditSeverity.INFO,
        target_table="products",
        target_id=str(prod.id),
    )
    session.commit()
    session.refresh(prod)
    cat_obj = session.get(Category, prod.category_id)
    return {"ok": True, "product": _serialize_product_ui(prod, cat_obj.name if cat_obj else "-", latest_lot)}


@app.post("/api/v1/products/{product_id}/adjust-stock", tags=["Inventory"])
def adjust_stock(
    product_id: str,
    payload: AdjustStockRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    pid = _parse_id(product_id, "product")
    prod = session.get(Product, pid)
    if not prod:
        raise HTTPException(status_code=404, detail="ไม่พบสินค้า")

    actor = _resolve_actor(session, x_actor_email)
    before_qty = prod.stock_packs
    next_qty = before_qty + payload.deltaPacks
    if next_qty < 0:
        raise HTTPException(status_code=400, detail="จำนวนสต็อกคงเหลือไม่สามารถติดลบได้")

    lot_no = (payload.lot or "").strip()
    lot: Optional[ProductLot] = None
    if lot_no:
        lot = session.exec(
            select(ProductLot).where(ProductLot.product_id == prod.id, ProductLot.lot_number == lot_no)
        ).first()
        if lot is None and payload.deltaPacks > 0:
            lot = ProductLot(
                product_id=prod.id,
                lot_number=lot_no,
                received_packs=payload.deltaPacks,
                remaining_packs=payload.deltaPacks,
                cost_per_pack=prod.cost_per_pack,
                received_date=date.today(),
                note=payload.note or "รับสินค้าเข้าคลัง",
                received_by=actor.id if actor else None,
            )
            session.add(lot)
            session.flush()
        elif lot is not None:
            if payload.deltaPacks > 0:
                lot.received_packs += payload.deltaPacks
                lot.remaining_packs += payload.deltaPacks
            else:
                lot.remaining_packs = max(0, lot.remaining_packs + payload.deltaPacks)
            session.add(lot)
    else:
        lot = session.exec(
            select(ProductLot).where(ProductLot.product_id == prod.id).order_by(desc(ProductLot.received_date), desc(ProductLot.id))
        ).first()
        if lot:
            if payload.deltaPacks > 0:
                lot.received_packs += payload.deltaPacks
                lot.remaining_packs += payload.deltaPacks
            else:
                lot.remaining_packs = max(0, lot.remaining_packs + payload.deltaPacks)
            session.add(lot)

    prod.stock_packs = next_qty
    session.add(prod)

    is_in = payload.deltaPacks >= 0
    ref_no = f"{'GR' if is_in else 'ADJ'}-{date.today().strftime('%Y%m%d')}-{prod.id:03d}"
    session.add(
        StockLog(
            product_id=prod.id,
            product_lot_id=lot.id if lot else None,
            movement_type=StockMovementType.IN if is_in else StockMovementType.ADJUST,
            qty_packs=payload.deltaPacks,
            before_packs=before_qty,
            after_packs=next_qty,
            reference_type=StockReferenceType.GOODS_RECEIPT if is_in else StockReferenceType.ADJUSTMENT,
            reference_no=ref_no,
            note=payload.note or ("รับสินค้าเข้าคลัง" if is_in else "ปรับปรุงสต็อกออก"),
            created_by=actor.id if actor else None,
        )
    )
    _record_audit(
        session,
        actor,
        module="inventory",
        action="RECEIVE_STOCK" if is_in else "ADJUST_STOCK",
        detail=f"{'รับเข้า' if is_in else 'ปรับลด'} {prod.sku} ({'+' if is_in else ''}{payload.deltaPacks} แพ็ค) • Lot {lot.lot_number if lot else '-'}",
        severity=AuditSeverity.SUCCESS if is_in else AuditSeverity.INFO,
        target_table="products",
        target_id=str(prod.id),
    )
    session.commit()
    session.refresh(prod)
    cat_obj = session.get(Category, prod.category_id)
    return {"ok": True, "product": _serialize_product_ui(prod, cat_obj.name if cat_obj else "-", lot)}


@app.get("/api/v1/stock-logs", tags=["Inventory"])
def list_stock_logs(limit: int = Query(default=50, ge=1, le=500), session: Session = Depends(get_session)):
    return session.exec(select(StockLog).order_by(desc(StockLog.created_at), desc(StockLog.id)).limit(limit)).all()


# ============================================================================
# 4. CUSTOMERS & CONTACTS
# ============================================================================


@app.get("/api/v1/customers", tags=["Customers"])
def list_customers(search: Optional[str] = Query(default=None), session: Session = Depends(get_session)):
    q = (search or "").strip().lower()
    rows = session.exec(select(Customer).order_by(Customer.id)).all()
    if q:
        rows = [
            c
            for c in rows
            if q in c.code.lower()
            or q in c.company_name.lower()
            or q in c.contact_name.lower()
            or (c.tax_id and q in c.tax_id.lower())
        ]
    return [_serialize_customer_ui(c) for c in rows]


@app.post("/api/v1/customers", tags=["Customers"], status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    existing_count = len(session.exec(select(Customer)).all())
    code = (payload.code or f"CUS-{existing_count + 1:03d}").strip()
    if session.exec(select(Customer).where(Customer.code == code)).first():
        code = f"CUS-{int(datetime.now().timestamp()) % 100000:05d}"

    ctype = (
        CustomerType.INDIVIDUAL
        if payload.type in ("บุคคลธรรมดา", "individual")
        else CustomerType.CORPORATE
    )
    cust = Customer(
        code=code,
        customer_type=ctype,
        company_name=payload.company.strip(),
        tax_id=payload.taxId,
        branch_name=payload.branch or "สำนักงานใหญ่",
        address=payload.address.strip(),
        contact_name=payload.contactName.strip(),
        contact_position=payload.position,
        phone=payload.phone,
        mobile=payload.mobile,
        email=payload.email,
        line_id=payload.lineId,
        credit_days=payload.creditDays,
        is_active=payload.status != "Inactive",
    )
    session.add(cust)
    session.flush()
    _record_audit(
        session,
        actor,
        module="billing",
        action="ADD_CUSTOMER",
        detail=f"เพิ่มลูกค้าใหม่ {cust.company_name} ({cust.code})",
        severity=AuditSeverity.SUCCESS,
        target_table="customers",
        target_id=str(cust.id),
    )
    session.commit()
    session.refresh(cust)
    return {"ok": True, "customer": _serialize_customer_ui(cust)}


@app.put("/api/v1/customers/{customer_id}", tags=["Customers"])
def update_customer(
    customer_id: str,
    payload: CustomerSaveRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    cid = _parse_id(customer_id, "customer")
    cust = session.get(Customer, cid)
    if not cust:
        raise HTTPException(status_code=404, detail="ไม่พบข้อมูลลูกค้า")

    actor = _resolve_actor(session, x_actor_email)
    cust.customer_type = (
        CustomerType.INDIVIDUAL
        if payload.type in ("บุคคลธรรมดา", "individual")
        else CustomerType.CORPORATE
    )
    cust.company_name = payload.company.strip()
    cust.tax_id = payload.taxId
    cust.branch_name = payload.branch or "สำนักงานใหญ่"
    cust.address = payload.address.strip()
    cust.contact_name = payload.contactName.strip()
    cust.contact_position = payload.position
    cust.phone = payload.phone
    cust.mobile = payload.mobile
    cust.email = payload.email
    cust.line_id = payload.lineId
    cust.credit_days = payload.creditDays
    cust.is_active = payload.status != "Inactive"

    session.add(cust)
    _record_audit(
        session,
        actor,
        module="billing",
        action="UPDATE_CUSTOMER",
        detail=f"แก้ไขข้อมูลลูกค้า {cust.company_name}",
        severity=AuditSeverity.INFO,
        target_table="customers",
        target_id=str(cust.id),
    )
    session.commit()
    session.refresh(cust)
    return {"ok": True, "customer": _serialize_customer_ui(cust)}


# ============================================================================
# 5. DOCUMENTS & BILLING (QT / DO / IV WITH VAT 7% + FIFO PACK DEDUCTION)
# ============================================================================


@app.get("/api/v1/documents", tags=["Billing & Documents"])
def list_documents(session: Session = Depends(get_session)):
    return _build_unified_bills(session)


@app.patch("/api/v1/documents/{doc_id}/status", tags=["Billing & Documents"])
def update_document_status(
    doc_id: str,
    payload: DocumentStatusUpdateRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    """Update status of a Quotation (QT), Delivery Order (DO), or Invoice (IV) in MySQL."""
    actor = _resolve_actor(session, x_actor_email)
    key = doc_id.strip()
    code_val = payload.status_code.strip().lower()

    # 1. Try Quotation (QT-1 or QT-YYYYMM-XXX)
    qt = session.exec(select(Quotation).where(Quotation.doc_no == key)).first()
    if qt is None and key.upper().startswith("QT-"):
        parts = key.split("-")
        if len(parts) == 2 and parts[1].isdigit():
            qt = session.get(Quotation, int(parts[1]))
    if qt is not None:
        try:
            new_st = QuotationStatus(code_val)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"สถานะใบเสนอราคาไม่ถูกต้อง: {code_val}")
        qt.status = new_st
        if payload.note is not None:
            qt.note = payload.note.strip() or qt.note
        session.add(qt)
        _record_audit(
            session,
            actor,
            module="document",
            action="UPDATE_DOC_STATUS",
            detail=f"อัปเดตสถานะใบเสนอราคา {qt.doc_no} เป็น {new_st.value}",
            severity=AuditSeverity.INFO,
            target_table="quotations",
            target_id=qt.doc_no,
        )
        session.commit()
        return {"ok": True, "docNo": qt.doc_no, "statusCode": new_st.value}

    # 2. Try Delivery Order (DO-1 or DO-YYYYMM-XXX)
    do = session.exec(select(DeliveryOrder).where(DeliveryOrder.doc_no == key)).first()
    if do is None and key.upper().startswith("DO-"):
        parts = key.split("-")
        if len(parts) == 2 and parts[1].isdigit():
            do = session.get(DeliveryOrder, int(parts[1]))
    if do is not None:
        try:
            new_st = DeliveryOrderStatus(code_val)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"สถานะใบส่งสินค้าไม่ถูกต้อง: {code_val}")
        do.status = new_st
        if payload.note is not None:
            do.note = payload.note.strip() or do.note
        session.add(do)
        _record_audit(
            session,
            actor,
            module="document",
            action="UPDATE_DOC_STATUS",
            detail=f"อัปเดตสถานะใบส่งสินค้า {do.doc_no} เป็น {new_st.value}",
            severity=AuditSeverity.INFO,
            target_table="delivery_orders",
            target_id=do.doc_no,
        )
        session.commit()
        return {"ok": True, "docNo": do.doc_no, "statusCode": new_st.value}

    # 3. Try Invoice (IV-1 or IV-YYYYMM-XXX)
    inv = session.exec(select(Invoice).where(Invoice.doc_no == key)).first()
    if inv is None and key.upper().startswith(("IV-", "INV-")):
        parts = key.split("-")
        if len(parts) == 2 and parts[1].isdigit():
            inv = session.get(Invoice, int(parts[1]))
    if inv is not None:
        try:
            new_st = PaymentStatus(code_val)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"สถานะใบแจ้งหนี้/ใบกำกับภาษีไม่ถูกต้อง: {code_val}")
        inv.payment_status = new_st
        if new_st == PaymentStatus.PAID and inv.paid_at is None:
            inv.paid_at = datetime.now()
        if payload.note is not None:
            inv.note = payload.note.strip() or inv.note
        session.add(inv)
        _record_audit(
            session,
            actor,
            module="billing",
            action="UPDATE_DOC_STATUS",
            detail=f"อัปเดตสถานะเอกสาร {inv.doc_no} เป็น {new_st.value}",
            severity=AuditSeverity.INFO,
            target_table="invoices",
            target_id=inv.doc_no,
        )
        session.commit()
        return {"ok": True, "docNo": inv.doc_no, "statusCode": new_st.value}

    raise HTTPException(status_code=404, detail=f"ไม่พบเอกสาร: {doc_id}")


def _deduct_fifo_stock(
    session: Session,
    prod: Product,
    qty_packs: int,
    ref_type: StockReferenceType,
    ref_no: str,
    actor: Optional[User],
    note: str,
) -> Optional[int]:
    """Deduct pack stock from product & FIFO ProductLot rows, writing a StockLog entry."""
    if prod.stock_packs < qty_packs:
        raise HTTPException(
            status_code=422,
            detail=f"สต็อกไม่เพียงพอ: {prod.name} (คงเหลือ {prod.stock_packs} แพ็ค แต่ต้องการ {qty_packs} แพ็ค)",
        )

    before_qty = prod.stock_packs
    prod.stock_packs -= qty_packs
    session.add(prod)

    fifo_lots = session.exec(
        select(ProductLot)
        .where(ProductLot.product_id == prod.id, ProductLot.remaining_packs > 0)
        .order_by(ProductLot.received_date, ProductLot.id)
    ).all()

    primary_lot_id: Optional[int] = fifo_lots[0].id if fifo_lots else None
    remaining_to_deduct = qty_packs
    for lot in fifo_lots:
        if remaining_to_deduct <= 0:
            break
        take = min(lot.remaining_packs, remaining_to_deduct)
        lot.remaining_packs -= take
        remaining_to_deduct -= take
        session.add(lot)

    session.add(
        StockLog(
            product_id=prod.id,
            product_lot_id=primary_lot_id,
            movement_type=StockMovementType.OUT,
            qty_packs=-qty_packs,
            before_packs=before_qty,
            after_packs=prod.stock_packs,
            reference_type=ref_type,
            reference_no=ref_no,
            note=note,
            created_by=actor.id if actor else None,
        )
    )
    return primary_lot_id


@app.post("/api/v1/documents", tags=["Billing & Documents"], status_code=status.HTTP_201_CREATED)
def create_document(
    payload: DocumentCreateRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ")

    actor = _resolve_actor(session, x_actor_email)
    cid = _parse_id(payload.customerId, "customer")
    customer = session.get(Customer, cid)
    if not customer:
        raise HTTPException(status_code=404, detail="ไม่พบข้อมูลลูกค้า")

    doc_type_key = payload.docType.strip().upper()
    issue_dt = payload.date or date.today()
    due_dt = payload.dueDate or (issue_dt + timedelta(days=customer.credit_days or 15))
    vat_mode = _parse_vat_mode(payload.vatType)
    vat_rate = Decimal("0.00") if vat_mode == VatMode.NONE else Decimal("7.00")

    resolved_items: List[tuple[Product, DocumentItemInput, Decimal, Decimal]] = []
    subtotal = Decimal("0.00")
    discount_total = Decimal("0.00")

    for line in payload.items:
        pid = _parse_id(line.productId, "product")
        prod = session.get(Product, pid)
        if not prod:
            raise HTTPException(status_code=404, detail=f"ไม่พบสินค้า ID: {line.productId}")
        unit_price = line.pricePerPack if line.pricePerPack is not None else prod.price_per_pack
        gross = unit_price * line.qtyPacks
        disc = max(Decimal("0.00"), line.discount)
        line_total = max(Decimal("0.00"), gross - disc)
        subtotal += gross
        discount_total += disc
        resolved_items.append((prod, line, unit_price, line_total))

    before_vat, vat_amount, grand_total = calculate_vat(subtotal - discount_total, vat_mode, vat_rate)

    if doc_type_key in ("QUOTATION", "QT"):
        doc_no = generate_next_doc_no(session, DocumentType.QT, issue_dt)
        doc = Quotation(
            doc_no=doc_no,
            customer_id=customer.id,
            issue_date=issue_dt,
            valid_until=due_dt,
            vat_mode=vat_mode,
            vat_rate=vat_rate,
            subtotal=subtotal,
            discount_amount=discount_total,
            before_vat_amount=before_vat,
            vat_amount=vat_amount,
            grand_total=grand_total,
            status=QuotationStatus.SENT,
            note=payload.note,
            created_by=actor.id if actor else None,
            items=[
                QuotationItem(
                    line_no=idx,
                    product_id=prod.id,
                    sku_snapshot=prod.sku,
                    product_name_snapshot=prod.name,
                    pack_unit=prod.pack_unit,
                    units_per_pack=prod.units_per_pack,
                    sub_unit_name=prod.sub_unit_name,
                    qty_packs=line.qtyPacks,
                    price_per_pack=unit_price,
                    discount_amount=line.discount,
                    line_total=line_total,
                )
                for idx, (prod, line, unit_price, line_total) in enumerate(resolved_items, start=1)
            ],
        )
        session.add(doc)
        _record_audit(
            session,
            actor,
            module="document",
            action="CREATE_QUOTATION",
            detail=f"ออกใบเสนอราคา {doc_no} ลูกค้า {customer.company_name} ยอด ฿{grand_total:,.2f}",
            severity=AuditSeverity.SUCCESS,
            target_table="quotations",
            target_id=doc_no,
        )
        session.commit()
        return {"ok": True, "docNo": doc_no, "docType": "QUOTATION", "grandTotal": float(grand_total)}

    if doc_type_key in ("DELIVERY_NOTE", "DO"):
        ref_key = (payload.refDocNo or "").strip()
        ref_qt: Optional[Quotation] = None
        ref_inv: Optional[Invoice] = None
        if ref_key:
            ref_qt = session.exec(select(Quotation).where(Quotation.doc_no == ref_key)).first()
            if ref_qt is None:
                ref_inv = session.exec(select(Invoice).where(Invoice.doc_no == ref_key)).first()

        # Prevent double stock deduction if creating DO from an Invoice that already deducted stock
        if payload.deductStock is None:
            should_deduct = False if (ref_inv is not None and ref_inv.stock_deducted) else True
        else:
            should_deduct = payload.deductStock

        allow_partial = bool(payload.allowPartialDelivery)
        doc_no = generate_next_doc_no(session, DocumentType.DO, issue_dt)
        do_items: List[DeliveryOrderItem] = []
        round1_parts: List[str] = []
        pending_parts: List[str] = []

        for idx, (prod, line, unit_price, line_total) in enumerate(resolved_items, start=1):
            lot_id = None
            delivered_now = line.qtyPacks
            if should_deduct:
                if allow_partial:
                    delivered_now = min(line.qtyPacks, max(0, prod.stock_packs))
                    if delivered_now > 0:
                        lot_id = _deduct_fifo_stock(
                            session,
                            prod,
                            delivered_now,
                            StockReferenceType.DELIVERY_ORDER,
                            doc_no,
                            actor,
                            f"ตัดสต็อกรอบที่ 1 ตามใบส่งสินค้า {doc_no} (สั่ง {line.qtyPacks} ส่งรอบนี้ {delivered_now} แพ็ค)",
                        )
                else:
                    lot_id = _deduct_fifo_stock(
                        session,
                        prod,
                        line.qtyPacks,
                        StockReferenceType.DELIVERY_ORDER,
                        doc_no,
                        actor,
                        f"ตัดสต็อกอัตโนมัติตามใบส่งสินค้า {doc_no}",
                    )
                    delivered_now = line.qtyPacks

            pending_now = max(0, line.qtyPacks - delivered_now)
            if delivered_now > 0:
                round1_parts.append(f"{prod.name} x {delivered_now} แพ็ค")
            if pending_now > 0:
                pending_parts.append(f"{prod.name} ค้าง {pending_now} แพ็ค")

            do_items.append(
                DeliveryOrderItem(
                    line_no=idx,
                    product_id=prod.id,
                    product_lot_id=lot_id,
                    sku_snapshot=prod.sku,
                    product_name_snapshot=prod.name,
                    pack_unit=prod.pack_unit,
                    units_per_pack=prod.units_per_pack,
                    sub_unit_name=prod.sub_unit_name,
                    qty_packs=line.qtyPacks,
                    delivered_packs=delivered_now,
                    price_per_pack=unit_price,
                    discount_amount=line.discount,
                    line_total=line_total,
                )
            )

        total_ordered = sum(it.qty_packs for it in do_items)
        total_delivered = sum(it.delivered_packs for it in do_items)
        total_pending = max(0, total_ordered - total_delivered)
        do_status = DeliveryOrderStatus.PARTIAL_DELIVERED if total_pending > 0 else DeliveryOrderStatus.DELIVERED

        do = DeliveryOrder(
            doc_no=doc_no,
            quotation_id=ref_qt.id if ref_qt else (ref_inv.quotation_id if ref_inv else None),
            invoice_id=ref_inv.id if ref_inv else None,
            customer_id=customer.id,
            issue_date=issue_dt,
            delivery_date=due_dt,
            shipping_address=customer.address,
            vat_mode=vat_mode,
            vat_rate=vat_rate,
            subtotal=subtotal,
            discount_amount=discount_total,
            before_vat_amount=before_vat,
            vat_amount=vat_amount,
            grand_total=grand_total,
            stock_deducted=bool((should_deduct and total_delivered > 0) or (ref_inv is not None and ref_inv.stock_deducted)),
            status=do_status,
            note=payload.note,
            created_by=actor.id if actor else None,
            items=do_items,
        )
        session.add(do)
        session.flush()

        # Sync parent Quotation / Invoice linkage
        if ref_qt and ref_qt.status in (QuotationStatus.DRAFT, QuotationStatus.SENT):
            ref_qt.status = QuotationStatus.APPROVED
            session.add(ref_qt)
        if ref_inv and ref_inv.delivery_order_id is None:
            ref_inv.delivery_order_id = do.id
            session.add(ref_inv)

        summary_txt = ", ".join(round1_parts) if round1_parts else "ยังไม่สามารถจัดส่งในรอบที่ 1 (สต็อกคลัง 0 แพ็ค)"
        if pending_parts:
            summary_txt += f" | ค้างส่ง: {', '.join(pending_parts)}"

        ref_note_suffix = f" (อ้างอิง {ref_key})" if ref_key else ""
        session.add(
            DeliveryOrderShipment(
                delivery_order_id=do.id,
                round_no=1,
                shipped_date=issue_dt,
                total_packs=total_delivered,
                items_summary=summary_txt,
                note=(
                    f"จัดส่งรอบที่ 1 (ทยอยส่ง {total_delivered}/{total_ordered} แพ็ค • ค้างส่ง {total_pending} แพ็ค){ref_note_suffix}"
                    if total_pending > 0
                    else f"จัดส่งครบตามจำนวนสั่งซื้อในรอบที่ 1{ref_note_suffix}"
                ),
                created_by=actor.id if actor else None,
            )
        )

        _record_audit(
            session,
            actor,
            module="document",
            action="CREATE_DELIVERY_NOTE",
            detail=(
                f"ออกใบส่งสินค้า {doc_no}{ref_note_suffix} (ส่งยังไม่ครบ: ส่งรอบแรก {total_delivered}/{total_ordered} แพ็ค • ค้างส่ง {total_pending} แพ็ค)"
                if total_pending > 0
                else f"ออกใบส่งสินค้า {doc_no}{ref_note_suffix} ลูกค้า {customer.company_name} ยอด ฿{grand_total:,.2f}"
            ),
            severity=AuditSeverity.WARNING if total_pending > 0 else AuditSeverity.SUCCESS,
            target_table="delivery_orders",
            target_id=doc_no,
        )
        session.commit()
        return {
            "ok": True,
            "docNo": doc_no,
            "docType": "DELIVERY_NOTE",
            "refDocNo": ref_key or None,
            "stockDeducted": bool(do.stock_deducted),
            "statusCode": do_status.value,
            "grandTotal": float(grand_total),
            "totalOrderedPacks": total_ordered,
            "totalDeliveredPacks": total_delivered,
            "totalPendingPacks": total_pending,
        }

    # Default: TAX_INVOICE / INVOICE / IV
    ref_key = (payload.refDocNo or "").strip()
    ref_do: Optional[DeliveryOrder] = None
    ref_qt: Optional[Quotation] = None
    if ref_key:
        ref_do = session.exec(select(DeliveryOrder).where(DeliveryOrder.doc_no == ref_key)).first()
        if ref_do is not None and ref_do.quotation_id:
            ref_qt = session.get(Quotation, ref_do.quotation_id)
        if ref_do is None:
            ref_qt = session.exec(select(Quotation).where(Quotation.doc_no == ref_key)).first()

    # Prevent double stock deduction if invoicing from a DO that already deducted stock
    if payload.deductStock is None:
        should_deduct = False if (ref_do is not None and ref_do.stock_deducted) else True
    else:
        should_deduct = payload.deductStock

    inv_kind = InvoiceKind.COMMERCIAL_INVOICE if doc_type_key == "INVOICE" else InvoiceKind.TAX_INVOICE_RECEIPT
    pay_status = PaymentStatus.UNPAID if inv_kind == InvoiceKind.COMMERCIAL_INVOICE else PaymentStatus.PAID
    doc_no = generate_next_doc_no(session, DocumentType.IV, issue_dt)

    inv_items: List[InvoiceItem] = []
    for idx, (prod, line, unit_price, line_total) in enumerate(resolved_items, start=1):
        lot_id = None
        if should_deduct:
            lot_id = _deduct_fifo_stock(
                session,
                prod,
                line.qtyPacks,
                StockReferenceType.INVOICE,
                doc_no,
                actor,
                f"ตัดสต็อกอัตโนมัติตามเอกสาร {doc_no}",
            )
        inv_items.append(
            InvoiceItem(
                line_no=idx,
                product_id=prod.id,
                product_lot_id=lot_id,
                sku_snapshot=prod.sku,
                product_name_snapshot=prod.name,
                pack_unit=prod.pack_unit,
                units_per_pack=prod.units_per_pack,
                sub_unit_name=prod.sub_unit_name,
                qty_packs=line.qtyPacks,
                price_per_pack=unit_price,
                discount_amount=line.discount,
                line_total=line_total,
            )
        )

    inv = Invoice(
        doc_no=doc_no,
        invoice_kind=inv_kind,
        quotation_id=ref_qt.id if ref_qt else None,
        delivery_order_id=ref_do.id if ref_do else None,
        customer_id=customer.id,
        issue_date=issue_dt,
        due_date=due_dt,
        vat_mode=vat_mode,
        vat_rate=vat_rate,
        subtotal=subtotal,
        discount_amount=discount_total,
        before_vat_amount=before_vat,
        vat_amount=vat_amount,
        grand_total=grand_total,
        stock_deducted=bool(should_deduct or (ref_do is not None and ref_do.stock_deducted)),
        payment_status=pay_status,
        paid_at=datetime.now() if pay_status == PaymentStatus.PAID else None,
        note=payload.note,
        created_by=actor.id if actor else None,
        items=inv_items,
    )
    session.add(inv)
    session.flush()

    # Auto-link & advance status of parent Quotation / DeliveryOrder
    if ref_qt and ref_qt.status not in (QuotationStatus.REJECTED, QuotationStatus.EXPIRED):
        ref_qt.status = QuotationStatus.CONVERTED
        session.add(ref_qt)
    if ref_do and ref_do.invoice_id is None:
        ref_do.invoice_id = inv.id
        session.add(ref_do)

    ref_note_suffix = f" (อ้างอิง {ref_key})" if ref_key else ""
    _record_audit(
        session,
        actor,
        module="billing",
        action=f"CREATE_{doc_type_key}",
        detail=f"ออกเอกสาร {doc_no}{ref_note_suffix} ลูกค้า {customer.company_name} ยอด ฿{grand_total:,.2f} (VAT ฿{vat_amount:,.2f})",
        severity=AuditSeverity.SUCCESS,
        target_table="invoices",
        target_id=doc_no,
    )
    session.commit()
    return {
        "ok": True,
        "docNo": doc_no,
        "docType": doc_type_key,
        "refDocNo": ref_key or None,
        "stockDeducted": bool(inv.stock_deducted),
        "grandTotal": float(grand_total),
    }


@app.get("/api/v1/delivery-orders/backorders", tags=["Billing & Documents"])
def list_backorder_delivery_orders(session: Session = Depends(get_session)):
    """Return all Delivery Orders that still have pending (undelivered) backorder items."""
    bills = _build_unified_bills(session)
    return [
        b
        for b in bills
        if b.get("docType") == "DELIVERY_NOTE"
        and (b.get("statusCode") == DeliveryOrderStatus.PARTIAL_DELIVERED.value or (b.get("totalPendingPacks") or 0) > 0)
    ]


@app.post("/api/v1/delivery-orders/{doc_id}/deliver-remaining", tags=["Billing & Documents"])
def deliver_remaining_backorder(
    doc_id: str,
    payload: BackorderDeliverRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    """Fulfill remaining backorder packs on an existing Delivery Order (updates same DO + records shipment round)."""
    if not payload.items:
        raise HTTPException(status_code=400, detail="กรุณาระบุรายการสินค้าที่ต้องการจัดส่งเพิ่มอย่างน้อย 1 รายการ")

    actor = _resolve_actor(session, x_actor_email)
    if actor and actor.role not in (UserRole.ADMIN, UserRole.STORE):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="เฉพาะฝ่ายคลังสินค้า (Store) หรือผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถตัดสต็อกจัดส่งยอดค้างส่งได้",
        )

    key = doc_id.strip()
    do = session.exec(select(DeliveryOrder).where(DeliveryOrder.doc_no == key)).first()
    if do is None and key.upper().startswith("DO-"):
        parts = key.split("-")
        if len(parts) == 2 and parts[1].isdigit():
            do = session.get(DeliveryOrder, int(parts[1]))
    if do is None:
        raise HTTPException(status_code=404, detail=f"ไม่พบใบส่งสินค้า: {doc_id}")
    if do.status == DeliveryOrderStatus.CANCELLED:
        raise HTTPException(status_code=400, detail=f"ใบส่งสินค้า {do.doc_no} ถูกยกเลิกแล้ว ไม่สามารถจัดส่งเพิ่มเติมได้")

    do_items = session.exec(
        select(DeliveryOrderItem)
        .where(DeliveryOrderItem.delivery_order_id == do.id)
        .order_by(DeliveryOrderItem.line_no)
    ).all()
    if not do_items:
        raise HTTPException(status_code=400, detail="ไม่พบรายการสินค้าในใบส่งสินค้านี้")

    existing_shipments = session.exec(
        select(DeliveryOrderShipment)
        .where(DeliveryOrderShipment.delivery_order_id == do.id)
        .order_by(DeliveryOrderShipment.round_no)
    ).all()
    next_round = (max((s.round_no for s in existing_shipments), default=0)) + 1

    items_by_pid = {it.product_id: it for it in do_items}
    items_by_sku = {it.sku_snapshot.upper(): it for it in do_items}

    round_packs = 0
    round_parts: List[str] = []

    for req_line in payload.items:
        target_item: Optional[DeliveryOrderItem] = None
        if req_line.productId is not None:
            pid = _parse_id(req_line.productId, "product")
            target_item = items_by_pid.get(pid)
        if target_item is None and req_line.sku:
            target_item = items_by_sku.get(req_line.sku.strip().upper())
        if target_item is None:
            raise HTTPException(
                status_code=404,
                detail=f"ไม่พบรายการสินค้า {req_line.productId or req_line.sku} ในใบส่งสินค้า {do.doc_no}",
            )

        current_pending = max(0, int(target_item.qty_packs) - int(target_item.delivered_packs or 0))
        if current_pending <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"สินค้า {target_item.product_name_snapshot} จัดส่งครบตามจำนวนแล้ว ไม่มียอดค้างส่ง",
            )
        if req_line.deliverPacks > current_pending:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"จำนวนจัดส่งเพิ่มของ {target_item.product_name_snapshot} ({req_line.deliverPacks} แพ็ค) "
                    f"เกินยอดค้างส่งคงเหลือ ({current_pending} แพ็ค)"
                ),
            )

        prod = session.get(Product, target_item.product_id)
        if not prod:
            raise HTTPException(status_code=404, detail=f"ไม่พบสินค้า ID {target_item.product_id} ในคลังสินค้า")

        lot_id = _deduct_fifo_stock(
            session,
            prod,
            req_line.deliverPacks,
            StockReferenceType.DELIVERY_ORDER,
            do.doc_no,
            actor,
            f"จัดส่งยอดค้างส่งรอบที่ {next_round} ตาม {do.doc_no}",
        )
        target_item.delivered_packs = int(target_item.delivered_packs or 0) + req_line.deliverPacks
        if target_item.product_lot_id is None and lot_id is not None:
            target_item.product_lot_id = lot_id
        session.add(target_item)

        round_packs += req_line.deliverPacks
        round_parts.append(f"{target_item.product_name_snapshot} x {req_line.deliverPacks} แพ็ค")

    total_ordered = sum(int(it.qty_packs) for it in do_items)
    total_delivered = sum(int(it.delivered_packs or 0) for it in do_items)
    total_pending = max(0, total_ordered - total_delivered)

    do.stock_deducted = True
    if total_pending == 0:
        do.status = DeliveryOrderStatus.DELIVERED
    else:
        do.status = DeliveryOrderStatus.PARTIAL_DELIVERED
    session.add(do)

    ship_dt = payload.shippedDate or date.today()
    note_txt = (payload.note or "").strip() or (
        f"จัดส่งรอบที่ {next_round} ครบตามจำนวนสั่งซื้อเรียบร้อยแล้ว"
        if total_pending == 0
        else f"จัดส่งยอดค้างส่งรอบที่ {next_round} (ยังค้างส่งอีก {total_pending} แพ็ค)"
    )

    session.add(
        DeliveryOrderShipment(
            delivery_order_id=do.id,
            round_no=next_round,
            shipped_date=ship_dt,
            total_packs=round_packs,
            items_summary=", ".join(round_parts),
            note=note_txt,
            created_by=actor.id if actor else None,
        )
    )

    status_label = "จัดส่งแล้ว • รอใบแจ้งหนี้" if total_pending == 0 else "ส่งยังไม่ครบ (ค้างส่ง)"
    _record_audit(
        session,
        actor,
        module="document",
        action="DELIVER_BACKORDER",
        detail=(
            f"จัดส่งยอดค้างส่งรอบที่ {next_round} สำหรับ {do.doc_no} เพิ่ม {round_packs} แพ็ค "
            f"(ส่งสะสม {total_delivered}/{total_ordered} แพ็ค • ค้างส่ง {total_pending} แพ็ค)"
        ),
        severity=AuditSeverity.SUCCESS if total_pending == 0 else AuditSeverity.INFO,
        target_table="delivery_orders",
        target_id=do.doc_no,
    )
    session.commit()

    return {
        "ok": True,
        "docNo": do.doc_no,
        "roundNo": next_round,
        "shippedPacks": round_packs,
        "statusCode": do.status.value,
        "status": status_label,
        "totalOrderedPacks": total_ordered,
        "totalDeliveredPacks": total_delivered,
        "totalPendingPacks": total_pending,
    }


# ============================================================================
# 6. REPORTING ENDPOINTS (BACKED BY XAMPP MARIADB VIEWS)
# ============================================================================


def _query_view(session: Session, sql: str) -> List[Dict[str, Any]]:
    rows = session.exec(text(sql)).mappings().all()
    result: List[Dict[str, Any]] = []
    for row in rows:
        item = {}
        for k, v in dict(row).items():
            item[k] = float(v) if isinstance(v, Decimal) else v
        result.append(item)
    return result


@app.get("/api/v1/reports/low-stock", tags=["Reports"])
def report_low_stock(session: Session = Depends(get_session)):
    return _query_view(session, "SELECT * FROM `v_low_stock_products` ORDER BY deficit_packs DESC")


@app.get("/api/v1/reports/monthly-sales-yoy", tags=["Reports"])
def report_monthly_sales_yoy(session: Session = Depends(get_session)):
    return _query_view(
        session,
        "SELECT * FROM `v_monthly_product_sales_yoy` ORDER BY sales_year DESC, sales_month DESC, gross_sales_amount DESC",
    )


@app.get("/api/v1/reports/monthly-vat", tags=["Reports"])
def report_monthly_vat(session: Session = Depends(get_session)):
    return _query_view(
        session,
        "SELECT * FROM `v_monthly_vat_summary` ORDER BY tax_year DESC, tax_month DESC",
    )


@app.get("/api/v1/reports/monthly-stock", tags=["Reports"])
def report_monthly_stock(session: Session = Depends(get_session)):
    return _query_view(
        session,
        "SELECT * FROM `v_monthly_stock_summary` ORDER BY stock_year_month DESC, product_id ASC",
    )


# ============================================================================
# 7. ADMIN AUDIT LOGS & BACKUPS
# ============================================================================


@app.get("/api/v1/audit-logs", tags=["Admin & Users"])
def list_audit_logs(
    module: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    session: Session = Depends(get_session),
):
    stmt = select(AuditLog).order_by(desc(AuditLog.created_at), desc(AuditLog.id)).limit(limit)
    if module:
        stmt = stmt.where(AuditLog.module == module.lower())
    return session.exec(stmt).all()


@app.post("/api/v1/audit-logs", tags=["Admin & Users"], status_code=status.HTTP_201_CREATED)
def create_audit_log(
    payload: AuditLogCreateRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    sev_map = {
        "info": AuditSeverity.INFO,
        "success": AuditSeverity.SUCCESS,
        "warning": AuditSeverity.WARNING,
        "error": AuditSeverity.ERROR,
    }
    log = _record_audit(
        session,
        actor,
        module=payload.module,
        action=payload.action,
        detail=payload.detail,
        severity=sev_map.get(payload.level.lower(), AuditSeverity.INFO),
    )
    session.commit()
    session.refresh(log)
    return {"ok": True, "id": log.id}


@app.get("/api/v1/backups", tags=["Admin & Users"])
def list_backups(session: Session = Depends(get_session)):
    return session.exec(select(SystemBackup).order_by(desc(SystemBackup.created_at), desc(SystemBackup.id))).all()


@app.post("/api/v1/backups", tags=["Admin & Users"], status_code=status.HTTP_201_CREATED)
def create_backup_record(
    payload: BackupCreateRequest,
    x_actor_email: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    actor = _resolve_actor(session, x_actor_email)
    filename = payload.filename or f"msb-backup-{datetime.now().strftime('%Y%m%d-%H%M')}.json"
    record = SystemBackup(
        filename=filename,
        file_size_kb=payload.sizeKb or Decimal("48.00"),
        backup_type=BackupType.MANUAL,
        note=payload.note or "สำรองข้อมูลระบบผ่าน Admin Console",
        created_by=actor.id if actor else None,
    )
    session.add(record)
    session.flush()
    _record_audit(
        session,
        actor,
        module="auth",
        action="SYSTEM_BACKUP",
        detail=f"สร้างประวัติการสำรองข้อมูล {filename} ({record.file_size_kb} KB)",
        severity=AuditSeverity.SUCCESS,
        target_table="system_backups",
        target_id=str(record.id),
    )
    session.commit()
    session.refresh(record)
    return {"ok": True, "id": record.id, "filename": record.filename}


# ============================================================================
# 8. SERVE FRONTEND WEB UI (frontend/, fallback to mockup/) AT ROOT
# ============================================================================

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"
STATIC_WEB_DIR = FRONTEND_DIR if (FRONTEND_DIR / "login.html").is_file() else PROJECT_ROOT / "mockup"


@app.get("/", include_in_schema=False)
def root_redirect():
    return RedirectResponse(url="/login.html")


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    logo_path = STATIC_WEB_DIR / "msb_logo.jpg"
    if logo_path.is_file():
        return FileResponse(str(logo_path), media_type="image/jpeg")
    raise HTTPException(status_code=404, detail="Favicon not found")


if STATIC_WEB_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(STATIC_WEB_DIR), html=True), name="msb_web")
