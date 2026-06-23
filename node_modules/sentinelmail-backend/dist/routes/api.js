"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const database_1 = require("../db/database");
const config_1 = require("../config");
const emailFetcher_1 = require("../services/emailFetcher");
const scheduler_1 = require("../services/scheduler");
const router = (0, express_1.Router)();
// 1. Get stats
router.get('/stats', (req, res) => {
    try {
        const stats = database_1.dbService.getEmailStats();
        res.json(stats);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 2. Get emails
router.get('/emails', (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        const threatLevel = req.query.threat_level || 'ALL';
        const emails = database_1.dbService.getEmails(limit, offset, threatLevel);
        res.json(emails);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 3. Mark email as read
router.post('/emails/:id/read', (req, res) => {
    try {
        const id = parseInt(req.params.id);
        database_1.dbService.markEmailAsRead(id);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 4. Delete email
router.delete('/emails/:id', (req, res) => {
    try {
        const id = parseInt(req.params.id);
        database_1.dbService.deleteEmail(id);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 5. Clear all emails
router.post('/emails/clear', (req, res) => {
    try {
        database_1.dbService.clearEmails();
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 6. Get settings
router.get('/settings', (req, res) => {
    try {
        const settings = database_1.dbService.getSettings();
        // Mask password for security
        const maskedSettings = {
            ...settings,
            imap_password: settings.imap_password ? '********' : ''
        };
        res.json(maskedSettings);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 7. Save settings
router.post('/settings', (req, res) => {
    try {
        const incoming = req.body;
        const current = database_1.dbService.getSettings();
        // If password is masked, preserve current password
        if (incoming.imap_password === '********') {
            incoming.imap_password = current.imap_password;
        }
        (0, config_1.saveAppConfig)(incoming);
        // Dynamically reschedule background worker with new interval
        if (incoming.scan_interval) {
            scheduler_1.scheduler.scheduleNextRun(parseInt(incoming.scan_interval, 10));
        }
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 8. Test IMAP credentials
router.post('/settings/test-imap', async (req, res) => {
    try {
        const checkSettings = req.body;
        const current = database_1.dbService.getSettings();
        if (checkSettings.imap_password === '********') {
            checkSettings.imap_password = current.imap_password;
        }
        const isSuccess = await emailFetcher_1.emailFetcher.testConnection(checkSettings);
        res.json({ success: isSuccess });
    }
    catch (error) {
        res.status(400).json({ error: error.message || 'IMAP connection failed' });
    }
});
// 9. Get scan logs
router.get('/logs', (req, res) => {
    try {
        const logs = database_1.dbService.getScanLogs();
        res.json(logs);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
// 10. Manual scan trigger
router.post('/scan', async (req, res) => {
    try {
        // Fire-and-forget or await? Let's await to give instant feedback in the dashboard
        await scheduler_1.scheduler.runScanCycle();
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
exports.default = router;
