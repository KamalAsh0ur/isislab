#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <shlobj.h>
#include <string>
#include <vector>

// ══════════════════════════════════════════════════════════════════════
// ISIS Lab Desktop Native Launcher
// ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)
// Provides a chromeless standalone desktop application window for ISIS Lab
// ══════════════════════════════════════════════════════════════════════

static bool IsProcessRunning(const std::wstring& processName) {
    HANDLE hSnapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (hSnapshot == INVALID_HANDLE_VALUE) return false;

    PROCESSENTRY32W pe;
    pe.dwSize = sizeof(pe);
    bool found = false;

    if (Process32FirstW(hSnapshot, &pe)) {
        do {
            if (_wcsicmp(pe.szExeFile, processName.c_str()) == 0) {
                found = true;
                break;
            }
        } while (Process32NextW(hSnapshot, &pe));
    }
    CloseHandle(hSnapshot);
    return found;
}

static std::wstring GetDataDirectory() {
    HKEY hKey = NULL;
    wchar_t buffer[MAX_PATH] = {0};
    DWORD bufSize = sizeof(buffer);

    // 1. Try 64-bit HKLM
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"SOFTWARE\\ISISlab", 0, KEY_READ | KEY_WOW64_64KEY, &hKey) == ERROR_SUCCESS) {
        if (RegQueryValueExW(hKey, L"DataDir", NULL, NULL, reinterpret_cast<LPBYTE>(buffer), &bufSize) == ERROR_SUCCESS) {
            RegCloseKey(hKey);
            return std::wstring(buffer);
        }
        RegCloseKey(hKey);
    }

    // 2. Try 32-bit HKLM (WOW6432Node)
    bufSize = sizeof(buffer);
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"SOFTWARE\\ISISlab", 0, KEY_READ | KEY_WOW64_32KEY, &hKey) == ERROR_SUCCESS) {
        if (RegQueryValueExW(hKey, L"DataDir", NULL, NULL, reinterpret_cast<LPBYTE>(buffer), &bufSize) == ERROR_SUCCESS) {
            RegCloseKey(hKey);
            return std::wstring(buffer);
        }
        RegCloseKey(hKey);
    }

    // 3. Try HKCU
    bufSize = sizeof(buffer);
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"SOFTWARE\\ISISlab", 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        if (RegQueryValueExW(hKey, L"DataDir", NULL, NULL, reinterpret_cast<LPBYTE>(buffer), &bufSize) == ERROR_SUCCESS) {
            RegCloseKey(hKey);
            return std::wstring(buffer);
        }
        RegCloseKey(hKey);
    }

    // 4. Standard disk drive fallbacks
    if (GetFileAttributesW(L"D:\\ISISlabData\\isislab_data.manifest") != INVALID_FILE_ATTRIBUTES ||
        GetFileAttributesW(L"D:\\ISISlabData") != INVALID_FILE_ATTRIBUTES) {
        return L"D:\\ISISlabData";
    }
    if (GetFileAttributesW(L"C:\\ISISlabData\\isislab_data.manifest") != INVALID_FILE_ATTRIBUTES ||
        GetFileAttributesW(L"C:\\ISISlabData") != INVALID_FILE_ATTRIBUTES) {
        return L"C:\\ISISlabData";
    }

    return L"";
}

static bool StartSilentProcess(const std::wstring& exePath, const std::wstring& args, const std::wstring& workDir) {
    STARTUPINFOW si = {0};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;

    PROCESS_INFORMATION pi = {0};
    std::wstring cmdLine = L"\"" + exePath + L"\" " + args;
    std::vector<wchar_t> cmdBuf(cmdLine.begin(), cmdLine.end());
    cmdBuf.push_back(0);

    BOOL ok = CreateProcessW(
        NULL,
        cmdBuf.data(),
        NULL,
        NULL,
        FALSE,
        CREATE_NO_WINDOW,
        NULL,
        workDir.empty() ? NULL : workDir.c_str(),
        &si,
        &pi
    );

    if (ok) {
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return true;
    }
    return false;
}

