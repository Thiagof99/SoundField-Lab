#pragma once

#include <soundfield/types.hpp>
#include <span>

namespace soundfield::geometry {

inline constexpr double eps = 1e-8;
using Polygon = std::span<const Point>;
Point subtract(Point a, Point b);
double dot(Point a, Point b);
double cross(Point a, Point b);
double distance(Point a, Point b);
Point along(Segment s, double t);
Segment edge(Polygon p, std::size_t i);
bool simple(Polygon polygon);
bool contains(Polygon polygon, Point p);
bool visible(Polygon polygon, Segment path);
bool crosses(Segment a, Segment b);
bool occupied(const Surface& object, Point p);
bool intercepts(const Surface& object, Segment path);
bool fits(const Surface& object, Polygon polygon);

} // namespace soundfield::geometry
