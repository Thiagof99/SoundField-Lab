#ifndef SOUNDFIELD_VALIDATION_HPP
#define SOUNDFIELD_VALIDATION_HPP

#include <soundfield/types.hpp>

#include <cstddef>
#include <optional>
#include <string>

namespace soundfield {

// Also bound transport-to-domain copies before allocating a source vector.
inline constexpr std::size_t max_sources = 32;

enum class ValidationCode {
    InvalidRoomDimensions,
    InvalidGridResolution,
    TooManySources,
    EmptySourceId,
    SourceOutsideRoom,
    InvalidReferenceLevel,
    InvalidGeometry, InvalidDirection, ExcessiveWork,
    DuplicateSourceId
};

struct ValidationError {
    ValidationCode code;
    std::optional<std::size_t> source_index; // Zero-based, absent for request-wide errors.
    std::string message;
};

// Return the first error, or nullopt on success. Check room, grid, source
// count, then each source in input order (ID, position, level). Check for
// duplicate IDs last and report the first repeated occurrence.
[[nodiscard]] std::optional<ValidationError> validate_request(const CoverageRequest& request);

} // namespace soundfield

#endif
