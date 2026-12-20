import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  FileText,
  Forward,
  Inbox,
  Mail,
  MailOpen,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  ShieldAlert,
  SquarePen,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Button } from '@heroui/react';
import type { GoogleAccountConnection } from '../../lib/googleCalendar';
import { sanitizeEmailHtml } from '../../lib/emailSanitize';
import {
  extractEmailAddress,
  fetchContactAvatars,
  getGmailMessageDetail,
  GmailScopeError,
  listGmailMessages,
  modifyGmailMessageLabels,
  sendGmailMessage,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type MailFolderId,
} from '../../lib/gmailApi';

interface MailModuleProps {
  accounts: GoogleAccountConnection[];
  onConnectAccount: (loginHint?: string) => Promise<void>;
  onOpenSettings: () => void;
  onRefreshAccounts?: () => void;
}

const FOLDERS: { id: MailFolderId; label: string; icon: typeof Inbox }[] = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'SENT', label: 'Sent', icon: Send },
  { id: 'DRAFT', label: 'Draft', icon: FileText },
  { id: 'SPAM', label: 'Spam', icon: ShieldAlert },
  { id: 'ARCHIVE', label: 'Archive', icon: Archive },
  { id: 'TRASH', label: 'Trash', icon: Trash2 },
];

// In-memory session cache (never persisted to Drive/localStorage) for instant folder switches & message re-opens
const mailListCache = new Map<string, { messages: GmailMessageSummary[]; nextPageToken?: string }>();
const mailDetailCache = new Map<string, GmailMessageDetail>();

export function clearMailMemoryCache(): void {
  mailListCache.clear();
  mailDetailCache.clear();
}

const AVATAR_COLORS = [
  '#f97316',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#eab308',
  '#6366f1',
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || '?';
}

function formatMailDate(timestamp: number, fallbackDate: string): string {
  if (!timestamp) return fallbackDate;
  const d = new Date(timestamp);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const timeStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (isToday) {
    const diffMs = Math.max(0, now.getTime() - d.getTime());
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return `${timeStr} (agora)`;
    if (diffMins < 60) return `${timeStr} (há ${diffMins} min)`;
    const diffHours = Math.floor(diffMins / 60);
    return `${timeStr} (há ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'})`;
  }

  return `${d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  })}, ${timeStr}`;
}

