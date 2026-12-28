#ifndef SOUNDFIELD_ACOUSTICS_HPP
#define SOUNDFIELD_ACOUSTICS_HPP

#include <soundfield/types.hpp>

#include <optional>
#include <span>

namespace soundfield {

// Estimated free-field levels in dB. These functions assume valid inputs.
// Callers must supply finite receiver and source coordinates inside the same
// room (edges included) and finite reference levels in [0, 120] dB.
// The future request validator will also enforce the room bounds, at most
// 32 sources and unique, nonempty IDs. The calculation ignores IDs.

// Distances below one metre use the one-metre reference level.
[[nodiscard]] double source_level_at(Point receiver, const Source& source);

// Independent sources add in linear intensity. An empty span yields no data.
// The source storage only needs to stay valid for the duration of this call.
[[nodiscard]] std::optional<double> level_at(Point receiver, std::span<const Source> sources);

} // namespace soundfield

#endif
