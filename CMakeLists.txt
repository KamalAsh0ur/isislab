cmake_minimum_required(VERSION 3.15)
set(CMAKE_POLICY_VERSION_MINIMUM 3.5 CACHE STRING "Minimum policy version for subprojects")

# Projektdefinition
project(isislab
    VERSION 1.1.0
    DESCRIPTION "ISIS Lab - Clinical Laboratory Information Management System"
    LANGUAGES CXX
)

cmake_policy(VERSION 3.5...3.30)

# Version-Header aus Template generieren (SSOT: VERSION in project() oben)
configure_file(
    "${CMAKE_SOURCE_DIR}/include/version.h.in"
    "${CMAKE_BINARY_DIR}/include/version.h"
    @ONLY
)

include_directories(${CMAKE_BINARY_DIR}/include)

# C++ Standard festlegen
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Build-Typ festlegen (falls nicht gesetzt)
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE "Debug" CACHE STRING "Build type" FORCE)
endif()

# Ausgabeverzeichnisse
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
set(CMAKE_LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)
set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)

# Include-Verzeichnisse
include_directories(${PROJECT_SOURCE_DIR}/include)

# Compiler-Optionen
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    add_compile_options(-Wall -Wextra -pedantic)
    if(CMAKE_BUILD_TYPE STREQUAL "Debug")
        add_compile_options(-g -O0)
    else()
        add_compile_options(-O3 -fstack-protector-strong)
        add_definitions(-D_FORTIFY_SOURCE=2)
        if(WIN32)
            add_link_options(-Wl,--dynamicbase -Wl,--nxcompat -Wl,--high-entropy-va)
        endif()
    endif()
elseif(MSVC)
    add_compile_options(/W4 /GS /guard:cf)
    if(CMAKE_BUILD_TYPE STREQUAL "Debug")
        add_compile_options(/Zi /Od)
    else()
        add_compile_options(/O2)
        add_link_options(/DYNAMICBASE /NXCOMPAT /HIGHENTROPYVA)
    endif()
endif()

# SQLite3 finden oder einbinden
find_package(SQLite3 REQUIRED)
if(SQLite3_FOUND)
    message(STATUS "Found SQLite3: ${SQLite3_INCLUDE_DIRS}")
    include_directories(${SQLite3_INCLUDE_DIRS})
else()
    message(FATAL_ERROR "SQLite3 not found. Please install libsqlite3-dev")
endif()

# OpenSSL finden (für TLS/HTTPS Support)
find_package(OpenSSL REQUIRED)
if(OpenSSL_FOUND)
    message(STATUS "Found OpenSSL: ${OPENSSL_VERSION}")
    message(STATUS "OpenSSL Include: ${OPENSSL_INCLUDE_DIR}")
    message(STATUS "OpenSSL Libraries: ${OPENSSL_LIBRARIES}")
    include_directories(${OPENSSL_INCLUDE_DIR})
else()
    message(FATAL_ERROR "OpenSSL not found. Please install libssl-dev")
endif()

# JWT-CPP (für JWT Token Authentication)
include(FetchContent)
FetchContent_Declare(
    jwt-cpp
    GIT_REPOSITORY https://github.com/Thalhammer/jwt-cpp.git
    GIT_TAG        v0.7.0
)
set(JWT_BUILD_EXAMPLES OFF CACHE BOOL "")
set(JWT_BUILD_TESTS OFF CACHE BOOL "")
FetchContent_MakeAvailable(jwt-cpp)
message(STATUS "JWT-CPP: Fetched successfully")

FetchContent_Declare(
    nlohmann_json
    GIT_REPOSITORY https://github.com/nlohmann/json.git
    GIT_TAG        v3.11.3
    GIT_SHALLOW    TRUE
)
FetchContent_MakeAvailable(nlohmann_json)
message(STATUS "nlohmann/json: Fetched successfully")

FetchContent_Declare(
    spdlog
    GIT_REPOSITORY https://github.com/gabime/spdlog.git
    GIT_TAG        v1.14.1
    GIT_SHALLOW    TRUE
)
FetchContent_MakeAvailable(spdlog)
message(STATUS "spdlog: Fetched successfully")

