/**
 * @file test_runner.cpp
 * @brief Einfacher Test-Runner für OpenSylab (Version: siehe version.h)
 *
 * Dieser Test-Runner läuft alle Unit-Tests und gibt das Ergebnis aus.
 * Wir verwenden ein minimalistisches Test-Framework ohne externe
 * Abhängigkeiten.
 */

#include "version.h"
#include "test_macros.h"
#include <functional>
#include <iostream>
#include <string>
#include <vector>

// Test-Framework - sehr einfach
struct Test {
  std::string name;
  std::function<bool()> func;
};

static std::vector<Test> tests;

void registerTest(const std::string &name, std::function<bool()> func) {
  tests.push_back({name, func});
}

#define TEST(name)                                                             \
  bool test_##name();                                                          \
  namespace {                                                                  \
  struct TestRegistrar_##name {                                                \
    TestRegistrar_##name() { registerTest(#name, test_##name); }               \
  } testRegistrar_##name;                                                      \
  }                                                                            \
  bool test_##name()

// Externe Test-Funktionen (aus anderen Dateien)
extern void registerSampleTests();
extern void registerOrderTests();
extern void registerTestResultTests();
extern void registerDatabaseTests();
extern void registerApiTests();
extern void registerCsvImportTests();
extern void registerCsvResultImportTests();
extern void registerHl7Tests();
extern void registerFhirTests();
extern void registerStatisticsTests();
extern void registerUtilsTests();
extern void registerConfigTests();
extern void registerMigrationTests();
extern void registerAuditChainTests();
extern void registerReferenceEngineTests();
extern void registerClinicalInterpretationTests();
extern void registerDataDirectoryAndBackupTests();
extern void registerQualityControlAndAnalyzerTests();
extern void registerB2bManagementTests();

int main() {
#ifdef _WIN32
  _putenv("ISISLAB_JWT_SECRET=0123456789abcdef0123456789abcdef");
  _putenv("ISISLAB_AUDIT_HMAC_KEY=0123456789abcdef0123456789abcdef");
  _putenv("OPENSYLAB_JWT_SECRET=0123456789abcdef0123456789abcdef");
  _putenv("OPENSYLAB_AUDIT_HMAC_KEY=0123456789abcdef0123456789abcdef");
#else
  setenv("ISISLAB_JWT_SECRET", "0123456789abcdef0123456789abcdef", 0);
  setenv("ISISLAB_AUDIT_HMAC_KEY", "0123456789abcdef0123456789abcdef", 0);
  setenv("OPENSYLAB_JWT_SECRET", "0123456789abcdef0123456789abcdef", 0);
  setenv("OPENSYLAB_AUDIT_HMAC_KEY", "0123456789abcdef0123456789abcdef", 0);
#endif
  std::cout << "\n";
  std::cout
      << "╔═══════════════════════════════════════════════════════════╗\n";
  std::cout
      << "║            ISIS Lab v1.1.0 - Unit Test Suite             ║\n";
  std::cout
      << "╚═══════════════════════════════════════════════════════════╝\n";
  std::cout << "\n";

  // Tests registrieren
  registerSampleTests();
  registerOrderTests();
  registerTestResultTests();
  registerDatabaseTests();
  registerApiTests();
  registerCsvImportTests();
  registerCsvResultImportTests();
  registerHl7Tests();
  registerFhirTests();
  registerStatisticsTests();
  registerUtilsTests();
  registerConfigTests();
  registerMigrationTests();
  registerAuditChainTests();
  registerReferenceEngineTests();
  registerClinicalInterpretationTests();
  registerDataDirectoryAndBackupTests();
  registerQualityControlAndAnalyzerTests();
  registerB2bManagementTests();

  int passed = 0;
  int failed = 0;

  std::cout << "Running " << tests.size() << " tests...\n\n";

  for (const auto &test : tests) {
    std::cout << "TEST: " << test.name << "... ";
    std::cout.flush();

    bool result = test.func();

    if (result) {
      std::cout << "✓ PASSED\n";
      passed++;
    } else {
      std::cout << "✗ FAILED\n";
      failed++;
    }
  }

  std::cout << "\n";
  std::cout << "═══════════════════════════════════════════════════════════\n";
  std::cout << "Results:\n";
  std::cout << "  ✓ Passed: " << passed << "\n";
  std::cout << "  ✗ Failed: " << failed << "\n";
  std::cout << "  Total:   " << tests.size() << "\n";
  std::cout << "═══════════════════════════════════════════════════════════\n";
  std::cout << "\n";

  return (failed == 0) ? 0 : 1;
}
