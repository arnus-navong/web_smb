"""
Mungkang Stock Billing (MSB) — SQLModel ORM Models & FastAPI Schemas
บริษัท เจริญทรัพย์มั่งคั่ง จำกัด (ธุรกิจขายเครื่องเขียน • หน่วยนับและตัดสต็อกเป็น 'แพ็ค')

ครอบคลุม 5 โมดูลหลักและ 4 บทบาทผู้ใช้งาน (admin, sale_marketing, store, accounting):
1. Auth, RBAC Users, Audit Logs & System Backups (users, audit_logs, system_backups)
2. Inventory & Pack/Lot Stock Control (categories, products, product_lots, stock_logs)
3. Customer & Contact Directory (customers)
4. Documents & Billing (document_sequences, quotations/quotation_items,
   delivery_orders/delivery_order_items, invoices/invoice_items)
5. API Schemas (Create / Public / Update) + VAT 7% & Document Number Helpers
"""

import enum
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.mysql import BIGINT as MYSQL_BIGINT
from sqlmodel import Field, Relationship, SQLModel, Session, select

# Use BIGINT UNSIGNED on MySQL, Integer on SQLite (for local unit testing)
IDType = MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite")


def _enum_col(enum_cls: type[enum.Enum], name: str) -> SAEnum:
    """Create a MySQL-compatible ENUM storing exact string values."""
    return SAEnum(
        enum_cls,
        name=name,
        values_callable=lambda cls: [member.value for member in cls],
        native_enum=True,
        validate_strings=True,
    )


# ============================================================================
# ENUMS & 4-ROLE RBAC PERMISSION DEFINITIONS
# ============================================================================


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    SALE_MARKETING = "sale_marketing"
    STORE = "store"
    ACCOUNTING = "accounting"


class AuditSeverity(str, enum.Enum):
    INFO = "info"
    SUCCESS = "success"
    WARNING = "warning"
    ERROR = "error"


class BackupType(str, enum.Enum):
    MANUAL = "manual"
    AUTO_DAILY = "auto_daily"


class StockMovementType(str, enum.Enum):
    IN = "IN"
    OUT = "OUT"
    ADJUST = "ADJUST"


class StockReferenceType(str, enum.Enum):
    INITIAL = "INITIAL"
    GOODS_RECEIPT = "GOODS_RECEIPT"
    DELIVERY_ORDER = "DELIVERY_ORDER"
    INVOICE = "INVOICE"
    ADJUSTMENT = "ADJUSTMENT"


class CustomerType(str, enum.Enum):
    CORPORATE = "corporate"
    INDIVIDUAL = "individual"


class DocumentType(str, enum.Enum):
    QT = "QT"  # ใบเสนอราคา
    DO = "DO"  # ใบส่งสินค้า
    IV = "IV"  # ใบเสร็จ / ใบกำกับภาษี / ใบแจ้งหนี้


class VatMode(str, enum.Enum):
    EXCLUDE = "exclude"  # VAT นอก (+7%)
    INCLUDE = "include"  # VAT ใน (รวม 7% แล้ว ถอดฐานด้วย / 1.07)
    NONE = "none"        # ไม่มี VAT (0%)


class QuotationStatus(str, enum.Enum):
    DRAFT = "draft"
    SENT = "sent"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"
    CONVERTED = "converted"


class DeliveryOrderStatus(str, enum.Enum):
    DRAFT = "draft"
    PREPARING = "preparing"
    SHIPPED = "shipped"
    PARTIAL_DELIVERED = "partial_delivered"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"


class InvoiceKind(str, enum.Enum):
    TAX_INVOICE_RECEIPT = "tax_invoice_receipt"
    COMMERCIAL_INVOICE = "commercial_invoice"


class PaymentStatus(str, enum.Enum):
    UNPAID = "unpaid"
    PARTIAL = "partial"
    PAID = "paid"
    VOID = "void"


