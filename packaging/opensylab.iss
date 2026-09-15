#define MyAppName "ISIS lab"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "KamalAsh0ur"
#define MyAppURL "https://github.com/KamalAsh0ur/openSylab"
#define MyAppExeName "opensylab.exe"

[Setup]
; NOTE: The value of AppId uniquely identifies this application.
AppId={{5F8F4992-XXXX-XXXX-XXXX-XXXXXXXXXXXX}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={pf}\{#MyAppName}
DisableProgramGroupPage=yes
; Output directory where the final installer .exe will be placed
OutputDir=Output
OutputBaseFilename=ISIS-lab-Setup
Compression=lzma
SolidCompression=yes
SetupIconFile=..\favicon.ico
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; Backend executable and dependencies
Source: "..\build\Release\opensylab.exe"; DestDir: "{app}"; Flags: ignoreversion
; Assuming SQLite DLL or other runtime libraries might be needed, add them here if present
; Source: "..\build\Release\*.dll"; DestDir: "{app}"; Flags: ignoreversion

; Nginx web server
Source: "nginx\*"; DestDir: "{app}\nginx"; Flags: ignoreversion recursesubdirs createallsubdirs

; Frontend static build
Source: "..\frontend\dist\*"; DestDir: "{app}\nginx\html"; Flags: ignoreversion recursesubdirs createallsubdirs

; Configuration
Source: "..\opensylab.conf.example"; DestDir: "{app}\nginx\conf"; DestName: "nginx.conf"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\nginx\nginx.exe"; Parameters: "-c conf/nginx.conf"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{autoprograms}\{#MyAppName} Backend"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\nginx\nginx.exe"; Parameters: "-c conf/nginx.conf"; Tasks: desktopicon

[Run]
; Run backend service (hidden or as service ideally, but for now just execute)
Filename: "{app}\{#MyAppExeName}"; Description: "Start {#MyAppName} Backend"; Flags: nowait postinstall skipifsilent
; Run Nginx
Filename: "{app}\nginx\nginx.exe"; Parameters: "-c conf/nginx.conf"; Description: "Start {#MyAppName} Web Server"; Flags: nowait postinstall skipifsilent
