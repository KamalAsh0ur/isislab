# Tests für OpenSylab v0.7

# Sammle alle Test-Quellen
set(TEST_SOURCES
    unit/test_sample.cpp
    unit/test_order.cpp
    unit/test_testresult.cpp
    unit/test_database.cpp
    unit/test_api.cpp
    unit/test_csvimport.cpp
    unit/test_csvresultimport.cpp
    unit/test_hl7.cpp
    unit/test_fhir.cpp
    unit/test_statistics.cpp
    unit/test_utils.cpp
    unit/test_config.cpp
    unit/test_reference_engine.cpp
    unit/test_migrations.cpp
    unit/test_audit_chain.cpp
    unit/test_clinical_interpretations.cpp
    unit/test_data_directory_and_backup.cpp
    unit/test_quality_control_and_analyzers.cpp
    unit/test_b2b_management.cpp
    unit/test_runner.cpp
)

# Test-Executable erstellen
add_executable(isislab_tests ${TEST_SOURCES})

# Include-Verzeichnisse
target_include_directories(isislab_tests PRIVATE
    ${PROJECT_SOURCE_DIR}/include
    ${CMAKE_BINARY_DIR}/include
)

# Libraries verlinken
target_link_libraries(isislab_tests PRIVATE SQLite3::SQLite3 OpenSSL::SSL OpenSSL::Crypto jwt-cpp::jwt-cpp nlohmann_json::nlohmann_json spdlog::spdlog)

# Quellcode-Dateien die getestet werden sollen
target_sources(isislab_tests PRIVATE
    ${PROJECT_SOURCE_DIR}/src/core/AuditEntry.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Order.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Sample.cpp
    ${PROJECT_SOURCE_DIR}/src/core/TestResult.cpp
    ${PROJECT_SOURCE_DIR}/src/core/User.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Patient.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Visit.cpp
    ${PROJECT_SOURCE_DIR}/src/core/TestDefinition.cpp
    ${PROJECT_SOURCE_DIR}/src/core/TestProfile.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Invoice.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Payment.cpp
    ${PROJECT_SOURCE_DIR}/src/core/InventoryItem.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Report.cpp
    ${PROJECT_SOURCE_DIR}/src/core/ReferenceEngine.cpp
    ${PROJECT_SOURCE_DIR}/src/core/ClinicalInterpretation.cpp
    ${PROJECT_SOURCE_DIR}/src/core/ClinicalInterpretationVersion.cpp
    ${PROJECT_SOURCE_DIR}/src/core/InterpretationTemplate.cpp
    ${PROJECT_SOURCE_DIR}/src/core/LicenseManager.cpp
    ${PROJECT_SOURCE_DIR}/src/core/Expense.cpp
    ${PROJECT_SOURCE_DIR}/src/core/B2bClient.cpp
    ${PROJECT_SOURCE_DIR}/src/db/Database.cpp
    ${PROJECT_SOURCE_DIR}/src/api/ApiServer.cpp
    ${PROJECT_SOURCE_DIR}/src/api/TlsContext.cpp
    ${PROJECT_SOURCE_DIR}/src/auth/JwtAuth.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/BackupManager.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/Config.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/CsvImport.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/CsvResultImport.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/DataDirectoryManager.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/Hl7.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/Fhir.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/CliInterface.cpp
    ${PROJECT_SOURCE_DIR}/src/utils/Logger.cpp
)

if(WIN32)
    target_link_libraries(isislab_tests PRIVATE ws2_32 crypt32 bcrypt advapi32)
    target_compile_definitions(isislab_tests PRIVATE WIN32_LEAN_AND_MEAN)
endif()

# Ensure opensylab_tests compatibility alias is created on all platforms
add_custom_command(TARGET isislab_tests POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        $<TARGET_FILE:isislab_tests>
        $<TARGET_FILE_DIR:isislab_tests>/opensylab_tests$<TARGET_FILE_SUFFIX:isislab_tests>
    COMMENT "Generating opensylab_tests compatibility alias"
)

# Compatibility target for `cmake --build . --target opensylab_tests`
add_custom_target(opensylab_tests DEPENDS isislab_tests)

# Separate focused LicenseManager test executable
add_executable(test_license_manager unit/test_license_manager.cpp ${PROJECT_SOURCE_DIR}/src/core/LicenseManager.cpp)
target_include_directories(test_license_manager PRIVATE
    ${PROJECT_SOURCE_DIR}/include
    ${CMAKE_BINARY_DIR}/include
)
target_link_libraries(test_license_manager PRIVATE OpenSSL::SSL OpenSSL::Crypto nlohmann_json::nlohmann_json spdlog::spdlog)
if(WIN32)
    target_link_libraries(test_license_manager PRIVATE ws2_32 crypt32 bcrypt advapi32)
    target_compile_definitions(test_license_manager PRIVATE WIN32_LEAN_AND_MEAN)
endif()

# Test hinzufügen
add_test(NAME isislab_unit_tests COMMAND isislab_tests)
add_test(NAME opensylab_unit_tests COMMAND isislab_tests)
add_test(NAME license_manager_tests COMMAND test_license_manager)

message(STATUS "Test framework konfiguriert - Ausführen mit 'make test' oder 'ctest'")