struct BrowserCandidate {
    std::wstring path;
    bool isChromium; // true for --app=, false for standard browser args
};

static BrowserCandidate FindAppBrowser() {
    std::vector<std::pair<std::wstring, bool>> searchList;

    wchar_t progFiles[MAX_PATH] = {0};
    wchar_t progFilesX86[MAX_PATH] = {0};
    wchar_t localAppData[MAX_PATH] = {0};

    auto addCandidate = [&](const std::wstring& baseDir, const std::wstring& relPath, bool isChromium) {
        if (!baseDir.empty()) {
            searchList.push_back({baseDir + L"\\" + relPath, isChromium});
        }
    };

    if (SHGetFolderPathW(NULL, CSIDL_PROGRAM_FILES, NULL, 0, progFiles) == S_OK) {
        std::wstring pf = progFiles;
        addCandidate(pf, L"Microsoft\\Edge\\Application\\msedge.exe", true);
        addCandidate(pf, L"Google\\Chrome\\Application\\chrome.exe", true);
        addCandidate(pf, L"Supermium\\supermium.exe", true);
        addCandidate(pf, L"Supermium\\progman.exe", true);
        addCandidate(pf, L"Supermium\\chrome.exe", true);
        addCandidate(pf, L"BraveSoftware\\Brave-Browser\\Application\\brave.exe", true);
        addCandidate(pf, L"Vivaldi\\Application\\vivaldi.exe", true);
        addCandidate(pf, L"Chromium\\Application\\chrome.exe", true);
        addCandidate(pf, L"Mozilla Firefox\\firefox.exe", false);
    }
    if (SHGetFolderPathW(NULL, CSIDL_PROGRAM_FILESX86, NULL, 0, progFilesX86) == S_OK) {
        std::wstring pfx86 = progFilesX86;
        addCandidate(pfx86, L"Microsoft\\Edge\\Application\\msedge.exe", true);
        addCandidate(pfx86, L"Google\\Chrome\\Application\\chrome.exe", true);
        addCandidate(pfx86, L"Supermium\\supermium.exe", true);
        addCandidate(pfx86, L"Supermium\\progman.exe", true);
        addCandidate(pfx86, L"Supermium\\chrome.exe", true);
        addCandidate(pfx86, L"BraveSoftware\\Brave-Browser\\Application\\brave.exe", true);
        addCandidate(pfx86, L"Vivaldi\\Application\\vivaldi.exe", true);
        addCandidate(pfx86, L"Chromium\\Application\\chrome.exe", true);
        addCandidate(pfx86, L"Mozilla Firefox\\firefox.exe", false);
    }
    if (SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, localAppData) == S_OK) {
        std::wstring la = localAppData;
        addCandidate(la, L"Microsoft\\Edge\\Application\\msedge.exe", true);
        addCandidate(la, L"Google\\Chrome\\Application\\chrome.exe", true);
        addCandidate(la, L"Supermium\\supermium.exe", true);
        addCandidate(la, L"Supermium\\Application\\chrome.exe", true);
        addCandidate(la, L"BraveSoftware\\Brave-Browser\\Application\\brave.exe", true);
        addCandidate(la, L"Vivaldi\\Application\\vivaldi.exe", true);
        addCandidate(la, L"Programs\\Opera\\launcher.exe", true);
        addCandidate(la, L"Opera\\launcher.exe", true);
    }

    for (const auto& candidate : searchList) {
        if (GetFileAttributesW(candidate.first.c_str()) != INVALID_FILE_ATTRIBUTES) {
            return {candidate.first, candidate.second};
        }
    }
    return {L"", false};
}

