#include <soundfield/acoustics.hpp>
#include <soundfield/coverage.hpp>

#include <array>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <limits>
#include <optional>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>

namespace {

using soundfield::calculate_coverage;
using soundfield::CoverageRequest;
using soundfield::CoverageResult;
using soundfield::ValidationCode;
using soundfield::ValidationError;

void require(bool condition, const std::string& message)
{
    if (!condition) {
        throw std::runtime_error(message);
    }
}

void check_db(std::string_view name, std::optional<double> actual, double expected,
              double tolerance = 1e-4)
{
    if (actual && std::isfinite(*actual) && std::abs(*actual - expected) <= tolerance) {
        return;
    }
    std::ostringstream message;
    message << std::setprecision(17) << name << " expected " << expected << " +/- " << tolerance
            << " dB, got ";
    if (actual) {
        message << *actual << " dB";
    } else {
        message << "no data";
    }
    throw std::runtime_error(message.str());
}

CoverageResult calculate_valid(const CoverageRequest& request)
{
    auto outcome = calculate_coverage(request);
    if (const auto* error = std::get_if<ValidationError>(&outcome)) {
        throw std::runtime_error("Unexpected validation error: " + error->message);
    }
    auto& result = std::get<CoverageResult>(outcome);
    require(result.grid.columns == request.grid.columns && result.grid.rows == request.grid.rows,
            "Grid resolution changed");
    const auto columns = static_cast<std::size_t>(request.grid.columns);
    const auto rows = static_cast<std::size_t>(request.grid.rows);
    require(result.values_db.size() == columns * rows, "Wrong number of cells");
    return std::move(result);
}

void reference_grid()
{
    CoverageRequest request{{6.0, 2.0}, {3, 2}, {{"speaker", {1.0, 0.5}, 90.0}}};
    const auto result = calculate_valid(request);
    constexpr std::array expected{90.0000, 83.9794, 77.9588, 90.0000, 83.0103, 77.6955};
    for (std::size_t i = 0; i < expected.size(); ++i) {
        check_db("row-major cell " + std::to_string(i), result.values_db[i], expected[i]);
    }
    check_db("reference minimum", result.min_db, 77.6955);
    check_db("reference maximum", result.max_db, 90.0000);

    const auto repeated = calculate_valid(request);
    require(result.values_db == repeated.values_db && result.min_db == repeated.min_db
            && result.max_db == repeated.max_db, "Identical requests produced different results");

    // Reflect the source across the room's vertical centreline.
    request.sources[0].position.x_m = 5.0;
    const auto reflected = calculate_valid(request);
    for (std::size_t row = 0; row < 2; ++row) {
        for (std::size_t col = 0; col < 3; ++col) {
            check_db("horizontal reflection", reflected.values_db[row * 3 + col],
                     result.values_db[row * 3 + (2 - col)].value(), 1e-10);
        }
    }
}

void empty_and_single_cell_grids()
{
    const auto empty = calculate_valid({{10, 6}, {2, 5}, {}});
    require(!empty.min_db && !empty.max_db, "Empty coverage has statistics");
    for (const auto& level : empty.values_db) {
        require(!level, "Empty coverage has a numeric sample");
    }

    // The only receiver is (3, 4), five metres from the source.
    const auto single = calculate_valid({{6, 8}, {1, 1}, {{"origin", {0, 0}, 90}}});
    check_db("centre of a single cell", single.values_db.front(), 76.0206);
    check_db("single minimum", single.min_db, 76.0206);
    check_db("single maximum", single.max_db, 76.0206);

    const auto zero = calculate_valid({{2, 2}, {1, 1}, {{"quiet", {1, 1}, 0}}});
    check_db("zero cell", zero.values_db.front(), 0.0);
    check_db("zero minimum", zero.min_db, 0.0);
    check_db("zero maximum", zero.max_db, 0.0);

    const auto negative = calculate_valid({{4, 4}, {1, 2}, {{"quiet", {0, 1}, 0}}});
    check_db("negative maximum", negative.max_db, -6.0206);
    check_db("negative minimum", negative.min_db, -9.0309);
    check_db("negative first cell", negative.values_db[0], -6.0206);
    check_db("negative second cell", negative.values_db[1], -9.0309);
}

void multiple_sources()
{
    // Unequal levels and distances put the maximum in the middle of this row.
    const auto mixed = calculate_valid({{6, 2}, {3, 1}, {{"a", {3, 1}, 90}, {"b", {5, 1}, 80}}});
    check_db("mixed left", mixed.values_db[0], 84.0866);
    check_db("mixed centre", mixed.values_db[1], 90.1072);
    check_db("mixed right", mixed.values_db[2], 85.4407);
    check_db("mixed minimum", mixed.min_db, 84.0866);
    check_db("interior maximum", mixed.max_db, 90.1072);

    CoverageRequest request{{12, 6}, {4, 3}, {{"z", {2.25, 1.5}, 86.5}}};
    const auto one = calculate_valid(request);
    request.sources.push_back({"a", {2.25, 1.5}, 86.5});
    const auto original = request;
    const auto two = calculate_valid(request);

    require(request.room.width_m == original.room.width_m && request.room.depth_m == original.room.depth_m
            && request.grid.columns == original.grid.columns && request.grid.rows == original.grid.rows
            && request.sources.size() == original.sources.size(), "Request dimensions or count changed");
    for (std::size_t i = 0; i < original.sources.size(); ++i) {
        const auto& before = original.sources[i];
        const auto& after = request.sources[i];
        require(before.id == after.id && before.position.x_m == after.position.x_m
                && before.position.y_m == after.position.y_m
                && before.reference_level_db == after.reference_level_db, "Source changed");
    }

    // Doubling independent equal contributions adds the same gain everywhere.
    constexpr double gain_db = 3.010299956639812;
    for (std::size_t i = 0; i < one.values_db.size(); ++i) {
        check_db("two sources", two.values_db[i], one.values_db[i].value() + gain_db, 1e-10);
    }
    check_db("two-source minimum", two.min_db, one.min_db.value() + gain_db, 1e-10);
    check_db("two-source maximum", two.max_db, one.max_db.value() + gain_db, 1e-10);
}

void largest_grid()
{
    // Every cell centre lies within one metre of all 32 sources.
    CoverageRequest request{{1, 1}, {256, 256}, {}};
    for (int i = 0; i < 32; ++i) {
        request.sources.push_back({std::to_string(i), {0.5, 0.5}, 120.0});
    }
    const auto result = calculate_valid(request);
    require(result.values_db.size() == 65'536, "Maximum grid size");
    for (const auto& level : result.values_db) {
        check_db("maximum grid", level, 135.0515);
    }
    check_db("constant minimum", result.min_db, 135.0515);
    check_db("constant maximum", result.max_db, 135.0515);
}

void large_varying_field()
{
    const CoverageRequest request{{768, 320}, {256, 160},
        {{"main", {91.5, 41}, 100}, {"delay", {580.5, 221}, 90}, {"fill", {355, 90}, 80}}};
    const auto result = calculate_valid(request);

    // Independent decimal reference: sample (3*c + 1.5, 2*r + 1) and sum
    // 10^10, 10^9 and 10^8 divided by their respective max(1, dx^2 + dy^2).
    // Take 10*log10 only after summing. Scan all 40960 ratios for the extrema.
    const auto& cells = result.values_db;
    require(cells.size() == 40'960, "Large rectangular grid size");
    check_db("top left", cells[0], 60.146410571978, 1e-9);
    check_db("end of row zero", cells[255], 45.376177375117, 1e-9);
    check_db("start of row one", cells[256], 60.216629664809, 1e-9);
    check_db("main source", cells[20 * 256 + 30], 100.000002204074, 1e-9);
    check_db("interior", cells[80 * 256 + 129], 51.411231280339, 1e-9);
    check_db("delay source", cells[110 * 256 + 193], 90.000166331205, 1e-9);
    check_db("bottom right", cells.back(), 46.215945328700, 1e-9);
    check_db("large field minimum", result.min_db, 45.376177375117, 1e-9);
    check_db("large field maximum", result.max_db, 100.000002204074, 1e-9);
}

void free_field_matches_point_model()
{
    CoverageRequest request{{1000, 1000}, {37, 19},
        {{"quiet", {0, 0}, 0}, {"loud", {500, 500}, 120},
         {"other", {953, 9}, 88.25}, {"disabled", {1000, 1000}, 120}}};
    request.sources.back().enabled = false;
    for (int pass = 0; pass < 2; ++pass) {
        const auto result = calculate_valid(request);
        for (int row = 0; row < 19; ++row) {
            for (int col = 0; col < 37; ++col) {
                const soundfield::Point p{(col + .5) * 1000 / 37, (row + .5) * 1000 / 19};
                check_db("free field vs dB reference", result.values_db[row * 37 + col],
                         soundfield::level_at(p, request.sources).value(), 1e-10);
            }
        }
        request.sources[1].enabled = false;
    }
}

void rejected_requests()
{
    constexpr int extreme = std::numeric_limits<int>::max();
    const auto invalid = calculate_coverage({{5, 5}, {extreme, extreme}, {}});
    require(std::holds_alternative<ValidationError>(invalid), "Oversized empty grid was accepted");
    const auto& grid_error = std::get<ValidationError>(invalid);
    require(grid_error.code == ValidationCode::InvalidGridResolution && !grid_error.source_index,
            "Incorrect error for invalid dimensions");

    const CoverageRequest request{{5, 5}, {1, 1}, {{"a", {0, 0}, 90}, {"a", {5, 5}, 80}}};
    const auto outcome = calculate_coverage(request);
    const auto* error = std::get_if<ValidationError>(&outcome);
    require(error && error->code == ValidationCode::DuplicateSourceId
            && error->source_index == 1 && !error->message.empty(), "Missing source error details");
}

} // namespace

int main()
{
    try {
        reference_grid();
        empty_and_single_cell_grids();
        multiple_sources();
        largest_grid();
        free_field_matches_point_model();
        large_varying_field();
        rejected_requests();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
    return 0;
}
