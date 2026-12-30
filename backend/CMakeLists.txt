cmake_minimum_required(VERSION 3.20)

project(SoundFieldLab LANGUAGES CXX)

include(CTest)
option(SOUNDFIELD_BUILD_SERVER "Build the loopback HTTP API" ON)

function(soundfield_configure_target target)
    set_target_properties(${target} PROPERTIES CXX_EXTENSIONS OFF)
    if(CMAKE_CXX_COMPILER_ID MATCHES "^(GNU|Clang|AppleClang)$")
        target_compile_options(${target} PRIVATE -Wall -Wextra -Wpedantic)
    endif()
endfunction()

add_library(soundfield_core STATIC
    src/domain/acoustics.cpp
    src/domain/geometry.cpp
    src/domain/propagation.cpp
    src/domain/validation.cpp
    src/domain/coverage.cpp
)
target_include_directories(soundfield_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_compile_features(soundfield_core PUBLIC cxx_std_20)
soundfield_configure_target(soundfield_core)

if(SOUNDFIELD_BUILD_SERVER)
    include(cmake/HttpDependencies.cmake)
    add_library(soundfield_http STATIC src/http/routes.cpp src/http/json.cpp)
    target_include_directories(soundfield_http PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/src)
    target_link_libraries(soundfield_http PRIVATE soundfield_core nlohmann_json PUBLIC cpp_httplib)
    target_compile_features(soundfield_http PUBLIC cxx_std_20)
    soundfield_configure_target(soundfield_http)

    add_executable(soundfield_server src/main.cpp)
    target_link_libraries(soundfield_server PRIVATE soundfield_http)
    soundfield_configure_target(soundfield_server)
endif()

if(BUILD_TESTING)
    add_executable(soundfield_smoke_test tests/smoke_test.cpp)
    target_compile_features(soundfield_smoke_test PRIVATE cxx_std_20)
    soundfield_configure_target(soundfield_smoke_test)
    add_test(NAME backend_smoke COMMAND soundfield_smoke_test)

    foreach(component IN ITEMS acoustics validation coverage environment)
        set(test_target soundfield_${component}_test)
        add_executable(${test_target} tests/${component}_test.cpp)
        target_link_libraries(${test_target} PRIVATE soundfield_core)
        soundfield_configure_target(${test_target})
        add_test(NAME backend_${component} COMMAND ${test_target})
    endforeach()

    if(SOUNDFIELD_BUILD_SERVER)
        add_executable(soundfield_http_test tests/http_test.cpp)
        target_link_libraries(soundfield_http_test PRIVATE soundfield_http soundfield_core nlohmann_json)
        soundfield_configure_target(soundfield_http_test)
        add_test(NAME backend_http COMMAND soundfield_http_test)
        set_tests_properties(backend_http PROPERTIES TIMEOUT 30)
    endif()
endif()

option(SOUNDFIELD_BUILD_BENCHMARKS "Build the standalone engine and transport benchmark" OFF)
if(SOUNDFIELD_BUILD_BENCHMARKS)
    if(NOT SOUNDFIELD_BUILD_SERVER)
        message(FATAL_ERROR "Benchmarks include HTTP and require SOUNDFIELD_BUILD_SERVER=ON")
    endif()
    add_executable(soundfield_benchmark benchmarks/benchmark.cpp)
    target_link_libraries(soundfield_benchmark PRIVATE soundfield_core soundfield_http)
    soundfield_configure_target(soundfield_benchmark)
endif()
