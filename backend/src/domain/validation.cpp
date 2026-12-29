#include <soundfield/validation.hpp>

#include <cmath>

namespace soundfield {
namespace {

constexpr double max_dimension_m = 1000.0;
constexpr int max_axis_cells = 256;
constexpr int max_cells = 65'536;

bool valid_dimension(double metres)
{
    return std::isfinite(metres) && metres > 0.0 && metres <= max_dimension_m;
}

bool within_bounds(double value, double upper)
{
    return std::isfinite(value) && value >= 0.0 && value <= upper;
}

} // namespace

std::optional<ValidationError> validate_request(const CoverageRequest& request)
{
    const auto& [width_m, depth_m] = request.room;
    if (!valid_dimension(width_m) || !valid_dimension(depth_m)) {
        return ValidationError{ValidationCode::InvalidRoomDimensions, std::nullopt,
                               "Room dimensions must be finite, positive and at most 1000 m."};
    }

    const auto [columns, rows] = request.grid;
    // Short-circuit before division. Comparing by division avoids forming an
    // unchecked product even if the axis limits change independently.
    if (columns < 1 || rows < 1 || columns > max_axis_cells || rows > max_axis_cells
        || columns > max_cells / rows) {
        return ValidationError{ValidationCode::InvalidGridResolution, std::nullopt,
                               "Use 1 to 256 columns and rows with at most 65536 cells."};
    }

    const auto& sources = request.sources;
    if (sources.size() > max_sources) {
        return ValidationError{ValidationCode::TooManySources, std::nullopt,
                               "A request may contain at most 32 sources."};
    }

    for (std::size_t i = 0; i < sources.size(); ++i) {
        const Source& source = sources[i];
        if (source.id.empty()) {
            return ValidationError{ValidationCode::EmptySourceId, i,
                                   "Source IDs must be nonempty."};
        }
        if (!within_bounds(source.position.x_m, width_m)
            || !within_bounds(source.position.y_m, depth_m)) {
            return ValidationError{ValidationCode::SourceOutsideRoom, i,
                                   "Source coordinates must be finite and inside the room, including its edges."};
        }
        if (!within_bounds(source.reference_level_db, 120.0)) {
            return ValidationError{ValidationCode::InvalidReferenceLevel, i,
                                   "Reference levels must be finite and between 0 and 120 dB inclusive."};
        }
    }

    // At most 496 pairs. Scan by later index to identify the first repeat.
    for (std::size_t i = 1; i < sources.size(); ++i) {
        for (std::size_t earlier = 0; earlier < i; ++earlier) {
            if (sources[i].id == sources[earlier].id) {
                return ValidationError{ValidationCode::DuplicateSourceId, i,
                                       "Source IDs must be unique."};
            }
        }
    }
    return std::nullopt;
}

} // namespace soundfield
