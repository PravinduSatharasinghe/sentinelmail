import React, { useState, useEffect } from 'react';

// Interfaces mapping database schemas
interface EmailRecord {
  id: number;
  email_id: string;
  subject: string;
  sender: string;
  sender_name: string;
  date: string;
  body_preview: string;
  threat_level: 'SAFE' | 'SPAM' | 'MALICIOUS' | 'PROMPT_INJECTION';
  threat_reason: string;
  threat_details: string; // JSON string
  is_read: number;
}

interface ScanLog {
  id: number;
  timestamp: string;
  status: 'SUCCESS' | 'ERROR';
  emails_scanned: number;
  threats_found: number;
  message: string;
}

interface Settings {
  imap_host?: string;
  imap_port?: number;
  imap_user?: string;
  imap_password?: string;
  imap_secure?: boolean;
  notifier_discord_webhook?: string;
  notifier_telegram_token?: string;
  notifier_telegram_chat_id?: string;
  gemini_api_key?: string;
  scan_interval?: number;
}

interface Stats {
  total: number;
  safe: number;
  spam: number;
  malicious: number;
  injection: number;
}

interface Toast {
  type: 'info' | 'success' | 'error';
  message: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'feed' | 'config' | 'logs'>('dashboard');
  const [stats, setStats] = useState<Stats>({ total: 0, safe: 0, spam: 0, malicious: 0, injection: 0 });
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<EmailRecord | null>(null);
  const [filterLevel, setFilterLevel] = useState<string>('ALL');
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [settings, setSettings] = useState<Settings>({
    imap_host: '',
    imap_port: 993,
    imap_user: '',
    imap_password: '',
    imap_secure: true,
    notifier_discord_webhook: '',
    notifier_telegram_token: '',
    notifier_telegram_chat_id: '',
    gemini_api_key: '',
    scan_interval: 5
  });

