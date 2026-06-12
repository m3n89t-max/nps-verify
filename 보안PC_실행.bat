@echo off
chcp 65001 >nul
setlocal
title 폐가전검증 - 실행 (보안PC)
cd /d "%~dp0"

REM ============================================================
REM  보안PC에서 프로젝트 실행 (오프라인)
REM  USB에서 복사한 폴더 안에서 이 파일을 더블클릭하세요.
REM ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js 가 설치되어 있지 않습니다.
  echo        보안PC에 Node.js LTS 를 먼저 설치하세요.
  pause & exit /b 1
)

if not exist "node_modules" (
  echo [오류] node_modules 폴더가 없습니다.
  echo        인터넷 PC에서 "USB_전체백업.bat" 으로
  echo        node_modules 를 포함해 복사했는지 확인하세요.
  pause & exit /b 1
)

if not exist "node_modules\.prisma" (
  echo [준비] Prisma 클라이언트 생성 중...
  node node_modules\prisma\build\index.js generate
)

if not exist "prisma\npsverify.db" (
  echo [준비] DB 생성 중...
  node node_modules\prisma\build\index.js db push
)

echo.
echo ============================================================
echo  서버 시작 → http://localhost:3000
echo  종료하려면 이 창에서 Ctrl+C
echo ============================================================
echo.
start "" http://localhost:3000
node node_modules\next\dist\bin\next dev -p 3000

endlocal
