# 启动 A 大道 · Desert Strike 的本地静态服务器（http://127.0.0.1:8765/）
$ErrorActionPreference = 'Stop'
$port = 8765
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

$candidates = @()
foreach ($name in @('python', 'py')) {
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd) { $candidates += $cmd.Source }
}
# Windows 商店的 python 占位符会报错，这里排除掉
$candidates = $candidates | Where-Object { $_ -notmatch 'WindowsApps' }
$candidates += "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"

$py = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $py) {
  Write-Host "未找到 Python，请用其它静态服务器（如 VS Code Live Server）托管本目录。" -ForegroundColor Yellow
  exit 1
}

Write-Host "服务器已启动: http://127.0.0.1:$port/  (Ctrl+C 停止)" -ForegroundColor Green
Start-Process "http://127.0.0.1:$port/"
& $py -m http.server $port --bind 127.0.0.1 --directory $here
