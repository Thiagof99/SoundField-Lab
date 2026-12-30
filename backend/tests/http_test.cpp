#include "http/routes.hpp"
#include "http/json.hpp"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <array>
#include <cmath>
#include <exception>
#include <iostream>
#include <stdexcept>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>

namespace {

using Json = nlohmann::json;
constexpr auto path = "/api/v1/coverage";
constexpr auto media_type = "application/json";

void require(bool condition, const std::string& explanation)
{
    if (!condition) {
        throw std::runtime_error(explanation);
    }
}

Json response_json(const httplib::Result& response, int status)
{
    if (!response) {
        throw std::runtime_error("HTTP client failed: " + httplib::to_string(response.error()));
    }
    require(response->status == status, "Expected HTTP " + std::to_string(status) +
            ", got " + std::to_string(response->status) + ": " + response->body.substr(0, 160));
    require(response->get_header_value("Content-Type") == media_type, "Expected JSON response");
    return Json::parse(response->body);
}

void check_error(const httplib::Result& response, int status, std::string_view code)
{
    const auto body = response_json(response, status);
    const auto& error = body.at("error");
    require(body.size() == 1 && error.size() == 2 && error.at("code") == code
            && !error.at("message").get<std::string>().empty(), "Wrong error structure: " + body.dump());
    require(body.dump().find("private detail") == std::string::npos, "Exception details leaked");
}

Json example()
{
    return {{"room", {{"widthM", 6}, {"depthM", 2}}}, {"columns", 3}, {"rows", 2},
            {"sources", {{{"id", "main"}, {"xM", 1}, {"yM", 0.5}, {"referenceLevelDb", 90}}}}};
}

void successful_requests(httplib::Client& client)
{
    require(response_json(client.Get("/api/v1/health"), 200) == Json{{"status", "ok"}},
            "Unexpected health response");

    soundfield::CoverageResult mixed;
    mixed.grid = {4, 1};
    mixed.values_db = {0., std::nullopt, -1234.56789012345, 1.23456789012345e-14};
    mixed.min_db = mixed.values_db[2];
    mixed.max_db = mixed.values_db[3];
    const auto values = Json::parse(soundfield::http::serialize_result(mixed)).at("valuesDb");
    require(values.size() == 4 && values[0] == 0 && values[1].is_null()
            && values[2].get<double>() == *mixed.min_db && values[3].get<double>() == *mixed.max_db,
            "Mixed JSON values lost precision");

    auto input = example();
    const auto output = response_json(client.Post(path, input.dump(), "Application/JSON; charset=utf-8"), 200);
    const auto& cells = output.at("valuesDb");
    constexpr std::array expected{90.0000, 83.9794, 77.9588, 90.0000, 83.0103, 77.6955};
    require(output.size() == 6 && output.at("columns") == 3 && output.at("rows") == 2
            && output.at("model") == "free-field-incoherent-v1"
            && cells.is_array() && cells.size() == expected.size(), "Wrong coverage schema");
    for (std::size_t i = 0; i < expected.size(); ++i) {
        require(std::abs(cells.at(i).get<double>() - expected[i]) < 1e-4,
                "Incorrect cell " + std::to_string(i));
    }
    require(output.at("minDb") == cells.at(5) && output.at("maxDb") == cells.at(0),
            "Incorrect extrema");

    input["sources"] = Json::array();
    const auto empty = response_json(client.Post(path, input.dump(), media_type), 200);
    require(empty.at("valuesDb") == Json::array({nullptr, nullptr, nullptr, nullptr, nullptr, nullptr})
            && empty.at("minDb").is_null() && empty.at("maxDb").is_null(), "Missing nulls");

    input = example();
    input["sources"][0]["referenceLevelDb"] = 0;
    const auto quiet = response_json(client.Post(path, input.dump(), media_type), 200);
    input["environment"]=Json::parse(R"({"mode":"direct","polygon":[],"boundaryLoss":5,"surfaces":[
        {"kind":"box","a":{"x":2,"y":0},"b":{"x":4,"y":1},"loss":8,"reflection":6,"reflect":false}]})");
    input["sources"][0]["beam"]=90;
    const auto field=response_json(client.Post(path,input.dump(),media_type),200);
    require(field.at("model")=="direct-v1" && field.at("valuesDb")[1].is_null(),"Masked direct field");
    input["environment"]["mode"]="reflections";
    require(response_json(client.Post(path,input.dump(),media_type),200).at("model")=="reflections-v1","Reflection mode");
    input["listener"]={{"x",1.5},{"y",1}};
    input["sourceIndex"]=0;
    const auto trace=response_json(client.Post("/api/v1/paths",input.dump(),media_type),200);
    require(trace.at("direct")==true && !trace.at("bounces").empty(),"Reflection trace");
    input["sourceIndex"]=-1;
    check_error(client.Post("/api/v1/paths",input.dump(),media_type),400,"INVALID_INPUT");
    input["sources"][0]["enabled"]=1;
    check_error(client.Post(path,input.dump(),media_type),400,"INVALID_INPUT");
    input["sources"][0]["enabled"]=true;
    input["environment"]["polygon"]=Json::array({nullptr});
    check_error(client.Post(path,input.dump(),media_type),400,"INVALID_INPUT");
    require(quiet.at("maxDb") == 0 && quiet.at("minDb") < 0, "Zero and negative values must survive");
}

