#include <soundfield/acoustics.hpp>

#include <algorithm>
#include <cmath>

namespace soundfield {

double source_level_at(Point receiver, const Source& source)
{
    constexpr double reference_distance_m = 1.0;
    const double distance_m = std::hypot(receiver.x_m - source.position.x_m,
                                         receiver.y_m - source.position.y_m);
    const double effective_distance_m = std::max(distance_m, reference_distance_m);
    const double attenuation_db = 20.0 * std::log10(effective_distance_m / reference_distance_m);
    return source.reference_level_db - attenuation_db;
}

std::optional<double> level_at(Point receiver, std::span<const Source> sources)
{
    if (sources.empty()) {
        return std::nullopt;
    }

    double intensity_ratio_sum = 0.0;
    for (const Source& source : sources) {
        if (!source.enabled) continue;
        const double level_db = source_level_at(receiver, source);
        intensity_ratio_sum += std::pow(10.0, level_db / 10.0);
    }

    if (intensity_ratio_sum == 0) return std::nullopt;
    return 10.0 * std::log10(intensity_ratio_sum);
}

} // namespace soundfield
