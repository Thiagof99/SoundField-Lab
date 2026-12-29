#include <soundfield/geometry.hpp>

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>

namespace soundfield::geometry {

Point subtract(Point a, Point b) { return {a.x_m-b.x_m, a.y_m-b.y_m}; }
double dot(Point a, Point b) { return a.x_m*b.x_m + a.y_m*b.y_m; }
double cross(Point a, Point b) { return a.x_m*b.y_m - a.y_m*b.x_m; }
double distance(Point a, Point b) { return std::hypot(a.x_m-b.x_m, a.y_m-b.y_m); }
Point along(Segment s, double t)
{
    return {std::lerp(s.a.x_m,s.b.x_m,t), std::lerp(s.a.y_m,s.b.y_m,t)};
}
Segment edge(Polygon p, std::size_t i) { return {p[i],p[(i+1)%p.size()]}; }

namespace {
int side(Segment s, Point p)
{
    const auto area = cross(subtract(s.b,s.a),subtract(p,s.a));
    return (area > eps) - (area < -eps);
}

bool on(Segment s, Point p)
{
    return side(s,p)==0 && dot(subtract(p,s.a),subtract(p,s.b)) <= eps;
}

double nearest(Segment s, Point p)
{
    const auto axis = subtract(s.b,s.a);
    const double length2 = dot(axis,axis);
    const double t = length2 ? std::clamp(dot(subtract(p,s.a),axis)/length2,0.,1.) : 0;
    return distance(p,along(s,t));
}
} // namespace

// Proper crossing only. Touches, collinear travel and endpoint hits have no wall loss.
bool crosses(Segment a, Segment b)
{
    return side(a,b.a)*side(a,b.b)<0 && side(b,a.a)*side(b,a.b)<0;
}

bool simple(Polygon p)
{
    if (p.size()<3 || p.size()>32) return false;
    double area2 = 0;
    for (std::size_t i=0; i<p.size(); ++i) {
        const auto s = edge(p,i);
        const auto next = edge(p,(i+1)%p.size());
        if (!std::isfinite(s.a.x_m) || !std::isfinite(s.a.y_m) || distance(s.a,s.b)<.001
            || on(s,next.b) || on(next,s.a)) return false;
        area2 += cross(s.a,s.b);
        for (std::size_t j=i+2; j<p.size(); ++j) {
            if (i==0 && j==p.size()-1) continue;
            const auto t = edge(p,j);
            if (crosses(s,t) || on(s,t.a) || on(s,t.b) || on(t,s.a) || on(t,s.b)) return false;
        }
    }
    return std::abs(area2) >= 2*eps;
}

bool contains(Polygon p, Point q)
{
    bool odd = false;
    for (std::size_t i=0; i<p.size(); ++i) {
        const auto s=edge(p,i);
        const auto [a,b]=s;
        if (on(s,q)) return true;
        if ((a.y_m>q.y_m)!=(b.y_m>q.y_m)
            && q.x_m<a.x_m+(b.x_m-a.x_m)*(q.y_m-a.y_m)/(b.y_m-a.y_m)) odd=!odd;
    }
    return odd;
}

// Endpoints are known to be inside. At a reflex vertex the path can leave
// without a proper crossing. Test each open interval between vertex hits.
bool visible(Polygon p, Segment ray)
{
    if (p.empty()) return true;
    if (p.size()>32) return false;
    const auto d=subtract(ray.b,ray.a);
    const double d2=dot(d,d);
    if (d2==0) return true;
    std::array<double,34> cuts{0,1};
    auto end=cuts.begin()+2;
    for (std::size_t i=0; i<p.size(); ++i) {
        if (crosses(ray,edge(p,i))) return false;
        if (on(ray,p[i])) *end++=std::clamp(dot(subtract(p[i],ray.a),d)/d2,0.,1.);
    }
    std::sort(cuts.begin(),end);
    for (auto it=cuts.begin()+1; it!=end; ++it) {
        if (*it>it[-1] && !contains(p,along(ray,(*it+it[-1])/2))) return false;
    }
    return true;
}

bool occupied(const Surface& o, Point p)
{
    const auto [a,b]=o.extent;
    if (o.kind==Kind::Column) return distance(a,p)<=distance(a,b);
    return o.kind==Kind::Box && (p.x_m-a.x_m)*(p.x_m-b.x_m)<=0
        && (p.y_m-a.y_m)*(p.y_m-b.y_m)<=0;
}

bool intercepts(const Surface& o, Segment s)
{
    const auto [a,b]=o.extent;
    if (o.kind==Kind::Wall) return crosses(o.extent,s);
    if (o.kind==Kind::Column) return nearest(s,a)<distance(a,b)-eps;
    // Clip the path to the open box. A single interval means one loss.
    double lo=0, hi=1;
    const auto clip=[&](double start,double finish,double left,double right) {
        if (start==finish) return start>std::min(left,right) && start<std::max(left,right);
        const double u=(left-start)/(finish-start), v=(right-start)/(finish-start);
        lo=std::max(lo,std::min(u,v));
        hi=std::min(hi,std::max(u,v));
        return hi-lo>eps;
    };
    return clip(s.a.x_m,s.b.x_m,a.x_m,b.x_m) && clip(s.a.y_m,s.b.y_m,a.y_m,b.y_m);
}

bool fits(const Surface& o, Polygon p)
{
    const auto [a,b]=o.extent;
    if (!contains(p,a) || !contains(p,b) || distance(a,b)<.001) return false;
    if (o.kind==Kind::Wall) return visible(p,{a,b});
    if (o.kind==Kind::Column) {
        for (std::size_t i=0; i<p.size(); ++i)
            if (nearest(edge(p,i),a)+eps<distance(a,b)) return false;
        return true;
    }
    if (o.kind!=Kind::Box || std::abs(a.x_m-b.x_m)<.001 || std::abs(a.y_m-b.y_m)<.001) return false;
    const std::array box{a,Point{a.x_m,b.y_m},b,Point{b.x_m,a.y_m}};
    for (std::size_t i=0;i<4;++i)
        if (!contains(p,box[i]) || !visible(p,edge(box,i))) return false;
    return true;
}
} // namespace soundfield::geometry
