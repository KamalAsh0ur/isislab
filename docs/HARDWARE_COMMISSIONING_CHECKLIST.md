# ISIS Lab Desktop — On-Site Physical Hardware Calibration & Commissioning Package

**Document ID:** DOC-HW-COMMISSION-2026-V1  
**Version:** 1.1.0  
**Effective Date:** 2026-10-21  
**Product:** ISIS Lab Clinical LIMS Desktop  
**Publisher:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Associated Standard:** ISO 15189:2022 §5.3 (Environmental conditions & equipment), §7.2 (Examination processes)

---

## 1. Purpose & Pre-Installation Inspection

This commissioning guide provides standardized, on-site calibration and verification procedures for physical hardware deployed with ISIS Lab:
1. Direct Thermal Label Printers (Zebra ZD220/ZD230/GK420t, Xprinter XP-365B).
2. Handheld 1D/2D USB Barcode Scanners.
3. Serial RS-232 / COM Port Clinical Analyzer Interfaces (Hematology, Biochemistry).
4. Direct Laser A4 Diagnostic Report Printers.

### Pre-Requisites
- Workstation running qualified Windows 11 x64 with ISIS Lab v1.1.0 installed.
- Genuine FTDI or Prolific USB-to-RS232 adapter cables (where native DB9 COM ports are absent).
- Calibration label stock: 50×25 mm and 50×30 mm thermal rolls.
- Physical loopback plug (DB9 Female with Pin 2 shorted to Pin 3).

---

## 2. Procedure 1: Thermal Barcode Printer Calibration

### 2.1 Media Sensor Calibration (Gap / Black Mark)
1. Load 50×25 mm or 50×30 mm label roll with labels facing upward. Adjust roll guides snugly without pinching.
2. **For Zebra Printers (ZPL II):**
   - Power on printer while holding the **FEED** button until the status light flashes green/amber.
   - Release the button to start the automatic media sensor calibration.
   - The printer will feed 3–4 blank labels to detect gap height and backing transparency.
3. **For Xprinter (XP-365B / TSPL):**
   - Turn off power. Hold the **PAUSE** button and power on until the buzzer sounds twice, then release.
   - Confirm the printer feeds 1 label and stops precisely on the perforation.

### 2.2 Driver & Spooler Configuration
- In Windows `Printers & Scanners` -> Printer Properties -> `Printing Preferences`:
  - **Stock Dimensions:** Width: `50.0 mm`, Height: `25.0 mm` (or `30.0 mm`).
  - **Print Speed:** `4.0 in/sec` (100 mm/sec).
  - **Darkness / Density:** `15` (ensures high contrast without bleeding).
  - **Print Mode:** `Direct Thermal` (Thermal Transfer disabled).

### 2.3 Test Print & Verification Criteria
In ISIS Lab: Navigate to **Orders** -> Select Order -> **Print Barcode**:
- [ ] Label feeds exactly one label per command (no extra blank feeds).
- [ ] Left, right, top, and bottom margins have at least 1.5 mm clearance.
- [ ] Sample ID barcode (Code 128) prints sharp with zero thermal ribbon streaks.
- [ ] Patient name, age/gender, and tube type (e.g., EDTA, SST) are crisp and legible.

---

## 3. Procedure 2: Handheld USB Barcode Scanner Commissioning

### 3.1 Scanner Symbology & Suffix Configuration
1. Scan the programming barcode from the scanner manual for:
   - **Enable Code 128** (Specimen labels).
   - **Enable QR Code** (Diagnostic reports).
   - **Add Suffix: CR (Carriage Return / Enter, ASCII 0x0D)**.
2. Test in Windows Notepad: Scan a printed label. The scanner must output the barcode string followed by an automatic Enter (cursor moves to the next line).

### 3.2 First-Pass Read Rate Verification
- Scan 20 printed test labels across diverse angles (±30° skew/pitch) from 5–15 cm distance:
  - First-pass read rate must achieve **100% (20/20)**.

---

## 4. Procedure 3: Serial RS-232 Analyzer Interface Commissioning

### 4.1 Interface Specification by Analyzer Family

| Analyzer Model | Discipline | Physical Interface | Baud Rate | Data Bits | Parity | Stop Bits | Protocol | Handshake |
|---|---|---|---|---|---|---|---|---|
| **Mindray BC-5000 / BC-3000** | Hematology | RS-232 (DB9) / LAN | 9600 or 19200 | 8 | None (N) | 1 | ASTM 1394-97 / HL7 v2 | Hardware (RTS/CTS) or None |
| **Sysmex XP-300 / KX-21N** | Hematology | RS-232 (DB9) | 9600 | 7 or 8 | Even (E) or None | 1 | ASTM 1394-97 | None |
| **Dirui CS-T240 / CS-600** | Biochemistry | RS-232 / TCP LAN | 19200 | 8 | None (N) | 1 | ASTM 1394-97 | None |
| **Roche Cobas c111 / b101** | Biochemistry | RS-232 / LAN | 9600 | 8 | None (N) | 1 | ASTM 1394-97 | Hardware |

### 4.2 Step 1: Physical Loopback Validation
1. Plug DB9 loopback plug (Pin 2 connected to Pin 3) into the target COM port.
2. In ISIS Lab **Settings** -> **Analyzers** -> Select Port (e.g. `COM3`) -> Click **Test Loopback**:
   - Verify byte transmission matches received packet 100%.

### 4.3 Step 2: Analyzer Communication Test Run
1. Connect DB9 serial cable between analyzer and workstation.
2. Run a quality control (QC) or synthetic sample on the physical analyzer.
3. In ISIS Lab navigate to `/analyzers` (Staging Inbox):
   - [ ] Staging inbox receives message within 3 seconds of analyzer completion.
   - [ ] Specimen barcode matches pending order automatically.
   - [ ] Numeric parameter mapping (WBC, RBC, HGB, PLT, GLU, CREA, etc.) matches instrument screen values exactly.
   - [ ] Critical abnormal flags (L, H, PANIC) are parsed and displayed accurately.

---

## 5. Procedure 4: A4 Diagnostic Report Laser Printer Commissioning

1. Load laboratory pre-printed letterhead paper into Paper Tray 1.
2. In ISIS Lab navigate to **Results** -> View Report -> Click **Print Diagnostic Report**:
   - [ ] Header offset matches letterhead: report title starts cleanly below the pre-printed logo (typically 35–45 mm margin).
   - [ ] Doctor digital signature image and laboratory stamp render in correct positions.
   - [ ] Microscopic examination, differential counts, and comment text do not overflow page boundaries.
   - [ ] Barcode in report footer scans accurately with handheld scanner.

---

## 6. ISO 15189 IQ/OQ Commissioning Sign-Off Form

| Verification Checkpoint | Verified Value / Model | Result | Initial |
|---|---|---|---|
| Thermal Printer Model & Serial Number | | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |
| 50×25 mm / 50×30 mm Label Calibration | Drift: _____ mm | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |
| Handheld USB Scanner 100% First-Pass Read | 20/20 Scans | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |
| Serial COM Port Number & Baud Rate | COM____ @ _______ bps | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |
| Analyzer Staging Inbox Auto-Match | Sample ID: _________________ | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |
| Pre-Printed Letterhead Margin Alignment | Top Margin: _____ mm | `[ ] PASS  [ ] FAIL  [ ] BLOCKED` | |

### Authorization Signatures

**Field Commissioning Engineer:**  
Name: ____________________________________ Signature: _______________________ Date: _________________  

**Laboratory Clinical Director / Lead Pathologist:**  
Name: ____________________________________ Signature: _______________________ Date: _________________  
