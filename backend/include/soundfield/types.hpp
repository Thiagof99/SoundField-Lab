#ifndef SOUNDFIELD_TYPES_HPP
#define SOUNDFIELD_TYPES_HPP

#include <optional>
#include <string>
#include <vector>

namespace soundfield {

// Coordinates start at the top left of the room. X grows right, Y grows down.
struct Point {
    double x_m{};
    double y_m{};
};

// The request validator will require finite dimensions in (0, 1000] metres.
struct Room {
    double width_m{};
    double depth_m{};
};

struct Source {
    std::string id;
    Point position;
    double reference_level_db{}; // Hypothetical level at one metre.
};

// Keep signed counts until validation (1 to 256 per axis, at most 65,536 cells).
struct GridResolution {
    int columns{};
    int rows{};
};

struct CoverageRequest {
    Room room;
    GridResolution grid;
    std::vector<Source> sources;
};

struct CoverageResult {
    GridResolution grid;
    // Row-major, one entry per cell. Without sources, all entries and both
    // extrema are disengaged. Zero dB is a valid numeric estimate.
    std::vector<std::optional<double>> values_db;
    std::optional<double> min_db;
    std::optional<double> max_db;
};

} // namespace soundfield

#endif
