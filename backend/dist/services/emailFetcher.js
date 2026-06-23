"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emailFetcher = void 0;
const imapflow_1 = require("imapflow");
const mailparser_1 = require("mailparser");
exports.emailFetcher = {
    /**
     * Test the connection to the IMAP server with the given settings
     */
    async testConnection(settings) {
        if (!settings.imap_host || !settings.imap_user || !settings.imap_password) {
            throw new Error('Missing IMAP credentials');
        }
        const client = new imapflow_1.ImapFlow({
            host: settings.imap_host,
            port: settings.imap_port || 993,
            secure: settings.imap_secure !== false,
            auth: {
                user: settings.imap_user,
                pass: settings.imap_password
            },
            logger: false,
            connectionTimeout: 10000,
            greetingTimeout: 10000
        });
        try {
            await client.connect();
            await client.logout();
            return true;
        }
        catch (error) {
            console.error('IMAP Test Connection Error:', error);
            throw new Error(error.message || 'Failed to connect to IMAP server');
        }
    },
    /**
     * Fetches unread emails from the inbox
     */
    async fetchNewEmails(settings) {
        if (!settings.imap_host || !settings.imap_user || !settings.imap_password) {
            throw new Error('IMAP connection parameters are not fully configured.');
        }
        const client = new imapflow_1.ImapFlow({
            host: settings.imap_host,
            port: settings.imap_port || 993,
            secure: settings.imap_secure !== false,
            auth: {
                user: settings.imap_user,
                pass: settings.imap_password
            },
            logger: false,
            connectionTimeout: 15000,
            greetingTimeout: 15000
        });
        await client.connect();
        const emails = [];
        // Select INBOX mailbox
        const lock = await client.getMailboxLock('INBOX');
        try {
            // Search for unread (UNSEEN) messages
            const uids = await client.search({ seen: false });
            // Fetch and parse messages
            // We process them one by one to avoid memory exhaustion on large folders
            if (uids && uids.length > 0) {
                for (const uid of uids) {
                    try {
                        // Fetch raw email source
                        const message = await client.fetchOne(uid.toString(), { source: true });
                        if (!message || !message.source)
                            continue;
                        // Parse raw MIME email source using mailparser
                        const parsed = await (0, mailparser_1.simpleParser)(message.source);
                        const emailId = parsed.messageId || `uid-${uid}-${Date.now()}`;
                        const subject = parsed.subject || '(No Subject)';
                        let sender = '';
                        let senderName = '';
                        if (parsed.from && parsed.from.value && parsed.from.value.length > 0) {
                            sender = parsed.from.value[0].address || '';
                            senderName = parsed.from.value[0].name || '';
                        }
                        const date = parsed.date ? parsed.date.toISOString() : new Date().toISOString();
                        const bodyText = parsed.text || '';
                        const bodyHtml = typeof parsed.html === 'string' ? parsed.html : '';
                        const attachments = (parsed.attachments || []).map(att => ({
                            filename: att.filename,
                            contentType: att.contentType,
                            size: att.size
                        }));
                        emails.push({
                            emailId,
                            subject,
                            sender,
                            senderName,
                            date,
                            bodyText,
                            bodyHtml,
                            attachments
                        });
                    }
                    catch (msgErr) {
                        console.error(`Error parsing message UID ${uid}:`, msgErr);
                    }
                }
            }
        }
        finally {
            lock.release();
        }
        await client.logout();
        return emails;
    }
};
