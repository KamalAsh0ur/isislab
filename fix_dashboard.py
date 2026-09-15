import os

file_path = 's:/openSylab/frontend/src/pages/Dashboard.tsx'

with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

replacements = {
    'border-[#E2E8F0]': 'border-blue/20',
    'hover:border-[#0055FF]': 'hover:border-blue',
    'text-[#5E6C84]': 'text-blue',
    'text-[#1A1C20]': 'text-dark-text',
    'focus-visible:ring-[#0055FF]': 'focus-visible:ring-blue',
    'bg-[#F4F5F7]': 'bg-light-bg',
    'bg-[#FAFBFC]': 'bg-light-bg/50',
}

new_content = content
for old, new in replacements.items():
    new_content = new_content.replace(old, new)

if new_content != content:
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(new_content)
    print("Dashboard.tsx updated.")
else:
    print("No changes made.")
