#include <soundfield/validation.hpp>

#include <cmath>
#include <cstddef>
#include <iostream>
#include <limits>
#include <optional>
#include <stdexcept>
#include <string>

namespace {

using soundfield::CoverageRequest;
using soundfield::validate_request;
using soundfield::ValidationCode;

CoverageRequest example()
{
    return {{6.0, 2.0}, {3, 2}, {{"left", {0.0, 0.0}, 0.0}, {"right", {6.0, 2.0}, 120.0}}};
}

void expect_valid(const std::string& name, const CoverageRequest& request)
{
    if (auto error = validate_request(request)) {
        throw std::runtime_error(name + " was rejected: " + error->message);
    }
}

void expect_error(const std::string& name, const CoverageRequest& request,
                  ValidationCode code, std::optional<std::size_t> index = std::nullopt)
{
    const auto error = validate_request(request);
    if (!error) {
        throw std::runtime_error(name + " was accepted");
    }
    if (error->code != code || error->source_index != index || error->message.empty()) {
        throw std::runtime_error(name + " returned the wrong code, index or message: " + error->message);
    }
}

void room_and_grid_limits()
{
    constexpr double infinity = std::numeric_limits<double>::infinity();
    const double tiny = std::nextafter(0.0, 1.0);
    expect_valid("smallest positive dimensions", {{tiny, tiny}, {1, 1}, {}});
    expect_valid("largest room and grid", {{1000.0, 1000.0}, {256, 256}, {}});

    for (double invalid : {-1.0, 0.0, std::nextafter(1000.0, infinity)}) {
        expect_error("width", {{invalid, 1.0}, {1, 1}, {}}, ValidationCode::InvalidRoomDimensions);
        expect_error("depth", {{1.0, invalid}, {1, 1}, {}}, ValidationCode::InvalidRoomDimensions);
    }
    for (int invalid : {std::numeric_limits<int>::min(), -1, 0, 257, std::numeric_limits<int>::max()}) {
        expect_error("columns", {{1, 1}, {invalid, 1}, {}}, ValidationCode::InvalidGridResolution);
        expect_error("rows", {{1, 1}, {1, invalid}, {}}, ValidationCode::InvalidGridResolution);
    }
    expect_error("over 65536 cells", {{1, 1}, {256, 257}, {}}, ValidationCode::InvalidGridResolution);
}

void source_limits()
{
    expect_valid("opposite corners and reference limits", example());
    const double below_zero = std::nextafter(0.0, -1.0);
    for (double x : {below_zero, std::nextafter(6.0, 7.0)}) {
        auto request = example();
        request.sources[1].position.x_m = x;
        expect_error("x outside room", request, ValidationCode::SourceOutsideRoom, 1);
    }
    for (double y : {below_zero, std::nextafter(2.0, 3.0)}) {
        auto request = example();
        request.sources[1].position.y_m = y;
        expect_error("y outside room", request, ValidationCode::SourceOutsideRoom, 1);
    }
    for (double db : {below_zero, std::nextafter(120.0, 121.0)}) {
        auto request = example();
        request.sources[1].reference_level_db = db;
        expect_error("reference level", request, ValidationCode::InvalidReferenceLevel, 1);
    }

    CoverageRequest request{{1, 1}, {1, 1}, {}};
    expect_valid("zero sources", request);
    for (int i = 0; i < 32; ++i) {
        request.sources.push_back({std::to_string(i), {0.5, 0.5}, 90.0});
    }
    expect_valid("32 colocated sources", request);
    request.sources.push_back({"extra", {0.5, 0.5}, 90.0});
    expect_error("33 sources", request, ValidationCode::TooManySources);
}

void nonfinite_inputs()
{
    constexpr double infinity = std::numeric_limits<double>::infinity();
    for (double value : {std::numeric_limits<double>::quiet_NaN(), infinity, -infinity}) {
        auto request = example();
        request.room.width_m = value;
        expect_error("nonfinite width", request, ValidationCode::InvalidRoomDimensions);
        request = example();
        request.room.depth_m = value;
        expect_error("nonfinite depth", request, ValidationCode::InvalidRoomDimensions);
        request = example();
        request.sources[0].position.x_m = value;
        expect_error("nonfinite x", request, ValidationCode::SourceOutsideRoom, 0);
        request = example();
        request.sources[0].position.y_m = value;
        expect_error("nonfinite y", request, ValidationCode::SourceOutsideRoom, 0);
        request = example();
        request.sources[0].reference_level_db = value;
        expect_error("nonfinite level", request, ValidationCode::InvalidReferenceLevel, 0);
    }
}

void first_error_order()
{
    // Repair one problem at a time. Each check exposes the next error.
    auto request = example();
    request.room.depth_m = 0;
    request.grid.rows = -1;
    request.sources.resize(33);
    request.sources[0] = {"", {-1, 0}, 121};
    request.sources[1].id.clear();
    expect_error("room first", request, ValidationCode::InvalidRoomDimensions);
    request.room.depth_m = 2;
    expect_error("grid before count", request, ValidationCode::InvalidGridResolution);
    request.grid.rows = 2;
    expect_error("count before source fields", request, ValidationCode::TooManySources);
    request.sources.resize(2);
    expect_error("empty ID before coordinates", request, ValidationCode::EmptySourceId, 0);
    request.sources[0].id = "A";
    expect_error("coordinates before level", request, ValidationCode::SourceOutsideRoom, 0);
    request.sources[0].position.x_m = 0;
    expect_error("first source before second", request, ValidationCode::InvalidReferenceLevel, 0);
    request.sources[0].reference_level_db = 90;
    expect_error("second source ID", request, ValidationCode::EmptySourceId, 1);
    request.sources[1].id = "B";
    request.sources.push_back(request.sources[1]);
    request.sources.push_back({"A", {0, 0}, -1});
    expect_error("fields before duplicates", request, ValidationCode::InvalidReferenceLevel, 3);
    request.sources[3].reference_level_db = 90;
    // A, B, B, A. The second B is the first repeat.
    expect_error("first duplicate", request, ValidationCode::DuplicateSourceId, 2);
    request.sources[2].id = "C";
    expect_error("nonadjacent duplicate", request, ValidationCode::DuplicateSourceId, 3);
}

} // namespace

int main()
{
    try {
        room_and_grid_limits();
        source_limits();
        nonfinite_inputs();
        first_error_order();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
    return 0;
}
