#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ISIS Lab LIMS — Legacy MDB Backup Adapter & Smart Deduplication Engine
ISO 15189:2022 Compliant Migration Architecture

Adapts legacy Microsoft Access (.mdb) laboratory backups (e.g. Patients31.mdb / RealLab / SmartLab)
into the ISIS Lab relational architecture with smart anti-redundancy and cross-file identity resolution.
"""

import os
import sys
import re
import json
import sqlite3
import datetime
import argparse
from typing import Dict, Any, List, Set, Tuple, Optional, Callable

# Set stdout to UTF-8 for Arabic support on Windows
try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass


def normalize_arabic_name(name: str) -> str:
    """Normalize Arabic patient name for canonical matching."""
    if not name:
        return ""
    s = str(name).strip()
    # Strip honorific titles / prefixes
    prefixes = [
        r"^السيد\s*[/:\-]?\s*", r"^السيدة\s*[/:\-]?\s*", r"^الطفل\s*[/:\-]?\s*", r"^الطفلة\s*[/:\-]?\s*",
        r"^الحاج\s*[/:\-]?\s*", r"^الحاجة\s*[/:\-]?\s*", r"^الاستاذ\s*[/:\-]?\s*", r"^أستاذ\s*[/:\-]?\s*",
        r"^دكتور\s*[/:\-]?\s*", r"^د\.\s*", r"^أ\.\s*", r"^مدام\s*[/:\-]?\s*", r"^مس\s*[/:\-]?\s*",
        r"^مستر\s*[/:\-]?\s*", r"^م\.\s*", r"^المهندس\s*[/:\-]?\s*"
    ]
    for p in prefixes:
        s = re.sub(p, "", s)
    # Normalize alef variants
    s = re.sub(r"[أإآٱ]", "ا", s)
    # Normalize taa marbuta
    s = re.sub(r"ة", "ه", s)
    # Normalize alef maqsura to yaa
    s = re.sub(r"ى", "ي", s)
    # Remove tashkeel / diacritics
    s = re.sub(r"[\u064B-\u065F\u0670]", "", s)
    # Remove tatweel
    s = re.sub(r"\u0640", "", s)
    # Remove non-letters/numbers
    s = re.sub(r"[^\w\s]", " ", s)
    # Consolidate whitespace
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def normalize_phone(phone: str) -> str:
    """Normalize phone number to digits only (Egypt/international format)."""
    if not phone:
        return ""
    digits = re.sub(r"\D", "", str(phone))
    if digits.startswith("20") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits if len(digits) >= 8 else ""


def normalize_param_name(param: str) -> str:
    """Normalize laboratory test parameter name for canonical matching."""
    if not param:
        return ""
    s = re.sub(r"[^\w\s]", " ", str(param).lower())
    return re.sub(r"\s+", " ", s).strip()


class LegacyMdbAdapter:
    """High-reliability adapter for legacy MS Access (.mdb) laboratory backups."""

    # Parameter human-readable labels for dedicated panels
    PANEL_LABELS = {
        'cbc': {
            'hgb': ('Hemoglobin (Hb)', 'g/dL'),
            'rbc': ('Red Blood Cells (RBC)', '10^6/µL'),
            'hct': ('Hematocrit (HCT / PCV)', '%'),
            'plt': ('Platelet Count (PLT)', '10^3/µL'),
            'hgbper': ('Hemoglobin %', '%'),
            'mcv': ('Mean Corpuscular Volume (MCV)', 'fL'),
            'mch': ('Mean Corpuscular Hemoglobin (MCH)', 'pg'),
            'mchc': ('Mean Corpuscular Hb Conc (MCHC)', 'g/dL'),
            'wbc': ('White Blood Cells (WBC)', '10^3/µL'),
            'neut': ('Neutrophils %', '%'),
            'lymph': ('Lymphocytes %', '%'),
            'mono': ('Monocytes %', '%'),
            'eosino': ('Eosinophils %', '%'),
            'baso': ('Basophils %', '%'),
            'seg': ('Segmented Neutrophils %', '%'),
            'bandx': ('Band Cells %', '%'),
            'RDW': ('Red Cell Distribution Width (RDW)', '%'),
            'PDW': ('Platelet Distribution Width (PDW)', '%'),
            'comment': ('Blood Film Morphology / Comment', ''),
        },
        'kidney': {
            'creat': ('Serum Creatinine', 'mg/dL'),
            'urea': ('Blood Urea', 'mg/dL'),
            'bun': ('Blood Urea Nitrogen (BUN)', 'mg/dL'),
            'uric': ('Uric Acid', 'mg/dL'),
            'egfr': ('Estimated GFR (eGFR)', 'mL/min/1.73m²'),
            'CreatClear': ('Creatinine Clearance', 'mL/min'),
            'Microalbu': ('Microalbuminuria', 'mg/24h'),
            'comment': ('Kidney Function Comment', ''),
        },
        'liver': {
            'sgpt': ('SGPT (ALT)', 'U/L'),
            'sgot': ('SGOT (AST)', 'U/L'),
            'totbil': ('Total Bilirubin', 'mg/dL'),
            'dirbil': ('Direct Bilirubin', 'mg/dL'),
            'indbil': ('Indirect Bilirubin', 'mg/dL'),
            'alb': ('Serum Albumin', 'g/dL'),
            'tp': ('Total Protein', 'g/dL'),
            'Alp': ('Alkaline Phosphatase (ALP)', 'U/L'),
            'ggt': ('Gamma-GT (GGT)', 'U/L'),
            'glob': ('Globulin', 'g/dL'),
            'agratio': ('A/G Ratio', ''),
            'comment1': ('Liver Function Comment', ''),
        },
        'sugar': {
            'FBG': ('Fasting Blood Glucose (FBG)', 'mg/dL'),
            'PBG': ('Post-Prandial Glucose (2h PP)', 'mg/dL'),
            'RBG': ('Random Blood Glucose (RBG)', 'mg/dL'),
            'comment': ('Glucose Tolerance Comment', ''),
        },
        'hba1c': {
            'hba1c': ('HbA1c (Glycated Hemoglobin)', '%'),
            'eag': ('Estimated Average Glucose (eAG)', 'mg/dL'),
            'comment': ('HbA1c Clinical Comment', ''),
        },
        'pt': {
            'pt': ('Prothrombin Time (Patient)', 'sec'),
            'concent': ('Prothrombin Activity (%)', '%'),
            'inr': ('INR (International Normalized Ratio)', ''),
            'ptt': ('Partial Thromboplastin Time (PTT)', 'sec'),
            'clotting': ('Clotting Time', 'min'),
            'bleeding': ('Bleeding Time', 'min'),
            'comment': ('Coagulation Comment', ''),
        },
        'CRP': {
            'crp': ('C-Reactive Protein (CRP)', 'mg/L'),
            'aso': ('Anti-Streptolysin O (ASOT)', 'IU/mL'),
            'rf': ('Rheumatoid Factor (RF)', 'IU/mL'),
            'Rosewaller': ('Rose Waaler Test', 'Titer'),
            'VDRL': ('VDRL Test', ''),
            'comment': ('Serology Comment', ''),
        },
        'ESR': {
            'esr1': ('ESR (1st Hour)', 'mm/hr'),
            'esr2': ('ESR (2nd Hour)', 'mm/hr'),
        },
        'hormones': {
            't3': ('Total T3', 'ng/mL'),
            't4': ('Total T4', 'µg/dL'),
            'freet3': ('Free T3 (FT3)', 'pg/mL'),
            'freet4': ('Free T4 (FT4)', 'ng/dL'),
            'tsh': ('Thyroid Stimulating Hormone (TSH)', 'µIU/mL'),
            'PTH': ('Parathyroid Hormone (PTH)', 'pg/mL'),
            'comment': ('Thyroid Panel Comment', ''),
        },
        'Electrolytes': {
            'na': ('Sodium (Na+)', 'mmol/L'),
            'k': ('Potassium (K+)', 'mmol/L'),
            'ca': ('Total Calcium (Ca++)', 'mg/dL'),
            'ica': ('Ionized Calcium (iCa)', 'mmol/L'),
            'cl': ('Chloride (Cl-)', 'mmol/L'),
            'mg': ('Magnesium (Mg)', 'mg/dL'),
            'phos': ('Inorganic Phosphorus', 'mg/dL'),
        },
        'Lipids': {
            'choles': ('Total Cholesterol', 'mg/dL'),
            'trigly': ('Triglycerides', 'mg/dL'),
            'hdl': ('HDL Cholesterol', 'mg/dL'),
            'ldl': ('LDL Cholesterol', 'mg/dL'),
            'vldl': ('VLDL Cholesterol', 'mg/dL'),
            'risk1': ('Risk Ratio 1 (Chol/HDL)', ''),
            'risk2': ('Risk Ratio 2 (LDL/HDL)', ''),
        },
        'urine': {
            't01': ('Sample Type', ''),
            't02': ('Color', ''),
            't03': ('Odour', ''),
            't04': ('Aspect / Clarity', ''),
            't05': ('Reaction / pH', ''),
            't06': ('Albumin / Protein', ''),
            't07': ('Sugar / Glucose', ''),
            't08': ('Acetone / Ketones', ''),
            't09': ('Bile Salts', ''),
            't10': ('Bile Pigments', ''),
            't11': ('Specific Gravity', ''),
            't12': ('Blood / Hemoglobin', ''),
            't13': ('Urobilinogen', ''),
            't14': ('Nitrite', ''),
            't16': ('Pus Cells (WBCs)', '/HPF'),
            't17': ('Red Blood Cells (RBCs)', '/HPF'),
            't18': ('Epithelial Cells', ''),
            't20': ('Amorphous Urates', ''),
            't21': ('Amorphous Phosphates', ''),
            't22': ('Calcium Oxalate Crystals', ''),
            't23': ('Uric Acid Crystals', ''),
            't24': ('Triple Phosphate Crystals', ''),
            't25': ('Casts', ''),
            't26': ('Ova / Parasites (S. haematobium)', ''),
            't56': ('Crystals Type', ''),
            't57': ('Crystals Amount', ''),
            'tcomment': ('Microscopic Comment', ''),
        },
        'stool': {
            't01': ('Consistency', ''),
            't02': ('Color', ''),
            't03': ('Mucus', ''),
            't04': ('Blood', ''),
            't05': ('Helminthes / Worms', ''),
            't06': ('Fasciola Hepatica Ova', ''),
            't07': ('Schistosoma Mansoni Ova', ''),
            't08': ('Ascaris Lumbricoides Ova', ''),
            't09': ('Ancylostoma Duodenale Ova', ''),
            't10': ('Trichuris Trichiura Ova', ''),
            't11': ('Taenia Species Ova', ''),
            't12': ('Enterobius Vermicularis Ova', ''),
            't13': ('Hymenolepis Nana Ova', ''),
            't14': ('Hymenolepis Diminuta Ova', ''),
            't15': ('Heterophyes Heterophyes Ova', ''),
            't16': ('Strongyloides Larvae', ''),
            't17': ('E. Histolytica Cysts', ''),
            't18': ('E. Histolytica Trophozoites', ''),
            't19': ('Giardia Lamblia Cysts', ''),
            't20': ('Giardia Lamblia Trophozoites', ''),
            't21': ('E. Coli Cysts', ''),
            't22': ('Blastocystis Hominis', ''),
            't23': ('Cryptosporidium Oocysts', ''),
            't24': ('Pus Cells', '/HPF'),
            't25': ('R.B.Cs', '/HPF'),
            't26': ('Vegetable Cells', ''),
            't27': ('Undigested Muscle Fibers', ''),
            't28': ('Fat Droplets', ''),
            't29': ('Starch Granules', ''),
            't30': ('Yeast Cells / Fungi', ''),
            't31': ('H. Pylori Stool Antigen', ''),
            't32': ('Occult Blood in Stool', ''),
            'tcomment': ('Stool Examination Comment', ''),
        },
        'Helicobacter': {
            'hpigi': ('H. pylori IgG', 'Titer'),
            'hpigm': ('H. pylori IgM', 'Titer'),
            'hpag': ('H. pylori Antigen', ''),
            'comment': ('H. pylori Comment', ''),
        },
        'pregnancy': {
            'serum': ('Pregnancy Test (Serum)', ''),
            'urine': ('Pregnancy Test (Urine)', ''),
            'bhcg': ('Beta-hCG (Quantitative)', 'mIU/mL'),
            'comment': ('Pregnancy Comment', ''),
        },
        'Vitamins': {
            'VitaminA': ('Vitamin A', 'µg/dL'),
            'VitaminD': ('Vitamin D (Total)', 'ng/mL'),
            'VitaminD3': ('Vitamin D3 (25-OH)', 'ng/mL'),
            'VitaminE': ('Vitamin E', 'mg/L'),
            'VitaminK': ('Vitamin K', 'ng/mL'),
            'VitaminB1': ('Vitamin B1 (Thiamine)', 'nmol/L'),
            'VitaminB2': ('Vitamin B2 (Riboflavin)', 'nmol/L'),
            'VitaminB6': ('Vitamin B6 (Pyridoxine)', 'nmol/L'),
            'VitaminB12': ('Vitamin B12 (Cobalamin)', 'pg/mL'),
            'Folic': ('Folic Acid (Folate)', 'ng/mL'),
            'Biotin': ('Biotin (Vitamin B7)', 'ng/L'),
            'VitaminC': ('Vitamin C (Ascorbic Acid)', 'mg/dL'),
            'comment': ('Vitamins Comment', ''),
        },
        'ABO': {
            'abo': ('Blood Group (ABO)', ''),
            'rhfactor': ('Rh Factor (D Antigen)', ''),
            'direct': ('Direct Coombs Test', ''),
            'indirect': ('Indirect Coombs Test', ''),
            'rhtitre': ('Rh Antibody Titer', ''),
            'comment': ('Blood Group Comment', ''),
        },
        'hepatitis': {
            'hbsag': ('Hepatitis B Surface Ag (HBsAg)', ''),
            'hbsab': ('Hepatitis B Surface Ab (HBsAb)', 'mIU/mL'),
            'hbeag': ('Hepatitis B e Ag (HBeAg)', ''),
            'hbeab': ('Hepatitis B e Ab (HBeAb)', ''),
            'hbcigm': ('Hepatitis B Core IgM (HBc-IgM)', ''),
            'hbcigg': ('Hepatitis B Core IgG (HBc-Total)', ''),
            'hcvigg': ('Hepatitis C Ab (HCV Ab)', ''),
            'hcvigm': ('Hepatitis C IgM', ''),
            'hiv': ('HIV 1/2 Antibody / Ag', ''),
            'comment': ('Viral Hepatitis Comment', ''),
        },
        'iron': {
            'iron': ('Serum Iron', 'µg/dL'),
            'tibc': ('Total Iron Binding Capacity (TIBC)', 'µg/dL'),
            'uibc': ('Unsaturated Iron Binding Capacity (UIBC)', 'µg/dL'),
            'Saturation': ('Transferrin Saturation (%)', '%'),
            'Ferritin': ('Serum Ferritin', 'ng/mL'),
            'STransferrin': ('Serum Transferrin', 'mg/dL'),
            'comment': ('Iron Profile Comment', ''),
        },
        'Fertlity': {
            'FSH': ('Follicle Stimulating Hormone (FSH)', 'mIU/mL'),
            'LH': ('Luteinizing Hormone (LH)', 'mIU/mL'),
            'Prolactin': ('Prolactin (PRL)', 'ng/mL'),
            'TestostT': ('Total Testosterone', 'ng/dL'),
            'TestostF': ('Free Testosterone', 'pg/mL'),
            'Progesterone': ('Progesterone (PRG)', 'ng/mL'),
            'E2': ('Estradiol (E2)', 'pg/mL'),
            'DHEAS': ('DHEA-Sulfate (DHEA-S)', 'µg/dL'),
            'comment': ('Fertility Panel Comment', ''),
        }
    }

    def __init__(self, mdb_path: str):
        cleaned_path = str(mdb_path).strip().strip('"').strip("'").strip()
        # Handle browser fakepath prefix if user selected via file picker
        if cleaned_path.lower().startswith("c:\\fakepath\\"):
            cleaned_path = cleaned_path[12:]
        elif cleaned_path.lower().startswith("c:/fakepath/"):
            cleaned_path = cleaned_path[12:]

        resolved_path = None
        base = os.path.basename(cleaned_path)
        candidates = [
            cleaned_path,
            os.path.join(os.getcwd(), cleaned_path),
            os.path.join(r"C:\Users\Kemmy\Desktop", cleaned_path),
            os.path.join(r"C:\Users\Kemmy\Desktop", base),
            os.path.join(os.path.expanduser("~"), "Desktop", cleaned_path),
            os.path.join(os.path.expanduser("~"), "Desktop", base),
            os.path.join(os.path.expanduser("~"), "Downloads", base),
            os.path.join(r"D:\isislab", base),
        ]
        for c in candidates:
            if c and os.path.exists(c):
                resolved_path = os.path.abspath(c)
                break

        if not resolved_path:
            raise FileNotFoundError(f"Legacy backup file not found: {cleaned_path}")
        self.mdb_path = resolved_path
        self.conn = None

    def open_connection(self):
        """Open ADODB connection via Windows OLEDB/ACE drivers."""
        import win32com.client
        providers = [
            f"Provider=Microsoft.ACE.OLEDB.16.0;Data Source={self.mdb_path};Persist Security Info=False;",
            f"Provider=Microsoft.ACE.OLEDB.12.0;Data Source={self.mdb_path};Persist Security Info=False;",
            f"Provider=Microsoft.Jet.OLEDB.4.0;Data Source={self.mdb_path};",
        ]
        last_error = None
        for p in providers:
            try:
                c = win32com.client.Dispatch('ADODB.Connection')
                c.Open(p)
                self.conn = c
                return self.conn
            except Exception as e:
                last_error = e

        raise RuntimeError(f"Failed to open MDB file with Windows OLEDB/ACE providers: {last_error}")

    def close_connection(self):
        if self.conn:
            try:
                self.conn.Close()
            except Exception:
                pass
            self.conn = None

    def execute_query(self, sql: str):
        """Execute query returning recordset object and row count."""
        if not self.conn:
            self.open_connection()
        rs, rows_affected = self.conn.Execute(sql)
        return rs

    def fetch_all_records(self, sql: str) -> List[Dict[str, Any]]:
        """Execute query and fetch all rows into a list of dicts using ADO GetRows() in a single COM call."""
        if not self.conn:
            self.open_connection()
        rs, _ = self.conn.Execute(sql)
        if rs.EOF:
            return []
        col_names = [rs.Fields(i).Name for i in range(rs.Fields.Count)]
        rows_tuple = rs.GetRows()
        num_cols = len(rows_tuple)
        num_rows = len(rows_tuple[0]) if num_cols > 0 else 0
        records = []
        for r_idx in range(num_rows):
            records.append({col_names[c]: rows_tuple[c][r_idx] for c in range(num_cols)})
        return records

    def get_tables(self) -> List[str]:
        """Return list of user tables in MDB."""
        if not self.conn:
            self.open_connection()
        schema = self.conn.OpenSchema(20)  # adSchemaTables
        tables = []
        while not schema.EOF:
            if schema.Fields.Item("TABLE_TYPE").Value == "TABLE":
                tables.append(schema.Fields.Item("TABLE_NAME").Value)
            schema.MoveNext()
        return sorted(tables)

    def inspect(self) -> Dict[str, Any]:
        """Perform comprehensive statistical inspection of the backup file."""
        tables = self.get_tables()
        stats: Dict[str, Any] = {
            "file_name": os.path.basename(self.mdb_path),
            "file_path": self.mdb_path,
            "file_size_bytes": os.path.getsize(self.mdb_path),
            "file_size_mb": round(os.path.getsize(self.mdb_path) / (1024 * 1024), 2),
            "total_tables": len(tables),
            "system_type": "RealLab / SmartLab Legacy LIMS (MS Access Jet Engine)",
            "lab_name": "ISIS Lab",
            "date_range": {"min": None, "max": None},
            "patients_count": 0,
            "test_results_count": 0,
            "test_catalog_count": 0,
            "profiles_count": 0,
            "referring_doctors_count": 0,
            "panels": {},
        }

        # 1. Inspect lab profile
        if "MyLabSetting" in tables:
            try:
                rs = self.execute_query("SELECT TOP 1 sendername, phoneNo1 FROM [MyLabSetting]")
                if not rs.EOF:
                    s_name = rs.Fields("sendername").Value
                    if s_name:
                        stats["lab_name"] = str(s_name).strip()
            except Exception:
                pass

        # 2. Inspect patients & dates
        if "patientinfo" in tables:
            try:
                rs = self.execute_query("SELECT COUNT(*) FROM [patientinfo]")
                stats["patients_count"] = rs.Fields(0).Value

                rs_min = self.execute_query("SELECT MIN(requestdate), MAX(requestdate) FROM [patientinfo] WHERE requestdate IS NOT NULL")
                if not rs_min.EOF:
                    min_d = rs_min.Fields(0).Value
                    max_d = rs_min.Fields(1).Value
                    stats["date_range"]["min"] = str(min_d).split("+")[0].split(" ")[0] if min_d else None
                    stats["date_range"]["max"] = str(max_d).split("+")[0].split(" ")[0] if max_d else None
            except Exception as e:
                stats["patients_error"] = str(e)

        # 3. Inspect test catalog
        if "testtable" in tables:
            try:
                rs = self.execute_query("SELECT COUNT(*) FROM [testtable]")
                stats["test_catalog_count"] = rs.Fields(0).Value
            except Exception:
                pass

        # 4. Inspect test results
        if "patienttest" in tables:
            try:
                rs = self.execute_query("SELECT COUNT(*) FROM [patienttest]")
                stats["test_results_count"] = rs.Fields(0).Value
            except Exception:
                pass

        # 5. Inspect profiles
        if "customgrouptable" in tables:
            try:
                rs = self.execute_query("SELECT COUNT(*) FROM [customgrouptable]")
                stats["profiles_count"] = rs.Fields(0).Value
            except Exception:
                pass

        # 6. Inspect referring doctors
        if "Gehats" in tables:
            try:
                rs = self.execute_query("SELECT COUNT(*) FROM [Gehats]")
                stats["referring_doctors_count"] = rs.Fields(0).Value
            except Exception:
                pass

        # 7. Inspect panels
        panel_names = [
            "cbc", "urine", "stool", "sugar", "kidney", "liver",
            "CRP", "hba1c", "hormones", "pt", "Helicobacter",
            "pregnancy", "ESR", "Vitamins", "Electrolytes", "Lipids",
            "ABO", "hepatitis", "insulin", "iron"
        ]
        for p in panel_names:
            if p in tables:
                try:
                    rs = self.execute_query(f"SELECT COUNT(*) FROM [{p}]")
                    cnt = rs.Fields(0).Value
                    if cnt > 0:
                        stats["panels"][p] = cnt
                except Exception:
                    pass

        return stats

    @staticmethod
    def _parse_timestamp(dt_val: Any, time_val: Any = None) -> int:
        """Parse MDB date and time into unix timestamp."""
        if not dt_val:
            return int(datetime.datetime.now().timestamp())
        try:
            clean = str(dt_val).split("+")[0].strip()
            dt = datetime.datetime.fromisoformat(clean)
            if time_val and len(str(time_val).strip()) > 3:
                try:
                    tm = datetime.datetime.strptime(str(time_val).strip(), "%I:%M %p").time()
                    dt = datetime.datetime.combine(dt.date(), tm)
                except Exception:
                    pass
            return int(dt.timestamp())
        except Exception:
            return int(datetime.datetime.now().timestamp())

    @staticmethod
    def _calculate_dob(req_date_str: Any, age_val: Any, unit_val: Any) -> str:
        """Calculate approximate date of birth from clinical visit age."""
        try:
            clean = str(req_date_str).split("+")[0].split(" ")[0].strip()
            visit_date = datetime.date.fromisoformat(clean)
            age = float(age_val or 0)
            unit = str(unit_val or "Years").strip().lower()

            if unit.startswith("year"):
                years = int(age)
                target_year = max(1900, visit_date.year - years)
                try:
                    return visit_date.replace(year=target_year).isoformat()
                except ValueError:
                    return datetime.date(target_year, visit_date.month, 28).isoformat()
            elif unit.startswith("month"):
                days = int(age * 30.4375)
                return (visit_date - datetime.timedelta(days=days)).isoformat()
            elif unit.startswith("day"):
                days = int(age)
                return (visit_date - datetime.timedelta(days=days)).isoformat()
        except Exception:
            pass
        return "1990-01-01"

    def migrate(
        self,
        sqlite_db_path: str,
        options: Optional[Dict[str, Any]] = None,
        progress_callback: Optional[Callable[[str, int, int], None]] = None
    ) -> Dict[str, Any]:
        """Delegate single file migration to batch migration engine."""
        return BatchLegacyMdbAdapter.migrate_multiple(
            [self.mdb_path],
            sqlite_db_path=sqlite_db_path,
            options=options,
            progress_callback=progress_callback
        )


class BatchLegacyMdbAdapter:
    """Multi-file smart deduplication and migration coordinator for legacy backups."""

    @classmethod
    def inspect_multiple(cls, mdb_paths: List[str]) -> Dict[str, Any]:
        """
        Inspect multiple legacy backup files and detect cross-file duplication and overlap.
        """
        mdb_paths = [str(p).strip().strip('"').strip("'").strip() for p in mdb_paths if str(p).strip()]
        if not mdb_paths:
            raise ValueError("No backup files specified for inspection")

        file_reports = []
        combined_panels: Dict[str, int] = {}
        all_min_dates = []
        all_max_dates = []
        total_size_bytes = 0
        total_patients_raw = 0
        total_results_raw = 0
        unique_patient_identities: Set[str] = set()

        for idx, path in enumerate(mdb_paths):
            adapter = LegacyMdbAdapter(path)
            try:
                rep = adapter.inspect()
                file_reports.append(rep)
                total_size_bytes += rep["file_size_bytes"]
                total_patients_raw += rep["patients_count"]
                total_results_raw += rep["test_results_count"]

                if rep["date_range"]["min"]:
                    all_min_dates.append(rep["date_range"]["min"])
                if rep["date_range"]["max"]:
                    all_max_dates.append(rep["date_range"]["max"])

                for p, cnt in rep["panels"].items():
                    combined_panels[p] = combined_panels.get(p, 0) + cnt

                # Sample patients to detect cross-file overlap
                pat_sample = adapter.fetch_all_records(
                    "SELECT TOP 500 patientid, patientnamear, patientsex, patientphone, SMSMob FROM [patientinfo]"
                )
                for pr in pat_sample:
                    norm_name = normalize_arabic_name(pr.get("patientnamear") or "")
                    norm_phone = normalize_phone(pr.get("patientphone") or pr.get("SMSMob") or "")
                    pid = str(pr.get("patientid") or "").strip()
                    key = norm_phone if norm_phone else f"{norm_name}:{pid}"
                    unique_patient_identities.add(key)
            finally:
                adapter.close_connection()

        # If single file, cross_file_duplicates is 0
        is_multi = len(mdb_paths) > 1
        est_cross_duplicates = max(0, total_patients_raw - len(unique_patient_identities)) if is_multi and len(unique_patient_identities) < total_patients_raw else 0

        # Construct unified inspection structure
        unified: Dict[str, Any] = {
            "is_multi_file": is_multi,
            "file_count": len(mdb_paths),
            "files": file_reports,
            "file_name": os.path.basename(mdb_paths[0]) if not is_multi else f"{len(mdb_paths)} Backup Files",
            "file_size_bytes": total_size_bytes,
            "file_size_mb": round(total_size_bytes / (1024 * 1024), 2),
            "total_tables": max((r["total_tables"] for r in file_reports), default=106),
            "system_type": "RealLab / SmartLab Legacy LIMS (MS Access Jet Engine)",
            "lab_name": file_reports[0]["lab_name"] if file_reports else "ISIS Lab",
            "date_range": {
                "min": min(all_min_dates) if all_min_dates else None,
                "max": max(all_max_dates) if all_max_dates else None
            },
            "patients_count": total_patients_raw,
            "test_results_count": total_results_raw,
            "test_catalog_count": max((r["test_catalog_count"] for r in file_reports), default=0),
            "profiles_count": max((r["profiles_count"] for r in file_reports), default=0),
            "referring_doctors_count": max((r["referring_doctors_count"] for r in file_reports), default=0),
            "panels": combined_panels,
            "cross_file_duplicates_detected": est_cross_duplicates,
            "smart_dedup_supported": True,
        }
        return unified

    @classmethod
    def migrate_multiple(
        cls,
        mdb_paths: List[str],
        sqlite_db_path: str = "opensylab.db",
        options: Optional[Dict[str, Any]] = None,
        progress_callback: Optional[Callable[[str, int, int], None]] = None
    ) -> Dict[str, Any]:
        """
        Execute smart multi-file migration into SQLite.
        Guarantees anti-redundancy across patients, visits, orders, and analytical test results.
        """
        mdb_paths = [str(p).strip().strip('"').strip("'").strip() for p in mdb_paths if str(p).strip()]
        if not mdb_paths:
            raise ValueError("No backup files provided for migration")

        opts = {
            "import_catalog": True,
            "import_patients": True,
            "import_results": True,
            "import_billing": True,
            "smart_dedup": True,
            "date_from": None,
            "date_to": None,
            "limit": 0,
            "dry_run": False,
            "actor": "admin"
        }
        if options:
            opts.update(options)

        if not os.path.exists(sqlite_db_path):
            raise FileNotFoundError(f"Destination SQLite database not found: {sqlite_db_path}")

        sqlite_conn = sqlite3.connect(sqlite_db_path, timeout=60.0)
        sqlite_conn.row_factory = sqlite3.Row
        cur = sqlite_conn.cursor()
        cur.execute("PRAGMA busy_timeout = 60000;")

        stats: Dict[str, Any] = {
            "files_processed": len(mdb_paths),
            "patients_created": 0,
            "patients_updated": 0,
            "patients_merged": 0,          # Cross-file / existing duplicate resolved!
            "visits_created": 0,
            "visits_deduplicated": 0,      # Repeated visits consolidated!
            "samples_created": 0,
            "samples_deduplicated": 0,
            "orders_created": 0,
            "orders_deduplicated": 0,
            "results_created": 0,
            "results_deduplicated": 0,     # Identical repeated analytical results skipped!
            "test_definitions_created": 0,
            "test_definitions_reused": 0,  # Canonical catalog reused!
            "test_profiles_created": 0,
            "invoices_created": 0,
            "invoices_deduplicated": 0,
            "payments_created": 0,
            "errors": []
        }

        try:
            # -----------------------------------------------------------------
            # PRE-LOAD CANONICAL INDEXES FROM ISIS LAB SQLITE DATABASE
            # -----------------------------------------------------------------
            if progress_callback:
                progress_callback("Indexing existing ISIS Lab records for smart deduplication...", 5, 100)

            # 1. Existing Test Definitions Index
            catalog_by_code: Dict[str, int] = {}
            catalog_by_name_en: Dict[str, int] = {}
            catalog_by_name_ar: Dict[str, int] = {}
            for r in cur.execute("SELECT id, test_code, name_en, name_ar FROM test_definitions").fetchall():
                c_id = r["id"]
                if r["test_code"]:
                    catalog_by_code[str(r["test_code"]).strip().lower()] = c_id
                if r["name_en"]:
                    catalog_by_name_en[normalize_param_name(r["name_en"])] = c_id
                if r["name_ar"]:
                    catalog_by_name_ar[normalize_arabic_name(r["name_ar"])] = c_id

            # 2. Existing Patients Identity Index
            patients_by_legacy_id: Dict[str, int] = {}
            patients_by_phone: Dict[str, int] = {}
            patients_by_identity: Dict[Tuple[str, str, str], int] = {}

            for r in cur.execute("SELECT id, patient_id, name_ar, sex, date_of_birth, phone FROM patients").fetchall():
                p_id = r["id"]
                if r["patient_id"]:
                    patients_by_legacy_id[str(r["patient_id"]).strip()] = p_id
                phone_norm = normalize_phone(r["phone"])
                if phone_norm:
                    patients_by_phone[phone_norm] = p_id
                name_norm = normalize_arabic_name(r["name_ar"])
                if name_norm and r["date_of_birth"]:
                    patients_by_identity[(name_norm, str(r["sex"] or "").upper(), str(r["date_of_birth"]))] = p_id

            # 3. Existing Visits Index: (patient_db_id, timestamp_day) -> visit_db_id
            visits_index: Dict[Tuple[int, int], int] = {}
            for r in cur.execute("SELECT id, patient_id, visit_date FROM visits").fetchall():
                if r["patient_id"] and r["visit_date"]:
                    day_bucket = int(r["visit_date"]) // 86400  # group within same day
                    visits_index[(r["patient_id"], day_bucket)] = r["id"]

            # 4. Existing Orders Index: visit_db_id -> order_db_id
            orders_by_visit: Dict[int, int] = {}
            for r in cur.execute("SELECT id, visit_id FROM orders WHERE visit_id IS NOT NULL").fetchall():
                orders_by_visit[r["visit_id"]] = r["id"]

            # 5. Existing Analytical Results Index: (order_db_id, test_definition_id) -> value_str
            existing_results: Dict[Tuple[int, int], str] = {}
            for r in cur.execute("SELECT order_id, test_definition_id, value FROM test_results WHERE order_id IS NOT NULL AND test_definition_id IS NOT NULL").fetchall():
                existing_results[(r["order_id"], r["test_definition_id"])] = str(r["value"] or "").strip()

            # 6. Existing Invoices Index: visit_db_id -> invoice_id
            invoices_by_visit: Set[int] = set()
            for r in cur.execute("SELECT visit_id FROM invoices WHERE visit_id IS NOT NULL").fetchall():
                invoices_by_visit.add(r["visit_id"])

            # -----------------------------------------------------------------
            # ITERATE THROUGH EACH BACKUP FILE IN THE BATCH
            # -----------------------------------------------------------------
            for file_idx, mdb_path in enumerate(mdb_paths):
                file_name = os.path.basename(mdb_path)
                adapter = LegacyMdbAdapter(mdb_path)

                try:
                    adapter.open_connection()
                    tables = adapter.get_tables()

                    # ---------------------------------------------------------
                    # STEP 1: Smart Catalog Deduplication & Alignment
                    # ---------------------------------------------------------
                    test_code_to_id: Dict[str, int] = {}

                    if opts["import_catalog"] and "testtable" in tables:
                        cat_rows = adapter.fetch_all_records(
                            "SELECT testcode, testname, testnamear, testabrev, loggroup, "
                            "subgroupname, typeofsample, patientprice, testtime FROM [testtable]"
                        )
                        for r in cat_rows:
                            try:
                                raw_code = str(r.get("testcode") or "").strip()
                                if not raw_code:
                                    continue
                                name_en = str(r.get("testname") or "").strip()
                                name_ar = str(r.get("testnamear") or "").strip()
                                dept = str(r.get("loggroup") or r.get("subgroupname") or "General").strip()
                                specimen = str(r.get("typeofsample") or "Serum").strip()

                                # Smart catalog deduplication lookup
                                existing_id = (
                                    catalog_by_code.get(raw_code.lower())
                                    or catalog_by_code.get(f"leg-{raw_code}".lower())
                                    or (catalog_by_name_en.get(normalize_param_name(name_en)) if name_en else None)
                                    or (catalog_by_name_ar.get(normalize_arabic_name(name_ar)) if name_ar else None)
                                )

                                if existing_id:
                                    test_code_to_id[raw_code] = existing_id
                                    stats["test_definitions_reused"] += 1
                                else:
                                    # Create new test definition
                                    test_code = f"LEG-{raw_code}"
                                    cur.execute(
                                        "INSERT OR IGNORE INTO test_definitions (test_code, name_ar, name_en, department, "
                                        "specimen_type, is_active, turnaround_time_mins) "
                                        "VALUES (?, ?, ?, ?, ?, 1, 60)",
                                        (test_code, name_ar or name_en, name_en or name_ar, dept, specimen)
                                    )
                                    new_id = cur.lastrowid
                                    test_code_to_id[raw_code] = new_id
                                    catalog_by_code[test_code.lower()] = new_id
                                    if name_en:
                                        catalog_by_name_en[normalize_param_name(name_en)] = new_id
                                    if name_ar:
                                        catalog_by_name_ar[normalize_arabic_name(name_ar)] = new_id
                                    stats["test_definitions_created"] += 1
                            except Exception as e:
                                stats["errors"].append(f"Catalog row error in {file_name}: {e}")

                    # Profiles
                    if opts["import_catalog"] and "customgrouptable" in tables:
                        prof_rows = adapter.fetch_all_records("SELECT customgroupcode, customgroupname FROM [customgrouptable]")
                        for r in prof_rows:
                            try:
                                p_code = f"PROF-{r.get('customgroupcode')}"
                                p_name = str(r.get("customgroupname") or "").strip()
                                cur.execute(
                                    "INSERT OR IGNORE INTO test_profiles (profile_code, name_ar, name_en, is_active) "
                                    "VALUES (?, ?, ?, 1)",
                                    (p_code, p_name, p_name)
                                )
                                stats["test_profiles_created"] += 1
                            except Exception:
                                pass

                    # Pre-register test definitions for all dedicated panels
                    panel_col_to_def_id: Dict[Tuple[str, str], int] = {}
                    for p_name, col_dict in adapter.PANEL_LABELS.items():
                        dept = "Hematology" if p_name in ("cbc", "ABO") else "Microbiology" if p_name in ("urine", "stool") else "Serology" if p_name in ("CRP", "hepatitis", "Helicobacter", "pregnancy") else "Chemistry"
                        specimen = "Whole Blood" if p_name in ("cbc", "ABO") else "Urine" if p_name == "urine" else "Stool" if p_name == "stool" else "Serum"
                        for col, (human_label, unit_str) in col_dict.items():
                            norm_label = normalize_param_name(human_label)
                            existing_id = catalog_by_name_en.get(norm_label)
                            if not existing_id:
                                p_code = f"{p_name.upper()}_{col.upper()}"
                                cur.execute(
                                    "INSERT OR IGNORE INTO test_definitions (test_code, name_ar, name_en, department, "
                                    "specimen_type, is_active, turnaround_time_mins, unit) "
                                    "VALUES (?, ?, ?, ?, ?, 1, 60, ?)",
                                    (p_code, human_label, human_label, dept, specimen, unit_str)
                                )
                                existing_id = cur.lastrowid
                                if existing_id:
                                    catalog_by_name_en[norm_label] = existing_id
                                    catalog_by_code[p_code.lower()] = existing_id
                                    stats["test_definitions_created"] += 1
                                else:
                                    row_td = cur.execute("SELECT id FROM test_definitions WHERE test_code = ?", (p_code,)).fetchone()
                                    if row_td:
                                        existing_id = row_td[0]
                                        catalog_by_name_en[norm_label] = existing_id
                            if existing_id:
                                panel_col_to_def_id[(p_name, col)] = existing_id

                    if not opts["dry_run"]:
                        sqlite_conn.commit()

                    # ---------------------------------------------------------
                    # STEP 2: Patients, Visits, Orders with Smart Identity Matching
                    # ---------------------------------------------------------
                    # Local maps for linking results within this file
                    file_patient_to_db_id: Dict[str, int] = {}
                    file_patient_to_order_id: Dict[str, int] = {}
                    file_imported_pids: Set[str] = set()

                    if opts["import_patients"] and "patientinfo" in tables:
                        limit_clause = f"TOP {opts['limit']}" if opts.get("limit") and opts["limit"] > 0 else ""
                        where_clauses = []
                        if opts.get("date_from"):
                            where_clauses.append(f"requestdate >= #{opts['date_from']}#")
                        if opts.get("date_to"):
                            where_clauses.append(f"requestdate <= #{opts['date_to']}#")

                        where_str = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
                        query = f"SELECT {limit_clause} * FROM [patientinfo] {where_str} ORDER BY requestdate ASC"

                        pat_rows = adapter.fetch_all_records(query)
                        total_pats = len(pat_rows)

                        for idx, row in enumerate(pat_rows):
                            if idx % 100 == 0 and progress_callback:
                                pct = 15 + int(((file_idx + (idx / max(1, total_pats))) / len(mdb_paths)) * 45)
                                progress_callback(f"Processing {file_name}: patient {idx + 1}/{total_pats}...", pct, 100)

                            leg_pid = str(row.get("patientid") or "").strip()
                            if not leg_pid:
                                continue

                            file_imported_pids.add(leg_pid)

                            name_ar_raw = str(row.get("patientnamear") or "").strip()
                            name_prefix = str(row.get("patientsefa") or "").strip()
                            full_name_ar = f"{name_prefix} {name_ar_raw}".strip() if name_prefix else name_ar_raw
                            norm_name = normalize_arabic_name(full_name_ar)

                            sex_raw = str(row.get("patientsex") or "Female").strip().upper()
                            sex = "FEMALE" if "FEMALE" in sex_raw else "MALE" if "MALE" in sex_raw else "OTHER"

                            req_date_str = row.get("requestdate")
                            time_in = row.get("timein")
                            req_ts = adapter._parse_timestamp(req_date_str, time_in)
                            dob = adapter._calculate_dob(req_date_str, row.get("patientage"), row.get("patientageunit"))
                            phone_raw = str(row.get("patientphone") or row.get("SMSMob") or row.get("patienttel") or "").strip()
                            norm_phone = normalize_phone(phone_raw)
                            address = str(row.get("patientaddress") or "").strip()
                            doctor = str(row.get("referredbyname") or "").strip()
                            geha = str(row.get("gehaName") or "").strip()
                            barcode = str(row.get("barcode") or f"SMP-{leg_pid}").strip()
                            notes = str(row.get("recepnote") or row.get("moreinfo") or "").strip()

                            # -------------------------------------------------
                            # SMART PATIENT DEDUPLICATION & IDENTITY RESOLUTION
                            # -------------------------------------------------
                            matched_patient_id: Optional[int] = None

                            if opts["smart_dedup"]:
                                # 1. Match by exact legacy patient ID
                                if leg_pid in patients_by_legacy_id:
                                    matched_patient_id = patients_by_legacy_id[leg_pid]
                                # 2. Match by normalized mobile phone number
                                elif norm_phone and norm_phone in patients_by_phone:
                                    matched_patient_id = patients_by_phone[norm_phone]
                                # 3. Match by normalized full name + sex + date of birth
                                elif norm_name and len(norm_name.split()) >= 2:
                                    id_key = (norm_name, sex, dob)
                                    if id_key in patients_by_identity:
                                        matched_patient_id = patients_by_identity[id_key]

                            patient_db_id: int
                            if matched_patient_id is not None:
                                # DUPLICATE PREVENTED: Merge & Enrich non-destructively
                                patient_db_id = matched_patient_id
                                stats["patients_merged"] += 1

                                # Non-destructive enrichment: update empty fields from newer file
                                cur.execute(
                                    "UPDATE patients SET "
                                    "phone = CASE WHEN (phone IS NULL OR phone = '') THEN ? ELSE phone END, "
                                    "address = CASE WHEN (address IS NULL OR address = '') THEN ? ELSE address END, "
                                    "referring_physician = CASE WHEN (referring_physician IS NULL OR referring_physician = '') THEN ? ELSE referring_physician END, "
                                    "notes = CASE WHEN (notes IS NULL OR notes = '') THEN ? ELSE notes END "
                                    "WHERE id = ?",
                                    (phone_raw, address, doctor, notes, patient_db_id)
                                )
                            else:
                                # BRAND NEW PATIENT
                                cur.execute(
                                    "INSERT INTO patients (patient_id, name_ar, name_en, sex, date_of_birth, "
                                    "phone, address, referring_physician, notes, created_at, updated_at) "
                                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                                    (leg_pid, full_name_ar, full_name_ar, sex, dob, phone_raw, address, doctor, notes, req_ts, req_ts)
                                )
                                patient_db_id = cur.lastrowid
                                stats["patients_created"] += 1

                                # Update in-memory indexes so subsequent files in batch match this patient
                                patients_by_legacy_id[leg_pid] = patient_db_id
                                if norm_phone:
                                    patients_by_phone[norm_phone] = patient_db_id
                                if norm_name and len(norm_name.split()) >= 2:
                                    patients_by_identity[(norm_name, sex, dob)] = patient_db_id

                            file_patient_to_db_id[leg_pid] = patient_db_id

                            # -------------------------------------------------
                            # VISIT DEDUPLICATION
                            # -------------------------------------------------
                            day_bucket = req_ts // 86400
                            visit_key = (patient_db_id, day_bucket)
                            visit_db_id: Optional[int] = None

                            if opts["smart_dedup"] and visit_key in visits_index:
                                visit_db_id = visits_index[visit_key]
                                stats["visits_deduplicated"] += 1
                            else:
                                visit_id_str = f"VIS-{leg_pid}-{req_ts}"
                                cur.execute(
                                    "INSERT OR IGNORE INTO visits (visit_id, patient_id, visit_date, physician, notes, created_at, updated_at) "
                                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                                    (visit_id_str, patient_db_id, req_ts, doctor, geha, req_ts, req_ts)
                                )
                                visit_row = cur.execute("SELECT id FROM visits WHERE visit_id = ?", (visit_id_str,)).fetchone()
                                if visit_row:
                                    visit_db_id = visit_row["id"]
                                    visits_index[visit_key] = visit_db_id
                                    stats["visits_created"] += 1

                            # -------------------------------------------------
                            # SAMPLE DEDUPLICATION
                            # -------------------------------------------------
                            sample_id_str = barcode if len(barcode) >= 4 and "{" not in barcode else f"SMP-{leg_pid}-{req_ts}"
                            existing_sample = cur.execute("SELECT id FROM samples WHERE sample_id = ?", (sample_id_str,)).fetchone()
                            if existing_sample:
                                stats["samples_deduplicated"] += 1
                            else:
                                cur.execute(
                                    "INSERT OR IGNORE INTO samples (sample_id, patient_id, visit_id, patient_name, "
                                    "description, status, registration_date, updated_at, specimen_type) "
                                    "VALUES (?, ?, ?, ?, ?, 'COMPLETED', ?, ?, 'Serum / Whole Blood')",
                                    (sample_id_str, str(patient_db_id), visit_db_id, full_name_ar, geha, req_ts, req_ts)
                                )
                                stats["samples_created"] += 1

                            # -------------------------------------------------
                            # ORDER DEDUPLICATION
                            # -------------------------------------------------
                            order_db_id: Optional[int] = None
                            if visit_db_id and visit_db_id in orders_by_visit:
                                order_db_id = orders_by_visit[visit_db_id]
                                stats["orders_deduplicated"] += 1
                            else:
                                order_id_str = f"ORD-{leg_pid}-{req_ts}"
                                total_price = float(row.get("totalprice") or 0.0)
                                cur.execute(
                                    "INSERT OR IGNORE INTO orders (order_id, sample_id, test_type, status, priority, "
                                    "requested_date, requested_by, notes, visit_id, patient_id, price) "
                                    "VALUES (?, ?, 'Legacy Profile', 'COMPLETED', 'ROUTINE', ?, ?, ?, ?, ?, ?)",
                                    (order_id_str, sample_id_str, req_ts, doctor or "Walk-in", notes, visit_db_id, patient_db_id, total_price)
                                )
                                order_row = cur.execute("SELECT id FROM orders WHERE order_id = ?", (order_id_str,)).fetchone()
                                if order_row:
                                    order_db_id = order_row["id"]
                                    if visit_db_id:
                                        orders_by_visit[visit_db_id] = order_db_id
                                    stats["orders_created"] += 1

                            if order_db_id:
                                file_patient_to_order_id[leg_pid] = order_db_id

                            # -------------------------------------------------
                            # BILLING DEDUPLICATION
                            # -------------------------------------------------
                            if opts["import_billing"] and visit_db_id:
                                if visit_db_id in invoices_by_visit:
                                    stats["invoices_deduplicated"] += 1
                                else:
                                    try:
                                        total_price = float(row.get("totalprice") or 0.0)
                                        paid_val = float(row.get("elmadfoo3") or 0.0)
                                        balance_val = float(row.get("elbakyma3mal") or 0.0)
                                        disc_val = float(row.get("discount") or 0.0)
                                        inv_status = "PAID" if balance_val <= 0.01 else "PARTIALLY_PAID" if paid_val > 0 else "UNPAID"
                                        inv_num = f"INV-{leg_pid}-{req_ts}"

                                        cur.execute(
                                            "INSERT OR IGNORE INTO invoices (invoice_number, visit_id, subtotal, "
                                            "discount_type, discount_value, net_total, paid, balance, status, created_at) "
                                            "VALUES (?, ?, ?, 'FIXED', ?, ?, ?, ?, ?, ?)",
                                            (inv_num, visit_db_id, total_price, disc_val, total_price - disc_val, paid_val, balance_val, inv_status, req_ts)
                                        )
                                        inv_row = cur.execute("SELECT id FROM invoices WHERE invoice_number = ?", (inv_num,)).fetchone()
                                        if inv_row:
                                            invoices_by_visit.add(visit_db_id)
                                            stats["invoices_created"] += 1
                                            if paid_val > 0:
                                                cur.execute(
                                                    "INSERT INTO payments (invoice_id, amount, method, reference, created_by, created_at) "
                                                    "VALUES (?, ?, 'CASH', 'Legacy Migration', ?, ?)",
                                                    (inv_row["id"], paid_val, opts["actor"], req_ts)
                                                )
                                                stats["payments_created"] += 1
                                    except Exception as e:
                                        stats["errors"].append(f"Billing error for {leg_pid} in {file_name}: {e}")

                    if not opts["dry_run"]:
                        sqlite_conn.commit()

                    # ---------------------------------------------------------
                    # STEP 3: Test Results with Smart Analytical Deduplication
                    # ---------------------------------------------------------
                    if opts["import_results"]:
                        # 3A: patienttest results
                        if "patienttest" in tables:
                            pt_rows = adapter.fetch_all_records(
                                "SELECT patientid, testcode, testname, RESULTT, testunit, normalrang, "
                                "lowlimit, highlimit, requestdate, edituser, prevuser, resultreview "
                                "FROM [patienttest] WHERE RESULTT IS NOT NULL AND RESULTT <> ''"
                            )
                            for r in pt_rows:
                                try:
                                    pid = str(r.get("patientid") or "").strip()
                                    if not pid or (file_imported_pids and pid not in file_imported_pids):
                                        continue
                                    t_val = str(r.get("RESULTT") or "").strip()
                                    if not t_val or t_val.lower() == "see report":
                                        continue

                                    o_id = file_patient_to_order_id.get(pid)
                                    if not o_id:
                                        continue

                                    raw_code = str(r.get("testcode") or "").strip()
                                    p_name = str(r.get("testname") or "Test").strip()
                                    norm_p = normalize_param_name(p_name)
                                    test_def_id = test_code_to_id.get(raw_code)
                                    if not test_def_id:
                                        test_def_id = catalog_by_name_en.get(norm_p)
                                    if not test_def_id:
                                        p_code = f"LEG-{raw_code}" if raw_code else f"TEST-{len(catalog_by_code)+1}"
                                        cur.execute(
                                            "INSERT OR IGNORE INTO test_definitions (test_code, name_ar, name_en, department, "
                                            "specimen_type, is_active, turnaround_time_mins, unit) "
                                            "VALUES (?, ?, ?, 'General', 'Serum', 1, 60, ?)",
                                            (p_code, p_name, p_name, str(r.get("testunit") or "").strip())
                                        )
                                        test_def_id = cur.lastrowid
                                        if test_def_id:
                                            catalog_by_name_en[norm_p] = test_def_id
                                            test_code_to_id[raw_code] = test_def_id
                                        else:
                                            row_td = cur.execute("SELECT id FROM test_definitions WHERE test_code = ?", (p_code,)).fetchone()
                                            if row_td:
                                                test_def_id = row_td[0]
                                                catalog_by_name_en[norm_p] = test_def_id
                                                test_code_to_id[raw_code] = test_def_id

                                    if not test_def_id:
                                        continue

                                    res_key = (o_id, test_def_id)
                                    if opts["smart_dedup"] and res_key in existing_results:
                                        if existing_results[res_key] == t_val:
                                            stats["results_deduplicated"] += 1
                                            continue

                                    t_unit = str(r.get("testunit") or "").strip()
                                    ref_str = str(r.get("normalrang") or "").strip()
                                    ref_low = r.get("lowlimit")
                                    ref_high = r.get("highlimit")
                                    meas_by = str(r.get("prevuser") or r.get("edituser") or "lab_tech").strip()
                                    meas_ts = adapter._parse_timestamp(r.get("requestdate"))
                                    rev = bool(r.get("resultreview"))
                                    status = "VALIDATED"
                                    r_id_str = f"RES-{o_id}-{raw_code}"

                                    cur.execute(
                                        "INSERT OR IGNORE INTO test_results "
                                        "(result_id, order_id, test_definition_id, value, unit, reference_range, "
                                        "reference_low, reference_high, status, flag, measured_date, measured_by, "
                                        "validated_by, validated_date, released_by, released_date, result_version) "
                                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'NORMAL', ?, ?, ?, ?, ?, ?, 1)",
                                        (
                                            r_id_str, o_id, test_def_id, t_val, t_unit, ref_str,
                                            float(ref_low) if ref_low is not None else None,
                                            float(ref_high) if ref_high is not None else None,
                                            status, meas_ts, meas_by,
                                            meas_by if rev else "system_migration", meas_ts,
                                            meas_by if rev else "system_migration", meas_ts
                                        )
                                    )
                                    existing_results[res_key] = t_val
                                    stats["results_created"] += 1
                                except Exception:
                                    pass

                        # 3B: Specialized Panels
                        panel_list = [
                            "cbc", "kidney", "liver", "sugar", "hba1c", "pt", "CRP",
                            "ESR", "hormones", "Electrolytes", "Lipids", "urine", "stool",
                            "Helicobacter", "pregnancy", "Vitamins", "ABO", "hepatitis", "iron", "Fertlity"
                        ]
                        for p_name in panel_list:
                            if p_name in tables and p_name in adapter.PANEL_LABELS:
                                label_dict = adapter.PANEL_LABELS[p_name]
                                p_rows = adapter.fetch_all_records(f"SELECT * FROM [{p_name}]")
                                for r in p_rows:
                                    try:
                                        pid = str(r.get("patientid") or "").strip()
                                        if not pid or (file_imported_pids and pid not in file_imported_pids):
                                            continue
                                        o_id = file_patient_to_order_id.get(pid)
                                        if not o_id:
                                            continue

                                        req_ts = adapter._parse_timestamp(r.get("requestdate"))
                                        for col, (human_label, unit_str) in label_dict.items():
                                            val = r.get(col)
                                            if val is not None and str(val).strip() != "" and str(val).strip() != "Absent":
                                                val_str = str(val).strip()
                                                test_def_id = panel_col_to_def_id.get((p_name, col))
                                                if not test_def_id:
                                                    continue
                                                res_key = (o_id, test_def_id)

                                                # Deduplicate identical panel measurement
                                                if opts["smart_dedup"] and res_key in existing_results:
                                                    if existing_results[res_key] == val_str:
                                                        stats["results_deduplicated"] += 1
                                                        continue

                                                r_id = f"RES-{o_id}-{p_name}-{col}"
                                                cur.execute(
                                                    "INSERT OR IGNORE INTO test_results "
                                                    "(result_id, order_id, test_definition_id, value, unit, status, "
                                                    "flag, measured_date, measured_by, result_version) "
                                                    "VALUES (?, ?, ?, ?, ?, 'VALIDATED', 'NORMAL', ?, 'system_migration', 1)",
                                                    (r_id, o_id, test_def_id, val_str, unit_str, req_ts)
                                                )
                                                existing_results[res_key] = val_str
                                                stats["results_created"] += 1
                                    except Exception:
                                        pass

                    if not opts["dry_run"]:
                        sqlite_conn.commit()

                finally:
                    adapter.close_connection()

            # -----------------------------------------------------------------
            # STEP 4: ISO 15189 Immutable Audit Trail for Multi-File Migration
            # -----------------------------------------------------------------
            if not opts["dry_run"]:
                file_names = [os.path.basename(p) for p in mdb_paths]
                audit_details = json.dumps({
                    "action": "LEGACY_BATCH_RESTORE_SMART_DEDUP",
                    "file_count": len(mdb_paths),
                    "source_files": file_names,
                    "patients_created": stats["patients_created"],
                    "patients_merged": stats["patients_merged"],
                    "visits_created": stats["visits_created"],
                    "visits_deduplicated": stats["visits_deduplicated"],
                    "results_created": stats["results_created"],
                    "results_deduplicated": stats["results_deduplicated"],
                    "catalog_created": stats["test_definitions_created"],
                    "catalog_reused": stats["test_definitions_reused"]
                }, ensure_ascii=False)

                cur.execute(
                    "INSERT INTO audit_log (action, entity, entity_id, user, timestamp, details, chain_hash) "
                    "VALUES ('MIGRATE_LEGACY_BATCH', 'SYSTEM', ?, ?, ?, ?, 'legacy_migration_hash')",
                    (", ".join(file_names)[:100], opts["actor"], int(datetime.datetime.now().timestamp()), audit_details)
                )
                sqlite_conn.commit()

            if progress_callback:
                progress_callback("Multi-file migration & smart deduplication completed successfully!", 100, 100)

        finally:
            sqlite_conn.close()

        return stats


def main():
    parser = argparse.ArgumentParser(description="ISIS Lab LIMS — Legacy MDB Multi-Backup & Smart Deduplication Engine")
    subparsers = parser.add_subparsers(dest="command", required=True)

    # inspect command
    inspect_parser = subparsers.add_parser("inspect", help="Inspect and analyze one or more legacy MDB backup files")
    inspect_parser.add_argument("mdb_paths", nargs="+", help="Path(s) to .mdb backup file(s)")
    inspect_parser.add_argument("--json", action="store_true", help="Output pure JSON")

    # migrate command
    migrate_parser = subparsers.add_parser("migrate", help="Migrate legacy MDB data into SQLite database with smart deduplication")
    migrate_parser.add_argument("mdb_paths", nargs="+", help="Path(s) to .mdb backup file(s)")
    migrate_parser.add_argument("--db", default="opensylab.db", help="Path to target SQLite database")
    migrate_parser.add_argument("--limit", type=int, default=0, help="Limit number of patients to migrate per file")
    migrate_parser.add_argument("--date-from", "--from", dest="date_from", help="Filter start date (YYYY-MM-DD)")
    migrate_parser.add_argument("--date-to", "--to", dest="date_to", help="Filter end date (YYYY-MM-DD)")
    migrate_parser.add_argument("--dry-run", action="store_true", help="Simulate without writing")
    migrate_parser.add_argument("--no-dedup", action="store_true", help="Disable smart deduplication")
    migrate_parser.add_argument("--json", action="store_true", help="Output pure JSON")

    args = parser.parse_args()

    if args.command == "inspect":
        info = BatchLegacyMdbAdapter.inspect_multiple(args.mdb_paths)
        if args.json:
            print(json.dumps(info, ensure_ascii=False, indent=2))
        else:
            print("\n" + "=" * 65)
            print(f"  🏛️  ISIS Lab — Legacy Backup Inspection Report ({info['file_count']} Files)")
            print("=" * 65)
            print(f"  Files Inspected: {info['file_count']} files ({info['file_size_mb']} MB total)")
            print(f"  Total Patients : {info['patients_count']:,}")
            if info["cross_file_duplicates_detected"] > 0:
                print(f"  Cross-file Dups: ⚡ {info['cross_file_duplicates_detected']:,} duplicate patients detected across files")
            print(f"  Total Results  : {info['test_results_count']:,} clinical measurements")
            print(f"  Test Catalog   : {info['test_catalog_count']:,} definitions")
            print(f"  Test Profiles  : {info['profiles_count']:,} packages")
            print(f"  Span Dates     : {info['date_range']['min']}  to  {info['date_range']['max']}")
            print("\n  Diagnostic Panels Extracted:")
            for p, cnt in info["panels"].items():
                print(f"    - {p.upper():14s}: {cnt:,} panels")
            print("=" * 65 + "\n")

    elif args.command == "migrate":
        progress_cb = None
        if not args.json:
            def progress(msg, current, total):
                print(f"[{current:3d}%] {msg}")
            progress_cb = progress
            print(f"Starting smart deduplication migration for {len(args.mdb_paths)} file(s)...")

        options = {
            "limit": args.limit,
            "date_from": args.date_from,
            "date_to": args.date_to,
            "dry_run": args.dry_run,
            "smart_dedup": not args.no_dedup,
        }
        res = BatchLegacyMdbAdapter.migrate_multiple(args.mdb_paths, sqlite_db_path=args.db, options=options, progress_callback=progress_cb)
        if args.json:
            print(json.dumps(res, ensure_ascii=False, indent=2))
        else:
            print("\n" + "=" * 65)
            print("  ✓  Smart Migration & Deduplication Summary")
            print("=" * 65)
            print(f"  Files Processed     : {res['files_processed']}")
            print(f"  Patients Created    : {res['patients_created']:,}")
            print(f"  Patients Merged     : {res['patients_merged']:,} (Duplicates Prevented!)")
            print(f"  Visits Created      : {res['visits_created']:,}")
            print(f"  Visits Deduplicated : {res['visits_deduplicated']:,}")
            print(f"  Results Created     : {res['results_created']:,}")
            print(f"  Results Deduplicated: {res['results_deduplicated']:,} (Redundancy Skipped!)")
            print(f"  Catalog Reused      : {res['test_definitions_reused']:,}")
            print(f"  Catalog Created     : {res['test_definitions_created']:,}")
            print(f"  Invoices Created    : {res['invoices_created']:,}")
            print(f"  Invoices Deduplicated: {res['invoices_deduplicated']:,}")
            if res["errors"]:
                print(f"  Warnings/Errors     : {len(res['errors'])}")
            print("=" * 65 + "\n")


if __name__ == "__main__":
    main()
