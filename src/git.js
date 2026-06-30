import { execSync } from 'child_process';

export function collectGitInfo(cwd) {
  try {
    const repo = basename(
      execSync('git rev-parse --show-toplevel', { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
    );
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
    let changes = '';
    try {
      const diff = execSync('git diff --shortstat', { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
      // Parse: "3 files changed, 5 insertions(+), 2 deletions(-)"
      const plusMatch = diff.match(/(\d+) insertion/);
      const minusMatch = diff.match(/(\d+) deletion/);
      const parts = [];
      if (plusMatch) parts.push(`+${plusMatch[1]}`);
      if (minusMatch) parts.push(`-${minusMatch[1]}`);
      changes = parts.join('/');
    } catch { /* no changes */ }
    return { repo, branch, changes };
  } catch {
    // Not a git repo — use cwd basename
    return { repo: basename(cwd), branch: '-', changes: '-' };
  }
}

function basename(p) {
  const normalized = p.replace(/\\/g, '/');
  return normalized.split('/').filter(Boolean).pop() || normalized;
}
