import db from './db';

async function addColumnIfNotExists(table: string, column: string, definition: string) {
  const dbName = process.env.DB_NAME || 'pos_system';
  const [rows]: any = await db.execute(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [dbName, table, column]
  );
  if (rows.length === 0) {
    await db.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Migration: Added column ${table}.${column}`);
  }
}

export async function runAutoMigrations() {
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS purchase_orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        po_number VARCHAR(50) NOT NULL UNIQUE,
        supplier_id INT NOT NULL,
        user_id INT NOT NULL,
        expected_date DATE DEFAULT NULL,
        total_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        status ENUM('Draft','Pending','Approved','Completed','Cancelled','Partial') DEFAULT 'Draft',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT NULL,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS purchase_order_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        po_id INT NOT NULL,
        product_id INT NOT NULL,
        quantity INT NOT NULL,
        received_qty INT NOT NULL DEFAULT 0,
        purchase_price DECIMAL(12,2) NOT NULL,
        total DECIMAL(12,2) NOT NULL,
        FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id)
      )
    `);

    await addColumnIfNotExists('suppliers', 'payment_terms', "VARCHAR(50) DEFAULT 'Net 30'");
    await addColumnIfNotExists('suppliers', 'credit_limit', 'DECIMAL(12,2) DEFAULT 0.00');
    await addColumnIfNotExists('suppliers', 'tax_id', 'VARCHAR(50) NULL');
    await addColumnIfNotExists('suppliers', 'notes', 'TEXT NULL');

    await addColumnIfNotExists('grn', 'due_date', 'DATE NULL');
    await addColumnIfNotExists('grn', 'payment_terms', "VARCHAR(50) DEFAULT 'Net 30'");
    await addColumnIfNotExists('grn', 'warehouse_id', 'INT NULL');
    await addColumnIfNotExists('grn', 'po_id', 'INT NULL');

    await addColumnIfNotExists('supplier_payments', 'payment_date', 'DATE NULL');

    console.log('Auto-migrations verified.');
  } catch (error) {
    console.error('Auto-migration warning:', error);
  }
}
