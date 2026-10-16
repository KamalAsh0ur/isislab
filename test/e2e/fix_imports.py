import os
import re

src_dir = r"s:\isislab\frontend\src"

for root, dirs, files in os.walk(src_dir):
    for file in files:
        if file.endswith('.tsx') or file.endswith('.ts'):
            path = os.path.join(root, file)
            with open(path, 'r', encoding='utf-8') as f:
                content = f.read()
                
            original_content = content
            
            # Replace react-i18next import with the internal i18n
            if "from 'react-i18next';" in content:
                # Need to figure out relative path to src/i18n
                # Count directories deep
                rel_path = os.path.relpath(path, src_dir)
                depth = rel_path.count(os.sep)
                if depth == 0:
                    import_path = "'./i18n'"
                else:
                    import_path = "'" + "../" * depth + "i18n'"
                
                content = content.replace("from 'react-i18next';", f"from {import_path};")
            
            if content != original_content:
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(content)
                print(f"Fixed import: {path}")

print("Import fix script finished.")
