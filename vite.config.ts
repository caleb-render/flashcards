import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A deck studying this checkout can link to its GitHub fork without hardcoding an owner.
function githubOrigin() {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return url.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i)?.[1];
  } catch {
    return undefined;
  }
}

export default defineConfig({
  plugins: [react()],
  define: { 'import.meta.env.CHECKOUT_GITHUB': JSON.stringify(githubOrigin() ?? '') },
  server: { port: 5199 },
});
