import sys

file_path = 's:/openSylab/src/db/Database.cpp'

with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

migration_17 = """
    migrations.push_back({17, R"(
    -- Update test_definitions for complex reporting
    ALTER TABLE test_definitions ADD COLUMN result_type TEXT NOT NULL DEFAULT 'NUMERIC';
    ALTER TABLE test_definitions ADD COLUMN specimen_type TEXT;
    ALTER TABLE test_definitions ADD COLUMN container TEXT;
    ALTER TABLE test_definitions ADD COLUMN method TEXT;
    ALTER TABLE test_definitions ADD COLUMN decimal_precision INTEGER DEFAULT 2;
    ALTER TABLE test_definitions ADD COLUMN formula TEXT;
    ALTER TABLE test_definitions ADD COLUMN report_template TEXT;

    -- Order items and specimens
    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        test_profile_id INTEGER,
        test_definition_id INTEGER,
        status TEXT NOT NULL DEFAULT 'PENDING',
        FOREIGN KEY(order_id) REFERENCES orders(id)
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    ALTER TABLE samples ADD COLUMN order_id INTEGER;
    ALTER TABLE samples ADD COLUMN specimen_type TEXT;
    ALTER TABLE samples ADD COLUMN container TEXT;

    -- Microbiology support
    CREATE TABLE IF NOT EXISTS cultures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_item_id INTEGER NOT NULL,
        specimen_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        comment TEXT,
        FOREIGN KEY(order_item_id) REFERENCES order_items(id),
        FOREIGN KEY(specimen_id) REFERENCES samples(id)
    );

    CREATE TABLE IF NOT EXISTS culture_organisms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        culture_id INTEGER NOT NULL,
        organism_name TEXT NOT NULL,
        colony_count TEXT,
        FOREIGN KEY(culture_id) REFERENCES cultures(id)
    );

    CREATE TABLE IF NOT EXISTS antibiograms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        organism_id INTEGER NOT NULL,
        antibiotic_name TEXT NOT NULL,
        mic TEXT,
        susceptibility TEXT NOT NULL,
        FOREIGN KEY(organism_id) REFERENCES culture_organisms(id)
    );

    -- Result versioning
    ALTER TABLE test_results ADD COLUMN result_version INTEGER DEFAULT 1;
  )"});
"""

if 'migrations.push_back({17' not in content:
    content = content.replace("  return migrations;\n}", migration_17 + "  return migrations;\n}")
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print("Migration 17 injected successfully.")
else:
    print("Migration 17 already exists.")
