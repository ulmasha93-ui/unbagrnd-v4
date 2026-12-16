@echo off
cd /d "%~dp0"
echo === Building unbagrnd for Windows (x64) ===
echo Checking Node.js and Rust...
where npm >nul 2>&1 || (echo ERROR: Node.js is not installed. Download from https://nodejs.org/ & pause & exit /b 1)
where cargo >nul 2>&1 || (echo ERROR: Rust is not installed. Download from https://rustup.rs/ & pause & exit /b 1)

echo Installing npm dependencies...
call npm install
if errorlevel 1 (echo npm install failed! & pause & exit /b 1)

echo Building Tauri Windows x64 installer...
call npm run tauri build
if errorlevel 1 (echo Build failed! & pause & exit /b 1)

echo.
echo === Build complete! ===
echo Installer files are in: target\release\bundle\
pause
