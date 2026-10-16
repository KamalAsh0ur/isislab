import sqlite3
conn = sqlite3.connect('s:/isislab/opensylab.db')
print(conn.execute("SELECT sql FROM sqlite_master WHERE name='test_results'").fetchone()[0])
