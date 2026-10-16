/**
 * @file main.cpp
 * @brief Haupteinstiegspunkt für OpenSylab LIMS
 *
 * OpenSylab - Open Source Laboratory Information Management System
 * Version: siehe include/version.h (SSOT: CMakeLists.txt)
 *
 * Dieses Programm bietet LIMS-Funktionalität für kleine
 * medizinische Diagnostiklabore:
 * - Probenverwaltung (CRUD-Operationen)
 * - Auftragsverwaltung
 * - Ergebniseingabe mit Plausibilitätsprüfung
 * - Gerätedatenschnittstelle (CSV/HL7)
 * - Audit-Trail
 * - Benutzerauthentifizierung
 * - SQLite-Datenbank
 * - Command-Line Interface
 * - Config-Datei (opensylab.conf) mit INI-Format
 */

#include "version.h"
#include "api/ApiServer.h"
#include "db/Database.h"
#include "db/IDatabase.h"
#include "utils/CliInterface.h"
#include "utils/Config.h"
#include "utils/DataDirectoryManager.h"
#include "utils/Logger.h"
#include "core/LicenseManager.h"
#include <cstdlib>
#include <fstream>
#include <iostream>
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#endif

#include <memory>
#include <string>

// Reject paths containing directory-traversal sequences.
static bool isSafeConfigPath(const std::string& path) {
    // Look for ".." as a path component (handles /../, leading ../, trailing /..)
    if (path.find("..") != std::string::npos) {
        std::cerr << "FEHLER: Konfigurationspfad enthält unerlaubte Sequenzen (..): "
                  << path << "\n";
        return false;
    }
    return true;
}

struct ConfigResolution {
    std::string path;
    bool isExplicit; // true = --config flag or OPENSYLAB_CONFIG env var
};

/**
 * @brief Resolve config-file path using the standard search order:
 *   1. CLI flag --config <path>  (explicit — missing file is a hard error)
 *   2. Environment variable OPENSYLAB_CONFIG  (explicit — same)
 *   3. ./opensylab.conf  (auto-discovered — silently skipped if absent)
 *   4. /etc/opensylab/opensylab.conf  (auto-discovered — silently skipped)
 */
static ConfigResolution resolveConfigPath(int argc, char* argv[]) {
    // 1. CLI flag (peek before full parse)
    for (int i = 1; i < argc - 1; ++i) {
        if (std::string(argv[i]) == "--config") {
            return {std::string(argv[i + 1]), true};
        }
    }

    // 2. Environment variable (ISISLAB_CONFIG with OPENSYLAB_CONFIG fallback)
    const char* envCfg = std::getenv("ISISLAB_CONFIG");
    if (!envCfg || !*envCfg) {
        envCfg = std::getenv("OPENSYLAB_CONFIG");
    }
    if (envCfg && *envCfg) {
        return {std::string(envCfg), true};
    }

    // 3. Current directory (auto-discovered: isislab.conf, then opensylab.conf)
    if (opensylab::utils::Config::fileExists("./isislab.conf")) {
        return {"./isislab.conf", false};
    }
    if (opensylab::utils::Config::fileExists("./opensylab.conf")) {
        return {"./opensylab.conf", false};
    }

    // 4. System-wide path (auto-discovered)
    if (opensylab::utils::Config::fileExists("/etc/isislab/isislab.conf")) {
        return {"/etc/isislab/isislab.conf", false};
    }
    if (opensylab::utils::Config::fileExists("/etc/opensylab/opensylab.conf")) {
        return {"/etc/opensylab/opensylab.conf", false};
    }

    return {{}, false};
}

/**
 * @brief Hauptfunktion
 */
int main(int argc, char* argv[]) {
#ifdef _WIN32
    WSADATA wsaData;
    if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) {
        std::cerr << "WSAStartup failed.\n";
        return 1;
    }
