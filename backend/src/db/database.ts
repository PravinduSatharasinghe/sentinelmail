// @ts-ignore
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';

// Determine database path. Place it in a directory within the workspace.
const DB_DIR = path.resolve(__dirname, '../../data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}
const DB_PATH = path.join(DB_DIR, 'sentinelmail.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');

// Initialize database schema
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id TEXT UNIQUE,
    subject TEXT,
    sender TEXT,
    sender_name TEXT,
    date TEXT,
    body_preview TEXT,
    threat_level TEXT, -- 'SAFE', 'SPAM', 'MALICIOUS', 'PROMPT_INJECTION'
    threat_reason TEXT,
    threat_details TEXT, -- JSON string containing detailed parser results
    is_read INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS scan_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT,
    status TEXT, -- 'SUCCESS', 'ERROR'
    emails_scanned INTEGER,
    threats_found INTEGER,
    message TEXT
  );
`);

export interface Settings {
  imap_host?: string;
  imap_port?: number;
  imap_user?: string;
  imap_password?: string;
  imap_secure?: boolean;
  notifier_discord_webhook?: string;
  notifier_telegram_token?: string;
  notifier_telegram_chat_id?: string;
  gemini_api_key?: string;
  scan_interval?: number; // in minutes
  last_scanned_time?: string; // ISO String
}

export const dbService = {
  // Settings operations
  getSettings(): Settings {
    const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
    const settings: Settings = {};
    for (const row of rows) {
      if (row.key === 'imap_port' || row.key === 'scan_interval') {
        settings[row.key] = parseInt(row.value, 10);
      } else if (row.key === 'imap_secure') {
        settings[row.key] = row.value === 'true';
      } else {
        // @ts-ignore
        settings[row.key] = row.value;
      }
    }
    // Set default values if not present
    if (settings.scan_interval === undefined) settings.scan_interval = 5;
    if (settings.imap_secure === undefined) settings.imap_secure = true;
    if (settings.imap_port === undefined) settings.imap_port = 993;
    return settings;
  },

  updateSetting(key: string, value: string): void {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  },

  updateSettings(settings: Settings): void {
    db.exec('BEGIN TRANSACTION');
    try {
      for (const [key, value] of Object.entries(settings)) {
        if (value !== undefined) {
          db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
            .run(key, value.toString());
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },

  // Email operations
  saveEmail(email: {
    email_id: string;
    subject: string;
    sender: string;
    sender_name: string;
    date: string;
    body_preview: string;
    threat_level: string;
    threat_reason: string;
    threat_details: string;
  }): boolean {
    try {
      db.prepare(`
        INSERT INTO emails (email_id, subject, sender, sender_name, date, body_preview, threat_level, threat_reason, threat_details)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        email.email_id,
        email.subject,
        email.sender,
        email.sender_name,
        email.date,
        email.body_preview,
        email.threat_level,
        email.threat_reason,
        email.threat_details
      );
      return true;
    } catch (err: any) {
      // Check SQLite unique constraint violation in node:sqlite error message
      if (err.message && (err.message.includes('UNIQUE') || err.message.includes('constraint failed'))) {
        return false;
      }
      throw err;
    }
  },

  getEmails(limit = 100, offset = 0, threatLevel?: string): any[] {
    let query = 'SELECT * FROM emails';
    const params: any[] = [];
    if (threatLevel && threatLevel !== 'ALL') {
      query += ' WHERE threat_level = ?';
      params.push(threatLevel);
    }
    query += ' ORDER BY date DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    return db.prepare(query).all(...params) as any[];
  },

  getEmailStats(): { total: number; safe: number; spam: number; malicious: number; injection: number } {
    const rows = db.prepare('SELECT threat_level, COUNT(*) as count FROM emails GROUP BY threat_level').all() as { threat_level: string; count: number }[];
    const stats = { total: 0, safe: 0, spam: 0, malicious: 0, injection: 0 };
    for (const row of rows) {
      stats.total += row.count;
      if (row.threat_level === 'SAFE') stats.safe = row.count;
      else if (row.threat_level === 'SPAM') stats.spam = row.count;
      else if (row.threat_level === 'MALICIOUS') stats.malicious = row.count;
      else if (row.threat_level === 'PROMPT_INJECTION') stats.injection = row.count;
    }
    return stats;
  },

  markEmailAsRead(id: number): void {
    db.prepare('UPDATE emails SET is_read = 1 WHERE id = ?').run(id);
  },

  deleteEmail(id: number): void {
    db.prepare('DELETE FROM emails WHERE id = ?').run(id);
  },

  clearEmails(): void {
    db.prepare('DELETE FROM emails').run();
  },

  // Scan log operations
  addScanLog(log: { status: string; emails_scanned: number; threats_found: number; message: string }): void {
    db.prepare(`
      INSERT INTO scan_logs (timestamp, status, emails_scanned, threats_found, message)
      VALUES (?, ?, ?, ?, ?)
    `).run(new Date().toISOString(), log.status, log.emails_scanned, log.threats_found, log.message);
  },

  getScanLogs(limit = 20): any[] {
    return db.prepare('SELECT * FROM scan_logs ORDER BY timestamp DESC LIMIT ?').all(limit) as any[];
  }
};