static void LaunchAppWindow(const std::wstring& url) {
    BrowserCandidate browser = FindAppBrowser();

    wchar_t localAppData[MAX_PATH] = {0};
    std::wstring profileDir;
    if (SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, localAppData) == S_OK) {
        profileDir = std::wstring(localAppData) + L"\\ISISlab\\app_profile";
        CreateDirectoryW((std::wstring(localAppData) + L"\\ISISlab").c_str(), NULL);
        CreateDirectoryW(profileDir.c_str(), NULL);
    }

    if (!browser.path.empty()) {
        std::wstring args;
        if (browser.isChromium) {
            args = L"--app=" + url;
            if (!profileDir.empty()) {
                args += L" --user-data-dir=\"" + profileDir + L"\"";
            }
            args += L" --window-size=1440,900";
        } else {
            // Firefox or compatible
            args = L"-new-window " + url;
        }

        STARTUPINFOW si = {0};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi = {0};

        std::wstring cmdLine = L"\"" + browser.path + L"\" " + args;
        std::vector<wchar_t> cmdBuf(cmdLine.begin(), cmdLine.end());
        cmdBuf.push_back(0);

        if (CreateProcessW(NULL, cmdBuf.data(), NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
            return;
        }
    }

    // If no modern Chromium/Firefox browser was detected on Windows 7 Ultimate:
    MessageBoxW(
        NULL,
        L"يتطلب نظام ISIS Lab متصفحاً حديثاً (مثل Google Chrome v109 أو Supermium أو Microsoft Edge أو Firefox) لعرض واجهة المختبر على Windows 7 Ultimate.\n\n"
        L"يرجى التأكد من تثبيت متصفح Google Chrome أو Supermium المخصص لويندوز 7.\n\n"
        L"ISIS Lab requires a modern browser (Google Chrome v109, Supermium, or Microsoft Edge) to render properly on Windows 7 Ultimate.\n\n"
        L"سيتم الآن فتح الرابط في المتصفح الافتراضي للنظام.",
        L"ISIS Lab — Windows 7 Ultimate Notice",
        MB_ICONINFORMATION | MB_OK
    );

    // Fallback: Default browser open
    ShellExecuteW(NULL, L"open", url.c_str(), NULL, NULL, SW_SHOWNORMAL);
}

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    // Determine installation directory from current module path
    wchar_t exePath[MAX_PATH] = {0};
    GetModuleFileNameW(NULL, exePath, MAX_PATH);
    std::wstring appDir = exePath;
    size_t lastSlash = appDir.find_last_of(L"\\/");
    if (lastSlash != std::wstring::npos) {
        appDir = appDir.substr(0, lastSlash);
    }

    // 1. Ensure Nginx is running
    bool nginxStartedJustNow = false;
    if (!IsProcessRunning(L"nginx.exe")) {
        std::wstring nginxExe = appDir + L"\\nginx\\nginx.exe";
        std::wstring nginxDir = appDir + L"\\nginx";
        if (GetFileAttributesW(nginxExe.c_str()) != INVALID_FILE_ATTRIBUTES) {
            std::wstring nginxArgs = L"-p \"" + nginxDir + L"\"";
            if (StartSilentProcess(nginxExe, nginxArgs, nginxDir)) {
                nginxStartedJustNow = true;
            }
        }
    }

    // 2. Ensure Backend (isislab.exe or OpenSylab.exe) is running
    bool backendStartedJustNow = false;
    bool backendRunning = IsProcessRunning(L"isislab.exe") || IsProcessRunning(L"OpenSylab.exe");
    if (!backendRunning) {
        std::wstring backendExe = appDir + L"\\isislab.exe";
        if (GetFileAttributesW(backendExe.c_str()) == INVALID_FILE_ATTRIBUTES) {
            backendExe = appDir + L"\\OpenSylab.exe";
        }
        if (GetFileAttributesW(backendExe.c_str()) != INVALID_FILE_ATTRIBUTES) {
            std::wstring dataDir = GetDataDirectory();
            std::wstring backendArgs = L"--api";
            if (!dataDir.empty()) {
                backendArgs += L" --data-dir \"" + dataDir + L"\"";
            }
            if (StartSilentProcess(backendExe, backendArgs, appDir)) {
                backendStartedJustNow = true;
            }
        }
    }

    // If services were just launched, give them a brief moment to initialize
    if (nginxStartedJustNow || backendStartedJustNow) {
        Sleep(2000);
    }

    // 3. Launch dedicated chromeless Desktop Application Window
    LaunchAppWindow(L"http://localhost");

    return 0;
}
