#include "json.hpp"

#include <soundfield/validation.hpp>

#include <nlohmann/json.hpp>

#include <charconv>
#include <optional>
#include <system_error>
#include <utility>

namespace soundfield::http {
namespace {

using Json = nlohmann::json;

// The DOM parser rejects overflow but can round a tiny nonzero number to
// zero. Check the original numeric tokens of *already valid JSON* with
// from_chars, which reports both underflow and overflow. Skip quoted text.
void check_number_ranges(std::string_view body)
{
    bool quoted = false;
    for (std::size_t i = 0; i < body.size(); ++i) {
        const char c = body[i];
        if (quoted && c == '\\') {
            ++i; // Skip an escaped character, including an escaped quote.
        } else if (c == '"') {
            quoted = !quoted;
        } else if (!quoted && (c == '-' || (c >= '0' && c <= '9'))) {
            double number{};
            const auto parsed = std::from_chars(body.data() + i, body.data() + body.size(), number);
            if (parsed.ec != std::errc{}) {
                throw InvalidInput("A number is outside the representable range.");
            }
            i = static_cast<std::size_t>(parsed.ptr - body.data()) - 1;
        }
    }
}

int grid_count(const Json& value)
{
    // Positive JSON integers may occupy the entire uint64_t range. Check
    // the original representation before converting to the domain's int.
    if (value.is_number_unsigned()) {
        const auto number = value.get<Json::number_unsigned_t>();
        if (std::in_range<int>(number)) {
            return static_cast<int>(number);
        }
    } else if (value.is_number_integer()) {
        const auto number = value.get<Json::number_integer_t>();
        if (std::in_range<int>(number)) {
            return static_cast<int>(number);
        }
    }
    throw InvalidInput("Columns and rows must be representable integers.");
}

double measurement(const Json& value)
{
    if (!value.is_number()) {
        throw InvalidInput("Dimensions, coordinates and levels must be finite numbers.");
    }
    return value.get<double>();
}

Json nullable(std::optional<double> value)
{
    return value ? Json(*value) : Json(nullptr);
}

} // namespace

CoverageRequest parse_request(std::string_view body)
{
    // A raw NUL can be interpreted as end-of-input by the JSON lexer.
    if (body.find('\0') != std::string_view::npos) {
        throw InvalidInput("Malformed JSON.");
    }
    try {
        const auto input = Json::parse(body);
        check_number_ranges(body);
        const auto& room = input.at("room");
        const auto& sources = input.at("sources");
        if (!sources.is_array()) {
            throw InvalidInput("Sources must be an array.");
        }
        if (sources.size() > max_sources) {
            throw InvalidInput("A request may contain at most 32 sources.");
        }

        CoverageRequest request;
        request.room = {measurement(room.at("widthM")), measurement(room.at("depthM"))};
        request.grid = {grid_count(input.at("columns")), grid_count(input.at("rows"))};
        request.sources.reserve(sources.size());
        for (const auto& source : sources) {
            request.sources.push_back({source.at("id").get<std::string>(),
                                       {measurement(source.at("xM")), measurement(source.at("yM"))},
                                       measurement(source.at("referenceLevelDb"))});
        }
        return request;
    } catch (const Json::parse_error&) {
        throw InvalidInput("Malformed JSON.");
    } catch (const Json::out_of_range&) {
        throw InvalidInput("A required field is missing or a number is out of range.");
    } catch (const Json::type_error&) {
        throw InvalidInput("A field has the wrong JSON type.");
    }
}

std::string serialize_result(const CoverageResult& result)
{
    Json::array_t values;
    values.reserve(result.values_db.size());
    for (const auto& level : result.values_db) {
        values.push_back(nullable(level));
    }

    Json output = {{"columns", result.grid.columns}, {"rows", result.grid.rows},
                   {"minDb", nullable(result.min_db)}, {"maxDb", nullable(result.max_db)},
                   {"model", "free-field-incoherent-v1"}};
    output["valuesDb"] = std::move(values);
    return output.dump();
}

std::string serialize_error(std::string_view code, std::string_view message)
{
    return Json{{"error", {{"code", code}, {"message", message}}}}.dump();
}

} // namespace soundfield::http
