#include "http/json.hpp"
#include "http/routes.hpp"

#include <httplib.h>
#include <soundfield/coverage.hpp>

#include <algorithm>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <stdexcept>
#include <thread>

namespace {
using namespace soundfield;
using Clock = std::chrono::steady_clock;

CoverageRequest hall(int columns, int rows, int count)
{
    CoverageRequest r{{20, 12}, {columns, rows}, {}};
    for (int i = 0; i < count; ++i) {
        r.sources.push_back({std::to_string(i), {5. + 10 * (i % 2), 2. + .5 * (i / 2)}, 90});
    }
    return r;
}

template<class Task>
void measure(std::string_view label, const CoverageRequest& r, Task task, int batch = 1)
{
    if (auto error = validate_request(r)) throw std::runtime_error(error->message);
    constexpr int warmup = 5, samples = 41;
    std::vector<double> times;
    times.reserve(samples);
    double checksum = 0;
    for (int i = -warmup; i < samples; ++i) {
        const auto start = Clock::now();
        for (int n = 0; n < batch; ++n) checksum += task();
        const std::chrono::duration<double, std::micro> elapsed = Clock::now() - start;
        if (i >= 0) times.push_back(elapsed.count() / batch);
    }
    std::sort(times.begin(), times.end());
    const auto& env = r.environment;
    const auto mode = env.mode == Mode::Free ? "free" :
                      env.mode == Mode::Direct ? "direct" : "reflections";
    std::cout << label << ',' << mode << ',' << r.grid.columns << ',' << r.grid.rows << ','
              << r.sources.size() << ',' << env.surfaces.size() << ',' << env.polygon.size()
              << ',' << samples << ',' << batch << ',' << std::fixed << std::setprecision(3)
              << times.front() << ',' << times[samples / 2] << ','
              << times[(95 * samples + 99) / 100 - 1] << ',' << times.back() << ',' << checksum << '\n';
}

void transport()
{
    const std::string body = R"({"room":{"widthM":20,"depthM":12},"columns":160,"rows":96,
        "sources":[{"id":"A","xM":5,"yM":2,"referenceLevelDb":90},
                   {"id":"B","xM":15,"yM":2,"referenceLevelDb":90}]})";
    const auto r = http::parse_request(body);
    const auto field = std::get<CoverageResult>(calculate_coverage(r));
    measure("parse", r, [&] { return http::parse_request(body).sources.size(); }, 100);
    measure("serialize", r, [&] { return http::serialize_result(field).size(); });

    httplib::Server server;
    http::configure_server(server);
    const int port = server.bind_to_any_port(http::loopback);
    if (port <= 0) throw std::runtime_error("Loopback port unavailable");
    std::jthread listener([&](std::stop_token token) {
        std::stop_callback stop(token, [&] { server.stop(); });
        server.listen_after_bind();
    });
    server.wait_until_ready();
    for (bool no_delay : {false, true}) {
        httplib::Client client(http::loopback, port);
        client.set_tcp_nodelay(no_delay);
        client.set_keep_alive(true);
        measure(no_delay ? "http_nodelay" : "http", r, [&] {
            const auto result = client.Post("/api/v1/coverage", body, "application/json");
            if (!result || result->status != 200) throw std::runtime_error("HTTP failed");
            return result->body.size();
        });
    }
}

void run(const char* dump)
{
    std::cout << "case,mode,columns,rows,sources,objects,vertices,samples,batch,"
                 "min_us,median_us,p95_us,max_us,checksum\n";
    const auto grid = [dump](const std::string& label, const CoverageRequest& r) {
        measure(label, r, [&] {
            const auto result = calculate_coverage(r);
            return std::get<CoverageResult>(result).min_db.value();
        }, r.grid.columns == 3 ? 1000 : 1);
        if (dump) {
            std::ofstream file;
            file.exceptions(std::ios::failbit | std::ios::badbit);
            file.open(std::filesystem::path(dump) / (label + ".json"));
            file << http::serialize_result(std::get<CoverageResult>(calculate_coverage(r)));
        }
    };
    grid("reference", {{6, 2}, {3, 2}, {{"main", {1, .5}, 90}}});
    grid("small", hall(80, 48, 2));
    grid("hall", hall(160, 96, 2));
    grid("dense", hall(256, 256, 1));
    for (int n : {8, 16, 32}) grid("sources" + std::to_string(n), hall(160, 96, n));
    auto r = hall(160, 96, 2);
    r.environment.mode = Mode::Direct;
    grid("direct", r);
    for (auto& source : r.sources) {
        source.beam = 60;
        source.azimuth = source.position.x_m < 10 ? 70 : 110;
    }
    grid("directional", r);
    r.environment.surfaces = {{Kind::Wall, {{11, 1}, {11, 5}}, 9, 8, true},
                              {Kind::Box, {{3, 5}, {6, 7}}, 9}};
    grid("objects", r);
    r.environment.polygon = {{0, 0}, {20, 0}, {20, 6}, {12, 6}, {12, 12}, {0, 12}};
    grid("concave", r);
    r.environment.mode = Mode::Reflections;
    grid("reflected", r);
    transport();
}
} // namespace

int main(int argc, char** argv)
{
    try {
        run(argc > 1 ? argv[1] : nullptr);
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
