#pragma once

#include <soundfield/types.hpp>
#include <array>
#include <span>

namespace soundfield {
std::array<Point,4> rectangle(Room room);
double directional_loss(const Source& source, Point toward);
std::optional<Point> reflection_point(Point source, Point receiver, Segment mirror);

struct Trace {
    bool direct{};
    std::vector<Point> bounces{};
};

// Borrows a validated request for the lifetime of this calculator.
class Propagation {
public:
    explicit Propagation(const CoverageRequest& request);
    Propagation(CoverageRequest&&) = delete;
    [[nodiscard]] std::optional<double> estimate(Point receiver) const;
    [[nodiscard]] Trace trace(Point listener, std::size_t source_index) const;
private:
    std::optional<double> evaluate(Point receiver, std::span<const Source> sources, Trace* trace) const;
    struct Mirror { Segment line; double loss; };
    const CoverageRequest& request_;
    std::vector<Mirror> mirrors_;
};
} // namespace soundfield
