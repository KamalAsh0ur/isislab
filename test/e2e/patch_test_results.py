import sqlite3
conn = sqlite3.connect('s:/isislab/opensylab.db')
try:
    conn.execute("ALTER TABLE test_results ADD COLUMN test_definition_id INTEGER DEFAULT 0")
    conn.commit()
    print("Added test_definition_id to test_results.")
except sqlite3.OperationalError as e:
    print(f"Error: {e}")

try:
    conn.execute("ALTER TABLE test_results ADD COLUMN test_parameter TEXT DEFAULT ''")
    conn.commit()
    print("Added test_parameter to test_results.")
except sqlite3.OperationalError as e:
    print(f"Error: {e}")

try:
    conn.execute("ALTER TABLE orders ADD COLUMN test_definition_id INTEGER DEFAULT 0")
    conn.commit()
    print("Added test_definition_id to orders.")
except sqlite3.OperationalError as e:
    print(f"Error: {e}")
