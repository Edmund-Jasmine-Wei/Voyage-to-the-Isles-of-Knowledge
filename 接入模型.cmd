@echo off
pushd "%~dp0"
where java >nul 2>nul
if errorlevel 1 (
  echo Java runtime not found. Install JDK 21 or newer, then run this again.
  pause
  exit /b 1
)
if not exist java\target\zhiyu.jar (
  echo Build artifact missing. Run: mvn -f java\pom.xml package
  pause
  exit /b 1
)
java -jar java\target\zhiyu.jar --configure
if errorlevel 1 pause
popd
