import { Router, Request, Response } from 'express';
import { dbService } from '../db/database';
import { getAppConfig, saveAppConfig } from '../config';
import { emailFetcher } from '../services/emailFetcher';
import { scheduler } from '../services/scheduler';

const router = Router();

// 1. Get stats
router.get('/stats', (req: Request, res: Response) => {
  try {
    const stats = dbService.getEmailStats();
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Get emails
router.get('/emails', (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    const threatLevel = (req.query.threat_level as string) || 'ALL';

    const emails = dbService.getEmails(limit, offset, threatLevel);
    res.json(emails);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Mark email as read
router.post('/emails/:id/read', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    dbService.markEmailAsRead(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Delete email
router.delete('/emails/:id', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    dbService.deleteEmail(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Clear all emails
router.post('/emails/clear', (req: Request, res: Response) => {
  try {
    dbService.clearEmails();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Get settings
router.get('/settings', (req: Request, res: Response) => {
  try {
    const settings = dbService.getSettings();
    // Mask password for security
    const maskedSettings = {
      ...settings,
      imap_password: settings.imap_password ? '********' : ''
    };
    res.json(maskedSettings);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Save settings
router.post('/settings', (req: Request, res: Response) => {
  try {
    const incoming = req.body;
    const current = dbService.getSettings();

    // If password is masked, preserve current password
    if (incoming.imap_password === '********') {
      incoming.imap_password = current.imap_password;
    }

    saveAppConfig(incoming);
    
    // Dynamically reschedule background worker with new interval
    if (incoming.scan_interval) {
      scheduler.scheduleNextRun(parseInt(incoming.scan_interval, 10));
    }

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 8. Test IMAP credentials
router.post('/settings/test-imap', async (req: Request, res: Response) => {
  try {
    const checkSettings = req.body;
    const current = dbService.getSettings();

    if (checkSettings.imap_password === '********') {
      checkSettings.imap_password = current.imap_password;
    }

    const isSuccess = await emailFetcher.testConnection(checkSettings);
    res.json({ success: isSuccess });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'IMAP connection failed' });
  }
});

// 9. Get scan logs
router.get('/logs', (req: Request, res: Response) => {
  try {
    const logs = dbService.getScanLogs();
    res.json(logs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 10. Manual scan trigger
router.post('/scan', async (req: Request, res: Response) => {
  try {
    // Fire-and-forget or await? Let's await to give instant feedback in the dashboard
    await scheduler.runScanCycle();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
