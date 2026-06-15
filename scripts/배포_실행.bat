@echo off
chcp 65001 >nul
setlocal
title 폐가전 회수 검증 (보안PC · 슬림 실행)
cd /d "%~dp0"

REM ============================================================
REM  슬림 배포 패키지 실행 (standalone, node_modules 최소)
REM  이 파일은 "배포패키지_생성.bat" 가 배포 폴더로 복사합니다.
REM ============================================================

set NODE_ENV=production
set DATABASE_URL=file:./prisma/npsverify.db
set PORT=3000
set HOSTNAME=127.0.0.1

where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js LTS 설치가 필요합니다.
  pause & exit /b 1
)
if not exist "server.js" (
  echo [오류] server.js 가 없습니다. 배포 폴더 안에서 실행하세요.
  pause & exit /b 1
)
if not exist "prisma\npsverify.db" (
  echo [경고] prisma\npsverify.db 가 없습니다. 빈 DB가 필요하면 개발PC에서 함께 복사하세요.
)

echo ============================================
echo  폐가전 회수 검증 서버 시작
echo  http://localhost:3000   (종료: Ctrl+C)
echo ============================================
start "" http://localhost:3000
node server.js
endlocal
