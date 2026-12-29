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

std::optional<Point> reflection_point(Point s, Point r, Segment mirror)
{
    const auto [a,b]=mirror;
    const auto axis=subtract(b,a);
    if (dot(axis,axis)==0) return {};
    const auto foot=along(mirror,dot(subtract(s,a),axis)/dot(axis,axis));
    const auto image=along({s,foot},2);
    const auto ray=subtract(r,image);
    const double det=cross(ray,axis);
    if (std::abs(det)<eps) return {};
    const double t=cross(subtract(a,image),axis)/det;
    const double u=cross(subtract(a,image),ray)/det;
    // Both segments must meet strictly inside. Exclude grazing and corner paths.
    if (t<=eps || t>=1-eps || u<=eps || u>=1-eps) return {};
    return along(mirror,u);
}

Propagation::Propagation(const CoverageRequest& request) : request_(request)
{
    const auto& env=request.environment;
    if (env.mode!=Mode::Reflections) return;
    const auto box=rectangle(request.room);
    const Polygon p=env.polygon.empty()?Polygon{box}:Polygon{env.polygon};
    for (std::size_t i=0;i<p.size();++i) mirrors_.push_back({edge(p,i),env.boundary_loss_db});
    for (const auto& o:env.surfaces)
        if (o.kind==Kind::Wall && o.reflect) mirrors_.push_back({o.extent,o.reflection_db});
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
        return level_at(receiver, request_.sources);
    }
    return evaluate(receiver, request_.sources, nullptr);
}

Trace Propagation::trace(Point listener, std::size_t source_index) const
{
    Trace result;
    const auto& source=request_.sources.at(source_index);
    evaluate(listener,{&source,1},&result);
    return result;
}

std::optional<double> Propagation::evaluate(Point receiver, std::span<const Source> sources,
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
    for (const auto& s:sources) {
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
            const auto point=reflection_point(a,receiver,m.line);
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