export function MailModule({
  accounts,
  onConnectAccount,
  onOpenSettings,
  onRefreshAccounts,
}: MailModuleProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    () => accounts[0]?.id || '',
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [activeFolder, setActiveFolder] = useState<MailFolderId>('INBOX');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsScopeAuth, setNeedsScopeAuth] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [readingMessage, setReadingMessage] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [explicitlyAllowedImageIds, setExplicitlyAllowedImageIds] = useState<Set<string>>(new Set());
  const [explicitlyBlockedImageIds, setExplicitlyBlockedImageIds] = useState<Set<string>>(new Set());

  const isSuspiciousEmail = useMemo(() => {
    if (!readingMessage) return false;
    if (activeFolder === 'SPAM' || activeFolder === 'TRASH') return true;
    return (
      readingMessage.labelIds.includes('SPAM') ||
      readingMessage.labelIds.includes('TRASH')
    );
  }, [readingMessage, activeFolder]);

  const sanitizedEmail = useMemo(() => {
    if (!readingMessage?.bodyHtml) return null;
    const allowRemoteImages = isSuspiciousEmail
      ? explicitlyAllowedImageIds.has(readingMessage.id)
      : !explicitlyBlockedImageIds.has(readingMessage.id);
    return sanitizeEmailHtml(readingMessage.bodyHtml, {
      allowRemoteImages,
    });
  }, [
    readingMessage?.id,
    readingMessage?.bodyHtml,
    isSuspiciousEmail,
    explicitlyAllowedImageIds,
    explicitlyBlockedImageIds,
  ]);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sending, setSending] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [accounts, selectedAccountId]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null,
    [accounts, selectedAccountId],
  );

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  const fetchMessages = useCallback(async () => {
    if (!activeAccount?.accessToken) {
      setMessages([]);
      return;
    }
    const cacheKey = `${activeAccount.id}:${activeFolder}:${searchQuery.trim()}`;
    const cached = mailListCache.get(cacheKey);
    if (cached) {
      setMessages(cached.messages);
      setNextPageToken(cached.nextPageToken);
    }
    setLoading(true);
    setError(null);
    setNeedsScopeAuth(false);
    setSelectedIds(new Set());
    try {
      const res = await listGmailMessages(activeAccount, {
        folder: activeFolder,
        query: searchQuery.trim() || undefined,
        maxResults: 20,
      });
      mailListCache.set(cacheKey, res);
      setMessages(res.messages);
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      if (err instanceof GmailScopeError) {
        setNeedsScopeAuth(true);
        setError(err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar e-mails.';
        if (msg.includes('Sessão expirada') && onRefreshAccounts) {
          onRefreshAccounts();
        }
        setError(msg);
      }
      if (!cached) setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [activeAccount?.id, activeAccount?.accessToken, activeFolder, searchQuery]);

  const handleLoadMore = useCallback(async () => {
    if (!activeAccount?.accessToken || !nextPageToken || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await listGmailMessages(activeAccount, {
        folder: activeFolder,
        query: searchQuery.trim() || undefined,
        maxResults: 25,
        pageToken: nextPageToken,
      });
      setMessages((prev) => {
        const merged = [...prev, ...res.messages];
        const cacheKey = `${activeAccount.id}:${activeFolder}:${searchQuery.trim()}`;
        mailListCache.set(cacheKey, { messages: merged, nextPageToken: res.nextPageToken });
        return merged;
      });
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar mais e-mails.');
    } finally {
      setLoadingMore(false);
    }
  }, [activeAccount?.id, activeAccount?.accessToken, activeFolder, loadingMore, nextPageToken, searchQuery]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !nextPageToken || loading || loadingMore || readingMessage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void handleLoadMore();
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [handleLoadMore, loading, loadingMore, nextPageToken, readingMessage]);

  useEffect(() => {
    if (!activeAccount?.accessToken || messages.length === 0) return;
    let cancelled = false;
    const emails = messages.map((m) => m.from);
    void fetchContactAvatars(activeAccount, emails).then((found) => {
      if (!cancelled && Object.keys(found).length > 0) {
        setAvatarMap((prev) => ({ ...prev, ...found }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.accessToken, messages]);

  useEffect(() => {
    setReadingMessage(null);
    void fetchMessages();
  }, [fetchMessages]);

  const unreadCount = useMemo(
    () => messages.filter((m) => m.isUnread).length,
    [messages],
  );

  const handleOpenMessage = async (msg: GmailMessageSummary) => {
    if (!activeAccount?.accessToken) return;
    const detailKey = `${activeAccount.id}:${msg.id}`;
    const cachedDetail = mailDetailCache.get(detailKey);
    if (cachedDetail) {
      setReadingMessage(cachedDetail);
      setLoadingDetail(false);
    } else {
      setLoadingDetail(true);
    }
    try {
      const detail = cachedDetail ?? (await getGmailMessageDetail(activeAccount, msg.id));
      mailDetailCache.set(detailKey, detail);
      setReadingMessage(detail);
      if (msg.isUnread) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, isUnread: false } : m)),
        );
        void modifyGmailMessageLabels(activeAccount, msg.id, {
          removeLabelIds: ['UNREAD'],
        }).catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir mensagem.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleBatchAction = async (action: 'archive' | 'trash' | 'read') => {
    if (!activeAccount?.accessToken || selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    try {
      await Promise.all(
        ids.map((id) => {
          if (action === 'archive') {
            return modifyGmailMessageLabels(activeAccount, id, {
              removeLabelIds: ['INBOX'],
            });
          }
          if (action === 'trash') {
            return modifyGmailMessageLabels(activeAccount, id, {
              addLabelIds: ['TRASH'],
              removeLabelIds: ['INBOX'],
            });
          }
          return modifyGmailMessageLabels(activeAccount, id, {
            removeLabelIds: ['UNREAD'],
          });
        }),
      );
      if (action === 'read') {
        setMessages((prev) =>
          prev.map((m) => (selectedIds.has(m.id) ? { ...m, isUnread: false } : m)),
        );
      } else {
        setMessages((prev) => prev.filter((m) => !selectedIds.has(m.id)));
      }
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao executar ação.');
    }
  };

  const handleSingleAction = async (
    action: 'archive' | 'trash' | 'spam' | 'unread' | 'toggleStar',
  ) => {
    if (!activeAccount?.accessToken || !readingMessage) return;
    const id = readingMessage.id;
    try {
      if (action === 'toggleStar') {
        const isStarred = readingMessage.labelIds.includes('STARRED');
        await modifyGmailMessageLabels(activeAccount, id, {
          addLabelIds: isStarred ? undefined : ['STARRED'],
          removeLabelIds: isStarred ? ['STARRED'] : undefined,
        });
        const nextLabels = isStarred
          ? readingMessage.labelIds.filter((l) => l !== 'STARRED')
          : [...readingMessage.labelIds, 'STARRED'];
        setReadingMessage({ ...readingMessage, labelIds: nextLabels });
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, labelIds: nextLabels } : m)),
        );
        return;
      }

      if (action === 'unread') {
        await modifyGmailMessageLabels(activeAccount, id, {
          addLabelIds: ['UNREAD'],
        });
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, isUnread: true } : m)),
        );
        setReadingMessage(null);
        return;
      }

      if (action === 'archive') {
        await modifyGmailMessageLabels(activeAccount, id, {
          removeLabelIds: ['INBOX'],
        });
      } else if (action === 'spam') {
        await modifyGmailMessageLabels(activeAccount, id, {
          addLabelIds: ['SPAM'],
          removeLabelIds: ['INBOX'],
        });
      } else if (action === 'trash') {
        await modifyGmailMessageLabels(activeAccount, id, {
          addLabelIds: ['TRASH'],
          removeLabelIds: ['INBOX'],
        });
      }

      setMessages((prev) => prev.filter((m) => m.id !== id));
      setReadingMessage(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao executar ação.');
    }
  };

  const openReplyOrForward = (mode: 'reply' | 'forward') => {
    if (!readingMessage) return;
    const emailMatch = readingMessage.from.match(/<([^>]+)>/);
    const senderEmail = emailMatch ? emailMatch[1] : readingMessage.from;
    if (mode === 'reply') {
      setComposeTo(senderEmail);
      setComposeSubject(
        readingMessage.subject.startsWith('Re:')
          ? readingMessage.subject
          : `Re: ${readingMessage.subject}`,
      );
      setComposeBody(
        `\n\n--- Em ${readingMessage.date}, ${readingMessage.fromName} escreveu:\n${readingMessage.bodyText}`,
      );
    } else {
      setComposeTo('');
      setComposeSubject(
        readingMessage.subject.startsWith('Fwd:')
          ? readingMessage.subject
          : `Fwd: ${readingMessage.subject}`,
      );
      setComposeBody(
        `\n\n---------- Mensagem encaminhada ----------\nDe: ${readingMessage.from}\nData: ${readingMessage.date}\nAssunto: ${readingMessage.subject}\n\n${readingMessage.bodyText}`,
      );
    }
    setComposeOpen(true);
  };

  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount?.accessToken || !composeTo.trim() || sending) return;
    setSending(true);
    try {
      await sendGmailMessage(activeAccount, {
        to: composeTo.trim(),
        subject: composeSubject.trim() || '(Sem assunto)',
        body: composeBody,
      });
      setComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      if (activeFolder === 'SENT') {
        void fetchMessages();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar e-mail.');
    } finally {
      setSending(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeFolderLabel =
    FOLDERS.find((f) => f.id === activeFolder)?.label || 'Inbox';

  return (
    <div className="skiff-mail-root">
      {/* Sidebar estilo Skiff */}
      <aside className="skiff-mail-sidebar">
        <div className="skiff-mail-account-wrap" ref={accountMenuRef}>
          <button
            type="button"
            className="skiff-mail-account-btn"
            onClick={() => setAccountMenuOpen((v) => !v)}
            title="Trocar conta de e-mail"
          >
            <span className="skiff-mail-brand-icon">
              <Mail size={16} />
            </span>
            <span className="skiff-mail-brand-info">
              <span className="skiff-mail-brand-title">E-mail</span>
              <span className="skiff-mail-account-email">
                {activeAccount ? activeAccount.email : 'Nenhuma conta'}
              </span>
            </span>
            <ChevronDown size={14} className="skiff-mail-account-caret" />
          </button>

          {accountMenuOpen && (
            <div className="skiff-mail-account-menu">
              <div className="skiff-mail-account-menu-label">Contas conectadas</div>
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className={`skiff-mail-account-option ${
                    acc.id === activeAccount?.id ? 'is-active' : ''
                  }`}
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setAccountMenuOpen(false);
                  }}
                >
                  <span
                    className="skiff-mail-avatar-xs"
                    style={{ backgroundColor: getAvatarColor(acc.email) }}
                  >
                    {getInitials(acc.name || acc.email)}
                  </span>
                  <span className="skiff-mail-account-option-text">
                    <span className="skiff-mail-account-option-name">{acc.name}</span>
                    <span className="skiff-mail-account-option-mail">{acc.email}</span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="skiff-mail-account-add"
                onClick={() => {
                  setAccountMenuOpen(false);
                  void onConnectAccount();
                }}
              >
                <UserPlus size={14} />
                <span>Conectar outra conta</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="skiff-compose-btn"
          onClick={() => setComposeOpen(true)}
          disabled={!activeAccount}
        >
          <SquarePen size={15} />
          <span>Escrever</span>
        </button>

        <div className="skiff-sidebar-utils">
          <button
            type="button"
            className={`skiff-nav-item ${searchOpen ? 'is-active' : ''}`}
            onClick={() => {
              setSearchOpen((v) => !v);
              setTimeout(() => searchInputRef.current?.focus(), 50);
            }}
          >
            <Search size={15} />
            <span>Search</span>
          </button>
          <button type="button" className="skiff-nav-item" onClick={onOpenSettings}>
            <Settings size={15} />
            <span>Settings</span>
          </button>
        </div>

        <div className="skiff-nav-section-label">MAIL</div>
        <nav className="skiff-nav-list" aria-label="Pastas de e-mail">
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            const isActive = activeFolder === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                className={`skiff-nav-item ${isActive ? 'is-active' : ''}`}
                onClick={() => setActiveFolder(folder.id)}
              >
                <Icon size={15} />
                <span className="skiff-nav-label">{folder.label}</span>
                {folder.id === 'INBOX' && unreadCount > 0 && (
                  <span className="skiff-nav-badge">{unreadCount}</span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Área Principal */}
      <main className="skiff-mail-main">
        <header className="skiff-mail-header">
          <div className="skiff-mail-header-left">
            {readingMessage ? (
              <button
                type="button"
                className="skiff-back-btn"
                onClick={() => setReadingMessage(null)}
              >
                <ArrowLeft size={16} />
                <span>Voltar</span>
              </button>
            ) : (
              <h1 className="skiff-mail-title">
                {activeFolderLabel}
                {activeFolder === 'INBOX' && unreadCount > 0 && (
                  <span className="skiff-mail-title-count">{unreadCount}</span>
                )}
              </h1>
            )}
          </div>

          <div className="skiff-mail-header-right">
            {readingMessage ? (
              <div className="skiff-batch-actions">
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Responder"
                  onClick={() => openReplyOrForward('reply')}
                >
                  <Reply size={15} />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Encaminhar"
                  onClick={() => openReplyOrForward('forward')}
                >
                  <Forward size={15} />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title={
                    readingMessage.labelIds.includes('STARRED')
                      ? 'Remover estrela'
                      : 'Marcar com estrela'
                  }
                  onClick={() => void handleSingleAction('toggleStar')}
                >
                  <Star
                    size={15}
                    fill={readingMessage.labelIds.includes('STARRED') ? '#eab308' : 'none'}
                    color={
                      readingMessage.labelIds.includes('STARRED') ? '#eab308' : 'currentColor'
                    }
                  />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Marcar como não lida"
                  onClick={() => void handleSingleAction('unread')}
                >
                  <MailOpen size={15} />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Arquivar"
                  onClick={() => void handleSingleAction('archive')}
                >
                  <Archive size={15} />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Denunciar spam"
                  onClick={() => void handleSingleAction('spam')}
                >
                  <ShieldAlert size={15} />
                </button>
                <button
                  type="button"
                  className="skiff-icon-btn"
                  title="Mover para lixeira"
                  onClick={() => void handleSingleAction('trash')}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ) : (
              selectedIds.size > 0 && (
                <div className="skiff-batch-actions">
                  <button
                    type="button"
                    className="skiff-icon-btn"
                    title="Arquivar selecionados"
                    onClick={() => void handleBatchAction('archive')}
                  >
                    <Archive size={15} />
                  </button>
                  <button
                    type="button"
                    className="skiff-icon-btn"
                    title="Mover para lixeira"
                    onClick={() => void handleBatchAction('trash')}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )
            )}
            <button
              type="button"
              className="skiff-icon-btn"
              title="Atualizar"
              onClick={() => void fetchMessages()}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'is-spinning' : ''} />
            </button>
          </div>
        </header>

        {searchOpen && !readingMessage && (
          <div className="skiff-search-bar">
            <Search size={14} />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Buscar e-mails nesta conta..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void fetchMessages();
                if (e.key === 'Escape') {
                  setSearchOpen(false);
                  setSearchQuery('');
                }
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="skiff-icon-btn"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        {!activeAccount ? (
          <div className="skiff-empty-state">
            <Mail size={32} />
            <p>Nenhuma conta conectada.</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void onConnectAccount()}
            >
              Conectar conta Google
            </button>
          </div>
        ) : needsScopeAuth ? (
          <div className="skiff-empty-state">
            <ShieldAlert size={32} />
            <p>
              A conta <strong>{activeAccount.email}</strong> precisa autorizar o acesso ao Gmail.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void onConnectAccount(activeAccount.email)}
            >
              Autorizar Gmail nesta conta
            </button>
          </div>
        ) : error ? (
          <div className="skiff-empty-state">
            <p>{error}</p>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => void fetchMessages()}
            >
              Tentar novamente
            </button>
          </div>
        ) : readingMessage ? (
          <div className="skiff-reader">
            <h2 className="skiff-reader-subject">{readingMessage.subject}</h2>
            <div className="skiff-reader-meta">
              {avatarMap[extractEmailAddress(readingMessage.from)] ? (
                <img
                  src={avatarMap[extractEmailAddress(readingMessage.from)]}
                  alt={readingMessage.fromName}
                  className="skiff-mail-avatar"
                  style={{ objectFit: 'cover' }}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span
                  className="skiff-mail-avatar"
                  style={{ backgroundColor: getAvatarColor(readingMessage.fromName) }}
                >
                  {getInitials(readingMessage.fromName)}
                </span>
              )}
              <div className="skiff-reader-sender-info">
                <div className="skiff-reader-from">{readingMessage.from}</div>
                <div className="skiff-reader-to">
                  para {readingMessage.to || 'mim'}
                </div>
              </div>
              <div className="skiff-reader-date">
                {formatMailDate(readingMessage.timestamp, readingMessage.date)}
              </div>
            </div>
            <div className="skiff-reader-body">
              {loadingDetail ? (
                <p>Carregando mensagem...</p>
              ) : sanitizedEmail ? (
                <div className="flex flex-col h-full min-h-0">
                  {sanitizedEmail.blockedRemoteImages > 0 && readingMessage && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2 mb-2 rounded-lg bg-surface-secondary text-xs text-muted">
                      <span>
                        {sanitizedEmail.blockedRemoteImages === 1
                          ? '1 imagem externa foi bloqueada para proteger sua privacidade.'
                          : `${sanitizedEmail.blockedRemoteImages} imagens externas foram bloqueadas para proteger sua privacidade.`}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => {
                          setExplicitlyAllowedImageIds((prev) => {
                            const next = new Set(prev);
                            next.add(readingMessage.id);
                            return next;
                          });
                          setExplicitlyBlockedImageIds((prev) => {
                            const next = new Set(prev);
                            next.delete(readingMessage.id);
                            return next;
                          });
                        }}
                      >
                        Carregar imagens deste e-mail
                      </Button>
                    </div>
                  )}
                  <iframe
                    title="Conteúdo do e-mail"
                    className="skiff-reader-iframe flex-1"
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    referrerPolicy="no-referrer"
                    srcDoc={sanitizedEmail.srcDoc}
                  />
                </div>
              ) : (
                <pre className="skiff-reader-text">{readingMessage.bodyText}</pre>
              )}
            </div>
          </div>
        ) : (
          <div className="skiff-mail-list-wrap">
            <div className="skiff-mail-subheader">
              <span>Most recent</span>
            </div>
            {loading && messages.length === 0 ? (
              <div className="skiff-empty-state">
                <p>Carregando e-mails de {activeAccount.email}...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="skiff-empty-state">
                <p>Nenhum e-mail encontrado em {activeFolderLabel}.</p>
              </div>
            ) : (
              <div className="skiff-mail-list">
                {messages.map((msg) => {
                  const checked = selectedIds.has(msg.id);
                  return (
                    <div
                      key={msg.id}
                      className={`skiff-mail-row ${msg.isUnread ? 'is-unread' : ''} ${
                        checked ? 'is-selected' : ''
                      }`}
                      onClick={() => void handleOpenMessage(msg)}
                    >
                      <input
                        type="checkbox"
                        className="skiff-mail-checkbox"
                        checked={checked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelect(msg.id)}
                        aria-label={`Selecionar ${msg.subject}`}
                      />
                      {avatarMap[extractEmailAddress(msg.from)] ? (
                        <img
                          src={avatarMap[extractEmailAddress(msg.from)]}
                          alt={msg.fromName}
                          className="skiff-mail-avatar"
                          style={{ objectFit: 'cover' }}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span
                          className="skiff-mail-avatar"
                          style={{ backgroundColor: getAvatarColor(msg.fromName) }}
                        >
                          {getInitials(msg.fromName)}
                        </span>
                      )}
                      <span className="skiff-mail-sender">{msg.fromName}</span>
                      <span className="skiff-mail-content">
                        {msg.isUnread && <span className="skiff-unread-dot" />}
                        <span className="skiff-mail-subject">{msg.subject}</span>
                        <span className="skiff-mail-snippet"> — {msg.snippet}</span>
                      </span>
                    </div>
                  );
                })}
                {nextPageToken && (
                  <div
                    ref={loadMoreSentinelRef}
                    style={{ display: 'flex', justifyContent: 'center', padding: '16px 0', color: 'var(--text-muted, #6b7280)', fontSize: '12.5px' }}
                  >
                    {loadingMore ? 'Carregando mais e-mails...' : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal Compose estilo Skiff */}
      {composeOpen && (
        <div className="skiff-compose-modal">
          <div className="skiff-compose-header">
            <span>Nova mensagem ({activeAccount?.email})</span>
            <button
              type="button"
              className="skiff-icon-btn"
              onClick={() => setComposeOpen(false)}
            >
              <X size={15} />
            </button>
          </div>
          <form className="skiff-compose-form" onSubmit={handleSendCompose}>
            <input
              type="email"
              placeholder="Para"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Assunto"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
            />
            <textarea
              placeholder="Escreva sua mensagem..."
              rows={8}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
            />
            <div className="skiff-compose-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setComposeOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={sending}>
                {sending ? 'Enviando...' : 'Enviar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
