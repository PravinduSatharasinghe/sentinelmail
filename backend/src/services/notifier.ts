import { Settings } from '../db/database';

export const notifier = {
  /**
   * Dispatches alerts to Discord and Telegram if configured
   */
  async sendAlert(
    email: { subject: string; sender: string; sender_name: string; date: string },
    threatLevel: 'SPAM' | 'MALICIOUS' | 'PROMPT_INJECTION',
    reason: string,
    settings: Settings
  ): Promise<void> {
    const promises: Promise<any>[] = [];

    if (settings.notifier_discord_webhook) {
      promises.push(this.sendDiscordWebhook(email, threatLevel, reason, settings.notifier_discord_webhook));
    }

    if (settings.notifier_telegram_token && settings.notifier_telegram_chat_id) {
      promises.push(
        this.sendTelegramMessage(
          email,
          threatLevel,
          reason,
          settings.notifier_telegram_token,
          settings.notifier_telegram_chat_id
        )
      );
    }

    if (promises.length > 0) {
      await Promise.allSettled(promises);
    }
  },

  /**
   * Send a rich embed notification to Discord
   */
  async sendDiscordWebhook(
    email: { subject: string; sender: string; sender_name: string; date: string },
    threatLevel: 'SPAM' | 'MALICIOUS' | 'PROMPT_INJECTION',
    reason: string,
    webhookUrl: string
  ): Promise<void> {
    // Colors: Spam = Yellow (15844367), Malicious = Red (15105570), Prompt Injection = Purple (10181046)
    const colorMap = {
      SPAM: 15844367,
      MALICIOUS: 15105570,
      PROMPT_INJECTION: 10181046
    };

    const emojis = {
      SPAM: '⚠️',
      MALICIOUS: '🔥',
      PROMPT_INJECTION: '🛡️'
    };

    const embed = {
      title: `${emojis[threatLevel]} SentinelMail: ${threatLevel} Email Detected`,
      description: `We processed a new email with a classification of **${threatLevel}**.`,
      color: colorMap[threatLevel],
      fields: [
        { name: 'Subject', value: email.subject || '(No Subject)', inline: false },
        { name: 'From', value: `${email.sender_name || 'Unknown'} <${email.sender}>`, inline: true },
        { name: 'Date', value: new Date(email.date).toLocaleString(), inline: true },
        { name: 'Detection Reason', value: reason, inline: false }
      ],
      footer: { text: 'SentinelMail Daemon Security Feed' },
      timestamp: new Date().toISOString()
    };

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'SentinelMail Detector',
          avatar_url: 'https://images.unsplash.com/photo-1614064641938-3bbee52942c7?w=128',
          embeds: [embed]
        })
      });

      if (!response.ok) {
        throw new Error(`Discord returned status ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to send Discord notification:', err);
    }
  },

  /**
   * Send a markdown alert message to Telegram
   */
  async sendTelegramMessage(
    email: { subject: string; sender: string; sender_name: string; date: string },
    threatLevel: 'SPAM' | 'MALICIOUS' | 'PROMPT_INJECTION',
    reason: string,
    token: string,
    chatId: string
  ): Promise<void> {
    const emojis = {
      SPAM: '⚠️',
      MALICIOUS: '🔥',
      PROMPT_INJECTION: '🛡️'
    };

    const message = `
${emojis[threatLevel]} *SentinelMail: ${threatLevel} Detected*

*Subject:* ${this.escapeMarkdown(email.subject || '(No Subject)')}
*From:* ${this.escapeMarkdown(email.sender_name || 'Unknown')} \`<${this.escapeMarkdown(email.sender)}>\`
*Date:* ${this.escapeMarkdown(new Date(email.date).toLocaleString())}

*Reason:*
${this.escapeMarkdown(reason)}
    `.trim();

    const url = `https://api.telegram.org/bot${token}/sendMessage`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'Markdown'
        })
      });

      if (!response.ok) {
        throw new Error(`Telegram API returned status ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to send Telegram notification:', err);
    }
  },

  escapeMarkdown(text: string): string {
    return text
      .replace(/_/g, '\\_')
      .replace(/\*/g, '\\*')
      .replace(/\[/g, '\\[')
      .replace(/`/g, '\\`');
  }
};
