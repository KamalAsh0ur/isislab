# ISIS Lab Desktop — Operating System Platform Compatibility & Lifecycle Policy

**Document ID:** DOC-PLAT-COMPAT-2026-V1  
**Version:** 1.1.0  
**Effective Date:** 2026-10-21  
**Product:** ISIS Lab Clinical LIMS Desktop  
**Publisher:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Regulatory Reference:** ISO 15189:2022 §5.3 (Facilities and environmental conditions), §5.6 (Work environment), §8.4 (Information management control)

---

## 1. Operating System Compatibility Matrix

ISIS Lab is designed and qualified strictly as a **native 64-bit Windows desktop application** with local C++17 execution, embedded SQLite database storage, and bundled offline web presentation.

| Tier | Operating System Edition | Architecture | Version / Build | Support Status | Maintenance End Date | Clinical Suitability |
|---|---|---|---|---|---|---|
| **Tier 1 (Primary)** | **Windows 11 Pro / Enterprise** | x64 (AMD64) | Version 22H2, 23H2, 24H2 | **Fully Supported & Certified** | Microsoft Lifecycle (Active) | Recommended for primary laboratory workstations and instrument hosts |
| **Tier 1 (Server)** | **Windows Server 2022 / 2025** | x64 (AMD64) | Build 20348+ | **Fully Supported** | October 2031 | Recommended for multi-client local LAN host nodes |
| **Tier 2 (Secondary)** | **Windows 10 Enterprise LTSC 2021** | x64 (AMD64) | Version 21H2 (Build 19044) | **Supported** | January 12, 2027 (IoT: January 13, 2032) | Certified for long-term clinical instrument terminals |
| **Unsupported** | **Windows 10 Home / Pro** | x64 / x86 | Versions 21H2, 22H2 | **End of Servicing** | **October 14, 2025** (EOS reached) | Not recommended for accredited clinical laboratories due to lack of OS security patches |
| **Deprecated / Incompatible** | **Windows 7, 8, 8.1** | Any | All builds | **Strictly Unsupported** | January 2020 / January 2023 | Incompatible: Modern Chromium/Edge runtimes and C++17 runtime dependencies refuse execution |
| **Incompatible** | **Windows 32-bit (x86)** | x86 (32-bit) | All editions | **Strictly Incompatible** | N/A | ISIS Lab requires native 64-bit memory management and pointer arithmetic |

---

## 2. Hardware Resource Specifications

To ensure sub-50ms query response times under high-throughput specimen intake (e.g., 500+ samples/day with longitudinal history lookups):

| Component | Minimum Specification | Recommended Specification | High-Volume Central Lab Specification |
|---|---|---|---|
| **Processor (CPU)** | Intel Core i3 / AMD Ryzen 3 (4 cores, 2.4 GHz) | Intel Core i5 / AMD Ryzen 5 (6 cores, 3.2 GHz+) | Intel Core i7 / AMD Ryzen 7 (8+ cores, 3.8 GHz+) |
| **System Memory (RAM)** | 8 GB DDR4 | 16 GB DDR4/DDR5 | 32 GB DDR5 |
| **Storage (OS Drive)** | 128 GB SSD (SATA / NVMe) with 20 GB free | 256 GB NVMe SSD | 512 GB+ High-Endurance NVMe SSD |
| **Clinical Data Drive** | Dedicated partition/drive (`D:\ISISlabData`) with min 20 GB free space | Dedicated NVMe drive (`D:`) with min 100 GB free space | Enterprise NVMe RAID 1 / mirrored array (min 500 GB free) |
| **Display Resolution** | 1366 × 768 (min) | 1920 × 1080 (Full HD, 100% DPI scaling) | 2560 × 1440 or Dual-Monitor FHD Setup |
| **Interface Ports** | 2× USB 2.0/3.0 ports (scanner, printer) | 4× USB 3.0 ports + 1× Native RS-232 COM port (or FTDI USB-to-RS232 adapter) | Dedicated multi-port serial PCIe card (MOXA / Digi 4–8 port RS-232) |
| **Local Network (LAN)** | 100 Mbps Ethernet (RJ-45) | 1 Gbps Gigabit Ethernet (Cat6 wired) | 1 Gbps Isolated Medical Equipment VLAN |

---

## 3. Workstation Configuration & Performance Hardening

### 3.1 Windows Power Plan Configuration (Mandatory for Instrument Hosts)
Laboratory analyzer interfaces (ASTM 1394-97 and HL7 v2) operate continuous RS-232 / TCP listening loops. Standard Windows sleep/hibernation will drop COM port connections and cause lost specimen transmissions:
1. Open Windows **Power & battery** settings -> **Power Plan**.
2. Select **High Performance** or create a custom plan.
3. Set **Turn off display** to: `30 minutes`.
4. Set **Put the computer to sleep** to: **`Never`**.
5. In **Advanced power settings** -> **USB settings** -> **USB selective suspend setting**: Set to **`Disabled`** (prevents USB-to-Serial adapters from going to sleep).

### 3.2 Antivirus & Windows Defender Real-Time Scanning Exclusions
Real-time antivirus scanning on SQLite database Write-Ahead Logging (`opensylab.db-wal` and `opensylab.db-shm`) can lock file handles and cause `SQLITE_BUSY` (database locked) errors during high-frequency writes:
Add the following folder exclusions in Windows Security:
- `%ProgramFiles%\ISIS lab\` (Application binaries)
- `D:\ISISlabData\` (Clinical database, backups, manifests, logs)

PowerShell administrative command:
```powershell
Add-MpPreference -ExclusionPath "C:\Program Files\ISIS lab", "D:\ISISlabData"
```

### 3.3 Windows Time Synchronization (NTP)
ISO 15189:2022 §8.4 mandates accurate timestamping for all sample collection, verification, and audit trail events:
- Ensure the workstation is configured with an accurate local LAN or regional NTP time server.
- Maximum allowable clock drift: **< 1.0 second**.

---

## 4. Network & Security Architecture

1. **Zero Cloud Dependencies:** ISIS Lab operates 100% offline. No telemetry, no external font loading, no remote CDNs, and no cloud webhooks.
2. **Local LAN Isolation:** If connecting multiple workstations or analyzers across a local clinic network:
   - Place all clinical workstations and laboratory analyzers on an isolated VLAN.
   - Restrict port 80/443 (HTTP/TLS) and port 8080 (REST API) to local subnet access only.
   - Do NOT expose workstation ports to public WAN or unsegmented clinic guest Wi-Fi.

---

## 5. Summary & Regulatory Conformance Statement

Deploying ISIS Lab on certified Tier 1 platforms (Windows 11 x64 / Windows Server 2022) with decoupled clinical storage on `D:\ISISlabData` guarantees compliance with ISO 15189:2022 and GAMP 5 Category 4 system durability standards.
