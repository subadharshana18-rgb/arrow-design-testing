import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { useSession } from '../auth/session';
import { apiBase } from '../net/server';

type Mode = 'admin' | 'super';
type Tab = 'team' | 'analytics' | 'users' | 'online' | 'playing' | 'matches' | 'settings';

type AdminUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  guest: boolean;
  provider: string;
  createdAt: string;
  lastSeen: string;
  blocked: boolean;
  blockReason: string;
  role: 'user' | 'admin' | 'super';
  presence?: string;
  logins?: number;
};

const SUPER_TABS: { id: Tab; label: string }[] = [
  { id: 'team', label: 'Admin team' },
  { id: 'analytics', label: 'User analytics' },
  { id: 'users', label: 'Users' },
  { id: 'online', label: 'Online' },
  { id: 'playing', label: 'Active now' },
  { id: 'matches', label: 'Matches' },
  { id: 'settings', label: 'Settings' },
];

const ADMIN_TABS = SUPER_TABS.filter((tab) => tab.id !== 'team' && tab.id !== 'analytics');

export function AdminPanel({ mode }: { mode: Mode }) {
  const router = useRouter();
  const { user, isLoading } = useSession();
  const [tab, setTab] = useState<Tab>(mode === 'super' ? 'team' : 'users');
  const [toast, setToast] = useState('');
  const [stats, setStats] = useState<Record<string, number | boolean> | null>(null);
  const [maintenance, setMaintenance] = useState({ enabled: false, message: '' });

  const allowed = user?.role === 'super' || (mode === 'admin' && user?.role === 'admin');

  const loadStats = useCallback(async () => {
    if (!user?.token) return;
    try {
      const body = await api(user.token, '/api/admin/stats');
      setStats(body);
      const settings = await api(user.token, '/api/admin/settings');
      setMaintenance(settings.maintenance);
    } catch {
      setToast('Could not load the dashboard.');
    }
  }, [user?.token]);

  useEffect(() => {
    if (isLoading) return;
    if (!user?.token || (user.role !== 'admin' && user.role !== 'super')) {
      setToast('Access denied.');
      router.replace('/');
      return;
    }
    if (mode === 'super' && user.role !== 'super') {
      router.replace('/admin');
      return;
    }
    if (mode === 'admin' && user.role === 'super') {
      router.replace('/super-admin');
    }
  }, [isLoading, mode, router, user]);

  useEffect(() => {
    if (!allowed) return;
    void loadStats();
    const timer = setInterval(() => void loadStats(), 60000);
    return () => clearInterval(timer);
  }, [allowed, loadStats]);

  if (isLoading || !allowed || !user?.token) return <View style={styles.page} />;

  const tabs = mode === 'super' ? SUPER_TABS : ADMIN_TABS;
  const token = user.token;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.title, { color: mode === 'super' ? '#f59e0b' : '#ef4444' }]}>
            {mode === 'super' ? 'Super Admin Panel' : 'Admin Panel'}
          </Text>
          <Text style={styles.meta}>
            {user.role === 'super' ? 'Super admin' : 'Admin'} · {user.nameChange || user.name}
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.linkBtn}>
          <Text style={styles.linkText}>Back to game</Text>
        </Pressable>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: maintenance.enabled }}
          onPress={() => {
            const next = !maintenance.enabled;
            void api(token, '/api/admin/maintenance', {
              method: 'POST',
              body: JSON.stringify({ enabled: next, message: maintenance.message || 'Dual Dart: Multiplayer Arrow is down for maintenance.' }),
            })
              .then((body) => setMaintenance(body.maintenance))
              .catch(() => setToast('Could not update maintenance.'));
          }}
          style={[styles.linkBtn, maintenance.enabled && styles.linkOn]}
        >
          <Text style={styles.linkText}>{maintenance.enabled ? 'Maintenance on' : 'Maintenance off'}</Text>
        </Pressable>
      </View>
      {toast ? <Text style={styles.toast}>{toast}</Text> : null}
      <View style={styles.cards}>
        <Stat label="Total users" value={stats?.totalUsers ?? '…'} />
        <Stat label="Online" value={stats?.onlineUsers ?? '…'} live />
        <Stat label="Playing" value={stats?.playingUsers ?? '…'} live />
        <Stat label="Matches" value={`${stats?.activeMatches ?? '…'} active / ${stats?.totalMatches ?? '…'}`} />
        <Stat label="System" value={maintenance.enabled ? 'Maintenance' : 'Online'} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {tabs.map((item) => (
          <Pressable key={item.id} accessibilityRole="button" onPress={() => setTab(item.id)} style={[styles.tab, tab === item.id && styles.tabOn]}>
            <Text style={[styles.tabText, tab === item.id && styles.tabTextOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {tab === 'team' && mode === 'super' ? <TeamTab token={token} onToast={setToast} /> : null}
      {tab === 'analytics' && mode === 'super' ? <AnalyticsTab token={token} onToast={setToast} /> : null}
      {tab === 'users' ? <UsersTab token={token} superAdmin={mode === 'super'} onToast={setToast} /> : null}
      {tab === 'online' ? <OnlineTab token={token} selfId={user.id} onToast={setToast} /> : null}
      {tab === 'playing' ? <PlayingTab token={token} onToast={setToast} /> : null}
      {tab === 'matches' ? <MatchesTab token={token} onToast={setToast} /> : null}
      {tab === 'settings' ? (
        <SettingsTab token={token} maintenance={maintenance} onMaintenance={setMaintenance} onToast={setToast} />
      ) : null}
    </ScrollView>
  );
}

function Stat({ label, value, live = false }: { label: string; value: string | number | boolean; live?: boolean }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardLabel}>
        {live ? '● ' : ''}
        {label}
      </Text>
      <Text style={styles.cardValue}>{String(value)}</Text>
    </View>
  );
}

function TeamTab({ token, onToast }: { token: string; onToast: (message: string) => void }) {
  const [email, setEmail] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);

  const load = useCallback(async () => {
    const body = await api(token, '/api/admin/users');
    setUsers(body.users || []);
  }, [token]);

  useEffect(() => {
    void load().catch(() => onToast('Could not load the admin team.'));
  }, [load, onToast]);

  const superUser = users.find((item) => item.role === 'super');
  const admins = users.filter((item) => item.role === 'admin');

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <TextInput value={email} onChangeText={setEmail} placeholder="Account email" placeholderTextColor="#94a3b8" autoCapitalize="none" style={styles.input} />
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            void api(token, '/api/admin/users/promote-by-email', { method: 'POST', body: JSON.stringify({ email }) })
              .then(() => {
                setEmail('');
                return load();
              })
              .catch(() => onToast('That email is not a registered account.'));
          }}
        >
          <Text style={styles.actionText}>Make admin</Text>
        </Pressable>
      </View>
      {superUser ? (
        <View style={styles.card}>
          <Text style={styles.cardValue}>{superUser.email}</Text>
          <Text style={styles.cardLabel}>{superUser.username} · Super</Text>
        </View>
      ) : (
        <Text style={styles.empty}>No super admin account is on this server yet.</Text>
      )}
      {admins.length === 0 ? <Text style={styles.empty}>No regular admins yet.</Text> : null}
      {admins.map((admin) => (
        <View key={admin.id} style={styles.line}>
          <Text style={styles.lineText}>{admin.email || admin.username}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!confirm('Remove admin from this account?')) return;
              void api(token, '/api/admin/users/update-admin', {
                method: 'POST',
                body: JSON.stringify({ userId: admin.id, isAdmin: false }),
              })
                .then(load)
                .catch(() => onToast('Could not remove that admin.'));
            }}
          >
            <Text style={styles.danger}>Remove admin</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function UsersTab({ token, superAdmin, onToast }: { token: string; superAdmin: boolean; onToast: (message: string) => void }) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const body = await api(token, `/api/admin/users?q=${encodeURIComponent(query)}`);
      setUsers(body.users || []);
    } catch {
      onToast('Could not load users.');
    } finally {
      setLoading(false);
    }
  }, [onToast, query, token]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.block}>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search name, username, or email" placeholderTextColor="#94a3b8" style={styles.input} />
      {loading ? <Text style={styles.empty}>Loading users…</Text> : null}
      {!loading && users.length === 0 ? <Text style={styles.empty}>No accounts on the server yet.</Text> : null}
      {users.map((item) => (
        <View key={item.id} style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.lineText}>{item.name}</Text>
            <Text style={styles.cardLabel}>
              {item.username} · {item.email || 'Guest'} · {item.blocked ? 'Blocked' : 'Active'}
            </Text>
          </View>
          {superAdmin ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: item.role !== 'user', disabled: item.role === 'super' || item.guest }}
              disabled={item.role === 'super' || item.guest}
              onPress={() => {
                void api(token, '/api/admin/users/update-admin', {
                  method: 'POST',
                  body: JSON.stringify({ userId: item.id, isAdmin: item.role === 'user' }),
                })
                  .then(load)
                  .catch(() => onToast('Could not change that role.'));
              }}
            >
              <Text style={styles.cardLabel}>{item.role === 'super' ? 'Super' : item.role === 'admin' ? 'Admin' : 'User'}</Text>
            </Pressable>
          ) : null}
          {item.role === 'super' ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const nextBlocked = !item.blocked;
                const reason = nextBlocked ? ask('Reason for blocking this account') : '';
                if (nextBlocked && !reason) return;
                if (!confirm(nextBlocked ? 'Block this account?' : 'Unblock this account?')) return;
                void api(token, '/api/admin/users/block', {
                  method: 'POST',
                  body: JSON.stringify({ userId: item.id, isBlocked: nextBlocked, reason }),
                })
                  .then(load)
                  .catch(() => onToast('Could not update that account.'));
              }}
            >
              <Text style={styles.danger}>{item.blocked ? 'Unblock' : 'Block'}</Text>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

