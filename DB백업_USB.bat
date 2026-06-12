@echo off
chcp 65001 >nul
setlocal
title 폐가전검증 - DB 백업 (USB)

REM ============================================================
REM  SQLite DB 파일만 타임스탬프 붙여 USB로 백업 (일상 백업용)
REM  사용법:  DB백업_USB.bat        (기본 D: 드라이브)
REM          DB백업_USB.bat E:     (드라이브 지정)
REM ============================================================

set "USB=%~1"
if "%USB%"=="" set "USB=D:"
set "DESTDIR=%USB%\폐가전검증_DB백업"
set "SRC=%~dp0prisma\npsverify.db"

if not exist "%USB%\" (
  echo [오류] %USB% 드라이브를 찾을 수 없습니다.
  pause & exit /b 1
)
if not exist "%SRC%" (
  echo [오류] DB 파일이 없습니다: %SRC%
  pause & exit /b 1
)
if not exist "%DESTDIR%" mkdir "%DESTDIR%"

for /f %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set "TS=%%t"

copy /Y "%SRC%" "%DESTDIR%\npsverify_%TS%.db" >nul
if errorlevel 1 (
  echo [실패] 복사 오류
  pause & exit /b 1
)

echo [완료] %DESTDIR%\npsverify_%TS%.db
echo.
pause
endlocal
