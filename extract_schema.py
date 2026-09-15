import re

with open('s:/openSylab/src/db/Database.cpp', 'r', encoding='utf-8') as f:
    content = f.read()

tables = re.findall(r'(CREATE TABLE.*?);', content, re.IGNORECASE | re.DOTALL)

with open('s:/openSylab/schema_dump.txt', 'w', encoding='utf-8') as out:
    for table in tables:
        out.write(table.strip() + ';\n\n')

print(f"Extracted {len(tables)} table definitions.")
