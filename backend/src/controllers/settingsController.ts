import { Request, Response } from 'express';
import db from '../config/db';

export const getSettings = async (req: Request, res: Response) => {
  try {
    const [rows]: any = await db.execute('SELECT setting_key, setting_value FROM settings');
    const settingsObj: any = {};
    for (const row of rows) {
      settingsObj[row.setting_key] = row.setting_value;
    }
    res.json(settingsObj);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

export const updateSettings = async (req: Request, res: Response) => {
  const settings = req.body;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    
    for (const [key, value] of Object.entries(settings)) {
      await connection.execute(
        `INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = ?`,
        [key, String(value), String(value)]
      );
    }

    await connection.commit();
    res.json({ message: 'Settings updated successfully' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ message: 'Server error' });
  } finally {
    connection.release();
  }
};

export const downloadDatabaseBackup = async (req: Request, res: Response) => {
  try {
    const dbName = process.env.DB_NAME || 'pos_system';
    const [tables]: any = await db.query('SHOW TABLES');
    const tableKey = `Tables_in_${dbName}`;

    const chunks: string[] = [
      `-- POS System SQL Backup`,
      `-- Database: ${dbName}`,
      `-- Generated at: ${new Date().toISOString()}`,
      ``,
      `SET FOREIGN_KEY_CHECKS=0;`,
      ``
    ];

    for (const row of tables) {
      const tableName = row[tableKey] || Object.values(row)[0];
      const [createRows]: any = await db.query(`SHOW CREATE TABLE \`${tableName}\``);
      const createSql = createRows[0]['Create Table'];

      chunks.push(`DROP TABLE IF EXISTS \`${tableName}\`;`);
      chunks.push(`${createSql};`);
      chunks.push(``);

      const [dataRows]: any = await db.query(`SELECT * FROM \`${tableName}\``);
      if (dataRows.length > 0) {
        const columns = Object.keys(dataRows[0]).map((col) => `\`${col}\``).join(', ');
        const batchSize = 100;
        for (let i = 0; i < dataRows.length; i += batchSize) {
          const batch = dataRows.slice(i, i + batchSize);
          const valuesSql = batch
            .map((dataRow: any) => {
              const vals = Object.values(dataRow).map((val) => db.escape(val)).join(', ');
              return `(${vals})`;
            })
            .join(',\n');
          chunks.push(`INSERT INTO \`${tableName}\` (${columns}) VALUES\n${valuesSql};`);
        }
        chunks.push(``);
      }
    }

    chunks.push(`SET FOREIGN_KEY_CHECKS=1;`);
    const sqlContent = chunks.join('\n');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pos_backup_${timestamp}.sql"`);
    res.send(sqlContent);
  } catch (error) {
    console.error('Database backup error:', error);
    res.status(500).json({ message: 'Failed to generate database backup' });
  }
};
