import os
import re
import json

src_dir = r"s:\isislab\frontend\src"
en_json_path = os.path.join(src_dir, "i18n", "en.json")
ar_json_path = os.path.join(src_dir, "i18n", "ar.json")

# Load existing JSONs
with open(en_json_path, 'r', encoding='utf-8') as f:
    en_json = json.load(f)
with open(ar_json_path, 'r', encoding='utf-8') as f:
    ar_json = json.load(f)

# Define strings to replace: "English Text" -> ("category.key", "Arabic Text")
translations = {
    # Dashboard / Layout
    "Dashboard": ("nav.dashboard", "لوحة القيادة"),
    
    # Common
    "Close": ("common.close", "إغلاق"),
    "Save": ("common.save", "حفظ"),
    "Cancel": ("common.cancel", "إلغاء"),
    "Edit": ("common.edit", "تعديل"),
    "Delete": ("common.delete", "حذف"),
    "View": ("common.view", "عرض"),
    "Next": ("common.next", "التالي"),
    "Previous": ("common.previous", "السابق"),
    "Loading...": ("common.loading", "جاري التحميل..."),
    "Actions": ("common.actions", "الإجراءات"),
    "Status": ("common.status", "الحالة"),
    "Date": ("common.date", "التاريخ"),
    "Description": ("common.description", "الوصف"),
    "Notes": ("common.notes", "ملاحظات"),
    "Results": ("common.results", "النتائج"),
    "Active": ("common.active", "نشط"),
    "Retry": ("common.retry", "إعادة المحاولة"),
    "Reload": ("common.reload", "إعادة التحميل"),
    "Showing": ("common.showing", "عرض"),
    
    # Orders
    "Create Order": ("orders.createOrder", "إنشاء طلب"),
    "Edit Order": ("orders.editOrder", "تعديل الطلب"),
    "Filter by Status": ("orders.filterStatus", "تصفية حسب الحالة"),
    "Filter by Priority": ("orders.filterPriority", "تصفية حسب الأولوية"),
    "Loading orders...": ("orders.loading", "جاري تحميل الطلبات..."),
    "No orders found": ("orders.noOrders", "لم يتم العثور على طلبات"),
    "Create your first order to get started": ("orders.createFirst", "أنشئ طلبك الأول للبدء"),
    "Order ID": ("orders.orderId", "معرف الطلب"),
    "Sample ID": ("orders.sampleId", "معرف العينة"),
    "Test Type": ("orders.testType", "نوع الاختبار"),
    "Priority": ("orders.priority", "الأولوية"),
    "Requested By": ("orders.requestedBy", "بواسطة"),
    "Requested Date": ("orders.requestedDate", "تاريخ الطلب"),
    "Loading samples...": ("orders.loadingSamples", "جاري تحميل العينات..."),
    "Notes": ("orders.notes", "ملاحظات"),
    
    # Patients
    "Manage and view all laboratory patients": ("patients.manageSubtitle", "إدارة وعرض جميع مرضى المختبر"),
    "No patients found matching your search.": ("patients.noSearchFound", "لم يتم العثور على مرضى يطابقون بحثك."),
    "Patient ID": ("patients.patientId", "معرف المريض"),
    "Name": ("patients.name", "الاسم"),
    "Sex": ("patients.sex", "الجنس"),
    "DOB": ("patients.dob", "تاريخ الميلاد"),
    "Date of Birth": ("patients.dateOfBirth", "تاريخ الميلاد"),
    "Phone": ("patients.phone", "الهاتف"),
    "Address": ("patients.address", "العنوان"),
    "Edit Profile": ("patients.editProfile", "تعديل الملف الشخصي"),
    "Visit History": ("patients.visitHistory", "تاريخ الزيارات"),
    "No visits recorded for this patient.": ("patients.noVisits", "لا توجد زيارات مسجلة لهذا المريض."),
    "View Orders": ("patients.viewOrders", "عرض الطلبات"),
    "Print Report": ("patients.printReport", "طباعة التقرير"),
    "Lab Trends": ("patients.labTrends", "مؤشرات المختبر"),
    "Patient Details": ("patients.patientDetails", "تفاصيل المريض"),
    "Back to Patients": ("patients.backToPatients", "العودة إلى المرضى"),
    
    # Results
    "Test Results": ("results.title", "نتائج الاختبارات"),
    "Create Result": ("results.createResult", "إنشاء نتيجة"),
    "Create New Test Result": ("results.createNew", "إنشاء نتيجة اختبار جديدة"),
    "Edit Test Result": ("results.editResult", "تعديل نتيجة الاختبار"),
    "Filter by Flag": ("results.filterFlag", "تصفية حسب العلامة"),
    "Loading results...": ("results.loading", "جاري تحميل النتائج..."),
    "No results found": ("results.noResults", "لم يتم العثور على نتائج"),
    "Test": ("results.test", "الاختبار"),
    "Test Parameter": ("results.testParameter", "معامل الاختبار"),
    "Test Parameters": ("results.testParameters", "معاملات الاختبار"),
    "Value": ("results.value", "القيمة"),
    "Unit": ("results.unit", "الوحدة"),
    "Reference": ("results.reference", "المرجع"),
    "Reference Range": ("results.referenceRange", "المدى المرجعي"),
    "Flag": ("results.flag", "العلامة"),
    "Comment": ("results.comment", "تعليق"),
    "Basic Information": ("results.basicInfo", "معلومات أساسية"),
    "Review Information": ("results.reviewInfo", "معلومات المراجعة"),
    "Post-Release Correction": ("results.postReleaseCorrection", "تصحيح بعد الإصدار"),
    "New Value": ("results.newValue", "قيمة جديدة"),
    "Reason for Correction": ("results.reasonCorrection", "سبب التصحيح"),
    
    # Samples
    "Create Sample": ("samples.createSample", "إنشاء عينة"),
    "Create New Sample": ("samples.createNew", "إنشاء عينة جديدة"),
    "Edit Sample": ("samples.editSample", "تعديل العينة"),
    "Print Barcode": ("samples.printBarcode", "طباعة الباركود"),
    "Patient Name": ("samples.patientName", "اسم المريض"),
    "Created": ("samples.created", "تاريخ الإنشاء"),
    "Scanning...": ("samples.scanning", "جاري المسح..."),
    
    # Inventory
    "Inventory Management": ("inventory.title", "إدارة المخزون"),
    "Add New Item": ("inventory.addNew", "إضافة عنصر جديد"),
    "Item Name": ("inventory.itemName", "اسم العنصر"),
    "Location": ("inventory.location", "الموقع"),
    "Expired": ("inventory.expired", "منتهي الصلاحية"),
    "Low Stock": ("inventory.lowStock", "مخزون منخفض"),
    "Expires Soon": ("inventory.expiresSoon", "ينتهي قريباً"),
    "Healthy": ("inventory.healthy", "جيد"),
    "No inventory items found.": ("inventory.noItems", "لم يتم العثور على عناصر في المخزون."),
    "Batch Number": ("inventory.batchNumber", "رقم الدفعة"),
    "Reorder Level": ("inventory.reorderLevel", "مستوى إعادة الطلب"),
    "Expiration Date": ("inventory.expirationDate", "تاريخ انتهاء الصلاحية"),
    
    # Users & Audit
    "User Management": ("users.management", "إدارة المستخدمين"),
    "Manage system users and their roles": ("users.manageSubtitle", "إدارة مستخدمي النظام وأدوارهم"),
    "Username": ("users.username", "اسم المستخدم"),
    "Full Name": ("users.fullName", "الاسم الكامل"),
    "Email": ("users.email", "البريد الإلكتروني"),
    "Role": ("users.role", "الدور"),
    "Last Login": ("users.lastLogin", "آخر تسجيل دخول"),
    "Export CSV": ("audit.exportCsv", "تصدير CSV"),
    "System activity audit trail for compliance and monitoring": ("audit.subtitle", "مسار تدقيق نشاط النظام للامتثال والمراقبة"),
    "Action": ("audit.action", "الإجراء"),
    "Entity": ("audit.entity", "الكيان"),
    "Entity ID": ("audit.entityId", "معرف الكيان"),
    "Details": ("audit.details", "التفاصيل"),
    "Timestamp": ("audit.timestamp", "الطابع الزمني"),
    "Limit": ("audit.limit", "الحد"),
    "Reset": ("audit.reset", "إعادة ضبط"),
    "Apply Filters": ("audit.applyFilters", "تطبيق الفلاتر"),
    "No audit entries found": ("audit.noEntries", "لم يتم العثور على إدخالات تدقيق"),
    
    # Catalog
    "Included Tests": ("catalog.includedTests", "الاختبارات المشمولة"),
    "Select the test definitions to include in this profile.": ("catalog.selectDefs", "حدد تعريفات الاختبار لإدراجها في هذا الملف الشخصي."),
    "Lab Settings": ("catalog.labSettings", "إعدادات المختبر"),
    "Result Type": ("catalog.resultType", "نوع النتيجة"),
    "Numeric": ("catalog.numeric", "رقمي"),
    "Text": ("catalog.text", "نصي"),
    "Calculated": ("catalog.calculated", "محسوب"),
    "Specimen": ("catalog.specimen", "العينة"),
    "Container": ("catalog.container", "الحاوية"),
    "Method": ("catalog.method", "الطريقة"),
    
    # Modals / Misc
    "New Visit": ("visits.newVisit", "زيارة جديدة"),
    "Physician": ("visits.physician", "الطبيب"),
    "Clinical Notes": ("visits.clinicalNotes", "ملاحظات سريرية"),
    "Laboratory Information System": ("login.title", "نظام معلومات المختبر"),
    "Simplifying Labs. Empowering Care.": ("login.subtitle", "تبسيط المختبرات. تمكين الرعاية."),
    
    # Report / Print
    "Laboratory Results": ("reports.labResults", "نتائج المختبر"),
    "No finalized results available for this visit.": ("reports.noFinalized", "لا توجد نتائج نهائية متاحة لهذه الزيارة."),
    "Analyzed By": ("reports.analyzedBy", "حللت بواسطة"),
    "Laboratory Technician": ("reports.labTech", "فني مختبر"),
    "Approved By": ("reports.approvedBy", "اعتمد بواسطة"),
    "Medical Pathologist": ("reports.pathologist", "أخصائي علم الأمراض"),
    "Report Audit Log": ("reports.auditLog", "سجل تدقيق التقارير"),
    "No reports generated yet": ("reports.noReports", "لم يتم إنشاء تقارير بعد"),
    "Report ID": ("reports.reportId", "معرف التقرير"),
    "Type": ("reports.type", "النوع"),
    "Generated By": ("reports.generatedBy", "أنشئ بواسطة"),
    "Re-Print": ("reports.reprint", "إعادة طباعة")
}

