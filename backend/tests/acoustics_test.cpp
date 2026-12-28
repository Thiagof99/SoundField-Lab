#include <soundfield/acoustics.hpp>

#include <algorithm>
#include <array>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace {

using soundfield::level_at;
using soundfield::Point;
using soundfield::Source;
using soundfield::source_level_at;

// Reference examples are rounded to four decimal places. Comparisons between
// equivalent calculations can use a much smaller absolute margin.
constexpr double reference_tolerance_db = 1e-4;
constexpr double property_tolerance_db = 1e-10;

bool check_db(std::string_view name, std::optional<double> actual, double expected,
              double tolerance = reference_tolerance_db)
{
    if (actual && std::isfinite(*actual) && std::abs(*actual - expected) <= tolerance) {
        return true;
    }

    std::cerr << std::setprecision(17) << name << ": expected " << expected
              << " +/- " << tolerance << " dB, got ";
    if (actual) {
        std::cerr << *actual << " dB\n";
    } else {
        std::cerr << "no data\n";
    }
    return false;
}

bool single_source_examples()
{
    const Source source{"speaker", {1.0, 1.0}, 90.0};
    struct Example {
        std::string_view name;
        Point receiver;
        double expected_db;
    };
    constexpr Example examples[]{
        {"colocated", {1.0, 1.0}, 90.0},
        {"inside one metre", {1.0, 1.5}, 90.0},
        {"one metre", {2.0, 1.0}, 90.0},
        {"two metres", {3.0, 1.0}, 83.9794},
        {"two and a half metres", {3.5, 1.0}, 82.0412},
        {"ten metres", {1.0, 11.0}, 70.0},
        {"3-4-5 diagonal", {4.0, 5.0}, 76.0206},
    };

    bool passed = true;
    for (const auto& example : examples) {
        const double actual = source_level_at(example.receiver, source);
        if (!check_db(example.name, actual, example.expected_db)) {
            passed = false;
        }
    }
    return passed;
}

bool source_collection_examples()
{
    const Point receiver{1.0, 0.0};
    if (level_at(receiver, {}).has_value()) {
        std::cerr << "empty collection: expected no data\n";
        return false;
    }

    const std::array quiet{Source{"quiet", {0.0, 0.0}, 0.0}};
    const std::array equal{Source{"left", {0.0, 0.0}, 90.0},
                           Source{"right", {2.0, 0.0}, 90.0}};
    const std::array unequal{equal[0], Source{"right", {2.0, 0.0}, 80.0}};
    const std::array mixed_distances{equal[0], Source{"far", {3.0, 0.0}, 90.0}};

    std::vector<Source> maximum;
    for (int i = 0; i < 32; ++i) {
        maximum.push_back({std::to_string(i), receiver, 120.0});
    }

    return check_db("zero dB", level_at(receiver, quiet), 0.0)
        && check_db("negative dB", level_at({10.0, 0.0}, quiet), -20.0)
        && check_db("two equal levels", level_at(receiver, equal), 93.0103)
        && check_db("two different levels", level_at(receiver, unequal), 90.4139)
        && check_db("one and two metres", level_at(receiver, mixed_distances), 90.9691)
        && check_db("32 colocated sources", level_at(receiver, maximum), 135.0515);
}

bool acoustic_properties()
{
    const Source source{"centre", {10.0, 10.0}, 87.5};
    const double near_db = source_level_at({13.0, 14.0}, source);
    const double far_db = source_level_at({16.0, 18.0}, source);

    const Point receiver{8.0, 7.0};
    std::array sources{source, Source{"second", {1.0, 3.0}, 79.0},
                       Source{"third", {6.0, 8.0}, 92.0}};
    const auto forward_db = level_at(receiver, sources);
    if (!forward_db) {
        std::cerr << "nonempty collection: expected a level\n";
        return false;
    }
    std::ranges::reverse(sources);

    return check_db("equal distances", source_level_at({6.0, 7.0}, source),
                    near_db, property_tolerance_db)
        && check_db("doubling distance", near_db - far_db, 6.020599913279624,
                    property_tolerance_db)
        && check_db("reversing source order", level_at(receiver, sources),
                    *forward_db, property_tolerance_db);
}

} // namespace

int main()
{
    const bool single = single_source_examples();
    const bool multiple = source_collection_examples();
    const bool properties = acoustic_properties();
    return single && multiple && properties ? 0 : 1;
}
