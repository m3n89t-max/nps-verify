@echo off
chcp 65001 >nul
setlocal
title 폐가전검증 - 슬림 배포패키지 생성
cd /d "%~dp0"

REM ============================================================
REM  프로덕션 빌드(standalone) → 보안PC용 슬림 실행 패키지 생성
REM  전체 node_modules(800MB) 대신 필요한 것만(~120MB) 추려 담음.
REM
REM  사용법:  배포패키지_생성.bat                (기본 .\배포)
REM          배포패키지_생성.bat D:\폐가전검증_실행   (USB로 바로)
REM ============================================================

set "OUT=%~1"
if "%OUT%"=="" set "OUT=%~dp0배포"

echo ============================================================
echo  대상 폴더: %OUT%
echo ============================================================

echo.
echo [1/4] 프로덕션 빌드...
call node "%~dp0node_modules\next\dist\bin\next" build
if errorlevel 1 ( echo [실패] 빌드 오류 & pause & exit /b 1 )

if not exist "%~dp0.next\standalone\server.js" (
  echo [실패] standalone 산출물 없음 (next.config의 output:'standalone' 확인)
  pause & exit /b 1
)

echo.
echo [2/4] 산출물 조립...
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
robocopy "%~dp0.next\standalone" "%OUT%" /E /NFL /NDL /NP /NJH /NJS >nul
robocopy "%~dp0.next\static" "%OUT%\.next\static" /E /NFL /NDL /NP /NJH /NJS >nul
robocopy "%~dp0prisma" "%OUT%\prisma" schema.prisma npsverify.db /NFL /NDL /NP /NJH /NJS >nul
if exist "%~dp0.env" copy /Y "%~dp0.env" "%OUT%\.env" >nul

echo.
echo [3/4] 실행 스크립트 복사...
copy /Y "%~dp0scripts\배포_실행.bat" "%OUT%\실행.bat" >nul

echo.
echo [4/4] 완료.
echo ============================================================
echo  배포 폴더: %OUT%
echo  → 보안PC로 폴더째 복사 후 "실행.bat" 더블클릭
echo    (보안PC에 Node.js LTS 설치 필요)
echo ============================================================
pause
endlocal
