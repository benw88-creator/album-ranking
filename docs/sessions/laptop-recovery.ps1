# VINALL laptop recovery (run on the LAPTOP, PowerShell 7). Read-only for git work: it creates
# one tag (on a dropped stash) and copies files out; it never resets, stashes, prunes or deletes.
$ErrorActionPreference = 'Continue'
$repo = "$env:USERPROFILE\OneDrive\vinall-lab"
$out  = "$env:USERPROFILE\OneDrive\VINALL-laptop-recovery-2026-12-05"
New-Item -ItemType Directory -Force $out | Out-Null
$report = "$out\report.txt"

git -C $repo bundle create "$out\all-refs.bundle" --all
git -C $repo bundle verify "$out\all-refs.bundle" *>> $report
git -C $repo tag recovered/stash-email-otp-2026-12-04 fdece50 2>$null   # dropped stash, keep it from gc
git -C $repo stash list > "$out\stashes.txt"

$wts = git -C $repo worktree list --porcelain | Where-Object { $_ -like 'worktree *' } | ForEach-Object { $_.Substring(9) }
foreach ($w in $wts) {
  if (-not (Test-Path $w)) { "MISSING  $w" | Add-Content $report; continue }
  # Worktrees already inside OneDrive (the main checkout, .claude\worktrees\aso-1.01) sync on their own;
  # archiving them would copy .vx (188 MB), DRAFT 1 UI UPDATE and Bug26 back into OneDrive.
  if ((Resolve-Path $w).Path -like "$env:USERPROFILE\OneDrive\*") { "IN-ONEDRIVE $w (skipped)" | Add-Content $report; continue }
  $name = Split-Path $w -Leaf
  $st = @(git -C $w status --porcelain)
  "{0,-28} {1,-28} {2} dirty={3}" -f $name, (git -C $w rev-parse --abbrev-ref HEAD), (git -C $w rev-parse --short HEAD), $st.Count | Add-Content $report
  if ($st.Count) {
    $d = New-Item -ItemType Directory -Force "$out\worktrees\$name"
    $st | Set-Content "$d\status.txt"
    git -C $w diff --binary HEAD --output="$d\tracked.patch"
    git -C $w ls-files --others --exclude-standard | Set-Content "$d\untracked.txt"
    if ((Get-Item "$d\untracked.txt").Length -gt 0) { tar -czf "$d\untracked.tgz" -C $w -T "$d\untracked.txt" }
  }
}
foreach ($src in "$env:USERPROFILE\dev\vinall-backups", "$env:USERPROFILE\VINALL-db-backups", "$env:USERPROFILE\.claude\projects", "$env:USERPROFILE\.codex\sessions") {
  if (Test-Path $src) { robocopy $src "$out\copies\$((Split-Path $src -Leaf))" /E /R:1 /W:1 /NFL /NDL /NJH /NP | Out-Null; "copied   $src" | Add-Content $report }
}
Get-Content $report
"Done. Let OneDrive finish syncing $out, then tell the PC session."
