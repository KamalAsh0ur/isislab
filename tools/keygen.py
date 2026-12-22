#!/usr/bin/env python3
"""
ISIS Lab Activation Key Generator (@keygen)
Developed for ISIS Lab maintainers
Developer: ISIS Lab maintainers (+200000000000)
"""

import sys
import os
import json
import time
import base64
import argparse
import subprocess

def canonicalize(obj):
    cleaned = {k: v for k, v in obj.items() if k != "signature"}
    # Deterministic alphabetical ordering
    return json.dumps(cleaned, separators=(',', ':'), sort_keys=True)

def get_openssl_bin():
    import shutil
    found = shutil.which("openssl")
    if found:
        return found
    candidate = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mingw64", "mingw64", "bin", "openssl.exe")
    if os.path.exists(candidate):
        return candidate
    return "openssl"

def sign_payload_openssl(canonical_bytes, priv_key_path):
    """Sign payload using openssl dgst -sha256 -sign"""
    openssl_bin = get_openssl_bin()
    try:
        proc = subprocess.Popen(
            [openssl_bin, "dgst", "-sha256", "-sign", priv_key_path],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )
        sig, stderr = proc.communicate(input=canonical_bytes)
        if proc.returncode != 0:
            raise RuntimeError(f"OpenSSL sign failed: {stderr.decode('utf-8', errors='ignore')}")
        return base64.b64encode(sig).decode('ascii')
    except FileNotFoundError:
        # Fallback to python cryptography if installed
        try:
            from cryptography.hazmat.primitives import hashes
            from cryptography.hazmat.primitives.asymmetric import padding
            from cryptography.hazmat.primitives.serialization import load_pem_private_key
            with open(priv_key_path, "rb") as f:
                pkey = load_pem_private_key(f.read(), password=None)
            sig = pkey.sign(canonical_bytes, padding.PKCS1v15(), hashes.SHA256())
            return base64.b64encode(sig).decode('ascii')
        except ImportError:
            raise RuntimeError("Neither 'openssl' command nor Python 'cryptography' package is available.")

def generate_key(hwid, customer_name, plan="lifetime", days=0, edition="ENTERPRISE", priv_key_path="config/isislab_private_key.pem", out_file=None):
    if not os.path.exists(priv_key_path):
        # Check relative to repo root
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        alt_path = os.path.join(repo_root, priv_key_path)
        if os.path.exists(alt_path):
            priv_key_path = alt_path
        else:
            raise FileNotFoundError(f"Private key file not found: {priv_key_path}")

    now = int(time.time())
    perpetual = (plan.lower() == "lifetime")
    if perpetual:
        maintenance_end = 4070908800  # 2099-01-01
    else:
        if days <= 0:
            days = 30 if plan.lower() == "trial" else 365
        maintenance_end = now + (days * 86400)

    lic_type_code = "PERP" if perpetual else ("TRL" if plan.lower() == "trial" else "SUB")
    license_id = f"LIC-{lic_type_code}-{now % 10000000}"

    lic = {
        "product": "ISIS-LAB",
        "license_id": license_id,
        "edition": edition,
        "customer_id": f"CUST-{now % 100000}",
        "customer_name": customer_name,
        "issued_at": now,
        "maintenance_end": maintenance_end,
        "max_workstations": 10,
        "device_id": hwid if hwid else "ANY",
        "perpetual": perpetual,
        "plan": plan.lower(),
        "features": [
            "CLINICAL_LIMS",
            "ADVANCED_INTERPRETATIONS",
            "BARCODE_PRINTING",
            "OFFLINE_BACKUP",
            "LONGITUDINAL_ANALYTICS",
            "LAB_TO_LAB_REFERRALS",
            "PATIENT_CONSENT",
            "INVENTORY_TRACKING",
            "ACCOUNTING_FINANCE"
        ]
    }

    canonical_str = canonicalize(lic)
    signature = sign_payload_openssl(canonical_str.encode('utf-8'), priv_key_path)
    lic["signature"] = signature

    full_json = json.dumps(lic)
    armored_key = "ISIS-ACT-" + base64.b64encode(full_json.encode('utf-8')).decode('ascii')

    if out_file:
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(lic, f, indent=2)

    return lic, armored_key

