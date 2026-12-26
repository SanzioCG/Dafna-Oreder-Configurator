@echo off
rem Puts the staff page on Modal from this computer. The key stays in the user's own profile.
setlocal
cd /d "%~dp0.."
set PYTHONUTF8=1
if not exist "%LOCALAPPDATA%\dafna-render\Scripts\modal.exe" (
  py -3 -m venv "%LOCALAPPDATA%\dafna-render" || python -m venv "%LOCALAPPDATA%\dafna-render" || goto bad
  "%LOCALAPPDATA%\dafna-render\Scripts\python.exe" -m pip install -q modal==1.7.1 || goto bad
)
if not exist "%USERPROFILE%\.modal.toml" "%LOCALAPPDATA%\dafna-render\Scripts\modal.exe" setup || goto bad
"%LOCALAPPDATA%\dafna-render\Scripts\modal.exe" deploy cloud\modal_app.py || goto bad
echo.
echo Tayyor. Sahifa manzili yuqorida: https://...modal.run
goto end
:bad
echo.
echo Xato chiqdi. Shu oynani rasmga olib, Claude'ga yuboring.
:end
if not "%~1"=="/quiet" pause
