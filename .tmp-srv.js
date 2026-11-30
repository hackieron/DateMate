const fs = require('fs');
const ed = (f, pairs) => {
  let s = fs.readFileSync(f, 'utf8');
  for (const [a, b] of pairs) {
    if (!s.includes(a)) { console.error('MISS', f, a.slice(0, 80)); process.exit(1); }
    s = s.replace(a, b);
  }
  fs.writeFileSync(f, s);
};

ed('mobile/src/lib/server.ts', [
  [`/** "datemate.trycloudflare.com" → "https://datemate.trycloudflare.com" */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\\/\\//i.test(value)) value = \`https://\${value}\`;
  try {
    const url = new URL(value);
    return \`\${url.protocol}//\${url.host}\`;
  } catch {
    return null;
  }
}`,
   `/** A computer on this machine or the local network, which serves plain http in development. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.replace(/^\\[|\\]$/g, '').toLowerCase();
  return (
    h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.localhost') ||
    /^127\\./.test(h) || /^10\\./.test(h) || /^192\\.168\\./.test(h) || /^172\\.(1[6-9]|2\\d|3[01])\\./.test(h)
  );
}

/**
 * "datemate.trycloudflare.com" → "https://datemate.trycloudflare.com"; "localhost" or
 * "192.168.1.20" → "http://…:8000", the dev API's port, since local servers don't use https.
 */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  const typedScheme = /^https?:\\/\\//i.test(value);
  if (!typedScheme) value = \`http://\${value}\`;
  try {
    const url = new URL(value);
    const local = isLocalHost(url.hostname);
    const protocol = typedScheme ? url.protocol : local ? 'http:' : 'https:';
    const port = url.port ? \`:\${url.port}\` : local && !typedScheme ? ':8000' : '';
    return \`\${protocol}//\${url.hostname}\${port}\`;
  } catch {
    return null;
  }
}

/** True when a saved address isn't the built-in one. */
export function usingCustomServer(): boolean {
  return getApiUrl() !== DEFAULT_API_URL;
}`],
]);

ed('mobile/src/components/server-form.tsx', [
  [`import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';`,
   `import { useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';`],
  [`import { DEFAULT_API_URL, getApiUrl, normalizeServerUrl, saveServerUrl, testServer } from '@/lib/server';`,
   `import { DEFAULT_API_URL, getApiUrl, isLocalHost, normalizeServerUrl, saveServerUrl, testServer } from '@/lib/server';`],
  [`    if (!ok) return setError(\`No DateMate server answered at \${url}. Is it running and is the address right?\`);`,
   `    if (!ok) {
      const host = new URL(url).hostname;
      // On a phone, "localhost" is the phone itself, not the PC running the server.
      const phoneLocal = Platform.OS !== 'web' && (host === 'localhost' || host.startsWith('127.'));
      return setError(
        phoneLocal
          ? \`On a phone, "\${host}" means the phone itself. Use your PC's Wi-Fi address instead, like http://192.168.1.20:8000.\`
          : \`No DateMate server answered at \${url}. Is it running and is the address right?\${isLocalHost(host) ? ' For your own PC, the API runs on port 8000.' : ''}\`,
      );
    }`],
  [`      {getApiUrl() !== DEFAULT_API_URL ? (`, `      {getApiUrl() !== DEFAULT_API_URL || value.trim() !== DEFAULT_API_URL ? (`],
  [`        placeholder="https://something.trycloudflare.com"`, `        placeholder="localhost:8000 or https://something.trycloudflare.com"`],
]);

ed('mobile/src/stores/auth.ts', [
  [`import { loadServerUrl } from '@/lib/server';`, `import { loadServerUrl, saveServerUrl, testServer, usingCustomServer } from '@/lib/server';
import { DEFAULT_API_URL } from '@/lib/api';`],
  [`      try {
        set({ status: 'signedIn', user: await api<User>('/auth/me') });
      } catch (e) {
        // Server down or moved: keep the session and let the user fix the address.
        if (e instanceof ApiError && e.status === 0) return set({ status: 'unreachable' });
        await clearSession(set);
      }`,
   `      const me = async () => set({ status: 'signedIn', user: await api<User>('/auth/me') });
      try {
        await me();
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 0)) return clearSession(set);
        // A saved address that stopped answering (like an expired tunnel): go back to the
        // built-in one if that works.
        if (usingCustomServer() && (await testServer(DEFAULT_API_URL))) {
          await saveServerUrl(null);
          try {
            return await me();
          } catch (again) {
            if (!(again instanceof ApiError && again.status === 0)) return clearSession(set);
          }
        }
        // Server down or moved: keep the session and let the user fix the address or sign out.
        set({ status: 'unreachable' });
      }`],
  [`    logout: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      await clearSession(set);
    },`,
   `    logout: async () => {
      // The server may be unreachable (that's one reason to sign out): don't wait long for it.
      await Promise.race([api('/auth/logout', { method: 'POST' }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      await clearSession(set);
    },`],
]);

ed('mobile/src/app/_layout.tsx', [
  [`  const { status, user, hydrate } = useAuth();`, `  const { status, user, hydrate, logout } = useAuth();`],
  [`            <Title subtitle="You're still signed in. Try again, or enter the server's new address.">
              Can&apos;t reach the server
            </Title>
            <Button title="Try again" onPress={() => hydrate()} />
            <ServerForm onSaved={() => hydrate()} />`,
   `            <Title subtitle={\`Tried \${getApiUrl()}. You're still signed in. Try again, enter the server's current address, or sign out.\`}>
              Can&apos;t reach the server
            </Title>
            <Button title="Try again" onPress={() => hydrate()} />
            <ServerForm onSaved={() => hydrate()} />
            {/* Always a way out, so this screen can't trap anyone. */}
            <Button title="Sign out" variant="link" onPress={() => void logout()} />`],
  [`import { queryClient } from '@/lib/query-client';`, `import { getApiUrl } from '@/lib/api';
import { queryClient } from '@/lib/query-client';`],
]);
console.log('ok');
