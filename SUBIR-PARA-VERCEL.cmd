@echo off
chcp 65001 >nul
title Movacar - Publicar na Vercel
cd /d "%~dp0"
echo.
echo ===============================================
echo    MOVACAR - Publicando o site na Vercel
echo ===============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] O Node.js nao esta instalado neste computador.
  echo Vou abrir a pagina de download. Instale a versao LTS e rode este arquivo de novo.
  start https://nodejs.org/pt
  pause
  exit /b 1
)
echo Se for a primeira vez, o navegador vai abrir para voce entrar na sua conta Vercel.
echo.
call npx --yes vercel@latest whoami >nul 2>nul
if errorlevel 1 call npx --yes vercel@latest login
echo.
echo Enviando e publicando (leva 1 a 2 minutos)...
echo.
call npx --yes vercel@latest deploy --prod --yes
if errorlevel 1 (
  echo.
  echo [ERRO] O deploy falhou. Tire um print desta janela e mande para o Claude.
  pause
  exit /b 1
)
echo.
echo ===============================================
echo    PRONTO! Site no ar: https://movacar.com.br
echo ===============================================
start https://movacar.com.br
pause
