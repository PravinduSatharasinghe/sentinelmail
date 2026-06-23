import { getAppConfig } from '../config';
import { dbService } from '../db/database';
import { emailFetcher } from './emailFetcher';
import { analyzer } from './analyzer';
import { notifier } from './notifier';

let schedulerTimeoutId: NodeJS.Timeout | null = null;
let isScanning = false;

export const scheduler = {
  /**
   * Start the continuous scanning background loop
   */
  start(): void {
    console.log('SentinelMail continuous background scanner initialized.');
    this.runScanCycle();
  },

  /**
   * Stop the scheduler (useful for shutdowns or forced restarts)
   */
  stop(): void {
    if (schedulerTimeoutId) {
      clearTimeout(schedulerTimeoutId);
      schedulerTimeoutId = null;
    }
    console.log('SentinelMail continuous background scanner stopped.');
  },

  /**
   * Executes a single email fetch and threat analysis pass
   */
  async runScanCycle(): Promise<void> {
    if (isScanning) return;
    isScanning = true;

    const config = getAppConfig();
    
    // Check if IMAP is configured
    if (!config.imap_host || !config.imap_user || !config.imap_password) {
      console.log('Background Scanner: IMAP is not configured yet. Skipping cycle.');
      dbService.addScanLog({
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
      const newEmails = await emailFetcher.fetchNewEmails(config);
      emailsScannedCount = newEmails.length;

      // 2. Parse and analyze each email
      for (const email of newEmails) {
        // Run analysis (local heuristics + Gemini API if key is available)
        const analysis = await analyzer.analyzeEmail(email, config.gemini_api_key);

        // Try to save to DB. dbService.saveEmail will return false if messageId is already saved (duplicates safety)
        const isNewRecord = dbService.saveEmail({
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
            await notifier.sendAlert(
              {
                subject: email.subject,
                sender: email.sender,
                sender_name: email.senderName,
                date: email.date
              },
              analysis.threatLevel as any,
              analysis.threatReason,
              config
            );
          }
        }
      }

      // Record successful scan
      dbService.addScanLog({
        status: 'SUCCESS',
        emails_scanned: emailsScannedCount,
        threats_found: threatsFoundCount,
        message: `Successfully completed. Scanned ${emailsScannedCount} unread email(s). Found ${threatsFoundCount} threat(s).`
      });

    } catch (err: any) {
      console.error('Background Scanner error during runScanCycle:', err);
      dbService.addScanLog({
        status: 'ERROR',
        emails_scanned: 0,
        threats_found: 0,
        message: err.message || 'Unknown error during scan execution.'
      });
    } finally {
      this.scheduleNextRun(config.scan_interval || 5);
      isScanning = false;
    }
  },

  /**
   * Schedule the next pass based on settings
   */
  scheduleNextRun(intervalMinutes: number): void {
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