#endif

    std::cout << "========================================================\n"
              << "  ISIS Lab Clinical LIMS v" << OPENSYLAB_VERSION << "\n"
              << "  ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)\n"
              << "========================================================\n"
              << "Wird gestartet...\n" << std::endl;

    // ------------------------------------------------------------------
    // 1. Load config file (CLI flag / env var / default paths)
    // ------------------------------------------------------------------
    const ConfigResolution cfgResolution = resolveConfigPath(argc, argv);
    const std::string& cfgPath = cfgResolution.path;

    if (!cfgPath.empty() && !isSafeConfigPath(cfgPath)) {
        return 1;
    }

    if (cfgResolution.isExplicit && !cfgPath.empty() &&
        !opensylab::utils::Config::fileExists(cfgPath)) {
        std::cerr << "FEHLER: Konfigurationsdatei nicht gefunden: " << cfgPath << "\n";
        return 1;
    }

    opensylab::utils::AppConfig config =
        cfgPath.empty()
            ? opensylab::utils::Config::defaults()
            : opensylab::utils::Config::loadFromFile(cfgPath);

    if (!cfgPath.empty() && opensylab::utils::Config::fileExists(cfgPath)) {
        std::cout << "Konfiguration geladen: " << cfgPath << "\n";
    }

    // Apply env-var overrides for TLS (check ISISLAB_* with OPENSYLAB_* fallback)
    {
        const char* envCert = std::getenv("ISISLAB_TLS_CERT");
        if (!envCert || !*envCert) envCert = std::getenv("OPENSYLAB_TLS_CERT");
        const char* envKey  = std::getenv("ISISLAB_TLS_KEY");
        if (!envKey || !*envKey) envKey = std::getenv("OPENSYLAB_TLS_KEY");
        if (envCert && *envCert) { config.tlsCert = envCert; }
        if (envKey  && *envKey)  { config.tlsKey  = envKey;  }
    }
    {
        const char* envDb = std::getenv("ISISLAB_DB_PATH");
        if (!envDb || !*envDb) envDb = std::getenv("OPENSYLAB_DB_PATH");
        if (envDb && *envDb) { config.dbPath = envDb; }
    }

    // ------------------------------------------------------------------
    // 2. Parse CLI flags — override config values where flags are given
    // ------------------------------------------------------------------
    bool runApi = false;
    std::string cliDataDir;

    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];

        if (arg == "--config" && i + 1 < argc) {
            ++i; // already consumed in resolveConfigPath — skip value
            continue;
        }
        if (arg == "--api") {
            runApi = true;
            continue;
        }
        if (arg == "--api-port" && i + 1 < argc) {
            try {
                const int p = std::stoi(argv[++i]);
                config.apiPort = (p >= 1 && p <= 65535) ? p : 8080;
            } catch (...) {
                config.apiPort = 8080;
            }
            continue;
        }
        if (arg == "--data-dir" && i + 1 < argc) {
            cliDataDir = argv[++i];
            continue;
        }
        if (arg == "--db" && i + 1 < argc) {
            config.dbPath = argv[++i];
            continue;
        }
        if (arg == "--tls-cert" && i + 1 < argc) {
            config.tlsCert = argv[++i];
            continue;
        }
        if (arg == "--tls-key" && i + 1 < argc) {
            config.tlsKey = argv[++i];
            continue;
        }
        if (arg == "--force-https") {
            config.forceHttps = true;
            continue;
        }
        // Positional argument: treat as db path if not yet set
        if (config.dbPath.empty() && arg[0] != '-') {
            config.dbPath = arg;
        }
    }

    // ------------------------------------------------------------------
    // 3. Resolve data directory (data independence architecture)
    // ------------------------------------------------------------------
    using DDM = opensylab::utils::DataDirectoryManager;

    const char* envDataDir = std::getenv("ISISLAB_DATA_DIR");
    auto dataDirOpt = DDM::resolveDataDir(
        cliDataDir,
        envDataDir ? std::string(envDataDir) : "",
        config.dataDir);

    // Helper to read a single-line secret from file
    auto readSecretFile = [](const std::string& path) -> std::string {
        std::ifstream ifs(path);
        if (!ifs.is_open()) return {};
        std::string secret;
        std::getline(ifs, secret);
        // Trim trailing whitespace/newlines
        while (!secret.empty() && (secret.back() == '\n' ||
               secret.back() == '\r' || secret.back() == ' ')) {
            secret.pop_back();
        }
        return secret;
    };

    opensylab::utils::DataDirInfo dataDirInfo;

    if (dataDirOpt) {
        // Validate the data directory
        std::string dataDirError;
        if (!DDM::validateDataDirectory(*dataDirOpt, dataDirError)) {
            std::cerr << "FEHLER: Datenverzeichnis ungueltig: "
                      << dataDirError << "\n";
            return 1;
        }

        dataDirInfo = DDM::buildPaths(*dataDirOpt, config.backupDir);

        bool isNewDirectory = false;
        // If no manifest exists, initialize as new data directory
        if (!DDM::hasManifest(*dataDirOpt)) {
            std::string initError;
            if (!DDM::initializeDataDirectory(*dataDirOpt, "ISISlab", initError)) {
                std::cerr << "FEHLER: Datenverzeichnis konnte nicht initialisiert werden: "
                          << initError << "\n";
                return 1;
            }
            std::cout << "Neues Datenverzeichnis initialisiert: " << *dataDirOpt << "\n";
            isNewDirectory = true;
        } else {
            // Read and display manifest info
            auto manifest = DDM::readManifest(*dataDirOpt);
            if (manifest) {
                std::cout << "Datenverzeichnis erkannt: " << *dataDirOpt << "\n"
                          << "  Labor-ID:   " << manifest->labId << "\n"
                          << "  Labor-Name: " << manifest->labName << "\n"
                          << "  Erstellt:   " << manifest->createdAt << "\n";
            }
            // Update last-accessed timestamp
            DDM::updateManifest(*dataDirOpt, OPENSYLAB_VERSION);
        }

        // Rule 7 (01_SECURITY_ARCHITECTURE.md):
        // If manifest exists from a previous session, but database is missing, NEVER silently create an empty new database.
        if (!isNewDirectory && DDM::hasManifest(*dataDirOpt) && !opensylab::utils::Config::fileExists(dataDirInfo.databasePath)) {
            std::cerr << "FEHLER: Datenbankschaden oder fehlende Datei erkannt!\n"
                      << "  Das Datenverzeichnis (" << *dataDirOpt << ") ist initialisiert, aber die Datenbankdatei\n"
                      << "  (" << dataDirInfo.databasePath << ") fehlt!\n"
                      << "  Um Datenverlust zu verhindern, wird keine neue leere Datenbank angelegt.\n"
                      << "  Bitte stellen Sie die Datenbank aus einer Sicherung wieder her.\n";
            return 1;
        }

        // Database integrity check on existing database
        if (opensylab::utils::Config::fileExists(dataDirInfo.databasePath)) {
            std::string integrityError;
            if (!DDM::checkDatabaseIntegrity(dataDirInfo.databasePath, integrityError)) {
                std::cerr << "FEHLER: Datenbankintegritaetspruefung fehlgeschlagen: "
                          << integrityError << "\n"
                          << "  Die beschaedigte Datenbankdatei wird nicht ueberschrieben.\n"
                          << "  Bitte stellen Sie die Datenbank aus einer Sicherungskopie wieder her.\n";
                return 1;
            }
        }

        // Override dbPath with data directory path
        config.dbPath = dataDirInfo.databasePath;

        std::cout << "Datenverzeichnis: " << dataDirInfo.rootPath << "\n";
    } else if (config.dbPath.empty()) {
        // No data directory AND no explicit --db path:
        // Fall back to legacy behavior (db in current directory)
        config.dbPath = "opensylab.db";
        std::cout << "HINWEIS: Kein Datenverzeichnis konfiguriert.\n"
                  << "  Verwende lokale Datenbank: " << config.dbPath << "\n"
                  << "  Fuer Produktionsbetrieb: --data-dir D:\\ISISlabData\n";
    }

    std::cout << "Verwende Datenbank: " << config.dbPath << "\n";

    // Initialize License Manager
    opensylab::core::LicenseManager::instance().initialize(dataDirOpt ? dataDirInfo.rootPath : ".");
    const auto lic = opensylab::core::LicenseManager::instance().getCurrentLicense();
    std::cout << "[License] " << lic.statusMessage 
              << (lic.customerName.empty() ? "" : (" — " + lic.customerName)) << "\n" << std::endl;

    // ------------------------------------------------------------------
    // 4. Resolve audit HMAC key
    // ------------------------------------------------------------------
    std::string auditHmacKey;

    // Priority 1: Environment variable (check ISISLAB_AUDIT_HMAC_KEY, fallback to OPENSYLAB_AUDIT_HMAC_KEY)
    const char* auditKeyEnv = std::getenv("ISISLAB_AUDIT_HMAC_KEY");
    if (!auditKeyEnv || !*auditKeyEnv) {
        auditKeyEnv = std::getenv("OPENSYLAB_AUDIT_HMAC_KEY");
    }
    if (auditKeyEnv && *auditKeyEnv) {
        auditHmacKey = auditKeyEnv;
    }

    // Priority 2: Secret file in data directory
    if (auditHmacKey.empty() && dataDirOpt) {
        const std::string hmacKeyPath = dataDirInfo.secretsPath +
#ifdef _WIN32
            "\\";
#else
            "/";
#endif
        auditHmacKey = readSecretFile(hmacKeyPath + "audit_hmac.key");
    }

    if (auditHmacKey.empty()) {
        std::cerr << "FEHLER: Audit-HMAC-Schluessel nicht gefunden.\n"
                  << "  Option 1: ISISLAB_AUDIT_HMAC_KEY (oder OPENSYLAB_AUDIT_HMAC_KEY) setzen\n"
                  << "  Option 2: Datenverzeichnis mit --data-dir konfigurieren\n";
        return 1;
    }
    if (auditHmacKey.size() < 32) {
        std::cerr << "FEHLER: Audit-HMAC-Schluessel ist zu kurz (min. 32 Zeichen).\n";
        return 1;
    }

    // ------------------------------------------------------------------
    // 5. Open database
    // ------------------------------------------------------------------
    std::shared_ptr<opensylab::db::IDatabase> database;

    if (config.dbBackend == "postgresql") {
        std::cerr << "FEHLER: PostgreSQL-Backend unterstuetzt noch kein Audit-HMAC (geplant fuer v1.1).\n"
                  << "  Verwenden Sie das SQLite-Backend (Standard) bis zur vollstaendigen Implementierung.\n";
        return 1;
    } else {
        database = std::make_shared<opensylab::db::Database>(config.dbPath);
    }

    database->setAuditHmacKey(auditHmacKey);

    if (!database->open()) {
        std::cerr << "FEHLER: Kann Datenbank nicht oeffnen!\n";
        std::cerr << "Details: " << database->getLastError() << std::endl;
        return 1;
    }

    if (!database->initializeSchema()) {
        std::cerr << "FEHLER: Kann Datenbankschema nicht initialisieren!\n";
        std::cerr << "Details: " << database->getLastError() << std::endl;
        database->close();
        return 1;
    }

    database->ensureAdminAccount();

    std::cout << "Datenbank erfolgreich initialisiert.\n" << std::endl;

    // ------------------------------------------------------------------
    // 5. Run API server or CLI
    // ------------------------------------------------------------------
    if (runApi) {
        if (config.forceHttps && (config.tlsCert.empty() || config.tlsKey.empty())) {
            std::cerr << "FEHLER: --force-https requires TLS configuration.\n"
                      << "  Provide --tls-cert and --tls-key or set\n"
                      << "  OPENSYLAB_TLS_CERT and OPENSYLAB_TLS_KEY.\n";
            database->close();
            return 1;
        }

        // Set JWT secret from data directory if not already in env
        if (dataDirOpt) {
            const char* jwtEnv = std::getenv("ISISLAB_JWT_SECRET");
            if (!jwtEnv || !*jwtEnv) jwtEnv = std::getenv("OPENSYLAB_JWT_SECRET");
            if (!jwtEnv || !*jwtEnv) {
                const std::string jwtKeyPath = dataDirInfo.secretsPath +
#ifdef _WIN32
                    "\\";
#else
                    "/";
#endif
                const std::string jwtSecret = readSecretFile(jwtKeyPath + "jwt_secret.key");
                if (!jwtSecret.empty()) {
#ifdef _WIN32
                    _putenv_s("ISISLAB_JWT_SECRET", jwtSecret.c_str());
                    _putenv_s("OPENSYLAB_JWT_SECRET", jwtSecret.c_str());
                    _putenv_s("JWT_SECRET", jwtSecret.c_str());
#else
                    setenv("ISISLAB_JWT_SECRET", jwtSecret.c_str(), 0);
                    setenv("OPENSYLAB_JWT_SECRET", jwtSecret.c_str(), 0);
                    setenv("JWT_SECRET", jwtSecret.c_str(), 0);
#endif
                }
            }
        }

        std::cout << "API-Server wird auf Port " << config.apiPort
                  << " gestartet...\n"
                  << std::endl;
        opensylab::api::ApiServer server(database, config.apiPort);

        if (!config.tlsCert.empty() && !config.tlsKey.empty()) {
            if (!server.enableTls(config.tlsCert, config.tlsKey)) {
                std::cerr << "WARNUNG: TLS konnte nicht aktiviert werden. Starte ohne TLS.\n";
                if (config.forceHttps) {
                    std::cerr << "FEHLER: --force-https erfordert funktionierendes TLS.\n";
                    database->close();
                    return 1;
                }
            } else {
                std::cout << "TLS aktiviert.\n" << std::endl;
            }
        }

        if (!server.run()) {
            std::cerr << "FEHLER: API-Server konnte nicht gestartet werden.\n";
            database->close();
            return 1;
        }
    } else {
        try {
            auto cli = std::make_unique<opensylab::utils::CliInterface>(database);
            cli->run();
        } catch (const std::exception& e) {
            std::cerr << "FEHLER: Unerwarteter Fehler im CLI: " << e.what()
                      << std::endl;
            database->close();
            return 1;
        }
    }

    database->close();
    std::cout << "\nDatenbank geschlossen. OpenSylab wurde beendet.\n"
              << std::endl;

    #ifdef _WIN32
    WSACleanup();
#endif

    return 0;
}
