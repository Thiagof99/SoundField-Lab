#ifndef SOUNDFIELD_ACOUSTICS_HPP
#define SOUNDFIELD_ACOUSTICS_HPP

#include <soundfield/types.hpp>

#include <optional>
#include <span>

namespace soundfield {

// Estimated free-field levels in dB. Supply finite coordinates and reference
// levels with representable distances and, for nonempty collections, a finite
// positive sum of intensity ratios. These functions do no input validation.
// Room boundaries, source IDs, counts and allowed levels are application
// rules enforced by calculate_coverage before sampling the room.

// Distances below one metre use the one-metre reference level.
[[nodiscard]] double source_level_at(Point receiver, const Source& source);

// Independent sources add in linear intensity. No enabled sources yields no data.
// This free-field helper ignores direction. Propagation applies the optional pattern.
// The source storage only needs to stay valid for the duration of this call.
[[nodiscard]] std::optional<double> level_at(Point receiver, std::span<const Source> sources);

} // namespace soundfield

#endif
