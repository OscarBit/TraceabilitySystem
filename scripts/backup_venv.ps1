# Respaldo en caliente de SQLite usando el entorno virtual local (.venv)
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

$env:PYTHONPATH = Join-Path $RootDir "backend"
$PythonExe = Join-Path $RootDir ".venv\Scripts\python.exe"
$BackupScript = Join-Path $RootDir "backend\backup.py"
$TargetDir = Join-Path $RootDir "backups\venv_backup"

& $PythonExe $BackupScript $TargetDir
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
