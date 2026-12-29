#ifndef SOUNDFIELD_HTTP_ROUTES_HPP
#define SOUNDFIELD_HTTP_ROUTES_HPP

#include <cstddef>

namespace httplib {
class Server;
}

namespace soundfield::http {

inline constexpr auto loopback = "127.0.0.1";
inline constexpr std::size_t max_body_bytes = 64 * 1024;

void configure_server(httplib::Server& server);
[[nodiscard]] bool run_server(int port);

} // namespace soundfield::http

#endif
