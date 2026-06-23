"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dbService = void 0;
// @ts-ignore
const node_sqlite_1 = require("node:sqlite");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
// Determine database path. Place it in a directory within the workspace.
const DB_DIR = path_1.default.resolve(__dirname, '../../data');
if (!fs_1.default.existsSync(DB_DIR)) {
    fs_1.default.mkdirSync(DB_DIR, { recursive: true });
}
const DB_PATH = path_1.default.join(DB_DIR, 'sentinelmail.db');
const db = new node_sqlite_1.DatabaseSync(DB_PATH);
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
exports.dbService = {
    // Settings operations
    getSettings() {
        const rows = db.prepare('SELECT key, value FROM settings').all();
        const settings = {};
        for (const row of rows) {
            if (row.key === 'imap_port' || row.key === 'scan_interval') {
                settings[row.key] = parseInt(row.value, 10);
            }
            else if (row.key === 'imap_secure') {
                settings[row.key] = row.value === 'true';
            }
            else {
                // @ts-ignore
                settings[row.key] = row.value;
            }
        }
        // Set default values if not present
        if (settings.scan_interval === undefined)
            settings.scan_interval = 5;
        if (settings.imap_secure === undefined)
            settings.imap_secure = true;
        if (settings.imap_port === undefined)
            settings.imap_port = 993;
        return settings;
    },
    updateSetting(key, value) {
        db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
    },
    updateSettings(settings) {
        db.exec('BEGIN TRANSACTION');
        try {
            for (const [key, value] of Object.entries(settings)) {
                if (value !== undefined) {
                    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
                        .run(key, value.toString());
                }
            }
            db.exec('COMMIT');
        }
        catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    },
    // Email operations
    saveEmail(email) {
        try {
            db.prepare(`
        INSERT INTO emails (email_id, subject, sender, sender_name, date, body_preview, threat_level, threat_reason, threat_details)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(email.email_id, email.subject, email.sender, email.sender_name, email.date, email.body_preview, email.threat_level, email.threat_reason, email.threat_details);
            return true;
        }
        catch (err) {
            // Check SQLite unique constraint violation in node:sqlite error message
            if (err.message && (err.message.includes('UNIQUE') || err.message.includes('constraint failed'))) {
                return false;
            }
            throw err;
        }
    },
    getEmails(limit = 100, offset = 0, threatLevel) {
        let query = 'SELECT * FROM emails';
        const params = [];
        if (threatLevel && threatLevel !== 'ALL') {
            query += ' WHERE threat_level = ?';
            params.push(threatLevel);
        }
        query += ' ORDER BY date DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);
        return db.prepare(query).all(...params);
    },
    getEmailStats() {
        const rows = db.prepare('SELECT threat_level, COUNT(*) as count FROM emails GROUP BY threat_level').all();
        const stats = { total: 0, safe: 0, spam: 0, malicious: 0, injection: 0 };
        for (const row of rows) {
            stats.total += row.count;
            if (row.threat_level === 'SAFE')
                stats.safe = row.count;
            else if (row.threat_level === 'SPAM')
                stats.spam = row.count;
            else if (row.threat_level === 'MALICIOUS')
                stats.malicious = row.count;
            else if (row.threat_level === 'PROMPT_INJECTION')
                stats.injection = row.count;
        }
        return stats;
    },
    markEmailAsRead(id) {
        db.prepare('UPDATE emails SET is_read = 1 WHERE id = ?').run(id);
    },
    deleteEmail(id) {
        db.prepare('DELETE FROM emails WHERE id = ?').run(id);
    },
    clearEmails() {
        db.prepare('DELETE FROM emails').run();
    },
    // Scan log operations
    addScanLog(log) {
        db.prepare(`
      INSERT INTO scan_logs (timestamp, status, emails_scanned, threats_found, message)
      VALUES (?, ?, ?, ?, ?)
    `).run(new Date().toISOString(), log.status, log.emails_scanned, log.threats_found, log.message);
    },
    getScanLogs(limit = 20) {
        return db.prepare('SELECT * FROM scan_logs ORDER BY timestamp DESC LIMIT ?').all(limit);
    }
};
