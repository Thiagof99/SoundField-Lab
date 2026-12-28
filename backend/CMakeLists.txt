cmake_minimum_required(VERSION 3.20)

project(SoundFieldLab LANGUAGES CXX)

enable_testing()

add_executable(soundfield_smoke_test
    tests/smoke_test.cpp
)

target_compile_features(soundfield_smoke_test PRIVATE cxx_std_20)

set_target_properties(soundfield_smoke_test PROPERTIES
    CXX_EXTENSIONS OFF
)

target_compile_options(soundfield_smoke_test PRIVATE
    -Wall -Wextra -Wpedantic
)

add_test(
    NAME backend_smoke
    COMMAND soundfield_smoke_test
)
