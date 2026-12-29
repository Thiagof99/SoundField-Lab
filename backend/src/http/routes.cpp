#include "routes.hpp"
#include "json.hpp"

#include <soundfield/coverage.hpp>

#include <httplib.h>

#include <cctype>
#include <exception>
#include <iostream>
#include <string>
#include <string_view>
#include <variant>

namespace soundfield::http {
namespace {

constexpr auto coverage_path = "/api/v1/coverage";

bool is_json(std::string type)
{
    // Media types are case insensitive and can carry parameters such as charset.
    type = type.substr(0, type.find(';'));
    while (!type.empty() && (type.back() == ' ' || type.back() == '\t')) {
        type.pop_back();
    }
    for (char& c : type) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return type == "application/json";
}

void send_error(httplib::Response& response, int status,
                std::string_view code, std::string_view message)
{
    response.status = status;
    response.set_content(serialize_error(code, message), "application/json");
}

constexpr auto paths_path="/api/v1/paths";

void handle_paths(const httplib::Request& request, httplib::Response& response)
{
    try {
        Target target;
        auto input=parse_request(request.body,&target);
        // Only trace one receiver. No raster is allocated.
        if (auto error=validate_request(input)) throw InvalidInput(error->message);
        const auto trace=Propagation(input).trace(target.listener,static_cast<std::size_t>(target.source_index));
        response.set_content(serialize_trace(trace),"application/json");
    } catch (const InvalidInput& error) {
        send_error(response,400,"INVALID_INPUT",error.what());
    }
}

void handle_coverage(const httplib::Request& request, httplib::Response& response)
{
    try {
        const auto outcome = calculate_coverage(parse_request(request.body));
        if (const auto* error = std::get_if<ValidationError>(&outcome)) {
            send_error(response, 400, "INVALID_INPUT", error->message);
            return;
        }
        response.set_content(serialize_result(std::get<CoverageResult>(outcome)), "application/json");
    } catch (const InvalidInput& error) {
        send_error(response, 400, "INVALID_INPUT", error.what());
    }
}

} // namespace

void configure_server(httplib::Server& server)
{
    server.set_payload_max_length(max_body_bytes);
    server.set_pre_request_handler([](const httplib::Request& request, httplib::Response& response) {
        if (request.method == "POST" && (request.path == coverage_path || request.path==paths_path)
            && !is_json(request.get_header_value("Content-Type"))) {
            send_error(response, 415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type application/json.");
            return httplib::Server::HandlerResponse::Handled;
        }
        return httplib::Server::HandlerResponse::Unhandled;
    });

    server.Get("/api/v1/health", [](const httplib::Request&, httplib::Response& response) {
        response.set_content(R"({"status":"ok"})", "application/json");
    });
    server.Post(coverage_path, handle_coverage);
    server.Post(paths_path,handle_paths);

    server.set_exception_handler([](const httplib::Request&, httplib::Response& response,
                                    std::exception_ptr) {
        response.status = 500;
    });
    // cpp-httplib can reject a request before the route runs (e.g. payload limit).
    server.set_error_handler([](const httplib::Request&, httplib::Response& response) {
        if (response.status >= 500) {
            send_error(response, 500, "INTERNAL_ERROR", "Internal server error.");
        } else if (response.status == 413) {
            send_error(response, 413, "PAYLOAD_TOO_LARGE", "Request body exceeds 64 KiB.");
        } else if (response.status == 404) {
            send_error(response, 404, "NOT_FOUND", "Route not found.");
        } else if (response.body.empty()) {
            send_error(response, response.status, "INVALID_INPUT", "Invalid HTTP request.");
        }
    });
}

bool run_server(int port)
{
    httplib::Server server;
    configure_server(server);
    server.set_start_handler([port] {
        std::cout << "Listening on http://" << loopback << ':' << port << std::endl;
    });
    return server.listen(loopback, port);
}

} // namespace soundfield::http