# Quellcode-Dateien sammeln
set(CORE_SOURCES
    src/core/AuditEntry.cpp
    src/core/Order.cpp
    src/core/Sample.cpp
    src/core/TestResult.cpp
    src/core/User.cpp
    src/core/Patient.cpp
    src/core/Visit.cpp
    src/core/TestDefinition.cpp
    src/core/TestProfile.cpp
    src/core/Invoice.cpp
    src/core/Payment.cpp
    src/core/InventoryItem.cpp
    src/core/Report.cpp
    src/core/QcEngine.cpp
    src/core/ReferenceEngine.cpp
    src/core/ClinicalInterpretation.cpp
    src/core/ClinicalInterpretationVersion.cpp
    src/core/InterpretationTemplate.cpp
    src/core/LicenseManager.cpp
    src/core/Expense.cpp
    src/core/B2bClient.cpp
)

set(DB_SOURCES
    src/db/Database.cpp
    src/db/PostgreSQLDatabase.cpp
)

set(UTILS_SOURCES
    src/utils/BackupManager.cpp
    src/utils/Config.cpp
    src/utils/CsvImport.cpp
    src/utils/CsvResultImport.cpp
    src/utils/DataDirectoryManager.cpp
    src/utils/Hl7.cpp
    src/utils/Fhir.cpp
    src/utils/CliInterface.cpp
    src/utils/Logger.cpp
)

set(API_SOURCES
    src/api/ApiServer.cpp
    src/api/TlsContext.cpp
)

set(AUTH_SOURCES
    src/auth/JwtAuth.cpp
)

set(ALL_SOURCES
    ${CORE_SOURCES}
    ${DB_SOURCES}
    ${UTILS_SOURCES}
    ${API_SOURCES}
    ${AUTH_SOURCES}
    src/main.cpp
)

if(WIN32)
    list(APPEND ALL_SOURCES ${CMAKE_SOURCE_DIR}/packaging/isislab.rc)
endif()

# Executable erstellen
add_executable(${PROJECT_NAME} ${ALL_SOURCES})

# Libraries verlinken
target_link_libraries(${PROJECT_NAME} PRIVATE
    SQLite3::SQLite3
    OpenSSL::SSL
    OpenSSL::Crypto
    jwt-cpp::jwt-cpp
    nlohmann_json::nlohmann_json
    spdlog::spdlog
)

if(WIN32)
    target_link_libraries(${PROJECT_NAME} PRIVATE ws2_32 crypt32 bcrypt advapi32)
    add_compile_definitions(WIN32_LEAN_AND_MEAN)
endif()

# Ensure OpenSylab compatibility alias is created alongside isislab executable on all platforms
add_custom_command(TARGET ${PROJECT_NAME} POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        $<TARGET_FILE:${PROJECT_NAME}>
        $<TARGET_FILE_DIR:${PROJECT_NAME}>/OpenSylab$<TARGET_FILE_SUFFIX:${PROJECT_NAME}>
    COMMENT "Generating OpenSylab compatibility alias"
)
if(WIN32)
    install(FILES $<TARGET_FILE_DIR:${PROJECT_NAME}>/OpenSylab.exe DESTINATION bin OPTIONAL)
else()
    install(FILES $<TARGET_FILE_DIR:${PROJECT_NAME}>/OpenSylab DESTINATION bin OPTIONAL)
endif()

# Compatibility alias for build targets
add_custom_target(OpenSylab DEPENDS isislab)

# Standalone ISIS Lab Key Generator Tool (@keygen)
add_executable(keygen tools/keygen.cpp)
target_include_directories(keygen PRIVATE ${CMAKE_SOURCE_DIR}/include)
target_link_libraries(keygen PRIVATE
    OpenSSL::Crypto
    nlohmann_json::nlohmann_json
)
if(WIN32)
    target_link_libraries(keygen PRIVATE ws2_32 crypt32 bcrypt advapi32)
    target_compile_definitions(keygen PRIVATE WIN32_LEAN_AND_MEAN)
endif()

# Installation
install(TARGETS ${PROJECT_NAME} keygen DESTINATION bin)
install(DIRECTORY config/ DESTINATION share/${PROJECT_NAME}/config)
install(DIRECTORY docs/ DESTINATION share/${PROJECT_NAME}/docs)

# Testing aktivieren
enable_testing()
add_subdirectory(test)

# Informationen ausgeben
message(STATUS "")
message(STATUS "OpenSylab ${PROJECT_VERSION} - Configuration Summary")
message(STATUS "================================================")
message(STATUS "Build type: ${CMAKE_BUILD_TYPE}")
message(STATUS "C++ Standard: ${CMAKE_CXX_STANDARD}")
message(STATUS "Install prefix: ${CMAKE_INSTALL_PREFIX}")
message(STATUS "SQLite3: ${SQLite3_LIBRARIES}")
message(STATUS "OpenSSL: ${OPENSSL_VERSION}")
message(STATUS "")
