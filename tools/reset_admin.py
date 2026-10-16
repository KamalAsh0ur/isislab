import sqlite3
import hashlib
import os
import base64

salt = os.urandom(16)
dk = hashlib.pbkdf2_hmac('sha256', b'admin', salt, 210000, dklen=32)
salt_b64 = base64.b64encode(salt).decode('ascii')
hash_b64 = base64.b64encode(dk).decode('ascii')
stored_hash = f"pbkdf2_sha256$210000${salt_b64}${hash_b64}"

for path in ['isislab.db', 'opensylab.db', 'build/isislab.db', 'build/opensylab.db']:
    if os.path.exists(path):
        con = sqlite3.connect(path)
        cur = con.cursor()
        cur.execute("UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE username = 'admin'", (stored_hash,))
        con.commit()
        print(f"Updated admin password in {path}, rows: {cur.rowcount}")
        con.close()
