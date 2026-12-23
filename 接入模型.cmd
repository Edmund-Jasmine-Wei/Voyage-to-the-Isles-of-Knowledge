@echo off
chcp 65001 >nul
pushd "%~dp0"
where java >nul 2>nul
if errorlevel 1 (
  echo 未找到 Java。请先安装 JDK 21 或更新版本，然后重新双击本文件。
  pause
  exit /b 1
)
if not exist java\target\zhiyu.jar (
  echo 未找到 java\target\zhiyu.jar。请先运行：mvn -f java\pom.xml package
  pause
  exit /b 1
)
java -jar java\target\zhiyu.jar --configure
if errorlevel 1 pause
popd
