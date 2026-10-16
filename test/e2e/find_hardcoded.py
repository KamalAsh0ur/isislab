import os
import re

src_dir = r"s:\isislab\frontend\src"

# Simple regex to find text nodes in TSX/JSX that contain typical English characters
# Looking for >Text< pattern, ignoring >{...}< or ><
text_node_regex = re.compile(r'>\s*([a-zA-Z][a-zA-Z0-9_ \-,\.!?]+)\s*<')

for root, dirs, files in os.walk(src_dir):
    for file in files:
        if file.endswith('.tsx'):
            path = os.path.join(root, file)
            with open(path, 'r', encoding='utf-8') as f:
                content = f.read()
                matches = text_node_regex.findall(content)
                if matches:
                    valid_matches = [m.strip() for m in matches if m.strip() and not m.strip().startswith('{') and len(m.strip()) > 1]
                    if valid_matches:
                        print(f"File: {path}")
                        print(f"  Strings: {valid_matches}")