void invalid_requests(httplib::Client& client)
{
    auto reject = [&](const std::string& body) {
        check_error(client.Post(path, body, media_type), 400, "INVALID_INPUT");
    };
    for (const auto* input : {"", "{", "null", "[]", "{}", "{\"room\":1}"}) {
        reject(input);
    }
    // Keep all other fields valid so only the numeric conversion can fail.
    for (const auto* number : {"1e400", "1e-400", "-1e-400"}) {
        auto body = example().dump();
        body.replace(body.find("0.5"), 3, number);
        reject(body);
    }
    reject(example().dump() + '\0' + "trailing");
    for (const Json& count : Json::array({-1, 0, 257, 2.5, 3.0, true, "3", nullptr,
                                         4294967297ULL, -4294967295LL, 18446744073709551615ULL})) {
        auto input = example();
        input["columns"] = count;
        reject(input.dump());
    }
    auto input = example();
    input["rows"] = 1.5;
    reject(input.dump());
    input = example();
    input["room"].erase("depthM");
    reject(input.dump());
    input = example();
    input["room"]["widthM"] = "6";
    reject(input.dump());
    input = example();
    input["sources"] = Json::object();
    reject(input.dump());
    input = example();
    const auto source = input.at("sources").at(0);
    input["sources"].push_back(source);
    reject(input.dump()); // Duplicate ID.
    input["sources"] = Json::array();
    for (int i = 0; i < 33; ++i) {
        auto next = source;
        next["id"] = std::to_string(i);
        input["sources"].push_back(next);
    }
    reject(input.dump());
    for (const auto* key : {"id", "xM", "yM", "referenceLevelDb"}) {
        input = example();
        input["sources"][0].erase(key);
        reject(input.dump());
        input["sources"][0][key] = false;
        reject(input.dump());
    }
    input = example();
    input["sources"][0]["xM"] = 7;
    reject(input.dump());
    input = example();
    input["sources"][0]["id"] = "stage \"1e-400\"";
    response_json(client.Post(path, input.dump(), media_type), 200);
}

void http_errors(httplib::Client& client)
{
    check_error(client.Post(path, "{}", "text/plain"), 415, "UNSUPPORTED_MEDIA_TYPE");
    check_error(client.Post(path, "{}", "application/jsonish"), 415, "UNSUPPORTED_MEDIA_TYPE");
    auto body = example().dump();
    body.resize(soundfield::http::max_body_bytes, ' ');
    response_json(client.Post(path, body, media_type), 200);
    body.push_back(' ');
    check_error(client.Post(path, body, media_type), 413, "PAYLOAD_TOO_LARGE");
    check_error(client.Get("/missing"), 404, "NOT_FOUND");
    check_error(client.Get("/test/failure"), 500, "INTERNAL_ERROR");
    response_json(client.Get("/api/v1/health"), 200);
}

void exercise_server()
{
    httplib::Server server;
    soundfield::http::configure_server(server);
    // This route only exists in the test process.
    server.Get("/test/failure", [](const httplib::Request&, httplib::Response&) {
        throw std::runtime_error("private detail");
    });
    const int port = server.bind_to_any_port(soundfield::http::loopback);
    require(port > 0, "Could not bind an ephemeral loopback port");

    // On success or exception the client dies first, then jthread requests
    // stop, closes the listening socket via the callback and joins the worker.
    std::jthread listener([&server](std::stop_token token) {
        std::stop_callback stop(token, [&server] { server.stop(); });
        server.listen_after_bind();
    });
    server.wait_until_ready();
    require(server.is_running(), "HTTP listener did not start");
    httplib::Client client(soundfield::http::loopback, port);
    client.set_connection_timeout(2, 0);
    client.set_read_timeout(5, 0);
    successful_requests(client);
    invalid_requests(client);
    http_errors(client);
}

} // namespace

int main()
{
    try {
        exercise_server();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
    return 0;
}
