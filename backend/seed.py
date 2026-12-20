"""
Mungkang Stock Billing (MSB) — Database Seeder (SQLModel)
สร้างข้อมูลเริ่มต้นสำหรับทดสอบครบทั้ง 4 Role, สินค้าเครื่องเขียน (หน่วย: แพ็ค + Lot),
จุดแจ้งเตือน Low Stock Alert, ลูกค้า, เอกสาร QT / DO / IV (ครบ 3 โหมด VAT),
Audit Logs และประวัติ Backup

วิธีรัน:
  python -m backend.seed
  หรือ (จากภายในโฟลเดอร์ backend/)
  python seed.py
"""

import hashlib
import hmac
import secrets
from datetime import date, datetime
from decimal import Decimal
from typing import Dict, Tuple

from sqlmodel import Session, select

try:
    from .database import create_db_and_tables, engine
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
except ImportError:
    from database import create_db_and_tables, engine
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


DEFAULT_DEMO_PASSWORD = "msb@2026"


def hash_password(plain_password: str, iterations: int = 200_000) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a plain password against a stored PBKDF2-HMAC-SHA256 hash."""
    try:
        scheme, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), int(iter_str))
        return hmac.compare_digest(dk.hex(), expected_hex)
    except ValueError:
        return False


def seed_users(session: Session) -> Dict[UserRole, User]:
    users_data = [
        {
            "username": "admin",
            "email": "admin@mungkang.co.th",
            "full_name": "คุณธนพล เจริญทรัพย์",
            "role": UserRole.ADMIN,
            "department": "ผู้ดูแลระบบ / ผู้บริหาร",
            "phone": "081-892-4410",
        },
        {
            "username": "sale_marketing",
            "email": "sale@mungkang.co.th",
            "full_name": "คุณศิริพร วงศ์สวัสดิ์",
            "role": UserRole.SALE_MARKETING,
            "department": "ฝ่ายขายและการตลาด",
            "phone": "089-652-1180",
        },
        {
            "username": "store",
            "email": "store@mungkang.co.th",
            "full_name": "คุณสมชาย ภูเก็ตเจริญ",
            "role": UserRole.STORE,
            "department": "ฝ่ายคลังสินค้า",
            "phone": "084-771-2093",
        },
        {
            "username": "accounting",
            "email": "account@mungkang.co.th",
            "full_name": "คุณพิมพ์ชนก รัตนากูล",
            "role": UserRole.ACCOUNTING,
            "department": "ฝ่ายบัญชีและการเงิน",
            "phone": "086-904-5521",
        },
    ]

    result: Dict[UserRole, User] = {}
    for row in users_data:
        user = session.exec(select(User).where(User.username == row["username"])).first()
        if user is None:
            user = User(
                username=row["username"],
                email=row["email"],
                password_hash=hash_password(DEFAULT_DEMO_PASSWORD),
                full_name=row["full_name"],
                role=row["role"],
                department=row["department"],
                phone=row["phone"],
                is_active=True,
                last_login_at=datetime(2026, 12, 6, 9, 0, 0),
            )
            session.add(user)
            session.flush()
        result[user.role] = user
    return result


def seed_categories(session: Session) -> Dict[str, Category]:
    categories_data = [
        ("CAT-WRT", "อุปกรณ์การเขียน", "ปากกาลูกลื่น ปากกาไวท์บอร์ด ปากกาเน้นข้อความ และดินสอ"),
        ("CAT-PPR", "กระดาษและสมุด", "กระดาษถ่ายเอกสาร A4 สมุดปกอ่อน และกระดาษโน้ต"),
        ("CAT-FLD", "แฟ้มและอุปกรณ์จัดเก็บ", "แฟ้มสันกว้าง ซองเอกสาร และกล่องจัดเก็บเอกสาร"),
        ("CAT-OFF", "อุปกรณ์สำนักงาน", "ลวดเย็บกระดาษ เทปใส กาว และอุปกรณ์โต๊ะทำงาน"),
    ]
    result: Dict[str, Category] = {}
    for code, name, desc in categories_data:
        cat = session.exec(select(Category).where(Category.code == code)).first()
        if cat is None:
            cat = Category(code=code, name=name, description=desc, is_active=True)
            session.add(cat)
            session.flush()
        result[code] = cat
    return result


def seed_products_and_lots(
    session: Session,
    categories: Dict[str, Category],
    store_user: User,
) -> Dict[str, Tuple[Product, ProductLot]]:
    """
    Seed 10 stationery products (pack-based) with initial Lot records and StockLog entries.
    3 items (STN-FLD-004, STN-PCL-006, STN-WBD-009) are intentionally below reorder_point_packs
    so Low Stock Alert works immediately after seeding.
    """
    products_data = [
        ("STN-PEN-001", "8851907001011", "ปากกาลูกลื่น Quantum 0.5 มม. สีน้ำเงิน", "CAT-WRT", 50, "ด้าม", 64, 15, Decimal("165.00"), Decimal("240.00"), "LOT-202612-A1", date(2026, 11, 20), "บจก. ควอนตั้ม อินเตอร์เทรด"),
        ("STN-PPR-002", "8851907002025", "กระดาษถ่ายเอกสาร A4 80 แกรม Double A", "CAT-PPR", 5, "รีม", 112, 25, Decimal("530.00"), Decimal("660.00"), "LOT-202612-B2", date(2026, 11, 28), "บมจ. ดั๊บเบิ้ล เอ (1991)"),
        ("STN-NBK-003", "8851907003039", "สมุดปกอ่อน A5 มีเส้น 60 แกรม 40 แผ่น", "CAT-PPR", 12, "เล่ม", 45, 12, Decimal("98.00"), Decimal("145.00"), "LOT-202611-C4", date(2026, 11, 10), "บจก. ไทยเปเปอร์ มิลล์"),
        ("STN-FLD-004", "8851907004043", "แฟ้มสันกว้าง 3 นิ้ว A4 ตราช้าง สีกรมท่า", "CAT-FLD", 6, "เล่ม", 11, 15, Decimal("310.00"), Decimal("420.00"), "LOT-202612-D1", date(2026, 11, 15), "บจก. ดีเอชเอ สยามวาลา"),
        ("STN-HGL-005", "8851907005057", "ปากกาเน้นข้อความ Stabilo Boss คละ 4 สี", "CAT-WRT", 12, "ชุด", 38, 10, Decimal("860.00"), Decimal("1150.00"), "LOT-202611-A9", date(2026, 11, 8), "บจก. สตาบิโล ไทยแลนด์"),
        ("STN-PCL-006", "8851907006061", "ดินสอไม้ 2B ยางลบปลายแท่ง Staedtler", "CAT-WRT", 12, "กล่อง", 8, 12, Decimal("420.00"), Decimal("580.00"), "LOT-202612-A3", date(2026, 11, 22), "บจก. สเต็ดเล่อร์ (ประเทศไทย)"),
        ("STN-OFF-007", "8851907007075", "ลวดเย็บกระดาษ MAX เบอร์ 10-1M", "CAT-OFF", 24, "กล่อง", 76, 20, Decimal("145.00"), Decimal("215.00"), "LOT-202612-E2", date(2026, 11, 25), "บจก. แม็กซ์ ออฟฟิศ ซัพพลาย"),
        ("STN-OFF-008", "8851907008089", "เทปใส Scotch 3/4 นิ้ว x 36 หลา", "CAT-OFF", 12, "ม้วน", 52, 15, Decimal("195.00"), Decimal("285.00"), "LOT-202611-E7", date(2026, 11, 12), "บจก. 3เอ็ม ประเทศไทย"),
        ("STN-WBD-009", "8851907009093", "ปากกาไวท์บอร์ด Artline หัวกลม สีน้ำเงิน/ดำ", "CAT-WRT", 12, "ด้าม", 5, 10, Decimal("210.00"), Decimal("310.00"), "LOT-202612-F1", date(2026, 11, 24), "บจก. ชัชวาลย์เครื่องเขียน"),
        ("STN-FLD-010", "8851907010105", "ซองเอกสารสีน้ำตาล BA4 ขยายข้าง 125 แกรม", "CAT-FLD", 50, "ซอง", 90, 20, Decimal("175.00"), Decimal("260.00"), "LOT-202612-D5", date(2026, 11, 29), "บจก. ซองไทย อุตสาหกรรม"),
    ]

    result: Dict[str, Tuple[Product, ProductLot]] = {}
    for (
        sku,
        barcode,
        name,
        cat_code,
        units_per_pack,
        sub_unit,
        stock_packs,
        reorder_packs,
        cost_per_pack,
        price_per_pack,
        lot_no,
        rec_date,
        supplier,
    ) in products_data:
        prod = session.exec(select(Product).where(Product.sku == sku)).first()
        if prod is None:
            prod = Product(
                sku=sku,
                barcode=barcode,
                name=name,
                category_id=categories[cat_code].id,
                pack_unit="แพ็ค",
                units_per_pack=units_per_pack,
                sub_unit_name=sub_unit,
                stock_packs=stock_packs,
                reorder_point_packs=reorder_packs,
                cost_per_pack=cost_per_pack,
                price_per_pack=price_per_pack,
                is_active=True,
            )
            session.add(prod)
            session.flush()

        lot = session.exec(
            select(ProductLot).where(ProductLot.product_id == prod.id, ProductLot.lot_number == lot_no)
        ).first()
        if lot is None:
            lot = ProductLot(
                product_id=prod.id,
                lot_number=lot_no,
                received_packs=stock_packs,
                remaining_packs=stock_packs,
                cost_per_pack=cost_per_pack,
                received_date=rec_date,
                supplier_name=supplier,
                note="รับเข้าคลังตั้งต้นระบบ MSB",
                received_by=store_user.id,
            )
            session.add(lot)
            session.flush()

            session.add(
                StockLog(
                    product_id=prod.id,
                    product_lot_id=lot.id,
                    movement_type=StockMovementType.IN,
                    qty_packs=stock_packs,
                    before_packs=0,
                    after_packs=stock_packs,
                    reference_type=StockReferenceType.INITIAL,
                    reference_no=f"INIT-{sku}",
                    note=f"ตั้งต้นสต็อกพร้อมระบุล็อต {lot_no}",
                    created_by=store_user.id,
                )
            )
            session.flush()

        result[sku] = (prod, lot)

    return result


def seed_customers(session: Session) -> Dict[str, Customer]:
    customers_data = [
        ("CUS-001", CustomerType.CORPORATE, "บริษัท อันดามัน ออฟฟิศ ซัพพลาย จำกัด", "0835558001924", "สำนักงานใหญ่", "88/12 ถ. เยาวราช ต. ตลาดใหญ่ อ. เมืองภูเก็ต จ. ภูเก็ต 83000", "คุณณัฐวุฒิ สุวรรณโชติ", "ผู้จัดการฝ่ายจัดซื้อ", "076-225-419", "089-724-1102", "purchasing@andaman-office.co.th", "@andaman.office", 30),
        ("CUS-002", CustomerType.CORPORATE, "โรงเรียนนานาชาติภูเก็ตบริติช วิทยาเขตเมือง", "0994000481120", "สาขาที่ 00001", "59 หมู่ 2 ถ. เทพกระษัตรี ต. เกาะแก้ว อ. เมืองภูเก็ต จ. ภูเก็ต 83000", "คุณกัญญาภัค ลิมปิชาติ", "หัวหน้าฝ่ายพัสดุ", "076-335-555", "081-958-3320", "supply@phuketbritish.ac.th", "kanyapak.pbs", 30),
        ("CUS-003", CustomerType.CORPORATE, "ห้างหุ้นส่วนจำกัด ภูเก็ตเครื่องเขียนและแบบพิมพ์", "0833549000731", "สำนักงานใหญ่", "142 ถ. รัษฎา ต. ตลาดเหนือ อ. เมืองภูเก็ต จ. ภูเก็ต 83000", "คุณสุชาติ แซ่ตัน", "หุ้นส่วนผู้จัดการ", "076-211-308", "084-628-9901", "phuketprint.stat@gmail.com", "suchat_pkprint", 15),
        ("CUS-004", CustomerType.CORPORATE, "โรงแรมเดอะ มารีนา ป่าตอง รีสอร์ท จำกัด", "0835561008842", "สำนักงานใหญ่", "210 ถ. ทวีวงศ์ ต. ป่าตอง อ. กะทู้ จ. ภูเก็ต 83150", "คุณอรวรรณ ใจดี", "เจ้าหน้าที่จัดซื้ออาวุโส", "076-340-888", "095-419-7721", "procurement@marinapatong.com", "orawan.marina", 45),
        ("CUS-005", CustomerType.INDIVIDUAL, "ร้านสมุดทอง สเตชั่นเนอรี่ (คุณประภาส)", "3830100492184", "-", "29/4 ถ. เจ้าฟ้าตะวันตก ต. ฉลอง อ. เมืองภูเก็ต จ. ภูเก็ต 83130", "คุณประภาส มณีรัตน์", "เจ้าของกิจการ", "076-381-209", "086-942-5518", "samutthong.shop@gmail.com", "prapas_shop", 0),
        ("CUS-006", CustomerType.CORPORATE, "บริษัท พังงา-กระบี่ โลจิสติกส์ กรุ๊ป จำกัด", "0825560003198", "สาขาที่ 00002 (ภูเก็ต)", "99/7 หมู่ 5 ถ. เฉลิมพระเกียรติ ร.9 ต. รัษฎา อ. เมืองภูเก็ต จ. ภูเก็ต 83000", "คุณวิชิต รุ่งเรือง", "ผู้จัดการฝ่ายธุรการ", "076-523-710", "082-415-6609", "admin@pklogistics.co.th", "wichit_pkl", 30),
    ]

    result: Dict[str, Customer] = {}
    for (
        code,
        ctype,
        company,
        tax_id,
        branch,
        address,
        contact,
        pos,
        phone,
        mobile,
        email,
        line_id,
        credit_days,
    ) in customers_data:
        cus = session.exec(select(Customer).where(Customer.code == code)).first()
        if cus is None:
            cus = Customer(
                code=code,
                customer_type=ctype,
                company_name=company,
                tax_id=tax_id,
                branch_name=branch,
                address=address,
                contact_name=contact,
                contact_position=pos,
                phone=phone,
                mobile=mobile,
                email=email,
                line_id=line_id,
                credit_days=credit_days,
                is_active=True,
            )
            session.add(cus)
            session.flush()
        result[code] = cus
    return result


def seed_sample_documents(
    session: Session,
    users: Dict[UserRole, User],
    customers: Dict[str, Customer],
    products: Dict[str, Tuple[Product, ProductLot]],
) -> None:
    """Seed sample QT, DO, and IV documents covering exclude/include/none VAT modes + 2025 YoY baseline."""
    if session.exec(select(Quotation).limit(1)).first() is not None:
        return

    sale_user = users[UserRole.SALE_MARKETING]
    store_user = users[UserRole.STORE]
    acc_user = users[UserRole.ACCOUNTING]
    admin_user = users[UserRole.ADMIN]

    # 1) Quotation: QT-202612-001 (VAT exclude, issued by Sale Marketing, no stock deduction)
    qt_date = date(2026, 12, 2)
    qt_no = generate_next_doc_no(session, DocumentType.QT, qt_date)
    p_fld, _ = products["STN-FLD-004"]
    p_env, _ = products["STN-FLD-010"]
    qt_sub = p_fld.price_per_pack * 10 + p_env.price_per_pack * 25
    qt_disc = Decimal("200.00")
    qt_before, qt_vat, qt_grand = calculate_vat(qt_sub - qt_disc, VatMode.EXCLUDE)

    qt = Quotation(
        doc_no=qt_no,
        customer_id=customers["CUS-004"].id,
        issue_date=qt_date,
        valid_until=date(2026, 12, 17),
        vat_mode=VatMode.EXCLUDE,
        vat_rate=Decimal("7.00"),
        subtotal=qt_sub,
        discount_amount=qt_disc,
        before_vat_amount=qt_before,
        vat_amount=qt_vat,
        grand_total=qt_grand,
        status=QuotationStatus.SENT,
        note="ยืนราคา 15 วัน นับจากวันที่ออกใบเสนอราคา",
        created_by=sale_user.id,
        items=[
            QuotationItem(
                line_no=1,
                product_id=p_fld.id,
                sku_snapshot=p_fld.sku,
                product_name_snapshot=p_fld.name,
                pack_unit=p_fld.pack_unit,
                units_per_pack=p_fld.units_per_pack,
                sub_unit_name=p_fld.sub_unit_name,
                qty_packs=10,
                price_per_pack=p_fld.price_per_pack,
                discount_amount=Decimal("0.00"),
                line_total=p_fld.price_per_pack * 10,
            ),
            QuotationItem(
                line_no=2,
                product_id=p_env.id,
                sku_snapshot=p_env.sku,
                product_name_snapshot=p_env.name,
                pack_unit=p_env.pack_unit,
                units_per_pack=p_env.units_per_pack,
                sub_unit_name=p_env.sub_unit_name,
                qty_packs=25,
                price_per_pack=p_env.price_per_pack,
                discount_amount=qt_disc,
                line_total=p_env.price_per_pack * 25 - qt_disc,
            ),
        ],
    )
    session.add(qt)
    session.flush()

    # 2) Delivery Order: DO-202612-001 (VAT include, issued by Store, deducts pack stock & lot)
    do_date = date(2026, 12, 4)
    do_no = generate_next_doc_no(session, DocumentType.DO, do_date)
    p_nbk, lot_nbk = products["STN-NBK-003"]
    p_hgl, lot_hgl = products["STN-HGL-005"]
    do_sub = p_nbk.price_per_pack * 10 + p_hgl.price_per_pack * 5
    do_disc = Decimal("250.00")
    do_before, do_vat, do_grand = calculate_vat(do_sub - do_disc, VatMode.INCLUDE)

    do = DeliveryOrder(
        doc_no=do_no,
        customer_id=customers["CUS-002"].id,
        issue_date=do_date,
        delivery_date=do_date,
        shipping_address=customers["CUS-002"].address,
        vat_mode=VatMode.INCLUDE,
        vat_rate=Decimal("7.00"),
        subtotal=do_sub,
        discount_amount=do_disc,
        before_vat_amount=do_before,
        vat_amount=do_vat,
        grand_total=do_grand,
        stock_deducted=True,
        status=DeliveryOrderStatus.DELIVERED,
        note="จัดส่งที่ห้องพัสดุ อาคารอำนวยการ ครบถ้วนตามจำนวนแพ็ค",
        created_by=store_user.id,
        items=[
            DeliveryOrderItem(
                line_no=1,
                product_id=p_nbk.id,
                product_lot_id=lot_nbk.id,
                sku_snapshot=p_nbk.sku,
                product_name_snapshot=p_nbk.name,
                pack_unit=p_nbk.pack_unit,
                units_per_pack=p_nbk.units_per_pack,
                sub_unit_name=p_nbk.sub_unit_name,
                qty_packs=10,
                delivered_packs=10,
                price_per_pack=p_nbk.price_per_pack,
                discount_amount=Decimal("0.00"),
                line_total=p_nbk.price_per_pack * 10,
            ),
            DeliveryOrderItem(
                line_no=2,
                product_id=p_hgl.id,
                product_lot_id=lot_hgl.id,
                sku_snapshot=p_hgl.sku,
                product_name_snapshot=p_hgl.name,
                pack_unit=p_hgl.pack_unit,
                units_per_pack=p_hgl.units_per_pack,
                sub_unit_name=p_hgl.sub_unit_name,
                qty_packs=5,
                delivered_packs=5,
                price_per_pack=p_hgl.price_per_pack,
                discount_amount=do_disc,
                line_total=p_hgl.price_per_pack * 5 - do_disc,
            ),
        ],
    )
    session.add(do)
    session.flush()
    session.add(
        DeliveryOrderShipment(
            delivery_order_id=do.id,
            round_no=1,
            shipped_date=do_date,
            total_packs=15,
            items_summary=f"{p_nbk.name} x 10 แพ็ค, {p_hgl.name} x 5 แพ็ค",
            note="จัดส่งครบตามจำนวนสั่งซื้อในรอบที่ 1",
            created_by=store_user.id,
        )
    )
    for prod_obj, lot_obj, qty in [(p_nbk, lot_nbk, 10), (p_hgl, lot_hgl, 5)]:
        before_qty = prod_obj.stock_packs
        prod_obj.stock_packs -= qty
        lot_obj.remaining_packs -= qty
        session.add(prod_obj)
        session.add(lot_obj)
        session.add(
            StockLog(
                product_id=prod_obj.id,
                product_lot_id=lot_obj.id,
                movement_type=StockMovementType.OUT,
                qty_packs=-qty,
                before_packs=before_qty,
                after_packs=prod_obj.stock_packs,
                reference_type=StockReferenceType.DELIVERY_ORDER,
                reference_no=do_no,
                note=f"ตัดสต็อกอัตโนมัติตามใบส่งสินค้า {do_no}",
                created_by=store_user.id,
            )
        )
    session.flush()

    # 3) Tax Invoice 2026: IV-202612-001 (VAT exclude, issued by Accounting)
    iv1_date = date(2026, 12, 5)
    iv1_no = generate_next_doc_no(session, DocumentType.IV, iv1_date)
    p_ppr, lot_ppr = products["STN-PPR-002"]
    p_pen, lot_pen = products["STN-PEN-001"]
    iv1_sub = p_ppr.price_per_pack * 20 + p_pen.price_per_pack * 15
    iv1_before, iv1_vat, iv1_grand = calculate_vat(iv1_sub, VatMode.EXCLUDE)

    iv1 = Invoice(
        doc_no=iv1_no,
        invoice_kind=InvoiceKind.TAX_INVOICE_RECEIPT,
        customer_id=customers["CUS-001"].id,
        issue_date=iv1_date,
        due_date=date(2027, 1, 4),
        vat_mode=VatMode.EXCLUDE,
        vat_rate=Decimal("7.00"),
        subtotal=iv1_sub,
        discount_amount=Decimal("0.00"),
        before_vat_amount=iv1_before,
        vat_amount=iv1_vat,
        grand_total=iv1_grand,
        stock_deducted=True,
        payment_status=PaymentStatus.PAID,
        paid_at=datetime(2026, 12, 5, 14, 30, 0),
        note="ส่งมอบที่คลังสินค้าเยาวราช ชำระเงินโอนเรียบร้อย",
        created_by=acc_user.id,
        items=[
            InvoiceItem(
                line_no=1,
                product_id=p_ppr.id,
                product_lot_id=lot_ppr.id,
                sku_snapshot=p_ppr.sku,
                product_name_snapshot=p_ppr.name,
                pack_unit=p_ppr.pack_unit,
                units_per_pack=p_ppr.units_per_pack,
                sub_unit_name=p_ppr.sub_unit_name,
                qty_packs=20,
                price_per_pack=p_ppr.price_per_pack,
                discount_amount=Decimal("0.00"),
                line_total=p_ppr.price_per_pack * 20,
            ),
            InvoiceItem(
                line_no=2,
                product_id=p_pen.id,
                product_lot_id=lot_pen.id,
                sku_snapshot=p_pen.sku,
                product_name_snapshot=p_pen.name,
                pack_unit=p_pen.pack_unit,
                units_per_pack=p_pen.units_per_pack,
                sub_unit_name=p_pen.sub_unit_name,
                qty_packs=15,
                price_per_pack=p_pen.price_per_pack,
                discount_amount=Decimal("0.00"),
                line_total=p_pen.price_per_pack * 15,
            ),
        ],
    )
    session.add(iv1)
    for prod_obj, lot_obj, qty in [(p_ppr, lot_ppr, 20), (p_pen, lot_pen, 15)]:
        before_qty = prod_obj.stock_packs
        prod_obj.stock_packs -= qty
        lot_obj.remaining_packs -= qty
        session.add(prod_obj)
        session.add(lot_obj)
        session.add(
            StockLog(
                product_id=prod_obj.id,
                product_lot_id=lot_obj.id,
                movement_type=StockMovementType.OUT,
                qty_packs=-qty,
                before_packs=before_qty,
                after_packs=prod_obj.stock_packs,
                reference_type=StockReferenceType.INVOICE,
                reference_no=iv1_no,
                note=f"ตัดสต็อกอัตโนมัติตามใบกำกับภาษี {iv1_no}",
                created_by=acc_user.id,
            )
        )
    session.flush()

    # 4) Receipt (No VAT 0%): IV-202612-002 (walk-in individual shop)
    iv2_date = date(2026, 12, 6)
    iv2_no = generate_next_doc_no(session, DocumentType.IV, iv2_date)
    p_stp, lot_stp = products["STN-OFF-007"]
    iv2_sub = p_stp.price_per_pack * 10
    iv2_before, iv2_vat, iv2_grand = calculate_vat(iv2_sub, VatMode.NONE)

    iv2 = Invoice(
        doc_no=iv2_no,
        invoice_kind=InvoiceKind.TAX_INVOICE_RECEIPT,
        customer_id=customers["CUS-005"].id,
        issue_date=iv2_date,
        due_date=iv2_date,
        vat_mode=VatMode.NONE,
        vat_rate=Decimal("0.00"),
        subtotal=iv2_sub,
        discount_amount=Decimal("0.00"),
        before_vat_amount=iv2_before,
        vat_amount=iv2_vat,
        grand_total=iv2_grand,
        stock_deducted=True,
        payment_status=PaymentStatus.PAID,
        paid_at=datetime(2026, 12, 6, 10, 0, 0),
        note="รับสินค้าหน้าร้าน ชำระเงินสด/พร้อมเพย์ (ไม่มี VAT)",
        created_by=acc_user.id,
        items=[
            InvoiceItem(
                line_no=1,
                product_id=p_stp.id,
                product_lot_id=lot_stp.id,
                sku_snapshot=p_stp.sku,
                product_name_snapshot=p_stp.name,
                pack_unit=p_stp.pack_unit,
                units_per_pack=p_stp.units_per_pack,
                sub_unit_name=p_stp.sub_unit_name,
                qty_packs=10,
                price_per_pack=p_stp.price_per_pack,
                discount_amount=Decimal("0.00"),
                line_total=iv2_sub,
            ),
        ],
    )
    session.add(iv2)
    before_stp = p_stp.stock_packs
    p_stp.stock_packs -= 10
    lot_stp.remaining_packs -= 10
    session.add(p_stp)
    session.add(lot_stp)
    session.add(
        StockLog(
            product_id=p_stp.id,
            product_lot_id=lot_stp.id,
            movement_type=StockMovementType.OUT,
            qty_packs=-10,
            before_packs=before_stp,
            after_packs=p_stp.stock_packs,
            reference_type=StockReferenceType.INVOICE,
            reference_no=iv2_no,
            note=f"ตัดสต็อกอัตโนมัติตามใบเสร็จ {iv2_no}",
            created_by=acc_user.id,
        )
    )
    session.flush()

    # 5) Historical 2025 Invoice: IV-202512-001 (for Compare Report YoY testing)
    iv_prev_date = date(2025, 12, 5)
    iv_prev_no = generate_next_doc_no(session, DocumentType.IV, iv_prev_date)
    iv_prev_sub = p_ppr.price_per_pack * 15 + p_pen.price_per_pack * 12
    iv_prev_before, iv_prev_vat, iv_prev_grand = calculate_vat(iv_prev_sub, VatMode.EXCLUDE)
    session.add(
        Invoice(
            doc_no=iv_prev_no,
            invoice_kind=InvoiceKind.TAX_INVOICE_RECEIPT,
            customer_id=customers["CUS-001"].id,
            issue_date=iv_prev_date,
            due_date=date(2026, 1, 4),
            vat_mode=VatMode.EXCLUDE,
            vat_rate=Decimal("7.00"),
            subtotal=iv_prev_sub,
            discount_amount=Decimal("0.00"),
            before_vat_amount=iv_prev_before,
            vat_amount=iv_prev_vat,
            grand_total=iv_prev_grand,
            stock_deducted=True,
            payment_status=PaymentStatus.PAID,
            paid_at=datetime(2025, 12, 5, 16, 0, 0),
            note="ข้อมูลอ้างอิงยอดขายปีก่อนหน้าสำหรับรายงานเปรียบเทียบ YoY",
            created_by=acc_user.id,
            items=[
                InvoiceItem(
                    line_no=1,
                    product_id=p_ppr.id,
                    sku_snapshot=p_ppr.sku,
                    product_name_snapshot=p_ppr.name,
                    pack_unit=p_ppr.pack_unit,
                    units_per_pack=p_ppr.units_per_pack,
                    sub_unit_name=p_ppr.sub_unit_name,
                    qty_packs=15,
                    price_per_pack=p_ppr.price_per_pack,
                    discount_amount=Decimal("0.00"),
                    line_total=p_ppr.price_per_pack * 15,
                ),
                InvoiceItem(
                    line_no=2,
                    product_id=p_pen.id,
                    sku_snapshot=p_pen.sku,
                    product_name_snapshot=p_pen.name,
                    pack_unit=p_pen.pack_unit,
                    units_per_pack=p_pen.units_per_pack,
                    sub_unit_name=p_pen.sub_unit_name,
                    qty_packs=12,
                    price_per_pack=p_pen.price_per_pack,
                    discount_amount=Decimal("0.00"),
                    line_total=p_pen.price_per_pack * 12,
                ),
            ],
        )
    )

    # Initial Audit Logs & System Backup record
    session.add_all(
        [
            AuditLog(
                user_id=admin_user.id,
                actor_name=admin_user.full_name,
                role=admin_user.role,
                module="auth",
                action="SYSTEM_BACKUP",
                target_table="system_backups",
                detail="สร้างไฟล์สำรองข้อมูลเริ่มต้น msb-backup-20261206-0830.sql",
                ip_address="127.0.0.1",
                severity=AuditSeverity.SUCCESS,
            ),
            AuditLog(
                user_id=sale_user.id,
                actor_name=sale_user.full_name,
                role=sale_user.role,
                module="document",
                action="CREATE_QUOTATION",
                target_table="quotations",
                target_id=qt_no,
                detail=f"ออกใบเสนอราคา {qt_no} มูลค่า ฿{qt_grand:,.2f} (VAT exclude)",
                ip_address="127.0.0.1",
                severity=AuditSeverity.INFO,
            ),
            AuditLog(
                user_id=store_user.id,
                actor_name=store_user.full_name,
                role=store_user.role,
                module="document",
                action="CREATE_DELIVERY_ORDER",
                target_table="delivery_orders",
                target_id=do_no,
                detail=f"ออกใบส่งสินค้า {do_no} และตัดสต็อกเป็นแพ็คเรียบร้อย",
                ip_address="127.0.0.1",
                severity=AuditSeverity.SUCCESS,
            ),
            AuditLog(
                user_id=acc_user.id,
                actor_name=acc_user.full_name,
                role=acc_user.role,
                module="billing",
                action="CREATE_INVOICE",
                target_table="invoices",
                target_id=iv1_no,
                detail=f"ออกใบกำกับภาษี {iv1_no} มูลค่า ฿{iv1_grand:,.2f} (VAT ฿{iv1_vat:,.2f})",
                ip_address="127.0.0.1",
                severity=AuditSeverity.SUCCESS,
            ),
        ]
    )
    session.add(
        SystemBackup(
            filename="msb-backup-20261206-0830.sql",
            file_size_kb=Decimal("48.50"),
            backup_type=BackupType.AUTO_DAILY,
            note="สำรองข้อมูลเริ่มต้นระบบ Mungkang Stock Billing",
            created_by=admin_user.id,
        )
    )


def run_seed() -> None:
    """Create tables (if missing) and populate initial demo data idempotently."""
    create_db_and_tables()
    with Session(engine) as session:
        users = seed_users(session)
        categories = seed_categories(session)
        products = seed_products_and_lots(session, categories, users[UserRole.STORE])
        customers = seed_customers(session)
        seed_sample_documents(session, users, customers, products)
        session.commit()

        low_stock_count = sum(1 for p, _ in products.values() if p.is_low_stock)
        print("=" * 64)
        print("Mungkang Stock Billing (MSB) — SQLModel Seed Completed!")
        print("=" * 64)
        print(f"Users seeded      : {len(users)} roles (password: {DEFAULT_DEMO_PASSWORD})")
        for role, u in users.items():
            print(f"  - [{role.value:14s}] {u.email:24s} ({u.full_name})")
        print(f"Categories seeded : {len(categories)}")
        print(f"Products seeded   : {len(products)} (Low stock alerts: {low_stock_count})")
        print(f"Customers seeded  : {len(customers)}")
        print("Sample documents  : QT-202612-001, DO-202612-001, IV-202612-001, IV-202612-002, IV-202512-001")
        print("=" * 64)


if __name__ == "__main__":
    run_seed()
