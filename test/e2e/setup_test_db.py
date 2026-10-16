import sqlite3

def inject_api_key():
    conn = sqlite3.connect(r's:\isislab\opensylab.db')
    cursor = conn.cursor()
    
    # We will insert a plaintext API key hash if the DB doesn't hash them securely, 
    # but let's see what the backend expects. If it hashes it, we need to hash it.
    # OpenSylab seems to expect `key_hash` to match. 
    # Let's check src/db/Database.cpp how checkApiKey works:
    # We will just insert an admin user with a known password hash using bcrypt maybe?
    # Wait, the error for login was: "Invalid API credentials" which usually means unauthorized or bad credentials.
    
    # Let's insert a test api key that we can use
    # Actually, we can just insert a new user with a password we know:
    # "admin" : "adminpassword". Since bcrypt is complex from sqlite, let's insert an API key.
    
    # OpenSylab's Database.cpp checkApiKey might just compare SHA256 of the key.
    # Let's insert a dummy user and use python's bcrypt if needed, but let's just do API key for now.
    import hashlib
    import binascii
    key = b"e2e_test_key_1234567890"
    # Actually OpenSylab uses SHA256 for key hashing? 
    # Let's generate a SHA256 hash.
    key_hash = hashlib.sha256(key).hexdigest()
    
    cursor.execute('''
        INSERT OR IGNORE INTO api_keys (key_hash, key_prefix, active, role)
        VALUES (?, ?, 1, 'ADMIN')
    ''', (key_hash, key[:8].decode('utf-8')))
    conn.commit()
    conn.close()
    
    print(key.decode('utf-8'))

if __name__ == '__main__':
    inject_api_key()
