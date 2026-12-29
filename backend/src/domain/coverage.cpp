#include <soundfield/coverage.hpp>

#include <soundfield/acoustics.hpp>

#include <soundfield/propagation.hpp>
#include <cstddef>
#include <utility>

namespace soundfield {

CoverageOutcome calculate_coverage(const CoverageRequest& request)
{
    if (auto error = validate_request(request)) {
        return std::move(*error);
    }

    const auto [columns, rows] = request.grid;
    const auto cell_count = static_cast<std::size_t>(columns) * static_cast<std::size_t>(rows);
    CoverageResult result;
    result.grid = request.grid;
    result.mode = request.environment.mode;
    const Propagation field(request);
    if (request.sources.empty()) {
        result.values_db.resize(cell_count); // Default-constructed optionals are empty.
        return result;
    }

    result.values_db.reserve(cell_count);
    for (int row = 0; row < rows; ++row) {
        const double y_m = (row + 0.5) * request.room.depth_m / rows;
        for (int column = 0; column < columns; ++column) {
            const double x_m = (column + 0.5) * request.room.width_m / columns;
            const auto level = field.estimate({x_m,y_m});
            result.values_db.push_back(level);

            if (level) {
                if (!result.min_db || *level < *result.min_db) {
                    result.min_db = level;
                }
                if (!result.max_db || *level > *result.max_db) {
                    result.max_db = level;
                }
            }
        }
    }
    return result;
}

} // namespace soundfield
