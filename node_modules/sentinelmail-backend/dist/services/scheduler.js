"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scheduler = void 0;
const config_1 = require("../config");
const database_1 = require("../db/database");
const emailFetcher_1 = require("./emailFetcher");
const analyzer_1 = require("./analyzer");
const notifier_1 = require("./notifier");
let schedulerTimeoutId = null;
let isScanning = false;
exports.scheduler = {
    /**
     * Start the continuous scanning background loop
     */
    start() {
        console.log('SentinelMail continuous background scanner initialized.');
        this.runScanCycle();
    },
    /**
     * Stop the scheduler (useful for shutdowns or forced restarts)
     */
    stop() {
        if (schedulerTimeoutId) {
            clearTimeout(schedulerTimeoutId);
            schedulerTimeoutId = null;
        }
        console.log('SentinelMail continuous background scanner stopped.');
    },
    /**
     * Executes a single email fetch and threat analysis pass
     */
    async runScanCycle() {
        if (isScanning)
            return;
        isScanning = true;
        const config = (0, config_1.getAppConfig)();
        // Check if IMAP is configured
        if (!config.imap_host || !config.imap_user || !config.imap_password) {
            console.log('Background Scanner: IMAP is not configured yet. Skipping cycle.');
            database_1.dbService.addScanLog({
                status: 'SUCCESS',
                emails_scanned: 0,
                threats_found: 0,
                message: 'Scanner Idle: IMAP configuration missing. Set up credentials via the settings panel.'
            });
            this.scheduleNextRun(config.scan_interval || 5);
            isScanning = false;
            return;
        }
        console.log(`Background Scanner: Connecting to ${config.imap_host} to scan emails...`);
        let emailsScannedCount = 0;
        let threatsFoundCount = 0;
        try {
            // 1. Fetch unread emails
            const newEmails = await emailFetcher_1.emailFetcher.fetchNewEmails(config);
            emailsScannedCount = newEmails.length;
            // 2. Parse and analyze each email
            for (const email of newEmails) {
                // Run analysis (local heuristics + Gemini API if key is available)
                const analysis = await analyzer_1.analyzer.analyzeEmail(email, config.gemini_api_key);
                // Try to save to DB. dbService.saveEmail will return false if messageId is already saved (duplicates safety)
                const isNewRecord = database_1.dbService.saveEmail({
                    email_id: email.emailId,
                    subject: email.subject,
                    sender: email.sender,
                    sender_name: email.senderName,
                    date: email.date,
                    body_preview: email.bodyText.substring(0, 150) + (email.bodyText.length > 150 ? '...' : ''),
                    threat_level: analysis.threatLevel,
                    threat_reason: analysis.threatReason,
                    threat_details: JSON.stringify(analysis.threatDetails)
                });
                if (isNewRecord) {
                    if (analysis.threatLevel !== 'SAFE') {
                        threatsFoundCount++;
                        // Dispatch alerts
                        await notifier_1.notifier.sendAlert({
                            subject: email.subject,
                            sender: email.sender,
                            sender_name: email.senderName,
                            date: email.date
                        }, analysis.threatLevel, analysis.threatReason, config);
                    }
                }
            }
            // Record successful scan
            database_1.dbService.addScanLog({
                status: 'SUCCESS',
                emails_scanned: emailsScannedCount,
                threats_found: threatsFoundCount,
                message: `Successfully completed. Scanned ${emailsScannedCount} unread email(s). Found ${threatsFoundCount} threat(s).`
            });
        }
        catch (err) {
            console.error('Background Scanner error during runScanCycle:', err);
            database_1.dbService.addScanLog({
                status: 'ERROR',
                emails_scanned: 0,
                threats_found: 0,
                message: err.message || 'Unknown error during scan execution.'
            });
        }
        finally {
            this.scheduleNextRun(config.scan_interval || 5);
            isScanning = false;
        }
    },
    /**
     * Schedule the next pass based on settings
     */
    scheduleNextRun(intervalMinutes) {
        if (schedulerTimeoutId) {
            clearTimeout(schedulerTimeoutId);
        }
        const delayMs = intervalMinutes * 60 * 1000;
        console.log(`Background Scanner: Next scan scheduled in ${intervalMinutes} minutes.`);
        schedulerTimeoutId = setTimeout(() => {
            this.runScanCycle();
        }, delayMs);
    }
};
