import sqlite3
import pandas as pd
import math
import sys
import os

DB_PATH = "opensylab.db"
EXCEL_PATH = "iso.xlsx"

def isnan(val):
    if isinstance(val, float) and math.isnan(val):
        return True
    return pd.isna(val)

def get_or_create(cursor, table, code_col, code_val, extra_cols=None):
    if isnan(code_val) or not str(code_val).strip():
        return None
    code_val = str(code_val).strip()
    
    cursor.execute(f"SELECT id FROM {table} WHERE {code_col} = ?", (code_val,))
    row = cursor.fetchone()
    if row:
        return row[0]
        
    cols = [code_col]
    vals = [code_val]
    if extra_cols:
        for k, v in extra_cols.items():
            if not isnan(v):
                cols.append(k)
                vals.append(v)
                
    placeholders = ",".join(["?"] * len(vals))
    col_str = ",".join(cols)
    cursor.execute(f"INSERT INTO {table} ({col_str}) VALUES ({placeholders})", tuple(vals))
    return cursor.lastrowid

def import_library():
    if not os.path.exists(DB_PATH):
        print(f"Error: Database {DB_PATH} not found.")
        sys.exit(1)
        
    if not os.path.exists(EXCEL_PATH):
        print(f"Error: Excel file {EXCEL_PATH} not found.")
        sys.exit(1)

    print("Connecting to database...")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # 1. Import Source Registry
    print("Importing Source Registry...")
    xl = pd.ExcelFile(EXCEL_PATH)
    if 'Source Registry' in xl.sheet_names:
        df_sources = xl.parse('Source Registry')
        for _, row in df_sources.iterrows():
            source_id = row.get('Source ID')
            if isnan(source_id):
                continue
            
            cursor.execute("SELECT id FROM reference_sources WHERE source_name = ?", (str(source_id).strip(),))
            if not cursor.fetchone():
                cursor.execute("""
                    INSERT INTO reference_sources (source_name, organization, document_title, document_version, publication_date, accessed_date, url, source_type)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    str(source_id).strip(),
                    str(row.get('Organization', '')) if not isnan(row.get('Organization')) else None,
                    str(row.get('Document Title', '')) if not isnan(row.get('Document Title')) else None,
                    str(row.get('Version', '')) if not isnan(row.get('Version')) else None,
                    str(row.get('Publication Date', '')) if not isnan(row.get('Publication Date')) else None,
                    str(row.get('Accessed Date', '')) if not isnan(row.get('Accessed Date')) else None,
                    str(row.get('URL', '')) if not isnan(row.get('URL')) else None,
                    str(row.get('Source Type', '')) if not isnan(row.get('Source Type')) else None
                ))
    
    # 2. Import Master Reference Library
    print("Importing Master Reference Library...")
    df_master = xl.parse('Master Reference Library')
    
    imported = 0
    skipped = 0
    
    for idx, row in df_master.iterrows():
        test_code = row.get('Test Code')
        if isnan(test_code) or not str(test_code).strip():
            skipped += 1
            continue
            
        test_code = str(test_code).strip()
        
        # Test Definition
        cursor.execute("SELECT id FROM test_definitions WHERE test_code = ?", (test_code,))
        test_row = cursor.fetchone()
        if not test_row:
            cursor.execute("""
                INSERT INTO test_definitions (test_code, name_ar, name_en, department, unit, is_active)
                VALUES (?, ?, ?, ?, ?, 1)
            """, (
                test_code,
                str(row.get('Arabic Name', '')) if not isnan(row.get('Arabic Name')) else None,
                str(row.get('English Name', '')) if not isnan(row.get('English Name')) else None,
                str(row.get('Department', '')) if not isnan(row.get('Department')) else None,
                str(row.get('Unit', '')) if not isnan(row.get('Unit')) else None
            ))
            test_id = cursor.lastrowid
        else:
            test_id = test_row[0]
            
        # Get/Create Specimen, Method, Unit
        specimen_id = get_or_create(cursor, "specimen_types", "code", row.get('Specimen'))
        method_id = get_or_create(cursor, "methods", "code", row.get('Method'))
        unit_id = get_or_create(cursor, "units", "code", row.get('Unit'))
        
        # Reference Source
        source_code = row.get('Source')
        source_id = None
        if not isnan(source_code):
            cursor.execute("SELECT id FROM reference_sources WHERE source_name = ?", (str(source_code).strip(),))
            s_row = cursor.fetchone()
            if s_row:
                source_id = s_row[0]
                
        # Resolve identity dimensions
        sex = str(row.get('Sex', 'ANY')).strip().upper()
        if sex not in ['MALE', 'FEMALE', 'ANY']:
            sex = 'ANY'
            
        pregnancy = str(row.get('Pregnancy/Context', 'NOT_APPLICABLE')).strip().upper()
        if pregnancy not in ['NOT_APPLICABLE', 'NOT_PREGNANT', 'PREGNANT', 'UNKNOWN']:
            pregnancy = 'NOT_APPLICABLE'
            
        ref_type = str(row.get('Reference Type', 'NUMERIC_INTERVAL')).strip().upper()
        
        min_age = row.get('Age From')
        max_age = row.get('Age To')
        
        # Check if identical reference interval exists (idempotency)
        cursor.execute("""
            SELECT id FROM reference_intervals 
            WHERE test_id = ? AND laboratory_id IS NULL
              AND IFNULL(specimen_type_id, -1) = ?
              AND IFNULL(method_id, -1) = ?
              AND sex = ? AND pregnancy_status = ? AND reference_type = ?
              AND IFNULL(min_age_days, -1) = ? AND IFNULL(max_age_days, -1) = ?
        """, (
            test_id,
            specimen_id if specimen_id else -1,
            method_id if method_id else -1,
            sex, pregnancy, ref_type,
            int(min_age) if not isnan(min_age) else -1,
            int(max_age) if not isnan(max_age) else -1
        ))
        
        if cursor.fetchone():
            skipped += 1
            continue
            
        status = str(row.get('Verification Status', 'REFERENCE_LIBRARY')).strip().upper()
        if status not in ['REFERENCE_LIBRARY', 'PENDING_VERIFICATION']:
            status = 'PENDING_VERIFICATION' # Safety downgrade
            
        cursor.execute("""
            INSERT INTO reference_intervals 
            (test_id, laboratory_id, specimen_type_id, method_id, sex, pregnancy_status, reference_type, 
             min_age_days, max_age_days, ref_min, ref_max, unit_id, ref_text, status, source_id, notes)
            VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            test_id,
            specimen_id,
            method_id,
            sex,
            pregnancy,
            ref_type,
            int(min_age) if not isnan(min_age) else None,
            int(max_age) if not isnan(max_age) else None,
            float(row.get('Reference Min')) if not isnan(row.get('Reference Min')) else None,
            float(row.get('Reference Max')) if not isnan(row.get('Reference Max')) else None,
            unit_id,
            str(row.get('Reference Text')) if not isnan(row.get('Reference Text')) else None,
            status,
            source_id,
            str(row.get('Notes')) if not isnan(row.get('Notes')) else None
        ))
            
        imported += 1

    conn.commit()
    conn.close()
    print(f"Import Summary: {imported} imported, {skipped} skipped/duplicate.")

if __name__ == "__main__":
    import_library()
