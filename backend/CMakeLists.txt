cmake_minimum_required(VERSION 3.20)

project(SoundFieldLab LANGUAGES CXX)

include(CTest)

function(soundfield_configure_target target)
    set_target_properties(${target} PROPERTIES CXX_EXTENSIONS OFF)
    if(CMAKE_CXX_COMPILER_ID MATCHES "^(GNU|Clang|AppleClang)$")
        target_compile_options(${target} PRIVATE -Wall -Wextra -Wpedantic)
    endif()
endfunction()

add_library(soundfield_core STATIC src/domain/acoustics.cpp)
target_include_directories(soundfield_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_compile_features(soundfield_core PUBLIC cxx_std_20)
soundfield_configure_target(soundfield_core)

if(BUILD_TESTING)
    add_executable(soundfield_smoke_test tests/smoke_test.cpp)
    target_compile_features(soundfield_smoke_test PRIVATE cxx_std_20)
    soundfield_configure_target(soundfield_smoke_test)
    add_test(NAME backend_smoke COMMAND soundfield_smoke_test)

    add_executable(soundfield_acoustics_test tests/acoustics_test.cpp)
    target_link_libraries(soundfield_acoustics_test PRIVATE soundfield_core)
    soundfield_configure_target(soundfield_acoustics_test)
    add_test(NAME backend_acoustics COMMAND soundfield_acoustics_test)
endif()
