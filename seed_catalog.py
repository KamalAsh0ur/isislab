import sqlite3

db_path = "s:/openSylab/opensylab.db"
conn = sqlite3.connect(db_path)
c = conn.cursor()

try:
    c.execute("DELETE FROM profile_tests")
    c.execute("DELETE FROM test_profiles")
    c.execute("DELETE FROM test_definitions")
except Exception:
    pass

tests = [
    # Hematology
    ('WBC', 'White Blood Cells', 'كرات الدم البيضاء', '10^3/uL', 'Hematology', 'NUMERIC'),
    ('RBC', 'Red Blood Cells', 'كرات الدم الحمراء', '10^6/uL', 'Hematology', 'NUMERIC'),
    ('HGB', 'Hemoglobin', 'الهيموجلوبين', 'g/dL', 'Hematology', 'NUMERIC'),
    ('HCT', 'Hematocrit', 'الهيماتوكريت', '%', 'Hematology', 'NUMERIC'),
    ('PLT', 'Platelets', 'الصفائح الدموية', '10^3/uL', 'Hematology', 'NUMERIC'),
    # Chemistry
    ('ALT', 'ALT (SGPT)', 'إنزيم الكبد ALT', 'U/L', 'Chemistry', 'NUMERIC'),
    ('AST', 'AST (SGOT)', 'إنزيم الكبد AST', 'U/L', 'Chemistry', 'NUMERIC'),
    ('ALB', 'Albumin', 'الألبومين', 'g/dL', 'Chemistry', 'NUMERIC'),
    ('BILIT', 'Total Bilirubin', 'الصفراء الكلية', 'mg/dL', 'Chemistry', 'NUMERIC'),
    # Microbiology
    ('UCULT', 'Urine Culture', 'مزرعة بول', '', 'Microbiology', 'CULTURE'),
    # Hormones
    ('TSH', 'Thyroid Stimulating Hormone', 'هرمون الغدة الدرقية', 'uIU/mL', 'Hormones', 'NUMERIC'),
    ('HCG_QUAL', 'Pregnancy Test (Qualitative)', 'اختبار حمل بالبول', '', 'Hormones', 'QUALITATIVE'),
    # Semen Analysis
    ('SEMEN_VOL', 'Semen Volume', 'الحجم', 'mL', 'Andrology', 'NUMERIC'),
    ('SEMEN_MOT', 'Progressive Motility', 'الحركة الأمامية', '%', 'Andrology', 'NUMERIC'),
]

for code, en, ar, unit, dept, rtype in tests:
    try:
        c.execute("""
            INSERT INTO test_definitions (test_code, name_en, name_ar, unit, department, is_active, result_type)
            VALUES (?, ?, ?, ?, ?, 1, ?)
        """, (code, en, ar, unit, dept, rtype))
    except Exception as e:
        # Fallback if the new columns aren't there yet in this DB file
        c.execute("""
            INSERT INTO test_definitions (test_code, name_en, name_ar, unit, department, is_active)
            VALUES (?, ?, ?, ?, ?, 1)
        """, (code, en, ar, unit, dept))

profiles = [
    ('CBC', 'Complete Blood Count', 'صورة دم كاملة', ['WBC', 'RBC', 'HGB', 'HCT', 'PLT']),
    ('LFT', 'Liver Function Tests', 'وظائف كبد', ['ALT', 'AST', 'ALB', 'BILIT']),
]

for code, en, ar, test_codes in profiles:
    c.execute("INSERT INTO test_profiles (profile_code, name_en, name_ar, is_active) VALUES (?, ?, ?, 1)", (code, en, ar))
    profile_id = c.lastrowid
    for t_code in test_codes:
        c.execute("SELECT id FROM test_definitions WHERE test_code = ?", (t_code,))
        t_id = c.fetchone()[0]
        c.execute("INSERT INTO profile_tests (profile_id, test_id) VALUES (?, ?)", (profile_id, t_id))

conn.commit()
conn.close()
print("Egyptian Laboratory Workload Catalog Seeded Successfully!")
