# Both upstream releases publish self-contained headers. CMake reuses a
# matching file locally and rejects downloads whose SHA-256 differs.
function(soundfield_header target relative_path url sha256)
    set(root "${CMAKE_CURRENT_BINARY_DIR}/_deps/${target}")
    get_filename_component(directory "${root}/${relative_path}" DIRECTORY)
    file(MAKE_DIRECTORY "${directory}")
    file(DOWNLOAD "${url}" "${root}/${relative_path}"
        EXPECTED_HASH "SHA256=${sha256}" TLS_VERIFY ON TIMEOUT 60)
    add_library(${target} INTERFACE)
    target_include_directories(${target} SYSTEM INTERFACE "${root}")
endfunction()

soundfield_header(cpp_httplib httplib.h
    "https://raw.githubusercontent.com/yhirose/cpp-httplib/v0.73.0/httplib.h"
    e319edbd4013038d77ed4ed682f82f9c143a656da5cd06cd7546495da76a6363)
find_package(Threads REQUIRED)
target_link_libraries(cpp_httplib INTERFACE Threads::Threads)
target_compile_definitions(cpp_httplib INTERFACE
    CPPHTTPLIB_THREAD_POOL_COUNT=4 CPPHTTPLIB_THREAD_POOL_MAX_COUNT=4)

soundfield_header(nlohmann_json nlohmann/json.hpp
    "https://raw.githubusercontent.com/nlohmann/json/v3.12.0/single_include/nlohmann/json.hpp"
    aaf127c04cb31c406e5b04a63f1ae89369fccde6d8fa7cdda1ed4f32dfc5de63)