function AnalyticsTab({ token, onToast }: { token: string; onToast: (message: string) => void }) {
  const [segment, setSegment] = useState('registered');
  const [days, setDays] = useState('7');
  const [minLogins, setMinLogins] = useState('3');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const query = `/api/admin/users/report?segment=${segment}&days=${days}&minLogins=${minLogins}&fromDate=${fromDate}&toDate=${toDate}`;

  async function run() {
    setLoading(true);
    try {
      const body = await api(token, query);
      setRows(body.rows || []);
      setTotal(body.total || 0);
    } catch {
      onToast('Check the dates. Use YYYY-MM-DD.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.block}>
      <View style={styles.tabs}>
        {['new', 'active', 'inactive', 'frequent', 'registered', 'guest', 'activity'].map((item) => (
          <Pressable key={item} accessibilityRole="button" onPress={() => setSegment(item)} style={[styles.tab, segment === item && styles.tabOn]}>
            <Text style={styles.tabText}>{item}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput value={days} onChangeText={setDays} placeholder="Days" placeholderTextColor="#94a3b8" style={styles.input} />
        <TextInput value={minLogins} onChangeText={setMinLogins} placeholder="Min logins" placeholderTextColor="#94a3b8" style={styles.input} />
        <TextInput value={fromDate} onChangeText={setFromDate} placeholder="From YYYY-MM-DD" placeholderTextColor="#94a3b8" style={styles.input} />
        <TextInput value={toDate} onChangeText={setToDate} placeholder="To YYYY-MM-DD" placeholderTextColor="#94a3b8" style={styles.input} />
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => void run()}>
          <Text style={styles.actionText}>{loading ? 'Loading…' : 'Preview'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            void fetch(`${apiBase()}${query.replace('/report?', '/report/export?')}`, { headers: { Authorization: `Bearer ${token}` } })
              .then(async (response) => {
                if (!response.ok) throw new Error('export');
                const text = await response.text();
                if (typeof document === 'undefined') return;
                const blob = new Blob([text], { type: 'text/csv' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'arrow-rush-users.csv';
                link.click();
              })
              .catch(() => onToast('Could not download the report.'));
          }}
        >
          <Text style={styles.actionText}>Download Excel (CSV)</Text>
        </Pressable>
      </View>
      <Text style={styles.cardLabel}>{segment === 'activity' ? `${total} matches` : `${total} users`}</Text>
      {rows.length === 0 ? <Text style={styles.empty}>No rows yet. Run a preview.</Text> : null}
      {rows.map((row) => (
        <Text key={row.id} style={styles.lineText}>
          {row.name} · {row.email || 'Guest'} · {row.provider} · {row.createdAt?.slice(0, 10)} · logins {row.logins ?? 0}
        </Text>
      ))}
    </View>
  );
}

function OnlineTab({ token, selfId, onToast }: { token: string; selfId: string; onToast: (message: string) => void }) {
  const [users, setUsers] = useState<AdminUser[]>([]);

  const load = useCallback(async () => {
    const body = await api(token, '/api/admin/online-users');
    setUsers(body.users || []);
  }, [token]);

  useEffect(() => {
    void load().catch(() => onToast('Could not load online users.'));
    const timer = setInterval(() => void load().catch(() => undefined), 10000);
    return () => clearInterval(timer);
  }, [load, onToast]);

  return (
    <View style={styles.block}>
      {users.length === 0 ? <Text style={styles.empty}>Nobody has been active in the last 5 minutes.</Text> : null}
      {users.map((item) => (
        <View key={item.id} style={styles.line}>
          <Text style={styles.lineText}>
            {item.name} · {item.presence}
          </Text>
          {item.id === selfId ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void api(token, '/api/admin/invite', { method: 'POST', body: JSON.stringify({ userId: item.id }) })
                  .then((body) => onToast(body.delivered ? `Invite delivered. Code ${body.code}` : `Invite saved. Code ${body.code}`))
                  .catch(() => onToast('Could not send the invite.'));
              }}
            >
              <Text style={styles.actionText}>Invite</Text>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

function PlayingTab({ token, onToast }: { token: string; onToast: (message: string) => void }) {
  const [users, setUsers] = useState<{ name: string; with: string; sessionId: string }[]>([]);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const body = await api(token, '/api/admin/playing-users');
        if (!stop) setUsers(body.users || []);
      } catch {
        if (!stop) onToast('Could not load active matches.');
      }
    }
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [onToast, token]);

  return (
    <View style={styles.block}>
      {users.length === 0 ? <Text style={styles.empty}>No matches are being played right now.</Text> : null}
      {users.map((item, index) => (
        <Text key={`${item.sessionId}-${index}`} style={styles.lineText}>
          {item.name} with {item.with || 'waiting'} · {item.sessionId}
        </Text>
      ))}
    </View>
  );
}

function MatchesTab({ token, onToast }: { token: string; onToast: (message: string) => void }) {
  const [fromDate, setFromDate] = useState(daysAgo(30));
  const [toDate, setToDate] = useState(daysAgo(0));
  const [games, setGames] = useState<{ id: number; code: string; players: string; status: string; createdAt: string }[]>([]);

  async function load() {
    try {
      const body = await api(token, `/api/admin/games?fromDate=${fromDate}&toDate=${toDate}`);
      setGames(body.games || []);
    } catch {
      onToast('Could not load matches.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <TextInput value={fromDate} onChangeText={setFromDate} style={styles.input} />
        <TextInput value={toDate} onChangeText={setToDate} style={styles.input} />
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => void load()}>
          <Text style={styles.actionText}>Filter</Text>
        </Pressable>
      </View>
      {games.length === 0 ? <Text style={styles.empty}>No matches in this range.</Text> : null}
      {games.map((game) => (
        <Text key={game.id} style={styles.lineText}>
          {game.code} · {game.players || 'Players'} · {game.status} · {game.createdAt?.slice(0, 16)}
        </Text>
      ))}
    </View>
  );
}

function SettingsTab({
  token,
  maintenance,
  onMaintenance,
  onToast,
}: {
  token: string;
  maintenance: { enabled: boolean; message: string };
  onMaintenance: (value: { enabled: boolean; message: string }) => void;
  onToast: (message: string) => void;
}) {
  const [audience, setAudience] = useState('registered');
  const [targetEmail, setTargetEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState('');
  const [note, setNote] = useState(maintenance.message);

  return (
    <View style={styles.block}>
      <Text style={styles.lineText}>Broadcast</Text>
      <View style={styles.tabs}>
        {[
          ['registered', 'Registered'],
          ['guest', 'Guest'],
          ['email', 'All with email'],
          ['custom', 'Custom email'],
        ].map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" onPress={() => setAudience(id)} style={[styles.tab, audience === id && styles.tabOn]}>
            <Text style={styles.tabText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {audience === 'custom' ? (
        <TextInput value={targetEmail} onChangeText={setTargetEmail} placeholder="email@one.com, email@two.com" placeholderTextColor="#94a3b8" style={styles.input} />
      ) : null}
      <TextInput value={subject} onChangeText={setSubject} placeholder="Subject" placeholderTextColor="#94a3b8" maxLength={200} style={styles.input} />
      <TextInput value={message} onChangeText={setMessage} placeholder="Message" placeholderTextColor="#94a3b8" maxLength={8000} multiline style={[styles.input, { minHeight: 100 }]} />
      <Text style={styles.cardLabel}>{preview}</Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            void api(token, `/api/admin/broadcast-email/preview?audience=${audience}&targetEmail=${encodeURIComponent(targetEmail)}`)
              .then((body) => {
                const smtp = body.smtp ? '' : ' SMTP is not configured.';
                setPreview(`${body.count} recipients by ${body.channel}.${smtp} ${body.channel === 'email' ? (body.emails || []).join(', ') : 'Guests see an in-app banner for 7 days.'}`);
              })
              .catch(() => onToast('Could not preview that audience.'));
          }}
        >
          <Text style={styles.actionText}>Preview</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            if (!confirm(`Send this message to ${preview || 'the selected audience'}?`)) return;
            void api(token, '/api/admin/broadcast-email', {
              method: 'POST',
              body: JSON.stringify({ audience, targetEmail, subject, message }),
            })
              .then((body) => onToast(`Sent ${body.sent}. Failed ${body.failed}.`))
              .catch(() => onToast('Could not send. Check SMTP for email audiences.'));
          }}
        >
          <Text style={styles.actionText}>Send</Text>
        </Pressable>
      </View>
      <Text style={styles.lineText}>Maintenance message</Text>
      <TextInput value={note} onChangeText={setNote} style={styles.input} />
      <Pressable
        accessibilityRole="button"
        style={styles.action}
        onPress={() => {
          void api(token, '/api/admin/maintenance', {
            method: 'POST',
            body: JSON.stringify({ enabled: maintenance.enabled, message: note }),
          })
            .then((body) => {
              onMaintenance(body.maintenance);
              onToast('Maintenance message saved.');
            })
            .catch(() => onToast('Could not save maintenance.'));
        }}
      >
        <Text style={styles.actionText}>Save maintenance</Text>
      </Pressable>
      <Text style={styles.cardLabel}>Server status follows the maintenance switch. Database status is checked when this panel loads.</Text>
      <Text style={styles.empty}>Payments, community feedback, and safety reports are not part of Dual Dart: Multiplayer Arrow, so those tools are not here.</Text>
    </View>
  );
}

async function api(token: string, path: string, options?: RequestInit): Promise<any> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(body.error || 'request');
  return body;
}

function confirm(message: string) {
  return typeof window === 'undefined' || typeof window.confirm !== 'function' || window.confirm(message);
}

function ask(message: string) {
  if (typeof window === 'undefined' || typeof window.prompt !== 'function') return '';
  return window.prompt(message) || '';
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0f172a' },
  content: { padding: 20, gap: 16, paddingBottom: 48 },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '800' },
  meta: { color: '#cbd5e1', fontWeight: '700' },
  linkBtn: { borderRadius: 999, borderWidth: 1, borderColor: '#334155', paddingHorizontal: 14, paddingVertical: 8 },
  linkOn: { backgroundColor: '#7f1d1d' },
  linkText: { color: '#e2e8f0', fontWeight: '800' },
  toast: { color: '#fecaca', fontWeight: '700' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { backgroundColor: '#1e293b', borderRadius: 16, padding: 14, minWidth: 140, gap: 4 },
  cardLabel: { color: '#94a3b8', fontWeight: '700' },
  cardValue: { color: '#f8fafc', fontWeight: '800', fontSize: 18 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#1e293b' },
  tabOn: { backgroundColor: '#334155' },
  tabText: { color: '#e2e8f0', fontWeight: '800' },
  tabTextOn: { color: '#fff' },
  block: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { flexGrow: 1, minWidth: 160, color: '#f8fafc', backgroundColor: '#1e293b', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  action: { backgroundColor: '#334155', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  actionText: { color: '#f8fafc', fontWeight: '800' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1e293b', borderRadius: 12, padding: 12 },
  lineText: { color: '#f8fafc', fontWeight: '700', flexShrink: 1 },
  danger: { color: '#fca5a5', fontWeight: '800' },
  empty: { color: '#94a3b8', fontWeight: '700' },
});
