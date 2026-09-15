[Setup]
AppName=OpenSylab
AppVersion=1.1.0
AppPublisher=OpenSylab Team
AppPublisherURL=https://opensylab.org
DefaultDirName={pf}\OpenSylab
DefaultGroupName=OpenSylab
OutputBaseFilename=OpenSylab-Setup-v1.1.0
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64
PrivilegesRequired=admin

[Dirs]
Name: "{app}\data"; Permissions: users-modify
Name: "{app}\logs"; Permissions: users-modify
Name: "{app}\config"; Permissions: users-modify

[Files]
; Backend Binary
Source: "..\build\bin\Release\OpenSylab.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\config\*"; DestDir: "{app}\config"; Flags: ignoreversion recursesubdirs createallsubdirs
; Frontend Build
Source: "..\frontend\dist\*"; DestDir: "{app}\nginx\html"; Flags: ignoreversion recursesubdirs createallsubdirs
; Nginx Windows Binaries (Assuming downloaded and placed in packaging/nginx by CI/CD)
Source: "nginx\*"; DestDir: "{app}\nginx"; Flags: ignoreversion recursesubdirs createallsubdirs
; Custom Nginx Config
Source: "..\frontend\nginx.conf"; DestDir: "{app}\nginx\conf.d"; Flags: ignoreversion

[Icons]
Name: "{group}\Start OpenSylab"; Filename: "{app}\start.bat"; IconFilename: "{app}\opensylab.ico"
Name: "{group}\Stop OpenSylab"; Filename: "{app}\stop.bat"
Name: "{group}\Uninstall OpenSylab"; Filename: "{uninstallexe}"
Name: "{commondesktop}\OpenSylab Dashboard"; Filename: "http://localhost:80/"; IconFilename: "{app}\opensylab.ico"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked

[Run]
Filename: "{app}\start.bat"; Description: "Launch OpenSylab Server now"; Flags: nowait postinstall runhidden

[Code]
procedure CreateBatchScripts();
var
  StartBat, StopBat: String;
begin
  StartBat := ExpandConstant('{app}\start.bat');
  SaveStringToFile(StartBat, '@echo off' + #13#10 + 'cd /d "%~dp0nginx"' + #13#10 + 'start nginx.exe' + #13#10 + 'cd /d "%~dp0"' + #13#10 + 'start /B bin\OpenSylab.exe -c config\config.json > logs\startup.log 2>&1' + #13#10, False);

  StopBat := ExpandConstant('{app}\stop.bat');
  SaveStringToFile(StopBat, '@echo off' + #13#10 + 'cd /d "%~dp0nginx"' + #13#10 + 'nginx.exe -s quit' + #13#10 + 'taskkill /f /im OpenSylab.exe' + #13#10, False);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    CreateBatchScripts();
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ResultCode: Integer;
begin
  if CurUninstallStep = usUninstall then
  begin
    Exec(ExpandConstant('{app}\stop.bat'), '', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;
