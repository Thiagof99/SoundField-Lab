#include "http/routes.hpp"

#include <charconv>
#include <exception>
#include <iostream>
#include <string_view>

int main(int argc, char* argv[])
{
    int port = 8080;
    if (argc != 1) {
        if (argc != 3 || std::string_view(argv[1]) != "--port") {
            std::cerr << "Usage: soundfield_server [--port 1-65535]\n";
            return 2;
        }
        const std::string_view text = argv[2];
        const auto end = text.data() + text.size();
        const auto parsed = std::from_chars(text.data(), end, port);
        if (parsed.ec != std::errc{} || parsed.ptr != end || port < 1 || port > 65535) {
            std::cerr << "Port must be an integer from 1 to 65535.\n";
            return 2;
        }
    }

    try {
        if (soundfield::http::run_server(port)) {
            return 0;
        }
    } catch (const std::exception& error) {
        std::cerr << "Server startup failed: " << error.what() << '\n';
        return 1;
    }
    std::cerr << "Could not serve on " << soundfield::http::loopback << ':' << port << '\n';
    return 1;
}
