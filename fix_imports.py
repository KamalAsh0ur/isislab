import os
import glob
import re

files = glob.glob('s:/openSylab/frontend/src/**/*.tsx', recursive=True)

for file_path in files:
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # Fix Layout import
    content = content.replace("import Layout from '../components/Layout/Layout';", "import { Layout } from '../components/Layout/Layout';")
    content = content.replace('import Layout from "../components/Layout/Layout";', 'import { Layout } from "../components/Layout/Layout";')

    # Fix Card imports in Billing
    if 'Billing.tsx' in file_path:
        content = content.replace('import { Card, CardHeader, CardTitle, CardContent } from "../components/common/Card";', 'import { Card } from "../components/common/Card";')
        content = content.replace('<CardHeader>', '<div className="p-6 pb-2">')
        content = content.replace('</CardHeader>', '</div>')
        content = content.replace('<CardTitle>', '<h3 className="text-lg font-medium leading-6 text-gray-900">')
        content = content.replace('</CardTitle>', '</h3>')
        content = content.replace('<CardContent>', '<div className="p-6 pt-0">')
        content = content.replace('</CardContent>', '</div>')

    # Fix useToast -> toast
    content = content.replace("import { useToast } from '../components/common/Toast';", "import toast from 'react-hot-toast';")
    content = content.replace('import { useToast } from "../components/common/Toast";', "import toast from 'react-hot-toast';")
    content = re.sub(r'const \{.*\} = useToast\(\);', '', content)
    content = content.replace('addToast(', 'toast(')
    
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)
