#define MyAppName "ISIS Lab"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "Kamal Ashour from ISIS Lab maintainers"
#define MyAppURL "https://github.com/KamalAsh0ur/isislab"
#define MyAppExeName "isislab.exe"

[Setup]
; NOTE: The value of AppId uniquely identifies this application.
AppId={{5F8F4992-B71A-4CD1-8C56-9E9C23B19A4D}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
DefaultDirName={autopf}\{#MyAppName}
DisableProgramGroupPage=yes
; Support Windows 7 RTM (Build 7600) and later without requiring Service Pack 1
MinVersion=6.1
; Output directory where the final installer .exe will be placed
OutputDir=Output
OutputBaseFilename=ISIS-Lab-Setup-v1.1.0
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma
SolidCompression=yes
SetupIconFile=..\favicon.ico
WizardStyle=modern
WizardImageFile=wizard_large.bmp
WizardSmallImageFile=wizard_small.bmp
AppContact=Kamal Ashour ([removed])
; Commercial EULA presentation during installation
LicenseFile=..\LICENSE
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=ISIS Lab Clinical LIMS Desktop Installer
VersionInfoProductName={#MyAppName}
VersionInfoOriginalFileName=ISIS-Lab-Setup-v1.1.0.exe
VersionInfoVersion={#MyAppVersion}
VersionInfoCopyright=Copyright (C) 2026 Kamal Ashour from ISIS Lab maintainers. All rights reserved.
; Do NOT remove user data on uninstall
UninstallFilesDir={app}\uninstall

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Dirs]
Name: "{app}"; Permissions: users-modify

[Files]
; Backend executables (both isislab.exe and OpenSylab.exe for seamless compatibility)
Source: "..\build\bin\isislab.exe"; DestDir: "{app}"; DestName: "{#MyAppExeName}"; Flags: ignoreversion
Source: "..\build\bin\OpenSylab.exe"; DestDir: "{app}"; DestName: "OpenSylab.exe"; Flags: ignoreversion
Source: "..\build\bin\isislab_app.exe"; DestDir: "{app}"; DestName: "isislab_app.exe"; Flags: ignoreversion
Source: "start_isislab.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "stop_isislab.bat"; DestDir: "{app}"; Flags: ignoreversion
; Legal and attribution notices
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
Source: "..\THIRD_PARTY_LICENSES.md"; DestDir: "{app}"; Flags: ignoreversion
; Runtime DLLs
Source: "..\build\bin\*.dll"; DestDir: "{app}"; Flags: ignoreversion

; Nginx web server
Source: "nginx\*"; DestDir: "{app}\nginx"; Flags: ignoreversion recursesubdirs createallsubdirs

; Frontend static build
Source: "..\frontend\dist\*"; DestDir: "{app}\nginx\html"; Flags: ignoreversion recursesubdirs createallsubdirs

; Configuration
Source: "isislab_nginx.conf"; DestDir: "{app}\nginx\conf"; DestName: "nginx.conf"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\isislab_app.exe"; IconFilename: "{app}\isislab_app.exe"
Name: "{autoprograms}\Stop {#MyAppName}"; Filename: "{app}\stop_isislab.bat"; IconFilename: "{app}\{#MyAppExeName}"; Flags: runminimized
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\isislab_app.exe"; IconFilename: "{app}\isislab_app.exe"; Tasks: desktopicon

[Registry]
; Store the data directory path in Registry so the app can find it at runtime
; HKA automatically maps to HKLM (elevated) or HKCU (standard user)
Root: HKA; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "DataDir"; ValueData: "{code:GetDataDir}"
Root: HKA; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "AppVersion"; ValueData: "{#MyAppVersion}"

; Always ensure current user hive has the key (never requires elevation)
Root: HKCU; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "DataDir"; ValueData: "{code:GetDataDir}"
Root: HKCU; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "AppVersion"; ValueData: "{#MyAppVersion}"

; Only attempt HKLM write if running with administrator privileges
Root: HKLM; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "DataDir"; ValueData: "{code:GetDataDir}"; Check: IsAdminInstallMode
Root: HKLM; Subkey: "SOFTWARE\ISISlab"; ValueType: string; ValueName: "AppVersion"; ValueData: "{#MyAppVersion}"; Check: IsAdminInstallMode

[Run]
; Run desktop application after install
Filename: "{app}\isislab_app.exe"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Stop services before uninstall
Filename: "{app}\stop_isislab.bat"; RunOnceId: "StopServices"

[Code]
var
  InstallModePage: TInputOptionWizardPage;
  DataDirPage: TInputDirWizardPage;
  SelectedDataDir: String;
  SelectedInstallMode: Integer;

// ═══════════════════════════════════════════════════════════
// Suggest a default data directory on a non-C: drive if available.
// ═══════════════════════════════════════════════════════════
function SuggestDefaultDataDir(): String;
var
  I: Integer;
  DriveLetter: String;
  DrivePath: String;
begin
  // Try D: through Z: looking for an available fixed drive
  for I := Ord('D') to Ord('Z') do
  begin
    DriveLetter := Chr(I);
    DrivePath := DriveLetter + ':\';
    if DirExists(DrivePath) then
    begin
      Result := DriveLetter + ':\ISISlabData';
      Exit;
    end;
  end;
  // Fallback: use C:\ISISlabData (with warning later)
  Result := 'C:\ISISlabData';
end;

// ═══════════════════════════════════════════════════════════
// InitializeSetup runs in ALL installation modes (GUI, silent, very silent).
// ═══════════════════════════════════════════════════════════
function InitializeSetup(): Boolean;
var
  CmdDataDir: String;
  CmdMode: String;
begin
  Result := True;
  SelectedInstallMode := 0;

  // Command-line override for mode: /INSTALLMODE=relink or /INSTALLMODE=new
  CmdMode := UpperCase(ExpandConstant('{param:INSTALLMODE}'));
  if (CmdMode = 'RELINK') or (CmdMode = 'EXISTING') then
    SelectedInstallMode := 1;

  // Command-line override for path: /DATADIR="..."
  CmdDataDir := ExpandConstant('{param:DATADIR}');
  if CmdDataDir <> '' then
    SelectedDataDir := CmdDataDir
  else
    SelectedDataDir := SuggestDefaultDataDir();
end;

// ═══════════════════════════════════════════════════════════
// Return the data directory selected by the user.
// Called by [Registry] section via {code:GetDataDir}.
// ═══════════════════════════════════════════════════════════
function GetDataDir(Param: String): String;
begin
  if (DataDirPage <> nil) and (DataDirPage.Values[0] <> '') then
    Result := DataDirPage.Values[0]
  else
    Result := SelectedDataDir;
end;

// ═══════════════════════════════════════════════════════════
// Check if an existing data directory has a valid manifest.
// ═══════════════════════════════════════════════════════════
function HasValidManifest(DataPath: String): Boolean;
begin
  Result := FileExists(DataPath + '\isislab_data.manifest');
end;

// ═══════════════════════════════════════════════════════════
// Read a value from the manifest file (simple JSON key extraction).
// This is a simplified parser for display purposes only.
// ═══════════════════════════════════════════════════════════
function ReadManifestValue(DataPath: String; Key: String): String;
var
  Lines: TArrayOfString;
  I: Integer;
  Line, SearchStr: String;
  StartPos, EndPos: Integer;
begin
  Result := '';
  if not LoadStringsFromFile(DataPath + '\isislab_data.manifest', Lines) then
    Exit;

  SearchStr := '"' + Key + '": "';
  for I := 0 to GetArrayLength(Lines) - 1 do
  begin
    Line := Trim(Lines[I]);
    StartPos := Pos(SearchStr, Line);
    if StartPos > 0 then
    begin
      StartPos := StartPos + Length(SearchStr);
      EndPos := Pos('"', Copy(Line, StartPos, Length(Line)));
      if EndPos > 0 then
        Result := Copy(Line, StartPos, EndPos - 1);
      Exit;
    end;
  end;
end;

// ═══════════════════════════════════════════════════════════
// Wizard initialization: create custom pages (GUI mode only).
// ═══════════════════════════════════════════════════════════
procedure InitializeWizard;
begin
  // Page 1: Installation mode (New Lab vs Re-link Existing)
  InstallModePage := CreateInputOptionPage(
    wpSelectDir,
    'Lab Data Setup',
    'Choose how to set up lab data storage',
    'ISISlab stores all laboratory data (database, reports, audit logs) ' +
    'separately from the program files. This protects your data if the ' +
    'program is reinstalled or Windows is restored.' + #13#10#13#10 +
    'Select an option:',
    True, False);
  InstallModePage.Add('Create new laboratory data (first installation)');
  InstallModePage.Add('Use existing laboratory data (reinstallation / re-link)');
  InstallModePage.SelectedValueIndex := SelectedInstallMode;

  // Page 2: Data directory path selection
  DataDirPage := CreateInputDirPage(
    InstallModePage.ID,
    'Lab Data Directory',
    'Choose where to store laboratory data',
    'Select the directory for laboratory data storage.' + #13#10 +
    'It is strongly recommended to use a drive OTHER than C: to protect ' +
    'data from Windows reinstallation.' + #13#10#13#10 +
    'IMPORTANT: This directory will NOT be deleted if you uninstall ISISlab.',
    False, '');
  DataDirPage.Add('Lab data path');
  DataDirPage.Values[0] := SelectedDataDir;
end;

// ═══════════════════════════════════════════════════════════
// Validation: check every condition before proceeding.
// ═══════════════════════════════════════════════════════════
function NextButtonClick(CurPageID: Integer): Boolean;
var
  DataPath: String;
  FreeMB: Cardinal;
  LabName, LabId, CreatedAt: String;
begin
  Result := True;

  if (DataDirPage <> nil) and (CurPageID = DataDirPage.ID) then
  begin
    DataPath := DataDirPage.Values[0];
    SelectedDataDir := DataPath;
    if InstallModePage <> nil then
      SelectedInstallMode := InstallModePage.SelectedValueIndex;

    // ═══ Check 1: Reject Program Files directory ═══
    if Pos(ExpandConstant('{pf}'), DataPath) = 1 then
    begin
      MsgBox('Cannot store laboratory data inside Program Files.' + #13#10 +
             'Please choose a different location.', mbError, MB_OK);
      Result := False;
      Exit;
    end;

    // ═══ Check 2: Reject TEMP directory ═══
    if Pos(GetTempDir, DataPath) = 1 then
    begin
      MsgBox('Cannot store laboratory data in a temporary directory.' + #13#10 +
             'Please choose a permanent location.', mbError, MB_OK);
      Result := False;
      Exit;
    end;

    // ═══ Check 3: Sufficient disk space (>= 500 MB) ═══
    if not GetSpaceOnDisk(ExtractFileDrive(DataPath), True, FreeMB, FreeMB) then
    begin
      MsgBox('Cannot determine disk space for: ' + ExtractFileDrive(DataPath) + #13#10 +
             'Please verify the drive is accessible.', mbError, MB_OK);
      Result := False;
      Exit;
    end;

    if FreeMB < 500 then
    begin
      MsgBox('Insufficient disk space. At least 500 MB required, but only ' +
             IntToStr(FreeMB) + ' MB available.' + #13#10 +
             'Please choose a drive with more space.', mbError, MB_OK);
      Result := False;
      Exit;
    end;

    // ═══ Check 4: Installation mode validation ═══
    if InstallModePage.SelectedValueIndex = 0 then
    begin
      // NEW INSTALLATION: must NOT have an existing manifest
      if HasValidManifest(DataPath) then
      begin
        LabName := ReadManifestValue(DataPath, 'lab_name');
        LabId := ReadManifestValue(DataPath, 'lab_id');
        if not WizardSilent then
        begin
          MsgBox('This directory already contains ISISlab data!' + #13#10#13#10 +
                 'Lab Name: ' + LabName + #13#10 +
                 'Lab ID: ' + LabId + #13#10#13#10 +
                 'To use this existing data, go back and select ' +
                 '"Use existing laboratory data".' + #13#10 +
                 'To create a new lab, choose an empty directory.',
                 mbError, MB_OK);
          Result := False;
          Exit;
        end
        else
        begin
          // Unattended/silent run over existing data directory safely re-links
          InstallModePage.SelectedValueIndex := 1;
        end;
      end;
    end
    else
    begin
      // RE-LINK EXISTING DATA: MUST have a valid manifest
      if not HasValidManifest(DataPath) then
      begin
        MsgBox('No ISISlab data found in this directory.' + #13#10#13#10 +
               'The file "isislab_data.manifest" was not found at:' + #13#10 +
               DataPath + #13#10#13#10 +
               'Please select the correct data directory, or go back and ' +
               'select "Create new laboratory data".', mbError, MB_OK);
        Result := False;
        Exit;
      end;

      // Show confirmation with lab details in interactive mode
      if not WizardSilent then
      begin
        LabName := ReadManifestValue(DataPath, 'lab_name');
        LabId := ReadManifestValue(DataPath, 'lab_id');
        CreatedAt := ReadManifestValue(DataPath, 'created_at');

        if MsgBox('Existing laboratory data found:' + #13#10#13#10 +
                  'Lab Name: ' + LabName + #13#10 +
                  'Lab ID: ' + LabId + #13#10 +
                  'Created: ' + CreatedAt + #13#10#13#10 +
                  'Re-link ISISlab to this data?' + #13#10 +
                  'No existing data will be modified or overwritten.',
                  mbConfirmation, MB_YESNO) = IDNO then
        begin
          Result := False;
          Exit;
        end;
      end;
    end;

    // ═══ Check 5: Warn if data is on C: drive ═══
    if UpperCase(Copy(DataPath, 1, 2)) = 'C:' then
    begin
      if not WizardSilent then
      begin
        if MsgBox('WARNING: You are saving data on the system drive (C:).' + #13#10#13#10 +
                  'If Windows is reinstalled, data on C: may be lost.' + #13#10 +
                  'It is strongly recommended to use a different drive.' + #13#10#13#10 +
                  'Continue with C: anyway?',
                  mbConfirmation, MB_YESNO) = IDNO then
        begin
          Result := False;
          Exit;
        end;
      end;
    end;
  end;
end;

// ═══════════════════════════════════════════════════════════
// Post-install: create data directory structure (new install only).
// ═══════════════════════════════════════════════════════════
procedure CurStepChanged(CurStep: TSetupStep);
var
  DataPath: String;
  IsNewInstall: Boolean;
begin
  if CurStep = ssPostInstall then
  begin
    if (DataDirPage <> nil) and (DataDirPage.Values[0] <> '') then
      DataPath := DataDirPage.Values[0]
    else
      DataPath := SelectedDataDir;

    if InstallModePage <> nil then
      IsNewInstall := (InstallModePage.SelectedValueIndex = 0)
    else
      IsNewInstall := (SelectedInstallMode = 0);

    // If an existing manifest is present in target directory, preserve it
    if HasValidManifest(DataPath) then
      IsNewInstall := False;

    if IsNewInstall then
    begin
      // NEW INSTALLATION: create directory structure
      // The backend will create the manifest and secrets on first run
      ForceDirectories(DataPath + '\database');
      ForceDirectories(DataPath + '\files\attachments');
      ForceDirectories(DataPath + '\files\reports');
      ForceDirectories(DataPath + '\files\exports');
      ForceDirectories(DataPath + '\config');
      ForceDirectories(DataPath + '\config\secrets');
      ForceDirectories(DataPath + '\audit');
      ForceDirectories(DataPath + '\temp');
    end;
    // For re-link mode: no directory creation needed — just set Registry
  end;
end;

// ═══════════════════════════════════════════════════════════
// Uninstall: inform user that data is preserved.
// ═══════════════════════════════════════════════════════════
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    // Read the data directory from Registry before it's cleared
    if RegQueryStringValue(HKEY_AUTO, 'SOFTWARE\ISISlab',
                           'DataDir', DataDir) then
    begin
      if not UninstallSilent then
      begin
        MsgBox('ISISlab has been removed.' + #13#10#13#10 +
               'Your laboratory data has NOT been deleted and is still at:' + #13#10 +
               DataDir + #13#10#13#10 +
               'You can reinstall ISISlab and re-link to this data at any time.',
               mbInformation, MB_OK);
      end;
    end
    else
    begin
      if not UninstallSilent then
      begin
        MsgBox('ISISlab has been removed.' + #13#10#13#10 +
               'Your laboratory data has NOT been deleted.' + #13#10 +
               'You can reinstall ISISlab and re-link to your data at any time.',
               mbInformation, MB_OK);
      end;
    end;
  end;
end;
