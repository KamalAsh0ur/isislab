# END USER LICENSE AGREEMENT (EULA) — COMMERCIAL
## ISIS Lab Laboratory Information Management System (LIMS)

**Version:** 1.1.0-COMMERCIAL  
**Publication Date:** October 15, 2026  
**Licensor:** ISIS Lab maintainers ("ISIS Lab")  
**Website:** [https://github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab)  
**Legal Notice:** Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses.

> **LEGAL NOTICE & STATUTORY CONTEXT:**  
> This software product and its accompanying databases are protected by copyright laws, international treaties, and the intellectual property legislation of the Arab Republic of Egypt, specifically **Law No. 82 of 2002 on the Protection of Intellectual Property Rights (Book Three: Copyright and Neighboring Rights)**, which explicitly recognizes computer software and databases as protected literary works under WIPO international copyright standards.  
> 
> **ADVISORY NOTE:** Have an Egyptian intellectual-property attorney review the final executed agreement, contracting-party details, privacy obligations, and enforceability before commercial deployment.

---

### 1. DEFINITIONS
- **"Software"** means the ISIS Lab software application, executable binaries (`isislab.exe`), dynamic link libraries, database schemas, local web frontend, configuration files, and documentation provided by ISIS Lab maintainers.
- **"Licensee"** means the individual laboratory, medical facility, hospital, or corporate entity purchasing or lawfully activating a commercial license to use the Software.
- **"Clinical Data"** means all patient records, medical test results, order information, diagnostic interpretations, billing records, and ISO 15189 immutable audit logs generated or stored by the Licensee.
- **"Upstream Base"** means the open-source base components originating from the OpenSylab project, licensed under the MIT License.

---

### 2. OWNERSHIP & PROPRIETARY RIGHTS
1. **ISIS Lab Original Works:** ISIS Lab maintainers retains all right, title, interest, and intellectual property rights in and to all original software architecture, clinical features, ISO 15189 compliance modules, thermal barcode generation engines, independent data layer engines, report templates, user interface designs, and branding created or modified by ISIS Lab maintainers.
2. **Third-Party & Upstream Open Source:** The Software incorporates upstream and third-party open-source components, including OpenSylab (MIT License), SQLite (Public Domain), OpenSSL (Apache License 2.0), and other libraries listed in `THIRD_PARTY_LICENSES.md`. The commercial terms of this EULA apply only to the original code, architectural additions, and modifications authored by ISIS Lab maintainers, and do not restrict any rights granted to the Licensee under applicable third-party open-source licenses.
3. **Trademarks:** "ISIS Lab", "ISISlab Desktop", and the ISIS Lab maintainers logos and brand emblems are proprietary trademarks of ISIS Lab maintainers. No trademark license is granted under this agreement.

---

### 3. GRANT OF COMMERCIAL LICENSE
Subject to the terms and payment of applicable license fees, ISIS Lab maintainers grants to Licensee a non-exclusive, non-transferable, commercial license to:
1. Install and execute the Software on designated physical Windows desktop workstations or within an internal Local Area Network (LAN) server environment located at the Licensee's physical laboratory facility.
2. Utilize the Software for internal clinical laboratory diagnostic, analytical, reporting, and management operations.
3. Generate and archive independent local backups of Clinical Data for operational continuity and disaster recovery.

---

### 4. RESTRICTIONS & PROHIBITED CONDUCT
Except as explicitly permitted by mandatory statutory law, Licensee shall not:
1. Reverse engineer, decompile, disassemble, or attempt to derive the proprietary algorithmic source code of ISIS Lab-owned binary modules.
2. Circumvent, modify, or disable any cryptographic license verification or tamper-protection mechanisms.
3. Sub-license, rent, lease, distribute, or host the Software as an unauthorized commercial cloud Software-as-a-Service (SaaS) or public multi-tenant service without a separate written enterprise distribution agreement from ISIS Lab maintainers.
4. Tamper with, alter, or falsify the cryptographic ISO 15189 HMAC-SHA256 audit log chain or electronic verification signatures.
5. Remove, obscure, or alter any copyright notices, trademark notices, or proprietary disclaimers appearing in or on the Software.

---

### 5. LOCAL DATA SOVEREIGNTY & PRIVACY
1. **Complete Offline Operation:** The Software is designed to function 100% offline without mandatory external cloud connections, telemetry beacons, or remote vendor databases.
2. **Zero Cloud Leaks:** All patient demographics, diagnostic test results, financial invoices, and regulatory audit entries remain strictly stored on the Licensee's designated storage media (e.g., `D:\ISISlabData`).
3. **Exclusive Data Ownership:** Licensee retains sole, exclusive, and unencumbered ownership of all Clinical Data. ISIS Lab maintainers asserts no ownership, access rights, or custodial claims over Licensee's clinical records.
4. **Patient Confidentiality:** Licensee remains solely responsible for compliance with applicable medical privacy laws, patient consent regulations (ISO 15189 clause 7.4), and healthcare data protection requirements in its operating jurisdiction.

---

### 6. TECHNICAL SUPPORT & UPDATES
1. Standard commercial support covers bug fixes, statutory maintenance updates, and software installation assistance during the active contracted support period.
2. Reinstalling the Software or upgrading to new point releases shall maintain full backward compatibility and shall under no circumstances overwrite or delete Licensee's existing clinical database or backup catalog.

---

### 7. LIMITED WARRANTY & DISCLAIMER OF MEDICAL LIABILITY
1. **Software Performance Warranty:** ISIS Lab maintainers warrants that the Software will perform substantially in accordance with its accompanying documentation when operated on supported Windows desktop hardware.
2. **Clinical Decision Support Notice:** The Software is a Laboratory Information Management System (LIMS) designed to assist licensed healthcare professionals in recording, tracking, and formatting laboratory diagnostic data. **The Software does not practice medicine.** 
3. **Medical Accountability:** Interpretation of test results, verification of diagnostic reports, validation of reference ranges, and clinical patient care remain the sole medical responsibility of the Licensee's qualified laboratory director and attending clinical pathologists under ISO 15189 accreditation standards.
4. **Warranty Disclaimer:** EXCEPT AS EXPRESSLY SET FORTH HEREIN, THE SOFTWARE IS PROVIDED "AS IS" WITHOUT WARRANTY OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO FITNESS FOR A PARTICULAR PURPOSE OR UNINTERRUPTED ERROR-FREE OPERATION.

---

### 8. LIMITATION OF LIABILITY
To the maximum extent permitted by applicable law, in no event shall ISIS Lab maintainers be liable for any indirect, incidental, consequential, special, or punitive damages, or for loss of business profits, clinical interruption, or loss of data, arising out of or in connection with the use or inability to use the Software, even if advised of the possibility of such damages.

---

### 9. TERM AND TERMINATION
1. This License remains effective until terminated by Licensee or ISIS Lab maintainers.
2. Licensee's rights under this License shall terminate automatically without notice if Licensee fails to comply with any material term of this Agreement.
3. Upon termination, Licensee shall cease all operational use of the Software and uninstall all copies from its hardware. Termination shall not affect Licensee's right to retain and extract its own raw Clinical Data stored in SQLite format.

---

### 10. GOVERNING LAW & JURISDICTION
This Agreement shall be governed by and construed in accordance with the laws of the Arab Republic of Egypt, including Law No. 82 of 2002 on the Protection of Intellectual Property Rights. Any dispute arising out of or in connection with this Agreement shall be submitted to the competent commercial and intellectual property courts of Cairo, Egypt, without prejudice to the Licensee's statutory consumer rights.
