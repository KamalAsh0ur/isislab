import sqlite3
import pandas as pd
import math
import sys
import os

DB_PATH = r's:\isislab\opensylab.db'
EXCEL_PATH = r's:\isislab\iso.xlsx'

def get_or_create(conn, table, name_col, value, extra_cols=None):
    if pd.isna(value) or not str(value).strip():
        return None
    val = str(value).strip()
    
    cur = conn.cursor()
    cur.execute(f"SELECT id FROM {table} WHERE {name_col} = ?", (val,))
    row = cur.fetchone()
    if row:
        return row[0]
        
    cols = [name_col]
    vals = [val]
    if extra_cols:
        for k, v in extra_cols.items():
            cols.append(k)
            vals.append(v)
            
    placeholders = ', '.join(['?'] * len(vals))
    col_str = ', '.join(cols)
    cur.execute(f"INSERT INTO {table} ({col_str}) VALUES ({placeholders})", vals)
    conn.commit()
    return cur.lastrowid

def main():
    print("Connecting to DB...")
    conn = sqlite3.connect(DB_PATH)
    
    print("Checking Database Integrity...")
    cur = conn.cursor()
    cur.execute("PRAGMA integrity_check;")
    integrity = cur.fetchone()[0]
    if integrity.lower() != 'ok':
        print(f"FATAL: Database integrity check failed: {integrity}")
        sys.exit(1)
        
    cur.execute("PRAGMA foreign_key_check;")
    fk_check = cur.fetchall()
    if fk_check:
        print(f"FATAL: Foreign key constraint failures found: {fk_check}")
        sys.exit(1)
    print("Integrity checks passed!")
    
    print("Loading Excel...")
    xl = pd.ExcelFile(EXCEL_PATH)
    df = xl.parse('Master Reference Library')
    
    imported = 0
    skipped = 0
    
    for idx, row in df.iterrows():
        test_code = str(row.get('Test Code', '')).strip()
        if not test_code or pd.isna(row.get('Test Code')):
            continue
            
        name_en = row.get('English Name', '')
        name_ar = row.get('Arabic Name', '')
        department = row.get('Department', '')
        specimen = row.get('Specimen', '')
        result_type = row.get('Result Type', 'NUMERIC_INTERVAL')
        
        # 1. Upsert Test
        cur = conn.cursor()
        cur.execute("SELECT id FROM test_definitions WHERE test_code = ?", (test_code,))
        test_row = cur.fetchone()
        if not test_row:
            cur.execute("""
                INSERT INTO test_definitions (test_code, name_en, name_ar, department, is_active, result_type)
                VALUES (?, ?, ?, ?, 1, ?)
            """, (test_code, name_en, name_ar, department, result_type))
            test_id = cur.lastrowid
        else:
            test_id = test_row[0]
            
        # 2. Get/Create Dimensions
        specimen_id = get_or_create(conn, 'specimen_types', 'code', specimen, {'name_en': specimen})
        method_name = row.get('Method')
        method_id = get_or_create(conn, 'methods', 'code', method_name, {'name': method_name} if method_name else None)
        unit_name = row.get('Reference Unit')
        unit_id = get_or_create(conn, 'units', 'code', unit_name, {'name': unit_name} if unit_name else None)
        
        source = row.get('Source', 'MASTER_LIBRARY')
        source_id = get_or_create(conn, 'reference_sources', 'source_name', source)
        
        # 3. Create Reference Interval
        # Check idempotency
        sex = row.get('Sex', 'ANY')
        if pd.isna(sex): sex = 'ANY'
        
        min_age = row.get('Age From')
        max_age = row.get('Age To')
        min_age = int(min_age) if not pd.isna(min_age) else None
        max_age = int(max_age) if not pd.isna(max_age) else None
        
        ref_min = row.get('Reference Min')
        ref_max = row.get('Reference Max')
        ref_min = float(ref_min) if not pd.isna(ref_min) else None
        ref_max = float(ref_max) if not pd.isna(ref_max) else None
        
        ref_text = row.get('Reference Text')
        ref_text = str(ref_text) if not pd.isna(ref_text) else None
        
        ref_type = row.get('Reference Type', 'NUMERIC_INTERVAL')
        if pd.isna(ref_type): ref_type = 'NUMERIC_INTERVAL'
        
        cur.execute("""
            SELECT id FROM reference_intervals 
            WHERE test_id = ? AND IFNULL(specimen_type_id, -1) = ? AND IFNULL(method_id, -1) = ? 
            AND sex = ? AND IFNULL(min_age_days, -1) = ? AND IFNULL(max_age_days, -1) = ?
        """, (test_id, specimen_id or -1, method_id or -1, sex, min_age or -1, max_age or -1))
        
        if cur.fetchone():
            skipped += 1
            continue
            
        cur.execute("""
            INSERT INTO reference_intervals (
                test_id, specimen_type_id, method_id, reference_type, sex, min_age_days, max_age_days,
                ref_min, ref_max, ref_text, unit_id, status, source_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REFERENCE_LIBRARY', ?)
        """, (test_id, specimen_id, method_id, ref_type, sex, min_age, max_age, ref_min, ref_max, ref_text, unit_id, source_id))
        
        imported += 1
        
    conn.commit()
    print(f"Import Complete! Imported: {imported}, Skipped (Existing): {skipped}")
    
if __name__ == '__main__':
    main()
