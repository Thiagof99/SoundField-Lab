#include <soundfield/propagation.hpp>
#include <soundfield/geometry.hpp>
#include <soundfield/acoustics.hpp>

#include <algorithm>
#include <cmath>
#include <numbers>

namespace soundfield {
using namespace geometry;

std::array<Point,4> rectangle(Room room)
{
    return {Point{}, Point{room.width_m,0}, Point{room.width_m,room.depth_m}, Point{0,room.depth_m}};
}

double directional_loss(const Source& source, Point toward)
{
    const auto d=subtract(toward,source.position);
    if (source.beam>=360 || (d.x_m==0 && d.y_m==0)) return 0;
    const auto bearing=std::atan2(d.y_m,d.x_m)*180/std::numbers::pi;
    const auto delta=std::remainder(bearing-source.azimuth,360.);
    const auto ratio=2*delta/source.beam;
    return source.off_axis_db*(1-std::exp2(-ratio*ratio));
}

namespace {
Point image_source(Point source, Segment mirror, Point axis)
{
    const auto foot = along(mirror, dot(subtract(source, mirror.a), axis) / dot(axis, axis));
    return along({source, foot}, 2);
}

std::optional<Point> bounce(Point image, Point r, Segment mirror, Point axis)
{
    const auto a = mirror.a;
    const auto ray=subtract(r,image);
    const double det=cross(ray,axis);
    if (std::abs(det)<eps) return {};
    const double t=cross(subtract(a,image),axis)/det;
    const double u=cross(subtract(a,image),ray)/det;
    // Both segments must meet strictly inside. Exclude grazing and corner paths.
    if (t<=eps || t>=1-eps || u<=eps || u>=1-eps) return {};
    return along(mirror,u);
}

} // namespace

std::optional<Point> reflection_point(Point s, Point r, Segment mirror)
{
    const auto axis = subtract(mirror.b, mirror.a);
    if (dot(axis, axis) == 0) return {};
    return bounce(image_source(s, mirror, axis), r, mirror, axis);
}

Propagation::Propagation(const CoverageRequest& request) : request_(request)
{
    const auto& env=request.environment;
    if (env.mode == Mode::Free && env.polygon.empty() && env.surfaces.empty()) {
        free_sources_.reserve(request.sources.size());
        for (const auto& s : request.sources) {
            if (s.enabled) {
                free_sources_.push_back({s.position, std::pow(10., s.reference_level_db / 10.)});
            }
        }
    }
    if (env.mode!=Mode::Reflections) return;
    const auto box=rectangle(request.room);
    const Polygon p=env.polygon.empty()?Polygon{box}:Polygon{env.polygon};
    // Images depend only on the mirror and source. Keep their indices
    // aligned with the borrowed request, including disabled sources.
    mirrors_.reserve(p.size() + env.surfaces.size());
    const auto add_mirror = [&](Segment line, double loss) {
        const auto axis = subtract(line.b, line.a);
        if (dot(axis, axis) == 0) return;
        auto& mirror = mirrors_.emplace_back(Mirror{line, axis, loss, {}});
        mirror.images.reserve(request.sources.size());
        for (const auto& source : request.sources) {
            mirror.images.push_back(image_source(source.position, line, axis));
        }
    };
    for (std::size_t i = 0; i < p.size(); ++i) add_mirror(edge(p, i), env.boundary_loss_db);
    for (const auto& o : env.surfaces) {
        if (o.kind == Kind::Wall && o.reflect) add_mirror(o.extent, o.reflection_db);
    }
}

namespace {
// Scale all intensities by the strongest contribution to avoid underflow
// when many lossy objects appear on the same path.
struct Energy {
    double peak{};
    double total{};
    void add(double level)
    {
        if (total==0) peak=level;
        if (level>peak) {
            total*=std::pow(10.,(peak-level)/10);
            peak=level;
        }
        total+=std::pow(10.,(level-peak)/10);
    }
};
}

std::optional<double> Propagation::estimate(Point receiver) const
{
    const auto& env = request_.environment;
    if (env.mode == Mode::Free && env.polygon.empty() && env.surfaces.empty()) {
        if (free_sources_.empty()) return {};
        // 10^((L - 20 log10(r))/10) = 10^(L/10) / r². The domain
        // bounds keep r² <= 2e6 and the linear sum <= 32e12 here.
        double sum = 0;
        for (const auto& s : free_sources_) {
            const double dx = receiver.x_m - s.position.x_m;
            const double dy = receiver.y_m - s.position.y_m;
            sum += s.intensity / std::max(1., dx * dx + dy * dy);
        }
        return 10 * std::log10(sum);
    }
    return evaluate(receiver, 0, request_.sources.size(), nullptr);
}

Trace Propagation::trace(Point listener, std::size_t source_index) const
{
    Trace result;
    evaluate(listener, source_index, 1, &result);
    return result;
}

std::optional<double> Propagation::evaluate(Point receiver, std::size_t first,
                                            std::size_t count,
                                            Trace* trace) const
{
    const auto& env=request_.environment;
    const auto& poly=env.polygon;
    if (!poly.empty() && !contains(poly,receiver)) return {};
    for (const auto& o:env.surfaces) if (occupied(o,receiver)) return {};
    const auto loss=[&](Segment path){
        double db=0;
        if (env.mode!=Mode::Free)
            for (const auto& o:env.surfaces) if (intercepts(o,path)) db+=o.loss_db;
        return db;
    };
    Energy energy;
    for (std::size_t i = 0; i < count; ++i) {
        const auto index = first + i;
        const auto& s = request_.sources.at(index);
        if (!s.enabled) continue;
        const auto a=s.position;
        if (visible(poly,{a,receiver})) {
            if (trace) trace->direct=true;
            const double pattern=env.mode==Mode::Free ? 0 : directional_loss(s,receiver);
            energy.add(source_level_at(receiver,s)-pattern-loss({a,receiver}));
        }
        if (mirrors_.empty()) continue;
        std::array<Point,56> used{};
        auto end=used.begin();
        for (const auto& m:mirrors_) {
            const auto point = bounce(m.images[index], receiver, m.line, m.axis);
            if (!point) continue;
            const auto p=*point;
            if (!visible(poly,{a,p}) || !visible(poly,{p,receiver})) continue;
            if (std::any_of(used.begin(),end,[p](Point q){return distance(p,q)<eps;})) continue;
            if (std::any_of(env.surfaces.begin(),env.surfaces.end(),
                    [p](const Surface& o){return occupied(o,p);})) continue;
            if (end==used.end()) break;
            *end++=p;
            if (trace) trace->bounces.push_back(p);
            const double length=distance(a,p)+distance(p,receiver);
            energy.add(s.reference_level_db-20*std::log10(std::max(1.,length))
                -directional_loss(s,p)-m.loss-loss({a,p})-loss({p,receiver}));
        }
    }
    if (energy.total==0) return {};
    return energy.peak+10*std::log10(energy.total);
}
} // namespace soundfield