  const [toast, setToast] = useState<Toast | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isTestingImap, setIsTestingImap] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Trigger toast notification
  const showToast = (message: string, type: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // 1. Fetch dashboard statistics
  const fetchStats = async () => {
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };

  // 2. Fetch processed emails
  const fetchEmails = async (level: string = filterLevel) => {
    try {
      const res = await fetch(`/api/emails?threat_level=${level}&limit=100`);
      if (res.ok) {
        const data = await res.json();
        setEmails(data);
      }
    } catch (err) {
      console.error('Error fetching emails:', err);
    }
  };

  // 3. Fetch background scanner execution logs
  const fetchLogs = async () => {
    try {
      const res = await fetch('/api/logs');
      if (res.ok) {
        const data = await res.json();
        setLogs(data);
      }
    } catch (err) {
      console.error('Error fetching logs:', err);
    }
  };

  // 4. Fetch stored app settings
  const fetchSettings = async () => {
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        setSettings(data);
      }
    } catch (err) {
      console.error('Error fetching settings:', err);
    }
  };

  // Initial load & periodic polling
  useEffect(() => {
    fetchStats();
    fetchEmails();
    fetchLogs();
    fetchSettings();

    const interval = setInterval(() => {
      fetchStats();
      fetchLogs();
      // If we are looking at the feed, update it.
      if (activeTab === 'feed') {
        fetchEmails(filterLevel);
      }
    }, 10000); // Poll every 10 seconds

    return () => clearInterval(interval);
  }, [activeTab, filterLevel]);

  // Handle manual scanning click
  const triggerScan = async () => {
    setIsScanning(true);
    showToast('Background scanning execution triggered...', 'info');
    try {
      const res = await fetch('/api/scan', { method: 'POST' });
      if (res.ok) {
        showToast('Email scan completed successfully.', 'success');
        fetchStats();
        fetchEmails();
        fetchLogs();
      } else {
        showToast('Scan execution failed.', 'error');
      }
    } catch (err) {
      showToast('Error communicating with backend service.', 'error');
    } finally {
      setIsScanning(false);
    }
  };

  // Mark email as read
  const handleMarkAsRead = async (email: EmailRecord) => {
    if (email.is_read === 1) return;
    try {
      const res = await fetch(`/api/emails/${email.id}/read`, { method: 'POST' });
      if (res.ok) {
        // Update local state
        setEmails(prev => prev.map(e => e.id === email.id ? { ...e, is_read: 1 } : e));
        if (selectedEmail?.id === email.id) {
          setSelectedEmail(prev => prev ? { ...prev, is_read: 1 } : null);
        }
        fetchStats();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Delete email record
  const handleDeleteEmail = async (id: number) => {
    if (!confirm('Are you sure you want to delete this scan entry from database history?')) return;
    try {
      const res = await fetch(`/api/emails/${id}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('Email security record deleted.', 'success');
        setEmails(prev => prev.filter(e => e.id !== id));
        if (selectedEmail?.id === id) {
          setSelectedEmail(null);
        }
        fetchStats();
      }
    } catch (err) {
      showToast('Failed to delete email record.', 'error');
    }
  };

  // Clear all email history
  const handleClearHistory = async () => {
    if (!confirm('Are you sure you want to clear ALL security logs and emails? This cannot be undone.')) return;
    try {
      const res = await fetch('/api/emails/clear', { method: 'POST' });
      if (res.ok) {
        showToast('All scan history cleared.', 'success');
        setEmails([]);
        setSelectedEmail(null);
        fetchStats();
      }
    } catch (err) {
      showToast('Failed to clear database.', 'error');
    }
  };

  // Update setting field value
  const updateSettingField = (key: keyof Settings, value: any) => {
    setSettings(prev => ({
      ...prev,
      [key]: value
    }));
  };

  // Test IMAP Connection
  const handleTestImap = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTestingImap(true);
    showToast('Testing IMAP server connection credentials...', 'info');
    try {
      const res = await fetch('/api/settings/test-imap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('IMAP authentication test succeeded!', 'success');
      } else {
        showToast(data.error || 'IMAP Connection verification failed.', 'error');
      }
    } catch (err: any) {
      showToast('Network error during IMAP test.', 'error');
    } finally {
      setIsTestingImap(false);
    }
  };

  // Save Settings
  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      if (res.ok) {
        showToast('Configuration settings updated and active.', 'success');
        fetchSettings();
      } else {
        showToast('Failed to save settings.', 'error');
      }
    } catch (err) {
      showToast('Error saving settings.', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Helper to parse detailed threats JSON
  const parseThreatDetails = (detailsStr: string) => {
    try {
      return JSON.parse(detailsStr);
    } catch (e) {
      return {
        flaggedKeywords: [],
        suspiciousLinks: [],
        suspiciousAttachments: [],
        hiddenHtmlTags: [],
        promptInjectionTriggers: []
      };
    }
  };

  return (
    <div className="app-container">
      {/* Toast popup */}
      {toast && (
        <div className={`toast ${toast.type}`}>
          <span>
            {toast.type === 'success' && '✅'}
            {toast.type === 'error' && '❌'}
            {toast.type === 'info' && '⚡'}
          </span>
          <div>{toast.message}</div>
        </div>
      )}

      {/* Brand Header */}
      <header className="glass-panel header glow-violet">
        <div className="brand">
          <span className="brand-icon">🛡️</span>
          <div>
            <h1 className="brand-title">SentinelMail</h1>
            <div className="brand-subtitle">AI-Powered Email Security Shield</div>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav className="tabs-nav">
          <button 
            className={`tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            📊 Overview
          </button>
          <button 
            className={`tab-btn ${activeTab === 'feed' ? 'active' : ''}`}
            onClick={() => setActiveTab('feed')}
          >
            ✉️ Threats Feed
          </button>
          <button 
            className={`tab-btn ${activeTab === 'config' ? 'active' : ''}`}
            onClick={() => setActiveTab('config')}
          >
            ⚙️ Configuration
          </button>
          <button 
            className={`tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            🕒 System Logs
          </button>
        </nav>

        <div>
          <button 
            className={`btn-primary ${isScanning ? 'scanner-active' : ''}`}
            onClick={triggerScan}
            disabled={isScanning}
          >
            🔄 {isScanning ? 'Scanning...' : 'Scan Now'}
          </button>
        </div>
      </header>

      {/* -------------------- OVERVIEW TAB -------------------- */}
      {activeTab === 'dashboard' && (
        <>
          <section className="dashboard-grid">
            <div className="glass-panel stat-card safe glow-cyan">
              <span className="stat-label">Safe Emails</span>
              <div className="stat-value">{stats.safe}</div>
            </div>
            <div className="glass-panel stat-card spam">
              <span className="stat-label">Spam Intercepted</span>
              <div className="stat-value">{stats.spam}</div>
            </div>
            <div className="glass-panel stat-card malicious">
              <span className="stat-label">Phishing / Malicious</span>
              <div className="stat-value">{stats.malicious}</div>
            </div>
            <div className="glass-panel stat-card injection glow-violet">
              <span className="stat-label">Prompt Injections</span>
              <div className="stat-value">{stats.injection}</div>
            </div>
          </section>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
            {/* Quick Actions & Info */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <h2 style={{ fontSize: '1.25rem', color: '#ffffff' }}>Continuous Protection Status</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.5' }}>
                SentinelMail parses incoming unread mail from your configured IMAP servers in the background. 
                Any detected threat triggers notifications immediately, even when this dashboard is closed.
              </p>
              
              <div style={{ display: 'flex', gap: '16px', marginTop: '10px' }}>
                <div className="glass-panel" style={{ padding: '16px', flex: 1, background: 'rgba(255,255,255,0.01)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Scan Mode</div>
                  <div style={{ fontWeight: '600', color: 'var(--color-cyan)', marginTop: '4px' }}>IMAP POLLING ACTIVE</div>
                </div>
                <div className="glass-panel" style={{ padding: '16px', flex: 1, background: 'rgba(255,255,255,0.01)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Advanced AI</div>
                  <div style={{ 
                    fontWeight: '600', 
                    color: settings.gemini_api_key ? 'var(--color-safe)' : 'var(--text-muted)',
                    marginTop: '4px' 
                  }}>
                    {settings.gemini_api_key ? 'GEMINI FLASH ENFORCED' : 'HEURISTICS ONLY'}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 'auto', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Total database records: <strong>{stats.total}</strong></span>
                <button className="btn-danger" onClick={handleClearHistory} disabled={stats.total === 0}>
                  🗑️ Clear All Threat History
                </button>
              </div>
            </div>

            {/* Background Activity Tracker */}
            <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <h3 style={{ fontSize: '1rem', color: 'white', marginBottom: '12px' }}>Latest Scan Activity</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', flex: 1 }}>
                {logs.slice(0, 5).map((log) => (
                  <div 
                    key={log.id} 
                    style={{ 
                      padding: '10px 12px', 
                      borderRadius: '8px', 
                      background: log.status === 'ERROR' ? 'rgba(244, 63, 94, 0.05)' : 'rgba(255,255,255,0.02)',
                      borderLeft: `3px solid ${log.status === 'ERROR' ? 'var(--color-malicious)' : 'var(--color-safe)'}`,
                      fontSize: '0.8rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                      <span style={{ color: log.status === 'ERROR' ? 'var(--color-malicious)' : 'var(--color-safe)', fontWeight: 'bold' }}>
                        {log.status}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-primary)' }}>{log.message}</div>
                  </div>
                ))}
                {logs.length === 0 && (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', marginTop: '20px' }}>
                    No scan runs recorded yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* -------------------- THREATS FEED TAB -------------------- */}
      {activeTab === 'feed' && (
        <section className="glass-panel feed-container">
          {/* Sidebar list */}
          <div className="feed-list-pane">
            <div className="feed-list-header">
              <h3 style={{ fontSize: '1rem' }}>Scanned Emails ({emails.length})</h3>
              <select 
                className="feed-filter-select" 
                value={filterLevel}
                onChange={(e) => {
                  setFilterLevel(e.target.value);
                  fetchEmails(e.target.value);
                }}
              >
                <option value="ALL">All Levels</option>
                <option value="SAFE">Safe Only</option>
                <option value="SPAM">Spam Only</option>
                <option value="MALICIOUS">Malicious Only</option>
                <option value="PROMPT_INJECTION">Prompt Injections</option>
              </select>
            </div>
            
            <div className="feed-scroll">
              {emails.map((email) => (
                <div 
                  key={email.id} 
                  className={`email-item ${selectedEmail?.id === email.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedEmail(email);
                    handleMarkAsRead(email);
                  }}
                >
                  <div className="email-item-header">
                    <span className="email-sender" style={{ color: email.is_read ? 'var(--text-secondary)' : '#ffffff', fontWeight: email.is_read ? '500' : '700' }}>
                      {email.sender_name || email.sender}
                    </span>
                    <span className="email-date">{new Date(email.date).toLocaleDateString()}</span>
                  </div>
                  <div className="email-subject" style={{ fontWeight: email.is_read ? '400' : '600' }}>
                    {email.subject}
                  </div>
                  <div className="email-snippet">{email.body_preview}</div>
                  <div style={{ marginTop: '4px' }}>
                    <span className={`badge ${email.threat_level.toLowerCase()}`}>{email.threat_level}</span>
                  </div>
                </div>
              ))}

              {emails.length === 0 && (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center', padding: '40px 20px' }}>
                  No emails match the selected threat filter.
                </div>
              )}
            </div>
          </div>

          {/* Email detail view */}
          <div className="detail-pane" style={{ borderLeft: '1px solid rgba(255, 255, 255, 0.05)' }}>
            {selectedEmail ? (
              <>
                <div className="detail-header">
                  <div className="detail-title-block">
                    <h2 className="detail-subject">{selectedEmail.subject}</h2>
                    <div className="detail-meta">
                      <span>From: <strong>{selectedEmail.sender_name}</strong> &lt;{selectedEmail.sender}&gt;</span>
                      <span>Received: {new Date(selectedEmail.date).toLocaleString()}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span className={`badge ${selectedEmail.threat_level.toLowerCase()}`}>{selectedEmail.threat_level}</span>
                    <button 
                      className="btn-secondary" 
                      style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                      onClick={() => handleDeleteEmail(selectedEmail.id)}
                    >
                      🗑️ Delete
                    </button>
                  </div>
                </div>

                <div className="detail-content-grid">
                  {/* Email text body */}
                  <div className="email-body-box">
                    {selectedEmail.body_preview && !selectedEmail.body_preview.includes('...') ? (
                      selectedEmail.body_preview
                    ) : (
                      // Display body_preview as general fallback text
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '8px', marginBottom: '12px' }}>
                          EMAIL BODY ANALYSIS EXCERPT
                        </div>
                        {selectedEmail.body_preview}
                      </div>
                    )}
                  </div>

                  {/* Threat analysis report panel */}
                  <div className="security-report-box">
                    <div className="report-section" style={{ borderLeft: `3px solid var(--color-${selectedEmail.threat_level.toLowerCase() === 'prompt_injection' ? 'injection' : selectedEmail.threat_level.toLowerCase()})` }}>
                      <div className="report-section-title">Verdict Summary</div>
                      <div className="report-reason-text"><strong>{selectedEmail.threat_reason}</strong></div>
                    </div>

                    {/* Parser Details */}
                    {(() => {
                      const details = parseThreatDetails(selectedEmail.threat_details);
                      
                      return (
                        <>
                          {/* Prompt Injection Findings */}
                          {selectedEmail.threat_level === 'PROMPT_INJECTION' && (
                            <div className="report-section">
                              <div className="report-section-title">Prompt Injection Triggers</div>
                              <ul className="indicator-list">
                                {details.promptInjectionTriggers?.map((trig: string, idx: number) => (
                                  <li key={idx} className="indicator-item">{trig}</li>
                                ))}
                                {details.hiddenHtmlTags?.map((tag: string, idx: number) => (
                                  <li key={idx} className="indicator-item" style={{ borderLeftColor: 'var(--color-cyan)' }}>
                                    {tag}
                                  </li>
                                ))}
                                {(!details.promptInjectionTriggers?.length && !details.hiddenHtmlTags?.length) && (
                                  <li className="indicator-item">Advanced AI classifier identified adversarial instruction overrides.</li>
                                )}
                              </ul>
                            </div>
                          )}

                          {/* Phishing domains / Dangerous Links */}
                          {details.suspiciousLinks?.length > 0 && (
                            <div className="report-section">
                              <div className="report-section-title">URL Analysis (Mismatches Found)</div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {details.suspiciousLinks.map((link: any, idx: number) => (
                                  <div key={idx} className="link-warning-item">
                                    <strong>{link.text}</strong>
                                    <span className="link-warning-text">{link.reason}</span>
                                    <span className="link-warning-dest">Target: {link.url}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Dangerous Attachments */}
                          {details.suspiciousAttachments?.length > 0 && (
                            <div className="report-section">
                              <div className="report-section-title">Dangerous Files Attached</div>
                              <ul className="indicator-list">
                                {details.suspiciousAttachments.map((file: string, idx: number) => (
                                  <li key={idx} className="indicator-item" style={{ borderLeftColor: 'var(--color-malicious)', color: '#fda4af' }}>
                                    📁 {file}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Heuristics Keywords Flagged */}
                          {details.flaggedKeywords?.length > 0 && (
                            <div className="report-section">
                              <div className="report-section-title">Spam Scoring Flags</div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                {details.flaggedKeywords.map((kw: string, idx: number) => (
                                  <span key={idx} style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Gemini AI Details */}
                          {details.aiAnalysis && (
                            <div className="report-section" style={{ borderLeftColor: 'var(--color-violet)' }}>
                              <div className="report-section-title">Gemini AI Audit Metrics</div>
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                                Confidence level: <strong>{(details.aiAnalysis.confidence * 100).toFixed(0)}%</strong>
                              </div>
                              <ul className="indicator-list">
                                {details.aiAnalysis.indicators?.map((ind: string, idx: number) => (
                                  <li key={idx} className="indicator-item" style={{ borderLeftColor: 'var(--color-cyan)', fontSize: '0.75rem' }}>
                                    {ind}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </>
            ) : (
              <div className="detail-empty">
                <span className="detail-empty-icon">🛡️</span>
                <h3>Select an email to view threat analysis report</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Detailed heuristics, link mappings, and injection evaluations will display here.</p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* -------------------- CONFIGURATION TAB -------------------- */}
      {activeTab === 'config' && (
        <section className="glass-panel config-layout">
          {/* Connection settings */}
          <form className="config-form" onSubmit={handleTestImap}>
            <h3 className="config-title">📨 Mailbox IMAP Source</h3>
            
            <div className="form-group">
              <label>IMAP Host Server</label>
              <input 
                type="text" 
                placeholder="e.g. imap.gmail.com" 
                value={settings.imap_host || ''} 
                onChange={(e) => updateSettingField('imap_host', e.target.value)}
                required
              />
              <span className="form-help">The IMAP server domain of your email provider.</span>
            </div>

            <div className="form-group-row">
              <div className="form-group">
                <label>IMAP Username (Email)</label>
                <input 
                  type="text" 
                  placeholder="e.g. yourname@gmail.com" 
                  value={settings.imap_user || ''} 
                  onChange={(e) => updateSettingField('imap_user', e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>IMAP Port</label>
                <input 
                  type="number" 
                  placeholder="993" 
                  value={settings.imap_port || 993} 
                  onChange={(e) => updateSettingField('imap_port', parseInt(e.target.value, 10))}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label>IMAP Password (or App Password)</label>
              <input 
                type="password" 
                placeholder="IMAP Auth Password" 
                value={settings.imap_password || ''} 
                onChange={(e) => updateSettingField('imap_password', e.target.value)}
                required
              />
              <span className="form-help">
                For Gmail or Outlook, you **MUST** generate an <strong>App Password</strong> in your account security console. Plain account passwords will be blocked.
              </span>
            </div>

            <div className="form-group">
              <div className="form-row-checkbox">
                <input 
                  type="checkbox" 
                  id="ssl" 
                  checked={settings.imap_secure !== false} 
                  onChange={(e) => updateSettingField('imap_secure', e.target.checked)}
                />
                <label htmlFor="ssl" style={{ cursor: 'pointer' }}>Enforce Secure SSL/TLS Connection</label>
              </div>
            </div>

            <div className="form-group">
              <label>Scan Interval (Minutes)</label>
              <input 
                type="number" 
                min="1" 
                max="1440" 
                value={settings.scan_interval || 5} 
                onChange={(e) => updateSettingField('scan_interval', parseInt(e.target.value, 10))}
                required
              />
              <span className="form-help">How frequently the continuous background daemon polls for new emails.</span>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-secondary" disabled={isTestingImap}>
                {isTestingImap ? 'Testing...' : '⚡ Test Connection'}
              </button>
              <button 
                type="button" 
                className="btn-primary" 
                onClick={handleSaveSettings}
                disabled={isSavingSettings}
              >
                💾 Save Configuration
              </button>
            </div>
          </form>

          {/* Alerting channels and AI features */}
          <div className="config-form" style={{ borderLeft: '1px solid rgba(255,255,255,0.05)' }}>
            <h3 className="config-title">🤖 AI Classifier & Alerts</h3>
            
            <div className="form-group">
              <label>Gemini API Token (Optional)</label>
              <input 
                type="password" 
                placeholder="AIzaSy..." 
                value={settings.gemini_api_key || ''} 
                onChange={(e) => updateSettingField('gemini_api_key', e.target.value)}
              />
              <span className="form-help">
                If provided, SentinelMail will route parsed text bodies through Gemini 1.5 Flash for advanced zero-click prompt injection audit. 
                If left blank, local regex/heuristics pattern-matching is used.
              </span>
            </div>

            <h3 className="config-title" style={{ marginTop: '16px' }}>🚨 Threat Notification Channels</h3>

            <div className="form-group">
              <label>Discord Webhook Target URL</label>
              <input 
                type="text" 
                placeholder="https://discord.com/api/webhooks/..." 
                value={settings.notifier_discord_webhook || ''} 
                onChange={(e) => updateSettingField('notifier_discord_webhook', e.target.value)}
              />
              <span className="form-help">Receive rich embed notifications directly on your Discord server when threats are caught.</span>
            </div>

            <div className="form-group-row">
              <div className="form-group">
                <label>Telegram Bot Secret Token</label>
                <input 
                  type="password" 
                  placeholder="bot123456789:ABCdef..." 
                  value={settings.notifier_telegram_token || ''} 
                  onChange={(e) => updateSettingField('notifier_telegram_token', e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Chat ID</label>
                <input 
                  type="text" 
                  placeholder="e.g. -10015555" 
                  value={settings.notifier_telegram_chat_id || ''} 
                  onChange={(e) => updateSettingField('notifier_telegram_chat_id', e.target.value)}
                />
              </div>
            </div>
            <span className="form-help">Pushes immediate markdown summaries to your Telegram bot.</span>
          </div>
        </section>
      )}

      {/* -------------------- LOGS TAB -------------------- */}
      {activeTab === 'logs' && (
        <section className="glass-panel logs-layout">
          <div className="logs-header">
            <h2 style={{ fontSize: '1.2rem', color: '#ffffff' }}>System Background Daemon Scan logs</h2>
            <button className="btn-secondary" onClick={fetchLogs}>🔄 Refresh Logs</button>
          </div>
          
          <div className="logs-scroll">
            <table className="logs-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Status</th>
                  <th>Unread Fetched</th>
                  <th>Threats Flagged</th>
                  <th>Execution Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td>
                      <span className={`badge ${log.status === 'ERROR' ? 'malicious' : 'safe'}`}>
                        {log.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{log.emails_scanned}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold', color: log.threats_found > 0 ? 'var(--color-malicious)' : 'var(--text-secondary)' }}>
                      {log.threats_found}
                    </td>
                    <td style={{ color: log.status === 'ERROR' ? 'var(--color-malicious)' : 'var(--text-primary)' }}>
                      {log.message}
                    </td>
                  </tr>
                ))}

                {logs.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                      No background cycles recorded in database history yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