# Update JSON dictionaries
for eng, (key, arab) in translations.items():
    parts = key.split('.')
    cat = parts[0]
    sub = parts[1]
    
    if cat not in en_json:
        en_json[cat] = {}
    if cat not in ar_json:
        ar_json[cat] = {}
        
    en_json[cat][sub] = eng
    ar_json[cat][sub] = arab

# Write JSONs
with open(en_json_path, 'w', encoding='utf-8') as f:
    json.dump(en_json, f, indent=2, ensure_ascii=False)
with open(ar_json_path, 'w', encoding='utf-8') as f:
    json.dump(ar_json, f, indent=2, ensure_ascii=False)

print("JSON files updated.")

# Now patch the TSX files
for root, dirs, files in os.walk(src_dir):
    for file in files:
        if file.endswith('.tsx') or file.endswith('.ts'):
            path = os.path.join(root, file)
            with open(path, 'r', encoding='utf-8') as f:
                content = f.read()
                
            original_content = content
            
            # Insert import if missing and replacements are needed
            needs_import = False
            for eng, (key, _) in translations.items():
                if f">{eng}<" in content or f"> {eng} <" in content or f"> {eng}<" in content or f">{eng} <" in content:
                    needs_import = True
                    break
                # Check for quotes
                if f'"{eng}"' in content or f"'{eng}'" in content:
                    needs_import = True
                    break
            
            if not needs_import:
                continue
                
            # If needs translation, ensure hook exists inside component body
            # This is tricky using regex, we'll just replace the occurrences.
            # But the component NEEDS `const { t } = useTranslation();`
            
            if "useTranslation" not in content:
                content = content.replace("import React", "import { useTranslation } from 'react-i18next';\nimport React")
                if "import { useTranslation }" not in content:
                    content = "import { useTranslation } from 'react-i18next';\n" + content
                    
            # Try to inject `const { t } = useTranslation();` after `export const ... = () => {`
            if "const { t } = " not in content:
                content = re.sub(r'(export const [A-Za-z0-9_]+:?.*? = \([^)]*\).*?=>\s*\{)', r'\1\n  const { t } = useTranslation();\n', content)
                content = re.sub(r'(export default function [A-Za-z0-9_]+\([^)]*\).*?\{)', r'\1\n  const { t } = useTranslation();\n', content)
            
            # Now replace strings
            for eng, (key, _) in translations.items():
                # Text nodes: >Text< -> >{t('key')}<
                content = content.replace(f">{eng}<", f">{{t('{key}')}}<")
                content = content.replace(f"> {eng} <", f"> {{t('{key}')}} <")
                content = content.replace(f"> {eng}<", f"> {{t('{key}')}}<")
                content = content.replace(f">{eng} <", f">{{t('{key}')}} <")
                
                # Double quotes placeholder or label: ="Text" -> ={t('key')}
                # This regex avoids replacing imports or className
                content = re.sub(rf'([a-zA-Z]+)="{eng}"', rf'\1={{t(\'{key}\')}}', content)
                
                # Single quotes or inline: 'Text' -> t('key')
                # Only if inside `{}` or ternary, but it's hard to distinguish.
                # Let's replace ternary string returns: ? 'Text' : -> ? t('key') :
                content = content.replace(f"? '{eng}' :", f"? t('{key}') :")
                content = content.replace(f": '{eng}'", f": t('{key}')")
                content = content.replace(f"? \"{eng}\" :", f"? t('{key}') :")
                content = content.replace(f": \"{eng}\"", f": t('{key}')")

            if content != original_content:
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(content)
                print(f"Patched: {path}")

print("Localization script finished.")
