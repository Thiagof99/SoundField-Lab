#include <soundfield/coverage.hpp>
#include <soundfield/geometry.hpp>
#include <soundfield/propagation.hpp>

#include <cmath>
#include <stdexcept>
#include <limits>

using namespace soundfield;
using namespace soundfield::geometry;
namespace {
void check(bool pass, const char* message)
{
    if (!pass) throw std::runtime_error(message);
}
void near(double a,double b)
{
    check(std::abs(a-b)<1e-8,"Unexpected level");
}
CoverageResult calculate(const CoverageRequest& r)
{
    return std::get<CoverageResult>(calculate_coverage(r));
}

void polygons()
{
    const std::vector<Point> l{{0,0},{4,0},{4,2},{2,2},{2,4},{0,4}};
    check(simple(l)&&simple(rectangle({4,4}))&&contains(l,{2,3})&&!contains(l,{3,3}),"L polygon");
    check(!visible(l,{{1,4},{4,1}})&&visible(l,{{1,3},{3,1}}),"Concave visibility");
    for (auto bad:std::vector<std::vector<Point>>{{{0,0},{2,2},{2,0},{0,2}},
        {{0,0},{0,1},{0,1},{1,0}},{{0,0},{1,0},{2,0}},{{0,0},{2,0},{1,0},{1,2}}})
        check(!simple(bad),"Invalid polygon accepted");
    CoverageRequest r{{4,4},{2,2},{{"s",{.5,3.9},90}}};
    r.environment.polygon=l;
    const auto c=calculate(r);
    check(!c.values_db[3]&&!c.values_db[1]&&c.values_db[0]&&c.values_db[2],"Mask");
    check(c.min_db==c.values_db[0]&&c.max_db==c.values_db[2],"Masked extrema");
    r.sources[0].position={3,3};
    check(validate_request(r).has_value(),"Source outside polygon");
}

void objects()
{
    const Surface box{Kind::Box,{{2,1},{3,3}},9};
    const Surface column{Kind::Column,{{4,2},{4.5,2}},4};
    const Surface wall{Kind::Wall,{{1,0},{1,4}},6};
    check(!intercepts(box,{{0,1},{5,1}})&&!intercepts(column,{{0,1.5},{5,1.5}}),"Tangent");
    check(!intercepts(wall,{{1,0},{1,2}})&&!intercepts(wall,{{0,0},{2,0}}),"Endpoint");
    CoverageRequest r{{10,4},{1,1},{{"s",{0,2},90}}};
    r.environment={Mode::Direct,{}, {box,column,wall,{Kind::Wall,{{3.2,1},{3.2,3}},2}}};
    near(*calculate(r).min_db,90-20*std::log10(5)-21);
    r.sources.front().position={2,1};
    check(validate_request(r).has_value(),"Source in obstacle");
    r.sources.front().position={0,2};
    r.environment.surfaces[0].extent.b={2,1};
    check(validate_request(r).has_value(),"Zero-length object");
}

void patterns()
{
    Source s{"s",{0,0},90,0,90,24};
    for (double a:{0.,360.,-720.}) {s.azimuth=a; near(directional_loss(s,{1,0}),0);}
    near(directional_loss(s,{1,1}),12);
    near(directional_loss(s,{1,-1}),12);
    s.azimuth=90;near(directional_loss(s,{0,1}),0);
    s.azimuth=180;near(directional_loss(s,{-1,0}),0);
    s.azimuth=0;near(directional_loss(s,{0,0}),0);
    check(directional_loss(s,{-1,0})>23.99,"Rear loss");
    s.beam=360;near(directional_loss(s,{-1,0}),0);
    s.beam=90;
    const Source second{"b", s.position, 90, 0, 90, 24};
    CoverageRequest r{{2,2},{1,1},{s, second}};
    r.environment.mode=Mode::Direct;
    near(*calculate(r).max_db,78);
    for(auto& src:r.sources)src.enabled=false;
    check(!calculate(r).max_db,"Muted");
    r.environment.mode = Mode::Free;
    check(!calculate(r).max_db, "All muted in original mode");
    r.sources[0].beam=std::numeric_limits<double>::infinity();
    check(validate_request(r).has_value(),"Nonfinite beam");
}
void mirrors()
{
    CoverageRequest r{{4,4},{1,1},{{"s",{2,2},90}}};
    r.environment.mode=Mode::Reflections;r.environment.boundary_loss_db=10;
    // Four 4 m reflections, each 1/160 of the direct energy.
    const double expected=90+10*std::log10(1+4./160);
    near(*calculate(r).max_db,expected);
    r.environment.surfaces={{Kind::Wall,{{0,0},{4,0}},0,10,true}};
    near(*calculate(r).max_db,expected);
    r.environment.surfaces[0].extent={{0,1},{4,1}};
    near(*calculate(r).max_db,90+10*std::log10(1+4./160+1./40));
    check(!reflection_point({1,1},{3,1},{{3,0},{4,0}}),"Finite segment");
    check(!reflection_point({1,1},{3,-1},{{0,0},{4,0}}),"Opposite sides");
    // Top reflection crosses a 5 dB wall on the outgoing and return leg.
    r.environment.surfaces = {{Kind::Wall,{{0,1},{4,1}},5,10,false}};
    near(*calculate(r).max_db,90+10*std::log10(1+3./160+1./1600));
    r.environment.surfaces.clear();
    // In a square, the axial reflection is unchanged, two lateral paths
    // lose 12 dB each and the rear path loses 24*(1-1/16) dB.
    r.sources[0].beam=180;
    const double paths=1+2*std::pow(10.,-1.2)+std::pow(10.,-2.25);
    near(*calculate(r).max_db,90+10*std::log10(1+paths/160));
    auto pair = r;
    pair.sources[0].enabled = false;
    pair.sources.push_back({"offset", {1, 1}, 90});
    const Propagation field(pair);
    const auto second = field.trace({3, 1}, 1);
    check(!field.trace({3, 1}, 0).direct, "Disabled source traced");
    check(second.direct && second.bounces.size() == 4, "Second source mirrors");
    near(second.bounces.front().x_m, 2);
    near(second.bounces.front().y_m, 0);
    r.environment.mode=Mode::Direct; near(*calculate(r).max_db,90);
    r.environment.mode=Mode::Reflections;r.grid={256,256};r.sources.resize(32);
    check(validate_request(r)->code==ValidationCode::ExcessiveWork,"Work bound");
}
}
int main(){polygons();objects();patterns();mirrors();}
