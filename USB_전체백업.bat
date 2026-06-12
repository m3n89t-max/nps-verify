@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title 폐가전검증 - USB 전체 백업

REM ============================================================
REM  프로젝트 전체를 USB로 복사 (보안PC 이동용)
REM  node_modules 포함 → 보안PC 오프라인 실행 가능
REM  사용법:  USB_전체백업.bat        (기본 D: 드라이브)
REM          USB_전체백업.bat E:     (드라이브 지정)
REM ============================================================

set "USB=%~1"
if "%USB%"=="" set "USB=D:"
set "DEST=%USB%\폐가전검증"

if not exist "%USB%\" (
  echo [오류] %USB% 드라이브를 찾을 수 없습니다. USB 연결을 확인하세요.
  pause & exit /b 1
)

echo ============================================================
echo  원본 : %~dp0
echo  대상 : %DEST%
echo  ( .next / 캐시 / 로그 제외, node_modules + DB 포함 )
echo ============================================================
echo.
echo  계속하려면 아무 키나 누르세요. (취소: 창 닫기)
pause >nul

robocopy "%~dp0." "%DEST%" /MIR /XD ".next" ".git\objects\pack\tmp" "node_modules\.cache" /XF "*.log" /R:1 /W:1 /MT:16 /NFL /NDL /NP

if %ERRORLEVEL% GEQ 8 (
  echo.
  echo [실패] robocopy 오류코드 %ERRORLEVEL%
  pause & exit /b 1
)

echo.
echo [완료] %DEST% 에 백업되었습니다.
echo.
echo  보안PC 사용법:
echo   1) USB의 "폐가전검증" 폴더를 보안PC로 복사
echo   2) 복사한 폴더에서 "보안PC_실행.bat" 더블클릭
echo.
pause
endlocal
