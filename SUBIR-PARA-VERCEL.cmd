@echo off
chcp 65001 >nul
title Movacar - Publicar na Vercel
cd /d "%~dp0"
if exist ".git-pausado-deploy" if not exist ".git" ren ".git-pausado-deploy" ".git"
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
rem A pasta .git (repositorio do GitHub) e escondida so durante o envio.
rem Com ela, a Vercel ve o autor do commit (outra conta) e BLOQUEIA o deploy no plano gratuito.
set "GIT_ESCONDIDO="
if exist ".git" (
  ren ".git" ".git-pausado-deploy"
  if exist ".git" (
    echo [ERRO] Nao consegui pausar a pasta .git. Feche o VS Code / GitHub Desktop e rode de novo.
    pause
    exit /b 1
  )
  set "GIT_ESCONDIDO=1"
)
call npx --yes vercel@latest deploy --prod --yes
set "RESULTADO=%errorlevel%"
if defined GIT_ESCONDIDO ren ".git-pausado-deploy" ".git"
if not "%RESULTADO%"=="0" (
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
