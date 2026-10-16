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
            
            # Remove the literal backslashes before single quotes in t('key')
            content = re.sub(r"t\(\\\'([^']+)\\\'\)", r"t('\1')", content)
            
            if content != original_content:
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(content)
                print(f"Fixed quotes: {path}")

print("Quote fix script finished.")