def main():
    parser = argparse.ArgumentParser(description="ISIS Lab Keygen (@keygen) — ISIS Lab maintainers")
    parser.add_argument("-w", "--hwid", help="Hardware ID (Machine Code), e.g. ISIS-HWID-XXXXXX or ANY")
    parser.add_argument("-c", "--customer", default="Alexandria Specialized Clinical Laboratories", help="Customer/Laboratory name")
    parser.add_argument("-p", "--plan", choices=["lifetime", "trial", "subscription"], default="lifetime", help="License plan")
    parser.add_argument("-d", "--days", type=int, default=0, help="Days of validity (for trial/subscription)")
    parser.add_argument("-e", "--edition", default="ENTERPRISE", help="Edition name (ENTERPRISE, PROFESSIONAL)")
    parser.add_argument("-k", "--priv", default="config/isislab_private_key.pem", help="Path to private key PEM")
    parser.add_argument("-o", "--out", help="Save license JSON to file")
    parser.add_argument("-i", "--interactive", action="store_true", help="Interactive prompt")

    args = parser.parse_args()

    if args.interactive or len(sys.argv) == 1:
        print("=========================================================")
        print("          ISIS Lab Activation Key Generator (@keygen)     ")
        print("        ISIS Lab maintainers — Developer: ISIS Lab maintainers       ")
        print("           Support / WhatsApp: +200000000000             ")
        print("=========================================================\n")
        
        hwid = input("Enter Hardware Machine Code (HWID) [or press Enter for ANY]: ").strip()
        if not hwid:
            hwid = "ANY"
            
        customer = input("Enter Laboratory / Customer Name [default: Alexandria Clinical Lab]: ").strip()
        if not customer:
            customer = "Alexandria Clinical Laboratories"
            
        print("\nSelect Plan:")
        print("  [1] Lifetime Activation (Perpetual - Recommended)")
        print("  [2] Free Trial (30 Days)")
        print("  [3] Subscription (1 Year - 365 Days)")
        choice = input("Choice [1-3, default: 1]: ").strip()
        
        if choice == "2":
            plan = "trial"
            days = 30
        elif choice == "3":
            plan = "subscription"
            days = 365
        else:
            plan = "lifetime"
            days = 0
            
        args.hwid = hwid
        args.customer = customer
        args.plan = plan
        args.days = days

    hwid = args.hwid if args.hwid else "ANY"
    lic, armored_key = generate_key(
        hwid=hwid,
        customer_name=args.customer,
        plan=args.plan,
        days=args.days,
        edition=args.edition,
        priv_key_path=args.priv,
        out_file=args.out
    )

    print("\n=========================================================")
    print("           ACTIVATION DETAILS GENERATED                   ")
    print("=========================================================")
    print(f"Customer Name:   {lic['customer_name']}")
    print(f"Hardware ID:     {lic['device_id']}")
    print(f"Plan Type:       {lic['plan'].upper()} ({'Perpetual' if lic['perpetual'] else f'{args.days} Days'})")
    print(f"License ID:      {lic['license_id']}")
    print(f"Edition:         {lic['edition']}")
    print("---------------------------------------------------------")
    print(">>> COPY-PASTE ACTIVATION KEY (Send to Customer):")
    print(armored_key)
    print("---------------------------------------------------------")
    print(">>> ARMORED KEY BLOCK:")
    print("-----BEGIN ISIS LAB ACTIVATION KEY-----")
    print(base64.b64encode(json.dumps(lic).encode('utf-8')).decode('ascii'))
    print("-----END ISIS LAB ACTIVATION KEY-----")
    print("=========================================================")
    print("[+] Activation key generation complete!\n")

if __name__ == "__main__":
    main()
