# 构建 + 加密里版正文（一条命令走完，别手动分两步做）
#
# 用法：
#   scripts\build-seal.ps1                       # 只构建，不加密（默认）
#   scripts\build-seal.ps1 -Password "你的密码"   # 构建并加密 /secrets/
#   scripts\build-seal.ps1 -Password "..." -NoBuild   # 只加密已构建的产物
#
# 为什么要脚本：加密是在 hugo 之后对 public/secrets/index.html 做后处理，
# 顺序错了（先加密再构建）会被构建覆盖掉，白忙一场。

param(
  [string]$Password = "",
  [switch]$NoBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not $NoBuild) {
  Write-Host "① 停本地预览、清理产物" -ForegroundColor Cyan
  Get-NetTCPConnection -LocalPort 1313 -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Remove-Item public, resources -Recurse -Force -ErrorAction SilentlyContinue

  Write-Host "② 构建站点" -ForegroundColor Cyan
  & "$Root\.tools\hugo\hugo.exe" --source . --minify --gc
  if ($LASTEXITCODE -ne 0) { throw "hugo 构建失败" }
}

if ($Password) {
  Write-Host "③ 加密里版正文" -ForegroundColor Cyan
  & node "$Root\.tools\encrypt-secrets.cjs" $Password
  if ($LASTEXITCODE -ne 0) { throw "加密失败" }
  Write-Host "   密码不会被写进仓库，也不会出现在页面里 —— 请自己记好。" -ForegroundColor Yellow
} else {
  Write-Host "③ 跳过加密（未提供 -Password）" -ForegroundColor DarkGray
}

Write-Host "④ 链接体检" -ForegroundColor Cyan
& node "$Root\scripts\check-links.cjs"
if ($LASTEXITCODE -ne 0) { throw "有打不开的链接" }

Write-Host ""
Write-Host "完成。" -ForegroundColor Green
if ($Password) {
  Write-Host "里版现在需要密码才能看。要改密码：重新构建后再带新 -Password 跑一次。" -ForegroundColor Yellow
}