# RBAC matrix aligned with business requirements for FastAPI dependencies
ROLE_PERMISSIONS: Dict[UserRole, Set[str]] = {
    UserRole.ADMIN: {
        "system:manage",
        "users:manage",
        "audit:read",
        "backup:manage",
        "stock:read",
        "stock:receive",
        "stock:edit",
        "stock:alert",
        "customer:read",
        "customer:write",
        "quotation:write",
        "delivery_order:write",
        "invoice:write",
        "vat:verify",
        "report:sales",
        "report:stock",
    },
    UserRole.SALE_MARKETING: {
        "stock:read",
        "customer:read",
        "customer:write",
        "quotation:write",
        "report:sales",
        "report:stock",
    },
    UserRole.STORE: {
        "stock:read",
        "stock:receive",
        "stock:edit",
        "stock:alert",
        "customer:read",
        "delivery_order:write",
        "report:stock",
    },
    UserRole.ACCOUNTING: {
        "customer:read",
        "customer:write",
        "invoice:write",
        "vat:verify",
        "report:sales",
        "report:stock",
    },
}


# ============================================================================
# MODULE 1: USERS, AUDIT LOGS & SYSTEM BACKUPS
# ============================================================================


class User(SQLModel, table=True):
    __tablename__ = "users"
    __table_args__ = (
        Index("idx_users_role_active", "role", "is_active"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    username: str = Field(sa_column=Column(String(50), unique=True, nullable=False))
    email: str = Field(sa_column=Column(String(120), unique=True, nullable=False))
    password_hash: str = Field(sa_column=Column(String(255), nullable=False))
    full_name: str = Field(sa_column=Column(String(120), nullable=False))
    role: UserRole = Field(
        default=UserRole.SALE_MARKETING,
        sa_column=Column(_enum_col(UserRole, "user_role_enum"), nullable=False),
    )
    department: Optional[str] = Field(default=None, sa_column=Column(String(100), nullable=True))
    phone: Optional[str] = Field(default=None, sa_column=Column(String(30), nullable=True))
    is_active: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    last_login_at: Optional[datetime] = Field(default=None, sa_column=Column(DateTime, nullable=True))
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    # Relationships
    audit_logs: List["AuditLog"] = Relationship(back_populates="user")
    backups: List["SystemBackup"] = Relationship(back_populates="creator")
    received_lots: List["ProductLot"] = Relationship(back_populates="receiver")
    stock_logs: List["StockLog"] = Relationship(back_populates="creator")
    quotations: List["Quotation"] = Relationship(back_populates="creator")
    delivery_orders: List["DeliveryOrder"] = Relationship(back_populates="creator")
    invoices: List["Invoice"] = Relationship(back_populates="creator")

    def has_permission(self, permission: str) -> bool:
        return permission in ROLE_PERMISSIONS.get(self.role, set())


class UserCreate(SQLModel):
    username: str = Field(min_length=3, max_length=50)
    email: str = Field(max_length=120)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(max_length=120)
    role: UserRole = UserRole.SALE_MARKETING
    department: Optional[str] = None
    phone: Optional[str] = None
    is_active: bool = True


class UserPublic(SQLModel):
    id: int
    username: str
    email: str
    full_name: str
    role: UserRole
    department: Optional[str] = None
    phone: Optional[str] = None
    is_active: bool
    last_login_at: Optional[datetime] = None


class UserUpdate(SQLModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[UserRole] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None


class AuditLog(SQLModel, table=True):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("idx_audit_logs_module_created", "module", "created_at"),
        Index("idx_audit_logs_action", "action"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    user_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    actor_name: str = Field(sa_column=Column(String(120), nullable=False))
    role: Optional[UserRole] = Field(
        default=None, sa_column=Column(_enum_col(UserRole, "audit_role_enum"), nullable=True)
    )
    module: str = Field(sa_column=Column(String(50), nullable=False))
    action: str = Field(sa_column=Column(String(60), nullable=False))
    target_table: Optional[str] = Field(default=None, sa_column=Column(String(60), nullable=True))
    target_id: Optional[str] = Field(default=None, sa_column=Column(String(64), nullable=True))
    detail: str = Field(sa_column=Column(Text, nullable=False))
    ip_address: Optional[str] = Field(default=None, sa_column=Column(String(45), nullable=True))
    severity: AuditSeverity = Field(
        default=AuditSeverity.INFO,
        sa_column=Column(_enum_col(AuditSeverity, "audit_severity_enum"), nullable=False),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )

    user: Optional["User"] = Relationship(back_populates="audit_logs")


class SystemBackup(SQLModel, table=True):
    __tablename__ = "system_backups"
    __table_args__ = (
        Index("idx_system_backups_created_at", "created_at"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    filename: str = Field(sa_column=Column(String(160), nullable=False))
    file_size_kb: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    )
    backup_type: BackupType = Field(
        default=BackupType.MANUAL,
        sa_column=Column(_enum_col(BackupType, "backup_type_enum"), nullable=False),
    )
    note: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )

    creator: Optional["User"] = Relationship(back_populates="backups")


# ============================================================================
# MODULE 2: CATEGORIES, PRODUCTS, PRODUCT LOTS & STOCK LOGS (PACK-BASED)
# ============================================================================


class Category(SQLModel, table=True):
    __tablename__ = "categories"
    __table_args__ = ({"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},)

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    code: str = Field(sa_column=Column(String(30), unique=True, nullable=False))
    name: str = Field(sa_column=Column(String(120), unique=True, nullable=False))
    description: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    is_active: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    products: List["Product"] = Relationship(back_populates="category")


class CategoryPublic(SQLModel):
    id: int
    code: str
    name: str
    description: Optional[str] = None
    is_active: bool


class Product(SQLModel, table=True):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("stock_packs >= 0", name="chk_products_stock_non_negative"),
        CheckConstraint("units_per_pack >= 1", name="chk_products_units_per_pack"),
        Index("idx_products_low_stock", "is_active", "stock_packs", "reorder_point_packs"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    sku: str = Field(sa_column=Column(String(50), unique=True, nullable=False))
    barcode: Optional[str] = Field(default=None, sa_column=Column(String(64), nullable=True))
    name: str = Field(sa_column=Column(String(200), nullable=False))
    category_id: int = Field(
        sa_column=Column(IDType, ForeignKey("categories.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False, index=True)
    )
    pack_unit: str = Field(default="แพ็ค", sa_column=Column(String(30), nullable=False, default="แพ็ค"))
    units_per_pack: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    sub_unit_name: str = Field(default="ชิ้น", sa_column=Column(String(30), nullable=False, default="ชิ้น"))
    stock_packs: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    reorder_point_packs: int = Field(default=10, sa_column=Column(Integer, nullable=False, default=10))
    cost_per_pack: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    price_per_pack: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    is_active: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    category: Optional["Category"] = Relationship(back_populates="products")
    lots: List["ProductLot"] = Relationship(
        back_populates="product", sa_relationship_kwargs={"order_by": "ProductLot.received_date"}
    )
    stock_logs: List["StockLog"] = Relationship(back_populates="product")

    @property
    def is_low_stock(self) -> bool:
        return self.stock_packs <= self.reorder_point_packs

    @property
    def total_sub_units(self) -> int:
        return self.stock_packs * self.units_per_pack


class ProductCreate(SQLModel):
    sku: str = Field(max_length=50)
    barcode: Optional[str] = None
    name: str = Field(max_length=200)
    category_id: int
    pack_unit: str = "แพ็ค"
    units_per_pack: int = Field(default=1, ge=1)
    sub_unit_name: str = "ชิ้น"
    stock_packs: int = Field(default=0, ge=0)
    reorder_point_packs: int = Field(default=10, ge=0)
    cost_per_pack: Decimal = Field(default=Decimal("0.00"), ge=0)
    price_per_pack: Decimal = Field(default=Decimal("0.00"), ge=0)


class ProductPublic(SQLModel):
    id: int
    sku: str
    barcode: Optional[str] = None
    name: str
    category_id: int
    pack_unit: str
    units_per_pack: int
    sub_unit_name: str
    stock_packs: int
    reorder_point_packs: int
    cost_per_pack: Decimal
    price_per_pack: Decimal
    is_active: bool


class ProductUpdate(SQLModel):
    name: Optional[str] = None
    category_id: Optional[int] = None
    units_per_pack: Optional[int] = Field(default=None, ge=1)
    sub_unit_name: Optional[str] = None
    reorder_point_packs: Optional[int] = Field(default=None, ge=0)
    cost_per_pack: Optional[Decimal] = Field(default=None, ge=0)
    price_per_pack: Optional[Decimal] = Field(default=None, ge=0)
    is_active: Optional[bool] = None


class ProductLot(SQLModel, table=True):
    __tablename__ = "product_lots"
    __table_args__ = (
        UniqueConstraint("product_id", "lot_number", name="uq_product_lots_product_lot"),
        CheckConstraint("remaining_packs >= 0", name="chk_product_lots_remaining_non_negative"),
        Index("idx_product_lots_fifo", "product_id", "received_date", "remaining_packs"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    product_id: int = Field(
        sa_column=Column(IDType, ForeignKey("products.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False)
    )
    lot_number: str = Field(sa_column=Column(String(60), nullable=False))
    received_packs: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    remaining_packs: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    cost_per_pack: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    received_date: date = Field(sa_column=Column(Date, nullable=False))
    expiry_date: Optional[date] = Field(default=None, sa_column=Column(Date, nullable=True))
    supplier_name: Optional[str] = Field(default=None, sa_column=Column(String(160), nullable=True))
    note: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    received_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    product: Optional["Product"] = Relationship(back_populates="lots")
    receiver: Optional["User"] = Relationship(back_populates="received_lots")
    stock_logs: List["StockLog"] = Relationship(back_populates="product_lot")


class StockLog(SQLModel, table=True):
    __tablename__ = "stock_logs"
    __table_args__ = (
        Index("idx_stock_logs_product_created", "product_id", "created_at"),
        Index("idx_stock_logs_ref", "reference_type", "reference_no"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    product_id: int = Field(
        sa_column=Column(IDType, ForeignKey("products.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False)
    )
    product_lot_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("product_lots.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    movement_type: StockMovementType = Field(
        sa_column=Column(_enum_col(StockMovementType, "stock_movement_enum"), nullable=False)
    )
    qty_packs: int = Field(sa_column=Column(Integer, nullable=False))
    before_packs: int = Field(sa_column=Column(Integer, nullable=False))
    after_packs: int = Field(sa_column=Column(Integer, nullable=False))
    reference_type: StockReferenceType = Field(
        default=StockReferenceType.ADJUSTMENT,
        sa_column=Column(_enum_col(StockReferenceType, "stock_ref_enum"), nullable=False),
    )
    reference_no: Optional[str] = Field(default=None, sa_column=Column(String(40), nullable=True))
    note: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )

    product: Optional["Product"] = Relationship(back_populates="stock_logs")
    product_lot: Optional["ProductLot"] = Relationship(back_populates="stock_logs")
    creator: Optional["User"] = Relationship(back_populates="stock_logs")


# ============================================================================
# MODULE 3: CUSTOMERS & CONTACTS
# ============================================================================


class Customer(SQLModel, table=True):
    __tablename__ = "customers"
    __table_args__ = (
        Index("idx_customers_tax_id", "tax_id"),
        Index("idx_customers_company_name", "company_name"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    code: str = Field(sa_column=Column(String(30), unique=True, nullable=False))
    customer_type: CustomerType = Field(
        default=CustomerType.CORPORATE,
        sa_column=Column(_enum_col(CustomerType, "customer_type_enum"), nullable=False),
    )
    company_name: str = Field(sa_column=Column(String(200), nullable=False))
    tax_id: Optional[str] = Field(default=None, sa_column=Column(String(13), nullable=True))
    branch_name: str = Field(default="สำนักงานใหญ่", sa_column=Column(String(80), nullable=False, default="สำนักงานใหญ่"))
    address: str = Field(sa_column=Column(Text, nullable=False))
    contact_name: str = Field(sa_column=Column(String(120), nullable=False))
    contact_position: Optional[str] = Field(default=None, sa_column=Column(String(100), nullable=True))
    phone: Optional[str] = Field(default=None, sa_column=Column(String(30), nullable=True))
    mobile: Optional[str] = Field(default=None, sa_column=Column(String(30), nullable=True))
    email: Optional[str] = Field(default=None, sa_column=Column(String(120), nullable=True))
    line_id: Optional[str] = Field(default=None, sa_column=Column(String(80), nullable=True))
    credit_days: int = Field(default=0, sa_column=Column(SmallInteger, nullable=False, default=0))
    is_active: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    quotations: List["Quotation"] = Relationship(back_populates="customer")
    delivery_orders: List["DeliveryOrder"] = Relationship(back_populates="customer")
    invoices: List["Invoice"] = Relationship(back_populates="customer")


class CustomerCreate(SQLModel):
    code: str = Field(max_length=30)
    customer_type: CustomerType = CustomerType.CORPORATE
    company_name: str = Field(max_length=200)
    tax_id: Optional[str] = Field(default=None, max_length=13)
    branch_name: str = "สำนักงานใหญ่"
    address: str
    contact_name: str = Field(max_length=120)
    contact_position: Optional[str] = None
    phone: Optional[str] = None
    mobile: Optional[str] = None
    email: Optional[str] = None
    line_id: Optional[str] = None
    credit_days: int = Field(default=0, ge=0)


class CustomerPublic(CustomerCreate):
    id: int
    is_active: bool


# ============================================================================
# MODULE 4: DOCUMENTS & BILLING (QT, DO, IV) WITH VAT 7% MODES
# ============================================================================


class DocumentSequence(SQLModel, table=True):
    __tablename__ = "document_sequences"
    __table_args__ = (
        UniqueConstraint("doc_type", "year_month", name="uq_doc_seq_type_ym"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    doc_type: DocumentType = Field(sa_column=Column(_enum_col(DocumentType, "doc_type_enum"), nullable=False))
    year_month: str = Field(sa_column=Column(String(6), nullable=False))
    last_seq: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )


class Quotation(SQLModel, table=True):
    __tablename__ = "quotations"
    __table_args__ = (
        Index("idx_quotations_customer_date", "customer_id", "issue_date"),
        Index("idx_quotations_status", "status"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    doc_no: str = Field(sa_column=Column(String(20), unique=True, nullable=False))
    customer_id: int = Field(
        sa_column=Column(IDType, ForeignKey("customers.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False)
    )
    issue_date: date = Field(sa_column=Column(Date, nullable=False))
    valid_until: date = Field(sa_column=Column(Date, nullable=False))
    vat_mode: VatMode = Field(
        default=VatMode.EXCLUDE, sa_column=Column(_enum_col(VatMode, "qt_vat_mode_enum"), nullable=False)
    )
    vat_rate: Decimal = Field(
        default=Decimal("7.00"), sa_column=Column(Numeric(5, 2), nullable=False, default=Decimal("7.00"))
    )
    subtotal: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    before_vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    grand_total: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    status: QuotationStatus = Field(
        default=QuotationStatus.SENT,
        sa_column=Column(_enum_col(QuotationStatus, "quotation_status_enum"), nullable=False),
    )
    note: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    customer: Optional["Customer"] = Relationship(back_populates="quotations")
    creator: Optional["User"] = Relationship(back_populates="quotations")
    items: List["QuotationItem"] = Relationship(
        back_populates="quotation",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "QuotationItem.line_no"},
    )


class QuotationItem(SQLModel, table=True):
    __tablename__ = "quotation_items"
    __table_args__ = (
        CheckConstraint("qty_packs >= 1", name="chk_quotation_items_qty"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    quotation_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("quotations.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False, index=True),
    )
    line_no: int = Field(default=1, sa_column=Column(SmallInteger, nullable=False, default=1))
    product_id: int = Field(
        sa_column=Column(IDType, ForeignKey("products.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False, index=True)
    )
    sku_snapshot: str = Field(sa_column=Column(String(50), nullable=False))
    product_name_snapshot: str = Field(sa_column=Column(String(200), nullable=False))
    pack_unit: str = Field(default="แพ็ค", sa_column=Column(String(30), nullable=False, default="แพ็ค"))
    units_per_pack: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    sub_unit_name: str = Field(default="ชิ้น", sa_column=Column(String(30), nullable=False, default="ชิ้น"))
    qty_packs: int = Field(sa_column=Column(Integer, nullable=False))
    price_per_pack: Decimal = Field(sa_column=Column(Numeric(12, 2), nullable=False))
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    line_total: Decimal = Field(sa_column=Column(Numeric(14, 2), nullable=False))

    quotation: Optional["Quotation"] = Relationship(back_populates="items")
    product: Optional["Product"] = Relationship()


class DeliveryOrder(SQLModel, table=True):
    __tablename__ = "delivery_orders"
    __table_args__ = (
        Index("idx_delivery_orders_customer_date", "customer_id", "issue_date"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    doc_no: str = Field(sa_column=Column(String(20), unique=True, nullable=False))
    quotation_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("quotations.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    invoice_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, nullable=True, index=True),
    )
    customer_id: int = Field(
        sa_column=Column(IDType, ForeignKey("customers.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False)
    )
    issue_date: date = Field(sa_column=Column(Date, nullable=False))
    delivery_date: date = Field(sa_column=Column(Date, nullable=False))
    shipping_address: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    vat_mode: VatMode = Field(
        default=VatMode.EXCLUDE, sa_column=Column(_enum_col(VatMode, "do_vat_mode_enum"), nullable=False)
    )
    vat_rate: Decimal = Field(
        default=Decimal("7.00"), sa_column=Column(Numeric(5, 2), nullable=False, default=Decimal("7.00"))
    )
    subtotal: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    before_vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    grand_total: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    stock_deducted: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    status: DeliveryOrderStatus = Field(
        default=DeliveryOrderStatus.DELIVERED,
        sa_column=Column(_enum_col(DeliveryOrderStatus, "delivery_status_enum"), nullable=False),
    )
    note: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    quotation: Optional["Quotation"] = Relationship()
    customer: Optional["Customer"] = Relationship(back_populates="delivery_orders")
    creator: Optional["User"] = Relationship(back_populates="delivery_orders")
    items: List["DeliveryOrderItem"] = Relationship(
        back_populates="delivery_order",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "DeliveryOrderItem.line_no"},
    )
    shipments: List["DeliveryOrderShipment"] = Relationship(
        back_populates="delivery_order",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "DeliveryOrderShipment.round_no"},
    )


class DeliveryOrderItem(SQLModel, table=True):
    __tablename__ = "delivery_order_items"
    __table_args__ = (
        CheckConstraint("qty_packs >= 1", name="chk_delivery_order_items_qty"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    delivery_order_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("delivery_orders.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False, index=True),
    )
    line_no: int = Field(default=1, sa_column=Column(SmallInteger, nullable=False, default=1))
    product_id: int = Field(
        sa_column=Column(IDType, ForeignKey("products.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False, index=True)
    )
    product_lot_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("product_lots.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    sku_snapshot: str = Field(sa_column=Column(String(50), nullable=False))
    product_name_snapshot: str = Field(sa_column=Column(String(200), nullable=False))
    pack_unit: str = Field(default="แพ็ค", sa_column=Column(String(30), nullable=False, default="แพ็ค"))
    units_per_pack: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    sub_unit_name: str = Field(default="ชิ้น", sa_column=Column(String(30), nullable=False, default="ชิ้น"))
    qty_packs: int = Field(sa_column=Column(Integer, nullable=False))
    delivered_packs: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    price_per_pack: Decimal = Field(sa_column=Column(Numeric(12, 2), nullable=False))
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    line_total: Decimal = Field(sa_column=Column(Numeric(14, 2), nullable=False))

    delivery_order: Optional["DeliveryOrder"] = Relationship(back_populates="items")
    product: Optional["Product"] = Relationship()
    product_lot: Optional["ProductLot"] = Relationship()


class DeliveryOrderShipment(SQLModel, table=True):
    __tablename__ = "delivery_order_shipments"
    __table_args__ = (
        Index("idx_do_shipments_do_round", "delivery_order_id", "round_no"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    delivery_order_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("delivery_orders.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False),
    )
    round_no: int = Field(default=1, sa_column=Column(SmallInteger, nullable=False, default=1))
    shipped_date: date = Field(sa_column=Column(Date, nullable=False))
    total_packs: int = Field(default=0, sa_column=Column(Integer, nullable=False, default=0))
    items_summary: str = Field(sa_column=Column(Text, nullable=False))
    note: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )

    delivery_order: Optional["DeliveryOrder"] = Relationship(back_populates="shipments")
    creator: Optional["User"] = Relationship()


class Invoice(SQLModel, table=True):
    __tablename__ = "invoices"
    __table_args__ = (
        Index("idx_invoices_customer_date", "customer_id", "issue_date"),
        Index("idx_invoices_issue_date_status", "issue_date", "payment_status"),
        Index("idx_invoices_vat_mode", "vat_mode", "issue_date"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    doc_no: str = Field(sa_column=Column(String(20), unique=True, nullable=False))
    invoice_kind: InvoiceKind = Field(
        default=InvoiceKind.TAX_INVOICE_RECEIPT,
        sa_column=Column(_enum_col(InvoiceKind, "invoice_kind_enum"), nullable=False),
    )
    quotation_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("quotations.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    delivery_order_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("delivery_orders.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    customer_id: int = Field(
        sa_column=Column(IDType, ForeignKey("customers.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False)
    )
    issue_date: date = Field(sa_column=Column(Date, nullable=False))
    due_date: date = Field(sa_column=Column(Date, nullable=False))
    vat_mode: VatMode = Field(
        default=VatMode.EXCLUDE, sa_column=Column(_enum_col(VatMode, "iv_vat_mode_enum"), nullable=False)
    )
    vat_rate: Decimal = Field(
        default=Decimal("7.00"), sa_column=Column(Numeric(5, 2), nullable=False, default=Decimal("7.00"))
    )
    subtotal: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    before_vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    vat_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    grand_total: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    )
    stock_deducted: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, default=True))
    payment_status: PaymentStatus = Field(
        default=PaymentStatus.PAID,
        sa_column=Column(_enum_col(PaymentStatus, "payment_status_enum"), nullable=False),
    )
    paid_at: Optional[datetime] = Field(default=None, sa_column=Column(DateTime, nullable=True))
    note: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("users.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True),
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now())
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    )

    quotation: Optional["Quotation"] = Relationship()
    delivery_order: Optional["DeliveryOrder"] = Relationship()
    customer: Optional["Customer"] = Relationship(back_populates="invoices")
    creator: Optional["User"] = Relationship(back_populates="invoices")
    items: List["InvoiceItem"] = Relationship(
        back_populates="invoice",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "InvoiceItem.line_no"},
    )


class InvoiceItem(SQLModel, table=True):
    __tablename__ = "invoice_items"
    __table_args__ = (
        CheckConstraint("qty_packs >= 1", name="chk_invoice_items_qty"),
        {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4"},
    )

    id: Optional[int] = Field(default=None, sa_column=Column(IDType, primary_key=True, autoincrement=True))
    invoice_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("invoices.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False, index=True),
    )
    line_no: int = Field(default=1, sa_column=Column(SmallInteger, nullable=False, default=1))
    product_id: int = Field(
        sa_column=Column(IDType, ForeignKey("products.id", ondelete="RESTRICT", onupdate="CASCADE"), nullable=False, index=True)
    )
    product_lot_id: Optional[int] = Field(
        default=None,
        sa_column=Column(IDType, ForeignKey("product_lots.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True, index=True),
    )
    sku_snapshot: str = Field(sa_column=Column(String(50), nullable=False))
    product_name_snapshot: str = Field(sa_column=Column(String(200), nullable=False))
    pack_unit: str = Field(default="แพ็ค", sa_column=Column(String(30), nullable=False, default="แพ็ค"))
    units_per_pack: int = Field(default=1, sa_column=Column(Integer, nullable=False, default=1))
    sub_unit_name: str = Field(default="ชิ้น", sa_column=Column(String(30), nullable=False, default="ชิ้น"))
    qty_packs: int = Field(sa_column=Column(Integer, nullable=False))
    price_per_pack: Decimal = Field(sa_column=Column(Numeric(12, 2), nullable=False))
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), sa_column=Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    )
    line_total: Decimal = Field(sa_column=Column(Numeric(14, 2), nullable=False))

    invoice: Optional["Invoice"] = Relationship(back_populates="items")
    product: Optional["Product"] = Relationship()
    product_lot: Optional["ProductLot"] = Relationship()


# ============================================================================
# SHARED BUSINESS LOGIC HELPERS (VAT 7% & ATOMIC DOC NUMBERING)
# ============================================================================

TWO_PLACES = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def calculate_vat(
    net_amount: Decimal,
    vat_mode: VatMode,
    vat_rate: Decimal = Decimal("7.00"),
) -> Tuple[Decimal, Decimal, Decimal]:
    """
    Calculate (before_vat_amount, vat_amount, grand_total) for Thai VAT 7%.
    - exclude: grand_total = net_amount + 7%
    - include: grand_total = net_amount; before_vat = net_amount / 1.07
    - none:    vat_amount = 0.00; grand_total = net_amount
    """
    net = max(Decimal("0.00"), _money(Decimal(net_amount)))
    rate_factor = Decimal(vat_rate) / Decimal("100")

    if vat_mode == VatMode.EXCLUDE:
        before_vat = net
        vat_amount = _money(before_vat * rate_factor)
        grand_total = _money(before_vat + vat_amount)
        return before_vat, vat_amount, grand_total

    if vat_mode == VatMode.INCLUDE:
        grand_total = net
        before_vat = _money(grand_total / (Decimal("1") + rate_factor))
        vat_amount = _money(grand_total - before_vat)
        return before_vat, vat_amount, grand_total

    return net, Decimal("0.00"), net


def generate_next_doc_no(session: Session, doc_type: DocumentType, issue_date: date) -> str:
    """
    Generate sequential document numbers safely inside a transaction:
    QT-YYYYMM-XXX, DO-YYYYMM-XXX, IV-YYYYMM-XXX
    """
    ym = issue_date.strftime("%Y%m")
    stmt = (
        select(DocumentSequence)
        .where(DocumentSequence.doc_type == doc_type, DocumentSequence.year_month == ym)
        .with_for_update()
    )
    seq = session.exec(stmt).first()
    if seq is None:
        seq = DocumentSequence(doc_type=doc_type, year_month=ym, last_seq=1)
        session.add(seq)
        session.flush()
    else:
        seq.last_seq += 1
        session.add(seq)
        session.flush()

    return f"{doc_type.value}-{ym}-{seq.last_seq:03d}"
