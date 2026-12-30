#include "json.hpp"

#include <soundfield/validation.hpp>

#include <nlohmann/json.hpp>

#include <array>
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

Point point(const Json& v)
{
    return {measurement(v.at("x")),measurement(v.at("y"))};
}

Environment environment(const Json& value)
{
    Environment env;
    const auto mode=value.at("mode").get<std::string>();
    if (mode=="direct") env.mode=Mode::Direct;
    else if (mode=="reflections") env.mode=Mode::Reflections;
    else if (mode!="free") throw InvalidInput("Unknown simulation mode.");
    const auto& polygon=value.at("polygon");
    const auto& objects=value.at("surfaces");
    if (!polygon.is_array() || polygon.size()>32 || !objects.is_array() || objects.size()>24)
        throw InvalidInput("Use arrays of at most 32 room vertices and 24 surfaces.");
    for (const auto& v:polygon) env.polygon.push_back(point(v));
    env.boundary_loss_db=measurement(value.at("boundaryLoss"));
    for (const auto& o:objects) {
        const auto type=o.at("kind").get<std::string>();
        Kind kind{};
        if (type=="box") kind=Kind::Box;
        else if (type=="column") kind=Kind::Column;
        else if (type!="wall") throw InvalidInput("Unknown object kind.");
        env.surfaces.push_back({kind,{point(o.at("a")),point(o.at("b"))},
            measurement(o.at("loss")),measurement(o.at("reflection")),o.at("reflect").get<bool>()});
    }
    return env;
}

Json nullable(std::optional<double> value)
{
    return value ? Json(*value) : Json(nullptr);
}

} // namespace

CoverageRequest parse_request(std::string_view body, Target* target)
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
        if (input.contains("environment")) request.environment=environment(input.at("environment"));
        request.sources.reserve(sources.size());
        for (const auto& source : sources) {
            request.sources.push_back({source.at("id").get<std::string>(),
                                       {measurement(source.at("xM")), measurement(source.at("yM"))},
                                       measurement(source.at("referenceLevelDb"))});
            auto& s=request.sources.back();
            if (source.contains("azimuth")) s.azimuth=measurement(source.at("azimuth"));
            if (source.contains("beam")) s.beam=measurement(source.at("beam"));
            if (source.contains("offAxis")) s.off_axis_db=measurement(source.at("offAxis"));
            if (source.contains("enabled")) s.enabled=source.at("enabled").get<bool>();
        }
        if (target) {
            target->listener=point(input.at("listener"));
            target->source_index=grid_count(input.at("sourceIndex"));
            const auto [x,y]=target->listener;
            if (x<0 || y<0 || x>request.room.width_m || y>request.room.depth_m
                || target->source_index<0 || static_cast<std::size_t>(target->source_index)>=sources.size())
                throw InvalidInput("Check the listener and source index.");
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
    Json output = {{"columns", result.grid.columns}, {"rows", result.grid.rows},
                   {"minDb", nullable(result.min_db)}, {"maxDb", nullable(result.max_db)},
                   {"model", result.mode==Mode::Direct ? "direct-v1" :
                             result.mode==Mode::Reflections ? "reflections-v1" : "free-field-incoherent-v1"}};
    // Only the dense numeric array skips the JSON tree. to_chars emits
    // locale-independent, round-trippable numbers for finite domain values.
    std::string body = output.dump();
    body.pop_back(); // Continue the nonempty object before its closing brace.
    body.reserve(body.size() + 16 + 20 * result.values_db.size());
    body += R"(,"valuesDb":[)";
    std::array<char, 32> digits;
    bool first = true;
    for (const auto level : result.values_db) {
        if (!first) body += ',';
        first = false;
        if (!level) {
            body += "null";
            continue;
        }
        const auto [end, error] = std::to_chars(digits.data(), digits.data() + digits.size(),
                                                *level, std::chars_format::general);
        if (error != std::errc{}) throw std::system_error(std::make_error_code(error));
        body.append(digits.data(), end);
    }
    body += "]}";
    return body;
}

std::string serialize_trace(const Trace& trace)
{
    Json points=Json::array();
    for (const auto p:trace.bounces) points.push_back({{"x",p.x_m},{"y",p.y_m}});
    return Json{{"direct",trace.direct},{"bounces",std::move(points)}}.dump();
}

std::string serialize_error(std::string_view code, std::string_view message)
{
    return Json{{"error", {{"code", code}, {"message", message}}}}.dump();
}

} // namespace soundfield::http
