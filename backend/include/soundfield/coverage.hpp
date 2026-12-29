#ifndef SOUNDFIELD_COVERAGE_HPP
#define SOUNDFIELD_COVERAGE_HPP

#include <soundfield/types.hpp>
#include <soundfield/validation.hpp>

#include <variant>

namespace soundfield {

using CoverageOutcome = std::variant<CoverageResult, ValidationError>;

// Validate before allocating the grid. Sample cell centres in row-major order.
// No sources is a successful estimate with absent levels and extrema.
[[nodiscard]] CoverageOutcome calculate_coverage(const CoverageRequest& request);

} // namespace soundfield

#endif
