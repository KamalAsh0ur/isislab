import os
import glob

replacements = {
    "bg-clinical-blue": "bg-navy",
    "text-clinical-blue": "text-navy",
    "border-clinical-blue": "border-navy",
    "ring-clinical-blue": "ring-navy",
    "bg-clinical-green": "bg-teal",
    "text-clinical-green": "text-teal",
    "border-clinical-green": "border-teal",
    "bg-clinical-surface": "bg-white",
    "bg-clinical-bg": "bg-light-bg",
    "text-clinical-text": "text-dark-text",
    "border-clinical-border": "border-gray-200",
    "bg-clinical-hover": "bg-gray-50",
    "bg-clinical-secondary": "bg-gray-500",
    "text-clinical-secondary": "text-gray-500",
    "text-clinical-critical": "text-red-600",
    "bg-clinical-critical": "bg-red-600",
    "border-clinical-critical": "border-red-600",
    "OpenSylab": "ISIS lab",
    "openSylab": "ISIS lab",
    "OpenSylab LIMS": "ISIS lab LIS"
}

files = glob.glob('s:/openSylab/frontend/src/**/*.{ts,tsx}', recursive=True)

for file_path in files:
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    new_content = content
    for old, new in replacements.items():
        new_content = new_content.replace(old, new)

    if new_content != content:
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(new_content)
