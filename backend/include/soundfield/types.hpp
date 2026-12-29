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

// Valid rooms have finite dimensions in (0, 1000] metres.
struct Room {
    double width_m{};
    double depth_m{};
};

enum class Mode { Free, Direct, Reflections };
enum class Kind { Wall, Box, Column };

struct Segment { Point a, b; };

struct Surface {
    Kind kind{};
    Segment extent{}; // Ends, opposite corners, or centre and a point on the rim.
    double loss_db{};
    double reflection_db{};
    bool reflect{};
};

struct Environment {
    Mode mode{Mode::Free};
    std::vector<Point> polygon{};
    std::vector<Surface> surfaces{};
    double boundary_loss_db{6};
};

struct Source {
    std::string id;
    Point position;
    double reference_level_db{}; // Hypothetical level at one metre.
    double azimuth{};
    double beam{360};
    double off_axis_db{24};
    bool enabled{true};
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
    Environment environment{};
};

struct CoverageResult {
    GridResolution grid;
    // Row-major, one entry per cell. Without sources, all entries and both
    // extrema are disengaged. Zero dB is a valid numeric estimate.
    std::vector<std::optional<double>> values_db;
    std::optional<double> min_db;
    std::optional<double> max_db;
    Mode mode{Mode::Free};
};

} // namespace soundfield

#endif
