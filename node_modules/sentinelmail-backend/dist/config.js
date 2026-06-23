"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAppConfig = getAppConfig;
exports.saveAppConfig = saveAppConfig;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const database_1 = require("./db/database");
// Load .env from root or backend directory if present
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../.env') });
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../.env') });
function getAppConfig() {
    const dbSettings = database_1.dbService.getSettings();
    // Merge database settings with env variables (env has fallback priority)
    return {
        imap_host: dbSettings.imap_host || process.env.IMAP_HOST,
        imap_port: dbSettings.imap_port || (process.env.IMAP_PORT ? parseInt(process.env.IMAP_PORT, 10) : 993),
        imap_user: dbSettings.imap_user || process.env.IMAP_USER,
        imap_password: dbSettings.imap_password || process.env.IMAP_PASSWORD,
        imap_secure: dbSettings.imap_secure !== undefined ? dbSettings.imap_secure : (process.env.IMAP_SECURE !== 'false'),
        notifier_discord_webhook: dbSettings.notifier_discord_webhook || process.env.NOTIFIER_DISCORD_WEBHOOK,
        notifier_telegram_token: dbSettings.notifier_telegram_token || process.env.NOTIFIER_TELEGRAM_TOKEN,
        notifier_telegram_chat_id: dbSettings.notifier_telegram_chat_id || process.env.NOTIFIER_TELEGRAM_CHAT_ID,
        gemini_api_key: dbSettings.gemini_api_key || process.env.GEMINI_API_KEY,
        scan_interval: dbSettings.scan_interval || (process.env.SCAN_INTERVAL ? parseInt(process.env.SCAN_INTERVAL, 10) : 5),
        last_scanned_time: dbSettings.last_scanned_time
    };
}
function saveAppConfig(newConfig) {
    database_1.dbService.updateSettings(newConfig);
}
