#ifndef SOUNDFIELD_HTTP_JSON_HPP
#define SOUNDFIELD_HTTP_JSON_HPP

#include <soundfield/types.hpp>

#include <stdexcept>
#include <string>
#include <string_view>

namespace soundfield::http {

// Only messages authored here are suitable for sending to the client.
struct InvalidInput : std::runtime_error {
    using std::runtime_error::runtime_error;
};

[[nodiscard]] CoverageRequest parse_request(std::string_view body);
[[nodiscard]] std::string serialize_result(const CoverageResult& result);
[[nodiscard]] std::string serialize_error(std::string_view code, std::string_view message);

} // namespace soundfield::http

#endif
